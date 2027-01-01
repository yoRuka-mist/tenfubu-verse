import React from 'react';
import { DESCENT_LAND_MS, ENTRANCE_TIME } from './entranceFxRender';
import { FX_LAYER, easeBetween, useScreenFx } from './useScreenFx';

/** 進化した姿が、ふわっと消える時間 */
const VANISH_MS = 420;
const FALL_FROM_MS = 650;
/** 降りてくるカードは、この倍の大きさで描いて縮めて使う（小さく描いて伸ばすと粗く見える） */
const SHARP = 2;

/**
 * 〈ゴッド〉あじゃの超進化の降臨。進化した姿が消え、天からの光と羽の中を、手前から盤面へ少しずつ降りてきて着地し、
 * （盤面を真上から見ているので、高い所 = 手前 = 大きく見える）
 * 光が集まって、ぴかっと光ると、神の光をまとっている（絵は entranceFxRender.ts の DESCENT）
 */
export const DescentFx: React.FC<{
    /** 進化した所（画面の座標。カードの真ん中）と大きさ */
    from: { x: number; y: number; width: number; height: number; tilt: number };
    land: { x: number; y: number };
    width: number;
    height: number;
    /** 進化した絵（大きい姿） */
    art: React.ReactNode;
    /** 降りてくるカードと、神の光をまとったカード */
    face: React.ReactNode;
    divineFace: React.ReactNode;
    light?: boolean;
    onEnd: () => void;
}> = ({ from, land, width, height, art, face, divineFace, light = false, onEnd }) => {
    const big = React.useRef<HTMLDivElement>(null);
    const card = React.useRef<HTMLDivElement>(null);
    const [divine, setDivine] = React.useState(false);
    const ended = React.useRef(false);
    const time = ENTRANCE_TIME.DESCENT;
    const { root, back, front } = useScreenFx({
        theme: 'DESCENT', land, height, light,
        onFrame: ms => {
            const gone = easeBetween(0, VANISH_MS, ms);
            if (big.current) {
                big.current.style.opacity = String(1 - gone);
                big.current.style.filter = `brightness(${1 + 1.4 * gone}) blur(${(gone * 12).toFixed(1)}px)`;
                big.current.style.transform = `translate(-50%, -50%) rotateZ(${from.tilt * (1 - gone)}deg) scale(${1 + 0.12 * gone})`;
            }
            if (card.current) {
                // 上ほど速く、着く手前はごくゆっくり。左右に少し揺れて、着いたら止まる
                const k = Math.min(1, Math.max(0, (ms - FALL_FROM_MS) / (DESCENT_LAND_MS - FALL_FROM_MS)));
                const left = Math.pow(1 - k, 1.9), t = (ms - FALL_FROM_MS) / 1000;
                const near = 1 / (1 - 0.66 * left), lean = 0.3 * (near - 1);   // 手前にあるほど大きく、画面の外側へ寄る
                const bob = ms > DESCENT_LAND_MS ? Math.sin(Math.min(1, (ms - DESCENT_LAND_MS) / 260) * Math.PI) * 0.03 : 0;
                card.current.style.opacity = String(easeBetween(FALL_FROM_MS, FALL_FROM_MS + 450, ms));
                card.current.style.transform = `translate(${(Math.sin(t * 2.6) * 0.2 * left * width + (land.x - window.innerWidth / 2) * lean).toFixed(2)}px, ${(Math.cos(t * 2.1) * 0.12 * left * width + (land.y - window.innerHeight / 2) * lean).toFixed(2)}px) rotateZ(${(Math.sin(t * 2.6 + 0.7) * 5 * left).toFixed(2)}deg) scale(${((near - bob) / SHARP).toFixed(4)})`;
                card.current.style.filter = `brightness(${(1 + 0.35 * left + 0.9 * easeBetween(DESCENT_LAND_MS + 100, time.burst, ms) * (ms < time.burst ? 1 : Math.max(0, 1 - (ms - time.burst) / 350))).toFixed(3)})`;
            }
            if (ms >= time.burst && !divine) setDivine(true);
        },
        onEnd: () => {
            if (ended.current) return;
            ended.current = true;
            onEnd();
        },
    });
    return (
        <div ref={root} data-descent="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
            <canvas ref={back} aria-hidden style={FX_LAYER} />
            <div ref={card} style={{ position: 'absolute', left: land.x - width * SHARP / 2, top: land.y - height * SHARP / 2, width: width * SHARP, height: height * SHARP, opacity: 0, willChange: 'transform' }}>
                {/* 光をまとった姿は描き始めが重いので、見えない濃さで先に置いておく */}
                <div style={{ position: 'absolute', left: 0, top: 0, width, height, zoom: SHARP, opacity: divine ? 1 : 0.004 }}>{divineFace}</div>
                {!divine && <div style={{ position: 'absolute', left: 0, top: 0, width, height, zoom: SHARP }}>{face}</div>}
            </div>
            <canvas ref={front} aria-hidden style={FX_LAYER} />
            <div ref={big} style={{ position: 'absolute', left: from.x, top: from.y, width: from.width, height: from.height, transform: 'translate(-50%, -50%)', borderRadius: 16, overflow: 'hidden' }}>{art}</div>
        </div>
    );
};
