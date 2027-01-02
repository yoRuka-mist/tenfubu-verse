import React, { useState, useEffect } from 'react';
import { HomeScreen, type HomeScreenProps } from './HomeScreen';
import { playSe, preloadSe } from '../audio/se';
import { enterFullscreen, readFullscreenPref } from '../core/fullscreen';
import { FullscreenButton } from '../ui/Fullscreen';
import { playVoice, TITLE_VOICE } from '../audio/voice';

// Helper function to resolve asset paths with base URL for GitHub Pages deployment
const getAssetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${base}${cleanPath}`;
};

// App Version
// 細かい更新は 2.11 → 2.12、まとまった区切りは 2.1 → 2.2（公開のたびに上げて、お知らせ notices.ts にも同じ番号で書く）
const APP_VERSION = 'Ver 2.36';
/** 押した時の音（太鼓＋拍子木＋鈴。docs/v2/sound/title_start） */
const START_SE = 'title_start';
/** 押した音の頭がはっきり聞こえるよう、セリフはこれだけ後から */
const VOICE_DELAY_MS = 220;
// Ver 2.x の副題（同じ名前の曲がある）。読みは「いま、あかつきへ」
const SUBTITLE = ['今', '、', '暁へ'] as const;

// Base dimensions for scaling
const BASE_WIDTH = 1280;
const BASE_HEIGHT = 720;

interface TitleScreenProps extends Omit<HomeScreenProps, 'version'> {
    returnToHome?: boolean; // 戦闘終了後にホームへ直接戻る
}

/** タイトル（GAME START）。押すとホーム（HomeScreen）へ */
export const TitleScreen: React.FC<TitleScreenProps> = ({ returnToHome = false, ...homeProps }) => {
    // 画面フェーズ: 'title' = GAME START画面, 'home' = ホーム画面
    const [phase, setPhase] = useState<'title' | 'home'>(returnToHome ? 'home' : 'title');
    const [titleAnimating, setTitleAnimating] = useState(false);
    const [pressAt, setPressAt] = useState({ x: 0, y: 0 }); // 押した所（そこから光が広がる）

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

    // 押した音と開始のセリフを先に読んでおく（押した瞬間に鳴らす）
    useEffect(() => {
        if (!returnToHome) preloadSe([START_SE, TITLE_VOICE]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // タイトル→ホームへの遷移
    // 決定: 文字はその場に残し、光が脈打って広がってから静かに消える（約 1.4 秒）
    const handleGameStart = (event: React.MouseEvent) => {
        if (titleAnimating) return;
        if (readFullscreenPref()) void enterFullscreen(); // 前に全画面で遊んでいたら、同じにして始める
        setPressAt({ x: event.clientX, y: event.clientY });
        setTitleAnimating(true);
        const settings = homeProps.audioSettings;
        if (settings.seEnabled) playSe(START_SE, settings.se * 1.4);
        setTimeout(() => playVoice(TITLE_VOICE, settings, 1.4), VOICE_DELAY_MS); // ホームに移っても最後まで鳴る
        setTimeout(() => {
            setPhase('home');
            setTitleAnimating(false);
        }, 1400);
    };

    // Scaled sizes
    const titleFontSize = 9 * scale;

    if (phase === 'home') return <HomeScreen version={APP_VERSION} {...homeProps} />;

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
                <FullscreenButton className="fs-corner" />
                {/* Background */}
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundImage: `url(${getAssetUrl('/title/background.png')})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    transformOrigin: `${pressAt.x}px ${pressAt.y}px`,
                    animation: titleAnimating ? 'titleBgPunch 0.9s both' : 'none',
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

                {/* 押した所から広がる光: 一瞬の明るさと、金の輪 2 本 */}
                {titleAnimating && (
                    <div aria-hidden style={{ position: 'absolute', left: pressAt.x, top: pressAt.y, zIndex: 3, pointerEvents: 'none' }}>
                        <div className="title-press-glow" />
                        <div className="title-press-ring" />
                        <div className="title-press-ring" style={{ animationDelay: '0.09s', borderWidth: 2 }} />
                    </div>
                )}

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
                        {/* 副題: 夜明けの光の色 */}
                        <div style={{
                            position: 'relative',
                            marginTop: `${0.2 * scale}rem`,
                            paddingLeft: `${0.7 * scale}rem`, // 最後の字の後ろの字間の分だけ右へ寄せ、見た目を中央に
                            textAlign: 'center',
                            fontFamily: 'Tamanegi, sans-serif',
                            fontSize: `${5 * scale}rem`,
                            lineHeight: 1.2,
                            letterSpacing: `${0.7 * scale}rem`,
                            whiteSpace: 'nowrap',
                            color: '#fff0cf',
                            textShadow: '0 0 6px rgba(255, 176, 84, 1), 0 0 20px rgba(255, 140, 60, 0.95), 0 0 48px rgba(255, 96, 40, 0.8), 0 0 90px rgba(255, 96, 40, 0.5)',
                        }}>
                            {SUBTITLE[0]}
                            {/* 「、」は全角の右側が空くので、その分を詰める */}
                            <span style={{ marginRight: '-0.62em' }}>{SUBTITLE[1]}</span>
                            {SUBTITLE[2]}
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
                    @keyframes titleBgPunch {
                        0% { transform: scale(1); filter: brightness(1); animation-timing-function: cubic-bezier(0.1, 0.8, 0.3, 1); }
                        12% { transform: scale(1.045); filter: brightness(1.55); animation-timing-function: cubic-bezier(0.3, 0, 0.2, 1); }
                        100% { transform: scale(1); filter: brightness(1); }
                    }
                    .title-press-glow, .title-press-ring { position: absolute; border-radius: 50%; }
                    .title-press-glow {
                        width: 70vmin; height: 70vmin; margin: -35vmin;
                        background: radial-gradient(circle, rgba(255, 250, 230, 0.95) 0%, rgba(255, 205, 120, 0.5) 22%, rgba(255, 130, 70, 0.16) 48%, transparent 70%);
                        mix-blend-mode: screen;
                        animation: titlePressGlow 0.6s cubic-bezier(0.1, 0.7, 0.3, 1) both;
                    }
                    .title-press-ring {
                        width: 60vmin; height: 60vmin; margin: -30vmin; box-sizing: border-box;
                        border: 5px solid rgba(255, 226, 160, 0.95);
                        box-shadow: 0 0 24px rgba(255, 180, 90, 0.8), inset 0 0 24px rgba(255, 180, 90, 0.5);
                        animation: titlePressRing 0.7s cubic-bezier(0.12, 0.75, 0.25, 1) both;
                    }
                    @keyframes titlePressGlow { 0% { transform: scale(0.25); opacity: 0; } 12% { opacity: 1; } 100% { transform: scale(1.25); opacity: 0; } }
                    @keyframes titlePressRing { 0% { transform: scale(0.06); opacity: 1; } 55% { opacity: 0.7; } 100% { transform: scale(1.5); opacity: 0; } }
                    @keyframes startPressed {
                        0% { opacity: 1; transform: scale(1); }
                        10% { opacity: 1; transform: scale(0.88); }
                        38% { opacity: 1; transform: scale(1.14); text-shadow: 0 0 18px #fff, 0 0 36px rgba(255, 180, 200, 0.9); }
                        100% { opacity: 0; transform: scale(1.02); }
                    }
                    @keyframes titleFadeAway {
                        0% { opacity: 1; filter: blur(0); transform: scale(1); }
                        100% { opacity: 0; filter: blur(4px); transform: scale(1.03); }
                    }
                `}</style>
            </div>
        );
};
