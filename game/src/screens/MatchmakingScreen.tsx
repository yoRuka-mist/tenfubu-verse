import React, { useState, useEffect, useRef } from 'react';
import { PeerErrorType, type PeerError } from 'peerjs';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { ClassType, type AIDifficulty } from '../core/types';
import { MatchmakingManager, MatchmakingStatus, MatchType } from '../firebase/matchmaking';
import { NetworkAdapter } from '../network/types';
import { PeerJSAdapter } from '../network/PeerJSAdapter';
import { createMatchPeer, PEER_TIMEOUT_MS } from '../network/peerConfig';
import { getClassRating } from '../firebase/playerData';
import { getRankFromRating, RANK_DISPLAY_NAMES, RankType } from '../firebase/rating';
import { WaitingBoard } from './WaitingBoard';
import { Elapsed, MATCH_FOUND_MS, MatchFound, WaitingChip } from './WaitingMatch';
import { DIFFICULTIES } from '../ui/cpuOptions';
import { playSeSaved } from '../audio/se';

/** 待機の板を開いたまま相手が来ない時に、いったん止めるまで */
const BOARD_TIMEOUT_MS = 60_000;
/** CPU 戦をしながらの待機: 待ち受けの登録は 5 分で古い扱いになるので、その前に登録し直す */
const RENEW_MS = 4 * 60_000;
/** CPU 戦をしながらの待機で接続が切れた時に、探し直すまで */
const CPU_RETRY_MS = 8_000;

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
    /** 待機を続けたまま CPU との対戦を始める */
    onStartCpu: (difficulty: AIDifficulty) => void;
    /** CPU と対戦している間だけ: 待機の板の代わりに出す対戦の画面（待機の印を渡す） */
    renderCpu?: (waitingChip: React.ReactNode) => React.ReactNode;
}

