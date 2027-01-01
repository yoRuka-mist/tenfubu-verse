import React from 'react';
import { ENTRANCE_DISSOLVE_MS, ENTRANCE_TIME, type EntranceTheme } from './entranceFxRender';
import { MoaiFx, type MoaiHandle } from './MoaiFx';
import { FX_LAYER, easeBetween, useScreenFx } from './useScreenFx';

interface Props {
    theme: EntranceTheme;
    /** 手札・手前・場の位置（画面の座標。カードの真ん中） */
    start: { x: number; y: number };
    near: { x: number; y: number };
    land: { x: number; y: number };
    width: number;
    height: number;
    face: React.ReactNode;
    back: React.ReactNode;
    light?: boolean;
    /** 山場（揺れ）。before は山場の前の小さな揺れ（モアイが突き刺さる） */
    onBurst: (before?: boolean) => void;
    /** 演出が晴れて、カードが見え始めた時（セリフ） */
    onReveal: () => void;
    /** 押した所の下にある物も、そのまま操作できるようにする（自分のカード。飛ばしながら次の操作ができる） */
    passThrough?: boolean;
    /** 終わり（ここで場に出す）。押して飛ばした時は skipped */
    onDone: (skipped: boolean) => void;
}

/** 手札から手前へ回りながら来て、ほどけて消える時間 */
const FLY_MS = 300;
const VANISH_MS = 240;
/** 手前に来た時の大きさ。この大きさで描いておき、縮めて使う（小さく描いて伸ばすと粗く見える）。Card.css の entranceFly と組 */
const FLY_ZOOM = 2.5;
/** 出した時の指やマウスが、そのまま「飛ばす」にならないように待つ時間 */
const SKIP_AFTER_MS = 350;

/**
 * 切り札の登場演出。手札のカードが手前に来て消え、画面全体に演出がかかり、それが晴れると場にカードがある。
 * 絵は entranceFxRender.ts、時刻は ENTRANCE_TIME。WebGL が無い端末でも、時刻は同じまま絵だけ省く（通信の相手とずれない）
 */
export const EntranceFx: React.FC<Props> = props => {
    const { theme, start, near, land, width, height, face, back, light = false } = props;
    const gray = React.useRef<HTMLDivElement>(null);
    const card = React.useRef<HTMLDivElement>(null);
    const moai = React.useRef<MoaiHandle>(null);
    const done = React.useRef({ burst: false, reveal: false, end: false });
    const time = ENTRANCE_TIME[theme];
    const finish = (skipped: boolean) => {
        if (done.current.end) return;
        done.current.end = true;
        props.onDone(skipped);
    };
    const skip = React.useRef(finish);
    skip.current = finish;
    const { root, back: backCanvas, front: frontCanvas, startedAt } = useScreenFx({
        theme, land, height, light, drawFrom: FLY_MS * 0.5,
        onFrame: (ms, canDraw) => {
            if (!done.current.burst && ms >= time.burst) { done.current.burst = true; props.onBurst(); }
            moai.current?.frame(ms, canDraw);
            if (!done.current.reveal && ms >= time.clear + 120) { done.current.reveal = true; props.onReveal(); }
            if (card.current) card.current.style.opacity = String(canDraw ? (ms >= time.show ? 1 : 0) : easeBetween(time.burst, time.clear, ms));
            // yoRuka は、画面の色を抜いて墨絵にする
            if (theme === 'YORUKA' && gray.current) {
                const g = easeBetween(500, 850, ms) * (1 - easeBetween(time.clear + 20, time.end - 80, ms));
                const filter = g > 0.01 ? `grayscale(${g.toFixed(3)}) contrast(${(1 + 0.5 * g).toFixed(3)}) brightness(${(1 + 0.08 * g).toFixed(3)})` : 'none';
                gray.current.style.backdropFilter = filter;
                gray.current.style.setProperty('-webkit-backdrop-filter', filter);
            }
        },
        onEnd: () => finish(false),
    });

    React.useEffect(() => {
        const press = () => { if (performance.now() - startedAt.current > SKIP_AFTER_MS) skip.current(true); };
        window.addEventListener('pointerdown', press, true);
        return () => window.removeEventListener('pointerdown', press, true);
    }, [startedAt]);

    return (
        <div ref={root} data-entrance={theme}
            style={{ position: 'absolute', inset: 0, zIndex: 9999, pointerEvents: props.passThrough ? 'none' : 'auto', overflow: 'hidden', perspective: '1200px', cursor: 'pointer' }}>
            {theme === 'YORUKA' && <div ref={gray} style={FX_LAYER} />}
            <canvas ref={backCanvas} aria-hidden style={FX_LAYER} />
            <div ref={card} style={{ position: 'absolute', left: land.x - width / 2, top: land.y - height / 2, width, height, opacity: 0, pointerEvents: 'none' }}>{face}</div>
            {theme === 'MASASAN' && <MoaiFx ref={moai} land={land} height={height} onLand={() => props.onBurst(true)}><canvas ref={frontCanvas} aria-hidden style={FX_LAYER} /></MoaiFx>}
            {theme !== 'MASASAN' && <canvas ref={frontCanvas} aria-hidden style={FX_LAYER} />}
            <div className="entrance-fly" style={{
                left: near.x - width * FLY_ZOOM / 2, top: near.y - height * FLY_ZOOM / 2, width: width * FLY_ZOOM, height: height * FLY_ZOOM,
                '--sx': `${start.x - near.x}px`, '--sy': `${start.y - near.y}px`,
                animation: `entranceFly ${FLY_MS}ms linear both, entranceNear ${ENTRANCE_DISSOLVE_MS - FLY_MS}ms ${FLY_MS}ms ease-out forwards, entranceVanish ${VANISH_MS}ms ${ENTRANCE_DISSOLVE_MS}ms ease-in forwards`,
            } as React.CSSProperties}>
                <div className="entrance-face"><div style={{ zoom: FLY_ZOOM, width, height }}>{face}</div></div>
                <div className="entrance-face entrance-back"><div style={{ zoom: FLY_ZOOM, width, height }}>{back}</div></div>
            </div>
        </div>
    );
};
