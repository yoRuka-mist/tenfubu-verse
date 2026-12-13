import React, { useEffect, useState, useMemo } from 'react';
import { ClassType, Player } from '../core/types';
import { usePerformanceMode } from '../hooks/usePerformanceMode';
import './BattleIntro.css';
import { RankType, RANK_DISPLAY_NAMES } from '../firebase/rating';

// Helper function to resolve asset paths with base URL for GitHub Pages deployment
const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

// Helper to get leader image by class
const getLeaderImg = (cls: ClassType): string => {
    if (cls === 'YORUKA') return getAssetUrl('/leaders/yoRuka_leader.png');
    if (cls === 'AJA') return getAssetUrl('/leaders/azya_leader.png');
    if (cls === 'TSUBUMARU') return getAssetUrl('/leaders/tsubumaru_leader.png');
    if (cls === 'GENEI') return getAssetUrl('/cards/genei/leader_soushippu.png');
    return getAssetUrl('/leaders/senka_leader.png');
};

const classNames: Record<ClassType, string> = {
    SENKA: '盞華', AJA: 'あじゃ', YORUKA: 'yoRuka', TSUBUMARU: 'つぶまる', GENEI: '幻影の陣'
};

// 日本画の霞文。外側の雲と、山の稜線からのぞく雲を別々に流す。
function Kasumi({ mine }: { mine: boolean }) {
    const id = mine ? 'kasumi-left' : 'kasumi-right';
    return (
        <svg className="duel-kasumi" viewBox="0 0 500 360" preserveAspectRatio="none" aria-hidden="true">
            <defs>
                <linearGradient id={id} x1="0" y1="0" x2="1" y2=".2">
                    <stop stopColor="#ae712f" />
                    <stop offset=".26" stopColor="#ffdf94" />
                    <stop offset=".54" stopColor="#ffeac1" />
                    <stop offset="1" stopColor="#edae58" stopOpacity=".38" />
                </linearGradient>
                <g id={id + '-cloud'} fill={'url(#' + id + ')'}>
                    <path d="M0 0H167a3 3 0 0 1 0 6h-54a4 4 0 0 0 0 8h98a5 5 0 0 1 0 10h-56a3 3 0 0 0 0 6h22a3 3 0 0 1 0 6H0v-7h73a3 3 0 0 0 0-6H0V12h41a3 3 0 0 0 0-6H0Z" />
                    <rect x="181" width="42" height="4" rx="2" />
                    <rect x="227" y="15" width="35" height="3" rx="1.5" />
                    <rect x="63" y="43" width="79" height="3" rx="1.5" />
                    <path fill="none" stroke="#ffe69c" strokeWidth=".85" d="M0 -4H113M144 27H244M0 39H54" />
                </g>
            </defs>
            <g className="duel-clouds">
                <use href={'#' + id + '-cloud'} transform="translate(-28 91) scale(.93 .69)" />
                <use href={'#' + id + '-cloud'} transform="translate(-76 154) scale(.95 .5)" opacity=".58" />
            </g>
            <use href={'#' + id + '-cloud'} transform="translate(606 45) scale(-1.12 .66)" opacity=".75" />
            <use href={'#' + id + '-cloud'} transform="translate(601 186) scale(-1.22 .63)" opacity=".45" />
        </svg>
    );
}

