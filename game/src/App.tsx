import { useState, useRef, useEffect, useCallback, useSyncExternalStore } from 'react';
import { TitleScreen } from './screens/TitleScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { MatchmakingScreen } from './screens/MatchmakingScreen';
import { GameScreen } from './screens/GameScreen';
import { RegisterScreen } from './screens/RegisterScreen';
import { LoginScreen } from './screens/LoginScreen';
import { ClassType, AIDifficulty, AudioSettings } from './core/types';
import { bgmPath, titleBgm } from './audio/bgmCatalog';
import { loadAudioSettings } from './audio/audioSettings';
import { NetworkAdapter } from './network/types';
import { TournamentScreen } from './screens/TournamentScreen';
import { TournamentHub } from './network/TournamentHub';
import { TournamentClient } from './network/TournamentClient';
import { RESULT_SHOW_MS, type TournamentSession, type TournamentSize, type TournamentView } from './network/tournament';
import { startPresence } from './firebase/presence';
import { signInAnonymousUser, onAuthStateChange, logOut, getCurrentUser } from './firebase/auth';
import { deckCloud } from './firebase/deckData';
import { moveGuestCoinsTo } from './core/leaderFrameStorage';
import { getOrCreatePlayerData } from './firebase/playerData';
import { setActiveClass } from './core/deckStorage';
import { loadCpuOpponent } from './ui/cpuOptions';
import { enterFullscreen, FULLSCREEN_MODE } from './core/fullscreen';
import { Icon } from './ui/Icon';

// Helper function to resolve asset paths with base URL for GitHub Pages deployment
const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

// MATCHMAKING_CPU: ランダムマッチの待機を続けたまま CPU と対戦している
type Screen = 'TITLE' | 'LOBBY' | 'MATCHMAKING' | 'MATCHMAKING_CPU' | 'GAME' | 'SPECTATE' |
                'REGISTER' | 'LOGIN' | 'TOURNAMENT';

/** ホームから大会を始める: 開く（主催）・参加・観戦 */
export type TournamentRequest =
    | { kind: 'host'; size: TournamentSize; showHands: boolean; playerClass: ClassType }
    | { kind: 'join'; id: string; playerClass: ClassType }
    | { kind: 'watch'; id: string };

const subscribeNothing = () => () => {};
const getNoTournament = (): TournamentView | undefined => undefined;
type GameMode = 'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'RANDOM_MATCH';

// Portrait mode detection hook
const useIsPortrait = () => {
    const [isPortrait, setIsPortrait] = useState(false);

    useEffect(() => {
        const checkOrientation = () => {
            // Only check on mobile devices (screen width < 1024 in portrait mode or touch device)
            const isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
            const isPortraitOrientation = window.innerHeight > window.innerWidth;
            setIsPortrait(isMobile && isPortraitOrientation);
        };

        checkOrientation();
        window.addEventListener('resize', checkOrientation);
        window.addEventListener('orientationchange', checkOrientation);

        return () => {
            window.removeEventListener('resize', checkOrientation);
            window.removeEventListener('orientationchange', checkOrientation);
        };
    }, []);

    return isPortrait;
};


/** 登録済みのアカウントなら、デッキとゲストのコインをアカウントに合わせる（ゲストは null） */
const startAccountSync = (uid: string | null): void => {
    void deckCloud.setUser(uid);
    if (uid) void moveGuestCoinsTo(uid);
};

