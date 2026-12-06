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

// Base dimensions for scaling
const BASE_WIDTH = 1280;
const BASE_HEIGHT = 720;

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

    // Responsive scaling
    const [scale, setScale] = useState(1);

    useEffect(() => {
        const updateScale = () => {
            const scaleX = window.innerWidth / BASE_WIDTH;
            const scaleY = window.innerHeight / BASE_HEIGHT;
            setScale(Math.min(scaleX, scaleY));
        };
        updateScale();
        window.addEventListener('resize', updateScale);
        return () => window.removeEventListener('resize', updateScale);
    }, []);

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

    return (
        <div className="screen" style={{
            height: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
            color: 'white'
        }}>
            {/* マッチタイプ表示 */}
            <div style={{
                fontSize: `${1.2 * scale}rem`,
                color: '#4ade80',
                marginBottom: `${1 * scale}rem`,
                fontWeight: 'bold'
            }}>
                {matchType === 'casual' ? 'カジュアルマッチ' : 'ランクマッチ'}
            </div>

            {/* ステータスメッセージ */}
            <div style={{
                fontSize: `${2 * scale}rem`,
                fontWeight: 'bold',
                marginBottom: `${1 * scale}rem`,
                textAlign: 'center'
            }}>
                {statusMessage}
            </div>

            {/* 検索時間 */}
            {status === 'searching' && (
                <div style={{
                    fontSize: `${1.5 * scale}rem`,
                    color: '#888',
                    marginBottom: `${2 * scale}rem`
                }}>
                    検索時間: {formatTime(searchTime)}
                </div>
            )}

            {/* ローディングアニメーション */}
            {(status === 'searching' || status === 'matched') && (
                <div style={{
                    width: 80 * scale,
                    height: 80 * scale,
                    border: `4px solid rgba(255,255,255,0.2)`,
                    borderTop: `4px solid #4ade80`,
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite',
                    marginBottom: `${2 * scale}rem`
                }} />
            )}

            {/* プレイヤー情報 */}
            <div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: `${0.5 * scale}rem`,
                marginBottom: `${2 * scale}rem`,
                padding: `${1 * scale}rem`,
                background: 'rgba(255,255,255,0.1)',
                borderRadius: 8 * scale
            }}>
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: `${1 * scale}rem`,
                }}>
                    <div style={{ fontSize: `${1 * scale}rem` }}>
                        {playerName || 'プレイヤー'}
                    </div>
                    <div style={{
                        fontSize: `${0.9 * scale}rem`,
                        color: playerClass === 'SENKA' ? '#e94560' : playerClass === 'AJA' ? '#45a2e9' : playerClass === 'TSUBUMARU' ? '#4ade80' : '#a855f7'
                    }}>
                        {playerClass === 'SENKA' ? '盞華' : playerClass === 'AJA' ? 'あじゃ' : playerClass === 'TSUBUMARU' ? 'つぶまる' : 'Y'}
                    </div>
                </div>
                {/* ランクマッチ時のレート表示 */}
                {matchType === 'ranked' && myRating > 0 && (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: `${0.5 * scale}rem`,
                        fontSize: `${0.85 * scale}rem`,
                        color: '#aaa',
                    }}>
                        <span style={{
                            fontWeight: 'bold',
                            color: RANK_COLORS[getRankFromRating(myRating)],
                            fontFamily: 'Tamanegi, sans-serif',
                        }}>
                            {RANK_DISPLAY_NAMES[getRankFromRating(myRating)]}
                        </span>
                        <span style={{ fontFamily: 'Tamanegi, sans-serif' }}>
                            {myRating}
                        </span>
                    </div>
                )}
                {/* マッチング完了時の相手レート表示 */}
                {matchType === 'ranked' && status === 'matched' && opponentRating !== undefined && (
                    <div style={{
                        marginTop: `${0.5 * scale}rem`,
                        padding: `${0.5 * scale}rem ${1 * scale}rem`,
                        background: 'rgba(0, 0, 0, 0.3)',
                        borderRadius: 4 * scale,
                        fontSize: `${0.8 * scale}rem`,
                        color: '#aaa',
                    }}>
                        対戦相手: <span style={{
                            fontWeight: 'bold',
                            color: RANK_COLORS[getRankFromRating(opponentRating)],
                            fontFamily: 'Tamanegi, sans-serif',
                        }}>
                            {RANK_DISPLAY_NAMES[getRankFromRating(opponentRating)]}
                        </span> {opponentRating}
                    </div>
                )}
            </div>

            {/* キャンセルボタン */}
            {status !== 'error' && (
                <button
                    onClick={handleCancel}
                    style={{
                        padding: `${0.8 * scale}rem ${2 * scale}rem`,
                        fontSize: `${1 * scale}rem`,
                        background: 'transparent',
                        border: '2px solid #e94560',
                        color: '#e94560',
                        borderRadius: 8 * scale,
                        cursor: 'pointer',
                        transition: 'all 0.2s'
                    }}
                    onMouseOver={(e) => {
                        e.currentTarget.style.background = '#e94560';
                        e.currentTarget.style.color = 'white';
                    }}
                    onMouseOut={(e) => {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.color = '#e94560';
                    }}
                >
                    キャンセル
                </button>
            )}

            {/* エラー時の戻るボタン */}
            {status === 'error' && surrenderCooldownRemaining === 0 && (
                <button type="button" onClick={() => setAttempt(previous => previous + 1)}
                    style={{ padding: '0.8rem 2rem', marginBottom: '0.7rem', cursor: 'pointer' }}>
                    もう一度探す
                </button>
            )}
            {status === 'error' && (
                <button
                    onClick={onCancel}
                    style={{
                        padding: `${0.8 * scale}rem ${2 * scale}rem`,
                        fontSize: `${1 * scale}rem`,
                        background: '#e94560',
                        border: 'none',
                        color: 'white',
                        borderRadius: 8 * scale,
                        cursor: 'pointer'
                    }}
                >
                    タイトルに戻る
                </button>
            )}

            <style>{`
                @keyframes spin {
                    0% { transform: rotate(0deg); }
                    100% { transform: rotate(360deg); }
                }
            `}</style>
        </div>
    );
};
