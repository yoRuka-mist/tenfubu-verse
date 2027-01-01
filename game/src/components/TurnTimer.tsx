import React, { useEffect, useState, useRef, useCallback, useId, useMemo } from 'react';
import { getUiAssetUrl } from './GorgeousBadges';

const GLYPH_COUNT = 12;
const GLYPH_SIZE = 25;
const GAUGE_R = 84;
const GAUGE_CIRC = 2 * Math.PI * GAUGE_R;
const MARK_RADIUS = 70;

// 12個の目盛り・刻印座標と画像パスをモジュール定数として事前計算（16ms更新時の再計算回避）
const TICK_POINTS = Array.from({ length: GLYPH_COUNT }, (_, i) => {
    const a = ((i * 30 - 75) * Math.PI) / 180;
    return { cx: 125 + Math.cos(a) * 99, cy: 125 + Math.sin(a) * 99 };
});

const GLYPH_POINTS = Array.from({ length: GLYPH_COUNT }, (_, i) => {
    const a = ((i * 30 - 90) * Math.PI) / 180;
    return {
        index: i,
        x: (125 + Math.cos(a) * 99).toFixed(2),
        y: (125 + Math.sin(a) * 99).toFixed(2),
        rot: i * 30,
        src: getUiAssetUrl(`/ui/glyph_${String(i + 1).padStart(2, '0')}.png`),
    };
});

const starPath = (r: number): string => {
    let p = '';
    for (let i = 0; i < 8; i++) {
        const a = (i * 45 * Math.PI) / 180;
        p += `${i ? 'L' : 'M'}${(125 + Math.cos(a) * r).toFixed(2)} ${(125 + Math.sin(a) * r).toFixed(2)}`;
    }
    return `${p}Z`;
};

const SQUARE_OUTER = `M${125 - 52} ${125 - 52}h104v104h-104Z`;
const STAR_INNER = starPath(62);

interface TurnTimerProps {
    isMyTurn: boolean;           // 自分のターンかどうか
    turnCount: number;           // ターン数（ターン変更検知用）
    activePlayerId: string;      // アクティブプレイヤーID（ターン変更検知用）
    onTimeUp: () => void;        // タイムアップ時のコールバック（ターン終了を呼ぶ）
    onTick?: (remainingSec: number) => void; // 残り 10 秒から 1 秒ごと（自分の手番だけ。警告の音用）
    timerEnabled: boolean;       // タイマー有効/無効
    isGameOver?: boolean;        // ゲーム終了フラグ（trueならタイマー停止）
    isPaused?: boolean;          // 一時停止フラグ（BattleIntro中など、trueならタイマー停止・非表示）
    scale?: number;              // スケールファクター
    buttonSize?: number;         // ボタンサイズ（デフォルト160）
    timerDuration?: number;      // タイマー秒数（デフォルト60）
    // 東洋風魔法陣ボタン描画モード（指定時はボタンとタイマーを一体描画）
    variant?: 'ring' | 'magic-circle';
    isEndingTurn?: boolean;
    /** ターン終了を予約している（先の予約が済んだら終わる） */
    isReserved?: boolean;
    isPressed?: boolean;
    isDisabled?: boolean;
    isLightMode?: boolean;
    buttonRef?: React.Ref<HTMLButtonElement>;
    onButtonMouseDown?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    onButtonMouseUp?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    onButtonMouseLeave?: () => void;
}