export const MatchmakingScreen: React.FC<MatchmakingScreenProps> = ({
    matchType,
    playerClass,
    playerName,
    playerId,
    onGameStart,
    onCancel,
    onStartCpu,
    renderCpu
}) => {
    const [status, setStatus] = useState<MatchmakingStatus>('idle');
    const [statusMessage, setStatusMessage] = useState('接続準備中...');
    const [surrenderCooldownRemaining, setSurrenderCooldownRemaining] = useState<number>(0); // Task 4: 降参クールダウン残り時間（秒）
    const [searchSince, setSearchSince] = useState(() => Date.now());
    const [found, setFound] = useState<{ name: string; playerClass: ClassType } | undefined>(undefined);
    const [attempt, setAttempt] = useState(0);
    const stopAttemptRef = useRef<(() => void) | null>(null);

    // CPU 戦の間は、時間切れにせず待ち続ける。最後に操作した時刻で、離席したまま相手とつながるのを防ぐ
    const playingCpu = !!renderCpu;
    const playingCpuRef = useRef(playingCpu);
    const boardSinceRef = useRef(Date.now());
    const lastInputRef = useRef(Date.now());
    const keepClockRef = useRef(false);
    useEffect(() => {
        playingCpuRef.current = playingCpu;
        boardSinceRef.current = lastInputRef.current = Date.now();
        if (!playingCpu) return;
        const onInput = () => { lastInputRef.current = Date.now(); };
        window.addEventListener('pointerdown', onInput, true);
        window.addEventListener('keydown', onInput, true);
        return () => {
            window.removeEventListener('pointerdown', onInput, true);
            window.removeEventListener('keydown', onInput, true);
        };
    }, [playingCpu]);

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
        let foundTimer: ReturnType<typeof setTimeout> | undefined;
        let currentMyRating = 0;
        let connectingToOpponent = false;
        let peerReady = false;

        const stop = () => {
            clearTimeout(retryTimer);
            if (!active) return;
            active = false;
            clearTimeout(phaseTimer);
            clearInterval(searchTicker);
            clearTimeout(foundTimer);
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

        const finishWithError = (message: string, giveUp = false) => {
            if (!active) return;
            // CPU 戦の途中なら、止めずに少し置いて探し直す
            if (playingCpuRef.current && !giveUp) {
                retry(undefined, CPU_RETRY_MS);
                return;
            }
            stop();
            setStatus('error');
            setStatusMessage(message);
        };
        const retry = (message = '接続できなかったため、対戦相手を探し直します…', delay = 800) => {
            if (!active) return;
            stop();
            keepClockRef.current = true;
            setFound(undefined);
            setStatus('idle');
            setStatusMessage(message);
            retryTimer = setTimeout(() => setAttempt(previous => previous + 1), delay);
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
        const registeredAt = Date.now();
        const checkWaiting = () => {
            const now = Date.now();
            if (!playingCpuRef.current) {
                if (now - boardSinceRef.current >= BOARD_TIMEOUT_MS) finishWithError('マッチングがタイムアウトしました。');
            } else if (now - registeredAt >= RENEW_MS) {
                if (now - lastInputRef.current >= RENEW_MS) finishWithError('しばらく操作が無かったため、対戦相手を探すのを止めました。', true);
                else retry('対戦相手を探しています…');
            }
        };
        const waitForOpponentConnection = (message: string) => {
            setStatus('matched');
            setStatusMessage(message);
            if (connectingToOpponent) return;
            connectingToOpponent = true;
            clearInterval(searchTicker);
            clearTimeout(phaseTimer);
            phaseTimer = setTimeout(() => retry(), PEER_TIMEOUT_MS);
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
            const onConnectionClose = () => retry();
            conn.on('close', onConnectionClose);
            if (!isHost) conn.once('open', sendPlayerInfo);

            unsubscribeInfo = gameAdapter.onMessage((info) => {
                if (!active || foundTimer) return;
                if (info.type === 'MATCH_FULL' && !isHost) {
                    retry('対戦席が埋まったため、探し直します…');
                    return;
                }
                if (info.type !== 'PLAYER_INFO') return;
                if (isHost) sendPlayerInfo();
                clearTimeout(phaseTimer);
                if (matchType === 'ranked') setOpponentRating(info.rating);
                const startGame = () => {
                    handedOff = true;
                    conn.off('close', onConnectionClose);
                    conn.off('error', onConnectionError);
                    stop();
                    onGameStart(gameAdapter, info.playerClass, isHost, info.playerId, info.rating, info.playerName);
                };
                if (!playingCpuRef.current) {
                    startGame();
                    return;
                }
                // CPU 戦の途中: 見つかった事を見せてから移る。この間に切れたら CPU 戦へ戻って探し直す
                setFound({ name: info.playerName || '対戦相手', playerClass: info.playerClass });
                playSeSaved('kin.mp3', 0.6);
                playSeSaved('fon.mp3', 0.5);
                foundTimer = setTimeout(startGame, MATCH_FOUND_MS);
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

            // 探し直しでは、待っている時間の表示を続ける
            if (!keepClockRef.current) setSearchSince(Date.now());
            keepClockRef.current = false;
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
                                boardSinceRef.current = Date.now();
                                clearInterval(searchTicker);
                                searchTicker = setInterval(checkWaiting, 1000);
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

    const waiting = status === 'searching' || status === 'matched' || status === 'idle';
    const rankLabel = (rating: number) => (
        <span className="rk"> ・ <span style={{ color: RANK_COLORS[getRankFromRating(rating)] }}>{RANK_DISPLAY_NAMES[getRankFromRating(rating)]}</span><b>{rating}</b></span>
    );

    return <>
        {renderCpu ? renderCpu(
            <WaitingChip state={status === 'error' ? 'stop' : status === 'matched' ? 'connect' : 'search'} since={searchSince} />
        ) : <WaitingBoard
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
            status={<>{statusMessage}{status === 'searching' && <b className="t"><Elapsed since={searchSince} /></b>}</>}
            statusError={status === 'error'}
            options={waiting ? <>
                <span className="lead t">待つ間に CPU と対戦</span>
                {DIFFICULTIES.map(({ id, label, color }) => (
                    <button type="button" key={id} className="v-btn vivid" style={{ '--c': color } as React.CSSProperties} disabled={status === 'matched'} onClick={() => onStartCpu(id)}>{label}</button>
                ))}
            </> : undefined}
            actions={<>
                {status === 'error' && surrenderCooldownRemaining === 0 && (
                    <button type="button" className="v-btn retry lit" onClick={() => { keepClockRef.current = false; setAttempt(previous => previous + 1); }}>もう一度探す</button>
                )}
                <button type="button" className="v-btn" onClick={waiting ? handleCancel : onCancel}>{waiting ? 'やめる' : 'もどる'}</button>
            </>}
        />}
        {found && <MatchFound {...found} />}
    </>;
};
