// 攻撃エフェクトの見本の画面（開発用。npm run dev のあと /tenfubu-verse/fxlab.html）。
// 全部を並べて繰り返し再生し、押すと 1 つを大きく・コマ送り・遅回しで見られる。本番のビルドには入らない
import React, { useMemo, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { AttackFxSprite } from '../components/AttackFxSprite';
import { ATTACK_FX, attackFxOf, fxDurationMs, type AttackFxId } from '../fx/attackFx';
import { MOCK_CARDS } from '../core/engine';
import { playSe } from '../audio/se';

const base = import.meta.env.BASE_URL || '/';
const asset = (p: string) => `${base}${p.startsWith('/') ? p.slice(1) : p}`;
const ids = Object.keys(ATTACK_FX) as AttackFxId[];
const LEGACY = new Set(['SLASH', 'IMPACT', 'SHOT', 'SUMI', 'WATER', 'FIRE', 'ICE', 'THUNDER', 'RAY', 'BLUE_FIRE']);
const BACKS = { dark: '#1b1e27', light: '#d9d4c8', card: 'card' } as const;
type Back = keyof typeof BACKS;

/** 実際の盤面と同じ大きさの関係で見せる（カード 90×120 の上に、エフェクトの大きさで） */
function Stage({ id, scale, back, loop, frame, rate, playKey }: {
    id: AttackFxId; scale: number; back: Back; loop: boolean; frame?: number; rate: number; playKey: number;
}) {
    const def = ATTACK_FX[id];
    const size = def.size * scale;
    const card = MOCK_CARDS.find(c => c.imageUrl && attackFxOf(c) === id) ?? MOCK_CARDS.find(c => c.imageUrl);
    const box = Math.max(size, 130 * scale);
    return (
        <div style={{
            position: 'relative', width: box, height: box, borderRadius: 8, overflow: 'hidden',
            background: back === 'card' ? '#2a2d38' : BACKS[back],
        }}>
            {back === 'card' && card?.imageUrl && (
                <img src={asset(card.imageUrl)} alt="" style={{
                    position: 'absolute', left: '50%', top: '50%', width: 90 * scale, height: 120 * scale,
                    transform: 'translate(-50%,-50%)', objectFit: 'cover', borderRadius: 6 * scale,
                }} />
            )}
            <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)' }}>
                <AttackFxSprite key={playKey} id={id} size={size} loop={loop} frame={frame} playbackRate={rate} />
            </div>
        </div>
    );
}

function App() {
    const [open, setOpen] = useState<AttackFxId | null>(null);
    const [back, setBack] = useState<Back>('card');
    const [rate, setRate] = useState(1);
    const [frame, setFrame] = useState<number | undefined>(undefined);
    const [playKey, setPlayKey] = useState(0);
    const users = useMemo(() => {
        const map = new Map<string, string[]>();
        for (const c of MOCK_CARDS) {
            const fx = attackFxOf(c);
            map.set(fx, [...(map.get(fx) ?? []), c.name]);
        }
        return map;
    }, []);
    const replay = (id: AttackFxId) => {
        setPlayKey(k => k + 1);
        for (const s of ATTACK_FX[id].sounds) playSe(s.file, s.volume * 0.6, { delay: s.delay });
    };
    const btn = (on: boolean): React.CSSProperties => ({
        padding: '4px 10px', borderRadius: 6, border: '1px solid #556', cursor: 'pointer',
        background: on ? '#4a5aa8' : '#262a36', color: '#eee', fontSize: 13,
    });
    const def = open ? ATTACK_FX[open] : null;
    return (
        <div style={{ color: '#e8e8ee', fontFamily: 'sans-serif', padding: 16 }}>
            <h2 style={{ margin: '0 0 8px' }}>攻撃エフェクトの見本（{ids.length} 種）</h2>
            <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                背景:
                {(Object.keys(BACKS) as Back[]).map(b => (
                    <button key={b} style={btn(back === b)} onClick={() => setBack(b)}>{b === 'card' ? 'カードの上' : b === 'dark' ? '暗い' : '明るい'}</button>
                ))}
                <span style={{ marginLeft: 12 }}>速さ:</span>
                {[1, 0.5, 0.25].map(r => <button key={r} style={btn(rate === r)} onClick={() => setRate(r)}>×{r}</button>)}
                <span style={{ marginLeft: 12, opacity: 0.7 }}>押すと大きく見る。★ は作り直した今までの 10 種</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 10 }}>
                {ids.map(id => (
                    <div key={id} onClick={() => { setOpen(id); setFrame(undefined); replay(id); }}
                        style={{ background: '#20232d', borderRadius: 8, padding: 6, cursor: 'pointer' }}>
                        <Stage id={id} scale={0.7} back={back} loop frame={undefined} rate={rate} playKey={0} />
                        <div style={{ fontSize: 13, marginTop: 4 }}>{LEGACY.has(id) ? '★ ' : ''}<b>{ATTACK_FX[id].label}</b> <code style={{ opacity: 0.6 }}>{id}</code></div>
                        <div style={{ fontSize: 11, opacity: 0.65 }}>{ATTACK_FX[id].frames} コマ・{fxDurationMs(ATTACK_FX[id])}ms</div>
                    </div>
                ))}
            </div>
            {open && def && (
                <div onClick={() => setOpen(null)} style={{
                    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                    <div onClick={e => e.stopPropagation()} style={{ background: '#1a1d26', borderRadius: 12, padding: 16, display: 'flex', gap: 16, maxWidth: '95vw' }}>
                        <Stage id={open} scale={2} back={back} loop={frame === undefined} frame={frame} rate={rate} playKey={playKey} />
                        <div style={{ width: 300, fontSize: 14, lineHeight: 1.6 }}>
                            <h3 style={{ margin: 0 }}>{def.label} <code style={{ fontSize: 13, opacity: 0.7 }}>{open}</code></h3>
                            <p style={{ margin: '6px 0' }}>{def.note}</p>
                            <div>コマ {def.frames}（{def.cols}×{def.rows}）・{def.fps}fps・{fxDurationMs(def)}ms</div>
                            <div>大きさ {def.size}px・重ね方 {def.blend}{def.glow ? '・光を重ねる' : ''}</div>
                            <div>古い版での見え方: {def.legacy}</div>
                            <div style={{ display: 'flex', gap: 6, margin: '10px 0', flexWrap: 'wrap' }}>
                                <button style={btn(false)} onClick={() => { setFrame(undefined); replay(open); }}>もう一度（音つき）</button>
                                <button style={btn(frame !== undefined)} onClick={() => setFrame(f => (f === undefined ? 0 : undefined))}>{frame === undefined ? 'コマ送り' : '再生に戻す'}</button>
                            </div>
                            {frame !== undefined && (
                                <div>
                                    <input type="range" min={0} max={def.frames - 1} value={frame} onChange={e => setFrame(Number(e.target.value))} style={{ width: '100%' }} />
                                    <div>{frame + 1} / {def.frames} コマ（{Math.round((frame / def.fps) * 1000)}ms）</div>
                                </div>
                            )}
                            <div style={{ marginTop: 10, fontSize: 12, opacity: 0.8 }}>
                                今この種類を使うカード: {(users.get(open) ?? []).join('、') || 'なし（割り当ては src/fx/cardFxOverrides.ts）'}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
