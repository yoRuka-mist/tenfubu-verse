import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card } from '../core/types';
import { getDeckLimit, type DeckList } from '../core/engine';
import { DECK_SIZE, tagLabel } from '../core/cardPool';
import { deleteDeck, saveDeckDraft, DECK_NAME_MAX } from '../core/deckStorage';
import { CardViewer } from '../components/CardViewer';
import { CostBadge, StatBadge } from '../components/GorgeousBadges';
import { renderEffectText, KeywordNotes } from '../components/EffectText';
import { CLASS_INFO, assetUrl, isPhoneLayout, useV2Rem } from '../ui/classInfo';
import { canAdd, cardById, countsFromList, fitDeckToRules, cardImage, isClassCard, isExpansion, isRestricted, poolFor, sortedEntries, summarize } from '../ui/deckUtil';
import { Curve } from '../ui/Curve';
import { resolveCardArt, useCardArtVersion } from '../core/cardArt';
import { Icon } from '../ui/Icon';
import type { BuilderTarget } from './DeckSelectPanel';
import '../ui/v2.css';

const LONG_PRESS_MS = 420;
const COSTS = Array.from({ length: 11 }, (_, cost) => cost);

// [疾走] などの能力の名前を金色にする
const keywordInline = (text: string): React.ReactNode =>
    text.split(/(\[[^\]]+\])/).map((part, index) => part.startsWith('[') ? <span key={index} className="kw">{part}</span> : part);

const toList = (counts: ReadonlyMap<string, number>): DeckList =>
    [...counts].filter(([, count]) => count > 0).map(([cardId, count]) => ({ cardId, count }));

/**
 * デッキ構築: PC は 左＝説明・中＝一覧・右＝デッキ。スマホ横向きは 一覧＋デッキ で、説明は長押しで重ねて出す。
 * カードの説明・進化後の絵・フレーバーテキスト・関連カード・「ホームに飾る」（前のギャラリーの役目）もここ。
 */
