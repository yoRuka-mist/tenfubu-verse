import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ClassType } from '../core/types';
import type { DeckList } from '../core/engine';
import { DECK_SIZE } from '../core/cardPool';
import { useCardArtVersion } from '../core/cardArt';
import { CardViewer } from '../components/CardViewer';
import { CostBadge, StatBadge } from '../components/GorgeousBadges';
import { CLASS_INFO, assetUrl, useV2Rem, leaderFace } from '../ui/classInfo';
import { cardById, cardImage, isClassCard, sortedEntries, summarize } from '../ui/deckUtil';
import { CardTags, CardText } from '../ui/cardInfo';
import { Curve } from '../ui/Curve';
import { Icon } from '../ui/Icon';
import '../ui/v2.css';

const LEAVE_MS = 180; // .v-leave の消える長さ
const CARD_RATIO = 3 / 4;

/** 横 w・縦 h に n 枚を全部並べた時に、カードがいちばん大きくなる列の数とカードの幅 */
function fitGrid(n: number, w: number, h: number, gap: number, maxWidth: number): { cols: number; width: number } {
    let best = { cols: 1, width: 0 };
    for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const width = Math.min((w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows * CARD_RATIO, maxWidth);
        if (width > best.width) best = { cols, width };
    }
    return { cols: best.cols, width: Math.floor(best.width) };
}

/** デッキの中身を画面全体で見る（直しはしない）。カードを押すと大きく見る画面が開く */
export const DeckView: React.FC<{ cls: ClassType; name: string; cards: DeckList; onClose: () => void }> = ({ cls, name, cards, onClose }) => {
    useV2Rem();
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const info = CLASS_INFO[cls];
    const entries = useMemo(() => sortedEntries(cards), [cards]);
    const sum = useMemo(() => summarize(cards), [cards]);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const areaRef = useRef<HTMLDivElement>(null);
    const [grid, setGrid] = useState({ cols: 8, width: 0 });
    const [leaving, setLeaving] = useState(false);
    const [baseId, setBaseId] = useState<string | null>(null); // 大きく見ているデッキのカード
    const [relatedId, setRelatedId] = useState<string | null>(null);
    const [evolved, setEvolved] = useState(false);
    const shown = cardById(relatedId ?? baseId ?? '');
    const close = () => setLeaving(true);

    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
        return () => dialog.close(); // 開く前に選んでいたボタンへフォーカスが戻る
    }, []);

    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        if (!leaving) return;
        const timer = setTimeout(() => closeRef.current(), LEAVE_MS);
        return () => clearTimeout(timer);
    }, [leaving]);

    useLayoutEffect(() => {
        const area = areaRef.current;
        if (!area) return;
        const measure = () => {
            const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
            setGrid(fitGrid(entries.length, area.clientWidth, area.clientHeight, rem * 0.7, rem * 15));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(area);
        return () => observer.disconnect();
    }, [entries.length]);

    const open = (id: string) => { setBaseId(id); setRelatedId(null); setEvolved(false); };

    return createPortal(
        <dialog ref={dialogRef} className={`v-notice-dialog${leaving ? ' v-leave' : ''}`} lang="ja" aria-label={`${name}の中身`}
            // カードを大きく見ている間の Esc は、その画面（CardViewer）だけを閉じる
            onCancel={event => { event.preventDefault(); if (!baseId) close(); }}
            onClose={() => closeRef.current()}>
            <div className="v2 v-deckview v-fade" style={{ '--cc': info.color } as React.CSSProperties}>
                <div className="v-bg plain" />
                <header className="top">
                    <div className="em v-face" style={leaderFace(info)} />
                    <div className="who"><div className="cl">{info.name}</div><h1 className="t">{name}</h1></div>
                    <div className={`cnt t${sum.count < DECK_SIZE ? ' short' : ''}`}>{sum.count}<small>/{DECK_SIZE}</small></div>
                    <div className="kinds">
                        <span><Icon name="follower" />フォロワー<b>{sum.followers}</b></span>
                        <span><Icon name="spell" />スペル<b>{sum.spells}</b></span>
                    </div>
                    <Curve curve={sum.curve} big />
                    <button type="button" className="v-btn" onClick={close}><Icon name="close" />とじる</button>
                </header>
                <div className="area" ref={areaRef}>
                    <div className="grid" style={{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.width}px)`, visibility: grid.width > 0 ? undefined : 'hidden' }}>
                        {entries.map(({ card, count }) => (
                            <button type="button" key={card.id} className="v-card" aria-label={`${card.name} ${count} 枚`} onClick={() => open(card.id)}
                                style={{ '--c': isClassCard(card.id) ? info.color : '#b9b2a5' } as React.CSSProperties}>
                                <img src={assetUrl(cardImage(card))} alt="" draggable={false} />
                                <div className="v-cost"><CostBadge value={card.cost} fill /></div>
                                <div className="n t"><small>×</small>{count}</div>
                                {card.type === 'FOLLOWER' && <>
                                    <div className="v-stat atk"><StatBadge kind="atk" value={card.attack} fill /></div>
                                    <div className="v-stat hp"><StatBadge kind="def" value={card.health} fill /></div>
                                </>}
                                <div className="nm">{card.name}</div>
                            </button>
                        ))}
                    </div>
                    {entries.length === 0 && <div className="v-empty">カードが入っていません</div>}
                </div>
                {shown && baseId && (
                    <CardViewer card={shown} ids={entries.map(entry => entry.card.id)} baseId={baseId} evolved={evolved} onEvolved={setEvolved}
                        onMove={open} onRelated={id => { setRelatedId(id); setEvolved(false); }} onClose={() => setBaseId(null)}
                        tags={<CardTags card={shown} cls={cls} />} text={<CardText card={shown} />} />
                )}
            </div>
        </dialog>,
        document.body,
    );
};
