import { layout } from '../ui/boardLayout';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ClassType, Player } from '../core/types';
import { usePerformanceMode } from '../hooks/usePerformanceMode';
import './BattleIntro.css';
import type { MatchLook } from '../core/looks';
import { Nameplate } from '../ui/Nameplate';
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
    if (cls === 'GENEI') return getAssetUrl('/cards/genei/leader_soushippu.webp');
    return getAssetUrl('/leaders/senka_leader.png');
};

const classNames: Record<ClassType, string> = {
    SENKA: '盞華', AJA: 'あじゃ', YORUKA: 'Y', TSUBUMARU: 'つぶまる', GENEI: '幻影の陣'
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

function DuelPortrait({ player, rank, look, mine, phase, first, zoom, opacity }: {
    player: Player; rank?: RankType; look?: MatchLook; mine: boolean; phase: number; first: boolean; zoom: number; opacity: number;
}) {
    const side = mine ? 'duel-side duel-mine' : 'duel-side duel-rival';
    return (
        <section className={side + (phase === 5 ? (first ? ' duel-first' : ' duel-second') : '')}>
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
                    <Nameplate name={player.name} cls={player.class} banner={look?.banner} icon={look?.icon}>
                        <span className="cl">{classNames[player.class]}</span>
                        {rank && <span style={{ color: getRankColor(rank) }}>{RANK_DISPLAY_NAMES[rank]}</span>}
                    </Nameplate>
                </div>}
                {phase === 5 && <div className={'duel-seal' + (first ? ' lead' : '')}><span>{first ? '先攻' : '後攻'}</span></div>}
            </div>
        </section>
    );
}

const VS_IMG = getAssetUrl('/ui/vs.webp');
const COIN_IMG = getAssetUrl('/ui/tenfubu_coin.png');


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
    onSe?: (file: string, volume: number) => void; // 演出に合わせて鳴らす音
    onFadeInBoard?: () => void; // 盤面フェードイン開始のコールバック
    isMobile?: boolean; // モバイルかどうか
    isRankedMatch?: boolean; // ランクマッチかどうか
    myRank?: RankType; // 自分のランク
    opponentRank?: RankType; // 相手のランク
    myLook?: MatchLook; // バナーとアイコン
    opponentLook?: MatchLook;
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

// 各場面の長さ（ミリ秒）。動きは BattleIntro.css。溜め→一瞬→止め の順で、止まって見える時間を残さない
const PHASE_MS: Record<Exclude<AnimationPhase, 'complete'>, number> = {
    'fade-in': 80,
    'leaders-enter': 620,   // 両側から加速して 0.3 秒でぶつかる
    'nameplate': 560,
    'vs-display': 1050,     // 0.15 秒で叩きつけ → 一瞬止める → 余韻
    'coin-toss': 860,       // 弾く → 0.7 秒で着地
    'turn-order': 1050,
    'leader-to-orb': 420,
    'orb-pause': 280,
    'orb-fly': 560,
    'leader-appear': 450,
};
const SLAM_MS = 300;
const VS_HIT_MS = 150;
const COIN_LAND_MS = 700;
const SEAL_HIT_MS = 130;

