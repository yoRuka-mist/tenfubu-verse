import React, { useState, useEffect, useRef } from 'react';
import { ClassType } from '../core/types';
import { P2PAdapter } from '../network/P2PAdapter';
import { NetworkAdapter } from '../network/types';
import { PEER_TIMEOUT_MS } from '../network/peerConfig';
import { WaitingBoard } from './WaitingBoard';
import { Icon } from '../ui/Icon';

interface LobbyScreenProps {
    gameMode: 'HOST' | 'JOIN';
    targetRoomId?: string;
    playerClass: ClassType;
    playerName?: string;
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
    playerName,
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

    const waitingForOpponent = gameMode === 'HOST' && !!myId && !connecting && !connected && !error;
    const battleInvite = waitingForOpponent && !tournament ? adapterRef.current?.getBattleInvite(myId) ?? '' : '';
    const title = error ? '接続できませんでした'
        : tournament ? 'トーナメント ・ 対戦の準備中'
        : gameMode === 'HOST' ? 'ルームマッチ ・ 部屋で待つ' : 'ルームマッチ ・ 部屋に入る';
    const status = error ? error
        : connected ? <>接続完了！ 対戦を始めます{(gameMode === 'HOST' ? showHands : handsShownToSpectators) && ' ・ 観戦者に手札を公開中'}</>
        : connecting ? (gameMode === 'HOST' ? '部屋を作っています…' : '部屋に入っています…')
        : '相手を待っています…';

    return (
        <WaitingBoard
            title={title}
            tone={error ? 'err' : 'room'}
            playerClass={playerClass}
            playerName={playerName}
            foe={{ state: connected ? 'ok' : error ? 'idle' : 'wait', label: connected ? '接続完了' : error ? '—' : 'さがし中' }}
            roomRow={battleInvite ? <>
                <div className="id">{battleInvite}</div>
                <button type="button" className={`v-btn${copied === battleInvite ? ' lit' : ''}`} onClick={() => void handleCopy(battleInvite)}>
                    <Icon name={copied === battleInvite ? 'check' : 'copy'} />{copied === battleInvite ? 'コピーしました' : '対戦用IDをコピー'}
                </button>
            </> : undefined}
            status={status}
            statusError={!!error}
            options={battleInvite ? <>
                <button type="button" className={`v-btn${copied === myId ? ' lit' : ''}`} onClick={() => void handleCopy(myId)}>
                    <Icon name={copied === myId ? 'check' : 'eye'} />{copied === myId ? 'コピーしました' : '観戦用IDをコピー'}
                </button>
                <button type="button" className={`v-btn${showHands ? ' lit' : ''}`} aria-pressed={showHands} onClick={() => handleShowHandsChange(!showHands)}>
                    <Icon name="eye" />観戦者に手札を{showHands ? '見せる' : '見せない'}
                </button>
            </> : undefined}
            actions={<>
                {error && (
                    <button type="button" className="v-btn retry lit" onClick={handleRetry}>
                        {gameMode === 'HOST' ? '部屋を作り直す' : 'もう一度入る'}
                    </button>
                )}
                <button type="button" className="v-btn" onClick={handleBack}>
                    {tournament ? '棄権する' : error ? 'もどる' : gameMode === 'HOST' ? '部屋を閉じる' : 'やめる'}
                </button>
            </>}
        />
    );
};