function DuelPortrait({ player, rank, mine, phase, first, zoom, opacity }: {
    player: Player; rank?: RankType; mine: boolean; phase: number; first: boolean; zoom: number; opacity: number;
}) {
    return (
        <section className={mine ? 'duel-side duel-mine' : 'duel-side duel-rival'}>
            <div className="duel-view">
                <div className="duel-sun" />
                <svg className="duel-ridges" viewBox="0 0 600 400" preserveAspectRatio="none" aria-hidden="true">
                    <path fill="currentColor" opacity=".5" d="M0 175 54 145 87 157 161 84 179 107 206 99 276 180 373 123 425 151 501 84 538 122 600 101V400H0Z" />
                    <path fill="#040919" opacity=".54" d="M0 142 38 177 88 202 164 165 234 217 330 156 422 200 493 152 532 165 600 120V400H0Z" />
                    <path fill="#060815" d="M0 201 69 256 130 237 221 272 347 218 381 233 475 181 495 192 600 155V400H0Z" />
                </svg>
                <Kasumi mine={mine} />
                <img className="duel-portrait" data-leader={player.class} src={getLeaderImg(player.class)} alt=""
                    style={{ opacity, transform: 'translate(-50%, var(--eyes)) scale(' + zoom + ')' }} />
                <div className="duel-shade" />
                {phase >= 2 && phase < 6 && <div className="duel-name">
                    <div className="duel-clan"><span>{classNames[player.class]}</span></div>
                    <strong title={player.name}>{player.name}</strong>
                    {rank && <small style={{ color: getRankColor(rank) }}>{RANK_DISPLAY_NAMES[rank]}</small>}
                </div>}
                {phase === 5 && <div className="duel-seal">{first ? '先攻' : '後攻'}</div>}
            </div>
        </section>
    );
}

// GameScreenと同じ定数を使用
const LEADER_SIZE = 240;

// ランク色取得
const getRankColor = (rank: RankType): string => {
    switch (rank) {
        case 'BRONZE': return '#cd7f32';
        case 'SILVER': return '#c0c0c0';
        case 'GOLD': return '#ffd700';
        case 'PLATINUM': return '#e5e4e2';
        case 'DIAMOND': return '#b9f2ff';
        case 'MASTER': return '#ff1493';
        default: return '#ffffff';
    }
};

interface BattleIntroProps {
    myPlayer: Player;
    opponentPlayer: Player;
    isFirstPlayer: boolean; // 先攻かどうか（GameScreen側で決定）
    onComplete: () => void; // 演出完了時のコールバック
    scale?: number; // スケールファクター
    onVsImpact?: () => void; // VS着地時のSE再生コールバック
    onCoinToss?: () => void; // コイントス時のSE再生コールバック
    onImpact?: () => void; // 衝撃音（リーダー衝突/ネームプレート表示）のSE再生コールバック
    onOrbLand?: () => void; // 光の玉着地時のSE再生コールバック
    onFadeInBoard?: () => void; // 盤面フェードイン開始のコールバック
    isMobile?: boolean; // モバイルかどうか
    isRankedMatch?: boolean; // ランクマッチかどうか
    myRank?: RankType; // 自分のランク
    opponentRank?: RankType; // 相手のランク
}

type AnimationPhase =
    | 'fade-in'           // シーン開始フェード
    | 'leaders-enter'     // リーダー登場
    | 'nameplate'         // ネームプレート表示
    | 'vs-display'        // VS表示
    | 'coin-toss'         // コイントス
    | 'turn-order'        // 先攻/後攻表示
    | 'leader-to-orb'     // リーダー→光の玉への変化
    | 'orb-pause'         // 光の玉で停滞（背景フェードアウト）
    | 'orb-fly'           // 光の玉がリーダー枠へ飛行
    | 'leader-appear'     // リーダー再生成
    | 'complete';         // 完了

