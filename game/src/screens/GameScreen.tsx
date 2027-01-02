import { PlayChoice } from '../components/PlayChoice';
import { cpuEvolveChoice, cpuPlayChoice } from '../core/cardsApproved';
﻿import React, { useEffect, useLayoutEffect, useReducer, useState, useCallback, useRef, useSyncExternalStore } from 'react';
import { renderEffectText, KeywordNotes } from '../components/EffectText';
import { initializeGame, getCardDefinition, getAllCardNames, STAMP_DEFINITIONS, getStampImagePath, getStampSE, defIdOf, multiSelectEffectOf, ENEMY_LEADER_TARGET_ID, SELECT_TARGET_TYPES, canFollowerAttackTarget, canPlayCard, hasActivePlayBonus, withActivePlayTargets, selectEffectsOf, selectCandidates, slottedSelectEffectsOf, type DeckList } from '../core/engine';
import { tagLabel } from '../core/cardPool';
import { allyEnemyDestroyTradeValue, canConfirmSelection, canHitsKillLeader, canSkipSelection, isSelectionFull, pickCpuTargets, selectionLabel, startSelection, toggleSelection, type MultiSelection } from '../core/multiTarget';
import { getActiveDeck, getActiveSleeve } from '../core/deckStorage';
import { activeDeckInfo } from '../ui/deckUtil';
import { CLASS_INFO } from '../ui/classInfo';
import { ResultDeckPicker } from './ResultDeckPicker';
import { getCpuDeck } from '../core/cpuDecks';
import { lookItem, sanitizeMatchLook, sleeveFile, type MatchLook } from '../core/looks';
import { calculateMatchCoinReward, getEquippedFrame, sanitizeFrameId, type LeaderCosmeticsData, type LeaderFrameId } from '../core/leaderFrames';
import { awardMatchCoins, createMatchRewardId, loadLocalCosmetics, queueLocalMatchReward, subscribeCosmetics } from '../core/leaderFrameStorage';
import { PROTOCOL_VERSION, type NetworkMessage } from '../network/types';
import { ClassType, Player, Card as CardModel, BoardCard, StampId, StampDisplay, GameState, AbilityEffect, MatchFinishReason } from '../core/types';
import { Card, HandBonusGlow } from '../components/Card';
import { TransformFx } from '../components/TransformFx';
import { SELF_EVOLVE_LAND_MS, SELF_EVOLVE_MS, SELF_EVOLVE_REVEAL_MS, SELF_EVOLVE_SPIN_MS, SelfEvolveFx } from '../components/SelfEvolveFx';
import { resolveCardArt, useCardArtVersion } from '../core/cardArt';
import { BattleIntro } from '../components/BattleIntro';
import { BattleOutro, OutroPhase } from '../components/BattleOutro';
import { TurnTimer } from '../components/TurnTimer';
import { BattleHelp } from '../components/BattleHelp';
import { BattleMenu } from '../components/BattleMenu';
import { EndTurnConfirm } from '../components/EndTurnConfirm';
import { addReservation, canAimLater, canReserveAttack, canReservePlay, dropReservations, leftToDo, type InFlight, type Reservation } from '../core/inputQueue';
import { readConfirmEndTurn } from '../core/playPrefs';
import { LeaderStatus } from '../components/LeaderStatus';
import { layout, updateBoardLayout } from '../ui/boardLayout';
import { survivesSelfDamage } from '../core/leaderSkills';
import { LeaderIdleVideo, playLeaderHit } from '../components/LeaderIdleVideo';
import { CostBadge, LeaderFrame, LeaderHpBadge, StatBadge, statNumDy } from '../components/GorgeousBadges';
import { BattleCounters } from '../components/BattleCounters';
import { useGameNetwork } from '../network/hooks';
import { P2PAdapter } from '../network/P2PAdapter';
import { battleReducer, getStateCheck, queueBattleAction, refreshQueuedAction, unsentOutbox, type BattleAction, type QueuedBattleAction, type StateCheck } from '../network/battleSync';
import { SpectatorScreen, type SpectateProps, type SpectateSync } from './SpectatorScreen';
import { isSpectatorHiddenCard, SpectatorFxQueue } from '../network/spectatorView';
import type { SpectatorFx } from '../network/spectatorSnapshot';
import type { SpectatorStamp } from '../network/SpectatorHub';
import { canEvolve, canSuperEvolve } from '../core/abilities';
import { getOpponentAwarePolicy } from '../ai/opponentPolicy';
import { bindStepSpawnedIds, computeExpectedKey, planCpuTurnAsync, resolvePlannedAction, type PlannedStep } from '../ai/turnPlanner';
import { usePerformanceMode } from '../hooks/usePerformanceMode';
import { battleBgmPool, bgmPath, findBgm, isBgmAllowed, pickBgm } from '../audio/bgmCatalog';
import { RatingCalculationResult, calculateWinRating, calculateLossRating, RANK_DISPLAY_NAMES, RankType, getRankFromRating, RANK_THRESHOLDS } from '../firebase/rating';
import { createMatchRecordId, getClassRating, updateRatingAfterMatch, saveMatchRecord, SaveMatchRecordParams } from '../firebase/playerData';
import { getCurrentUser } from '../firebase/auth';
import { buildRoomMatchRecordParams } from '../core/matchAnalytics';
import { BATTLE_SE, playSe, preloadSe, stopSe } from '../audio/se';
import { cardLinesOf, necromanceSummon, willRevive } from '../audio/cardVoice';
import { CARD_VOICE_FILES, LEADER_LINES, leaderLineMs, playCardVoice, playHitVoice, playLeaderLine, playStampVoice, preloadLeaderVoices } from '../audio/voice';
import { CardCleave, CardShatter, FxWait, DamageNumber, DamageWhiteout, DebuffVeil, ImpactFlash, LightPillar, TurnBanner, TURN_BANNER_MS } from '../components/BattleFx';
import { AttackFxSprite, warmAttackFx } from '../components/AttackFxSprite';
import { ReviveFx } from '../components/ReviveFx';
import { REVIVE_BURST_MS, REVIVE_MS, warmReviveFx } from '../components/reviveFxRender';
import { EntranceFx } from '../components/EntranceFx';
import { DescentFx } from '../components/DescentFx';
import { ShadowSeaFx } from '../components/ShadowSeaFx';
import { CutFx } from '../components/CutFx';
import { afterScreenFx, CUT_SPLIT_MS, ENTRANCE_SHAKE, ENTRANCE_TIME, entranceOf, entranceSe, prepareEntranceFx, warmEntranceFx, type CutTheme, type ScreenFxTheme } from '../components/entranceFxRender';
import { attackFxOf, fxDef, fxDurationMs, fxFromWire, isCutFx, wireFx, type AttackFxId } from '../fx/attackFx';
import { DAMAGE_SLAM_IN_MS, DAMAGE_TIERS, type DamageKind, type DamageTier, type HitTier, animateFlash, animateHit, animateLeaderHit, animateLunge, damageShakeTier, damageTierSpec, hitTier, planAttack, raiseDuring, reducedMotion, shakeTier } from '../components/battleFxMotion';

// Helper function to resolve asset paths with base URL for GitHub Pages deployment
const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    // Remove leading slash from path if base already ends with /
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

// Leader Images
const azyaLeaderImg = getAssetUrl('/leaders/azya_leader.png');
const senkaLeaderImg = getAssetUrl('/leaders/senka_leader.png');
const yorukaLeaderImg = getAssetUrl('/leaders/yoRuka_leader.png');
const tsubumaruLeaderImg = getAssetUrl('/leaders/tsubumaru_leader.png');
const geneiLeaderImg = getAssetUrl('/cards/genei/leader_soushippu.webp'); // 幻影の陣（双疾風）

// 連撃（RANDOM_DAMAGE_BY_TURN）の 1 発の間隔: 少ない発数は 300ms のまま、多い時は全体を約 4 秒に収める（最短 120ms）
const rapidDamageInterval = (count: number) => Math.max(120, Math.min(300, Math.floor(4000 / Math.max(1, count))));

// 「進化可能」の告知は、ターン開始の帯が抜けてから出す
const EVOLVE_NOTICE_DELAY = TURN_BANNER_MS - 100;

const isClassType = (value: unknown): value is ClassType =>
    value === 'SENKA' || value === 'AJA' || value === 'YORUKA' || value === 'TSUBUMARU' || value === 'GENEI';

// Helper to get leader image by class
const getLeaderImg = (cls: ClassType): string => {
    if (cls === 'YORUKA') return yorukaLeaderImg;
    if (cls === 'AJA') return azyaLeaderImg;
    if (cls === 'TSUBUMARU') return tsubumaruLeaderImg;
    if (cls === 'GENEI') return geneiLeaderImg;
    return senkaLeaderImg;
};

// 対戦で見せる自分のきせかえ（スリーブは、使うデッキに付けた物）
const myMatchLook = (cosmetics: LeaderCosmeticsData, cls: ClassType): MatchLook =>
    sanitizeMatchLook({ ...cosmetics.look, sleeve: getActiveSleeve(cls) });

// --- Scale Factor Hook for 4K/Multi-resolution Support ---
// Base resolution: 1920x1080 (Full HD)
// Now uses independent X/Y scaling to fill entire screen without black bars
const BASE_WIDTH = 1920;
const BASE_HEIGHT = 1080;



interface ScaleInfo {
    scale: number;
    // For coordinate conversions: viewport to game coords
    toGameX: (screenX: number) => number;
    toGameY: (screenY: number) => number;
}

const useScaleFactor = (): ScaleInfo => {
    const [scaleInfo, setScaleInfo] = useState<ScaleInfo>({
        scale: 1,
        toGameX: (x) => x,
        toGameY: (y) => y,
    });

    const calculateScale = useCallback(() => {
        // Use visualViewport API for accurate dimensions (handles zoom, mobile keyboard, etc.)
        const viewport = window.parent === window ? window.visualViewport : null; // 外枠（app.html）の中では、枠の大きさをそのまま使う
        const width = viewport ? viewport.width : window.innerWidth;
        const height = viewport ? viewport.height : window.innerHeight;

        // Calculate uniform scale based on the smaller dimension to fit
        let scale = Math.min(width / BASE_WIDTH, height / BASE_HEIGHT);

        // Apply user requested magnification (approx 1.5x larger than standard relative size)
        scale *= 1.5;

        updateBoardLayout(width, height, scale);

        // Coordinate conversion functions (Identity - we use screen coords everywhere)
        const toGameX = (screenX: number) => screenX;
        const toGameY = (screenY: number) => screenY;

        setScaleInfo({ scale, toGameX, toGameY });
    }, []);

    useEffect(() => {
        calculateScale();
        window.addEventListener('resize', calculateScale);
        // Also listen to orientationchange for mobile device rotation
        window.addEventListener('orientationchange', () => {
            // Delay to ensure dimensions are updated after rotation
            setTimeout(calculateScale, 150);
        });
        // Listen to visualViewport resize for accurate zoom/keyboard handling
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', calculateScale);
        }
        // Also recalculate on visibility change (sleep/wake, tab switch)
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                // Small delay to ensure browser has updated dimensions
                setTimeout(calculateScale, 100);
            }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
            window.removeEventListener('resize', calculateScale);
            window.removeEventListener('orientationchange', calculateScale);
            if (window.visualViewport) {
                window.visualViewport.removeEventListener('resize', calculateScale);
            }
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [calculateScale]);

    return scaleInfo;
};


interface GameScreenProps {
    playerClass: ClassType;
    opponentType: 'CPU' | 'ONLINE';
    gameMode: 'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'RANDOM_MATCH' | 'SPECTATE';
    targetRoomId?: string;
    // 観戦モード（gameMode 'SPECTATE'）だけ: 写しの受け口・視点・観戦の帯
    spectate?: SpectateProps;
    onLeave: () => void;
    onRematching?: (deckType: ClassType) => void; // ランダムマッチ用：マッチング再開コールバック（クラス選択付き）
    networkAdapter?: any; // NetworkAdapter passed from LobbyScreen
    networkConnected?: boolean;
    opponentClass?: ClassType; // For online play: opponent's class selection
    aiDifficulty?: 'EASY' | 'NORMAL' | 'HARD'; // AI difficulty for CPU mode
    playerName: string; // Player's display name
    timerEnabled?: boolean; // ターンタイマー有効/無効（デフォルト: true）
    // ランクマッチ用
    playerId?: string | null;
    opponentPlayerId?: string;
    opponentRating?: number;
    // マッチング時に取得した相手の名前（HANDSHAKEより確実）
    opponentName?: string;
    // トーナメントの試合（ルームマッチの HOST/JOIN）: 勝敗が確定したら 1 回知らせる。再戦は出さない
    tournament?: { onResult: (won: boolean) => void };
    // ランダムマッチの待機をしながらの CPU 戦: メニューの横に出す待機の印。抜けると待機の板へ戻り、クラスは変えられない
    waitingChip?: React.ReactNode;
}



// --- Heal Visual Effect (Soft) ---
const HealEffectVisual = ({ x, y, onComplete, scale = 1 }: { x: number, y: number, onComplete: () => void, scale?: number }) => {
    const onCompleteRef = React.useRef(onComplete);
    onCompleteRef.current = onComplete;
    React.useEffect(() => {
        const timer = setTimeout(() => onCompleteRef.current(), 2000);
        return () => clearTimeout(timer);
    }, []);

    const particles = React.useMemo(() => {
        return Array(20).fill(0).map((_, i) => ({
            id: i,
            angle: Math.random() * 360,
            dist: (30 + Math.random() * 60) * scale,
            size: (10 + Math.random() * 15) * scale,
            delay: Math.random() * 0.5,
        }));
    }, [scale]);

    return (
        <div style={{ position: 'absolute', left: x, top: y, pointerEvents: 'none', zIndex: 6000 }}>
            <style>{`
                @keyframes healGlowFade {
                    0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; filter: blur(10px); }
                    30% { transform: translate(-50%, -50%) scale(1.2); opacity: 0.8; filter: blur(15px); }
                    100% { transform: translate(-50%, -50%) scale(1.6); opacity: 0; filter: blur(30px); }
                }
                @keyframes healParticleRise {
                    0% { transform: translate(-50%, -50%) rotate(var(--angle)) translate(0, 0) scale(0); opacity: 0; }
                    20% { transform: translate(-50%, -50%) rotate(var(--angle)) translate(0, 0) scale(1); opacity: 0.7; }
                    100% { transform: translate(-50%, -50%) rotate(var(--angle)) translate(calc(var(--dist) * 1px), 0) scale(1.5); opacity: 0; }
                }
            `}</style>

            {/* 光の柱と、上へ昇る光の筋 */}
            <LightPillar color="rgba(150,255,210,0.85)" glow="rgba(120,255,190,0.9)" scale={scale} />

            {/* Core Glow */}
            <div style={{
                position: 'absolute', left: 0, top: 0,
                width: 150 * scale, height: 150 * scale,
                background: 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(200,255,240,0.5) 50%, transparent 80%)',
                borderRadius: '50%',
                transform: 'translate(-50%, -50%)',
                animation: 'healGlowFade 1.5s ease-out forwards',
                filter: `blur(${8 * scale}px)`
            }} />

            {/* Soft Particles */}
            {particles.map(p => (
                <div key={p.id} style={({
                    position: 'absolute', left: 0, top: 0,
                    width: p.size, height: p.size,
                    background: 'rgba(255,250,240,0.6)',
                    borderRadius: '50%',
                    filter: `blur(${4 * scale}px)`,
                    '--angle': `${p.angle}deg`,
                    '--dist': p.dist,
                    animation: `healParticleRise 1.2s ease-out ${p.delay}s forwards`,
                    pointerEvents: 'none'
                } as any)} />
            ))}
        </div>
    );
};

// --- Buff/Debuff Visual Effect (with +ATK/+HP or -ATK/-HP numbers) ---
const BuffEffectVisual = ({ x, y, atkBuff, hpBuff, onComplete, scale = 1 }: { x: number, y: number, atkBuff: number, hpBuff: number, onComplete: () => void, scale?: number }) => {
    const onCompleteRef = React.useRef(onComplete);
    onCompleteRef.current = onComplete;
    React.useEffect(() => {
        const timer = setTimeout(() => onCompleteRef.current(), 1500);
        return () => clearTimeout(timer);
    }, []);

    // Determine colors and glow based on buff/debuff
    const isDebuff = atkBuff < 0 || hpBuff < 0;
    const glowColor = isDebuff
        ? 'radial-gradient(circle, rgba(5,12,38,0.92) 0%, rgba(22,48,110,0.62) 48%, transparent 80%)'
        : 'radial-gradient(circle, rgba(255,230,100,0.9) 0%, rgba(255,200,50,0.4) 50%, transparent 80%)';
    const sparkleColor = isDebuff ? '#1d4ed8' : '#ffd93d';
    const sparkleShadow = isDebuff
        ? '0 0 10px rgba(56,189,248,0.85), 0 0 16px rgba(2,6,23,0.95)'
        : `0 0 10px ${sparkleColor}, 0 0 20px ${sparkleColor}`;
    const numStyle = (val: number) => val < 0
        ? {
            color: '#bae6fd',
            textShadow: '0 0 8px #2563eb, 0 0 14px #020617, 2px 2px 4px rgba(0,0,0,0.95)',
            animation: 'debuffNumberDrop 1.2s ease-out forwards',
        }
        : {
            color: '#ffd93d',
            textShadow: '0 0 10px rgba(255,217,61,0.8), 2px 2px 4px rgba(0,0,0,0.8)',
            animation: 'buffNumberRise 1.2s ease-out forwards',
        };

    // Format number with sign
    const formatValue = (val: number) => val >= 0 ? `+${val}` : `${val}`;

    // Card dimensions for positioning (approximate card size on board)
    // Attack is displayed at bottom-left, HP at bottom-right of the card
    const cardWidth = 80; // Approximate card width
    const cardHeight = 110; // Approximate card height

    return (
        <div style={{ position: 'absolute', left: x, top: y, pointerEvents: 'none', zIndex: 6000 }}>
            <style>{`
                @keyframes buffGlow {
                    0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
                    30% { transform: translate(-50%, -50%) scale(1.2); opacity: 1; }
                    100% { transform: translate(-50%, -50%) scale(1.5); opacity: 0; }
                }
                @keyframes buffNumberRise {
                    0% { transform: translateY(0); opacity: 0; }
                    20% { opacity: 1; }
                    100% { transform: translateY(-30px); opacity: 0; }
                }
                @keyframes debuffNumberDrop {
                    0% { transform: translateY(-18px); opacity: 0; }
                    20% { opacity: 1; }
                    100% { transform: translateY(28px); opacity: 0; }
                }
                @keyframes buffSparkle {
                    0% { transform: translate(-50%, -50%) scale(0); opacity: 0; }
                    50% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
                    100% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
                }
                @keyframes debuffSparkle {
                    0% { transform: translate(-50%, -65%) scale(0.4); opacity: 0; }
                    35% { transform: translate(-50%, -35%) scale(1); opacity: 0.95; }
                    100% { transform: translate(-50%, 16px) scale(0.35); opacity: 0; }
                }
            `}</style>

            {/* 強化は上昇する光の柱、弱体は沈む青黒い霧 */}
            {isDebuff ? (
                <DebuffVeil scale={scale} />
            ) : (
                <LightPillar color="rgba(255,225,110,0.85)" glow="rgba(255,205,70,0.9)" scale={scale} streaks={6} />
            )}

            {/* Core Glow */}
            <div style={{
                position: 'absolute', left: 0, top: 0,
                width: 150, height: 150,
                background: glowColor,
                borderRadius: '50%',
                transform: 'translate(-50%, -50%)',
                animation: 'buffGlow 1.2s ease-out forwards',
                filter: 'blur(8px)',
                mixBlendMode: isDebuff ? 'normal' : 'screen',
            }} />

            {/* Attack Value - positioned at bottom-left of card */}
            {atkBuff !== 0 && (
                <div style={{
                    position: 'absolute',
                    left: -cardWidth / 2 + 12,
                    top: cardHeight / 2 - 20,
                    fontSize: '24px',
                    fontWeight: 'bold',
                    ...numStyle(atkBuff),
                    fontFamily: 'Tamanegi, sans-serif',
                    textAlign: 'center'
                }}>
                    {formatValue(atkBuff)}
                </div>
            )}

            {/* HP Value - positioned at bottom-right of card */}
            {hpBuff !== 0 && (
                <div style={{
                    position: 'absolute',
                    left: cardWidth / 2 - 28,
                    top: cardHeight / 2 - 20,
                    fontSize: '24px',
                    fontWeight: 'bold',
                    ...numStyle(hpBuff),
                    fontFamily: 'Tamanegi, sans-serif',
                    textAlign: 'center'
                }}>
                    {formatValue(hpBuff)}
                </div>
            )}

            {/* Sparkle / sinking particles */}
            {[...Array(8)].map((_, i) => (
                <div key={i} style={{
                    position: 'absolute',
                    left: Math.cos(i * Math.PI / 4) * 60,
                    top: Math.sin(i * Math.PI / 4) * 60,
                    width: 12, height: 12,
                    background: sparkleColor,
                    borderRadius: '50%',
                    boxShadow: sparkleShadow,
                    animation: `${isDebuff ? 'debuffSparkle' : 'buffSparkle'} 0.8s ease-out ${i * 0.08}s forwards`,
                }} />
            ))}
        </div>
    );
};

// --- Visual Effects ---
// BANE effect component - Purple skull animation
const BaneEffectVisual = ({ x, y, onComplete, scale = 1 }: { x: number, y: number, onComplete: () => void, scale?: number }) => {
    const onCompleteRef = React.useRef(onComplete);
    onCompleteRef.current = onComplete;
    React.useEffect(() => {
        const timer = setTimeout(() => onCompleteRef.current(), 1200);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div style={{
            position: 'absolute',
            left: x,
            top: y,
            transform: 'translate(-50%, -50%)',
            width: 130 * scale,
            height: 130 * scale,
            pointerEvents: 'none',
            zIndex: 5000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
        }}>
            {/* Purple skull icon using emoji or custom drawing */}
            <div style={{
                fontSize: `${80 * scale}px`,
                animation: 'baneSkullAppear 1.2s ease-out forwards',
                textShadow: `0 0 ${20 * scale}px #9b59b6, 0 0 ${40 * scale}px #8e44ad, 0 0 ${60 * scale}px #6c3483`,
                filter: `drop-shadow(0 0 ${15 * scale}px #9b59b6) hue-rotate(-10deg)`,
            }}>
                💀
            </div>
            {/* Purple particle effects */}
            {[...Array(12)].map((_, i) => (
                <div key={i} style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: 6 * scale,
                    height: 6 * scale,
                    background: 'radial-gradient(circle, #9b59b6, #6c3483)',
                    borderRadius: '50%',
                    boxShadow: `0 0 ${8 * scale}px #9b59b6, 0 0 ${15 * scale}px #8e44ad`,
                    animation: `baneParticle 1s ease-out ${i * 0.018}s forwards`,
                    transform: `rotate(${i * 30}deg) translateX(0)`,
                }} />
            ))}
            <style>{`
                @keyframes baneSkullAppear {
                    0% { transform: scale(0) rotate(-30deg); opacity: 0; }
                    20% { transform: scale(1.3) rotate(10deg); opacity: 1; }
                    40% { transform: scale(1) rotate(-5deg); opacity: 1; }
                    60% { transform: scale(1.1) rotate(0deg); opacity: 1; }
                    80% { transform: scale(1) rotate(0deg); opacity: 0.8; }
                    100% { transform: scale(1.5) rotate(0deg); opacity: 0; }
                }
                @keyframes baneParticle {
                    0% { transform: rotate(${0}deg) translateX(0); opacity: 1; }
                    100% { transform: rotate(${0}deg) translateX(${70 * scale}px); opacity: 0; }
                }
            `}</style>
        </div>
    );
};

const AttackEffect = ({ type, x, y, onComplete, audioSettings, scale = 1, sizeMul = 1, loud = 1, light = false }: {
    type: string, x: number, y: number, onComplete: () => void, audioSettings: any, scale?: number,
    /** 大きさの掛け目（リーダーに当たる時は大きく） */
    sizeMul?: number,
    /** 音量の掛け目（相手の攻撃は自分の攻撃より大きく鳴らす） */
    loud?: number,
    /** 軽量モード: 重ねる光を省く */
    light?: boolean,
}) => {
    // 連番の絵の定義（src/fx/attackFx.ts。知らない種類は undefined → 下の古い描き方）
    const fx = fxDef(type);

    const duration = fx ? fxDurationMs(fx) : (type === 'FIREBALL' ? 500 : type === 'HEAL' ? 2000 : 400);
    const onCompleteRef = React.useRef(onComplete);
    onCompleteRef.current = onComplete;
    React.useEffect(() => {
        // HEAL / BANE は専用コンポーネント側で完了タイマーを管理する
        if (type === 'HEAL' || type === 'BANE') return;
        const timer = setTimeout(() => onCompleteRef.current(), duration);
        return () => clearTimeout(timer);
    }, [duration, type]);

    // SE Trigger Logic
    React.useEffect(() => {
        if (!audioSettings || !audioSettings.seEnabled) return;

        const playSE = (file: string, volume: number = 0.5, delay: number = 0) => {
            playSe(file, (audioSettings.se ?? 0.5) * volume * loud, { delay, limitMs: Math.max(100, duration - delay) });
        };

        if (fx) {
            for (const sound of fx.sounds) playSE(sound.file, sound.volume, sound.delay ?? 0);
        } else if (type === 'FIREBALL') {
            playSE('explosion.mp3', 0.5);
        } else if (type === 'HEAL') {
            playSE('heal.mp3', 0.6);
        } else if (type === 'BANE') {
            playSE('yami.mp3', 0.7); // Use dark/death sound for BANE
        }
    // 音は出た時に 1 回だけ（設定を動かしても鳴り直さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [type]);

    if (type === 'HEAL') {
        return <HealEffectVisual x={x} y={y} onComplete={onComplete} scale={scale} />;
    }

    if (type === 'BANE') {
        return <BaneEffectVisual x={x} y={y} onComplete={onComplete} scale={scale} />;
    }

    // Scale effect size based on screen scale
    const effectSize = 100 * scale; // Base size 100, scaled
    const style: React.CSSProperties = {
        position: 'absolute', left: x, top: y, transform: 'translate(-50%, -50%)',
        width: effectSize, height: effectSize, pointerEvents: 'none', zIndex: 5000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
    };

    if (fx) {
        // カードより一回り大きく出す（カードは 90×120）
        const spriteSize = fx.size * scale * sizeMul;
        return (
            <div style={{ ...style, width: spriteSize, height: spriteSize }}>
                <AttackFxSprite id={type} size={spriteSize} light={light} />
            </div>
        );
    }

    let imgSrc = '';
    let animation = '';

    if (type === 'FIREBALL') {
        imgSrc = getAssetUrl('/effects/fireball.png');
        animation = 'explode 0.5s ease-out forwards';
    } else if (type === 'BEAM') {
        return (
            <div style={{
                position: 'fixed', left: x, top: y,
                width: 400, height: 30,
                background: 'linear-gradient(90deg, transparent, #faf089, #fff, #faf089, transparent)',
                transform: 'translate(-50%, -50%) rotate(-45deg)',
                boxShadow: '0 0 20px #faf089',
                opacity: 0,
                animation: 'beamShoot 0.4s ease-out forwards',
                pointerEvents: 'none', zIndex: 5000
            }}>
                <style>{`
                    @keyframes beamShoot {
                        0% { width: 0; opacity: 1; transform: translate(-50%, -50%) rotate(-45deg) scaleX(0); }
                        20% { width: 400px; opacity: 1; transform: translate(-50%, -50%) rotate(-45deg) scaleX(1); }
                        100% { width: 400px; opacity: 0; transform: translate(-50%, -50%) rotate(-45deg) scaleX(1.2); }
                    }
                `}</style>
            </div>
        );
    }

    if (!imgSrc) return null;

    return (
        <div style={style}>
            <img src={imgSrc} style={{ width: '100%', height: '100%', objectFit: 'contain', animation: animation }} />
            <style>{`
                @keyframes explode { 0% { transform: scale(0.5); opacity: 0; } 20% { opacity: 1; } 100% { transform: scale(2); opacity: 0; } }
            `}</style>
        </div>
    );
};


// --- Sparkle Particle System for Spells (CSS based) ---
const SparkleBurst = ({ x, y }: { x: number, y: number }) => {
    // Generate constant particles for this render
    const particles = React.useMemo(() => {
        return Array(16).fill(0).map((_, i) => ({
            id: i,
            angle: Math.random() * 360,
            dist: 60 + Math.random() * 120,
            size: 4 + Math.random() * 8,
            delay: Math.random() * 0.3,
            color: Math.random() > 0.5 ? '#f6e05e' : '#ffffff' // Gold and White
        }));
    }, []);

    return (
        <div style={{ position: 'absolute', left: x, top: y, pointerEvents: 'none', zIndex: 6000 }}>
            <style>{`
                @keyframes sparkleMove {
                    0% { transform: rotate(var(--angle)) translate(0, 0) scale(0); opacity: 0; }
                    20% { opacity: 1; transform: rotate(var(--angle)) translate(calc(var(--dist) * 0.2px), 0) scale(1.5); }
                    100% { transform: rotate(var(--angle)) translate(calc(var(--dist) * 1px), 0) scale(0); opacity: 0; }
                }
            `}</style>
            {particles.map(p => (
                <div key={p.id} style={({
                    position: 'absolute', left: 0, top: 0,
                    width: p.size, height: p.size,
                    background: p.color,
                    borderRadius: '50%',
                    boxShadow: `0 0 10px ${p.color}, 0 0 20px ${p.color}`,
                    '--angle': `${p.angle}deg`,
                    '--dist': p.dist,
                    animation: `sparkleMove 0.8s ease-out ${p.delay}s forwards`,
                    pointerEvents: 'none'
                } as any)}>
                </div>
            ))}
        </div>
    );
};

// --- Battle Log Component ---
interface BattleLogProps {
    logs: string[];
    onCardNameClick?: (cardName: string) => void;
    scale?: number;
    isMobile?: boolean;
}

// 全カード名（長い順）。ログの行ごとに作り直すと重いので一度だけ
let sortedCardNamesCache: string[] | null = null;
const sortedCardNames = () => (sortedCardNamesCache ??= getAllCardNames());

// ログは盤面のドラッグ中も描き直されるので、ログか大きさが変わった時だけ描き直す
const BattleLog = React.memo(({ logs, onCardNameClick, scale = 1, isMobile = false }: BattleLogProps) => {
    const containerRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        // Scroll to bottom of container without affecting parent elements
        if (containerRef.current) {
            containerRef.current.scrollTop = containerRef.current.scrollHeight;
        }
    }, [logs.length]); // Scroll on length change

    // カード名を検出してクリック可能にする（カード名データベースマッチング方式）
    const renderLogWithCardLinks = (log: string, _index: number) => {
        const cardNameStyle: React.CSSProperties = {
            color: '#ffd700',
            cursor: 'pointer',
            textDecoration: 'underline',
            textUnderlineOffset: '2px',
            fontWeight: 'bold',
        };

        const handleMouseEnter = (e: React.MouseEvent) => {
            (e.target as HTMLElement).style.color = '#ffec8b';
            (e.target as HTMLElement).style.textShadow = '0 0 8px rgba(255, 215, 0, 0.8)';
        };

        const handleMouseLeave = (e: React.MouseEvent) => {
            (e.target as HTMLElement).style.color = '#ffd700';
            (e.target as HTMLElement).style.textShadow = 'none';
        };

        const createClickableCardName = (cardName: string, key: number) => (
            <span
                key={key}
                style={cardNameStyle}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                onClick={(e) => {
                    e.stopPropagation();
                    onCardNameClick?.(cardName);
                }}
            >
                {cardName}
            </span>
        );

        // カード名データベースから全カード名を取得（長い名前優先でソート済み。一度だけ作る）
        const allCardNames = sortedCardNames();

        // カード名の境界をチェックする関数
        // 前後に単語の一部となる文字（英数字、ひらがな、カタカナ、漢字）がある場合はマッチしない
        const isWordBoundary = (char: string | undefined): boolean => {
            if (!char) return true; // 文字列の端は境界
            // 英数字
            if (/[a-zA-Z0-9]/.test(char)) return false;
            // ひらがな・カタカナ・漢字
            if (/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(char)) return false;
            // その他（スペース、句読点など）は境界
            return true;
        };

        // ログ内のすべてのカード名の位置を検出
        const matches: { start: number; end: number; name: string }[] = [];

        for (const cardName of allCardNames) {
            let searchStart = 0;
            while (true) {
                const idx = log.indexOf(cardName, searchStart);
                if (idx === -1) break;

                // 単語境界チェック：カード名の前後が境界であることを確認
                const charBefore = idx > 0 ? log[idx - 1] : undefined;
                const charAfter = idx + cardName.length < log.length ? log[idx + cardName.length] : undefined;
                const isValidBoundary = isWordBoundary(charBefore) && isWordBoundary(charAfter);

                // 既存のマッチと重複していないかチェック
                const overlaps = matches.some(m =>
                    (idx >= m.start && idx < m.end) ||
                    (idx + cardName.length > m.start && idx + cardName.length <= m.end) ||
                    (idx <= m.start && idx + cardName.length >= m.end)
                );

                if (isValidBoundary && !overlaps) {
                    matches.push({ start: idx, end: idx + cardName.length, name: cardName });
                }

                searchStart = idx + 1;
            }
        }

        // マッチが見つからない場合はそのまま表示
        if (matches.length === 0) {
            return <span>{log}</span>;
        }

        // 開始位置でソート
        matches.sort((a, b) => a.start - b.start);

        // パーツを組み立て
        const parts: React.ReactNode[] = [];
        let lastEnd = 0;
        let key = 0;

        for (const match of matches) {
            // マッチの前のテキスト
            if (match.start > lastEnd) {
                parts.push(<span key={key++}>{log.slice(lastEnd, match.start)}</span>);
            }
            // カード名（クリック可能）
            parts.push(createClickableCardName(match.name, key++));
            lastEnd = match.end;
        }

        // 最後のマッチの後のテキスト
        if (lastEnd < log.length) {
            parts.push(<span key={key++}>{log.slice(lastEnd)}</span>);
        }

        return <>{parts}</>;
    };

    // 画面サイズに応じた固定高さ（PC/モバイルで分岐）- レイアウトシフト防止のため固定
    const logHeight = layout.compact ? 330 * scale : isMobile ? Math.max(100, 140 * scale) : Math.max(150, 200 * scale);
    const logWidth = layout.compact ? 400 * scale : isMobile ? Math.max(140, 180 * scale) : Math.max(180, 220 * scale);

    return (
        <div
            ref={containerRef}
            style={{
                position: 'absolute',
                left: 0,
                top: layout.compact ? 212 * scale : '45%',
                transform: layout.compact ? 'none' : 'translateY(-50%)',
                animation: layout.compact ? 'battleLogIn .22s cubic-bezier(.2,.8,.2,1)' : undefined,
                width: logWidth,
                height: logHeight, // Fixed height to prevent layout shift
                overflowY: 'auto',
                background: layout.compact ? 'linear-gradient(to right, rgba(6,8,18,0.96) 80%, rgba(6,8,18,0.82))' : 'linear-gradient(to right, rgba(0,0,0,0.8), rgba(0,0,0,0.0))',
                color: '#fff',
                fontSize: layout.compact ? `${1.15 * scale}rem` : isMobile ? `${Math.max(0.55, 0.65 * scale)}rem` : `${Math.max(0.65, 0.75 * scale)}rem`,
                padding: isMobile ? `${6 * scale}px ${6 * scale}px ${6 * scale}px ${10 * scale}px` : `${8 * scale}px ${8 * scale}px ${8 * scale}px ${12 * scale}px`,
                borderLeft: isMobile ? '2px solid #63b3ed' : '3px solid #63b3ed',
                zIndex: layout.compact ? 620 : 15, // Under menus, over board default（スマホは開いた時だけなので、盤面と手札の上）
                pointerEvents: 'auto', // Allow scroll
                // Custom Scrollbar styling handled by browser usually, or simple CSS class if available
                scrollbarWidth: 'thin',
            }}
            onMouseDown={e => e.stopPropagation()} // Prevent drag triggering
            onClick={e => e.stopPropagation()} // Prevent hand collapse
        >
            <div style={{
                fontWeight: 'bold', marginBottom: (isMobile ? 3 : 4) * scale, color: '#a0aec0',
                borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 2,
                fontSize: isMobile ? `${Math.max(0.5, 0.55 * scale)}rem` : `${Math.max(0.55, 0.65 * scale)}rem`, textTransform: 'uppercase', letterSpacing: 1
            }}>
                {isMobile ? 'LOG' : 'BATTLE LOG'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: (isMobile ? 2 : 3) * scale }}>
                {logs.map((log, i) => (
                    <div key={i} style={{
                        opacity: 0.9,
                        lineHeight: isMobile ? '1.3' : '1.4',
                        textShadow: '0 1px 2px black',
                        animation: 'fadeIn 0.3s ease-out'
                    }}>
                        {renderLogWithCardLinks(log, i)}
                    </div>
                ))}
            </div>
        </div>
    );
});

// --- Evolution Animation Component ---
// 対象を複数選ぶ時、選んだフォロワーに付ける番号（1, 2, 3…）。見た目の仕上げは後で
const MultiPickBadge: React.FC<{ n: number; scale: number }> = ({ n, scale }) => n > 0 ? (
    <div style={{
        position: 'absolute', top: -10 * scale, left: '50%', transform: 'translateX(-50%)', zIndex: 20, pointerEvents: 'none',
        width: Math.max(28 * scale, 18), height: Math.max(28 * scale, 18), borderRadius: '50%',
        background: '#f6e05e', color: '#1a202c', fontWeight: 'bold', fontSize: Math.max(16 * scale, 11),
        display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 8px rgba(0,0,0,0.6)'
    }}>{n}</div>
) : null;

/** 予約した順番（先行入力）。もう一度そのカードを押すと取り消せる */
const ReservedBadge: React.FC<{ queue: readonly Reservation[]; cardId?: string; scale: number }> = ({ queue, cardId, scale }) => {
    const order = queue.flatMap((r, i) => r.kind !== 'END_TURN' && r.cardId === cardId ? [i + 1] : []);
    if (!order.length) return null;
    const size = Math.max(30 * scale, 19);
    return (
        <div data-reserved={order.join()} style={{ position: 'absolute', top: -size * 0.45, left: '50%', transform: 'translateX(-50%)', zIndex: 20, pointerEvents: 'none', display: 'flex', gap: 3 * scale }}>
            {order.map(n => <div key={n} className="reserved-badge" style={{ width: size, height: size, fontSize: size * 0.58 }}>{n}</div>)}
        </div>
    );
};

/** 超進化した後の、専用の出方。DESCENT = 天から降りてくる（〈ゴッド〉あじゃ）, SHADOW_SEA = 影の海から上がってくる（yoRuka） */
const superEntranceOf = (card: any, useSep?: boolean): 'DESCENT' | 'SHADOW_SEA' | undefined =>
    !useSep ? undefined : ({ c_god_aja: 'DESCENT', c_yoruka: 'SHADOW_SEA' } as const)[defIdOf(card) as 'c_god_aja'];
/** 超進化した後の見た目（数値と神の光）。演出の終わりに見せる。本物はエンジンが作る */
// 効果で進化する前の見た目（くるっと回る演出の前半）。盤面の表示がまだ進化前なら、そのまま使う
const beforeSelfEvolve = (card: any) => {
    if (!card.hasEvolved) return card;
    const gain = card.selfEvolved === 'SUPER_EVOLVE' ? 3 : 2;
    return { ...card, hasEvolved: false, immuneToEffects: false, canAttack: false, currentAttack: card.currentAttack - gain, currentHealth: card.currentHealth - gain, maxHealth: card.maxHealth - gain };
};
const superEvolvedLook = (card: any, divine: boolean) => ({
    ...card, hasEvolved: true, immuneToEffects: divine, canAttack: false,
    currentAttack: (card.currentAttack ?? card.attack) + 3, currentHealth: (card.currentHealth ?? card.health) + 3, maxHealth: (card.maxHealth ?? card.health) + 3,
});

interface EvolutionAnimationProps {
    card: any;
    evolvedImageUrl?: string;
    startX: number;
    startY: number;
    phase: 'ZOOM_IN' | 'WHITE_FADE' | 'FLIP' | 'REVEAL' | 'ZOOM_OUT' | 'LAND';
    onPhaseChange: (phase: 'ZOOM_IN' | 'WHITE_FADE' | 'FLIP' | 'REVEAL' | 'ZOOM_OUT' | 'LAND' | 'DONE') => void;
    onShake: () => void;
    useSep?: boolean;
    playSE?: (file: string, volume?: number) => void;
    scale: number; // Add scale prop
    isLightMode?: boolean; // 4K軽量モード
}

const EvolutionAnimation: React.FC<EvolutionAnimationProps> = ({ card, evolvedImageUrl, startX, startY, phase, onPhaseChange, onShake, useSep, playSE, scale, isLightMode = false }) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    // モバイル判定: タッチデバイスかつ画面幅が小さい場合
    const isMobile = React.useMemo(() => {
        return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.innerWidth < 1024;
    }, []);

    const [rotateY, setRotateY] = React.useState(0);
    const [rotateZ, setRotateZ] = React.useState(0); // Z-axis tilt for evolution enhancement
    const [chargeRotate, setChargeRotate] = React.useState(0); // Slow 0-10deg rotation during charge
    const [whiteness, setWhiteness] = React.useState(0);
    const [glowIntensity, setGlowIntensity] = React.useState(0);
    const [currentScale, setCurrentScale] = React.useState(0.25); // Start at board card size, renamed to avoid conflict with prop
    const [position, setPosition] = React.useState({ x: startX, y: startY });
    const [showParticles, setShowParticles] = React.useState(false);
    // Added dist, duration, and size to charge particles
    const [chargeParticles, setChargeParticles] = React.useState<{ id: number; angle: number; dist: number; delay: number; duration: number; size: number }[]>([]);
    const [burstParticles, setBurstParticles] = React.useState<{ id: number; angle: number; dist: number; size: number; delay: number; }[]>([]);
    const [vibrate, setVibrate] = React.useState(false);
    const burstCreatedRef = React.useRef(false); // Track if burst particles have been created
    const superEntrance = superEntranceOf(card, useSep);
    const descending = superEntrance === 'DESCENT';

    // Ref for kirakira audio to enable fadeout during FLIP phase
    const kirakiraAudioRef = React.useRef<HTMLAudioElement | null>(null);

    // Use refs to avoid stale closures
    const onPhaseChangeRef = React.useRef(onPhaseChange);
    const onShakeRef = React.useRef(onShake);
    const playSERef = React.useRef(playSE);
    React.useEffect(() => {
        onPhaseChangeRef.current = onPhaseChange;
        onShakeRef.current = onShake;
        playSERef.current = playSE;
    }, [onPhaseChange, onShake, playSE]);

    // Card display size (original 360/480, scale controlled via prop/state)
    const cardWidth = 360 * scale;
    const cardHeight = 480 * scale;

    // Phase Timing
    React.useEffect(() => {
        console.log('[EvolutionAnimation] Phase:', phase);
        let timer: ReturnType<typeof setTimeout>;
        let intervalId: ReturnType<typeof setInterval> | null = null;

        switch (phase) {
            case 'ZOOM_IN': {
                // Start at card position, scale to match board card size initially
                setPosition({ x: startX, y: startY });
                setCurrentScale(0.25); // Match board card size (90/360) - scale is already applied via cardWidth/Height
                setRotateZ(0); // Start at 0 degrees (no tilt) - will animate to -5 during move

                // Animate scale and Z-axis tilt during ZOOM_IN phase
                const zoomInStartTime = Date.now();
                const zoomInDuration = 650; // Match the movement duration
                const startScale = 0.25; // Board card size - NO extra scale multiplication
                const targetScale = 0.75; // Target 3/4 size
                const zoomInInterval = setInterval(() => {
                    const elapsed = Date.now() - zoomInStartTime;
                    const progress = Math.min(elapsed / zoomInDuration, 1);
                    const eased = 1 - Math.pow(1 - progress, 2); // Ease-out
                    setRotateZ(-5 * eased); // 0 -> -5
                    // Animate scale from board size to enlarged size
                    setCurrentScale(startScale + (targetScale - startScale) * eased);
                    if (progress >= 1) {
                        clearInterval(zoomInInterval);
                    }
                }, 16);

                // Small delay to ensure initial position is set before animating
                timer = setTimeout(() => {
                    // Move to left-center of board area (slightly left of center)
                    // Note: 280 is the battle log width (scaled elsewhere), so use it with scale here
                    const logWidth = 280 * scale;
                    const boardActualWidth = window.innerWidth - logWidth;
                    const boardCenterX = logWidth + (boardActualWidth * 0.4); // Center of board area
                    setPosition({ x: boardCenterX, y: window.innerHeight / 2 - 30 * scale });
                    // Scale is now animated in the interval above
                }, 50);
                // Play kirakira sound when card arrives (store ref for fadeout in FLIP phase)
                const kirakiraTimer = setTimeout(() => {
                    // Create audio directly instead of using playSE to enable fadeout control
                    const audio = new Audio(getAssetUrl('/se/kirakira.mp3'));
                    audio.volume = 0.35; // 0.7 → 0.35 (半分)
                    audio.play().catch(() => { /* ignore autoplay restrictions */ });
                    kirakiraAudioRef.current = audio;
                }, 600);
                // Transition to next phase after animation completes
                const zoomTimer = setTimeout(() => {
                    onPhaseChangeRef.current('WHITE_FADE');
                }, 700);
                return () => {
                    clearTimeout(timer);
                    clearTimeout(zoomTimer);
                    clearTimeout(kirakiraTimer);
                    clearInterval(zoomInInterval);
                };
            }

            case 'WHITE_FADE':
                // Play magic charge sound during energy gathering
                playSERef.current?.('magic_charge.mp3', 0.3); // 0.6 → 0.3 (半分)

                // Create charge particles that will converge toward the card
                // モバイル: 20個、4K軽量: 40個、通常: 80個
                const chargeParticleCount = isMobile ? 20 : (isLightMode ? 40 : 80);
                const particles = Array(chargeParticleCount).fill(0).map((_, i) => {
                    // Even distribution across 360 degrees with slight randomness
                    const baseAngle = (i / chargeParticleCount) * 360;
                    const angleVariation = (Math.random() - 0.5) * 10; // ±5 degrees variation
                    const angle = baseAngle + angleVariation;

                    // Distance: 200 to 800 pixels (wide range)
                    const dist = 200 + Math.random() * 600;

                    // Delay: 0 to 1.8 seconds (Cover full 1.9s duration)
                    const delay = Math.random() * 1.8;

                    // Duration: Fixed range for consistent speed
                    // We want them to reach center.
                    const normalizedDist = (dist - 200) / 600;
                    const duration = 0.5 + normalizedDist * 0.5; // 0.5s to 1.0s

                    // Size: 24 to 72 pixels
                    const size = 24 + Math.random() * 48;

                    return {
                        id: i,
                        angle,
                        dist,
                        delay,
                        duration,
                        size
                    };
                });
                setChargeParticles(particles);
                setVibrate(true);

                // Gradually increase whiteness, glow, and slow rotation (0-10deg)
                // Shortened from 2.4s to ~1.4s (1 second faster)
                let whiteProgress = 0;
                intervalId = setInterval(() => {
                    whiteProgress += 0.025; // Adjusted for ~1.9s duration
                    setWhiteness(Math.min(whiteProgress, 1));
                    setGlowIntensity(Math.min(whiteProgress * 80, 80)); // Stronger glow
                    setChargeRotate(whiteProgress * 15); // Rotate more
                    if (whiteProgress >= 1.2) { // Adjusted threshold for duration (~1.9s)
                        if (intervalId) clearInterval(intervalId);
                        setVibrate(false);
                        onPhaseChangeRef.current('FLIP');
                    }
                }, 40);
                return () => { if (intervalId) clearInterval(intervalId); };

            case 'FLIP':
                // Play syakin and KO sounds at start of flip
                playSERef.current?.('syakin.mp3', 0.8);
                playSERef.current?.('KO.mp3', 0.7);
                // Fadeout kirakira sound when flip starts
                if (kirakiraAudioRef.current) {
                    const audio = kirakiraAudioRef.current;
                    const fadeOutDuration = 300; // 300ms fadeout
                    const fadeInterval = 30;
                    const steps = fadeOutDuration / fadeInterval;
                    const volumeStep = audio.volume / steps;
                    let currentStep = 0;
                    const fadeOut = setInterval(() => {
                        currentStep++;
                        audio.volume = Math.max(0, audio.volume - volumeStep);
                        if (currentStep >= steps) {
                            clearInterval(fadeOut);
                            audio.pause();
                            kirakiraAudioRef.current = null;
                        }
                    }, fadeInterval);
                }
                // Clear charge particles
                setChargeParticles([]);

                // Phase 1: Rapid rotation from 10 to 170 degrees with scale increase
                // Phase 2: Slow rotation from 170 to 180 degrees
                const flipStartTime = Date.now();
                // モバイル: 16個、4K軽量: 40個、通常: 120個
                const burstParticleCount = isMobile ? 16 : (isLightMode ? 40 : 120);
                const rapidDuration = 400; // Fast flip to 170
                const slowDuration = 1200; // Linger longer while slowly rotating (Increased from 600ms)

                intervalId = setInterval(() => {
                    const elapsed = Date.now() - flipStartTime;

                    if (elapsed < rapidDuration) {
                        // Rapid rotation phase (10 -> 170)
                        const progress = elapsed / rapidDuration;
                        // Ease-out for snappy feel
                        const eased = 1 - Math.pow(1 - progress, 3);
                        const currentRotateY = 10 + eased * 160;

                        setRotateY(currentRotateY); // 10 to 170
                        // Scale up to 1.1x during rapid rotation (enhanced evolution animation)
                        // Scale up: 1.1x for normal evolution, 1.2x for super evolution (useSep)
                        const targetScale = useSep ? 1.2 : 1.1;
                        setCurrentScale(0.75 + eased * (targetScale - 0.75)); // Scale up from 0.75 to targetScale
                        // Z-axis tilt: Animate from -5 degrees to -3 degrees during rapid rotation
                        // Note: After Y-axis 180° rotation, positive Z values appear as left tilt
                        // So we use negative value (-3) for right tilt after rotation
                        setRotateZ(-5 + eased * 2); // -5 -> -3

                        // Fade out white light quickly as rotation starts
                        setWhiteness(Math.max(1 - progress * 3, 0));

                        // Burst at 90 degrees (approx halfway through rotation)
                        if (currentRotateY > 90 && !burstCreatedRef.current) {
                            burstCreatedRef.current = true;
                            // モバイル/軽量モード対応のパーティクル生成
                            const burst = Array(burstParticleCount).fill(0).map((_, i) => {
                                const baseAngle = (i / burstParticleCount) * 360;
                                const angleVariation = (Math.random() - 0.5) * 8;
                                // モバイル時はサイズを小さめに
                                const baseSize = isMobile ? (24 + Math.random() * 36) : (18 + Math.random() * 42);
                                return {
                                    id: i,
                                    angle: baseAngle + angleVariation,
                                    dist: 200 + Math.random() * 400,
                                    size: isMobile ? baseSize * 2 : baseSize * 3,
                                    delay: Math.random() * 0.05
                                };
                            });
                            setBurstParticles(burst);
                        }

                    } else {
                        // Slow lingering phase (170 -> 180)
                        const slowProgress = Math.min((elapsed - rapidDuration) / slowDuration, 1);
                        // Ease-in-out for smooth finish
                        const slowEased = slowProgress < 0.5
                            ? 2 * slowProgress * slowProgress
                            : 1 - Math.pow(-2 * slowProgress + 2, 2) / 2;
                        setRotateY(170 + slowEased * 10); // 170 to 180
                        // No Z-axis rotation during slow phase - keep at 0
                        // (Z-axis already returned to 0 during rapid phase)

                        // Ensure whiteness is 0
                        setWhiteness(0);

                        // Safety check for burst (if frame skip caused miss)
                        if (!burstCreatedRef.current) {
                            burstCreatedRef.current = true;
                            // モバイル/軽量モード対応のパーティクル生成
                            const burst = Array(burstParticleCount).fill(0).map((_, i) => {
                                const baseAngle = (i / burstParticleCount) * 360;
                                const angleVariation = (Math.random() - 0.5) * 8;
                                const baseSize = isMobile ? (24 + Math.random() * 36) : (18 + Math.random() * 42);
                                return {
                                    id: i,
                                    angle: baseAngle + angleVariation,
                                    dist: 200 + Math.random() * 400,
                                    size: isMobile ? baseSize * 2 : baseSize * 3,
                                    delay: Math.random() * 0.05
                                };
                            });
                            setBurstParticles(burst);
                        }

                        if (slowProgress >= 1) {
                            if (intervalId) clearInterval(intervalId);
                            onPhaseChangeRef.current('REVEAL');
                        }
                    }
                }, 16);
                return () => { if (intervalId) clearInterval(intervalId); };

            case 'REVEAL':
                // Fade out effects quickly without changing scale or adding delay
                let revealProgress = 0;
                intervalId = setInterval(() => {
                    revealProgress += 0.25;
                    setWhiteness(Math.max(1 - revealProgress, 0));
                    setGlowIntensity(Math.max(60 - revealProgress * 60, 0));
                    // Keep scale at max (1.3)
                    if (revealProgress >= 1) {
                        if (intervalId) clearInterval(intervalId);
                        setBurstParticles([]);
                        // Transition to ZOOM_OUT immediately to remove the static pause
                        onPhaseChangeRef.current('ZOOM_OUT');
                    }
                }, 40);
                return () => { if (intervalId) clearInterval(intervalId); };

            case 'ZOOM_OUT': {
                if (superEntrance) { // 元の場所へ戻らず、消えて現れ直す（DescentFx・ShadowSeaFx が終わりまで受け持つ）
                    playSERef.current?.(descending ? 'descent_god_aja' : 'emerge_yoruka', 0.9);
                    return;
                }
                // Gradually return to original position, size, and rotation
                setPosition({ x: startX, y: startY });

                // Animate rotation and scale back to board card state (Much faster)
                const zoomOutStart = Date.now();
                const zoomOutDuration = 250; // Quicker landing (Was 500ms)

                const startScale = currentScale; // Current scale (should be ~1)
                const startRotateZ = -3; // Current Z rotation after FLIP phase (-5 -> -3)

                intervalId = setInterval(() => {
                    const elapsed = Date.now() - zoomOutStart;
                    const progress = Math.min(elapsed / zoomOutDuration, 1);

                    // Ease-out for smooth deceleration
                    const eased = 1 - Math.pow(1 - progress, 3);

                    // Gradually reduce scale to 0.25 (board card size)
                    setCurrentScale(startScale - (startScale - 0.25) * eased);

                    // Gradually return Z rotation to 0 (3 -> 0)
                    setRotateZ(startRotateZ * (1 - eased));

                    if (progress >= 1) {
                        if (intervalId) clearInterval(intervalId);
                        // Keep rotation at 180 (flipped state)
                        setRotateY(180);
                        setChargeRotate(0); // Reset charge rotation
                        setCurrentScale(0.25); // Ensure exact board size
                        setRotateZ(0); // Ensure exact 0 degrees
                        onPhaseChangeRef.current('LAND');
                    }
                }, 16);
                return () => { if (intervalId) clearInterval(intervalId); };
            }

            case 'LAND':
                onShakeRef.current();
                setShowParticles(true);
                timer = setTimeout(() => {
                    onPhaseChangeRef.current('DONE');
                }, 600);
                return () => clearTimeout(timer);
        }

        return () => {
            if (timer) clearTimeout(timer);
            if (intervalId) clearInterval(intervalId);
            // Stop kirakira if still playing when animation is interrupted
            if (kirakiraAudioRef.current) {
                kirakiraAudioRef.current.pause();
                kirakiraAudioRef.current = null;
            }
        };
    }, [phase]); // Only depend on phase to avoid reset loops on state updates

    // Total rotation is just pure Y rotation + charge wobble
    // 3D CSS will handle the face visibility
    const totalRotateY = rotateY + chargeRotate;
    const totalRotateZ = rotateZ; // Z-axis tilt for enhanced evolution

    // Vibration offset
    const vibrateOffset = vibrate ? {
        x: (Math.random() - 0.5) * 4,
        y: (Math.random() - 0.5) * 4
    } : { x: 0, y: 0 };

    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: superEntrance && phase === 'ZOOM_OUT' ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.75)',
            transition: 'background-color 0.5s',
            pointerEvents: 'none'
        }}>
            {/* 神の光は描き始めが重いので、白く光っている間に見えない濃さで 1 度描いておく（降臨の途中で引っかからない） */}
            {descending && (phase === 'WHITE_FADE' || phase === 'FLIP') && (
                <div aria-hidden style={{ position: 'absolute', left: startX - layout.cardW * scale / 2, top: startY - layout.cardH * scale / 2, opacity: 0.004 }}>
                    <Card card={superEvolvedLook(card, true)} isOnBoard={true} isLightMode={isLightMode} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} />
                </div>
            )}
            {descending && phase === 'ZOOM_OUT' && (
                <DescentFx
                    from={{ x: position.x, y: position.y, width: cardWidth * currentScale, height: cardHeight * currentScale, tilt: 3 }}
                    land={{ x: startX, y: startY }}
                    width={layout.cardW * scale}
                    height={layout.cardH * scale}
                    light={isLightMode}
                    art={<img src={getAssetUrl(resolveCardArt(evolvedImageUrl || card.imageUrl || ''))} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    face={<Card card={superEvolvedLook(card, false)} isOnBoard={true} suppressPassives={true} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} />}
                    divineFace={<Card card={superEvolvedLook(card, true)} isOnBoard={true} isLightMode={isLightMode} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} />}
                    onEnd={() => onPhaseChangeRef.current('DONE')}
                />
            )}
            {superEntrance === 'SHADOW_SEA' && phase === 'ZOOM_OUT' && (
                <ShadowSeaFx
                    from={{ x: position.x, y: position.y, width: cardWidth * currentScale, height: cardHeight * currentScale, tilt: 3 }}
                    land={{ x: startX, y: startY }}
                    width={layout.cardW * scale}
                    height={layout.cardH * scale}
                    light={isLightMode}
                    art={<img src={getAssetUrl(resolveCardArt(evolvedImageUrl || card.imageUrl || ''))} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    face={<Card card={superEvolvedLook(card, false)} isOnBoard={true} suppressPassives={true} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} />}
                    onBurst={() => onShakeRef.current()}
                    onEnd={() => onPhaseChangeRef.current('DONE')}
                />
            )}
            {/* 1. Global style block for all particles to avoid thousands of <style> tags */}
            <style>{`
                ${chargeParticles.map(p => `
                    @keyframes chargeParticleIn-${p.id} {
                        0% { opacity: 0; transform: rotate(${p.angle}deg) translateX(${p.dist}px) scale(0.5); }
                        20% { opacity: 0.8; transform: rotate(${p.angle}deg) translateX(${p.dist * 0.8}px) scale(1.2); }
                        100% { opacity: 1; transform: rotate(${p.angle}deg) translateX(0) scale(0.2); } /* Keep visible at end */
                    }
                `).join('')}
                ${burstParticles.map(p => `
                    @keyframes burstParticleOut-${p.id} {
                        0% { opacity: 1; transform: translate(-50%, -50%) rotate(${p.angle}deg) translateX(0) scale(1.5); }
                        100% { opacity: 0; transform: translate(-50%, -50%) rotate(${p.angle}deg) translateX(${p.dist * 1.5}px) scale(0); }
                    }
                `).join('')}
            `}</style>

            {/* Charge Particles - Converging toward card center */}
            {/* モバイル/軽量モード: パーティクル生成時に削減済み、レンダリング時にスタイル簡略化 */}
            {chargeParticles.map(p => (
                <div
                    key={`charge-${p.id}`}
                    style={{
                        position: 'absolute',
                        // position.x/y is already the card center (card uses translate(-50%, -50%))
                        left: position.x,
                        top: position.y,
                        width: p.size * scale,
                        height: p.size * scale,
                        borderRadius: '50%',
                        // モバイル: シンプルな白円、軽量: グラデーションのみ、通常: フルエフェクト
                        background: isMobile
                            ? 'rgba(255, 255, 255, 0.9)'
                            : 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(200,230,255,0.6) 40%, transparent 70%)',
                        boxShadow: isMobile ? 'none' : (isLightMode ? '0 0 8px white' : '0 0 10px white, 0 0 20px rgba(100,200,255,0.5)'),
                        filter: (isMobile || isLightMode) ? undefined : 'blur(1px)',
                        animation: `chargeParticleIn-${p.id} ${p.duration}s ease-in ${p.delay}s forwards`,
                        transform: `rotate(${p.angle}deg) translateX(${p.dist * scale}px)`,
                        opacity: 0,
                        pointerEvents: 'none'
                    }}
                />
            ))}

            {/* Energy Rings (Hula Hoop Effect) - Visible during WHITE_FADE */}
            {/* モバイル: リング非表示、軽量: シンプルリング、通常: フルエフェクト */}
            {phase === 'WHITE_FADE' && !isMobile && (
                <div style={{
                    position: 'absolute',
                    left: position.x + vibrateOffset.x,
                    top: position.y + vibrateOffset.y,
                    width: 0, height: 0,
                    transformStyle: 'preserve-3d'
                }}>
                    {/* Ring 1 - Inner */}
                    <div style={{
                        position: 'absolute',
                        top: '50%', left: '50%',
                        width: 500 * scale, height: 500 * scale, // Scaled
                        border: '8px solid rgba(255, 255, 255, 0.6)', // Thicker ring
                        borderRadius: '50%',
                        transform: 'translate(-50%, -50%) rotateX(75deg)',
                        boxShadow: isLightMode ? '0 0 15px rgba(255, 255, 255, 0.6)' : '0 0 30px rgba(255, 255, 255, 0.8), inset 0 0 30px rgba(255, 255, 255, 0.8)', // Stronger glow
                        animation: 'ringSpin 2s linear infinite'
                    }} />
                    {/* Ring 2 - Outer with different angle */}
                    {/* 軽量モードでは外側のリングを非表示 */}
                    {!isLightMode && (
                    <div style={{
                        position: 'absolute',
                        top: '50%', left: '50%',
                        width: 600 * scale, height: 600 * scale, // Scaled
                        border: '6px dashed rgba(100, 200, 255, 0.7)', // Thicker dashed ring
                        borderRadius: '50%',
                        transform: 'translate(-50%, -50%) rotateX(80deg) rotateY(10deg)',
                        boxShadow: '0 0 40px rgba(100, 200, 255, 0.5)', // Stronger glow
                        animation: 'ringSpinReverse 3s linear infinite'
                    }} />)}
                    <style>{`
                        @keyframes ringSpin {
                            0% { transform: translate(-50%, -50%) rotateX(75deg) rotate(0deg); opacity: 0; scale: 0.5; }
                            20% { opacity: 1; scale: 1; }
                            100% { transform: translate(-50%, -50%) rotateX(75deg) rotate(360deg); opacity: 1; scale: 1; }
                        }
                        @keyframes ringSpinReverse {
                            0% { transform: translate(-50%, -50%) rotateX(80deg) rotateY(10deg) rotate(0deg); opacity: 0; scale: 0.6; }
                            20% { opacity: 0.8; scale: 1; }
                            100% { transform: translate(-50%, -50%) rotateX(80deg) rotateY(10deg) rotate(-360deg); opacity: 0.8; scale: 1; }
                        }
                    `}</style>
                </div>
            )}

            {/* Burst Particles - Exploding outward on evolve (centered on card) */}
            {/* モバイル/軽量モード: パーティクル生成時に削減済み、レンダリング時にスタイル簡略化 */}
            {burstParticles.map(p => (
                <div
                    key={`burst-${p.id}`}
                    style={{
                        position: 'absolute',
                        // Center particles on the card's center
                        left: position.x,
                        top: position.y,
                        width: p.size * scale, // Scaled
                        height: p.size * scale, // Scaled
                        borderRadius: '50%',
                        // モバイル: シンプルな円、軽量/通常: グラデーション
                        background: isMobile
                            ? (useSep ? 'rgba(183, 148, 244, 0.9)' : 'rgba(255, 220, 150, 0.9)')
                            : (useSep
                                ? `radial-gradient(circle, rgba(183, 148, 244, 1) 0%, rgba(159, 122, 234, 0.8) 50%, transparent 100%)`
                                : `radial-gradient(circle, rgba(255, 251, 235, 1) 0%, rgba(251, 211, 141, 0.8) 50%, transparent 100%)`),
                        boxShadow: isMobile
                            ? 'none'
                            : (isLightMode
                                ? (useSep ? '0 0 8px #b794f4' : '0 0 8px #fbd38d')
                                : (useSep ? '0 0 10px #b794f4, 0 0 20px rgba(159,122,234,0.6)' : '0 0 10px #fbd38d, 0 0 20px rgba(251,211,141,0.6)')),
                        animation: `burstParticleOut-${p.id} 0.4s ease-out ${p.delay}s forwards`,
                        pointerEvents: 'none'
                    }}
                />
            ))}

            {/* Card Container */}
            <div style={{
                position: 'absolute',
                left: position.x + vibrateOffset.x,
                top: position.y + vibrateOffset.y,
                transform: `translate(-50%, -50%) scale(${currentScale}) perspective(1200px) rotateY(${totalRotateY}deg) rotateZ(${totalRotateZ}deg)`, // Use currentScale + Z-axis tilt
                transition: (phase === 'ZOOM_IN' || phase === 'ZOOM_OUT')
                    ? 'left 0.6s cubic-bezier(0.34, 1.56, 0.64, 1), top 0.6s cubic-bezier(0.34, 1.56, 0.64, 1), transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)'
                    : 'none',
                transformStyle: 'preserve-3d',
                display: superEntrance && phase === 'ZOOM_OUT' ? 'none' : undefined
            }}>
                {/* Consolidated Background Glow - Optimized */}
                {/* モバイル/軽量モード: filterのblurを削除し、背景グロー自体を非表示 */}
                {!isLightMode && !isMobile && (
                <div style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: cardWidth * 1.3,
                    height: cardHeight * 1.2,
                    background: useSep
                        ? `radial-gradient(ellipse, rgba(159, 122, 234, 0.4) 0%, transparent 70%)`
                        : `radial-gradient(ellipse, rgba(251, 211, 141, 0.4) 0%, transparent 70%)`,
                    filter: 'blur(20px)',
                    pointerEvents: 'none',
                    opacity: glowIntensity > 1 ? 1 : 0,
                    transition: 'opacity 0.4s'
                }} />
                )}

                {/* Card */}
                {/* モバイル/軽量モード: box-shadowを簡略化 */}
                <div style={{
                    width: cardWidth,
                    height: cardHeight,
                    borderRadius: 16,
                    overflow: 'hidden',
                    boxShadow: isMobile
                        ? (useSep ? `0 0 10px rgba(159, 122, 234, 0.4)` : `0 0 10px rgba(251, 211, 141, 0.4)`)
                        : (isLightMode
                            ? (useSep ? `0 0 20px rgba(159, 122, 234, 0.5)` : `0 0 20px rgba(251, 211, 141, 0.5)`)
                            : (useSep ? `0 0 40px rgba(159, 122, 234, 0.7)` : `0 0 40px rgba(251, 211, 141, 0.7)`)),
                    position: 'relative',
                    transformStyle: 'preserve-3d' // Required for backface-visibility to work
                }}>
                    {/* --- FRONT FACE (Original) --- */}
                    <div style={{
                        position: 'absolute', inset: 0,
                        // backfaceVisibility removed - controlled by opacity
                        borderRadius: 16, overflow: 'hidden',
                        background: '#1a202c', // Fallback bg
                        zIndex: totalRotateY <= 90 ? 2 : 1, // Explicit stacking order
                        opacity: totalRotateY <= 90 ? 1 : 0, // Explicit visibility toggle
                    }}>
                        <img
                            src={getAssetUrl(resolveCardArt(card.imageUrl || ''))}
                            alt={card.name}
                            style={{
                                width: '100%', height: '100%', objectFit: 'cover',
                                filter: `brightness(${1 + whiteness * 0.5}) contrast(${1 - whiteness * 0.2})`
                            }}
                        />
                        {/* White Overlay Front */}
                        <div style={{
                            position: 'absolute', inset: 0,
                            background: 'white',
                            opacity: whiteness,
                            pointerEvents: 'none'
                        }} />
                    </div>

                    {/* --- BACK FACE (Evolved) --- */}
                    <div style={{
                        position: 'absolute', inset: 0,
                        // backfaceVisibility removed
                        transform: 'rotateY(180deg)',
                        borderRadius: 16, overflow: 'hidden',
                        background: '#1a202c',
                        zIndex: totalRotateY > 90 ? 2 : 1, // Explicit stacking order
                        opacity: totalRotateY > 90 ? 1 : 0, // Explicit visibility toggle
                    }}>
                        <img
                            src={getAssetUrl(resolveCardArt((evolvedImageUrl && evolvedImageUrl !== '') ? evolvedImageUrl : (card.imageUrl || '')))}
                            alt={`${card.name} Evolved`}
                            style={{
                                width: '100%', height: '100%', objectFit: 'cover',
                                filter: `brightness(${1 + whiteness * 0.5}) contrast(${1 - whiteness * 0.2})`
                            }}
                        />
                        {/* White Overlay Back */}
                        <div style={{
                            position: 'absolute', inset: 0,
                            background: 'white',
                            opacity: whiteness,
                            pointerEvents: 'none'
                        }} />
                    </div>
                </div>
            </div>

            {/* Landing Particles */}
            {showParticles && (
                <div style={{
                    position: 'absolute',
                    left: startX,
                    top: startY,
                    pointerEvents: 'none'
                }}>
                    <style>{`
                        @keyframes landParticleMove {
                            0% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
                            100% { opacity: 0; transform: translate(-50%, -50%) rotate(var(--angle)) translateX(calc(var(--dist) * 1px)) scale(0); }
                        }
                    `}</style>
                    {Array(20).fill(0).map((_, i) => {
                        const angle = (i / 20) * 360;
                        const dist = 40 + Math.random() * 100;
                        return (
                            <div key={`land-${i}`} style={({
                                position: 'absolute', left: 0, top: 0,
                                width: 8 * scale, height: 8 * scale, borderRadius: '50%', // Scaled
                                background: 'white',
                                '--angle': `${angle}deg`,
                                '--dist': dist,
                                animation: `landParticleMove 0.5s ease-out forwards`
                            } as any)} />
                        );
                    })}
                </div>
            )}
        </div>
    );
};




// Result images for each class
const yorukaWinImg = getAssetUrl('/leaders/yoRuka_win.png');
const yorukaLoseImg = getAssetUrl('/leaders/yoRuka_lose.png');
const senkaWinImg = getAssetUrl('/leaders/senka_win.png');
const senkaLoseImg = getAssetUrl('/leaders/senka_lose.png');
const azyaWinImg = getAssetUrl('/leaders/azya_win_meme.webp'); // 12-11: ユーザー指定の絵に差し替え（元は azya_win.png）
const azyaLoseImg = getAssetUrl('/leaders/azya_lose.png');
const geneiWinImg = getAssetUrl('/leaders/genei_win.webp');
const geneiLoseImg = getAssetUrl('/leaders/genei_lose.webp');

// Battle statistics interface
interface BattleStats {
    turnCount: number;
    damageDealtToOpponent: number;
    damageReceivedFromOpponent: number;
    followersDestroyed: number;
    myFollowersDestroyed: number;
}

// 勝利理由の型（core/types.ts の MatchFinishReason を共有）
type VictoryReason = MatchFinishReason;

type HostResultReason = GameState['winReason'] | 'NORMAL';
type BounceAnimState = {
    key: string;
    instanceId: string;
    card: CardModel;
    own: boolean; // 自分のカードか（スリーブの出し分け）
    hidden: boolean;
    startX: number;
    startY: number;
    midX: number;
    midY: number;
    endX: number;
    endY: number;
};

const buildGameResultMessage = (state: GameState, sequence: number): NetworkMessage => ({
    type: 'GAME_RESULT',
    winnerId: state.winnerId!,
    sequence,
    winReason: state.winReason ?? 'NORMAL',
    turnCount: state.turnCount,
});

const resolveVictoryReason = (
    winReason: GameState['winReason'],
    victoryReason: VictoryReason
): VictoryReason => {
    if (winReason === 'SURRENDER') return 'surrender';
    if (winReason === 'DECK_OUT') return 'deckout';
    if (winReason === 'DISCONNECT') return 'disconnect';
    return victoryReason;
};

// ランクカラー取得
const getRankColor = (rank: RankType): string => {
    const colors: Record<RankType, string> = {
        BRONZE: '#cd7f32',
        SILVER: '#c0c0c0',
        GOLD: '#ffd700',
        PLATINUM: '#e5e4e2',
        DIAMOND: '#b9f2ff',
        MASTER: '#ff4500',
    };
    return colors[rank];
};

// Simple internal component for Game Over
interface GameOverScreenProps {
    winnerId: string;
    playerId: string;
    playerClass: ClassType;
    onRematch: (deckType: ClassType) => void;
    onRematching?: (deckType: ClassType) => void; // ランダムマッチ用：マッチング再開（クラス選択付き）
    onLeave: () => void;
    isOnline: boolean;
    isRoomMatch?: boolean; // ルームマッチかどうか（falseならランダムマッチ）
    canRematch?: boolean;
    myRematchRequested: boolean;
    opponentRematchRequested: boolean;
    battleStats: BattleStats;
    selectedCardInfo: CardModel | null;
    onCardInfoClick: (card: CardModel | null) => void;
    victoryReason?: VictoryReason; // 勝利理由（切断/降参/通常）
    // ランクマッチ用
    isRankedMatch?: boolean;
    ratingResult?: RatingCalculationResult | null;
    // モバイル対応スケール
    scale?: number;
    // 観戦: 勝者の名前（「○○の勝利」と出し、戦績の内訳・再戦・退出のボタンは出さない。退出は観戦の帯から）
    spectatorWinnerName?: string;
    // トーナメントの試合: 再戦・クラス変更を出さず、退出はトーナメント表へ
    isTournament?: boolean;
    // ランダムマッチを待ちながらの CPU 戦: クラス変更を出さず、退出は待機の板へ
    isWaitingMatch?: boolean;
    // 試合終了時のコイン獲得数（0 または観戦時は非表示）
    coinReward?: number;
    coinSaveWarning?: boolean;
}

// リザルト画面のアニメーションフェーズ
type ResultAnimPhase =
    | 'bg-fade'         // 背景フェードイン
    | 'image'           // 左側の勝利/敗北画像
    | 'result-text'     // 勝利 or 敗北テキスト
    | 'stats'           // 戦闘履歴
    | 'rate'            // レート表示（将来実装）
    | 'buttons'         // ボタン
    | 'complete';       // 完了

const GameOverScreen = ({ winnerId, playerId, playerClass, onRematch, onRematching, onLeave, isOnline, isRoomMatch = true, canRematch = true, myRematchRequested, opponentRematchRequested, battleStats, selectedCardInfo, onCardInfoClick, victoryReason = 'normal', isRankedMatch = false, ratingResult, scale = 1, spectatorWinnerName, isTournament = false, isWaitingMatch = false, coinReward = 0, coinSaveWarning = false }: GameOverScreenProps) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const isSpectator = spectatorWinnerName !== undefined;
    const isVictory = winnerId === playerId;

    // モバイル判定（scaleが小さい場合はモバイルとみなす）
    const isMobile = scale < 0.7;

    // レートゲージアニメーション用の状態
    const [animatedRating, setAnimatedRating] = React.useState(ratingResult ? (ratingResult.newRating - ratingResult.ratingChange) : 0);
    const animationStartTimeRef = React.useRef<number | null>(null);
    const ANIMATION_DURATION = 1500; // 1.5秒でアニメーション

    // レートからゲージ進捗を計算（0-1の範囲）
    const getRatingProgress = (rating: number): { rank: RankType; progress: number; ratingInRank: number; rankMax: number; isMaster: boolean } => {
        const threshold = RANK_THRESHOLDS.find(t => rating >= t.min && rating <= t.max) || RANK_THRESHOLDS[0];
        const isMaster = threshold.rank === 'MASTER';
        // ブロンズ: 0-2000, シルバー: 2001-4000, etc. 各ランク2000ポイント
        const rankMax = isMaster ? Infinity : threshold.max;
        const ratingInRank = rating - threshold.min;
        const rankRange = threshold.max - threshold.min + 1; // ブロンズなら2001 (0-2000)
        const progress = isMaster ? 0 : Math.min(1, ratingInRank / rankRange);
        return { rank: threshold.rank, progress, ratingInRank: rating, rankMax, isMaster };
    };

    // レートアニメーション
    React.useEffect(() => {
        if (!ratingResult || !isRankedMatch) return;

        const startRating = ratingResult.newRating - ratingResult.ratingChange;
        const endRating = ratingResult.newRating;

        const animate = (timestamp: number) => {
            if (!animationStartTimeRef.current) {
                animationStartTimeRef.current = timestamp;
            }

            const elapsed = timestamp - animationStartTimeRef.current;
            const progress = Math.min(elapsed / ANIMATION_DURATION, 1);

            // easeOutQuad easing
            const easedProgress = 1 - (1 - progress) * (1 - progress);
            const currentRating = startRating + (endRating - startRating) * easedProgress;

            setAnimatedRating(currentRating);

            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };

        // フェーズ4（rate）になったらアニメーション開始
        const timer = setTimeout(() => {
            animationStartTimeRef.current = null;
            requestAnimationFrame(animate);
        }, 100);

        return () => clearTimeout(timer);
    }, [ratingResult, isRankedMatch, ANIMATION_DURATION]);

    // 勝利理由のメッセージを取得
    const getVictoryReasonMessage = () => {
        if (isSpectator) return victoryReason === 'surrender' ? '降参で決着' : victoryReason === 'disconnect' ? '切断で決着' : victoryReason === 'deckout' ? '山札切れで決着' : null;
        // 山札切れは勝っても負けても出す
        if (victoryReason === 'deckout') return isVictory ? '山札切れ: 対戦相手の山札が無くなりました。' : '山札切れ: 山札が無くなりました。';
        if (!isVictory) return null;
        switch (victoryReason) {
            case 'disconnect':
                return '対戦相手が切断されました。';
            case 'surrender':
                return '対戦相手が降参しました。';
            default:
                return null;
        }
    };
    const victoryReasonMessage = getVictoryReasonMessage();

    // アニメーションフェーズ管理
    const [animPhase, setAnimPhase] = React.useState<ResultAnimPhase>('bg-fade');
    const phaseIndex = ['bg-fade', 'image', 'result-text', 'stats', 'rate', 'buttons', 'complete'].indexOf(animPhase);

    // フェーズタイマー
    React.useEffect(() => {
        const timings: { [key in ResultAnimPhase]?: number } = {
            'bg-fade': 300,
            'image': 600,
            'result-text': 400,
            'stats': 400,
            'rate': 300,     // 将来のレート表示用
            'buttons': 0,    // 最後のフェーズ
        };

        if (animPhase === 'complete') return;

        const nextPhase: { [key in ResultAnimPhase]?: ResultAnimPhase } = {
            'bg-fade': 'image',
            'image': 'result-text',
            'result-text': 'stats',
            'stats': 'rate',
            'rate': 'buttons',
            'buttons': 'complete',
        };

        const timer = setTimeout(() => {
            const next = nextPhase[animPhase];
            if (next) {
                setAnimPhase(next);
            }
        }, timings[animPhase] || 0);

        return () => clearTimeout(timer);
    }, [animPhase]);

    // Get result image based on player class and victory status
    const getResultImage = () => {
        if (playerClass === 'SENKA') {
            return isVictory ? senkaWinImg : senkaLoseImg;
        } else if (playerClass === 'AJA') {
            return isVictory ? azyaWinImg : azyaLoseImg;
        } else if (playerClass === 'TSUBUMARU') {
            // つぶまる: 専用画像がないのでリーダー画像で代用
            return tsubumaruLeaderImg;
        } else if (playerClass === 'GENEI') {
            return isVictory ? geneiWinImg : geneiLoseImg;
        } else {
            // YORUKA
            return isVictory ? yorukaWinImg : yorukaLoseImg;
        }
    };
    const [timeLeft, setTimeLeft] = React.useState(30);
    const [showDeckPicker, setShowDeckPicker] = React.useState(false);
    // 次の対戦で使うクラス（初期値は現在のプレイヤークラス）。デッキはそのクラスの「使うデッキ」
    const [selectedRematchClass, setSelectedRematchClass] = React.useState<ClassType>(playerClass);

    const [deckVersion, setDeckVersion] = React.useState(0); // デッキを選ぶ・直すたびに増やして読み直す
    const rematchDeck = React.useMemo(() => activeDeckInfo(selectedRematchClass), [selectedRematchClass, deckVersion]);
    const rematchClassInfo = CLASS_INFO[selectedRematchClass];
    // デッキを選ぶ板の後ろのボタンを、キーボードでも押せないようにする（React 18 の型に inert が無いので属性で渡す）
    const behindPicker = (showDeckPicker ? { inert: '' } : {}) as React.HTMLAttributes<HTMLDivElement>;

    // デッキを選んでいる・直している間は、途中でホームへ戻されないように数えるのを止める
    // 観戦: 自動で抜けない（ホストが再戦すれば次の試合が始まる）
    const shouldStopCountdown = isSpectator || showDeckPicker || myRematchRequested || (isOnline && opponentRematchRequested);

    React.useEffect(() => {
        if (shouldStopCountdown) return;
        const timer = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timer);
                    onLeave();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [onLeave, shouldStopCountdown]);

    // 再マッチングボタンを押した時の処理
    const handleRematchStart = () => {
        // ランダムマッチ（オンライン＆非ルームマッチ）：onRematching
        // CPU戦・ルームマッチ：onRematch
        if (isOnline && !isRoomMatch && onRematching) {
            onRematching(selectedRematchClass);
        } else {
            onRematch(selectedRematchClass);
        }
    };

    // Get rematch button text based on state
    const getRematchButtonText = () => {
        // CPU戦・ルームマッチ: 再戦、ランダムマッチ: 再マッチング
        const rematchLabel = (!isOnline || isRoomMatch) ? '再戦' : '再マッチング';
        if (!isOnline) {
            return myRematchRequested ? '再戦中...' : rematchLabel;
        }
        if (myRematchRequested && opponentRematchRequested) {
            return '再戦開始...';
        }
        if (myRematchRequested) {
            return '相手を待機中...';
        }
        if (opponentRematchRequested) {
            return `相手が${rematchLabel}希望！`;
        }
        return rematchLabel;
    };

    const getRematchButtonStyle = () => {
        const base = {
            padding: `${Math.max(15 * scale, 6)}px ${Math.max(40 * scale, 14)}px`,
            fontSize: `${Math.max(1.5 * scale, 0.65)}rem`,
            fontWeight: 'bold' as const,
            border: 'none', borderRadius: Math.max(12 * scale, 4),
            cursor: myRematchRequested ? 'default' : 'pointer',
            transform: 'scale(1)', transition: 'transform 0.1s, background 0.2s'
        };

        if (opponentRematchRequested && !myRematchRequested) {
            // Opponent wants rematch - highlight the button
            return {
                ...base,
                background: 'linear-gradient(135deg, #f6e05e, #d69e2e)',
                color: 'black',
                boxShadow: '0 4px 15px rgba(246, 224, 94, 0.6)',
                animation: 'pulse 1s infinite'
            };
        }
        if (myRematchRequested) {
            return {
                ...base,
                background: 'linear-gradient(135deg, #718096, #4a5568)',
                color: 'white',
                boxShadow: 'none'
            };
        }
        return {
            ...base,
            background: 'linear-gradient(135deg, #48bb78, #38a169)',
            color: 'white',
            boxShadow: '0 4px 15px rgba(72, 187, 120, 0.4)'
        };
    };

    return (
        <div style={{
            position: 'absolute', inset: 0, zIndex: 5000,
            background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)',
            display: 'flex', flexDirection: 'row', alignItems: 'stretch',
            opacity: phaseIndex >= 0 ? 1 : 0,
            transition: 'opacity 0.3s ease-out'
        }} onClick={() => { /* background click */ }}>
            <style>{`
                @keyframes pulse {
                    0%, 100% { transform: scale(1); }
                    50% { transform: scale(1.05); }
                }
                @keyframes float {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-10px); }
                }
                @keyframes slideUpFadeIn {
                    0% { opacity: 0; transform: translateY(30px); }
                    100% { opacity: 1; transform: translateY(0); }
                }
                @keyframes imageFadeIn {
                    0% { opacity: 0; transform: scale(0.95); }
                    100% { opacity: 0.9; transform: scale(1); }
                }
            `}</style>

            {/* Left Column: Card Info / Future character images (せんか/あじゃ) */}
            <div {...behindPicker} style={{
                flex: isMobile ? 0.6 : 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: Math.max(40 * scale, 10),
                borderRight: '1px solid rgba(255,255,255,0.1)'
            }}>
                {selectedCardInfo ? (
                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: Math.max(16 * scale, 6),
                        maxWidth: Math.max(320 * scale, 120)
                    }}>
                        {/* Card image - no hover zoom */}
                        <div style={{
                            width: Math.max(200 * scale, 80),
                            height: Math.max(280 * scale, 112),
                            backgroundImage: `url(${getAssetUrl(resolveCardArt(selectedCardInfo.imageUrl || `/cards/${selectedCardInfo.id}.webp`))})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                            borderRadius: Math.max(12 * scale, 4),
                            boxShadow: '0 8px 30px rgba(0,0,0,0.6)'
                        }} />
                        {/* Card name */}
                        <div style={{
                            fontFamily: 'var(--font-tamanegi)',
                            fontSize: `${Math.max(1.6 * scale, 0.7)}rem`,
                            color: 'white',
                            textShadow: '0 2px 6px rgba(0,0,0,0.6)',
                            textAlign: 'center'
                        }}>
                            {selectedCardInfo.name}
                        </div>
                        {/* Card stats */}
                        <div style={{
                            display: 'flex',
                            gap: Math.max(20 * scale, 8),
                            fontSize: `${Math.max(1.2 * scale, 0.55)}rem`,
                            color: 'rgba(255,255,255,0.9)'
                        }}>
                            <span>コスト: {selectedCardInfo.cost}</span>
                            {selectedCardInfo.type === 'FOLLOWER' && (
                                <>
                                    <span>攻撃力: {selectedCardInfo.attack}</span>
                                    <span>体力: {selectedCardInfo.health}</span>
                                </>
                            )}
                        </div>
                        {/* Card description */}
                        <div style={{
                            fontSize: `${Math.max(1 * scale, 0.5)}rem`,
                            color: 'rgba(255,255,255,0.7)',
                            textAlign: 'center',
                            lineHeight: 1.5,
                            maxHeight: Math.max(120 * scale, 50),
                            overflow: 'auto'
                        }}>
                            {selectedCardInfo.description || 'テキストなし'}
                        </div>
                        {/* Close button */}
                        <button
                            onClick={() => onCardInfoClick(null)}
                            style={{
                                padding: `${Math.max(8 * scale, 4)}px ${Math.max(24 * scale, 10)}px`,
                                fontSize: `${Math.max(1 * scale, 0.5)}rem`,
                                background: 'transparent',
                                border: '1px solid rgba(255,255,255,0.3)',
                                color: 'white',
                                borderRadius: Math.max(8 * scale, 4),
                                cursor: 'pointer',
                                marginTop: Math.max(10 * scale, 4)
                            }}
                        >
                            閉じる
                        </button>
                    </div>
                ) : (
                    <div style={{
                        width: '100%',
                        height: '100%',
                        backgroundImage: `url(${getResultImage()})`,
                        backgroundSize: 'contain',
                        backgroundPosition: 'center',
                        backgroundRepeat: 'no-repeat',
                        opacity: phaseIndex >= 1 ? 0.9 : 0,
                        transform: phaseIndex >= 1 ? 'scale(1)' : 'scale(0.95)',
                        transition: 'opacity 0.6s ease-out, transform 0.6s ease-out',
                        position: 'relative',
                    }}>
                        {/* 勝った時のセリフ。声（GameScreen の outroCompleted）に合わせて出す */}
                        {isVictory && LEADER_LINES[playerClass] && (
                            <div style={{
                                position: 'absolute',
                                left: '50%',
                                bottom: '5%',
                                transform: `translate(-50%, ${phaseIndex >= 2 ? 0 : 16}px)`,
                                opacity: phaseIndex >= 2 ? 1 : 0,
                                transition: 'opacity 0.45s ease-out, transform 0.45s cubic-bezier(0.2, 0.8, 0.3, 1)',
                                padding: `${Math.max(12 * scale, 5)}px ${Math.max(46 * scale, 18)}px`,
                                fontFamily: 'var(--font-tamanegi)',
                                fontSize: `${Math.max(2.1 * scale, 0.95)}rem`,
                                letterSpacing: '0.06em',
                                whiteSpace: 'nowrap',
                                color: '#fff',
                                textShadow: '0 0 12px rgba(190, 120, 255, 0.95), 0 2px 4px rgba(0,0,0,0.9)',
                                background: 'linear-gradient(90deg, transparent, rgba(34, 12, 58, 0.92) 16%, rgba(58, 20, 92, 0.94) 50%, rgba(34, 12, 58, 0.92) 84%, transparent)',
                            }}>
                                {LEADER_LINES[playerClass]!.winText}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Right Column: Main Content + yoRuka */}
            <div {...behindPicker} style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: Math.max(40 * scale, 10),
                position: 'relative'
            }}>
                {/* Result Text with Tamanegi font - phase 2 (result-text) */}
                <div style={{
                    fontFamily: 'var(--font-tamanegi)',
                    fontSize: `${Math.max(5 * scale, 1.8)}rem`,
                    color: isVictory ? '#f6e05e' : '#a0aec0',
                    textShadow: isVictory
                        ? '0 0 15px rgba(246, 224, 94, 0.5), 4px 4px 8px rgba(0,0,0,0.6)'
                        : '0 0 10px rgba(160, 174, 192, 0.4), 4px 4px 8px rgba(0,0,0,0.6)',
                    marginBottom: Math.max(20 * scale, 8),
                    opacity: phaseIndex >= 2 ? 1 : 0,
                    transform: phaseIndex >= 2 ? 'translateY(0)' : 'translateY(30px)',
                    transition: 'opacity 0.4s ease-out, transform 0.4s ease-out',
                    animation: phaseIndex >= 2 ? 'float 3s ease-in-out infinite' : 'none',
                    ...(isSpectator ? { fontSize: `${Math.max(3.4 * scale, 1.5)}rem`, whiteSpace: 'nowrap' as const, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' } : {})
                }}>
                    {isSpectator ? `${spectatorWinnerName}の勝利` : (isVictory ? '勝利' : '敗北')}
                </div>

                {/* Victory reason message (disconnect/surrender) */}
                {victoryReasonMessage && (
                    <div style={{
                        fontSize: `${Math.max(1.1 * scale, 0.6)}rem`,
                        color: 'rgba(255, 255, 255, 0.8)',
                        marginTop: Math.max(-10 * scale, -4),
                        marginBottom: Math.max(20 * scale, 8),
                        opacity: phaseIndex >= 2 ? 1 : 0,
                        transform: phaseIndex >= 2 ? 'translateY(0)' : 'translateY(20px)',
                        transition: 'opacity 0.4s ease-out 0.2s, transform 0.4s ease-out 0.2s'
                    }}>
                        {victoryReasonMessage}
                    </div>
                )}

                {/* Battle Statistics - phase 3 (stats) */}
                <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    gap: Math.max(16 * scale, 6),
                    marginBottom: Math.max(30 * scale, 10),
                    padding: `${Math.max(16 * scale, 6)}px ${Math.max(24 * scale, 8)}px`,
                    background: 'rgba(0,0,0,0.3)',
                    borderRadius: Math.max(12 * scale, 4),
                    border: '1px solid rgba(255,255,255,0.1)',
                    opacity: phaseIndex >= 3 ? 1 : 0,
                    transform: phaseIndex >= 3 ? 'translateY(0)' : 'translateY(30px)',
                    transition: 'opacity 0.4s ease-out, transform 0.4s ease-out'
                }}>
                    <div style={{ textAlign: 'center', minWidth: Math.max(80 * scale, 35) }}>
                        <div style={{ fontSize: `${Math.max(1.8 * scale, 0.8)}rem`, fontWeight: 'bold', color: '#f6e05e' }}>
                            {battleStats.turnCount}
                        </div>
                        <div style={{ fontSize: `${Math.max(0.9 * scale, 0.45)}rem`, color: 'rgba(255,255,255,0.6)' }}>ターン</div>
                    </div>
                    {/* 与ダメージ等は片方の側から見た数なので、観戦では出さない */}
                    {!isSpectator && <>
                    <div style={{ textAlign: 'center', minWidth: Math.max(80 * scale, 35) }}>
                        <div style={{ fontSize: `${Math.max(1.8 * scale, 0.8)}rem`, fontWeight: 'bold', color: '#48bb78' }}>
                            {battleStats.damageDealtToOpponent}
                        </div>
                        <div style={{ fontSize: `${Math.max(0.9 * scale, 0.45)}rem`, color: 'rgba(255,255,255,0.6)' }}>与ダメージ</div>
                    </div>
                    <div style={{ textAlign: 'center', minWidth: Math.max(80 * scale, 35) }}>
                        <div style={{ fontSize: `${Math.max(1.8 * scale, 0.8)}rem`, fontWeight: 'bold', color: '#e53e3e' }}>
                            {battleStats.damageReceivedFromOpponent}
                        </div>
                        <div style={{ fontSize: `${Math.max(0.9 * scale, 0.45)}rem`, color: 'rgba(255,255,255,0.6)' }}>被ダメージ</div>
                    </div>
                    <div style={{ textAlign: 'center', minWidth: Math.max(80 * scale, 35) }}>
                        <div style={{ fontSize: `${Math.max(1.8 * scale, 0.8)}rem`, fontWeight: 'bold', color: '#63b3ed' }}>
                            {battleStats.followersDestroyed}
                        </div>
                        <div style={{ fontSize: `${Math.max(0.9 * scale, 0.45)}rem`, color: 'rgba(255,255,255,0.6)' }}>撃破数</div>
                    </div>
                    </>}
                </div>

                {/* コイン獲得表示（観戦以外・獲得数 > 0） */}
                {!isSpectator && coinReward > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: Math.max(6 * scale, 3), marginTop: Math.max(-16 * scale, -6), marginBottom: Math.max(20 * scale, 8) }}>
                        <div
                            className="v-result-coin"
                            style={{
                                fontSize: `${Math.max(1.15 * scale, 0.72)}rem`,
                                opacity: phaseIndex >= 3 ? 1 : 0,
                                transform: phaseIndex >= 3 ? 'translateY(0)' : 'translateY(16px)',
                                transition: 'opacity 0.4s ease-out 0.12s, transform 0.4s ease-out 0.12s',
                            }}
                        >
                            <img className="v-coin-img" src={getAssetUrl('/ui/tenfubu_coin.png')} alt="" aria-hidden="true" draggable={false} />
                            <span>+{coinReward} コイン獲得</span>
                        </div>
                        {coinSaveWarning && (
                            <span style={{ fontSize: `${Math.max(0.75 * scale, 0.5)}rem`, color: '#fc8181' }}>
                                ※通信・保存に失敗したためコインが反映されない場合があります
                            </span>
                        )}
                    </div>
                )}

                {/* Rate display - phase 4 (rate) - ランクマッチ用 */}
                {isRankedMatch && ratingResult && (() => {
                    const currentProgress = getRatingProgress(animatedRating);
                    const finalProgress = getRatingProgress(ratingResult.newRating);

                    return (
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: Math.max(12 * scale, 4),
                            marginTop: Math.max(16 * scale, 6),
                            opacity: phaseIndex >= 4 ? 1 : 0,
                            transform: phaseIndex >= 4 ? 'translateY(0)' : 'translateY(20px)',
                            transition: 'opacity 0.4s ease-out, transform 0.4s ease-out',
                            width: '90%',
                            maxWidth: Math.max(500 * scale, 180)
                        }}>
                            {/* レート変動表示 */}
                            <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: Math.max(12 * scale, 4),
                                background: 'rgba(0, 0, 0, 0.5)',
                                padding: `${Math.max(12 * scale, 4)}px ${Math.max(24 * scale, 8)}px`,
                                borderRadius: Math.max(12 * scale, 4),
                                border: `2px solid ${ratingResult.ratingChange >= 0 ? '#48bb78' : '#e53e3e'}`
                            }}>
                                <span style={{
                                    fontSize: `${Math.max(1.2 * scale, 0.6)}rem`,
                                    color: 'rgba(255,255,255,0.8)',
                                    fontFamily: 'var(--font-tamanegi)'
                                }}>
                                    レート
                                </span>
                                <span style={{
                                    fontSize: `${Math.max(2 * scale, 0.9)}rem`,
                                    fontWeight: 'bold',
                                    color: ratingResult.ratingChange >= 0 ? '#48bb78' : '#e53e3e',
                                    fontFamily: 'var(--font-tamanegi)'
                                }}>
                                    {ratingResult.ratingChange >= 0 ? '+' : ''}{ratingResult.ratingChange}
                                </span>
                            </div>

                            {/* ボーナス内訳（勝利時のみ） */}
                            {ratingResult.ratingChange > 0 && (ratingResult.bonusBreakdown.winStreakBonus > 0 || ratingResult.bonusBreakdown.rankDiffBonus > 0) && (
                                <div style={{
                                    display: 'flex',
                                    gap: Math.max(16 * scale, 6),
                                    fontSize: `${Math.max(0.85 * scale, 0.45)}rem`,
                                    color: 'rgba(255,255,255,0.6)',
                                    fontFamily: 'var(--font-tamanegi)'
                                }}>
                                    <span>基本: +{ratingResult.bonusBreakdown.base}</span>
                                    {ratingResult.bonusBreakdown.winStreakBonus > 0 && (
                                        <span style={{ color: '#f6e05e' }}>
                                            連勝: +{ratingResult.bonusBreakdown.winStreakBonus}（{ratingResult.newWinStreak}連勝中！）
                                        </span>
                                    )}
                                    {ratingResult.bonusBreakdown.rankDiffBonus > 0 && (
                                        <span style={{ color: '#63b3ed' }}>
                                            格上: +{ratingResult.bonusBreakdown.rankDiffBonus}
                                        </span>
                                    )}
                                </div>
                            )}

                            {/* ランク名とゲージ */}
                            <div style={{
                                width: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: Math.max(8 * scale, 3),
                                background: 'rgba(0, 0, 0, 0.5)',
                                padding: Math.max(16 * scale, 6),
                                borderRadius: Math.max(12 * scale, 4),
                                border: '2px solid rgba(255, 255, 255, 0.2)'
                            }}>
                                {/* ランク名 */}
                                <div style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center'
                                }}>
                                    <span style={{
                                        fontSize: `${Math.max(1.4 * scale, 0.65)}rem`,
                                        fontWeight: 'bold',
                                        color: getRankColor(currentProgress.rank),
                                        fontFamily: 'var(--font-tamanegi)',
                                        textShadow: `0 0 10px ${getRankColor(currentProgress.rank)}80`
                                    }}>
                                        {RANK_DISPLAY_NAMES[currentProgress.rank]}
                                    </span>
                                    <span style={{
                                        fontSize: `${Math.max(1 * scale, 0.5)}rem`,
                                        color: 'rgba(255,255,255,0.8)',
                                        fontFamily: 'var(--font-tamanegi)'
                                    }}>
                                        {currentProgress.isMaster
                                            ? Math.floor(animatedRating)
                                            : `${Math.floor(animatedRating)} / ${currentProgress.rankMax}`}
                                    </span>
                                </div>

                                {/* ゲージ本体 */}
                                <div style={{
                                    width: '100%',
                                    height: Math.max(24 * scale, 10),
                                    background: 'rgba(0, 0, 0, 0.7)',
                                    borderRadius: Math.max(12 * scale, 5),
                                    overflow: 'hidden',
                                    border: '2px solid rgba(255, 255, 255, 0.3)',
                                    position: 'relative'
                                }}>
                                    {/* ゲージバー */}
                                    <div style={{
                                        width: `${currentProgress.progress * 100}%`,
                                        height: '100%',
                                        background: `linear-gradient(90deg, ${getRankColor(currentProgress.rank)}cc, ${getRankColor(currentProgress.rank)})`,
                                        borderRadius: Math.max(10 * scale, 4),
                                        transition: 'width 0.05s linear',
                                        boxShadow: `0 0 10px ${getRankColor(currentProgress.rank)}80`
                                    }} />

                                    {/* 進捗テキスト */}
                                    <div style={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        bottom: 0,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: `${Math.max(0.75 * scale, 0.4)}rem`,
                                        fontWeight: 'bold',
                                        color: 'white',
                                        textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                                        fontFamily: 'var(--font-tamanegi)'
                                    }}>
                                        {currentProgress.isMaster
                                            ? Math.floor(currentProgress.ratingInRank)
                                            : `${Math.floor(currentProgress.ratingInRank)} / ${currentProgress.rankMax}`}
                                    </div>
                                </div>
                            </div>

                            {/* ランク昇格/降格メッセージ */}
                            {ratingResult.isRankUp && animatedRating >= ratingResult.newRating - 10 && (
                                <div style={{
                                    fontSize: `${Math.max(1.4 * scale, 0.65)}rem`,
                                    fontWeight: 'bold',
                                    color: '#f6e05e',
                                    textShadow: '0 0 20px rgba(246, 224, 94, 0.8)',
                                    fontFamily: 'var(--font-tamanegi)',
                                    animation: 'pulse 1s ease-in-out infinite'
                                }}>
                                    {RANK_DISPLAY_NAMES[finalProgress.rank]}に昇格！
                                </div>
                            )}
                            {ratingResult.isRankDown && (
                                <div style={{
                                    fontSize: `${Math.max(1.2 * scale, 0.55)}rem`,
                                    color: '#e53e3e',
                                    fontFamily: 'var(--font-tamanegi)'
                                }}>
                                    {RANK_DISPLAY_NAMES[finalProgress.rank]}に降格
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* yoRuka message - 隠し要素のため非表示 */}

                {/* 再マッチング用UI: 使うデッキ + デッキを変えるボタン + 再マッチング/ホームへ戻る（観戦では出さない） */}
                {!isSpectator && <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: Math.max(16 * scale, 6),
                    opacity: phaseIndex >= 5 ? 1 : 0,
                    transform: phaseIndex >= 5 ? 'translateY(0)' : 'translateY(30px)',
                    transition: 'opacity 0.4s ease-out, transform 0.4s ease-out'
                }}>
                    {/* 使うデッキ + デッキを変えるボタン */}
                    {!myRematchRequested && !isTournament && !isWaitingMatch && (
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: Math.max(14 * scale, 6),
                            background: 'rgba(0, 0, 0, 0.5)',
                            padding: `${Math.max(10 * scale, 4)}px ${Math.max(16 * scale, 6)}px`,
                            borderRadius: Math.max(10 * scale, 4),
                            border: '1px solid rgba(255, 255, 255, 0.2)',
                            maxWidth: '100%'
                        }}>
                            <div style={{
                                width: Math.max(56 * scale, 28),
                                height: Math.max(56 * scale, 28),
                                flex: 'none',
                                borderRadius: '50%',
                                border: `2px solid ${rematchClassInfo.color}`,
                                background: `url(${rematchClassInfo.leader}) ${selectedRematchClass === 'AJA' ? 'center top' : 'center'}/cover`
                            }} />
                            <div style={{ minWidth: 0, fontFamily: 'var(--font-tamanegi)', textAlign: 'left' }}>
                                <div style={{
                                    fontSize: `${Math.max(0.9 * scale, 0.5)}rem`,
                                    color: `color-mix(in srgb, ${rematchClassInfo.color} 55%, #fff)`
                                }}>
                                    {rematchClassInfo.name}
                                </div>
                                <div style={{
                                    fontSize: `${Math.max(1.3 * scale, 0.65)}rem`,
                                    color: 'white',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis'
                                }}>
                                    {rematchDeck.name}
                                </div>
                            </div>
                            <button
                                onClick={() => setShowDeckPicker(true)}
                                style={{
                                    flex: 'none',
                                    padding: `${Math.max(8 * scale, 5)}px ${Math.max(14 * scale, 8)}px`,
                                    fontSize: `${Math.max(0.9 * scale, 0.6)}rem`,
                                    fontWeight: 'bold',
                                    background: 'rgba(168, 85, 247, 0.3)',
                                    border: '1px solid rgba(168, 85, 247, 0.6)',
                                    color: '#d8b4fe',
                                    borderRadius: Math.max(6 * scale, 3),
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease'
                                }}
                                onMouseEnter={e => {
                                    e.currentTarget.style.background = 'rgba(168, 85, 247, 0.5)';
                                    e.currentTarget.style.borderColor = 'rgba(168, 85, 247, 0.8)';
                                }}
                                onMouseLeave={e => {
                                    e.currentTarget.style.background = 'rgba(168, 85, 247, 0.3)';
                                    e.currentTarget.style.borderColor = 'rgba(168, 85, 247, 0.6)';
                                }}
                            >
                                デッキを変える
                            </button>
                        </div>
                    )}

                    {/* 再マッチング / ホームへ戻るボタン */}
                    <div style={{
                        display: 'flex',
                        gap: Math.max(20 * scale, 8)
                    }}>
                        {canRematch && !isTournament && <button
                            onClick={handleRematchStart}
                            disabled={myRematchRequested}
                            style={getRematchButtonStyle()}
                            onMouseDown={e => { if (!myRematchRequested) e.currentTarget.style.transform = 'scale(0.95)'; }}
                            onMouseUp={e => e.currentTarget.style.transform = 'scale(1)'}
                        >
                            {getRematchButtonText()}
                        </button>}
                        <button
                            onClick={onLeave}
                            style={{
                                padding: `${Math.max(15 * scale, 6)}px ${Math.max(40 * scale, 14)}px`,
                                fontSize: `${Math.max(1.5 * scale, 0.65)}rem`,
                                fontWeight: 'bold',
                                background: 'transparent',
                                border: '2px solid rgba(255,255,255,0.3)',
                                color: 'white',
                                borderRadius: Math.max(12 * scale, 4),
                                cursor: 'pointer'
                            }}
                        >
                            {isTournament ? 'トーナメント表へ' : isWaitingMatch ? '待機の画面へ' : 'ホームへ戻る'} {!shouldStopCountdown && `(${timeLeft})`}
                        </button>
                    </div>
                </div>}

                {/* yoRuka Image - 隠し要素のため非表示 */}
            </div>

            {showDeckPicker && (
                <ResultDeckPicker
                    activeClass={selectedRematchClass}
                    onPicked={cls => { setSelectedRematchClass(cls); setDeckVersion(value => value + 1); }}
                    onDecksChanged={() => setDeckVersion(value => value + 1)}
                    onClose={() => setShowDeckPicker(false)}
                />
            )}
        </div>
    );
};

// --- Custom Hook for Visual Board ---
// NOTE: Deep copy passiveAbilities to ensure React detects changes correctly
// This fixes the issue where effects (AURA, BARRIER) don't display during rapid updates
// isProcessingEffectRef: 効果処理中は死んだカードの削除を遅延して位置ずれを防ぐ
// holdsRef: 攻撃の演出の間だけ、そのカードの見た目の更新を当たりの時刻まで止める（エンジンの状態は止めない）
type FxHolds = Map<string, { /** 数値の更新を止める時刻 */ stats: number; /** 破壊を見せ始める時刻 */ death: number }>;
/** 壊れた時のラストワードで、自分と同じカードを場に出すか（yoRuka） */
const returnsAsSelf = (card: any): boolean => !!card?.triggers?.some((t: any) =>
    t.trigger === 'LAST_WORD' && t.effects.some((e: any) => e.type === 'SUMMON_CARD' && e.targetCardId === defIdOf(card)));
/**
 * 場の見た目の並び（左から何番目か）。ラストワードで戻ってきたカードは、倒れたカードと同じ place を引き継いで同じ場所に出る
 * （2 枚並んで見えたり、端まで滑ったりしない）。配列の順番はエンジンの場の順番のままにする
 */
const boardSlots = (board: any[], /** 登場の演出中のカード。場に出る前から 1 枚ぶん空けておく */ entering?: string): { slots: number[]; count: number } => {
    const places = [...new Set(board.map(c => c.place as number))].sort((a, b) => a - b);
    const extra = entering && !board.some(c => c.instanceId === entering) ? 1 : 0;
    return { slots: board.map(c => places.indexOf(c.place)), count: places.length + extra };
};
const useVisualBoard = (realBoard: (CardModel | any | null)[], isProcessingEffectRef?: React.RefObject<boolean>, holdsRef?: React.RefObject<FxHolds>) => {
    const [visualBoard, setVisualBoard] = React.useState<(any & { isDying?: boolean })[]>([]);
    // Track dying cards that need cleanup after effects complete
    const pendingCleanupRef = React.useRef(false);
    // 止めていた更新を、止めが解ける時刻にもう一度写す
    const [holdTick, setHoldTick] = React.useState(0);

    // Track previous real board to detect removals
    React.useEffect(() => {
        const now = performance.now();
        const holds = holdsRef?.current;
        setVisualBoard(prev => {
            const next: (any & { isDying?: boolean })[] = [];
            const realMap = new Map((realBoard || []).filter(c => c).map(c => [(c as any).instanceId, c]));
            const transformed = new Map((realBoard || []).filter(c => (c as any)?.transformedFrom).map(c => [(c as any).transformedFrom.id, c as any]));

            // 1. Process existing visual cards (Keep order, update stats, mark dying)
            prev.forEach(v => {
                if (!v) return;
                // 変化したカードは、元のカードの場所でそのまま入れ替わる（壊れた見た目・右端への登場にしない）
                const changed = transformed.get((v as any).instanceId);
                if (changed && realMap.has(changed.instanceId)) {
                    realMap.delete(changed.instanceId);
                    next.push({ ...changed, place: v.place, passiveAbilities: [...(changed.passiveAbilities ?? [])], isDying: false });
                    return;
                }
                const real = realMap.get((v as any).instanceId);
                const hold = holds?.get((v as any).instanceId);
                if (real) {
                    realMap.delete((v as any).instanceId);
                    if (hold && hold.stats > now && !v.isDying) {
                        next.push(v); // 当たりの瞬間まで前の数値のまま
                        return;
                    }
                    // Deep copy passiveAbilities and explicitly copy hasBarrier to ensure React detects changes
                    next.push({
                        ...real,
                        place: v.place,
                        revivedFrom: v.revivedFrom,
                        passiveAbilities: real.passiveAbilities ? [...real.passiveAbilities] : [],
                        hasBarrier: real.hasBarrier ?? (real.passiveAbilities?.includes('BARRIER') ?? false),
                        isDying: false
                    });
                } else if (hold && hold.death > now && !v.isDying) {
                    next.push(v); // 攻撃のやり取りが終わるまで場に残す
                } else {
                    // Removed from real board -> Mark Dying
                    // Preserve killedByBane flag for BANE death effect
                    next.push({ ...v, isDying: true, killedByBane: (v as any).killedByBane });
                }
            });

            // 2. Add new cards (Appended)
            const claimed = new Set(next.map(c => c.revivedFrom));
            realMap.forEach(real => {
                const from = returnsAsSelf(real)
                    ? next.find(c => c.isDying && !claimed.has(c.instanceId) && defIdOf(c) === defIdOf(real as any))
                    : undefined;
                if (from) claimed.add(from.instanceId);
                // Deep copy passiveAbilities and explicitly copy hasBarrier for new cards too
                next.push({
                    ...real,
                    place: from ? from.place : 1 + Math.max(-1, ...next.map(c => c.place)),
                    revivedFrom: from?.instanceId,
                    passiveAbilities: real.passiveAbilities ? [...real.passiveAbilities] : [],
                    hasBarrier: real.hasBarrier ?? (real.passiveAbilities?.includes('BARRIER') ?? false),
                    isDying: false
                });
            });

            return next;
        });

        let wake = Infinity;
        holds?.forEach(hold => {
            for (const until of [hold.stats, hold.death]) if (until > now && until < wake) wake = until;
        });
        if (wake === Infinity) return;
        const timer = setTimeout(() => setHoldTick(tick => tick + 1), wake - now + 1);
        return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [realBoard, holdTick]);

    // Cleanup timer - 効果処理中は死んだカードの削除を遅延
    React.useEffect(() => {
        const hasDying = visualBoard.some(c => c.isDying);
        if (hasDying) {
            // 効果処理中の場合はクリーンアップを遅延
            if (isProcessingEffectRef?.current) {
                pendingCleanupRef.current = true;
                return;
            }

            const timer = setTimeout(() => {
                setVisualBoard(prev => prev.filter(c => !c.isDying));
            }, 700); // 0.7s delay (shortened from 1.2s)
            return () => clearTimeout(timer);
        }
    }, [visualBoard, isProcessingEffectRef]);

    // 効果処理が完了したら遅延していたクリーンアップを実行
    React.useEffect(() => {
        const checkAndCleanup = () => {
            if (!isProcessingEffectRef?.current && pendingCleanupRef.current) {
                pendingCleanupRef.current = false;
                // 効果処理完了後、少し待ってからクリーンアップ
                const timer = setTimeout(() => {
                    setVisualBoard(prev => prev.filter(c => !c.isDying));
                }, 300);
                return () => clearTimeout(timer);
            }
        };

        // 定期的にチェック（効果処理完了を検知）
        const interval = setInterval(checkAndCleanup, 100);
        return () => clearInterval(interval);
    }, [isProcessingEffectRef]);

    return visualBoard;
};

type SpectateGameProps = { gameMode: 'SPECTATE'; targetRoomId: string; onLeave: () => void; backLabel?: string };

type PlayGameProps = Omit<GameScreenProps, 'gameMode' | 'spectate'> & { gameMode: Exclude<GameScreenProps['gameMode'], 'SPECTATE'> };

export function GameScreen(props: PlayGameProps | SpectateGameProps) {
    if (props.gameMode === 'SPECTATE') {
        // 観戦は対戦画面そのもの（読み取りだけの観戦モード）。視点・試合が替わると SpectatorScreen が作り直す
        const { onLeave } = props;
        return <SpectatorScreen roomId={props.targetRoomId} onLeave={onLeave} getLeaderImg={getLeaderImg} backLabel={props.backLabel}
            renderGame={spectate => (
                <PlayableGameScreen gameMode="SPECTATE" spectate={spectate} playerClass={spectate.feed.state?.players[spectate.viewpoint].class ?? 'SENKA'}
                    opponentType="ONLINE" playerName="" onLeave={onLeave} timerEnabled={false} />
            )} />;
    }
    return <PlayableGameScreen {...props} />;
}

const subscribeWithoutSpectators = () => () => {};
const getZeroSpectators = () => 0;

const PlayableGameScreen: React.FC<GameScreenProps> = ({ playerClass, opponentType, gameMode, targetRoomId, onLeave, onRematching, networkAdapter, networkConnected, opponentClass: propOpponentClass, aiDifficulty = 'NORMAL', playerName, timerEnabled = true, playerId: authPlayerId, opponentPlayerId: _authOpponentPlayerId, opponentRating: propOpponentRating, opponentName: propOpponentName, spectate, tournament, waitingChip }) => {
    // 観戦モード: 見るだけ。入力は三重に止める（dispatch は SYNC_STATE だけ通す・adapter を持たない・入力の幕）
    const isSpectator = gameMode === 'SPECTATE';
    // For online play, use the adapter passed from LobbyScreen
    // Only use useGameNetwork hook for CPU mode (where it returns nothing)
    // If networkAdapter is provided (HOST/JOIN from LobbyScreen), skip creating a new one
    const shouldUseHook = gameMode === 'CPU' || !networkAdapter;
    // 観戦は CPU と同じ扱いでフックに通信を作らせない
    const hookResult = useGameNetwork(shouldUseHook ? (gameMode === 'CPU' || gameMode === 'SPECTATE' ? 'CPU' : gameMode) : 'CPU', shouldUseHook ? targetRoomId : undefined);
    const adapter = isSpectator ? null : (networkAdapter || hookResult.adapter);
    const connected = networkConnected !== undefined ? networkConnected : hookResult.connected;
    const roomAdapter = adapter instanceof P2PAdapter ? adapter : null;
    const spectatorHub = gameMode === 'HOST' ? roomAdapter?.spectatorHub : undefined;
    const spectatorCount = useSyncExternalStore(
        roomAdapter?.subscribeSpectatorCount ?? subscribeWithoutSpectators,
        roomAdapter?.getSpectatorCount ?? getZeroSpectators
    );
    const hostSurrenderedRef = useRef(false);

    // 4K/Multi-resolution scaling - now returns uniform scale
    const scaleInfo = useScaleFactor();
    const { scale, toGameX, toGameY } = scaleInfo;
    const leaderScale = scale * layout.leader / 240; // 体力・進化の飾りは、リーダーの円に合わせて寄せる
    // 進化の玉の、指でつかめる範囲（玉の中心から左右へ。上は味方のカードの手前まで、下は手札の後ろまで）
    // onClick は空でも要る: 無いと Chrome が「押せない部品」と見なし、近くのカードや紋章へタッチを寄せてしまう
    const noTap = () => { /* つかむのは onTouchStart */ };
    const orbGrab = (left: number, right: number): React.CSSProperties => ({
        position: 'absolute', left: `calc(50% - ${left * scale}px)`, top: `calc(50% - ${36 * scale}px)`,
        width: (left + right) * scale, height: 86 * scale, borderRadius: 16 * scale,
    });
    const oppLeaderScale = scale * layout.oppLeader / 240;
    const [showLog, setShowLog] = useState(false); // スマホ: 記録はボタンで開く

    // パフォーマンスモード（4K等の高解像度時は軽量モード）
    const { isLightMode } = usePerformanceMode();

    // Mobile detection for responsive UI
    const [isMobile, setIsMobile] = useState(false);
    useEffect(() => {
        const checkMobile = () => {
            setIsMobile('ontouchstart' in window || navigator.maxTouchPoints > 0);
        };
        checkMobile();
    }, []);

    // ランクマッチ: 対戦開始時刻を記録（同一相手との連続マッチング防止用）
    useEffect(() => {
        if (gameMode === 'RANKED_MATCH' && _authOpponentPlayerId) {
            const matchStartKey = `rankedMatchStart_${_authOpponentPlayerId}`;
            localStorage.setItem(matchStartKey, Date.now().toString());
            console.log(`[GameScreen] Saved match start time for opponent: ${_authOpponentPlayerId}`);
        }
    }, [gameMode, _authOpponentPlayerId]);

    // Helper to convert screen coordinates to game container coordinates
    // Since we now use independent X/Y scaling that fills the entire screen,
    // screen coords can be directly converted using the scale factors
    const screenToGameCoords = useCallback((screenX: number, screenY: number): { x: number, y: number } => {
        return { x: toGameX(screenX), y: toGameY(screenY) };
    }, [toGameX, toGameY]);

    const [selectedHandIndex, setSelectedHandIndex] = useState<number | null>(null); // New: Click selection for hand

    // Ref to store scaleInfo for use in event listeners
    const scaleInfoRef = React.useRef(scaleInfo);
    useEffect(() => {
        scaleInfoRef.current = scaleInfo;
    }, [scaleInfo]);

    // === ONLINE PLAY: Player ID assignment ===
    // HOST is always p1 (goes first in standard rules)
    // JOIN is always p2
    // For CASUAL_MATCH/RANKED_MATCH, use adapter.isHost to determine player role
    // IMPORTANT: adapter?.isHost must be explicitly checked for boolean true
    // If adapter is undefined or adapter.isHost is undefined, default to false (JOIN side)
    const isHost = gameMode === 'CPU' || gameMode === 'HOST' ||
                   ((gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH') && adapter?.isHost === true);
    // 観戦: 下に見せる側（視点）。既定はホスト（p1）
    const currentPlayerId = spectate ? spectate.viewpoint : (isHost ? 'p1' : 'p2');
    const opponentPlayerId = currentPlayerId === 'p1' ? 'p2' : 'p1';

    // DEBUG: Log initial state for intro sync troubleshooting
    console.log('[GameScreen INIT]', {
        gameMode,
        'adapter exists': !!adapter,
        'adapter?.isHost': adapter?.isHost,
        'adapter?.isHost === true': adapter?.isHost === true,
        isHost,
        currentPlayerId,
        connected,
        'networkAdapter provided': !!networkAdapter,
        networkConnected
    });

    // CPU対戦時は相手クラスを決定（ランダム時は全5クラスから等確率・同クラス対戦可。レンダリング毎の再抽選を防ぐためメモ化）
    const opponentClass: ClassType = React.useMemo(() => {
        if (propOpponentClass) return propOpponentClass;
        const allClasses: ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
        return allClasses[Math.floor(Math.random() * allClasses.length)];
    }, [propOpponentClass]);

    // Game state initialization
    // HOST initializes the game, JOIN waits for INIT_GAME message
    // For CASUAL_MATCH/RANKED_MATCH, non-host also waits for INIT_GAME
    const isJoinSide = gameMode === 'JOIN' ||
                       ((gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH') && !isHost);
    // ホストの最初の対戦の乱数と先攻（ゲストのデッキが HANDSHAKE で届いたら、同じ値で組み直す）
    const openerRef = useRef<{ seed: number; p1First: boolean }>();
    if (!openerRef.current) openerRef.current = { seed: 1 + Math.floor(Math.random() * 999999), p1First: Math.random() > 0.5 };
    const [gameState, reducerDispatch] = useReducer(battleReducer, null, () => {
        // 観戦: ホストの写しを組み直した状態から始める（SpectatorScreen は写しが来てから作る）
        if (spectate?.feed.state) return spectate.feed.state;
        // Use propOpponentName if available (from MatchmakingScreen), otherwise use default
        const opponentDefaultName = propOpponentName || (gameMode === 'CPU' ? 'CPU' : '対戦相手');
        console.log('[GameScreen] Initializing game with opponentName:', opponentDefaultName, 'propOpponentName:', propOpponentName);
        if (isJoinSide) {
            // JOIN side: Create empty placeholder state, will be replaced by SYNC_STATE
            return initializeGame(opponentDefaultName, opponentClass, playerName, playerClass);
        }
        // HOST or CPU: Initialize normally (HOST is p1)
        // 自分は使うデッキ、CPU は専用固定デッキ、まだデッキの届かないオンライン相手は既定のデッキ
        const opener = openerRef.current!;
        return initializeGame(playerName, playerClass, opponentDefaultName, opponentClass, opener.seed, opener.p1First, {
            p1: getActiveDeck(playerClass),
            p2: opponentType === 'CPU' ? getCpuDeck(opponentClass) : undefined,
        });
    });
    // 観戦者は写しの反映（SYNC_STATE）だけ。それ以外は捨てて記録する（対戦する側は reducer の dispatch そのまま）
    const dispatch = React.useMemo<typeof reducerDispatch>(() => !isSpectator ? reducerDispatch : action => {
        if (action.type === 'SYNC_STATE') reducerDispatch(action);
        else console.warn('[Spectate] Blocked dispatch:', action.type);
    }, [isSpectator, reducerDispatch]);
    // 観戦: 今の盤面の写しの番号とログの通し番号（写しの反映と同じ描画で変わる）
    const [spectatorSync, setSpectatorSync] = React.useState<SpectateSync>(() => spectate?.feed.sync ?? { seq: 0, logTotal: 0 });
    const sentActionSequence = useRef(0);
    // Guest: the request sent to the host whose numbered echo has not come back yet.
    const awaitingEchoRef = useRef<{ request: number; since: number; playInstanceId?: string }>();
    // Random start so a remounted screen does not reuse request IDs the host has already handled.
    const echoRequestRef = useRef(Math.floor(Math.random() * 1_000_000) * 1000);
    const [echoPending, setEchoPending] = useState<{ request: number; cardId?: string }>();
    // Guest: confirmed moves (sent after their animation) waiting behind the request in flight, in order.
    const guestQueueRef = useRef<QueuedBattleAction[]>([]);
    const [guestQueue, setGuestQueueState] = useState<QueuedBattleAction[]>([]);
    const setGuestQueue = useCallback((queue: QueuedBattleAction[]) => {
        guestQueueRef.current = queue;
        setGuestQueueState(queue);
    }, []);
    const clearGuestQueue = useCallback(() => {
        if (!guestQueueRef.current.length) return;
        // A queued play never reached the board, so the card may be used again.
        if (guestQueueRef.current.some(entry => entry.action.type === 'PLAY_CARD' &&
            entry.action.payload.instanceId === lastPlayedInstanceIdRef.current)) {
            lastPlayedInstanceIdRef.current = null;
        }
        setGuestQueue([]);
    }, [setGuestQueue]);
    // Host: request IDs already applied (a repeated one only gets its reply again).
    const handledRequestsRef = useRef<number[]>([]);
    const clearAwaitingEcho = useCallback(() => {
        awaitingEchoRef.current = undefined;
        setEchoPending(undefined);
    }, []);
    const isAwaitingEcho = useCallback(() => {
        const waiting = awaitingEchoRef.current;
        if (waiting && Date.now() - waiting.since > 8000) {
            console.warn('[GameScreen] No reply from host for request', waiting.request);
            if (waiting.playInstanceId && lastPlayedInstanceIdRef.current === waiting.playInstanceId) {
                lastPlayedInstanceIdRef.current = null;
            }
            clearAwaitingEcho();
        }
        return !!awaitingEchoRef.current;
    }, [clearAwaitingEcho]);
    const sendGuestRequest = useCallback((action: BattleAction) => {
        if (!adapter) return;
        awaitingEchoRef.current = {
            request: ++echoRequestRef.current,
            since: Date.now(),
            playInstanceId: action.type === 'PLAY_CARD' ? action.payload.instanceId : undefined,
        };
        setEchoPending({ request: awaitingEchoRef.current.request, cardId: awaitingEchoRef.current.playInstanceId });
        adapter.send({ type: 'ACTION', payload: action, request: awaitingEchoRef.current.request });
    }, [adapter]);
    const sendBattleAction = useCallback((action: BattleAction, remote = false, request?: number) => {
        if (isSpectator) return;
        if (gameMode === 'CPU') {
            dispatch(action);
        } else if (adapter?.isConnected()) {
            if (isHost) {
                // Sent after render (see netOutbox) so the message carries the effect count the reducer saw.
                dispatch({ type: 'BATTLE_ACTION', action, sequence: ++sentActionSequence.current, remote, outbox: true, request });
                return;
            }
            if (action.type === 'CONCEDE') {
                // Conceding ends the match: no request ID (it is not a reply to wait for) and no queued moves after it.
                clearGuestQueue();
                adapter.send({ type: 'ACTION', payload: action });
                return;
            }
            if (isAwaitingEcho() || guestQueueRef.current.length) {
                // Keep the move (its animation already played) and send it after the replies in front of it.
                setGuestQueue([...guestQueueRef.current, queueBattleAction(gameStateRef.current, action)]);
                return;
            }
            sendGuestRequest(action);
        } else if (action.type === 'CONCEDE') {
            // The link is dying: still end the match locally.
            dispatch(isHost ? { type: 'BATTLE_ACTION', action, sequence: ++sentActionSequence.current, remote } : action);
        }
    }, [isSpectator, gameMode, adapter, isHost, isAwaitingEcho, clearGuestQueue, setGuestQueue, sendGuestRequest]);
    useEffect(() => {
        // Release a request whose reply never came even when nobody presses anything.
        if (!echoPending) return;
        const timer = setTimeout(isAwaitingEcho, 8100);
        return () => clearTimeout(timer);
    }, [echoPending, isAwaitingEcho]);
    useEffect(() => {
        // Guest: the reply came (state already updated), so send the next queued move against the current state.
        if (echoPending || !guestQueue.length || isAwaitingEcho()) return;
        const [next, ...rest] = guestQueueRef.current;
        setGuestQueue(rest);
        if (!adapter?.isConnected()) return;
        const action = refreshQueuedAction(gameStateRef.current, next);
        if (action) {
            sendGuestRequest(action);
            return;
        }
        console.warn('[GameScreen] Queued move no longer applies, dropped', next.action.type);
        if (next.action.type === 'PLAY_CARD' && lastPlayedInstanceIdRef.current === next.action.payload.instanceId) {
            lastPlayedInstanceIdRef.current = null;
        }
    }, [echoPending, guestQueue, gameState, adapter, isAwaitingEcho, setGuestQueue, sendGuestRequest]);

    // Track if game has been synced (for JOIN side)
    const [gameSynced, setGameSynced] = useState(!isJoinSide);

    // Battle intro and coin toss animation states - declared early for use in INIT_GAME effect
    const isCasualOrRanked = gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH';
    const isOnlineMode = gameMode === 'HOST' || gameMode === 'JOIN' || isCasualOrRanked;
    // All online modes: wait for sync before showing BattleIntro
    // 観戦: 対戦が始まってから作られるので、イントロ・コイントスは済んだ状態から
    const [showBattleIntro, setShowBattleIntro] = React.useState(
        isOnlineMode || isSpectator ? false : true // Online: wait for sync, CPU: show immediately
    );
    const [boardFadeIn, setBoardFadeIn] = React.useState(false); // 盤面フェードイン制御（BattleIntro終了前に開始）
    const [leaderUiFadeIn, setLeaderUiFadeIn] = React.useState(isSpectator); // リーダーUIのフェードイン制御
    const [showDuelStart, setShowDuelStart] = React.useState(false); // 「決闘 開始！」表示
    const [timerStarted, setTimerStarted] = React.useState(isSpectator); // タイマー開始フラグ
    const [showBattleOutro, setShowBattleOutro] = React.useState(false); // Show battle outro on game end

    // Online modes: Sync state for coordinated BattleIntro start
    const [waitingForIntroSync, setWaitingForIntroSync] = React.useState(isOnlineMode);
    const [opponentReadyForIntro, setOpponentReadyForIntro] = React.useState(false);
    const opponentReadyForIntroRef = React.useRef(false);
    const introSyncSentRef = React.useRef(false); // Prevent multiple READY_FOR_INTRO sends (ref for closure access)

    // DEBUG: Log sync state for troubleshooting
    console.log('[GameScreen SYNC STATE]', {
        isCasualOrRanked,
        isJoinSide,
        gameSynced,
        waitingForIntroSync,
        opponentReadyForIntro,
        showBattleIntro,
        'introSyncSentRef.current': introSyncSentRef.current
    });
    const [outroCompleted, setOutroCompleted] = React.useState(false); // Track if outro animation has completed
    const [outroPhase, setOutroPhase] = React.useState<OutroPhase | null>(null); // Current outro animation phase
    const [outroShakeIntensity, setOutroShakeIntensity] = React.useState(0); // 爆散時の画面振動強度（0〜1）
    const [outroShakeOffset, setOutroShakeOffset] = React.useState({ x: 0, y: 0 }); // 爆散時の画面振動オフセット
    const [coinTossPhase, setCoinTossPhase] = React.useState<'IDLE' | 'TOSSING' | 'RESULT' | 'DONE'>(isSpectator ? 'DONE' : 'IDLE');
    const [coinTossResult, setCoinTossResult] = React.useState<'FIRST' | 'SECOND' | null>(null);
    // コイントス結果（先攻/後攻）を保持
    // CASUAL_MATCH/RANKED_MATCHでは、HOSTが決定してJOINに送信
    // HOST側：ランダムに決定
    // JOIN側：INIT_GAMEを受信するまで仮の値（false）
    const isFirstPlayer = gameState.firstPlayerId === currentPlayerId;

    // DEBUG: Log isFirstPlayer when BattleIntro is shown
    useEffect(() => {
        if (showBattleIntro && (gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH')) {
            console.log('[GameScreen DEBUG] BattleIntro shown with isFirstPlayer:', isFirstPlayer, 'currentPlayerId:', currentPlayerId, 'adapter?.isHost:', adapter?.isHost);
        }
    }, [showBattleIntro, gameMode, isFirstPlayer, currentPlayerId, adapter]);

    // Rematch states for online play
    const [myRematchRequested, setMyRematchRequested] = React.useState(false);
    const [opponentRematchRequested, setOpponentRematchRequested] = React.useState(false);
    const [opponentDisconnected, setOpponentDisconnected] = useState(false);
    const rematchDeckRef = useRef<ClassType | null>(null);
    const opponentRematchRef = useRef(false);
    const opponentRematchClassRef = useRef<ClassType>();
    const opponentRematchFrameRef = useRef<LeaderFrameId>();
    const myRematchFrameRef = useRef<LeaderFrameId>();
    const opponentRematchLookRef = useRef<MatchLook>();
    const [myCosmetics, setMyCosmetics] = React.useState<LeaderCosmeticsData>(() => loadLocalCosmetics(authPlayerId));
    const [lockedMatchFrame, setLockedMatchFrame] = React.useState<LeaderFrameId>(() => getEquippedFrame(loadLocalCosmetics(authPlayerId), playerClass));
    const lockedMatchFrameRef = useRef<LeaderFrameId>(lockedMatchFrame);
    const [opponentLeaderFrame, setOpponentLeaderFrame] = React.useState<LeaderFrameId>('n');
    // バナー・アイコン・スリーブも、枠と同じく試合の始まりで固定する
    const [lockedLook, setLockedLook] = React.useState<MatchLook>(() => myMatchLook(loadLocalCosmetics(authPlayerId), playerClass));
    const [opponentLook, setOpponentLook] = React.useState<MatchLook>({});
    const [matchCoinReward, setMatchCoinReward] = React.useState(0);
    const [matchCoinSaveWarning, setMatchCoinSaveWarning] = React.useState(false);
    const coinRewardDoneRef = useRef(false);
    const matchRewardIdRef = useRef<string | null>(null);
    if (!matchRewardIdRef.current) {
        matchRewardIdRef.current = createMatchRewardId();
    }
    const matchOwnerUidRef = useRef<string | null | undefined>(authPlayerId);
    const hostResultMetaRef = useRef<{ winnerId: string; winReason?: HostResultReason; turnCount?: number } | undefined>(undefined);
    const [bounceAnims, setBounceAnims] = React.useState<BounceAnimState[]>([]);
    const bouncedIdsRef = React.useRef<Set<string>>(new Set());
    const bounceTimersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    const playerHandSlotRefs = React.useRef<Map<string, HTMLDivElement>>(new Map());
    const opponentHandSlotRefs = React.useRef<Map<string, HTMLDivElement>>(new Map());
    const clearBounceAnims = useCallback(() => {
        bounceTimersRef.current.forEach(t => clearTimeout(t));
        bounceTimersRef.current.clear();
        bouncedIdsRef.current.clear();
        setBounceAnims([]);
    }, []);
    const finishBounceAnim = useCallback((key: string) => {
        const timer = bounceTimersRef.current.get(key);
        if (timer) {
            clearTimeout(timer);
            bounceTimersRef.current.delete(key);
        }
        setBounceAnims(prev => prev.filter(item => item.key !== key));
    }, []);
    useEffect(() => () => {
        bounceTimersRef.current.forEach(t => clearTimeout(t));
        bounceTimersRef.current.clear();
    }, []);

    React.useEffect(() => {
        lockedMatchFrameRef.current = lockedMatchFrame;
    }, [lockedMatchFrame]);

    React.useEffect(() => {
        setMyCosmetics(loadLocalCosmetics(authPlayerId));
        return subscribeCosmetics(authPlayerId, setMyCosmetics);
    }, [authPlayerId]);
    // ゲストが再戦で送ってきた使うデッキ（ホストが再戦の状態を組む時に使う）
    const opponentRematchDeckRef = useRef<DeckList>();
    const rematchStartingRef = useRef(false);
    const introCompletedRef = useRef(isSpectator);
    const introTimerRef = useRef<ReturnType<typeof setTimeout>>();
    const [syncNotice, setSyncNotice] = useState(false);
    const syncNoticeTimer = useRef<ReturnType<typeof setTimeout>>();
    const lastRepairRef = useRef(0);
    const lastRejectedAction = useRef<number>();
    const behindSinceRef = useRef<{ action: number; effect: number; since: number }>();
    const roundVersionRef = useRef(0);
    useEffect(() => () => {
        roundVersionRef.current++;
        clearTimeout(introTimerRef.current);
        clearTimeout(syncNoticeTimer.current);
    }, []);

    // Victory reason tracking (disconnect/surrender/normal; 確定保存は reducer の gameState.winReason を正本にする)
    const [victoryReason, setVictoryReason] = React.useState<VictoryReason>(spectate?.feed.snapshot?.reason ?? 'normal');
    useEffect(() => {
        const reason = hostSurrenderedRef.current && gameState.winnerId === 'p2' ? 'surrender'
            : resolveVictoryReason(gameState.winReason, victoryReason);
        spectatorHub?.record(gameState, reason, coinTossPhase === 'DONE');
    }, [spectatorHub, gameState, victoryReason, coinTossPhase]);

    // Current player class (can be changed on rematch)
    const [currentPlayerClass, setCurrentPlayerClass] = React.useState<ClassType>(playerClass);

    // Battle statistics tracking
    const [battleStats, setBattleStats] = React.useState<BattleStats>({
        turnCount: 0,
        damageDealtToOpponent: 0,
        damageReceivedFromOpponent: 0,
        followersDestroyed: 0,
        myFollowersDestroyed: 0
    });

    // Card info display for result screen (when clicking card names in log)
    const [resultCardInfo, setResultCardInfo] = React.useState<CardModel | null>(null);

    // ランクマッチ用：レート計算結果
    const [ratingResult, setRatingResult] = React.useState<RatingCalculationResult | null>(null);
    const [ratingUpdateDone, setRatingUpdateDone] = React.useState(() => {
        console.log('%c[RatingUpdate] Initializing ratingUpdateDone to FALSE', 'background: #00ff00; color: #000000; font-size: 12px;');
        return false;
    });

    // ゲスト: ホストが確定した勝敗（修復で対戦中に戻る暫定の winnerId では保存しない）
    const [hostResult, setHostResult] = React.useState<string>();
    // ゲスト: 確定を 10 秒待っても来なかった（切断時と同じく手元の勝敗で終える）
    const [resultWaitExpired, setResultWaitExpired] = React.useState(false);
    // 同じ対戦で二度保存しない（ratingUpdateDone は保存の完了後にしか立たないため）
    const ratingSaveStartedRef = useRef(false);
    const roomHistoryStateRef = useRef<{ round: number; matchId: string; status: 'saving' | 'waitingRetry' | 'saved' | 'failed'; attempts: number; params: SaveMatchRecordParams } | null>(null);
    const [roomHistoryRetryTick, setRoomHistoryRetryTick] = React.useState(0);
    const roomHistoryRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const sentResultRef = useRef<string>();

    // BattleIntro用：ランク情報
    const [myRank, setMyRank] = React.useState<RankType | undefined>(undefined);
    const [opponentRank, setOpponentRank] = React.useState<RankType | undefined>(undefined);

    // ランクマッチ開始時のランク情報取得
    React.useEffect(() => {
        if (gameMode !== 'RANKED_MATCH' || !authPlayerId) {
            setMyRank(undefined);
            setOpponentRank(undefined);
            return;
        }

        const fetchRanks = async () => {
            try {
                // 自分のランク取得
                const myClassRating = await getClassRating(authPlayerId, currentPlayerClass);
                const myCurrentRank = getRankFromRating(myClassRating.rating);
                setMyRank(myCurrentRank);

                // 相手のランク取得（propOpponentRatingから計算）
                if (propOpponentRating !== undefined && propOpponentRating !== null) {
                    const opponentCurrentRank = getRankFromRating(propOpponentRating);
                    setOpponentRank(opponentCurrentRank);
                }
            } catch (error) {
                console.error('[GameScreen] Failed to fetch rank info:', error);
            }
        };

        fetchRanks();
    }, [gameMode, authPlayerId, currentPlayerClass, propOpponentRating]);

    // ホストは正本の勝敗、ゲストはホストの確定と一致した時か、接続が切れて修復が来なくなった時だけ確定
    // 終了の演出・結果画面・自動切断・報酬付与・大会報告のすべてで同じ確定条件を使う
    const isResultFinal = !isJoinSide ||
        (!!gameState.winnerId && (hostResult === gameState.winnerId || opponentDisconnected || resultWaitExpired));

    // ゲーム終了時にOutro演出を開始 + ランクマッチのレート更新
    React.useEffect(() => {
        console.log('[GameScreen] winnerId changed:', {
            winnerId: gameState.winnerId,
            outroCompleted,
            showBattleOutro,
            gameMode,
            phase: gameState.phase,
            authPlayerId,
            currentPlayerId,
            ratingUpdateDone,
            propOpponentRating
        });

        // ランクマッチのレート更新処理 + 対戦履歴保存（CASUAL_MATCHも対象）
        // レート変動は常に適用（ブースティング防止はマッチング時の5分制限で対応）
        // ホストは正本の勝敗、ゲストはホストの確定と一致した時か、接続が切れて修復が来なくなった時だけ確定
        // 終了の演出・結果画面・自動切断も同じ条件で始める（暫定の勝敗のまま切ると修復も確定も届かなくなる）
        const resultFinal = isResultFinal;
        const shouldUpdateRating = gameState.winnerId && gameMode === 'RANKED_MATCH' && authPlayerId && !ratingUpdateDone && resultFinal;
        const shouldSaveMatchHistory = gameState.winnerId && (gameMode === 'RANKED_MATCH' || gameMode === 'CASUAL_MATCH') && authPlayerId && isHost && !ratingUpdateDone;

        if ((shouldUpdateRating || shouldSaveMatchHistory) && !ratingSaveStartedRef.current) {
            ratingSaveStartedRef.current = true;
            console.log('%c[RatingUpdate] Starting rating update...', 'background: #00ff00; color: #000000; font-size: 14px;', {
                authPlayerId,
                currentPlayerId,
                winnerId: gameState.winnerId,
                propOpponentRating,
                shouldUpdateRating,
                shouldSaveMatchHistory,
                turnCount: gameState.turnCount
            });

            const updateRatingAndSaveHistory = async () => {
                try {
                    const classRating = await getClassRating(authPlayerId, currentPlayerClass);
                    const isWin = gameState.winnerId === currentPlayerId;

                    console.log('[RatingUpdate] Calculating rating:', {
                        currentRating: classRating.rating,
                        winStreak: classRating.winStreak,
                        opponentRating: propOpponentRating,
                        winnerId: gameState.winnerId,
                        currentPlayerId,
                        isWin
                    });

                    let result: RatingCalculationResult;
                    if (isWin) {
                        result = calculateWinRating(
                            classRating.rating,
                            classRating.winStreak,
                            propOpponentRating ?? 0
                        );
                    } else {
                        result = calculateLossRating(classRating.rating);
                    }

                    // ランクマッチの場合のみレート更新
                    if (shouldUpdateRating) {
                        await updateRatingAfterMatch(authPlayerId, currentPlayerClass, result, isWin);
                        console.log('%c[RatingUpdate] Rating updated successfully!', 'background: #00ff00; color: #000000; font-size: 14px;', result);
                    }

                    // HOST側のみ対戦履歴を保存（重複保存を防ぐ）
                    if (shouldSaveMatchHistory && _authOpponentPlayerId) {
                        // 相手のレート変動後の値を計算
                        const opponentIsWin = !isWin;
                        let opponentRatingAfter = propOpponentRating ?? 0;
                        if (gameMode === 'RANKED_MATCH') {
                            if (opponentIsWin) {
                                const opponentResult = calculateWinRating(propOpponentRating ?? 0, 0, classRating.rating);
                                opponentRatingAfter = opponentResult.newRating;
                            } else {
                                const opponentResult = calculateLossRating(propOpponentRating ?? 0);
                                opponentRatingAfter = opponentResult.newRating;
                            }
                        }

                        // 相手の名前を取得（gameStateから）
                        const opponentId = currentPlayerId === 'p1' ? 'p2' : 'p1';
                        const opponentPlayerName = gameState.players[opponentId]?.name || propOpponentName || '対戦相手';

                        // 先攻判定：自分が先攻かどうか
                        const myIsFirst = currentPlayerId === gameState.firstPlayerId;

                        // 確定した gameState.winReason のみを使う（連続イベント時の ref 上書き・誤集計を防止）
                        const finishReason = resolveVictoryReason(gameState.winReason, 'normal');
                        const matchParams: SaveMatchRecordParams = {
                            gameMode: gameMode as 'CASUAL_MATCH' | 'RANKED_MATCH',
                            myPlayerId: authPlayerId,
                            myPlayerName: playerName,
                            myPlayerClass: gameState.players[currentPlayerId]?.class || currentPlayerClass,
                            myRatingBefore: classRating.rating,
                            myRatingAfter: result.newRating,
                            myIsFirst,
                            opponentPlayerId: _authOpponentPlayerId,
                            opponentPlayerName,
                            opponentPlayerClass: gameState.players[opponentId]?.class || opponentClass,
                            opponentRatingBefore: propOpponentRating ?? 0,
                            opponentRatingAfter,
                            winnerId: gameState.winnerId === currentPlayerId ? authPlayerId : _authOpponentPlayerId,
                            winnerSide: gameState.winnerId === currentPlayerId ? 'player1' : 'player2',
                            turnCount: gameState.turnCount,
                            finishReason,
                        };

                        try {
                            await saveMatchRecord(matchParams);
                            console.log('%c[MatchHistory] Match record saved!', 'background: #00ff00; color: #000000; font-size: 14px;');
                        } catch (historyError) {
                            console.error('[MatchHistory] Failed to save match record:', historyError);
                            // 履歴保存失敗はレート更新には影響させない
                        }
                    }

                    setRatingResult(result);
                    setRatingUpdateDone(true);

                    // 対戦終了情報を保存（ログ追跡用）
                    if (gameMode === 'RANKED_MATCH' && _authOpponentPlayerId) {
                        const matchEndKey = `rankedMatchEnd_${_authOpponentPlayerId}`;
                        const matchTurnsKey = `rankedMatchTurns_${_authOpponentPlayerId}`;
                        localStorage.setItem(matchEndKey, Date.now().toString());
                        localStorage.setItem(matchTurnsKey, gameState.turnCount.toString());
                        console.log(`[RatingUpdate] Saved match info for opponent: ${_authOpponentPlayerId}`, {
                            endTime: Date.now(),
                            turnCount: gameState.turnCount
                        });
                    }
                } catch (error) {
                    console.error('[RatingUpdate] Failed to update rating:', error);
                    setRatingUpdateDone(true); // エラー時も完了フラグを立てる
                }
            };

            updateRatingAndSaveHistory();
        }

        if (gameState.winnerId && resultFinal && !outroCompleted && !showBattleOutro) {
            // winnerId が設定されたら演出開始（攻撃の演出の途中なら、当たりを見せてから。長くても 1 秒弱）
            console.log('[GameScreen] Starting BattleOutro animation');
            const wait = Math.min(fxBusyUntilRef.current - performance.now(), 1000);
            if (wait > 0) {
                const timer = setTimeout(() => setShowBattleOutro(true), wait);
                return () => clearTimeout(timer);
            }
            setShowBattleOutro(true);
        }
    }, [gameState.winnerId, outroCompleted, showBattleOutro, gameMode, gameState.phase, authPlayerId, currentPlayerId, currentPlayerClass, propOpponentRating, ratingUpdateDone, isHost, _authOpponentPlayerId, opponentClass, playerName, propOpponentName, gameState.players, gameState.firstPlayerId, hostResult, opponentDisconnected, resultWaitExpired, isJoinSide]);

    // ルームマッチ（HOST側のみ）の対戦履歴保存（レート更新・ゲストUIDとは独立。roundVersionRef・matchOwnerUidRef・固定pushキーで競合/重複/アカウント切替を防止）
    React.useEffect(() => () => {
        if (roomHistoryRetryTimerRef.current) {
            clearTimeout(roomHistoryRetryTimerRef.current);
            roomHistoryRetryTimerRef.current = null;
        }
    }, []);
    React.useEffect(() => {
        if (gameMode !== 'HOST' || !isHost || !gameState.winnerId || !authPlayerId) return;
        const ownerUid = matchOwnerUidRef.current;
        if (!ownerUid || ownerUid !== authPlayerId || getCurrentUser()?.uid !== ownerUid) return;
        const round = roundVersionRef.current;
        const prev = roomHistoryStateRef.current;
        if (prev && prev.round === round && (prev.status === 'saving' || prev.status === 'waitingRetry' || prev.status === 'saved' || prev.attempts >= 2)) return;
        const isRetry = !!prev && prev.round === round && prev.status === 'failed';
        let matchParams: SaveMatchRecordParams;
        let matchId: string;
        if (isRetry) {
            matchParams = prev.params;
            matchId = prev.matchId;
        } else {
            const winnerSeat = gameState.winnerId === 'p1' || gameState.winnerId === 'p2' ? gameState.winnerId : undefined;
            const hostSeat: 'p1' | 'p2' = currentPlayerId === 'p2' ? 'p2' : 'p1';
            const built = buildRoomMatchRecordParams({
                hostPlayerId: ownerUid,
                hostPlayerName: playerName,
                hostPlayerClass: gameState.players[currentPlayerId]?.class || currentPlayerClass,
                guestPlayerName: gameState.players[opponentPlayerId]?.name || opponentNameRef.current || '対戦相手',
                guestPlayerClass: gameState.players[opponentPlayerId]?.class || opponentClass,
                hostIsFirst: currentPlayerId === gameState.firstPlayerId,
                winnerSeat,
                hostSeat,
                turnCount: gameState.turnCount,
                finishReason: resolveVictoryReason(gameState.winReason, 'normal'),
            });
            if (!built) return;
            matchParams = built;
            matchId = createMatchRecordId();
        }
        const attempts = isRetry ? prev.attempts + 1 : 1;
        roomHistoryStateRef.current = { round, matchId, status: 'saving', attempts, params: matchParams };
        void saveMatchRecord({ ...matchParams, matchId })
            .then(() => {
                if (roomHistoryStateRef.current?.round === round && roomHistoryStateRef.current.matchId === matchId) {
                    roomHistoryStateRef.current = { round, matchId, status: 'saved', attempts, params: matchParams };
                }
                console.log('[MatchHistory] Saved ROOM_MATCH record (round:', round, ')');
            })
            .catch(historyError => {
                console.error('[MatchHistory] Failed to save ROOM_MATCH record:', historyError);
                if (roomHistoryStateRef.current?.round === round && roomHistoryStateRef.current.matchId === matchId) {
                    if (attempts < 2 && roundVersionRef.current === round && matchOwnerUidRef.current === ownerUid) {
                        roomHistoryStateRef.current = { round, matchId, status: 'waitingRetry', attempts, params: matchParams };
                        if (roomHistoryRetryTimerRef.current) clearTimeout(roomHistoryRetryTimerRef.current);
                        roomHistoryRetryTimerRef.current = setTimeout(() => {
                            roomHistoryRetryTimerRef.current = null;
                            if (
                                roundVersionRef.current === round &&
                                matchOwnerUidRef.current === ownerUid &&
                                getCurrentUser()?.uid === ownerUid &&
                                roomHistoryStateRef.current?.round === round &&
                                roomHistoryStateRef.current.matchId === matchId
                            ) {
                                roomHistoryStateRef.current = { round, matchId, status: 'failed', attempts, params: matchParams };
                                setRoomHistoryRetryTick(t => t + 1);
                            }
                        }, 2500);
                    } else {
                        roomHistoryStateRef.current = { round, matchId, status: 'failed', attempts, params: matchParams };
                    }
                }
            });
    }, [gameMode, isHost, gameState.winnerId, gameState.winReason, gameState.turnCount, gameState.players, gameState.firstPlayerId, authPlayerId, currentPlayerId, opponentPlayerId, currentPlayerClass, opponentClass, playerName, roomHistoryRetryTick]);

    // 自分・相手のリーダー枠を解決（観戦時はホストから届いた snapshot の枠を参照、対戦側は試合開始時の枠を固定）
    const resolvedPlayerFrame: LeaderFrameId = isSpectator
        ? sanitizeFrameId(spectate?.feed.snapshot?.players[currentPlayerId]?.leaderFrame)
        : lockedMatchFrame;
    const resolvedOpponentFrame: LeaderFrameId = isSpectator
        ? sanitizeFrameId(spectate?.feed.snapshot?.players[opponentPlayerId]?.leaderFrame)
        : opponentLeaderFrame;
    const playerLook: MatchLook = isSpectator ? spectate?.feed.snapshot?.players[currentPlayerId]?.look ?? {} : lockedLook;
    const rivalLook: MatchLook = isSpectator ? spectate?.feed.snapshot?.players[opponentPlayerId]?.look ?? {} : opponentLook;
    const mySleeveImg = getAssetUrl(sleeveFile(playerLook.sleeve, gameState.players[currentPlayerId]?.class ?? 'SENKA'));
    const rivalSleeveImg = getAssetUrl(sleeveFile(rivalLook.sleeve, gameState.players[opponentPlayerId]?.class ?? 'SENKA'));
    const matFile = isSpectator ? undefined : lookItem('mat', myCosmetics.look?.mat).file; // 自分の画面にだけ敷く

    // ホストから観戦者へ双方のリーダー枠を渡す
    React.useEffect(() => {
        if (!spectatorHub) return;
        const p1Frame = currentPlayerId === 'p1' ? resolvedPlayerFrame : resolvedOpponentFrame;
        const p2Frame = currentPlayerId === 'p2' ? resolvedPlayerFrame : resolvedOpponentFrame;
        const looks = { p1: currentPlayerId === 'p1' ? lockedLook : opponentLook, p2: currentPlayerId === 'p2' ? lockedLook : opponentLook };
        spectatorHub.setLeaderFrames({ p1: p1Frame, p2: p2Frame }, looks);
    }, [spectatorHub, currentPlayerId, resolvedPlayerFrame, resolvedOpponentFrame, lockedLook, opponentLook]);

    // 試合終了時のコイン報酬付与（1試合1回・観戦以外・resultFinal確定後）
    React.useEffect(() => {
        if (isSpectator || coinRewardDoneRef.current || !gameState.winnerId || !isResultFinal) return;
        coinRewardDoneRef.current = true;
        const isWin = gameState.winnerId === currentPlayerId;
        const meta = hostResultMetaRef.current?.winnerId === gameState.winnerId ? hostResultMetaRef.current : undefined;
        const effectiveWinReason = meta?.winReason !== undefined
            ? (meta.winReason === 'NORMAL' ? undefined : meta.winReason)
            : gameState.winReason;
        const resolvedReason = resolveVictoryReason(effectiveWinReason, victoryReason);
        const resolvedTurnCount = meta?.turnCount !== undefined ? meta.turnCount : gameState.turnCount;
        const reward = calculateMatchCoinReward({
            gameMode,
            isWin,
            turnCount: resolvedTurnCount,
            victoryReason: resolvedReason,
        });
        if (reward > 0) {
            setMatchCoinReward(reward);
            const ownerUid = matchOwnerUidRef.current;
            const rewardId = matchRewardIdRef.current ?? createMatchRewardId();
            if (ownerUid === authPlayerId) {
                void awardMatchCoins(ownerUid, reward, rewardId).then(res => {
                    if (matchRewardIdRef.current === rewardId && !res.synced && !res.persisted) {
                        setMatchCoinSaveWarning(true);
                    }
                });
            } else {
                // 対戦中にアカウントが切り替わった場合は新アカウントへ付与せず、元UIDの未同期報酬へ退避する
                const queued = queueLocalMatchReward(ownerUid, reward, rewardId);
                if (!queued.persisted) setMatchCoinSaveWarning(true);
            }
        }
    }, [isSpectator, gameState.winnerId, gameState.winReason, gameState.turnCount, victoryReason, isResultFinal, currentPlayerId, gameMode, authPlayerId]);

    // トーナメント: 勝敗が確定したら（結果の画面と同じ条件）主催へ知らせる
    const tournamentReportedRef = useRef(false);
    React.useEffect(() => {
        if (!tournament || tournamentReportedRef.current || !gameState.winnerId || !isResultFinal) return;
        tournamentReportedRef.current = true;
        tournament.onResult(gameState.winnerId === currentPlayerId);
    }, [tournament, gameState.winnerId, isResultFinal, currentPlayerId]);

    // 爆散時の画面振動オフセットをリアルタイムで計算
    React.useEffect(() => {
        if (outroShakeIntensity <= 0) {
            setOutroShakeOffset({ x: 0, y: 0 });
            return;
        }

        let animationFrameId: number;
        const animate = () => {
            const time = Date.now() * 0.03;
            const maxAmplitude = 25 * outroShakeIntensity * scale;
            const x = Math.sin(time * 7) * maxAmplitude + Math.sin(time * 13) * maxAmplitude * 0.5;
            const y = Math.cos(time * 11) * maxAmplitude + Math.cos(time * 17) * maxAmplitude * 0.3;
            setOutroShakeOffset({ x, y });
            animationFrameId = requestAnimationFrame(animate);
        };
        animationFrameId = requestAnimationFrame(animate);

        return () => cancelAnimationFrame(animationFrameId);
    }, [outroShakeIntensity, scale]);

    // Necromance effect state - shows -X on graveyard when necromance is activated
    interface NecromanceEffect {
        playerId: string;
        amount: number;
        key: number;
    }
    const [necromanceEffects, setNecromanceEffects] = React.useState<NecromanceEffect[]>([]);
    const necromanceKeyRef = React.useRef(0);

    // ===== スタンプ機能 =====
    // スタンプ選択UI表示中か
    const [isStampSelectorOpen, setIsStampSelectorOpen] = React.useState(false);
    // ホバー中のスタンプID
    const [hoveredStampId, setHoveredStampId] = React.useState<StampId | null>(null);
    // 表示中のスタンプ
    const [displayedStamp, setDisplayedStamp] = React.useState<StampDisplay | null>(null);
    // スタンプドラッグの起点座標
    const stampDragStartRef = React.useRef<{ x: number, y: number } | null>(null);
    // スタンプ表示タイマーのref（連続送信/受信時のクリーンアップ用）
    const stampDisplayTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    // 進化ドラッグ中のオーラSE管理
    const evolveAuraAudioRef = React.useRef<HTMLAudioElement | null>(null);

    // Track previous logs to detect necromance activation
    // 観戦はログが 300 行で長さが止まるので、長さでなく通し番号（spectatorSync.logTotal）で数える
    const prevLogsLengthRef = React.useRef(spectate ? spectatorSync.logTotal : gameState.logs.length);

    // Both clients receive the same opener before showing the intro.
    const initialStateSentRef = useRef(false);
    const initialStateReceivedRef = useRef(false);
    const initRetryTimerRef = useRef<ReturnType<typeof setTimeout>>();
    useEffect(() => () => clearTimeout(initRetryTimerRef.current), [adapter]);
    // Prevent multiple HANDSHAKE sends (caused by useEffect re-running on gameState changes)
    const handshakeSentRef = useRef(false);
    // Track if HANDSHAKE has been received from opponent
    const [handshakeReceived, setHandshakeReceived] = useState(false);
    // 相手の通信の版が古い（HANDSHAKE に proto が無い）: 対戦を始めずに止める
    const [opponentOutdated, setOpponentOutdated] = useState(false);
    const opponentOutdatedRef = useRef(false);
    // ゲストが HANDSHAKE で送ってきた使うデッキ（再戦でクラスを変えなかった時にも使う）
    const opponentDeckRef = useRef<DeckList>();
    // Track if INIT_GAME + READY_FOR_INTRO has been sent (state instead of ref for useEffect reactivity)
    const [introSyncSent, setIntroSyncSent] = useState(false);
    // Store opponent's name received via HANDSHAKE to re-apply after INIT_GAME sync
    // Initialize with propOpponentName if available (from MatchmakingScreen)
    const opponentNameRef = useRef<string | null>(propOpponentName ?? null);
    useEffect(() => {
        const isHostSide = gameMode === 'HOST' ||
                           ((gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH') && isHost);

        // All online modes: Send INIT_GAME after connection and HANDSHAKE received
        // CASUAL/RANKED may already have propOpponentName, HOST/JOIN needs HANDSHAKE first
        // (the guest sends HANDSHAKE after its message handler is registered, so INIT_GAME is not dropped)
        // ゲストの使うデッキは HANDSHAKE で届くので、CASUAL/RANKED でも HANDSHAKE を待つ
        const canSendInitGame = connected && adapter && handshakeReceived && !opponentOutdated;

        // DEBUG: Log INIT_GAME send conditions
        console.log('[GameScreen INIT_GAME useEffect]', {
            isHostSide,
            isCasualOrRanked,
            connected,
            'adapter exists': !!adapter,
            coinTossPhase,
            canSendInitGame,
            'initialStateSentRef.current': initialStateSentRef.current
        });

        if (isHostSide && canSendInitGame && !initialStateSentRef.current) {
            console.log('[GameScreen] HOST side: Sending initial game state to JOIN');
            initialStateSentRef.current = true; // Set early to prevent double-send

            // netOutbox is the host's own send queue: never put it on the wire.
            const stateToSend = { ...gameState, netOutbox: undefined };
            const sendInitAndReady = () => {
                adapter.send({ type: 'INIT_GAME', payload: stateToSend });

                // All online modes: Send READY_FOR_INTRO after INIT_GAME
                adapter.send({ type: 'READY_FOR_INTRO' });
                setIntroSyncSent(true);
            };

            // isFirstPlayer/firstPlayerId and both names are already in the host's state
            // (decided by initializeGame, names applied by HANDSHAKE), so the state is sent as is.
            introSyncSentRef.current = true;
            clearTimeout(initRetryTimerRef.current);
            // Retry if the opponent hasn't responded with READY_FOR_INTRO
            initRetryTimerRef.current = setTimeout(() => {
                if (!opponentReadyForIntroRef.current && adapter.isConnected()) {
                    console.log('[GameScreen] HOST side: Retrying INIT_GAME (no response yet)');
                    sendInitAndReady();
                }
            }, 2500);
            sendInitAndReady();
        }
    }, [gameMode, connected, adapter, gameState, isHost, isCasualOrRanked, handshakeReceived, opponentOutdated]);

    // Online modes: JOIN side sends READY_FOR_INTRO after receiving INIT_GAME
    useEffect(() => {
        // 相手の HANDSHAKE で版を確かめてから応える（古い版のホストは INIT_GAME を HANDSHAKE より先に送ることがある）
        if (!isOnlineMode || !adapter || !gameSynced || introSyncSent || !handshakeReceived || opponentOutdated) return;
        if (isJoinSide) {
            console.log('[GameScreen] JOIN side: Sending READY_FOR_INTRO after game sync');
            adapter.send({ type: 'READY_FOR_INTRO' });
            introSyncSentRef.current = true;
            setIntroSyncSent(true);
        }
    }, [isOnlineMode, adapter, gameSynced, isJoinSide, introSyncSent, handshakeReceived, opponentOutdated]);

    // Online modes: HOST sends START_INTRO when both sides are ready
    useEffect(() => {
        if (!isOnlineMode || !adapter || !waitingForIntroSync) return;
        if (isHost && opponentReadyForIntro && introSyncSent) {
            console.log('[GameScreen] HOST side: Both ready, sending START_INTRO');
            adapter.send({ type: 'START_INTRO' });
            setWaitingForIntroSync(false);
            setShowBattleIntro(true);
        }
    }, [isOnlineMode, adapter, isHost, opponentReadyForIntro, waitingForIntroSync, introSyncSent]);

    const player = gameState.players[currentPlayerId];
    const opponent = gameState.players[opponentPlayerId];

    // Detect necromance activation and damage immunity from logs and trigger visual effects
    useEffect(() => {
        const currentLength = spectate ? spectatorSync.logTotal : gameState.logs.length;
        if (currentLength > prevLogsLengthRef.current) {
            // 観戦: 増えた行数だけ末尾から見る（対戦する側は前の長さから）
            const firstNew = spectate
                ? Math.max(0, gameState.logs.length - (currentLength - prevLogsLengthRef.current))
                : prevLogsLengthRef.current;
            // Check new logs for necromance pattern: "XXX はネクロマンス Y を発動！"
            for (let i = firstNew; i < gameState.logs.length; i++) {
                const log = gameState.logs[i];
                const necroMatch = log.match(/(.+?) はネクロマンス (\d+) を発動/);
                if (necroMatch) {
                    const playerName = necroMatch[1];
                    const amount = parseInt(necroMatch[2], 10);
                    // Determine which player triggered necromance
                    const triggerPlayerId = player?.name === playerName ? currentPlayerId : opponentPlayerId;
                    // 自分のラストワードで戻ってきたカードのセリフ
                    const revived = necromanceSummon(gameState.logs, i);
                    if (revived) {
                        const back = gameState.players[triggerPlayerId]?.board.find(c => c?.name === revived);
                        playCardVoice(back, 'revive', audioSettingsRef.current, REVIVE_BURST_MS + 120); // 炎の柱から姿を現した時
                    }

                    // Add necromance effect
                    const effectKey = necromanceKeyRef.current++;
                    setNecromanceEffects(prev => [...prev, {
                        playerId: triggerPlayerId,
                        amount,
                        key: effectKey
                    }]);

                    // Remove effect after animation
                    setTimeout(() => {
                        setNecromanceEffects(prev => prev.filter(e => e.key !== effectKey));
                    }, 1500);
                }

                // Detect damage immunity: "XXX はダメージを無効化しました！" or "XXX は反撃ダメージを無効化しました！"
                const immuneMatch = log.match(/　(.+?) は(?:反撃)?ダメージを無効化しました/);
                if (immuneMatch) {
                    const cardName = immuneMatch[1];
                    // Find the card on either board
                    const playerCard = gameState.players[currentPlayerId]?.board.find(c => c?.name === cardName);
                    const opponentCard = gameState.players[opponentPlayerId]?.board.find(c => c?.name === cardName);
                    const targetCard = playerCard || opponentCard;

                    if (targetCard) {
                        const el = fxBodyOf(targetCard.instanceId);
                        if (el) {
                            const rect = el.getBoundingClientRect();
                            const x = rect.left + rect.width / 2;
                            const y = rect.top + rect.height / 2;
                            setDamageNumbers(prev => [...prev, { id: Date.now() + Math.random(), value: 0, amount: 0, x, y, kind: 'zero' }]);
                        }
                    }
                }
            }
        }
        prevLogsLengthRef.current = currentLength;
    }, [gameState.logs.length, spectatorSync.logTotal, currentPlayerId, opponentPlayerId, player?.name, gameState.players]);

    // Effect Processing State - useVisualBoardより前に宣言（依存関係のため）
    const [isProcessingEffect, setIsProcessingEffect] = React.useState(false);
    const isProcessingEffectRef = React.useRef(false); // Ref for stable access in async functions

    // useVisualBoardにisProcessingEffectRefを渡して、効果処理中は盤面整理を遅延
    // 攻撃の演出の間、当たりの瞬間まで見た目の更新を止めるカード（presentAttack が書く）
    const fxHoldsRef = React.useRef<FxHolds>(new Map());
    const visualPlayerBoard = useVisualBoard(gameState.players[currentPlayerId]?.board || [], isProcessingEffectRef, fxHoldsRef);
    const visualOpponentBoard = useVisualBoard(gameState.players[opponentPlayerId]?.board || [], isProcessingEffectRef, fxHoldsRef);

    // Card Play Animation State
    const [playingCardAnim, setPlayingCardAnim] = React.useState<{
        card: any;
        sourceIndex: number; // Index in hand (to hide during animation)
        startX: number; // Screen coordinates
        startY: number; // Screen coordinates
        targetX: number; // Screen coordinates (intermediate flying point)
        targetY: number; // Screen coordinates (intermediate flying point)
        finalX?: number; // Screen coordinates (Board destination X)
        finalY?: number; // Screen coordinates (Board destination Y)
        own: boolean; // 自分が使ったカードか（スリーブの出し分け）
        onComplete: () => void;
    } | null>(null);

    // 登場・降臨の演出が終わってから、場の表示に本物が映るまでの間だけ、同じ場所に見せておくカード（hold = 本物が映った後も残す時間）
    const [landedCard, setLandedCard] = React.useState<{ card: any; own: boolean; x: number; y: number; hold?: number } | null>(null);
    const landedAt = React.useRef<{ of: typeof landedCard; at: number }>({ of: null, at: 0 });
    useEffect(() => {
        if (!landedCard) return;
        // 消す時刻は置いた時に決まる（攻撃などで盤面が変わっても延ばさない。延ばすと、動いたカードの下に残る）
        if (landedAt.current.of !== landedCard) landedAt.current = { of: landedCard, at: performance.now() };
        const shown = [...visualPlayerBoard, ...visualOpponentBoard].some(c => c?.instanceId === landedCard.card.instanceId);
        const left = (landedCard.hold ?? 700) - (performance.now() - landedAt.current.at);
        const timer = setTimeout(() => setLandedCard(null), Math.max(0, landedCard.hold === undefined && shown ? Math.min(50, left) : left));
        return () => clearTimeout(timer);
    }, [landedCard, visualPlayerBoard, visualOpponentBoard]);
    // 本物がつかまれた・動き出した時は、すぐ消す
    const dropLanded = (instanceId?: string) => setLandedCard(prev => prev && prev.card.instanceId === instanceId ? null : prev);
    // 切り札の登場演出（場に出るカードだけ）
    const entrance = playingCardAnim?.finalX !== undefined ? entranceOf(playingCardAnim.card) : undefined;
    const entering = entrance ? playingCardAnim : landedCard;
    const enteringId = (own: boolean) => (entering?.own === own ? entering.card.instanceId as string : undefined);
    const playerSlots = boardSlots(visualPlayerBoard, enteringId(true)), opponentSlots = boardSlots(visualOpponentBoard, enteringId(false));

    // --- Visual Board Refs (declared early for use in playEffect) ---
    const visualPlayerBoardRef = React.useRef(visualPlayerBoard);
    const visualOpponentBoardRef = React.useRef(visualOpponentBoard);
    const [turnNotification, setTurnNotification] = React.useState<string | null>(null);
    const [notifiedTurn, setNotifiedTurn] = React.useState<number>(-1); // Track notified turn
    const processingHandledRef = React.useRef<any>(null);

    // Generic Card Animation (e.g. Draw, Generate) - Array for multiple simultaneous cards
    const [animatingCards, setAnimatingCards] = React.useState<{
        card: CardModel;
        status: 'APPEAR' | 'FLY';
        targetX?: number;
        targetY?: number;
        xOffset: number; // X offset for simultaneous display
    }[]>([]);

    // Interaction State
    const [dragState, setDragState] = React.useState<{
        sourceType: 'HAND' | 'BOARD' | 'EVOLVE';
        sourceIndex: number;
        sourceInstanceId?: string; // Add instanceId
        startX: number;
        startY: number;
        currentX: number;
        currentY: number;
        offsetX: number;
        offsetY: number;
        useSep?: boolean; // SEP (Super Evolve Point) flag
    } | null>(null);

    const heldId = dragState?.sourceInstanceId;
    useEffect(() => { if (heldId) dropLanded(heldId); }, [heldId]);

    const [hoveredTarget, setHoveredTarget] = React.useState<{
        type: 'LEADER' | 'FOLLOWER';
        index?: number;
        playerId: string;
        instanceId?: string; // Card instance ID for accurate board lookup
    } | null>(null);

    // ドラッグ線先端のパーティクル
    interface DragParticle {
        id: number;
        x: number;
        y: number;
        vx: number;
        vy: number;
        opacity: number;
        radius: number; // 生成時に決定（render内でMath.random()を避ける）
        createdAt: number;
    }
    const [dragParticles, setDragParticles] = React.useState<DragParticle[]>([]);
    const dragParticleIdRef = React.useRef(0);
    const dragParticleAngleRef = React.useRef(0); // 360度均等に散らばらせるための角度追跡

    // End Turn Button Ref（タイムアップ時のエフェクト発火用）
    const endTurnButtonRef = React.useRef<HTMLButtonElement>(null);

    // ドラッグ中にパーティクルを生成
    // dragStateを直接参照し、座標はuseRef経由で取得
    const dragStateForParticleRef = React.useRef(dragState);
    dragStateForParticleRef.current = dragState; // 常に最新のdragStateを保持

    React.useEffect(() => {
        const sourceType = dragState?.sourceType;
        if (!sourceType || (sourceType !== 'BOARD' && sourceType !== 'EVOLVE')) {
            setDragParticles([]);
            return;
        }

        const PARTICLE_LIFETIME = 400; // 0.4秒で消える
        const interval = setInterval(() => {
            // Refから最新のdragStateを取得
            const currentDrag = dragStateForParticleRef.current;
            if (!currentDrag || (currentDrag.sourceType !== 'BOARD' && currentDrag.sourceType !== 'EVOLVE')) return;

            const now = Date.now();
            // 1個だけ生成（軽量化）、角度は前回から約137度（黄金角）ずらして均等に散らばらせる
            const goldenAngle = Math.PI * (3 - Math.sqrt(5)); // 約137.5度
            dragParticleAngleRef.current += goldenAngle + (Math.random() - 0.5) * 0.3; // 少しランダム性を加える
            const angle = dragParticleAngleRef.current;
            const speed = 4 + Math.random() * 3; // 速度2倍（外へ飛び散る感じ）

            const newParticle: DragParticle = {
                id: dragParticleIdRef.current++,
                x: currentDrag.currentX,
                y: currentDrag.currentY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                opacity: 1,
                radius: 3 + Math.random() * 2, // 生成時にサイズ決定（3-5px）
                createdAt: now
            };

            setDragParticles(prev => {
                // 古いパーティクルを除外し、位置とopacity更新
                const updated = prev
                    .filter(p => now - p.createdAt < PARTICLE_LIFETIME)
                    .map(p => ({
                        ...p,
                        x: p.x + p.vx,
                        y: p.y + p.vy,
                        opacity: Math.max(0, 1 - (now - p.createdAt) / PARTICLE_LIFETIME)
                    }));
                return [...updated, newParticle];
            });
        }, 80); // 間隔を長く（50ms→80ms）

        return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragState?.sourceType]);

    // 進化ドラッグ中のオーラSE再生/停止
    React.useEffect(() => {
        const isEvolveDrag = dragState?.sourceType === 'EVOLVE';

        if (isEvolveDrag && !evolveAuraAudioRef.current) {
            // 進化ドラッグ開始 - フェードインで再生
            const audio = new Audio(getAssetUrl('/se/aura.mp3'));
            audio.loop = true;
            audio.volume = 0;
            audio.play().catch(() => { /* ignore autoplay restrictions */ });
            evolveAuraAudioRef.current = audio;

            // フェードイン（0→0.25, 300ms）音量を半分に
            const fadeInDuration = 300;
            const fadeInInterval = 30;
            const fadeInSteps = fadeInDuration / fadeInInterval;
            const volumeStep = 0.25 / fadeInSteps;
            let currentStep = 0;
            const fadeIn = setInterval(() => {
                currentStep++;
                if (evolveAuraAudioRef.current) {
                    evolveAuraAudioRef.current.volume = Math.min(currentStep * volumeStep, 0.25);
                }
                if (currentStep >= fadeInSteps) {
                    clearInterval(fadeIn);
                }
            }, fadeInInterval);
        } else if (!isEvolveDrag && evolveAuraAudioRef.current) {
            // 進化ドラッグ終了 - フェードアウトで停止
            const audio = evolveAuraAudioRef.current;
            const fadeOutDuration = 200;
            const fadeOutInterval = 20;
            const fadeOutSteps = fadeOutDuration / fadeOutInterval;
            const volumeStep = audio.volume / fadeOutSteps;
            let currentStep = 0;
            const fadeOut = setInterval(() => {
                currentStep++;
                audio.volume = Math.max(0, audio.volume - volumeStep);
                if (currentStep >= fadeOutSteps) {
                    clearInterval(fadeOut);
                    audio.pause();
                    audio.currentTime = 0;
                }
            }, fadeOutInterval);
            evolveAuraAudioRef.current = null;
        }

        // クリーンアップ
        return () => {
            if (!dragState && evolveAuraAudioRef.current) {
                evolveAuraAudioRef.current.pause();
                evolveAuraAudioRef.current = null;
            }
        };
    }, [dragState?.sourceType]);

    // Special Summon Tracking (for cards appearing not from hand)
    const [summonedCardIds, setSummonedCardIds] = React.useState<Set<string>>(new Set());
    const [selfEvolvingIds, setSelfEvolvingIds] = React.useState<readonly string[]>([]); // カードの効果で進化する演出の途中のカード

    // 攻撃・反撃の動きは presentAttack が要素を直接動かす（状態は持たない）

    // Drag Cancel Animation State (for ease-in falling animation)
    const [cancellingDragIndex, setCancellingDragIndex] = React.useState<number | null>(null);

    const [selectedCard, setSelectedCard] = React.useState<{
        card: any;
        owner: 'PLAYER' | 'OPPONENT';
        source: 'HAND' | 'BOARD' | 'LOG';
    } | null>(null);

    // バトルログからカード名をクリックした時にカード情報を表示
    const handleCardNameClickFromLog = React.useCallback((cardName: string) => {
        // カード名からカード定義を検索
        const cardDef = getCardDefinition(cardName);
        if (cardDef) {
            // ゲームオーバー時はリザルト画面の左カラムに表示
            if (gameState.winnerId) {
                setResultCardInfo(cardDef as CardModel);
            } else {
                setSelectedCard({ card: cardDef, owner: 'OPPONENT', source: 'LOG' }); // バトルログからは相手カードとして扱う
            }
        }
    }, [gameState.winnerId]);

    // カード説明文内の「」で囲まれたカード名をクリック可能にする
    const renderDescriptionWithCardLinks = React.useCallback((description: string): React.ReactNode => {
        // 「」で囲まれたテキストを検索
        const regex = /「([^」]+)」/g;
        const parts: React.ReactNode[] = [];
        let lastIndex = 0;
        let match;
        let key = 0;

        const allCardNames = getAllCardNames();

        while ((match = regex.exec(description)) !== null) {
            // マッチ前のテキスト
            if (match.index > lastIndex) {
                parts.push(<span key={key++}>{description.slice(lastIndex, match.index)}</span>);
            }

            const quotedText = match[1];
            // カード名かどうかチェック
            const isCardName = allCardNames.includes(quotedText);

            if (isCardName) {
                // カード名の場合はクリック可能にする
                parts.push(
                    <span
                        key={key++}
                        style={{
                            color: '#ffd700',
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            textUnderlineOffset: '2px',
                            fontWeight: 'bold',
                        }}
                        onMouseEnter={(e) => {
                            (e.target as HTMLElement).style.color = '#ffec8b';
                            (e.target as HTMLElement).style.textShadow = '0 0 8px rgba(255, 215, 0, 0.8)';
                        }}
                        onMouseLeave={(e) => {
                            (e.target as HTMLElement).style.color = '#ffd700';
                            (e.target as HTMLElement).style.textShadow = 'none';
                        }}
                        onClick={(e) => {
                            e.stopPropagation();
                            handleCardNameClickFromLog(quotedText);
                        }}
                    >
                        「{quotedText}」
                    </span>
                );
            } else {
                // カード名でない場合はそのまま表示
                parts.push(<span key={key++}>「{quotedText}」</span>);
            }

            lastIndex = match.index + match[0].length;
        }

        // 残りのテキスト
        if (lastIndex < description.length) {
            parts.push(<span key={key++}>{description.slice(lastIndex)}</span>);
        }

        return parts.length > 0 ? <>{parts}</> : description;
    }, [handleCardNameClickFromLog]);

    interface ActiveEffectState {
        // 攻撃エフェクトの種類は src/fx/attackFx.ts の ID（AttackFxId）
        type: AttackFxId | 'FIREBALL' | 'LIGHTNING' | 'HEAL' | 'BUFF' | 'BANE' | 'HITFLASH' | 'SHATTER' | 'REVIVE' | CutTheme | 'CLEAVE';
        targets?: { x: number; y: number; id?: string }[]; // DARK_CUT・SPACE_CUT: 斬る相手
        cut?: CutTheme;   // CLEAVE: 斬った技
        x: number;
        y: number;
        key: number;
        atkBuff?: number; // For BUFF type
        hpBuff?: number;  // For BUFF type
        sizeMul?: number; // 当たりエフェクトの大きさの掛け目（リーダーは大きく）
        loud?: number;    // 音量の掛け目（相手の攻撃は大きく）
        tier?: HitTier;   // HITFLASH: 光の大きさ
        w?: number;       // SHATTER: カードの大きさ
        h?: number;
        image?: string;   // SHATTER: カードの絵
        seed?: string;    // SHATTER: 割れ方の種
    }
    const [activeEffects, setActiveEffects] = React.useState<ActiveEffectState[]>([]);

    // yoRuka の斬撃で斬ったカード（倒れた時に、割れる代わりに切れる）と、次元斬を出した時刻
    const cutMarksRef = React.useRef(new Map<string, { theme: CutTheme; at: number }>());
    const lastSpaceCutRef = React.useRef(-1000);

    // CRITICAL: playEffect now accepts instanceId for accurate visual positioning
    // This ensures the effect plays on the correct card even when board indices differ from visual indices
    // options.at: 出す位置を直接指定（反撃を受ける攻撃側は、当たりの位置に居る）
    // options.flash: 当たりの白い閃光を重ねる（攻撃の時）
    const playEffect = (effectType: any, targetPlayerId?: string, targetIndex?: number, targetInstanceId?: string, options?: { at?: { x: number, y: number }, flash?: HitTier }) => {
        if (!effectType) return;

        // NO SHAKE for SPELLS (Assuming SPELL effect types or derived by context?)
        // effectType is string. 'SLASH', 'FIREBALL' etc.
        // User request: "When using Spells, do not use vibration."
        // We need to know if the SOURCE was a spell or if the effect itself implies it.
        // Or simple hack: If effectType is generic default for spells? But spells use FIREBALL etc.
        // Let's rely on caller.
        // Caller `handlePlayCard` logic triggers a shake: `triggerShake(); // Trigger Shake on Land`
        // We should modify `handlePlayCard` to check Card Type.
        // Here in `playEffect`, it's just visual.
        // We will remove the shake trigger from Spell Play completion in `handlePlayCard`.

        // Use Screen Center as default
        let x = window.innerWidth / 2;
        let y = window.innerHeight / 2;

        const isOpponentTarget = targetPlayerId === opponentPlayerId;
        const isLeader = targetIndex === undefined || targetIndex === -1;

        if (isLeader) {
            const ref = isOpponentTarget ? opponentLeaderRef : playerLeaderRef;
            if (ref.current) {
                const rect = ref.current.getBoundingClientRect();
                // Convert screen coordinates to game container coordinates
                const gameCoords = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
                x = gameCoords.x;
                y = gameCoords.y;
            } else {
                y = isOpponentTarget ? 150 : BASE_HEIGHT - 250;
            }
        } else if (targetIndex !== undefined && targetIndex >= 0) {
            const refs = isOpponentTarget ? opponentBoardRefs : playerBoardRefs;
            // CRITICAL: Use refs to get the latest visual board state for accurate positioning
            const visualBoard = isOpponentTarget ? visualOpponentBoardRef.current : visualPlayerBoardRef.current;

            // CRITICAL: Find visual index using instanceId if provided, otherwise use targetIndex
            // This ensures effect plays on the correct visual card position
            let visualIndex = targetIndex;
            if (targetInstanceId) {
                const foundIndex = visualBoard.findIndex((c: any) => c && c.instanceId === targetInstanceId);
                if (foundIndex >= 0) {
                    visualIndex = foundIndex;
                }
            }

            const el = refs.current[visualIndex];
            if (el) {
                const rect = el.getBoundingClientRect();
                // Convert screen coordinates to game container coordinates
                const gameCoords = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
                x = gameCoords.x;
                y = gameCoords.y;
            }
        }
        if (options?.at) {
            x = options.at.x;
            y = options.at.y;
        }

        // 相手の攻撃（自分の側に当たる物）は、自分の攻撃より大きく鳴らす
        const hostile = targetPlayerId === currentPlayerId && effectType !== 'HEAL';
        if (isCutFx(effectType)) {
            if (!isLeader && warmEntranceFx(effectType)) {
                const theme = effectType, now = performance.now(), target = { x, y, id: targetInstanceId };
                // 次元斬は 2 体を 1 つの演出で斬る（通信では 1 体ずつ届く）
                const joined = theme === 'SPACE_CUT' && now - lastSpaceCutRef.current < 250;
                if (targetInstanceId) cutMarksRef.current.set(targetInstanceId, { theme, at: now });
                setActiveEffects(prev => {
                    const first = joined ? prev.find(e => e.type === theme && e.targets!.length < 2) : undefined;
                    return first ? prev.map(e => e === first ? { ...e, targets: [...e.targets!, target] } : e)
                        : [...prev, { type: theme, x, y, key: Date.now() + Math.random(), targets: [target] }];
                });
                if (joined) return;
                if (theme === 'SPACE_CUT') lastSpaceCutRef.current = now;
                sfx(theme === 'DARK_CUT' ? 'cut_dark' : 'cut_space', hostile ? 1 : 0.85);
                fxLater(ENTRANCE_TIME[theme].burst - 20, () => triggerShake(theme === 'DARK_CUT' ? 2 : 3));
                return;
            }
            effectType = 'SUMI'; // 描けない端末では、今までの墨の絵
        }
        const added: ActiveEffectState[] = [{
            type: effectType,
            x,
            y,
            key: Date.now() + Math.random(),
            sizeMul: isLeader ? 1.25 : 1,
            loud: hostile ? 1.3 : 1,
        }];
        if (options?.flash) added.push({ type: 'HITFLASH', x, y, key: Date.now() + Math.random(), tier: options.flash });
        setActiveEffects(prev => [...prev, ...added]);
    };

    // Buff effect with attack and HP values
    const playBuffEffect = (targetPlayerId: string, targetIndex: number, atkBuff: number, hpBuff: number, targetInstanceId?: string, retried = false) => {
        let x = window.innerWidth / 2;
        let y = window.innerHeight / 2;

        const isOpponentTarget = targetPlayerId === opponentPlayerId;
        const refs = isOpponentTarget ? opponentBoardRefs : playerBoardRefs;
        const visualBoard = isOpponentTarget ? visualOpponentBoardRef.current : visualPlayerBoardRef.current;

        let visualIndex = targetIndex;
        if (targetInstanceId) {
            const foundIndex = visualBoard.findIndex((c: any) => c && c.instanceId === targetInstanceId);
            if (foundIndex >= 0) {
                visualIndex = foundIndex;
            } else {
                const liveExists = gameStateRef.current.players[targetPlayerId]?.board.some(c => c?.instanceId === targetInstanceId);
                if (liveExists && !retried) {
                    const round = roundVersionRef.current;
                    setTimeout(() => {
                        if (roundVersionRef.current !== round) return;
                        playBuffEffect(targetPlayerId, targetIndex, atkBuff, hpBuff, targetInstanceId, true);
                    }, 120);
                }
                return;
            }
        }

        const el = refs.current[visualIndex];
        if (el) {
            const rect = el.getBoundingClientRect();
            const gameCoords = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
            x = gameCoords.x;
            y = gameCoords.y;
        }

        setActiveEffects(prev => [...prev, {
            type: 'BUFF' as const,
            x,
            y,
            key: Date.now() + Math.random(),
            atkBuff,
            hpBuff
        }]);
        // 強化の音（弱体は低く鳴らす）
        sfx('buff', 0.55, atkBuff < 0 || hpBuff < 0 ? { rate: 0.7 } : undefined);
    };

    // --- Network-synced effect functions for online play ---
    // These wrappers send effect info to JOIN when called on HOST
    const playEffectWithSync = (effectType: any, targetPlayerId?: string, targetIndex?: number, targetInstanceId?: string) => {
        playEffect(effectType, targetPlayerId, targetIndex, targetInstanceId);
        // 新しい種類は fx の欄で送り、effectType には古い版も分かる種類を入れる
        const wire = wireFx(effectType);
        if (spectatorHub) {
            spectatorHub.fx({ kind: 'effect', ...wire, targetPid: targetPlayerId || '', targetIndex, targetInstanceId });
        }

        // Send effect to JOIN in online play
        if (isHost && gameMode !== 'CPU' && connected && adapter) {
            adapter.send({
                type: 'EFFECT',
                payload: {
                    ...wire,
                    targetPlayerId: targetPlayerId || '',
                    targetIndex: targetIndex ?? -1,
                    targetInstanceId: targetInstanceId
                }
            });
        }
    };

    const playBuffEffectWithSync = (targetPlayerId: string, targetIndex: number, atkBuff: number, hpBuff: number, targetInstanceId?: string) => {
        playBuffEffect(targetPlayerId, targetIndex, atkBuff, hpBuff, targetInstanceId);
        if (spectatorHub) {
            spectatorHub.fx({ kind: 'effect', effectType: 'BUFF', targetPid: targetPlayerId, targetIndex, targetInstanceId, buff: { atk: atkBuff, hp: hpBuff } });
        }

        // Send buff effect to JOIN in online play
        if (isHost && gameMode !== 'CPU' && connected && adapter) {
            adapter.send({
                type: 'EFFECT',
                payload: {
                    effectType: 'BUFF',
                    targetPlayerId: targetPlayerId,
                    targetIndex: targetIndex,
                    targetInstanceId: targetInstanceId,
                    isBuff: true,
                    atkBuff: atkBuff,
                    hpBuff: hpBuff
                }
            });
        }
    };

    // --- BANE Death Effect Detection ---
    // Track previous board states to detect BANE deaths
    const prevPlayerBoardRef = React.useRef<any[]>([]);
    const prevOpponentBoardRef = React.useRef<any[]>([]);

    React.useEffect(() => {
        // Check for cards that just started dying with killedByBane flag
        const checkBaneDeaths = (currentBoard: any[], prevBoard: any[], playerId: string) => {
            prevBoard.forEach((prevCard: any) => {
                if (!prevCard) return;
                const stillExists = currentBoard.find((c: any) => c && c.instanceId === prevCard.instanceId);
                // Card was removed and had killedByBane flag
                if (!stillExists && prevCard.killedByBane) {
                    // Find position from visual board refs
                    const isOpponent = playerId === opponentPlayerId;
                    const refs = isOpponent ? opponentBoardRefs : playerBoardRefs;
                    const visualBoard = isOpponent ? visualOpponentBoardRef.current : visualPlayerBoardRef.current;
                    const visualIndex = visualBoard.findIndex((c: any) => c && c.instanceId === prevCard.instanceId);

                    if (visualIndex >= 0 && refs.current[visualIndex]) {
                        const el = refs.current[visualIndex];
                        const rect = el.getBoundingClientRect();
                        const gameCoords = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
                        // Play BANE effect at card position（攻撃の演出中は、破壊を見せる時刻に合わせる）
                        const show = () => setActiveEffects(prev => [...prev, {
                            type: 'BANE' as const,
                            x: gameCoords.x,
                            y: gameCoords.y,
                            key: Date.now() + Math.random()
                        }]);
                        const wait = (fxHoldsRef.current.get(prevCard.instanceId)?.death ?? 0) - performance.now();
                        if (wait > 0) fxLater(wait, show); else show();
                    }
                }
            });
        };

        const playerBoard = gameState.players[currentPlayerId]?.board || [];
        const opponentBoard = gameState.players[opponentPlayerId]?.board || [];

        checkBaneDeaths(playerBoard, prevPlayerBoardRef.current, currentPlayerId);
        checkBaneDeaths(opponentBoard, prevOpponentBoardRef.current, opponentPlayerId);

        // Update refs for next comparison
        prevPlayerBoardRef.current = playerBoard.map((c: any) => c ? { ...c } : null);
        prevOpponentBoardRef.current = opponentBoard.map((c: any) => c ? { ...c } : null);
    }, [gameState.players, currentPlayerId, opponentPlayerId]);

    // --- Draw Animation State (Single batch for simultaneous display) ---
    const DRAW_ANIMATION_DURATION = 600; // ms for animation
    const [drawAnimation, setDrawAnimation] = React.useState<{
        isPlayer: boolean;
        count: number; // Number of cards to show simultaneously
    } | null>(null);
    // 観戦は途中から作られるので、今の手札の枚数から数える（作った時に全部を引いた演出を出さない）
    const prevHandSizeRef = React.useRef<{ player: number, opponent: number }>(spectate
        ? { player: gameState.players[currentPlayerId].hand.length, opponent: gameState.players[opponentPlayerId].hand.length }
        : { player: 0, opponent: 0 });
    // バウンスで場から手札へ戻ったカードをドロー演出から除外するための既知盤面 ID・前回手札 ID 集合
    const knownBoardIdsRef = React.useRef<{ player: Set<string>, opponent: Set<string> }>({
        player: new Set(),
        opponent: new Set(),
    });
    const prevHandIdsRef = React.useRef<{ player: Set<string>, opponent: Set<string> }>({
        player: new Set(spectate ? gameState.players[currentPlayerId].hand.map(c => c.instanceId).filter((id): id is string => !!id) : []),
        opponent: new Set(spectate ? gameState.players[opponentPlayerId].hand.map(c => c.instanceId).filter((id): id is string => !!id) : []),
    });

    const [audioSettings, setAudioSettings] = React.useState(() => {
        const defaults = { bgm: 0.3, se: 0.5, voice: 0.5, bgmEnabled: true, seEnabled: true, voiceEnabled: true, streamingMode: false };
        try {
            const saved = localStorage.getItem('audioSettings');
            if (saved) {
                const parsed = JSON.parse(saved);
                // Migration: if 'enabled' exists, use it for both bgmEnabled and seEnabled
                if (parsed.enabled !== undefined) {
                    const { enabled, ...rest } = parsed;
                    return { ...defaults, ...rest, bgmEnabled: enabled, seEnabled: enabled };
                }
                return { ...defaults, ...parsed };
            }
            return defaults;
        } catch (e) {
            return defaults;
        }
    });

    // 効果音は Web Audio（src/audio/se.ts）。設定の SE のオンオフ・音量はここで掛ける
    const audioSettingsRef = React.useRef(audioSettings);
    audioSettingsRef.current = audioSettings;
    const sfx = React.useCallback((file: string, volume: number = 0.5, options?: { delay?: number, rate?: number }) => {
        const settings = audioSettingsRef.current;
        if (!settings.seEnabled) return;
        playSe(file, settings.se * volume, options);
    }, []);
    const playSE = React.useCallback((file: string, volume: number = 0.5) => sfx(file, volume), [sfx]);
    // スタンプの音。声があるリーダーは声を主役にして、効果音は控えめに
    const playStampSound = React.useCallback((stampId: StampId, cls: ClassType) => {
        const voiced = playStampVoice(cls, stampId, audioSettingsRef.current);
        const se = getStampSE(stampId);
        if (se) sfx(se, voiced ? 0.25 : 0.6);
    }, [sfx]);
    // 対戦で使う音を先に読んで decode しておく（最初の 1 回が遅れない）
    React.useEffect(() => { preloadSe([...BATTLE_SE, ...CARD_VOICE_FILES]); }, []);
    const ownClass = gameState.players[currentPlayerId]?.class;
    const rivalClass = gameState.players[opponentPlayerId]?.class;
    React.useEffect(() => { preloadLeaderVoices([ownClass, rivalClass]); }, [ownClass, rivalClass]);
    // ボタンの音（メニュー・ヘルプ・PP+1 など）。画面のどのボタンでも鳴るよう、根元でまとめて拾う
    // ターン終了のボタンは専用の音があるので鳴らさない
    const handleButtonSe = React.useCallback((e: React.MouseEvent) => {
        const button = (e.target as HTMLElement | null)?.closest?.('button');
        if (!button || (button as HTMLButtonElement).disabled || button === endTurnButtonRef.current) return;
        sfx('button', 0.5);
    }, [sfx]);

    // 勝敗の文字が出る時に 1 回だけ鳴らす。鳴っている間は BGM を少し下げる
    const jingleRoundRef = React.useRef(-1);
    React.useEffect(() => {
        if (outroPhase !== 'result-text' || !gameState.winnerId || jingleRoundRef.current === roundVersionRef.current) return;
        jingleRoundRef.current = roundVersionRef.current;
        // 観戦者には勝者を称える音
        const won = isSpectator || gameState.winnerId === currentPlayerId;
        sfx(won ? 'victory' : 'defeat', 0.7);
        const bgm = bgmRef.current;
        if (!bgm) return;
        const level = () => (audioSettingsRef.current.bgmEnabled ? audioSettingsRef.current.bgm : 0);
        bgm.volume = level() * 0.4;
        // 演出の段階が進んでも戻すので、後片付けでは消さない
        setTimeout(() => { if (bgmRef.current === bgm) bgm.volume = level(); }, won ? 3800 : 4500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [outroPhase]);

    // リーダーのセリフ
    // 決闘開始: 自分のリーダーが言う。自分のリーダーに声が無ければ相手
    React.useEffect(() => {
        if (showDuelStart) playLeaderLine(ownClass && LEADER_LINES[ownClass] ? ownClass : rivalClass, 'start', audioSettingsRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showDuelStart]);
    const loserClass = gameState.winnerId ? (gameState.winnerId === currentPlayerId ? rivalClass : ownClass) : undefined;
    // 負けた側: 体力が 0 になってから爆発するまで
    React.useEffect(() => {
        if (outroPhase === 'zoom') playLeaderLine(loserClass, 'lose', audioSettingsRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [outroPhase]);
    // 勝った側: 勝利画面の絵が出る頃
    React.useEffect(() => {
        const winner = gameState.winnerId;
        if (!outroCompleted || !winner || !(isSpectator || winner === currentPlayerId)) return;
        const timer = setTimeout(() => playLeaderLine(gameState.players[winner]?.class, 'win', audioSettingsRef.current), 600);
        return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [outroCompleted]);

    // 爆散フェーズでSE再生
    React.useEffect(() => {
        if (outroPhase === 'explode') {
            playSE('explosion.mp3', 0.6);
        }
    }, [outroPhase, playSE]);

    // マーカー表示時にSE再生（ドラッグ中かつ新しいターゲットにホバーした時）
    const markerHoveredRef = React.useRef<any>(null);
    React.useEffect(() => {
        if (dragState && hoveredTarget && !markerHoveredRef.current) {
            // 新しくマーカーが表示された
            playSE('Buon.mp3', 0.25);
        } else if (dragState && hoveredTarget && markerHoveredRef.current) {
            // 別のターゲットにホバーした
            const prev = markerHoveredRef.current;
            if (prev.instanceId !== hoveredTarget.instanceId ||
                prev.index !== hoveredTarget.index ||
                prev.playerId !== hoveredTarget.playerId) {
                playSE('Buon.mp3', 0.25);
            }
        }
        markerHoveredRef.current = hoveredTarget;
    }, [hoveredTarget, dragState, playSE]);

    const bgmRef = React.useRef<HTMLAudioElement | null>(null);

    // BGM Management
    React.useEffect(() => {
        localStorage.setItem('audioSettings', JSON.stringify(audioSettings));
        if (bgmRef.current) {
            bgmRef.current.volume = audioSettings.bgmEnabled ? audioSettings.bgm : 0;
            if (!audioSettings.bgmEnabled) {
                bgmRef.current.pause();
            } else if (bgmRef.current.paused) {
                bgmRef.current.play().catch(e => console.warn("Auto-play prevented", e));
            }
        }
    }, [audioSettings]);
    const [showMenu, setShowMenu] = React.useState(false);
    const [showHelp, setShowHelp] = React.useState(false);

    // 降参処理
    const handleSurrender = React.useCallback(() => {
        if (isSpectator) return;
        console.log('[GameScreen] handleSurrender called', {
            gameMode,
            currentPlayerId,
            isHost,
            adapterExists: !!adapter
        });
        setShowMenu(false);

        // Task 4: ランクマッチでの降参タイムスタンプを保存（不正対策）
        if (gameMode === 'RANKED_MATCH') {
            const surrenderTimestampsKey = 'rankedSurrenderTimestamps';
            const existingData = localStorage.getItem(surrenderTimestampsKey);
            let timestamps: number[] = [];
            try {
                timestamps = existingData ? JSON.parse(existingData) : [];
            } catch (e) {
                console.error('[GameScreen] Failed to parse surrender timestamps, resetting:', e);
                timestamps = [];
            }
            timestamps.push(Date.now());
            // 10分より古いタイムスタンプは削除
            const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
            const recentTimestamps = timestamps.filter(t => t > tenMinutesAgo);
            localStorage.setItem(surrenderTimestampsKey, JSON.stringify(recentTimestamps));
            console.log(`[GameScreen] Surrender recorded. Recent surrenders in 10min: ${recentTimestamps.length}`);

            // 3回以上降参した場合、クールダウン開始
            if (recentTimestamps.length >= 3) {
                const cooldownEndTime = Date.now() + 5 * 60 * 1000; // 5分間のクールダウン
                localStorage.setItem('rankedSurrenderCooldownEnd', cooldownEndTime.toString());
                console.log('%c[GameScreen] Surrender cooldown activated until:', 'background: #ff0000; color: #ffffff;', new Date(cooldownEndTime).toLocaleTimeString());
            }
        }

        if (spectatorHub) hostSurrenderedRef.current = true;
        sendBattleAction({ type: 'CONCEDE', playerId: currentPlayerId });
    }, [isSpectator, gameMode, adapter, currentPlayerId, isHost, spectatorHub, sendBattleAction]);

    const [isHandExpanded, setIsHandExpanded] = React.useState(false);
    const handJustExpandedRef = React.useRef(false); // 手札を展開した直後かどうか
    // 観戦で手札を見せる部屋: 上の側の手札も、押すと大きく広げて見られる
    const [isOpponentHandExpanded, setIsOpponentHandExpanded] = React.useState(false);
    // 手札を広げる・閉じる音
    const handExpandedSeRef = React.useRef(isHandExpanded);
    React.useEffect(() => {
        if (handExpandedSeRef.current === isHandExpanded) return;
        handExpandedSeRef.current = isHandExpanded;
        sfx('card.mp3', 0.5);
    }, [isHandExpanded, sfx]);
    const opponentHandExpandedSeRef = React.useRef(isOpponentHandExpanded);
    React.useEffect(() => {
        if (opponentHandExpandedSeRef.current === isOpponentHandExpanded) return;
        opponentHandExpandedSeRef.current = isOpponentHandExpanded;
        sfx('card.mp3', 0.5);
    }, [isOpponentHandExpanded, sfx]);

    // --- Board Stability Helper ---
    const [shake, setShake] = React.useState<{ cls: string; strength: number } | null>(null); // 画面の揺れ（既存3段階・ダメージ5段階）

    const [targetingState, setTargetingState] = React.useState<{
        type: 'PLAY' | 'EVOLVE';
        sourceIndex: number; // Actual board index for engine processing
        sourceInstanceId?: string; // Card instance ID for accurate lookup
        sourceVisualIndex?: number; // Visual board index for animation position
        useSep?: boolean;
        allowedTargetPlayerId?: string; // Validated target side
        allowLeader?: boolean; // SELECT_ENEMY_OR_LEADER: 相手リーダーも選べる
        ignoreHidden?: boolean; // 隠密・オーラを持つ相手も選べる（デッドリーサークル）
        excludeInstanceId?: string; // For SELECT_OTHER_ALLY_FOLLOWER - exclude source card from valid targets
        multi?: MultiSelection; // 対象を複数選ぶ効果: 選んだ順・数の範囲
        steps?: AbilityEffect[]; // targetSlot 方式: 段階ごとに対象を選ぶ効果（味方→相手 等）
        pickedIds?: string[]; // targetSlot 方式: ここまでに選んだ instanceId
    } | null>(null);
    const lastStatFxSeqRef = React.useRef(0);
    const setHpSuppressedRef = React.useRef<Map<string, number>>(new Map());

    // Refs
    // const handRef = React.useRef<HTMLDivElement>(null); // Removed unused ref
    const boardRef = React.useRef<HTMLDivElement>(null);
    const opponentLeaderRef = React.useRef<HTMLDivElement>(null);
    const opponentBoardRefs = React.useRef<(HTMLDivElement | null)[]>([]);
    const playerBoardRefs = React.useRef<(HTMLDivElement | null)[]>([]);
    const playerLeaderRef = React.useRef<HTMLDivElement>(null);

    // --- Damage Tracking Logic ---
    const [damageNumbers, setDamageNumbers] = React.useState<{ id: number, value: string | number, amount: number, x: number, y: number, kind: DamageKind }[]>([]);
    const [damageWhiteouts, setDamageWhiteouts] = React.useState<number[]>([]);

    // --- Battle Statistics Tracking ---
    const prevLeaderHPRef = React.useRef<{ player: number, opponent: number }>({ player: 20, opponent: 20 });
    const prevBoardCountRef = React.useRef<{ player: number, opponent: number }>({ player: 0, opponent: 0 });

    React.useEffect(() => {
        if (!player || !opponent) return;

        // Track damage dealt to opponent's leader
        const opponentHPDiff = prevLeaderHPRef.current.opponent - opponent.hp;
        if (opponentHPDiff > 0) {
            setBattleStats(prev => ({
                ...prev,
                damageDealtToOpponent: prev.damageDealtToOpponent + opponentHPDiff
            }));
        }

        // Track damage received from opponent
        const playerHPDiff = prevLeaderHPRef.current.player - player.hp;
        if (playerHPDiff > 0) {
            setBattleStats(prev => ({
                ...prev,
                damageReceivedFromOpponent: prev.damageReceivedFromOpponent + playerHPDiff
            }));
        }

        // Track followers destroyed (opponent's board decreased = our kills)
        const opponentBoardDiff = prevBoardCountRef.current.opponent - (opponent.board?.filter(c => c).length || 0);
        if (opponentBoardDiff > 0) {
            setBattleStats(prev => ({
                ...prev,
                followersDestroyed: prev.followersDestroyed + opponentBoardDiff
            }));
        }

        // Track our followers destroyed
        const playerBoardDiff = prevBoardCountRef.current.player - (player.board?.filter(c => c).length || 0);
        if (playerBoardDiff > 0) {
            setBattleStats(prev => ({
                ...prev,
                myFollowersDestroyed: prev.myFollowersDestroyed + playerBoardDiff
            }));
        }

        // Update refs
        prevLeaderHPRef.current = { player: player.hp, opponent: opponent.hp };
        prevBoardCountRef.current = {
            player: player.board?.filter(c => c).length || 0,
            opponent: opponent.board?.filter(c => c).length || 0
        };
    }, [player?.hp, opponent?.hp, player?.board?.length, opponent?.board?.length]);

    // --- Effect Queue Processing ---
    const effectTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    // BGM Selection with Non-Repeating Logic
    const lastBgmKey = 'lastPlayedBgm';
    // 曲の組は src/audio/bgmCatalog.ts。配信モードでは Content ID ありの曲を除いた組から選ぶ（空なら null = 無音）
    const selectBgm = React.useCallback((className: string, streamingMode: boolean) => {
        const pool = battleBgmPool(className, streamingMode);
        const selected = pickBgm(pool, sessionStorage.getItem(lastBgmKey), Math.random());
        if (selected) sessionStorage.setItem(lastBgmKey, selected.file);
        return selected;
    }, []);

    const [bgmLoadedForClass, setBgmLoadedForClass] = React.useState<string | null>(null);
    // 今流している曲のファイル名（null = 無音）。差し替えた時に再生の effect を走らせる
    const [bgmTrackFile, setBgmTrackFile] = React.useState<string | null>(null);

    // Host: send the actions the reducer queued, then the effects resolved under the latest one.
    // Each ACTION carries how many effects were resolved before it, so a late effect notice cannot be skipped.
    const sentOutboxRef = useRef(0);
    const sentEffectsRef = useRef({ action: 0, effect: 0 });
    useEffect(() => () => clearTimeout(effectTimeoutRef.current ?? undefined), []);
    useEffect(() => {
        if (!isHost || gameMode === 'CPU') return;
        const online = !!adapter?.isConnected();
        for (const entry of unsentOutbox(gameState.netOutbox, sentOutboxRef.current)) {
            sentOutboxRef.current = entry.sequence;
            sentEffectsRef.current = { action: entry.sequence, effect: 0 };
            if (online) adapter!.send({
                type: 'ACTION', payload: entry.action, sequence: entry.sequence,
                effectsBefore: entry.effectsBefore, request: entry.request,
            });
        }
        const action = gameState.actionSequence;
        const through = gameState.effectSequence ?? 0;
        if (action === undefined) return;
        if (sentEffectsRef.current.action !== action) sentEffectsRef.current = { action, effect: 0 };
        if (through <= sentEffectsRef.current.effect) return;
        sentEffectsRef.current.effect = through;
        if (online) adapter!.send({ type: 'BATTLE_EFFECTS', sequence: action, through });
    }, [gameState, adapter, isHost, gameMode]);
    // Host: tell the guest the final result once (after the actions and effects that led to it).
    useEffect(() => {
        if (!isHost || gameMode === 'CPU' || !gameState.winnerId || !adapter?.isConnected()) return;
        const key = roundVersionRef.current + ':' + gameState.winnerId;
        if (sentResultRef.current === key) return;
        sentResultRef.current = key;
        adapter.send(buildGameResultMessage(gameState, gameState.actionSequence ?? 0));
    }, [gameState.winnerId, gameState.actionSequence, gameState.winReason, gameState.turnCount, adapter, isHost, gameMode]);

    React.useEffect(() => {
        // Debug: Log pending effects state
        console.log(`[PendingEffects] useEffect fired. isProcessingEffect=${isProcessingEffect}, pendingEffects.length=${gameState.pendingEffects?.length || 0}, gameMode=${gameMode}`);

        // 観戦者は効果を解決しない（写しの pendingEffects は常に空。ホストが解決した結果が写しで届く）
        if (isJoinSide || isSpectator) return;
        if (gameState.winnerId) {
            clearTimeout(effectTimeoutRef.current ?? undefined);
            effectTimeoutRef.current = null;
            processingHandledRef.current = null;
            if (isProcessingEffectRef.current) {
                isProcessingEffectRef.current = false;
                setIsProcessingEffect(false);
            }
            if (animatingCardsRef.current.length) setAnimatingCards([]);
            return;
        }

        // If we're already busy with an animation, wait for the timeout/callback to clear it
        if (isProcessingEffect) {
            console.log('[PendingEffects] Early return: isProcessingEffect=true');
            return;
        }

        const current = gameState.pendingEffects?.[0];
        if (!current) {
            processingHandledRef.current = null;
            clearTimeout(effectTimeoutRef.current ?? undefined);
            effectTimeoutRef.current = null;
            return;
        }
        if (processingHandledRef.current === current) return;
        processingHandledRef.current = current;

        setIsProcessingEffect(true);
        isProcessingEffectRef.current = true;
        const resolveEffects = (effects: GameState['pendingEffects']) => {
            const state = gameStateRef.current;
            if (state.pendingEffects[0] !== current || state.winnerId) return;
            effects.forEach(expected => dispatch({ type: 'EFFECT_RESOLUTION', expected }));
        };

        try {
            // case A: GENERATE_CARD with animation - batch process consecutive GENERATE_CARDs from same source
            if (current.effect.type === 'GENERATE_CARD' && current.effect.targetCardId) {
                // Collect all consecutive GENERATE_CARD effects from the same source
                const generateEffects = [current];
                const pendingEffects = gameState.pendingEffects || [];
                for (let i = 1; i < pendingEffects.length; i++) {
                    const nextEffect = pendingEffects[i];
                    if (nextEffect.effect.type === 'GENERATE_CARD' &&
                        nextEffect.sourceCard.id === current.sourceCard.id &&
                        nextEffect.sourcePlayerId === current.sourcePlayerId) {
                        generateEffects.push(nextEffect);
                    } else {
                        break; // Stop at first non-matching effect
                    }
                }

                // Calculate card positions for simultaneous display
                const cardWidth = 120;
                const cardGap = 20;
                const totalWidth = generateEffects.length * cardWidth + (generateEffects.length - 1) * cardGap;
                const startOffset = -(totalWidth - cardWidth) / 2;

                const isForPlayer = current.sourcePlayerId === currentPlayerId;
                const flyTargetX = isForPlayer ? window.innerWidth - 200 * scale : 200 * scale;
                const flyTargetY = isForPlayer ? window.innerHeight - 100 * scale : 100 * scale;

                // Create all animating cards with X offsets
                const newAnimatingCards = generateEffects.map((eff, idx) => {
                    const cardDef = getCardDefinition(eff.effect.targetCardId!);
                    const generatedCost = eff.effect.generatedCost;
                    return {
                        card: (cardDef && generatedCost !== undefined ? { ...cardDef, cost: generatedCost } : cardDef)!,
                        status: 'APPEAR' as const,
                        targetX: flyTargetX,
                        targetY: flyTargetY,
                        xOffset: startOffset + idx * (cardWidth + cardGap)
                    };
                }).filter(c => c.card); // Filter out undefined cards

                if (newAnimatingCards.length > 0) {
                    setAnimatingCards(newAnimatingCards);

                    if (effectTimeoutRef.current) clearTimeout(effectTimeoutRef.current);
                    effectTimeoutRef.current = setTimeout(() => {
                        setAnimatingCards(prev => prev.map(c => ({ ...c, status: 'FLY' as const })));
                        effectTimeoutRef.current = setTimeout(() => {
                            setAnimatingCards([]);
                            setIsProcessingEffect(false);
                            isProcessingEffectRef.current = false;
                            resolveEffects(generateEffects);
                            effectTimeoutRef.current = null;
                        }, 600);
                    }, 800); // Reduced from 1000ms for snappier feel
                    return;
                }
            }

            // case B: Visual Effects (Damage, Destroy, Heal, Buff)
            const isDamageEffect = current.effect.type === 'DAMAGE' || current.effect.type === 'AOE_DAMAGE' || current.effect.type === 'RANDOM_DAMAGE' || current.effect.type === 'RANDOM_DAMAGE_BY_TURN';
            const isDestroyEffect = current.effect.type === 'DESTROY' || current.effect.type === 'RANDOM_DESTROY'
                || current.effect.targetType === 'HIGHEST_ATTACK_ENEMY_FOLLOWER';
            const isHealEffect = current.effect.type === 'HEAL_LEADER';
            const isSetHpEffect = current.effect.type === 'RANDOM_SET_HP';
            const isSetMaxHpEffect = current.effect.type === 'SET_MAX_HP' ||
                (current.effect.type === 'SET_LEADER_HP' && current.effect.targetType === 'OPPONENT');
            const isSummonEffect = current.effect.type === 'SUMMON_CARD' || current.effect.type === 'SUMMON_CARD_RUSH';
            const isSummonBuffedEffect = current.effect.type === 'VISUAL_BUFF_ONLY';
            const isBuffEffectType = current.effect.type === 'BUFF_STATS' || current.effect.type === 'COMBO_BUFF_SELF';
            const isTransformEffect = current.effect.type === 'TRANSFORM';
            const isSelfEvolveEffect = current.effect.type === 'SELF_EVOLVE'
                && gameState.players[current.sourcePlayerId].board.some(c => c?.instanceId === (current.sourceCard as any).instanceId && !c?.hasEvolved);

            const delay = (isHealEffect || isSummonEffect || isSummonBuffedEffect || isBuffEffectType) ? 600 : 50;
            // yoRuka の効果の破壊は、登場時が闇の一太刀、超進化時が次元斬
            const cutTheme: CutTheme | undefined = !isDestroyEffect || defIdOf(current.sourceCard) !== 'c_yoruka' ? undefined
                : current.effect.type === 'RANDOM_DESTROY' ? 'SPACE_CUT' : 'DARK_CUT';

            if (isDamageEffect) {
                // カードの攻撃エフェクト（割り当ての表 src/fx/cardFxOverrides.ts → 無ければ attackEffectType）
                let effectType = attackFxOf(current.sourceCard, 'SLASH');

                // Card-specific effect overrides for evolve triggers
                // ありす (c_alice): 進化時のダメージエフェクトはWATER
                if ((current.sourceCard as any).id === 'c_alice' && current.effect.targetType === 'SELECT_FOLLOWER') {
                    effectType = 'WATER';
                }

                const targetPid = current.sourcePlayerId === currentPlayerId ? opponentPlayerId : currentPlayerId;
                const vBoard = targetPid === currentPlayerId ? visualPlayerBoard : visualOpponentBoard;

                if (current.effect.type === 'AOE_DAMAGE') {
                    const oppBoard = gameState.players[targetPid].board;
                    oppBoard.forEach((c) => {
                        if (c) {
                            const vIdx = vBoard.findIndex(v => v?.instanceId === c.instanceId);
                            if (vIdx !== -1) playEffectWithSync(effectType, targetPid, vIdx, c.instanceId);
                        }
                    });
                } else if ((current as any).targetIds && (current as any).targetIds.length > 0) {
                    // RANDOM_DAMAGE / RANDOM_DAMAGE_BY_TURN: targetIdsに基づいてエフェクト再生
                    const targetIds = (current as any).targetIds as string[];
                    console.log(`[GameScreen] ${current.effect.type}: Playing effect for ${targetIds.length} targets:`, targetIds);
                    console.log(`[GameScreen] vBoard instanceIds:`, vBoard.map(v => v?.instanceId));
                    if (current.effect.type === 'RANDOM_DAMAGE_BY_TURN') {
                        // RANDOM_DAMAGE_BY_TURN: 高速エフェクト再生（発数が多いほど間隔を縮める）
                        const interval = rapidDamageInterval(targetIds.length);
                        targetIds.forEach((tid: string, i: number) => {
                            setTimeout(() => {
                                const vIdx = vBoard.findIndex(v => v?.instanceId === tid);
                                console.log(`[GameScreen] RANDOM_DAMAGE_BY_TURN: tid=${tid}, vIdx=${vIdx}`);
                                if (vIdx !== -1) playEffectWithSync(effectType, targetPid, vIdx, tid);
                            }, i * interval);
                        });
                    } else {
                        // RANDOM_DAMAGE: 全ターゲットに同時にエフェクト再生
                        targetIds.forEach((tid: string) => {
                            const vIdx = vBoard.findIndex(v => v?.instanceId === tid);
                            console.log(`[GameScreen] RANDOM_DAMAGE: tid=${tid}, vIdx=${vIdx}`);
                            if (vIdx !== -1) playEffectWithSync(effectType, targetPid, vIdx, tid);
                        });
                    }
                } else if (current.effect.type === 'RANDOM_DAMAGE' || current.effect.type === 'RANDOM_DAMAGE_BY_TURN') {
                    // RANDOM_DAMAGE/RANDOM_DAMAGE_BY_TURN: targetIdsがない場合はスキップ（エンジン側で事前計算されるべき）
                    console.warn(`[GameScreen] ${current.effect.type} effect without targetIds - skipping visual effect. current:`, current);
                } else if (current.effect.targetType === 'OPPONENT' || current.targetId === ENEMY_LEADER_TARGET_ID) {
                    // OPPONENT or SELECT_ENEMY_OR_LEADER targeting enemy leader - play effect on leader
                    playEffectWithSync(effectType, targetPid, -1); // -1 indicates leader
                } else if (current.effect.targetType === 'SELF') {
                    // 自分のリーダーへのダメージ（ユウリ-NT・まささん・ツカサ）
                    playEffectWithSync(effectType, current.sourcePlayerId, -1);
                } else if (current.targetId) {
                    // 実際の盤面から既に消滅している対象（1発目で倒れた相手等）には演出も待ち時間も挟まず即解決する
                    const liveTarget = gameState.players[targetPid].board.some(c => c?.instanceId === current.targetId);
                    if (!liveTarget && (current.effect.targetType === 'SELECT_FOLLOWER' || current.effect.targetType === 'SELECT_ENEMY_OR_LEADER')) {
                        if (effectTimeoutRef.current) clearTimeout(effectTimeoutRef.current);
                        resolveEffects([current]);
                        processingHandledRef.current = null;
                        setIsProcessingEffect(false);
                        isProcessingEffectRef.current = false;
                        effectTimeoutRef.current = null;
                        return;
                    }
                    const vIdx = vBoard.findIndex(v => v?.instanceId === current.targetId);
                    if (vIdx !== -1) playEffectWithSync(effectType, targetPid, vIdx, current.targetId);
                }
            } else if (isDestroyEffect) {
                // カードの攻撃エフェクト（割り当ての表 → 無ければ attackEffectType、どちらも無ければ IMPACT）
                const effectType = cutTheme ?? attackFxOf(current.sourceCard, 'IMPACT');

                const isAllyDestroy = current.effect.targetType === 'SELECT_ALLY_FOLLOWER' || current.effect.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
                const targetPid = isAllyDestroy ? current.sourcePlayerId : (current.sourcePlayerId === currentPlayerId ? opponentPlayerId : currentPlayerId);
                const vBoard = targetPid === currentPlayerId ? visualPlayerBoard : visualOpponentBoard;

                if (current.effect.targetType === 'ALL_OTHER_FOLLOWERS') {
                    // Board clear visual
                    vBoard.forEach((v, vIdx) => {
                        if (v && v.instanceId !== (current.sourceCard as any).instanceId) {
                            playEffectWithSync(effectType, targetPid, vIdx, v.instanceId);
                        }
                    });
                    // Also play effect on own board (かすが destroys ALL followers)
                    const selfPid = current.sourcePlayerId;
                    const selfBoard = selfPid === currentPlayerId ? visualPlayerBoard : visualOpponentBoard;
                    selfBoard.forEach((v, vIdx) => {
                        if (v && v.instanceId !== (current.sourceCard as any).instanceId) {
                            playEffectWithSync(effectType, selfPid, vIdx, v.instanceId);
                        }
                    });
                    triggerShake();
                } else if ((current as any).targetIds) {
                    (current as any).targetIds.forEach((tid: string) => {
                        const vIdx = vBoard.findIndex(v => v?.instanceId === tid);
                        if (vIdx !== -1) playEffectWithSync(effectType, targetPid, vIdx, tid);
                    });
                } else if (current.targetId) {
                    // 実際の盤面から既に消滅している対象（1発目で倒れた相手等）には演出も待ち時間も挟まず即解決する
                    const liveTarget = gameState.players[targetPid].board.some(c => c?.instanceId === current.targetId);
                    if (!liveTarget && (current.effect.targetType === 'SELECT_FOLLOWER' || current.effect.targetType === 'SELECT_ENEMY_OR_LEADER' || isAllyDestroy)) {
                        if (effectTimeoutRef.current) clearTimeout(effectTimeoutRef.current);
                        resolveEffects([current]);
                        processingHandledRef.current = null;
                        setIsProcessingEffect(false);
                        isProcessingEffectRef.current = false;
                        effectTimeoutRef.current = null;
                        return;
                    }
                    const vIdx = vBoard.findIndex(v => v?.instanceId === current.targetId);
                    if (vIdx !== -1) playEffectWithSync(effectType, targetPid, vIdx, current.targetId);
                }
            } else if (isHealEffect) {
                // Trigger HEAL visual effect for leader recovery
                const targetPid = current.sourcePlayerId; // HEAL_LEADER heals source
                playEffectWithSync('HEAL', targetPid);
            } else if (isSetMaxHpEffect) {
                // 天下布舞・ファイナルキャノン: RAY effect on opponent leader。自分のリーダー（双疾風の超進化）は回復の見た目
                if (current.effect.targetType === 'SELF') {
                    playEffectWithSync('HEAL', current.sourcePlayerId);
                } else {
                    const targetPid = current.sourcePlayerId === currentPlayerId ? opponentPlayerId : currentPlayerId;
                    playEffectWithSync('RAY', targetPid, -1); // -1 indicates leader
                    triggerShake();
                }
            }

            // case C: BUFF_STATS / RALLY / COMBO / SET_HP はエンジンの statFxEvents を元に解決後再生（二重再生防止）
            // case D: VISUAL_BUFF_ONLY - 召喚後にバフエフェクト表示（視覚エフェクトのみ、実際のバフは召喚時に適用済み）
            if (isSummonBuffedEffect) {
                const atkBuff = current.effect.value ?? 0;
                const hpBuff = current.effect.value2 ?? 0;
                const targetPid = current.sourcePlayerId;
                const summonedCard = current.sourceCard as any;

                // 少し遅延させて、カードが画面に表示されてからバフエフェクトを表示
                setTimeout(() => {
                    const vBoard = targetPid === currentPlayerId ? visualPlayerBoard : visualOpponentBoard;
                    if (summonedCard?.instanceId) {
                        const vIdx = vBoard.findIndex(v => v?.instanceId === summonedCard.instanceId);
                        if (vIdx !== -1) {
                            playBuffEffectWithSync(targetPid, vIdx, atkBuff, hpBuff, summonedCard.instanceId);
                        }
                    }
                }, 300); // カードが表示されてからバフエフェクトを表示
            }

            if (effectTimeoutRef.current) clearTimeout(effectTimeoutRef.current);

            // Timeline:
            // 0ms: Animation Starts
            // 700ms: Impact / Damage Applied (Gap is zero relative to impact)
            // 1400ms: Done / Next Effect (700ms pause after damage)
            // RANDOM_DAMAGE_BY_TURN: ターン数分のダメージを高速処理（300ms間隔）
            const isDamageOrDestroy = isDamageEffect || isDestroyEffect || isSetHpEffect || isSetMaxHpEffect;
            const isRapidDamage = current.effect.type === 'RANDOM_DAMAGE_BY_TURN';
            const targetCount = isRapidDamage ? ((current as any).targetIds?.length || gameState.turnCount) : 1;
            // RANDOM_DAMAGE_BY_TURN: 最終打の演出の後に解決する（間隔 × 発数 + 余裕300ms）。途中で切らない
            const rapidDamageDelay = isRapidDamage ? (targetCount * rapidDamageInterval(targetCount) + 300) : 0;
            const stateUpdateDelay = isRapidDamage ? rapidDamageDelay : cutTheme && (current.targetId || current.targetIds?.length) ? CUT_SPLIT_MS[cutTheme] : (isDamageOrDestroy ? 700 : delay);
            const postActionDelay = isRapidDamage ? 200 : (isDamageOrDestroy ? 700 : isTransformEffect ? 650 : isSelfEvolveEffect ? SELF_EVOLVE_MS : 0); // 変化・効果での進化は、見せ終えてから次へ

            effectTimeoutRef.current = setTimeout(() => {
                resolveEffects([current]);

                if (postActionDelay > 0) {
                    effectTimeoutRef.current = setTimeout(() => {
                        setIsProcessingEffect(false);
                        isProcessingEffectRef.current = false;
                        effectTimeoutRef.current = null;
                    }, postActionDelay);
                } else {
                    setIsProcessingEffect(false);
                    isProcessingEffectRef.current = false;
                    effectTimeoutRef.current = null;
                }
            }, stateUpdateDelay);
        } catch (error) {
            console.warn('[GameScreen] Resolving effect after animation error', current.effect.type, error);
            clearTimeout(effectTimeoutRef.current ?? undefined);
            effectTimeoutRef.current = null;
            setAnimatingCards([]);
            setIsProcessingEffect(false);
            isProcessingEffectRef.current = false;
            resolveEffects([current]);
        }
    }, [gameState.pendingEffects, gameState.winnerId, isProcessingEffect, currentPlayerId, opponentPlayerId, gameMode, connected, adapter, isJoinSide, isHost]);

    // 効果処理が何らかの理由で解放されない場合の保険（進行不能防止）
    React.useEffect(() => {
        if (isJoinSide || isSpectator || gameState.winnerId || !isProcessingEffect) return;
        const head = gameState.pendingEffects?.[0];
        if (!head) return;
        const isRapid = head.effect.type === 'RANDOM_DAMAGE_BY_TURN';
        const count = isRapid ? (head.targetIds?.length || gameState.turnCount) : 1;
        const waitMs = isRapid ? Math.max(6000, count * rapidDamageInterval(count) + 3500) : 6000;
        const watchdog = setTimeout(() => {
            if (gameStateRef.current.winnerId || gameStateRef.current.pendingEffects?.[0] !== head) return;
            console.warn('[PendingEffects] Watchdog triggered, forcing resolution:', head.effect.type);
            clearTimeout(effectTimeoutRef.current ?? undefined);
            effectTimeoutRef.current = null;
            processingHandledRef.current = null;
            isProcessingEffectRef.current = false;
            setIsProcessingEffect(false);
            setAnimatingCards([]);
            dispatch({ type: 'EFFECT_RESOLUTION', expected: head });
        }, waitMs);
        return () => clearTimeout(watchdog);
    }, [isJoinSide, isSpectator, gameState.winnerId, gameState.pendingEffects, gameState.turnCount, isProcessingEffect, dispatch]);

    // 連撃（RANDOM_DAMAGE_BY_TURN）の最終打の予定時刻。ターン終了の 3 秒の保険はここまで待つ（ホスト・ゲスト共通）
    const rapidDamageUntilRef = useRef(0);
    const rapidDamageHeadRef = useRef<unknown>();
    React.useEffect(() => {
        const head = gameState.pendingEffects?.[0];
        if (!head || head === rapidDamageHeadRef.current || head.effect.type !== 'RANDOM_DAMAGE_BY_TURN') return;
        rapidDamageHeadRef.current = head;
        const count = head.targetIds?.length || gameState.turnCount;
        // 解決までの時間（間隔 × 発数 + 300ms）＋解決後の 200ms＋余裕 500ms
        rapidDamageUntilRef.current = Date.now() + count * rapidDamageInterval(count) + 300 + 200 + 500;
    }, [gameState.pendingEffects, gameState.turnCount]);

    // --- ターン開始の告知: 帯（操作は止めない）・音・PP の丸が 1 個ずつ灯る ---
    const [turnBanner, setTurnBanner] = React.useState<{ key: string, mine: boolean, owner?: string } | null>(null);
    // 観戦で視点を切り替えた時は、今のターンの帯を出し直さない
    const announcedTurnRef = React.useRef(spectate?.resume ? `0:${gameState.turnCount}:${gameState.activePlayerId}` : '');
    React.useEffect(() => {
        if (!timerStarted || gameState.winnerId) return;
        const key = `${roundVersionRef.current}:${gameState.turnCount}:${gameState.activePlayerId}`;
        if (announcedTurnRef.current === key) return;
        announcedTurnRef.current = key;
        const mine = gameState.activePlayerId === currentPlayerId;
        setTurnBanner({ key, mine, owner: gameState.players[gameState.activePlayerId]?.name });
        // 相手のターンの音は、自分のターンの音より大きく
        sfx(mine ? 'turn_start' : 'turn_start_opp', mine ? 0.55 : 0.65);
        // PP の丸が灯り始める頃に
        if (mine) sfx('pp_gain', 0.45, { delay: 200 });
    }, [timerStarted, gameState.turnCount, gameState.activePlayerId, gameState.winnerId, currentPlayerId, sfx]);
    // PP の丸: ターンが始まると左から 50ms ずつ灯る（key を変えて動きをやり直す）
    const ppIgnite = (ownerId: string, index: number, filled: boolean) => (
        filled && turnBanner && (turnBanner.mine === (ownerId === currentPlayerId))
            ? { key: `${turnBanner.key}:${index}`, className: 'bfx-pp-ignite', delay: `${150 + index * 50}ms` }
            : { key: String(index), className: undefined, delay: undefined }
    );

    // Turn Notification Check
    React.useEffect(() => {
        // Only show when it's the current local player's turn to act
        if (gameState.activePlayerId !== currentPlayerId) return;

        const isFirstPlayer = currentPlayerId === gameState.firstPlayerId;
        const turn = gameState.turnCount;

        // Shadowverse standard:
        // First Player (P1): Evolve Turn 5, Super Evolve Turn 7
        // Second Player (P2): Evolve Turn 4, Super Evolve Turn 6
        const unlockEvolveTurn = isFirstPlayer ? 5 : 4;
        const unlockSuperEvolveTurn = isFirstPlayer ? 7 : 6;

        // Show ONLY on the exact turn it becomes available
        if (turn === unlockSuperEvolveTurn) {
            if (notifiedTurn === turn) return;
            setTimeout(() => setTurnNotification('SUPER_EVOLVE_READY'), EVOLVE_NOTICE_DELAY);
            setNotifiedTurn(turn);
            setTimeout(() => setTurnNotification(null), EVOLVE_NOTICE_DELAY + 2500);
        } else if (turn === unlockEvolveTurn) {
            if (notifiedTurn === turn) return;
            setTimeout(() => setTurnNotification('EVOLVE_READY'), EVOLVE_NOTICE_DELAY);
            setNotifiedTurn(turn);
            setTimeout(() => setTurnNotification(null), EVOLVE_NOTICE_DELAY + 2500);
        }
    }, [gameState.turnCount, gameState.activePlayerId, currentPlayerId, notifiedTurn, gameState.firstPlayerId]);

    const prevPlayersRef = React.useRef<Record<string, Player>>(gameState.players); // Initial State

    // カードの効果で進化した（SELF_EVOLVE）: 盤面の上で光って回る。盤面の表示が変わる前に始める
    const selfEvolvePrevRef = React.useRef(gameState.players);
    React.useLayoutEffect(() => {
        const prevPlayers = selfEvolvePrevRef.current;
        selfEvolvePrevRef.current = gameState.players;
        const evolved = Object.keys(gameState.players).flatMap(pid => gameState.players[pid].board.filter((c): c is BoardCard =>
            !!c?.selfEvolved && !!c.hasEvolved && !!prevPlayers[pid]?.board.some(p => p?.instanceId === c.instanceId && !p.hasEvolved)));
        if (!evolved.length) return;
        const ids = evolved.map(c => c.instanceId);
        setSelfEvolvingIds(list => [...list, ...ids]);
        playSE('magic_charge.mp3', 0.5);
        fxLater(SELF_EVOLVE_SPIN_MS, () => playSE('fon.mp3', 0.7));
        fxLater(SELF_EVOLVE_LAND_MS, () => playSE('gan.mp3', 0.4));
        fxLater(SELF_EVOLVE_REVEAL_MS, () => {
            playSE('kirakira.mp3', 0.5);
            evolved.forEach(c => playCardVoice(c, c.selfEvolved === 'SUPER_EVOLVE' ? 'superEvolve' : 'evolve', audioSettingsRef.current));
        });
        fxLater(SELF_EVOLVE_MS, () => setSelfEvolvingIds(list => list.filter(id => !ids.includes(id))));
    }, [gameState.players]);

    // Detect Special Summons (cards appearing on board not from hand)
    React.useEffect(() => {
        const prevPlayers = prevPlayersRef.current;
        const newSummonIds = new Set<string>();
        let changed = false;

        Object.keys(gameState.players).forEach(pid => {
            const currPlayer = gameState.players[pid];
            const prevPlayer = prevPlayers[pid];
            if (!prevPlayer) return;

            const prevBoardIds = new Set(prevPlayer.board.filter(c => c).map(c => (c as any).instanceId));
            const prevHandIds = new Set(prevPlayer.hand.filter(c => c).map(c => (c as any).instanceId));

            currPlayer.board.forEach(card => {
                if (!card) return;
                const instanceId = (card as any).instanceId;
                if (card.transformedFrom && prevBoardIds.has(card.transformedFrom.id)) { changed = true; return; } // 変化は登場とは別の見せ方
                if (!prevBoardIds.has(instanceId) && !prevHandIds.has(instanceId)) {
                    newSummonIds.add(instanceId);
                }
            });
        });

        if (changed) {
            fxLater(200, () => { playSE('boyon.mp3', 0.6); playSE('kirakira.mp3', 0.4); });
        }
        if (newSummonIds.size > 0) {
            setSummonedCardIds(prev => {
                const merged = new Set([...prev, ...newSummonIds]);
                return merged;
            });
            const timer = setTimeout(() => {
                setSummonedCardIds(new Set());
            }, 1000);
            return () => clearTimeout(timer);
        }
    }, [gameState.players]);

    // エンジンの解決結果（statFxEvents）からバフ／デバフ／連携／コンボ／HP変更の演出を再生。
    // prevPlayersRef のダメージ数字検出より先に動かして、SET_HP（amandava 等）の赤数字重複を抑止する。
    React.useEffect(() => {
        const events = gameState.statFxEvents ?? [];
        if (!events.length) return;
        const unseen = events.filter(ev => ev.seq > lastStatFxSeqRef.current);
        if (!unseen.length) return;
        lastStatFxSeqRef.current = unseen[unseen.length - 1].seq;
        const now = Date.now();
        for (const ev of unseen) {
            if (ev.reason === 'SET_HP' && ev.hpDelta < 0) {
                setHpSuppressedRef.current.set(ev.targetInstanceId, now + 1500);
            }
            if (!isSpectator && (gameMode === 'CPU' || isHost)) {
                const idx = gameState.players[ev.targetPid]?.board.findIndex(c => c?.instanceId === ev.targetInstanceId) ?? -1;
                playBuffEffectWithSync(ev.targetPid, idx, ev.atkDelta, ev.hpDelta, ev.targetInstanceId);
            }
        }
    }, [gameState.statFxEvents, isSpectator, gameMode, isHost]);

    React.useEffect(() => {
        const prevPlayers = prevPlayersRef.current;
        const currentPlayers = gameState.players;
        // at = 出してよい時刻（攻撃の演出中は当たりの瞬間）。leaderPid / instanceId = 誰の数字か
        let newDamages: { id: number, value: number | string, amount: number, x: number, y: number, kind: DamageKind, at?: number, leaderPid?: string, instanceId?: string }[] = [];
        const leaderAt = (pid: string) => leaderHpHoldRef.current[pid]?.until;
        const cardAt = (instanceId: string) => fxHoldsRef.current.get(instanceId)?.stats;

        // Helper to get screen coordinates from element
        const getScreenCoordsFromElement = (el: HTMLElement) => {
            const rect = el.getBoundingClientRect();
            return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        };

        Object.keys(currentPlayers).forEach(pid => {
            const curr = currentPlayers[pid];
            const prev = prevPlayers[pid];

            // 1. Leader Damage / Heal / Shield Nullify
            if (prev && curr.hp < prev.hp) {
                const diff = prev.hp - curr.hp;
                const isMe = pid === currentPlayerId;
                const ref = isMe ? playerLeaderRef.current : opponentLeaderRef.current;

                if (ref) {
                    const coords = getScreenCoordsFromElement(ref);
                    newDamages.push({
                        id: Date.now() + Math.random(),
                        value: diff,
                        amount: diff,
                        x: coords.x,
                        y: coords.y,
                        kind: 'damage',
                        at: leaderAt(pid),
                        leaderPid: pid
                    });
                }
            } else if (prev && curr.hp > prev.hp) { // Heal Detection
                const diff = curr.hp - prev.hp;
                const isMe = pid === currentPlayerId;
                const ref = isMe ? playerLeaderRef.current : opponentLeaderRef.current;
                // ドレインの回復は、攻撃が当たる瞬間に光と音を出す（効果の回復は、効果を解く所が出す）
                const hold = leaderHpHoldRef.current[pid];
                if (hold?.drain && performance.now() < hold.until + 1500) {
                    hold.drain = false;
                    fxLater(Math.max(0, hold.until - performance.now()), () => playEffect('HEAL', pid));
                }
                if (ref) {
                    const coords = getScreenCoordsFromElement(ref);
                    newDamages.push({
                        id: Date.now() + Math.random(),
                        value: '+' + diff,
                        amount: diff,
                        x: coords.x,
                        y: coords.y,
                        kind: 'heal',
                        at: leaderAt(pid),
                        leaderPid: pid
                    });
                }
            } else if (prev && prev.leaderDamageShield && !curr.leaderDamageShield) {
                const isMe = pid === currentPlayerId;
                const ref = isMe ? playerLeaderRef.current : opponentLeaderRef.current;
                if (ref) {
                    const coords = getScreenCoordsFromElement(ref);
                    newDamages.push({
                        id: Date.now() + Math.random(),
                        value: 0,
                        amount: 0,
                        x: coords.x,
                        y: coords.y,
                        kind: 'zero',
                        at: leaderAt(pid),
                        leaderPid: pid
                    });
                }
            }

            // 2. Board Damage & Death Tracking
            // Check previous board for damage or death
            prev?.board.forEach((prevCard) => {
                if (!prevCard) return;

                // Search for this card in current board
                const currCard = curr.board.find(c => c?.instanceId === prevCard.instanceId);
                if (!currCard && curr.board.some(c => c?.transformedFrom?.id === prevCard.instanceId)) return; // 変化はダメージではない

                // 倒れたカードは演出の間だけ画面に残るので、場の並び順ではなく、画面に見えているそのカードの位置に出す
                const el = fxBodyOf(prevCard.instanceId);

                if (currCard) {
                    // Still on board. Check HP.
                    if (el) {
                        const coords = getScreenCoordsFromElement(el);

                        if (currCard.currentHealth < prevCard.currentHealth) {
                            const suppressedUntil = setHpSuppressedRef.current.get(prevCard.instanceId);
                            if (suppressedUntil && suppressedUntil > Date.now()) {
                                setHpSuppressedRef.current.delete(prevCard.instanceId);
                            } else {
                                const damage = prevCard.currentHealth - currCard.currentHealth;
                                newDamages.push({ id: Date.now() + Math.random(), value: damage, amount: damage, x: coords.x, y: coords.y, kind: 'damage', at: cardAt(prevCard.instanceId), instanceId: prevCard.instanceId });
                            }
                        } else if (currCard.currentHealth > prevCard.currentHealth) {
                            // Heal - but skip if this is from evolution (hasEvolved changed to true)
                            const isEvolution = currCard.hasEvolved && !prevCard.hasEvolved;
                            // Skip heal effect if this is from a buff (attack or maxHealth changed)
                            const isBuff = currCard.currentAttack !== prevCard.currentAttack || currCard.maxHealth !== prevCard.maxHealth;
                            if (!isEvolution && !isBuff) {
                                const heal = currCard.currentHealth - prevCard.currentHealth;
                                newDamages.push({ id: Date.now() + Math.random(), value: '+' + heal, amount: heal, x: coords.x, y: coords.y, kind: 'heal' });
                            }
                        } else if (currCard.currentHealth === prevCard.currentHealth) {
                            // HP unchanged - check if barrier was consumed or if card has damage immunity
                            const barrierConsumed = prevCard.hasBarrier && !currCard.hasBarrier;
                            // Note: IMMUNE_TO_FOLLOWER_DAMAGE doesn't consume anything, so we can't detect it here
                            // But barrier consumption can be detected
                            if (barrierConsumed) {
                                newDamages.push({ id: Date.now() + Math.random(), value: 0, amount: 0, x: coords.x, y: coords.y, kind: 'zero', at: cardAt(prevCard.instanceId), instanceId: prevCard.instanceId });
                            }
                        }
                    }
                } else {
                    // Not found -> Check Graveyard (card was destroyed)
                    const inGraveyard = curr.graveyard.find(g => (g as any).instanceId === prevCard.instanceId);

                    // If in graveyard (or just missing), assume damage if it was on board.
                    // For AoE visibility, we want to see damage numbers on dying units.
                    let damage = 0;
                    if (inGraveyard) {
                        const finalHP = (inGraveyard as any).currentHealth || 0;
                        // User Request: Show overkill damage (prevHP - finalHP)
                        if (finalHP <= 0) {
                            damage = prevCard.currentHealth - finalHP;
                        } else {
                            damage = 0; // Destroy effect, no red damage text
                        }
                    } else {
                        // Not in graveyard? Maybe banished or just missing.
                        damage = prevCard.currentHealth;
                    }

                    if (damage > 0 && el) {
                        const coords = getScreenCoordsFromElement(el);
                        newDamages.push({ id: Date.now() + Math.random(), value: damage, amount: damage, x: coords.x, y: coords.y, kind: 'damage', at: cardAt(prevCard.instanceId), instanceId: prevCard.instanceId });
                    }
                }
            });
        });

        // Add Damage Texts
        if (newDamages.length > 0) {
            const now = performance.now();
            const show = (batch: typeof newDamages, waited: boolean) => {
                // 攻撃で動いている最中のカードは、今いる位置に数字を出す
                const placed = !waited ? batch : batch.map(d => {
                    const rect = d.instanceId ? fxBodyOf(d.instanceId)?.getBoundingClientRect() : undefined;
                    return rect ? { ...d, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : d;
                });
                setDamageNumbers(prev => [...prev, ...placed]);
                // 実際に正のダメージが確定したものだけを被弾演出（揺れ・白フラッシュ・打撃音）の対象にする
                const hits = batch.filter(d => d.kind === 'damage' && d.amount > 0);
                if (hits.length === 0) return;
                const worst = Math.max(...hits.map(d => d.amount));
                const maxShake = Math.max(0, ...hits.map(d => damageShakeTier(d.amount, !!d.leaderPid))) as 0 | DamageTier;
                const hasWhiteout = hits.some(d => damageTierSpec(d.amount).whiteout);
                // 叩きつけの着弾（90ms）に合わせて揺れ・白フラッシュ（バッチ全体で1回）を発火
                fxLater(DAMAGE_SLAM_IN_MS, () => {
                    if (maxShake >= 2) triggerDamageShake(maxShake);
                    if (hasWhiteout && !reducedMotion()) {
                        setDamageWhiteouts(prev => [...prev, Date.now() + Math.random()]);
                    }
                });
                // リーダーへの被弾: 顔の赤い点滅・枠と体力の丸の揺れ・数字の弾み・重い打撃音
                hits.forEach(d => { if (d.leaderPid) leaderHit(d.leaderPid, d.amount); });
                // 数字が出る小さな打撃音（重なっても 1 回）
                if (hits.some(d => !d.leaderPid)) sfx('damage_pop', 0.4 + 0.08 * shakeTier(worst));
            };
            // 出す時刻ごとにまとめる（攻撃の演出が無ければ今すぐ）
            const batches = new Map<number, typeof newDamages>();
            newDamages.forEach(d => {
                const wait = Math.max(0, Math.round((d.at ?? 0) - now));
                batches.set(wait, [...(batches.get(wait) ?? []), d]);
            });
            batches.forEach((batch, wait) => {
                if (wait > 0) fxLater(wait, () => show(batch, true));
                else show(batch, false);
            });
        }

        prevPlayersRef.current = currentPlayers;
    }, [gameState.players, currentPlayerId, opponentPlayerId]);

    // 場に出たカードと自分の手札のカードの攻撃エフェクトの絵と音を先に読む（攻撃・呪文までに間に合わせる）
    const ownHand = gameState.players[currentPlayerId]?.hand;
    const rivalHand = gameState.players[opponentPlayerId]?.hand;
    React.useEffect(() => {
        for (const card of [...visualPlayerBoard, ...visualOpponentBoard, ...(ownHand ?? [])]) {
            if (card) warmAttackFx(attackFxOf(card as CardModel));
        }
        if ([...visualPlayerBoard, ...visualOpponentBoard, ...(ownHand ?? []), ...(rivalHand ?? [])].some(card => returnsAsSelf(card))) afterScreenFx(() => void warmReviveFx());
        // 切り札の登場は絵の準備に時間がかかるので、手札にある間に、手の空いた時に 1 つずつ
        const themes = new Set<ScreenFxTheme>([...(ownHand ?? []), ...(rivalHand ?? [])].flatMap(card => {
            const theme = entranceOf(card);
            return !theme ? [] : theme === 'GOD_AJA' ? [theme, 'DESCENT' as const] : theme === 'YORUKA' ? [theme, 'DARK_CUT' as const, 'SHADOW_SEA' as const, 'SPACE_CUT' as const] : [theme];
        }));
        // 途中から見た時など、手札に無かった yoRuka が場にいる時も、超進化の分を
        if ([...visualPlayerBoard, ...visualOpponentBoard].some(c => c && !c.hasEvolved && defIdOf(c) === 'c_yoruka')) { themes.add('SHADOW_SEA'); themes.add('SPACE_CUT'); }
        const timers = [...themes].map((theme, i) => setTimeout(() => prepareEntranceFx(theme), 350 + i * 250));
        return () => timers.forEach(clearTimeout);
    }, [visualPlayerBoard, visualOpponentBoard, ownHand, rivalHand]);

    // --- 破壊の演出: 一瞬白く光る → 絵を割った破片が散る＋光の粒、音 destroy ---
    // 墓地へ行ったカードだけ割る（手札へ戻る・消滅は今までどおり薄れて消える）
    const isDestroyedCard = (pid: string, instanceId?: string) =>
        !!instanceId && !!gameState.players[pid]?.graveyard.some((g: any) => g && g.instanceId === instanceId);
    const isBouncedCard = (pid: string, instanceId?: string) =>
        !!instanceId && !!gameState.players[pid]?.hand.some((h: any) => h && h.instanceId === instanceId);
    // 飛行中の bounceAnims に加え、useVisualBoard の isDying 更新前の初回描画時点から着地前の手札カードを即座に隠す
    const pendingBounceIds = React.useMemo(() => {
        const ids = new Set<string>();
        for (const b of bounceAnims) ids.add(b.instanceId);
        const collect = (visualBoard: any[], realBoard: any[], hand: any[]) => {
            const realIds = new Set<string>();
            for (const rc of realBoard) if (rc?.instanceId) realIds.add(rc.instanceId);
            for (const vc of visualBoard) {
                const id = vc?.instanceId;
                if (!id) continue;
                if (!bouncedIdsRef.current.has(id) && !realIds.has(id) && hand.some((h: any) => h && h.instanceId === id)) {
                    ids.add(id);
                }
            }
        };
        collect(visualPlayerBoard, gameState.players[currentPlayerId]?.board ?? [], gameState.players[currentPlayerId]?.hand ?? []);
        collect(visualOpponentBoard, gameState.players[opponentPlayerId]?.board ?? [], gameState.players[opponentPlayerId]?.hand ?? []);
        return ids;
    }, [bounceAnims, visualPlayerBoard, visualOpponentBoard, gameState.players, currentPlayerId, opponentPlayerId]);
    const shatteredIdsRef = React.useRef<Set<string>>(new Set());
    // 砕け始めたカードは、ネクロマンスで墓地から使われた後も「壊れた」まま（消え方が最初からやり直しになり、もう一度姿が出ていた）
    const dyingClass = (pid: string, c: any) =>
        !c?.isDying ? (c?.revivedFrom ? 'card-revive' : c?.transformedFrom ? 'card-transform' : '') : shatteredIdsRef.current.has(c.instanceId) || isDestroyedCard(pid, c.instanceId) ? 'card-dying card-shatter' : isBouncedCard(pid, c.instanceId) ? 'card-bounced' : 'card-dying';
    React.useLayoutEffect(() => {
        const seen = new Set<string>();
        const seenBounce = new Set<string>();
        const added: ActiveEffectState[] = [];
        const addedBounces: BounceAnimState[] = [];
        let mineBroken = false;
        const brokenCards = new Set<string>();
        let anyBounced = false;
        const boardRect = boardRef.current?.getBoundingClientRect();
        const midBase = boardRect
            ? screenToGameCoords(boardRect.left + boardRect.width / 2, boardRect.top + boardRect.height / 2)
            : { x: 960 * scale, y: 540 * scale };
        const boardTL = boardRect ? screenToGameCoords(boardRect.left, boardRect.top) : null;
        const boardBR = boardRect ? screenToGameCoords(boardRect.right, boardRect.bottom) : null;
        const scan = (board: any[], slots: (HTMLDivElement | null)[], pid: string) => board.forEach((card, index) => {
            if (!card?.isDying || !card.instanceId) return;
            if (isBouncedCard(pid, card.instanceId)) {
                seenBounce.add(card.instanceId);
                if (bouncedIdsRef.current.has(card.instanceId)) return;
                bouncedIdsRef.current.add(card.instanceId);
                const slot = slots[index];
                const body = slot?.querySelector<HTMLElement>('[data-fx-body]') ?? slot;
                const rect = body?.getBoundingClientRect();
                const start = rect
                    ? screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2)
                    : { x: midBase.x, y: midBase.y };
                const returnedCard = (gameState.players[pid]?.hand.find((h: any) => h && h.instanceId === card.instanceId) ?? card) as CardModel;
                const isOwn = pid === currentPlayerId;
                const handEl = isOwn
                    ? playerHandSlotRefs.current.get(card.instanceId)
                    : opponentHandSlotRefs.current.get(card.instanceId);
                const handRect = handEl?.getBoundingClientRect();
                const end = handRect && handRect.width > 0 && handRect.height > 0
                    ? screenToGameCoords(handRect.left + handRect.width / 2, handRect.top + handRect.height / 2)
                    : (boardTL && boardBR
                        ? {
                            x: isOwn ? boardBR.x - 210 * scale : (boardTL.x + boardBR.x) / 2,
                            y: isOwn ? boardBR.y - 95 * scale : boardTL.y + 36 * scale,
                        }
                        : { x: midBase.x + (isOwn ? 220 : 0) * scale, y: midBase.y + (isOwn ? 320 : -320) * scale });
                const key = `${card.instanceId}_${Date.now()}_${addedBounces.length}`;
                addedBounces.push({
                    key,
                    instanceId: card.instanceId,
                    card: returnedCard,
                    own: isOwn,
                    hidden: isSpectator && isSpectatorHiddenCard(returnedCard),
                    startX: start.x,
                    startY: start.y,
                    midX: midBase.x,
                    midY: midBase.y,
                    endX: end.x,
                    endY: end.y,
                });
                anyBounced = true;
                return;
            }
            seen.add(card.instanceId);
            if (shatteredIdsRef.current.has(card.instanceId) || !isDestroyedCard(pid, card.instanceId)) return;
            shatteredIdsRef.current.add(card.instanceId);
            const slot = slots[index];
            const body = slot?.querySelector<HTMLElement>('[data-fx-body]') ?? slot;
            if (!body) return;
            const rect = body.getBoundingClientRect();
            const center = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
            const rawImage = resolveCardArt((card.hasEvolved && card.evolvedImageUrl) ? card.evolvedImageUrl : card.imageUrl);
            const mark = cutMarksRef.current.get(card.instanceId);
            cutMarksRef.current.delete(card.instanceId);
            const cut = mark && performance.now() - mark.at < 4000 ? mark.theme : undefined;
            added.push({
                type: cut ? 'CLEAVE' : 'SHATTER', cut, x: center.x, y: center.y, key: Date.now() + Math.random(),
                w: rect.width, h: rect.height, image: rawImage ? getAssetUrl(rawImage) : undefined, seed: card.instanceId,
            });
            if (pid === currentPlayerId) mineBroken = true;
            // ネクロマンスで戻ってくるカードは、ここでは黙って、戻った時に言う
            const cost = cardLinesOf(card)?.revive
                && card.triggers?.find((t: any) => t.trigger === 'LAST_WORD')?.effects.find((e: any) => e.necromance)?.necromance;
            if (!cost || !willRevive(gameState, pid, card, cost, isSpectator)) brokenCards.add(defIdOf(card)!);
        });
        scan(visualPlayerBoard, playerBoardRefs.current, currentPlayerId);
        scan(visualOpponentBoard, opponentBoardRefs.current, opponentPlayerId);
        // 場から片付いたカードは覚えから外す
        shatteredIdsRef.current.forEach(id => { if (!seen.has(id)) shatteredIdsRef.current.delete(id); });
        bouncedIdsRef.current.forEach(id => { if (!seenBounce.has(id)) bouncedIdsRef.current.delete(id); });
        if (addedBounces.length > 0) {
            const count = addedBounces.length;
            const spread = addedBounces.map((item, idx) => ({
                ...item,
                midX: item.midX + (idx - (count - 1) / 2) * layout.cardW * 0.9 * scale,
            }));
            setBounceAnims(prev => [...prev, ...spread]);
            spread.forEach(item => {
                const timer = setTimeout(() => finishBounceAnim(item.key), 1500);
                bounceTimersRef.current.set(item.key, timer);
            });
        }
        if (anyBounced) sfx('card.mp3', 0.65);
        if (added.length === 0) return;
        setActiveEffects(prev => [...prev, ...added]);
        // 自分のカードが壊された時は大きく鳴らす
        sfx('destroy', (mineBroken ? 0.7 : 0.55) * (added.every(e => e.cut) ? 0.5 : 1)); // 斬った音は演出の方で鳴る
        brokenCards.forEach(id => playCardVoice({ id }, 'destroy', audioSettingsRef.current, 100));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visualPlayerBoard, visualOpponentBoard]);

    // --- ネクロマンスで戻ってくる演出（絵は場のカードの枠の中の ReviveFx）: 音と揺れ。終わるまで次の攻撃・効果を待たせる ---
    const revivedIdsRef = React.useRef<Set<string>>(new Set());
    React.useEffect(() => {
        const fresh = [...visualPlayerBoard, ...visualOpponentBoard]
            .filter(c => c?.revivedFrom && !c.isDying && !revivedIdsRef.current.has(c.instanceId));
        if (fresh.length === 0) return;
        fresh.forEach(c => revivedIdsRef.current.add(c.instanceId));
        setActiveEffects(prev => [...prev, { type: 'REVIVE', x: 0, y: 0, key: Date.now() + Math.random() }]);
        sfx('revive', 1);
        fxLater(REVIVE_BURST_MS, () => triggerShake());
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visualPlayerBoard, visualOpponentBoard]);

    // 飛行中に手札を展開／収納した場合、最新の手札 DOM 座標へ着地点を更新する
    React.useLayoutEffect(() => {
        if (bounceAnims.length === 0) return;
        setBounceAnims(prev => {
            let changed = false;
            const next = prev.map(item => {
                const handEl = playerHandSlotRefs.current.get(item.instanceId) ?? opponentHandSlotRefs.current.get(item.instanceId);
                const rect = handEl?.getBoundingClientRect();
                if (!rect || rect.width <= 0 || rect.height <= 0) return item;
                const updated = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
                if (Math.abs(updated.x - item.endX) < 0.5 && Math.abs(updated.y - item.endY) < 0.5) return item;
                changed = true;
                return { ...item, endX: updated.x, endY: updated.y };
            });
            return changed ? next : prev;
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isHandExpanded]);

    // --- Destruction Effect (IMPACT on death) ---
    // REMOVED: Replaced by CSS animation 'cardDie' (glowing fade out)
    /*
    const prevDyingIdsRef = React.useRef<Set<string>>(new Set());
    React.useEffect(() => {
        const currentDyingIds = new Set<string>();

        // Collect dying cards from both boards
        visualPlayerBoard.forEach((card, idx) => {
            if (card?.isDying) {
                currentDyingIds.add(card.instanceId);
                // Play IMPACT effect if newly dying
                if (!prevDyingIdsRef.current.has(card.instanceId)) {
                    const el = playerBoardRefs.current[idx];
                    if (el) {
                        const rect = el.getBoundingClientRect();
                        setActiveEffects(prev => [...prev, {
                            type: 'IMPACT',
                            x: rect.left + rect.width / 2,
                            y: rect.top + rect.height / 2,
                            key: Date.now() + Math.random()
                        }]);
                    }
                }
            }
        });

        visualOpponentBoard.forEach((card, idx) => {
            if (card?.isDying) {
                currentDyingIds.add(card.instanceId);
                // Play IMPACT effect if newly dying
                if (!prevDyingIdsRef.current.has(card.instanceId)) {
                    const el = opponentBoardRefs.current[idx];
                    if (el) {
                        const rect = el.getBoundingClientRect();
                        setActiveEffects(prev => [...prev, {
                            type: 'IMPACT',
                            x: rect.left + rect.width / 2,
                            y: rect.top + rect.height / 2,
                            key: Date.now() + Math.random()
                        }]);
                    }
                }
            }
        });

        prevDyingIdsRef.current = currentDyingIds;
    }, [visualPlayerBoard, visualOpponentBoard]);
    */

    // --- Visual Effect Helpers ---


    // Helper: Screen Shake (with Debounce)
    // 揺れている間は、より強い揺れだけが上書きする
    const shakeTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const shakeStrengthRef = React.useRef<number>(0);
    const applyShake = (cls: string, strength: number, durationMs: number) => {
        if (shakeTimeoutRef.current) {
            if (strength <= shakeStrengthRef.current) return; // Prevent double shake overlap
            clearTimeout(shakeTimeoutRef.current);
        }
        shakeStrengthRef.current = strength;
        setShake({ cls, strength });
        shakeTimeoutRef.current = setTimeout(() => {
            shakeStrengthRef.current = 0;
            setShake(null);
            shakeTimeoutRef.current = null;
        }, durationMs);
    };
    const triggerShake = (tier: HitTier = 2) => {
        applyShake(`bfx-shake-${tier}`, [1.5, 2.5, 3.5][tier - 1], [220, 320, 460][tier - 1]);
    };
    /** フォロワーが場に着いた時の音と揺れ。登場演出のあるカードは、演出の中で済ませている */
    const landImpact = (card: any) => {
        if (entranceOf(card)) return;
        playSE('gan.mp3', 0.6);
        triggerShake();
    };
    const triggerDamageShake = (level: 0 | DamageTier) => {
        if (level < 2 || reducedMotion()) return;
        applyShake(`bfx-shake-dmg-${level}`, level, DAMAGE_TIERS[level - 1].shakeMs);
    };

    // 演出の続き（当たりの瞬間など）を後で呼ぶ。対戦が切り替わった・画面を出た後は呼ばない
    const fxLater = (ms: number, run: () => void) => {
        const round = roundVersionRef.current;
        setTimeout(() => { if (roundVersionRef.current === round) run(); }, ms);
    };
    // 攻撃の演出が終わる時刻（勝敗の演出はここまで待つ）
    const fxBusyUntilRef = React.useRef(0);
    // 場のカードの、動かす方の要素（攻撃中は当たりの位置に居る）
    const fxBodyOf = (instanceId: string): HTMLElement | null => {
        for (const own of [true, false]) {
            const board = own ? visualPlayerBoardRef.current : visualOpponentBoardRef.current;
            const slots = own ? playerBoardRefs.current : opponentBoardRefs.current;
            const index = board.findIndex((c: any) => c && c.instanceId === instanceId);
            const slot = index >= 0 ? slots[index] : null;
            if (slot) return slot.querySelector<HTMLElement>('[data-fx-body]') ?? slot;
        }
        return null;
    };
    // リーダーへの被弾: 顔を赤く点滅・枠と体力の丸を揺らし・数字を弾ませる。重い打撃音（自分が受けた時は大きく）
    const leaderHit = (pid: string, amount: number) => {
        const mineHit = pid === currentPlayerId;
        const frame = (mineHit ? playerLeaderRef : opponentLeaderRef).current;
        const tier = shakeTier(amount);
        animateLeaderHit({
            frame,
            face: frame?.querySelector<HTMLElement>('[data-fx-face]'),
            hpOrb: frame?.querySelector<HTMLElement>('[data-fx-hp]'),
            hpNumber: frame?.querySelector<HTMLElement>('[data-fx-hp-number]'),
        }, tier, scaleInfoRef.current.scale);
        playLeaderHit(frame?.querySelector<HTMLElement>('[data-fx-face]'));
        sfx('hit_leader', (0.45 + 0.1 * tier) * (mineHit ? 1.25 : 1));
        // とどめの一撃は、うめき声ではなく負けた時のセリフにつなぐ
        const victim = gameStateRef.current.players[pid];
        if (victim && victim.hp > 0) playHitVoice(pid, victim.class, audioSettingsRef.current);
    };
    // リーダーの体力の表示を、当たりの瞬間まで前の値のままにする
    const leaderHpHoldRef = React.useRef<Record<string, { until: number, value: number, /** ドレインで回復する側 */ drain?: boolean }>>({});
    const [, setFxTick] = React.useState(0);
    const heldLeaderHp = (pid: string, hp: number): number => {
        const hold = leaderHpHoldRef.current[pid];
        return hold && performance.now() < hold.until ? hold.value : hp;
    };
    const shownLeaderHp = (pid: string): number => heldLeaderHp(pid, gameState.players[pid]?.hp ?? 0);

    // --- 攻撃の演出: 溜め → 突っ込み → ヒットストップ → 閃光・ノックバック →（反撃）→ 戻る ---
    // エンジンへの適用・通信の順番には触らない。見た目だけを当たりの瞬間に合わせる:
    // 攻撃にかかわるカードとリーダーの体力は、表示の更新だけを当たりの時刻まで止める（fxHoldsRef・leaderHpHoldRef）。
    // 返り値は当たりまでの時間（ms）。要素が見つからず動かせなかった時は 0（今までどおりエフェクトだけ出す）。
    const presentAttack = (attack: {
        attackerPid: string;
        attackerInstanceId?: string;
        attackerIndex: number;
        targetIsLeader: boolean;
        targetIndex: number;
        targetInstanceId?: string;
        effectType?: string;
        /** 攻撃側の攻撃力（止めの長さ・光の大きさを決める） */
        power: number;
        /** 対象が反撃する時、その攻撃エフェクト（しない時は null） */
        counterEffectType?: string | null;
    }): number => {
        if (spectatorHub) {
            const hit = attack.effectType ? wireFx(attack.effectType) : undefined;
            const counter = attack.counterEffectType ? wireFx(attack.counterEffectType) : undefined;
            spectatorHub.fx({
                kind: 'attack', pid: attack.attackerPid, attackerInstanceId: attack.attackerInstanceId,
                targetIsLeader: attack.targetIsLeader, targetInstanceId: attack.targetInstanceId,
                effectType: hit?.effectType, power: attack.power, counterEffectType: counter ? counter.effectType : attack.counterEffectType,
                fx: hit?.fx, counterFx: counter?.fx
            });
        }
        const mine = attack.attackerPid === currentPlayerId;
        const attackerCard = (mine ? visualPlayerBoardRef.current : visualOpponentBoardRef.current)
            .find((c: any) => c && c.instanceId === attack.attackerInstanceId);
        // 自分のカードは、つかんだ時にもう言っている。相手がつかむ所は見えないので、攻撃した時に言う（観戦は両方とも）
        if (!mine || isSpectator) playCardVoice(attackerCard, 'attack', audioSettingsRef.current);
        const targetPid = mine ? opponentPlayerId : currentPlayerId;
        const effectType = attack.effectType || 'SLASH';
        const effectIndex = attack.targetIsLeader ? -1 : attack.targetIndex;
        const find = (ownBoard: boolean, instanceId?: string) => {
            const board = ownBoard ? visualPlayerBoardRef.current : visualOpponentBoardRef.current;
            const slots = ownBoard ? playerBoardRefs.current : opponentBoardRefs.current;
            const index = instanceId ? board.findIndex((c: any) => c && c.instanceId === instanceId && !c.isDying) : -1;
            const slot = index >= 0 ? slots[index] : null;
            return { slot, body: slot?.querySelector<HTMLElement>('[data-fx-body]') ?? null };
        };
        const attacker = find(mine, attack.attackerInstanceId);
        dropLanded(attack.attackerInstanceId);
        const target = attack.targetIsLeader
            ? { slot: (mine ? opponentLeaderRef : playerLeaderRef).current, body: null }
            : find(!mine, attack.targetInstanceId);
        if (!attacker.slot || !attacker.body || !target.slot) {
            playEffect(effectType, targetPid, effectIndex, attack.targetInstanceId);
            return 0;
        }

        const from = attacker.slot.getBoundingClientRect();
        const to = target.slot.getBoundingClientRect();
        const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
        const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
        const distance = Math.hypot(dx, dy) || 1;
        const ux = dx / distance;
        const uy = dy / distance;
        // 相手に少し重なる所まで（リーダーは大きいので手前で止める）
        const gap = attack.targetIsLeader ? to.width * 0.34 : from.height * 0.5;
        const travel = Math.max(distance * 0.35, distance - gap);

        const unit = scaleInfoRef.current.scale;
        const tier = hitTier(attack.power);
        const counter = !attack.targetIsLeader && !!attack.counterEffectType;
        const plan = planAttack(tier, counter);
        const now = performance.now();

        // 表示の更新を当たりの瞬間まで止める（終わった分は片付ける）
        const holdLeader = (pid: string, drain?: boolean) => {
            // ここは古い描画の関数から呼ばれる事があるので、今の状態は ref から読む
            leaderHpHoldRef.current[pid] = { until: now + plan.impact, value: heldLeaderHp(pid, gameStateRef.current.players[pid]?.hp ?? 0), drain };
            fxLater(plan.impact + 4, () => setFxTick(tick => tick + 1));
        };
        if ((attackerCard as any)?.passiveAbilities?.includes('DRAIN')) holdLeader(attack.attackerPid, true);
        const holds = fxHoldsRef.current;
        holds.forEach((hold, id) => { if (hold.stats <= now && hold.death <= now) holds.delete(id); });
        if (attack.attackerInstanceId) {
            holds.set(attack.attackerInstanceId, { stats: now + (plan.counterImpact ?? plan.impact), death: now + plan.settle });
        }
        if (attack.targetIsLeader) {
            holdLeader(targetPid);
        } else if (attack.targetInstanceId) {
            holds.set(attack.targetInstanceId, { stats: now + plan.impact, death: now + plan.settle });
        }
        fxBusyUntilRef.current = Math.max(fxBusyUntilRef.current, now + plan.settle + 150);

        // 動き（Web Animations。時刻は全部この瞬間からの遅れで決めるので、互いにずれない）
        raiseDuring(attacker.slot.closest<HTMLElement>('[data-fx-lane]'), 250, plan.total + 40);
        animateLunge(attacker.body, ux * travel, uy * travel, plan, unit, now);
        if (target.body) animateHit(target.body, ux, uy, tier, plan, unit, counter ? 24 * unit : 0, now);

        // 当たりの瞬間: 連番のエフェクト＋白い閃光（リーダーの赤い点滅と揺れは、ダメージの表示と一緒に出る）
        fxLater(plan.impact, () => {
            playEffect(effectType, targetPid, effectIndex, attack.targetInstanceId, { flash: tier });
        });
        // 反撃: 攻撃側が居る位置（当たりの位置）に出す
        if (plan.counterImpact !== undefined) {
            const body = attacker.body;
            animateFlash(body, plan.counterStop, plan.counterImpact, now);
            fxLater(plan.counterImpact, () => {
                const rect = body.getBoundingClientRect();
                const at = screenToGameCoords(rect.left + rect.width / 2, rect.top + rect.height / 2);
                playEffect(attack.counterEffectType, attack.attackerPid, attack.attackerIndex, attack.attackerInstanceId, { at, flash: 1 });
            });
        }
        return plan.impact;
    };

    // Helper: Start rematch (shared between CPU and online modes)
    // newDeckType: Optional - if provided, use this deck type for the rematch
    const startRematch = useCallback((newDeckType?: ClassType, rematchOpponentClass?: ClassType) => {
        roundVersionRef.current++;
        // 1. Reset visual and logic artifacts IMMEDIATELY
        setDamageNumbers([]);
        setDamageWhiteouts([]);
        setActiveEffects([]);
        setAnimatingCards([]);
        clearBounceAnims();
        setPlayingCardAnim(null);
        setEvolveAnimation(null);
        setDrawAnimation(null);
        setSummonedCardIds(new Set());
        clearTimeout(effectTimeoutRef.current ?? undefined);
        effectTimeoutRef.current = null;
        processingHandledRef.current = null;
        isProcessingEffectRef.current = false;
        setIsProcessingEffect(false);
        setTargetingState(null);
        lastStatFxSeqRef.current = 0;
        setHpSuppressedRef.current.clear();
        cardPlayLockRef.current = false;
        isEndingTurnRef.current = false;
        setIsEndingTurn(false);
        pendingEvolveRef.current = null;
        clearTimeout(introTimerRef.current);
        introCompletedRef.current = false;
        setTimerStarted(false);
        setShowDuelStart(false);
        setSyncNotice(false);
        lastRepairRef.current = 0;
        behindSinceRef.current = undefined;
        aiProcessing.current = false;
        lastProcessedTurn.current = null;

        // 2. Reset battle stats for new game
        setBattleStats({
            turnCount: 0,
            damageDealtToOpponent: 0,
            damageReceivedFromOpponent: 0,
            followersDestroyed: 0,
            myFollowersDestroyed: 0
        });
        // Reset battle stats tracking refs
        prevLeaderHPRef.current = { player: 20, opponent: 20 };
        prevBoardCountRef.current = { player: 0, opponent: 0 };
        // Reset result card info
        setResultCardInfo(null);

        // Reset battle outro states for new game
        setShowBattleOutro(false);
        setOutroCompleted(false);
        setOutroPhase(null);

        // 3. Reset rematch states
        setMyRematchRequested(false);
        setOpponentRematchRequested(false);
        setOpponentDisconnected(false);
        rematchDeckRef.current = null;
        opponentRematchRef.current = false;

        // 4. Reset rating states for RANKED_MATCH
        setRatingResult(null);
        setRatingUpdateDone(false);
        setVictoryReason('normal');
        coinRewardDoneRef.current = false;
        matchRewardIdRef.current = createMatchRewardId();
        matchOwnerUidRef.current = authPlayerId;
        hostResultMetaRef.current = undefined;
        setMatchCoinReward(0);
        setMatchCoinSaveWarning(false);
        const nextOpponentFrame: LeaderFrameId = opponentType === 'ONLINE' && opponentRematchFrameRef.current
            ? opponentRematchFrameRef.current
            : opponentLeaderFrame;
        if (opponentType === 'ONLINE' && opponentRematchFrameRef.current) {
            setOpponentLeaderFrame(nextOpponentFrame);
        }
        opponentRematchFrameRef.current = undefined;
        if (opponentRematchLookRef.current) setOpponentLook(opponentRematchLookRef.current);
        opponentRematchLookRef.current = undefined;

        // 5. Update player class if new deck type is provided
        const deckToUse = newDeckType || currentPlayerClass;
        if (newDeckType) {
            setCurrentPlayerClass(newDeckType);
        }
        const nextMyFrame: LeaderFrameId = myRematchFrameRef.current ?? getEquippedFrame(myCosmetics, deckToUse);
        myRematchFrameRef.current = undefined;
        lockedMatchFrameRef.current = nextMyFrame;
        setLockedMatchFrame(nextMyFrame);
        setLockedLook(myMatchLook(myCosmetics, deckToUse));

        // 6. Determine opponent class based on new player class
        // CPUはクラス指定時は維持し、ランダム時は全5クラスから再抽選（同クラス対戦可）
        // オンライン対戦では相手が再戦で選び直したクラスを使う（届かなければ前回のまま）
        let newOpponentClass: ClassType = rematchOpponentClass || opponentClass;
        if (opponentType === 'CPU') {
            const allClasses: ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
            newOpponentClass = propOpponentClass ?? allClasses[Math.floor(Math.random() * allClasses.length)];
        }

        // 7. Suppress immediate diff detection by clearing and then resetting the Ref
        const opponentDefaultName = opponentType === 'ONLINE' ? opponentNameRef.current || '対戦相手' : 'CPU';
        // 自分は使うデッキ。オンラインのホストはゲストの使うデッキ（再戦で送られた物、無ければ最初の HANDSHAKE の物。
        // クラスが違うなどで決まりを満たさなければエンジンが既定に戻す）。CPU は専用固定デッキ
        const opponentDeck = opponentType === 'ONLINE' && isHost
            ? (opponentRematchDeckRef.current ?? opponentDeckRef.current)
            : opponentType === 'CPU'
                ? getCpuDeck(newOpponentClass)
                : undefined;
        const freshState = initializeGame(playerName, deckToUse, opponentDefaultName, newOpponentClass, undefined, Math.random() > 0.5, { p1: getActiveDeck(deckToUse), p2: opponentDeck });
        if (isHost && gameMode !== 'CPU') {
            freshState.actionSequence = ++sentActionSequence.current;
            // The new round starts past this number without an outbox entry (not a dropped send).
            sentOutboxRef.current = freshState.actionSequence;
        }
        prevPlayersRef.current = freshState.players;
        prevHandSizeRef.current = { player: freshState.players.p1.hand.length, opponent: freshState.players.p2.hand.length };
        knownBoardIdsRef.current.player.clear();
        knownBoardIdsRef.current.opponent.clear();
        prevHandIdsRef.current = {
            player: new Set(freshState.players.p1.hand.map(c => c.instanceId).filter((id): id is string => !!id)),
            opponent: new Set(freshState.players.p2.hand.map(c => c.instanceId).filter((id): id is string => !!id)),
        };

        // 8. Force BGM re-roll and restart
        setBgmLoadedForClass(null);

        // 9. Reset battle intro and coin toss for new game
        const isCasualOrRankedMode = gameMode === 'CASUAL_MATCH' || gameMode === 'RANKED_MATCH';
        const isOnline = gameMode === 'HOST' || gameMode === 'JOIN' || isCasualOrRankedMode;
        setShowBattleIntro(!isOnline); // Online: wait for sync, CPU: show immediately
        // JOIN側はINIT_GAME受信まで待つ、HOST側のみランダム決定
        const isJoinSide = gameMode === 'JOIN' || (isCasualOrRankedMode && !isHost);
        setCoinTossPhase('IDLE');
        setCoinTossResult(null);

        // 10. For online rematch, reset sync states for both sides
        // HOST: needs to send new INIT_GAME / JOIN: needs to wait for new INIT_GAME
        initialStateSentRef.current = false;
        initialStateReceivedRef.current = false;
        clearTimeout(initRetryTimerRef.current);
        clearAwaitingEcho();
        clearGuestQueue();
        handledRequestsRef.current = [];
        opponentRematchClassRef.current = undefined;
        opponentRematchDeckRef.current = undefined;
        lastPlayedInstanceIdRef.current = null;
        setHostResult(undefined);
        setResultWaitExpired(false);
        ratingSaveStartedRef.current = false;
        if (isJoinSide) setGameSynced(false);
        if (isOnline) {
            introSyncSentRef.current = false;
            setIntroSyncSent(false);
            opponentReadyForIntroRef.current = false;
            setOpponentReadyForIntro(false);
            setWaitingForIntroSync(true);
            setLeaderUiFadeIn(false);
        }

        // 11. Update Game State
        hostSurrenderedRef.current = false;
        lastStatFxSeqRef.current = freshState.statFxSeq ?? 0;
        setHpSuppressedRef.current.clear();
        spectatorHub?.startRematch(freshState, {
            p1: currentPlayerId === 'p1' ? nextMyFrame : nextOpponentFrame,
            p2: currentPlayerId === 'p2' ? nextMyFrame : nextOpponentFrame,
        });
        dispatch({ type: 'SYNC_STATE', payload: freshState });
    }, [currentPlayerClass, opponentClass, opponentType, gameMode, spectatorHub, isHost, playerName, clearAwaitingEcho, clearGuestQueue, myCosmetics, currentPlayerId, opponentLeaderFrame, authPlayerId]);

    const acceptRematchAsHost = () => {
        const deck = rematchDeckRef.current;
        if (!isHost || !deck || !opponentRematchRef.current || rematchStartingRef.current || !adapter?.isConnected()) return;
        rematchStartingRef.current = true;
        const nextFrame = getEquippedFrame(myCosmetics, deck);
        myRematchFrameRef.current = nextFrame;
        adapter.send({ type: 'REMATCH_ACCEPT', playerClass: deck, frame: nextFrame, look: myMatchLook(myCosmetics, deck) });
        startRematch(deck, opponentRematchClassRef.current);
    };

    // BattleIntro completion callback - useRefで安定化
    const handleBattleIntroComplete = useCallback(() => {
        if (introCompletedRef.current) return;
        introCompletedRef.current = true;
        rematchStartingRef.current = false;
        setShowBattleIntro(false);
        setBoardFadeIn(false);
        setLeaderUiFadeIn(true);
        setCoinTossResult(isFirstPlayer ? 'FIRST' : 'SECOND');
        setCoinTossPhase('DONE');
        introTimerRef.current = setTimeout(() => {
            setShowDuelStart(true);
            introTimerRef.current = setTimeout(() => {
                setShowDuelStart(false);
                setTimerStarted(true);
            }, 1500);
        }, 600);
    }, [isFirstPlayer]);

    useEffect(() => {
        if (!showBattleIntro) return;
        // 保険: 正常は約 6.6 秒。重い端末で正常な演出を切らないよう約 2 倍
        const timeout = setTimeout(handleBattleIntroComplete, 14_000);
        return () => clearTimeout(timeout);
    }, [showBattleIntro, handleBattleIntroComplete]);

    const [introSyncFailed, setIntroSyncFailed] = useState(false);
    useEffect(() => {
        if (gameMode === 'CPU') return;
        if (gameSynced && !waitingForIntroSync) {
            setIntroSyncFailed(false);
            return;
        }
        const timeout = setTimeout(() => setIntroSyncFailed(true), 15_000);
        return () => clearTimeout(timeout);
    }, [gameMode, gameSynced, waitingForIntroSync]);

    const finishBattleOutro = useCallback(() => {
        setShowBattleOutro(false);
        setOutroCompleted(true);
        setOutroPhase(null);
        setOutroShakeIntensity(0);
        if (isCasualOrRanked) adapter?.disconnect();
    }, [isCasualOrRanked, adapter]);
    useEffect(() => {
        if (!showBattleOutro) return;
        const timeout = setTimeout(finishBattleOutro, 12_000);
        return () => clearTimeout(timeout);
    }, [showBattleOutro, finishBattleOutro]);


    // BGM Auto-Play - Initialize based on player class and game start
    React.useEffect(() => {
        const streamingMode = !!audioSettings.streamingMode;
        // Only load if the BGM isn't already set up for this session/rematch
        // 配信モードに切り替えて今の曲が許されなくなった時だけ選び直す（オフに戻しても今の曲はそのまま）
        // 観戦: 曲はホスト（p1）のクラスから選び、視点を切り替えて作り直しても同じ曲の続きを流す
        const bgmClass = isSpectator ? gameState.players.p1.class : player.class;
        if (bgmLoadedForClass === bgmClass) {
            const current = findBgm(bgmTrackFile);
            if (bgmRef.current && current && isBgmAllowed(current, streamingMode)) return;
            if (!bgmRef.current && bgmTrackFile === null && streamingMode) return; // 無音のまま（許される曲が無い）
        }

        const kept = spectate?.feed.bgm;
        const keptTrack = kept ? findBgm(kept.file) : null;
        const selected = keptTrack && isBgmAllowed(keptTrack, streamingMode) ? keptTrack : selectBgm(bgmClass, streamingMode);
        console.log(`[BGM] Initializing track: ${selected?.file ?? '(none)'} for class: ${bgmClass}`);

        // Cleanup previous BGM if exists
        if (bgmRef.current) {
            bgmRef.current.pause();
            bgmRef.current = null;
        }

        if (selected) {
            // Ensure path spaces are encoded for new Audio()
            const bgm = new Audio(encodeURI(getAssetUrl(bgmPath(selected))));
            bgm.loop = true;
            bgm.volume = audioSettings.bgm;
            if (spectate && kept && keptTrack === selected) bgm.currentTime = kept.time;
            bgmRef.current = bgm;
        }
        if (spectate) spectate.feed.bgm = { file: selected?.file ?? null, time: kept && keptTrack === selected ? kept.time : 0 };
        setBgmTrackFile(selected?.file ?? null);
        setBgmLoadedForClass(bgmClass);
    }, [player.class, selectBgm, bgmLoadedForClass, bgmTrackFile, audioSettings.streamingMode]);

    // BGM Cleanup on Unmount
    React.useEffect(() => {
        return () => {
            if (bgmRef.current) {
                if (spectate?.feed.bgm) spectate.feed.bgm.time = bgmRef.current.currentTime;
                console.log('[GameScreen] Stopping BGM on unmount');
                bgmRef.current.pause();
                bgmRef.current = null;
            }
        };
    }, []);

    // BGM Playback Control & Interaction Listeners
    React.useEffect(() => {
        if (!bgmRef.current) return;
        const bgm = bgmRef.current;

        const tryPlay = () => {
            if (bgm.paused && audioSettings.bgmEnabled) { // Changed audioSettings.enabled to audioSettings.bgmEnabled
                console.log("[BGM] Attempting play on interaction...");
                bgm.play()
                    .then(() => {
                        console.log("[BGM] Play success");
                        removeListeners();
                    })
                    .catch(e => console.warn("[BGM] Play failed on interaction:", e));
            }
        };

        const removeListeners = () => {
            document.removeEventListener('click', tryPlay);
            document.removeEventListener('keydown', tryPlay);
            document.removeEventListener('touchstart', tryPlay);
        };

        if (audioSettings.bgmEnabled) { // Changed audioSettings.enabled to audioSettings.bgmEnabled
            document.addEventListener('click', tryPlay);
            document.addEventListener('keydown', tryPlay);
            document.addEventListener('touchstart', tryPlay);

            // Immediate attempt
            bgm.play()
                .then(() => {
                    console.log("[BGM] Immediate play success");
                    removeListeners();
                })
                .catch(() => console.log("[BGM] Immediate play blocked, waiting for interaction"));
        } else {
            bgm.pause();
            removeListeners();
        }

        return () => {
            removeListeners();
        };
    }, [audioSettings.bgmEnabled, audioSettings.bgm, bgmLoadedForClass, bgmTrackFile]); // Changed audioSettings.enabled to audioSettings.bgmEnabled
    useEffect(() => {
        if (!adapter) {
            console.log('[GameScreen] Message handler setup skipped - no adapter yet');
            return;
        }

        console.log('[GameScreen] Setting up message handler, adapter.isHost:', adapter.isHost);

        const handleMessage = (msg: any) => {
            console.log('[GameScreen] Received message:', msg.type, msg);
            // 相手の版が古いと分かった後は、対戦のメッセージを一切受け付けない
            if (opponentOutdatedRef.current) return;

            // HANDSHAKE: Receive opponent's name and update GameState
            if (msg.type === 'HANDSHAKE') {
                // 相手の版が古い（デッキ構築の前の版）: 対戦を始めずに止める
                const proto = msg.payload?.proto;
                if (typeof proto !== 'number' || proto < PROTOCOL_VERSION) {
                    console.warn('[GameScreen] Opponent protocol is outdated:', proto);
                    opponentOutdatedRef.current = true;
                    setOpponentOutdated(true);
                    return;
                }
                // 相手のタイマーの設定（ホストが代わりにターンを終えるのは、相手もタイマーを使っている時だけ。古い版は知らせないので使っていない扱い）
                opponentTimerRef.current = msg.payload?.timer === true;
                setOpponentLeaderFrame(sanitizeFrameId(msg.payload?.frame));
                setOpponentLook(sanitizeMatchLook(msg.payload?.look));
                const rawName = msg.payload?.name;
                // Validate and sanitize received name (max 12 chars, trim, fallback to default)
                const sanitizedName = typeof rawName === 'string'
                    ? rawName.trim().slice(0, 12) || '対戦相手'
                    : '対戦相手';
                console.log('[GameScreen] Received HANDSHAKE from opponent:', sanitizedName);

                // Store opponent's name in ref for later use (in case INIT_GAME overwrites it)
                opponentNameRef.current = sanitizedName;

                // ホスト: ゲストの使うデッキで対戦を組み直す（INIT_GAME を送る前だけ。同じ乱数と先攻で、
                // ゲストのデッキだけが変わる。決まりを満たさないリストはエンジンが既定のデッキに戻す）
                if (!isJoinSide && !initialStateSentRef.current && openerRef.current) {
                    const guestDeck = Array.isArray(msg.payload?.deck) ? msg.payload.deck as DeckList : undefined;
                    opponentDeckRef.current = guestDeck;
                    const current = gameStateRef.current;
                    const opener = openerRef.current;
                    const rebuilt = initializeGame(current.players.p1.name, current.players.p1.class, sanitizedName, current.players.p2.class,
                        opener.seed, opener.p1First, { p1: getActiveDeck(current.players.p1.class), p2: guestDeck });
                    lastStatFxSeqRef.current = rebuilt.statFxSeq ?? 0;
                    setHpSuppressedRef.current.clear();
                    dispatch({
                        type: 'SYNC_STATE',
                        payload: rebuilt
                    });
                }
                setHandshakeReceived(true);

                const targetPlayerId = currentPlayerId === 'p1' ? 'p2' : 'p1';
                dispatch({
                    type: 'UPDATE_PLAYER_NAME',
                    payload: {
                        playerId: targetPlayerId,
                        name: sanitizedName
                    }
                });
                return;
            }

            // INIT_GAME: JOIN side receives initial game state from HOST
            if (msg.type === 'INIT_GAME') {
                if (!isJoinSide || opponentOutdatedRef.current) return;
                if (initialStateReceivedRef.current) {
                    if (introSyncSentRef.current) adapter.send({ type: 'READY_FOR_INTRO' });
                    return;
                }
                initialStateReceivedRef.current = true;
                console.log('[GameScreen] JOIN side: Received initial game state from HOST');
                lastStatFxSeqRef.current = (msg.payload as GameState).statFxSeq ?? 0;
                setHpSuppressedRef.current.clear();
                dispatch({ type: 'SYNC_STATE', payload: msg.payload as GameState });

                // Re-apply local player name after SYNC_STATE (fixes JOIN-side name overwrite)
                // Use currentPlayerId instead of hardcoded 'p2' for CASUAL_MATCH compatibility
                dispatch({
                    type: 'UPDATE_PLAYER_NAME',
                    payload: { playerId: currentPlayerId, name: playerName }
                });

                // Re-apply opponent's name if we received HANDSHAKE before INIT_GAME
                // This fixes the case where INIT_GAME payload has default name "対戦相手"
                const opponentId = currentPlayerId === 'p1' ? 'p2' : 'p1';
                if (opponentNameRef.current) {
                    console.log('[GameScreen] Re-applying opponent name after INIT_GAME:', opponentNameRef.current);
                    dispatch({
                        type: 'UPDATE_PLAYER_NAME',
                        payload: { playerId: opponentId, name: opponentNameRef.current }
                    });
                }

                setGameSynced(true);

                // Show BattleIntro for JOIN with correct first player info
                const receivedFirstPlayerId = msg.payload.firstPlayerId;
                const isJoinSideFirst = receivedFirstPlayerId === currentPlayerId;
                console.log('[GameScreen] JOIN side: Setting isFirstPlayer', {
                    'received firstPlayerId': receivedFirstPlayerId,
                    currentPlayerId,
                    'adapter?.isHost': adapter?.isHost,
                    'isHost (calculated)': isHost,
                    isJoinSideFirst,
                    'comparison': `${receivedFirstPlayerId} === ${currentPlayerId} = ${isJoinSideFirst}`
                });

                // All online modes: Don't show BattleIntro immediately, wait for READY_FOR_INTRO/START_INTRO sync
                console.log('[GameScreen] JOIN side: Waiting for intro sync');
                return;
            }

            // READY_FOR_INTRO: Opponent is ready to start BattleIntro (CASUAL_MATCH/RANKED_MATCH only)
            if (msg.type === 'READY_FOR_INTRO') {
                console.log('[GameScreen] Received READY_FOR_INTRO from opponent');
                opponentReadyForIntroRef.current = true;
                setOpponentReadyForIntro(true);
                return;
            }

            // START_INTRO: Host signals to start BattleIntro simultaneously
            if (msg.type === 'START_INTRO') {
                if (!isJoinSide || introCompletedRef.current) return;
                console.log('[GameScreen] Received START_INTRO - starting BattleIntro now');
                setWaitingForIntroSync(false);
                setShowBattleIntro(true);
                return;
            }

            if (msg.type === 'STATE_CHECK') {
                if (!isHost || !initialStateSentRef.current || !introCompletedRef.current) return;
                const check = msg.payload as StateCheck;
                if (!check || !Number.isSafeInteger(check.action) || !Number.isSafeInteger(check.effect) ||
                    typeof check.hash !== 'string') return;
                const state = gameStateRef.current;
                if (state.pendingEffects.length && !state.winnerId) return;
                if ((state.actionSequence ?? 0) !== sentActionSequence.current) return;
                const action = state.actionSequence ?? 0;
                const effect = state.effectSequence ?? 0;
                if (check.resync === true && state.winnerId) {
                    // The guest is holding its result screen until it matches ours: answer now, not after the lag allowance.
                    if (check.action !== action || check.effect !== effect || check.hash !== getStateCheck(state).hash) {
                        sendStateRepair(state);
                    }
                    adapter.send(buildGameResultMessage(state, action));
                    return;
                }
                if (check.action !== action || check.effect !== effect) {
                    const behind = behindSinceRef.current;
                    if (!behind || behind.action !== check.action || behind.effect !== check.effect) {
                        behindSinceRef.current = { action: check.action, effect: check.effect, since: Date.now() };
                        return;
                    }
                    if (Date.now() - behind.since >= 4500) sendStateRepair(state);
                    return;
                }
                behindSinceRef.current = undefined;
                if (check.resync === true || check.hash !== getStateCheck(state).hash) sendStateRepair(state);
                return;
            }

            if (msg.type === 'GAME_RESULT') {
                if (!isJoinSide || (msg.winnerId !== 'p1' && msg.winnerId !== 'p2')) return;
                const safeWinReason: HostResultReason | undefined =
                    msg.winReason === 'SURRENDER' || msg.winReason === 'DECK_OUT' || msg.winReason === 'NORMAL'
                        ? msg.winReason
                        : undefined;
                const safeTurnCount = typeof msg.turnCount === 'number' && Number.isSafeInteger(msg.turnCount) && msg.turnCount >= 0
                    ? msg.turnCount
                    : undefined;
                const prevMeta = hostResultMetaRef.current?.winnerId === msg.winnerId ? hostResultMetaRef.current : undefined;
                hostResultMetaRef.current = {
                    winnerId: msg.winnerId,
                    winReason: safeWinReason !== undefined ? safeWinReason : prevMeta?.winReason,
                    turnCount: safeTurnCount !== undefined ? safeTurnCount : prevMeta?.turnCount,
                };
                setHostResult(msg.winnerId);
                return;
            }

            if (msg.type === 'BATTLE_EFFECTS') {
                if (!isJoinSide || !initialStateReceivedRef.current || !Number.isSafeInteger(msg.sequence) ||
                    !Number.isSafeInteger(msg.through) || msg.through <= 0) return;
                dispatch({ type: 'BATTLE_EFFECTS', sequence: msg.sequence, through: msg.through });
                return;
            }

            // GAME_STATE: Full state repair from the host.
            if (msg.type === 'GAME_STATE') {
                if (!isJoinSide) return;
                console.log('[GameScreen] JOIN: Received GAME_STATE sync from HOST');
                lastStatFxSeqRef.current = (msg.payload as GameState).statFxSeq ?? 0;
                setHpSuppressedRef.current.clear();
                dispatch({ type: 'SYNC_STATE', payload: msg.payload as GameState });
                // The host keeps a shortened guest name, so restore both names as after INIT_GAME.
                dispatch({ type: 'UPDATE_PLAYER_NAME', payload: { playerId: currentPlayerId, name: playerName } });
                if (opponentNameRef.current) {
                    dispatch({ type: 'UPDATE_PLAYER_NAME', payload: { playerId: opponentPlayerId, name: opponentNameRef.current } });
                }
                if (msg.repair === true) {
                    console.warn('[GameScreen] Restored battle state from host');
                    setTargetingState(null);
                    playingCardAnimRef.current = null;
                    evolveAnimationRef.current = null;
                    setPlayingCardAnim(null);
                    setEvolveAnimation(null);
                    pendingEvolveRef.current = null;
                    cardPlayLockRef.current = false;
                    // The interrupted play never reached the board, so the card may be used again.
                    clearGuestQueue();
                    lastPlayedInstanceIdRef.current = null;
                    clearAwaitingEcho();
                    isEndingTurnRef.current = false;
                    setIsEndingTurn(false);
                    if (!msg.payload.winnerId) {
                        setShowBattleOutro(false);
                        setOutroCompleted(false);
                    }
                    if (syncNoticeTimer.current === undefined) {
                        setSyncNotice(true);
                        syncNoticeTimer.current = setTimeout(() => {
                            setSyncNotice(false);
                            syncNoticeTimer.current = undefined;
                        }, 3000);
                    }
                }
                // Reset processing flags since state is now synced from HOST
                setIsProcessingEffect(false);
                isProcessingEffectRef.current = false;
                processingHandledRef.current = null;
                // CRITICAL FIX: Clear animatingCards and its timeout to prevent frozen card display
                // This ensures the card animation doesn't get stuck when HOST syncs state
                setAnimatingCards([]);
                if (effectTimeoutRef.current) {
                    clearTimeout(effectTimeoutRef.current);
                    effectTimeoutRef.current = null;
                }
                // CRITICAL FIX: Reset card play lock to prevent stuck state in online play
                // Only reset if there's no ongoing animation to prevent interrupting card play
                if (!playingCardAnimRef.current && !evolveAnimationRef.current) {
                    cardPlayLockRef.current = false;
                }
                return;
            }

            // EFFECT: Visual effect sync from HOST to JOIN
            // This ensures JOIN sees the same effects that HOST plays during pendingEffects processing
            if (msg.type === 'EFFECT') {
                if (!isJoinSide) return;
                const { targetPlayerId, targetIndex, targetInstanceId, isBuff, atkBuff, hpBuff } = msg.payload;
                const effectType = fxFromWire(msg.payload.effectType, msg.payload.fx);
                console.log('[GameScreen] JOIN: Received EFFECT from HOST:', effectType, targetPlayerId, targetIndex, targetInstanceId);

                // Add a small delay to ensure board refs are updated before playing effect
                // This prevents timing issues where the effect tries to position before DOM is ready
                setTimeout(() => {
                    if (isBuff && atkBuff !== undefined && hpBuff !== undefined) {
                        // Buff effect
                        playBuffEffect(targetPlayerId, targetIndex, atkBuff, hpBuff, targetInstanceId);
                    } else {
                        // Regular effect (damage, destroy, heal, etc.)
                        playEffect(effectType, targetPlayerId, targetIndex, targetInstanceId);
                    }
                }, 50);
                return;
            }

            // EVOLVE_ANIM: Remote evolve animation start (before game state changes)
            if (msg.type === 'EVOLVE_ANIM') {
                const { playerId, followerIndex, useSep, targetId, instanceId: remoteInstanceId } = msg.payload;
                const targetFollower = gameState.players[playerId]?.board[followerIndex];
                if (targetFollower) {
                    // Use card's evolvedImageUrl directly, or fallback to definition
                    const evolvedImageUrl = targetFollower.evolvedImageUrl || getCardDefinition(targetFollower.id)?.evolvedImageUrl;

                    // CRITICAL: Find visual index by matching instanceId in visualOpponentBoard
                    // followerIndex is the actual board index, but opponentBoardRefs uses visual board indices
                    // Prefer instanceId from network message for accuracy, fallback to local lookup
                    const targetInstanceId = remoteInstanceId || (targetFollower as any).instanceId;
                    if (spectatorHub) spectatorHub.fx({ kind: 'evolve', pid: playerId, instanceId: targetInstanceId, useSep: !!useSep });
                    const visualIndex = visualOpponentBoard.findIndex(
                        (c: any) => c && c.instanceId === targetInstanceId
                    );

                    // Get opponent's board element for accurate position (use visual index)
                    // Since playerId is the remote player, their board is shown as opponentBoard (top of screen)
                    const cardEl = visualIndex >= 0 ? opponentBoardRefs.current[visualIndex] : null;
                    const currentScale = scaleInfoRef.current.scale;
                    const screenCenterY = window.innerHeight / 2;

                    // Fallback position: center of opponent's board area
                    // Opponent board Y = screenCenterY - 70 * scale (center of card slot)
                    let startX = window.innerWidth / 2;
                    let startY = screenCenterY - layout.oppRow * currentScale;

                    if (cardEl) {
                        const rect = cardEl.getBoundingClientRect();
                        startX = rect.left + rect.width / 2;
                        startY = rect.top + rect.height / 2;
                    }

                    setEvolveAnimation({
                        card: targetFollower,
                        evolvedImageUrl,
                        startX,
                        startY,
                        phase: 'ZOOM_IN',
                        followerIndex, // Keep actual board index for engine processing
                        sourcePlayerId: playerId,
                        useSep: useSep || false,
                        targetId,
                        isRemote: true
                    });

                    playSE('fon.mp3', 0.7);
                }
                return;
            }

            // PLAY_CARD_ANIM: Remote card play animation start
            if (msg.type === 'PLAY_CARD_ANIM') {
                const { playerId, card, targetBoardIndex } = msg.payload;
                if (card && spectatorHub) spectatorHub.fx({ kind: 'play', pid: playerId, card, targetBoardIndex });
                if (card) {
                    // Get opponent's board for final position calculation
                    // Use targetBoardIndex from HOST if available (accurate), otherwise calculate from local state (may be outdated)
                    const opponentBoard = gameState.players[playerId]?.board || [];
                    const boardIndex = typeof targetBoardIndex === 'number'
                        ? targetBoardIndex
                        : opponentBoard.filter((c: any) => c !== null).length;

                    // Use screen coordinates with scale
                    const currentScale = scaleInfoRef.current.scale;
                    const screenCenterX = window.innerWidth / 2;
                    const screenCenterY = window.innerHeight / 2;

                    // Start from opponent's hand area (top of screen, scaled with 0.6 transform)
                    const startX = screenCenterX;
                    const startY = 80 * currentScale; // Approximate center of opponent's hand
                    const targetX = screenCenterX;
                    const targetY = screenCenterY - 100 * currentScale;

                    // Calculate final board position in screen coordinates
                    // Opponent board is at: top = screenCenterY - layout.cardH * scale / 2 - 70 * scale
                    // Center of card = top + layout.cardH * scale / 2 = screenCenterY - 70 * scale
                    const boardCount = Math.max(1, boardIndex + 1);
                    const totalWidth = (boardCount - 1) * layout.step * currentScale;
                    const startOffset = -totalWidth / 2;
                    const offsetX = startOffset + boardIndex * layout.step * currentScale;
                    const finalX = screenCenterX + offsetX;
                    const finalY = screenCenterY - layout.oppRow * currentScale; // Opponent's board Y position (center of card)

                    if (card.type === 'SPELL') {
                        // Spell animation - show card flying to center then fade
                        setPlayingCardAnim({
                            card,
                            sourceIndex: -1, // Remote player's card
                            startX,
                            startY,
                            targetX,
                            targetY,
                            own: false,
                            onComplete: () => {
                                setPlayingCardAnim(null);
                            }
                        });
                    } else {
                        // Follower animation
                        setPlayingCardAnim({
                            card,
                            sourceIndex: -1, // Remote player's card
                            startX,
                            startY,
                            targetX,
                            targetY,
                            finalX,
                            finalY,
                            own: false,
                            onComplete: () => {
                                landImpact(card);
                                setPlayingCardAnim(null);
                            }
                        });
                    }
                }
                return;
            }

            // REMATCH_REQUEST: Opponent wants a rematch
            if (msg.type === 'REMATCH_REQUEST') {
                if (!gameStateRef.current.winnerId || rematchStartingRef.current) return;
                console.log('[GameScreen] Opponent requested rematch');
                opponentRematchRef.current = true;
                opponentRematchClassRef.current = isClassType(msg.playerClass) ? msg.playerClass : undefined;
                opponentRematchDeckRef.current = Array.isArray(msg.deck) ? msg.deck as DeckList : undefined;
                opponentRematchFrameRef.current = sanitizeFrameId(msg.frame);
                opponentRematchLookRef.current = sanitizeMatchLook(msg.look);
                setOpponentRematchRequested(true);
                acceptRematchAsHost();
                return;
            }

            // REMATCH_ACCEPT: Opponent accepted rematch - start new game
            if (msg.type === 'REMATCH_ACCEPT') {
                const deck = rematchDeckRef.current;
                if (!isJoinSide || !deck || rematchStartingRef.current || !gameStateRef.current.winnerId) return;
                rematchStartingRef.current = true;
                opponentRematchFrameRef.current = sanitizeFrameId(msg.frame);
                opponentRematchLookRef.current = sanitizeMatchLook(msg.look);
                console.log('[GameScreen] Opponent accepted rematch - starting new game');
                startRematch(deck, isClassType(msg.playerClass) ? msg.playerClass : undefined);
                return;
            }


            // STAMP: Opponent sent a stamp
            // ※ スタンプはゲーム状態に一切影響を与えない独立した処理
            if (msg.type === 'STAMP') {
                console.log('[GameScreen] Opponent sent stamp:', msg.stampId);

                // 前のタイマーをクリア（連続受信対応）
                if (stampDisplayTimerRef.current) {
                    clearTimeout(stampDisplayTimerRef.current);
                    stampDisplayTimerRef.current = null;
                }

                playStampSound(msg.stampId, msg.playerClass || opponent?.class || 'SENKA');

                const stamp: StampDisplay = {
                    stampId: msg.stampId,
                    playerId: opponentPlayerId,
                    playerClass: msg.playerClass || opponent?.class || 'SENKA',
                    timestamp: Date.now()
                };
                spectatorHub?.stamp(stamp);
                // 一度nullにしてから設定（連続受信時のアニメーションリセット用）
                setDisplayedStamp(null);
                requestAnimationFrame(() => {
                    setDisplayedStamp(stamp);
                });
                // 一定時間後に非表示
                stampDisplayTimerRef.current = setTimeout(() => {
                    setDisplayedStamp(prev => prev?.timestamp === stamp.timestamp ? null : prev);
                    stampDisplayTimerRef.current = null;
                }, 3000);
                return;
            }

            // ACTION: Individual game actions
            if (msg.type === 'ACTION') {
                const action = msg.payload as BattleAction;
                if (!action || !['PLAY_CARD', 'ATTACK', 'EVOLVE', 'END_TURN', 'TOGGLE_EXTRA_PP', 'CONCEDE'].includes(action.type)) return;
                if (action.type === 'TOGGLE_EXTRA_PP' && action.active !== undefined && typeof action.active !== 'boolean') return;
                if (isHost) {
                    if (action.playerId !== opponentPlayerId || !initialStateSentRef.current || msg.sequence != null) return;
                    guestActivityRef.current = Date.now();
                    const request = Number.isSafeInteger(msg.request) ? msg.request : undefined;
                    if (request !== undefined) {
                        if (handledRequestsRef.current.includes(request)) {
                            // Already applied: only answer again (the guest may have stopped waiting for the first reply).
                            const done = gameStateRef.current.netOutbox?.find(entry => entry.request === request);
                            if (done) adapter.send({
                                type: 'ACTION', payload: done.action, sequence: done.sequence,
                                effectsBefore: done.effectsBefore, request,
                            });
                            console.warn('[GameScreen] Repeated request ignored', request);
                            return;
                        }
                        handledRequestsRef.current = [...handledRequestsRef.current, request].slice(-64);
                    }
                    sendBattleAction(action, true, request);
                } else {
                    if (!initialStateReceivedRef.current || !Number.isSafeInteger(msg.sequence) ||
                        (action.playerId !== currentPlayerId && action.playerId !== opponentPlayerId)) return;
                    const effectsBefore = Number.isSafeInteger(msg.effectsBefore) && msg.effectsBefore >= 0 ? msg.effectsBefore : undefined;
                    dispatch({ type: 'BATTLE_ACTION', action, sequence: msg.sequence, remote: action.playerId !== currentPlayerId, effectsBefore });
                    if (action.playerId === currentPlayerId) {
                        if (msg.request != null && msg.request === awaitingEchoRef.current?.request) clearAwaitingEcho();
                        return;
                    }
                }
                console.log('[GameScreen] Processing remote action:', action.type, 'from player:', action.playerId);

                // Handle Remote Visual Effects（決着理由の確定は reducer の winReason に一本化する）
                if (action.type === 'ATTACK') {
                    const { playerId, payload } = action;
                    const remoteState = gameStateRef.current;
                    const attackerPlayer = remoteState.players[playerId];
                    // instanceId が載っていればそれで探す（添字のずれに強い）
                    const byId = (board: (CardModel | null)[] | undefined, id?: string) =>
                        id ? board?.find(c => c && (c as any).instanceId === id) : undefined;
                    const attackerCard = byId(attackerPlayer?.board, payload.attackerInstanceId) ?? attackerPlayer?.board[payload.attackerIndex];
                    const targetIdx = payload.targetIsLeader ? -1 : payload.targetIndex;
                    const targetPid = playerId === 'p1' ? 'p2' : 'p1';
                    if (attackerCard) {
                        // Get target instanceId for accurate visual positioning
                        const targetPlayer = remoteState.players[targetPid];
                        const targetCard = payload.targetIsLeader ? null
                            : (byId(targetPlayer?.board, payload.targetInstanceId) ?? targetPlayer?.board[payload.targetIndex]);
                        const targetInstanceId = targetCard ? (targetCard as any).instanceId : undefined;
                        // 自分の攻撃と同じ演出（溜め → 突っ込み → 止め → 閃光、反撃も）
                        presentAttack({
                            attackerPid: playerId,
                            attackerInstanceId: (attackerCard as any).instanceId,
                            attackerIndex: payload.attackerIndex,
                            targetIsLeader: !!payload.targetIsLeader,
                            targetIndex: targetIdx,
                            targetInstanceId,
                            effectType: attackFxOf(attackerCard),
                            power: (attackerCard as any).currentAttack || 0,
                            counterEffectType: targetCard && ((targetCard as any).currentAttack || 0) > 0 ? attackFxOf(targetCard as CardModel) : null,
                        });
                    }
                } else if (action.type === 'PLAY_CARD') {
                    // Note: Animation is now handled by PLAY_CARD_ANIM message
                    // This just applies the game state change
                } else if (action.type === 'EVOLVE') {
                    // Note: Animation is now handled by EVOLVE_ANIM message
                    // This just applies the game state change
                } else if (action.type === 'END_TURN') {
                    console.log('[GameScreen] Remote END_TURN received, turn switching to:',
                        action.playerId === 'p1' ? 'p2' : 'p1');
                    // CRITICAL FIX: Reset isEndingTurnRef when receiving remote END_TURN
                    // This prevents a stuck handleEndTurn from dispatching END_TURN again
                    // after the turn has already switched
                    // Only reset if it's currently set (handleEndTurn was in progress)
                    if (isEndingTurnRef.current && gameStateRef.current.activePlayerId === action.playerId) {
                        isEndingTurnRef.current = false;
                        setIsEndingTurn(false);
                        console.log('[GameScreen] Reset isEndingTurnRef due to remote END_TURN');
                    }
                }
            }
        };

        const unsubscribeMessages = adapter.onMessage(handleMessage);

        // Send HANDSHAKE to opponent with player name (for online play only)
        // Use handshakeSentRef to prevent re-sending on useEffect re-runs (triggered by gameState changes)
        if (gameMode !== 'CPU' && !handshakeSentRef.current) {
            handshakeSentRef.current = true;
            adapter.send({
                type: 'HANDSHAKE',
                // ゲストは使うデッキとリーダー枠も送る（ホストがエンジンで組む）
                payload: { name: playerName, class: playerClass, timer: timerEnabled, proto: PROTOCOL_VERSION, deck: isJoinSide ? getActiveDeck(playerClass) : undefined, frame: lockedMatchFrameRef.current, look: lockedLook }
            });
            console.log('[GameScreen] Sent HANDSHAKE:', playerName, playerClass);
        }

        const unsubscribeClose = adapter.onClose(() => {
            clearAwaitingEcho();
            clearGuestQueue();
            // Use ref to get latest gameState (avoid stale closure)
            const currentGameState = gameStateRef.current;

            // ゲームが既に終了している場合（phase === 'GAME_OVER' または winnerId が設定済み）
            // 切断メッセージを表示せず、静かに切断する
            const isGameOver = currentGameState.phase === 'GAME_OVER' || currentGameState.winnerId;

            // For CASUAL_MATCH/RANKED_MATCH, don't show alert if game is already over
            // The player will naturally go back to title after viewing results
            if (isGameOver) {
                setMyRematchRequested(false);
                setOpponentRematchRequested(false);
                setOpponentDisconnected(true);
                return;
            }
            if ((isJoinSide && !initialStateReceivedRef.current) || (isOnlineMode && !introCompletedRef.current)) {
                setIntroSyncFailed(true);
                return;
            }

            // For online play: If game is still in progress, treat disconnect as opponent surrender
            // The remaining player wins（既に勝者確定済みなら reducer 側で上書きを抑止する）
            if (gameMode !== 'CPU' && !isGameOver) {
                console.log('[GameScreen] Opponent disconnected during game - treating as surrender, player wins');
                setOpponentDisconnected(true);
                dispatch({
                    type: 'OPPONENT_DISCONNECT',
                    winnerId: currentPlayerId,
                    log: '相手との接続が切断されました。あなたの勝利です！',
                });
                return; // Don't show alert or force return - let victory animation play
            }

            // For other cases (e.g., lobby/room match with no game in progress)
            alert('相手との接続が切断されました。\nタイトルに戻ります。');
            onLeave();
        });

        return () => {
            unsubscribeMessages();
            unsubscribeClose();
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [adapter, playSE, playEffect, gameMode, onLeave, currentPlayerId, isJoinSide, isOnlineMode, spectatorHub]);  // gameState removed to prevent infinite loop - accessed via ref instead

    // ===== 観戦: ホストの写し・演出の出来事・スタンプを受け取る（ゲストが相手の動きを再生する関数をそのまま使う） =====
    const presentSpectatorFx = (fx: SpectatorFx) => {
        console.log('[Spectate] FX:', fx.kind);
        const state = gameStateRef.current;
        const boardIndex = (pid: string, alias?: string) =>
            alias ? (state.players[pid]?.board.findIndex(card => card?.instanceId === alias) ?? -1) : -1;
        const unit = scaleInfoRef.current.scale;
        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        switch (fx.kind) {
            case 'attack': {
                const targetPid = fx.pid === 'p1' ? 'p2' : 'p1';
                presentAttack({
                    attackerPid: fx.pid,
                    attackerInstanceId: fx.attacker,
                    attackerIndex: boardIndex(fx.pid, fx.attacker),
                    targetIsLeader: fx.targetIsLeader,
                    targetIndex: fx.targetIsLeader ? -1 : boardIndex(targetPid, fx.target),
                    targetInstanceId: fx.target,
                    effectType: fx.effectType ? fxFromWire(fx.effectType, fx.fx) : undefined,
                    power: fx.power,
                    counterEffectType: fx.counterEffectType ? fxFromWire(fx.counterEffectType, fx.counterFx) : null,
                });
                return;
            }
            case 'effect':
                // ゲストの EFFECT と同じく、盤面の位置が描き終わるのを少し待つ
                setTimeout(() => {
                    if (fx.buff) playBuffEffect(fx.targetPid, fx.targetIndex, fx.buff.atk, fx.buff.hp, fx.target);
                    else playEffect(fxFromWire(fx.effectType, fx.fx), fx.targetPid, fx.targetIndex, fx.target);
                }, 50);
                return;
            case 'evolve': {
                const followerIndex = boardIndex(fx.pid, fx.card);
                const card = followerIndex >= 0 ? state.players[fx.pid].board[followerIndex] : null;
                if (!card) return;
                const mine = fx.pid === currentPlayerId;
                const visualIndex = (mine ? visualPlayerBoardRef.current : visualOpponentBoardRef.current)
                    .findIndex((c: any) => c && c.instanceId === fx.card);
                const cardEl = visualIndex >= 0 ? (mine ? playerBoardRefs.current : opponentBoardRefs.current)[visualIndex] : null;
                let startX = centerX;
                let startY = centerY + (mine ? 70 : -70) * unit;
                if (cardEl) {
                    const rect = cardEl.getBoundingClientRect();
                    startX = rect.left + rect.width / 2;
                    startY = rect.top + rect.height / 2;
                }
                // isRemote: 終わってもエンジンへは何も送らない（進化した姿は次の写しで届く）
                setEvolveAnimation({
                    card,
                    evolvedImageUrl: card.evolvedImageUrl || getCardDefinition(card.id)?.evolvedImageUrl,
                    startX,
                    startY,
                    phase: 'ZOOM_IN',
                    followerIndex,
                    sourcePlayerId: fx.pid,
                    useSep: fx.useSep,
                    isRemote: true
                });
                playSE('fon.mp3', 0.7);
                return;
            }
            case 'play': {
                const definition = getCardDefinition(fx.card.name);
                const card: CardModel = definition?.name === fx.card.name
                    ? { ...definition, cost: fx.card.cost, instanceId: fx.card.alias }
                    : { id: fx.card.name, name: fx.card.name, cost: fx.card.cost, type: fx.card.type, description: '', instanceId: fx.card.alias };
                const mine = fx.pid === currentPlayerId;
                const side = state.players[fx.pid];
                const landing = typeof fx.targetBoardIndex === 'number' && fx.targetBoardIndex >= 0
                    ? fx.targetBoardIndex : side.board.filter(c => c !== null).length;
                // 下の手札から出たカードは、飛んでいる間は手札から消す（見せない部屋では裏の 1 枚）
                const handIndex = !mine ? -1 : spectate?.handsVisible
                    ? side.hand.findIndex(c => c.instanceId === fx.card.alias) : side.hand.length - 1;
                let finalX: number | undefined;
                let finalY: number | undefined;
                if (fx.card.type !== 'SPELL') {
                    const boardCount = Math.max(1, landing + 1);
                    if (mine) {
                        // 自分の側の着地（handlePlayCard と同じ計算）
                        const boardAreaRect = boardRef.current?.getBoundingClientRect();
                        const boardCenterX = boardAreaRect ? boardAreaRect.left + boardAreaRect.width / 2 : centerX;
                        finalX = boardCenterX + (landing - (boardCount - 1) / 2) * layout.step * unit;
                        finalY = centerY + 70 * unit;
                    } else {
                        // 相手の側の着地（ゲストの PLAY_CARD_ANIM と同じ計算）
                        finalX = centerX - (boardCount - 1) * layout.step * unit / 2 + landing * layout.step * unit;
                        finalY = centerY - 70 * unit;
                    }
                }
                if (mine) playSE('card.mp3', 0.5);
                setPlayingCardAnim({
                    card,
                    sourceIndex: handIndex,
                    startX: centerX,
                    startY: mine ? window.innerHeight - 80 * unit : 80 * unit,
                    targetX: centerX,
                    targetY: mine ? centerY : centerY - 100 * unit,
                    finalX,
                    finalY,
                    own: mine,
                    onComplete: () => {
                        if (fx.card.type !== 'SPELL') {
                            landImpact(card);
                        }
                        setPlayingCardAnim(null);
                    }
                });
                return;
            }
        }
    };
    const showSpectatorStamp = (stamp: SpectatorStamp) => {
        if (stampDisplayTimerRef.current) {
            clearTimeout(stampDisplayTimerRef.current);
            stampDisplayTimerRef.current = null;
        }
        playStampSound(stamp.stampId, stamp.playerClass);
        const shown: StampDisplay = { stampId: stamp.stampId, playerId: stamp.playerId, playerClass: stamp.playerClass, timestamp: Date.now() };
        setDisplayedStamp(null);
        requestAnimationFrame(() => setDisplayedStamp(shown));
        stampDisplayTimerRef.current = setTimeout(() => {
            setDisplayedStamp(prev => prev?.timestamp === shown.timestamp ? null : prev);
            stampDisplayTimerRef.current = null;
        }, 3000);
    };
    const spectatorHandlersRef = useRef({ fx: presentSpectatorFx, stamp: showSpectatorStamp });
    spectatorHandlersRef.current = { fx: presentSpectatorFx, stamp: showSpectatorStamp };
    // 写しの反映は描画まで遅れるので、演出の出来事はその前の写しが描き終わるまで待たせて順に出す
    const spectatorFxQueueRef = useRef(new SpectatorFxQueue<SpectatorFx>());
    const spectatorDrawnSeqRef = useRef(spectatorSync.seq);
    useEffect(() => {
        if (!isSpectator) return;
        const seq = spectatorSync.seq;
        // 表示用の盤面（useVisualBoard）は、この描画の effect で更新を予約して次の描画で DOM と参照に入る。
        // 2 フレーム待ってから出すと、出したばかりのカードの要素と visual*BoardRef がそろっている
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (seq > spectatorDrawnSeqRef.current) spectatorDrawnSeqRef.current = seq;
            for (const fx of spectatorFxQueueRef.current.release(seq)) spectatorHandlersRef.current.fx(fx);
        }));
    }, [isSpectator, spectatorSync.seq]);
    const spectateFeed = spectate?.feed;
    const spectatorRoundRef = useRef(spectate?.feed.snapshot?.round ?? 0);
    useEffect(() => {
        if (!spectateFeed) return;
        const apply = (state: GameState, sync: SpectateSync, reason?: VictoryReason, round?: number) => {
            if (round !== undefined && round !== spectatorRoundRef.current) {
                spectatorRoundRef.current = round;
                lastStatFxSeqRef.current = 0;
                setHpSuppressedRef.current.clear();
            }
            dispatch({ type: 'SYNC_STATE', payload: state });
            setSpectatorSync(sync);
            if (reason) setVictoryReason(reason);
        };
        // 作ってから購読するまでの間に届いた写し
        if (spectateFeed.state && spectateFeed.state !== gameStateRef.current) apply(spectateFeed.state, spectateFeed.sync, spectateFeed.snapshot?.reason, spectateFeed.snapshot?.round);
        return spectateFeed.subscribe({
            state: (state, snapshot, sync) => apply(state, sync, snapshot.reason, snapshot.round),
            fx: (fx, after) => {
                for (const ready of spectatorFxQueueRef.current.push(fx, after, spectatorDrawnSeqRef.current)) spectatorHandlersRef.current.fx(ready);
            },
            stamp: stamp => spectatorHandlersRef.current.stamp(stamp),
        });
    }, [spectateFeed, dispatch]);

    // AI Logic State
    const aiProcessing = React.useRef(false);
    const aiLastProgressAtRef = React.useRef<number>(0);
    const lastProcessedTurn = React.useRef<string | null>(null);

    // Generic Effect Processing Flag - MOVED UP

    // --- Drag State Ref for Smooth Performance ---
    // ===== 先行入力（予約） =====
    const [reservations, setReservationsState] = React.useState<Reservation[]>([]);
    const reservationsRef = React.useRef<Reservation[]>([]);
    const setReservations = React.useCallback((next: Reservation[]) => { reservationsRef.current = next; setReservationsState(next); }, []);
    const clearReservations = React.useCallback(() => { if (reservationsRef.current.length) setReservations([]); }, [setReservations]);
    // 操作の入口（window の mouseup など、古い描画の関数からも）から、いつも今の描画の処理を呼ぶ
    const inputRef = React.useRef<{
        /** 今は予約になるか。hand = 手札から出す時（引いたカードが手札に収まるまで待つ） */
        mustReserve: (hand?: boolean) => boolean;
        canReserve: () => boolean;
        canReserveEvolve: (useSep: boolean) => boolean;
        flying: () => InFlight;
        reserve: (next: Reservation) => void;
        drop: (drag: NonNullable<typeof dragStateRef.current>, hover: { type: 'LEADER' | 'FOLLOWER'; playerId: string; instanceId?: string } | null) => void;
        attack: (attackerId: string, targetId: string | null | undefined) => boolean;
        run: () => void;
    }>();
    const reserveClock = React.useRef({ idle: 0, fail: 0, last: 0 });
    const sentAttacksRef = React.useRef(new Map<string, number>());
    const [endTurnAsk, setEndTurnAsk] = React.useState<{ attack: boolean; play: boolean } | null>(null);
    useEffect(() => {
        // 番が変わる・決着・再戦では、予約も確認も残さない
        clearReservations();
        setEndTurnAsk(null);
        sentAttacksRef.current.clear();
    }, [gameState.activePlayerId, gameState.turnCount, gameState.winnerId, clearReservations]);

    const dragStateRef = React.useRef<{
        sourceType: 'HAND' | 'BOARD' | 'EVOLVE';
        sourceIndex: number;
        sourceInstanceId?: string; // Add instanceId
        startX: number; // Screen coordinates
        startY: number; // Screen coordinates
        currentX: number; // Screen coordinates
        currentY: number; // Screen coordinates
        offsetX: number;
        offsetY: number;
        useSep?: boolean;
    } | null>(null);

    // Evolution Animation State
    const [evolveAnimation, setEvolveAnimation] = React.useState<{
        card: any;
        evolvedImageUrl?: string;
        startX: number; // Screen coordinates
        startY: number; // Screen coordinates
        phase: 'ZOOM_IN' | 'WHITE_FADE' | 'FLIP' | 'REVEAL' | 'ZOOM_OUT' | 'LAND';
        followerIndex: number;
        useSep: boolean;
        targetId?: string;
        targetIds?: string[];
        choice?: number; // 超進化時に選んだ効果（1 から）
        isRemote?: boolean;
        sourcePlayerId?: string;
    } | null>(null);

    // --- Card Play Lock to prevent double play ---
    const cardPlayLockRef = React.useRef(false);
    const lastPlayedInstanceIdRef = React.useRef<string | null>(null);
    // --- End Turn Lock (moved here for access in handleMessage) ---
    const isEndingTurnRef = React.useRef(false);

    // --- State Refs for AI Timing (Moved here to ensure access to all states) ---
    const activeEffectsRef = React.useRef(activeEffects);
    const animatingCardsRef = React.useRef(animatingCards);
    const playingCardAnimRef = React.useRef(playingCardAnim);
    const evolveAnimationRef = React.useRef(evolveAnimation);

    useEffect(() => {
        activeEffectsRef.current = activeEffects;
        animatingCardsRef.current = animatingCards;
        playingCardAnimRef.current = playingCardAnim;
        evolveAnimationRef.current = evolveAnimation;
    }, [activeEffects, animatingCards, playingCardAnim, evolveAnimation]);

    // 登場演出の途中（晴れた時）で、もうセリフを言ったカード
    const entranceVoicedRef = React.useRef<typeof playingCardAnim>(null);
    const finishCardAnimation = useCallback((animation: NonNullable<typeof playingCardAnim>) => {
        if (playingCardAnimRef.current !== animation) return;
        playingCardAnimRef.current = null;
        try {
            animation.onComplete();
            // 出した時のセリフ（自分・相手・CPU・観戦のどれも、ここを通って場に着く）
            if (animation.card.type !== 'SPELL' && entranceVoicedRef.current !== animation) playCardVoice(animation.card, 'play', audioSettingsRef.current);
        } catch (error) {
            console.warn('[GameScreen] Card animation completion failed', error);
        } finally {
            cardPlayLockRef.current = false;
            setPlayingCardAnim(null);
        }
    }, []);
    useEffect(() => {
        if (!playingCardAnim) return;
        const timeout = setTimeout(() => finishCardAnimation(playingCardAnim), entrance ? (ENTRANCE_TIME[entrance].rest ?? ENTRANCE_TIME[entrance].end) + 1500 : 2500);
        return () => clearTimeout(timeout);
    }, [playingCardAnim, finishCardAnimation, entrance]);
    // 登場演出の音は、始まりから終わりまでで 1 本
    useEffect(() => {
        if (entrance) playSE(entranceSe(entrance), 0.9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [playingCardAnim]);
    // 相手が演出を飛ばした・相手の方が早く終わった時: もう場に出ているので、こちらの演出も終える
    useEffect(() => {
        if (!entrance || !playingCardAnim) return;
        if ([...visualPlayerBoard, ...visualOpponentBoard].some(c => c?.instanceId === playingCardAnim.card.instanceId)) finishCardAnimation(playingCardAnim);
    }, [entrance, playingCardAnim, visualPlayerBoard, visualOpponentBoard, finishCardAnimation]);

    // --- Final Cannon Special SE ---
    useEffect(() => {
        if (playingCardAnim && playingCardAnim.card.name === '天下布舞・ファイナルキャノン') {
            if (audioSettings.seEnabled) {
                const beamAudio = new Audio(getAssetUrl('/se/beam.mp3'));
                beamAudio.volume = audioSettings.se * 0.8;
                beamAudio.play().catch(e => console.warn("SE Play prevented", e));
            }
        }
    }, [playingCardAnim, audioSettings]);

    // --- カードのセリフ: スペルは使った時（場に出ないので）。フォロワーは場に着いた時で、finishCardAnimation で鳴らす ---
    useEffect(() => {
        if (playingCardAnim?.card.type === 'SPELL') playCardVoice(playingCardAnim.card, 'play', audioSettingsRef.current, 150);
    }, [playingCardAnim]);

    // 描いた直後（位置を測るほかの effect より先）にそろえる
    React.useLayoutEffect(() => {
        visualPlayerBoardRef.current = visualPlayerBoard;
        visualOpponentBoardRef.current = visualOpponentBoard;
    }, [visualPlayerBoard, visualOpponentBoard]);

    // Handle Evolve with Animation
    // CRITICAL: Use instanceId to ensure animation and processing target the same card
    // 超進化時に 1 つ選ぶ効果（ユウリ-NT）: 選ぶまで進化を始めない。キャンセルなら進化しない
    const [evolveChoice, setEvolveChoice] = useState<{ instanceId: string; targetId?: string; targetIds?: string[] } | null>(null);
    const evolveChoiceCard = evolveChoice && player.board.find(card => card?.instanceId === evolveChoice.instanceId && !card.hasEvolved);
    useEffect(() => {
        if (gameState.activePlayerId !== currentPlayerId || gameState.winnerId || !evolveChoiceCard) setEvolveChoice(null);
    }, [gameState.activePlayerId, currentPlayerId, gameState.winnerId, evolveChoiceCard]);

    const handleEvolveWithAnimation = (visualIndex: number, useSep: boolean, targetId?: string, instanceId?: string, targetIds?: string[], choice?: number) => {
        if (isSpectator) return; // 観戦者は操作しない
        if (evolveAnimationRef.current) return;
        if (isAwaitingEcho()) return;
        const playerBoard = playerRef.current.board;

        // Find actual board index using instanceId (critical for correct targeting)
        const actualFollowerIndex = instanceId
            ? playerBoard.findIndex(c => c && (c as any).instanceId === instanceId)
            : visualIndex;

        const card = actualFollowerIndex >= 0 ? playerBoard[actualFollowerIndex] : null;
        if (!card) return;

        // Already evolved cards cannot evolve or super-evolve again
        if (card.hasEvolved) {
            console.log('[GameScreen] Cannot evolve: card already evolved');
            return;
        }

        if (useSep && card.superEvolveChoices && !choice) {
            setEvolveChoice({ instanceId: card.instanceId, targetId, targetIds });
            return;
        }

        // Get the card's current position on the board (using visual index for display position)
        const cardEl = playerBoardRefs.current[visualIndex];

        // Default to board center if card element is missing
        let startX = window.innerWidth / 2;
        let startY = window.innerHeight / 2;

        if (cardEl) {
            const rect = cardEl.getBoundingClientRect();
            startX = rect.left + rect.width / 2;
            startY = rect.top + rect.height / 2;
        }

        // Send animation start message to opponent immediately (for sync)
        // CRITICAL: Send actualFollowerIndex (real board index) for engine processing
        // Also send instanceId for accurate visual positioning on opponent's screen
        const cardInstanceId = (card as any).instanceId;
        if (gameMode !== 'CPU' && connected && adapter) {
            adapter.send({
                type: 'EVOLVE_ANIM',
                payload: { playerId: currentPlayerId, followerIndex: actualFollowerIndex, useSep, targetId, instanceId: cardInstanceId }
            });
        }
        if (spectatorHub) spectatorHub.fx({ kind: 'evolve', pid: currentPlayerId, instanceId: cardInstanceId, useSep });

        setEvolveAnimation({
            card,
            evolvedImageUrl: card.evolvedImageUrl,
            startX,
            startY,
            phase: 'ZOOM_IN',
            followerIndex: actualFollowerIndex, // Use actual board index for engine processing
            useSep,
            targetId,
            targetIds,
            choice,
            sourcePlayerId: currentPlayerId
        });
        playSE('fon.mp3', 0.7); // Evolve sound
    };

    // Ref for pending evolve action (to dispatch after animation completes)
    const pendingEvolveRef = React.useRef<{
        followerIndex: number;
        useSep: boolean;
        targetId?: string;
        isRemote?: boolean;
        playerId: string; // Add playerId
        sourcePlayerId?: string;
    } | null>(null);

    // Handle Evolution Animation Phase Change - use useCallback to prevent unnecessary re-renders
    const handleEvolvePhaseChange = React.useCallback((newPhase: 'ZOOM_IN' | 'WHITE_FADE' | 'FLIP' | 'REVEAL' | 'ZOOM_OUT' | 'LAND' | 'DONE') => {
        console.log('[GameScreen] handleEvolvePhaseChange:', newPhase);
        if (evolveAnimationRef.current && !evolveAnimationRef.current.isRemote && evolveAnimationRef.current.sourcePlayerId === opponentPlayerId) {
            aiLastProgressAtRef.current = Date.now();
        }
        if (newPhase === 'WHITE_FADE') {
            playSE('fon.mp3', 0.7); // Evolve sound for all (including opponent)
        }
        if (newPhase === 'LAND') {
            playSE('gan.mp3', 0.6);
        }
        if (newPhase === 'DONE') {
            // Animation complete - Execute Evolve Action
            const currentAnim = evolveAnimationRef.current;
            if (currentAnim && !gameStateRef.current.winnerId) {
                playCardVoice(currentAnim.card, currentAnim.useSep ? 'superEvolve' : 'evolve', audioSettingsRef.current);
            }
            if (currentAnim && !currentAnim.isRemote) {
                const executePlayerId = currentAnim.sourcePlayerId || currentPlayerId;
                const state = gameStateRef.current;
                const followerIndex = state.players[executePlayerId].board.findIndex(card =>
                    card?.instanceId === currentAnim.card.instanceId);
                if (followerIndex >= 0 && !state.winnerId && state.activePlayerId === executePlayerId) {
                    if (executePlayerId === opponentPlayerId) aiLastProgressAtRef.current = Date.now();
                    sendBattleAction({
                        type: 'EVOLVE',
                        playerId: executePlayerId,
                        payload: { followerIndex, useSep: currentAnim.useSep, targetId: currentAnim.targetId, targetIds: currentAnim.targetIds, choice: currentAnim.choice },
                    });
                }
            }
            // 本物の姿が変わる（神の光が灯りきる）まで、現れたカードを重ねておく
            const superEntrance = currentAnim && superEntranceOf(currentAnim.card, currentAnim.useSep);
            if (currentAnim && superEntrance) {
                setLandedCard({ card: superEvolvedLook(currentAnim.card, superEntrance === 'DESCENT'), own: currentAnim.sourcePlayerId === currentPlayerId, x: currentAnim.startX, y: currentAnim.startY, hold: superEntrance === 'DESCENT' ? 900 : 300 });
            }
            // Clear animation
            evolveAnimationRef.current = null;
            setEvolveAnimation(null);
        } else {
            setEvolveAnimation(prev => prev ? { ...prev, phase: newPhase } : null);
        }
    }, [sendBattleAction, currentPlayerId, opponentPlayerId, playSE]);

    const evolvingCard = evolveAnimation?.card;
    useEffect(() => {
        if (!evolvingCard) return;
        // 保険: 正常は約 5.2 秒、降臨は約 8.5 秒（タイマーの遅延で延びる）。約 2 倍
        const timeout = setTimeout(() => {
            if (evolveAnimationRef.current?.card === evolvingCard) handleEvolvePhaseChange('DONE');
        }, superEntranceOf(evolvingCard, true) ? 17_000 : 12_000);
        return () => clearTimeout(timeout);
    }, [evolvingCard, handleEvolvePhaseChange]);

    // Handle Play Card with Animation
    const [playChoice, setPlayChoice] = useState<{ id: string; x: number; y: number } | null>(null);
    const choiceCard = playChoice && player.hand.find(card => card.instanceId === playChoice.id);
    useEffect(() => {
        if (gameState.activePlayerId !== currentPlayerId || gameState.winnerId || !choiceCard) setPlayChoice(null);
    }, [gameState.activePlayerId, currentPlayerId, gameState.winnerId, choiceCard]);

    // Match the engine's basic play constraints (including requireTarget) before starting animations or opening choices.
    const canStartHandPlay = (state: GameState, card: CardModel) => !isSpectator && canPlayCard(state, currentPlayerId, card);

    const buildPlayTargeting = (handCard: CardModel, index: number) => {
        const card = withActivePlayTargets(gameStateRef.current, currentPlayerId, handCard);
        const fanfareEffects = selectEffectsOf(card, 'PLAY');
        const slotted = slottedSelectEffectsOf(fanfareEffects);
        if (slotted.length > 0) {
            const first = slotted[0];
            const firstIsAlly = first.targetType === 'SELECT_ALLY_FOLLOWER' || first.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
            return {
                type: 'PLAY' as const,
                sourceIndex: index,
                sourceInstanceId: card.instanceId,
                allowedTargetPlayerId: firstIsAlly ? currentPlayerId : opponentPlayerId,
                allowLeader: first.targetType === 'SELECT_ENEMY_OR_LEADER',
                excludeInstanceId: first.targetType === 'SELECT_OTHER_ALLY_FOLLOWER' ? card.instanceId : undefined,
                steps: slotted,
                pickedIds: [] as string[],
            };
        }
        const firstEffect = fanfareEffects[0];
        const isAllyTarget = firstEffect?.targetType === 'SELECT_ALLY_FOLLOWER' || firstEffect?.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
        const allowedTargetPlayerId = isAllyTarget ? currentPlayerId : opponentPlayerId;
        const allowLeader = fanfareEffects.some(e => e.targetType === 'SELECT_ENEMY_OR_LEADER');
        return {
            type: 'PLAY' as const,
            sourceIndex: index,
            sourceInstanceId: card.instanceId,
            allowedTargetPlayerId,
            allowLeader,
            ignoreHidden: fanfareEffects.some(e => e.ignoreHidden),
            multi: multiSelectionFor(card, 'PLAY'),
        };
    };

    const canPlaySelectedHandCard = (card: CardModel) => {
        const liveCard = player.hand.find(c => card.instanceId ? c.instanceId === card.instanceId : c.id === card.id);
        return !!liveCard && canStartHandPlay(gameState, liveCard);
    };

    const handlePlayCard = (index: number, startX: number, startY: number, choice?: number) => {
        if (isSpectator) return; // 観戦者は操作しない
        if (isAwaitingEcho()) return;
        // Use Ref to ensure we have the latest player state
        const currentPlayer = playerRef.current;
        const card = currentPlayer.hand[index];

        // CRITICAL: Prevent double card play
        if (!card) {
            console.warn('[handlePlayCard] Card not found at index:', index);
            return;
        }

        if (!canStartHandPlay(gameStateRef.current, card)) return;

        // Check if this exact card was already played (using instanceId)
        if (card.instanceId && lastPlayedInstanceIdRef.current === card.instanceId) {
            console.warn('[handlePlayCard] Duplicate play blocked for instanceId:', card.instanceId);
            return;
        }

        // Check card play lock
        if (cardPlayLockRef.current) {
            console.warn('[handlePlayCard] Card play locked, ignoring duplicate call');
            return;
        }

        // Set lock and track played card
        if (card.playChoices && !choice) {
            if (card.instanceId) setPlayChoice({ id: card.instanceId, x: startX, y: startY });
            setDragState(null);
            return;
        }

        cardPlayLockRef.current = true;
        lastPlayedInstanceIdRef.current = card.instanceId || null;

        // カードをプレイする瞬間にSE再生
        playSE('card.mp3', 0.5);

        // Check if card needs a target and identify which side
        // 条件（コンボ・連携など）を満たさない効果の対象は選ばせない
        const aimed = withActivePlayTargets(gameStateRef.current, currentPlayerId, card);
        const fanfareTrigger = aimed.triggers?.find(t => t.trigger === 'FANFARE');
        // 対象を選ぶ効果があればそれで敵・味方を決める（〈指揮官〉あじゃ: 1 つ目は味方全体への守護、2 つ目が相手 1 体の破壊）
        const firstEffect = fanfareTrigger?.effects.find(e => e.targetType?.startsWith('SELECT_')) ?? fanfareTrigger?.effects[0];

        // Extended logic: identify target side based on effect type or targetType
        let allowedTargetPlayerId = opponentPlayerId; // Default to Enemy
        const isAllyTarget = firstEffect?.targetType === 'SELECT_ALLY_FOLLOWER' || firstEffect?.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
        if (firstEffect) {
            // SELECT_ALLY_FOLLOWER and SELECT_OTHER_ALLY_FOLLOWER explicitly target own followers
            if (isAllyTarget) {
                allowedTargetPlayerId = currentPlayerId;
            } else if (['GRANT_PASSIVE', 'BUFF_STATS', 'HEAL_FOLLOWER'].includes(firstEffect.type)) {
                // Legacy check for effect types that typically target self
                allowedTargetPlayerId = currentPlayerId;
            }
        }

        const allowLeader = firstEffect?.targetType === 'SELECT_ENEMY_OR_LEADER' ||
            (aimed.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.targetType === 'SELECT_ENEMY_OR_LEADER')) ?? false);
        const needsTarget =
            (aimed.type === 'SPELL' && aimed.triggers?.some(t => t.effects.some(e => e.targetType && SELECT_TARGET_TYPES.includes(e.targetType)))) ||
            (aimed.type === 'FOLLOWER' && (
                (aimed.triggerAbilities?.FANFARE?.targetType && SELECT_TARGET_TYPES.includes(aimed.triggerAbilities.FANFARE.targetType)) ||
                aimed.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.targetType && SELECT_TARGET_TYPES.includes(e.targetType)))
            ));

        // Check valid targets on the appropriate board
        // AURA: 相手のカード効果で選べない
        // STEALTH: 相手から攻撃対象に選べない＆相手のカード効果で選べない
        const targetBoard = gameStateRef.current.players[allowedTargetPlayerId].board;
        const hasValidTargets = allowLeader || targetBoard.some(c =>
            c && (
                allowedTargetPlayerId === currentPlayerId || // Own units are usually always valid
                firstEffect?.ignoreHidden ||
                (!c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA')) // STEALTH and AURA prevent targeting
            )
        );

        console.log(`[handlePlayCard] needsTarget: ${needsTarget}, allowedTarget: ${allowedTargetPlayerId}, allowLeader: ${allowLeader}, hasValidTargets: ${hasValidTargets}`);

        if (needsTarget && hasValidTargets) {
            setTargetingState(buildPlayTargeting(card, index));
            setDragState(null); // Stop dragging
            return;
        }

        // Determine target position in screen coordinates (Center of game area - aligned with leader)
        const targetX = window.innerWidth / 2;
        const targetY = window.innerHeight / 2;

        // Calculate board position for landing (Followers only)
        let finalX: number | undefined;
        let finalY: number | undefined;

        if (card.type === 'FOLLOWER') {
            const currentBoard = gameStateRef.current.players[currentPlayerId].board;
            const validCards = currentBoard.filter(c => c !== null);
            const newBoardSize = validCards.length + 1;
            const newIndex = validCards.length;

            const spacing = layout.step * scale; // Use correct constant
            const offsetX = (newIndex - (newBoardSize - 1) / 2) * spacing;

            // Calculate Board Center in screen coordinates
            const boardAreaRect = boardRef.current?.getBoundingClientRect();
            const boardCenterX = boardAreaRect ? boardAreaRect.left + boardAreaRect.width / 2 : window.innerWidth / 2;

            finalX = boardCenterX + offsetX;

            // Determine Y: Player slots are centered in board area
            finalY = (window.innerHeight / 2) + (layout.row * scale);
        }

        const onComplete = () => {
            if (card.type !== 'SPELL') {
                landImpact(card);
            }
            // Dispatch only once
            // Note: targetId should be retrieved from the current interaction state if applicable
            dispatchAndSend({ type: 'PLAY_CARD', playerId: currentPlayerId, payload: { cardIndex: index, instanceId: card.instanceId, choice } });
            setPlayingCardAnim(null);

            // Release card play lock after processing
            setTimeout(() => {
                cardPlayLockRef.current = false;
            }, 100); // Small delay to prevent rapid re-triggering
        };

        // Send PLAY_CARD_ANIM to opponent for synchronized animation
        // Calculate target board index for accurate landing position on remote client
        const targetBoardIndex = card.type === 'FOLLOWER'
            ? gameStateRef.current.players[currentPlayerId].board.filter(c => c !== null).length
            : undefined;
        if (gameMode !== 'CPU' && connected && adapter) {
            adapter.send({
                type: 'PLAY_CARD_ANIM',
                payload: { playerId: currentPlayerId, cardIndex: index, card, targetBoardIndex }
            });
        }
        if (spectatorHub) spectatorHub.fx({ kind: 'play', pid: currentPlayerId, card, targetBoardIndex });

        setPlayingCardAnim({
            card,
            sourceIndex: index,
            startX,
            startY,
            targetX,
            targetY,
            finalX,
            finalY,
            own: true,
            onComplete
        });

    };

    // Dispatch Helper
    const dispatchAndSend = sendBattleAction;

    // Process pending evolve action when animation completes
    React.useEffect(() => {
        if (!evolveAnimation && pendingEvolveRef.current) {
            const pending = pendingEvolveRef.current;
            pendingEvolveRef.current = null;
            console.log('[GameScreen] Dispatching pending evolve action for:', pending.playerId);
            dispatchAndSend({
                type: 'EVOLVE',
                playerId: pending.playerId, // Use stored playerId
                payload: {
                    followerIndex: pending.followerIndex,
                    useSep: pending.useSep,
                    targetId: pending.targetId
                }
            });
        }
    }, [evolveAnimation, currentPlayerId, dispatchAndSend]);

    // Refs for stable access in event handlers
    const playerRef = React.useRef(player);
    const gameStateRef = React.useRef(gameState);
    useLayoutEffect(() => {
        playerRef.current = player;
        gameStateRef.current = gameState;
    }, [player, gameState]);

    const sendStateRepair = useCallback((state: GameState) => {
        if (!adapter?.isConnected() || Date.now() - lastRepairRef.current < 1500) return;
        lastRepairRef.current = Date.now();
        console.warn('[GameScreen] Sending battle state repair', state.turnCount, state.actionSequence);
        adapter.send({ type: 'GAME_STATE', payload: { ...state, rejectedEndTurn: false, netOutbox: undefined }, repair: true });
    }, [adapter]);

    const sendStateCheck = useCallback((state: GameState) => {
        if (!adapter?.isConnected()) return;
        adapter.send({ type: 'STATE_CHECK', payload: {
            ...getStateCheck(state), resync: state.rejectedEndTurn || undefined
        } });
    }, [adapter]);

    // ゲスト: 手元の勝敗とホストの確定（GAME_RESULT）が食い違う間は接続を保ち、照合（修復）を求める。
    // ふだんは確定がすぐ届くので、1 秒待ってから求める。10 秒待っても確定しなければ切断時と同じ扱いにする。
    useEffect(() => {
        if (!isJoinSide || resultWaitExpired || opponentDisconnected) return;
        const local = gameState.winnerId;
        if ((!local && !hostResult) || local === hostResult) return;
        const ask = () => {
            if (!adapter?.isConnected()) return;
            adapter.send({ type: 'STATE_CHECK', payload: { ...getStateCheck(gameStateRef.current), resync: true } });
        };
        let retry: ReturnType<typeof setInterval> | undefined;
        const first = setTimeout(() => {
            ask();
            retry = setInterval(ask, 2000);
        }, 1000);
        const giveUp = setTimeout(() => {
            const state = gameStateRef.current;
            console.warn('[GameScreen] Host result did not settle', state.winnerId, hostResult);
            if (hostResult && state.winnerId !== hostResult) {
                // ホストの確定は届いている: ホストの勝敗・決着理由・ターン数に合わせて終える（ホストの保存と食い違わない）
                const meta = hostResultMetaRef.current?.winnerId === hostResult ? hostResultMetaRef.current : undefined;
                const nextWinReason = meta?.winReason === 'NORMAL'
                    ? undefined
                    : meta?.winReason !== undefined
                        ? meta.winReason
                        : state.winReason;
                dispatch({
                    type: 'SYNC_STATE',
                    payload: {
                        ...state,
                        phase: 'GAME_OVER',
                        winnerId: hostResult,
                        winReason: nextWinReason,
                        ...(meta?.turnCount !== undefined ? { turnCount: meta.turnCount } : {}),
                    },
                });
            } else {
                setResultWaitExpired(true);
            }
        }, 10_000);
        return () => {
            clearTimeout(first);
            clearInterval(retry);
            clearTimeout(giveUp);
        };
    }, [isJoinSide, gameState.winnerId, hostResult, resultWaitExpired, opponentDisconnected, adapter]);

    useEffect(() => {
        if (!isJoinSide || !gameSynced || !timerStarted) return;
        // Periodic checks also detect a stalled turn when neither player sends actions.
        const interval = setInterval(() => sendStateCheck(gameStateRef.current), 2500);
        return () => clearInterval(interval);
    }, [isJoinSide, gameSynced, timerStarted, sendStateCheck]);

    useEffect(() => {
        if (!timerStarted || !connected || gameMode === 'CPU') return;
        if (gameState.rejectedEndTurn && lastRejectedAction.current !== gameState.actionSequence) {
            lastRejectedAction.current = gameState.actionSequence;
            if (isHost) sendStateRepair(gameState);
            else sendStateCheck(gameState);
        } else if (isJoinSide && gameSynced && !gameState.pendingEffects.length) {
            sendStateCheck(gameState);
        }
    }, [gameState, gameMode, gameSynced, connected, timerStarted, isJoinSide, isHost, sendStateCheck, sendStateRepair]);



    const ignoreClickRef = React.useRef(false);

    // --- Track board instanceIds so bounced cards returning to hand do not trigger draw FX ---
    React.useEffect(() => {
        for (const c of player.board) if (c?.instanceId) knownBoardIdsRef.current.player.add(c.instanceId);
        for (const c of opponent.board) if (c?.instanceId) knownBoardIdsRef.current.opponent.add(c.instanceId);
    }, [player.board, opponent.board]);

    // --- Detect Draw (Hand instanceId diff, excluding bounced cards from board; handles same-count play+bounce) ---
    React.useEffect(() => {
        const prevSize = prevHandSizeRef.current;
        const currP = player.hand.length;
        const currO = opponent.hand.length;

        const countDrawn = (
            hand: typeof player.hand,
            prevIds: Set<string>,
            knownBoardIds: Set<string>,
            prevLen: number
        ): { drawn: number; nextIds: Set<string> } => {
            const nextIds = new Set<string>();
            let added = 0;
            let bounced = 0;
            let missingIds = false;
            for (const c of hand) {
                if (!c?.instanceId) { missingIds = true; continue; }
                nextIds.add(c.instanceId);
                if (!prevIds.has(c.instanceId)) {
                    if (knownBoardIds.has(c.instanceId)) {
                        knownBoardIds.delete(c.instanceId);
                        bounced += 1;
                    } else {
                        added += 1;
                    }
                }
            }
            // instanceId が無い非公開手札では枚数差分にフォールバック
            const drawn = missingIds ? Math.max(0, (hand.length - prevLen) - bounced) : Math.max(0, added);
            return { drawn, nextIds };
        };

        const pRes = countDrawn(player.hand, prevHandIdsRef.current.player, knownBoardIdsRef.current.player, prevSize.player);
        const oRes = countDrawn(opponent.hand, prevHandIdsRef.current.opponent, knownBoardIdsRef.current.opponent, prevSize.opponent);

        if (pRes.drawn > 0) {
            setDrawAnimation({ isPlayer: true, count: pRes.drawn });
            playSE('card.mp3', 0.5);
            setTimeout(() => setDrawAnimation(null), DRAW_ANIMATION_DURATION);
        }
        if (oRes.drawn > 0) {
            setDrawAnimation({ isPlayer: false, count: oRes.drawn });
            playSE('card.mp3', 0.5);
            setTimeout(() => setDrawAnimation(null), DRAW_ANIMATION_DURATION);
        }

        prevHandIdsRef.current = { player: pRes.nextIds, opponent: oRes.nextIds };
        prevHandSizeRef.current = { player: currP, opponent: currO };
    }, [player.hand, opponent.hand, audioSettings, playSE]);

    // --- AI Logic (Restored) ---

    // Reset card play lock when turn changes to player's turn
    // Also reset isEndingTurn to prevent stale state from blocking next turn
    useEffect(() => {
        cardPlayLockRef.current = false;
        // Guest: moves queued for the previous turn no longer apply.
        clearGuestQueue();
        lastPlayedInstanceIdRef.current = null;
        isEndingTurnRef.current = false;
        setIsEndingTurn(false);
        setTargetingState(null);
    }, [gameState.activePlayerId, gameState.turnCount, currentPlayerId, clearGuestQueue]);

    useEffect(() => {
        if (!targetingState) return;
        const { allowedTargetPlayerId, excludeInstanceId, sourceInstanceId, type, steps, pickedIds } = targetingState;
        const source = gameState.players[currentPlayerId];
        const sourceCards = type === 'PLAY' ? source.hand : source.board;
        if (steps) {
            const picked = pickedIds ?? [];
            const allPickedAlive = steps.slice(0, picked.length).every((step, i) => {
                const isAlly = step.targetType === 'SELECT_ALLY_FOLLOWER' || step.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
                const pid = isAlly ? currentPlayerId : opponentPlayerId;
                return gameState.players[pid].board.some(card => card?.instanceId === picked[i]);
            });
            const remainingValid = steps.slice(picked.length).every(step =>
                selectCandidates(gameState, currentPlayerId, step, sourceInstanceId).some(id => !picked.includes(id))
            );
            if (!gameState.winnerId && allPickedAlive && remainingValid && (!sourceInstanceId || sourceCards.some(card => card?.instanceId === sourceInstanceId))) return;
            setTargetingState(null);
            cardPlayLockRef.current = false;
            lastPlayedInstanceIdRef.current = null;
            return;
        }
        const targetId = allowedTargetPlayerId ?? opponentPlayerId;
        const hasTarget = Boolean(targetingState.allowLeader) || gameState.players[targetId].board.some(card => card &&
            card.instanceId !== excludeInstanceId && (targetId === currentPlayerId || targetingState.ignoreHidden ||
                (!card.passiveAbilities?.includes('STEALTH') && !card.passiveAbilities?.includes('AURA'))));
        if (!gameState.winnerId && hasTarget && (!sourceInstanceId || sourceCards.some(card => card?.instanceId === sourceInstanceId))) return;
        setTargetingState(null);
        cardPlayLockRef.current = false;
        lastPlayedInstanceIdRef.current = null;
    }, [targetingState, gameState, currentPlayerId, opponentPlayerId]);

    // Release a lock left behind by an interrupted interaction.
    useEffect(() => {
        const lockCheckInterval = setInterval(() => {
            // If lock is held but no animations are running, release it
            if (cardPlayLockRef.current &&
                !playingCardAnimRef.current &&
                !evolveAnimationRef.current &&
                !targetingState &&
                gameState.activePlayerId === currentPlayerId) {
                console.warn('[GameScreen] Safety release: Card play lock was stuck, releasing');
                cardPlayLockRef.current = false;
            }
        }, 3000); // Check every 3 seconds

        return () => clearInterval(lockCheckInterval);
    }, [targetingState, gameState.activePlayerId, currentPlayerId]);

    useEffect(() => {
        if (gameMode !== 'CPU' || !timerStarted) return;

        // ゲーム終了後はAI処理を停止
        if (gameState.winnerId) {
            aiProcessing.current = false;
            return;
        }

        const currentTurnKey = `${gameState.turnCount}-${gameState.activePlayerId}`;

        // Reset processing flag if turn changed to player
        if (gameState.activePlayerId === currentPlayerId) {
            aiProcessing.current = false;
            // Don't reset lastProcessedTurn yet, or we might re-process if ID flips quickly?
            // Actually, if it's player turn, we don't care.
            return;
        }

        // AI Turn
        if (gameState.activePlayerId === opponentPlayerId) {
            // Check if already running or already processed this specific turn instance
            if (aiProcessing.current || lastProcessedTurn.current === currentTurnKey) return;

            const round = roundVersionRef.current;
            let cancelled = false;
            const turnIsCurrent = () => !cancelled && roundVersionRef.current === round &&
                gameStateRef.current.turnCount === gameState.turnCount &&
                gameStateRef.current.activePlayerId === opponentPlayerId && !gameStateRef.current.winnerId;
            const finishAiTurn = () => {
                if (!turnIsCurrent()) return;
                cancelled = true;
                aiProcessing.current = false;
                dispatch({ type: 'END_TURN', playerId: opponentPlayerId });
            };
            // 手番が終わった・打ち切られた後は、考える処理も演出も止める（以後の待ちと操作で投げて抜ける）
            const AI_CANCELLED = new Error('CPU turn cancelled');
            const ensureTurnCurrent = () => { if (!turnIsCurrent()) throw AI_CANCELLED; };
            const startedAt = Date.now();
            aiLastProgressAtRef.current = startedAt;
            const markAiProgress = () => { aiLastProgressAtRef.current = Date.now(); };
            const applyAiAction = (action: Parameters<typeof dispatch>[0]) => {
                ensureTurnCurrent();
                markAiProgress();
                dispatch(action);
            };
            const runAiTurn = async () => {
                const dispatch = applyAiAction;
                const dispatchAndSend = applyAiAction;
                aiProcessing.current = true;
                lastProcessedTurn.current = currentTurnKey;

                // Helper to wait for all visual and logical effects to settle
                const waitForIdle = async (initialDelay = 300, maxPolls = 60): Promise<boolean> => {
                    // Initial wait for state propagation
                    await new Promise(r => setTimeout(r, initialDelay));
                    ensureTurnCurrent();

                    const idleSig = () => {
                        const state = gameStateRef.current;
                        return `${state.pendingEffects?.length ?? 0}|${activeEffectsRef.current.length}|${animatingCardsRef.current.length}|${playingCardAnimRef.current ? 1 : 0}|${evolveAnimationRef.current?.phase ?? ''}`;
                    };
                    const checkIdle = () => {
                        const state = gameStateRef.current;
                        const hasPending = state.pendingEffects && state.pendingEffects.length > 0;
                        const hasActiveEffects = activeEffectsRef.current.length > 0;
                        const isAnimatingCards = animatingCardsRef.current.length > 0;
                        const isPlayingCard = playingCardAnimRef.current !== null;
                        const isEvolving = evolveAnimationRef.current !== null;

                        return !hasPending && !hasActiveEffects && !isAnimatingCards && !isPlayingCard && !isEvolving;
                    };

                    // Wait until idle (with timeout to prevent infinite loop - increased for evolution animations)
                    let lastSig = idleSig();
                    let waitCount = 0;
                    let settle = 0; // 進化の直後は、進化時の効果が並ぶまで一呼吸おく（効果より先に攻撃しない）
                    while ((!checkIdle() || settle > 0) && waitCount < maxPolls) {
                        settle = evolveAnimationRef.current !== null ? 4 : Math.max(0, settle - 1);
                        await new Promise(r => setTimeout(r, 100));
                        ensureTurnCurrent();
                        const curSig = idleSig();
                        if (curSig !== lastSig) {
                            lastSig = curSig;
                            markAiProgress();
                        }
                        // 超進化の専用の演出は 6 秒より長い。終わる前に次の行動へ移らない（演出には別の保険がある）
                        if (evolveAnimationRef.current === null) waitCount++;
                    }
                    return checkIdle();
                };

                // --- AI Helper Functions ---
                const aiClass = (gameStateRef.current.players[opponentPlayerId].class || 'SENKA') as ClassType;
                const enemyClass = (gameStateRef.current.players[currentPlayerId].class || 'SENKA') as ClassType;
                const aiPolicy = getOpponentAwarePolicy(aiClass, enemyClass);

                const estimateNextTurnBoardPressure = (state: any, excludeInstanceId?: string): number => {
                    const aiBoard = state.players[opponentPlayerId].board.filter((c: any) => c !== null && c.instanceId !== excludeInstanceId);
                    return aiBoard.reduce((sum: number, c: any) => sum + (c.currentAttack || 0), 0);
                };

                // Check if target is immune to follower damage (for attack decisions)
                const isImmuneToFollowerAttack = (target: any, _state: any): boolean => {
                    if (!target) return false;
                    // IMMUNE_TO_FOLLOWER_DAMAGE: Always immune to follower attacks
                    if (target.passiveAbilities?.includes('IMMUNE_TO_FOLLOWER_DAMAGE')) return true;
                    // IMMUNE_TO_DAMAGE_MY_TURN: Only immune during owner's turn
                    // AI is attacking during AI's turn, so target's "my turn" is player's turn (not now)
                    // So this immunity doesn't apply when AI attacks
                    return false;
                };

                // Check if attacker would die attacking target (including BANE)
                const wouldDieAttacking = (attacker: any, target: any): boolean => {
                    if (!target || !attacker) return false;
                    const targetAttack = target.currentAttack || 0;
                    const targetDealsDamage = targetAttack > 0;

                    // BANE only kills if combat damage is actually dealt.
                    // If attacker has BARRIER, the first damage is nullified and BANE does not trigger kill.
                    if (targetDealsDamage && target.passiveAbilities?.includes('BANE') && !attacker.hasBarrier) {
                        return true;
                    }

                    // Normal combat damage is also prevented by BARRIER once.
                    if (attacker.hasBarrier) return false;

                    return targetAttack >= attacker.currentHealth;
                };

                // Check if attacker can kill target
                const canKillTarget = (attacker: any, target: any): boolean => {
                    if (!target || !attacker) return false;
                    const attackerAttack = attacker.currentAttack || 0;
                    const attackerDealsDamage = attackerAttack > 0;
                    if (!attackerDealsDamage) return false;

                    // BANE only kills if damage is dealt, and BARRIER prevents that first damage.
                    if (attacker.passiveAbilities?.includes('BANE')) {
                        return !target.hasBarrier;
                    }

                    // Normal combat damage cannot kill through fresh BARRIER.
                    if (target.hasBarrier) return false;

                    return attackerAttack >= target.currentHealth;
                };

                // Calculate total damage AI can deal this turn (for lethal check)
                const calculatePotentialDamage = (state: any): number => {
                    let damage = 0;
                    const aiBoard = state.players[opponentPlayerId].board.filter((c: any) => c !== null);
                    const playerBoard = state.players[currentPlayerId].board.filter((c: any) => c !== null);
                    const hasWard = playerBoard.some((c: any) => c.passiveAbilities?.includes('WARD') && !c.passiveAbilities?.includes('STEALTH'));

                    for (const card of aiBoard) {
                        if (!card.canAttack) continue;
                        // STORM can attack face even on turn played
                        const isStorm = card.passiveAbilities?.includes('STORM');
                        const canGoFace = isStorm || card.turnPlayed !== state.turnCount;
                        if (!canGoFace) continue;
                        // If there's a ward, can't attack face (unless stealth)
                        if (hasWard && !card.passiveAbilities?.includes('STEALTH') && !card.hadStealth) continue;
                        damage += card.currentAttack || 0;
                        if (card.passiveAbilities?.includes('DOUBLE_ATTACK')) damage += card.currentAttack || 0;
                    }
                    return damage;
                };

                // Calculate enemy's potential threat (damage they could deal next turn)
                const calculateEnemyThreat = (state: any): number => {
                    let threat = 0;
                    const playerBoard = state.players[currentPlayerId].board.filter((c: any) => c !== null);
                    for (const card of playerBoard) {
                        threat += (card.currentAttack || 0);
                        if (card.passiveAbilities?.includes('DOUBLE_ATTACK')) threat += card.currentAttack || 0;
                        if (card.passiveAbilities?.includes('BANE')) threat += 15; // BANE is very threatening
                        if (card.passiveAbilities?.includes('STORM')) threat += 10;
                    }
                    return threat;
                };

                // Score a card for playing (higher = better)
                // ===== 幻影の陣: 自分のリーダーを削る手・リーダー効果・耐え =====
                const effectsOfTriggers = (card: any, triggers: string[]): any[] => (card.triggers || [])
                    .filter((t: any) => triggers.includes(t.trigger)).flatMap((t: any) => t.effects || []);
                const hasLeaderEffectAi = (p: any, id: string): boolean => (p?.leaderEffects || []).some((e: any) => e.id === id);
                // その手で自分のリーダーが受けるダメージ（DAMAGE の SELF・まだ無い「ターン終了時に 1」）
                const selfDamageOf = (effects: any[], p: any): number => effects.reduce((sum: number, e: any) =>
                    sum + (e.type === 'DAMAGE' && e.targetType === 'SELF' ? (e.value || 0)
                        : e.type === 'GRANT_LEADER_EFFECT' && e.conditions?.effectId === 'end_turn_self_damage' && !hasLeaderEffectAi(p, 'end_turn_self_damage') ? 1 : 0), 0);
                // 耐え（guts_once）が無いのに、自分のダメージで倒れる手は打たない
                const isSelfLethal = (card: any, triggers: string[], p: any): boolean => {
                    const damage = selfDamageOf(effectsOfTriggers(card, triggers), p);
                    return damage > 0 && p.hp <= damage && !survivesSelfDamage(p) && !hasLeaderEffectAi(p, 'guts_once');
                };
                // 幻影の陣の効果の点数（出す・進化の両方）。自分へのダメージは体力が少ないほど重く見る
                const geneiEffectScore = (effects: any[], state: any): number => {
                    const ai = state.players[opponentPlayerId];
                    const aiBoard = ai.board.filter((c: any) => c !== null);
                    let score = -selfDamageOf(effects, ai) * (ai.hp <= 10 ? 12 : 4);
                    for (const e of effects) {
                        if (e.type === 'GRANT_PASSIVE' && e.targetPassive === 'GUTS_ONCE' && e.targetType === 'ALL_FOLLOWERS') score += 12 * aiBoard.length;
                        if (e.type === 'GRANT_PASSIVE' && e.targetPassive === 'DAMAGE_CAP') score += 20;
                        if (e.type === 'SET_LEADER_HP' && (e.targetType ?? 'SELF') === 'SELF') score += ((e.value || 0) - ai.hp) * 6;
                        if (e.type === 'GRANT_LEADER_EFFECT' && !hasLeaderEffectAi(ai, e.conditions?.effectId)) {
                            const id = e.conditions?.effectId;
                            if (id === 'guts_once') score += ai.hp <= 8 ? 40 : 10;
                            if (id === 'damage_cap_3') score += 25;
                            if (id === 'follower_face_double') score += 15 + 10 * aiBoard.filter((c: any) => c.canAttack).length;
                            if (id === 'hamuchan_atk_10') score += 18 + Math.min(ai.hamuchanSummonedCount || 0, 10) * 2;
                        }
                    }
                    return score;
                };

                const scoreCardForPlaying = (card: any, state: any): number => {
                    let score = card.cost * 10; // Base score from cost
                    score += geneiEffectScore(effectsOfTriggers(card, ['FANFARE']), state);
                    const enemyBoard = state.players[currentPlayerId].board.filter((c: any) => c !== null);
                    const aiBoard = state.players[opponentPlayerId].board.filter((c: any) => c !== null);
                    const playerHp = state.players[currentPlayerId].hp;
                    const aiHp = state.players[opponentPlayerId].hp;
                    const aiPp = state.players[opponentPlayerId].pp;
                    const turnCount = state.turnCount;
                    const aiHand = state.players[opponentPlayerId].hand || [];

                    // === LETHAL CHECK: Highest priority ===
                    // If playing this STORM card could win the game, massive bonus
                    if (card.passiveAbilities?.includes('STORM')) {
                        const currentDamage = calculatePotentialDamage(state);
                        const cardDamage = card.attack || 0;
                        if (currentDamage + cardDamage >= playerHp) {
                            score += 500; // Lethal! Play this for sure
                        } else if (playerHp <= 10) {
                            score += 100; // Close to lethal
                        } else {
                            score += 30; // Storm is always good
                        }
                    }

                    // === 9/10T lethal planning ===
                    const nearLethalWindow = turnCount >= 8 && turnCount <= 10;
                    const currentDamage = calculatePotentialDamage(state);
                    if (nearLethalWindow) {
                        const needDamage = Math.max(0, playerHp - currentDamage);
                        // Cards that directly push face damage are prioritized around 9/10T
                        if (defIdOf(card) === 'c_senka_knuckler') score += Math.round(148 * aiPolicy.faceBias);
                        if (defIdOf(card) === 's_final_cannon' && playerHp > 5) score += Math.round(218 * aiPolicy.faceBias);
                        if (card.passiveAbilities?.includes('STORM')) score += Math.round(64 * aiPolicy.faceBias);
                        if (needDamage <= (card.attack || 0) * (card.passiveAbilities?.includes('DOUBLE_ATTACK') ? 2 : 1)) {
                            score += Math.round(170 * aiPolicy.faceBias);
                        }
                    }

                    // 8T盞華先切り抑制: 9/10Tリーサル期待が高い時は温存寄り（抑制しすぎない）
                    if (defIdOf(card) === 'c_senka_knuckler' && turnCount === 8) {
                        const hasFollowupBurst = aiHand.some((h: any) =>
                            defIdOf(h) === 's_final_cannon' ||
                            (defIdOf(h) !== 'c_senka_knuckler' && h.passiveAbilities?.includes('STORM'))
                        );
                        const potentialByBoard = currentDamage;
                        const likelyLethalSoon = hasFollowupBurst || playerHp <= potentialByBoard + 8;
                        if (likelyLethalSoon && currentDamage + (card.attack || 0) * 2 < playerHp) {
                            score -= 118;
                        }
                    }

                    // === REMOVAL when enemy has threats ===
                    if (enemyBoard.length > 0) {
                        const triggers = card.triggers || [];
                        const enemyThreat = calculateEnemyThreat(state);
                        for (const trig of triggers) {
                            if (trig.trigger === 'FANFARE') {
                                const fanfareEffs = trig.effects || [];
                                const trade = allyEnemyDestroyTradeValue(state, opponentPlayerId, card);
                                if (trade !== null) {
                                    score += Math.round(trade * 6);
                                    continue;
                                }
                                for (const eff of fanfareEffs) {
                                    if (eff.type === 'DESTROY') {
                                        score += 60 + (enemyThreat > 10 ? 30 : 0);
                                    }
                                    if (eff.type === 'RANDOM_DESTROY') {
                                        const count = eff.value || 1;
                                        score += 40 * count + (enemyThreat > 10 ? 20 : 0);
                                    }
                                    if (['DAMAGE', 'SELECT_DAMAGE'].includes(eff.type) && eff.targetType !== 'SELF') { // 自分のリーダーへのダメージは除去ではない
                                        // 連携など未達成の効果は評価に加えない
                                        if (eff.conditions?.allyCount !== undefined && aiBoard.length < eff.conditions.allyCount) continue;
                                        score += 35;
                                    }
                                    if (eff.type === 'AOE_DAMAGE') {
                                        score += 25 * Math.min(enemyBoard.length, 3);
                                    }
                                }
                            }
                        }
                    }

                    // === SELECT_ENEMY_OR_LEADER: 盤面の有無に依らずリーサルを評価（空盤面では連携達成・低HP時も評価） ===
                    {
                        const targetPlayer = state.players[currentPlayerId];
                        const triggers = card.triggers || [];
                        const hits: number[] = [];
                        for (const trig of triggers) {
                            if (trig.trigger === 'FANFARE') {
                                for (const eff of trig.effects || []) {
                                    if (eff.type === 'DAMAGE' && eff.targetType === 'SELECT_ENEMY_OR_LEADER') {
                                        if (eff.conditions?.allyCount !== undefined && aiBoard.length < eff.conditions.allyCount) continue;
                                        hits.push(eff.leaderValue ?? eff.value ?? 0);
                                    }
                                }
                            }
                        }
                        if (hits.length > 0) {
                            if (canHitsKillLeader(targetPlayer, hits)) score += 400;
                            else if (enemyBoard.length === 0 && (aiBoard.length >= 3 || playerHp <= 4)) score += 25;
                        }
                    }

                    // === SURVIVAL: Play defensively if low HP ===
                    if (aiHp <= 10) {
                        if (card.passiveAbilities?.includes('WARD')) {
                            score += 80; // WARD is critical when low
                        }
                        // Removal becomes more valuable
                        score += 20;
                    }

                    // === TEMPO: Prefer efficient plays ===
                    // Bonus for using PP efficiently (don't waste PP)
                    if (card.cost === aiPp) {
                        score += 15; // Perfect PP usage
                    } else if (aiPp - card.cost <= 1) {
                        score += 10; // Near-perfect usage
                    }

                    // 白ツバキを序〜中盤の除去強要圧として高評価
                    if (defIdOf(card) === 'c_white_tsubaki') {
                        if (turnCount <= 8) {
                            score += Math.round(74 * aiPolicy.whiteTsubakiPriority);
                        } else {
                            score += Math.round(18 * aiPolicy.whiteTsubakiPriority);
                        }
                        if (enemyBoard.length > 0) score += Math.round(22 * aiPolicy.whiteTsubakiPriority);
                    }

                    // === VALUE CARDS ===
                    const triggers = card.triggers || [];
                    for (const trig of triggers) {
                        if (trig.trigger === 'FANFARE') {
                            for (const eff of trig.effects || []) {
                                if (eff.type === 'DRAW') score += 20 * (eff.value || 1);
                                if (eff.type === 'SUMMON_CARD' || eff.type === 'SUMMON_CARD_RUSH') score += 30;
                                if (eff.type === 'GENERATE_CARD') score += 15;
                                if (eff.type === 'HEAL') score += (aiHp < 15 ? 25 : 10);
                            }
                        }
                    }

                    // === STAT-BASED VALUE ===
                    if (card.type === 'FOLLOWER') {
                        // Good stat efficiency
                        const statTotal = (card.attack || 0) + (card.health || 0);
                        if (statTotal >= card.cost * 2.5) score += 15;

                        // WARD when enemy has board
                        if (card.passiveAbilities?.includes('WARD') && enemyBoard.length > 0) {
                            score += 25;
                        }

                        // BANE is valuable
                        if (card.passiveAbilities?.includes('BANE')) score += 20;
                    }

                    // Penalty if board is full
                    if (card.type === 'FOLLOWER' && aiBoard.length >= 5) {
                        score -= 200;
                    }

                    return score;
                };

                // 味方を選ぶファンファーレ（犬・早退します・お先に失礼します・〈師範〉白ツバキ・お前たち、俺を守れ）
                const fanfareEffectsOf = (card: any): any[] => (card.triggers || [])
                    .filter((t: any) => t.trigger === 'FANFARE').flatMap((t: any) => t.effects || []);
                const isAllySelect = (e: any) => e.targetType === 'SELECT_ALLY_FOLLOWER' || e.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
                // 味方全体に能力を付けるだけの効果（死ぬなよ～！）も、味方がいなければ空振り
                const isAllyOnlyEffect = (e: any) => isAllySelect(e) || (e.type === 'GRANT_PASSIVE' && e.targetType === 'ALL_FOLLOWERS');
                // 味方がいないと何もしないスペル（ドロー以外の効果が全部味方を選ぶ・味方全体に付ける）は、味方がいない時に出さない
                const needsAllyOnly = (card: any): boolean => {
                    const effects = fanfareEffectsOf(card);
                    return card.type === 'SPELL' && effects.some(isAllyOnlyEffect) && effects.every((e: any) => isAllyOnlyEffect(e) || e.type === 'DRAW');
                };
                // 守護を持つ相手を破壊するだけのスペル（ケイオスライザー）は、相手に守護がいない時に出さない
                const wardDestroyOnly = (card: any): boolean => {
                    const effects = fanfareEffectsOf(card);
                    return card.type === 'SPELL' && effects.length > 0 && effects.every((e: any) => e.type === 'DESTROY' && e.conditions?.passive === 'WARD');
                };
                // 味方の対象: 手札に戻すなら出し直して得をする安いファンファーレ持ち、強化・守護・ナックラー化なら一番大きい味方
                const pickAllyTarget = (card: any, state: any): string | undefined => {
                    const allies = state.players[opponentPlayerId].board.filter((c: any) => c !== null && c.instanceId !== card.instanceId);
                    if (allies.length === 0) return undefined;
                    const effects = fanfareEffectsOf(card);
                    const returns = effects.some((e: any) => e.type === 'RETURN_TO_HAND_SELF' || e.type === 'RECALL_ALLIES');
                    const tags = effects.some((e: any) => e.type === 'GRANT_TAG');
                    const score = (c: any) => returns
                        ? ((c.triggers || []).some((t: any) => t.trigger === 'FANFARE') ? 20 : 0) - (c.cost || 0) * 2 + ((c.maxHealth || 0) - (c.currentHealth || 0))
                        : (c.currentAttack || 0) + (c.currentHealth || 0) + (tags && !c.tags?.includes('Knuckler') ? 5 : 0);
                    return [...allies].sort((a: any, b: any) => score(b) - score(a))[0].instanceId;
                };

                // Score evolution target (higher = better)
                const scoreEvolveTarget = (card: any, _idx: number, state: any, useSuperEvolve: boolean): number => {
                    let score = 0;
                    const enemyBoard = state.players[currentPlayerId].board.filter((c: any) => c !== null);
                    const aiBoard = state.players[opponentPlayerId].board.filter((c: any) => c !== null);

                    // Base: Cards with evolve effects are priority
                    const triggers = card.triggers || [];
                    const trigType = useSuperEvolve ? 'SUPER_EVOLVE' : 'EVOLVE';
                    let hasEvolveEffect = false;
                    // 幻影の陣（自分へのダメージ・最大体力 10・リーダー効果・被ダメ上限）。超進化は進化時の効果も出る
                    score += geneiEffectScore(effectsOfTriggers(card, useSuperEvolve ? ['EVOLVE', 'SUPER_EVOLVE'] : ['EVOLVE']), state);

                    for (const trig of triggers) {
                        if (trig.trigger === trigType) {
                            hasEvolveEffect = true;
                            for (const eff of trig.effects || []) {
                                // Damage/Destroy effects are valuable when enemy has board
                                if (['DESTROY', 'RANDOM_DESTROY', 'DAMAGE', 'SELECT_DAMAGE', 'AOE_DAMAGE'].includes(eff.type) && eff.targetType !== 'SELF') {
                                    score += enemyBoard.length > 0 ? 80 : 5; // Much higher if enemy has board
                                }
                                // Summon effects are always good
                                if (['SUMMON_CARD', 'SUMMON_CARD_RUSH'].includes(eff.type)) {
                                    score += 60;
                                }
                                // Buff effects - valuable if we have multiple followers
                                if (eff.type === 'BUFF_STATS') {
                                    const targetType = eff.targetType || 'SELF';
                                    if (targetType === 'ALL_OTHER_FOLLOWERS' || targetType === 'ALL_FOLLOWERS') {
                                        score += 25 * Math.max(1, aiBoard.length - 1);
                                    } else {
                                        score += 30;
                                    }
                                }
                                // Draw
                                if (eff.type === 'DRAW') {
                                    score += 35;
                                }
                                // Generate card
                                if (eff.type === 'GENERATE_CARD') {
                                    score += 25;
                                }
                            }
                        }
                    }

                    // Cards that can attack immediately benefit more from evolve
                    if (card.canAttack) {
                        score += 30;
                        // +2/+2 is more valuable on cards that can attack now
                        score += (card.currentAttack || 0) * 5;
                    } else {
                        // Cards that can't attack yet benefit less from stat boost
                        score += (card.currentAttack || 0) * 2;
                    }

                    // High-cost cards usually have better evolve effects
                    if (card.cost >= 6 && hasEvolveEffect) {
                        score += 20;
                    }

                    // Penalty for evolving low-impact cards without effects
                    if (!hasEvolveEffect && card.cost <= 3) {
                        score -= 30;
                    }

                    return score;
                };

                // Decide if AI should evolve this turn (returns true if evolving is worth it)
                const shouldEvolveThisTurn = (state: any, useSuperEvolve: boolean): boolean => {
                    const aiPlayer = state.players[opponentPlayerId];
                    const aiBoard = aiPlayer.board.filter((c: any) => c !== null);
                    const enemyBoard = state.players[currentPlayerId].board.filter((c: any) => c !== null);
                    const playerHp = state.players[currentPlayerId].hp;
                    const aiHp = state.players[opponentPlayerId].hp;
                    const turnCount = state.turnCount;

                    // No cards to evolve
                    const evolvableCandidates = aiBoard.filter((c: any) => c && !c.hasEvolved);
                    if (evolvableCandidates.length === 0) return false;

                    // Get the best candidate and its score
                    const scores = evolvableCandidates.map((c: any, i: number) => ({
                        c, i, score: scoreEvolveTarget(c, i, state, useSuperEvolve)
                    }));
                    const bestScore = Math.max(...scores.map((s: { c: any, i: number, score: number }) => s.score));

                    // === Situations where evolving is GOOD ===

                    // 1. Close to lethal - evolve for extra damage
                    if (playerHp <= 12 && aiBoard.some((c: any) => c && c.canAttack)) {
                        return true;
                    }

                    // 2. AI HP is low - need to stabilize
                    if (aiHp <= 10) {
                        return true;
                    }

                    // 3. Enemy has threatening board
                    const enemyThreat = calculateEnemyThreat(state);
                    if (enemyThreat >= 8) {
                        // Check if we have removal evolve effects
                        const hasRemovalEvolve = evolvableCandidates.some((c: any) => {
                            const triggers = c.triggers || [];
                            for (const trig of triggers) {
                                if (trig.trigger === (useSuperEvolve ? 'SUPER_EVOLVE' : 'EVOLVE')) {
                                    for (const eff of trig.effects || []) {
                                        if (['DESTROY', 'RANDOM_DESTROY', 'DAMAGE', 'AOE_DAMAGE'].includes(eff.type) && eff.targetType !== 'SELF') {
                                            return true;
                                        }
                                    }
                                }
                            }
                            return false;
                        });
                        if (hasRemovalEvolve && enemyBoard.length > 0) return true;
                    }

                    // 4. High-value evolve available (strong evolve effect)
                    if (bestScore >= 80) {
                        return true;
                    }

                    // 5. Super evolve is generally worth using when available
                    if (useSuperEvolve && bestScore >= 50) {
                        return true;
                    }

                    // === Situations where we should SAVE evolve ===

                    // 1. Early game (turn 4-5) - save evolve unless urgent
                    if (turnCount <= 5 && aiHp >= 15 && enemyThreat < 8) {
                        // Only evolve early if there's a really good target
                        return bestScore >= 100;
                    }

                    // 2. No good evolve targets
                    if (bestScore < 30) {
                        return false;
                    }

                    // Default: evolve if score is decent
                    return bestScore >= 50;
                };

                // Find best target for attack
                const findBestAttackTarget = (attacker: any, playerBoard: any[], state: any): { index: number, isLeader: boolean } => {
                    const canAttackLeader = attacker.passiveAbilities?.includes('STORM') || attacker.turnPlayed !== state.turnCount;

                    // Filter targetable enemies
                    const targetableEnemies = playerBoard
                        .map((c, i) => ({ c, i }))
                        .filter(({ c }) => c !== null && !c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA'));

                    // Check for WARD - must attack Ward first (unless attacker has STEALTH/hadStealth)
                    const attackerIgnoresWard = attacker.passiveAbilities?.includes('STEALTH') || attacker.hadStealth;
                    if (!attackerIgnoresWard) {
                        const wardTarget = targetableEnemies.find(({ c }) => c.passiveAbilities?.includes('WARD'));
                        if (wardTarget) {
                            // Must attack ward, but check if it's immune
                            if (!isImmuneToFollowerAttack(wardTarget.c, state)) {
                                return { index: wardTarget.i, isLeader: false };
                            }
                            // Ward is immune - we can't attack anything useful, skip this attacker
                            return { index: -1, isLeader: false };
                        }
                    }

                    // No ward or ignoring ward - find best target
                    const faceWindow = state.turnCount >= 9 && state.turnCount <= 10;
                    let bestTarget = { index: -1, isLeader: canAttackLeader, score: canAttackLeader ? 0 : -1000 };

                    for (const { c: target, i } of targetableEnemies) {
                        // Skip immune targets
                        if (isImmuneToFollowerAttack(target, state)) continue;

                        let targetScore = 0;
                        const attackerIsEvolved = attacker.isEvolved;
                        const targetHasBane = target.passiveAbilities?.includes('BANE');
                        const willDie = wouldDieAttacking(attacker, target);

                        // Can we kill it?
                        if (canKillTarget(attacker, target)) {
                            targetScore += Math.round(44 * aiPolicy.tradeBias);
                            // Bonus for killing high-value targets
                            targetScore += (target.currentAttack || 0) * 5;
                            // Extra bonus for killing without dying
                            if (!willDie) {
                                targetScore += 26;
                            } else {
                                // Dying to kill - consider if it's worth it
                                // Heavy penalty for evolved followers dying to BANE
                                if (targetHasBane && attackerIsEvolved) {
                                    targetScore -= 62; // Very bad trade
                                } else if (targetHasBane) {
                                    targetScore -= 34;
                                }
                            }
                            // バリア有利トレードは維持
                            if (attacker.hasBarrier && target.hasBarrier) targetScore += 12;
                            // Target has dangerous abilities (bonus only if we survive or target is worth it)
                            if (targetHasBane && !willDie) targetScore += 40; // Safe BANE kill is great
                            if (target.passiveAbilities?.includes('STORM')) targetScore += 30;
                            if (target.passiveAbilities?.includes('DOUBLE_ATTACK')) targetScore += 35;
                        } else {
                            // Can't kill the target
                            if (!willDie && attacker.currentAttack >= target.currentHealth / 2) {
                                // We survive and deal significant damage - maybe worth it
                                targetScore += 4;
                            } else if (willDie) {
                                // We die without killing - very bad
                                targetScore -= 72;
                                // Even worse if we're evolved
                                if (attackerIsEvolved) {
                                    targetScore -= 34;
                                }
                                // Slightly less bad if target is very valuable
                                if ((target.currentAttack || 0) >= 5) targetScore += 10;
                            } else {
                                targetScore -= 8;
                            }
                        }

                        if (attacker.passiveAbilities?.includes('BANE') && target.hasBarrier) {
                            targetScore += aiPolicy.baneBarrierStripValue;
                            if (!wouldDieAttacking(attacker, target)) targetScore += 8;
                            const nextTurnPressure = estimateNextTurnBoardPressure(state, attacker.instanceId) + (attacker.currentAttack || 0);
                            if (nextTurnPressure >= (target.currentHealth || 0)) {
                                targetScore += aiPolicy.baneSetupLethalValue;
                            }
                        }

                        if (defIdOf(target) === 'c_white_tsubaki') {
                            targetScore += Math.round(28 * aiPolicy.whiteTsubakiAnswer);
                        }

                        if (faceWindow && canAttackLeader) {
                            targetScore -= Math.round(34 * aiPolicy.faceBias);
                            if (state.players[currentPlayerId].hp <= 8) targetScore -= 10;
                        }

                        if (targetScore > bestTarget.score) {
                            bestTarget = { index: i, isLeader: false, score: targetScore };
                        }
                    }

                    // If no good follower target and can attack leader
                    if (canAttackLeader) {
                        const enemyHp = state.players[currentPlayerId].hp;
                        const lethalLike = enemyHp <= (attacker.currentAttack || 0) * (attacker.passiveAbilities?.includes('DOUBLE_ATTACK') ? 2 : 1) + 2;
                        if (faceWindow || lethalLike) {
                            if (bestTarget.index === -1 || bestTarget.score <= Math.round(34 * aiPolicy.faceBias)) {
                                return { index: -1, isLeader: true };
                            }
                        }
                        if (bestTarget.index === -1 || bestTarget.score <= 8) {
                            return { index: -1, isLeader: true };
                        }
                    }

                    return bestTarget;
                };

                // 1. Thinking time (short pause, shorter for HARD)
                const isLegacyHard = aiDifficulty === 'HARD';
                const thinkingTime = aiDifficulty === 'EASY' ? 1200 : isLegacyHard ? 400 : 800;
                await new Promise(resolve => setTimeout(resolve, thinkingTime));
                if (!turnIsCurrent()) return;

                // 1.5 Beam Search Planner for NORMAL / HARD (EASY keeps legacy simple logic below)
                if (aiDifficulty === 'NORMAL' || aiDifficulty === 'HARD') {
                    const startSettled = await waitForIdle(200);
                    ensureTurnCurrent();
                    if (!startSettled) return;

                    const totalBudgetMs = aiDifficulty === 'HARD' ? 1200 : 500;
                    const maxReplans = 10;
                    const maxSteps = 24;
                    let spentBudgetMs = 0;
                    let replans = 0;
                    let totalSteps = 0;
                    let queue: PlannedStep[] = [];
                    let idMap = new Map<string, string>();

                    while (totalSteps < maxSteps) {
                        ensureTurnCurrent();
                        const live = gameStateRef.current;
                        if (live.winnerId || live.activePlayerId !== opponentPlayerId) return;
                        if (live.pendingEffects && live.pendingEffects.length > 0) {
                            const drained = await waitForIdle(100, 120);
                            ensureTurnCurrent();
                            if (!drained || gameStateRef.current.pendingEffects.length > 0) break;
                        }

                        if (queue.length === 0) {
                            if (replans >= maxReplans || spentBudgetMs >= totalBudgetMs) break;
                            replans++;
                            const remainingBudget = Math.max(20, totalBudgetMs - spentBudgetMs);
                            const planned = await planCpuTurnAsync(gameStateRef.current, {
                                difficulty: aiDifficulty,
                                timeBudgetMs: remainingBudget,
                            });
                            markAiProgress();
                            spentBudgetMs += planned.elapsedMs;
                            ensureTurnCurrent();
                            if (!planned.steps.length) break;
                            queue = [...planned.steps];
                            idMap = new Map();
                        }

                        const ready = await waitForIdle(60);
                        ensureTurnCurrent();
                        if (!ready) break;

                        const step = queue.shift()!;
                        const beforeState = gameStateRef.current;
                        if (beforeState.winnerId || beforeState.activePlayerId !== opponentPlayerId) return;
                        const beforeKey = computeExpectedKey(beforeState, opponentPlayerId);
                        const action = resolvePlannedAction(beforeState, opponentPlayerId, step.move, idMap);
                        if (!action) {
                            queue = [];
                            idMap = new Map();
                            continue;
                        }

                        let actionSettled = true;
                        if (action.type === 'TOGGLE_EXTRA_PP') {
                            dispatch(action);
                            actionSettled = await waitForIdle(220, 60);
                        } else if (action.type === 'PLAY_CARD') {
                            const playedCard = beforeState.players[opponentPlayerId].hand[action.payload.cardIndex];
                            if (!playedCard) {
                                queue = [];
                                idMap = new Map();
                                continue;
                            }
                            const startX = window.innerWidth - (20 * scale) - (80 * scale / 2);
                            const startY = (20 * scale) + (110 * scale / 2);
                            const targetX = window.innerWidth / 2;
                            const targetY = window.innerHeight / 2;
                            let finalX: number | undefined;
                            let finalY: number | undefined;
                            if (playedCard.type === 'FOLLOWER') {
                                const validCards = beforeState.players[opponentPlayerId].board.filter(c => c !== null);
                                const newBoardSize = validCards.length + 1;
                                const newIndex = validCards.length;
                                const spacing = layout.step * scale;
                                const offsetX = (newIndex - (newBoardSize - 1) / 2) * spacing;
                                const boardAreaRect = boardRef.current?.getBoundingClientRect();
                                const boardCenterX = boardAreaRect ? boardAreaRect.left + boardAreaRect.width / 2 : window.innerWidth / 2;
                                finalX = boardCenterX + offsetX;
                                finalY = (window.innerHeight / 2) - (layout.oppRow * scale);
                            }
                            let dispatched = false;
                            markAiProgress();
                            setPlayingCardAnim({
                                card: playedCard,
                                sourceIndex: -1,
                                startX, startY,
                                targetX, targetY,
                                finalX, finalY,
                                own: false,
                                onComplete: () => {
                                    if (dispatched) return;
                                    dispatched = true;
                                    if (!turnIsCurrent()) {
                                        setPlayingCardAnim(null);
                                        return;
                                    }
                                    if (playedCard.type !== 'SPELL') {
                                        landImpact(playedCard);
                                    }
                                    const curHand = gameStateRef.current.players[opponentPlayerId].hand;
                                    const liveIdx = curHand.findIndex(c => c.instanceId === action.payload.instanceId);
                                    if (liveIdx >= 0) {
                                        dispatch({
                                            ...action,
                                            payload: { ...action.payload, cardIndex: liveIdx },
                                        });
                                    }
                                    setPlayingCardAnim(null);
                                },
                            });
                            actionSettled = await waitForIdle(600, 100);
                        } else if (action.type === 'EVOLVE') {
                            const follower = beforeState.players[opponentPlayerId].board[action.payload.followerIndex];
                            if (!follower) {
                                queue = [];
                                idMap = new Map();
                                continue;
                            }
                            const visualIdx = visualOpponentBoardRef.current.findIndex((c: any) => c && c.instanceId === follower.instanceId && !c.isDying);
                            const cardRect = (visualIdx >= 0 ? opponentBoardRefs.current[visualIdx] : null)?.getBoundingClientRect();
                            if (cardRect) {
                                // handleEvolvePhaseChange('DONE') 側で 1 回だけ EVOLVE を dispatch する
                                markAiProgress();
                                setEvolveAnimation({
                                    card: follower,
                                    evolvedImageUrl: follower.evolvedImageUrl,
                                    startX: cardRect.left + cardRect.width / 2,
                                    startY: cardRect.top + cardRect.height / 2,
                                    useSep: !!action.payload.useSep,
                                    phase: 'ZOOM_IN',
                                    followerIndex: action.payload.followerIndex,
                                    sourcePlayerId: opponentPlayerId,
                                    targetId: action.payload.targetId,
                                    targetIds: action.payload.targetIds,
                                    choice: action.payload.choice,
                                });
                                // 進化演出（約5.2秒）＋複数効果解決が余裕で終わるよう上限を長めに取る
                                actionSettled = await waitForIdle(800, 120);
                            } else {
                                dispatchAndSend(action);
                                actionSettled = await waitForIdle(400, 100);
                            }
                        } else if (action.type === 'ATTACK') {
                            const attacker = beforeState.players[opponentPlayerId].board[action.payload.attackerIndex];
                            const defender = !action.payload.targetIsLeader && action.payload.targetIndex >= 0
                                ? beforeState.players[currentPlayerId].board[action.payload.targetIndex]
                                : null;
                            if (!attacker) {
                                queue = [];
                                idMap = new Map();
                                continue;
                            }
                            markAiProgress();
                            const impactMs = presentAttack({
                                attackerPid: opponentPlayerId,
                                attackerInstanceId: action.payload.attackerInstanceId,
                                attackerIndex: action.payload.attackerIndex,
                                targetIsLeader: action.payload.targetIsLeader,
                                targetIndex: action.payload.targetIndex,
                                targetInstanceId: action.payload.targetInstanceId,
                                effectType: attackFxOf(attacker),
                                power: attacker.currentAttack || 0,
                                counterEffectType: defender && (defender.currentAttack || 0) > 0 ? attackFxOf(defender) : null,
                            });
                            await waitForIdle(impactMs > 0 ? Math.max(0, impactMs - 30) : 600, 60);
                            dispatch(action);
                            actionSettled = await waitForIdle(600, 100);
                        }

                        ensureTurnCurrent();
                        if (!actionSettled) {
                            const recovered = await waitForIdle(100, 60);
                            ensureTurnCurrent();
                            if (!recovered) break;
                        }
                        const afterState = gameStateRef.current;
                        if (afterState.winnerId || afterState.activePlayerId !== opponentPlayerId) return;
                        const afterKey = computeExpectedKey(afterState, opponentPlayerId);
                        if (afterKey === beforeKey) {
                            // 拒否・不発で状態が変わらなかった場合は再探索または打ち切り
                            queue = [];
                            idMap = new Map();
                            if (replans >= maxReplans) break;
                            continue;
                        }
                        const bound = bindStepSpawnedIds(idMap, step, beforeState, afterState, opponentPlayerId);
                        if (!bound || afterKey !== step.expectedKey) {
                            queue = [];
                            idMap = new Map();
                        }
                        totalSteps++;
                    }

                    await waitForIdle(250);
                    return;
                }

                // 2. Play Cards (Multiple cards if PP allows - NORMAL/HARD only)
                let cardsPlayedThisTurn = 0;
                const maxCardsToPlay = aiDifficulty === 'EASY' ? 1 : isLegacyHard ? 5 : 3;

                while (cardsPlayedThisTurn < maxCardsToPlay) {
                    const state = gameStateRef.current;
                    const aiHand = state.players[opponentPlayerId].hand;
                    const aiBoard = state.players[opponentPlayerId].board.filter((c: any) => c !== null);

                    // Get playable cards
                    let playable = aiHand
                        .map((c, i) => ({ ...c, originalIndex: i }))
                        .filter(c => canPlayCard(state, opponentPlayerId, c))
                        .filter(c => !(wardDestroyOnly(c) && !gameStateRef.current.players[currentPlayerId].board.some(e => e?.passiveAbilities?.includes('WARD'))))
                        .filter(c => !(needsAllyOnly(c) && aiBoard.length === 0)) // 味方がいないと空振りするスペルは出さない
                        .filter(c => defIdOf(c) !== 's_final_cannon' || state.players[currentPlayerId].hp > 5) // 相手体力5以下では回復・浪費になるため出さない
                        .filter(c => {
                            const trade = allyEnemyDestroyTradeValue(state, opponentPlayerId, c);
                            return trade === null || trade >= 0;
                        }) // 実際に選ぶ対象で不利トレード・耐性相手への自爆プレイは出さない
                        .filter(c => !isSelfLethal(c, ['FANFARE'], state.players[opponentPlayerId])); // 自分のダメージで倒れる手は出さない

                    if (playable.length === 0) break;

                    // Sort by score (HARD) or just cost (EASY/NORMAL)
                    if (isLegacyHard) {
                        playable = playable.sort((a, b) => scoreCardForPlaying(b, state) - scoreCardForPlaying(a, state));
                    } else {
                        playable = playable.sort((a, b) => b.cost - a.cost);
                    }

                    // EASY: Sometimes skip playing
                    if (aiDifficulty === 'EASY' && Math.random() < 0.3 && cardsPlayedThisTurn > 0) {
                        break;
                    }

                    const bestCard = playable[0];

                    // 対象を選ぶ効果は、効果ごとの側（相手・味方・他の味方）の候補から選ぶ（エンジンの検証と同じ候補）。
                    // 味方を選ぶ時は pickAllyTarget と同じ好み（ただし味方破壊スペルは犠牲価値評価を使う）。複数選ぶ効果は良さそうな順。出す直前の場で選び直す
                    const hasAllyDestroy = fanfareEffectsOf(bestCard).some(e => e.type === 'DESTROY' && isAllySelect(e));
                    const allyScoreFor = (card: any) => hasAllyDestroy ? undefined : (c: any) => c.instanceId === pickAllyTarget(card, gameStateRef.current) ? 1 : 0;
                    const chooseTargets = () => pickCpuTargets(gameStateRef.current, opponentPlayerId, bestCard, 'PLAY', { best: isLegacyHard || fanfareEffectsOf(bestCard).some(isAllySelect), allyScore: allyScoreFor(bestCard) });
                    let { targetId } = chooseTargets();

                    // Animation First
                    const startX = window.innerWidth - (20 * scale) - (80 * scale / 2);
                    const startY = (20 * scale) + (110 * scale / 2);
                    const targetX = window.innerWidth / 2;
                    const targetY = window.innerHeight / 2;

                    let finalX: number | undefined;
                    let finalY: number | undefined;

                    if (bestCard.type === 'FOLLOWER') {
                        const currentBoard = gameStateRef.current.players[opponentPlayerId].board;
                        const validCards = currentBoard.filter(c => c !== null);
                        const newBoardSize = validCards.length + 1;
                        const newIndex = validCards.length;

                        const spacing = layout.step * scale;
                        const offsetX = (newIndex - (newBoardSize - 1) / 2) * spacing;

                        const boardAreaRect = boardRef.current?.getBoundingClientRect();
                        const boardCenterX = boardAreaRect ? boardAreaRect.left + boardAreaRect.width / 2 : window.innerWidth / 2;

                        finalX = boardCenterX + offsetX;
                        finalY = (window.innerHeight / 2) - (layout.oppRow * scale);
                    }

                    setPlayingCardAnim({
                        card: bestCard,
                        sourceIndex: -1, // CPU player's card (no hiding needed)
                        startX, startY,
                        targetX, targetY,
                        finalX,
                        finalY,
                        own: false,
                        onComplete: () => {
                            if (bestCard.type !== 'SPELL') {
                                landImpact(bestCard);
                            }
                            const chosen = chooseTargets();
                            targetId = chosen.targetId;
                            const targetIds = chosen.targetIds;
                            dispatch({
                                type: 'PLAY_CARD',
                                playerId: opponentPlayerId,
                                payload: {
                                    cardIndex: bestCard.originalIndex, targetId, targetIds, instanceId: bestCard.instanceId,
                                    choice: cpuPlayChoice(bestCard, gameStateRef.current.players[opponentPlayerId], gameStateRef.current.players[currentPlayerId])
                                }
                            });

                            // --- AI amandava FANFARE Visuals ---
                            if (bestCard.id === 'c_amandava') {
                                const playerBoard = gameStateRef.current.players[currentPlayerId].board;
                                playerBoard.forEach((c, i) => {
                                    if (c) {
                                        const cardInstanceId = (c as any).instanceId;
                                        setTimeout(() => {
                                            playEffect('SHOT', currentPlayerId, i, cardInstanceId);
                                        }, 200);
                                    }
                                });
                            }

                            // --- AI Azya FANFARE Visuals ---
                            if (bestCard.id === 'c_azya') {
                                if (targetId) {
                                    const playerBoard = gameStateRef.current.players[currentPlayerId].board;
                                    const targetIdx = playerBoard.findIndex(c => c?.instanceId === targetId);
                                    if (targetIdx !== -1) {
                                        setTimeout(() => {
                                            playEffect('ICE', currentPlayerId, targetIdx, targetId);
                                        }, 400);
                                    }
                                }

                                setTimeout(() => {
                                    const pBoard = gameStateRef.current.players[currentPlayerId].board;
                                    const validTargets = pBoard.filter(c => c !== null);
                                    if (validTargets.length > 0) {
                                        const randomCard = validTargets[Math.floor(Math.random() * validTargets.length)];
                                        const vIdx = pBoard.findIndex(c => c?.instanceId === randomCard?.instanceId);
                                        if (vIdx !== -1) {
                                            playEffect('WATER', currentPlayerId, vIdx, randomCard?.instanceId);
                                        }
                                    }
                                }, 600);
                            }

                            setPlayingCardAnim(null);
                        }
                    });

                    await waitForIdle(600);
                    cardsPlayedThisTurn++;
                }

                // 2.5 Evolve Phase
                {
                    const state = gameStateRef.current;
                    const aiPlayer = state.players[opponentPlayerId];
                    const isFirstPlayer = opponentPlayerId === state.firstPlayerId;
                    const turnCount = state.turnCount;

                    const canSuperEvolveCheck = canSuperEvolve(aiPlayer, turnCount, isFirstPlayer);
                    const canEvolveCheck = canEvolve(aiPlayer, turnCount, isFirstPlayer);

                    if ((canEvolveCheck || canSuperEvolveCheck) && aiPlayer.board.length > 0) {
                        const candidates = aiPlayer.board
                            .map((c, i) => ({ c, i }))
                            .filter(({ c }) => c && c.type === 'FOLLOWER' && !c.hasEvolved)
                            // 自分のリーダーが倒れる進化（まささんの超進化の 5 ダメージ）はしない
                            .filter(({ c }) => !isSelfLethal(c, canSuperEvolveCheck ? ['EVOLVE', 'SUPER_EVOLVE'] : ['EVOLVE'], aiPlayer));

                        if (candidates.length > 0) {
                            // EASY: Random or last card. NORMAL/HARD: Best card based on effects
                            let target;
                            const useSuper = canSuperEvolveCheck;

                            // HARD: Check if we should even evolve this turn
                            if (isLegacyHard) {
                                if (!shouldEvolveThisTurn(state, useSuper)) {
                                    // Skip evolution - save EP for better opportunity
                                    console.log('[AI HARD] Skipping evolution - saving EP for better opportunity');
                                    // Continue to attack phase without evolving
                                }
                            }

                            // Proceed with evolution selection if not skipped
                            const shouldSkipEvolve = isLegacyHard && !shouldEvolveThisTurn(state, useSuper);

                            if (!shouldSkipEvolve) {
                                if (aiDifficulty === 'EASY') {
                                    // Random selection
                                    target = candidates[Math.floor(Math.random() * candidates.length)];
                                } else {
                                    // Score-based selection
                                    const scored = candidates.map(({ c, i }) => ({
                                        c, i, score: scoreEvolveTarget(c!, i, state, useSuper)
                                    }));
                                    scored.sort((a, b) => b.score - a.score);

                                    // HARD: Only evolve if score is high enough
                                    if (isLegacyHard && scored[0].score < 5) {
                                        // Low value evolution, skip
                                        console.log('[AI HARD] Evolution target score too low:', scored[0].score);
                                        target = null;
                                    } else {
                                        target = scored[0];
                                    }
                                }
                            } else {
                                target = null;
                            }

                            // Only proceed with evolution if target was selected
                            if (target) {
                                const cardRect = fxBodyOf(target.c!.instanceId)?.getBoundingClientRect();
                                // 進化時の対象は、効果ごとの側（相手・味方・他の味方）の候補から選ぶ（エンジンの検証と同じ候補）。複数選ぶ効果は良さそうな順
                                const { targetId, targetIds } = pickCpuTargets(gameStateRef.current, opponentPlayerId, target.c!, useSuper ? 'SUPER_EVOLVE' : 'EVOLVE', { best: isLegacyHard });
                                const choice = cpuEvolveChoice(target.c!, useSuper, gameStateRef.current.players[currentPlayerId]);

                                if (cardRect) {
                                    setEvolveAnimation({
                                        card: target.c!,
                                        evolvedImageUrl: target.c!.evolvedImageUrl,
                                        startX: cardRect.left + cardRect.width / 2,
                                        startY: cardRect.top + cardRect.height / 2,
                                        useSep: useSuper,
                                        phase: 'ZOOM_IN',
                                        followerIndex: target.i,
                                        sourcePlayerId: opponentPlayerId,
                                        targetId: targetId,
                                        targetIds,
                                        choice
                                    });

                                    await waitForIdle(800);
                                } else {
                                    dispatchAndSend({
                                        type: 'EVOLVE',
                                        playerId: opponentPlayerId,
                                        payload: {
                                            followerIndex: target.i,
                                            useSep: useSuper,
                                            targetId: targetId,
                                            targetIds,
                                            choice
                                        }
                                    });
                                    await waitForIdle(400);
                                }
                            }
                        }
                    }
                }

                // 3. Attack Phase (Smart targeting based on difficulty)
                {
                    let continueAttacking = true;
                    let attempts = 0;
                    // エンジンに断られた攻撃は、同じ攻撃役で選び直さない（同じ攻撃の繰り返しを防ぐ）
                    const rejectedAttackers = new Set<string>();

                    // === LETHAL CHECK (HARD only): Go face if we can kill ===
                    const checkForLethal = (state: any): boolean => {
                        if (!isLegacyHard) return false;
                        const playerHp = state.players[currentPlayerId].hp;
                        const potentialDamage = calculatePotentialDamage(state);
                        return potentialDamage >= playerHp;
                    };

                    while (continueAttacking && attempts < 15) {
                        // ゲーム終了チェック
                        if (gameStateRef.current.winnerId) {
                            continueAttacking = false;
                            break;
                        }
                        attempts++;
                        const state = gameStateRef.current;
                        const aiBoard = state.players[opponentPlayerId].board;
                        const playerBoard = state.players[currentPlayerId].board;

                        // Lethal mode: all attackers go face
                        const isLethalMode = checkForLethal(state);

                        let actionTaken = false;

                        for (let i = 0; i < aiBoard.length; i++) {
                            const attacker = aiBoard[i];
                            if (!attacker || !attacker.canAttack) continue;
                            if ((attacker as any).instanceId && rejectedAttackers.has((attacker as any).instanceId)) continue;
                            ensureTurnCurrent();

                            let targetIndex = -1;
                            let targetIsLeader = true;

                            // Check if attacker ignores ward (STEALTH/hadStealth)
                            const attackerIgnoresWard = attacker.passiveAbilities?.includes('STEALTH') || attacker.hadStealth;

                            // Check for ward that must be attacked first (unless attacker ignores ward)
                            const wardTarget = !attackerIgnoresWard
                                ? playerBoard.findIndex((c: any) =>
                                    c && c.passiveAbilities?.includes('WARD') &&
                                    !c.passiveAbilities?.includes('STEALTH') &&
                                    !isImmuneToFollowerAttack(c, state)
                                )
                                : -1;

                            // === LETHAL MODE: Skip followers, go face (unless ward blocks) ===
                            if (isLethalMode && wardTarget === -1) {
                                const hasStorm = attacker.passiveAbilities?.includes('STORM');
                                const canGoFace = hasStorm || attacker.turnPlayed !== state.turnCount;
                                if (canGoFace) {
                                    targetIndex = -1;
                                    targetIsLeader = true;
                                } else {
                                    // RUSH: must attack follower, find any valid target
                                    const validTargets = playerBoard
                                        .map((c: any, idx: number) => ({ c, idx }))
                                        .filter(({ c }: any) => c && !c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA') && !isImmuneToFollowerAttack(c, state));
                                    if (validTargets.length > 0) {
                                        targetIndex = validTargets[0].idx;
                                        targetIsLeader = false;
                                    } else {
                                        continue; // Can't attack
                                    }
                                }
                            }
                            // If ward exists and attacker can't ignore it, must attack ward
                            else if (wardTarget !== -1) {
                                targetIndex = wardTarget;
                                targetIsLeader = false;
                            } else if (aiDifficulty === 'EASY') {
                                // EASY: Simple logic - random or face (no ward blocking)
                                const validTargets = playerBoard
                                    .map((c, idx) => ({ c, idx }))
                                    .filter(({ c }) => c && !c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA') && !isImmuneToFollowerAttack(c, state));

                                const canAttackLeaderNow = attacker.passiveAbilities?.includes('STORM') || attacker.turnPlayed !== state.turnCount;

                                if (!canAttackLeaderNow && validTargets.length > 0) {
                                    // Must attack follower (RUSH restriction)
                                    const randomTarget = validTargets[Math.floor(Math.random() * validTargets.length)];
                                    targetIndex = randomTarget.idx;
                                    targetIsLeader = false;
                                } else if (!canAttackLeaderNow && validTargets.length === 0) {
                                    // Can't attack anything - skip this attacker
                                    continue;
                                } else if (canAttackLeaderNow && validTargets.length > 0 && Math.random() < 0.5) {
                                    // 50% chance to attack random follower
                                    const randomTarget = validTargets[Math.floor(Math.random() * validTargets.length)];
                                    targetIndex = randomTarget.idx;
                                    targetIsLeader = false;
                                }
                                // else attack leader (default)
                            } else {
                                // NORMAL/HARD: Smart targeting
                                const result = findBestAttackTarget(attacker, playerBoard, state);
                                targetIndex = result.index;
                                targetIsLeader = result.isLeader;

                                // Skip if no valid target
                                if (targetIndex === -1 && !targetIsLeader) {
                                    continue;
                                }
                            }

                            // Check RUSH restriction
                            const hasStorm = attacker.passiveAbilities?.includes('STORM');
                            const isSummoningSickness = attacker.turnPlayed === state.turnCount;
                            if (!hasStorm && isSummoningSickness && targetIsLeader) {
                                // RUSH can't attack leader - find a follower (prioritize ward)
                                const validTargets = playerBoard
                                    .map((c, idx) => ({ c, idx }))
                                    .filter(({ c }) => c && !c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA') && !isImmuneToFollowerAttack(c, state));

                                if (validTargets.length > 0) {
                                    // Prefer ward target if exists and attacker can't ignore
                                    const wardInValid = attackerIgnoresWard ? null : validTargets.find(({ c }) => c!.passiveAbilities?.includes('WARD'));
                                    if (wardInValid) {
                                        targetIndex = wardInValid.idx;
                                    } else {
                                        targetIndex = validTargets[0].idx;
                                    }
                                    targetIsLeader = false;
                                } else {
                                    continue; // Can't attack anything
                                }
                            }

                            // Visual Feedback
                            const targetCard = targetIsLeader ? null : playerBoard[targetIndex];
                            const targetInstanceId = targetCard ? (targetCard as any).instanceId : undefined;
                            const attackerInstanceId = (attacker as any).instanceId;

                            // 攻撃の演出（溜め → 突っ込み → 止め）。反撃する相手なら反撃も同じ流れで短く出す
                            const defender = !targetIsLeader && targetIndex >= 0 ? playerBoard[targetIndex] : null;
                            markAiProgress();
                            const impactMs = presentAttack({
                                attackerPid: opponentPlayerId,
                                attackerInstanceId,
                                attackerIndex: i,
                                targetIsLeader,
                                targetIndex,
                                targetInstanceId,
                                effectType: attackFxOf(attacker),
                                power: attacker.currentAttack || 0,
                                counterEffectType: defender && (defender.currentAttack || 0) > 0 ? attackFxOf(defender) : null,
                            });

                            actionTaken = true;

                            // 当たりの少し前にエンジンへ適用する（表示は当たりの瞬間まで止めてある）。
                            // 演出を出せなかった時は今までどおり待つ
                            await waitForIdle(impactMs > 0 ? Math.max(0, impactMs - 30) : 1000);

                            const attacksBefore = (attacker as any).attacksMade || 0;
                            dispatch({
                                type: 'ATTACK',
                                playerId: opponentPlayerId,
                                payload: { attackerIndex: i, targetIndex, targetIsLeader, attackerInstanceId, targetInstanceId }
                            });

                            await waitForIdle(1000);
                            if (attackerInstanceId) {
                                const after = gameStateRef.current.players[opponentPlayerId].board
                                    .find((c: any) => c && c.instanceId === attackerInstanceId) as any;
                                if (after && after.canAttack && (after.attacksMade || 0) === attacksBefore) {
                                    console.warn('[GameScreen] CPU attack was rejected; skipping this attacker', after.name);
                                    rejectedAttackers.add(attackerInstanceId);
                                }
                            }
                            break;
                        }
                        if (!actionTaken) continueAttacking = false;
                    }
                }

                // ターン終了前にすべてのpendingEffects（ラストワード等）が処理されるまで待機
                await waitForIdle(300);

            };
            // 保険: 操作・演出進捗が 25 秒止まった時か、手番が 90 秒を超えた時だけ打ち切る（EVOLVE 最大待機 18.9 秒を上回る）
            const timeout = setInterval(() => {
                const now = Date.now();
                if (now - aiLastProgressAtRef.current > 25_000 || now - startedAt > 90_000) {
                    console.warn('[GameScreen] CPU turn timed out');
                    clearInterval(timeout);
                    finishAiTurn();
                }
            }, 1000);
            void runAiTurn().catch(error => {
                if (error !== AI_CANCELLED) console.warn('[GameScreen] CPU turn failed', error);
            }).finally(() => {
                clearInterval(timeout);
                finishAiTurn();
            });
            return () => {
                cancelled = true;
                clearInterval(timeout);
                aiProcessing.current = false;
                if (roundVersionRef.current === round &&
                    gameStateRef.current.turnCount === gameState.turnCount &&
                    gameStateRef.current.activePlayerId === opponentPlayerId &&
                    !gameStateRef.current.winnerId) {
                    lastProcessedTurn.current = null;
                }
            };
        }
    // phase は対戦中は変わらず、終了は winnerId で分かる。依存に入れると片付けで進行中の CPU の手番を止めてしまう
    }, [gameState.activePlayerId, gameState.turnCount, gameMode, aiDifficulty, gameState.winnerId, timerStarted]);



    // --- Interaction Handlers ---

    // 観戦: 幕の下の手前の手札だけは押せる（開く・カード情報を見る）。ほかの所を押すと閉じる。対戦には何も送らない
    const canOpenOpponentHand = !!isSpectator && !!spectate?.handsVisible && !!opponent && opponent.hand.length > 0;
    // 右上の枠の下（つぶまるは枠が 2 段）
    const opponentHandTop = (opponent?.class === 'TSUBUMARU' ? (isMobile ? 105 : 90) : 54) * scale;
    const handleSpectatorCurtainDown = (e: React.PointerEvent) => {
        const under = document.elementsFromPoint(e.clientX, e.clientY);
        // リーダーの効果の紋章: 押すと一覧を開け閉めする
        const skillMark = under.map(el => el.closest<HTMLElement>('[data-leader-status]')).find((el): el is HTMLElement => !!el);
        if (skillMark) {
            skillMark.click();
            return;
        }
        // 上の側の手札: 閉じている時は、カードか「手札」の枠を押すと開く。開いている時は、枠を押すと閉じ、カードはカード情報に出す（下の共通の処理）
        if (canOpenOpponentHand && under.some(el => el.closest('[data-spx-opphand-toggle]') || (!isOpponentHandExpanded && el.closest('[data-spx-opphand]')))) {
            setIsOpponentHandExpanded(!isOpponentHandExpanded);
            return;
        }
        const hit = under
            .map(el => el.closest<HTMLElement>('[data-spx-hand]'))
            .find((el): el is HTMLElement => !!el);
        if (hit) {
            const index = Number(hit.dataset.spxHand);
            const card = player.hand[index];
            if (!card) return;
            if (!isHandExpanded) setIsHandExpanded(true);
            setIsOpponentHandExpanded(false); // 大きく開くのは片方ずつ（盤面が見えるように）
            if (isSpectatorHiddenCard(card)) return;
            setSelectedCard({ card, owner: 'PLAYER', source: 'HAND' });
            setSelectedHandIndex(index === selectedHandIndex && isHandExpanded ? null : index);
            return;
        }
        // 場のカード（両側）と、手札を見せる部屋の上の側の手札: 左のカード情報に出す
        const shown = document.elementsFromPoint(e.clientX, e.clientY)
            .map(el => el.closest<HTMLElement>('[data-spx-iid]'))
            .find((el): el is HTMLElement => !!el?.dataset.spxIid);
        if (shown) {
            const iid = shown.dataset.spxIid;
            // 観戦者は見るだけ: 進化ボタン等を出さないよう、どちらの側のカードも OPPONENT 扱いで出す
            for (const pid of [currentPlayerId, opponentPlayerId]) {
                const side = gameStateRef.current.players[pid];
                const onBoard = side.board.find(c => c?.instanceId === iid);
                const card = onBoard ?? side.hand.find(c => c.instanceId === iid);
                if (!card || isSpectatorHiddenCard(card)) continue;
                setSelectedCard({ card, owner: 'OPPONENT', source: onBoard ? 'BOARD' : 'HAND' });
                return;
            }
        }
        setSelectedCard(null);
        if (isOpponentHandExpanded) setIsOpponentHandExpanded(false);
        if (isHandExpanded) {
            setIsHandExpanded(false);
            setSelectedHandIndex(null);
        }
    };

    // Hand Click / Drag Start (supports both mouse and touch)
    const handleHandMouseDown = (e: React.MouseEvent | React.TouchEvent, index: number) => {
        if (isSpectator) return; // 観戦者は操作しない
        // --- PREVENTION: Do not start a new drag if one is active ---
        if (dragStateRef.current) return;

        const card = player.hand[index];
        e.stopPropagation();

        // Get clientX/clientY from mouse or touch event
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();

        // CRITICAL FIX: Always allow hand expansion (even when card play is locked or on opponent's turn)
        // This ensures the hand can always be viewed regardless of game state
        if (!isHandExpanded) {
            setIsHandExpanded(true);
            setSelectedCard({ card, owner: 'PLAYER', source: 'HAND' });
            // 展開した直後フラグを立てる（次のクリックまで折りたたまない）
            handJustExpandedRef.current = true;
            return;
        }

        // If already expanded, update selected card (also always allowed)
        setSelectedCard({ card, owner: 'PLAYER', source: 'HAND' });

        // Only allow drag (to play) on player's turn
        if (gameState.activePlayerId !== currentPlayerId) return;

        // 演出・効果・返事待ちの間は、予約のためにつかむ
        if (inputRef.current!.mustReserve(true) && !inputRef.current!.canReserve()) return;

        // Block card play while pendingEffects are being processed
        const currentState = gameStateRef.current;

        // 勝敗決着後は操作をブロック
        if (currentState.winnerId) {
            console.log("UI: Card play drag blocked - game has ended");
            return;
        }

        const info = {
            sourceType: 'HAND' as const,
            sourceIndex: index,
            sourceInstanceId: card.instanceId,
            startX: rect.left + rect.width / 2, // Center of Card in screen coords
            startY: rect.top + rect.height / 2, // Center of Card in screen coords
            currentX: clientX,
            currentY: clientY,
            offsetX: 0,
            offsetY: 0,
            canDrag: true // Already expanded, allow drag
        };

        setDragState(info);
        dragStateRef.current = info;
        sfx('card_pick', 0.5);
    };

    // Board Drag (Attack) - supports both mouse and touch
    // CRITICAL: Use instanceId to find the actual board index, since visualPlayerBoard may have different indices
    const lastBoardTouchAtRef = React.useRef(-Infinity);
    const handleBoardMouseDown = (e: React.MouseEvent | React.TouchEvent, visualIndex: number, instanceId?: string) => {
        if (isSpectator) return; // 観戦者は操作しない
        e.stopPropagation();
        // タップの後には、ブラウザが同じ場所のマウス操作も送ってくる。セリフを 2 回鳴らさないために見分ける
        const isTouch = 'touches' in e;
        const isTapEcho = !isTouch && e.timeStamp - lastBoardTouchAtRef.current < 1000;
        if (isTouch) lastBoardTouchAtRef.current = e.timeStamp;

        // Get clientX/clientY from mouse or touch event
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

        // Use fresh state for validation to fix evolution-attack sync issues
        const currentState = gameStateRef.current;

        // 勝敗決着後は操作をブロック
        if (currentState.winnerId) {
            console.log("UI: Attack drag blocked - game has ended");
            return;
        }
        const playerBoard = currentState.players[currentPlayerId].board;

        // Find actual board index using instanceId (critical for correct targeting when board has nulls)
        const actualIndex = instanceId
            ? playerBoard.findIndex(c => c && (c as any).instanceId === instanceId)
            : visualIndex;

        const currentCard = actualIndex >= 0 ? playerBoard[actualIndex] : null;

        // If in targeting mode and targeting ally followers, handle target selection
        if (targetingState && targetingState.allowedTargetPlayerId === currentPlayerId && currentCard) {
            handleTargetClick('FOLLOWER', actualIndex, currentPlayerId, instanceId);
            return;
        }

        // Inspect - set selected card (場のカードなのでsource: 'BOARD')
        if (currentCard) setSelectedCard({ card: currentCard, owner: 'PLAYER', source: 'BOARD' });

        // 演出・効果・返事待ちの間は、予約のためにつかむ（進化の途中のフォロワーも、進化した後の攻撃を予約できる）
        const input = inputRef.current!;
        const later = input.mustReserve();
        if (later && !input.canReserve()) return;
        const reserved = !!instanceId && reservationsRef.current.some(r => r.kind !== 'END_TURN' && r.cardId === instanceId);

        if (currentCard && currentState.activePlayerId === currentPlayerId && (later ? reserved || canAimLater(currentCard, reservationsRef.current, input.flying()) : currentCard.canAttack)) {
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            // Use Screen Coords directly
            const startGameCoords = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            const newState = {
                sourceType: 'BOARD' as const,
                sourceIndex: actualIndex, // Use actual board index, not visual index
                sourceInstanceId: (currentCard as any).instanceId, // Use fresh instanceId
                startX: startGameCoords.x,
                startY: startGameCoords.y,
                currentX: clientX,
                currentY: clientY,
                offsetX: 0,
                offsetY: 0
            };
            setDragState(newState);
            dragStateRef.current = newState;
            if (!isTapEcho) playCardVoice(currentCard, 'attack', audioSettingsRef.current);
        }
    };

    // Evolve Drag - supports both mouse and touch
    const handleEvolveMouseDown = (e: React.MouseEvent | React.TouchEvent, useSepFlag: boolean = false) => {
        if (isSpectator) return; // 観戦者は操作しない
        if (gameState.activePlayerId !== currentPlayerId) return;
        e.stopPropagation();

        // Get clientX/clientY from mouse or touch event
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

        // Block evolve while pendingEffects are being processed
        const currentState = gameStateRef.current;

        // 進化ドラッグ・進化ボタン共通の操作可否チェック
        if (!canStartEvolveInteraction(useSepFlag, currentState) && !inputRef.current!.canReserveEvolve(useSepFlag)) return;

        // Use EP/SEP element center as start position (not mouse position)
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const startCenterX = rect.left + rect.width / 2;
        const startCenterY = rect.top + rect.height / 2;

        const newState = {
            sourceType: 'EVOLVE' as const,
            sourceIndex: 0, // Dummy index
            startX: startCenterX,
            startY: startCenterY,
            currentX: clientX,
            currentY: clientY,
            offsetX: 0,
            offsetY: 0,
            useSep: useSepFlag
        };
        setDragState(newState);
        dragStateRef.current = newState;
    };

    // ===== スタンプ機能ハンドラー =====
    // スタンプ送信処理
    const sendStamp = useCallback((stampId: StampId) => {
        if (isSpectator) return; // 観戦者は操作しない
        // 前のタイマーをクリア（連続送信対応）
        if (stampDisplayTimerRef.current) {
            clearTimeout(stampDisplayTimerRef.current);
            stampDisplayTimerRef.current = null;
        }

        const stamp: StampDisplay = {
            stampId,
            playerId: currentPlayerId,
            playerClass: currentPlayerClass,
            timestamp: Date.now()
        };

        playStampSound(stampId, currentPlayerClass);

        // 一度nullにしてから設定（アニメーションリセット用）
        setDisplayedStamp(null);
        // 次のフレームで新しいスタンプを設定（Reactの再レンダリングを確実に発火させる）
        requestAnimationFrame(() => {
            setDisplayedStamp(stamp);
        });

        // オンライン時は相手にも送信
        if (opponentType === 'ONLINE' && adapter) {
            adapter.send({ type: 'STAMP', stampId, playerClass: currentPlayerClass });
        }
        spectatorHub?.stamp(stamp);

        // 一定時間後に非表示
        stampDisplayTimerRef.current = setTimeout(() => {
            setDisplayedStamp(prev => prev?.timestamp === stamp.timestamp ? null : prev);
            stampDisplayTimerRef.current = null;
        }, 3000);
    }, [currentPlayerId, currentPlayerClass, opponentType, adapter, spectatorHub, playStampSound]);

    // リーダードラッグ開始（スタンプ選択UI表示）
    const handleLeaderMouseDown = useCallback((e: React.MouseEvent) => {
        if (isSpectator) return; // 観戦者は操作しない
        e.stopPropagation();
        e.preventDefault();
        // リーダーの中心座標を取得
        if (playerLeaderRef.current) {
            const rect = playerLeaderRef.current.getBoundingClientRect();
            stampDragStartRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        } else {
            stampDragStartRef.current = { x: e.clientX, y: e.clientY };
        }
        setIsStampSelectorOpen(true);
        setHoveredStampId(null);
    }, []);

    // スタンプ選択中のホバーIDをrefで追跡（イベントリスナー内で最新値を参照するため）
    const hoveredStampIdRef = React.useRef<StampId | null>(null);
    React.useEffect(() => {
        hoveredStampIdRef.current = hoveredStampId;
    }, [hoveredStampId]);

    // スタンプ選択のグローバルイベントリスナー
    useEffect(() => {
        if (!isStampSelectorOpen) return;

        const handleStampMouseMove = (e: MouseEvent) => {
            if (!stampDragStartRef.current) return;

            const dx = e.clientX - stampDragStartRef.current.x;
            const dy = e.clientY - stampDragStartRef.current.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx) * (180 / Math.PI);

            // UIと同じ判定範囲（innerRadius=200, outerRadius=320）、かつ上半円内（dy < 0）
            const innerRadius = 200;
            const outerRadius = 320;
            if (distance >= innerRadius && distance <= outerRadius && dy < 0) {
                // 角度からスタンプIDを計算（上半円を8等分）
                // Math.atan2で上方向: -180度（左上）〜 -90度（真上）〜 0度（右上）
                // SVG描画では: 180度（左）〜 90度（真上）〜 0度（右）
                // したがって、-angle を使って変換する
                const svgAngle = -angle; // 0度（右）〜 90度（真上）〜 180度（左）
                // 左（180度）からスタンプ1、右（0度）でスタンプ8
                // normalizedAngle: 180度=0, 0度=180となるように反転
                const normalizedAngle = 180 - svgAngle; // 左(180度)→0, 右(0度)→180
                const stampIndex = Math.floor(normalizedAngle / 22.5);
                const clampedIndex = Math.max(0, Math.min(7, stampIndex));
                const stampId = (clampedIndex + 1) as StampId;
                setHoveredStampId(stampId);
            } else {
                setHoveredStampId(null);
            }
        };

        const handleStampMouseUp = () => {
            const currentHoveredId = hoveredStampIdRef.current;
            if (currentHoveredId) {
                sendStamp(currentHoveredId);
            }
            setIsStampSelectorOpen(false);
            setHoveredStampId(null);
            stampDragStartRef.current = null;
        };

        window.addEventListener('mousemove', handleStampMouseMove);
        window.addEventListener('mouseup', handleStampMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleStampMouseMove);
            window.removeEventListener('mouseup', handleStampMouseUp);
        };
    }, [isStampSelectorOpen, sendStamp]);

    // Global Drag Listeners (Window Level) - OPTIMIZED w/ REF
    // Supports both mouse and touch events for mobile
    useEffect(() => {
        const handleGlobalMove = (clientX: number, clientY: number, isTouch: boolean = false) => {
            if (!dragStateRef.current) return;

            // Only update current coords if allowed to drag or if it's board/evolve
            const { canDrag, sourceType } = dragStateRef.current as any;
            if (sourceType === 'HAND' && !canDrag) return;

            // Update with raw screen coordinates
            dragStateRef.current = {
                ...dragStateRef.current,
                currentX: clientX,
                currentY: clientY
            };

            // Sync state for React Render
            setDragState(prev => prev ? { ...prev, currentX: clientX, currentY: clientY } : null);

            // For touch events, detect target element under touch point (mobile doesn't have mouseenter/leave)
            if (isTouch && (sourceType === 'BOARD' || sourceType === 'EVOLVE')) {
                // Check opponent leader
                const opponentLeaderEl = opponentLeaderRef.current;
                if (opponentLeaderEl) {
                    const rect = opponentLeaderEl.getBoundingClientRect();
                    if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
                        setHoveredTarget({ type: 'LEADER', index: 0, playerId: opponentPlayerId });
                        return;
                    }
                }

                // Check opponent board followers (visualBoardを使用してインデックスの一致を保証)
                const visualOppBoard = visualOpponentBoardRef.current;
                for (let i = 0; i < opponentBoardRefs.current.length; i++) {
                    const el = opponentBoardRefs.current[i];
                    const visualCard = visualOppBoard[i];
                    if (el && visualCard && !(visualCard as any).isDying) {
                        const rect = el.getBoundingClientRect();
                        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
                            setHoveredTarget({ type: 'FOLLOWER', index: i, playerId: opponentPlayerId, instanceId: (visualCard as any)?.instanceId });
                            return;
                        }
                    }
                }

                // Check player board followers (for evolve) (visualBoardを使用)
                if (sourceType === 'EVOLVE') {
                    const visualMyBoard = visualPlayerBoardRef.current;
                    for (let i = 0; i < playerBoardRefs.current.length; i++) {
                        const el = playerBoardRefs.current[i];
                        const visualCard = visualMyBoard[i];
                        if (el && visualCard && !(visualCard as any).isDying) {
                            const rect = el.getBoundingClientRect();
                            if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
                                setHoveredTarget({ type: 'FOLLOWER', index: i, playerId: currentPlayerId, instanceId: (visualCard as any)?.instanceId });
                                return;
                            }
                        }
                    }
                }

                // No target under touch point
                setHoveredTarget(null);
            }
        };

        const handleGlobalMouseMove = (e: MouseEvent) => {
            handleGlobalMove(e.clientX, e.clientY);
        };

        const handleGlobalTouchMove = (e: TouchEvent) => {
            if (e.touches.length > 0) {
                // Prevent scrolling while dragging
                if (dragStateRef.current) {
                    e.preventDefault();
                }
                handleGlobalMove(e.touches[0].clientX, e.touches[0].clientY, true);
            }
        };

        window.addEventListener('mousemove', handleGlobalMouseMove);
        window.addEventListener('touchmove', handleGlobalTouchMove, { passive: false });

        return () => {
            window.removeEventListener('mousemove', handleGlobalMouseMove);
            window.removeEventListener('touchmove', handleGlobalTouchMove);
        };
    }, []);

    // Ref for Hovered Target to access in stable event listener
    const hoveredTargetRef = React.useRef<any>(null);
    const prevHoveredTargetRef = React.useRef<any>(null);
    useEffect(() => {
        hoveredTargetRef.current = hoveredTarget;
        prevHoveredTargetRef.current = hoveredTarget;
    }, [hoveredTarget]);

    // Separate Effect for MouseUp to ensure we have fresh closures OR use the Ref strategy fully.
    // Ref strategy is safer for performance.
    useEffect(() => {
        const handleGlobalMouseUp = () => {
            const currentDrag = dragStateRef.current;
            const currentHover = hoveredTargetRef.current;

            // 勝敗決着後は全ての操作をキャンセル
            if (gameStateRef.current.winnerId) {
                console.log("[handleGlobalMouseUp] Game has ended, cancelling all actions");
                setDragState(null);
                dragStateRef.current = null;
                setHoveredTarget(null);
                return;
            }
            // 演出・効果・返事待ちの間（と、先の予約が残っている間）は、予約の列に足す
            if (currentDrag && inputRef.current!.mustReserve(currentDrag.sourceType === 'HAND')) {
                inputRef.current!.drop(currentDrag, currentHover);
                if (currentDrag.sourceType === 'HAND') {
                    setCancellingDragIndex(currentDrag.sourceIndex);
                    setTimeout(() => setCancellingDragIndex(null), 300);
                }
                ignoreClickRef.current = true;
                setTimeout(() => { ignoreClickRef.current = false; }, 100);
                setDragState(null);
                dragStateRef.current = null;
                setHoveredTarget(null);
                return;
            }

            if (currentDrag) {
                // Hand Drag Logic (Arrow to Board)
                if (currentDrag.sourceType === 'HAND') {
                    // CRITICAL: Block if card play is already in progress
                    if (cardPlayLockRef.current) {
                        console.warn('[handleGlobalMouseUp] Card play in progress, cancelling drag');
                        dragStateRef.current = null;
                        setDragState(null);
                        return;
                    }

                    const dragDistanceTotal = Math.sqrt(Math.pow(currentDrag.startX - currentDrag.currentX, 2) + Math.pow(currentDrag.startY - currentDrag.currentY, 2));

                    // Use "Board Rect" detection (Basic: Y < handY and not too far left/right? Or just "Is Y < 60% of screen")
                    // Let's use a Y threshold: If Arrow Head is "above" the Hand area.
                    const isOverBoard = currentDrag.currentY < (window.innerHeight - (200 * scale)); // Hand area height is 200*scale

                    // Threshold for action > 30px to prevent accidental clicks becoming drags
                    // 開始時のカードを今の手札から引き直す（手札が詰まると開始時の添字は別のカードを指す）
                    const handIndex = currentDrag.sourceInstanceId
                        ? playerRef.current.hand.findIndex(c => c.instanceId === currentDrag.sourceInstanceId)
                        : currentDrag.sourceIndex;
                    if (handIndex < 0) {
                        dragStateRef.current = null;
                        setDragState(null);
                        setHoveredTarget(null);
                        return;
                    }
                    if ((currentDrag as any).canDrag && dragDistanceTotal > 30 && isOverBoard) {
                        const handCard = playerRef.current.hand[handIndex];
                        if (handCard && canPlayCard(gameStateRef.current, currentPlayerId, handCard)) {
                            const card = withActivePlayTargets(gameStateRef.current, currentPlayerId, handCard);
                            const fanfareEffects = selectEffectsOf(card, 'PLAY');
                            const slotted = slottedSelectEffectsOf(fanfareEffects);
                            if (slotted.length > 0) {
                                cardPlayLockRef.current = true;
                                lastPlayedInstanceIdRef.current = card.instanceId || null;
                                setTargetingState(buildPlayTargeting(card, handIndex));
                                ignoreClickRef.current = true;
                                setTimeout(() => { ignoreClickRef.current = false; }, 100);
                                dragStateRef.current = null;
                                setDragState(null);
                                return;
                            }
                            // Check for Target Selection Requirement (Play Trigger)
                            const needsEnemyLeaderTarget = card.triggerAbilities?.FANFARE?.targetType === 'SELECT_ENEMY_OR_LEADER' ||
                                card.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.targetType === 'SELECT_ENEMY_OR_LEADER'));
                            const needsEnemyTarget = needsEnemyLeaderTarget ||
                                card.triggerAbilities?.FANFARE?.targetType === 'SELECT_FOLLOWER' ||
                                card.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.targetType === 'SELECT_FOLLOWER'));
                            const needsAllyTarget = card.triggerAbilities?.FANFARE?.targetType === 'SELECT_ALLY_FOLLOWER' ||
                                card.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.targetType === 'SELECT_ALLY_FOLLOWER'));
                            const needsOtherAllyTarget = card.triggerAbilities?.FANFARE?.targetType === 'SELECT_OTHER_ALLY_FOLLOWER' ||
                                card.triggers?.some(t => t.trigger === 'FANFARE' && t.effects.some(e => e.targetType === 'SELECT_OTHER_ALLY_FOLLOWER'));
                            const needsTarget = needsEnemyTarget || needsAllyTarget || needsOtherAllyTarget;

                            if (needsTarget) {
                                // Determine which player's board to target
                                const allowedTargetPlayerId = (needsAllyTarget || needsOtherAllyTarget) ? currentPlayerId : opponentPlayerId;

                                // Check if there are valid targets on the target board
                                // AURA: 相手のカード効果で選べない
                                // STEALTH: 相手から攻撃対象に選べない＆相手のカード効果で選べない
                                const targetBoard = gameStateRef.current.players[allowedTargetPlayerId].board;
                                const hasValidTargets = needsEnemyLeaderTarget || targetBoard.some(c => {
                                    if (!c) return false;
                                    // For enemy targets, check STEALTH and AURA
                                    if (allowedTargetPlayerId !== currentPlayerId && !fanfareEffects.some(e => e.ignoreHidden)) {
                                        if ((c as any).passiveAbilities?.includes('STEALTH')) {
                                            return false;
                                        }
                                        if ((c as any).passiveAbilities?.includes('AURA')) {
                                            return false;
                                        }
                                    }
                                    return true;
                                });

                                if (hasValidTargets) {
                                    // CRITICAL: Set lock when entering targeting mode to prevent other cards from being played
                                    cardPlayLockRef.current = true;
                                    lastPlayedInstanceIdRef.current = card.instanceId || null;
                                    setTargetingState(buildPlayTargeting(card, handIndex));
                                    // Don't collapse hand - only collapse on background click
                                    // Keep selected card visible during targeting
                                    ignoreClickRef.current = true; // Prevent quick close
                                    setTimeout(() => { ignoreClickRef.current = false; }, 100);
                                } else {
                                    // No valid targets - skip target selection and play card directly
                                    console.log('[handleGlobalMouseUp] No valid targets, skipping target selection');
                                    handlePlayCard(handIndex, currentDrag.startX, currentDrag.startY);
                                    setSelectedCard(null);
                                    ignoreClickRef.current = true;
                                    setTimeout(() => { ignoreClickRef.current = false; }, 100);
                                }
                            } else {
                                handlePlayCard(handIndex, currentDrag.startX, currentDrag.startY);
                                // Don't collapse hand - only collapse on background click
                                // Clear selection after playing a card
                                setSelectedCard(null);
                                ignoreClickRef.current = true;
                                setTimeout(() => { ignoreClickRef.current = false; }, 100);
                            }

                            // CRITICAL FIX: Clear dragStateRef IMMEDIATELY to prevent double processing
                            // if multiple mouseup events fire or logic loops.
                            dragStateRef.current = null;
                            setDragState(null);
                            return; // Exit function immediately
                        }
                    } else if (!(currentDrag as any).canDrag) {
                        // If cannot drag (collapsed), expand hand
                        setIsHandExpanded(true);
                    }
                    // If simple click/small drag while expanded, kept as selection/no-op
                }

                // Board Drag Logic (Attack)
                else if (currentDrag.sourceType === 'BOARD') {
                    // 攻撃できない相手で離した時は、選んだまま何もしない
                    if (currentHover?.playerId === opponentPlayerId && currentDrag.sourceInstanceId) {
                        inputRef.current!.attack(currentDrag.sourceInstanceId, currentHover.type === 'LEADER' ? null : currentHover.instanceId);
                    }
                }
                // Evolve Logic
                else if (currentDrag.sourceType === 'EVOLVE' && currentHover && currentHover.type === 'FOLLOWER' && currentHover.playerId === currentPlayerId) {
                    const visualFollowerIndex = currentHover.index!;

                    // CRITICAL FIX: Get instanceId from visual board at the hovered index
                    // This ensures we target the card the user is visually seeing, not the stale hover state
                    // During card slide animations, hoveredTarget.instanceId may be outdated
                    const visualBoard = visualPlayerBoardRef.current;
                    const visualCard = visualBoard[visualFollowerIndex];
                    const followerInstanceId = visualCard?.instanceId || currentHover.instanceId;

                    // CRITICAL: Find actual board index using instanceId for consistent processing
                    const playerBoard = playerRef.current.board;
                    const actualFollowerIndex = followerInstanceId
                        ? playerBoard.findIndex(c => c && (c as any).instanceId === followerInstanceId)
                        : visualFollowerIndex;

                    const card = actualFollowerIndex >= 0 ? playerBoard[actualFollowerIndex] : null;
                    if (!card) {
                        setDragState(null);
                        dragStateRef.current = null;
                        setHoveredTarget(null);
                        return;
                    }

                    // Already evolved cards cannot evolve or super-evolve again
                    if (card.hasEvolved) {
                        console.log('[GameScreen] Cannot evolve: card already evolved (drag drop)');
                        setDragState(null);
                        dragStateRef.current = null;
                        setHoveredTarget(null);
                        return;
                    }

                    // Check for Target Selection Requirement (Evolve or Super Evolve Trigger)
                    const isSuper = (currentDrag as any).useSep;
                    // When super evolving, check both SUPER_EVOLVE and EVOLVE triggers (engine fires both)
                    const triggersToCheck = isSuper ? ['SUPER_EVOLVE', 'EVOLVE'] : ['EVOLVE'];

                    // Check which target type is needed
                    const getTargetTypeFromTrigger = () => {
                        const legacyType = card?.triggerAbilities?.EVOLVE?.targetType;
                        if (legacyType) return legacyType;

                        for (const trigger of card?.triggers || []) {
                            if (triggersToCheck.includes(trigger.trigger)) {
                                for (const effect of trigger.effects) {
                                    if (effect.targetType && SELECT_TARGET_TYPES.includes(effect.targetType)) {
                                        return effect.targetType;
                                    }
                                }
                            }
                        }
                        return null;
                    };

                    const targetTypeNeeded = getTargetTypeFromTrigger();
                    const needsTarget = !!targetTypeNeeded;
                    const allowLeader = targetTypeNeeded === 'SELECT_ENEMY_OR_LEADER';
                    const needsAllyTarget = targetTypeNeeded === 'SELECT_ALLY_FOLLOWER' || targetTypeNeeded === 'SELECT_OTHER_ALLY_FOLLOWER';
                    const excludeSelf = targetTypeNeeded === 'SELECT_OTHER_ALLY_FOLLOWER';

                    // Check valid targets based on target type
                    // AURA: 相手のカード効果で選べない
                    // STEALTH: 相手から攻撃対象に選べない＆相手のカード効果で選べない
                    const targetPlayerIdForValidation = needsAllyTarget ? currentPlayerId : opponentPlayerId;
                    const targetBoardForValidation = gameStateRef.current.players[targetPlayerIdForValidation].board;
                    const hasValidTargets = allowLeader || targetBoardForValidation.some(c => {
                        if (!c) return false;
                        // For ally targets, exclude self if SELECT_OTHER_ALLY_FOLLOWER
                        if (needsAllyTarget && excludeSelf && (c as any).instanceId === followerInstanceId) return false;
                        // For enemy targets, check STEALTH and AURA
                        if (!needsAllyTarget) {
                            if (c.passiveAbilities?.includes('STEALTH')) return false;
                            if (c.passiveAbilities?.includes('AURA')) return false;
                        }
                        return true;
                    });

                    if (needsTarget && hasValidTargets) {
                        // Store both visual index and instanceId for targeting state
                        setTargetingState({
                            type: 'EVOLVE',
                            sourceIndex: actualFollowerIndex,
                            sourceInstanceId: followerInstanceId,
                            sourceVisualIndex: visualFollowerIndex,
                            useSep: (currentDrag as any).useSep,
                            allowedTargetPlayerId: targetPlayerIdForValidation,
                            allowLeader,
                            excludeInstanceId: excludeSelf ? followerInstanceId : undefined,
                            multi: multiSelectionFor(playerRef.current.board.find(c => c?.instanceId === followerInstanceId), (currentDrag as any).useSep ? 'SUPER_EVOLVE' : 'EVOLVE')
                        });
                        ignoreClickRef.current = true;
                        setTimeout(() => { ignoreClickRef.current = false; }, 100);
                    } else {
                        // Start evolution animation instead of direct dispatch
                        // Pass both visual index (for position) and instanceId (for correct targeting)
                        handleEvolveWithAnimation(visualFollowerIndex, (currentDrag as any).useSep, undefined, followerInstanceId);
                        ignoreClickRef.current = true;
                        setTimeout(() => { ignoreClickRef.current = false; }, 100);
                    }
                }
            }

            // Trigger ease-in falling animation for cancelled hand drag
            if (currentDrag && currentDrag.sourceType === 'HAND' && (currentDrag as any).canDrag) {
                // Drag was active but cancelled (not over board or action didn't complete)
                setCancellingDragIndex(currentDrag.sourceIndex);
                setTimeout(() => setCancellingDragIndex(null), 300);
                // 動かしたカードを出さずに離した時だけ、手札に戻る音
                const moved = Math.hypot(currentDrag.startX - currentDrag.currentX, currentDrag.startY - currentDrag.currentY);
                if (moved > 30 && !cardPlayLockRef.current) sfx('card_return', 0.5);
            }

            // Reset
            setDragState(null);
            dragStateRef.current = null;
            setHoveredTarget(null);
        };

        const handleGlobalTouchEnd = () => {
            handleGlobalMouseUp();
        };

        window.addEventListener('mouseup', handleGlobalMouseUp);
        window.addEventListener('touchend', handleGlobalTouchEnd);
        return () => {
            window.removeEventListener('mouseup', handleGlobalMouseUp);
            window.removeEventListener('touchend', handleGlobalTouchEnd);
        };
    }, [opponentPlayerId, currentPlayerId, isHandExpanded, scale]); // Added scale to dependencies

    // Background click to close expanded hand OR Cancel Targeting
    const handleBackgroundClick = () => {
        if (isSpectator) return; // 観戦者は操作しない
        if (ignoreClickRef.current) return;
        if (targetingState) {
            // Release card play lock if targeting was for PLAY
            if (targetingState.type === 'PLAY') {
                cardPlayLockRef.current = false;
                // 対象選びをやめたカードはまだ出していないので、もう一度出せるように記録を消す
                lastPlayedInstanceIdRef.current = null;
            }
            clearReservations(); // やめたら、その先の予約も続けない
            setTargetingState(null);
            return;
        }
        // Only close hand if it's expanded AND we're clicking outside (not selecting a card)
        if (isHandExpanded) {
            // 展開直後のクリックでは折りたたまない
            if (handJustExpandedRef.current) {
                handJustExpandedRef.current = false;
                return;
            }
            setIsHandExpanded(false);
            setSelectedCard(null);
            setSelectedHandIndex(null); // Clear selection on background click
        }
    };

    // --- Arrow Path ---
    const getArrowPath = () => {
        if (!dragState || (dragState.sourceType !== 'BOARD' && dragState.sourceType !== 'EVOLVE')) return '';
        // HAND source removed from arrow logic
        // Calculate distance for dynamic curve intensity
        const dx = dragState.currentX - dragState.startX;
        const dy = dragState.currentY - dragState.startY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < 10) return ''; // Too short to draw

        // Midpoint of the line
        const midX = (dragState.startX + dragState.currentX) / 2;
        const midY = (dragState.startY + dragState.currentY) / 2;

        // Base curve intensity (always have some curve even when dx is small)
        // Distance-based minimum ensures curves are visible for all directions
        const baseCurve = Math.min(200, distance * 0.3);

        // Additional curve based on horizontal offset (dx)
        // The more horizontal the drag, the bigger the additional curve
        const horizontalOffset = Math.abs(dx);
        const additionalCurve = Math.min(150, horizontalOffset * 0.4);

        // Total curve intensity
        const curveIntensity = baseCurve + additionalCurve;

        // Curve direction: always bulge in the same direction (e.g., left/up) for stability
        // Use a smooth transition based on dx to avoid sudden direction changes
        // When dx is near 0, curve slightly to the left (negative X direction)
        // When dx is positive (target to the right), curve to the left
        // When dx is negative (target to the left), curve to the right
        // Use a smooth transition function to prevent "flipping"
        const normalizedDx = dx / (distance + 1); // Normalize to [-1, 1] range
        const horizontalCurve = -normalizedDx * curveIntensity * 0.5; // Opposite direction for nice arc

        // Vertical curve: always go upward
        const verticalCurve = -curveIntensity * 0.8;

        const cx = midX + horizontalCurve;
        const cy = midY + verticalCurve;

        // 線を先端まで伸ばす（endOffsetは不要になった）
        return `M${dragState.startX},${dragState.startY} Q${cx},${cy} ${dragState.currentX},${dragState.currentY}`;
    };

    // --- Target Selection Handler ---
    // 対象を複数選ぶ効果の選び始め（無ければ undefined = 今まで通り 1 体を選ぶ）
    // 効果で進化する演出（盤面の上だけ）。前半は進化前、後半は進化後のカードを回す
    const selfEvolveFx = (card: any) => {
        const face = (look: any) => <Card card={look} turnCount={gameState.turnCount} isOnBoard={true} suppressPassives={true} isLightMode={isLightMode} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} />;
        return <SelfEvolveFx superEvolve={card.selfEvolved !== 'EVOLVE'} before={face(beforeSelfEvolve(card))} after={face(card)} />;
    };
    const multiSelectionFor = (card: CardModel | null | undefined, kind: 'PLAY' | 'EVOLVE' | 'SUPER_EVOLVE'): MultiSelection | undefined => {
        if (!card) return undefined;
        const effect = kind === 'PLAY' ? multiSelectEffectOf(card, 'FANFARE')
            : multiSelectEffectOf(card, 'EVOLVE') ?? (kind === 'SUPER_EVOLVE' ? multiSelectEffectOf(card, 'SUPER_EVOLVE') : undefined);
        return effect ? startSelection(gameStateRef.current, currentPlayerId, effect, kind === 'PLAY' ? undefined : card.instanceId) : undefined;
    };

    // commitIds: 複数選ぶ効果を『決定』『選ばない』で発動する時の、選んだ順の対象
    const handleTargetClick = (targetType: 'LEADER' | 'FOLLOWER', targetIndex: number, targetPlayerId: string, instanceId?: string, commitIds?: string[]) => {
        if (isSpectator) return; // 観戦者は操作しない
        if (!targetingState || isAwaitingEcho()) return;
        let targetIds: string[] | undefined;
        let targetId: string | undefined = undefined;
        let actualTargetIndex = targetIndex;
        if (commitIds) {
            targetIds = commitIds;
            targetId = commitIds[0];
            targetPlayerId = targetingState.allowedTargetPlayerId ?? targetPlayerId;
            actualTargetIndex = targetId ? gameState.players[targetPlayerId].board.findIndex(c => c?.instanceId === targetId) : -1;
        } else {

            // Note: cardPlayLockRef is intentionally set when entering targeting mode,
            // so we should NOT block here. The lock prevents NEW card plays, not target selection.

            // Validating target side
            if (targetingState.allowedTargetPlayerId && targetingState.allowedTargetPlayerId !== targetPlayerId) {
                console.log("Invalid target side");
                return;
            }

            // Check if this target is excluded (for SELECT_OTHER_ALLY_FOLLOWER)
            if (targetingState.excludeInstanceId && instanceId === targetingState.excludeInstanceId) {
                console.log("Cannot target self (SELECT_OTHER_ALLY_FOLLOWER)");
                triggerShake();
                return;
            }

            // 1. Get Target ID - use instanceId if provided for accurate board lookup
            if (targetType === 'FOLLOWER') {
                // Get actual board index from instanceId
                if (instanceId) {
                    actualTargetIndex = gameState.players[targetPlayerId].board.findIndex(
                        c => c && (c as any).instanceId === instanceId
                    );
                    if (actualTargetIndex < 0) return;
                }
                const targetValues = gameState.players[targetPlayerId].board[actualTargetIndex];
                if (!targetValues) return;
                targetId = targetValues.instanceId;

                // Check STEALTH and AURA (Cannot target opponent followers with Stealth or Aura)
                // AURA: 相手のカード効果で選べない
                // STEALTH: 相手から攻撃対象に選べない＆相手のカード効果で選べない
                if (targetPlayerId !== currentPlayerId && !targetingState.ignoreHidden) {
                    const abilities = (targetValues as any).passiveAbilities || [];
                    if (abilities.includes('STEALTH')) {
                        console.log("Cannot target unit with STEALTH");
                        playSE('cancel');
                        triggerShake();
                        return;
                    }
                    if (abilities.includes('AURA')) {
                        console.log("Cannot target unit with AURA");
                        playSE('cancel');
                        triggerShake();
                        return;
                    }
                }
            } else {
                if (!targetingState.allowLeader) return;
                targetId = ENEMY_LEADER_TARGET_ID;
            }
            // targetSlot 方式: 段階ごとに異なる候補群から順番に選ぶ（例: 味方1体 → 相手1体）
            if (targetingState.steps && targetId) {
                const picked = targetingState.pickedIds ?? [];
                const currentStep = targetingState.steps[picked.length];
                const candidates = currentStep ? selectCandidates(gameStateRef.current, currentPlayerId, currentStep, targetingState.sourceInstanceId) : [];
                if (!currentStep || picked.includes(targetId) || !candidates.includes(targetId)) {
                    playSE('cancel');
                    triggerShake();
                    return;
                }
                const nextPicked = [...picked, targetId];
                if (nextPicked.length < targetingState.steps.length) {
                    const nextStep = targetingState.steps[nextPicked.length];
                    const nextIsAlly = nextStep.targetType === 'SELECT_ALLY_FOLLOWER' || nextStep.targetType === 'SELECT_OTHER_ALLY_FOLLOWER';
                    playSE('card_pick.mp3', 0.4);
                    setTargetingState({
                        ...targetingState,
                        pickedIds: nextPicked,
                        allowedTargetPlayerId: nextIsAlly ? currentPlayerId : opponentPlayerId,
                        allowLeader: nextStep.targetType === 'SELECT_ENEMY_OR_LEADER',
                        excludeInstanceId: nextStep.targetType === 'SELECT_OTHER_ALLY_FOLLOWER' ? targetingState.sourceInstanceId : undefined,
                    });
                    return;
                }
                targetIds = nextPicked;
                targetId = nextPicked[0];
                actualTargetIndex = gameState.players[targetPlayerId].board.findIndex(c => c?.instanceId === targetId);
            } else if (targetingState.multi && targetId) {
                const next = toggleSelection(targetingState.multi, targetId);
                if (!isSelectionFull(next)) {
                    playSE('card_pick.mp3', 0.4);
                    setTargetingState({ ...targetingState, multi: next });
                    return;
                }
                targetIds = next.picked;
                targetId = next.picked[0];
                actualTargetIndex = gameState.players[targetPlayerId].board.findIndex(c => c?.instanceId === targetId);
            }
        }

        // 2. Dispatch Action
        if (targetingState.type === 'PLAY') {
            // Use sourceInstanceId to find the actual card index
            const currentPlayer = playerRef.current;
            let index = targetingState.sourceIndex;
            let animCard = currentPlayer.hand[index];

            // If sourceInstanceId is available, use it to find the correct card
            if (targetingState.sourceInstanceId) {
                const foundIndex = currentPlayer.hand.findIndex(c => c.instanceId === targetingState.sourceInstanceId);
                if (foundIndex >= 0) {
                    index = foundIndex;
                    animCard = currentPlayer.hand[foundIndex];
                    console.log(`[handleTargetClick] Using sourceInstanceId ${targetingState.sourceInstanceId}, found at index ${foundIndex} (was ${targetingState.sourceIndex})`);
                } else {
                    console.error('[handleTargetClick] Card not found with instanceId:', targetingState.sourceInstanceId);
                    setTargetingState(null);
                    cardPlayLockRef.current = false;
                    lastPlayedInstanceIdRef.current = null;
                    return;
                }
            }

            if (!animCard) {
                console.error('[handleTargetClick] Card not found at index:', index);
                setTargetingState(null);
                cardPlayLockRef.current = false;
                lastPlayedInstanceIdRef.current = null;
                return;
            }

            // Note: We don't check lastPlayedInstanceIdRef here because:
            // 1. The card was already validated when entering targeting mode
            // 2. lastPlayedInstanceIdRef was set when entering targeting mode
            // The lock is already held, so we can proceed with the play

            // Ensure lock is set (should already be set from entering targeting mode)
            cardPlayLockRef.current = true;
            // Update lastPlayedInstanceIdRef to confirm this card is being played
            lastPlayedInstanceIdRef.current = animCard.instanceId || null;

            // --- C_Y Visuals Trigger ---
            if (animCard.id === 'c_y') {
                // 1. Lightning on Target (Now SUMI)
                playEffect('SUMI', 'p2', actualTargetIndex, targetId);

                // 2. AOE on all OTHER enemies
                const opponentBoard = gameStateRef.current.players[opponentPlayerId].board; // Safe access via Ref
                opponentBoard.forEach((c, i) => {
                    if (c) {
                        const cardInstanceId = (c as any).instanceId;
                        // Delay slightly for dramatic effect?
                        setTimeout(() => {
                            playEffect('SUMI', opponentPlayerId, i, cardInstanceId);
                        }, 300);
                    }
                });
            }

            // --- 退職代行 (s_resignation_proxy) Visuals ---
            if (animCard.id === 's_resignation_proxy') {
                // 1. Target enemy destruction effect
                playEffect('SUMI', targetPlayerId, actualTargetIndex, targetId);

                // 2. Self random destruction effect (Delayed slightly)
                setTimeout(() => {
                    const selfBoard = gameStateRef.current.players[currentPlayerId].board;
                    const validSelfIndices: { index: number; instanceId: string }[] = [];
                    selfBoard.forEach((c, i) => {
                        if (c) validSelfIndices.push({ index: i, instanceId: (c as any).instanceId });
                    });
                    if (validSelfIndices.length > 0) {
                        const randomTarget = validSelfIndices[Math.floor(Math.random() * validSelfIndices.length)];
                        playEffect('SUMI', currentPlayerId, randomTarget.index, randomTarget.instanceId);
                    }
                }, 500);
            }

            // --- あじゃ (c_azya) Visuals ---
            if (animCard.id === 'c_azya') {
                // 1. Target follower destruction effect - ICE (delayed)
                setTimeout(() => {
                    playEffect('ICE', targetPlayerId, actualTargetIndex, targetId);
                }, 300);

                // 2. Random bounce effect - WATER (further delayed)
                // Note: bounce effect is handled by pendingEffects, but visual effect can be shown
                setTimeout(() => {
                    const oppBoard = gameStateRef.current.players[opponentPlayerId].board;
                    const validTargets = oppBoard.filter(c => c !== null);
                    if (validTargets.length > 0) {
                        const randomCard = validTargets[Math.floor(Math.random() * validTargets.length)];
                        const vIdx = oppBoard.findIndex(c => c?.instanceId === randomCard?.instanceId);
                        if (vIdx !== -1) {
                            playEffect('WATER', opponentPlayerId, vIdx, randomCard?.instanceId);
                        }
                    }
                }, 600);
            }

            // Animation for spell/card
            // Start from player's hand area
            const startX = window.innerWidth / 2; // Center of screen
            const startY = window.innerHeight - (200 * scale / 2); // Bottom of hand area

            // Intermediate flying target (center of screen)
            const targetX = window.innerWidth / 2;
            const targetY = window.innerHeight / 2;

            // Create onComplete handler that captures necessary values
            const onComplete = () => {
                if (animCard.type !== 'SPELL') landImpact(animCard);
                dispatchAndSend({
                    type: 'PLAY_CARD',
                    playerId: currentPlayerId,
                    payload: { cardIndex: index, targetId, targetIds, instanceId: animCard.instanceId }
                });

                // --- Player amandava FANFARE Visuals ---
                if (animCard.id === 'c_amandava') {
                    const opponentBoard = gameStateRef.current.players[opponentPlayerId].board;
                    opponentBoard.forEach((c, i) => {
                        if (c) {
                            const cardInstanceId = (c as any).instanceId;
                            setTimeout(() => {
                                playEffect('SHOT', opponentPlayerId, i, cardInstanceId);
                            }, 200);
                        }
                    });
                }

                // --- Player Azya FANFARE Visuals ---
                // (Moved to before onComplete to avoid duplicate effects)

                setPlayingCardAnim(null);

                // Release card play lock after processing
                setTimeout(() => {
                    cardPlayLockRef.current = false;
                }, 100);
            };

            let finalX: number | undefined;
            let finalY: number | undefined;

            if (animCard.type === 'FOLLOWER') {
                const currentBoard = gameStateRef.current.players[currentPlayerId].board;
                const validCards = currentBoard.filter(c => c !== null);
                const newBoardSize = validCards.length + 1;
                const newIndex = validCards.length;

                const spacing = layout.step * scale;
                const offsetX = (newIndex - (newBoardSize - 1) / 2) * spacing;

                const boardAreaRect = boardRef.current?.getBoundingClientRect();
                const boardCenterX = boardAreaRect ? boardAreaRect.left + boardAreaRect.width / 2 : window.innerWidth / 2;

                finalX = boardCenterX + offsetX;

                finalY = (window.innerHeight / 2) + (layout.row * scale);
            }

            // Send PLAY_CARD_ANIM to opponent for synchronized animation
            // Calculate target board index for accurate landing position on remote client
            const targetBoardIndex = animCard.type === 'FOLLOWER'
                ? gameStateRef.current.players[currentPlayerId].board.filter(c => c !== null).length
                : undefined;
            if (gameMode !== 'CPU' && connected && adapter) {
                adapter.send({
                    type: 'PLAY_CARD_ANIM',
                    payload: { playerId: currentPlayerId, cardIndex: index, card: animCard, targetBoardIndex }
                });
            }
            if (spectatorHub) spectatorHub.fx({ kind: 'play', pid: currentPlayerId, card: animCard, targetBoardIndex });

            playSE('card.mp3', 0.5); // 対象を選ばないカード（handlePlayCard）と同じ音
            setPlayingCardAnim({
                card: animCard,
                sourceIndex: targetingState.sourceIndex ?? -1, // Index of card being played
                startX, startY,
                targetX, targetY,
                finalX,
                finalY,
                own: true,
                onComplete
            });

        } else if (targetingState.type === 'EVOLVE') {
            // Start evolution animation with target
            // Use sourceVisualIndex for position and sourceInstanceId for correct targeting
            const visualIndex = targetingState.sourceVisualIndex ?? targetingState.sourceIndex;
            handleEvolveWithAnimation(visualIndex, !!targetingState.useSep, targetId, targetingState.sourceInstanceId, targetIds);
        }

        // 3. Reset
        setTargetingState(null);
    };

    // --- Use Button Handler ---
    const handleUseButtonClick = () => {
        if (isSpectator) return; // 観戦者は操作しない
        if (!selectedCard || selectedCard.owner !== 'PLAYER') return;

        // 同じカードを何枚か持つ時に別の 1 枚を使わないよう、個体（instanceId）で探す
        const selectedInstanceId = selectedCard.card.instanceId;
        const cardIndex = selectedInstanceId
            ? player.hand.findIndex(c => c.instanceId === selectedInstanceId)
            : player.hand.findIndex(c => c.id === selectedCard.card.id);
        if (cardIndex === -1) return;

        // If card needs target, we shouldn't simple-play it.
        // Reuse handlePlayCard logic which checks for targeting needs.
        // Start animation from bottom center of BOARD in screen coordinates
        const startX = window.innerWidth / 2;
        const startY = window.innerHeight - (200 * scale / 2); // Bottom of hand area

        const input = inputRef.current!;
        if (input.mustReserve(true)) {
            if (selectedInstanceId) input.reserve({ kind: 'PLAY', cardId: selectedInstanceId, x: startX, y: startY });
            return;
        }
        handlePlayCard(cardIndex, startX, startY);
        // Don't collapse hand - only collapse on background click
        setSelectedCard(null);
    };

    // --- End Turn Handler with Wait ---
    const [isEndingTurn, setIsEndingTurn] = React.useState(false);
    const [isEndTurnPressed, setIsEndTurnPressed] = React.useState(false); // ターン終了ボタン押下中
    // Note: isEndingTurnRef is defined earlier (near cardPlayLockRef) for access in handleMessage

    // ターン終了ボタンのクリックエフェクト
    interface EndTurnParticle {
        id: number;
        x: number;
        y: number;
        vx: number;
        vy: number;
        opacity: number;
        createdAt: number;
    }
    const [endTurnEffect, setEndTurnEffect] = React.useState<{
        active: boolean;
        x: number;
        y: number;
        ringRadius: number;
        particles: EndTurnParticle[];
    } | null>(null);
    const endTurnParticleIdRef = React.useRef(0);

    // ターン終了エフェクトのアニメーション
    React.useEffect(() => {
        if (!endTurnEffect?.active) return;

        const startTime = Date.now();
        const duration = 800; // 800ms

        const animate = () => {
            const elapsed = Date.now() - startTime;
            if (elapsed >= duration) {
                setEndTurnEffect(null);
                return;
            }

            const progress = elapsed / duration;
            setEndTurnEffect(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    ringRadius: 20 + progress * 100, // 20 -> 120
                    particles: prev.particles.map(p => ({
                        ...p,
                        x: p.x + p.vx,
                        y: p.y + p.vy,
                        opacity: 1 - progress
                    }))
                };
            });

            requestAnimationFrame(animate);
        };

        requestAnimationFrame(animate);
    }, [endTurnEffect?.active]);

    const triggerEndTurnEffect = (buttonX: number, buttonY: number) => {
        // パーティクルを生成
        const particles: EndTurnParticle[] = [];
        for (let i = 0; i < 20; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 2 + Math.random() * 3;
            particles.push({
                id: endTurnParticleIdRef.current++,
                x: buttonX,
                y: buttonY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                opacity: 1,
                createdAt: Date.now()
            });
        }

        setEndTurnEffect({
            active: true,
            x: buttonX,
            y: buttonY,
            ringRadius: 20,
            particles
        });
    };

    const handleEndTurn = async () => {
        if (isSpectator) return; // 観戦者は操作しない
        // ゲーム終了後は何もしない
        if (gameStateRef.current.winnerId) {
            console.log('[handleEndTurn] Game is over, ignoring');
            return;
        }
        // CRITICAL: Check using ref for accurate async state
        if (gameStateRef.current.activePlayerId !== currentPlayerId) {
            console.log('[handleEndTurn] Not my turn, ignoring');
            return;
        }
        if (isEndingTurnRef.current) {
            console.log('[handleEndTurn] Already ending turn, ignoring');
            return; // Already ending turn
        }

        isEndingTurnRef.current = true;
        setIsEndingTurn(true);

        // Capture the turn count at the start of the operation
        const turnCountAtStart = gameStateRef.current.turnCount;
        const activePlayerAtStart = gameStateRef.current.activePlayerId;
        const round = roundVersionRef.current;
        const stillMyTurn = () => roundVersionRef.current === round &&
            gameStateRef.current.turnCount === turnCountAtStart &&
            gameStateRef.current.activePlayerId === activePlayerAtStart && !gameStateRef.current.winnerId;

        // Wait for all animations and effects to complete
        const waitForAllProcessing = async () => {
            const checkIdle = () => {
                const state = gameStateRef.current;
                const hasPending = state.pendingEffects && state.pendingEffects.length > 0;
                const hasActiveEffects = activeEffectsRef.current.length > 0;
                const isAnimatingCards = animatingCardsRef.current.length > 0;
                const isPlayingCard = playingCardAnimRef.current !== null;
                const isEvolving = evolveAnimationRef.current !== null;
                // CRITICAL: Use ref instead of state to get current value in async context
                const isProcessing = isProcessingEffectRef.current;
                const hasCardLock = cardPlayLockRef.current;
                // ゲスト: 前の操作の返事を待つ（届けば手番が変わったか分かり、二重のターン終了を送らない）
                const awaitingHost = isAwaitingEcho();
                const hasGuestQueue = guestQueueRef.current.length > 0;

                // Debug log to help identify what's blocking
                if (!hasPending && !hasActiveEffects && !isAnimatingCards && !isPlayingCard && !isEvolving && !isProcessing && !hasCardLock && !awaitingHost && !hasGuestQueue) {
                    return true; // All idle
                }
                return false;
            };

            // Wait up to 3 seconds after animations finish (hard cap 20 seconds to avoid infinite wait)
            const maxWait = 3000;
            const hardMaxWait = 20000;
            const checkInterval = 50; // Check more frequently
            let waited = 0;
            let totalWaited = 0;
            let consecutiveIdleCount = 0;

            // Keep waiting past maxWait while evolving/playing animations, host replies, queued moves, or rapid multi-hits are active.
            while (totalWaited < hardMaxWait && (waited < maxWait || isAwaitingEcho() || evolveAnimationRef.current !== null || playingCardAnimRef.current !== null || guestQueueRef.current.length > 0 || Date.now() < rapidDamageUntilRef.current)) {
                // CRITICAL: Abort if turn has changed during wait (e.g., remote END_TURN received)
                if (!stillMyTurn()) {
                    console.log('[handleEndTurn] Turn changed during wait, aborting local END_TURN');
                    return false; // Signal to abort
                }

                if (evolveAnimationRef.current !== null || playingCardAnimRef.current !== null) {
                    waited = 0;
                }

                if (checkIdle()) {
                    consecutiveIdleCount++;
                    // Require 2 consecutive idle checks to confirm processing is done
                    if (consecutiveIdleCount >= 2) {
                        break;
                    }
                } else {
                    consecutiveIdleCount = 0;
                }
                await new Promise(r => setTimeout(r, checkInterval));
                waited += checkInterval;
                totalWaited += checkInterval;
            }

            if (totalWaited >= hardMaxWait || waited >= maxWait) {
                console.warn('[handleEndTurn] Timeout waiting for processing to complete - forcing end turn');
            }
            return true; // Signal to proceed
        };

        try {
            if (await waitForAllProcessing() && stillMyTurn() && !isAwaitingEcho()) {
                dispatchAndSend({ type: 'END_TURN', playerId: currentPlayerId });
            }
        } finally {
            if (roundVersionRef.current === round && gameStateRef.current.turnCount === turnCountAtStart) {
                isEndingTurnRef.current = false;
                setIsEndingTurn(false);
            }
        }
    };

    const opponentTimerRef = useRef(false);
    // ホスト: ゲストの手番が制限時間を大きく過ぎても終わらない時（ゲストの画面が止まった・裏に回って動かない等）、
    // ホストがゲストの代わりにターンを終える。ゲストから操作が届くたびに待ち時間を延ばす
    const guestActivityRef = useRef(0);
    useEffect(() => {
        if (!isHost || gameMode === 'CPU' || isSpectator || !timerEnabled || !timerStarted || !opponentTimerRef.current) return;
        if (gameState.winnerId || gameState.activePlayerId !== opponentPlayerId) return;
        const guestFirst = gameState.firstPlayerId === opponentPlayerId;
        const turn = gameState.turnCount;
        const duration = turn >= (guestFirst ? 7 : 6) ? 90 : turn >= (guestFirst ? 5 : 4) ? 75 : 60;
        const GRACE_MS = 20_000;
        let timer: ReturnType<typeof setTimeout>;
        const arm = (ms: number) => {
            timer = setTimeout(() => {
                const now = gameStateRef.current;
                if (now.winnerId || now.turnCount !== turn || now.activePlayerId !== opponentPlayerId) return;
                const idle = Date.now() - guestActivityRef.current;
                if (idle < GRACE_MS) { arm(GRACE_MS - idle); return; }
                console.warn('[GameScreen] Guest turn overran the timer; ending it from the host', turn);
                sendBattleAction({ type: 'END_TURN', playerId: opponentPlayerId } as BattleAction, true);
            }, ms);
        };
        arm(duration * 1000 + GRACE_MS);
        return () => clearTimeout(timer);
    }, [isHost, gameMode, isSpectator, timerEnabled, timerStarted, gameState.winnerId, gameState.activePlayerId, gameState.turnCount, gameState.firstPlayerId, opponentPlayerId, sendBattleAction]);

    // 進化ドラッグ・進化ボタン共通の操作可否判定（未解決効果・演出・通信待ちの間は対象選択も開始しない）
    const canStartEvolveInteraction = (useSep: boolean, state = gameStateRef.current): boolean => {
        if (isSpectator || state.winnerId) return false;
        if (state.activePlayerId !== currentPlayerId) return false;
        if (state.pendingEffects && state.pendingEffects.length > 0) return false;
        if (isAwaitingEcho() || playingCardAnimRef.current || evolveAnimationRef.current || pendingEvolveRef.current || isEndingTurnRef.current) return false;
        const me = state.players[currentPlayerId];
        if (!me) return false;
        const first = currentPlayerId === state.firstPlayerId;
        return useSep ? canSuperEvolve(me, state.turnCount, first) : canEvolve(me, state.turnCount, first);
    };

    // 盤面のカードを選んで出る進化・超進化のボタン（PC とスマホで同じ。効果に対象が要れば対象選びに入る）
    const handleSelectedEvolveButton = (useSep: boolean) => {
        const cardId = selectedCard?.card?.instanceId;
        if (!cardId) return;
        if (inputRef.current!.mustReserve()) inputRef.current!.reserve({ kind: 'EVOLVE', cardId, useSep });
        else startEvolve(cardId, useSep);
    };
    const startEvolve = (selectedInstanceId: string, useSep: boolean) => {
        const liveState = gameStateRef.current;
        if (!canStartEvolveInteraction(useSep, liveState)) return;
        const livePlayer = liveState.players[currentPlayerId];
        const boardIndex = livePlayer.board.findIndex(c => c && (c as any).instanceId === selectedInstanceId);
        const visualIndex = livePlayer.board.slice(0, boardIndex + 1).filter(c => c).length - 1;
        if (boardIndex < 0) return;

        // Check if evolve effect needs target selection (same logic as drag & drop)
        const follower = livePlayer.board[boardIndex];
        if (!follower || follower.hasEvolved) return;

        const triggersToCheck = useSep ? ['SUPER_EVOLVE', 'EVOLVE'] : ['EVOLVE'];

        // Check which target type is needed
        const getTargetTypeFromTrigger = () => {
            const legacyType = follower.triggerAbilities?.EVOLVE?.targetType;
            if (legacyType) return legacyType;

            for (const trigger of follower.triggers || []) {
                if (triggersToCheck.includes(trigger.trigger)) {
                    for (const effect of trigger.effects) {
                        if (effect.targetType && SELECT_TARGET_TYPES.includes(effect.targetType)) {
                            return effect.targetType;
                        }
                    }
                }
            }
            return null;
        };

        const targetTypeNeeded = getTargetTypeFromTrigger();
        const needsTarget = !!targetTypeNeeded;
        const allowLeader = targetTypeNeeded === 'SELECT_ENEMY_OR_LEADER';
        const needsAllyTarget = targetTypeNeeded === 'SELECT_ALLY_FOLLOWER' || targetTypeNeeded === 'SELECT_OTHER_ALLY_FOLLOWER';
        const excludeSelf = targetTypeNeeded === 'SELECT_OTHER_ALLY_FOLLOWER';

        // Check valid targets based on target type
        const targetPlayerIdForValidation = needsAllyTarget ? currentPlayerId : opponentPlayerId;
        const targetBoardForValidation = liveState.players[targetPlayerIdForValidation].board;
        const hasValidTargets = allowLeader || targetBoardForValidation.some(c => {
            if (!c) return false;
            // For ally targets, exclude self if SELECT_OTHER_ALLY_FOLLOWER
            if (needsAllyTarget && excludeSelf && (c as any).instanceId === selectedInstanceId) return false;
            // For enemy targets, check STEALTH and AURA
            if (!needsAllyTarget) {
                if (c.passiveAbilities?.includes('STEALTH')) return false;
                if (c.passiveAbilities?.includes('AURA')) return false;
            }
            return true;
        });

        if (needsTarget && hasValidTargets) {
            // Enter targeting mode
            setTargetingState({
                type: 'EVOLVE',
                sourceIndex: boardIndex,
                sourceInstanceId: selectedInstanceId,
                sourceVisualIndex: visualIndex >= 0 ? visualIndex : boardIndex,
                useSep,
                allowedTargetPlayerId: targetPlayerIdForValidation,
                allowLeader,
                excludeInstanceId: excludeSelf ? selectedInstanceId : undefined,
                multi: multiSelectionFor(playerRef.current.board.find(c => c?.instanceId === selectedInstanceId), useSep ? 'SUPER_EVOLVE' : 'EVOLVE')
            });
            return;
        }

        // No target needed or no valid targets - proceed with evolution
        handleEvolveWithAnimation(visualIndex >= 0 ? visualIndex : boardIndex, useSep, undefined, selectedInstanceId);
    };

    // ===== 先行入力（予約）: 演出や効果の途中でした操作を列に入れ、動けるようになったら順に行う =====
    const flying = (): InFlight => {
        const waiting = isAwaitingEcho() || guestQueueRef.current.length > 0;
        const board = gameStateRef.current.players[currentPlayerId].board;
        return {
            evolving: evolveAnimationRef.current?.card.instanceId,
            played: [
                playingCardAnimRef.current?.own ? playingCardAnimRef.current.card.instanceId : undefined,
                awaitingEchoRef.current?.playInstanceId,
                ...guestQueueRef.current.map(entry => entry.action.type === 'PLAY_CARD' ? entry.action.payload.instanceId : undefined),
            ].filter((id): id is string => !!id),
            attacked: waiting ? board.flatMap(c => c && sentAttacksRef.current.get(c.instanceId) === (c.attacksMade || 0) ? [c.instanceId] : []) : [],
        };
    };
    const isBusy = () => (gameStateRef.current.pendingEffects?.length ?? 0) > 0 || isAwaitingEcho() || cardPlayLockRef.current
        || !!playingCardAnimRef.current || !!evolveAnimationRef.current || !!pendingEvolveRef.current;
    const mustReserve = (hand = false) => reservationsRef.current.length > 0 || isBusy() || (hand && animatingCardsRef.current.length > 0);
    const canReserve = () => {
        const state = gameStateRef.current;
        return !isSpectator && !state.winnerId && state.activePlayerId === currentPlayerId && !isEndingTurnRef.current
            && !targetingState && !playChoice && !evolveChoice;
    };
    const canReserveEvolve = (useSep: boolean) => {
        const state = gameStateRef.current, me = state.players[currentPlayerId], first = currentPlayerId === state.firstPlayerId;
        return canReserve() && !evolveAnimationRef.current && !pendingEvolveRef.current && !isAwaitingEcho()
            && (useSep ? canSuperEvolve(me, state.turnCount, first) : canEvolve(me, state.turnCount, first));
    };
    const reserve = (next: Reservation) => {
        const state = gameStateRef.current, me = state.players[currentPlayerId], queue = reservationsRef.current, now = flying();
        const onBoard = next.kind === 'ATTACK' || next.kind === 'EVOLVE' ? me.board.find(c => c?.instanceId === next.cardId) : undefined;
        const inHand = next.kind === 'PLAY' ? me.hand.find(c => c.instanceId === next.cardId) : undefined;
        const ok = canReserve() && (next.kind === 'END_TURN'
            || (next.kind === 'ATTACK' && !!onBoard && canReserveAttack(state, currentPlayerId, onBoard, next.targetId, queue, now))
            || (next.kind === 'EVOLVE' && !!onBoard && !onBoard.hasEvolved && canReserveEvolve(next.useSep))
            || (next.kind === 'PLAY' && !!inHand && canReservePlay(state, currentPlayerId, inHand, queue.filter(r => r.kind !== 'PLAY' || r.cardId !== next.cardId), now)));
        if (!ok) { playSE('cancel'); return; }
        setReservations(addReservation(queue, next, state, currentPlayerId, now));
        sfx('card_pick', 0.6);
    };
    const performAttack = (attackerId: string, targetId: string | null | undefined): boolean => {
        const state = gameStateRef.current;
        if (targetId === undefined) return false;
        const targetIsLeader = targetId === null;
        const attackerIndex = state.players[currentPlayerId].board.findIndex(c => c?.instanceId === attackerId);
        const targetIndex = targetIsLeader ? -1 : state.players[opponentPlayerId].board.findIndex(c => c?.instanceId === targetId);
        const attacker = state.players[currentPlayerId].board[attackerIndex];
        if (isSpectator || state.winnerId || state.activePlayerId !== currentPlayerId || !canFollowerAttackTarget(state, currentPlayerId, attacker, targetIsLeader, targetIndex)) return false;
        const defender = targetIsLeader ? null : state.players[opponentPlayerId].board[targetIndex];
        sentAttacksRef.current.set(attackerId, attacker!.attacksMade || 0);
        // instanceId を含めることで、オンライン対戦時のインデックスズレを防止
        dispatchAndSend({
            type: 'ATTACK',
            playerId: currentPlayerId,
            payload: { attackerIndex, targetIndex, targetIsLeader, attackerInstanceId: attackerId, targetInstanceId: targetId ?? undefined }
        });
        // 攻撃の演出（溜め → 突っ込み → 止め → 閃光）。画面の揺れは当たりの瞬間に、ダメージ量に応じて出る
        // 反撃する相手なら、反撃も同じ流れで短く出す
        presentAttack({
            attackerPid: currentPlayerId,
            attackerInstanceId: attackerId,
            attackerIndex,
            targetIsLeader,
            targetIndex,
            targetInstanceId: targetId ?? undefined,
            effectType: attackFxOf(attacker!),
            power: attacker!.currentAttack || 0,
            counterEffectType: defender && (defender.currentAttack || 0) > 0 ? attackFxOf(defender) : null,
        });
        return true;
    };
    /** 予約を 1 つ行う。できない時は何もせず false */
    const perform = (next: Reservation): boolean => {
        const state = gameStateRef.current;
        switch (next.kind) {
            case 'ATTACK': return performAttack(next.cardId, next.targetId);
            case 'EVOLVE': {
                const card = state.players[currentPlayerId].board.find(c => c?.instanceId === next.cardId);
                if (!card || card.hasEvolved || !canStartEvolveInteraction(next.useSep, state)) return false;
                startEvolve(next.cardId, next.useSep);
                return true;
            }
            case 'PLAY': {
                const index = playerRef.current.hand.findIndex(c => c.instanceId === next.cardId);
                if (index < 0 || !canStartHandPlay(state, playerRef.current.hand[index])) return false;
                handlePlayCard(index, next.x, next.y);
                setSelectedCard(null);
                return true;
            }
            case 'END_TURN': void handleEndTurn(); return true;
        }
    };
    const runReservations = () => {
        const [next, ...rest] = reservationsRef.current, clock = reserveClock.current, now = performance.now();
        if (!next) return;
        // 動ける状態が少し続いてから行う（前の操作の結果が画面に届く前に進めない）
        if (!canReserve() || isBusy() || (next.kind === 'PLAY' && animatingCardsRef.current.length > 0)) { clock.idle = clock.fail = 0; return; }
        clock.idle ||= now;
        if (now - clock.idle < 120 || now - clock.last < 380) return;
        if (perform(next)) {
            setReservations(rest);
            clock.last = now;
            clock.idle = clock.fail = 0;
            return;
        }
        // 先の動きで成り立たなくなった時は、残りもやめる（知らないうちに番が終わらないように）
        clock.fail ||= now;
        if (now - clock.fail > 600) { clock.fail = 0; clearReservations(); playSE('cancel'); }
    };
    inputRef.current = {
        mustReserve, canReserve, canReserveEvolve, flying, reserve, attack: performAttack, run: runReservations,
        drop: (drag, hover) => {
            const cardId = drag.sourceInstanceId;
            const tapped = Math.hypot(drag.startX - drag.currentX, drag.startY - drag.currentY) <= (drag.sourceType === 'HAND' ? 30 : layout.cardH * scale / 2);
            if (drag.sourceType === 'EVOLVE') {
                if (hover?.type === 'FOLLOWER' && hover.playerId === currentPlayerId && hover.instanceId) reserve({ kind: 'EVOLVE', cardId: hover.instanceId, useSep: !!drag.useSep });
            } else if (!cardId) {
                return;
            } else if (drag.sourceType === 'BOARD' && hover?.playerId === opponentPlayerId) {
                reserve({ kind: 'ATTACK', cardId, targetId: hover.type === 'LEADER' ? null : hover.instanceId ?? '' });
            } else if (tapped) {
                const left = dropReservations(reservationsRef.current, cardId);
                if (left.length < reservationsRef.current.length) { setReservations(left); sfx('card_return', 0.5); }
            } else if (drag.sourceType === 'HAND' && drag.currentY < window.innerHeight - 200 * scale) {
                reserve({ kind: 'PLAY', cardId, x: drag.startX, y: drag.startY });
            }
        },
    };
    const hasReservations = reservations.length > 0;
    useEffect(() => {
        if (!hasReservations) return;
        reserveClock.current.idle = reserveClock.current.fail = 0;
        const timer = setInterval(() => inputRef.current?.run(), 50);
        return () => clearInterval(timer);
    }, [hasReservations]);

    // ターン終了のボタン。予約している時にもう一度押すと取り消す
    const commitEndTurn = () => {
        setEndTurnAsk(null);
        if (!canReserve() && !targetingState) return;
        playSE('sisiodosi.mp3', 0.6);
        const rect = endTurnButtonRef.current?.getBoundingClientRect();
        if (rect) triggerEndTurnEffect(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (reservationsRef.current.length) reserve({ kind: 'END_TURN' });
        else void handleEndTurn();
    };
    const pressEndTurn = () => {
        const queue = reservationsRef.current;
        if (queue.some(r => r.kind === 'END_TURN')) {
            setReservations(queue.filter(r => r.kind !== 'END_TURN'));
            sfx('card_return', 0.5);
            return;
        }
        const left = leftToDo(gameStateRef.current, currentPlayerId, queue, flying());
        if (readConfirmEndTurn() && (left.attack || left.play)) setEndTurnAsk(left);
        else commitEndTurn();
    };

    // タイムアップ時のハンドラ（パーティクルエフェクト＋SE＋ターン終了）
    const handleTimerTimeUp = useCallback(() => {
        if (isSpectator) return; // 観戦者は操作しない
        clearReservations();
        setEndTurnAsk(null);
        void handleEndTurn();
        // SE再生
        playSE('sisiodosi.mp3', 0.6);

        // ボタンの位置を取得してエフェクト発火
        const button = endTurnButtonRef.current;
        if (button) {
            const rect = button.getBoundingClientRect();
            triggerEndTurnEffect(rect.left + rect.width / 2, rect.top + rect.height / 2);
        }

    }, [playSE, handleEndTurn]);

    const remainingEvolves = 2 - (player?.evolutionsUsed || 0);
    const isPlayerFirstPlayer = currentPlayerId === gameState.firstPlayerId;

    // CRITICAL FIX: Calculate player's own turn count (not total game turn count)
    // EP/SEP should unlock when the PLAYER's turn count reaches the threshold,
    // not when the game's total turn count reaches it.
    // This fixes the bug where second player's EP unlocks on opponent's 4th turn instead of their own 4th turn.
    const getPlayerTurnCount = (_playerId: string, isFirst: boolean): number => {
        // Total turnCount increments at the start of each player's turn
        // First player: turns 1, 3, 5, 7... -> player turn 1, 2, 3, 4...
        // Second player: turns 2, 4, 6, 8... -> player turn 1, 2, 3, 4...
        if (isFirst) {
            // First player's turn count = ceil(turnCount / 2)
            return Math.ceil(gameState.turnCount / 2);
        } else {
            // Second player's turn count = floor(turnCount / 2)
            return Math.floor(gameState.turnCount / 2);
        }
    };

    const playerOwnTurnCount = getPlayerTurnCount(currentPlayerId, isPlayerFirstPlayer);

    // Evolution unlocks:
    // First player: can evolve from their 3rd turn onward (game turn 5)
    // Second player: can evolve from their 2nd turn onward (game turn 4) -> but calculated as playerOwnTurnCount >= 2
    // However, the UI visual (EP glow) should show when it's THEIR turn and they've reached the threshold
    const playerEvolveThreshold = isPlayerFirstPlayer ? 3 : 2; // Player's own turn count when EP unlocks
    const playerSuperEvolveThreshold = isPlayerFirstPlayer ? 4 : 3; // Player's own turn count when SEP unlocks

    // EP/SEP unlocked: player's own turn count has reached threshold
    const isEvolveUnlocked = playerOwnTurnCount >= playerEvolveThreshold;
    const isSuperEvolveUnlocked = playerOwnTurnCount >= playerSuperEvolveThreshold;

    // Check if evolution is currently usable (on player's turn with remaining evolves and no busy animations/effects)
    // 演出・効果の間は予約になるので、押せるまま（進化の途中と、返事待ちで使えるか分からない間だけ止める）
    const evolveBusy = !!evolveAnimation || !!echoPending || isEndingTurn || reservations.some(r => r.kind === 'EVOLVE');
    const isEndTurnDisabled = isSpectator || gameState.activePlayerId !== currentPlayerId || isEndingTurn;
    const canEvolveUI = !evolveBusy && gameState.activePlayerId === currentPlayerId && !!player && canEvolve(player, gameState.turnCount, isPlayerFirstPlayer);
    // Use canSuperEvolve() directly to ensure UI state matches the actual check in handleEvolveMouseDown/handleSelectedEvolveButton
    const canSuperEvolveUI = !evolveBusy && gameState.activePlayerId === currentPlayerId && !!player && canSuperEvolve(player, gameState.turnCount, isPlayerFirstPlayer);

    // Opponent's evolve unlock status
    const isOpponentFirstPlayer = opponentPlayerId === gameState.firstPlayerId;
    const opponentOwnTurnCount = getPlayerTurnCount(opponentPlayerId, isOpponentFirstPlayer);
    const opponentEvolveThreshold = isOpponentFirstPlayer ? 3 : 2;
    const opponentSuperEvolveThreshold = isOpponentFirstPlayer ? 4 : 3;
    const isOpponentEvolveUnlocked = opponentOwnTurnCount >= opponentEvolveThreshold;
    const isOpponentSuperEvolveUnlocked = opponentOwnTurnCount >= opponentSuperEvolveThreshold;

    // Check if LEADER_DAMAGE_CAP (あじゃ effect) or leaderDamageShield is active
    const playerHasLeaderDamageCap = player?.board?.some(c => c?.passiveAbilities?.includes('LEADER_DAMAGE_CAP')) ?? false;
    const opponentHasLeaderDamageCap = opponent?.board?.some(c => c?.passiveAbilities?.includes('LEADER_DAMAGE_CAP')) ?? false;
    const playerHasLeaderShield = player?.leaderDamageShield ?? false;
    const opponentHasLeaderShield = opponent?.leaderDamageShield ?? false;
    // Combined condition for cyan effect (either LEADER_DAMAGE_CAP or leaderDamageShield)
    const playerHasCyanEffect = playerHasLeaderDamageCap || playerHasLeaderShield;
    const opponentHasCyanEffect = opponentHasLeaderDamageCap || opponentHasLeaderShield;
    // Check if hamuchan_storm leader effect is active (つぶまる人の姿 超進化時)
    const playerHasHamuchanStorm = player?.leaderEffects?.some(e => e.id === 'hamuchan_storm') ?? false;
    const opponentHasHamuchanStorm = opponent?.leaderEffects?.some(e => e.id === 'hamuchan_storm') ?? false;

    // Force scroll prevention - runs once on mount and sets up scroll listener
    useLayoutEffect(() => {
        // Initial scroll reset
        window.scrollTo(0, 0);
        if (boardRef.current) {
            boardRef.current.scrollTop = 0;
        }

        // Prevent any scroll events from moving the page
        const preventScroll = () => {
            window.scrollTo(0, 0);
        };

        // Listen for scroll events and immediately reset
        window.addEventListener('scroll', preventScroll, { passive: false });

        return () => {
            window.removeEventListener('scroll', preventScroll);
        };
    }, []); // Only run once on mount

    // JOIN/CASUAL_MATCH: Wait for game state sync from HOST
    // This must be AFTER all hooks to maintain consistent hook order
    const needsSync = (gameMode === 'JOIN' && !gameSynced) ||
                      (isCasualOrRanked && isJoinSide && !gameSynced);
    if (opponentOutdated) {
        return (
            <div style={{
                height: '100dvh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                color: 'white',
                gap: '1rem',
                textAlign: 'center',
                padding: '0 1rem'
            }}>
                <p>相手の版が古いため、対戦を始められません。<br />相手にページを更新してもらってください。</p>
                <button onClick={onLeave} style={{
                    marginTop: '1rem',
                    padding: '0.5rem 1rem',
                    background: 'transparent',
                    border: '1px solid #888',
                    color: '#888',
                    cursor: 'pointer',
                    borderRadius: '4px'
                }}>
                    タイトルに戻る
                </button>
            </div>
        );
    }
    if (introSyncFailed || needsSync) {
        return (
            <div style={{
                height: '100dvh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                color: 'white',
                gap: '1rem'
            }}>
                {!introSyncFailed && <div style={{
                    width: '50px',
                    height: '50px',
                    border: '4px solid rgba(233, 69, 96, 0.3)',
                    borderTop: '4px solid #e94560',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite'
                }} />}
                <p>{introSyncFailed ? '対戦を開始できませんでした。' : 'ゲーム状態を同期中…'}</p>
                <button onClick={onLeave} style={{
                    marginTop: '1rem',
                    padding: '0.5rem 1rem',
                    background: 'transparent',
                    border: '1px solid #888',
                    color: '#888',
                    cursor: 'pointer',
                    borderRadius: '4px'
                }}>
                    {introSyncFailed ? 'タイトルに戻る' : 'キャンセル'}
                </button>
                <style>{`
                    @keyframes spin {
                        0% { transform: rotate(0deg); }
                        100% { transform: rotate(360deg); }
                    }
                `}</style>
            </div>
        );
    }

    // Online modes: Wait for intro sync (both sides ready)
    // Show "マッチング完了！" while waiting for BattleIntro to start
    if (isOnlineMode && waitingForIntroSync && gameSynced) {
        return (
            <div style={{
                height: '100dvh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                color: 'white',
                gap: '1rem'
            }}>
                <div style={{
                    fontSize: '2rem',
                    fontWeight: 'bold',
                    color: '#4ade80',
                    textShadow: '0 0 10px rgba(74, 222, 128, 0.5)',
                    marginBottom: '0.5rem'
                }}>
                    マッチング完了！
                </div>
                <div style={{
                    width: '50px',
                    height: '50px',
                    border: '4px solid rgba(74, 222, 128, 0.3)',
                    borderTop: '4px solid #4ade80',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite'
                }} />
                <p style={{ color: '#a0aec0' }}>対戦を開始しています...</p>
                <button type="button" onClick={onLeave}>タイトルに戻る</button>
                <style>{`
                    @keyframes spin {
                        0% { transform: rotate(0deg); }
                        100% { transform: rotate(360deg); }
                    }
                `}</style>
            </div>
        );
    }

    // Scale-adjusted base dimensions for 4K support
    // Now uses independent X/Y scaling to fill entire viewport without black bars
    // At base resolution (1920x1080), scaleX = scaleY = 1
    // At 4K (3840x2160), scaleX = scaleY = 2

    return (
        <div className="game-screen-wrapper"
            style={{
                width: '100vw',
                height: '100dvh',
                overflow: 'hidden',
                background: '#000',
                position: 'relative'
            }}
        >
            {syncNotice && <div role="status" style={{
                position: 'fixed', top: '0.75rem', left: '50%', transform: 'translateX(-50%)',
                zIndex: 10000, padding: '0.35rem 0.75rem', background: '#24243b', color: '#fff',
                borderRadius: '0.3rem', pointerEvents: 'none'
            }}>同期し直しました</div>}
            {playChoice && choiceCard && gameState.activePlayerId === currentPlayerId && !gameState.winnerId && (
                <PlayChoice card={choiceCard} occupied={player.board.filter(Boolean).length}
                    cancel={() => { clearReservations(); setPlayChoice(null); }}
                    choose={choice => {
                        setPlayChoice(null);
                        const index = playerRef.current.hand.findIndex(card => card.instanceId === playChoice.id);
                        if (index >= 0 && playerRef.current.pp >= choiceCard.cost)
                            handlePlayCard(index, playChoice.x, playChoice.y, choice);
                    }} />
            )}
            {evolveChoice && evolveChoiceCard && gameState.activePlayerId === currentPlayerId && !gameState.winnerId && (
                <PlayChoice card={evolveChoiceCard} choices={evolveChoiceCard.superEvolveChoices} occupied={player.board.filter(Boolean).length}
                    cancel={() => { clearReservations(); setEvolveChoice(null); }}
                    choose={choice => {
                        setEvolveChoice(null);
                        const { instanceId, targetId, targetIds } = evolveChoice;
                        const visual = visualPlayerBoardRef.current.findIndex((c: any) => c?.instanceId === instanceId);
                        handleEvolveWithAnimation(visual, true, targetId, instanceId, targetIds, choice);
                    }} />
            )}
            {/* Battle Intro Animation */}
            {showBattleIntro && (
                <BattleIntro
                    myPlayer={player}
                    opponentPlayer={opponent}
                    isFirstPlayer={isFirstPlayer}
                    onComplete={handleBattleIntroComplete}
                    scale={scale}
                    onSe={playSE}
                    onFadeInBoard={() => setBoardFadeIn(true)}
                    isMobile={isMobile}
                    isRankedMatch={gameMode === 'RANKED_MATCH'}
                    myRank={myRank}
                    opponentRank={opponentRank}
                    myLook={playerLook}
                    opponentLook={rivalLook}
                />
            )}

            {/* 決闘 開始！ 表示 */}
            {showDuelStart && (
                <div className="duel-start" style={{ left: layout.side * scale }}>
                    <strong>決闘開始</strong>
                </div>
            )}

            <div className="game-screen"
                style={{
                    width: '100%',
                    height: '100%',
                    // Transform for outro shake effect
                    transform: outroShakeIntensity > 0 ? `translate(${outroShakeOffset.x}px, ${outroShakeOffset.y}px)` : 'none',
                    display: 'flex',
                    overflow: 'hidden',
                    background: matFile
                        ? `linear-gradient(90deg, #000 ${layout.side * scale / 2}px, transparent ${layout.side * scale}px), radial-gradient(ellipse at 60% 50%, rgba(8,10,20,.42), rgba(4,5,12,.62)), #000 url(${getAssetUrl(matFile)}) ${layout.side * scale / 2}px 50% / cover no-repeat`
                        : 'radial-gradient(circle at center, #1a202c 0%, #000 100%)',
                    fontFamily: "'Helvetica Neue', sans-serif",
                    userSelect: 'none',
                    color: '#fff',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    opacity: (showBattleIntro && !boardFadeIn) ? 0 : 1,
                    transition: 'opacity 0.5s ease-in'
                }}
                // REMOVED local onMouseMove/Up listeners to avoid conflict/lag
                onClick={handleBackgroundClick} // Close hand on bg click
                onClickCapture={handleButtonSe}
            >
                <style>{`
                    html, body {
                        margin: 0; padding: 0; height: 100%; background: #000;
                        overflow: hidden !important;
                        position: fixed !important;
                        width: 100% !important;
                        top: 0 !important;
                        left: 0 !important;
                    }
                    * { box-sizing: border-box; }
                    @keyframes cardDie {
                        0% { transform: scale(1); filter: brightness(1) drop-shadow(0 0 0 white); opacity: 1; }
                        40% { transform: scale(1.15); filter: brightness(3) drop-shadow(0 0 20px white); opacity: 0.9; }
                        100% { transform: scale(0.4) rotate(8deg); filter: brightness(5) drop-shadow(0 0 40px white); opacity: 0; }
                    }
                    .card-dying { animation: cardDie 0.7s forwards; }
                    /* Necromance effect animations */
                    @keyframes necromanceFloat {
                        0% { transform: translateX(-50%) translateY(0) scale(1); opacity: 1; }
                        50% { transform: translateX(-50%) translateY(-20px) scale(1.2); opacity: 1; }
                        100% { transform: translateX(-50%) translateY(-40px) scale(0.8); opacity: 0; }
                    }
                    @keyframes necromanceFloatOpponent {
                        0% { transform: translateX(-50%) translateY(0) scale(1); opacity: 1; }
                        50% { transform: translateX(-50%) translateY(15px) scale(1.2); opacity: 1; }
                        100% { transform: translateX(-50%) translateY(30px) scale(0.8); opacity: 0; }
                    }
                    @keyframes necroPulse {
                        0%, 100% { box-shadow: 0 0 10px #d946ef, 0 0 20px #a855f7, inset 0 0 15px rgba(217, 70, 239, 0.3); }
                        50% { box-shadow: 0 0 25px #d946ef, 0 0 40px #a855f7, 0 0 60px #7c3aed, inset 0 0 25px rgba(217, 70, 239, 0.5); }
                    }
                    @keyframes leaderDamageCapPulse {
                        0%, 100% {
                            box-shadow: 0 0 20px rgba(103, 232, 249, 0.4), 0 0 40px rgba(103, 232, 249, 0.2);
                            border-color: #67e8f9;
                        }
                        50% {
                            box-shadow: 0 0 35px rgba(103, 232, 249, 0.7), 0 0 55px rgba(103, 232, 249, 0.4);
                            border-color: #a5f3fc;
                        }
                    }
                    @keyframes leaderDamageCapOverlay {
                        0%, 100% { opacity: 0.15; }
                        50% { opacity: 0.45; }
                    }
                    @keyframes leaderHamuchanStormPulse {
                        0%, 100% {
                            box-shadow: 0 0 20px rgba(72, 187, 120, 0.4), 0 0 40px rgba(72, 187, 120, 0.2);
                            border-color: #48bb78;
                        }
                        50% {
                            box-shadow: 0 0 35px rgba(72, 187, 120, 0.7), 0 0 55px rgba(72, 187, 120, 0.4);
                            border-color: #68d391;
                        }
                    }
                    @keyframes leaderHamuchanStormOverlay {
                        0%, 100% { opacity: 0.15; }
                        50% { opacity: 0.4; }
                    }
                    /* EP/SEP pulse animations for usable state - box-shadow only, no transform override */
                    @keyframes epPulse {
                        0%, 100% {
                            box-shadow: 0 0 12px #ffd700, 0 0 25px rgba(255,215,0,0.6);
                        }
                        50% {
                            box-shadow: 0 0 20px #ffd700, 0 0 40px rgba(255,215,0,0.8), 0 0 55px rgba(255,180,0,0.5);
                        }
                    }
                    @keyframes sepPulse {
                        0%, 100% {
                            box-shadow: 0 0 12px #b794f4, 0 0 25px rgba(159,122,234,0.6);
                        }
                        50% {
                            box-shadow: 0 0 20px #b794f4, 0 0 40px rgba(159,122,234,0.8), 0 0 55px rgba(180,0,255,0.5);
                        }
                    }
                `}</style>

                {/* <BattleLog logs={gameState.logs || []} /> */}

                {/* Target Selection Overlay Message */}
                {targetingState && (
                    <div style={{
                        position: 'absolute', top: '15%', left: '50%', transform: 'translate(-50%, -50%)',
                        background: 'rgba(0, 0, 0, 0.7)', color: '#fff', padding: '10px 20px', borderRadius: 20,
                        pointerEvents: (targetingState.multi || targetingState.steps) ? 'auto' : 'none', zIndex: 1000, fontWeight: 'bold',
                        border: targetingState.allowedTargetPlayerId === currentPlayerId ? '2px solid #48bb78' : '2px solid #f56565',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6
                    }} onClick={e => e.stopPropagation()}>
                        {targetingState.steps ? (() => {
                            const picked = targetingState.pickedIds ?? [];
                            const cur = targetingState.steps[picked.length];
                            const stepText = cur?.type === 'DESTROY' && (cur.targetType === 'SELECT_ALLY_FOLLOWER' || cur.targetType === 'SELECT_OTHER_ALLY_FOLLOWER')
                                ? `破壊する味方のフォロワーを選択してください (${picked.length + 1}/${targetingState.steps.length})`
                                : cur?.type === 'DESTROY' && cur.targetType === 'SELECT_FOLLOWER'
                                ? `破壊する相手のフォロワーを選択してください (${picked.length + 1}/${targetingState.steps.length})`
                                : targetingState.allowedTargetPlayerId === currentPlayerId
                                ? `味方のフォロワーを選択してください (${picked.length + 1}/${targetingState.steps.length})`
                                : `相手のフォロワーを選択してください (${picked.length + 1}/${targetingState.steps.length})`;
                            return (
                                <>
                                    <div>{stepText}</div>
                                    <button style={{ padding: '4px 14px', borderRadius: 12, border: 'none', fontWeight: 'bold', cursor: 'pointer', background: '#718096', color: '#fff' }} onClick={() => handleBackgroundClick()}>やめる</button>
                                </>
                            );
                        })() : targetingState.allowedTargetPlayerId === currentPlayerId
                            ? '味方のフォロワーを選択してください'
                            : targetingState.allowLeader
                            ? '相手のフォロワーかリーダーを選択してください'
                            : '相手のフォロワーを選択してください'}
                        {/* 複数選ぶ効果: 選んだ数/上限・決定・選ばない・やめる（見た目の仕上げは後で） */}
                        {targetingState.multi && (() => {
                            const multi = targetingState.multi;
                            const commit = (ids: string[]) => handleTargetClick('FOLLOWER', -1, targetingState.allowedTargetPlayerId ?? opponentPlayerId, undefined, ids);
                            const buttonStyle: React.CSSProperties = { padding: '4px 14px', borderRadius: 12, border: 'none', fontWeight: 'bold', cursor: 'pointer' };
                            return (
                                <>
                                    <div style={{ fontSize: '0.9em' }}>{selectionLabel(multi)}</div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        {canConfirmSelection(multi) && <button style={{ ...buttonStyle, background: '#f6e05e' }} onClick={() => commit(multi.picked)}>決定</button>}
                                        {canSkipSelection(multi) && multi.picked.length === 0 && <button style={{ ...buttonStyle, background: '#cbd5e0' }} onClick={() => commit([])}>選ばない</button>}
                                        <button style={{ ...buttonStyle, background: '#718096', color: '#fff' }} onClick={() => handleBackgroundClick()}>やめる</button>
                                    </div>
                                </>
                            );
                        })()}
                    </div>
                )}

                {endTurnAsk && <EndTurnConfirm {...endTurnAsk} onEnd={commitEndTurn} onClose={() => setEndTurnAsk(null)} />}

                {/* --- Help Modal --- */}
                {showHelp && <BattleHelp onClose={() => setShowHelp(false)} />}

                {/* --- Menu --- */}
                {showMenu && (
                    <BattleMenu
                        audioSettings={audioSettings}
                        onAudioSettingsChange={changes => setAudioSettings((prev: any) => ({ ...prev, ...changes }))}
                        me={{ cls: player.class, name: player.name, hp: player.hp }}
                        foe={{ cls: opponent.class, name: opponent.name, hp: opponent.hp }}
                        turn={gameState.turnCount}
                        onHelp={() => setShowHelp(true)}
                        onSurrender={handleSurrender}
                        onClose={() => setShowMenu(false)}
                    />
                )}

                {/* --- Left Sidebar: Card Info & Menu (Responsive width) --- */}
                <div className={shake ? shake.cls : ''} style={{ width: layout.side * scale, borderRight: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.3)', padding: isMobile ? `${10 * scale}px ${12 * scale}px` : `${20 * scale}px ${20 * scale}px ${20 * scale}px`, display: 'flex', flexDirection: 'column', zIndex: 20, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                    {/* 観戦: メニューの所を空けて観戦の帯（spectate.bar）を前に重ねる。カード情報は手札を選んだ時だけ */}
                    {isSpectator ? <div style={{ height: 240 * scale, flexShrink: 0 }} /> : <>
                    {/* Menu Button */}
                    <div style={{ marginBottom: (isMobile ? 6 : 12) * scale, ...(waitingChip ? { display: 'flex', alignItems: 'center', gap: 10 * scale } : {}) }}>
                        <button onClick={() => setShowMenu(true)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: isMobile ? 3 : 5 }}>
                            <div style={{ width: (isMobile ? 22 : 30) * scale, height: (isMobile ? 2 : 3) * scale, background: '#cbd5e0', marginBottom: (isMobile ? 4 : 6) * scale }}></div>
                            <div style={{ width: (isMobile ? 22 : 30) * scale, height: (isMobile ? 2 : 3) * scale, background: '#cbd5e0', marginBottom: (isMobile ? 4 : 6) * scale }}></div>
                            <div style={{ width: (isMobile ? 22 : 30) * scale, height: (isMobile ? 2 : 3) * scale, background: '#cbd5e0' }}></div>
                        </button>
                        {waitingChip}
                        {spectatorCount > 0 && (
                            <span style={{ marginLeft: 10 * scale, color: '#eecb79', fontSize: `${0.85 * scale}rem` }}>
                                観戦 {spectatorCount}
                            </span>
                        )}
                        {/* ゲスト: 部屋の設定で観戦者に手札が見えている事を知らせる */}
                        {gameMode === 'JOIN' && spectatorCount > 0 && roomAdapter?.spectatorHandsVisible && (
                            <span style={{ display: 'block', marginTop: 4 * scale, color: '#f0b8c4', fontSize: `${0.7 * scale}rem` }}>
                                観戦者に手札を公開中
                            </span>
                        )}
                    </div>
                    </>}

                    {(!isSpectator || selectedCard) && <>
                    <h3 style={{ color: '#a0aec0', borderBottom: '1px solid #4a5568', paddingBottom: (isMobile ? 4 : 8) * scale, marginTop: 0, marginBottom: 0, flexShrink: 0, fontSize: isMobile ? `${0.85 * scale}rem` : undefined }}>カード情報</h3>
                    {selectedCard ? (
                        <div style={{ marginTop: (isMobile ? 4 : 10) * scale, display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', minHeight: 0 }}>
                            {/* Scrollable content area */}
                            <div style={{ flex: 1, overflow: 'auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                                {/* Main Card Info */}
                                <div style={{ flexShrink: 0 }}>
                                    {/* Art Only */}
                                    <div style={{
                                        width: '100%', aspectRatio: '1/1', marginBottom: (isMobile ? 6 : 12) * scale,
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        ...(isMobile ? { maxHeight: '28vh' } : {})
                                    }}>
                                        <Card card={selectedCard.card} style={{ width: '100%', height: '100%', ...(isMobile ? { maxHeight: '28vh' } : {}) }} variant="art-only" />
                                    </div>

                                    {/* Name - dynamic font size based on length */}
                                    <div style={{
                                        fontSize: isMobile
                                            ? `${(selectedCard.card.name.length > 12 ? 0.9 : selectedCard.card.name.length > 8 ? 1.0 : 1.1) * scale}rem`
                                            : `${selectedCard.card.name.length > 12 ? 1.1 : selectedCard.card.name.length > 8 ? 1.2 : 1.4}rem`,
                                        fontWeight: 'bold',
                                        marginBottom: (isMobile ? 4 : 6) * scale,
                                        textAlign: 'center'
                                    }}>
                                        {selectedCard.card.name}
                                    </div>

                                    {/* タグ（ナックラー等。場で付いたタグも含む） */}
                                    {(selectedCard.card.tags?.length ?? 0) > 0 && (
                                        <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 4 * scale, marginBottom: (isMobile ? 4 : 6) * scale }}>
                                            {(selectedCard.card.tags as string[]).map((tag: string) => (
                                                <span key={tag} style={{
                                                    fontSize: `${0.72 * scale}rem`, fontWeight: 700, color: '#ffd9a0', letterSpacing: '.04em',
                                                    padding: `${1 * scale}px ${8 * scale}px`, borderRadius: 999,
                                                    background: 'linear-gradient(180deg, rgba(160,60,30,.55), rgba(90,25,15,.55))',
                                                    border: '1px solid rgba(255,180,110,.75)', boxShadow: '0 0 6px rgba(255,140,60,.35)'
                                                }}>{tagLabel(tag)}</span>
                                            ))}
                                        </div>
                                    )}

                                    {/* Stats Row: Cost + Attack/Health */}
                                    {(() => {
                                        const sc = selectedCard.card as any;
                                        const curAtk = 'currentAttack' in sc ? sc.currentAttack : sc.attack;
                                        const curHp = 'currentHealth' in sc ? sc.currentHealth : sc.health;
                                        const maxHp = 'maxHealth' in sc ? sc.maxHealth : sc.health;
                                        const bAtk = 'baseAttack' in sc ? sc.baseAttack : undefined;
                                        const bHp = 'baseHealth' in sc ? sc.baseHealth : undefined;
                                        const atkState = bAtk !== undefined && curAtk > bAtk ? 'buff' : 'normal';
                                        const defState = bHp !== undefined && (curHp > bHp || maxHp > bHp) ? 'buff' : curHp < maxHp ? 'hurt' : 'normal';
                                        const infoCostShort = selectedCard.owner === 'PLAYER' && selectedCard.source === 'HAND' && gameState.activePlayerId === currentPlayerId && selectedCard.card.cost > player.pp;
                                        const statSize = 36 * scale;
                                        return (
                                            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: (isMobile ? 10 : 14) * scale, marginBottom: (isMobile ? 6 : 10) * scale }}>
                                                <CostBadge value={selectedCard.card.cost} size={30 * scale} isShort={infoCostShort} />
                                                {selectedCard.card.type === 'FOLLOWER' && (
                                                    <StatBadge
                                                        kind="atk"
                                                        value={curAtk}
                                                        size={statSize}
                                                        state={atkState}
                                                        style={{ transform: `translateY(${statNumDy(statSize, statSize)}px)` }}
                                                    />
                                                )}
                                                {selectedCard.card.type === 'FOLLOWER' && (
                                                    <StatBadge
                                                        kind="def"
                                                        value={curHp}
                                                        size={statSize}
                                                        state={defState}
                                                    />
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {/* Description - dynamic font size based on length */}
                                    <div style={{
                                        fontSize: `${((selectedCard.card.description?.length || 0) > 150 ? 0.7 : (selectedCard.card.description?.length || 0) > 100 ? 0.8 : 0.9) * scale}rem`,
                                        color: '#cbd5e0',
                                        lineHeight: '1.4',
                                        whiteSpace: 'pre-wrap',
                                        borderTop: '1px solid #4a5568',
                                        paddingTop: 4 * scale
                                    }}>
                                        {renderEffectText(selectedCard.card.description || '', renderDescriptionWithCardLinks)}
                                        <KeywordNotes description={selectedCard.card.description} />
                                    </div>
                                </div>

                                {/* Flavor Text */}
                                {selectedCard.card.flavorText && (
                                    <div style={{
                                        marginTop: 'auto',
                                        paddingTop: 8 * scale,
                                        paddingBottom: 4 * scale,
                                        flexShrink: 0
                                    }}>
                                        <div style={{
                                            fontSize: `${((selectedCard.card.flavorText?.length || 0) > 100 ? 0.6 : 0.7) * scale}rem`,
                                            color: 'rgba(160, 174, 192, 0.6)',
                                            lineHeight: '1.3',
                                            fontStyle: 'italic',
                                            whiteSpace: 'pre-wrap',
                                            textAlign: 'right',
                                        }}>
                                            {selectedCard.card.flavorText}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div style={{ marginTop: 10 * scale, color: '#718096', fontStyle: 'italic', flex: 1, fontSize: `${0.7 * scale}rem` }}>カードを選択して詳細を表示</div>
                    )}
                    </>}
                </div>

                {/* --- Right Main Area (80%) --- */}
                <div ref={boardRef} className={shake ? shake.cls : ''} style={{ flex: 1, height: '100%', position: 'relative', background: 'rgba(0,0,0,0.1)', overflow: 'hidden' }}>

                    {/* ========================================== */}
                    {/* OPPONENT LEADER - Fixed at top center */}
                    {/* Size: 240px, UI mirrored from player (EP/SEP at bottom, HP left of EP) */}
                    {/* ========================================== */}
                    <div ref={opponentLeaderRef}
                        onMouseEnter={() => setHoveredTarget({ type: 'LEADER', playerId: opponentPlayerId })}
                        onMouseLeave={() => setHoveredTarget(null)}
                        onClick={(e) => { e.stopPropagation(); if (targetingState) handleTargetClick('LEADER', -1, opponentPlayerId); }}
                        style={{
                            position: 'absolute', top: -layout.leaderOut * scale, left: '50%', transform: 'translateX(-50%)', // Adjusted translateY
                            width: layout.oppLeader * scale, height: layout.oppLeader * scale, borderRadius: '50%',
                            // カード（zIndex: 10）より奥に描いて、枠・体力飾り・はみ出しがカードの上に被らないようにする
                            zIndex: 8,
                            cursor: (targetingState && targetingState.allowLeader && targetingState.allowedTargetPlayerId === opponentPlayerId) ? 'crosshair' : 'default',
                        }}>
                        {/* リーダー画像部分（終了演出のフィルター対象） */}
                        {(() => {
                            const oppOutroStyle: React.CSSProperties | undefined = gameState.winnerId === currentPlayerId && (outroPhase || outroCompleted) ? {
                                filter: outroPhase === 'white-fade' ? 'brightness(2) saturate(0.3)'
                                    : (outroPhase === 'explode' || outroPhase === 'result-text' || outroPhase === 'fade-out' || outroCompleted) ? 'brightness(3) saturate(0) blur(10px)'
                                    : 'none',
                                opacity: (outroPhase === 'explode' || outroPhase === 'result-text' || outroPhase === 'fade-out' || outroCompleted) ? 0 : 1,
                            } : undefined;
                            const oppTargetable = !!(targetingState && targetingState.allowLeader && targetingState.allowedTargetPlayerId === opponentPlayerId);
                            const oppHovered = hoveredTarget?.type === 'LEADER' && hoveredTarget.playerId === opponentPlayerId && !targetingState;
                            const oppAuraColor = opponentHasLeaderDamageCap ? 'cyan' : opponentHasHamuchanStorm ? 'green' : null;
                            return (
                                <>
                                    <div data-fx-face="" style={{
                                        position: 'absolute',
                                        inset: 0,
                                        borderRadius: '50%',
                                        background: opponent.class === 'AJA'
                                            ? `url(${getLeaderImg(opponent.class)}) center top/cover`
                                            : `url(${getLeaderImg(opponent.class)}) center/cover`,
                                        border: 'none',
                                        boxShadow: oppTargetable
                                            ? '0 0 24px rgba(245, 101, 101, 0.85)'
                                            : opponentHasLeaderDamageCap
                                            ? '0 0 20px rgba(103, 232, 249, 0.4), 0 0 40px rgba(103, 232, 249, 0.2)'
                                            : opponentHasHamuchanStorm
                                            ? '0 0 20px rgba(72, 187, 120, 0.4), 0 0 40px rgba(72, 187, 120, 0.2)'
                                            : '0 0 20px rgba(229, 62, 62, 0.45)',
                                        transition: 'box-shadow 0.3s, filter 0.5s, opacity 0.5s',
                                        animation: opponentHasCyanEffect ? 'leaderDamageCapPulse 2s ease-in-out infinite'
                                            : opponentHasHamuchanStorm ? 'leaderHamuchanStormPulse 2s ease-in-out infinite' : 'none',
                                        ...oppOutroStyle,
                                    }}>
                                        <LeaderIdleVideo cls={opponent.class} offset />
                                        {/* Cyan overlay for LEADER_DAMAGE_CAP or leaderDamageShield effect */}
                                        {opponentHasCyanEffect && (
                                            <div style={{
                                                position: 'absolute',
                                                inset: 0,
                                                borderRadius: '50%',
                                                background: 'radial-gradient(circle, rgba(103, 232, 249, 0.5) 0%, rgba(103, 232, 249, 0.2) 70%, rgba(103, 232, 249, 0.1) 100%)',
                                                pointerEvents: 'none',
                                                animation: 'leaderDamageCapOverlay 2s ease-in-out infinite',
                                                zIndex: 1
                                            }} />
                                        )}
                                        {/* Green overlay for hamuchan_storm leader effect */}
                                        {opponentHasHamuchanStorm && (
                                            <div style={{
                                                position: 'absolute',
                                                inset: 0,
                                                borderRadius: '50%',
                                                background: 'radial-gradient(circle, rgba(72, 187, 120, 0.4) 0%, rgba(72, 187, 120, 0.15) 70%, rgba(72, 187, 120, 0.05) 100%)',
                                                pointerEvents: 'none',
                                                animation: 'leaderHamuchanStormOverlay 2s ease-in-out infinite',
                                                zIndex: 1
                                            }} />
                                        )}
                                    </div>
                                    <LeaderFrame
                                        leaderSizePx={layout.oppLeader * scale}
                                        frameId={resolvedOpponentFrame}
                                        isEnemy
                                        isTargetable={oppTargetable}
                                        isHovered={oppHovered}
                                        auraColor={oppAuraColor}
                                        outroStyle={oppOutroStyle}
                                    />
                                </>
                            );
                        })()}
                        {/* Opponent HP - 王冠と月桂樹の紅玉（カードから8px離す） */}
                        <LeaderHpBadge
                            value={shownLeaderHp(opponentPlayerId)}
                            size={83 * scale}
                            style={{
                                position: 'absolute',
                                bottom: (layout.compact ? 3 : -7) * scale,
                                left: '50%',
                                transform: `translateX(-50%) translateX(${-140 * oppLeaderScale}px)`,
                                zIndex: 10,
                                opacity: leaderUiFadeIn ? 1 : 0,
                                transition: 'opacity 0.3s ease-in',
                            }}
                        />
                        {/* リーダーに付いている効果の紋章: 体力の反対側 */}
                        <LeaderStatus owner={opponent} popup="below" scale={scale}
                            style={{ bottom: 12 * scale, left: '50%', marginLeft: 115 * oppLeaderScale, opacity: leaderUiFadeIn ? 1 : 0 }} />

                        {/* Opponent EP - Circular Frame */}
                        <div style={{
                            position: 'absolute', bottom: 10 * scale, left: '50%', transform: `translateX(-50%) translateX(${-80 * oppLeaderScale}px)`,
                            width: 45 * scale, height: 45 * scale, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.2)',
                            background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10,
                            opacity: leaderUiFadeIn ? (isOpponentEvolveUnlocked ? 1 : 0.5) : 0,
                            filter: isOpponentEvolveUnlocked ? 'none' : 'grayscale(0.8)',
                            transition: 'opacity 0.3s ease-in'
                        }}>
                            <div style={{ display: 'flex', gap: 3 * scale }}>
                                {Array(2).fill(0).map((_, i) => {
                                    const hasEP = i < (2 - opponent.evolutionsUsed);
                                    return <div key={i} style={{
                                        width: 12 * scale, height: 12 * scale, borderRadius: '50%',
                                        background: hasEP ? '#ecc94b' : '#2d3748',
                                        boxShadow: hasEP && isOpponentEvolveUnlocked ? '0 0 8px #ecc94b, 0 0 15px #ecc94b' : 'none',
                                        border: '2px solid rgba(0,0,0,0.5)'
                                    }} />;
                                })}
                            </div>
                        </div>

                        {/* Opponent SEP - Circular Frame */}
                        <div style={{
                            position: 'absolute', bottom: 10 * scale, left: '50%', transform: `translateX(-50%) translateX(${80 * oppLeaderScale}px)`,
                            width: 45 * scale, height: 45 * scale, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.2)',
                            background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10,
                            opacity: leaderUiFadeIn ? (isOpponentSuperEvolveUnlocked ? 1 : 0.5) : 0,
                            filter: isOpponentSuperEvolveUnlocked ? 'none' : 'grayscale(0.8)',
                            transition: 'opacity 0.3s ease-in'
                        }}>
                            <div style={{ display: 'flex', gap: 3 * scale }}>
                                {Array(2).fill(0).map((_, i) => {
                                    const hasSEP = i < opponent.sep;
                                    return <div key={i} style={{
                                        width: 12 * scale, height: 12 * scale, borderRadius: '50%',
                                        background: hasSEP ? '#9f7aea' : '#2d3748',
                                        boxShadow: hasSEP && isOpponentSuperEvolveUnlocked ? '0 0 8px #9f7aea, 0 0 15px #9f7aea' : 'none',
                                        border: '2px solid rgba(0,0,0,0.5)'
                                    }} />;
                                })}
                            </div>
                        </div>

                        {/* Attack Target Marker for Leader - Cyan glow */}
                        <div style={{
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)',
                            width: layout.oppLeader * scale * 0.75,
                            height: layout.oppLeader * scale * 0.75,
                            pointerEvents: 'none',
                            zIndex: 20,
                            opacity: (hoveredTarget?.type === 'LEADER' && hoveredTarget.playerId === opponentPlayerId && dragState) ? 1 : 0,
                            transition: 'opacity 0.1s ease-out'
                        }}>
                            <svg width="100%" height="100%" viewBox="0 0 100 100">
                                <defs>
                                    <filter id="leaderCyanMarkerGlow" x="-50%" y="-50%" width="200%" height="200%">
                                        <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
                                        <feMerge>
                                            <feMergeNode in="blur" />
                                            <feMergeNode in="blur" />
                                            <feMergeNode in="SourceGraphic" />
                                        </feMerge>
                                    </filter>
                                </defs>
                                {/* Rotating group for circle and arrows */}
                                <g style={{
                                    transformOrigin: '50% 50%',
                                    animation: 'leaderMarkerSpin 2s linear infinite'
                                }}>
                                    <circle cx="50" cy="50" r="45"
                                        fill="none"
                                        stroke="rgba(100, 200, 255, 0.9)"
                                        strokeWidth="3"
                                        strokeDasharray="15 8"
                                        filter="url(#leaderCyanMarkerGlow)"
                                    />
                                    {/* Corner Arrows with glow - slightly larger */}
                                    <polygon points="50,5 44,18 56,18"
                                        fill="rgba(150, 220, 255, 1)"
                                        filter="url(#leaderCyanMarkerGlow)" />
                                    <polygon points="95,50 82,44 82,56"
                                        fill="rgba(150, 220, 255, 1)"
                                        filter="url(#leaderCyanMarkerGlow)" />
                                    <polygon points="50,95 56,82 44,82"
                                        fill="rgba(150, 220, 255, 1)"
                                        filter="url(#leaderCyanMarkerGlow)" />
                                    <polygon points="5,50 18,56 18,44"
                                        fill="rgba(150, 220, 255, 1)"
                                        filter="url(#leaderCyanMarkerGlow)" />
                                </g>
                            </svg>
                            <style>{`
                                @keyframes leaderMarkerSpin {
                                    0% { transform: rotate(0deg); }
                                    100% { transform: rotate(360deg); }
                                }
                            `}</style>
                        </div>
                    </div>

                    {/* Opponent Deck - Top Left (with sleeve image) */}
                    <div style={{ position: 'absolute', top: 20 * scale, left: 20 * scale, width: 60 * scale, height: 85 * scale, zIndex: 50 }}>
                        {[...Array(Math.min(5, Math.ceil(opponent.deck.length / 5)))].map((_, i) => (
                            <div key={i} style={{
                                position: 'absolute',
                                inset: 0,
                                transform: `translate(${i * 2 * scale}px, ${-i * 2 * scale}px)`,
                                borderRadius: 6,
                                border: '1px solid #718096',
                                overflow: 'hidden'
                            }}>
                                <img
                                    src={rivalSleeveImg}
                                    alt="Deck"
                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                        (e.target as HTMLImageElement).parentElement!.style.background = 'linear-gradient(45deg, #2d3748, #1a202c)';
                                    }}
                                />
                            </div>
                        ))}
                        <div style={{ position: 'absolute', bottom: -20 * scale, width: '100%', textAlign: 'center', fontWeight: 'bold', color: '#a0aec0', fontSize: '0.9rem' }}>{opponent.deck.length}</div>
                    </div>

                    {/* 観戦で手札を見せる部屋: 上の側の手札を右上に小さく表向きで並べる。押すと上の真ん中に大きく広がる（押すのは幕の handleSpectatorCurtainDown） */}
                    {canOpenOpponentHand && (() => {
                        const open = isOpponentHandExpanded;
                        const small = 0.5;
                        const count = opponent.hand.length;
                        const cardW = layout.cardW * scale;
                        const cardH = layout.cardH * scale;
                        const smallW = cardW * small;
                        const smallStep = count > 1 ? Math.min(smallW + 4 * scale, (380 * scale - smallW) / (count - 1)) : 0;
                        const fieldW = window.innerWidth - layout.side * scale; // 左のカード情報の欄を除いた幅
                        // 広げた時は、左の山札と右上の枚数の枠の間に収める。入るならリーダーの真上、入らなければ左へ寄せる
                        const minX = 95 * scale;
                        const maxX = fieldW - Math.max(170, 210 * scale);
                        const bigStep = count > 1 ? Math.min(100 * scale, (maxX - minX - cardW) / (count - 1)) : 0;
                        const rowW = (count - 1) * bigStep + cardW;
                        const firstX = Math.max(minX, Math.min(fieldW / 2 - rowW / 2, maxX - rowW)) + cardW / 2;
                        return (
                            <div aria-label={`${opponent.name}の手札`} style={{ position: 'absolute', inset: 0, zIndex: open ? 560 : 49, pointerEvents: 'none' }}>
                                {opponent.hand.map((c, i) => {
                                    const isOppBounceFlying = !!c.instanceId && pendingBounceIds.has(c.instanceId);
                                    const picked = open && selectedCard?.source === 'HAND' && selectedCard.card.instanceId === c.instanceId;
                                    // 置き場所はカードの中心で決め、大きさは scale で変える（開く・閉じるがなめらかにつながる）
                                    const left = open
                                        ? `calc(0% + ${firstX + i * bigStep}px)`
                                        : `calc(100% - ${20 * scale + smallW / 2 + (count - 1 - i) * smallStep}px)`;
                                    const top = open ? 12 * scale + cardH / 2 + (picked ? 10 * scale : 0) : opponentHandTop + (cardH * small) / 2;
                                    return (
                                        <div
                                            key={c.instanceId ?? i}
                                            ref={el => {
                                                if (!c.instanceId) return;
                                                if (el) opponentHandSlotRefs.current.set(c.instanceId, el);
                                                else opponentHandSlotRefs.current.delete(c.instanceId);
                                            }}
                                            data-spx-iid={c.instanceId}
                                            data-spx-opphand=""
                                            style={{
                                                pointerEvents: isOppBounceFlying ? 'none' : 'auto',
                                                opacity: isOppBounceFlying ? 0 : 1,
                                                position: 'absolute', left, top, width: cardW, height: cardH, zIndex: i,
                                                transform: `translate(-50%, -50%) scale(${open ? 1 : small})`,
                                                transition: isOppBounceFlying ? 'none' : `left .34s cubic-bezier(.22,1,.36,1) ${i * 12}ms, top .34s cubic-bezier(.22,1,.36,1) ${i * 12}ms, transform .34s cubic-bezier(.22,1,.36,1) ${i * 12}ms`,
                                                filter: 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.65))'
                                            }}
                                        >
                                            <Card card={c} scale={scale * layout.cardZoom} style={{ width: cardW, height: cardH }} />
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })()}

                    {/* 相手の手札・墓地・コンボ（右上） */}
                    <BattleCounters owner={opponent} fontSize={`${Math.max(0.68, 0.72 * scale)}rem`} padding={`${4 * scale}px ${10 * scale}px`} gap={8 * scale}
                        necromance={necromanceEffects.filter(e => e.playerId === opponentPlayerId)} necromanceBelow
                        handOpen={canOpenOpponentHand ? isOpponentHandExpanded : undefined}
                        style={{ position: 'absolute', top: 20 * scale, right: 20 * scale, zIndex: 50 }} />

                    {/* ========================================== */}
                    {/* BATTLE FIELD - Fixed Areas with smooth sliding cards */}
                    {/* ========================================== */}

                    {/* Opponent Slots - Scaled Position */}
                    <div data-fx-lane="" style={{
                        position: 'absolute', top: `calc(50% - ${layout.cardH * scale / 2}px - ${layout.oppRow * scale}px)`, left: '0', width: '100%', height: layout.cardH * scale, // Adjusted top margin to 70
                        pointerEvents: 'none', zIndex: 10
                    }}>
                        <div style={{
                            position: 'relative', width: '100%', height: '100%',
                            display: 'flex', justifyContent: 'center'
                        }}>
                            {visualOpponentBoard.map((c: any, i: number) => c?.revivedFrom && (
                                <ReviveFx key={`revive-${c.instanceId}`} offsetX={(opponentSlots.slots[i] - (opponentSlots.count - 1) / 2) * layout.step * scale}
                                    height={layout.cardH * scale} seed={c.instanceId} light={isLightMode} />
                            ))}
                            {visualOpponentBoard.map((c: any, i: number) => {
                                const { slots, count: boardSize } = opponentSlots;
                                const offsetX = (slots[i] - (boardSize - 1) / 2) * layout.step * scale;

                                return (
                                    <div key={c?.instanceId || `empty-opp-${i}`}
                                        ref={el => opponentBoardRefs.current[i] = el}
                                        onMouseEnter={() => {
                                            // Only set hover target during drag operations (not on mouse-over)
                                            if (dragState) {
                                                setHoveredTarget({ type: 'FOLLOWER', index: i, playerId: opponentPlayerId, instanceId: c?.instanceId });
                                            }
                                        }}
                                        onMouseLeave={() => {
                                            if (dragState) {
                                                setHoveredTarget(null);
                                            }
                                        }}
                                        data-spx-iid={c?.instanceId}
                                        onClick={(e) => { e.stopPropagation(); if (targetingState) { if (!c) return; handleTargetClick('FOLLOWER', i, opponentPlayerId, c?.instanceId); } else { c && setSelectedCard({ card: c, owner: 'OPPONENT', source: 'BOARD' }) } }}
                                        style={{
                                            position: 'absolute',
                                            left: '50%',
                                            top: 0,
                                            transform: `translateX(calc(-50% + ${offsetX}px))`,
                                            transition: 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), left 0.4s ease',
                                            border: (targetingState && c && targetingState.allowedTargetPlayerId === opponentPlayerId && (targetingState.ignoreHidden || (!c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA')))) ? '2px solid #f56565' : 'none',
                                            boxShadow: (targetingState && c && targetingState.allowedTargetPlayerId === opponentPlayerId && (targetingState.ignoreHidden || (!c.passiveAbilities?.includes('STEALTH') && !c.passiveAbilities?.includes('AURA')))) ? '0 0 15px #f56565' : 'none',
                                            borderRadius: 8,
                                            cursor: targetingState ? 'crosshair' : 'default',
                                            width: layout.cardW * scale,
                                            height: layout.cardH * scale,
                                            pointerEvents: 'auto',
                                            zIndex: selfEvolvingIds.includes(c?.instanceId) ? 5 : undefined,
                                            opacity: (evolveAnimation && evolveAnimation.sourcePlayerId === opponentPlayerId && !!c?.instanceId && evolveAnimation.card.instanceId === c.instanceId) ? 0 : (c as any)?.isDying ? 0.8 : 1,
                                            transitionProperty: (evolveAnimation && evolveAnimation.sourcePlayerId === opponentPlayerId && !!c?.instanceId && evolveAnimation.card.instanceId === c.instanceId) ? 'none' : 'transform, left, opacity'
                                        }}>
                                        {c && <MultiPickBadge n={((targetingState?.multi?.picked.indexOf(c.instanceId!) ?? -1) + 1) || ((targetingState?.pickedIds?.indexOf(c.instanceId!) ?? -1) + 1)} scale={scale} />}
                                        {/* Card wrapper for 3D flip structure with sleeve (opponent's cards) */}
                                        <div style={{ width: '100%', height: '100%', perspective: '800px' }}>
                                            <div
                                                data-fx-body=""
                                                style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    position: 'relative',
                                                    transformStyle: 'preserve-3d'
                                                }}>
                                                {/* Front - Card */}
                                                <div style={{
                                                    position: 'absolute',
                                                    width: '100%',
                                                    height: '100%',
                                                    backfaceVisibility: 'hidden',
                                                    WebkitBackfaceVisibility: 'hidden'
                                                }}>
                                                    {c ? <Card card={c} turnCount={gameState.turnCount} className={dyingClass(opponentPlayerId, c)} scale={scale * layout.cardZoom} isLightMode={isLightMode} style={{ width: layout.cardW * scale, height: layout.cardH * scale, opacity: 1 /* opacity handled by parent */, visibility: selfEvolvingIds.includes(c.instanceId) ? 'hidden' : undefined, filter: (c as any).isDying ? 'grayscale(0.5) brightness(2)' : 'none', boxShadow: (hoveredTarget?.type === 'FOLLOWER' && hoveredTarget.index === i && dragState?.sourceType === 'BOARD') ? '0 0 20px #f56565' : (dragState?.sourceType === 'BOARD' ? '0 0 20px #f6e05e' : undefined) }} isOnBoard={true} isSpecialSummoning={!c.revivedFrom && summonedCardIds.has((c as any).instanceId)} /> : <div style={{ width: layout.cardW * scale, height: layout.cardH * scale, border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 8 }} />}
                                                    {c?.transformedFrom && !c.isDying && <TransformFx image={c.transformedFrom.image} />}
                                                    {c && !c.isDying && selfEvolvingIds.includes(c.instanceId) && selfEvolveFx(c)}
                                                </div>
                                                {/* Back - Sleeve (opponent's cards use opponent's class sleeve) */}
                                                {c && (
                                                    <div style={{
                                                        position: 'absolute',
                                                        width: '100%',
                                                        height: '100%',
                                                        backfaceVisibility: 'hidden',
                                                        WebkitBackfaceVisibility: 'hidden',
                                                        transform: 'rotateY(180deg)',
                                                        borderRadius: 12,
                                                        overflow: 'hidden'
                                                    }}>
                                                        <img
                                                            src={rivalSleeveImg}
                                                            alt="Card Sleeve"
                                                            style={{
                                                                width: '100%',
                                                                height: '100%',
                                                                objectFit: 'cover'
                                                            }}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Attack Target Marker - Cyan glow (no outer ellipse) - Always rendered for fade transition */}
                                        {c && dragState?.sourceType === 'BOARD' && (
                                            <div style={{
                                                position: 'absolute',
                                                top: '50%',
                                                left: '50%',
                                                width: '100%',
                                                height: '100%',
                                                transform: 'translate(-50%, -50%)',
                                                pointerEvents: 'none',
                                                zIndex: 20,
                                                opacity: (hoveredTarget?.type === 'FOLLOWER' && hoveredTarget.index === i && hoveredTarget.playerId === opponentPlayerId) ? 1 : 0,
                                                transition: 'opacity 0.1s ease-out'
                                            }}>
                                                <svg viewBox="0 0 100 100" style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    filter: 'drop-shadow(0 0 12px rgba(100, 200, 255, 0.9))'
                                                }}>
                                                    <defs>
                                                        <filter id="cyanMarkerGlow" x="-50%" y="-50%" width="200%" height="200%">
                                                            <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
                                                            <feMerge>
                                                                <feMergeNode in="blur" />
                                                                <feMergeNode in="blur" />
                                                                <feMergeNode in="SourceGraphic" />
                                                            </feMerge>
                                                        </filter>
                                                    </defs>
                                                    {/* Rotating group for circle and arrows */}
                                                    <g style={{
                                                        transformOrigin: '50px 50px',
                                                        animation: 'attackMarkerSpin 1.5s linear infinite reverse'
                                                    }}>
                                                        {/* Inner dashed circle */}
                                                        <circle cx="50" cy="50" r="40" fill="none"
                                                            stroke="rgba(100, 200, 255, 0.95)"
                                                            strokeWidth="4"
                                                            strokeDasharray="12 6"
                                                            filter="url(#cyanMarkerGlow)"
                                                        />
                                                        {/* Corner Arrows with glow */}
                                                        <polygon points="50,10 45,20 55,20"
                                                            fill="rgba(150, 220, 255, 1)"
                                                            filter="url(#cyanMarkerGlow)" />
                                                        <polygon points="90,50 80,45 80,55"
                                                            fill="rgba(150, 220, 255, 1)"
                                                            filter="url(#cyanMarkerGlow)" />
                                                        <polygon points="50,90 55,80 45,80"
                                                            fill="rgba(150, 220, 255, 1)"
                                                            filter="url(#cyanMarkerGlow)" />
                                                        <polygon points="10,50 20,55 20,45"
                                                            fill="rgba(150, 220, 255, 1)"
                                                            filter="url(#cyanMarkerGlow)" />
                                                    </g>
                                                </svg>
                                                <style>{`
                                                    @keyframes attackMarkerSpin {
                                                        0% { transform: rotate(0deg); }
                                                        100% { transform: rotate(360deg); }
                                                    }
                                                `}</style>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Player Slots - Scaled Position */}
                    <div data-fx-lane="" style={{
                        position: 'absolute', bottom: `calc(50% - ${layout.cardH * scale / 2}px - ${layout.row * scale}px)`, left: '0', width: '100%', height: layout.cardH * scale, // Adjusted bottom margin to 70
                        pointerEvents: 'none', zIndex: 10
                    }}>
                        <div style={{
                            position: 'relative', width: '100%', height: '100%',
                            display: 'flex', justifyContent: 'center'
                        }}>
                            {visualPlayerBoard.map((c: any, i: number) => c?.revivedFrom && (
                                <ReviveFx key={`revive-${c.instanceId}`} offsetX={(playerSlots.slots[i] - (playerSlots.count - 1) / 2) * layout.step * scale}
                                    height={layout.cardH * scale} seed={c.instanceId} light={isLightMode} />
                            ))}
                            {visualPlayerBoard.map((c: any, i: number) => {
                                const { slots, count: boardSize } = playerSlots;
                                const offsetX = (slots[i] - (boardSize - 1) / 2) * layout.step * scale;

                                return (
                                    <div key={c?.instanceId || `empty-plr-${i}`}
                                        ref={el => playerBoardRefs.current[i] = el}
                                        data-spx-iid={c?.instanceId}
                                        onMouseDown={(e) => handleBoardMouseDown(e, i, c?.instanceId)}
                                        onTouchStart={(e) => handleBoardMouseDown(e, i, c?.instanceId)}
                                        onClick={(e) => e.stopPropagation()} // Prevent background click from validating selection
                                        onMouseEnter={() => {
                                            // Only set hover target during drag operations (not on mouse-over)
                                            if (dragState) {
                                                setHoveredTarget({ type: 'FOLLOWER', index: i, playerId: currentPlayerId, instanceId: c?.instanceId });
                                            }
                                        }}
                                        onMouseLeave={() => {
                                            if (dragState) {
                                                setHoveredTarget(null);
                                            }
                                        }}
                                        style={{
                                            position: 'absolute',
                                            left: '50%',
                                            top: 0,
                                            '--offsetX': `calc(-50% + ${offsetX}px)`,
                                            // NOTE: Use instanceId comparison instead of index to fix visual/actual board index mismatch
                                            transform: `translateX(calc(-50% + ${offsetX}px)) ${dragState?.sourceType === 'BOARD' && dragState.sourceInstanceId === c?.instanceId ? 'translateY(-20px) scale(1.1)' : ''}`,
                                            transition: 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), left 0.4s ease',
                                            cursor: 'pointer',
                                            pointerEvents: 'auto',
                                            width: layout.cardW * scale,
                                            height: layout.cardH * scale,
                                            border: (targetingState && c && targetingState.allowedTargetPlayerId === currentPlayerId && c.instanceId !== targetingState.excludeInstanceId) ? '2px solid #48bb78' : 'none',
                                            boxShadow: (targetingState && c && targetingState.allowedTargetPlayerId === currentPlayerId && c.instanceId !== targetingState.excludeInstanceId) ? '0 0 15px #48bb78' : 'none',
                                            borderRadius: 8,
                                            zIndex: dragState?.sourceType === 'BOARD' && dragState.sourceInstanceId === c?.instanceId ? 10 : selfEvolvingIds.includes(c?.instanceId) ? 5 : 1,
                                            opacity: (evolveAnimation && evolveAnimation.sourcePlayerId === currentPlayerId && !!c?.instanceId && evolveAnimation.card.instanceId === c.instanceId) ? 0 : (c as any)?.isDying ? 0.8 : 1,
                                            transitionProperty: (evolveAnimation && evolveAnimation.sourcePlayerId === currentPlayerId && !!c?.instanceId && evolveAnimation.card.instanceId === c.instanceId) ? 'none' : 'transform, left, opacity'
                                        } as React.CSSProperties}
                                        >
                                        {c && <MultiPickBadge n={((targetingState?.multi?.picked.indexOf(c.instanceId!) ?? -1) + 1) || ((targetingState?.pickedIds?.indexOf(c.instanceId!) ?? -1) + 1)} scale={scale} />}
                                        {c && <ReservedBadge queue={reservations} cardId={c.instanceId} scale={scale} />}
                                        {/* Card wrapper for attack rotation - 3D flip structure with sleeve */}
                                        <div style={{ width: '100%', height: '100%', perspective: '800px' }}>
                                            <div
                                                data-fx-body=""
                                                style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    position: 'relative',
                                                    transformStyle: 'preserve-3d'
                                                }}
                                            >
                                                {/* Front - Card */}
                                                <div style={{
                                                    position: 'absolute',
                                                    width: '100%',
                                                    height: '100%',
                                                    backfaceVisibility: 'hidden',
                                                    WebkitBackfaceVisibility: 'hidden'
                                                }}>
                                                    {c ? <Card card={c} turnCount={gameState.turnCount} className={dyingClass(currentPlayerId, c)} scale={scale * layout.cardZoom} isLightMode={isLightMode} style={{ width: layout.cardW * scale, height: layout.cardH * scale, opacity: 1 /* opacity handled by parent */, visibility: selfEvolvingIds.includes(c.instanceId) ? 'hidden' : undefined, filter: (c as any).isDying ? 'grayscale(0.5) brightness(2)' : 'none', boxShadow: (dragState?.sourceType === 'BOARD' && dragState.sourceInstanceId === c?.instanceId && hoveredTarget?.type === 'FOLLOWER') ? '0 0 30px #f56565' : (dragState?.sourceType === 'BOARD' && dragState.sourceInstanceId === c?.instanceId ? '0 20px 30px rgba(0,0,0,0.6)' : undefined), pointerEvents: dragState?.sourceType === 'BOARD' && dragState.sourceInstanceId === c?.instanceId ? 'none' : 'auto' }} isSelected={selectedCard?.card === c} isOnBoard={true} isSpecialSummoning={!c.revivedFrom && summonedCardIds.has((c as any).instanceId)} isMyTurn={gameState.activePlayerId === currentPlayerId} /> : <div style={{ width: layout.cardW * scale, height: layout.cardH * scale, border: '1px dashed rgba(255,255,255,0.2)', borderRadius: 8 }} />}
                                                    {c?.transformedFrom && !c.isDying && <TransformFx image={c.transformedFrom.image} />}
                                                    {c && !c.isDying && selfEvolvingIds.includes(c.instanceId) && selfEvolveFx(c)}
                                                </div>
                                                {/* Back - Sleeve (only for player's cards) */}
                                                {c && (
                                                    <div style={{
                                                        position: 'absolute',
                                                        width: '100%',
                                                        height: '100%',
                                                        backfaceVisibility: 'hidden',
                                                        WebkitBackfaceVisibility: 'hidden',
                                                        transform: 'rotateY(180deg)',
                                                        borderRadius: 12,
                                                        overflow: 'hidden'
                                                    }}>
                                                        <img
                                                            src={mySleeveImg}
                                                            alt="Card Sleeve"
                                                            style={{
                                                                width: '100%',
                                                                height: '100%',
                                                                objectFit: 'cover'
                                                            }}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Evolve Target Marker - Always rendered for fade transition */}
                                        {c && dragState?.sourceType === 'EVOLVE' && !c.hasEvolved && (
                                            <div style={{
                                                position: 'absolute',
                                                top: '50%',
                                                left: '50%',
                                                width: '120%',
                                                height: '120%',
                                                transform: 'translate(-50%, -50%)',
                                                pointerEvents: 'none',
                                                border: dragState.useSep ? '2px dashed rgba(183, 148, 244, 0.9)' : '2px dashed rgba(255, 230, 100, 0.9)',
                                                borderRadius: '50%',
                                                boxShadow: dragState.useSep ? '0 0 15px rgba(159, 122, 234, 0.8)' : '0 0 15px rgba(255, 200, 50, 0.8)',
                                                animation: 'evolveMarkerSpin 1.5s linear infinite',
                                                zIndex: 20,
                                                opacity: (hoveredTarget?.type === 'FOLLOWER' && hoveredTarget.index === i && hoveredTarget.playerId === currentPlayerId) ? 1 : 0,
                                                transition: 'opacity 0.1s ease-out'
                                            }}>
                                                <svg viewBox="0 0 100 100" style={{
                                                    width: '100%',
                                                    height: '100%',
                                                    filter: 'drop-shadow(0 0 8px currentColor)'
                                                }}>
                                                    <defs>
                                                        <filter id={dragState.useSep ? 'purpleMarkerGlow' : 'yellowMarkerGlow'} x="-30%" y="-30%" width="160%" height="160%">
                                                            <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur" />
                                                            <feMerge>
                                                                <feMergeNode in="blur" />
                                                                <feMergeNode in="SourceGraphic" />
                                                            </feMerge>
                                                        </filter>
                                                    </defs>
                                                    <circle cx="50" cy="50" r="45" fill="none"
                                                        stroke={dragState.useSep ? '#b794f4' : '#f6e05e'}
                                                        strokeWidth="4"
                                                        strokeDasharray="15 8"
                                                        filter={`url(#${dragState.useSep ? 'purpleMarkerGlow' : 'yellowMarkerGlow'})`}
                                                        opacity="0.95"
                                                    />
                                                    {/* Corner Arrows with glow */}
                                                    <polygon points="50,5 45,15 55,15"
                                                        fill={dragState.useSep ? '#b794f4' : '#f6e05e'}
                                                        filter={`url(#${dragState.useSep ? 'purpleMarkerGlow' : 'yellowMarkerGlow'})`} />
                                                    <polygon points="95,50 85,45 85,55"
                                                        fill={dragState.useSep ? '#b794f4' : '#f6e05e'}
                                                        filter={`url(#${dragState.useSep ? 'purpleMarkerGlow' : 'yellowMarkerGlow'})`} />
                                                    <polygon points="50,95 55,85 45,85"
                                                        fill={dragState.useSep ? '#b794f4' : '#f6e05e'}
                                                        filter={`url(#${dragState.useSep ? 'purpleMarkerGlow' : 'yellowMarkerGlow'})`} />
                                                    <polygon points="5,50 15,55 15,45"
                                                        fill={dragState.useSep ? '#b794f4' : '#f6e05e'}
                                                        filter={`url(#${dragState.useSep ? 'purpleMarkerGlow' : 'yellowMarkerGlow'})`} />
                                                </svg>
                                                <style>{`
                                                @keyframes evolveMarkerSpin {
                                                    0% { transform: translate(-50%, -50%) rotate(0deg); }
                                                    100% { transform: translate(-50%, -50%) rotate(360deg); }
                                                }
                                            `}</style>
                                            </div>
                                        )}
                                    </div>
                                );

                            })}
                        </div>
                    </div>

                    {/* ========================================== */}
                    {/* RIGHT SIDE CONTROLS - Centered vertically (UPSIZED 2X) */}
                    {/* ========================================== */}
                    <div style={{ position: 'absolute', right: layout.turnRight * scale, top: layout.compact ? '47%' : '50%', transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: (layout.compact ? 11 : 30) * scale, zIndex: 50 }}>
                        {/* Current Turn Display */}
                        <div style={{ textAlign: 'center' }}>
                            <div style={{
                                fontSize: `${1.2 * scale}rem`,
                                fontWeight: 700,
                                color: '#a0aec0',
                                fontFamily: '"游明朝", "Yu Mincho", "ヒラギノ明朝 ProN", "Hiragino Mincho ProN", serif'
                            }}>
                                Turn {gameState.turnCount}
                            </div>
                        </div>
                        {/* Opponent PP */}
                        <div style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: `${1.8 * scale}rem`, fontWeight: 900, color: '#f6e05e', fontFamily: '"游明朝", "Yu Mincho", "ヒラギノ明朝 ProN", "Hiragino Mincho ProN", serif' }}>{opponent.pp}/{opponent.maxPp}</div>
                            <div style={{ display: 'flex', gap: 4 * scale, justifyContent: 'center' }}>{Array(Math.min(10, opponent.maxPp)).fill(0).map((_, i) => {
                                const ignite = ppIgnite(opponentPlayerId, i, i < opponent.pp);
                                return <div key={ignite.key} className={ignite.className} style={{ width: 10 * scale, height: 10 * scale, borderRadius: '50%', background: i < opponent.pp ? '#f6e05e' : '#2d3748', animationDelay: ignite.delay }} />;
                            })}</div>
                        </div>
                        {/* End Turn Button with Magic Circle Timer */}
                        <div style={{ position: 'relative', width: layout.turn * scale, height: layout.turn * scale }}>
                            <TurnTimer
                                variant="magic-circle"
                                isMyTurn={gameState.activePlayerId === currentPlayerId}
                                turnCount={gameState.turnCount}
                                activePlayerId={gameState.activePlayerId}
                                onTimeUp={handleTimerTimeUp}
                                onTick={(sec) => sfx('timer_tick', 0.45 + (10 - sec) * 0.03)}
                                timerEnabled={timerEnabled}
                                isGameOver={!!gameState.winnerId}
                                isPaused={showBattleIntro || !timerStarted || !!evolveAnimation}
                                scale={scale}
                                buttonSize={layout.turn}
                                timerDuration={gameState.turnCount >= (isFirstPlayer ? 7 : 6) ? 90 : gameState.turnCount >= (isFirstPlayer ? 5 : 4) ? 75 : 60}
                                isEndingTurn={isEndingTurn}
                                isReserved={reservations.some(r => r.kind === 'END_TURN')}
                                isPressed={isEndTurnPressed}
                                isDisabled={isEndTurnDisabled}
                                isLightMode={isLightMode}
                                buttonRef={endTurnButtonRef}
                                onButtonMouseDown={(e) => {
                                    e.stopPropagation();
                                    if (!isEndTurnDisabled) {
                                        setIsEndTurnPressed(true);
                                    }
                                }}
                                onButtonMouseUp={(e) => {
                                    e.stopPropagation();
                                    if (isEndTurnPressed && !isEndTurnDisabled) {
                                        setIsEndTurnPressed(false);
                                        pressEndTurn();
                                    }
                                }}
                                onButtonMouseLeave={() => {
                                    setIsEndTurnPressed(false);
                                }}
                            />
                        </div>
                        {/* Player PP */}
                        <div style={{ textAlign: 'center' }}>
                            {/* PP数値表示 - エクストラPP有効時は「PP + 1」表示 */}
                            <div style={{ fontSize: `${2.4 * scale}rem`, fontWeight: 900, color: '#f6e05e', fontFamily: '"游明朝", "Yu Mincho", "ヒラギノ明朝 ProN", "Hiragino Mincho ProN", serif' }}>
                                {player.extraPpActive ? (
                                    <span>{Math.max(0, player.pp - 1)}/{player.maxPp} <span style={{ color: '#ed8936' }}>+1</span></span>
                                ) : (
                                    <span>{player.pp}/{player.maxPp}</span>
                                )}
                            </div>
                            {/* PP丸表示 - 常に10個を1行で表示 */}
                            <div style={{ display: 'flex', gap: 3 * scale, justifyContent: 'center' }}>
                                {Array(10).fill(0).map((_, i) => {
                                    const isFilled = i < player.pp;
                                    const isUnlocked = i < player.maxPp; // 解放済み枠

                                    let bgColor: string;
                                    if (isFilled) {
                                        bgColor = '#f6e05e'; // 黄色（使用可能PP）
                                    } else if (isUnlocked) {
                                        bgColor = '#744210'; // 濃いオレンジ（使用済みPP）
                                    } else {
                                        bgColor = '#2d3748'; // 暗い灰色（未解放枠）
                                    }

                                    const ignite = ppIgnite(currentPlayerId, i, isFilled);
                                    return (
                                        <div
                                            key={ignite.key}
                                            className={ignite.className}
                                            style={{
                                                width: 11 * scale,
                                                height: 11 * scale,
                                                borderRadius: '50%',
                                                background: bgColor,
                                                animationDelay: ignite.delay,
                                            }}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                        {/* Extra PP Button - 後攻プレイヤーのみ表示 */}
                        {(() => {
                            const isSecondPlayer = currentPlayerId !== gameState.firstPlayerId;
                            const isMyTurn = gameState.activePlayerId === currentPlayerId;
                            const turn = gameState.turnCount;
                            const canUseEarly = turn <= 5 && !player.extraPpUsedEarly;
                            const canUseLate = turn >= 6 && !player.extraPpUsedLate;
                            // エクストラPPがアクティブでない場合のみ新たに使用可能
                            const canUse = isSecondPlayer && isMyTurn && !player.extraPpActive && (canUseEarly || canUseLate);
                            const isActive = player.extraPpActive;

                            if (!isSecondPlayer) return null;

                            // 使用済み（Early/Late両方使用済みか、現ターンの条件を満たさない）かつ非アクティブなら完全に非活性
                            const isFullyUsed = (turn <= 5 && player.extraPpUsedEarly) || (turn >= 6 && player.extraPpUsedLate);
                            const isDisabled = !canUse && !isActive;

                            return (
                                <button
                                    disabled={isDisabled}
                                    className={`g-pp-plate${isActive ? ' is-active' : isDisabled ? ' is-disabled' : ''}`}
                                    onClick={(e) => {
                                        e.stopPropagation(); // 手札折りたたみを防止
                                        if (!isDisabled && !isAwaitingEcho()) {
                                            // 望む状態を載せる（返事が遅れて押し直しても反転を重ねない）
                                            dispatchAndSend({ type: 'TOGGLE_EXTRA_PP', playerId: currentPlayerId, active: !playerRef.current.extraPpActive });
                                        }
                                    }}
                                    style={{
                                        width: layout.turn * scale, // ターン終了ボタンと同じ横幅
                                        height: 45 * scale,
                                        fontSize: `${1.05 * scale}rem`,
                                        cursor: isDisabled ? 'default' : 'pointer',
                                        gap: 6 * scale,
                                        opacity: isFullyUsed && !isActive ? 0.55 : 1,
                                    }}
                                >
                                    <span>PP</span>
                                    <span style={{ fontSize: `${1.25 * scale}rem` }}>＋1</span>
                                    {isActive && <span style={{ fontSize: `${0.75 * scale}rem` }}>ON</span>}
                                    {isFullyUsed && !isActive && <span style={{ fontSize: `${0.7 * scale}rem`, marginLeft: 2 }}>済</span>}
                                </button>
                            );
                        })()}
                    </div>

                    {/* ========================================== */}
                    {/* LEFT SIDE UI CONTAINER - Help, BattleLog, Hand/Graveyard Count, Play Button */}
                    {/* ========================================== */}
                    {isMobile ? (
                        /* Mobile: Keep original absolute positioning */
                        <>
                            <button
                                className="g-help-btn"
                                aria-label="ヘルプ"
                                onClick={(e) => { e.stopPropagation(); setShowHelp(true); }}
                                style={{
                                    position: 'absolute',
                                    left: 15 * scale,
                                    top: 138 * scale,
                                    width: 64 * scale,
                                    height: 64 * scale,
                                    minWidth: 64 * scale,
                                    maxWidth: 64 * scale,
                                    minHeight: 64 * scale,
                                    maxHeight: 64 * scale,
                                    fontSize: `${1.85 * scale}rem`,
                                    flexShrink: 0,
                                    zIndex: 16,
                                }}
                            >
                                ？
                            </button>
                            {layout.compact && (
                                <button
                                    className="g-help-btn"
                                    aria-label="バトルログ"
                                    aria-expanded={showLog}
                                    onClick={(e) => { e.stopPropagation(); setShowLog(open => !open); }}
                                    style={{
                                        position: 'absolute', left: 92 * scale, top: 138 * scale, width: 64 * scale, height: 64 * scale,
                                        minWidth: 64 * scale, maxWidth: 64 * scale, minHeight: 64 * scale, maxHeight: 64 * scale,
                                        fontSize: `${1.85 * scale}rem`, flexShrink: 0, zIndex: 16,
                                    }}
                                >
                                    <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: '54%', height: '54%', display: 'block' }}><path fill="currentColor" d="M5 2.500h14v19H5zm2 2v15h10v-15zm1.800 2.500h6.400v1.800H8.800zm0 4h6.400v1.800H8.800zm0 4h4.400v1.800H8.800z" /></svg>
                                </button>
                            )}
                            {(!layout.compact || showLog) && <BattleLog logs={gameState.logs || []} onCardNameClick={handleCardNameClickFromLog} scale={scale} isMobile={isMobile} />}
                        </>
                    ) : (
                        /* PC: Unified container with flexbox layout */
                        <div style={{
                            position: 'absolute',
                            left: 15,
                            top: '50%',
                            // 左上の相手デッキ枚数表示とヘルプ「？」ボタンが触れないよう少し下へ寄せる
                            transform: 'translateY(-43%)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            gap: 8,
                            zIndex: 16,
                            pointerEvents: 'none'
                        }}>
                            {/* Help Button */}
                            <button
                                className="g-help-btn"
                                aria-label="ヘルプ"
                                onClick={(e) => { e.stopPropagation(); setShowHelp(true); }}
                                style={{
                                    width: 38,
                                    height: 38,
                                    fontSize: '1.2rem',
                                    pointerEvents: 'auto',
                                }}
                            >
                                ？
                            </button>

                            {/* Battle Log - Inline instead of absolute, fixed height to prevent layout shift */}
                            <div
                                style={{
                                    width: Math.max(180, 220 * scale),
                                    height: Math.max(200, 280 * scale), // Fixed height to prevent layout shift
                                    overflowY: 'auto',
                                    background: 'linear-gradient(to right, rgba(0,0,0,0.8), rgba(0,0,0,0.0))',
                                    color: '#fff',
                                    fontSize: `${Math.max(0.65, 0.75 * scale)}rem`,
                                    padding: `${8 * scale}px ${8 * scale}px ${8 * scale}px ${12 * scale}px`,
                                    borderLeft: '3px solid #63b3ed',
                                    pointerEvents: 'auto',
                                    scrollbarWidth: 'thin',
                                }}
                                onMouseDown={e => e.stopPropagation()}
                                onClick={e => e.stopPropagation()}
                                ref={(el) => {
                                    if (el) el.scrollTop = el.scrollHeight;
                                }}
                            >
                                <div style={{
                                    fontWeight: 'bold', marginBottom: 4 * scale, color: '#a0aec0',
                                    borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 2,
                                    fontSize: `${Math.max(0.55, 0.65 * scale)}rem`, textTransform: 'uppercase', letterSpacing: 1
                                }}>
                                    BATTLE LOG
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 * scale }}>
                                    {(gameState.logs || []).map((log, i) => (
                                        <div key={i} style={{
                                            opacity: 0.9,
                                            lineHeight: '1.4',
                                            textShadow: '0 1px 2px black',
                                            animation: 'fadeIn 0.3s ease-out'
                                        }}>
                                            {log}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* 自分の手札・墓地・コンボ */}
                            <BattleCounters owner={player} fontSize="0.92rem" padding="4px 12px" gap={8}
                                necromance={necromanceEffects.filter(e => e.playerId === currentPlayerId)} />

                            {/* Play Button (only shown when HAND card selected) */}
                            {!isSpectator && selectedCard && selectedCard.owner === 'PLAYER' && selectedCard.source === 'HAND' && isHandExpanded && (() => {
                                const logWidth = isMobile ? Math.max(140, 180 * scale) : Math.max(180, 220 * scale);
                                const buttonGap = 6;
                                const buttonWidth = (logWidth - buttonGap) / 2;
                                const canPlay = canPlaySelectedHandCard(selectedCard.card);
                                return (
                                    <button
                                        disabled={!canPlay}
                                        onClick={(e) => { e.stopPropagation(); handleUseButtonClick(); }}
                                        className={canPlay ? 'play-button-active' : ''}
                                        style={{
                                            width: buttonWidth,
                                            background: canPlay ? 'linear-gradient(to bottom, #48bb78, #38a169)' : '#718096',
                                            color: 'white', border: '2px solid rgba(255,255,255,0.2)',
                                            padding: '8px 4px', borderRadius: 12,
                                            fontSize: '0.85rem', fontWeight: 'bold', cursor: canPlay ? 'pointer' : 'not-allowed',
                                            boxShadow: canPlay ? '0 0 15px rgba(72, 187, 120, 0.6)' : '0 4px 10px rgba(0,0,0,0.5)',
                                            textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                            transition: 'all 0.3s ease',
                                            pointerEvents: 'auto'
                                        }}
                                        onMouseDown={e => e.stopPropagation()}
                                    >
                                        プレイ
                                        <div style={{ fontSize: '0.6rem', opacity: 0.8, marginTop: 2 }}>pp {selectedCard.card.cost}</div>
                                    </button>
                                );
                            })()}

                            {/* Evolution Buttons (only shown when BOARD card selected) */}
                            {selectedCard && selectedCard.owner === 'PLAYER' && selectedCard.source === 'BOARD' && (() => {
                                const logWidth = isMobile ? Math.max(140, 180 * scale) : Math.max(180, 220 * scale);
                                const buttonGap = 6;
                                const buttonWidth = (logWidth - buttonGap) / 2;
                                const selectedBoardCard = selectedCard.card;
                                const isAlreadyEvolved = selectedBoardCard?.hasEvolved;
                                const canEvolveNow = !isAlreadyEvolved && canEvolveUI;
                                const canSuperEvolveNow = !isAlreadyEvolved && canSuperEvolveUI;


                                const handleEvolveButtonClick = handleSelectedEvolveButton;

                                return (
                                    <div style={{ display: 'flex', gap: buttonGap, pointerEvents: 'auto' }} onMouseDown={e => e.stopPropagation()}>
                                        {/* 進化ボタン */}
                                        <button
                                            disabled={!canEvolveNow}
                                            onClick={(e) => { e.stopPropagation(); handleEvolveButtonClick(false); }}
                                            style={{
                                                width: buttonWidth,
                                                background: canEvolveNow ? 'linear-gradient(to bottom, #faf089, #d69e2e)' : '#718096',
                                                color: canEvolveNow ? '#1a202c' : 'white',
                                                border: '2px solid rgba(255,255,255,0.2)',
                                                padding: '8px 4px', borderRadius: 12,
                                                fontSize: '0.85rem', fontWeight: 'bold',
                                                cursor: canEvolveNow ? 'pointer' : 'not-allowed',
                                                boxShadow: canEvolveNow ? '0 0 15px rgba(250, 240, 137, 0.6)' : '0 4px 10px rgba(0,0,0,0.5)',
                                                textShadow: canEvolveNow ? '0 1px 1px rgba(255,255,255,0.3)' : '0 1px 2px rgba(0,0,0,0.5)',
                                                transition: 'all 0.3s ease'
                                            }}
                                        >
                                            進化
                                            <div style={{ fontSize: '0.6rem', opacity: 0.8, marginTop: 2 }}>EP</div>
                                        </button>
                                        {/* 超進化ボタン */}
                                        <button
                                            disabled={!canSuperEvolveNow}
                                            onClick={(e) => { e.stopPropagation(); handleEvolveButtonClick(true); }}
                                            style={{
                                                width: buttonWidth,
                                                background: canSuperEvolveNow ? 'linear-gradient(to bottom, #b794f4, #805ad5)' : '#718096',
                                                color: 'white',
                                                border: '2px solid rgba(255,255,255,0.2)',
                                                padding: '8px 4px', borderRadius: 12,
                                                fontSize: '0.85rem', fontWeight: 'bold',
                                                cursor: canSuperEvolveNow ? 'pointer' : 'not-allowed',
                                                boxShadow: canSuperEvolveNow ? '0 0 15px rgba(183, 148, 244, 0.6)' : '0 4px 10px rgba(0,0,0,0.5)',
                                                textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                                transition: 'all 0.3s ease'
                                            }}
                                        >
                                            超進化
                                            <div style={{ fontSize: '0.6rem', opacity: 0.8, marginTop: 2 }}>SEP</div>
                                        </button>
                                    </div>
                                );
                            })()}

                            {/* Placeholder for buttons when no card is selected - prevents layout shift */}
                            {!(selectedCard && selectedCard.owner === 'PLAYER' && (selectedCard.source === 'HAND' || selectedCard.source === 'BOARD')) && (() => {
                                const logWidth = isMobile ? Math.max(140, 180 * scale) : Math.max(180, 220 * scale);
                                return (
                                    <div style={{
                                        width: logWidth,
                                        height: 52, // Same height as buttons (padding + content)
                                        visibility: 'hidden',
                                        pointerEvents: 'none'
                                    }} />
                                );
                            })()}
                        </div>
                    )}

                    {/* Coin Toss Overlay */}
                    {(coinTossPhase === 'TOSSING' || coinTossPhase === 'RESULT') && (
                        <div style={{
                            position: 'absolute', inset: 0, zIndex: 4000,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            background: 'rgba(0,0,0,0.85)',
                            pointerEvents: 'none'
                        }}>
                            <div style={{ textAlign: 'center' }}>
                                {/* Coin */}
                                <div style={{
                                    width: 120 * scale, height: 120 * scale, margin: `0 auto ${30 * scale}px`,
                                    borderRadius: '50%',
                                    background: coinTossPhase === 'RESULT'
                                        ? (coinTossResult === 'FIRST' ? 'linear-gradient(135deg, #ffd700, #ff8c00)' : 'linear-gradient(135deg, #c0c0c0, #808080)')
                                        : 'linear-gradient(135deg, #ffd700, #ff8c00)',
                                    boxShadow: coinTossPhase === 'RESULT'
                                        ? `0 0 ${40 * scale}px ${coinTossResult === 'FIRST' ? '#ffd700' : '#c0c0c0'}, 0 0 ${80 * scale}px ${coinTossResult === 'FIRST' ? 'rgba(255,215,0,0.5)' : 'rgba(192,192,192,0.5)'}`
                                        : `0 0 ${30 * scale}px #ffd700`,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: '3rem', fontWeight: 900, color: '#1a202c',
                                    textShadow: '0 2px 2px rgba(0,0,0,0.5)',
                                    animation: coinTossPhase === 'TOSSING' ? 'coinFlip 0.3s ease-in-out infinite' : 'coinLand 0.5s ease-out',
                                    border: '4px solid rgba(255,255,255,0.3)'
                                }}>
                                    {coinTossPhase === 'RESULT' ? (coinTossResult === 'FIRST' ? '先' : '後') : '?'}
                                </div>

                                {/* Text */}
                                <div style={{
                                    fontSize: coinTossPhase === 'RESULT' ? '2.5rem' : '1.8rem',
                                    fontWeight: 900,
                                    color: coinTossResult === 'FIRST' ? '#ffd700' : (coinTossResult === 'SECOND' ? '#c0c0c0' : 'white'),
                                    textShadow: '0 0 20px currentColor, 0 2px 4px black',
                                    animation: coinTossPhase === 'RESULT' ? 'textPop 0.5s ease-out' : 'none'
                                }}>
                                    {coinTossPhase === 'TOSSING' && 'コイントス中...'}
                                    {coinTossPhase === 'RESULT' && (coinTossResult === 'FIRST' ? '先攻' : '後攻')}
                                </div>

                                {coinTossPhase === 'RESULT' && (
                                    <div style={{
                                        fontSize: '1rem', color: '#a0aec0', marginTop: 10 * scale,
                                        animation: 'fadeIn 0.5s ease-out 0.3s both'
                                    }}>
                                        {coinTossResult === 'FIRST' ? 'あなたの先攻です' : '相手の先攻です'}
                                    </div>
                                )}
                            </div>

                            <style>{`
                            @keyframes coinFlip {
                                0%, 100% { transform: rotateY(0deg) scale(1); }
                                50% { transform: rotateY(180deg) scale(1.1); }
                            }
                            @keyframes coinLand {
                                0% { transform: rotateY(720deg) scale(0.5); }
                                70% { transform: rotateY(0deg) scale(1.2); }
                                100% { transform: rotateY(0deg) scale(1); }
                            }
                            @keyframes textPop {
                                0% { transform: scale(0.5); opacity: 0; }
                                70% { transform: scale(1.2); }
                                100% { transform: scale(1); opacity: 1; }
                            }
                        `}</style>
                        </div>
                    )}


                    {/* ========================================== */}
                    {/* PLAYER LEADER - Bottom center */}
                    <div ref={playerLeaderRef} style={{
                        position: 'absolute', bottom: -layout.leaderOut * scale, left: '50%', transform: 'translateX(-50%)', // Adjusted translateY
                        width: layout.leader * scale, height: layout.leader * scale, borderRadius: '50%',
                        // カード（zIndex: 10）より奥に描いて、枠・体力飾りがカードの上に被らないようにする
                        zIndex: 8,
                    }}>
                        {(() => {
                            const myOutroStyle: React.CSSProperties | undefined = gameState.winnerId && gameState.winnerId !== currentPlayerId && (outroPhase || outroCompleted) ? {
                                filter: outroPhase === 'white-fade' ? 'brightness(2) saturate(0.3)'
                                    : (outroPhase === 'explode' || outroPhase === 'result-text' || outroPhase === 'fade-out' || outroCompleted) ? 'brightness(3) saturate(0) blur(10px)'
                                    : 'none',
                                opacity: (outroPhase === 'explode' || outroPhase === 'result-text' || outroPhase === 'fade-out' || outroCompleted) ? 0 : 1,
                            } : undefined;
                            const myAuraColor = playerHasLeaderDamageCap ? 'cyan' : playerHasHamuchanStorm ? 'green' : null;
                            return (
                                <>
                                    <div
                                        data-fx-face=""
                                        onMouseDown={handleLeaderMouseDown}
                                        style={{
                                            width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden',
                                            border: 'none',
                                            boxShadow: playerHasLeaderDamageCap
                                                ? '0 0 20px rgba(103, 232, 249, 0.4), 0 0 40px rgba(103, 232, 249, 0.2)'
                                                : playerHasHamuchanStorm
                                                ? '0 0 20px rgba(72, 187, 120, 0.4), 0 0 40px rgba(72, 187, 120, 0.2)'
                                                : '0 0 20px rgba(49, 130, 206, 0.4)',
                                            background: '#1a202c',
                                            cursor: 'grab',
                                            transition: 'box-shadow 0.3s, filter 0.5s, opacity 0.5s',
                                            animation: playerHasCyanEffect ? 'leaderDamageCapPulse 2s ease-in-out infinite'
                                                : playerHasHamuchanStorm ? 'leaderHamuchanStormPulse 2s ease-in-out infinite' : 'none',
                                            position: 'relative',
                                            ...myOutroStyle,
                                        }}
                                    >
                                        <img src={getLeaderImg(player.class)} style={player.class === 'AJA'
                                            ? { width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top', pointerEvents: 'none' }
                                            : { width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }
                                        } />
                                        <LeaderIdleVideo cls={player.class} />
                                        {/* Cyan overlay for LEADER_DAMAGE_CAP or leaderDamageShield effect */}
                                        {playerHasCyanEffect && (
                                            <div style={{
                                                position: 'absolute',
                                                inset: 0,
                                                borderRadius: '50%',
                                                background: 'radial-gradient(circle, rgba(103, 232, 249, 0.5) 0%, rgba(103, 232, 249, 0.2) 70%, rgba(103, 232, 249, 0.1) 100%)',
                                                pointerEvents: 'none',
                                                animation: 'leaderDamageCapOverlay 2s ease-in-out infinite',
                                                zIndex: 1
                                            }} />
                                        )}
                                        {/* Green overlay for hamuchan_storm leader effect */}
                                        {playerHasHamuchanStorm && (
                                            <div style={{
                                                position: 'absolute',
                                                inset: 0,
                                                borderRadius: '50%',
                                                background: 'radial-gradient(circle, rgba(72, 187, 120, 0.4) 0%, rgba(72, 187, 120, 0.15) 70%, rgba(72, 187, 120, 0.05) 100%)',
                                                pointerEvents: 'none',
                                                animation: 'leaderHamuchanStormOverlay 2s ease-in-out infinite',
                                                zIndex: 1
                                            }} />
                                        )}
                                    </div>
                                    <LeaderFrame
                                        leaderSizePx={layout.leader * scale}
                                        frameId={resolvedPlayerFrame}
                                        isMyActiveTurn={gameState.activePlayerId === currentPlayerId}
                                        auraColor={myAuraColor}
                                        outroStyle={myOutroStyle}
                                    />
                                </>
                            );
                        })()}

                        {/* Player HP - 王冠と月桂樹の紅玉（カードから8px離す） */}
                        <LeaderHpBadge
                            value={shownLeaderHp(currentPlayerId)}
                            size={83 * scale}
                            style={{
                                position: 'absolute',
                                top: (layout.compact ? 3 : -7) * scale,
                                left: '50%',
                                transform: `translateX(-50%) translateX(${-140 * leaderScale}px)`,
                                zIndex: 10,
                                opacity: leaderUiFadeIn ? 1 : 0,
                                transition: 'opacity 0.3s ease-in',
                            }}
                        />
                        {/* リーダーに付いている効果の紋章: 体力の反対側 */}
                        <LeaderStatus owner={player} popup="above" scale={scale}
                            style={{ top: 12 * scale, left: '50%', marginLeft: 115 * leaderScale, opacity: leaderUiFadeIn ? 1 : 0 }} />

                        {/* スマホは、玉の見た目より広い範囲でつかめる（orbGrab）。味方のカード・隣の紋章・手札にはかぶせない */}
                        {/* Player EP - Circular Frame */}
                        <div onMouseDown={(e) => handleEvolveMouseDown(e, false)} onTouchStart={(e) => handleEvolveMouseDown(e, false)} style={{
                            position: 'absolute', top: 10 * scale, left: '50%', transform: `translateX(-50%) translateX(${-80 * leaderScale}px)`,
                            width: 45 * scale, height: 45 * scale, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.2)',
                            background: canEvolveUI ? 'rgba(255,235,100,0.2)' : 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: canEvolveUI ? 'grab' : 'default', zIndex: 10,
                            opacity: leaderUiFadeIn ? (isEvolveUnlocked ? 1 : 0.5) : 0,
                            filter: isEvolveUnlocked ? 'none' : 'grayscale(0.8)',
                            transition: 'opacity 0.3s ease-in, filter 0.3s, background 0.3s',
                            boxShadow: canEvolveUI ? '0 0 12px #ffd700, 0 0 25px rgba(255,215,0,0.5)' : 'none',
                            animation: canEvolveUI ? 'epPulse 1.5s ease-in-out infinite' : 'none'
                        }}>
                            {layout.compact && canEvolveUI && <div data-orb-grab="ep" onClick={noTap} style={orbGrab(46, 58)} />}
                            <div style={{ display: 'flex', gap: 3 * scale }}>
                                {Array(2).fill(0).map((_, i) => {
                                    const hasEP = i < remainingEvolves;
                                    // グレーアウト時は光らない、アンロック後は光る（アクティブ時はより強く光る）
                                    let glowStyle = 'none';
                                    if (hasEP && isEvolveUnlocked) {
                                        glowStyle = canEvolveUI
                                            ? '0 0 10px #fff59d, 0 0 20px #ffd700, 0 0 30px #ecc94b'
                                            : '0 0 8px #ecc94b, 0 0 15px #ecc94b';
                                    }
                                    return <div key={i} style={{
                                        width: 12 * scale, height: 12 * scale, borderRadius: '50%',
                                        background: hasEP ? (canEvolveUI ? '#fff59d' : '#ecc94b') : '#2d3748',
                                        boxShadow: glowStyle,
                                        border: '2px solid rgba(0,0,0,0.5)',
                                        transition: 'box-shadow 0.3s, background 0.3s'
                                    }} />;
                                })}
                            </div>
                        </div>

                        {/* Player SEP - Circular Frame */}
                        <div onMouseDown={(e) => handleEvolveMouseDown(e, true)} onTouchStart={(e) => handleEvolveMouseDown(e, true)} style={{
                            position: 'absolute', top: 10 * scale, left: '50%', transform: `translateX(-50%) translateX(${80 * leaderScale}px)`,
                            width: 45 * scale, height: 45 * scale, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.2)',
                            background: canSuperEvolveUI ? 'rgba(200,160,255,0.2)' : 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            zIndex: 10, cursor: canSuperEvolveUI ? 'grab' : 'default',
                            opacity: leaderUiFadeIn ? (isSuperEvolveUnlocked ? 1 : 0.5) : 0,
                            filter: isSuperEvolveUnlocked ? 'none' : 'grayscale(0.8)',
                            transition: 'opacity 0.3s ease-in, filter 0.3s, background 0.3s',
                            boxShadow: canSuperEvolveUI ? '0 0 12px #b794f4, 0 0 25px rgba(159,122,234,0.5)' : 'none',
                            animation: canSuperEvolveUI ? 'sepPulse 1.5s ease-in-out infinite' : 'none'
                        }}>
                            {layout.compact && canSuperEvolveUI && <div data-orb-grab="sep" onClick={noTap} style={orbGrab(58, 38)} />}
                            <div style={{ display: 'flex', gap: 3 * scale }}>
                                {Array(2).fill(0).map((_, i) => {
                                    const hasSEP = i < player.sep;
                                    // グレーアウト時は光らない、アンロック後は光る（アクティブ時はより強く光る）
                                    let glowStyle = 'none';
                                    if (hasSEP && isSuperEvolveUnlocked) {
                                        glowStyle = canSuperEvolveUI
                                            ? '0 0 10px #d6bcfa, 0 0 20px #b794f4, 0 0 30px #9f7aea'
                                            : '0 0 8px #9f7aea, 0 0 15px #9f7aea';
                                    }
                                    return <div key={i} style={{
                                        width: 12 * scale, height: 12 * scale, borderRadius: '50%',
                                        background: hasSEP ? (canSuperEvolveUI ? '#d6bcfa' : '#9f7aea') : '#2d3748',
                                        boxShadow: glowStyle,
                                        border: '2px solid rgba(0,0,0,0.5)',
                                        transition: 'box-shadow 0.3s, background 0.3s'
                                    }} />;
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Player Deck - Bottom Right (with sleeve image) */}
                    <div style={{ position: 'absolute', bottom: 10 * scale, right: 15 * scale, width: 60 * scale, height: 85 * scale, zIndex: 50 }}>
                        {[...Array(Math.min(5, Math.ceil(player.deck.length / 5)))].map((_, i) => (
                            <div key={i} style={{
                                position: 'absolute',
                                inset: 0,
                                transform: `translate(${i * 2 * scale}px, ${-i * 2 * scale}px)`,
                                borderRadius: 6,
                                border: '1px solid #718096',
                                boxShadow: '1px 1px 3px rgba(0,0,0,0.5)',
                                overflow: 'hidden'
                            }}>
                                <img
                                    src={mySleeveImg}
                                    alt="Deck"
                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                        (e.target as HTMLImageElement).parentElement!.style.background = 'linear-gradient(45deg, #2d3748, #1a202c)';
                                    }}
                                />
                            </div>
                        ))}
                        <div style={{ position: 'absolute', top: -20 * scale, width: '100%', textAlign: 'center', color: '#a0aec0', fontSize: '0.9rem', fontWeight: 'bold', textShadow: '0 1px 2px black' }}>{player.deck.length}</div>
                    </div>

                    {/* ========================================== */}
                    {/* PLAYER HAND - Cards slide from right to center */}
                    {/* Collapsed: midpoint between center and right edge */}
                    {/* Expanded: centered on board center (leader axis) */}
                    {/* ========================================== */}
                    <div style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 0,
                        width: '100%', // Full width, fixed - prevents layout shift
                        height: 200 * scale,
                        display: 'flex',
                        justifyContent: 'center', // Center alignment for positioning reference
                        alignItems: 'flex-end',
                        pointerEvents: 'none',
                        zIndex: 500
                    }}>
                        {player.hand.map((c, i) => {
                            // Hide card in hand if it's currently being animated (playing)
                            // Also keep a sent card hidden until the host's reply removes it from the hand.
                            const isBounceFlying = !!c.instanceId && pendingBounceIds.has(c.instanceId);
                            const isBeingPlayed = (playingCardAnim !== null && playingCardAnim.sourceIndex === i) ||
                                (!!echoPending?.cardId && c.instanceId === echoPending.cardId) ||
                                guestQueue.some(entry => entry.action.type === 'PLAY_CARD' && entry.sourceId === c.instanceId);
                            if (isBeingPlayed) {
                                return null; // Don't render this card - it's shown in the animation overlay
                            }

                            const handSize = player.hand.length;
                            let offsetX = 0;
                            let translateY = 0;
                            let rotate = 0;

                            if (!isHandExpanded) {
                                // Collapsed: Position from right end.
                                const maxSpacing = 45 * scale;
                                // We want to maintain RIGHT alignment relative to window edge.
                                // Rightmost Card Center X = ScreenWidth/2 + OffsetX
                                // We want Rightmost Card Right Edge <= WindowWidth - Margin

                                const rightEdgeMargin = 160 * scale; // INCREASED Margin to prevent clipping (User reported 2 cards clipped)
                                const cardHalfWidth = layout.cardW * scale / 2;

                                // Calculate the X coordinate of the rightmost card's center, relative to the screen's center (0)
                                // Screen Right Edge is at +window.innerWidth/2 relative to center.
                                const rightMostX = (window.innerWidth / 2) - rightEdgeMargin - cardHalfWidth;
                                // スマホ: 右端から山札の分だけ空けて並べる（リーダーには重ねない）
                                const fieldHalf = (window.innerWidth - layout.side * scale) / 2;
                                const compactRight = fieldHalf - (26 + layout.handW / 2) * scale;
                                const compactStep = Math.min(56 * scale, (compactRight + layout.handW / 2 * scale - 170 * scale - layout.handW * scale) / Math.max(1, handSize - 1));

                                // Calculate spacing based on available width.
                                // The available width for the hand is from the sidebar's right edge to the screen's right edge.
                                const availableWidthForHand = window.innerWidth - (340 * scale) - rightEdgeMargin;

                                // Calculate the total width the hand would occupy if using maxSpacing
                                const requiredWidthForMaxSpacing = (handSize - 1) * maxSpacing + (layout.cardW * scale);

                                let spacing = maxSpacing;
                                if (requiredWidthForMaxSpacing > availableWidthForHand) {
                                    // If maxSpacing makes the hand too wide, reduce spacing to fit
                                    spacing = (availableWidthForHand - (layout.cardW * scale)) / Math.max(1, handSize - 1);
                                }

                                // Calculate offsetX for each card, anchoring to the rightmost card
                                // offsetX(last) = rightMostX
                                offsetX = layout.compact ? compactRight - ((handSize - 1) - i) * compactStep : rightMostX - ((handSize - 1) - i) * spacing;
                                translateY = layout.compact ? layout.handH * scale * 0.2 : 0; // スマホ: 下を少し画面の外へ。コストと攻撃力・体力は見える
                                rotate = (i - (handSize - 1) / 2) * 3;
                            } else {
                                // Expanded: Center of screen
                                const maxSpacing = 100 * scale; // Reduced from 115 to make cards slightly closer
                                // Constrain total width to screen width minus padding
                                const availableWidth = window.innerWidth - (40 * scale);
                                const requiredWidthForMaxSpacing = (handSize - 1) * maxSpacing + (layout.cardW * scale);

                                let spacing = maxSpacing;
                                if (requiredWidthForMaxSpacing > availableWidth) {
                                    spacing = (availableWidth - (layout.cardW * scale)) / Math.max(1, handSize - 1);
                                }

                                offsetX = (i - (handSize - 1) / 2) * spacing;
                                if (layout.compact) {
                                    // スマホ: 左端から、右のターン終了の列の手前までを使って大きく並べる
                                    const field = window.innerWidth - layout.side * scale, area = field - (14 + layout.turnCol) * scale;
                                    const step = Math.min((layout.handW + 8) * scale, (area - layout.handW * scale) / Math.max(1, handSize - 1));
                                    const rowWidth = (handSize - 1) * step + layout.handW * scale;
                                    // 入る時はリーダーの真下の真ん中、入らない分だけ左へ寄せる
                                    const center = Math.min(field / 2, 14 * scale + area - rowWidth / 2);
                                    offsetX = center - field / 2 + (i - (handSize - 1) / 2) * step;
                                }
                                translateY = selectedHandIndex === i ? -8 * scale : 0; // 選択時の持ち上げ量（半分に）
                                // スマホ: 自分の体力と進化の玉が見える・つかめるよう、絵の下を少し画面の外へ出す
                                if (layout.compact) translateY = (layout.handH - layout.handShow) * scale + translateY / 2;
                                rotate = 0;
                            }


                            // 観戦で手札を見せない部屋: 裏のカード（中身も出せるかも分からない）
                            const isHiddenCard = isSpectatorHiddenCard(c);
                            const isPlayable = !isHiddenCard && canStartHandPlay(gameState, c);
                            // 今出すとネクロマンス・コンボ・連携などが発動する: 緑 → 黄緑で大きく光らせる
                            const isBonusReady = isPlayable && hasActivePlayBonus(gameState, currentPlayerId, c);

                            return (
                                <div
                                    key={c.instanceId}
                                    ref={el => {
                                        if (!c.instanceId) return;
                                        if (el) playerHandSlotRefs.current.set(c.instanceId, el);
                                        else playerHandSlotRefs.current.delete(c.instanceId);
                                    }}
                                    data-spx-hand={i}
                                    onMouseDown={(e) => {
                                        // Click to select/lift
                                        handleHandMouseDown(e, i); // Pass event to drag handler
                                        if (isHandExpanded) {
                                            // Toggle selection
                                            setSelectedHandIndex(i === selectedHandIndex ? null : i);
                                        }
                                    }}
                                    onTouchStart={(e) => {
                                        // Touch to select/lift (same as mouse)
                                        handleHandMouseDown(e, i);
                                        if (isHandExpanded) {
                                            setSelectedHandIndex(i === selectedHandIndex ? null : i);
                                        }
                                    }}
                                    style={{
                                        position: 'absolute',
                                        // The container is centered (left: 0, width: 100%, justifyContent: center)
                                        // So offsetX=0 means center of screen.
                                        left: '50%',
                                        bottom: 5 * scale, // Slightly higher to avoid cut-off
                                        // Mobile: smaller translateY on selection to avoid overlapping leader UI
                                        transform: `translateX(calc(-50% + ${offsetX}px)) translateY(${translateY}px) rotate(${rotate}deg) ${dragState?.sourceType === 'HAND' && dragState.sourceIndex === i ? 'scale(1.05) translateY(-10px)' : (isHandExpanded ? 'translateY(-3px)' : '')}`,
                                        transition: isBounceFlying
                                            ? 'none'
                                            : cancellingDragIndex === i
                                                ? 'all 0.3s ease-in' // Ease-in for falling animation
                                                : (dragState?.sourceType === 'HAND' && dragState.sourceIndex === i ? 'none' : 'all 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)'),
                                        zIndex: dragState?.sourceType === 'HAND' && dragState.sourceIndex === i ? 1000 : i + 100,
                                        // Mobile: larger cards (80x115) for better visibility
                                        width: (isMobile ? layout.handW : layout.cardW) * scale,
                                        height: (isMobile ? layout.handH : layout.cardH) * scale,
                                        pointerEvents: isBounceFlying ? 'none' : 'auto',
                                        opacity: isBounceFlying ? 0 : 1,
                                        cursor: isPlayable ? 'grab' : 'not-allowed'
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <ReservedBadge queue={reservations} cardId={c.instanceId} scale={scale} />
                                    <HandBonusGlow active={isBonusReady} isSpell={c.type === 'SPELL'} scale={isHandExpanded ? scale : scale * 0.5} />{/* たたんだ時は隣のカードにかぶるので細く */}
                                    {isHiddenCard ? (
                                        <img src={mySleeveImg} alt="" draggable={false} style={{
                                            width: '100%', height: '100%', objectFit: 'cover', display: 'block',
                                            borderRadius: 8 * scale, border: '1px solid rgba(203, 213, 224, 0.55)',
                                            boxShadow: '0 4px 10px rgba(0, 0, 0, 0.55)'
                                        }} />
                                    ) : <Card
                                        card={c}
                                        turnCount={gameState.turnCount}
                                        isMyTurn={gameState.activePlayerId === currentPlayerId}
                                        isPlayable={isPlayable} // Make sure Green Glow shows!
                                        isBonusReady={isBonusReady}
                                        isCostShort={!isHiddenCard && gameState.activePlayerId === currentPlayerId && c.cost > player.pp}
                                        scale={layout.compact ? scale * layout.handH / 130 : scale}
                                        variant={isMobile ? 'mobile-hand' : 'normal'}
                                        style={{
                                            width: (isMobile ? layout.handW : layout.cardW) * scale,
                                            height: (isMobile ? layout.handH : layout.cardH) * scale,
                                            boxShadow: (dragState?.sourceType === 'HAND' && dragState.sourceIndex === i) ? '0 0 40px rgba(49, 130, 206, 0.8)' : (isPlayable ? '0 0 15px rgba(40, 180, 100, 0.6)' : 'none')
                                        }}
                                    />}
                                </div>
                            );
                        })}
                    </div>

                    {/* 自分の手札・墓地・コンボ（スマホ） */}
                    {isMobile && (
                        <BattleCounters owner={player} fontSize={`${1.32 * scale}rem`} padding={`${6 * scale}px ${(layout.compact ? 11 : 14) * scale}px`} gap={(layout.compact ? 7 : 10) * scale} compactPadding={`${3 * scale}px ${(layout.compact ? 9 : 12) * scale}px`}
                            necromance={necromanceEffects.filter(e => e.playerId === currentPlayerId)}
                            style={{ position: 'absolute', bottom: (layout.compact ? layout.handShow + 98 : 200) * scale, left: (layout.compact ? 10 : 15) * scale, zIndex: 601 }} />
                    )}

                    {/* Play Button - Mobile only (PC uses unified container) - HAND cards only */}
                    {isMobile && !isSpectator && selectedCard && selectedCard.owner === 'PLAYER' && selectedCard.source === 'HAND' && isHandExpanded && (() => {
                        const logWidth = layout.compact ? 250 * scale : Math.max(140, 180 * scale);
                        const buttonGap = 4 * scale;
                        const buttonWidth = (logWidth - buttonGap) / 2;
                        const canPlay = canPlaySelectedHandCard(selectedCard.card);
                        return (
                            <div style={{ position: 'absolute', left: (layout.compact ? 10 : 15) * scale, bottom: (layout.compact ? layout.handShow + 14 : 135) * scale, zIndex: 600, pointerEvents: 'auto' }}>
                                <button
                                    disabled={!canPlay}
                                    onClick={(e) => { e.stopPropagation(); handleUseButtonClick(); }}
                                    className={canPlay ? 'play-button-active' : ''}
                                    style={{
                                        width: buttonWidth,
                                        background: canPlay ? 'linear-gradient(to bottom, #48bb78, #38a169)' : '#718096',
                                        color: 'white', border: '2px solid rgba(255,255,255,0.2)',
                                        padding: `${(layout.compact ? 10 : 5) * scale}px ${3 * scale}px`, borderRadius: 10 * scale,
                                        fontSize: `${(layout.compact ? 1.25 : 0.7) * scale}rem`, fontWeight: 'bold', cursor: canPlay ? 'pointer' : 'not-allowed',
                                        boxShadow: canPlay ? '0 0 12px rgba(72, 187, 120, 0.6)' : '0 4px 10px rgba(0,0,0,0.5)',
                                        textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                        transition: 'all 0.3s ease'
                                    }}
                                    onMouseDown={e => e.stopPropagation()}
                                >
                                    プレイ
                                    <div style={{ fontSize: `${(layout.compact ? 0.85 : 0.5) * scale}rem`, opacity: 0.8, marginTop: 1 }}>pp {selectedCard.card.cost}</div>
                                </button>
                                <style>{`
                                @keyframes playGlowPulse {
                                    0% { box-shadow: 0 0 10px rgba(72, 187, 120, 0.4); }
                                    50% { box-shadow: 0 0 25px rgba(72, 187, 120, 0.8); }
                                    100% { box-shadow: 0 0 10px rgba(72, 187, 120, 0.4); }
                                }
                                .play-button-active {
                                    animation: playGlowPulse 2s infinite ease-in-out;
                                }
                            `}</style>
                            </div>
                        );
                    })()}

                    {/* Evolution Buttons - Mobile only (PC uses unified container) - BOARD cards only */}
                    {isMobile && selectedCard && selectedCard.owner === 'PLAYER' && selectedCard.source === 'BOARD' && (() => {
                        const logWidth = layout.compact ? 250 * scale : Math.max(140, 180 * scale);
                        const buttonGap = 4 * scale;
                        const buttonWidth = (logWidth - buttonGap) / 2;
                        const selectedBoardCard = selectedCard.card;
                        const isAlreadyEvolved = selectedBoardCard?.hasEvolved;
                        const canEvolveNow = !isAlreadyEvolved && canEvolveUI;
                        const canSuperEvolveNow = !isAlreadyEvolved && canSuperEvolveUI;


                        const handleEvolveButtonClick = handleSelectedEvolveButton;

                        return (
                            <div style={{ position: 'absolute', left: (layout.compact ? 10 : 15) * scale, bottom: (layout.compact ? layout.handShow + 14 : 135) * scale, zIndex: 600, pointerEvents: 'auto', display: 'flex', gap: buttonGap }} onMouseDown={e => e.stopPropagation()}>
                                <button
                                    disabled={!canEvolveNow}
                                    onClick={(e) => { e.stopPropagation(); handleEvolveButtonClick(false); }}
                                    style={{
                                        width: buttonWidth,
                                        background: canEvolveNow ? 'linear-gradient(to bottom, #faf089, #d69e2e)' : '#718096',
                                        color: canEvolveNow ? '#1a202c' : 'white',
                                        border: '2px solid rgba(255,255,255,0.2)',
                                        padding: `${(layout.compact ? 10 : 5) * scale}px ${3 * scale}px`, borderRadius: 10 * scale,
                                        fontSize: `${(layout.compact ? 1.25 : 0.7) * scale}rem`, fontWeight: 'bold',
                                        cursor: canEvolveNow ? 'pointer' : 'not-allowed',
                                        boxShadow: canEvolveNow ? '0 0 12px rgba(250, 240, 137, 0.6)' : '0 4px 10px rgba(0,0,0,0.5)',
                                        textShadow: canEvolveNow ? '0 1px 1px rgba(255,255,255,0.3)' : '0 1px 2px rgba(0,0,0,0.5)',
                                        transition: 'all 0.3s ease'
                                    }}
                                >
                                    進化
                                    <div style={{ fontSize: `${(layout.compact ? 0.85 : 0.5) * scale}rem`, opacity: 0.8, marginTop: 1 }}>EP</div>
                                </button>
                                <button
                                    disabled={!canSuperEvolveNow}
                                    onClick={(e) => { e.stopPropagation(); handleEvolveButtonClick(true); }}
                                    style={{
                                        width: buttonWidth,
                                        background: canSuperEvolveNow ? 'linear-gradient(to bottom, #b794f4, #805ad5)' : '#718096',
                                        color: 'white',
                                        border: '2px solid rgba(255,255,255,0.2)',
                                        padding: `${(layout.compact ? 10 : 5) * scale}px ${3 * scale}px`, borderRadius: 10 * scale,
                                        fontSize: `${(layout.compact ? 1.25 : 0.7) * scale}rem`, fontWeight: 'bold',
                                        cursor: canSuperEvolveNow ? 'pointer' : 'not-allowed',
                                        boxShadow: canSuperEvolveNow ? '0 0 12px rgba(183, 148, 244, 0.6)' : '0 4px 10px rgba(0,0,0,0.5)',
                                        textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                        transition: 'all 0.3s ease'
                                    }}
                                >
                                    超進化
                                    <div style={{ fontSize: `${(layout.compact ? 0.85 : 0.5) * scale}rem`, opacity: 0.8, marginTop: 1 }}>SEP</div>
                                </button>
                            </div>
                        );
                    })()}

                    {/* Draw Animation Overlay - Show all cards simultaneously with X offset (with sleeve image) */}
                    {
                        drawAnimation && Array.from({ length: drawAnimation.count }, (_, idx) => {
                            const cardWidth = 80;
                            const cardGap = 20; // Gap between cards
                            const totalWidth = drawAnimation.count * cardWidth + (drawAnimation.count - 1) * cardGap;
                            const startOffset = -(totalWidth - cardWidth) / 2; // Center the group
                            const xOffset = startOffset + idx * (cardWidth + cardGap);
                            // Use player or opponent sleeve based on who is drawing
                            const sleeveImg = drawAnimation.isPlayer
                                ? mySleeveImg
                                : rivalSleeveImg;

                            return (
                                <div key={idx} style={{
                                    position: 'absolute',
                                    left: drawAnimation.isPlayer ? 'calc(100% - 90px)' : 90,
                                    top: drawAnimation.isPlayer ? 'calc(100% - 105px)' : 105,
                                    width: cardWidth, height: 110,
                                    borderRadius: 8,
                                    border: '2px solid white',
                                    overflow: 'hidden',
                                    // All cards animate together, just offset in X
                                    transform: `translateX(${xOffset}px)`,
                                    animation: `drawCard${drawAnimation.isPlayer ? 'Player' : 'Opponent'} ${DRAW_ANIMATION_DURATION}ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards`,
                                    zIndex: 9000 + idx,
                                    boxShadow: '0 0 10px rgba(255,255,255,0.5)'
                                }}>
                                    <img
                                        src={sleeveImg}
                                        alt="Card Back"
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                            (e.target as HTMLImageElement).parentElement!.style.background = 'repeating-linear-gradient(45deg, #2d3748, #2d3748 10px, #1a202c 10px, #1a202c 20px)';
                                        }}
                                    />
                                </div>
                            );
                        })
                    }
                    {/* Draw Animation Keyframes */}
                    <style>{`
                        @keyframes drawCardPlayer {
                            0% { opacity: 1; }
                            100% { transform: translate(-50vw, -100px) scale(0.5) rotate(-10deg); opacity: 0; }
                        }
                        @keyframes drawCardOpponent {
                            0% { opacity: 1; }
                            100% { transform: translate(50vw, 200px) scale(0.5) rotate(10deg); opacity: 0; }
                        }
                    `}</style>

                    {/* CLOSE RIGHT MAIN AREA HERE - Overlays follow outside to avoid Shake offset */}
                </div>

                {/* Evolve Drag Light Orb - REMOVED: 先端の光はSVGの白い光で統一（BOARDと同様） */}

                {/* FLOATING DAMAGE TEXT */}
                {
                    damageNumbers.map(d => (
                        <DamageNumber key={d.id} value={d.value} amount={d.amount} x={d.x} y={d.y} kind={d.kind} scale={scale} onComplete={() => setDamageNumbers(prev => prev.filter(p => p.id !== d.id))} />
                    ))
                }
                {
                    damageWhiteouts.map(id => (
                        <DamageWhiteout key={id} onComplete={() => setDamageWhiteouts(prev => prev.filter(p => p !== id))} />
                    ))
                }

                {/* ===== スタンプ選択UI（上半円・扇型）===== */}
                {isStampSelectorOpen && stampDragStartRef.current && (() => {
                    const centerX = stampDragStartRef.current.x;
                    const centerY = stampDragStartRef.current.y;
                    const innerRadius = 200; // リーダー枠の外側（内側をさらに外へ）
                    const outerRadius = 320; // 外側の半径
                    const stampCount = 8;
                    const anglePerStamp = 180 / stampCount; // 22.5度

                    // 扇型のSVGパスを生成する関数（角度は通常の数学座標系：右が0度、反時計回り）
                    // 上半円なので、180度（左）から0度（右）へ描画
                    const createArcPath = (startAngleDeg: number, endAngleDeg: number, inner: number, outer: number) => {
                        // 度をラジアンに変換
                        const startRad = startAngleDeg * Math.PI / 180;
                        const endRad = endAngleDeg * Math.PI / 180;

                        const x1 = Math.cos(startRad) * outer;
                        const y1 = -Math.sin(startRad) * outer; // Y軸反転（画面座標系）
                        const x2 = Math.cos(endRad) * outer;
                        const y2 = -Math.sin(endRad) * outer;
                        const x3 = Math.cos(endRad) * inner;
                        const y3 = -Math.sin(endRad) * inner;
                        const x4 = Math.cos(startRad) * inner;
                        const y4 = -Math.sin(startRad) * inner;

                        // 時計回りに描画するためsweep-flagを0に
                        return `M ${x1} ${y1} A ${outer} ${outer} 0 0 0 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 0 1 ${x4} ${y4} Z`;
                    };

                    return (
                        <div style={{
                            position: 'fixed',
                            left: centerX,
                            top: centerY,
                            zIndex: 2000,
                            pointerEvents: 'none',
                            animation: 'stampUIFadeIn 0.15s ease-out'
                        }}>
                            <svg
                                width={outerRadius * 2 + 20}
                                height={outerRadius + 20}
                                style={{
                                    position: 'absolute',
                                    left: -(outerRadius + 10),
                                    top: -(outerRadius + 10), // 上方向に配置（半円が上に表示される）
                                    overflow: 'visible'
                                }}
                            >
                                {/* 原点をSVGの下辺中央に配置（上半円を描画するため） */}
                                <g transform={`translate(${outerRadius + 10}, ${outerRadius + 10})`}>
                                    {/* 8つの扇型スタンプエリア（左から右へ：180度→0度）*/}
                                    {STAMP_DEFINITIONS.map((stamp, index) => {
                                        // 左端（180度）から右端（0度）へ配置
                                        const startAngle = 180 - index * anglePerStamp;
                                        const endAngle = startAngle - anglePerStamp;
                                        const isHovered = hoveredStampId === stamp.id;
                                        const midAngle = (startAngle + endAngle) / 2;
                                        const midRad = midAngle * Math.PI / 180;
                                        const imgRadius = (innerRadius + outerRadius) / 2;
                                        const imgX = Math.cos(midRad) * imgRadius;
                                        const imgY = -Math.sin(midRad) * imgRadius; // Y軸反転
                                        const imgSize = 85; // スタンプ画像サイズ（スペースに合わせて大きく）

                                        return (
                                            <g key={stamp.id}>
                                                {/* 扇型の背景 */}
                                                <path
                                                    d={createArcPath(startAngle, endAngle, innerRadius, outerRadius)}
                                                    fill={isHovered ? 'rgba(255, 215, 0, 0.4)' : 'rgba(0, 0, 0, 0.7)'}
                                                    stroke={isHovered ? '#ffd700' : 'rgba(255, 255, 255, 0.3)'}
                                                    strokeWidth={isHovered ? 3 : 1}
                                                    style={{ transition: 'all 0.1s ease-out' }}
                                                />
                                                {/* スタンプ画像（clipPathで円形にクリップ） */}
                                                <defs>
                                                    <clipPath id={`stampClip-${stamp.id}`}>
                                                        <circle cx={imgX} cy={imgY} r={imgSize / 2} />
                                                    </clipPath>
                                                </defs>
                                                <image
                                                    href={getAssetUrl(getStampImagePath(stamp.id, currentPlayerClass))}
                                                    x={imgX - imgSize / 2}
                                                    y={imgY - imgSize / 2}
                                                    width={imgSize}
                                                    height={imgSize}
                                                    clipPath={`url(#stampClip-${stamp.id})`}
                                                    style={{
                                                        transform: isHovered ? `scale(1.15)` : 'scale(1)',
                                                        transformOrigin: `${imgX}px ${imgY}px`,
                                                        transition: 'transform 0.1s ease-out'
                                                    }}
                                                />
                                                {/* 円形の枠線 */}
                                                <circle
                                                    cx={imgX}
                                                    cy={imgY}
                                                    r={imgSize / 2}
                                                    fill="none"
                                                    stroke={isHovered ? '#ffd700' : 'rgba(255, 255, 255, 0.5)'}
                                                    strokeWidth={isHovered ? 2 : 1}
                                                />
                                            </g>
                                        );
                                    })}
                                </g>
                            </svg>

                            <style>{`
                                @keyframes stampUIFadeIn {
                                    from { opacity: 0; transform: scale(0.8); }
                                    to { opacity: 1; transform: scale(1); }
                                }
                            `}</style>
                        </div>
                    );
                })()}

                {/* ===== スタンプ表示 ===== */}
                {displayedStamp && (
                    <div key={displayedStamp.timestamp} style={{
                        position: 'fixed',
                        left: '50%',
                        top: '40%',
                        transform: 'translate(-50%, -50%)',
                        zIndex: 2500,
                        pointerEvents: 'none',
                        animation: 'stampDisplay 3s ease-out forwards'
                    }}>
                        <div style={{
                            width: 250,
                            height: 250,
                            borderRadius: 20,
                            overflow: 'hidden',
                            boxShadow: '0 0 40px rgba(0,0,0,0.5), 0 0 60px rgba(255,255,255,0.2)',
                            border: '4px solid rgba(255,255,255,0.3)'
                        }}>
                            <img
                                src={getAssetUrl(getStampImagePath(displayedStamp.stampId, displayedStamp.playerClass))}
                                alt=""
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                        </div>

                        {/* 送信者表示（相手のスタンプの場合） */}
                        {displayedStamp.playerId !== currentPlayerId && (
                            <div style={{
                                position: 'absolute',
                                bottom: -30,
                                left: '50%',
                                transform: 'translateX(-50%)',
                                background: 'rgba(0,0,0,0.7)',
                                padding: '5px 15px',
                                borderRadius: 15,
                                color: '#fff',
                                fontSize: '0.9rem',
                                whiteSpace: 'nowrap'
                            }}>
                                相手
                            </div>
                        )}

                        <style>{`
                            @keyframes stampDisplay {
                                0% { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }
                                10% { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }
                                20% { transform: translate(-50%, -50%) scale(1); }
                                80% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
                                100% { opacity: 0; transform: translate(-50%, -50%) scale(0.9); }
                            }
                        `}</style>
                    </div>
                )}

                {/* SVG Overlay for Dragging Arrow - Now uses game coordinates */}
                <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 1000 }}>
                    {dragState && (dragState.sourceType === 'BOARD' || dragState.sourceType === 'EVOLVE') && (
                        <>
                            <defs>
                                {/* Cyan glow filter for attack line - SourceGraphic removed to avoid sharp edge */}
                                <filter id="cyanGlow" x="-100%" y="-100%" width="300%" height="300%">
                                    <feGaussianBlur stdDeviation="10" result="blur1" />
                                    <feFlood floodColor="rgba(100, 200, 255, 0.7)" result="color1" />
                                    <feComposite in="color1" in2="blur1" operator="in" result="glow1" />
                                    <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur2" />
                                    <feFlood floodColor="rgba(150, 220, 255, 0.5)" result="color2" />
                                    <feComposite in="color2" in2="blur2" operator="in" result="glow2" />
                                    <feMerge>
                                        <feMergeNode in="glow1" />
                                        <feMergeNode in="glow2" />
                                    </feMerge>
                                </filter>
                                {/* Yellow glow filter for evolution - stronger blur to hide endpoint */}
                                <filter id="yellowGlow" x="-100%" y="-100%" width="300%" height="300%">
                                    <feGaussianBlur stdDeviation="10" result="blur1" />
                                    <feFlood floodColor="rgba(255, 255, 50, 0.7)" result="color1" />
                                    <feComposite in="color1" in2="blur1" operator="in" result="glow1" />
                                    <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur2" />
                                    <feFlood floodColor="rgba(255, 240, 100, 0.5)" result="color2" />
                                    <feComposite in="color2" in2="blur2" operator="in" result="glow2" />
                                    <feMerge>
                                        <feMergeNode in="glow1" />
                                        <feMergeNode in="glow2" />
                                    </feMerge>
                                </filter>
                                {/* Soft white glow filter for drag endpoint - stronger blur and opacity */}
                                <filter id="softWhiteGlow" x="-300%" y="-300%" width="700%" height="700%">
                                    <feGaussianBlur stdDeviation="20" result="blur" />
                                    <feFlood floodColor="rgba(255, 255, 255, 0.9)" result="color" />
                                    <feComposite in="color" in2="blur" operator="in" result="glow" />
                                    <feMerge>
                                        <feMergeNode in="glow" />
                                        <feMergeNode in="glow" />
                                        <feMergeNode in="glow" />
                                    </feMerge>
                                </filter>
                                {/* Inner core glow - weaker blur for center */}
                                <filter id="innerCoreGlow" x="-100%" y="-100%" width="300%" height="300%">
                                    <feGaussianBlur stdDeviation="4" result="blur" />
                                    <feFlood floodColor="rgba(255, 255, 255, 0.8)" result="color" />
                                    <feComposite in="color" in2="blur" operator="in" result="glow" />
                                    <feMerge>
                                        <feMergeNode in="glow" />
                                    </feMerge>
                                </filter>
                                {/* Colored glow filter for endpoint ball - preserves source color with blur */}
                                <filter id="coloredBallGlow" x="-150%" y="-150%" width="400%" height="400%">
                                    <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
                                    <feMerge>
                                        <feMergeNode in="blur" />
                                        <feMergeNode in="blur" />
                                    </feMerge>
                                </filter>
                                {/* Light particle glow - weaker blur */}
                                <filter id="particleGlow" x="-100%" y="-100%" width="300%" height="300%">
                                    <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur" />
                                    <feMerge>
                                        <feMergeNode in="blur" />
                                        <feMergeNode in="SourceGraphic" />
                                    </feMerge>
                                </filter>
                                {/* Purple glow filter for super evolution - stronger blur to hide endpoint */}
                                <filter id="purpleGlow" x="-100%" y="-100%" width="300%" height="300%">
                                    <feGaussianBlur stdDeviation="10" result="blur1" />
                                    <feFlood floodColor="rgba(183, 148, 244, 0.7)" result="color1" />
                                    <feComposite in="color1" in2="blur1" operator="in" result="glow1" />
                                    <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur2" />
                                    <feFlood floodColor="rgba(200, 170, 255, 0.5)" result="color2" />
                                    <feComposite in="color2" in2="blur2" operator="in" result="glow2" />
                                    <feMerge>
                                        <feMergeNode in="glow1" />
                                        <feMergeNode in="glow2" />
                                    </feMerge>
                                </filter>
                            </defs>
                            {/* Attack/Board drag: Cyan glowing line (no arrow) */}
                            {dragState.sourceType === 'BOARD' && (
                                <>
                                    {/* Outer glow layer - strokeLinecap="butt" to avoid ball at endpoint */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke="rgba(100, 200, 255, 0.3)"
                                        strokeWidth="20"
                                        strokeLinecap="butt"
                                        filter="url(#cyanGlow)"
                                    />
                                    {/* Middle glow layer */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke="rgba(150, 220, 255, 0.5)"
                                        strokeWidth="10"
                                        strokeLinecap="butt"
                                    />
                                    {/* Core bright line */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke="rgba(200, 240, 255, 0.9)"
                                        strokeWidth="4"
                                        strokeLinecap="butt"
                                    />
                                    {/* Innermost white core */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke="rgba(255, 255, 255, 1)"
                                        strokeWidth="2"
                                        strokeLinecap="butt"
                                    />
                                </>
                            )}
                            {/* Evolve drag: Glowing light line (yellow for EP, purple for SEP) */}
                            {dragState.sourceType === 'EVOLVE' && (
                                <>
                                    {/* Outer glow layer - same opacity as BOARD (0.3) */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke={(dragState as any).useSep ? 'rgba(159, 122, 234, 0.3)' : 'rgba(236, 201, 75, 0.3)'}
                                        strokeWidth="20"
                                        strokeLinecap="butt"
                                        filter={(dragState as any).useSep ? 'url(#purpleGlow)' : 'url(#yellowGlow)'}
                                    />
                                    {/* Middle glow layer - no filter, same as BOARD */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke={(dragState as any).useSep ? 'rgba(183, 148, 244, 0.5)' : 'rgba(246, 224, 94, 0.5)'}
                                        strokeWidth="10"
                                        strokeLinecap="butt"
                                    />
                                    {/* Core bright line - no filter, same as BOARD */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke={(dragState as any).useSep ? 'rgba(214, 188, 250, 0.9)' : 'rgba(250, 240, 137, 0.9)'}
                                        strokeWidth="4"
                                        strokeLinecap="butt"
                                    />
                                    {/* Innermost white core */}
                                    <path
                                        d={getArrowPath()}
                                        fill="none"
                                        stroke="rgba(255, 255, 255, 1)"
                                        strokeWidth="2"
                                        strokeLinecap="butt"
                                    />
                                </>
                            )}
                            {/* 根本の光 - より目立つように */}
                            {(dragState.sourceType === 'BOARD' || dragState.sourceType === 'EVOLVE') && (
                                <>
                                    <circle
                                        cx={dragState.startX}
                                        cy={dragState.startY}
                                        r="15"
                                        fill="rgba(255, 255, 255, 0.3)"
                                        filter="url(#softWhiteGlow)"
                                    />
                                    <circle
                                        cx={dragState.startX}
                                        cy={dragState.startY}
                                        r="8"
                                        fill="rgba(255, 255, 255, 0.4)"
                                        filter="url(#softWhiteGlow)"
                                    />
                                </>
                            )}
                            {/* 先端の白い光 - 線の太さに合わせたサイズ */}
                            {(dragState.sourceType === 'BOARD' || dragState.sourceType === 'EVOLVE') && (
                                <>
                                    {/* 外側の拡散光 */}
                                    <circle
                                        cx={dragState.currentX}
                                        cy={dragState.currentY}
                                        r="18"
                                        fill="rgba(255, 255, 255, 0.25)"
                                        filter="url(#softWhiteGlow)"
                                    />
                                    {/* 中間の光 */}
                                    <circle
                                        cx={dragState.currentX}
                                        cy={dragState.currentY}
                                        r="8"
                                        fill="rgba(255, 255, 255, 0.35)"
                                        filter="url(#softWhiteGlow)"
                                    />
                                    {/* 中心の明るい光 - より小さく内側に、ぼかし弱め */}
                                    <circle
                                        cx={dragState.currentX}
                                        cy={dragState.currentY}
                                        r="3"
                                        fill="rgba(255, 255, 255, 0.7)"
                                        filter="url(#innerCoreGlow)"
                                    />
                                </>
                            )}
                            {/* パーティクル（軽いグロー付き） */}
                            {dragParticles.map(p => {
                                const particleColor = dragState.sourceType === 'EVOLVE'
                                    ? (dragState.useSep
                                        ? `rgba(230, 220, 255, ${p.opacity})` // 薄紫系
                                        : `rgba(255, 255, 230, ${p.opacity})`) // 薄黄色系
                                    : `rgba(220, 245, 255, ${p.opacity})`; // 薄水色系
                                return (
                                    <circle
                                        key={p.id}
                                        cx={p.x}
                                        cy={p.y}
                                        r={p.radius}
                                        fill={particleColor}
                                        filter="url(#particleGlow)"
                                    />
                                );
                            })}
                        </>
                    )}
                </svg>

                {/* ターン終了ボタンのクリックエフェクト */}
                {endTurnEffect && (
                    <svg
                        style={{
                            position: 'fixed',
                            top: 0,
                            left: 0,
                            width: '100vw',
                            height: '100dvh',
                            pointerEvents: 'none',
                            zIndex: 99999
                        }}
                    >
                        <defs>
                            <filter id="endTurnGlow" x="-100%" y="-100%" width="300%" height="300%">
                                <feGaussianBlur stdDeviation="6" result="blur" />
                                <feFlood floodColor="rgba(255, 186, 60, 0.85)" result="color" />
                                <feComposite in="color" in2="blur" operator="in" result="glow" />
                                <feMerge>
                                    <feMergeNode in="glow" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        </defs>
                        {/* 拡散する光の輪（金系） */}
                        <circle
                            cx={endTurnEffect.x}
                            cy={endTurnEffect.y}
                            r={endTurnEffect.ringRadius}
                            fill="none"
                            stroke={`rgba(255, 224, 130, ${Math.max(0, 1 - endTurnEffect.ringRadius / 120) * 0.88})`}
                            strokeWidth="4"
                            filter="url(#endTurnGlow)"
                        />
                        <circle
                            cx={endTurnEffect.x}
                            cy={endTurnEffect.y}
                            r={endTurnEffect.ringRadius * 0.8}
                            fill="none"
                            stroke={`rgba(255, 248, 220, ${Math.max(0, 1 - endTurnEffect.ringRadius / 120) * 0.65})`}
                            strokeWidth="2"
                        />
                        {/* 中央の光 */}
                        <circle
                            cx={endTurnEffect.x}
                            cy={endTurnEffect.y}
                            r={20}
                            fill={`rgba(255, 244, 200, ${Math.max(0, 1 - endTurnEffect.ringRadius / 120) * 0.85})`}
                        />
                        {/* パーティクル */}
                        {endTurnEffect.particles.map(p => (
                            <circle
                                key={p.id}
                                cx={p.x}
                                cy={p.y}
                                r={4}
                                fill={`rgba(255, 232, 150, ${p.opacity * 0.85})`}
                            />
                        ))}
                    </svg>
                )}

                {landedCard && (
                    <div aria-hidden style={{ position: 'absolute', left: landedCard.x - layout.cardW * scale / 2, top: landedCard.y - layout.cardH * scale / 2, zIndex: 11, pointerEvents: 'none' }}>
                        <Card card={landedCard.card} isOnBoard={true} suppressPassives={!landedCard.hold} isLightMode={isLightMode} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale } as React.CSSProperties} />
                    </div>
                )}
                {/* 切り札の登場演出 */}
                {playingCardAnim && entrance && (
                    <EntranceFx
                        key={`entrance-${playingCardAnim.card.instanceId}`}
                        theme={entrance}
                        start={{ x: playingCardAnim.startX, y: playingCardAnim.startY }}
                        near={{ x: window.innerWidth / 2, y: window.innerHeight / 2 }}
                        land={{ x: playingCardAnim.finalX!, y: playingCardAnim.finalY! }}
                        width={layout.cardW * scale}
                        height={layout.cardH * scale}
                        light={isLightMode}
                        passThrough={playingCardAnim.own}
                        face={<Card card={playingCardAnim.card} isOnBoard={true} suppressPassives={true} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale } as React.CSSProperties} />}
                        back={<img src={playingCardAnim.own ? mySleeveImg : rivalSleeveImg} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 }} />}
                        onBurst={before => { const tier = before ? 2 : ENTRANCE_SHAKE[entrance]; if (tier) triggerShake(tier); }}
                        onReveal={() => {
                            entranceVoicedRef.current = playingCardAnim;
                            playCardVoice(playingCardAnim.card, 'play', audioSettingsRef.current);
                        }}
                        onDone={skipped => {
                            if (skipped) stopSe(entranceSe(entrance));
                            setLandedCard({ card: playingCardAnim.card, own: playingCardAnim.own, x: playingCardAnim.finalX!, y: playingCardAnim.finalY! });
                            finishCardAnimation(playingCardAnim);
                        }}
                    />
                )}

                {/* Play Card Animation Overlay - Now uses game coordinates */}
                {
                    playingCardAnim && !entrance && (
                        <div style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 9999,
                            pointerEvents: playingCardAnim.own ? 'none' : 'auto', // 自分のカードの間は、次の操作を予約できる
                            background: 'rgba(0,0,0,0.5)',
                            perspective: '1200px' // Perspective on parent container
                        }}>
                            <style>{`
                                @keyframes playCardSequence {
                                    ${playingCardAnim.finalX !== undefined ? `
                                    /* Phase 1: Start at hand position (0%) */
                                    0% {
                                        transform: translate(${playingCardAnim.startX - playingCardAnim.targetX}px, ${playingCardAnim.startY - playingCardAnim.targetY}px) translate(-50%, -50%) scale(1.0) rotateY(0deg);
                                        opacity: 1;
                                        animation-timing-function: linear;
                                    }
                                    /* Phase 1b: Mid-rotation during move (12.5%) - CRITICAL: explicit 180deg to force rotation direction */
                                    12.5% {
                                        transform: translate(${(playingCardAnim.startX - playingCardAnim.targetX) * 0.5}px, ${(playingCardAnim.startY - playingCardAnim.targetY) * 0.5}px) translate(-50%, -50%) scale(1.5) rotateY(180deg);
                                        opacity: 1;
                                        animation-timing-function: linear;
                                    }
                                    /* Phase 2: Arrive at center with rotation complete (25%) */
                                    25% {
                                        transform: translate(-50%, -50%) scale(1.8) rotateY(360deg);
                                        opacity: 1;
                                        animation-timing-function: ease-out;
                                    }
                                    /* Phase 3: Hold at center (25%-80%) */
                                    80% {
                                        transform: translate(-50%, -50%) scale(2.4) rotateY(360deg);
                                        opacity: 1;
                                    }
                                    /* Phase 4: Move to board position (80%-100%) */
                                    100% {
                                        transform: translate(calc(-50% + ${playingCardAnim.finalX - playingCardAnim.targetX}px), calc(-50% + ${playingCardAnim.finalY! - playingCardAnim.targetY}px)) scale(1.0) rotateY(360deg);
                                        opacity: 1;
                                    }
                                    ` : `
                                    /* Spell: Move to center while rotating, then fade */
                                    0% {
                                        transform: translate(${playingCardAnim.startX - playingCardAnim.targetX}px, ${playingCardAnim.startY - playingCardAnim.targetY}px) translate(-50%, -50%) scale(1.0) rotateY(0deg);
                                        opacity: 1;
                                        animation-timing-function: linear;
                                    }
                                    /* Mid-rotation during move (15%) - CRITICAL: explicit 180deg */
                                    15% {
                                        transform: translate(${(playingCardAnim.startX - playingCardAnim.targetX) * 0.5}px, ${(playingCardAnim.startY - playingCardAnim.targetY) * 0.5}px) translate(-50%, -50%) scale(1.7) rotateY(180deg);
                                        opacity: 1;
                                        animation-timing-function: linear;
                                    }
                                    30% {
                                        transform: translate(-50%, -50%) scale(2.2) rotateY(360deg);
                                        opacity: 1;
                                        animation-timing-function: ease-out;
                                    }
                                    80% {
                                        transform: translate(-50%, -50%) scale(2.4) rotateY(360deg);
                                        opacity: 1;
                                    }
                                    100% {
                                        transform: translate(-50%, -50%) scale(3.0) rotateY(360deg);
                                        opacity: 0;
                                    }
                                    `}
                                }
                                @keyframes playSpellSequence {
                                    /* Move from hand to center while rotating (0-30%) */
                                    0% {
                                        transform: translate(${playingCardAnim.startX - playingCardAnim.targetX}px, ${playingCardAnim.startY - playingCardAnim.targetY}px) translate(-50%, -50%) scale(1.0) rotateY(0deg);
                                        opacity: 1;
                                        animation-timing-function: linear;
                                    }
                                    /* Mid-rotation during move (15%) - CRITICAL: explicit 180deg to force rotation direction */
                                    15% {
                                        transform: translate(${(playingCardAnim.startX - playingCardAnim.targetX) * 0.5}px, ${(playingCardAnim.startY - playingCardAnim.targetY) * 0.5}px) translate(-50%, -50%) scale(1.7) rotateY(180deg);
                                        opacity: 1;
                                        filter: brightness(1);
                                        animation-timing-function: linear;
                                    }
                                    /* Arrive at center with rotation complete (30%) */
                                    30% {
                                        transform: translate(-50%, -50%) scale(2.2) rotateY(360deg);
                                        opacity: 1;
                                        filter: brightness(1);
                                        animation-timing-function: ease-out;
                                    }
                                    /* Hold at center (30%-75%) */
                                    75% {
                                        transform: translate(-50%, -50%) scale(2.4) rotateY(360deg);
                                        opacity: 1;
                                        filter: brightness(1.2);
                                    }
                                    /* Fade out (75%-100%) */
                                    100% {
                                        transform: translate(-50%, -50%) scale(3.0) rotateY(360deg);
                                        opacity: 0;
                                        filter: brightness(3);
                                    }
                                }
                                .play-card-flipper {
                                    transform-style: preserve-3d !important;
                                }
                                .play-card-front, .play-card-back {
                                    backface-visibility: hidden !important;
                                    -webkit-backface-visibility: hidden !important;
                                    position: absolute;
                                    width: 100%;
                                    height: 100%;
                                }
                                .play-card-back {
                                    transform: rotateY(180deg) translateZ(1px);
                                }
                            `}</style>
                            {/* 3D Flip Card Container - This element receives the animation */}
                            <div
                                className="play-card-flipper"
                                onAnimationEnd={event => {
                                    if (event.target === event.currentTarget) finishCardAnimation(playingCardAnim);
                                }}
                                style={{
                                    position: 'absolute',
                                    left: playingCardAnim.targetX,
                                    top: playingCardAnim.targetY,
                                    width: layout.cardW * scale,
                                    height: layout.cardH * scale,
                                    transformStyle: 'preserve-3d',
                                    animation: playingCardAnim.card.type === 'SPELL'
                                        ? 'playSpellSequence 1s forwards'
                                        : 'playCardSequence 0.8s forwards'
                                }}
                            >
                                {/* Front Face - Card */}
                                <div
                                    className="play-card-front"
                                >
                                    <Card card={playingCardAnim.card} isOnBoard={true} suppressPassives={true} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale, boxShadow: '0 0 50px rgba(255,215,0,0.8)' } as React.CSSProperties} />
                                </div>
                                {/* Back Face - Sleeve Image */}
                                <div
                                    className="play-card-back"
                                    style={{
                                        borderRadius: 12,
                                        boxShadow: '0 0 50px rgba(255,215,0,0.8)',
                                        overflow: 'hidden'
                                    }}
                                >
                                    <img
                                        src={playingCardAnim.own ? mySleeveImg : rivalSleeveImg}
                                        alt="Card Sleeve"
                                        style={{
                                            width: '100%',
                                            height: '100%',
                                            objectFit: 'cover',
                                            borderRadius: 12
                                        }}
                                        onError={(e) => {
                                            // Fallback to gradient if image fails to load
                                            const target = e.target as HTMLImageElement;
                                            target.style.display = 'none';
                                            if (target.parentElement) {
                                                target.parentElement.style.background = 'linear-gradient(135deg, #1e3a5f 0%, #0d1b2a 50%, #1e3a5f 100%)';
                                            }
                                        }}
                                    />
                                </div>
                                {playingCardAnim.card.type === 'SPELL' && (
                                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                                        <SparkleBurst x={0} y={0} />
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                }

                {/* --- Bounce Return 3D Animation Overlay --- */}
                {bounceAnims.length > 0 && (
                    <div
                        data-bounce-overlay=""
                        style={{ position: 'absolute', inset: 0, zIndex: 9500, pointerEvents: 'none', perspective: '1200px', overflow: 'hidden' }}
                    >
                        <style>{`
                            @keyframes bounceCardFlight {
                                0% {
                                    transform: translate(var(--bx0), var(--by0)) translate(-50%, -50%) scale(1) rotateY(0deg);
                                    opacity: 1;
                                    animation-timing-function: linear;
                                }
                                20% {
                                    transform: translate(calc((var(--bx0) + var(--bmx)) * 0.5), calc((var(--by0) + var(--bmy)) * 0.5)) translate(-50%, -50%) scale(1.32) rotateY(180deg);
                                    opacity: 1;
                                    animation-timing-function: linear;
                                }
                                40% {
                                    transform: translate(var(--bmx), var(--bmy)) translate(-50%, -50%) scale(1.55) rotateY(360deg);
                                    opacity: 1;
                                    animation-timing-function: ease-out;
                                }
                                64% {
                                    transform: translate(var(--bmx), var(--bmy)) translate(-50%, -50%) scale(1.6) rotateY(360deg);
                                    opacity: 1;
                                    animation-timing-function: cubic-bezier(0.35, 0, 0.25, 1);
                                }
                                92% {
                                    transform: translate(var(--bex), var(--bey)) translate(-50%, -50%) scale(0.45) rotateY(360deg);
                                    opacity: 0.92;
                                }
                                100% {
                                    transform: translate(var(--bex), var(--bey)) translate(-50%, -50%) scale(0.35) rotateY(360deg);
                                    opacity: 0;
                                }
                            }
                        `}</style>
                        {bounceAnims.map(item => (
                            <div
                                key={item.key}
                                data-bounce-card={item.instanceId}
                                onAnimationEnd={e => {
                                    if (e.target === e.currentTarget) finishBounceAnim(item.key);
                                }}
                                style={{
                                    position: 'absolute',
                                    left: 0,
                                    top: 0,
                                    width: layout.cardW * scale,
                                    height: layout.cardH * scale,
                                    transformStyle: 'preserve-3d',
                                    animation: 'bounceCardFlight 1.15s forwards',
                                    '--bx0': `${item.startX}px`,
                                    '--by0': `${item.startY}px`,
                                    '--bmx': `${item.midX}px`,
                                    '--bmy': `${item.midY}px`,
                                    '--bex': `${item.endX}px`,
                                    '--bey': `${item.endY}px`,
                                } as React.CSSProperties}
                            >
                                <div className="play-card-front" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', position: 'absolute', inset: 0 }}>
                                    {item.hidden ? (
                                        <img src={item.own ? mySleeveImg : rivalSleeveImg} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 * scale, boxShadow: '0 0 36px rgba(125,211,252,0.85)' }} />
                                    ) : (
                                        <Card
                                            card={item.card}
                                            isOnBoard={true}
                                            suppressPassives={true}
                                            scale={scale * layout.cardZoom}
                                            style={{ width: layout.cardW * scale, height: layout.cardH * scale, boxShadow: '0 0 42px rgba(125,211,252,0.85), 0 0 18px rgba(255,215,100,0.65)' } as React.CSSProperties}
                                        />
                                    )}
                                </div>
                                <div
                                    className="play-card-back"
                                    style={{
                                        backfaceVisibility: 'hidden',
                                        WebkitBackfaceVisibility: 'hidden',
                                        position: 'absolute',
                                        inset: 0,
                                        transform: 'rotateY(180deg) translateZ(1px)',
                                        borderRadius: 12 * scale,
                                        overflow: 'hidden',
                                        boxShadow: '0 0 36px rgba(125,211,252,0.85)',
                                    }}
                                >
                                    <img src={item.own ? mySleeveImg : rivalSleeveImg} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 * scale }} />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* --- Card Generation Animation Overlay - Multiple cards with X offset --- */}
                {
                    animatingCards.length > 0 && animatingCards.map((animCard, idx) => (
                        <div key={idx} style={{
                            position: 'absolute',
                            left: animCard.status === 'FLY' && animCard.targetX !== undefined
                                ? animCard.targetX
                                : window.innerWidth / 2 + animCard.xOffset,
                            top: animCard.status === 'FLY' && animCard.targetY !== undefined
                                ? animCard.targetY
                                : window.innerHeight / 2,
                            transform: animCard.status === 'APPEAR'
                                ? 'translate(-50%, -50%) scale(1.2)'
                                : 'translate(-50%, -50%) scale(0.2)', // Shrink to hand
                            zIndex: 7000 + idx,
                            pointerEvents: 'none',
                            transition: animCard.status === 'FLY'
                                ? 'all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)'
                                : 'none',
                            opacity: animCard.status === 'FLY' ? 0.3 : 1, // Fade out as it reaches hand
                            animation: animCard.status === 'APPEAR' ? 'cardAppear 0.8s ease-out' : undefined
                        }}>
                            <Card card={animCard.card as any} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} />
                        </div>
                    ))
                }
                {/* Card Appear Animation Keyframes */}
                <style>{`
                    @keyframes cardAppear {
                        0% { transform: translate(-50%, -50%) scale(0) rotate(-10deg); opacity: 0; }
                        50% { transform: translate(-50%, -50%) scale(1.3) rotate(5deg); opacity: 1; }
                        100% { transform: translate(-50%, -50%) scale(1.2) rotate(0deg); opacity: 1; }
                    }
                `}</style>

                {/* --- Active Effects (Now using cached coordinates) --- */}
                {
                    activeEffects.map(effect => (
                        effect.type === 'BUFF' ? (
                            <BuffEffectVisual
                                key={effect.key}
                                x={effect.x}
                                y={effect.y}
                                atkBuff={effect.atkBuff ?? 0}
                                hpBuff={effect.hpBuff ?? 0}
                                scale={scale}
                                onComplete={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))}
                            />
                        ) : effect.type === 'HITFLASH' ? (
                            <ImpactFlash
                                key={effect.key}
                                x={effect.x}
                                y={effect.y}
                                tier={effect.tier ?? 2}
                                scale={scale}
                                onComplete={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))}
                            />
                        ) : effect.type === 'REVIVE' ? (
                            <FxWait key={effect.key} ms={REVIVE_MS - 350} onComplete={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))} />
                        ) : effect.type === 'DARK_CUT' || effect.type === 'SPACE_CUT' ? (
                            <CutFx
                                key={effect.key}
                                theme={effect.type}
                                targets={effect.targets!.map(target => {
                                    const card = [...visualPlayerBoard, ...visualOpponentBoard].find(c => c && c.instanceId === target.id && !c.isDying);
                                    return { ...target, face: card ? <Card card={card} isOnBoard={true} suppressPassives={true} scale={scale * layout.cardZoom} style={{ width: layout.cardW * scale, height: layout.cardH * scale }} /> : null };
                                })}
                                width={layout.cardW * scale}
                                height={layout.cardH * scale}
                                light={isLightMode}
                                onEnd={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))}
                            />
                        ) : effect.type === 'CLEAVE' ? (
                            <CardCleave
                                key={effect.key}
                                x={effect.x}
                                y={effect.y}
                                width={effect.w!}
                                height={effect.h!}
                                image={effect.image}
                                cut={effect.cut!}
                                scale={scale}
                                light={isLightMode}
                                onComplete={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))}
                            />
                        ) : effect.type === 'SHATTER' ? (
                            <CardShatter
                                key={effect.key}
                                x={effect.x}
                                y={effect.y}
                                width={effect.w ?? layout.cardW * scale}
                                height={effect.h ?? layout.cardH * scale}
                                image={effect.image}
                                seed={effect.seed ?? String(effect.key)}
                                scale={scale}
                                light={isLightMode}
                                onComplete={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))}
                            />
                        ) : (
                            <AttackEffect
                                key={effect.key}
                                type={effect.type}
                                x={effect.x}
                                y={effect.y}
                                onComplete={() => setActiveEffects(prev => prev.filter(e => e.key !== effect.key))}
                                audioSettings={audioSettings}
                                scale={scale}
                                sizeMul={effect.sizeMul}
                                loud={effect.loud}
                                light={isLightMode}
                            />
                        )
                    ))
                }

                {/* --- Evolution Animation Overlay --- */}
                {
                    evolveAnimation && (
                        <EvolutionAnimation
                            card={evolveAnimation.card}
                            evolvedImageUrl={evolveAnimation.evolvedImageUrl}
                            startX={evolveAnimation.startX}
                            startY={evolveAnimation.startY}
                            phase={evolveAnimation.phase}
                            onPhaseChange={handleEvolvePhaseChange}
                            onShake={() => triggerShake()}
                            useSep={evolveAnimation.useSep}
                            playSE={playSE}
                            scale={scale} // Pass scale
                            isLightMode={isLightMode} // 4K軽量モード
                        />
                    )
                }



                {/* --- ターン開始の帯（クリックは下へ通す） --- */}
                {turnBanner && (
                    <TurnBanner
                        key={turnBanner.key}
                        mine={turnBanner.mine}
                        text={isSpectator ? `${turnBanner.owner ?? ''}のターン` : undefined}
                        scale={scale}
                        left={layout.side * scale}
                        onComplete={() => setTurnBanner(shown => (shown?.key === turnBanner.key ? null : shown))}
                    />
                )}

                {/* --- Turn Notification Overlay --- */}
                {turnNotification && (
                    <div style={{
                        position: 'fixed',
                        top: '45%', // Slightly higher
                        // Offset by log pane width (340px * scale) to center in the board area
                        left: `${340 * scale}px`,
                        width: `calc(100% - ${340 * scale}px)`,
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        transform: 'translateY(-50%)',
                        zIndex: 9000,
                        pointerEvents: 'none',
                        animation: 'notificationFade 2.5s forwards'
                    }}>
                        <div style={{
                            padding: `${20 * scale}px ${90 * scale}px`,
                            background: 'rgba(0, 0, 0, 0.75)',
                            backdropFilter: 'blur(16px)',
                            borderTop: `${3 * scale}px solid ${turnNotification === 'EVOLVE_READY' ? 'rgba(255, 215, 0, 0.7)' : 'rgba(180, 0, 255, 0.7)'}`,
                            borderBottom: `${3 * scale}px solid ${turnNotification === 'EVOLVE_READY' ? 'rgba(255, 215, 0, 0.7)' : 'rgba(180, 0, 255, 0.7)'}`,
                            boxShadow: turnNotification === 'EVOLVE_READY'
                                ? `0 0 ${50 * scale}px rgba(255, 180, 0, 0.5), inset 0 0 ${30 * scale}px rgba(255, 215, 0, 0.2)`
                                : `0 0 ${50 * scale}px rgba(180, 0, 255, 0.5), inset 0 0 ${30 * scale}px rgba(180, 0, 255, 0.2)`,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: `${4 * scale}px`
                        }}>
                            <span style={{
                                fontSize: `${5 * scale}rem`,
                                fontWeight: '900',
                                fontFamily: '"YuMincho", "Hiragino Mincho ProN", "MS Mincho", serif',
                                color: '#fff',
                                letterSpacing: `${0.8 * scale}rem`,
                                whiteSpace: 'nowrap',
                                textShadow: turnNotification === 'EVOLVE_READY'
                                    ? `0 0 ${15 * scale}px rgba(255, 215, 0, 1), 0 0 ${30 * scale}px rgba(255, 180, 0, 0.8), ${2 * scale}px ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.9)`
                                    : `0 0 ${15 * scale}px rgba(180, 0, 255, 1), 0 0 ${30 * scale}px rgba(140, 0, 255, 0.8), ${2 * scale}px ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.9)`,
                                WebkitTextStroke: turnNotification === 'EVOLVE_READY' ? `${1.5 * scale}px #ffd700` : `${1.5 * scale}px #b400ff`
                            }}>
                                {turnNotification === 'EVOLVE_READY' ? '進化可能' : '超進化可能'}
                            </span>
                        </div>
                        <style>{`
                            @keyframes notificationFade {
                                0% { opacity: 0; transform: translateY(-40%) scale(0.8); filter: blur(15px); }
                                10% { opacity: 1; transform: translateY(-50%) scale(1); filter: blur(0px); }
                                90% { opacity: 1; transform: translateY(-50%) scale(1); filter: blur(0px); }
                                100% { opacity: 0; transform: translateY(-60%) scale(1.15); filter: blur(20px); }
                            }
                        `}</style>
                    </div>
                )}

                {/* --- Battle Outro Animation --- */}
                {showBattleOutro && gameState.winnerId && (
                    <BattleOutro
                        isVictory={isSpectator || gameState.winnerId === currentPlayerId}
                        resultText={isSpectator ? `${gameState.players[gameState.winnerId]?.name ?? ''}の勝利` : undefined}
                        loserLeaderRef={gameState.winnerId === currentPlayerId ? opponentLeaderRef : playerLeaderRef}
                        onComplete={finishBattleOutro}
                        onPhaseChange={setOutroPhase}
                        onShakeIntensityChange={setOutroShakeIntensity}
                        scale={scale}
                        boardLeft={layout.side * scale}
                        lastWordMs={leaderLineMs(loserClass, 'lose', audioSettings)}
                    />
                )}

                {/* --- Game Over Overlay --- */}
                {
                    gameState.winnerId && outroCompleted && (
                        <GameOverScreen
                            winnerId={gameState.winnerId}
                            // 観戦: 勝者の側から（勝ちの絵・「○○の勝利」）
                            playerId={isSpectator ? gameState.winnerId : currentPlayerId}
                            playerClass={(isSpectator ? gameState.players[gameState.winnerId]?.class : player?.class) || 'SENKA'}
                            spectatorWinnerName={isSpectator ? gameState.players[gameState.winnerId]?.name ?? '' : undefined}
                            isOnline={opponentType === 'ONLINE'}
                            isRoomMatch={gameMode === 'HOST' || gameMode === 'JOIN'}
                            isTournament={!!tournament}
                            isWaitingMatch={!!waitingChip}
                            canRematch={!(opponentDisconnected && (gameMode === 'HOST' || gameMode === 'JOIN'))}
                            myRematchRequested={myRematchRequested}
                            opponentRematchRequested={opponentRematchRequested}
                            battleStats={{
                                turnCount: gameState.turnCount,
                                damageDealtToOpponent: battleStats.damageDealtToOpponent,
                                damageReceivedFromOpponent: battleStats.damageReceivedFromOpponent,
                                followersDestroyed: battleStats.followersDestroyed,
                                myFollowersDestroyed: battleStats.myFollowersDestroyed
                            }}
                            selectedCardInfo={resultCardInfo}
                            onCardInfoClick={setResultCardInfo}
                            victoryReason={resolveVictoryReason(gameState.winReason, victoryReason)}
                            isRankedMatch={gameMode === 'RANKED_MATCH'}
                            ratingResult={ratingResult}
                            coinReward={matchCoinReward}
                            coinSaveWarning={matchCoinSaveWarning}
                            onRematching={onRematching}
                            scale={scale}
                            onRematch={(deckType: ClassType) => {
                                if (opponentType === 'ONLINE') {
                                    if (!adapter?.isConnected() || rematchDeckRef.current) return;
                                    rematchStartingRef.current = false;
                                    rematchDeckRef.current = deckType;
                                    const nextFrame = getEquippedFrame(myCosmetics, deckType);
                                    myRematchFrameRef.current = nextFrame;
                                    setMyRematchRequested(true);
                                    adapter.send({ type: 'REMATCH_REQUEST', playerClass: deckType, deck: isJoinSide ? getActiveDeck(deckType) : undefined, frame: nextFrame, look: myMatchLook(myCosmetics, deckType) });
                                    acceptRematchAsHost();
                                } else {
                                    // CPU mode: Start new game with selected deck
                                    startRematch(deckType);
                                }
                            }}
                            onLeave={onLeave}
                        />
                    )
                }
            </div>
            {/* 観戦: 入力を塞ぐ透明な幕（盤面・手札・ボタン・結果画面のどれにも届かない）と、その前に観戦の帯。
                左のカード情報の欄は幕の外に残し、長い説明をホイール・ドラッグでスクロールできるようにする（観戦では操作ボタンを出さない） */}
            {isSpectator && (
                <>
                    <div data-spectator-curtain aria-hidden="true" onContextMenu={e => e.preventDefault()} onPointerDown={handleSpectatorCurtainDown}
                        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: gameState.winnerId ? 0 : layout.side * scale, zIndex: 2147483000, background: 'transparent', cursor: 'default' }} />
                    <div style={{
                        position: 'fixed', top: 0, left: 0, zIndex: 2147483001,
                        width: layout.side * scale, fontSize: Math.max(16 * scale, 10)
                    }}>
                        {spectate?.bar}
                    </div>
                </>
            )}
        </div>
    );
};