function App() {
    const [currentScreen, setCurrentScreen] = useState<Screen>('TITLE');
    const [selectedClass, setSelectedClass] = useState<ClassType>('SENKA');
    const [gameMode, setGameMode] = useState<GameMode>('CPU');
    const [roomId, setRoomId] = useState<string>('');
    const [opponentClass, setOpponentClass] = useState<ClassType | undefined>(undefined);
    const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('NORMAL');

    // Firebase Auth: プレイヤーID
    const [playerId, setPlayerId] = useState<string | null>(null);
    const [isAnonymous, setIsAnonymous] = useState<boolean>(true);
    const [_userEmail, setUserEmail] = useState<string | null>(null);
    const [userId, setUserId] = useState<string | null>(null);
    const [authLoading, setAuthLoading] = useState<boolean>(true);

    // Turn timer setting (persisted to localStorage)
    const [timerEnabled, setTimerEnabled] = useState<boolean>(() => {
        const saved = localStorage.getItem('timerEnabled');
        return saved !== null ? JSON.parse(saved) : true;
    });

    // Player name state (persisted to localStorage)
    const [playerName, setPlayerName] = useState<string>(() => {
        return localStorage.getItem('playerName') || '';
    });

    // 相手のプレイヤー情報（ランクマッチ用）
    const [opponentPlayerId, setOpponentPlayerId] = useState<string | undefined>(undefined);
    const [opponentRating, setOpponentRating] = useState<number | undefined>(undefined);
    const [opponentName, setOpponentName] = useState<string | undefined>(undefined);

    // ゲームセッションID（GameScreenをリマウントさせるためのkey）
    const [gameSessionId, setGameSessionId] = useState<number>(0);

    // 戦闘終了後にホームタブに直接遷移するフラグ
    const [returnToHome, setReturnToHome] = useState<boolean>(false);

    // Portrait mode detection
    const isPortrait = useIsPortrait();

    // Shared network adapter for online play
    const networkAdapterRef = useRef<NetworkAdapter | null>(null);
    const [networkConnected, setNetworkConnected] = useState(false);

    // トーナメント: 大会の接続は画面を切り替えても切れないようここで持つ
    const [tournament, setTournament] = useState<{ session: TournamentSession; organizer: boolean } | null>(null);
    const tournamentView = useSyncExternalStore(tournament?.session.subscribe ?? subscribeNothing, tournament?.session.getView ?? getNoTournament);
    // 今の試合番号の決着を主催へ知らせたか（試合ごとに 1 回）
    const tournamentReportedRef = useRef<number>();
    // 試合の指示ごとにロビー・観戦の画面を作り直す
    const [tournamentOrderKey, setTournamentOrderKey] = useState(0);

    // Audio settings (shared across screens)
    const [audioSettings, setAudioSettings] = useState<AudioSettings>(loadAudioSettings);

    // Home card state (persisted to localStorage)
    const [homeCardId, setHomeCardId] = useState<string | null>(() => {
        return localStorage.getItem('homeCardId');
    });

    // メールアドレスからユーザーIDを抽出
    const extractUserId = (email: string | null): string | null => {
        if (!email) return null;
        // メールアドレスが{userId}@tenfubu-game.local形式の場合、userIdを抽出
        if (email.endsWith('@tenfubu-game.local')) {
            return email.replace('@tenfubu-game.local', '');
        }
        return null;
    };

    // Firebase Auth: 認証処理
    // アクセス中の人数と累計に載せる
    useEffect(() => startPresence(), []);

    useEffect(() => {
        // 認証タイムアウト: 10秒以内に認証が完了しなければLoading画面を解除
        const authTimeout = setTimeout(() => {
            if (authLoading) {
                console.warn('⚠️ Auth timeout - proceeding without authentication');
                setAuthLoading(false);
            }
        }, 10000);

        // 認証状態の監視
        const unsubscribe = onAuthStateChange(async (user) => {
            clearTimeout(authTimeout);
            console.log('🔐 Auth state changed:', {
                uid: user?.uid,
                email: user?.email,
                isAnonymous: user?.isAnonymous
            });

            if (user) {
                setPlayerId(user.uid);
                setIsAnonymous(user.isAnonymous);
                setUserEmail(user.email);
                setUserId(extractUserId(user.email));
                startAccountSync(user.isAnonymous ? null : user.uid);

                const extractedUserId = extractUserId(user.email);
                console.log('📝 State updated:', {
                    playerId: user.uid,
                    isAnonymous: user.isAnonymous,
                    userId: extractedUserId
                });

                // プレイヤーデータを取得/作成
                try {
                    // localStorageから現在のプレイヤー名を取得
                    const currentLocalName = localStorage.getItem('playerName') || '';
                    const playerData = await getOrCreatePlayerData(
                        user.uid,
                        extractedUserId || 'anonymous',
                        currentLocalName || 'プレイヤー'
                    );
                    // Firebaseからプレイヤー名を復元（ただし、ローカルに有効な名前がある場合は上書きしない）
                    // ローカルが空 or デフォルト値で、Firebaseに有効な名前がある場合のみ復元
                    if (playerData.playerName && playerData.playerName !== 'プレイヤー') {
                        if (!currentLocalName || currentLocalName === 'プレイヤー') {
                            setPlayerName(playerData.playerName);
                            localStorage.setItem('playerName', playerData.playerName);
                        }
                    }
                } catch (error) {
                    console.error('Failed to create player data:', error);
                }
            } else {
                // 未認証になった直後に旧 UID が残らないよう先にクリアしてから匿名認証を実行
                startAccountSync(null);
                setPlayerId(null);
                setIsAnonymous(true);
                setUserEmail(null);
                setUserId(null);
                try {
                    const anonymousUser = await signInAnonymousUser();
                    setPlayerId(anonymousUser.uid);
                    setIsAnonymous(true);
                    setUserEmail(null);
                    setUserId(null);
                    // localStorageから現在のプレイヤー名を取得
                    const currentLocalName = localStorage.getItem('playerName') || '';
                    const playerData = await getOrCreatePlayerData(
                        anonymousUser.uid,
                        'anonymous',
                        currentLocalName || 'プレイヤー'
                    );
                    // Firebaseからプレイヤー名を復元（ただし、ローカルに有効な名前がある場合は上書きしない）
                    if (playerData.playerName && playerData.playerName !== 'プレイヤー') {
                        if (!currentLocalName || currentLocalName === 'プレイヤー') {
                            setPlayerName(playerData.playerName);
                            localStorage.setItem('playerName', playerData.playerName);
                        }
                    }
                } catch (error) {
                    console.error('Failed to sign in:', error);
                }
            }
            setAuthLoading(false);
        });

        return () => {
            clearTimeout(authTimeout);
            unsubscribe();
        };
    }, []);

    // Save audio settings to localStorage whenever they change
    useEffect(() => {
        localStorage.setItem('audioSettings', JSON.stringify(audioSettings));
    }, [audioSettings]);

    // Update audio settings callback
    const updateAudioSettings = useCallback((newSettings: Partial<AudioSettings>) => {
        setAudioSettings(prev => ({ ...prev, ...newSettings }));
    }, []);

    // Lobby game start callback
    const handleLobbyGameStart = useCallback((adapter: NetworkAdapter, oppClass?: ClassType) => {
        networkAdapterRef.current = adapter;
        setNetworkConnected(true);
        if (oppClass) setOpponentClass(oppClass);
        setOpponentPlayerId(undefined);
        setOpponentRating(undefined);
        setOpponentName(undefined);
        // 新しいゲームセッションを開始（GameScreenをリマウント）
        setGameSessionId(prev => prev + 1);
        setCurrentScreen('GAME');
    }, []);

    // Matchmaking game start callback
    const handleMatchmakingGameStart = useCallback((
        adapter: NetworkAdapter,
        oppClass: ClassType,
        _isHost: boolean,
        oppPlayerId?: string,
        oppRating?: number,
        oppName?: string
    ) => {
        networkAdapterRef.current = adapter;
        setNetworkConnected(true);
        setOpponentClass(oppClass);
        setOpponentPlayerId(oppPlayerId);
        setOpponentRating(oppRating);
        setOpponentName(oppName);
        // 新しいゲームセッションを開始（GameScreenをリマウント）
        setGameSessionId(prev => prev + 1);
        setCurrentScreen('GAME');
    }, []);

    // ランダムマッチの待機をしながら CPU と対戦する・待機の板へ戻る（待機の通信は MatchmakingScreen が持ち続ける）
    const [waitingCpuClass, setWaitingCpuClass] = useState<ClassType | undefined>(undefined);
    const handleWaitingCpuStart = useCallback((difficulty: AIDifficulty) => {
        const pick = loadCpuOpponent();
        setWaitingCpuClass(pick === 'RANDOM' ? undefined : pick);
        setAiDifficulty(difficulty);
        setCurrentScreen('MATCHMAKING_CPU');
    }, []);
    const handleWaitingCpuLeave = useCallback(() => setCurrentScreen('MATCHMAKING'), []);

    // Rematching callback
    const handleRematching = useCallback((deckType: ClassType) => {
        if (networkAdapterRef.current) {
            networkAdapterRef.current.disconnect();
            networkAdapterRef.current = null;
        }
        setNetworkConnected(false);
        setOpponentClass(undefined);
        setOpponentPlayerId(undefined);
        setOpponentRating(undefined);
        setSelectedClass(deckType);
        // 結果の画面でクラスを変えて探し直したら、ホームの「使うデッキ」もそのクラスにする
        setActiveClass(deckType);
        setCurrentScreen('MATCHMAKING');
    }, []);

    // --- トーナメント ---
    const startTournament = useCallback((request: TournamentRequest) => {
        const name = playerName || 'プレイヤー';
        const session = request.kind === 'host'
            ? new TournamentHub(request.size, request.showHands, name, request.playerClass)
            : new TournamentClient(request.id, request.kind === 'join' ? { name, class: request.playerClass } : undefined);
        if (request.kind !== 'watch') setSelectedClass(request.playerClass);
        tournamentReportedRef.current = undefined;
        setTournament({ session, organizer: request.kind === 'host' });
        setReturnToHome(false);
        setCurrentScreen('TOURNAMENT');
    }, [playerName]);

    const disconnectMatch = useCallback(() => {
        networkAdapterRef.current?.disconnect();
        networkAdapterRef.current = null;
        setNetworkConnected(false);
    }, []);

    // 試合の選手として決着を知らせる（won: 自分の勝ち）。試合ごとに 1 回
    const reportTournamentResult = useCallback((won: boolean) => {
        const view = tournament?.session.getView();
        const order = view?.order;
        const match = order && view.bracket?.matches[order.match];
        if (!tournament || !view?.me || !order || order.kind === 'watch' || !match || match.winner !== null) return;
        if (tournamentReportedRef.current === order.match) return;
        const opponent = match.a === view.me ? match.b : match.a;
        if (!opponent) return;
        tournamentReportedRef.current = order.match;
        tournament.session.matchResult(order.match, won ? view.me : opponent);
    }, [tournament]);

    // 試合・観戦から表へ戻る。決着の前に選手が抜けたら棄権（相手の勝ち）
    const backToBracket = useCallback(() => {
        reportTournamentResult(false);
        disconnectMatch();
        setCurrentScreen('TOURNAMENT');
    }, [reportTournamentResult, disconnectMatch]);

    const leaveTournament = useCallback(() => {
        tournament?.session.close();
        setTournament(null);
        disconnectMatch();
        setCurrentScreen('TITLE');
        setReturnToHome(true);
        setRoomId('');
        setGameMode('CPU');
        setOpponentClass(undefined);
    }, [tournament, disconnectMatch]);

    useEffect(() => () => tournament?.session.close(), [tournament]);

    // 主催からの指示（部屋を作る・入る・観戦）で、その試合の画面へ自動で移る
    const tournamentOrder = tournamentView?.order;
    useEffect(() => {
        if (!tournamentOrder || !tournament) return;
        const view = tournament.session.getView();
        if (view.status !== 'running' || view.bracket?.matches[tournamentOrder.match]?.winner !== null) return;
        disconnectMatch();
        setOpponentClass(undefined);
        setTournamentOrderKey(key => key + 1);
        if (tournamentOrder.kind === 'watch') {
            setRoomId(tournamentOrder.spectateId);
            setCurrentScreen('SPECTATE');
            return;
        }
        tournamentReportedRef.current = undefined;
        setGameMode(tournamentOrder.kind === 'host' ? 'HOST' : 'JOIN');
        setRoomId(tournamentOrder.kind === 'join' ? tournamentOrder.invite : '');
        setCurrentScreen('LOBBY');
    }, [tournamentOrder, tournament, disconnectMatch]);

    // 試合が決まったら、結果を少し見せてから表へ戻る（始まる前に決まった時はすぐ）
    const orderDecided = !!tournamentOrder && tournamentView?.bracket?.matches[tournamentOrder.match]?.winner != null;
    useEffect(() => {
        if (!tournament || !orderDecided || currentScreen === 'TOURNAMENT') return;
        if (currentScreen !== 'LOBBY' && currentScreen !== 'GAME' && currentScreen !== 'SPECTATE') return;
        const timer = setTimeout(() => {
            disconnectMatch();
            setCurrentScreen('TOURNAMENT');
        }, currentScreen === 'LOBBY' ? 0 : RESULT_SHOW_MS);
        return () => clearTimeout(timer);
    }, [tournament, orderDecided, currentScreen, disconnectMatch]);

    const watchTournamentMatch = useCallback(() => {
        const order = tournament?.session.getView().order;
        if (order?.kind !== 'watch') return;
        setRoomId(order.spectateId);
        setTournamentOrderKey(key => key + 1);
        setCurrentScreen('SPECTATE');
    }, [tournament]);

    const tournamentGame = tournament && tournamentView?.order?.kind !== 'watch' ? { onResult: reportTournamentResult } : undefined;
    const tournamentLobby = tournament && tournamentView ? {
        showHands: tournamentView.showHands,
        onRoomReady: (invite: string, spectateId: string) => {
            const order = tournament.session.getView().order;
            if (order?.kind === 'host') tournament.session.matchReady(order.match, invite, spectateId);
        }
    } : undefined;

    // Title BGM management (plays on TITLE and CLASS_SELECT screens)
    const titleBgmRef = useRef<HTMLAudioElement | null>(null);
    const titleBgmInitialized = useRef(false);

    const titleTrack = titleBgm(audioSettings.streamingMode);
    useEffect(() => {
        // タイトル・ホームの曲。配信モードで曲が替わる時だけ作り直す（同じ曲なら流したまま）
        const track = titleTrack;
        if (!track) return;
        const audio = new Audio(encodeURI(getAssetUrl(bgmPath(track))));
        audio.loop = true;
        audio.volume = audioSettings.bgmEnabled ? audioSettings.bgm : 0;
        titleBgmRef.current = audio;
        titleBgmInitialized.current = true;

        return () => {
            audio.pause();
            audio.src = '';
            titleBgmRef.current = null;
        };
    }, [titleTrack?.file]);

    // Update BGM volume when audio settings change
    useEffect(() => {
        const audio = titleBgmRef.current;
        if (!audio || !titleBgmInitialized.current) return;

        audio.volume = audioSettings.bgmEnabled ? audioSettings.bgm : 0;

        if (!audioSettings.bgmEnabled) {
            audio.pause();
        } else if (audio.paused && (currentScreen === 'TITLE' || currentScreen === 'LOBBY' || currentScreen === 'MATCHMAKING' || currentScreen === 'TOURNAMENT')) {
            audio.play().catch(() => {});
        }
    }, [audioSettings.bgm, audioSettings.bgmEnabled, titleTrack?.file, currentScreen]);

    // Control BGM based on current screen
    useEffect(() => {
        const audio = titleBgmRef.current;
        if (!audio) return;

        if (currentScreen === 'TITLE' || currentScreen === 'LOBBY' || currentScreen === 'MATCHMAKING' || currentScreen === 'TOURNAMENT') {
            // Play title BGM on title, class select, match type select, and lobby screens if enabled
            if (audio.paused && audioSettings.bgmEnabled) {
                audio.play().catch(() => {
                    // Autoplay blocked, will play on user interaction
                });
            }
        } else {
            // Stop title BGM on other screens
            audio.pause();
            audio.currentTime = 0;
        }
    }, [currentScreen, audioSettings.bgmEnabled]);

    // Handle user interaction for autoplay policy
    useEffect(() => {
        const handleClick = () => {
            const audio = titleBgmRef.current;
            if (audio && audio.paused && audioSettings.bgmEnabled && (currentScreen === 'TITLE' || currentScreen === 'LOBBY' || currentScreen === 'MATCHMAKING' || currentScreen === 'TOURNAMENT')) {
                audio.play().catch(() => {});
            }
        };
        document.addEventListener('click', handleClick);
        return () => document.removeEventListener('click', handleClick);
    }, [currentScreen, audioSettings.bgmEnabled]);

    const handleTitleConfig = useCallback((mode: GameMode, id?: string, classType?: ClassType, aiDifficulty?: AIDifficulty, opponentClassType?: ClassType) => {
        setGameMode(mode);
        if (id) setRoomId(id);
        if (aiDifficulty) setAiDifficulty(aiDifficulty);
        setOpponentClass(opponentClassType);
        // ホーム画面からゲームを開始したら、returnToHomeフラグをリセット
        setReturnToHome(false);

        // クラスはホームの「使うデッキ」で決まっている（クラスだけを選ぶ画面は無い）
        if (classType) setSelectedClass(classType);
        if (mode === 'CPU') {
            // 新しいゲームセッションを開始（GameScreenをリマウント）
            setGameSessionId(prev => prev + 1);
            setCurrentScreen('GAME');
        } else if (mode === 'CASUAL_MATCH' || mode === 'RANKED_MATCH') {
            setCurrentScreen('MATCHMAKING');
        } else {
            // HOST/JOIN → 待機（部屋）へ
            setCurrentScreen('LOBBY');
        }
    }, []);

    const backToTitle = useCallback((toHomeScreen: boolean = false) => {
        // Disconnect network if connected
        if (networkAdapterRef.current) {
            networkAdapterRef.current.disconnect();
            networkAdapterRef.current = null;
        }
        setNetworkConnected(false);
        setCurrentScreen('TITLE');
        // 戦闘終了後はホーム画面に直接遷移
        setReturnToHome(toHomeScreen);
        // Reset state
        setRoomId('');
        setGameMode('CPU');
        setOpponentClass(undefined);
        setOpponentPlayerId(undefined);
        setOpponentRating(undefined);
    }, []);

    // ホームカード設定ハンドラー
    const handleSetHomeCard = useCallback((cardId: string) => {
        console.log('🎴 App handleSetHomeCard called with cardId:', cardId);
        setHomeCardId(cardId);
        localStorage.setItem('homeCardId', cardId);
        console.log('🎴 localStorage updated:', localStorage.getItem('homeCardId'));
    }, []);

    // アカウント関連のハンドラー
    const handleNavigateToRegister = useCallback(() => {
        setCurrentScreen('REGISTER');
    }, []);

    const handleNavigateToLogin = useCallback(() => {
        setCurrentScreen('LOGIN');
    }, []);

    const handleRegisterSuccess = useCallback(() => {
        // ゲストのまま登録した時は uid が変わらず、認証の知らせが来ないので、ここで登録済みに切り替える
        const user = getCurrentUser();
        if (user && !user.isAnonymous) {
            const id = extractUserId(user.email);
            setPlayerId(user.uid);
            setIsAnonymous(false);
            setUserEmail(user.email);
            setUserId(id);
            startAccountSync(user.uid);
            void getOrCreatePlayerData(user.uid, id || 'anonymous', localStorage.getItem('playerName') || 'プレイヤー')
                .catch(error => console.error('Failed to update player data:', error));
        }
        // 登録成功 → 設定画面またはタイトル画面に戻る
        setCurrentScreen('TITLE');
    }, []);

    const handleLoginSuccess = useCallback(() => {
        // ログイン成功 → タイトル画面に戻る
        setCurrentScreen('TITLE');
    }, []);

    const handleLogout = useCallback(async () => {
        try {
            await logOut();
            // ログアウト後は自動的に匿名認証される（onAuthStateChangeで処理）
            setCurrentScreen('TITLE');
        } catch (error) {
            console.error('Failed to logout:', error);
        }
    }, []);

    const backFromRegister = useCallback(() => {
        setCurrentScreen('TITLE');
    }, []);

    const backFromLogin = useCallback(() => {
        setCurrentScreen('TITLE');
    }, []);

    // 認証完了までローディング表示
    if (authLoading) {
        return (
            <div style={{
                width: '100vw',
                height: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
                color: 'white',
                fontSize: '1.5rem',
                fontWeight: 'bold'
            }}>
                Loading...
            </div>
        );
    }

    return (
        <div className="app-container" style={{ userSelect: 'none' }}>
            {/* Portrait mode overlay - asks user to rotate device */}
            {isPortrait && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: '100vw',
                    height: '100dvh',
                    background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 99999,
                    color: 'white',
                    textAlign: 'center',
                    padding: 20
                }}>
                    {/* Rotate icon */}
                    <div style={{
                        fontSize: '4rem',
                        marginBottom: 20,
                        animation: 'rotatePhone 2s ease-in-out infinite'
                    }}>
                        📱
                    </div>
                    <h2 style={{
                        fontSize: '1.5rem',
                        fontWeight: 'bold',
                        marginBottom: 10,
                        textShadow: '0 2px 4px rgba(0,0,0,0.5)'
                    }}>
                        横画面でプレイしてください
                    </h2>
                    <p style={{
                        fontSize: '1rem',
                        opacity: 0.8,
                        maxWidth: 280
                    }}>
                        端末を横向きに回転させてください
                    </p>
                    {FULLSCREEN_MODE === 'api' && <button type="button" className="fs-start" onClick={() => void enterFullscreen()}><Icon name="expand" />全画面ではじめる</button>}
                    <style>{`
                        @keyframes rotatePhone {
                            0%, 100% { transform: rotate(0deg); }
                            25% { transform: rotate(-30deg); }
                            75% { transform: rotate(30deg); }
                        }
                    `}</style>
                </div>
            )}

            {currentScreen === 'TITLE' && (
                <TitleScreen
                    onStartConfig={handleTitleConfig}
                    onSpectate={id => {
                        setRoomId(id);
                        setCurrentScreen('SPECTATE');
                    }}
                    onTournament={startTournament}
                    audioSettings={audioSettings}
                    onAudioSettingsChange={updateAudioSettings}
                    playerId={playerId}
                    onSetHomeCard={handleSetHomeCard}
                    homeCardId={homeCardId}
                    isAnonymous={isAnonymous}
                    userId={userId}
                    currentPlayerName={playerName}
                    onPlayerNameUpdate={(newName) => {
                        setPlayerName(newName);
                        localStorage.setItem('playerName', newName);
                    }}
                    onNavigateToRegister={handleNavigateToRegister}
                    onNavigateToLogin={handleNavigateToLogin}
                    onLogout={handleLogout}
                    timerEnabled={timerEnabled}
                    onTimerEnabledChange={(enabled) => {
                        setTimerEnabled(enabled);
                        localStorage.setItem('timerEnabled', JSON.stringify(enabled));
                    }}
                    returnToHome={returnToHome}
                />
            )}
            {currentScreen === 'LOBBY' && (
                <LobbyScreen
                    key={tournament ? `t${tournamentOrderKey}` : 'room'}
                    gameMode={gameMode as 'HOST' | 'JOIN'}
                    targetRoomId={roomId}
                    playerClass={selectedClass}
                    playerName={playerName || 'プレイヤー'}
                    onGameStart={handleLobbyGameStart}
                    onBack={tournament ? backToBracket : () => backToTitle(true)}
                    tournament={tournamentLobby}
                />
            )}
            {(currentScreen === 'MATCHMAKING' || currentScreen === 'MATCHMAKING_CPU') && (
                <MatchmakingScreen
                    matchType={gameMode === 'CASUAL_MATCH' ? 'casual' : 'ranked'}
                    playerClass={selectedClass}
                    playerName={playerName || 'プレイヤー'}
                    playerId={playerId}
                    onGameStart={handleMatchmakingGameStart}
                    onCancel={() => backToTitle(true)}
                    onStartCpu={handleWaitingCpuStart}
                    renderCpu={currentScreen !== 'MATCHMAKING_CPU' ? undefined : waitingChip => (
                        <GameScreen
                            playerClass={selectedClass}
                            opponentType="CPU"
                            gameMode="CPU"
                            onLeave={handleWaitingCpuLeave}
                            opponentClass={waitingCpuClass}
                            aiDifficulty={aiDifficulty}
                            playerName={playerName || 'プレイヤー'}
                            timerEnabled={timerEnabled}
                            playerId={playerId}
                            waitingChip={waitingChip}
                        />
                    )}
                />
            )}
            {currentScreen === 'GAME' && (
                <GameScreen
                    key={gameSessionId}
                    playerClass={selectedClass}
                    opponentType={gameMode === 'CPU' ? 'CPU' : 'ONLINE'}
                    gameMode={gameMode}
                    targetRoomId={roomId}
                    onLeave={tournament ? backToBracket : () => backToTitle(true)}
                    onRematching={handleRematching}
                    networkAdapter={networkAdapterRef.current}
                    networkConnected={networkConnected}
                    opponentClass={opponentClass}
                    aiDifficulty={aiDifficulty}
                    playerName={playerName || 'プレイヤー'}
                    timerEnabled={gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH' ? true : timerEnabled}
                    playerId={playerId}
                    opponentPlayerId={opponentPlayerId}
                    opponentRating={opponentRating}
                    opponentName={opponentName}
                    tournament={tournamentGame}
                />
            )}
            {currentScreen === 'SPECTATE' && (
                tournament
                    ? <GameScreen key={`t${tournamentOrderKey}`} gameMode="SPECTATE" targetRoomId={roomId} onLeave={backToBracket} backLabel="トーナメント表へ" />
                    : <GameScreen gameMode="SPECTATE" targetRoomId={roomId} onLeave={() => backToTitle(true)} />
            )}
            {currentScreen === 'TOURNAMENT' && tournament && tournamentView && (
                <TournamentScreen
                    view={tournamentView}
                    isOrganizer={tournament.organizer}
                    onWatch={tournamentView.order?.kind === 'watch' ? watchTournamentMatch : undefined}
                    onLeave={leaveTournament}
                />
            )}
            {currentScreen === 'REGISTER' && (
                <RegisterScreen
                    onRegisterSuccess={handleRegisterSuccess}
                    onBack={backFromRegister}
                />
            )}
            {currentScreen === 'LOGIN' && (
                <LoginScreen
                    onLoginSuccess={handleLoginSuccess}
                    onBack={backFromLogin}
                />
            )}
        </div>
    );
}

export default App;
