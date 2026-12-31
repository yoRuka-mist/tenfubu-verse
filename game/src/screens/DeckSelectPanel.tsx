import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ClassType } from '../core/types';
import { getDefaultDeck, type DeckList } from '../core/engine';
import { DECK_SIZE } from '../core/cardPool';
import { getActiveDeckId, listAllDecks, setActiveClass, setActiveDeck, MAX_DECKS_PER_CLASS } from '../core/deckStorage';
import { LEADER_FRAMES, getEquippedFrame, getFrameDef, type LeaderCosmeticsData, type LeaderFrameId } from '../core/leaderFrames';
import { equipLeaderFrame, loadLocalCosmetics, purchaseAndEquipFrame, subscribeCosmetics } from '../core/leaderFrameStorage';
import { getUiAssetUrl } from '../components/GorgeousBadges';
import { CLASS_INFO, CLASS_ORDER, assetUrl, leaderFace } from '../ui/classInfo';
import { LEADER_SKILLS, LEADER_SKILL_KIND_NAME } from '../core/leaderSkills';
import { LeaderSkillIcon } from '../components/LeaderSkillMark';
import { DEFAULT_DECK_NAME, cardImage, summarize } from '../ui/deckUtil';
import { Curve } from '../ui/Curve';
import { useCardArtVersion } from '../core/cardArt';
import { Icon } from '../ui/Icon';
import { DeckView } from './DeckView';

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

type SubTab = 'decks' | 'frames';
type ConfirmTarget = { cls: ClassType; frameId: LeaderFrameId };

const FramePreview: React.FC<{ leaderImg: string; frameId: LeaderFrameId; cls: ClassType }> = ({ leaderImg, frameId, cls }) => {
    const def = getFrameDef(frameId);
    // ポートレート円の直径を 100% とし、各枠の内径比率 rin から枠画像サイズを算出して隙間なく合わせる
    const framePct = (0.984 / (2 * def.rin)) * 100;
    return (
        <div className="v-frame-pv">
            <div
                className="face"
                style={{
                    backgroundImage: `url(${leaderImg})`,
                    backgroundPosition: cls === 'AJA' ? 'center top' : 'center',
                }}
            />
            <img
                src={getUiAssetUrl(def.file)}
                alt=""
                draggable={false}
                style={{ width: `${framePct.toFixed(2)}%`, height: `${framePct.toFixed(2)}%` }}
            />
        </div>
    );
};