export const BattleIntro: React.FC<BattleIntroProps> = ({
    myPlayer,
    opponentPlayer,
    isFirstPlayer,
    onComplete,
    scale = 1,
    onVsImpact,
    onCoinToss,
    onImpact,
    onOrbLand,
    onFadeInBoard,
    isMobile = false,
    isRankedMatch = false,
    myRank,
    opponentRank
}) => {
    const [phase, setPhase] = useState<AnimationPhase>('fade-in');
    const [shakeScreen, setShakeScreen] = useState(false);

    // パフォーマンスモード（4K等の高解像度時は軽量モード）
    const { isLightMode } = usePerformanceMode();

    // 光の玉アニメーション用の状態
    const [leaderScale, setLeaderScale] = useState(1); // リーダー画像のスケール
    const [leaderOpacity, setLeaderOpacity] = useState(1); // リーダー画像の透明度
    const [orbScale, setOrbScale] = useState(0); // 光の玉のスケール
    const [orbOpacity, setOrbOpacity] = useState(0); // 光の玉の透明度
    const [backgroundOpacity, setBackgroundOpacity] = useState(1); // 背景（斜め分割等）の透明度
    const [orbPosition, setOrbPosition] = useState({ myX: 0, myY: 0, opX: 0, opY: 0 }); // 光の玉の位置
    const [finalLeaderScale, setFinalLeaderScale] = useState(0); // 最終リーダー画像のスケール
    const [finalLeaderOpacity, setFinalLeaderOpacity] = useState(0); // 最終リーダー画像の透明度
    const [landingParticles, setLandingParticles] = useState<{ id: number; x: number; y: number; angle: number; dist: number; size: number; delay: number; color: string }[]>([]); // 着地パーティクル

    // リーダー枠の目標座標を計算（GameScreenのレイアウトに基づく）
    // GameScreenから渡されるscaleを使用して、座標計算の整合性を保つ
    const leaderTargetPositions = useMemo(() => {
        const windowW = window.innerWidth;
        const windowH = window.innerHeight;

        // GameScreenと同じスケールを使用（propsのscaleはGameScreenのuseScaleFactorで計算済み）
        const gameScale = scale;

        // 左サイドバーの幅（isMobile ? 280 : 340）
        const sidebarWidth = (isMobile ? 280 : 340) * gameScale;

        // 盤面エリアの幅と中心
        const boardWidth = windowW - sidebarWidth;
        const boardCenterX = sidebarWidth + boardWidth / 2;

        // プレイヤーリーダー: bottom: -20 * scale, left: 50%, translateX(-50%)
        // 実際の位置: 盤面の下端から-20px上
        const playerLeaderX = boardCenterX;
        const playerLeaderY = windowH - (-20 * gameScale) - (LEADER_SIZE * gameScale) / 2;

        // 相手リーダー: top: -20 * scale, left: 50%, translateX(-50%)
        // 実際の位置: 盤面の上端から-20px上（つまり上にはみ出る）
        const opponentLeaderX = boardCenterX;
        const opponentLeaderY = (-20 * gameScale) + (LEADER_SIZE * gameScale) / 2;

        return {
            player: { x: playerLeaderX, y: playerLeaderY },
            opponent: { x: opponentLeaderX, y: opponentLeaderY },
            leaderSize: LEADER_SIZE * gameScale
        };
    }, [isMobile, scale]);

    // リーダー画像の初期位置（対戦カード内の中心位置）
    // 光の玉は画面の25%/75%位置に配置
    const leaderInitialPositions = useMemo(() => {
        const windowW = window.innerWidth;
        const windowH = window.innerHeight;

        // 左側エリアの中心（自分）- 画面幅の25%位置
        const myX = windowW * 0.25;
        const myY = windowH * 0.5;

        // 右側エリアの中心（相手）- 画面幅の75%位置
        const opX = windowW * 0.75;
        const opY = windowH * 0.5;

        return { myX, myY, opX, opY };
    }, [scale, isMobile]);

    // 演出フェーズ管理
    useEffect(() => {
        const timings: Record<string, number> = {
            'fade-in': 500,
            'leaders-enter': 1200,
            'nameplate': 800,
            'vs-display': 1500,
            'coin-toss': 1500,
            'turn-order': 1000,
            'leader-to-orb': 800,
            'orb-pause': 1000,
            'orb-fly': 900, // 1.5倍に延長
            'leader-appear': 600,
        };

        if (phase === 'complete') {
            // 盤面のフェードインを開始（リーダー枠のリーダーは表示し続ける）
            onFadeInBoard?.();

            // GameScreenのフェードイン（0.5s）が完了するまで待ってからonCompleteを呼ぶ
            const timer = setTimeout(() => {
                onComplete();
            }, 700); // GameScreenのtransition時間（0.5s）+ 余裕
            return () => clearTimeout(timer);
        }

        const nextPhase: { [key in AnimationPhase]?: AnimationPhase } = {
            'fade-in': 'leaders-enter',
            'leaders-enter': 'nameplate',
            'nameplate': 'vs-display',
            'vs-display': 'coin-toss',
            'coin-toss': 'turn-order',
            'turn-order': 'leader-to-orb',
            'leader-to-orb': 'orb-pause',
            'orb-pause': 'orb-fly',
            'orb-fly': 'leader-appear',
            'leader-appear': 'complete',
        };

        const timer = setTimeout(() => {
            const next = nextPhase[phase];
            if (next) {
                setPhase(next);
            }
        }, timings[phase] || 1000);

        return () => clearTimeout(timer);
    }, [phase, onComplete, isFirstPlayer]);

    // VS表示時の画面振動とSE再生
    useEffect(() => {
        if (phase === 'vs-display') {
            const timer = setTimeout(() => {
                setShakeScreen(true);
                onVsImpact?.();
                setTimeout(() => setShakeScreen(false), 300);
            }, 800);
            return () => clearTimeout(timer);
        }
    }, [phase, onVsImpact]);

    // コイントス時のSE再生
    useEffect(() => {
        if (phase === 'coin-toss') {
            onCoinToss?.();
        }
    }, [phase, onCoinToss]);

    // リーダー衝突時のSE再生（leaders-enterフェーズの終わり頃）
    useEffect(() => {
        if (phase === 'leaders-enter') {
            const timer = setTimeout(() => {
                onImpact?.();
            }, 1000);
            return () => clearTimeout(timer);
        }
    }, [phase, onImpact]);

    // ネームプレート表示時のSE再生
    useEffect(() => {
        if (phase === 'nameplate') {
            onImpact?.();
        }
    }, [phase, onImpact]);

    // リーダー→光の玉への変化アニメーション
    useEffect(() => {
        if (phase === 'leader-to-orb') {
            const duration = 800;
            const startTime = Date.now();
            let animationId: number;

            const animate = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(elapsed / duration, 1);
                const eased = 1 - Math.pow(1 - progress, 3); // ease-out

                // リーダー画像を縮小・透明化
                setLeaderScale(1 - eased * 0.7); // 1 → 0.3
                setLeaderOpacity(1 - eased); // 1 → 0

                // 光の玉を出現・拡大
                setOrbScale(eased * 1.5); // 0 → 1.5
                setOrbOpacity(Math.min(eased * 1.5, 1)); // 0 → 1

                if (progress < 1) {
                    animationId = requestAnimationFrame(animate);
                }
            };

            // 初期位置を設定
            setOrbPosition(leaderInitialPositions);
            animationId = requestAnimationFrame(animate);

            return () => cancelAnimationFrame(animationId);
        }
    }, [phase, leaderInitialPositions]);

    // 光の玉停滞中の背景フェードアウト
    useEffect(() => {
        if (phase === 'orb-pause') {
            const duration = 800;
            const startTime = Date.now();
            let animationId: number;

            const animate = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(elapsed / duration, 1);
                const eased = progress; // linear

                setBackgroundOpacity(1 - eased); // 1 → 0

                if (progress < 1) {
                    animationId = requestAnimationFrame(animate);
                }
            };

            animationId = requestAnimationFrame(animate);

            return () => cancelAnimationFrame(animationId);
        }
    }, [phase]);

    // 光の玉の弧を描く移動
    useEffect(() => {
        if (phase === 'orb-fly') {
            const duration = 900; // 1.5倍に延長
            const startTime = Date.now();
            let animationId: number;

            // 開始位置
            const startMyX = leaderInitialPositions.myX;
            const startMyY = leaderInitialPositions.myY;
            const startOpX = leaderInitialPositions.opX;
            const startOpY = leaderInitialPositions.opY;

            // 終了位置（リーダー枠）
            const endMyX = leaderTargetPositions.player.x;
            const endMyY = leaderTargetPositions.player.y;
            const endOpX = leaderTargetPositions.opponent.x;
            const endOpY = leaderTargetPositions.opponent.y;

            const animate = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(elapsed / duration, 1);
                // ease-in: 最初ゆっくり、最後に加速
                const eased = progress * progress * progress; // cubic ease-in

                // 自分のリーダー: 左下→下への弧
                // ベジェ曲線的な動き（左下に膨らんでから下へ）
                const myControlX = startMyX - 200 * scale; // 左に膨らむ
                const myControlY = (startMyY + endMyY) / 2 + 100 * scale; // 下に膨らむ
                const myX = (1 - eased) * (1 - eased) * startMyX + 2 * (1 - eased) * eased * myControlX + eased * eased * endMyX;
                const myY = (1 - eased) * (1 - eased) * startMyY + 2 * (1 - eased) * eased * myControlY + eased * eased * endMyY;

                // 相手のリーダー: 右上→上への弧
                const opControlX = startOpX + 200 * scale; // 右に膨らむ
                const opControlY = (startOpY + endOpY) / 2 - 100 * scale; // 上に膨らむ
                const opX = (1 - eased) * (1 - eased) * startOpX + 2 * (1 - eased) * eased * opControlX + eased * eased * endOpX;
                const opY = (1 - eased) * (1 - eased) * startOpY + 2 * (1 - eased) * eased * opControlY + eased * eased * endOpY;

                setOrbPosition({ myX, myY, opX, opY });

                // 光の玉を徐々に縮小
                setOrbScale(1.5 - eased * 1.0); // 1.5 → 0.5

                if (progress < 1) {
                    animationId = requestAnimationFrame(animate);
                }
            };

            animationId = requestAnimationFrame(animate);

            return () => cancelAnimationFrame(animationId);
        }
    }, [phase, leaderInitialPositions, leaderTargetPositions, scale]);

    // リーダー再生成アニメーション
    useEffect(() => {
        if (phase === 'leader-appear') {
            const duration = 600;
            const startTime = Date.now();
            let animationId: number;

            // 着地SE
            onOrbLand?.();

            // 画面振動
            setShakeScreen(true);
            setTimeout(() => setShakeScreen(false), 300);

            // パーティクル生成（自分リーダー: 青系、相手リーダー: 赤系）
            const playerX = leaderTargetPositions.player.x;
            const playerY = leaderTargetPositions.player.y;
            const opponentX = leaderTargetPositions.opponent.x;
            const opponentY = leaderTargetPositions.opponent.y;
            const particleCount = 24; // 各リーダーから24個

            const particles: typeof landingParticles = [];
            // 自分リーダーのパーティクル（青系）
            for (let i = 0; i < particleCount; i++) {
                const angle = (i / particleCount) * 360 + (Math.random() - 0.5) * 15;
                particles.push({
                    id: i,
                    x: playerX,
                    y: playerY,
                    angle,
                    dist: 80 + Math.random() * 120,
                    size: 8 + Math.random() * 12,
                    delay: Math.random() * 0.1,
                    color: `hsl(${200 + Math.random() * 40}, 80%, ${60 + Math.random() * 20}%)` // 青〜シアン系
                });
            }
            // 相手リーダーのパーティクル（赤系）
            for (let i = 0; i < particleCount; i++) {
                const angle = (i / particleCount) * 360 + (Math.random() - 0.5) * 15;
                particles.push({
                    id: particleCount + i,
                    x: opponentX,
                    y: opponentY,
                    angle,
                    dist: 80 + Math.random() * 120,
                    size: 8 + Math.random() * 12,
                    delay: Math.random() * 0.1,
                    color: `hsl(${0 + Math.random() * 30}, 80%, ${55 + Math.random() * 20}%)` // 赤〜オレンジ系
                });
            }
            setLandingParticles(particles);

            // パーティクルを一定時間後にクリア
            const clearTimer = setTimeout(() => {
                setLandingParticles([]);
            }, 800);

            const animate = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(elapsed / duration, 1);
                const eased = 1 - Math.pow(1 - progress, 3); // ease-out

                // 光の玉を消す
                setOrbOpacity(1 - eased); // 1 → 0

                // リーダー画像を出現
                setFinalLeaderScale(eased); // 0 → 1
                setFinalLeaderOpacity(eased); // 0 → 1

                if (progress < 1) {
                    animationId = requestAnimationFrame(animate);
                }
            };

            animationId = requestAnimationFrame(animate);

            return () => {
                cancelAnimationFrame(animationId);
                clearTimeout(clearTimer);
            };
        }
    }, [phase, onOrbLand, leaderTargetPositions]);

    const phaseIndex = [
        'fade-in', 'leaders-enter', 'nameplate', 'vs-display', 'coin-toss', 'turn-order',
        'leader-to-orb', 'orb-pause', 'orb-fly', 'leader-appear', 'complete'
    ].indexOf(phase);

    const showBackground = phaseIndex <= 7;

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                background: phaseIndex >= 7 ? 'transparent' : '#0a0a0f', // orb-pause以降は透明に
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: phaseIndex >= 6 ? 'visible' : 'hidden', // 光の玉フェーズ以降はoverflow:visibleでグローが切れないように
                animation: shakeScreen ? 'screenShake 0.3s ease-in-out' : undefined,
                pointerEvents: phaseIndex >= 9 ? 'none' : 'auto', // leader-appear以降はクリック透過
            }}
        >
            {/* フェードインオーバーレイ */}
            <div
                style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'black',
                    opacity: phase === 'fade-in' ? 1 : 0,
                    transition: 'opacity 0.5s ease-out',
                    pointerEvents: 'none',
                    zIndex: 10000,
                }}
            />

            {showBackground && (
                <div className={'duel-scene' + (phaseIndex > 0 ? ' duel-enter' : '') + (isLightMode ? ' duel-light' : '')}
                    style={{ opacity: backgroundOpacity }}>
                    <DuelPortrait player={myPlayer} mine first={isFirstPlayer} rank={isRankedMatch ? myRank : undefined}
                        phase={phaseIndex} zoom={leaderScale} opacity={leaderOpacity} />
                    <DuelPortrait player={opponentPlayer} mine={false} first={!isFirstPlayer} rank={isRankedMatch ? opponentRank : undefined}
                        phase={phaseIndex} zoom={leaderScale} opacity={leaderOpacity} />
                    {phaseIndex >= 1 && <div className="duel-cut" />}
                    {phaseIndex >= 3 && phaseIndex <= 5 && (
                        <div className="duel-center">
                            <div className={'duel-coin' + (phase === 'coin-toss' ? ' duel-toss' : '')}>
                                <span>VS</span>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* 光の玉（リーダー縮小時から表示、背景フェードアウト中も表示し続ける） */}
            {/* boxShadowの代わりにradial-gradientでグローを表現（clipPathの影響を受けない） */}
            {phaseIndex >= 6 && phaseIndex <= 9 && (
                <>
                    {/* 自分の光の玉 - グローをradial-gradientで表現 */}
                    <div
                        style={{
                            position: 'fixed',
                            left: orbPosition.myX,
                            top: orbPosition.myY,
                            transform: `translate(-50%, -50%) scale(${orbScale})`,
                            opacity: orbOpacity,
                            width: 400 * scale, // グロー込みの全体サイズ
                            height: 400 * scale,
                            borderRadius: '50%',
                            background: isLightMode
                                ? 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(100,180,255,0.9) 15%, rgba(59,130,246,0.6) 30%, rgba(59,130,246,0.2) 50%, transparent 70%)'
                                : 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(100,180,255,0.9) 12%, rgba(59,130,246,0.7) 25%, rgba(59,130,246,0.4) 40%, rgba(59,130,246,0.15) 60%, transparent 80%)',
                            zIndex: 500,
                            pointerEvents: 'none',
                        }}
                    />

                    {/* 相手の光の玉 - グローをradial-gradientで表現 */}
                    <div
                        style={{
                            position: 'fixed',
                            left: orbPosition.opX,
                            top: orbPosition.opY,
                            transform: `translate(-50%, -50%) scale(${orbScale})`,
                            opacity: orbOpacity,
                            width: 400 * scale, // グロー込みの全体サイズ
                            height: 400 * scale,
                            borderRadius: '50%',
                            background: isLightMode
                                ? 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(255,150,150,0.9) 15%, rgba(239,68,68,0.6) 30%, rgba(239,68,68,0.2) 50%, transparent 70%)'
                                : 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(255,150,150,0.9) 12%, rgba(239,68,68,0.7) 25%, rgba(239,68,68,0.4) 40%, rgba(239,68,68,0.15) 60%, transparent 80%)',
                            zIndex: 500,
                            pointerEvents: 'none',
                        }}
                    />
                </>
            )}

            {/* リーダー枠に着地したリーダー画像 */}
            {phaseIndex >= 9 && (
                <>
                    {/* 自分のリーダー */}
                    <div
                        style={{
                            position: 'fixed',
                            left: leaderTargetPositions.player.x,
                            top: leaderTargetPositions.player.y,
                            transform: `translate(-50%, -50%) scale(${finalLeaderScale})`,
                            opacity: finalLeaderOpacity,
                            width: leaderTargetPositions.leaderSize,
                            height: leaderTargetPositions.leaderSize,
                            borderRadius: '50%',
                            overflow: 'hidden',
                            border: '4px solid #3182ce',
                            boxShadow: '0 0 20px rgba(49, 130, 206, 0.4)',
                            background: '#1a202c',
                            zIndex: 500,
                            pointerEvents: 'none',
                        }}
                    >
                        <img
                            src={getLeaderImg(myPlayer.class)}
                            alt={myPlayer.name}
                            style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                objectPosition: myPlayer.class === 'AJA' ? 'center top' : 'center',
                            }}
                        />
                    </div>

                    {/* 相手のリーダー */}
                    <div
                        style={{
                            position: 'fixed',
                            left: leaderTargetPositions.opponent.x,
                            top: leaderTargetPositions.opponent.y,
                            transform: `translate(-50%, -50%) scale(${finalLeaderScale})`,
                            opacity: finalLeaderOpacity,
                            width: leaderTargetPositions.leaderSize,
                            height: leaderTargetPositions.leaderSize,
                            borderRadius: '50%',
                            overflow: 'hidden',
                            border: '4px solid #c53030',
                            boxShadow: '0 0 20px rgba(197, 48, 48, 0.4)',
                            background: '#1a202c',
                            zIndex: 500,
                            pointerEvents: 'none',
                        }}
                    >
                        <img
                            src={getLeaderImg(opponentPlayer.class)}
                            alt={opponentPlayer.name}
                            style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                objectPosition: opponentPlayer.class === 'AJA' ? 'center top' : 'center',
                            }}
                        />
                    </div>
                </>
            )}

            {/* 着地パーティクル */}
            {landingParticles.map(p => (
                <div
                    key={p.id}
                    style={{
                        position: 'fixed',
                        left: p.x,
                        top: p.y,
                        width: p.size * scale,
                        height: p.size * scale,
                        borderRadius: '50%',
                        background: p.color,
                        boxShadow: `0 0 ${p.size * 0.5 * scale}px ${p.color}`,
                        pointerEvents: 'none',
                        zIndex: 600,
                        animation: `landingParticleBurst 0.6s ease-out ${p.delay}s forwards`,
                        transform: 'translate(-50%, -50%)',
                        '--particle-angle': `${p.angle}deg`,
                        '--particle-dist': `${p.dist * scale}px`,
                    } as React.CSSProperties}
                />
            ))}

            <style>{`
                @keyframes screenShake {
                    0%, 100% { transform: translate(0, 0); }
                    10% { transform: translate(-10px, -10px); }
                    20% { transform: translate(10px, 10px); }
                    30% { transform: translate(-10px, 10px); }
                    40% { transform: translate(10px, -10px); }
                    50% { transform: translate(-10px, -10px); }
                    60% { transform: translate(10px, 10px); }
                    70% { transform: translate(-10px, 10px); }
                    80% { transform: translate(10px, -10px); }
                    90% { transform: translate(-10px, 0); }
                }

                @keyframes landingParticleBurst {
                    0% {
                        transform: translate(-50%, -50%) rotate(var(--particle-angle)) translateX(0);
                        opacity: 1;
                    }
                    100% {
                        transform: translate(-50%, -50%) rotate(var(--particle-angle)) translateX(var(--particle-dist));
                        opacity: 0;
                    }
                }
            `}</style>
        </div>
    );
};
