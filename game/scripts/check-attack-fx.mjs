// 攻撃エフェクトの一覧（src/fx/attackFx.ts）と絵・割り当ての表・通信の形を確かめる（node scripts/check-attack-fx.mjs）
// - 一覧のコマ数・列・速さが、絵を書き出した道具の記録（tools/fxgen/manifest.json）と絵の大きさに合う
// - 音のファイルがある・古い版へ送る種類（legacy）が今までの 12 種のどれか
// - 割り当ての表（cardFxOverrides.ts）のカード ID が実在し、エフェクト ID が一覧にある
// - 通信: 新しい種類は fx の欄で送り、effectType は古い版が知っている種類。受け取った側で元に戻る
// - 観戦: 知らない fx は捨てる・今までの種類の時は fx の欄を付けない
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ATTACK_FX, attackFxOf, canonicalFxId, fxDef, fxDurationMs, fxFromWire, isAttackFxId, wireFx } from '../src/fx/attackFx.ts';
import { CARD_FX_OVERRIDES } from '../src/fx/cardFxOverrides.ts';
import { MOCK_CARDS } from '../src/core/engine.ts';
import { SPECTATOR_EFFECT_TYPES, createSpectatorFx, sanitizeSpectatorFx } from '../src/network/spectatorSnapshot.ts';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const LEGACY = ['SLASH', 'FIREBALL', 'LIGHTNING', 'IMPACT', 'SHOT', 'SUMI', 'WATER', 'RAY', 'ICE', 'THUNDER', 'FIRE', 'BLUE_FIRE'];
const manifest = JSON.parse(readFileSync(root('../tools/fxgen/manifest.json'), 'utf8'));