/**
 * デッキを選ぶ板: 左にクラス、右にそのクラスのデッキ。
 * mode === 'tab'（「デッキ・カード」タブ）では「デッキ｜きせかえ」小タブでリーダー枠の購入・装備も行う。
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
    onPicked: () => void; // 「セット」で使うデッキが変わった
    onEdit: (target: BuilderTarget) => void;
    onClose?: () => void;
}> = ({ mode, activeClass, cls, onClassChange, version, playerId, onPicked, onEdit, onClose }) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const info = CLASS_INFO[cls];

    const [subTab, setSubTab] = useState<SubTab>('decks');
    const [cosmetics, setCosmetics] = useState<LeaderCosmeticsData>(() => loadLocalCosmetics(playerId));
    const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);
    const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
    const [busy, setBusy] = useState(false);
    const [viewing, setViewing] = useState<Tile | null>(null); // 中身を見ているデッキ

    const opEpochRef = useRef(0);
    const dialogRef = useRef<HTMLDialogElement | null>(null);
    const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
    const framesTabBtnRef = useRef<HTMLButtonElement | null>(null);
    const lastFocusRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        opEpochRef.current += 1;
        setBusy(false);
        setToast(null);
        setConfirmTarget(null);
        setCosmetics(loadLocalCosmetics(playerId));
        return subscribeCosmetics(playerId, setCosmetics);
    }, [playerId]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (confirmTarget) {
            if (!dialog.open) {
                if (typeof dialog.showModal === 'function') {
                    dialog.showModal();
                } else {
                    dialog.setAttribute('open', '');
                }
            }
            cancelBtnRef.current?.focus();
        } else if (dialog.open) {
            if (typeof dialog.close === 'function') {
                dialog.close();
            } else {
                dialog.removeAttribute('open');
            }
            const prev = lastFocusRef.current;
            lastFocusRef.current = null;
            if (prev && prev.isConnected && !(prev as HTMLButtonElement).disabled) {
                prev.focus();
            } else {
                framesTabBtnRef.current?.focus();
            }
        }
    }, [confirmTarget]);

    const showToast = (text: string) => setToast({ text, key: Date.now() });

    const saved = useMemo(() => listAllDecks(cls), [cls, version]);
    const counts = useMemo(() => Object.fromEntries(CLASS_ORDER.map(c => [c, listAllDecks(c).length + 1])), [version]);
    const tiles: Tile[] = [{ id: null, name: DEFAULT_DECK_NAME, cards: getDefaultDeck(cls) }, ...saved];
    const activeId = getActiveDeckId(cls);
    const equippedId = getEquippedFrame(cosmetics, cls);

    const use = (tile: Tile) => {
        if (!setActiveDeck(cls, tile.id) && tile.id !== null) return;
        setActiveClass(cls);
        onPicked();
    };
    const copyName = (name: string) => `${name} 2`.slice(0, 20);

    const openConfirm = (frameId: LeaderFrameId) => {
        lastFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setConfirmTarget({ cls, frameId });
    };

    const closeConfirm = () => {
        if (busy) return;
        setConfirmTarget(null);
    };

    const handleEquip = async (frameId: LeaderFrameId) => {
        if (busy || frameId === equippedId) return;
        const myEpoch = opEpochRef.current;
        setBusy(true);
        try {
            const res = await equipLeaderFrame(playerId, cls, frameId);
            if (opEpochRef.current !== myEpoch) return;
            if (res.ok) {
                showToast(`${info.name}に「${getFrameDef(frameId).name}」を装備しました`);
            } else if (res.reason === 'NOT_OWNED') {
                showToast('未所持の枠は装備できません');
            } else if (res.reason === 'TIMEOUT') {
                showToast('通信が混み合っています。結果を確認中です（反映まで少しお待ちください）');
            } else {
                showToast('保存に失敗しました。通信環境を確認してもう一度お試しください');
            }
        } finally {
            if (opEpochRef.current === myEpoch) setBusy(false);
        }
    };

    const handleConfirmBuy = async () => {
        if (!confirmTarget || busy) return;
        const myEpoch = opEpochRef.current;
        const { cls: targetCls, frameId: targetFrame } = confirmTarget;
        const targetInfo = CLASS_INFO[targetCls];
        setBusy(true);
        try {
            const res = await purchaseAndEquipFrame(playerId, targetCls, targetFrame);
            if (opEpochRef.current !== myEpoch) return;
            setConfirmTarget(null);
            if (res.ok) {
                showToast(`${targetInfo.name}に「${getFrameDef(targetFrame).name}」を購入して装備しました`);
            } else if (res.reason === 'INSUFFICIENT_COINS') {
                showToast('コインが足りません');
            } else if (res.reason === 'ALREADY_OWNED') {
                showToast('すでに所持しています');
            } else if (res.reason === 'TIMEOUT') {
                showToast('通信が混み合っています。購入結果を確認中です（反映まで少しお待ちください）');
            } else if (res.reason === 'SAVE_FAILED') {
                showToast('保存に失敗しました。通信環境を確認してもう一度お試しください');
            }
        } finally {
            if (opEpochRef.current === myEpoch) setBusy(false);
        }
    };

    const isFramesMode = mode === 'tab' && subTab === 'frames';
    const confirmDef = confirmTarget ? getFrameDef(confirmTarget.frameId) : null;
    const confirmInfo = confirmTarget ? CLASS_INFO[confirmTarget.cls] : null;

    return (
        <section className={`v-sheet v-panel gem ${mode === 'overlay' ? 'slide' : 'tab v-rise'}`} style={{ '--cc': info.color } as React.CSSProperties}>
            {viewing && <DeckView cls={cls} name={viewing.name} cards={viewing.cards} onClose={() => setViewing(null)} />}
            {toast && <div key={toast.key} className="v-toast" role="status">{toast.text}</div>}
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
                            ref={framesTabBtnRef}
                            type="button"
                            role="tab"
                            aria-selected={subTab === 'frames'}
                            className={subTab === 'frames' ? 'on' : ''}
                            onClick={() => setSubTab('frames')}
                        >きせかえ</button>
                    </div>
                )}
                {mode === 'tab' && (
                    <div className="v-coin-badge" aria-label={`所持コイン ${cosmetics.coins}`}>
                        <img className="v-coin-img" src={assetUrl('/ui/tenfubu_coin.png')} alt="" aria-hidden="true" draggable={false} />
                        <span>{cosmetics.coins.toLocaleString()}</span>
                    </div>
                )}
                {onClose && <button type="button" className="v-btn" onClick={onClose}><Icon name="back" />もどる</button>}
            </div>

            <div className="body">
                <div className="v-classes">
                    {CLASS_ORDER.map(c => {
                        const eq = getEquippedFrame(cosmetics, c);
                        return (
                            <button type="button" key={c} className={`v-cls${c === cls ? ' on' : ''}`} style={{ '--cc': CLASS_INFO[c].color } as React.CSSProperties}
                                aria-pressed={c === cls} onClick={() => onClassChange(c)}>
                                <div className="pic v-face" style={leaderFace(CLASS_INFO[c])} />
                                <div className="num">{isFramesMode ? getFrameDef(eq).name : counts[c]}</div>
                                <div className="nm">{CLASS_INFO[c].name}</div>
                            </button>
                        );
                    })}
                </div>

                {!isFramesMode ? (
                    <div className="v-tilescroll">
                        <div className={`v-lskill${LEADER_SKILLS[cls].text ? '' : ' none'}`} key={`skill-${cls}`} style={{ '--cc': info.color } as React.CSSProperties}>
                            {LEADER_SKILLS[cls].text && <span className="gem"><LeaderSkillIcon cls={cls} /></span>}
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
                    </div>
                ) : (
                    <div className="v-frames-pane" key={`frames-${cls}`}>
                        <div className="v-frames-grid">
                            {LEADER_FRAMES.map((frame, index) => {
                                const owned = cosmetics.ownedFrames.includes(frame.id);
                                const isEq = equippedId === frame.id;
                                const shortCoins = Math.max(0, frame.price - cosmetics.coins);
                                const affordable = !owned && cosmetics.coins >= frame.price;
                                return (
                                    <article
                                        key={frame.id}
                                        className={`v-frame-card${isEq ? ' eq' : ''}`}
                                        style={{ animationDelay: `${index * 0.04}s` }}
                                    >
                                        {frame.id === 'n' && <span className="v-frame-tag">既定</span>}
                                        <FramePreview leaderImg={info.leader} frameId={frame.id} cls={cls} />
                                        <div className="v-frame-nm t">{frame.name}</div>
                                        <p className="v-frame-desc">{frame.desc}</p>
                                        <button
                                            type="button"
                                            disabled={busy || isEq || (!owned && !affordable)}
                                            className={`v-frame-btn${isEq ? ' eq' : owned ? ' own' : affordable ? ' price' : ' lock'}`}
                                            onClick={() => {
                                                if (owned) void handleEquip(frame.id);
                                                else if (affordable) openConfirm(frame.id);
                                            }}
                                        >
                                            {isEq ? '装備中' : owned ? '装備する' : (
                                                <span className="v-frame-price">
                                                    <img className="v-coin-img" src={assetUrl('/ui/tenfubu_coin.png')} alt="" aria-hidden="true" draggable={false} />
                                                    {affordable ? `${frame.price.toLocaleString()}` : `${frame.price.toLocaleString()}（あと ${shortCoins}）`}
                                                </span>
                                            )}
                                        </button>
                                    </article>
                                );
                            })}
                        </div>
                        <p className="v-frames-note">
                            対戦でコイン獲得：オンライン 勝 +50 / 負 +20 ・ CPU 勝 +25 / 負 +10（3ターン未満の降参敗北は 0）
                        </p>
                    </div>
                )}
            </div>

            <dialog
                ref={dialogRef}
                className="v-frame-dialog"
                aria-label="枠の購入確認"
                onCancel={e => {
                    e.preventDefault();
                    closeConfirm();
                }}
                onClick={e => {
                    if (e.target === dialogRef.current) closeConfirm();
                }}
            >
                {confirmTarget && confirmDef && confirmInfo && (
                    <div className="v-frame-modal v-panel gem v-rise">
                        <h3 className="t">リーダー枠の購入</h3>
                        <div className="v-frame-modal-pv">
                            <FramePreview leaderImg={confirmInfo.leader} frameId={confirmDef.id} cls={confirmTarget.cls} />
                        </div>
                        <p className="v-frame-modal-msg">
                            {confirmInfo.name}の枠を「<strong>{confirmDef.name}</strong>」に購入・装備しますか？
                        </p>
                        <p className="v-frame-modal-bal">
                            価格 <b>{confirmDef.price.toLocaleString()}</b> コイン　／　購入後の残高 <b>{Math.max(0, cosmetics.coins - confirmDef.price).toLocaleString()}</b> コイン
                        </p>
                        <div className="go">
                            <button ref={cancelBtnRef} type="button" className="v-btn gray" disabled={busy} onClick={closeConfirm}>もどる</button>
                            <button type="button" className="v-btn lit v-sheen" disabled={busy} onClick={() => void handleConfirmBuy()}>購入する</button>
                        </div>
                    </div>
                )}
            </dialog>
        </section>
    );
};
