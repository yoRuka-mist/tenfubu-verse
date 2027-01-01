// 対戦の演出と効果音の決まりを確かめる（node scripts/check-battle-fx.mjs）
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CUT_SPLIT_MS, ENTRANCES, ENTRANCE_TIME, entranceSe, seaScale } from '../src/components/entranceFxRender.ts';
import { fxFromWire, wireFx } from '../src/fx/attackFx.ts';
import { BATTLE_SE, MAX_VOICES, SAME_FILE_GAP_MS, SAME_FILE_MAX, SE_GAIN, admitVoice, seFile, seEnvelope } from '../src/audio/se.ts';
import {
    ATTACK_FX_LIMIT_MS,
    DAMAGE_TIERS,
    cutPieces,
    damageFontPx,
    damageShakeTier,
    damageTier,
    hitTier,
    planAttack,
    shakeTier,
    shardPolygons,
} from '../src/components/battleFxMotion.ts';

// --- 効果音 ---
assert.equal(seEnvelope(undefined, 8.2), undefined);
assert.equal(seEnvelope(800, 0.4), undefined);
const ray = seEnvelope(800, 4.25);
assert.ok(Math.abs(ray.start - 0.58) < 1e-6);
assert.equal(ray.end, 0.8);
assert.equal(seEnvelope(800 - 80, 8.2).end, 0.72);
// 拡張子なしでも鳴る（playSE('cancel') の不具合）
assert.equal(seFile('cancel'), 'cancel.mp3');
assert.equal(seFile('cancel.mp3'), 'cancel.mp3');
assert.equal(seFile('hit_leader'), 'hit_leader.mp3');

// 先読みする音と、掛け目を書いた音は、全部ファイルがある
const seDir = fileURLToPath(new URL('../public/se/', import.meta.url));
for (const name of BATTLE_SE) assert.ok(existsSync(seDir + seFile(name)), `missing: ${name}`);
// 切り札の登場演出: 音が先読みの一覧にあり、隠れている間にカードを置く順番になっている
// yoRuka の斬撃: 斬る → 一拍おいて切れる → 晴れる、の順。音と、古い版へ送る時の代わりがある
for (const [theme, se] of [['DARK_CUT', 'cut_dark'], ['SPACE_CUT', 'cut_space']]) {
    const { burst, clear, end } = ENTRANCE_TIME[theme];
    assert.ok(burst <= CUT_SPLIT_MS[theme] && CUT_SPLIT_MS[theme] <= clear && clear < end && end < CUT_SPLIT_MS[theme] + 900, `cut: times ${theme}`);
    assert.ok(BATTLE_SE.includes(se), `cut: no sound ${se}`);
    assert.deepEqual(wireFx(theme), { effectType: 'SUMI', fx: theme });
    assert.equal(fxFromWire('SUMI', theme), theme);
}
assert.ok(BATTLE_SE.includes('emerge_yoruka'));
assert.ok(seaScale(0) < 0.7);
assert.ok(Math.abs(seaScale(ENTRANCE_TIME.SHADOW_SEA.clear) - 1) < 1e-9);
assert.ok(Math.abs(seaScale(ENTRANCE_TIME.SHADOW_SEA.burst) - seaScale(ENTRANCE_TIME.SHADOW_SEA.burst + 1)) < 0.01);
// 切り分けたかけらは、合わせると元のカードと同じ広さ
const areaOf = points => Math.abs(points.reduce((sum, [x, y], i) => { const [a, b] = points[(i + 1) % points.length]; return sum + x * b - a * y; }, 0) / 2);
for (const [lines, count] of [[[{ angle: 0.48, offset: 0 }], 2], [[{ angle: 0.3, offset: 4 }, { angle: -0.95, offset: -9 }, { angle: 1.25, offset: 12 }], 7]]) {
    const pieces = cutPieces(90, 120, lines);
    assert.equal(pieces.length, count);
    assert.ok(Math.abs(pieces.reduce((sum, p) => sum + areaOf(p.points), 0) - 10000) < 1);
}
for (const theme of Object.values(ENTRANCES)) {
    assert.ok(BATTLE_SE.includes(entranceSe(theme)), `entrance: no sound ${theme}`);
    const { burst, show, clear, end } = ENTRANCE_TIME[theme];
    assert.ok(burst <= show && show <= clear && clear < end && end <= 3000, `entrance: times ${theme}`);
}
assert.ok(BATTLE_SE.includes('descent_god_aja'));
for (const file of Object.keys(SE_GAIN)) assert.ok(existsSync(seDir + file), `missing: ${file}`);

// 同じ音を同じ瞬間に重ねない
assert.deepEqual(admitVoice([{ file: 'slash.mp3', start: 1000 }], 'slash.mp3', 1000 + SAME_FILE_GAP_MS - 1), { play: false });
assert.deepEqual(admitVoice([{ file: 'slash.mp3', start: 1000 }], 'slash.mp3', 1000 + SAME_FILE_GAP_MS), { play: true });
assert.deepEqual(admitVoice([{ file: 'slash.mp3', start: 1000 }], 'fire.mp3', 1001), { play: true });
// 同じ音は上限まで。超えたら一番古い同じ音を止める
const sameFull = Array.from({ length: SAME_FILE_MAX }, (_, i) => ({ file: 'gan.mp3', start: i * 100 }));
assert.deepEqual(admitVoice([{ file: 'card.mp3', start: 0 }, ...sameFull], 'gan.mp3', 5000), { play: true, evict: 1 });
// 全体の上限を超えたら一番古い音を止める
const full = Array.from({ length: MAX_VOICES }, (_, i) => ({ file: `s${i}.mp3`, start: i }));
assert.deepEqual(admitVoice(full, 'new.mp3', 5000), { play: true, evict: 0 });
assert.deepEqual(admitVoice(full.slice(1), 'new.mp3', 5000), { play: true });

