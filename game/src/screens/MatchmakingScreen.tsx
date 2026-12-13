import React, { useState, useEffect, useRef } from 'react';
import { PeerErrorType, type PeerError } from 'peerjs';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { ClassType } from '../core/types';
import { MatchmakingManager, MatchmakingStatus, MatchType } from '../firebase/matchmaking';
import { NetworkAdapter } from '../network/types';
import { PeerJSAdapter } from '../network/PeerJSAdapter';
import { createMatchPeer, PEER_TIMEOUT_MS } from '../network/peerConfig';
import { getClassRating } from '../firebase/playerData';
import { getRankFromRating, RANK_DISPLAY_NAMES, RankType } from '../firebase/rating';
import { WaitingBoard } from './WaitingBoard';

// ランクの色
const RANK_COLORS: Record<RankType, string> = {
    BRONZE: '#cd7f32',
    SILVER: '#c0c0c0',
    GOLD: '#ffd700',
    PLATINUM: '#e5e4e2',
    DIAMOND: '#b9f2ff',
    MASTER: '#ff4500',
};

interface MatchmakingScreenProps {
    matchType: MatchType;
    playerClass: ClassType;
    playerName: string;
    playerId: string | null;
    onGameStart: (adapter: NetworkAdapter, opponentClass: ClassType, isHost: boolean, opponentPlayerId?: string, opponentRating?: number, opponentName?: string) => void;
    onCancel: () => void;
}

