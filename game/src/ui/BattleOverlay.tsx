import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isPhoneLayout } from './classInfo';
import './v2.css';

// v2.css の 1rem（html.v2-rem と同じ式）を、対戦の画面の 1rem=16px に対する倍率にした物。
// html に v2-rem を付けると後ろの対戦の文字まで大きさが変わるので、上に重ねる板だけを拡大する
const v2Zoom = (): number => {
    const [cols, rows] = isPhoneLayout() ? [84.4, 39] : [100, 56.25];
    return Math.min(window.innerWidth / cols, window.innerHeight / rows) / 16;
};

export function useV2Zoom(): number {
    const [zoom, setZoom] = useState(v2Zoom);
    useEffect(() => {
        const resize = () => setZoom(v2Zoom());
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
    }, []);
    return zoom;
}

const LEAVE_MS = 180;

// 重なって開いている板。Esc は一番上だけを閉じる
const opened: object[] = [];

/** 閉じる時に少し薄れてから消す */
export function useLeave(onClose: () => void): { leaving: boolean; close: () => void } {
    const [leaving, setLeaving] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    const latest = useRef(onClose);
    latest.current = onClose;
    useEffect(() => () => clearTimeout(timer.current), []);
    const close = useCallback(() => {
        if (timer.current) return;
        setLeaving(true);
        timer.current = setTimeout(() => latest.current(), LEAVE_MS);
    }, []);
    return { leaving, close };
}

/** 対戦の画面の上に、ホームと同じ見た目の板を出す。幕か Esc で閉じる */
export const BattleOverlay: React.FC<{ leaving: boolean; onDismiss: () => void; zIndex: number; children: React.ReactNode }> = ({ leaving, onDismiss, zIndex, children }) => {
    const zoom = useV2Zoom();
    const latest = useRef(onDismiss);
    latest.current = onDismiss;
    useEffect(() => {
        const self = {};
        opened.push(self);
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && opened[opened.length - 1] === self) latest.current(); };
        window.addEventListener('keydown', key);
        return () => {
            opened.splice(opened.indexOf(self), 1);
            window.removeEventListener('keydown', key);
        };
    }, []);
    return (
        <div className="v2" lang="ja" style={{ zIndex, background: 'transparent', zoom } as React.CSSProperties} onClick={event => event.stopPropagation()}>
            <div className={`v-veil v-fade${leaving ? ' v-leave' : ''}`} onClick={onDismiss} />
            {children}
        </div>
    );
};
