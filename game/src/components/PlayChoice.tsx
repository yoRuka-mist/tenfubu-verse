import { useEffect, useRef } from 'react';
import { MAX_BOARD_SIZE } from '../core/engine';
import type { Card } from '../core/types';
import './PlayChoice.css';

export function PlayChoice({ card, choices = card.playChoices, occupied, choose, cancel }: {
    card: Card; choices?: Card['playChoices']; occupied: number; choose: (number: number) => void; cancel: () => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    const free = MAX_BOARD_SIZE - occupied;
    return <dialog ref={ref} className="play-choice" aria-labelledby="choice-title" onCancel={cancel}>
        <h2 id="choice-title">{card.name}</h2>
        <p>発動する効果を1つ選択</p>
        <div className="choice-options">
            {choices?.map(({ text, effects }, i) => {
                const count = effects.filter(e => e.type === 'SUMMON_CARD').length;
                return <button type="button" key={i} onClick={() => choose(i + 1)}>
                    <strong>{i + 1}</strong>
                    {text}
                    {count > 0 && <small>今の空き枠で {Math.min(free, count)} / {count} 体が場に出ます</small>}
                </button>;
            })}
        </div>
        <button type="button" className="choice-back" onClick={cancel}>キャンセル</button>
    </dialog>;
}
