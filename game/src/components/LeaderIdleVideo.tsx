import React, { useEffect, useRef } from 'react';
import type { ClassType } from '../core/types';
import { assetUrl } from '../ui/classInfo';

const reduceMotion = (): boolean =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const SIZE = 512; // 動画の大きさと同じ
const HIT_FADE_MS = 140; // 被弾の終わりから待機へ重ねてつなぐ長さ（どちらも同じ立ち姿）

const hitPlayers = new WeakMap<HTMLCanvasElement, () => void>();

const createVideo = (file: string): HTMLVideoElement => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = assetUrl(file);
    return video;
};

/** 新しいコマが出るたびに draw を呼ぶ。対応していないブラウザでは画面の更新ごとに呼ぶ */
const watchFrames = (video: HTMLVideoElement, draw: () => void): (() => void) => {
    const byFrame = typeof video.requestVideoFrameCallback === 'function';
    let handle = 0;
    const tick = () => {
        if (byFrame || !video.paused) draw();
        handle = byFrame ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    };
    handle = byFrame ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    return () => { if (byFrame) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle); };
};

/**
 * リーダーの動き（音なし）。静止画の上に canvas を重ね、待機（約 5 秒のループ）と被弾（1 回だけ・playLeaderHit で再生）を描く。
 * 動画は画面に置かず、裏で再生して 1 コマずつ canvas に写す。<video> を直接置くと、Windows 11 の Chrome で
 * 最大化している時に画面の更新が止まる事があったため（進行と音は続く。最大化を解くと直る。2026-12-31）。
 * offset: 待機を半周ずらして始める（同じクラス同士の対戦で、2 人が同時にまばたきしないように）。
 * 最初のコマを描くまでは透明なので、読み込み中・再生できない端末・動きを減らす設定では下の静止画が見える
 */
export const LeaderIdleVideo: React.FC<{ cls: ClassType; offset?: boolean }> = ({ cls, offset = false }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const file = `${cls.toLowerCase()}.mp4`;
        const idle = createVideo(`/leaders/idle/${file}`);
        const hit = createVideo(`/leaders/hit/${file}`);
        idle.loop = true;
        let hitting = false;
        let fadeStart: number | null = null;
        let fadeFrame = 0;

        const ready = (video: HTMLVideoElement) => !video.error && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
        const draw = () => {
            const main = hitting ? hit : idle;
            if (!ready(main)) return; // 準備ができるまで、前のコマを残す
            ctx.globalAlpha = 1;
            ctx.drawImage(main, 0, 0, SIZE, SIZE);
            const left = fadeStart === null ? 0 : 1 - (performance.now() - fadeStart) / HIT_FADE_MS;
            if (left > 0) {
                ctx.globalAlpha = left;
                ctx.drawImage(hit, 0, 0, SIZE, SIZE);
            }
            canvas.style.opacity = '1';
        };
        const fade = () => {
            draw();
            if (fadeStart !== null && performance.now() - fadeStart < HIT_FADE_MS) fadeFrame = requestAnimationFrame(fade);
            else fadeStart = null;
        };
        const playIdle = () => { idle.play().catch(() => { /* 再生できない端末では静止画のまま */ }); };

        if (offset) idle.addEventListener('loadedmetadata', () => { idle.currentTime = idle.duration / 2; }, { once: true });
        hit.addEventListener('ended', () => {
            // 被弾の最後のコマと待機の最初のコマは同じ立ち姿。待機を頭から始めて、上の被弾を薄くする
            const back = () => { hitting = false; fadeStart = performance.now(); fade(); };
            idle.addEventListener('seeked', back, { once: true });
            idle.currentTime = 0;
            playIdle();
        });
        const onVisible = () => { if (document.visibilityState === 'visible' && !hitting && idle.paused) playIdle(); };
        document.addEventListener('visibilitychange', onVisible);
        const stopIdle = watchFrames(idle, () => { if (!hitting) draw(); });
        const stopHit = watchFrames(hit, () => { if (hitting) draw(); });
        hitPlayers.set(canvas, () => {
            if (!ready(hit)) return;
            cancelAnimationFrame(fadeFrame);
            fadeStart = null;
            hit.currentTime = 0;
            hit.play().then(() => { hitting = true; idle.pause(); }).catch(() => { /* 再生できない端末では、今までの光と揺れだけにする */ });
        });
        playIdle();
        return () => {
            stopIdle();
            stopHit();
            cancelAnimationFrame(fadeFrame);
            document.removeEventListener('visibilitychange', onVisible);
            hitPlayers.delete(canvas);
            for (const video of [idle, hit]) { video.pause(); video.removeAttribute('src'); video.load(); }
            canvas.style.opacity = '0';
        };
    }, [cls, offset]);

    if (reduceMotion()) return null;
    return (
        <canvas ref={canvasRef} data-leader-motion="" width={SIZE} height={SIZE} aria-hidden="true"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', pointerEvents: 'none', opacity: 0, transition: 'opacity .35s ease' }} />
    );
};

/** 被弾の動きを頭から再生する（続けて当たったら最初からやり直す）。読み込めていない時は何もしない */
export function playLeaderHit(face: HTMLElement | null | undefined): void {
    const canvas = face?.querySelector<HTMLCanvasElement>('[data-leader-motion]');
    if (canvas) hitPlayers.get(canvas)?.();
}