// --- 攻撃の時間の配り方 ---
for (const power of [0, 1, 2, 3, 5, 6, 12]) {
    for (const counter of [false, true]) {
        const plan = planAttack(hitTier(power), counter);
        // 溜め 120〜180ms → 突っ込み 90〜130ms → 止め 60〜90ms
        assert.ok(plan.windup >= 120 && plan.windup <= 180, `windup ${plan.windup}`);
        assert.ok(plan.lunge >= 90 && plan.lunge <= 130, `lunge ${plan.lunge}`);
        assert.ok(plan.stop >= 60 && plan.stop <= 90, `stop ${plan.stop}`);
        assert.equal(plan.impact, plan.windup + plan.lunge);
        if (counter) {
            // 反撃は同じ流れで短く: 当たりは止めの後、止めは攻撃より短い
            assert.ok(plan.counterImpact > plan.impact + plan.stop);
            assert.ok(plan.counterStop > 0 && plan.counterStop < plan.stop);
            assert.equal(plan.settle, plan.counterImpact + plan.counterStop);
        } else {
            assert.equal(plan.counterImpact, undefined);
            assert.equal(plan.settle, plan.impact + plan.stop);
        }
        assert.ok(plan.total > plan.settle);
        // 進行を止めない: 1 回の攻撃の演出は上限の中に収まる
        assert.ok(plan.total <= ATTACK_FX_LIMIT_MS, `total ${plan.total}`);
    }
}
// 強い攻撃ほど止めが長い
assert.ok(planAttack(hitTier(1), false).stop < planAttack(hitTier(4), false).stop);
assert.ok(planAttack(hitTier(4), false).stop < planAttack(hitTier(8), false).stop);
assert.deepEqual([0, 2, 3, 5, 6, 20].map(hitTier), [1, 1, 2, 2, 3, 3]);
// 画面の揺れはダメージ量で 3 段階（既存）
assert.deepEqual([1, 2, 3, 5, 6, 20].map(shakeTier), [1, 1, 2, 2, 3, 3]);

// --- ダメージ数字の 5 段階（v2/battle-ux §2-7） ---
assert.deepEqual([1, 2, 3, 4, 5, 7, 8, 11, 12, 20].map(damageTier), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
assert.deepEqual(DAMAGE_TIERS.map(t => t.px), [50, 62, 78, 98, 122]);
assert.deepEqual(DAMAGE_TIERS.map(t => t.ring), [false, false, false, true, true]);
assert.deepEqual(DAMAGE_TIERS.map(t => t.whiteout), [false, false, false, false, true]);
assert.deepEqual([0, 1, 2, 3, 4, 5, 8, 12].map(v => damageShakeTier(v, false)), [0, 0, 0, 2, 2, 3, 4, 5]);
assert.deepEqual([0, 1, 2, 3, 5, 8, 11, 12].map(v => damageShakeTier(v, true)), [0, 2, 2, 3, 4, 5, 5, 5]);
assert.deepEqual([1, 3, 5, 8, 12].map(v => damageFontPx(v, 1.25)), [50, 62, 78, 98, 122]);
assert.deepEqual([1, 3, 5, 8, 12].map(v => damageFontPx(v, 1.5)), [60, 74, 94, 118, 146]);
assert.equal(damageFontPx(1, 0.5417), 24, 'モバイル横でも1段は24pxを下回らない');
assert.equal(damageFontPx(3, 1.25, 'heal'), 62, '回復は2段サイズ基準');
assert.equal(damageFontPx(0, 1.25, 'zero'), 62, '無効化0は2段サイズ基準');

// --- 破壊の破片 ---
for (const seed of [1, 2, 3, 99]) {
    const shards = shardPolygons(8, seed);
    assert.equal(shards.length, 8);
    for (const shard of shards) {
        assert.ok(shard.points.length >= 3);
        for (const [x, y] of shard.points) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, `${x},${y}`);
        assert.ok(Number.isFinite(shard.cx) && Number.isFinite(shard.cy));
    }
    // 破片を合わせるとカード全体を覆う（面積の合計が 100×100）
    const area = shards.reduce((sum, shard) => sum + Math.abs(shard.points.reduce((acc, [x, y], i) => {
        const [nx, ny] = shard.points[(i + 1) % shard.points.length];
        return acc + (x * ny - nx * y);
    }, 0)) / 2, 0);
    assert.ok(Math.abs(area - 10000) < 1, `area ${area}`);
    // 同じ種なら同じ割れ方（描き直しで形が変わらない）
    assert.deepEqual(shardPolygons(8, seed), shards);
}

console.log('battle fx: PASS');
