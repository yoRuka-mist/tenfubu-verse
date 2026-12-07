import React, { useState, useEffect, useRef } from 'react';
import { AudioSettings, ClassType, AIDifficulty } from '../core/types';
import { GalleryCardListScreen } from './GalleryCardListScreen';
import { GalleryCardDetailScreen } from './GalleryCardDetailScreen';
import { GalleryRelatedCardScreen } from './GalleryRelatedCardScreen';
import { MOCK_CARDS, SENKA_DECK_TEMPLATE, AJA_DECK_TEMPLATE, YORUKA_DECK_TEMPLATE, TSUBUMARU_DECK_TEMPLATE } from '../core/engine';
import { getAllClassRatings, updatePlayerName, getAllClassRankings, RankingEntry } from '../firebase/playerData';
import { getRankFromRating, RANK_DISPLAY_NAMES, ClassRating, RankType } from '../firebase/rating';
import { parseBattleInvite } from '../network/peerConfig';
import { parseTournamentId, type TournamentSize } from '../network/tournament';
import type { TournamentRequest } from '../App';
import { HomeIcon, type HomeIconName } from './HomeIcons';
import './TitleScreen.css';

// Helper function to resolve asset paths with base URL for GitHub Pages deployment
const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

// App Version
const APP_VERSION = 'Ver 1.2';

// Base dimensions for scaling
const BASE_WIDTH = 1280;
const BASE_HEIGHT = 720;

// Leader Images
const azyaLeaderImg = getAssetUrl('/leaders/azya_leader.png');
const senkaLeaderImg = getAssetUrl('/leaders/senka_leader.png');
const yorukaLeaderImg = getAssetUrl('/leaders/yoRuka_leader.png');
const tsubumaruLeaderImg = getAssetUrl('/leaders/tsubumaru_leader.png');

// ホームで並べるクラス（名前・色・リーダーの絵）
const HOME_CLASSES: { id: ClassType; name: string; color: string; img: string }[] = [
    { id: 'SENKA', name: '盞華', color: '#e94560', img: senkaLeaderImg },
    { id: 'AJA', name: 'あじゃ', color: '#45a2e9', img: azyaLeaderImg },
    { id: 'YORUKA', name: 'Y', color: '#a855f7', img: yorukaLeaderImg },
    { id: 'TSUBUMARU', name: 'つぶまる', color: '#4ade80', img: tsubumaruLeaderImg },
];

// ランクの色
const RANK_COLORS: Record<RankType, string> = {
    BRONZE: '#cd7f32',
    SILVER: '#c0c0c0',
    GOLD: '#ffd700',
    PLATINUM: '#e5e4e2',
    DIAMOND: '#b9f2ff',
    MASTER: '#ff4500',
};

// メニュー項目の型
type MenuTab = 'solo' | 'room' | 'random' | 'home' | 'ranking' | 'gallery' | 'settings';

// ギャラリーのビューステート
type GalleryView = 'class' | 'card-list' | 'card-detail' | 'related-card';

// モードを選ぶ板（ひとりで遊ぶ・ルームマッチ・ランダムマッチ）。見た目は TitleScreen.css の .home-mode
const ModePanel: React.FC<{
    color: string;
    tilt: number; // 置く場所に合わせた傾き（度）
    icon: HomeIconName;
    title: string;
    onClick: () => void;
    disabled?: boolean;
    children: React.ReactNode;
}> = ({ color, tilt, icon, title, onClick, disabled, children }) => (
    <div
        className={`home-mode${disabled ? ' is-disabled' : ''}`}
        style={{ '--c': disabled ? '#6b7280' : color, '--tilt': `${tilt}deg` } as React.CSSProperties}
        onClick={disabled ? undefined : onClick}
    >
        <div className="home-mode-medal"><HomeIcon name={icon} /></div>
        <h3>{title}</h3>
        <p>{children}</p>
    </div>
);

