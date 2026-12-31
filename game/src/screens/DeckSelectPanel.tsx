import React, { useEffect, useMemo, useState } from 'react';
import type { ClassType } from '../core/types';
import { getDefaultDeck, type DeckList } from '../core/engine';
import { DECK_SIZE } from '../core/cardPool';
import { getActiveDeckId, getDeckSleeve, listAllDecks, setActiveClass, setActiveDeck, MAX_DECKS_PER_CLASS } from '../core/deckStorage';
import type { LeaderCosmeticsData } from '../core/leaderFrames';
import { sleeveFile } from '../core/looks';
import { loadLocalCosmetics, subscribeCosmetics } from '../core/leaderFrameStorage';
import { CLASS_INFO, CLASS_ORDER, assetUrl, leaderFace } from '../ui/classInfo';
import { LEADER_SKILLS, LEADER_SKILL_KIND_NAME } from '../core/leaderSkills';
import { leaderSkillIconUrl } from '../ui/statusIcons';
import { DEFAULT_DECK_NAME, cardImage, summarize } from '../ui/deckUtil';
import { Curve } from '../ui/Curve';
import { useCardArtVersion } from '../core/cardArt';
import { Icon } from '../ui/Icon';
import { CustomizePane } from './CustomizePane';
import { DeckView } from './DeckView';
import { SleevePicker } from './SleevePicker';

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

type SubTab = 'decks' | 'wear';

/**
 * デッキを選ぶ板: 左にクラス、右にそのクラスのデッキ。
 * mode === 'tab'（「デッキ・カード」タブ）では「デッキ｜きせかえ」の小タブが付く（きせかえは CustomizePane）。スリーブだけはデッキごとに、デッキの板から選ぶ。
 */
export const DeckSelectPanel: React.FC<{
    mode: 'overlay' | 'tab';
    activeClass: ClassType;
    /** 今ひらいているクラス（デッキ構築から戻っても同じクラスを開いたままにするため、親が持つ） */
    cls: ClassType;
    onClassChange: (cls: ClassType) => void;
    /** 保存の中身が変わったら増える数（読み直し用） */
    version: number;
    playerId?: string | null;
    playerName?: string;
    onPicked: () => void; // 「セット」で使うデッキが変わった
    onEdit: (target: BuilderTarget) => void;
    onClose?: () => void;
    /** ゲストの時だけ: アカウント登録を開く */
    onRegister?: () => void;
}> = ({ mode, activeClass, cls, onClassChange, version, playerId, playerName = 'ゲスト', onPicked, onEdit, onClose, onRegister }) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const info = CLASS_INFO[cls];

    const [subTab, setSubTab] = useState<SubTab>('decks');
    const [cosmetics, setCosmetics] = useState<LeaderCosmeticsData>(() => loadLocalCosmetics(playerId));
    const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
    const [viewing, setViewing] = useState<Tile | null>(null); // 中身を見ているデッキ
    const [sleeving, setSleeving] = useState<Tile | null>(null); // スリーブを選んでいるデッキ
    const [, redraw] = useState(0);

    useEffect(() => {
        setToast(null);
        setCosmetics(loadLocalCosmetics(playerId));
        return subscribeCosmetics(playerId, setCosmetics);
    }, [playerId]);

    const showToast = (text: string) => setToast({ text, key: Date.now() });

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

    const isWearMode = mode === 'tab' && subTab === 'wear';

    return (
        <section className={`v-sheet v-panel gem ${mode === 'overlay' ? 'slide' : 'tab v-rise'}`} style={{ '--cc': info.color } as React.CSSProperties}>
            {viewing && <DeckView cls={cls} name={viewing.name} cards={viewing.cards} onClose={() => setViewing(null)} />}
            {sleeving && <SleevePicker cls={cls} id={sleeving.id} name={sleeving.name} onChange={() => redraw(n => n + 1)} onClose={() => setSleeving(null)} />}
            {toast && <div key={toast.key} className={`v-toast${isWearMode ? ' hd' : ''}`} role="status">{toast.text}</div>}
            <div className="head">
                <h1 className="t">{mode === 'overlay' ? 'デッキを選ぶ' : 'デッキ・カード'}</h1>
                {mode === 'tab' && (
                    <div className="v-subtabs" role="tablist" aria-label="表示切り替え">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={subTab === 'decks'}
                            className={subTab === 'decks' ? 'on' : ''}
                            onClick={() => setSubTab('decks')}
                        >デッキ</button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={subTab === 'wear'}
                            className={subTab === 'wear' ? 'on' : ''}
                            onClick={() => setSubTab('wear')}
                        >きせかえ</button>
                    </div>
                )}
                {mode === 'tab' && (
                    <div className="v-coin-badge" title="コインは対戦で集まります（オンライン: 勝ち 50・負け 20／CPU戦: 勝ち 25・負け 10）" aria-label={`所持コイン ${cosmetics.coins}`}>
                        <img className="v-coin-img" src={assetUrl('/ui/tenfubu_coin.png')} alt="" aria-hidden="true" draggable={false} />
                        <span>{cosmetics.coins.toLocaleString()}</span>
                    </div>
                )}
                {onClose && <button type="button" className="v-btn" onClick={onClose}><Icon name="back" />もどる</button>}
            </div>

            {isWearMode ? (
                <CustomizePane cosmetics={cosmetics} playerId={playerId} playerName={playerName} activeClass={activeClass} cls={cls} onClassChange={onClassChange} onToast={showToast} />
            ) : <div className="body">
                <div className="v-classes">
                    {CLASS_ORDER.map(c => (
                            <button type="button" key={c} className={`v-cls${c === cls ? ' on' : ''}`} style={{ '--cc': CLASS_INFO[c].color } as React.CSSProperties}
                                aria-pressed={c === cls} onClick={() => onClassChange(c)}>
                                <div className="pic v-face" style={leaderFace(CLASS_INFO[c])} />
                                <div className="num">{counts[c]}</div>
                                <div className="nm">{CLASS_INFO[c].name}</div>
                            </button>
                    ))}
                </div>

                    <div className="v-tilescroll">
                        <div className={`v-lskill${LEADER_SKILLS[cls].text ? '' : ' none'}`} key={`skill-${cls}`} style={{ '--cc': info.color } as React.CSSProperties}>
                            {LEADER_SKILLS[cls].text && <img className="gem" src={leaderSkillIconUrl(cls)} alt="" />}
                            <div className="h"><b className="t">リーダースキル</b>{LEADER_SKILLS[cls].text && <i>{LEADER_SKILL_KIND_NAME[LEADER_SKILLS[cls].kind]}</i>}</div>
                            <div className="b">{LEADER_SKILLS[cls].text ?? '準備中'}</div>
                        </div>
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
                                        <button type="button" className="slv" aria-label={`${tile.name}のスリーブを選ぶ`} title="スリーブ"
                                            style={{ backgroundImage: `url(${assetUrl(sleeveFile(getDeckSleeve(cls, tile.id), cls))})` }} onClick={() => setSleeving(tile)} />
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
                                                <button type="button" className="v-btn ed see" aria-label={`${tile.name}の中身を見る`} title="中身を見る" onClick={() => setViewing(tile)}><Icon name="deck" /></button>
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
                        {onRegister && saved.length > 0 && (
                            <div className="v-guestsave">
                                <Icon name="info" /><span>ゲストのデッキは、このブラウザの中だけに保存されます</span>
                                <button type="button" className="v-btn" onClick={onRegister}>アカウント登録</button>
                            </div>
                        )}
                    </div>
            </div>}
        </section>
    );
};
