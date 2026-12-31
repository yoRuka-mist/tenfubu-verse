import React, { useEffect, useRef, useState } from 'react';
import type { ClassType } from '../core/types';
import { takeInvalidActiveDecks } from '../core/deckStorage';
import { deckCloud } from '../firebase/deckData';
import { CLASS_INFO, isPhoneLayout } from '../ui/classInfo';
import { DeckBuilderScreen } from './DeckBuilderScreen';
import { DeckSelectPanel, type BuilderTarget } from './DeckSelectPanel';
import '../ui/v2.css';

// v2.css の 1rem（html.v2-rem と同じ式）を、対戦の画面の 1rem=16px に対する倍率にした物。
// html に v2-rem を付けると後ろの結果画面の文字まで大きさが変わるので、この板だけを拡大する
const panelZoom = (): number => {
    const [cols, rows] = isPhoneLayout() ? [84.4, 39] : [100, 56.25];
    return Math.min(window.innerWidth / cols, window.innerHeight / rows) / 16;
};

/** 結果画面から開く「デッキを選ぶ」。ホームと同じ板で、選んだデッキはホームの「使うデッキ」にもなる */
export const ResultDeckPicker: React.FC<{
    activeClass: ClassType;
    onPicked: (cls: ClassType) => void;
    /** デッキ構築で保存の中身が変わった（使うデッキの名前や中身が変わったかもしれない） */
    onDecksChanged: () => void;
    onClose: () => void;
}> = ({ activeClass, onPicked, onDecksChanged, onClose }) => {
    const [cls, setCls] = useState<ClassType>(activeClass);
    const [version, setVersion] = useState(0);
    const [builder, setBuilder] = useState<BuilderTarget | null>(null);
    const [notice, setNotice] = useState<{ text: string; key: number }>();
    const [leaving, setLeaving] = useState(false);
    const [zoom, setZoom] = useState(panelZoom);
    const leaveTimer = useRef<ReturnType<typeof setTimeout>>();

    useEffect(() => {
        const resize = () => setZoom(panelZoom());
        window.addEventListener('resize', resize);
        return () => {
            window.removeEventListener('resize', resize);
            clearTimeout(leaveTimer.current);
        };
    }, []);

    useEffect(() => deckCloud.subscribeDecks(() => setVersion(value => value + 1)), []);

    // 少し薄れてから消す（ホームの板と同じ長さ）
    const close = () => {
        if (leaving) return;
        setLeaving(true);
        leaveTimer.current = setTimeout(onClose, 180);
    };

    if (builder) {
        return (
            <div style={{ position: 'absolute', inset: 0, zIndex: 200 }}>
                <DeckBuilderScreen target={builder} onClose={changed => {
                    setBuilder(null);
                    if (!changed) return;
                    // 使うデッキが 40 枚に足りなくなった時などは既定に戻る。黙って替えずに知らせる
                    const [fallback] = takeInvalidActiveDecks();
                    if (fallback) setNotice({ text: `「${fallback.name}」は対戦に使えないため既定デッキにしました`, key: Date.now() });
                    setVersion(value => value + 1);
                    onDecksChanged();
                }} />
            </div>
        );
    }

    const out = leaving ? ' v-leave' : '';
    return (
        <div className="v2" style={{ zIndex: 200, background: 'transparent', zoom, '--cc': CLASS_INFO[activeClass].color } as React.CSSProperties}>
            {notice && <div key={notice.key} className="v-toast" role="status">{notice.text}</div>}
            <div className={`v-veil v-fade${out}`} onClick={close} />
            <div className={out} style={{ position: 'absolute', inset: 0, zIndex: 9, pointerEvents: 'none' }}>
                <div style={{ pointerEvents: leaving ? 'none' : 'auto' }}>
                    <DeckSelectPanel mode="overlay" activeClass={activeClass} cls={cls} onClassChange={setCls} version={version}
                        onPicked={() => { onPicked(cls); setVersion(value => value + 1); close(); }}
                        onEdit={target => { setNotice(undefined); setBuilder(target); }} onClose={close} />
                </div>
            </div>
        </div>
    );
};
