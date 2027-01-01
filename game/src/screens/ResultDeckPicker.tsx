import React, { useEffect, useState } from 'react';
import type { ClassType } from '../core/types';
import { takeInvalidActiveDecks } from '../core/deckStorage';
import { deckCloud } from '../firebase/deckData';
import { useLeave, useV2Zoom } from '../ui/BattleOverlay';
import { CLASS_INFO } from '../ui/classInfo';
import { DeckBuilderScreen } from './DeckBuilderScreen';
import { DeckSelectPanel, type BuilderTarget } from './DeckSelectPanel';
import '../ui/v2.css';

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
    const zoom = useV2Zoom();
    const { leaving, close } = useLeave(onClose); // 少し薄れてから消す（ホームの板と同じ長さ）

    useEffect(() => deckCloud.subscribeDecks(() => setVersion(value => value + 1)), []);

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
