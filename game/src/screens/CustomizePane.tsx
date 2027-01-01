import React, { useEffect, useRef, useState } from 'react';
import type { ClassType } from '../core/types';
import { LEADER_FRAMES, getEquippedFrame, getFrameDef, ownsLook, type LeaderCosmeticsData, type LeaderFrameId } from '../core/leaderFrames';
import { changeLook, equipLeaderFrame, purchaseAndEquipFrame } from '../core/leaderFrameStorage';
import { LOOK_ITEMS, LOOK_SLOT_NAME, lookItem, matThumb, type LookItem, type LookSlot } from '../core/looks';
import { getUiAssetUrl } from '../components/GorgeousBadges';
import { CLASS_INFO, CLASS_ORDER, assetUrl, leaderFace } from '../ui/classInfo';
import { Nameplate, PlayerIcon } from '../ui/Nameplate';
import './CustomizePane.css';

type Slot = LookSlot | 'frame';
const SLOT_NAME: Record<Slot, string> = { ...LOOK_SLOT_NAME, frame: 'リーダー枠' };
const FAIL_TEXT: Record<string, string> = {
    INSUFFICIENT_COINS: 'コインが足りません',
    NOT_OWNED: 'まだ持っていません',
    TIMEOUT: '通信が混み合っています。結果を確認中です（反映まで少しお待ちください）',
};

const FramePreview: React.FC<{ cls: ClassType; frameId: LeaderFrameId }> = ({ cls, frameId }) => {
    const def = getFrameDef(frameId);
    // 顔の円の直径を 100% として、枠ごとの内径の比率から枠の絵の大きさを出す
    const size = `${((0.984 / (2 * def.rin)) * 100).toFixed(2)}%`;
    return (
        <div className="cz-frame">
            <div className="face" style={{ backgroundImage: `url(${CLASS_INFO[cls].leader})`, backgroundPosition: cls === 'AJA' ? 'center top' : 'center' }} />
            <img src={getUiAssetUrl(def.file)} alt="" draggable={false} style={{ width: size, height: size }} />
        </div>
    );
};

const MatPreview: React.FC<{ id?: string }> = ({ id }) => {
    const file = lookItem('mat', id).file;
    return <div className={`cz-mat${file ? '' : ' plain'}`} style={file ? { backgroundImage: `url(${assetUrl(matThumb(file))})` } : undefined}><i /><i /></div>;
};

const Coin: React.FC = () => <img className="v-coin-img" src={assetUrl('/ui/tenfubu_coin.png')} alt="コイン" draggable={false} />;