export const TurnTimer: React.FC<TurnTimerProps> = ({
    isMyTurn,
    turnCount,
    activePlayerId,
    onTimeUp,
    onTick,
    timerEnabled,
    isGameOver = false,
    isPaused = false,
    scale = 1,
    buttonSize = 160,
    timerDuration = 60,
    variant = 'ring',
    isEndingTurn = false,
    isReserved = false,
    isPressed = false,
    isDisabled = true,
    isLightMode = false,
    buttonRef,
    onButtonMouseDown,
    onButtonMouseUp,
    onButtonMouseLeave,
}) => {
    // 小数点以下の精度で残り時間を管理（滑らかなゲージ用）
    const [timeRemaining, setTimeRemaining] = useState(timerDuration);
    const [isWarning, setIsWarning] = useState(false);      // 残り15秒以下
    const [isUrgent, setIsUrgent] = useState(false);        // 残り10秒以下
    const intervalRef = useRef<number | null>(null);
    const lastTurnKeyRef = useRef<string>('');
    const endTimeRef = useRef<number>(0);                   // 終了予定時刻（Date.now()ベース）
    const onTimeUpRef = useRef(onTimeUp);                   // コールバックをRef化（依存回避）
    const timeUpCalledRef = useRef(false);                  // タイムアップ呼び出し済みフラグ
    const onTickRef = useRef(onTick);
    const lastTickRef = useRef(0);                          // 最後に知らせた残り秒（同じ秒で 2 度鳴らさない）

    // ユニークIDでスタイル名の衝突を回避
    const uniqueId = useId().replace(/:/g, '_');

    // 魔法陣の静止部分（12マスク・目盛り・回転格子・紋章）をメモ化し、16ms更新の負荷を抑える
    const magicStaticDefs = useMemo(() => {
        const discGradId = `tbDisc_${uniqueId}`;
        const bandGradId = `tbBand_${uniqueId}`;
        const glowFilterId = `tbGlow_${uniqueId}`;
        const h = GLYPH_SIZE / 2;
        return (
            <defs>
                <radialGradient id={discGradId} cx="0.42" cy="0.32">
                    <stop offset="0" stopColor={isEndingTurn ? '#7c5cd6' : '#3b62c4'} />
                    <stop offset="0.55" stopColor={isEndingTurn ? '#4f2fa3' : '#1a2f72'} />
                    <stop offset="1" stopColor={isEndingTurn ? '#201048' : '#090f2a'} />
                </radialGradient>
                <radialGradient id={bandGradId}>
                    <stop offset="0.72" stopColor="#05070f" />
                    <stop offset="0.9" stopColor="#121a33" />
                    <stop offset="1" stopColor="#05070f" />
                </radialGradient>
                {!isLightMode && (
                    <filter id={glowFilterId} x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="3" />
                    </filter>
                )}
                {GLYPH_POINTS.map((gp) => (
                    <mask
                        key={`m-${gp.index}`}
                        id={`gm_${uniqueId}_${gp.index}`}
                        maskUnits="userSpaceOnUse"
                        x={-h}
                        y={-h}
                        width={GLYPH_SIZE}
                        height={GLYPH_SIZE}
                    >
                        <image
                            href={gp.src}
                            x={-h}
                            y={-h}
                            width={GLYPH_SIZE}
                            height={GLYPH_SIZE}
                        />
                    </mask>
                ))}
            </defs>
        );
    }, [uniqueId, isEndingTurn, isLightMode]);

    const magicOuterBand = useMemo(() => (
        <>
            <circle cx="125" cy="125" r="118" fill={`url(#tbBand_${uniqueId})`} stroke="#d6b25e" strokeWidth="2" />
            <circle cx="125" cy="125" r="112.5" fill="none" stroke="#d6b25e" strokeWidth="0.8" opacity="0.6" />
            <circle cx="125" cy="125" r={GAUGE_R} fill="none" stroke="#0a0f20" strokeWidth="5" />
        </>
    ), [uniqueId]);

    const magicTicks = useMemo(() => (
        <>
            {TICK_POINTS.map((pt, i) => (
                <circle key={`t-${i}`} cx={pt.cx} cy={pt.cy} r="1.8" fill="#8a7440" />
            ))}
        </>
    ), []);

    const magicInnerDisc = useMemo(() => (
        <>
            <circle cx="125" cy="125" r="79" fill={`url(#tbDisc_${uniqueId})`} stroke="#d6b25e" strokeWidth="2" />
            <g className="g-turn-lat">
                <path d={SQUARE_OUTER} fill="none" stroke="#d6b25e" strokeWidth="1.4" opacity="0.32" />
                <path d={SQUARE_OUTER} transform="rotate(45 125 125)" fill="none" stroke="#d6b25e" strokeWidth="1.4" opacity="0.32" />
                <circle cx="125" cy="125" r="73.5" fill="none" stroke="#d6b25e" strokeWidth="1" opacity="0.5" strokeDasharray="2 6" />
            </g>
            <g className="g-turn-lat2">
                <path d={STAR_INNER} fill="none" stroke="#9fc2ff" strokeWidth="1" opacity="0.28" />
            </g>
            <circle className="g-turn-warn" cx="125" cy="125" r="78" fill="#c21a12" />
            <image
                className="g-turn-mark"
                href={getUiAssetUrl('/assets/tenfubu_mark.png')}
                x={125 - MARK_RADIUS}
                y={125 - MARK_RADIUS}
                width={MARK_RADIUS * 2}
                height={MARK_RADIUS * 2}
            />
        </>
    ), [uniqueId]);

    // 一時停止状態を追跡（解除時に終了時刻を再計算するため）
    const wasPausedRef = useRef(isPaused);

    // コールバックを常に最新に保つ
    useEffect(() => {
        onTimeUpRef.current = onTimeUp;
        onTickRef.current = onTick;
    }, [onTimeUp, onTick]);

    // ターンキー（ターン変更検知用）
    const turnKey = `${turnCount}-${activePlayerId}`;

    // タイマーリセット（isPausedがtrueの間は終了時刻を設定しない）
    const resetTimer = useCallback(() => {
        setTimeRemaining(timerDuration);
        setIsWarning(false);
        setIsUrgent(false);
        // isPaused中はendTimeを0にして、解除時に設定する
        endTimeRef.current = 0;
        timeUpCalledRef.current = false;
        lastTickRef.current = 0;
    }, [timerDuration]);

    // ターン変更時にタイマーリセット
    useEffect(() => {
        if (turnKey !== lastTurnKeyRef.current) {
            lastTurnKeyRef.current = turnKey;
            resetTimer();
        }
    }, [turnKey, resetTimer]);

    // isPaused解除時に終了時刻を再設定
    useEffect(() => {
        if (wasPausedRef.current && !isPaused) {
            // 一時停止解除: 現在のtimeRemainingベースで終了時刻を再計算
            endTimeRef.current = Date.now() + timeRemaining * 1000;
        }
        wasPausedRef.current = isPaused;
    }, [isPaused, timeRemaining]);

    // タイマー動作（Date.now()ベースで精度向上、小数点以下も更新）
    useEffect(() => {
        // タイマー無効 or 自分のターンでない or ゲーム終了 or 一時停止の場合は停止
        if (!timerEnabled || !isMyTurn || isGameOver || isPaused) {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
            return;
        }

        // 終了予定時刻が未設定なら設定
        if (endTimeRef.current === 0) {
            endTimeRef.current = Date.now() + timerDuration * 1000;
        }

        // タイマー開始（16msごとに更新して滑らかなゲージを実現）
        intervalRef.current = window.setInterval(() => {
            const now = Date.now();
            // 小数点以下2桁の精度で残り時間を計算
            const remaining = Math.max(0, (endTimeRef.current - now) / 1000);

            setTimeRemaining(remaining);

            // 警告状態更新（整数秒で判定）
            const remainingSec = Math.ceil(remaining);
            if (remainingSec <= 15 && remainingSec > 10) {
                setIsWarning(true);
                setIsUrgent(false);
            } else if (remainingSec <= 10) {
                setIsWarning(true);
                setIsUrgent(true);
            } else {
                setIsWarning(false);
                setIsUrgent(false);
            }

            // 残り 10 秒から 1 秒ごとに知らせる
            if (remainingSec <= 10 && remainingSec >= 1 && remainingSec !== lastTickRef.current) {
                lastTickRef.current = remainingSec;
                onTickRef.current?.(remainingSec);
            }

            // タイムアップ
            if (remaining <= 0 && !timeUpCalledRef.current) {
                timeUpCalledRef.current = true;
                if (intervalRef.current) {
                    clearInterval(intervalRef.current);
                    intervalRef.current = null;
                }
                // Refからコールバックを呼ぶ（依存配列に含めない）
                onTimeUpRef.current();
            }
        }, 16); // 約60fpsで滑らかに更新

        return () => {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        };
    }, [timerEnabled, isMyTurn, isGameOver, isPaused, timerDuration, turnKey]);

    // タイマー無効時 or 一時停止中は何も表示しない（magic-circle モードは静止した陣を表示する）
    const showProgress = timerEnabled && isMyTurn && !isPaused && !isGameOver;
    const clampedRemaining = showProgress ? Math.max(0, Math.min(timerDuration, timeRemaining)) : timerDuration;
    const elapsedFraction = showProgress ? 1 - clampedRemaining / Math.max(1, timerDuration) : 0;
    const litCount = showProgress ? Math.min(GLYPH_COUNT, Math.floor(elapsedFraction * GLYPH_COUNT + 1e-6)) : 0;

    // 12個の刻印要素をメモ化し、点灯数 litCount が変わった時だけ再生成する（Hooks順を保つため分岐前に配置）
    const magicGlyphs = useMemo(() => {
        const h = GLYPH_SIZE / 2;
        return GLYPH_POINTS.map((gp) => {
            const isOn = gp.index < litCount;
            const isRed = gp.index >= 9;
            return (
                <g
                    key={`g-${gp.index}`}
                    className={`g-turn-glyph${isOn ? ' is-on' : ''}${isRed ? ' is-red' : ''}`}
                    transform={`translate(${gp.x} ${gp.y}) rotate(${gp.rot})`}
                >
                    <g className="g-turn-gi">
                        <rect
                            x={-h}
                            y={-h}
                            width={GLYPH_SIZE}
                            height={GLYPH_SIZE}
                            mask={`url(#gm_${uniqueId}_${gp.index})`}
                        />
                    </g>
                </g>
            );
        });
    }, [uniqueId, litCount]);

    if (variant !== 'magic-circle' && (!timerEnabled || isPaused)) {
        return null;
    }

    if (variant === 'magic-circle') {
        const isCircleUrgent = showProgress && elapsedFraction >= 0.75 && elapsedFraction < 1;
        const isCircleShake = showProgress && isUrgent;
        const svgSize = Math.round(buttonSize * 1.25) * scale;
        const hitSize = svgSize * (236 / 250);
        // 負の値で時計回りに減少（12時スタート・12刻印の点灯方向と一致）
        const dashOffset = elapsedFraction === 0 ? 0 : -GAUGE_CIRC * elapsedFraction;
        const gaugeStroke = isCircleUrgent ? '#ff6a4a' : '#ffd166';
        const glowFilterId = `tbGlow_${uniqueId}`;
        const rootClass = [
            'g-turn-circle',
            !isMyTurn && !isEndingTurn ? 'is-off' : '',
            isEndingTurn ? 'is-busy' : isReserved ? 'is-reserved' : '',
            isPressed && !isDisabled ? 'is-pressed' : '',
            isCircleUrgent ? 'is-urgent' : '',
            isCircleShake ? 'is-urgent-shake' : '',
            isLightMode ? 'is-light' : '',
        ].filter(Boolean).join(' ');

        return (
            <div className={rootClass} style={{ width: buttonSize * scale, height: buttonSize * scale }}>
                <svg className="g-turn-svg" width={svgSize} height={svgSize} viewBox="0 0 250 250" aria-hidden="true">
                    {magicStaticDefs}
                    <g className="g-turn-body">
                        <g className="g-turn-disc">
                            {magicOuterBand}
                            {showProgress && elapsedFraction < 1 && (
                                <circle
                                    cx="125"
                                    cy="125"
                                    r={GAUGE_R}
                                    fill="none"
                                    stroke={gaugeStroke}
                                    strokeWidth="3.2"
                                    strokeLinecap="round"
                                    strokeDasharray={GAUGE_CIRC}
                                    strokeDashoffset={dashOffset}
                                    transform="rotate(-90 125 125)"
                                    filter={isLightMode ? undefined : `url(#${glowFilterId})`}
                                    style={{ opacity: 0.9 }}
                                />
                            )}
                            {showProgress && elapsedFraction < 1 && (
                                <circle
                                    cx="125"
                                    cy="125"
                                    r={GAUGE_R}
                                    fill="none"
                                    stroke={gaugeStroke}
                                    strokeWidth="2.6"
                                    strokeLinecap="round"
                                    strokeDasharray={GAUGE_CIRC}
                                    strokeDashoffset={dashOffset}
                                    transform="rotate(-90 125 125)"
                                />
                            )}
                            {magicTicks}
                            {magicGlyphs}
                            {magicInnerDisc}
                        </g>
                        {isEndingTurn ? (
                            <text className="g-turn-label" x="125" y="134">処理中...</text>
                        ) : isMyTurn && isReserved ? (
                            <>
                                <text className="g-turn-label" x="125" y="116">終了</text>
                                <text className="g-turn-label" x="125" y="154">予約中</text>
                            </>
                        ) : isMyTurn ? (
                            <>
                                <text className="g-turn-label" x="125" y="116">ターン</text>
                                <text className="g-turn-label" x="125" y="154">終了</text>
                            </>
                        ) : (
                            <>
                                <text className="g-turn-label" x="125" y="118">相手の</text>
                                <text className="g-turn-label" x="125" y="149">ターン</text>
                            </>
                        )}
                    </g>
                </svg>
                <button
                    ref={buttonRef}
                    type="button"
                    aria-label={isEndingTurn ? '処理中' : isMyTurn ? isReserved ? 'ターン終了の予約を取り消す' : 'ターン終了' : '相手のターン'}
                    disabled={isDisabled}
                    onMouseDown={onButtonMouseDown}
                    onMouseUp={onButtonMouseUp}
                    onMouseLeave={onButtonMouseLeave}
                    style={{
                        position: 'absolute',
                        left: '50%',
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: hitSize,
                        height: hitSize,
                        borderRadius: '50%',
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: isDisabled ? 'default' : 'pointer',
                        zIndex: 2,
                    }}
                />
            </div>
        );
    }

    // ゲージの計算（小数点以下の精度で滑らかに）
    const progress = timeRemaining / timerDuration; // 1 → 0
    const radius = (buttonSize / 2 + 12) * scale;   // ボタンより少し大きい
    const strokeWidth = 6 * scale;
    const circumference = 2 * Math.PI * radius;
    // 負の値で時計回りに減少（12時スタート）
    const strokeDashoffset = -circumference * (1 - progress);

    // 振動の強度（残り10秒〜0秒で増加: 0→1）
    const remainingSec = Math.ceil(timeRemaining);
    const shakeIntensity = isUrgent ? Math.min(1, (10 - remainingSec) / 10) : 0;
    // 振動アニメーション速度（強度が増すほど速くなる）
    const shakeDuration = Math.max(0.05, 0.15 - shakeIntensity * 0.1);

    // 色の決定
    let gaugeColor = '#4299e1'; // 通常：青
    if (isWarning && !isUrgent) {
        gaugeColor = '#f6ad55'; // 警告：オレンジ
    } else if (isUrgent) {
        gaugeColor = '#e53e3e'; // 緊急：赤
    }

    // 光彩のためのパディング
    const glowPadding = 20 * scale;
    const totalSize = radius * 2 + strokeWidth + glowPadding * 2;

    return (
        <div
            style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: totalSize,
                height: totalSize,
                pointerEvents: 'none',
                zIndex: 10,
                animation: isUrgent ? `timerShake${uniqueId} ${shakeDuration}s ease-in-out infinite` : undefined,
            }}
        >
            {/* 円形ゲージ */}
            <svg
                width={totalSize}
                height={totalSize}
                style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    overflow: 'visible', // 光彩がはみ出ても表示
                }}
            >
                {/* 背景リング（暗い） */}
                <circle
                    cx={totalSize / 2}
                    cy={totalSize / 2}
                    r={radius}
                    fill="none"
                    stroke="rgba(0,0,0,0.3)"
                    strokeWidth={strokeWidth}
                />
                {/* ゲージリング（時計回りに減少） */}
                <circle
                    cx={totalSize / 2}
                    cy={totalSize / 2}
                    r={radius}
                    fill="none"
                    stroke={gaugeColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{
                        transform: 'rotate(-90deg)',
                        transformOrigin: 'center',
                    }}
                />
                {/* 警告時の光彩リング */}
                {isWarning && (
                    <circle
                        cx={totalSize / 2}
                        cy={totalSize / 2}
                        r={radius}
                        fill="none"
                        stroke={gaugeColor}
                        strokeWidth={strokeWidth * 2}
                        opacity={0.3}
                        style={{
                            filter: `blur(${6 * scale}px)`,
                            animation: isUrgent ? `timerPulse${uniqueId} 0.5s ease-in-out infinite` : `timerPulse${uniqueId} 1s ease-in-out infinite`,
                        }}
                    />
                )}
            </svg>

            {/* アニメーション用スタイル（ユニークIDで名前衝突回避） */}
            <style>{`
                @keyframes timerPulse${uniqueId} {
                    0%, 100% { opacity: 0.3; }
                    50% { opacity: 0.5; }
                }
                @keyframes timerShake${uniqueId} {
                    0%, 100% { transform: translate(-50%, -50%) translate(0, 0); }
                    25% { transform: translate(-50%, -50%) translate(${2 * scale}px, ${-2 * scale}px); }
                    50% { transform: translate(-50%, -50%) translate(${-2 * scale}px, ${2 * scale}px); }
                    75% { transform: translate(-50%, -50%) translate(${2 * scale}px, ${1 * scale}px); }
                }
            `}</style>
        </div>
    );
};
