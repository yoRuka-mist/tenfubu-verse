import React, { useState, useEffect, useRef } from 'react';
import { ClassType } from '../core/types';
import { P2PAdapter } from '../network/P2PAdapter';
import { NetworkAdapter } from '../network/types';
import { PEER_TIMEOUT_MS } from '../network/peerConfig';

interface LobbyScreenProps {
    gameMode: 'HOST' | 'JOIN';
    targetRoomId?: string;
    playerClass: ClassType;
    onGameStart: (adapter: NetworkAdapter, opponentClass?: ClassType) => void;
    onBack: () => void;
    /** トーナメントの試合: 手札の公開は主催の設定。部屋ができたら主催へ知らせる。戻るは棄権 */
    tournament?: { showHands: boolean; onRoomReady?: (invite: string, spectateId: string) => void };
}

// 部屋の設定「観戦者に手札を見せる」（既定はオン。最後に選んだ値を覚える）
const SHOW_HANDS_KEY = 'spectatorShowHands';
const loadShowHands = () => {
    try {
        return localStorage.getItem(SHOW_HANDS_KEY) !== '0';
    } catch {
        return true;
    }
};

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
    gameMode,
    targetRoomId,
    playerClass,
    onGameStart,
    onBack,
    tournament
}) => {
    const [myId, setMyId] = useState<string>('');
    const [connected, setConnected] = useState(false);
    const [connecting, setConnecting] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    const [showHands, setShowHands] = useState(loadShowHands);
    const showHandsRef = useRef(showHands);
    // ゲスト: ホストの部屋が観戦者に手札を見せるか
    const [handsShownToSpectators, setHandsShownToSpectators] = useState(false);

    const adapterRef = useRef<P2PAdapter | null>(null);
    const tournamentRef = useRef(tournament);
    tournamentRef.current = tournament;

    useEffect(() => {
        const adapter = new P2PAdapter(gameMode === 'HOST');
        adapterRef.current = adapter;
        if (gameMode === 'HOST') adapter.setSpectatorHandsVisible(tournamentRef.current?.showHands ?? showHandsRef.current);
        let handedOff = false;
        let classTimer: ReturnType<typeof setTimeout> | undefined;
        let startTimer: ReturnType<typeof setTimeout> | undefined;
        const isCurrent = () => adapterRef.current === adapter && !handedOff;

        const showError = (message: string) => {
            if (!isCurrent()) return;
            clearTimeout(classTimer);
            clearTimeout(startTimer);
            adapterRef.current = null;
            adapter.disconnect();
            setError(message);
            setConnecting(false);
            setConnected(false);
        };

        // Host before hand-off: an opponent who leaves (or never sends a class) frees only the seat.
        // Keep the room and its spectators and wait for the next opponent.
        const releaseSeat = () => {
            if (!isCurrent()) return;
            clearTimeout(classTimer);
            clearTimeout(startTimer);
            classTimer = undefined;
            startTimer = undefined;
            adapter.releaseOpponent();
            setConnected(false);
        };

        const unsubscribeMessages = adapter.onMessage((message) => {
            if (message.type !== 'CLASS_INFO' || !isCurrent() || startTimer !== undefined) return;
            if (gameMode === 'JOIN') {
                adapter.spectatorHandsVisible = message.spectatorHands === true;
                setHandsShownToSpectators(adapter.spectatorHandsVisible);
            }
            clearTimeout(classTimer);
            startTimer = setTimeout(() => {
                if (!isCurrent() || !adapter.isConnected()) return;
                handedOff = true;
                detachLobby();
                onGameStart(adapter, message.playerClass);
            }, 500);
        }, (message) => message.type === 'CLASS_INFO');
        const unsubscribeClose = adapter.onClose(() => {
            if (gameMode === 'HOST') releaseSeat();
            else showError('対戦相手との接続が切れました。');
        });
        const detachLobby = () => {
            unsubscribeMessages();
            unsubscribeClose();
            adapter.onConnection(null);
            adapter.onError(null);
        };

        adapter.onError((error) => showError(error.message));
        adapter.onConnection(() => {
            setConnected(true);
            classTimer = setTimeout(() => {
                if (gameMode === 'HOST') releaseSeat();
                else showError('対戦相手の情報を受け取れませんでした。');
            }, PEER_TIMEOUT_MS);
            adapter.send(gameMode === 'HOST'
                ? { type: 'CLASS_INFO', playerClass, spectatorHands: adapter.spectatorHandsVisible }
                : { type: 'CLASS_INFO', playerClass });
        });

        const roomId = targetRoomId?.trim();
        if (gameMode === 'JOIN' && !roomId) {
            showError('ルームIDを入力してください。');
        } else {
            void adapter.connect(gameMode === 'JOIN' ? roomId : undefined).then((id) => {
                if (!isCurrent()) return;
                setMyId(id);
                setConnecting(false);
                if (gameMode === 'HOST') tournamentRef.current?.onRoomReady?.(adapter.getBattleInvite(id), id);
            }).catch((error: Error) => showError(error.message));
        }

        return () => {
            clearTimeout(classTimer);
            clearTimeout(startTimer);
            if (adapterRef.current === adapter) adapterRef.current = null;
            detachLobby();
            if (!handedOff) adapter.disconnect();
        };
    }, [attempt, gameMode, targetRoomId, playerClass, onGameStart]);

    const handleShowHandsChange = (show: boolean) => {
        showHandsRef.current = show;
        setShowHands(show);
        try {
            localStorage.setItem(SHOW_HANDS_KEY, show ? '1' : '0');
        } catch { /* 保存できなくてもこの部屋には効く */ }
        adapterRef.current?.setSpectatorHandsVisible(show);
    };

    const handleRetry = () => {
        setHandsShownToSpectators(false);
        setMyId('');
        setCopied(undefined);
        setConnected(false);
        setConnecting(true);
        setError(null);
        setAttempt(previous => previous + 1);
    };

    const handleCopy = async (id: string) => {
        if (id) {
            try {
                // Try modern Clipboard API first
                if (navigator.clipboard && window.isSecureContext) {
                    await navigator.clipboard.writeText(id);
                } else {
                    // Fallback for non-HTTPS or older browsers
                    const textArea = document.createElement('textarea');
                    textArea.value = id;
                    textArea.style.position = 'fixed';
                    textArea.style.left = '-999999px';
                    textArea.style.top = '-999999px';
                    document.body.appendChild(textArea);
                    textArea.focus();
                    textArea.select();
                    const didCopy = document.execCommand('copy');
                    document.body.removeChild(textArea);
                    if (!didCopy) throw new Error('Clipboard copy failed');
                }
                setCopied(id);
                setTimeout(() => setCopied(current => current === id ? undefined : current), 2000);
            } catch (e) {
                console.error('Failed to copy:', e);
                // Show ID in alert as last resort
                alert(`${id}\n\n手動でコピーしてください。`);
            }
        }
    };

    const handleBack = () => {
        // Disconnect before going back
        if (adapterRef.current) {
            adapterRef.current.disconnect();
            adapterRef.current = null;
        }
        onBack();
    };

    return (
        <div className="screen lobby-screen" style={{
            height: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
            color: 'white',
            gap: '2rem'
        }}>
            <h1 style={{
                fontSize: '2.5rem',
                marginBottom: '1rem',
                textShadow: '0 0 10px #e94560',
                fontFamily: 'Tamanegi, sans-serif',
                letterSpacing: '2px'
            }}>
                {error ? '接続できませんでした' : tournament ? '対戦の準備中' : gameMode === 'HOST' ? '対戦相手を待っています' : '接続中...'}
            </h1>

            {/* Status Display */}
            <div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1.5rem',
                padding: '2rem',
                background: 'rgba(0,0,0,0.3)',
                borderRadius: '10px',
                minWidth: '400px'
            }}>
                {/* Error State */}
                {error && (
                    <div style={{ color: '#ff6b6b', fontSize: '1.2rem', textAlign: 'center', fontFamily: 'Tamanegi, sans-serif' }}>
                        <p style={{ fontSize: '0.9rem', opacity: 0.7 }}>{error}</p>
                        <button type="button" onClick={handleRetry} style={{
                            fontSize: '1rem', padding: '0.8rem 2rem', marginTop: '0.5rem',
                            background: 'transparent', border: '1px solid #e94560', color: '#fff',
                            cursor: 'pointer', borderRadius: '4px', fontFamily: 'Tamanegi, sans-serif'
                        }}>
                            {gameMode === 'HOST' ? 'ルームを作り直す' : 'もう一度接続する'}
                        </button>
                    </div>
                )}

                {/* Connecting State */}
                {connecting && !error && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                        <div className="loading-spinner" style={{
                            width: '50px',
                            height: '50px',
                            border: '4px solid rgba(233, 69, 96, 0.3)',
                            borderTop: '4px solid #e94560',
                            borderRadius: '50%',
                            animation: 'spin 1s linear infinite'
                        }} />
                        <p style={{ opacity: 0.8, fontFamily: 'Tamanegi, sans-serif' }}>
                            {gameMode === 'HOST' ? 'ルームを作成中...' : 'ルームに接続中...'}
                        </p>
                    </div>
                )}

                {/* HOST: Waiting for opponent with Room ID */}
                {gameMode === 'HOST' && myId && !connecting && !connected && !error && !tournament && (
                    <>
                        {[
                            ['対戦用ID', adapterRef.current?.getBattleInvite(myId) ?? ''],
                            ['観戦用ID', myId],
                        ].map(([label, id]) => (
                            <div key={label} style={{ display: 'grid', gap: '0.4rem', justifyItems: 'center' }}>
                                <strong>{label}</strong>
                                <code style={{ userSelect: 'text', overflowWrap: 'anywhere' }}>{id}</code>
                                <button type="button" onClick={() => void handleCopy(id)}>
                                    {copied === id ? 'コピーしました' : `${label}をコピー`}
                                </button>
                            </div>
                        ))}

                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontFamily: 'Tamanegi, sans-serif' }}>
                            <input
                                type="checkbox"
                                checked={showHands}
                                onChange={(e) => handleShowHandsChange(e.target.checked)}
                            />
                            観戦者に手札を見せる
                        </label>

                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            marginTop: '1rem',
                            opacity: 0.7
                        }}>
                            <div className="loading-spinner" style={{
                                width: '20px',
                                height: '20px',
                                border: '2px solid rgba(233, 69, 96, 0.3)',
                                borderTop: '2px solid #e94560',
                                borderRadius: '50%',
                                animation: 'spin 1s linear infinite'
                            }} />
                            <span style={{ fontFamily: 'Tamanegi, sans-serif' }}>相手の接続を待っています...</span>
                        </div>
                    </>
                )}


                {/* トーナメント: ID は主催が相手に配る */}
                {gameMode === 'HOST' && tournament && myId && !connecting && !connected && !error && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', opacity: 0.8 }}>
                        <div className="loading-spinner" style={{
                            width: '20px', height: '20px', border: '2px solid rgba(233, 69, 96, 0.3)',
                            borderTop: '2px solid #e94560', borderRadius: '50%', animation: 'spin 1s linear infinite'
                        }} />
                        <span style={{ fontFamily: 'Tamanegi, sans-serif' }}>相手の接続を待っています...</span>
                    </div>
                )}

                {/* Connected State */}
                {connected && (
                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '1rem'
                    }}>
                        <p style={{ fontSize: '1.5rem', color: '#48bb78', fontFamily: 'Tamanegi, sans-serif' }}>✓ 接続完了！</p>
                        <p style={{ fontFamily: 'Tamanegi, sans-serif' }}>ゲームを開始します...</p>
                        {(gameMode === 'HOST' ? showHands : handsShownToSpectators) && (
                            <p style={{ fontSize: '0.85rem', opacity: 0.7, fontFamily: 'Tamanegi, sans-serif' }}>観戦者に手札を公開中</p>
                        )}
                    </div>
                )}

                {/* Player Class Info */}
                <div style={{
                    marginTop: '1rem',
                    padding: '0.5rem 1rem',
                    background: 'rgba(255,255,255,0.1)',
                    borderRadius: '4px',
                    fontSize: '0.9rem',
                    opacity: 0.7,
                    fontFamily: 'Tamanegi, sans-serif'
                }}>
                    クラス: {playerClass === 'SENKA' ? 'せんか' : playerClass === 'AJA' ? 'あじゃ' : playerClass === 'TSUBUMARU' ? 'つぶまる' : 'yoRuka'}
                </div>
            </div>

            {/* Back Button */}
            <button
                onClick={handleBack}
                style={{
                    fontSize: '1rem',
                    padding: '0.8rem 2rem',
                    background: 'transparent',
                    border: '1px solid #888',
                    color: '#888',
                    cursor: 'pointer',
                    transition: 'all 0.3s',
                    borderRadius: '4px',
                    marginTop: '1rem',
                    fontFamily: 'Tamanegi, sans-serif'
                }}
                onMouseOver={(e) => {
                    e.currentTarget.style.color = '#fff';
                    e.currentTarget.style.borderColor = '#fff';
                }}
                onMouseOut={(e) => {
                    e.currentTarget.style.color = '#888';
                    e.currentTarget.style.borderColor = '#888';
                }}
            >
                {tournament ? '棄権する' : '← タイトルに戻る'}
            </button>

            {/* CSS for spinner animation */}
            <style>{`
                @keyframes spin {
                    0% { transform: rotate(0deg); }
                    100% { transform: rotate(360deg); }
                }
            `}</style>
        </div>
    );
};