export const DeckBuilderScreen: React.FC<{
    target: BuilderTarget;
    homeCardId?: string | null;
    onSetHomeCard?: (cardId: string) => void;
    /** changed: 保存・削除で保存の中身が変わった */
    onClose: (changed: boolean) => void;
}> = ({ target, homeCardId, onSetHomeCard, onClose }) => {
    useV2Rem();
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const cls = target.cls;
    const info = CLASS_INFO[cls];
    const pool = useMemo(() => poolFor(cls), [cls]);
    const poolIds = useMemo(() => new Set(pool.map(card => card.id)), [pool]);
    // 拡張パックのカードが 1 枚でもあれば「基本｜拡張」の絞り込みを出す
    const hasExpansion = useMemo(() => pool.some(isExpansion), [pool]);

    // 要修正のデッキ（決まりが変わって違反になった物）は、開いた時に決まりに合わせて外す（保存するまで元の保存は変わらない）
    const [fitted] = useState(() => fitDeckToRules(cls, target.cards));
    const [counts, setCounts] = useState<Map<string, number>>(() => countsFromList(fitted.cards, poolIds));
    const [name, setName] = useState(target.name);
    const [editingName, setEditingName] = useState(false);
    const [deckId, setDeckId] = useState(target.id);
    const snapshot = (n: string, c: ReadonlyMap<string, number>) => JSON.stringify([n, [...c].filter(([, v]) => v > 0).sort()]);
    // 新しいデッキ（まだ保存していない）は、最初から「保存していない変更あり」
    const [savedSnapshot, setSavedSnapshot] = useState(() => target.id ? snapshot(target.name, countsFromList(target.cards)) : '');
    const [changed, setChanged] = useState(false);

    const [selId, setSelId] = useState<string>(() => pool.find(card => counts.has(card.id))?.id ?? pool[0]?.id ?? '');
    const [hasExplicitSelection, setHasExplicitSelection] = useState(false);
    const [viewId, setViewId] = useState<string | null>(null); // 関連カード（デッキには入れられない）を見ている時
    const [evolved, setEvolved] = useState(false);
    const [detailOpen, setDetailOpen] = useState(false); // スマホ: 説明の重ね

    const [viewing, setViewing] = useState(false); // 絵を大きく見る画面

    const [costFilter, setCostFilter] = useState<ReadonlySet<number>>(new Set());
    const [types, setTypes] = useState({ follower: true, spell: true });
    const [owns, setOwns] = useState({ own: true, common: true });
    const [packs, setPacks] = useState({ base: true, expansion: true });
    const [query, setQuery] = useState('');
    const [findOpen, setFindOpen] = useState(false);
    const [moreFilters, setMoreFilters] = useState(false);

    const [toast, setToast] = useState<{ text: string; key: number }>();
    const [menuOpen, setMenuOpen] = useState(false);
    const [ask, setAsk] = useState<'leave' | 'delete'>();
    const [nope, setNope] = useState<{ id: string; key: number }>();
    const [flash, setFlash] = useState<{ id: string; key: number }>();
    const [bump, setBump] = useState(0);

    const gridRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const findRef = useRef<HTMLInputElement>(null);
    const press = useRef<{ timer?: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean; touch: boolean }>({ x: 0, y: 0, fired: false, touch: false });

    const list = useMemo(() => toList(counts), [counts]);
    const summary = useMemo(() => summarize(list), [list]);
    const rows = useMemo(() => sortedEntries(list), [list]);
    const total = summary.count;
    const rest = DECK_SIZE - total;
    const dirty = snapshot(name, counts) !== savedSnapshot;

    const shown: Card | undefined = (viewId ? cardById(viewId) : undefined) ?? cardById(selId);
    const shownInPool = !!shown && poolIds.has(shown.id);
    const shownCount = shown ? counts.get(shown.id) ?? 0 : 0;
    const shownLimit = shown && shownInPool ? getDeckLimit(shown.id, cls) : 0;

    const visible = useMemo(() => {
        const text = query.trim().toLowerCase();
        return pool.filter(card =>
            (costFilter.size === 0 || costFilter.has(Math.min(10, card.cost)))
            && (card.type === 'FOLLOWER' ? types.follower : types.spell)
            && (isClassCard(card.id) ? owns.own : owns.common)
            && (isExpansion(card) ? packs.expansion : packs.base)
            && (!text || card.name.toLowerCase().includes(text) || card.description.toLowerCase().includes(text)));
    }, [pool, costFilter, types, owns, packs, query]);

    const say = useCallback((text: string) => setToast({ text, key: Date.now() }), []);
    const select = (id: string) => { setHasExplicitSelection(true); setSelId(id); setViewId(null); setEvolved(false); };

    // 入れたカードが一覧からデッキの行へ飛ぶ（0.25 秒）
    const fly = (cardId: string) => {
        const from = gridRef.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(cardId)}"]`);
        const img = from?.querySelector('img');
        if (!from || !img || !listRef.current) return;
        const start = from.getBoundingClientRect();
        requestAnimationFrame(() => {
            const row = listRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(cardId)}"]`);
            const end = (row ?? listRef.current)?.getBoundingClientRect();
            if (!end) return;
            const ghost = img.cloneNode() as HTMLImageElement;
            ghost.className = 'v-fly';
            Object.assign(ghost.style, { left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px`, height: `${start.height}px` });
            document.body.appendChild(ghost);
            const size = Math.min(end.height, start.height);
            const dx = end.left + end.width * 0.5 - size / 2 - start.left;
            const dy = (row ? end.top : end.top + Math.min(end.height, 40)) - start.top;
            const motion = ghost.animate([
                { transform: 'translate(0, 0) scale(1)', opacity: 1 },
                { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - start.height * 0.25}px) scale(.7)`, opacity: 1, offset: 0.45 },
                { transform: `translate(${dx}px, ${dy}px) scale(${size / start.width})`, opacity: 0.2 },
            ], { duration: 250, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)' });
            motion.onfinish = motion.oncancel = () => ghost.remove();
        });
    };

    const add = (cardId: string) => {
        if (!poolIds.has(cardId)) return;
        if (!canAdd(counts, cardId, total, cls)) {
            setNope({ id: cardId, key: Date.now() });
            return;
        }
        fly(cardId);
        setCounts(previous => new Map(previous).set(cardId, (previous.get(cardId) ?? 0) + 1));
        setFlash({ id: cardId, key: Date.now() });
        setBump(key => key + 1);
    };
    const remove = (cardId: string) => {
        if (!counts.get(cardId)) return;
        setCounts(previous => {
            const next = new Map(previous);
            const left = (next.get(cardId) ?? 0) - 1;
            if (left > 0) next.set(cardId, left); else next.delete(cardId);
            return next;
        });
        setFlash({ id: cardId, key: Date.now() });
        setBump(key => key + 1);
    };

    const save = (): boolean => {
        const result = saveDeckDraft({ id: deckId, name, cls, cards: list });
        if (!result.ok) {
            say(result.errors[0] ?? '保存できませんでした');
            return false;
        }
        setDeckId(result.deck.id);
        setName(result.deck.name);
        setSavedSnapshot(snapshot(result.deck.name, counts));
        setChanged(true);
        say(rest > 0 ? `保存しました（あと ${rest} 枚で対戦に使えます）` : '保存しました');
        return true;
    };
    const leave = () => dirty ? setAsk('leave') : onClose(changed);

    // 要修正のデッキを開いた時: 決まりに合わせて外した事を 1 回知らせる
    useEffect(() => {
        if (fitted.removed > 0) say(`決まりに合わせて ${fitted.removed} 枚外しました`);
    }, [fitted, say]);
    useEffect(() => {
        if (findOpen) findRef.current?.focus();
    }, [findOpen]);
    useEffect(() => () => clearTimeout(press.current.timer), []);

    // 一覧のカード: 1 回目のクリック/タップで選択・すでに選択中のカードを再クリックで 1 枚入れる・右クリックで 1 枚抜く・拡大ボタンで詳細/拡大・スマホは長押しで説明
    // マウスオーバーで左の説明を上書きすると、中央のカードから左の「拡大」「進化後」ボタンへカーソルを運べないため固定選択にする
    const cardHandlers = (card: Card) => ({
        onPointerDown: (event: React.PointerEvent) => {
            const state = press.current;
            clearTimeout(state.timer);
            state.fired = false;
            state.touch = event.pointerType !== 'mouse';
            state.x = event.clientX; state.y = event.clientY;
            if (!state.touch) return;
            state.timer = setTimeout(() => {
                state.fired = true;
                select(card.id);
                // 重ねる説明はスマホ横向きの配置だけ（広い画面は左の列に出ている）
                if (isPhoneLayout()) setDetailOpen(true);
            }, LONG_PRESS_MS);
        },
        onPointerMove: (event: React.PointerEvent) => {
            const state = press.current;
            if (Math.hypot(event.clientX - state.x, event.clientY - state.y) > 10) clearTimeout(state.timer);
        },
        onPointerUp: () => clearTimeout(press.current.timer),
        onPointerCancel: () => clearTimeout(press.current.timer),
        onPointerLeave: () => clearTimeout(press.current.timer),
        onClick: () => {
            if (hasExplicitSelection && selId === card.id && viewId === null) {
                add(card.id);
            } else {
                select(card.id);
            }
        },
        onContextMenu: (event: React.MouseEvent) => {
            event.preventDefault();
            if (press.current.touch) return; // タッチの長押しは説明を開くだけ
            select(card.id);
            remove(card.id);
        },
    });

    // カードの右上の「－」。カード本体のクリック（1 枚入れる）には渡さない
    const onMinus = (event: React.MouseEvent, card: Card) => {
        event.stopPropagation();
        select(card.id);
        remove(card.id);
    };

    // カードの拡大ボタン。デッキ枚数を変えずに選択固定し、そのまま拡大画面（進化後・関連カード・ホームに飾る）を開く
    const onZoom = (event: React.MouseEvent, card: Card) => {
        event.stopPropagation();
        select(card.id);
        setViewing(true);
    };

    const toggleCost = (cost: number) => setCostFilter(previous => {
        const next = new Set(previous);
        if (!next.delete(cost)) next.add(cost);
        return next;
    });
    // 2 つの切り替えは両方消えないようにする（消そうとしたら、もう片方だけにする）
    const flip = <K extends string>(state: Record<K, boolean>, key: K, other: K): Record<K, boolean> =>
        state[key] && !state[other] ? { ...state, [key]: false, [other]: true } : { ...state, [key]: !state[key] };

    const pips = (limit: number, have: number, big: boolean) =>
        [0, 1, 2].filter(index => big || index < limit).map(index => <i key={index} className={`${index < have ? 'f' : ''}${index >= limit ? ' x' : ''}`} />);

    const related = (shown?.relatedCards ?? []).map(cardById).filter((card): card is Card => !!card);
    const evolvedUrl = shown?.type === 'FOLLOWER' ? shown.evolvedImageUrl : undefined;

    // 左の説明と、大きく見る画面で同じ物を出す
    const tagChips = shown && <>
        {shownInPool && <span className={`v-tag${isClassCard(shown.id) ? ' cls' : ''}`}>{isClassCard(shown.id) ? info.name : '共通'}</span>}
        <span className="v-tag"><Icon name={shown.type === 'FOLLOWER' ? 'follower' : 'spell'} />{shown.type === 'FOLLOWER' ? 'フォロワー' : 'スペル'}</span>
        {shownInPool && isRestricted(shown.id, cls) && <span className="v-tag lim"><Icon name="lock" />制限 {shownLimit} 枚</span>}
        {shown.tags?.map(tag => <span key={tag} className="v-tag kw">{tagLabel(tag)}</span>)}
        {isExpansion(shown) && <span className="v-tag ex">拡張</span>}
        {!shownInPool && <span className="v-tag">デッキに入らないカード</span>}
    </>;
    const effectText = shown && <>
        {renderEffectText(shown.description, keywordInline)}
        <KeywordNotes description={shown.description} />
        {shown.flavorText && <span className="flavor">{shown.flavorText}</span>}
    </>;
    const pinButton = shown && onSetHomeCard && (
        <button type="button" className={`v-btn pin${homeCardId === shown.id ? ' lit' : ''}`} onClick={() => { onSetHomeCard(shown.id); say('ホームに飾りました'); }}>
            <Icon name="home" />{homeCardId === shown.id ? '飾っています' : 'ホームに飾る'}
        </button>
    );
    // めくる順番は、今一覧に出ているカード。選んだカードが絞り込みで隠れている時はプール全部
    const viewerIds = (visible.some(card => card.id === selId) ? visible : pool).map(card => card.id);

    return (
        <div className="v2" style={{ '--cc': info.color } as React.CSSProperties} onContextMenu={event => event.preventDefault()}
            // 長押しで説明を開いた後、指を離した時のクリックは捨てる（開いたばかりの説明の絵や後ろの幕に当たって、拡大や「とじる」になるのを防ぐ）
            onPointerDownCapture={() => { press.current.fired = false; }}
            onClickCapture={event => { if (press.current.fired) { press.current.fired = false; event.stopPropagation(); } }}>
            <div className="v-bg plain" />
            <header className="v-btop">
                <button type="button" className="v-btn back" onClick={leave}><Icon name="back" />もどる</button>
                {editingName ? (
                    <div className="v-dname">
                        <div className="em" style={{ backgroundImage: `url(${info.leader})` }} />
                        <input type="text" autoFocus maxLength={DECK_NAME_MAX} value={name} onChange={event => setName(event.target.value)}
                            onBlur={() => { setEditingName(false); setName(value => value.trim() || '新しいデッキ'); }}
                            onKeyDown={event => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur(); }} />
                    </div>
                ) : (
                    <button type="button" className="v-dname" aria-label="デッキの名前を変える" onClick={() => setEditingName(true)}>
                        <div className="em" style={{ backgroundImage: `url(${info.leader})` }} />
                        <div style={{ minWidth: 0 }}><div className="cl">{info.name}</div><div className="nm t">{name}</div></div>
                        <Icon name="edit" />
                    </button>
                )}
                <div className={`v-count${rest === 0 ? ' full' : ''}`}>
                    <div className="ticks">{Array.from({ length: DECK_SIZE }, (_, index) => <i key={index} className={index < total ? 'f' : ''} />)}</div>
                    <div key={bump} className={`num t${bump ? ' bump' : ''}`}>{total}<small>/{DECK_SIZE}</small></div>
                    <div className="rest">{rest === 0 ? '完成' : `あと ${rest} 枚`}</div>
                </div>
                <button type="button" className={`v-btn save${dirty ? ' lit' : ''}${dirty && rest === 0 ? ' v-sheen' : ''}`} onClick={save}><Icon name="save" />保存</button>
                <button type="button" className="v-btn more" aria-label="メニュー" onClick={() => setMenuOpen(open => !open)}><Icon name="menu" /></button>
            </header>

            <div className={`v-bmain${detailOpen ? ' open' : ''}`}>
                {/* 左: 選んだカードの説明 */}
                <section className="v-detail v-panel">
                    {shown && <>
                        <div className="art">
                            <img key={`${shown.id}${evolved}`} onClick={() => setViewing(true)} src={assetUrl(evolved && evolvedUrl ? resolveCardArt(evolvedUrl) : cardImage(shown))} alt="" draggable={false} />
                            <div className="v-cost"><CostBadge value={shown.cost} fill /></div>
                            {evolvedUrl && (
                                <div className="evo">
                                    <button type="button" className={evolved ? '' : 'on'} onClick={() => setEvolved(false)}>通常</button>
                                    <button type="button" className={evolved ? 'on' : ''} onClick={() => setEvolved(true)}>進化後</button>
                                </div>
                            )}
                            {shown.type === 'FOLLOWER' && <>
                                <div className="v-stat atk"><StatBadge kind="atk" value={shown.attack} fill /></div>
                                <div className="v-stat hp"><StatBadge kind="def" value={shown.health} fill /></div>
                            </>}
                            <button type="button" className="v-btn big" onClick={() => setViewing(true)}><Icon name="expand" />拡大</button>
                            {pinButton}
                        </div>
                        <h2 className="t">{shown.name}</h2>
                        <div className="v-tags">{tagChips}</div>
                        <div className="v-fx">{effectText}</div>
                        {(related.length > 0 || viewId) && (
                            <div className="v-rel">
                                {viewId && <button type="button" className="backto" onClick={() => { setViewId(null); setEvolved(false); }}><Icon name="back" />{cardById(selId)?.name}</button>}
                                {related.map(card => (
                                    <button type="button" key={card.id} onClick={() => { setViewId(card.id); setEvolved(false); }}>
                                        <img src={assetUrl(cardImage(card))} alt="" draggable={false} />{card.name}
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="v-qty">
                            <button type="button" className="v-btn cl" onClick={() => { setDetailOpen(false); setViewId(null); }}>とじる</button>
                            <button type="button" className="v-btn mi" aria-label="1 枚抜く" disabled={!shownInPool || shownCount === 0} onClick={() => remove(shown.id)}><Icon name="minus" /></button>
                            <div className="v-pips">{shownInPool && pips(shownLimit, shownCount, true)}</div>
                            <button type="button" className={`v-btn pl${shownInPool && canAdd(counts, shown.id, total, cls) ? ' lit' : ''}`} aria-label="1 枚入れる"
                                disabled={!shownInPool || !canAdd(counts, shown.id, total, cls)} onClick={() => add(shown.id)}><Icon name="plus" /></button>
                        </div>
                    </>}
                </section>

                {/* 中: カードの一覧 */}
                <section className="v-pool v-panel">
                    <div className={`v-filters${moreFilters ? ' more' : ''}`}>
                        <div className="v-costs">
                            {COSTS.map(cost => (
                                <button type="button" key={cost} className={costFilter.has(cost) ? 'on' : ''} aria-pressed={costFilter.has(cost)} onClick={() => toggleCost(cost)}>
                                    {cost === 10 ? '10+' : cost}
                                </button>
                            ))}
                        </div>
                        <div className="v-seg type">
                            <button type="button" className={types.follower ? 'on' : ''} aria-label="フォロワー" onClick={() => setTypes(state => flip(state, 'follower', 'spell'))}><Icon name="follower" /><em>フォロワー</em></button>
                            <button type="button" className={types.spell ? 'on' : ''} aria-label="スペル" onClick={() => setTypes(state => flip(state, 'spell', 'follower'))}><Icon name="spell" /><em>スペル</em></button>
                        </div>
                        <div className="v-seg own">
                            <button type="button" className={owns.own ? 'on' : ''} onClick={() => setOwns(state => flip(state, 'own', 'common'))}>{info.name}</button>
                            <button type="button" className={owns.common ? 'on' : ''} onClick={() => setOwns(state => flip(state, 'common', 'own'))}>共通</button>
                        </div>
                        {hasExpansion && (
                            <div className="v-seg own">
                                <button type="button" className={packs.base ? 'on' : ''} onClick={() => setPacks(state => flip(state, 'base', 'expansion'))}>基本</button>
                                <button type="button" className={packs.expansion ? 'on' : ''} onClick={() => setPacks(state => flip(state, 'expansion', 'base'))}>拡張</button>
                            </div>
                        )}
                        <div className={`v-find v-funnel${moreFilters ? ' open' : ''}`}>
                            <button type="button" aria-label="絞り込みを切り替える" onClick={() => setMoreFilters(open => !open)}><Icon name="filter" /></button>
                        </div>
                        <div className={`v-find${findOpen ? ' open' : ''}`}>
                            <button type="button" aria-label="名前でさがす" onClick={() => { if (findOpen) setQuery(''); setFindOpen(open => !open); }}><Icon name={findOpen ? 'close' : 'search'} /></button>
                            <input ref={findRef} type="text" value={query} tabIndex={findOpen ? 0 : -1} onChange={event => setQuery(event.target.value)} />
                        </div>
                    </div>
                    <div className="v-grid" ref={gridRef}>
                        <div className="v-gridin">
                            {visible.map(card => {
                                const have = counts.get(card.id) ?? 0;
                                const limit = getDeckLimit(card.id, cls);
                                const shake = nope?.id === card.id;
                                return (
                                    <div key={shake ? `${card.id}${nope.key}` : card.id} data-card={card.id}
                                        className={`v-card${card.id === selId ? ' sel' : ''}${have >= limit ? ' max' : ''}${shake ? ' nope' : ''}`}
                                        style={{ '--c': isClassCard(card.id) ? info.color : '#b9b2a5' } as React.CSSProperties}
                                        {...cardHandlers(card)}>
                                        <img src={assetUrl(cardImage(card))} alt="" loading="lazy" draggable={false} />
                                        <div className="v-cost"><CostBadge value={card.cost} fill /></div>
                                        {isExpansion(card) && <div className="ex">拡張</div>}
                                        <div className="have">{pips(limit, have, false)}</div>
                                        <button type="button" className={`out${have > 0 ? ' on' : ''}`} aria-label={`${card.name}を 1 枚抜く`} onClick={event => onMinus(event, card)}><Icon name="minus" /></button>
                                        <button type="button" className="zoom" aria-label={`${card.name}を拡大して見る`} title="詳細・拡大" onClick={event => onZoom(event, card)}><Icon name="expand" /></button>
                                        {limit === 1 && <div className="lk"><Icon name="lock" /></div>}
                                        {card.type === 'FOLLOWER'
                                            ? <><div className="v-stat atk"><StatBadge kind="atk" value={card.attack} fill /></div><div className="v-stat hp"><StatBadge kind="def" value={card.health} fill /></div></>
                                            : <div className="spell">スペル</div>}
                                        <div className="nm">{card.name}</div>
                                    </div>
                                );
                            })}
                            {visible.length === 0 && <div className="v-empty">カードがありません</div>}
                        </div>
                    </div>
                </section>

                {/* 右: デッキ */}
                <section className="v-deck v-panel">
                    <Curve curve={summary.curve} big />
                    <div className="v-split">
                        <span><Icon name="follower" /><b>{summary.followers}</b></span>
                        <span><Icon name="spell" /><b>{summary.spells}</b></span>
                        <span>種類 <b>{summary.kinds}</b></span>
                    </div>
                    <div className="v-list" ref={listRef}>
                        {rows.map(({ card, count }) => (
                            <button type="button" key={card.id} data-row={card.id}
                                className={`v-rw${card.id === selId ? ' sel' : ''}${flash?.id === card.id ? ' flash' : ''}`}
                                onClick={() => {
                                    select(card.id);
                                    // スマホは行が細いので、タップでは抜かずに説明を開く
                                    if (isPhoneLayout()) setDetailOpen(true); else remove(card.id);
                                }}
                                onContextMenu={event => {
                                    event.preventDefault();
                                    select(card.id);
                                }}>
                                <div className="th" style={{ backgroundImage: `url(${assetUrl(cardImage(card))})` }} />
                                <div className="v-cost"><CostBadge value={card.cost} fill /></div>
                                <div className="nm">{card.name}</div>
                                {isRestricted(card.id, cls) && <Icon name="lock" className="lk" />}
                                <div className="n t"><span key={count}>×{count}</span></div>
                            </button>
                        ))}
                        {rows.length === 0 && <div className="v-empty" style={{ padding: '2rem 0' }}>カードを選んで入れよう</div>}
                    </div>
                </section>
            </div>

            {detailOpen && <div className="v-veil v-fade" onClick={() => { setDetailOpen(false); setViewId(null); }} />}

            {viewing && shown && (
                <CardViewer card={shown} ids={viewerIds} baseId={selId} evolved={evolved} onEvolved={setEvolved}
                    onMove={id => { setSelId(id); setViewId(null); setEvolved(false); }}
                    onRelated={id => { setViewId(id); setEvolved(false); }}
                    onClose={() => setViewing(false)} tags={tagChips} text={effectText} pin={pinButton} />
            )}

            {menuOpen && <>
                <div style={{ position: 'absolute', inset: 0, zIndex: 11 }} onClick={() => setMenuOpen(false)} />
                <div className="v-menu v-panel v-rise">
                    <button type="button" className="v-btn" onClick={() => { setMenuOpen(false); setEditingName(true); }}><Icon name="edit" />名前を変える</button>
                    <button type="button" className="v-btn" disabled={total === 0} onClick={() => { setMenuOpen(false); setCounts(new Map()); setBump(key => key + 1); }}><Icon name="minus" />全部抜く</button>
                    <button type="button" className="v-btn danger" disabled={!deckId} onClick={() => { setMenuOpen(false); setAsk('delete'); }}><Icon name="trash" />デッキを消す</button>
                </div>
            </>}

            {ask && <>
                <div className="v-veil v-fade" style={{ zIndex: 14 }} />
                <section className="v-pop v-ask v-panel gem v-rise" style={{ zIndex: 15 }}>
                    <h3 className="t">{ask === 'leave' ? '保存していない変更があります' : `「${name}」を消しますか？`}</h3>
                    <div className="go">
                        <button type="button" className="v-btn gray" onClick={() => setAsk(undefined)}>つづける</button>
                        {ask === 'leave' ? <>
                            <button type="button" className="v-btn gray" onClick={() => onClose(changed)}>保存しない</button>
                            <button type="button" className="v-btn lit" onClick={() => { if (save()) onClose(true); else setAsk(undefined); }}>保存してもどる</button>
                        </> : (
                            <button type="button" className="v-btn lit" style={{ '--c': '#d2374d' } as React.CSSProperties}
                                onClick={() => { if (deckId) deleteDeck(deckId); onClose(true); }}>消す</button>
                        )}
                    </div>
                </section>
            </>}

            {toast && <div key={toast.key} className="v-toast">{toast.text}</div>}
        </div>
    );
};