/** きせかえ: 左に今の自分の姿、右に選んでいる種類の一覧。一覧で選ぶと左に試着し、下のボタンで決める */
export const CustomizePane: React.FC<{
    cosmetics: LeaderCosmeticsData;
    playerId?: string | null;
    playerName: string;
    /** 使うデッキのリーダー（アイコンが「リーダー」の時の顔） */
    activeClass: ClassType;
    /** リーダー枠を付けるリーダー */
    cls: ClassType;
    onClassChange: (cls: ClassType) => void;
    onToast: (text: string) => void;
}> = ({ cosmetics, playerId, playerName, activeClass, cls, onClassChange, onToast }) => {
    const [slot, setSlot] = useState<Slot>('banner');
    const [trying, setTrying] = useState<string | null>(null); // 試着中の品物（null = 今付けている物）
    const [busy, setBusy] = useState(false);
    const [asking, setAsking] = useState(false); // 買う前の確認
    const dialogRef = useRef<HTMLDialogElement>(null);
    const alive = useRef(true);

    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { setTrying(null); setAsking(false); }, [slot, cls, playerId]);
    useEffect(() => {
        const dialog = dialogRef.current;
        if (asking && dialog && !dialog.open) dialog.showModal();
        else if (!asking && dialog?.open) dialog.close();
    }, [asking]);

    const worn = (s: Slot): string => s === 'frame' ? getEquippedFrame(cosmetics, cls) : lookItem(s, cosmetics.look?.[s]).id;
    const shown = (s: Slot): string => s === slot && trying ? trying : worn(s);
    const owns = (id: string): boolean => slot === 'frame' ? cosmetics.ownedFrames.includes(id as LeaderFrameId) : ownsLook(cosmetics, slot, id);
    const items: readonly LookItem[] = slot === 'frame' ? LEADER_FRAMES : LOOK_ITEMS[slot];
    const picked = items.find(item => item.id === shown(slot)) ?? items[0];
    const isWorn = picked.id === worn(slot);
    const owned = owns(picked.id);
    const short = owned ? 0 : Math.max(0, picked.price - cosmetics.coins);

    const apply = async (buy: boolean) => {
        if (busy) return;
        setBusy(true);
        try {
            const id = picked.id;
            const res = slot !== 'frame' ? await changeLook(playerId, slot, id, buy)
                : buy ? await purchaseAndEquipFrame(playerId, cls, id as LeaderFrameId)
                    : await equipLeaderFrame(playerId, cls, id as LeaderFrameId);
            if (!alive.current) return;
            setAsking(false);
            if (res.ok) {
                setTrying(null);
                onToast(`「${picked.name}」を${buy ? '購入して' : ''}装備しました`);
            } else {
                onToast(FAIL_TEXT[res.reason] ?? '保存に失敗しました。通信環境を確認してもう一度お試しください');
            }
        } finally {
            if (alive.current) setBusy(false);
        }
    };

    const picture = (s: Slot, id: string) => {
        if (s === 'banner') return <div className="cz-banner" style={{ backgroundImage: `url(${assetUrl(lookItem('banner', id).file!)})` }} />;
        if (s === 'icon') return <PlayerIcon icon={id} cls={activeClass} />;
        if (s === 'mat') return <MatPreview id={id} />;
        return <FramePreview cls={cls} frameId={id as LeaderFrameId} />;
    };
    const slotButton = (s: Slot, body: React.ReactNode) => (
        <button type="button" className={`cz-slot ${s}${s === slot ? ' on' : ''}`} aria-pressed={s === slot} onClick={() => setSlot(s)}>
            <span className="cap t">{SLOT_NAME[s]}</span>
            {body}
        </button>
    );

    return (
        <div className="cz">
            <div className="cz-me">
                {slotButton('banner', <Nameplate name={playerName} cls={activeClass} banner={shown('banner')} icon={shown('icon')} />)}
                <div className="cz-row">
                    {slotButton('icon', <div className="cz-fit" key={shown('icon')}>{picture('icon', shown('icon'))}</div>)}
                    <div className="cz-leader">
                        {slotButton('frame', <div className="cz-fit" key={cls + shown('frame')}>{picture('frame', shown('frame'))}</div>)}
                        <div className="cz-classes" role="group" aria-label="枠を付けるリーダー">
                            {CLASS_ORDER.map(c => (
                                <button type="button" key={c} className={`v-face${c === cls ? ' on' : ''}`} aria-label={CLASS_INFO[c].name} title={CLASS_INFO[c].name} aria-pressed={c === cls}
                                    style={{ ...leaderFace(CLASS_INFO[c]), '--cc': CLASS_INFO[c].color } as React.CSSProperties} onClick={() => { onClassChange(c); setSlot('frame'); }} />
                            ))}
                        </div>
                    </div>
                    {slotButton('mat', <div className="cz-fit" key={shown('mat')}>{picture('mat', shown('mat'))}</div>)}
                </div>
            </div>

            <div className="cz-pick">
                <h2 className="t">{SLOT_NAME[slot]}{slot === 'frame' && <small>{CLASS_INFO[cls].name}</small>}</h2>
                <div className={`cz-list ${slot}`} key={slot}>
                    {items.map((item, index) => {
                        const has = owns(item.id);
                        return (
                            <button type="button" key={item.id} className={`cz-item${item.id === picked.id ? ' on' : ''}${has ? '' : ' locked'}`} aria-pressed={item.id === picked.id}
                                aria-label={`${item.name}${item.id === worn(slot) ? '（装備中）' : has ? '' : `（${item.price} コイン）`}`} style={{ animationDelay: `${Math.min(index, 14) * 0.02}s` }} onClick={() => setTrying(item.id)}>
                                {picture(slot, item.id)}
                                {slot !== 'icon' && <span className="nm">{item.name}</span>}
                                {item.id === worn(slot) && <span className="tag">装備中</span>}
                                {!has && <span className="price"><Coin />{item.price.toLocaleString()}</span>}
                            </button>
                        );
                    })}
                </div>
                <div className="cz-go">
                    <div className="what t">{picked.name}</div>
                    <button type="button" className={`v-btn t${isWorn ? '' : ' lit v-sheen'}`} disabled={busy || isWorn || short > 0}
                        onClick={() => { if (owned) void apply(false); else setAsking(true); }}>
                        {isWorn ? '装備中' : owned ? '装備する' : short > 0 ? <><Coin />あと {short.toLocaleString()}</> : <><Coin />{picked.price.toLocaleString()} で購入</>}
                    </button>
                </div>
            </div>

            <dialog ref={dialogRef} className="v-frame-dialog" aria-label="購入の確認"
                onCancel={event => { event.preventDefault(); if (!busy) setAsking(false); }}
                onClick={event => { if (event.target === dialogRef.current && !busy) setAsking(false); }}>
                {asking && (
                    <div className="v-frame-modal v-panel gem v-rise">
                        <h3 className="t">{SLOT_NAME[slot]}の購入</h3>
                        <div className={`cz-ask ${slot}`}>{picture(slot, picked.id)}</div>
                        <p className="v-frame-modal-msg">「<strong>{picked.name}</strong>」を購入して装備しますか？</p>
                        <p className="v-frame-modal-bal">
                            価格 <b>{picked.price.toLocaleString()}</b> コイン　／　購入後 <b>{Math.max(0, cosmetics.coins - picked.price).toLocaleString()}</b> コイン
                        </p>
                        <div className="go">
                            <button type="button" className="v-btn gray" autoFocus disabled={busy} onClick={() => setAsking(false)}>もどる</button>
                            <button type="button" className="v-btn lit v-sheen" disabled={busy} onClick={() => void apply(true)}>購入する</button>
                        </div>
                    </div>
                )}
            </dialog>
        </div>
    );
};