/** WebP の絵の大きさ（VP8X / VP8 / VP8L の見出しから） */
function webpSize(file) {
    const b = readFileSync(file);
    assert.equal(b.toString('ascii', 0, 4), 'RIFF', file);
    assert.equal(b.toString('ascii', 8, 12), 'WEBP', file);
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (chunk === 'VP8L') {
        const bits = b.readUInt32LE(21);
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
}

// --- 一覧と絵 ---
let total = 0;
const ids = Object.keys(ATTACK_FX);
assert.ok(ids.length >= 25, `種類が少ない: ${ids.length}`);
for (const id of ids) {
    const def = ATTACK_FX[id];
    const file = root(`public${def.src}`);
    assert.ok(existsSync(file), `絵が無い: ${id} ${def.src}`);
    const m = manifest[id];
    assert.ok(m, `manifest に無い: ${id}（tools/fxgen/build.py で書き出す）`);
    assert.equal(`/effects/${m.file}`, def.src, `${id} の絵のパス`);
    for (const key of ['frames', 'cols', 'rows', 'fps', 'frameSize']) assert.equal(def[key], m[key], `${id} の ${key}`);
    assert.ok(def.frames <= def.cols * def.rows && def.frames > def.cols * (def.rows - 1), `${id} の列と行`);
    const { w, h } = webpSize(file);
    assert.equal(w, def.cols * def.frameSize, `${id} の絵の幅`);
    assert.equal(h, def.rows * def.frameSize, `${id} の絵の高さ`);
    assert.ok(LEGACY.includes(def.legacy) && def.legacy !== 'FIREBALL' && def.legacy !== 'LIGHTNING', `${id} の legacy`);
    if (LEGACY.includes(id)) assert.equal(def.legacy, id, `${id} は今までの種類なので legacy は自分`);
    assert.ok(def.sounds.length > 0, `${id} の音`);
    for (const s of def.sounds) assert.ok(existsSync(root(`public/se/${s.file}`)), `${id} の音のファイルが無い: ${s.file}`);
    // 長さ: 当たりの演出（1 秒弱）を越えない
    assert.ok(fxDurationMs(def) >= 400 && fxDurationMs(def) <= 1100, `${id} の長さ ${fxDurationMs(def)}ms`);
    const bytes = statSync(file).size;
    assert.ok(bytes < 700 * 1024, `${id} が重い: ${Math.round(bytes / 1024)}KB`);
    total += bytes;
}
assert.ok(total < 12 * 1024 * 1024, `合計が重い: ${(total / 1024 / 1024).toFixed(1)}MB`);
// 今までの 12 種（雷の言い換え LIGHTNING を含む）は全部引ける。FIREBALL は別の描き方のまま
for (const t of LEGACY.filter(t => t !== 'FIREBALL')) assert.ok(fxDef(t), `今までの種類が引けない: ${t}`);
assert.equal(canonicalFxId('LIGHTNING'), 'THUNDER');
assert.equal(fxDef('FIREBALL'), undefined);
assert.equal(fxDef('NOPE'), undefined);

// --- カードと割り当ての表 ---
const cardIds = new Set(MOCK_CARDS.map(c => c.id));
for (const [cardId, fx] of Object.entries(CARD_FX_OVERRIDES)) {
    assert.ok(cardIds.has(cardId), `割り当ての表のカードが無い: ${cardId}`);
    assert.ok(isAttackFxId(fx), `割り当ての表のエフェクトが一覧に無い: ${cardId} → ${fx}`);
}
for (const card of MOCK_CARDS) {
    const fx = attackFxOf(card);
    assert.ok(fxDef(fx), `${card.id} のエフェクトが引けない: ${fx}`);
    // 表に無いカードは今の attackEffectType のまま
    if (!CARD_FX_OVERRIDES[card.id]) assert.equal(fx, card.attackEffectType || 'SLASH', card.id);
    else assert.equal(fx, CARD_FX_OVERRIDES[card.id], card.id);
}
// しまってある「おすすめ」の行（と有効にした行）も、そのまま通る形か（カード ID とエフェクト ID）
const suggested = [...readFileSync(root('src/fx/cardFxOverrides.ts'), 'utf8').matchAll(/^\s*(?:\/\/\s*)?([A-Za-z0-9_]+): '([A-Z_]+)',/gm)];
// X1 を除いた既存の割り当ては 38 件。
assert.ok(suggested.length >= 38, `おすすめの行が少ない: ${suggested.length}`);
for (const [, cardId, fx] of suggested) {
    assert.ok(cardIds.has(cardId), `おすすめのカードが無い: ${cardId}`);
    assert.ok(isAttackFxId(fx), `おすすめのエフェクトが一覧に無い: ${cardId} → ${fx}`);
}
assert.equal(new Set(suggested.map(m => m[1])).size, suggested.length, 'おすすめに同じカードが 2 回');
// 新しい種類で、どのカードにも割り当てていない物（消すかどうかはユーザーが決める。知らせるだけ）
const unassigned = ids.filter(id => ATTACK_FX[id].legacy !== id && !suggested.some(m => m[2] === id));
if (unassigned.length) console.log(`注意: どのカードにも割り当てていない種類 ${unassigned.join('・')}`);

// デッキの中のカード（id が p1_c0 に上書き）は defId で引く
const sample = MOCK_CARDS.find(c => c.attackEffectType === 'WATER');
assert.equal(attackFxOf({ ...sample, id: 'p1_c3', defId: sample.id }), CARD_FX_OVERRIDES[sample.id] ?? 'WATER');
assert.equal(attackFxOf(undefined, 'IMPACT'), 'IMPACT');
assert.equal(attackFxOf({ id: 'x', attackEffectType: undefined }, 'IMPACT'), 'IMPACT');

// --- 通信の形（古い版は fx を読まない） ---
for (const id of ids) {
    const wire = wireFx(id);
    assert.ok(SPECTATOR_EFFECT_TYPES.includes(wire.effectType), `${id} の effectType を古い版が知らない: ${wire.effectType}`);
    assert.equal(fxFromWire(wire.effectType, wire.fx), id, `${id} が受け取った側で戻らない`);
    // 古い版は effectType だけを見る → 今までの種類（近い見た目）が出る
    assert.equal(fxFromWire(wire.effectType, undefined), ATTACK_FX[id].legacy);
    if (ATTACK_FX[id].legacy === id) assert.equal(wire.fx, undefined, `${id} は fx の欄を付けない`);
}
for (const t of ['HEAL', 'BUFF', 'BANE', 'FIREBALL', 'LIGHTNING']) assert.deepEqual(wireFx(t), { effectType: t });
// 古いホストからの EFFECT（fx 無し）・おかしな fx
assert.equal(fxFromWire('SLASH', undefined), 'SLASH');
assert.equal(fxFromWire('SLASH', 'HACK'), 'SLASH');
assert.equal(fxFromWire('SLASH', 42), 'SLASH');

// --- 観戦 ---
const alias = (id) => `a${id.length}`;
const viaHub = createSpectatorFx({ kind: 'effect', ...wireFx('BITE'), targetPid: 'p1', targetIndex: 0, targetInstanceId: 'abc' }, alias);
assert.equal(viaHub.effectType, 'SLASH');
assert.equal(viaHub.fx, 'BITE');
assert.equal(sanitizeSpectatorFx(JSON.parse(JSON.stringify(viaHub))).fx, 'BITE');
const legacyOnly = createSpectatorFx({ kind: 'effect', ...wireFx('FIRE'), targetPid: 'p2', targetIndex: 1, targetInstanceId: 'abc' }, alias);
assert.ok(!('fx' in legacyOnly), '今までの種類の時は fx の欄を付けない');
assert.equal(sanitizeSpectatorFx({ ...legacyOnly, fx: 'HACK' }).fx, undefined);
const attack = createSpectatorFx({
    kind: 'attack', pid: 'p1', attackerInstanceId: 'i1', targetIsLeader: true, power: 3,
    ...{ effectType: wireFx('SNIPE').effectType, fx: wireFx('SNIPE').fx }, counterEffectType: null,
}, alias);
assert.equal(attack.effectType, 'SHOT');
assert.equal(attack.fx, 'SNIPE');
assert.ok(!('counterFx' in attack));
const counter = sanitizeSpectatorFx({ kind: 'attack', pid: 'p2', attacker: 'a_1', targetIsLeader: false, target: 'a_2', effectType: 'SLASH', counterEffectType: 'IMPACT', counterFx: 'STOMP', power: 2 });
if (counter) assert.equal(counter.counterFx, 'STOMP');

const used = new Set(Object.values(CARD_FX_OVERRIDES));
console.log(`ok: ${ids.length} 種（合計 ${(total / 1024 / 1024).toFixed(2)}MB）、割り当ての表 ${Object.keys(CARD_FX_OVERRIDES).length} 枚（${used.size} 種）、おすすめ ${suggested.length} 枚`);
