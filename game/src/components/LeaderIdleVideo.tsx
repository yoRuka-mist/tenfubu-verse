import React, { useState } from 'react';
import type { ClassType } from '../core/types';
import { assetUrl } from '../ui/classInfo';

const reduceMotion = (): boolean =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * リーダーの待機の動き（約 5 秒のループ・音なし）。静止画の上に重ねて置く。
 * offset: 半周ずらして始める（同じクラス同士の対戦で、2 人が同時にまばたきしないように）。
 * 再生が始まるまでは透明なので、読み込み中・再生できない端末・動きを減らす設定では下の静止画が見える
 */
export const LeaderIdleVideo: React.FC<{ cls: ClassType; offset?: boolean }> = ({ cls, offset = false }) => {
    const [playingCls, setPlayingCls] = useState<ClassType | null>(null);
    if (reduceMotion()) return null;
    return (
        <video
            key={cls}
            src={assetUrl(`/leaders/idle/${cls.toLowerCase()}.mp4`)}
            autoPlay loop muted playsInline disablePictureInPicture
            preload="auto" tabIndex={-1} aria-hidden="true"
            onLoadedMetadata={event => { if (offset) event.currentTarget.currentTime = event.currentTarget.duration / 2; }}
            onPlaying={() => setPlayingCls(cls)}
            onError={() => setPlayingCls(null)}
            style={{
                position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%',
                pointerEvents: 'none', opacity: playingCls === cls ? 1 : 0, transition: 'opacity .35s ease',
            }}
        />
    );
};
