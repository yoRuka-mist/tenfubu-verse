import React, { useState } from 'react';
import type { ClassType } from '../core/types';
import { assetUrl } from '../ui/classInfo';

const reduceMotion = (): boolean =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const layer: React.CSSProperties = {
    position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', pointerEvents: 'none',
};
const HIT_FADE_MS = 140; // 被弾の終わりから待機へ重ねてつなぐ長さ（どちらも同じ立ち姿）

/**
 * リーダーの動き（音なし）。静止画の上に、待機（約 5 秒のループ）と被弾（1 回だけ・playLeaderHit で再生）を重ねて置く。
 * offset: 待機を半周ずらして始める（同じクラス同士の対戦で、2 人が同時にまばたきしないように）。
 * 再生が始まるまでは透明なので、読み込み中・再生できない端末・動きを減らす設定では下の静止画が見える
 */
export const LeaderIdleVideo: React.FC<{ cls: ClassType; offset?: boolean }> = ({ cls, offset = false }) => {
    const [playingCls, setPlayingCls] = useState<ClassType | null>(null);
    if (reduceMotion()) return null;
    const file = `${cls.toLowerCase()}.mp4`;
    return (
        <>
            <video
                key={cls}
                data-leader-idle=""
                src={assetUrl(`/leaders/idle/${file}`)}
                autoPlay loop muted playsInline disablePictureInPicture
                preload="auto" tabIndex={-1} aria-hidden="true"
                onLoadedMetadata={event => { if (offset) event.currentTarget.currentTime = event.currentTarget.duration / 2; }}
                onPlaying={() => setPlayingCls(cls)}
                onError={() => setPlayingCls(null)}
                style={{ ...layer, opacity: playingCls === cls ? 1 : 0, transition: 'opacity .35s ease' }}
            />
            <video
                key={`hit-${cls}`}
                data-leader-hit=""
                src={assetUrl(`/leaders/hit/${file}`)}
                muted playsInline disablePictureInPicture
                preload="auto" tabIndex={-1} aria-hidden="true"
                onEnded={event => endHit(event.currentTarget)}
                onError={event => { event.currentTarget.style.visibility = 'hidden'; }}
                style={{ ...layer, visibility: 'hidden' }}
            />
        </>
    );
};

function endHit(hit: HTMLVideoElement): void {
    // 被弾の最後のコマと待機の最初のコマは同じ立ち姿。待機を頭から始めて、上の被弾を薄くする
    const idle = hit.parentElement?.querySelector<HTMLVideoElement>('[data-leader-idle]');
    if (idle) {
        idle.currentTime = 0;
        idle.play().catch(() => { /* 再生できない端末では静止画のまま */ });
    }
    const fade = hit.animate([{ opacity: 1 }, { opacity: 0 }], { duration: HIT_FADE_MS, easing: 'ease-out' });
    fade.onfinish = () => { hit.style.visibility = 'hidden'; };
}

/** 被弾の動きを頭から再生する（続けて当たったら最初からやり直す）。読み込めていない時は何もしない */
export function playLeaderHit(face: HTMLElement | null | undefined): void {
    const hit = face?.querySelector<HTMLVideoElement>('[data-leader-hit]');
    if (!hit || hit.error || hit.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    hit.getAnimations().forEach(animation => animation.cancel());
    hit.currentTime = 0;
    hit.play().then(() => {
        hit.style.visibility = 'visible';
        hit.parentElement?.querySelector<HTMLVideoElement>('[data-leader-idle]')?.pause();
    }).catch(() => { /* 再生できない端末では、今までの光と揺れだけにする */ });
}
