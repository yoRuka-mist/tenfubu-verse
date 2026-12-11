import React, { useMemo } from 'react';
import type { ClassType } from '../core/types';
import { getDefaultDeck, type DeckList } from '../core/engine';
import { DECK_SIZE } from '../core/cardPool';
import { getActiveDeckId, listAllDecks, setActiveClass, setActiveDeck, MAX_DECKS_PER_CLASS } from '../core/deckStorage';
import { CLASS_INFO, CLASS_ORDER, assetUrl } from '../ui/classInfo';
import { DEFAULT_DECK_NAME, cardImage, summarize } from '../ui/deckUtil';
import { Curve } from '../ui/Curve';
import { useCardArtVersion } from '../core/cardArt';
import { Icon } from '../ui/Icon';

/** デッキ構築を開く時の中身。id が無ければ新しいデッキとして保存される */
export interface BuilderTarget {
    cls: ClassType;
    id?: string;
    name: string;
    cards: DeckList;
}

interface Tile {
    id: string | null; // null = 既定のデッキ
    name: string;
    cards: DeckList;
    problems?: string[]; // 要修正の理由（決まりが変わって違反になった保存デッキ）
}

/**
 * デッキを選ぶ板: 左に 4 クラス、右にそのクラスのデッキ。
 * ホームの「デッキを変える」から重ねて出す時（overlay）と、「デッキ・カード」のタブの中身（tab）で同じ物を使う。
 */
export const DeckSelectPanel: React.FC<{
    mode: 'overlay' | 'tab';
    activeClass: ClassType;
    /** 今ひらいているクラス（デッキ構築から戻っても同じクラスを開いたままにするため、親が持つ） */
    cls: ClassType;
    onClassChange: (cls: ClassType) => void;
    /** 保存の中身が変わったら増える数（読み直し用） */
    version: number;
    onPicked: () => void; // 「セット」で使うデッキが変わった
    onEdit: (target: BuilderTarget) => void;
    onClose?: () => void;
}> = ({ mode, activeClass, cls, onClassChange, version, onPicked, onEdit, onClose }) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const info = CLASS_INFO[cls];

    const saved = useMemo(() => listAllDecks(cls), [cls, version]);
    const counts = useMemo(() => Object.fromEntries(CLASS_ORDER.map(c => [c, listAllDecks(c).length + 1])), [version]);
    const tiles: Tile[] = [{ id: null, name: DEFAULT_DECK_NAME, cards: getDefaultDeck(cls) }, ...saved];
    const activeId = getActiveDeckId(cls);

    const use = (tile: Tile) => {
        if (!setActiveDeck(cls, tile.id) && tile.id !== null) return;
        setActiveClass(cls);
        onPicked();
    };
    const copyName = (name: string) => `${name} 2`.slice(0, 20);

    return (
        <section className={`v-sheet v-panel gem ${mode === 'overlay' ? 'slide' : 'tab v-rise'}`} style={{ '--cc': info.color } as React.CSSProperties}>
            <div className="head">
                <h1 className="t">{mode === 'overlay' ? 'デッキを選ぶ' : 'デッキ・カード'}</h1>
                {onClose && <button type="button" className="v-btn" onClick={onClose}><Icon name="back" />もどる</button>}
            </div>
            <div className="body">
                <div className="v-classes">
                    {CLASS_ORDER.map(c => (
                        <button type="button" key={c} className={`v-cls${c === cls ? ' on' : ''}`} style={{ '--cc': CLASS_INFO[c].color } as React.CSSProperties}
                            aria-pressed={c === cls} onClick={() => onClassChange(c)}>
                            <div className="pic" style={{ backgroundImage: `url(${CLASS_INFO[c].leader})` }} />
                            <div className="num">{counts[c]}</div>
                            <div className="nm">{CLASS_INFO[c].name}</div>
                        </button>
                    ))}
                </div>
                <div className="v-tilescroll">
                    <div className="v-tiles" key={cls}>
                        {tiles.map((tile, index) => {
                            const sum = summarize(tile.cards);
                            const short = DECK_SIZE - sum.count;
                            const inUse = cls === activeClass && tile.id === activeId;
                            const fix = (tile.problems?.length ?? 0) > 0; // 要修正: 開いて直す・消すはできる。対戦には使えない
                            return (
                                <div key={tile.id ?? 'default'} className={`v-tile${inUse ? ' on' : ''}`} style={{ animationDelay: `${index * 0.04}s` }}>
                                    {inUse && <div className="tag t">使用中</div>}
                                    {fix && <div className="tag t fix">要修正</div>}
                                    <div className="art" style={{ backgroundImage: sum.face ? `url(${assetUrl(cardImage(sum.face))})` : undefined }} />
                                    <div className="inf">
                                        <div className="dn t">{tile.name}</div>
                                        {fix && <div className="why" title={tile.problems!.join(' / ')}>{tile.problems![0]}</div>}
                                        <div className="row">
                                            <div className={`cnt t${short > 0 ? ' short' : ''}`}>{sum.count}<small>/{DECK_SIZE}</small></div>
                                            <Curve curve={sum.curve} />
                                        </div>
                                        <div className="acts">
                                            <button type="button" className={`v-btn use${inUse ? ' lit' : ''}`} disabled={fix || short > 0 || inUse} onClick={() => use(tile)}>
                                                {inUse ? '使用中' : fix ? '要修正' : short > 0 ? `あと ${short} 枚` : 'セット'}
                                            </button>
                                            {tile.id !== null
                                                ? <button type="button" className="v-btn ed" aria-label="編集" title="編集" onClick={() => onEdit({ cls, id: tile.id!, name: tile.name, cards: tile.cards })}><Icon name="pen" /></button>
                                                : saved.length < MAX_DECKS_PER_CLASS && (
                                                    <button type="button" className="v-btn ed" aria-label="編集" title="編集（コピーを作って直す）" onClick={() => onEdit({ cls, name: copyName(tile.name), cards: tile.cards })}><Icon name="pen" /></button>
                                                )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                        {saved.length < MAX_DECKS_PER_CLASS && (
                            <button type="button" className="v-tile new" style={{ animationDelay: `${tiles.length * 0.04}s` }}
                                onClick={() => onEdit({ cls, name: '新しいデッキ', cards: [] })}>
                                <div className="pl"><Icon name="plus" /></div>
                                <div className="t">新しいデッキ</div>
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};
