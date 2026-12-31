import React, { useLayoutEffect, useRef, useState } from 'react';
import type { ClassType } from '../core/types';
import { getDeckSleeve, setDeckSleeve } from '../core/deckStorage';
import { SLEEVES, sleeveFile } from '../core/looks';
import { assetUrl } from '../ui/classInfo';

/** デッキ 1 つ分のスリーブを選ぶ。押すとすぐ付く。id が null なら既定のデッキ */
export const SleevePicker: React.FC<{ cls: ClassType; id: string | null; name: string; onChange: () => void; onClose: () => void }> = ({ cls, id, name, onChange, onClose }) => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [worn, setWorn] = useState(() => getDeckSleeve(cls, id));
    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        dialog?.showModal();
        return () => dialog?.close();
    }, []);
    return (
        <dialog ref={dialogRef} className="v-frame-dialog" aria-label={`${name}のスリーブ`}
            onCancel={event => { event.preventDefault(); onClose(); }}
            onClick={event => { if (event.target === dialogRef.current) onClose(); }}>
            <div className="v-frame-modal slv-modal v-panel gem v-rise">
                <h3 className="t">スリーブ ・ {name}</h3>
                <div className="slv-list">
                    {SLEEVES.map(item => (
                        <button type="button" key={item.id} className={`cz-item${item.id === worn ? ' on' : ''}`} aria-pressed={item.id === worn} aria-label={item.name}
                            style={{ backgroundImage: `url(${assetUrl(sleeveFile(item.id, cls))})` }}
                            onClick={() => { if (setDeckSleeve(cls, id, item.id)) { setWorn(item.id); onChange(); } }}>
                            <span className="nm">{item.name}</span>
                            {item.id === worn && <span className="tag">使用中</span>}
                        </button>
                    ))}
                </div>
                <div className="go"><button type="button" className="v-btn lit" onClick={onClose}>決定</button></div>
            </div>
        </dialog>
    );
};