export const BattleIntro: React.FC<BattleIntroProps> = ({
    myPlayer,
    opponentPlayer,
    isFirstPlayer,
    onComplete,
    scale = 1,
    onSe,
    onFadeInBoard,
    isMobile = false,
    isRankedMatch = false,
    myRank,
    opponentRank,
    myLook,
    opponentLook
}) => {
    const [phase, setPhase] = useState<AnimationPhase>('fade-in');
    const [shakeScreen, setShakeScreen] = useState<'hard' | 'soft' | null>(null);

    // パフォーマンスモード（4K等の高解像度時は軽量モード）
    const { isLightMode } = usePerformanceMode();

    // 光の玉アニメーション用の状態
    const [leaderScale, setLeaderScale] = useState(1); // リーダー画像のスケール
    const [leaderOpacity, setLeaderOpacity] = useState(1); // リーダー画像の透明度
    const [orbScale, setOrbScale] = useState(0); // 光の玉のスケール
    const [orbOpacity, setOrbOpacity] = useState(0); // 光の玉の透明度
    const [backgroundOpacity, setBackgroundOpacity] = useState(1); // 背景（斜め分割等）の透明度
    const [orbPosition, setOrbPosition] = useState({ myX: 0, myY: 0, opX: 0, opY: 0 }); // 光の玉の位置
    const [orbTrail, setOrbTrail] = useState<{ myX: number; myY: number; opX: number; opY: number }[]>([]); // 光の玉の尾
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

        // 左サイドバーの幅
        const sidebarWidth = layout.side * gameScale;

        // 盤面エリアの幅と中心
        const boardWidth = windowW - sidebarWidth;
        const boardCenterX = sidebarWidth + boardWidth / 2;

        // プレイヤーリーダー: bottom: -20 * scale, left: 50%, translateX(-50%)
        // 実際の位置: 盤面の下端から-20px上
        const playerLeaderX = boardCenterX;
        const playerLeaderY = windowH - (-layout.leaderOut * gameScale) - (layout.leader * gameScale) / 2;

        // 相手リーダー: top: -20 * scale, left: 50%, translateX(-50%)
        // 実際の位置: 盤面の上端から-20px上（つまり上にはみ出る）
        const opponentLeaderX = boardCenterX;
        const opponentLeaderY = (-layout.leaderOut * gameScale) + (layout.oppLeader * gameScale) / 2;

        return {
            player: { x: playerLeaderX, y: playerLeaderY },
            opponent: { x: opponentLeaderX, y: opponentLeaderY },
            leaderSize: layout.leader * gameScale,
            opponentSize: layout.oppLeader * gameScale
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
        const timings = PHASE_MS;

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
        }, timings[phase]);

        return () => clearTimeout(timer);
    }, [phase, onComplete, isFirstPlayer]);

    // 音と画面の揺れ。動きが当たる瞬間に合わせる
    const onSeRef = useRef(onSe);
    useEffect(() => { onSeRef.current = onSe; });
    useEffect(() => {
        const timers: number[] = [];
        const at = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };
        const se = (file: string, volume: number) => onSeRef.current?.(file, volume);
        const shake = (power: 'hard' | 'soft') => { setShakeScreen(power); timers.push(window.setTimeout(() => setShakeScreen(null), 340)); };
        if (phase === 'leaders-enter') {
            se('fon.mp3', 0.5);
            at(SLAM_MS, () => { se('gan.mp3', 0.75); shake('hard'); });
        } else if (phase === 'nameplate') {
            se('syakin.mp3', 0.35);
        } else if (phase === 'vs-display') {
            at(VS_HIT_MS, () => { se('vs.mp3', 0.8); shake('hard'); });
        } else if (phase === 'coin-toss') {
            se('coin.mp3', 0.9);
            at(COIN_LAND_MS, () => { se('kin.mp3', 0.45); shake('soft'); });
        } else if (phase === 'turn-order') {
            at(SEAL_HIT_MS, () => { se('gan.mp3', 0.7); shake('soft'); });
        }
        return () => timers.forEach(clearTimeout);
    }, [phase]);

    // リーダー→光の玉への変化アニメーション
    useEffect(() => {
        if (phase === 'leader-to-orb') {
            const duration = PHASE_MS['leader-to-orb'];
            const startTime = Date.now();
            let animationId: number;

            const animate = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(elapsed / duration, 1);
                const eased = progress * progress * progress; // 吸い込まれるように、だんだん速く

                // リーダー画像を縮小・透明化
                setLeaderScale(1 - eased * 0.92); // 1 → 0.08
                setLeaderOpacity(1 - eased * eased); // 1 → 0

                // 光の玉を出現・拡大
                setOrbScale(eased * 1.15);
                setOrbOpacity(Math.min(progress * 1.4, 1)); // 0 → 1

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
            const duration = PHASE_MS['orb-pause'];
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
            const duration = PHASE_MS['orb-fly'];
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
                setOrbScale(1.15 - eased * 0.45);
                setOrbTrail(list => [{ myX, myY, opX, opY }, ...list].slice(0, 7));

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
            const duration = PHASE_MS['leader-appear'];
            setOrbTrail([]);
            const startTime = Date.now();
            let animationId: number;

            // 着地SE
            onSeRef.current?.('gan.mp3', 0.8);

            // 画面振動
            setShakeScreen('soft');
            const shakeTimer = setTimeout(() => setShakeScreen(null), 340);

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
                setFinalLeaderScale(1 + 0.35 * (1 - eased)); // 少し大きく現れて、枠に収まる
                setFinalLeaderOpacity(eased); // 0 → 1

                if (progress < 1) {
                    animationId = requestAnimationFrame(animate);
                }
            };

            animationId = requestAnimationFrame(animate);

            return () => {
                cancelAnimationFrame(animationId);
                clearTimeout(clearTimer);
                clearTimeout(shakeTimer);
            };
        }
    }, [phase, leaderTargetPositions]);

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
                animation: shakeScreen ? `duel-shake-${shakeScreen} .34s linear` : undefined,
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
                    transition: 'opacity 0.12s ease-out',
                    pointerEvents: 'none',
                    zIndex: 10000,
                }}
            />

            {showBackground && (
                <div className={'duel-scene' + (phaseIndex > 0 ? ' duel-enter' : '') + (isLightMode ? ' duel-light' : '')}
                    style={{ opacity: backgroundOpacity }}>
                    <DuelPortrait player={myPlayer} mine look={myLook} first={isFirstPlayer} rank={isRankedMatch ? myRank : undefined}
                        phase={phaseIndex} zoom={leaderScale} opacity={leaderOpacity} />
                    <DuelPortrait player={opponentPlayer} mine={false} look={opponentLook} first={!isFirstPlayer} rank={isRankedMatch ? opponentRank : undefined}
                        phase={phaseIndex} zoom={leaderScale} opacity={leaderOpacity} />
                    {phaseIndex >= 1 && <><div className="duel-cut" /><div className="duel-clash" /></>}
                    {(phaseIndex === 3 || phaseIndex === 4) && (
                        <div className={'duel-vs' + (phaseIndex === 4 ? ' leave' : '')}>
                            <i className="rays" /><i className="ring" />
                            <div className="mark"><img src={VS_IMG} alt="VS" /><i className="shine" style={{ maskImage: `url(${VS_IMG})`, WebkitMaskImage: `url(${VS_IMG})` }} /></div>
                        </div>
                    )}
                    {(phaseIndex === 4 || phaseIndex === 5) && (
                        <div className={'duel-toss' + (phaseIndex === 5 ? (isFirstPlayer ? ' to-mine' : ' to-rival') : '')}>
                            <i className="ring" />
                            <div className="arc"><div className="coin">
                                {[-3, -2, -1, 0, 1, 2, 3].map(z => <i key={z} style={{ transform: `translateZ(${z * 0.16}vh)` }} />)}
                                <img className="front" src={COIN_IMG} alt="" /><img className="back" src={COIN_IMG} alt="" />
                            </div></div>
                        </div>
                    )}
                    {phaseIndex === 3 && <div className="duel-flash" />}
                </div>
            )}

            {/* 光の玉（リーダー縮小時から表示、背景フェードアウト中も表示し続ける） */}
            {/* boxShadowの代わりにradial-gradientでグローを表現（clipPathの影響を受けない） */}
            {phaseIndex >= 6 && phaseIndex <= 9 && (
                <>
                    {orbTrail.slice(1).flatMap((point, index) => (['my', 'op'] as const).map(who => (
                        <div key={who + index} style={{
                            position: 'fixed', left: point[`${who}X`], top: point[`${who}Y`], width: 190 * scale, height: 190 * scale, borderRadius: '50%', pointerEvents: 'none', zIndex: 499,
                            transform: `translate(-50%, -50%) scale(${1 - index * 0.13})`, opacity: 0.55 - index * 0.08,
                            background: `radial-gradient(circle, rgba(255,255,255,.95), ${who === 'my' ? 'rgba(80,160,255,.6)' : 'rgba(255,100,80,.6)'} 35%, transparent 68%)`,
                        }} />
                    )))}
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
                            width: leaderTargetPositions.opponentSize,
                            height: leaderTargetPositions.opponentSize,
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
