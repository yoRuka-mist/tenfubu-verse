import React from 'react';
import { Card as CardType } from '../core/types';
import './Card.css';
import { resolveCardArt, useCardArtVersion } from '../core/cardArt';
import { CostBadge, StatBadge, statNumDy } from './GorgeousBadges';

// Helper function to resolve asset paths with base URL for GitHub Pages deployment
const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    // Remove leading slash from path if base already ends with /
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

interface CardProps {
    card: CardType;
    onClick?: () => void;
    style?: React.CSSProperties;
    isSelected?: boolean;
    isPlayable?: boolean;
    isCostShort?: boolean;
    variant?: 'normal' | 'art-only' | 'mobile-hand';
    canAttack?: boolean; // For manual override if needed
    isOnBoard?: boolean; // New prop to distinguish Board vs Hand context
    isSpecialSummoning?: boolean; // Special summon animation trigger
    turnCount?: number; // Current game turn count from engine
    className?: string; // For custom animations
    suppressPassives?: boolean; // Explicitly hide passive effects (for play animation etc)
    isMyTurn?: boolean; // Current player's turn?
    isLightMode?: boolean; // 軽量モード時の描画負荷軽減
    scale?: number; // Scale factor for responsive sizing (default: 1)
}

export const Card: React.FC<CardProps> = ({ card, onClick, style, isSelected, isPlayable, isCostShort, variant = 'normal', turnCount, isOnBoard, isSpecialSummoning, className, suppressPassives, isMyTurn, isLightMode, scale = 1 }) => {
    // Determine stats to show
    const attack = 'currentAttack' in card ? (card as any).currentAttack : card.attack;
    const health = 'currentHealth' in card ? (card as any).currentHealth : card.health;
    const maxHealth = 'maxHealth' in card ? (card as any).maxHealth : card.health;
    const isReady = 'canAttack' in card ? (card as any).canAttack : false;
    const turnPlayed = 'turnPlayed' in card ? (card as any).turnPlayed : undefined;

    // Special Summon Animation State
    const [playSummonAnim, setPlaySummonAnim] = React.useState(false);

    React.useEffect(() => {
        if (isSpecialSummoning && isOnBoard) {
            setPlaySummonAnim(true);
            // 800ms後にアニメーション終了（1000msより短くして、バリア等のエフェクトが早く表示されるように）
            const timer = setTimeout(() => setPlaySummonAnim(false), 800);
            return () => clearTimeout(timer);
        }
    }, [isSpecialSummoning, isOnBoard]);

    // Check if stats are buffed
    const baseAttack = 'baseAttack' in card ? (card as any).baseAttack : undefined;
    const baseHealth = 'baseHealth' in card ? (card as any).baseHealth : undefined;
    const isAttackBuffed = baseAttack !== undefined && attack > baseAttack;
    const isHealthBuffed = baseHealth !== undefined && (health > baseHealth || maxHealth > baseHealth);

    // Determine which image to show (evolved or base)
    const hasEvolved = 'hasEvolved' in card ? (card as any).hasEvolved : false;
    const evolvedImageUrl = 'evolvedImageUrl' in card ? (card as any).evolvedImageUrl : undefined;
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const rawImageUrl = resolveCardArt((hasEvolved && evolvedImageUrl) ? evolvedImageUrl : card.imageUrl);
    // Apply base URL for GitHub Pages deployment
    const displayImageUrl = rawImageUrl ? getAssetUrl(rawImageUrl) : undefined;

    // Determine Glow Color
    let glowColor = style?.boxShadow;
    let borderColor = undefined;

    // Use proper property check - check both hasBarrier property AND passiveAbilities for consistency
    const abilities: string[] = (card as any).passiveAbilities || (card as any).abilities || [];
    const isWard = abilities.includes('WARD');
    const isAura = abilities.includes('AURA');
    const isStealth = abilities.includes('STEALTH');
    // 幻影の陣: 1度だけ体力1で耐える（GUTS_ONCE）・受けるダメージは最大で3（DAMAGE_CAP）。場では右上の印で見分ける
    const hasGutsOnce = abilities.includes('GUTS_ONCE');
    const hasDamageCap = abilities.includes('DAMAGE_CAP');
    // 〈ゴッド〉あじゃ超進化: すべてのカード効果とダメージを無効化する無敵状態
    const isDivineImmune = (card as any).immuneToEffects === true;
    const showDivineImmune = Boolean(isOnBoard && isDivineImmune && !playSummonAnim && !suppressPassives);
    // hasBarrier: true if hasBarrier property is true, OR if passiveAbilities includes BARRIER and hasBarrier is not explicitly false
    // This ensures consistency when either property is set
    const hasBarrier = (card as any).hasBarrier === true ||
        (abilities.includes('BARRIER') && (card as any).hasBarrier !== false);

    if (isSelected) {
        glowColor = '0 0 15px rgba(255, 255, 255, 0.8)';
    } else if (isPlayable) {
        glowColor = '0 0 10px #48bb78'; // Green for Playable
        borderColor = '2px solid #48bb78';
    } else if (isReady && isMyTurn) {
        // Determine if can attack leader (Green) or followers only (Yellow)
        // Green (Leader + Followers): STORM ability
        // Yellow (Followers only): RUSH, or evolved/super-evolved this turn without STORM
        const hasStorm = abilities.includes('STORM');
        const hasRush = abilities.includes('RUSH');
        const isPlayedThisTurn = turnCount !== undefined && turnPlayed !== undefined && turnPlayed === turnCount;

        // Logic:
        // Storm -> Always Green (Can attack leader)
        // Rush Only (this turn) -> Yellow (Cannot attack leader this turn)
        // Evolved this turn (no STORM) -> Yellow (Cannot attack leader, like Rush)
        // Previous turns (no STORM) -> Green (Can attack leader after the first turn)

        let showYellow = false;
        if (!hasStorm) {
            // If no STORM:
            // - RUSH on the turn played = Yellow (followers only)
            // - Evolved on the turn played (hasEvolved && isPlayedThisTurn) = Yellow (followers only)
            // - Otherwise = Green (can attack leader)
            if (isPlayedThisTurn) {
                // Played this turn without STORM: can only attack followers (Yellow)
                showYellow = true;
            } else if (turnCount === undefined || turnPlayed === undefined) {
                // Unknown state: default to Yellow if has RUSH
                showYellow = hasRush;
            }
        }

        if (showYellow) {
            glowColor = '0 0 10px #f6e05e'; // Yellow - Followers only
        } else {
            glowColor = '0 0 10px #48bb78'; // Green - Leader + Followers
        }
    }

    const isDamaged = health < maxHealth;

    // --- Art Only Variant (For Left Panel) ---
    if (variant === 'art-only') {
        return (
            <div
                className="card art-only"
                style={{
                    width: 140, height: 200, // Default size
                    ...style,
                    borderRadius: 8,
                    overflow: 'hidden',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: '#2d3748',
                    position: 'relative',
                    boxShadow: '0 4px 6px rgba(0,0,0,0.3)'
                }}
            >
                {displayImageUrl ? (
                    <img src={displayImageUrl} alt={card.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                    <div style={{ fontSize: '1.5rem', opacity: 0.5, color: 'white', fontWeight: 'bold' }}>{card.type}</div>
                )}
            </div>
        );
    }

    // --- Mobile Hand Variant (For Mobile Hand - No Name, Stats Vertical on Left) ---
    if (variant === 'mobile-hand') {
        const isSpell = card.type === 'SPELL';
        const topRadius = isSpell ? 16 : 6;
        const costSize = 28 * scale;
        const statSize = 30 * scale;
        const atkState = isAttackBuffed ? 'buff' : 'normal';
        const defState = isHealthBuffed ? 'buff' : isDamaged ? 'hurt' : 'normal';

        return (
            <div
                className={`card mobile-hand ${className || ''}`}
                style={{
                    width: 80, height: 115, // Larger size for better visibility
                    ...style,
                    position: 'relative',
                    cursor: onClick ? 'pointer' : 'default',
                    transform: isSelected ? 'translateY(-8px)' : style?.transform,
                    boxShadow: glowColor || style?.boxShadow,
                    border: borderColor || (isPlayable ? '2px solid #48bb78' : undefined),
                    transition: 'transform 0.2s, box-shadow 0.2s',
                    background: '#1a202c',
                    overflow: 'hidden',
                    borderRadius: `${topRadius}px ${topRadius}px 6px 6px`,
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                }}
                onClick={onClick}
            >
                {/* Full-bleed Image */}
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden', borderRadius: `${topRadius}px ${topRadius}px 6px 6px` }}>
                    {displayImageUrl ? (
                        <img src={displayImageUrl} alt={card.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#4a5568', color: '#a0aec0', fontSize: '0.6rem' }}>
                            {card.type}
                        </div>
                    )}
                </div>

                {/* Stats Column - Left Side, Vertical: Cost, Attack, Health */}
                <div style={{
                    position: 'absolute',
                    top: 3 * scale,
                    left: 3 * scale,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2 * scale,
                    zIndex: 10
                }}>
                    <CostBadge value={card.cost} size={costSize} isShort={isCostShort} />
                    {card.type === 'FOLLOWER' && (
                        <StatBadge kind="atk" value={attack} size={statSize} state={atkState} />
                    )}
                    {card.type === 'FOLLOWER' && (
                        <StatBadge kind="def" value={health} size={statSize} state={defState} />
                    )}
                </div>
            </div>
        );
    }

    // スペルカードは手札表示時に上側の角を丸くする
    const isSpellInHand = card.type === 'SPELL' && !isOnBoard;
    const spellTopRadius = isSpellInHand ? 20 : 8;

    // --- Normal Variant (On Board / Hand) ---
    return (
        <div
            className={`card card-container ${isReady ? 'ready' : ''} ${isOnBoard ? 'on-board' : ''} ${showDivineImmune ? 'divine-immune' : ''} ${isLightMode ? 'divine-light' : ''} ${className || ''}`}
            style={{
                width: 140, height: 200, // Default size
                ...style,
                position: 'relative', // Needed for absolute positioned effects
                cursor: onClick ? 'pointer' : 'default',
                transform: isSelected ? 'translateY(-10px)' : style?.transform, // Lift if selected (halved from -20px)
                boxShadow: glowColor || (isReady
                    ? '0 0 10px #f6e05e'
                    : style?.boxShadow),
                border: borderColor || (isPlayable ? '2px solid #48bb78' : undefined),
                transition: 'transform 0.2s, box-shadow 0.2s',
                display: 'flex', flexDirection: 'column',
                background: (isOnBoard && isDivineImmune) ? 'transparent' : '#1a202c', // Fallback bg (transparent for divine halo)
                overflow: 'visible', // Allow effects to render outside card bounds
                animation: playSummonAnim ? 'cardSummonAppear 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards' : style?.animation,
                // 3D flip animation support - ALWAYS hide backface to prevent mirror image during rotation
                // This is critical for proper 3D flip behavior when parent uses transform-style: preserve-3d
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                borderRadius: isSpellInHand ? `${spellTopRadius}px ${spellTopRadius}px 8px 8px` : '8px'
            }}
            onClick={onClick}
        >
            {/* 〈ゴッド〉あじゃ 無敵時の背後回転後光（表示制御と呼吸アニメ要素を分離） */}
            {isOnBoard && isDivineImmune && (
                <div className="card-divine-halo-wrap" style={{ opacity: showDivineImmune ? 1 : 0 }}>
                    <div className="card-divine-halo" />
                </div>
            )}

            {/* 1. Name Bar (Top, Thin) - Valid only when NOT on Board */}
            {!isOnBoard && (
                <div style={{
                    height: 20,
                    background: 'rgba(0,0,0,0.8)',
                    color: '#e2e8f0',
                    fontSize: card.name.length > 10 ? '0.6rem' : '0.7rem',
                    fontWeight: 'bold',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    borderBottom: '1px solid rgba(255,255,255,0.2)',
                    zIndex: 2,
                    transform: card.name.length > 15 ? 'scaleX(0.9)' : 'none',
                    borderRadius: isSpellInHand ? `${spellTopRadius}px ${spellTopRadius}px 0 0` : '8px 8px 0 0',
                }}>
                    {card.name}
                </div>
            )}

            {/* 2. Content Area (Contains image, cost, stats, and effects) */}
            <div style={{ flex: 1, position: 'relative', zIndex: 1, width: '100%', background: '#2d3748', borderRadius: isOnBoard ? '8px' : '0 0 8px 8px', minHeight: 0 }}>
                {/* 2a. Visual Content (Clipped) */}
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden', borderRadius: isOnBoard ? '8px' : '0 0 8px 8px', zIndex: 1 }}>
                    {displayImageUrl ? (
                        <img
                            src={displayImageUrl}
                            alt={card.name}
                            draggable={false}
                            style={{
                                width: '100%', height: '100%', objectFit: 'cover',
                                display: 'block'
                            }}
                        />
                    ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#4a5568', color: '#a0aec0', fontSize: '0.8rem' }}>
                            {card.type}
                        </div>
                    )}

                    {/* 〈ゴッド〉あじゃ 無敵時の柔らかな光ベール */}
                    {isOnBoard && isDivineImmune && (
                        <div className="card-divine-veil" style={{ opacity: showDivineImmune ? 1 : 0 }} />
                    )}

                    {/* Overlaid Description Gradient */}
                    <div style={{ position: 'absolute', bottom: 0, left: 0, width: '100%', height: 40, background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)', pointerEvents: 'none', zIndex: 3 }} />
                </div>

                {/* 2b. Overlaid Cost (Not Clipped) - Valid only when NOT on Board */}
                {!isOnBoard && (
                    <CostBadge
                        value={card.cost}
                        size={26 * scale}
                        isShort={isCostShort}
                        style={{
                            position: 'absolute',
                            top: 2 * scale,
                            left: 2 * scale,
                            zIndex: 10,
                        }}
                    />
                )}

                {/* 2c. Stats (Bottom Corners, Not Clipped) */}
                {card.type === 'FOLLOWER' && (() => {
                    const boardStatSize = 34 * scale;
                    const handStatSize = 28 * scale;
                    const atkState = isAttackBuffed ? 'buff' : 'normal';
                    const defState = isHealthBuffed ? 'buff' : isDamaged ? 'hurt' : 'normal';
                    const atkBottom = isOnBoard
                        ? 1 * scale - statNumDy(boardStatSize, boardStatSize)
                        : 34 * scale;
                    const defBottom = isOnBoard ? 1 * scale : 2 * scale;
                    return (
                        <>
                            <StatBadge
                                kind="atk"
                                value={attack}
                                size={isOnBoard ? boardStatSize : handStatSize}
                                state={atkState}
                                style={{
                                    position: 'absolute',
                                    bottom: atkBottom,
                                    left: 1 * scale,
                                    zIndex: 10,
                                }}
                            />
                            <StatBadge
                                kind="def"
                                value={health}
                                size={isOnBoard ? boardStatSize : handStatSize}
                                state={defState}
                                style={{
                                    position: 'absolute',
                                    bottom: defBottom,
                                    right: isOnBoard ? 1 * scale : 'auto',
                                    left: isOnBoard ? 'auto' : 1 * scale,
                                    zIndex: 10,
                                }}
                            />
                        </>
                    );
                })()}

                {/* 2c'. 幻影の陣の印（右上）: 耐 = 1度だけ体力1で耐える、≤3 = 受けるダメージは最大で3 */}
                {isOnBoard && card.type === 'FOLLOWER' && (hasGutsOnce || hasDamageCap) && !suppressPassives && (
                    <div style={{
                        position: 'absolute', top: 3 * scale, right: 3 * scale, zIndex: 12,
                        display: 'flex', flexDirection: 'column', gap: 3 * scale, pointerEvents: 'none'
                    }}>
                        {hasGutsOnce && (
                            <div title="体力が0になるとき、1度だけ体力1で耐える" className="card-guts-mark" style={{
                                width: 24 * scale, height: 24 * scale, borderRadius: '50%',
                                background: 'radial-gradient(circle at 35% 30%, #fbb6ce, #d53f8c 70%)',
                                border: `${Math.max(1, 1.5 * scale)}px solid #fff5f7`,
                                color: '#fff', fontSize: `${0.75 * scale}rem`, fontWeight: 900,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                textShadow: '0 1px 2px rgba(0,0,0,0.7)',
                                boxShadow: '0 0 8px rgba(237, 100, 166, 0.8), 0 2px 3px rgba(0,0,0,0.6)'
                            }}>耐</div>
                        )}
                        {hasDamageCap && (
                            <div title="受けるダメージは最大で3" style={{
                                width: 24 * scale, height: 24 * scale, borderRadius: 5 * scale,
                                background: 'linear-gradient(160deg, #e2e8f0, #718096)',
                                border: `${Math.max(1, 1.5 * scale)}px solid #fff`,
                                color: '#1a202c', fontSize: `${0.7 * scale}rem`, fontWeight: 900,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                boxShadow: '0 0 6px rgba(160, 174, 192, 0.8), 0 2px 3px rgba(0,0,0,0.6)'
                            }}>≤3</div>
                        )}
                    </div>
                )}

                {/* 2d. Effects (Outside clipping container) */}
                {/* NOTE: 条件付きレンダリングからCSS opacity制御に変更 */}
                {/* DOM要素を常に維持し、表示/非表示をopacityで制御することで */}
                {/* CPU戦での高速連続更新時のエフェクト消失問題を解決 */}

                {/* WARD EFFECT - 常にレンダリング、opacityで表示制御 */}
                {isOnBoard && (
                    <div style={{
                        position: 'absolute',
                        top: -6 * scale, left: -6 * scale, right: -6 * scale, bottom: -6 * scale,
                        zIndex: 50,
                        pointerEvents: 'none',
                        opacity: (isWard && !suppressPassives) ? 1 : 0,
                        transition: 'opacity 0.2s ease-in-out'
                    }}>
                        <div style={{
                            position: 'absolute',
                            top: 0, left: 0, right: 0, bottom: 0,
                            animation: 'wardPulseLoop 2.5s infinite ease-in-out'
                        }}>
                            <svg viewBox="0 0 100 120" preserveAspectRatio="none" style={{ width: '100%', height: '100%' }}>
                                <defs>
                                    <filter id="wardGlow" x="-50%" y="-50%" width="200%" height="200%">
                                        <feGaussianBlur stdDeviation="2" result="blur" />
                                        <feMerge>
                                            <feMergeNode in="blur" />
                                            <feMergeNode in="SourceGraphic" />
                                        </feMerge>
                                    </filter>
                                </defs>
                                <path d="M50 2 L96 20 V60 C96 90 50 116 50 116 C50 116 4 90 4 60 V20 Z"
                                    fill="rgba(255, 255, 255, 0.12)" stroke="#ECC94B" strokeWidth="3" filter="url(#wardGlow)" />
                            </svg>
                        </div>
                    </div>
                )}

                {/* BARRIER EFFECT - 常にレンダリング、opacityで表示制御 */}
                {isOnBoard && (
                    <div style={{
                        position: 'absolute',
                        top: -5 * scale, left: -5 * scale, right: -5 * scale, bottom: -5 * scale,
                        zIndex: 21,
                        pointerEvents: 'none',
                        opacity: (hasBarrier && !playSummonAnim && !suppressPassives) ? 1 : 0,
                        transition: 'opacity 0.2s ease-in-out'
                    }}>
                        {/* Outer glow layer */}
                        <div style={{
                            position: 'absolute',
                            top: 0, left: 0, right: 0, bottom: 0,
                            borderRadius: '50%',
                            background: 'radial-gradient(ellipse at center, rgba(99, 179, 237, 0.12) 0%, transparent 60%)',
                            animation: 'barrierGlowLoop 3s infinite ease-in-out'
                        }} />
                        {/* Main barrier line - crisp and visible */}
                        <div style={{
                            position: 'absolute',
                            top: 0, left: 0, right: 0, bottom: 0,
                            borderRadius: '50%',
                            border: `${Math.max(1.5, 2 * scale)}px solid rgba(99, 179, 237, 0.9)`,
                            boxShadow: '0 0 6px rgba(66, 153, 225, 0.5), inset 0 0 8px rgba(99, 179, 237, 0.15)',
                            animation: 'barrierPulseLoop 3s infinite ease-in-out'
                        }} />
                    </div>
                )}

                {/* AURA EFFECT - 常にレンダリング、opacityで表示制御 */}
                {isOnBoard && (
                    <div style={{
                        position: 'absolute',
                        top: -6 * scale, left: -6 * scale, right: -6 * scale, bottom: -6 * scale,
                        zIndex: 22,
                        pointerEvents: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: (isAura && !playSummonAnim && !suppressPassives) ? 1 : 0,
                        transition: 'opacity 0.2s ease-in-out'
                    }}>
                        <div style={{
                            width: '100%',
                            height: '100%',
                            position: 'relative',
                            animation: 'auraPulseLoop 3s infinite ease-in-out'
                        }}>
                            <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>
                                <defs>
                                    <filter id="auraGlow" x="-50%" y="-50%" width="200%" height="200%">
                                        <feGaussianBlur stdDeviation="1.5" result="blur" />
                                        <feMerge>
                                            <feMergeNode in="blur" />
                                            <feMergeNode in="SourceGraphic" />
                                        </feMerge>
                                    </filter>
                                </defs>
                                <path d="M40 5 L60 5 L60 30 L95 30 L95 45 L60 45 L60 95 L40 95 L40 45 L5 45 L5 30 L40 30 Z"
                                    fill="rgba(255, 204, 0, 0.2)" stroke="#f6ad55" strokeWidth="2.5" filter="url(#auraGlow)" />
                            </svg>
                        </div>
                    </div>
                )}

                {/* DIVINE IMMUNE EFFECT (〈ゴッド〉あじゃ 超進化無敵 v3: ふわ〜っと) */}
                {isOnBoard && isDivineImmune && (
                    <div className="card-divine-overlay" style={{ opacity: showDivineImmune ? 1 : 0 }}>
                        <div className="card-divine-aura" />
                        <div className="card-divine-bloom" />
                        {!isLightMode && ([
                            { left: '12%', top: '8%', s: 32, d: '6.2s', dl: '0s' },
                            { left: '90%', top: '14%', s: 28, d: '6.8s', dl: '-1.6s' },
                            { left: '6%', top: '56%', s: 26, d: '7.4s', dl: '-2.8s' },
                            { left: '94%', top: '62%', s: 30, d: '5.8s', dl: '-0.9s' },
                        ] as const).map((orb, idx) => (
                            <span
                                key={`do-${idx}`}
                                className="card-divine-orb"
                                style={{
                                    left: orb.left,
                                    top: orb.top,
                                    ['--s' as any]: `${orb.s * scale}px`,
                                    ['--d' as any]: orb.d,
                                    ['--dl' as any]: orb.dl,
                                }}
                            />
                        ))}
                        {!isLightMode && ([
                            { left: '16%', bottom: '18%', ms: 8, md: '6.8s', mdl: '0s' },
                            { left: '34%', bottom: '12%', ms: 6, md: '7.8s', mdl: '-1.5s' },
                            { left: '64%', bottom: '16%', ms: 7, md: '7.2s', mdl: '-2.9s' },
                            { left: '84%', bottom: '20%', ms: 8, md: '6.5s', mdl: '-0.8s' },
                            { left: '6%', bottom: '36%', ms: 6, md: '8.4s', mdl: '-3.6s' },
                            { left: '94%', bottom: '32%', ms: 7, md: '7.6s', mdl: '-4.4s' },
                        ] as const).map((mote, idx) => (
                            <span
                                key={`dm-${idx}`}
                                className="card-divine-mote"
                                style={{
                                    left: mote.left,
                                    bottom: mote.bottom,
                                    ['--ms' as any]: `${mote.ms * scale}px`,
                                    ['--md' as any]: mote.md,
                                    ['--mdl' as any]: mote.mdl,
                                }}
                            />
                        ))}
                    </div>
                )}

                {/* STEALTH EFFECT - 常にレンダリング、opacityで表示制御 */}
                {isOnBoard && (
                    <div style={{
                        position: 'absolute',
                        top: 0, left: 0, right: 0, bottom: 0,
                        zIndex: 13,
                        pointerEvents: 'none',
                        overflow: 'hidden',
                        borderRadius: '0 0 8px 8px',
                        opacity: (isStealth && !playSummonAnim && !suppressPassives) ? 1 : 0,
                        transition: 'opacity 0.2s ease-in-out'
                    }}>
                        {/* Central Inky Circle (Black) - Adjusted blur for scale */}
                        <div style={{
                            position: 'absolute',
                            top: '50%', left: '50%',
                            width: '120%', height: '120%',
                            transform: 'translate(-50%, -50%)',
                            background: 'radial-gradient(circle, rgba(0, 0, 0, 0.9) 0%, rgba(0, 0, 0, 0.6) 30%, rgba(0, 0, 0, 0.2) 60%, transparent 80%)',
                            filter: 'blur(10px)',
                            animation: 'stealthInkMove 3s infinite ease-in-out',
                            mixBlendMode: 'multiply'
                        }} />

                        {/* Secondary Ink Layer for stronger effect */}
                        <div style={{
                            position: 'absolute',
                            top: '50%', left: '50%',
                            width: '100%', height: '100%',
                            transform: 'translate(-50%, -50%)',
                            background: 'radial-gradient(circle, rgba(20, 20, 30, 0.85) 0%, rgba(10, 10, 20, 0.4) 40%, transparent 70%)',
                            filter: 'blur(8px)',
                            animation: 'stealthInkPulse 1.5s infinite ease-in-out',
                            mixBlendMode: 'multiply'
                        }} />

                        {/* Central Misty Circle (White/Cloudy) - More visible */}
                        <div style={{
                            position: 'absolute',
                            top: '50%', left: '50%',
                            width: '70%', height: '70%',
                            transform: 'translate(-50%, -50%)',
                            background: 'radial-gradient(circle, rgba(255, 255, 255, 0.4) 0%, rgba(200, 200, 200, 0.25) 30%, transparent 60%)',
                            filter: 'blur(8px)',
                            animation: 'stealthMistMove 4s infinite ease-in-out',
                            mixBlendMode: 'screen'
                        }} />

                        {/* Outer Edge Glow - Reduced shadow spread */}
                        <div style={{
                            position: 'absolute',
                            top: 0, left: 0, right: 0, bottom: 0,
                            boxShadow: 'inset 0 0 30px rgba(0, 0, 0, 0.85), 0 0 20px rgba(0, 0, 0, 0.6)',
                            animation: 'stealthPulse 1.5s infinite ease-in-out'
                        }} />
                    </div>
                )}
            </div>

            {/* Special Summon Overlay */}
            {playSummonAnim && (
                <div style={{
                    position: 'absolute', inset: 0,
                    borderRadius: 8,
                    background: 'radial-gradient(circle, rgba(255,255,255,0.8) 0%, transparent 70%)',
                    mixBlendMode: 'overlay',
                    animation: 'cardSummonFlash 0.8s ease-out forwards',
                    pointerEvents: 'none',
                    zIndex: 100
                }} />
            )}

            <style>{`
                @keyframes cardSummonAppear {
                    0% { opacity: 0; transform: scale(1.5); filter: brightness(2) blur(4px); }
                    100% { opacity: 1; transform: scale(1); filter: brightness(1) blur(0px); }
                }
                @keyframes cardSummonFlash {
                    0% { opacity: 0.8; transform: scale(1.2); }
                    100% { opacity: 0; transform: scale(1); }
                }
                @keyframes wardPulseLoop {
                    0% { transform: scale(1); opacity: 0.9; filter: blur(0px) drop-shadow(0 0 5px rgba(255, 255, 255, 0.5)); }
                    50% { transform: scale(1.08); opacity: 0.5; filter: blur(3px) drop-shadow(0 0 15px rgba(255, 255, 255, 0.8)); }
                    100% { transform: scale(1); opacity: 0.9; filter: blur(0px) drop-shadow(0 0 5px rgba(255, 255, 255, 0.5)); }
                }
                @keyframes barrierPulseLoop {
                    0% { transform: scale(1); opacity: 1; box-shadow: 0 0 8px rgba(66, 153, 225, 0.6), inset 0 0 10px rgba(99, 179, 237, 0.2); }
                    50% { transform: scale(1.03); opacity: 0.85; box-shadow: 0 0 12px rgba(99, 179, 237, 0.8), inset 0 0 15px rgba(99, 179, 237, 0.3); }
                    100% { transform: scale(1); opacity: 1; box-shadow: 0 0 8px rgba(66, 153, 225, 0.6), inset 0 0 10px rgba(99, 179, 237, 0.2); }
                }
                @keyframes barrierGlowLoop {
                    0% { transform: scale(1); opacity: 0.6; }
                    50% { transform: scale(1.05); opacity: 0.4; }
                    100% { transform: scale(1); opacity: 0.6; }
                }
                @keyframes auraPulseLoop {
                    0% { transform: scale(1); opacity: 0.9; filter: blur(0px) drop-shadow(0 0 5px rgba(246, 173, 85, 0.5)); }
                    50% { transform: scale(1.12); opacity: 0.4; filter: blur(4px) drop-shadow(0 0 20px rgba(255, 204, 0, 0.8)); }
                    100% { transform: scale(1); opacity: 0.9; filter: blur(0px) drop-shadow(0 0 5px rgba(246, 173, 85, 0.5)); }
                }
                @keyframes stealthInkMove {
                    0%, 100% { transform: translate(-50%, -50%) scale(1) rotate(0deg); opacity: 0.7; }
                    25% { transform: translate(-45%, -55%) scale(1.15) rotate(3deg); opacity: 1; }
                    50% { transform: translate(-50%, -50%) scale(0.95) rotate(0deg); opacity: 0.5; }
                    75% { transform: translate(-55%, -45%) scale(1.1) rotate(-3deg); opacity: 0.9; }
                }
                @keyframes stealthInkPulse {
                    0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.8; }
                    50% { transform: translate(-50%, -50%) scale(1.2); opacity: 0.4; }
                }
                @keyframes stealthMistMove {
                    0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.5; }
                    25% { transform: translate(-48%, -52%) scale(1.1); opacity: 0.8; }
                    50% { transform: translate(-52%, -48%) scale(1.2); opacity: 0.3; }
                    75% { transform: translate(-50%, -50%) scale(0.9); opacity: 0.7; }
                }
                @keyframes stealthPulse {
                    0%, 100% { opacity: 0.6; box-shadow: inset 0 0 50px rgba(0, 0, 0, 0.9), 0 0 30px rgba(0, 0, 0, 0.7); }
                    50% { opacity: 1; box-shadow: inset 0 0 70px rgba(0, 0, 0, 1), 0 0 40px rgba(0, 0, 0, 0.9); }
                }
                /* 3D flip support - ensure all child elements inherit backface-visibility */
                .card, .card * {
                    backface-visibility: hidden !important;
                    -webkit-backface-visibility: hidden !important;
                }
            `}</style>
        </div >
    );
};