export const MatchmakingScreen: React.FC<MatchmakingScreenProps> = ({
    matchType,
    playerClass,
    playerName,
    playerId,
    onGameStart,
    onCancel
}) => {
    const [status, setStatus] = useState<MatchmakingStatus>('idle');
    const [statusMessage, setStatusMessage] = useState('接続準備中...');
    const [surrenderCooldownRemaining, setSurrenderCooldownRemaining] = useState<number>(0); // Task 4: 降参クールダウン残り時間（秒）
    const [searchTime, setSearchTime] = useState(0);
    const [attempt, setAttempt] = useState(0);
    const stopAttemptRef = useRef<(() => void) | null>(null);

    // レーティング（ランクマッチ用）
    const [myRating, setMyRating] = useState<number>(0);
    const [opponentRating, setOpponentRating] = useState<number | undefined>(undefined);

    // Task 4: 降参クールダウン残り時間のカウントダウン
    useEffect(() => {
        if (surrenderCooldownRemaining <= 0) return;

        const interval = setInterval(() => {
            setSurrenderCooldownRemaining(prev => {
                const newTime = prev - 1;
                if (newTime <= 0) {
                    // クールダウン終了
                    localStorage.removeItem('rankedSurrenderCooldownEnd');
                    localStorage.removeItem('rankedSurrenderTimestamps');
                    setStatusMessage('クールダウン終了。再度マッチングを開始できます。');
                    return 0;
                }
                setStatusMessage(`降参ペナルティ中です。残り${Math.ceil(newTime / 60)}分${newTime % 60}秒お待ちください。`);
                return newTime;
            });
        }, 1000);

        return () => clearInterval(interval);
    }, [surrenderCooldownRemaining > 0]);

    useEffect(() => {
        const manager = new MatchmakingManager();
        let active = true;
        let handedOff = false;
        let peer: Peer | undefined;
        let connection: DataConnection | undefined;
        let adapter: PeerJSAdapter | undefined;
        let unsubscribeInfo: (() => void) | undefined;
        let phaseTimer: ReturnType<typeof setTimeout> | undefined;
        let retryTimer: ReturnType<typeof setTimeout> | undefined;
        let searchTicker: ReturnType<typeof setInterval> | undefined;
        let currentMyRating = 0;
        let connectingToOpponent = false;
        let peerReady = false;

        const stop = () => {
            clearTimeout(retryTimer);
            if (!active) return;
            active = false;
            clearTimeout(phaseTimer);
            clearInterval(searchTicker);
            unsubscribeInfo?.();
            peer?.off('error', onPeerError);
            peer?.off('disconnected', onPeerDisconnected);
            void manager.cancelMatchmaking();
            if (!handedOff) {
                if (adapter) adapter.disconnect();
                else peer?.destroy();
            }
        };
        stopAttemptRef.current = stop;

        const finishWithError = (message: string) => {
            if (!active) return;
            stop();
            setStatus('error');
            setStatusMessage(message);
        };
        const retry = (message = '接続できなかったため、対戦相手を探し直します…') => {
            if (!active) return;
            stop();
            setStatus('idle');
            setStatusMessage(message);
            retryTimer = setTimeout(() => setAttempt(previous => previous + 1), 800);
        };
        const onPeerError = (error: PeerError<string>) => {
            console.warn('[Matchmaking] Peer error:', error);
            if (error.type === PeerErrorType.WebRTC) return;
            if (peerReady) retry();
            else finishWithError('通信サーバーに接続できませんでした。');
        };
        const onPeerDisconnected = () => {
            if (peerReady) retry();
            else finishWithError('通信サーバーとの接続が切れました。');
        };
        const waitForOpponentConnection = (message: string) => {
            setStatus('matched');
            setStatusMessage(message);
            if (connectingToOpponent) return;
            connectingToOpponent = true;
            clearInterval(searchTicker);
            clearTimeout(phaseTimer);
            phaseTimer = setTimeout(retry, PEER_TIMEOUT_MS);
        };

        const attachConnection = (currentPeer: Peer, conn: DataConnection, isHost: boolean) => {
            connection = conn;
            waitForOpponentConnection('対戦相手に接続中…');
            const gameAdapter = new PeerJSAdapter(currentPeer, conn, isHost);
            adapter = gameAdapter;
            const sendPlayerInfo = () => gameAdapter.send({
                type: 'PLAYER_INFO',
                playerName,
                playerClass,
                playerId: matchType === 'ranked' ? playerId ?? undefined : undefined,
                rating: matchType === 'ranked' ? currentMyRating : undefined,
            });

            const onConnectionError = (error: Error) => {
                console.warn('[Matchmaking] Data connection error:', error);
                retry();
            };
            conn.on('error', onConnectionError);
            conn.on('close', retry);
            if (!isHost) conn.once('open', sendPlayerInfo);

            unsubscribeInfo = gameAdapter.onMessage((info) => {
                if (!active) return;
                if (info.type === 'MATCH_FULL' && !isHost) {
                    retry('対戦席が埋まったため、探し直します…');
                    return;
                }
                if (info.type !== 'PLAYER_INFO') return;
                handedOff = true;
                if (isHost) sendPlayerInfo();
                conn.off('close', retry);
                conn.off('error', onConnectionError);
                if (matchType === 'ranked') setOpponentRating(info.rating);
                stop();
                onGameStart(gameAdapter, info.playerClass, isHost, info.playerId, info.rating, info.playerName);
            }, (message) => message.type === 'PLAYER_INFO' || message.type === 'MATCH_FULL');
        };

        const initMatchmaking = async () => {
            setStatus('idle');
            setStatusMessage('接続準備中…');
            if (matchType === 'ranked') {
                const cooldownEnd = localStorage.getItem('rankedSurrenderCooldownEnd');
                const remaining = Number(cooldownEnd) - Date.now();
                if (remaining > 0) {
                    const seconds = Math.ceil(remaining / 1000);
                    setSurrenderCooldownRemaining(seconds);
                    finishWithError(`降参ペナルティ中です。残り${Math.ceil(seconds / 60)}分お待ちください。`);
                    return;
                }
                if (cooldownEnd) {
                    localStorage.removeItem('rankedSurrenderCooldownEnd');
                    localStorage.removeItem('rankedSurrenderTimestamps');
                }
            }

            setSearchTime(0);
            setOpponentRating(undefined);
            phaseTimer = setTimeout(() => finishWithError('接続の準備がタイムアウトしました。'), PEER_TIMEOUT_MS);
            if (matchType === 'ranked' && playerId) {
                try {
                    const classRating = await getClassRating(playerId, playerClass);
                    if (!active) return;
                    currentMyRating = classRating.rating;
                    setMyRating(currentMyRating);
                } catch (error) {
                    console.error('[Matchmaking] Failed to get rating:', error);
                }
            }
            if (!active) return;

            const currentPeer = createMatchPeer();
            peer = currentPeer;
            currentPeer.on('error', onPeerError);
            currentPeer.on('disconnected', onPeerDisconnected);
            currentPeer.on('connection', (conn) => {
                if (conn.metadata?.role === 'spectator' || !active || !peerReady || connection) {
                    if ((active || handedOff) && peerReady && connection && conn.metadata?.role === 'matchmaking') {
                        const timeout = setTimeout(() => conn.close(), PEER_TIMEOUT_MS);
                        conn.on('close', () => clearTimeout(timeout));
                        conn.on('error', () => { clearTimeout(timeout); conn.close(); });
                        conn.once('open', () => {
                            conn.send({ type: 'MATCH_FULL' });
                            conn.close({ flush: true });
                        });
                    } else {
                        conn.close();
                    }
                    return;
                }
                attachConnection(currentPeer, conn, true);
            });

            currentPeer.once('open', (id) => {
                if (!active) return;
                peerReady = true;
                void manager.startMatchmaking(
                    id, playerName, playerClass, matchType,
                    (newStatus) => {
                        if (!active) return;
                        switch (newStatus) {
                            case 'searching':
                                setStatus('searching');
                                setStatusMessage('対戦相手を探しています…');
                                clearTimeout(phaseTimer);
                                phaseTimer = setTimeout(() => finishWithError('マッチングがタイムアウトしました。'), 60_000);
                                searchTicker = setInterval(() => setSearchTime(previous => previous + 1), 1000);
                                break;
                            case 'matched':
                                if (!connection) waitForOpponentConnection('対戦相手の接続を待っています…');
                                break;
                            case 'error':
                                finishWithError('対戦相手を探せませんでした。');
                                break;
                        }
                    },
                    (result) => {
                        if (!active || connection) return;
                        const conn = currentPeer.connect(result.peerId, { reliable: true, metadata: { role: 'matchmaking' } });
                        if (conn && active) attachConnection(currentPeer, conn, false);
                        else retry();
                    },
                    matchType === 'ranked' ? playerId ?? undefined : undefined,
                    matchType === 'ranked' ? currentMyRating : undefined
                );
            });
        };

        void initMatchmaking().catch((error) => {
            console.error('[Matchmaking] Init error:', error);
            finishWithError('接続の準備に失敗しました。');
        });
        return stop;
    }, [attempt, matchType, playerClass, playerName, playerId, onGameStart]);

    const handleCancel = () => {
        stopAttemptRef.current?.();
        onCancel();
    };

    const formatTime = (seconds: number): string => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const waiting = status === 'searching' || status === 'matched' || status === 'idle';
    const rankLabel = (rating: number) => (
        <span className="rk"> ・ <span style={{ color: RANK_COLORS[getRankFromRating(rating)] }}>{RANK_DISPLAY_NAMES[getRankFromRating(rating)]}</span><b>{rating}</b></span>
    );

    return (
        <WaitingBoard
            title={`ランダムマッチ ・ ${matchType === 'casual' ? 'カジュアル' : 'ランク'}`}
            tone={status === 'error' ? 'err' : 'random'}
            playerClass={playerClass}
            playerName={playerName || 'プレイヤー'}
            mySub={matchType === 'ranked' && myRating > 0 ? rankLabel(myRating) : undefined}
            foe={{
                state: status === 'matched' ? 'ok' : status === 'error' ? 'idle' : 'wait',
                label: status === 'matched' ? '見つかりました' : status === 'error' ? '—' : 'さがし中',
                sub: matchType === 'ranked' && status === 'matched' && opponentRating !== undefined ? rankLabel(opponentRating) : undefined,
            }}
            status={<>{statusMessage}{status === 'searching' && <b className="t">{formatTime(searchTime)}</b>}</>}
            statusError={status === 'error'}
            actions={<>
                {status === 'error' && surrenderCooldownRemaining === 0 && (
                    <button type="button" className="v-btn retry lit" onClick={() => setAttempt(previous => previous + 1)}>もう一度探す</button>
                )}
                <button type="button" className="v-btn" onClick={waiting ? handleCancel : onCancel}>{waiting ? 'やめる' : 'もどる'}</button>
            </>}
        />
    );
};