interface TitleScreenProps {
    onStartConfig: (mode: 'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'RANDOM_MATCH', roomId?: string, classType?: ClassType, aiDifficulty?: AIDifficulty, opponentClass?: ClassType) => void;
    onSpectate: (roomId: string) => void;
    onTournament?: (request: TournamentRequest) => void; // トーナメント（開く・参加・観戦）
    audioSettings: AudioSettings;
    onAudioSettingsChange: (settings: Partial<AudioSettings>) => void;
    playerId?: string | null; // 将来的にレート表示等で使用予定
    onSetHomeCard?: (cardId: string) => void; // ホームカード設定用
    homeCardId?: string | null; // ホームカードID
    isAnonymous?: boolean; // ユーザーが匿名かどうか
    userId?: string | null; // ユーザーID
    currentPlayerName?: string; // 現在のプレイヤー名
    onPlayerNameUpdate?: (newName: string) => void; // プレイヤー名更新のコールバック
    onNavigateToRegister?: () => void; // アカウント登録画面への遷移
    onNavigateToLogin?: () => void; // ログイン画面への遷移
    onNavigateToProfile?: () => void; // プロフィール設定画面への遷移（削除予定）
    onLogout?: () => void; // ログアウト処理
    returnToHome?: boolean; // 戦闘終了後にホームタブに直接遷移するフラグ
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
    onStartConfig,
    onSpectate,
    onTournament,
    audioSettings,
    onAudioSettingsChange,
    playerId,
    onSetHomeCard,
    homeCardId = null,
    isAnonymous = true,
    userId = null,
    currentPlayerName = 'プレイヤー',
    onPlayerNameUpdate,
    onNavigateToRegister,
    onNavigateToLogin,
    onNavigateToProfile: _onNavigateToProfile,
    onLogout,
    returnToHome = false
}) => {
    // 画面フェーズ: 'title' = GAME START画面, 'home' = ホーム画面
    // returnToHomeがtrueの場合、直接ホーム画面を表示
    const [phase, setPhase] = useState<'title' | 'home'>(returnToHome ? 'home' : 'title');
    const [titleAnimating, setTitleAnimating] = useState(false);

    // デバッグ用：設定タブの状態を確認
    useEffect(() => {
        console.log('👤 TitleScreen auth state:', { isAnonymous, userId });
    }, [isAnonymous, userId]);

    // デバッグ用：ホームカードIDの変更を確認
    useEffect(() => {
        console.log('🎴 TitleScreen homeCardId changed:', homeCardId);
    }, [homeCardId]);

    // ホームカード未設定時のランダム表示用（マウント時に一度だけ抽選）
    const [randomCardId] = useState<string>(() => {
        const randomIndex = Math.floor(Math.random() * MOCK_CARDS.length);
        return MOCK_CARDS[randomIndex].id;
    });

    // ホーム画面の状態
    const [activeTab, setActiveTab] = useState<MenuTab>('home');
    const [displayedTab, setDisplayedTab] = useState<MenuTab>('home'); // 実際に表示されているタブ（フェード用）
    const [isFading, setIsFading] = useState(false); // タブ切り替えのフェードアニメーション用
    const [showJoinInput, setShowJoinInput] = useState(false);
    const [joinId, setJoinId] = useState('');
    const [joinNotice, setJoinNotice] = useState('');
    const trimmedJoinId = joinId.trim();
    // トーナメントのパネル: 人数・観戦者に手札を見せる（ルームマッチと同じ設定を覚える）・大会の ID
    const [showTournament, setShowTournament] = useState(false);
    const [tournamentSize, setTournamentSize] = useState<TournamentSize>(4);
    const [tournamentShowHands, setTournamentShowHands] = useState(() => {
        try { return localStorage.getItem('spectatorShowHands') !== '0'; } catch { return true; }
    });
    const [tournamentId, setTournamentId] = useState('');
    const [tournamentNotice, setTournamentNotice] = useState('');
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

    // ギャラリーの状態
    const [galleryView, setGalleryView] = useState<GalleryView>('class');
    const [selectedGalleryClass, setSelectedGalleryClass] = useState<ClassType | null>(null);
    const [selectedGalleryCard, setSelectedGalleryCard] = useState<string | null>(null);
    const [galleryRelatedCardIds, setGalleryRelatedCardIds] = useState<string[]>([]);
    const [galleryAllCardIds, setGalleryAllCardIds] = useState<string[]>([]); // 現在のクラスの全カードID（コスト順）

    // クラス選択の状態
    const [showingClassSelect, setShowingClassSelect] = useState(false);
    const [classSelectMode, setClassSelectMode] = useState<'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'TOURNAMENT_HOST' | 'TOURNAMENT_JOIN'>('CPU');
    const [classSelectDifficulty, setClassSelectDifficulty] = useState<AIDifficulty>('NORMAL');
    const [classRatings, setClassRatings] = useState<Partial<Record<ClassType, ClassRating>>>({});

    // CPU戦用：プレイヤーとCPUのクラス選択状態
    const [selectedPlayerClass, setSelectedPlayerClass] = useState<ClassType | null>(null);
    const [selectedOpponentClass, setSelectedOpponentClass] = useState<ClassType | 'RANDOM' | null>('RANDOM');
    const [loadingRatings, setLoadingRatings] = useState(false);

    // カード回転の状態
    const [cardRotation, setCardRotation] = useState(25); // Y軸回転角度
    const [isDragging, setIsDragging] = useState(false);
    const [isAutoRotating, setIsAutoRotating] = useState(false);
    const dragStartX = useRef(0);
    const dragStartRotation = useRef(0);
    const lastMoveTime = useRef(0);
    const lastMoveX = useRef(0);
    const velocityRef = useRef(0);
    const inertiaAnimationRef = useRef<number | null>(null);
    const autoRotationRef = useRef<number | null>(null);
    const lastInteractionTime = useRef(Date.now());

    // プレイヤー名編集の状態
    const [isEditingPlayerName, setIsEditingPlayerName] = useState(false);
    const [editPlayerName, setEditPlayerName] = useState(currentPlayerName);
    const [playerNameError, setPlayerNameError] = useState('');
    const [playerNameLoading, setPlayerNameLoading] = useState(false);

    // ランキングの状態
    const [rankingData, setRankingData] = useState<Record<ClassType, RankingEntry[]>>({
        SENKA: [],
        AJA: [],
        YORUKA: [],
        TSUBUMARU: [],
    });
    const [rankingLoading, setRankingLoading] = useState(false);
    const [rankingError, setRankingError] = useState('');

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

    // レーティング取得（ランクマッチ用）
    useEffect(() => {
        const fetchRatings = async () => {
            if (!playerId) {
                setLoadingRatings(false);
                return;
            }
            setLoadingRatings(true);
            try {
                const ratings = await getAllClassRatings(playerId);
                setClassRatings(ratings);
            } catch (error) {
                console.error('Failed to fetch class ratings:', error);
            } finally {
                setLoadingRatings(false);
            }
        };
        fetchRatings();
    }, [playerId]);

    // ランキングデータ取得（ランキングタブ表示時）
    useEffect(() => {
        const fetchRankings = async () => {
            if (displayedTab !== 'ranking') return;

            setRankingLoading(true);
            setRankingError('');
            try {
                const data = await getAllClassRankings(5);
                setRankingData(data);
            } catch (error) {
                console.error('Failed to fetch rankings:', error);
                setRankingError('ランキングの取得に失敗しました');
            } finally {
                setRankingLoading(false);
            }
        };
        fetchRankings();
    }, [displayedTab]);

    // タイトル→ホームへの遷移
    // 決定: 文字はその場に残し、光が脈打って広がってから静かに消える（約 1.4 秒）
    const handleGameStart = () => {
        if (titleAnimating) return;
        setTitleAnimating(true);
        setTimeout(() => {
            setPhase('home');
            setTitleAnimating(false);
        }, 1400);
    };

    // タブ切り替えハンドラー（クロスフェードアニメーション付き）
    const handleTabChange = (newTab: MenuTab) => {
        if (newTab === activeTab || isFading) return; // 同じタブまたはフェード中は無視

        // タブボタンの状態は即座に切り替え
        setActiveTab(newTab);

        // フェードアウト開始
        setIsFading(true);

        // 150ms後に表示タブを切り替え、同時にフェードイン開始
        setTimeout(() => {
            setDisplayedTab(newTab);
            setIsFading(false); // 新しいコンテンツと同時にフェードイン開始
        }, 150);
    };

    // 角度を0~360度の範囲に正規化
    const normalizeRotation = (rotation: number): number => {
        const normalized = rotation % 360;
        return normalized < 0 ? normalized + 360 : normalized;
    };

    // 慣性アニメーションをクリア
    const clearInertiaAnimation = () => {
        if (inertiaAnimationRef.current !== null) {
            cancelAnimationFrame(inertiaAnimationRef.current);
            inertiaAnimationRef.current = null;
        }
    };

    // 自動回転をクリア
    const clearAutoRotation = () => {
        if (autoRotationRef.current !== null) {
            cancelAnimationFrame(autoRotationRef.current);
            autoRotationRef.current = null;
        }
        setIsAutoRotating(false);
    };

    // 自動回転を開始
    const startAutoRotation = () => {
        clearAutoRotation();
        setIsAutoRotating(true);

        const rotationSpeed = 0.2; // 回転速度（度/フレーム）

        const rotate = () => {
            setCardRotation(prev => normalizeRotation(prev + rotationSpeed));
            autoRotationRef.current = requestAnimationFrame(rotate);
        };

        autoRotationRef.current = requestAnimationFrame(rotate);
    };

    // カードドラッグ処理
    const handleMouseDown = (e: React.MouseEvent) => {
        clearInertiaAnimation();
        clearAutoRotation();
        lastInteractionTime.current = Date.now();
        setIsDragging(true);
        dragStartX.current = e.clientX;
        dragStartRotation.current = cardRotation;
        lastMoveTime.current = Date.now();
        lastMoveX.current = e.clientX;
        velocityRef.current = 0;
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging) return;

        const currentTime = Date.now();
        const deltaTime = currentTime - lastMoveTime.current;
        const deltaX = e.clientX - lastMoveX.current;

        // 速度を計算（ピクセル/ミリ秒）
        if (deltaTime > 0) {
            velocityRef.current = deltaX / deltaTime;
        }

        const delta = e.clientX - dragStartX.current;
        const newRotation = dragStartRotation.current + delta * 0.5;
        setCardRotation(normalizeRotation(newRotation));

        lastMoveTime.current = currentTime;
        lastMoveX.current = e.clientX;
    };

    const handleMouseUp = () => {
        setIsDragging(false);
        lastInteractionTime.current = Date.now();

        // 慣性アニメーション開始
        let currentVelocity = velocityRef.current * 0.5; // 回転速度に変換
        const friction = 0.95; // 摩擦係数
        const minVelocity = 0.1; // 最小速度閾値

        const animate = () => {
            if (Math.abs(currentVelocity) > minVelocity) {
                setCardRotation(prev => normalizeRotation(prev + currentVelocity));
                currentVelocity *= friction;
                inertiaAnimationRef.current = requestAnimationFrame(animate);
            } else {
                inertiaAnimationRef.current = null;
                lastInteractionTime.current = Date.now(); // 慣性終了時も更新
            }
        };

        if (Math.abs(currentVelocity) > minVelocity) {
            animate();
        }
    };

    // コンポーネントアンマウント時にアニメーションをクリア
    useEffect(() => {
        return () => {
            clearInertiaAnimation();
            clearAutoRotation();
        };
    }, []);

    // 2秒間非アクティブ時に自動回転開始
    useEffect(() => {
        if (activeTab !== 'home') return;

        const checkInterval = setInterval(() => {
            const timeSinceLastInteraction = Date.now() - lastInteractionTime.current;
            if (timeSinceLastInteraction >= 2000 && !isDragging && !inertiaAnimationRef.current && !isAutoRotating) {
                startAutoRotation();
            }
        }, 100);

        return () => clearInterval(checkInterval);
    }, [activeTab, isDragging, isAutoRotating]);

    // プレイヤー名更新ハンドラー
    const handlePlayerNameUpdate = async () => {
        setPlayerNameError('');

        // バリデーション
        if (!editPlayerName.trim()) {
            setPlayerNameError('プレイヤー名を入力してください');
            return;
        }

        if (editPlayerName.length > 20) {
            setPlayerNameError('プレイヤー名は20文字以内にしてください');
            return;
        }

        if (!playerId) {
            setPlayerNameError('ログインしていません');
            return;
        }

        setPlayerNameLoading(true);

        try {
            await updatePlayerName(playerId, editPlayerName.trim());
            // 成功時はコールバックで親コンポーネントに通知
            onPlayerNameUpdate?.(editPlayerName.trim());
            setIsEditingPlayerName(false);
            setPlayerNameError('');
        } catch (err: any) {
            console.error('Failed to update player name:', err);
            setPlayerNameError('プレイヤー名の更新に失敗しました');
        } finally {
            setPlayerNameLoading(false);
        }
    };

    // プレイヤー名編集開始
    const handleStartEditPlayerName = () => {
        setEditPlayerName(currentPlayerName);
        setPlayerNameError('');
        setIsEditingPlayerName(true);
    };

    // プレイヤー名編集キャンセル
    const handleCancelEditPlayerName = () => {
        setEditPlayerName(currentPlayerName);
        setPlayerNameError('');
        setIsEditingPlayerName(false);
    };

    // Enterキーで更新
    const handlePlayerNameKeyPress = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !playerNameLoading) {
            handlePlayerNameUpdate();
        } else if (e.key === 'Escape') {
            handleCancelEditPlayerName();
        }
    };

    // ランダムマッチタイプ選択
    const handleMatchTypeSelect = (matchType: 'casual' | 'ranked') => {
        if (matchType === 'casual') {
            handleStartClassSelect('CASUAL_MATCH');
        } else {
            handleStartClassSelect('RANKED_MATCH');
        }
    };

    // ログアウト確認
    const handleLogoutClick = () => {
        setShowLogoutConfirm(true);
    };

    const handleLogoutConfirm = () => {
        setShowLogoutConfirm(false);
        if (onLogout) {
            onLogout();
        }
    };

    const handleLogoutCancel = () => {
        setShowLogoutConfirm(false);
    };

    // ギャラリー関連のハンドラー
    const handleGalleryClassSelect = (classType: ClassType) => {
        setSelectedGalleryClass(classType);

        // デッキテンプレートを取得してコスト順でソート
        const template = classType === 'SENKA' ? SENKA_DECK_TEMPLATE :
                        classType === 'AJA' ? AJA_DECK_TEMPLATE :
                        classType === 'TSUBUMARU' ? TSUBUMARU_DECK_TEMPLATE : YORUKA_DECK_TEMPLATE;

        // トークンを除外してカードデータを取得
        const cardIds = template
            .filter(entry => !entry.cardId.startsWith('TOKEN_'))
            .map(entry => ({
                cardId: entry.cardId,
                cost: MOCK_CARDS.find(c => c.id === entry.cardId)?.cost || 0
            }))
            .sort((a, b) => a.cost - b.cost) // コスト順でソート
            .map(item => item.cardId);

        setGalleryAllCardIds(cardIds);
        setGalleryView('card-list');
    };

    const handleGalleryCardSelect = (cardId: string) => {
        setSelectedGalleryCard(cardId);
        setGalleryView('card-detail');
    };

    const handleGalleryCardNavigate = (direction: 'prev' | 'next') => {
        if (!selectedGalleryCard || galleryAllCardIds.length === 0) return;

        const currentIndex = galleryAllCardIds.indexOf(selectedGalleryCard);
        if (currentIndex === -1) return;

        let newIndex: number;
        if (direction === 'prev') {
            newIndex = currentIndex === 0 ? galleryAllCardIds.length - 1 : currentIndex - 1;
        } else {
            newIndex = currentIndex === galleryAllCardIds.length - 1 ? 0 : currentIndex + 1;
        }

        setSelectedGalleryCard(galleryAllCardIds[newIndex]);
    };

    const handleGalleryRelatedCardOpen = (parentCardId: string) => {
        const parentCard = MOCK_CARDS.find(c => c.id === parentCardId);
        if (parentCard && parentCard.relatedCards && parentCard.relatedCards.length > 0) {
            setSelectedGalleryCard(parentCardId);
            setGalleryRelatedCardIds(parentCard.relatedCards);
            setGalleryView('related-card');
        }
    };

    const handleBackFromCardDetail = () => {
        setSelectedGalleryCard(null);
        setGalleryView('card-list');
    };

    const handleBackFromRelatedCard = () => {
        setGalleryRelatedCardIds([]);
        setGalleryView('card-detail');
    };

    // クラス選択の開始ハンドラー
    const handleStartClassSelect = (mode: 'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'TOURNAMENT_HOST' | 'TOURNAMENT_JOIN', roomId?: string, aiDifficulty?: AIDifficulty) => {
        setClassSelectMode(mode);
        if (roomId) {
            setJoinId(roomId);
        }
        if (aiDifficulty) {
            setClassSelectDifficulty(aiDifficulty);
        }
        // CPU戦の場合、選択状態をリセット
        if (mode === 'CPU') {
            setSelectedPlayerClass(null);
            setSelectedOpponentClass('RANDOM');
        }
        setShowingClassSelect(true);
    };

    // クラス選択完了ハンドラー（非CPU戦用：1クラス選択で即開始）
    const handleClassSelected = (classType: ClassType) => {
        setShowingClassSelect(false);
        if (classSelectMode === 'TOURNAMENT_HOST' || classSelectMode === 'TOURNAMENT_JOIN') {
            onTournament?.(classSelectMode === 'TOURNAMENT_HOST'
                ? { kind: 'host', size: tournamentSize, showHands: tournamentShowHands, playerClass: classType }
                : { kind: 'join', id: tournamentId.trim(), playerClass: classType });
            setShowTournament(false);
            setShowJoinInput(false);
            return;
        }
        const roomIdToPass = classSelectMode === 'JOIN' ? trimmedJoinId : undefined;
        const difficultyToPass = classSelectMode === 'CPU' ? classSelectDifficulty : undefined;
        onStartConfig(classSelectMode, roomIdToPass, classType, difficultyToPass);
        setShowJoinInput(false);
    };

    // CPU戦用：ゲームスタートハンドラー
    const handleCpuGameStart = () => {
        if (!selectedPlayerClass) return;

        // CPUのクラスを決定（ランダムの場合はランダムに選択）
        let opponentClassResult: ClassType;
        if (selectedOpponentClass === 'RANDOM') {
            const classes: ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'];
            opponentClassResult = classes[Math.floor(Math.random() * classes.length)];
        } else if (selectedOpponentClass) {
            opponentClassResult = selectedOpponentClass;
        } else {
            return;
        }

        setShowingClassSelect(false);
        onStartConfig('CPU', undefined, selectedPlayerClass, classSelectDifficulty, opponentClassResult);
        setShowJoinInput(false);
    };

    // クラス選択をキャンセル
    const handleCancelClassSelect = () => {
        setShowingClassSelect(false);
    };

    // ギャラリータブが変更された時にリセット
    useEffect(() => {
        if (activeTab !== 'gallery') {
            setGalleryView('class');
            setSelectedGalleryClass(null);
            setSelectedGalleryCard(null);
            setGalleryRelatedCardIds([]);
        }
    }, [activeTab]);

    // Scaled sizes
    const titleFontSize = 9 * scale;

    // タイトル画面 (GAME START)
    if (phase === 'title') {
        return (
            <div
                className="screen title-screen"
                onClick={handleGameStart}
                style={{
                    height: '100dvh',
                    width: '100vw',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                    color: 'white',
                    cursor: 'pointer'
                }}
            >
                {/* Background */}
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundImage: `url(${getAssetUrl('/title/background.png')})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    zIndex: 0
                }} />
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                    zIndex: -1
                }} />
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(0, 0, 0, 0.3)',
                    zIndex: 1
                }} />

                {/* Title */}
                <div style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    animation: titleAnimating ? 'titleFadeAway 0.55s ease-in 0.85s both' : 'none',
                }}>
                    <div style={{ position: 'relative', marginBottom: `${2 * scale}rem` }}>
                        {/* 決定時に、同じ文字の光が中心から脈打って広がる（2 回） */}
                        {titleAnimating && [0, 0.32].map((delay) => (
                            <div
                                key={delay}
                                aria-hidden
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    fontFamily: 'Tamanegi, sans-serif',
                                    fontSize: `${titleFontSize}rem`,
                                    letterSpacing: `${0.5 * scale}rem`,
                                    whiteSpace: 'nowrap',
                                    color: '#ffe3ea',
                                    textShadow: '0 0 24px rgba(255, 150, 175, 0.9), 0 0 60px rgba(233, 69, 96, 0.7)',
                                    filter: 'blur(3px)',
                                    pointerEvents: 'none',
                                    animation: `titleGlowRing 1.15s cubic-bezier(0.2, 0.7, 0.3, 1) ${delay}s both`,
                                }}
                            >
                                てんふぶバース
                            </div>
                        ))}
                        <div style={{
                            position: 'relative',
                            fontFamily: 'Tamanegi, sans-serif',
                            fontSize: `${titleFontSize}rem`,
                            color: '#fff',
                            textShadow: '0 0 30px rgba(233, 69, 96, 0.9), 0 0 60px rgba(233, 69, 96, 0.5), 3px 3px 6px rgba(0,0,0,0.9)',
                            letterSpacing: `${0.5 * scale}rem`,
                            whiteSpace: 'nowrap',
                            animation: titleAnimating ? 'titlePulse 0.9s ease-out both' : 'none',
                        }}>
                            てんふぶバース
                        </div>
                    </div>

                    {/* GAME START - 点滅アニメーション */}
                    <div style={{
                        fontSize: `${2 * scale}rem`,
                        color: '#fff',
                        fontWeight: 'bold',
                        letterSpacing: `${0.3 * scale}rem`,
                        animation: titleAnimating ? 'startPressed 0.5s ease-out both' : 'blink 1.5s ease-in-out infinite',
                        textShadow: '0 0 10px rgba(255, 255, 255, 0.8)',
                    }}>
                        GAME START
                    </div>
                </div>

                <p style={{
                    position: 'absolute',
                    bottom: 20 * scale,
                    opacity: 0.5,
                    fontSize: `${0.8 * scale}rem`,
                    zIndex: 2
                }}>
                    {APP_VERSION}
                </p>

                <style>{`
                    @keyframes blink {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.3; }
                    }
                    @keyframes titleGlowRing {
                        0% { transform: scale(1); opacity: 0; }
                        18% { opacity: 0.75; }
                        100% { transform: scale(1.22); opacity: 0; }
                    }
                    @keyframes titlePulse {
                        0% { text-shadow: 0 0 30px rgba(233, 69, 96, 0.9), 0 0 60px rgba(233, 69, 96, 0.5), 3px 3px 6px rgba(0,0,0,0.9); }
                        25% { text-shadow: 0 0 40px rgba(255, 220, 230, 1), 0 0 90px rgba(233, 69, 96, 0.9), 3px 3px 6px rgba(0,0,0,0.9); }
                        55% { text-shadow: 0 0 34px rgba(255, 170, 190, 0.9), 0 0 70px rgba(233, 69, 96, 0.6), 3px 3px 6px rgba(0,0,0,0.9); }
                        75% { text-shadow: 0 0 44px rgba(255, 220, 230, 0.95), 0 0 100px rgba(233, 69, 96, 0.8), 3px 3px 6px rgba(0,0,0,0.9); }
                        100% { text-shadow: 0 0 36px rgba(255, 190, 205, 0.9), 0 0 80px rgba(233, 69, 96, 0.6), 3px 3px 6px rgba(0,0,0,0.9); }
                    }
                    @keyframes startPressed {
                        0% { opacity: 1; transform: scale(1); }
                        30% { opacity: 1; transform: scale(1.08); text-shadow: 0 0 18px #fff, 0 0 36px rgba(255, 180, 200, 0.9); }
                        100% { opacity: 0; transform: scale(1.02); }
                    }
                    @keyframes titleFadeAway {
                        0% { opacity: 1; filter: blur(0); transform: scale(1); }
                        100% { opacity: 0; filter: blur(4px); transform: scale(1.03); }
                    }
                `}</style>
            </div>
        );
    }

    // ホーム画面
    const menuItems: { id: MenuTab; label: string; color: string }[] = [
        { id: 'solo', label: 'ひとりで遊ぶ', color: '#e94560' },
        { id: 'room', label: 'ルームマッチ', color: '#60a5fa' },
        { id: 'random', label: 'ランダムマッチ', color: '#4ade80' },
        { id: 'home', label: 'ホーム', color: '#f59e0b' },
        { id: 'ranking', label: 'ランキング', color: '#a855f7' },
        { id: 'gallery', label: 'ギャラリー', color: '#ec4899' },
        { id: 'settings', label: '設定', color: '#6b7280' },
    ];

    return (
        <div
            className="screen home-screen"
            style={{
                height: '100dvh',
                width: '100vw',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                overflow: 'hidden',
                color: 'white',
                '--s': scale, // TitleScreen.css の部品の倍率
            } as React.CSSProperties}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
        >
            {/* Background Layer - タイトル画面と同じ背景 */}
            <div style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url(${getAssetUrl('/title/background.png')})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                zIndex: 0
            }} />
            {/* Fallback gradient background */}
            <div style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                zIndex: -1
            }} />
            {/* Dark overlay - ホーム画面は少し暗く */}
            <div style={{
                position: 'absolute',
                inset: 0,
                background: 'radial-gradient(ellipse at 50% 42%, rgba(0, 0, 0, 0.42) 0%, rgba(0, 0, 0, 0.56) 55%, rgba(4, 2, 10, 0.8) 100%)',
                zIndex: 1
            }} />

            {/* メインコンテンツエリア */}
            <div style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingBottom: Math.max(98 * scale, 58), // メニューバーの高さ(最小50px) + 余白
                position: 'relative',
                zIndex: 2,
            }}>
                {/* 左側: お気に入りカード表示 - ホームタブでのみ表示 */}
                {displayedTab === 'home' && (() => {
                    console.log('🎴 Rendering home card, homeCardId:', homeCardId, 'randomCardId:', randomCardId);
                    // カードデータを取得（homeCardId未設定時はランダムカードを表示）
                    const displayCardId = homeCardId || randomCardId;
                    const homeCard = MOCK_CARDS.find(c => c.id === displayCardId) || null;
                    const normalImageUrl = homeCard?.imageUrl || `/cards/${displayCardId}.png`;
                    const evolvedImageUrl = homeCard?.type === 'FOLLOWER' ? (homeCard?.evolvedImageUrl || `/cards/${displayCardId}_evolved.png`) : null;
                    const isRandomCard = !homeCardId; // ランダムカード表示中かどうか
                    return (
                <div style={{
                    position: 'absolute',
                    left: 150 * scale,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    perspective: 1000,
                    opacity: isFading ? 0 : 1,
                    transition: 'opacity 0.15s ease-in',
                }}>
                    <div
                        onMouseDown={handleMouseDown}
                        style={{
                            width: 439 * scale,
                            height: 615 * scale,
                            transformStyle: 'preserve-3d',
                            transform: `rotateY(${cardRotation}deg)`,
                            transition: isDragging ? 'none' : 'transform 0.3s ease-out',
                            cursor: isDragging ? 'grabbing' : 'grab',
                        }}
                    >
                        {/* カード表面 */}
                        <div style={{
                            position: 'absolute',
                            width: '100%',
                            height: '100%',
                            backfaceVisibility: 'hidden',
                            borderRadius: 12 * scale,
                            background: `#2d3748 url(${getAssetUrl(normalImageUrl)}) center/cover no-repeat`,
                            border: `3px solid ${isRandomCard ? '#718096' : '#e94560'}`,
                            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}>
                        </div>
                        {/* カード裏面（進化後または通常画像を再表示） */}
                        <div style={{
                            position: 'absolute',
                            width: '100%',
                            height: '100%',
                            backfaceVisibility: 'hidden',
                            transform: 'rotateY(180deg)',
                            borderRadius: 12 * scale,
                            background: evolvedImageUrl
                                ? `#2d3748 url(${getAssetUrl(evolvedImageUrl)}) center/cover no-repeat`
                                : `#2d3748 url(${getAssetUrl(normalImageUrl)}) center/cover no-repeat`,
                            border: `3px solid ${isRandomCard ? '#718096' : '#a855f7'}`,
                            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}>
                        </div>
                    </div>
                </div>
                    );
                })()}

                {/* 右側: プロフィール情報エリア - ホームタブでのみ表示 */}
                {displayedTab === 'home' && (
                    <div style={{
                        position: 'absolute',
                        right: 70 * scale,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: `${1.6 * scale}rem`,
                        width: 420 * scale,
                        opacity: isFading ? 0 : 1,
                        transition: 'opacity 0.15s ease-in',
                    }}>
                        {/* 上部: プロフィール */}
                        <div className="home-panel home-enter-side">
                            <h3 className="home-panel-title">プロフィール</h3>
                            <div className="home-profile-row">
                                <span>表示名</span>
                                <strong>{currentPlayerName || 'ゲスト'}</strong>
                            </div>
                        </div>

                        {/* 下部: ランクとレート（4 クラスを 2×2） */}
                        <div className="home-panel home-enter-side" style={{ animationDelay: '0.06s' }}>
                            <h3 className="home-panel-ribbon">ランク・レート</h3>
                            {loadingRatings ? (
                                <div className="home-panel-note">読み込み中...</div>
                            ) : (
                                <div className="home-rank-grid">
                                    {HOME_CLASSES.map(({ id, name, color, img }) => {
                                        const ratingValue = classRatings[id]?.rating ?? 0;
                                        const rank = getRankFromRating(ratingValue);
                                        return (
                                            <div key={id} className="home-rank-tile" style={{ '--c': color } as React.CSSProperties}>
                                                <img
                                                    className="home-rank-emblem"
                                                    src={img}
                                                    alt=""
                                                    draggable={false}
                                                    style={{ objectPosition: id === 'AJA' ? 'center top' : undefined }}
                                                />
                                                <div className="home-rank-class">{name}</div>
                                                <div className="home-rank-row">
                                                    <span className={`home-rank-name${RANK_DISPLAY_NAMES[rank].length > 5 ? ' is-long' : ''}`} style={{ color: RANK_COLORS[rank] }}>{RANK_DISPLAY_NAMES[rank]}</span>
                                                    <span className="home-rank-value">{ratingValue}</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* 中央: タブ別コンテンツ */}
                <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    maxWidth: 600 * scale,
                    opacity: isFading ? 0 : 1,
                    transition: 'opacity 0.3s ease-in-out',
                }}>
                    {/* ホームタブ */}
                    {displayedTab === 'home' && (
                        <div style={{ textAlign: 'center' }}>
                            {/* 説明文削除 */}
                        </div>
                    )}

                    {/* ひとりで遊ぶ - 難易度選択パネル */}
                    {displayedTab === 'solo' && (
                        <div className="home-enter" style={{ textAlign: 'center' }}>
                            <h2 className="home-heading" style={{ '--c': '#e94560' } as React.CSSProperties}>
                                ひとりで遊ぶ
                            </h2>
                            <div className="home-mode-row">
                                {/* かんたん - 左側なので右に傾ける */}
                                <ModePanel color="#4ade80" tilt={15} icon="easy" title="かんたん" onClick={() => handleStartClassSelect('CPU', undefined, 'EASY')}>
                                    初心者向け<br />CPUは優しめ
                                </ModePanel>

                                {/* ふつう - 真ん中なので傾けない */}
                                <ModePanel color="#60a5fa" tilt={0} icon="normal" title="ふつう" onClick={() => handleStartClassSelect('CPU', undefined, 'NORMAL')}>
                                    標準的な<br />CPUの強さ
                                </ModePanel>

                                {/* オニ - 右側なので左に傾ける */}
                                <ModePanel color="#e94560" tilt={-15} icon="hard" title="オニ" onClick={() => handleStartClassSelect('CPU', undefined, 'HARD')}>
                                    上級者向け<br />CPUは強敵
                                </ModePanel>
                            </div>
                        </div>
                    )}

                    {/* ルームマッチ */}
                    {displayedTab === 'room' && (
                        <div className="home-enter" style={{ textAlign: 'center' }}>
                            <h2 className="home-heading" style={{ '--c': '#60a5fa' } as React.CSSProperties}>
                                ルームマッチ
                            </h2>
                            {showTournament ? (
                                <div className="home-panel home-enter" data-tournament-panel style={{ display: 'flex', flexDirection: 'column', gap: `${1 * scale}rem`, alignItems: 'center', padding: `${1.4 * scale}rem ${2 * scale}rem` }}>
                                    <div style={{ display: 'flex', gap: `${2.4 * scale}rem`, alignItems: 'stretch' }}>
                                        {/* 大会を開く */}
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: `${0.8 * scale}rem`, alignItems: 'center', width: 260 * scale }}>
                                            <h3 className="home-panel-title" style={{ alignSelf: 'stretch' }}>大会を開く</h3>
                                            <div role="group" aria-label="人数" style={{ display: 'flex', gap: `${0.6 * scale}rem` }}>
                                                {([4, 8] as const).map(size => (
                                                    <button key={size} type="button" aria-pressed={tournamentSize === size}
                                                        className={`home-btn${tournamentSize === size ? '' : ' is-ghost'}`}
                                                        style={{ '--c': '#d9a03a' } as React.CSSProperties}
                                                        onClick={() => setTournamentSize(size)}>
                                                        {size}人
                                                    </button>
                                                ))}
                                            </div>
                                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: `${0.9 * scale}rem` }}>
                                                <input type="checkbox" checked={tournamentShowHands} onChange={e => {
                                                    setTournamentShowHands(e.target.checked);
                                                    try { localStorage.setItem('spectatorShowHands', e.target.checked ? '1' : '0'); } catch { /* この大会には効く */ }
                                                }} />
                                                観戦者に手札を見せる
                                            </label>
                                            <button type="button" className="home-btn" style={{ '--c': '#d9a03a' } as React.CSSProperties}
                                                onClick={() => handleStartClassSelect('TOURNAMENT_HOST')}>
                                                大会を開く
                                            </button>
                                        </div>
                                        <div aria-hidden="true" style={{ width: 1, background: 'linear-gradient(180deg, transparent, #d9b25a, transparent)' }} />
                                        {/* 大会に参加 */}
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: `${0.8 * scale}rem`, alignItems: 'center', width: 300 * scale }}>
                                            <h3 className="home-panel-title" style={{ alignSelf: 'stretch' }}>大会に参加</h3>
                                            <input
                                                type="text"
                                                className="home-input"
                                                placeholder="参加用ID・観戦用ID"
                                                value={tournamentId}
                                                onChange={e => { setTournamentId(e.target.value); setTournamentNotice(''); }}
                                                style={{ width: '100%', textAlign: 'center', boxSizing: 'border-box' }}
                                            />
                                            <div style={{ display: 'flex', gap: `${0.6 * scale}rem` }}>
                                                <button type="button" className="home-btn" disabled={!tournamentId.trim()} onClick={() => {
                                                    const target = parseTournamentId(tournamentId);
                                                    if (target?.kind !== 'entry') {
                                                        setTournamentNotice(target ? '観戦用IDなら「観戦」を選んでください。' : '大会のIDを入力してください。');
                                                        return;
                                                    }
                                                    handleStartClassSelect('TOURNAMENT_JOIN');
                                                }}>
                                                    参加
                                                </button>
                                                <button type="button" className="home-btn is-ghost" disabled={!tournamentId.trim()} onClick={() => {
                                                    const target = parseTournamentId(tournamentId);
                                                    if (target?.kind !== 'watch') {
                                                        setTournamentNotice(target ? '参加用IDなら「参加」を選んでください。' : '大会のIDを入力してください。');
                                                        return;
                                                    }
                                                    onTournament?.({ kind: 'watch', id: tournamentId.trim() });
                                                }}>
                                                    観戦
                                                </button>
                                            </div>
                                            <p role="status" style={{ margin: 0, minHeight: '1.3em', fontSize: `${0.8 * scale}rem`, color: '#f6ad55', whiteSpace: 'nowrap' }}>
                                                {tournamentNotice}
                                            </p>
                                        </div>
                                    </div>
                                    <button type="button" className="home-btn is-ghost" style={{ '--c': '#9ca3af' } as React.CSSProperties}
                                        onClick={() => { setShowTournament(false); setTournamentNotice(''); }}>
                                        戻る
                                    </button>
                                </div>
                            ) : !showJoinInput ? (
                                <div className="home-mode-row">
                                    {/* 部屋を作る - 左側なので右に傾ける */}
                                    <ModePanel color="#60a5fa" tilt={15} icon="host" title="部屋を作る" onClick={() => handleStartClassSelect('HOST')}>
                                        ルームIDを発行<br />友達を招待
                                    </ModePanel>

                                    {/* 部屋に入る - 真ん中なので傾けない */}
                                    <ModePanel color="#a855f7" tilt={0} icon="join" title="部屋に入る" onClick={() => setShowJoinInput(true)}>
                                        ルームIDを入力<br />友達と対戦・観戦
                                    </ModePanel>

                                    {/* トーナメント - 右側なので左に傾ける */}
                                    <ModePanel color="#f6c453" tilt={-15} icon="tournament" title="トーナメント" onClick={() => setShowTournament(true)}>
                                        4人・8人で<br />勝ち抜き戦
                                    </ModePanel>
                                </div>
                            ) : (
                                <div className="home-panel home-enter" style={{ display: 'flex', flexDirection: 'column', gap: `${1 * scale}rem`, alignItems: 'center', padding: `${1.5 * scale}rem ${2 * scale}rem` }}>
                                    <input
                                        type="text"
                                        className="home-input"
                                        placeholder="対戦用ID・観戦用ID"
                                        value={joinId}
                                        onChange={(e) => { setJoinId(e.target.value); setJoinNotice(''); }}
                                        style={{ width: 300 * scale, textAlign: 'center' }}
                                    />
                                    <div style={{ display: 'flex', gap: `${0.6 * scale}rem` }}>
                                        <button
                                            type="button"
                                            className="home-btn is-ghost"
                                            style={{ '--c': '#9ca3af' } as React.CSSProperties}
                                            onClick={() => setShowJoinInput(false)}
                                        >
                                            戻る
                                        </button>
                                        <button
                                            type="button"
                                            className="home-btn"
                                            onClick={() => {
                                                const tournamentTarget = parseTournamentId(trimmedJoinId);
                                                if (tournamentTarget?.kind === 'entry') {
                                                    setTournamentId(trimmedJoinId);
                                                    handleStartClassSelect('TOURNAMENT_JOIN');
                                                    return;
                                                }
                                                if (!parseBattleInvite(trimmedJoinId)) {
                                                    setJoinNotice('観戦用IDなら「観戦する」を選んでください。');
                                                    return;
                                                }
                                                handleStartClassSelect('JOIN', trimmedJoinId);
                                            }}
                                            disabled={!trimmedJoinId}
                                        >
                                            接続
                                        </button>
                                        <button
                                            type="button"
                                            className="home-btn is-ghost"
                                            onClick={() => {
                                                const tournamentTarget = parseTournamentId(trimmedJoinId);
                                                if (parseBattleInvite(trimmedJoinId) || tournamentTarget?.kind === 'entry') {
                                                    setJoinNotice('観戦用IDを入力してください。');
                                                    return;
                                                }
                                                if (tournamentTarget?.kind === 'watch') {
                                                    onTournament?.({ kind: 'watch', id: trimmedJoinId });
                                                    return;
                                                }
                                                onSpectate(trimmedJoinId);
                                            }}
                                            disabled={!trimmedJoinId}
                                        >
                                            観戦する
                                        </button>
                                    </div>
                                    <p role="status" style={{
                                        margin: 0,
                                        fontSize: `${0.8 * scale}rem`,
                                        color: joinNotice ? '#f6ad55' : '#b9b2a3',
                                        textAlign: 'center',
                                        whiteSpace: 'nowrap',
                                    }}>
                                        {joinNotice || <>対戦用IDは「接続」、観戦用IDは「観戦する」<br />IDはホストの待機画面に出ます</>}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ランダムマッチ */}
                    {displayedTab === 'random' && (
                        <div className="home-enter" style={{ textAlign: 'center' }}>
                            <h2 className="home-heading" style={{ '--c': '#4ade80' } as React.CSSProperties}>
                                ランダムマッチ
                            </h2>
                            <div className="home-mode-row">
                                {/* カジュアル - 左側なので右に傾ける */}
                                <ModePanel color="#4ade80" tilt={15} icon="casual" title="カジュアル" onClick={() => handleMatchTypeSelect('casual')}>
                                    レート変動なし<br />気軽に対戦
                                </ModePanel>

                                {/* ランクマッチ - 右側なので左に傾ける。匿名ユーザーは無効化 */}
                                <ModePanel color="#e94560" tilt={-15} icon="ranked" title="ランクマッチ" disabled={isAnonymous} onClick={() => handleMatchTypeSelect('ranked')}>
                                    {isAnonymous ? (
                                        <>設定からアカウント登録<br />をしてください</>
                                    ) : (
                                        <>勝敗でレート変動<br />真剣勝負</>
                                    )}
                                </ModePanel>
                            </div>
                        </div>
                    )}

                    {/* ランキング */}
                    {displayedTab === 'ranking' && (
                        <div className="home-enter" style={{ width: '100%' }}>
                            <h2 className="home-heading" style={{ '--c': '#a855f7', marginBottom: `${1 * scale}rem` } as React.CSSProperties}>
                                ランキング
                            </h2>

                            {/* ローディング */}
                            {rankingLoading && (
                                <p style={{ fontSize: `${1 * scale}rem`, color: '#d6cfbf', textAlign: 'center', textShadow: '0 1px 3px #000' }}>
                                    読み込み中...
                                </p>
                            )}

                            {/* エラー */}
                            {rankingError && !rankingLoading && (
                                <p style={{ fontSize: `${1 * scale}rem`, color: '#ff5050', textAlign: 'center' }}>
                                    {rankingError}
                                </p>
                            )}

                            {/* ランキングテーブル */}
                            {!rankingLoading && !rankingError && (
                                <div style={{
                                    display: 'flex',
                                    gap: `${1 * scale}rem`,
                                    justifyContent: 'center',
                                    width: '100%',
                                }}>
                                    {(['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'] as ClassType[]).map((playerClass) => {
                                        const classConfig: Record<ClassType, { name: string; color: string }> = {
                                            SENKA: { name: '盞華', color: '#e94560' },
                                            AJA: { name: 'あじゃ', color: '#45a2e9' },
                                            YORUKA: { name: 'Y', color: '#a855f7' },
                                            TSUBUMARU: { name: 'つぶまる', color: '#4ade80' },
                                        };
                                        const config = classConfig[playerClass];
                                        const entries = rankingData[playerClass];

                                        // 自分のレート情報を取得
                                        const myRating = classRatings[playerClass];
                                        const myRank = myRating ? getRankFromRating(myRating.rating) : 'BRONZE';

                                        // 1行の高さ（padding上下 + フォント高さ + marginBottom）
                                        // padding: 10*2 = 20, フォント約16px(1rem), marginBottom: 3 → 約40px per row
                                        const rowHeight = 40 * scale;

                                        return (
                                            <div
                                                key={playerClass}
                                                className="home-panel is-tinted"
                                                style={{
                                                    // 4 クラスが 1280 幅に収まる幅
                                                    width: 296 * scale,
                                                    minWidth: 296 * scale,
                                                    padding: `${14 * scale}px ${10 * scale}px`,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    '--c': config.color,
                                                } as React.CSSProperties}
                                            >
                                                {/* クラス名ヘッダー */}
                                                <h3 style={{
                                                    fontSize: `${1.4 * scale}rem`,
                                                    fontWeight: 'bold',
                                                    color: config.color,
                                                    marginBottom: `${0.8 * scale}rem`,
                                                    lineHeight: 1.3, // 「Y」だけ行の高さが変わらないように
                                                    textAlign: 'center',
                                                    textShadow: '0 2px 4px rgba(0,0,0,0.5)',
                                                }}>
                                                    {config.name}
                                                </h3>

                                                {/* テーブルヘッダー */}
                                                <div style={{
                                                    display: 'flex',
                                                    padding: `${6 * scale}px ${10 * scale}px`,
                                                    borderBottom: `2px solid ${config.color}44`,
                                                    marginBottom: `${6 * scale}px`,
                                                }}>
                                                    <div style={{ width: 32 * scale, fontSize: `${0.7 * scale}rem`, color: '#888', fontWeight: 'bold' }}>#</div>
                                                    <div style={{ width: 120 * scale, fontSize: `${0.7 * scale}rem`, color: '#888', fontWeight: 'bold' }}>プレイヤー</div>
                                                    <div style={{ width: 80 * scale, fontSize: `${0.7 * scale}rem`, color: '#888', fontWeight: 'bold', textAlign: 'center' }}>ランク</div>
                                                    <div style={{ width: 60 * scale, fontSize: `${0.7 * scale}rem`, color: '#888', fontWeight: 'bold', textAlign: 'right' }}>レート</div>
                                                </div>

                                                {/* ランキングエントリ（5名分の高さを確保） */}
                                                <div style={{
                                                    minHeight: rowHeight * 5,
                                                }}>
                                                    {entries.length === 0 ? (
                                                        <div style={{
                                                            padding: `${16 * scale}px`,
                                                            textAlign: 'center',
                                                            color: '#666',
                                                            fontSize: `${0.8 * scale}rem`,
                                                        }}>
                                                            データなし
                                                        </div>
                                                    ) : (
                                                        entries.map((entry, index) => {
                                                            const positionColors = ['#FFD700', '#C0C0C0', '#CD7F32', '#888', '#888'];
                                                            const bgGradients = [
                                                                'linear-gradient(90deg, rgba(255,215,0,0.2) 0%, transparent 100%)',
                                                                'linear-gradient(90deg, rgba(192,192,192,0.15) 0%, transparent 100%)',
                                                                'linear-gradient(90deg, rgba(205,127,50,0.15) 0%, transparent 100%)',
                                                            ];

                                                            return (
                                                                <div
                                                                    key={entry.playerId}
                                                                    style={{
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        padding: `${10 * scale}px ${10 * scale}px`,
                                                                        borderRadius: 6 * scale,
                                                                        marginBottom: 3 * scale,
                                                                        background: bgGradients[index] || 'transparent',
                                                                    }}
                                                                >
                                                                    {/* 順位 */}
                                                                    <div style={{
                                                                        width: 32 * scale,
                                                                        fontSize: `${1 * scale}rem`,
                                                                        fontWeight: 'bold',
                                                                        color: positionColors[index] || '#888',
                                                                        textShadow: index < 3 ? '0 1px 2px rgba(0,0,0,0.5)' : 'none',
                                                                    }}>
                                                                        {index + 1}
                                                                    </div>

                                                                    {/* プレイヤー名 */}
                                                                    <div style={{
                                                                        width: 120 * scale,
                                                                        fontSize: `${0.9 * scale}rem`,
                                                                        color: '#fff',
                                                                        fontWeight: index < 3 ? 'bold' : 'normal',
                                                                        overflow: 'hidden',
                                                                        textOverflow: 'ellipsis',
                                                                        whiteSpace: 'nowrap',
                                                                    }}>
                                                                        {entry.playerName}
                                                                    </div>

                                                                    {/* ランク */}
                                                                    <div style={{
                                                                        width: 80 * scale,
                                                                        textAlign: 'center',
                                                                    }}>
                                                                        <span style={{
                                                                            display: 'inline-block',
                                                                            padding: `${3 * scale}px ${6 * scale}px`,
                                                                            borderRadius: 4 * scale,
                                                                            fontSize: `${0.65 * scale}rem`,
                                                                            fontWeight: 'bold',
                                                                            color: '#fff',
                                                                            background: RANK_COLORS[entry.rank],
                                                                            textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                                                        }}>
                                                                            {RANK_DISPLAY_NAMES[entry.rank]}
                                                                        </span>
                                                                    </div>

                                                                    {/* レート */}
                                                                    <div style={{
                                                                        width: 60 * scale,
                                                                        fontSize: `${0.9 * scale}rem`,
                                                                        fontWeight: 'bold',
                                                                        color: RANK_COLORS[entry.rank],
                                                                        textAlign: 'right',
                                                                    }}>
                                                                        {entry.rating}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })
                                                    )}
                                                </div>

                                                {/* 自分のレート表示 */}
                                                <div style={{
                                                    marginTop: `${12 * scale}px`,
                                                    paddingTop: `${10 * scale}px`,
                                                    borderTop: `1px solid ${config.color}33`,
                                                }}>
                                                    <div style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        padding: `${8 * scale}px ${10 * scale}px`,
                                                        borderRadius: 6 * scale,
                                                        background: 'rgba(255,255,255,0.05)',
                                                    }}>
                                                        {/* 自分ラベル */}
                                                        <div style={{
                                                            width: 32 * scale,
                                                            fontSize: `${0.8 * scale}rem`,
                                                            fontWeight: 'bold',
                                                            color: config.color,
                                                        }}>
                                                            自分
                                                        </div>

                                                        {/* プレイヤー名 */}
                                                        <div style={{
                                                            width: 120 * scale,
                                                            fontSize: `${0.85 * scale}rem`,
                                                            color: '#fff',
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                            whiteSpace: 'nowrap',
                                                        }}>
                                                            {currentPlayerName}
                                                        </div>

                                                        {/* ランク */}
                                                        <div style={{
                                                            width: 80 * scale,
                                                            textAlign: 'center',
                                                        }}>
                                                            <span style={{
                                                                display: 'inline-block',
                                                                padding: `${3 * scale}px ${6 * scale}px`,
                                                                borderRadius: 4 * scale,
                                                                fontSize: `${0.65 * scale}rem`,
                                                                fontWeight: 'bold',
                                                                color: '#fff',
                                                                background: RANK_COLORS[myRank],
                                                                textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                                            }}>
                                                                {RANK_DISPLAY_NAMES[myRank]}
                                                            </span>
                                                        </div>

                                                        {/* レート */}
                                                        <div style={{
                                                            width: 60 * scale,
                                                            fontSize: `${0.85 * scale}rem`,
                                                            fontWeight: 'bold',
                                                            color: RANK_COLORS[myRank],
                                                            textAlign: 'right',
                                                        }}>
                                                            {myRating ? myRating.rating : 0}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ギャラリー */}
                    {displayedTab === 'gallery' && (
                        <>
                            {galleryView === 'class' && (
                                <div className="home-enter" style={{ textAlign: 'center' }}>
                                    <h2 className="home-heading" style={{ '--c': '#ec4899' } as React.CSSProperties}>
                                        ギャラリー - クラス選択
                                    </h2>

                                    {/* Class Cards */}
                                    <div style={{
                                        display: 'flex',
                                        gap: `${1.2 * scale}rem`,
                                        justifyContent: 'center',
                                        marginBottom: `${1 * scale}rem`
                                    }}>
                                        {HOME_CLASSES.map(({ id, name, color, img }) => (
                                            <div
                                                key={id}
                                                className="home-gallery-card"
                                                style={{ '--c': color } as React.CSSProperties}
                                                onClick={() => handleGalleryClassSelect(id)}
                                            >
                                                <img
                                                    src={img}
                                                    alt={name}
                                                    draggable={false}
                                                    style={{ objectPosition: id === 'AJA' ? 'center top' : undefined }}
                                                />
                                                <h3>{name}</h3>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {galleryView === 'card-list' && selectedGalleryClass && (
                                <div style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    overflow: 'auto'
                                }}>
                                    <GalleryCardListScreen
                                        classType={selectedGalleryClass}
                                        onSelectCard={handleGalleryCardSelect}
                                    />
                                </div>
                            )}

                            {galleryView === 'card-detail' && selectedGalleryCard && (
                                <div style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    overflow: 'auto'
                                }}>
                                    <GalleryCardDetailScreen
                                        cardId={selectedGalleryCard}
                                        allCardIds={galleryAllCardIds}
                                        onNavigate={handleGalleryCardNavigate}
                                        onOpenRelatedCard={handleGalleryRelatedCardOpen}
                                        onBack={handleBackFromCardDetail}
                                        onSetHomeCard={onSetHomeCard}
                                    />
                                </div>
                            )}

                            {galleryView === 'related-card' && selectedGalleryCard && (
                                <div style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    overflow: 'auto'
                                }}>
                                    <GalleryRelatedCardScreen
                                        parentCardId={selectedGalleryCard}
                                        relatedCardIds={galleryRelatedCardIds}
                                        onBack={handleBackFromRelatedCard}
                                    />
                                </div>
                            )}
                        </>
                    )}

                    {/* 設定 */}
                    {displayedTab === 'settings' && (
                        <div className="home-panel is-plain home-enter" style={{
                            padding: `${Math.max(1, 1.5 * scale)}rem`,
                            width: Math.min(400 * scale, window.innerWidth * 0.9),
                            maxHeight: `calc(100dvh - ${Math.max(108 * scale, 66)}px)`,
                            overflowY: 'auto',
                            WebkitOverflowScrolling: 'touch',
                        }}>
                            <h2 className="home-heading" style={{
                                '--c': '#cbd5e1',
                                fontSize: `${Math.max(1.2, 1.5 * scale)}rem`,
                                marginBottom: `${Math.max(0.5, 0.8 * scale)}rem`,
                            } as React.CSSProperties}>
                                設定
                            </h2>

                            {/* BGM */}
                            <div style={{ marginBottom: `${Math.max(0.5, 0.8 * scale)}rem` }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: `${0.5 * scale}rem` }}>
                                    <span style={{ fontSize: `${1 * scale}rem` }}>BGM</span>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 * scale, cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={audioSettings.bgmEnabled}
                                            onChange={(e) => onAudioSettingsChange({ bgmEnabled: e.target.checked })}
                                            style={{ width: 18 * scale, height: 18 * scale }}
                                        />
                                        <span style={{ color: audioSettings.bgmEnabled ? '#4ade80' : '#888', fontSize: `${0.9 * scale}rem` }}>
                                            {audioSettings.bgmEnabled ? 'ON' : 'OFF'}
                                        </span>
                                    </label>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    value={audioSettings.bgm}
                                    onChange={(e) => onAudioSettingsChange({ bgm: parseFloat(e.target.value) })}
                                    disabled={!audioSettings.bgmEnabled}
                                    style={{ width: '100%', opacity: audioSettings.bgmEnabled ? 1 : 0.5 }}
                                />
                            </div>

                            {/* 配信モード */}
                            <div style={{ marginBottom: `${Math.max(0.5, 0.8 * scale)}rem` }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: `${0.3 * scale}rem` }}>
                                    <span style={{ fontSize: `${1 * scale}rem` }}>配信モード</span>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 * scale, cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={audioSettings.streamingMode}
                                            onChange={(e) => onAudioSettingsChange({ streamingMode: e.target.checked })}
                                            style={{ width: 18 * scale, height: 18 * scale }}
                                        />
                                        <span style={{ color: audioSettings.streamingMode ? '#4ade80' : '#888', fontSize: `${0.9 * scale}rem` }}>
                                            {audioSettings.streamingMode ? 'ON' : 'OFF'}
                                        </span>
                                    </label>
                                </div>
                                <div style={{ fontSize: `${0.8 * scale}rem`, color: '#9ca3af' }}>動画サイトで権利の確認が入る曲を流しません</div>
                            </div>

                            {/* SE */}
                            <div style={{ marginBottom: `${Math.max(0.5, 0.8 * scale)}rem` }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: `${0.5 * scale}rem` }}>
                                    <span style={{ fontSize: `${1 * scale}rem` }}>効果音</span>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 * scale, cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={audioSettings.seEnabled}
                                            onChange={(e) => onAudioSettingsChange({ seEnabled: e.target.checked })}
                                            style={{ width: 18 * scale, height: 18 * scale }}
                                        />
                                        <span style={{ color: audioSettings.seEnabled ? '#4ade80' : '#888', fontSize: `${0.9 * scale}rem` }}>
                                            {audioSettings.seEnabled ? 'ON' : 'OFF'}
                                        </span>
                                    </label>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    value={audioSettings.se}
                                    onChange={(e) => onAudioSettingsChange({ se: parseFloat(e.target.value) })}
                                    disabled={!audioSettings.seEnabled}
                                    style={{ width: '100%', opacity: audioSettings.seEnabled ? 1 : 0.5 }}
                                />
                            </div>

                            {/* プロフィール設定 */}
                            <div style={{
                                borderTop: '1px solid rgba(232, 200, 119, 0.28)',
                                paddingTop: `${Math.max(0.5, 0.8 * scale)}rem`,
                                marginTop: `${Math.max(0.3, 0.5 * scale)}rem`,
                                marginBottom: `${Math.max(0.5, 0.8 * scale)}rem`
                            }}>
                                <h3 style={{
                                    fontSize: `${1.2 * scale}rem`,
                                    marginBottom: `${1 * scale}rem`,
                                    color: '#fff'
                                }}>
                                    プロフィール
                                </h3>

                                {/* プレイヤー名表示・編集 */}
                                {!isEditingPlayerName ? (
                                    <div style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: `${0.5 * scale}rem`
                                    }}>
                                        <div style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            padding: `${0.6 * scale}rem ${1 * scale}rem`,
                                            background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.45), rgba(255, 255, 255, 0.05))',
                                            borderRadius: 6 * scale,
                                            border: '1px solid rgba(232, 200, 119, 0.3)',
                                            boxShadow: 'inset 0 2px 5px rgba(0, 0, 0, 0.6)'
                                        }}>
                                            <span style={{
                                                fontSize: `${0.9 * scale}rem`,
                                                color: '#fff'
                                            }}>
                                                {currentPlayerName}
                                            </span>
                                            <button
                                                type="button"
                                                className="home-btn is-small"
                                                onClick={handleStartEditPlayerName}
                                            >
                                                編集
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: `${0.5 * scale}rem`
                                    }}>
                                        <input
                                            type="text"
                                            value={editPlayerName}
                                            onChange={(e) => setEditPlayerName(e.target.value)}
                                            onKeyDown={handlePlayerNameKeyPress}
                                            disabled={playerNameLoading}
                                            maxLength={20}
                                            autoFocus
                                            className="home-input"
                                            style={{
                                                width: '100%',
                                                padding: `${0.6 * scale}rem ${1 * scale}rem`,
                                                fontSize: `${0.9 * scale}rem`,
                                                '--c': playerNameError ? '#ff5050' : '#a855f7',
                                            } as React.CSSProperties}
                                        />
                                        <div style={{
                                            fontSize: `${0.65 * scale}rem`,
                                            color: '#888',
                                            marginTop: `${0.2 * scale}rem`
                                        }}>
                                            1〜20文字
                                        </div>
                                        {playerNameError && (
                                            <div style={{
                                                fontSize: `${0.7 * scale}rem`,
                                                color: '#ff5050',
                                                marginTop: `${-0.2 * scale}rem`
                                            }}>
                                                {playerNameError}
                                            </div>
                                        )}
                                        <div style={{
                                            display: 'flex',
                                            gap: `${0.5 * scale}rem`
                                        }}>
                                            <button
                                                type="button"
                                                className="home-btn is-ghost"
                                                onClick={handleCancelEditPlayerName}
                                                disabled={playerNameLoading}
                                                style={{ flex: 1, padding: `${0.5 * scale}rem`, fontSize: `${0.8 * scale}rem`, '--c': '#9ca3af' } as React.CSSProperties}
                                            >
                                                キャンセル
                                            </button>
                                            <button
                                                type="button"
                                                className="home-btn"
                                                onClick={handlePlayerNameUpdate}
                                                disabled={playerNameLoading}
                                                style={{ flex: 1, padding: `${0.5 * scale}rem`, fontSize: `${0.8 * scale}rem` }}
                                            >
                                                {playerNameLoading ? '更新中...' : '保存'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* アカウント */}
                            <div style={{
                                borderTop: '1px solid rgba(232, 200, 119, 0.28)',
                                paddingTop: `${Math.max(0.5, 0.8 * scale)}rem`,
                                marginTop: `${Math.max(0.3, 0.5 * scale)}rem`
                            }}>
                                <h3 style={{
                                    fontSize: `${1.2 * scale}rem`,
                                    marginBottom: `${1 * scale}rem`,
                                    color: '#fff'
                                }}>
                                    アカウント
                                </h3>

                                {isAnonymous ? (
                                    // 匿名ユーザーの場合
                                    <div>
                                        <p style={{
                                            fontSize: `${0.9 * scale}rem`,
                                            color: '#aaa',
                                            marginBottom: `${1 * scale}rem`
                                        }}>
                                            ログインしていません
                                        </p>

                                        <div style={{
                                            display: 'flex',
                                            gap: 10 * scale,
                                            marginBottom: `${1 * scale}rem`
                                        }}>
                                            <button
                                                type="button"
                                                className="home-btn"
                                                onClick={onNavigateToRegister}
                                                style={{ flex: 1, padding: `${0.6 * scale}rem ${0.5 * scale}rem`, fontSize: `${0.9 * scale}rem`, '--c': '#3b8eea' } as React.CSSProperties}
                                            >
                                                アカウント登録
                                            </button>
                                            <button
                                                type="button"
                                                className="home-btn is-ghost"
                                                onClick={onNavigateToLogin}
                                                style={{ flex: 1, padding: `${0.6 * scale}rem ${0.5 * scale}rem`, fontSize: `${0.9 * scale}rem`, '--c': '#9ca3af' } as React.CSSProperties}
                                            >
                                                ログイン
                                            </button>
                                        </div>

                                        <p style={{
                                            fontSize: `${0.75 * scale}rem`,
                                            color: '#888',
                                            textAlign: 'center',
                                            lineHeight: 1.4
                                        }}>
                                            ※アカウント登録すると、別の端末からデータを引き継げます
                                        </p>
                                    </div>
                                ) : (
                                    // 登録済みユーザーの場合
                                    <div>
                                        <p style={{
                                            fontSize: `${0.9 * scale}rem`,
                                            color: '#4ade80',
                                            marginBottom: `${0.5 * scale}rem`,
                                            fontWeight: 'bold'
                                        }}>
                                            ログイン中
                                        </p>
                                        <p style={{
                                            fontSize: `${0.85 * scale}rem`,
                                            color: '#fff',
                                            marginBottom: `${0.3 * scale}rem`
                                        }}>
                                            ユーザーID: <span style={{ color: '#4a9eff', fontWeight: 'bold' }}>{userId || '不明'}</span>
                                        </p>

                                        <button
                                            type="button"
                                            className="home-btn"
                                            onClick={handleLogoutClick}
                                            style={{ width: '100%', padding: `${0.6 * scale}rem ${1 * scale}rem`, fontSize: `${0.9 * scale}rem`, marginTop: `${0.5 * scale}rem`, '--c': '#d32f2f' } as React.CSSProperties}
                                        >
                                            ログアウト
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* 下部メニューバー - 金の縁の帯に、厚みのある板のタブ（見た目は TitleScreen.css） */}
            <nav className="home-menubar">
                <span className="home-menubar-cap" aria-hidden />
                {menuItems.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => handleTabChange(item.id)}
                        className={`home-tab${activeTab === item.id ? ' is-active' : ''}`}
                        style={{ '--c': item.color } as React.CSSProperties}
                        aria-current={activeTab === item.id ? 'page' : undefined}
                    >
                        <HomeIcon name={item.id} />
                        <span className="home-tab-label">{item.label}</span>
                    </button>
                ))}
                <span className="home-menubar-cap" aria-hidden />
            </nav>

            <p style={{
                position: 'absolute',
                bottom: Math.max(96 * scale, 56),
                right: 20 * scale,
                margin: 0,
                opacity: 0.5,
                fontSize: `${0.7 * scale}rem`,
                zIndex: 2,
            }}>
                {APP_VERSION}
            </p>

            {/* ログアウト確認ダイアログ */}
            {showLogoutConfirm && (
                <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(0, 0, 0, 0.7)',
                    zIndex: 100
                }}>
                    <div style={{
                        background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                        borderRadius: 12 * scale,
                        padding: `${2 * scale}rem`,
                        minWidth: 300 * scale,
                        border: '2px solid rgba(255, 255, 255, 0.2)',
                        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)'
                    }}>
                        <h3 style={{
                            fontSize: `${1.2 * scale}rem`,
                            marginBottom: `${1 * scale}rem`,
                            color: '#fff',
                            textAlign: 'center'
                        }}>
                            ログアウトしますか？
                        </h3>

                        <div style={{
                            display: 'flex',
                            gap: 10 * scale,
                            marginTop: `${1.5 * scale}rem`
                        }}>
                            <button
                                onClick={handleLogoutCancel}
                                style={{
                                    flex: 1,
                                    padding: `${0.6 * scale}rem ${1 * scale}rem`,
                                    fontSize: `${0.9 * scale}rem`,
                                    background: '#555',
                                    border: 'none',
                                    borderRadius: 6 * scale,
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                    transition: 'all 0.3s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = '#666'}
                                onMouseLeave={(e) => e.currentTarget.style.background = '#555'}
                            >
                                キャンセル
                            </button>
                            <button
                                onClick={handleLogoutConfirm}
                                style={{
                                    flex: 1,
                                    padding: `${0.6 * scale}rem ${1 * scale}rem`,
                                    fontSize: `${0.9 * scale}rem`,
                                    background: '#d32f2f',
                                    border: 'none',
                                    borderRadius: 6 * scale,
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                    transition: 'all 0.3s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = '#b71c1c'}
                                onMouseLeave={(e) => e.currentTarget.style.background = '#d32f2f'}
                            >
                                ログアウト
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* クラス選択オーバーレイ */}
            {showingClassSelect && (
                <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(0, 0, 0, 0.85)',
                    zIndex: 200,
                    padding: `${2 * scale}rem`,
                }}>
                    {/* CPU戦モード：左右分割レイアウト */}
                    {classSelectMode === 'CPU' ? (
                        <>
                            <h2 style={{
                                fontSize: `${1.6 * scale}rem`,
                                marginBottom: `${1 * scale}rem`,
                                color: '#fff',
                                fontFamily: 'var(--font-tamanegi)',
                            }}>
                                デッキを選択
                            </h2>

                            {/* 左右分割: プレイヤー | VS | CPU */}
                            <div style={{
                                display: 'flex',
                                gap: `${1.5 * scale}rem`,
                                alignItems: 'flex-start',
                                marginBottom: `${1 * scale}rem`,
                            }}>
                                {/* 左: プレイヤー側 */}
                                <div style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: `${0.5 * scale}rem`,
                                }}>
                                    <h3 style={{
                                        fontSize: `${1.2 * scale}rem`,
                                        margin: 0,
                                        color: '#63b3ed',
                                        fontFamily: 'var(--font-tamanegi)',
                                    }}>
                                        あなた
                                    </h3>
                                    <div style={{
                                        display: 'flex',
                                        gap: `${0.5 * scale}rem`,
                                    }}>
                                        {(['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'] as ClassType[]).map((cls) => {
                                            const config = {
                                                SENKA: { img: senkaLeaderImg, name: '盞華', color: '#e94560', gradient: 'linear-gradient(180deg, #2c0b0e 0%, #1a1a2e 100%)', shadow: 'rgba(233, 69, 96, 0.2)', subtitle: 'アグロ / ラッシュ' },
                                                AJA: { img: azyaLeaderImg, name: 'あじゃ', color: '#45a2e9', gradient: 'linear-gradient(180deg, #0f1c2e 0%, #1a1a2e 100%)', shadow: 'rgba(69, 162, 233, 0.2)', subtitle: 'コントロール / テクニカル' },
                                                YORUKA: { img: yorukaLeaderImg, name: 'Y', color: '#a855f7', gradient: 'linear-gradient(180deg, #1a0f2e 0%, #1a1a2e 100%)', shadow: 'rgba(168, 85, 247, 0.2)', subtitle: 'ミッドレンジ / トリッキー' },
                                                TSUBUMARU: { img: tsubumaruLeaderImg, name: 'つぶまる', color: '#4ade80', gradient: 'linear-gradient(180deg, #0b2e15 0%, #1a1a2e 100%)', shadow: 'rgba(74, 222, 128, 0.2)', subtitle: 'コンボ / ラッシュ' },
                                            }[cls];
                                            const isSelected = selectedPlayerClass === cls;
                                            return (
                                                <div
                                                    key={cls}
                                                    onClick={() => setSelectedPlayerClass(cls)}
                                                    style={{
                                                        width: 140 * scale,
                                                        borderRadius: 10 * scale,
                                                        overflow: 'hidden',
                                                        cursor: 'pointer',
                                                        border: isSelected ? `3px solid ${config.color}` : '2px solid rgba(255, 255, 255, 0.2)',
                                                        transition: 'transform 0.2s, box-shadow 0.2s, border 0.2s',
                                                        boxShadow: isSelected
                                                            ? `0 8px 25px ${config.shadow}, 0 0 15px ${config.color}40`
                                                            : `0 4px 15px rgba(0, 0, 0, 0.5)`,
                                                        background: config.gradient,
                                                        transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                                                    }}
                                                >
                                                    <img src={config.img} alt={config.name} style={{
                                                        width: '100%',
                                                        height: 110 * scale,
                                                        objectFit: 'cover',
                                                        objectPosition: cls === 'AJA' ? 'center top' : 'center',
                                                    }} />
                                                    <div style={{ padding: `${6 * scale}px`, textAlign: 'center' }}>
                                                        <h3 style={{ fontSize: `${1 * scale}rem`, color: config.color, margin: 0 }}>{config.name}</h3>
                                                        <p style={{ color: '#aaa', margin: `${2 * scale}px 0 0`, fontSize: `${0.6 * scale}rem`, fontFamily: 'var(--font-tamanegi)' }}>{config.subtitle}</p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* VS */}
                                <div style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    paddingTop: `${3 * scale}rem`,
                                }}>
                                    <div style={{
                                        fontSize: `${2 * scale}rem`,
                                        fontWeight: 'bold',
                                        color: '#e94560',
                                        textShadow: '0 0 20px rgba(233, 69, 96, 0.5)',
                                        fontFamily: 'var(--font-tamanegi)',
                                    }}>
                                        VS
                                    </div>
                                </div>

                                {/* 右: CPU側 */}
                                <div style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: `${0.5 * scale}rem`,
                                }}>
                                    <h3 style={{
                                        fontSize: `${1.2 * scale}rem`,
                                        margin: 0,
                                        color: '#e94560',
                                        fontFamily: 'var(--font-tamanegi)',
                                    }}>
                                        CPU
                                    </h3>
                                    <div style={{
                                        display: 'flex',
                                        gap: `${0.5 * scale}rem`,
                                    }}>
                                        {(['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'] as ClassType[]).map((cls) => {
                                            const config = {
                                                SENKA: { img: senkaLeaderImg, name: '盞華', color: '#e94560', gradient: 'linear-gradient(180deg, #2c0b0e 0%, #1a1a2e 100%)', shadow: 'rgba(233, 69, 96, 0.2)', subtitle: 'アグロ / ラッシュ' },
                                                AJA: { img: azyaLeaderImg, name: 'あじゃ', color: '#45a2e9', gradient: 'linear-gradient(180deg, #0f1c2e 0%, #1a1a2e 100%)', shadow: 'rgba(69, 162, 233, 0.2)', subtitle: 'コントロール / テクニカル' },
                                                YORUKA: { img: yorukaLeaderImg, name: 'Y', color: '#a855f7', gradient: 'linear-gradient(180deg, #1a0f2e 0%, #1a1a2e 100%)', shadow: 'rgba(168, 85, 247, 0.2)', subtitle: 'ミッドレンジ / トリッキー' },
                                                TSUBUMARU: { img: tsubumaruLeaderImg, name: 'つぶまる', color: '#4ade80', gradient: 'linear-gradient(180deg, #0b2e15 0%, #1a1a2e 100%)', shadow: 'rgba(74, 222, 128, 0.2)', subtitle: 'コンボ / ラッシュ' },
                                            }[cls];
                                            const isSelected = selectedOpponentClass === cls;
                                            return (
                                                <div
                                                    key={cls}
                                                    onClick={() => setSelectedOpponentClass(cls)}
                                                    style={{
                                                        width: 140 * scale,
                                                        borderRadius: 10 * scale,
                                                        overflow: 'hidden',
                                                        cursor: 'pointer',
                                                        border: isSelected ? `3px solid ${config.color}` : '2px solid rgba(255, 255, 255, 0.2)',
                                                        transition: 'transform 0.2s, box-shadow 0.2s, border 0.2s',
                                                        boxShadow: isSelected
                                                            ? `0 8px 25px ${config.shadow}, 0 0 15px ${config.color}40`
                                                            : `0 4px 15px rgba(0, 0, 0, 0.5)`,
                                                        background: config.gradient,
                                                        transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                                                    }}
                                                >
                                                    <img src={config.img} alt={config.name} style={{
                                                        width: '100%',
                                                        height: 110 * scale,
                                                        objectFit: 'cover',
                                                        objectPosition: cls === 'AJA' ? 'center top' : 'center',
                                                    }} />
                                                    <div style={{ padding: `${6 * scale}px`, textAlign: 'center' }}>
                                                        <h3 style={{ fontSize: `${1 * scale}rem`, color: config.color, margin: 0 }}>{config.name}</h3>
                                                        <p style={{ color: '#aaa', margin: `${2 * scale}px 0 0`, fontSize: `${0.6 * scale}rem`, fontFamily: 'var(--font-tamanegi)' }}>{config.subtitle}</p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {/* ランダムパネル */}
                                    <div
                                        onClick={() => setSelectedOpponentClass('RANDOM')}
                                        style={{
                                            width: `calc(${140 * 3 * scale}px + ${0.5 * 2 * scale}rem)`,
                                            height: 50 * scale,
                                            border: selectedOpponentClass === 'RANDOM' ? '3px solid #ffd700' : '2px solid rgba(255, 255, 255, 0.2)',
                                            borderRadius: 10 * scale,
                                            background: 'linear-gradient(180deg, #2d2d0a 0%, #1a1a2e 100%)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: `${0.5 * scale}rem`,
                                            cursor: 'pointer',
                                            transition: 'transform 0.2s, border 0.2s, box-shadow 0.2s',
                                            boxShadow: selectedOpponentClass === 'RANDOM'
                                                ? '0 8px 25px rgba(255, 215, 0, 0.3), 0 0 15px rgba(255, 215, 0, 0.4)'
                                                : '0 4px 15px rgba(0, 0, 0, 0.3)',
                                            transform: selectedOpponentClass === 'RANDOM' ? 'scale(1.03)' : 'scale(1)',
                                        }}
                                    >
                                        <span style={{ display: 'flex', width: `${1.3 * scale}rem`, height: `${1.3 * scale}rem`, color: '#ffd700' }}><HomeIcon name="dice" /></span>
                                        <h3 style={{ fontSize: `${0.9 * scale}rem`, color: '#ffd700', margin: 0, fontFamily: 'var(--font-tamanegi)' }}>ランダム</h3>
                                    </div>
                                </div>
                            </div>

                            {/* ゲームスタートボタン */}
                            <button
                                onClick={handleCpuGameStart}
                                disabled={!selectedPlayerClass}
                                style={{
                                    padding: `${0.8 * scale}rem ${3 * scale}rem`,
                                    fontSize: `${1.2 * scale}rem`,
                                    background: selectedPlayerClass
                                        ? 'linear-gradient(135deg, #48bb78, #38a169)'
                                        : '#4a5568',
                                    border: 'none',
                                    borderRadius: 8 * scale,
                                    color: 'white',
                                    cursor: selectedPlayerClass ? 'pointer' : 'not-allowed',
                                    fontFamily: 'var(--font-tamanegi)',
                                    fontWeight: 'bold',
                                    marginBottom: `${0.5 * scale}rem`,
                                    boxShadow: selectedPlayerClass
                                        ? '0 4px 20px rgba(72, 187, 120, 0.4)'
                                        : 'none',
                                    transition: 'all 0.2s',
                                }}
                            >
                                ゲームスタート
                            </button>

                            {/* 戻るボタン */}
                            <button
                                onClick={handleCancelClassSelect}
                                style={{
                                    padding: `${0.6 * scale}rem ${1.5 * scale}rem`,
                                    fontSize: `${0.85 * scale}rem`,
                                    background: 'transparent',
                                    border: '2px solid rgba(255, 255, 255, 0.3)',
                                    borderRadius: 8 * scale,
                                    color: 'white',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                }}
                                onMouseOver={(e) => {
                                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                                }}
                                onMouseOut={(e) => {
                                    e.currentTarget.style.background = 'transparent';
                                }}
                            >
                                戻る
                            </button>
                        </>
                    ) : (
                        <>
                            {/* 非CPU戦：従来の1クラス選択UI */}
                            <h2 style={{
                                fontSize: `${2 * scale}rem`,
                                marginBottom: `${2 * scale}rem`,
                                color: '#fff',
                                fontFamily: 'var(--font-tamanegi)',
                            }}>
                                クラスを選択
                            </h2>

                            <div style={{
                                display: 'flex',
                                gap: `${1.5 * scale}rem`,
                                marginBottom: `${1 * scale}rem`,
                            }}>
                                {(['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'] as ClassType[]).map((cls) => {
                                    const config = {
                                        SENKA: { img: senkaLeaderImg, name: '盞華', color: '#e94560', gradient: 'linear-gradient(180deg, #2c0b0e 0%, #1a1a2e 100%)', hoverShadow: 'rgba(255, 100, 100, 0.5)' },
                                        AJA: { img: azyaLeaderImg, name: 'あじゃ', color: '#45a2e9', gradient: 'linear-gradient(180deg, #0f1c2e 0%, #1a1a2e 100%)', hoverShadow: 'rgba(100, 200, 255, 0.5)' },
                                        YORUKA: { img: yorukaLeaderImg, name: 'Y', color: '#a855f7', gradient: 'linear-gradient(180deg, #1a0f2e 0%, #1a1a2e 100%)', hoverShadow: 'rgba(200, 100, 255, 0.5)' },
                                        TSUBUMARU: { img: tsubumaruLeaderImg, name: 'つぶまる', color: '#4ade80', gradient: 'linear-gradient(180deg, #0b2e15 0%, #1a1a2e 100%)', hoverShadow: 'rgba(74, 222, 128, 0.5)' },
                                    }[cls];
                                    const subtitles: Record<ClassType, string> = { SENKA: 'アグロ / ラッシュ', AJA: 'コントロール / テクニカル', YORUKA: 'ミッドレンジ / トリッキー', TSUBUMARU: 'コンボ / ラッシュ' };
                                    const descs: Record<ClassType, string> = { SENKA: '突進フォロワーと多面展開で\n相手を圧倒する。', AJA: '強力な除去と堅牢な守護で\n盤面を支配する。', YORUKA: '墓地をリソースにする変則的な戦法で\n相手を翻弄する。', TSUBUMARU: '手札を回してコンボを繋ぎ\nハムチャン軍団で殴り倒す。' };
                                    return (
                                        <div
                                            key={cls}
                                            onClick={() => handleClassSelected(cls)}
                                            style={{
                                                width: 200 * scale,
                                                borderRadius: 12 * scale,
                                                overflow: 'hidden',
                                                cursor: 'pointer',
                                                border: '3px solid rgba(255, 255, 255, 0.3)',
                                                transition: 'transform 0.2s, box-shadow 0.2s',
                                                boxShadow: '0 4px 15px rgba(0, 0, 0, 0.5)',
                                                background: config.gradient,
                                            }}
                                            onMouseOver={(e) => {
                                                e.currentTarget.style.transform = 'translateY(-10px) scale(1.05)';
                                                e.currentTarget.style.boxShadow = `0 8px 25px ${config.hoverShadow}`;
                                            }}
                                            onMouseOut={(e) => {
                                                e.currentTarget.style.transform = 'translateY(0) scale(1)';
                                                e.currentTarget.style.boxShadow = '0 4px 15px rgba(0, 0, 0, 0.5)';
                                            }}
                                        >
                                            <img src={config.img} alt={config.name} style={{ width: '100%', height: 168 * scale, objectFit: 'cover', objectPosition: cls === 'AJA' ? 'center top' : 'center' }} />
                                            <div style={{ padding: `${8 * scale}px`, textAlign: 'center' }}>
                                                <h3 style={{ fontSize: `${1.4 * scale}rem`, color: config.color, margin: 0 }}>{config.name}</h3>
                                                <p style={{ color: '#aaa', margin: `${4 * scale}px 0`, fontSize: `${0.75 * scale}rem` }}>{subtitles[cls]}</p>
                                                <p style={{ fontSize: `${0.65 * scale}rem`, opacity: 0.8, lineHeight: 1.3, margin: 0, whiteSpace: 'pre-line' }}>
                                                    {descs[cls]}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* ランクマッチの場合、レート表示 */}
                            {classSelectMode === 'RANKED_MATCH' && !loadingRatings && (
                                <div style={{
                                    display: 'flex',
                                    gap: `${1.5 * scale}rem`,
                                    marginBottom: `${2 * scale}rem`,
                                }}>
                                    {(['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU'] as ClassType[]).map((classType) => {
                                        const rating = classRatings[classType];
                                        const ratingValue = rating?.rating ?? 0;
                                        const rank = getRankFromRating(ratingValue);
                                        const rankColor = RANK_COLORS[rank];
                                        const rankName = RANK_DISPLAY_NAMES[rank];

                                        return (
                                            <div key={classType} style={{
                                                width: 200 * scale,
                                                textAlign: 'center',
                                                color: '#fff',
                                            }}>
                                                <div style={{
                                                    fontSize: `${1 * scale}rem`,
                                                    color: rankColor,
                                                    fontWeight: 'bold',
                                                }}>
                                                    {rankName}
                                                </div>
                                                <div style={{
                                                    fontSize: `${1.2 * scale}rem`,
                                                    color: '#4ade80',
                                                    fontWeight: 'bold',
                                                }}>
                                                    {ratingValue}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {/* 戻るボタン */}
                            <button
                                onClick={handleCancelClassSelect}
                                style={{
                                    padding: `${0.8 * scale}rem ${2 * scale}rem`,
                                    fontSize: `${1 * scale}rem`,
                                    background: 'transparent',
                                    border: '2px solid rgba(255, 255, 255, 0.3)',
                                    borderRadius: 8 * scale,
                                    color: 'white',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                }}
                                onMouseOver={(e) => {
                                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.5)';
                                }}
                                onMouseOut={(e) => {
                                    e.currentTarget.style.background = 'transparent';
                                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.3)';
                                }}
                            >
                                戻る
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};
