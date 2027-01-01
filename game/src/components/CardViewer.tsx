import React, { useEffect, useRef, useState } from 'react';
import type { Card } from '../core/types';
import { resolveCardArt } from '../core/cardArt';
import { assetUrl } from '../ui/classInfo';
import { cardById, cardImage } from '../ui/deckUtil';
import { CardVoiceButton } from '../ui/CardVoiceButton';
import { Icon } from '../ui/Icon';
import { CostBadge, StatBadge } from './GorgeousBadges';

const SWIPE_PX = 50;

/** 進化後の絵（無いカードは undefined） */
const evolvedArt = (card: Card): string | undefined =>
    card.type === 'FOLLOWER' && card.evolvedImageUrl ? assetUrl(resolveCardArt(card.evolvedImageUrl)) : undefined;

/**
 * カードの絵を画面の高さいっぱいに出して見る画面（前のギャラリーの役目）。デッキ構築の左の絵から開く。
 * 左右の矢印・← →・絵の横スワイプで ids の順にめくる。閉じるのは ×・Esc。
 */
export const CardViewer: React.FC<{
    card: Card;
    /** めくる順番。関連カードを見ている間は baseId の前後へめくる */
    ids: readonly string[];
    baseId: string;
    evolved: boolean;
    onEvolved: (evolved: boolean) => void;
    onMove: (cardId: string) => void;
    onRelated: (cardId: string | null) => void;
    onClose: () => void;
    tags: React.ReactNode;
    text: React.ReactNode;
    pin?: React.ReactNode;
}> = ({ card, ids, baseId, evolved, onEvolved, onMove, onRelated, onClose, tags, text, pin }) => {
    const [leaving, setLeaving] = useState(false);
    const [dir, setDir] = useState(0); // めくった向き（絵の出てくる側）
    const swipe = useRef<{ x: number; y: number } | null>(null);

    const at = ids.indexOf(baseId);
    const prev = at > 0 ? ids[at - 1] : undefined;
    const next = at >= 0 && at < ids.length - 1 ? ids[at + 1] : undefined;
    const move = (step: -1 | 1) => {
        const id = step < 0 ? prev : next;
        if (!id || leaving) return;
        setDir(step);
        onMove(id);
    };
    const openRelated = (id: string | null) => { setDir(0); onRelated(id); };
    const close = () => setLeaving(true);

    // 閉じる動き（.2 秒）の後に外す
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        if (!leaving) return;
        const timer = setTimeout(() => closeRef.current(), 200);
        return () => clearTimeout(timer);
    }, [leaving]);

    const keys = useRef({ move, close });
    keys.current = { move, close };
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'ArrowLeft') keys.current.move(-1);
            else if (event.key === 'ArrowRight') keys.current.move(1);
            else if (event.key === 'Escape') keys.current.close();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // 前後のカードの絵を先に読んでおく（めくった時に白く抜けない）
    useEffect(() => {
        for (const id of [prev, next]) {
            const near = id ? cardById(id) : undefined;
            if (!near) continue;
            for (const url of [assetUrl(cardImage(near)), evolvedArt(near)]) if (url) new Image().src = url;
        }
    }, [prev, next]);

    const front = assetUrl(cardImage(card));
    const back = evolvedArt(card);
    const showBack = evolved && !!back;
    const related = (card.relatedCards ?? []).map(cardById).filter((item): item is Card => !!item);
    const viewingRelated = card.id !== baseId;

    return (
        <div className={`v-viewer ${leaving ? 'v-leave' : 'v-fade'}`} role="dialog" aria-label={card.name}>
            <div key={`bg${card.id}${showBack}`} className="bg" style={{ backgroundImage: `url("${showBack ? back : front}")` }} />
            <div className="stage"
                onPointerDown={event => { swipe.current = { x: event.clientX, y: event.clientY }; }}
                onPointerCancel={() => { swipe.current = null; }}
                onPointerUp={event => {
                    const start = swipe.current;
                    swipe.current = null;
                    if (!start) return;
                    const dx = event.clientX - start.x;
                    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5) move(dx > 0 ? -1 : 1);
                }}>
                <div key={card.id} className="pic" style={{ '--from': `${dir * 2.5}rem` } as React.CSSProperties}>
                    <img src={front} alt="" draggable={false} />
                    {back && <img src={back} alt="" draggable={false} className={`evolved${showBack ? ' on' : ''}`} />}
                </div>
                <button type="button" className="v-btn turn prev" aria-label="前のカード" disabled={!prev} onClick={() => move(-1)}><Icon name="back" /></button>
                <button type="button" className="v-btn turn next" aria-label="次のカード" disabled={!next} onClick={() => move(1)}><Icon name="back" /></button>
                {back && (
                    <div className="evo">
                        <button type="button" className={showBack ? '' : 'on'} onClick={() => onEvolved(false)}>通常</button>
                        <button type="button" className={showBack ? 'on' : ''} onClick={() => onEvolved(true)}>進化後</button>
                    </div>
                )}
            </div>
            <div className="side">
                <button type="button" className="v-btn shut" aria-label="とじる" onClick={close}><Icon name="close" /></button>
                <div className="v-name"><h2 className="t">{card.name}</h2><CardVoiceButton cardId={card.id} /></div>
                <div className="stats">
                    <div className="v-cost"><CostBadge value={card.cost} fill /></div>
                    {card.type === 'FOLLOWER' && <><div className="v-stat atk"><StatBadge kind="atk" value={card.attack} fill /></div><div className="v-stat hp"><StatBadge kind="def" value={card.health} fill /></div></>}
                    <div className="v-tags">{tags}</div>
                </div>
                <div className="v-fx">{text}</div>
                {(related.length > 0 || viewingRelated) && (
                    <div className="rel">
                        {viewingRelated && <button type="button" onClick={() => openRelated(null)}><Icon name="back" /><span>{cardById(baseId)?.name}</span></button>}
                        {related.map(item => (
                            <button type="button" key={item.id} onClick={() => openRelated(item.id)}>
                                <img src={assetUrl(cardImage(item))} alt="" draggable={false} /><span>{item.name}</span>
                            </button>
                        ))}
                    </div>
                )}
                {pin}
            </div>
        </div>
    );
};
