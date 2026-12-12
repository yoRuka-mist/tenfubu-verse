import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BGM_CATALOG, battleBgmPool, isBgmAllowed, pickBgm, titleBgm } from '../src/audio/bgmCatalog.ts';

const classes = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
const bgmDir = fileURLToPath(new URL('../public/bgm/', import.meta.url));

// 一覧の曲は全部ファイルがあり、重複しない
assert.equal(new Set(BGM_CATALOG.map(t => t.file)).size, BGM_CATALOG.length);
for (const t of BGM_CATALOG) assert.ok(existsSync(bgmDir + t.file), `missing: ${t.file}`);

// 全クラスに配信モードの有無どちらでも 1 曲以上
for (const c of classes) {
    for (const streaming of [false, true]) {
        const pool = battleBgmPool(c, streaming);
        assert.ok(pool.length >= 1, `${c} streaming=${streaming}: empty pool`);
        assert.ok(pool.every(t => t.use === 'BATTLE'));
        if (streaming) assert.ok(pool.every(t => !t.contentId), `${c}: contentId in streaming pool`);
    }
}
// 今までの組が残っている
assert.ok(battleBgmPool('AJA', false).some(t => t.file === 'Green Misty Mountains.mp3'));
assert.ok(!battleBgmPool('AJA', false).some(t => t.file === 'ouka.mp3'));
assert.ok(battleBgmPool('SENKA', false).some(t => t.file === 'ouka.mp3'));

// 配信モードでは何度選んでも contentId ありが出ない
for (const c of classes) {
    let last = null;
    for (let i = 0; i < 200; i++) {
        const t = pickBgm(battleBgmPool(c, true), last, Math.random());
        assert.ok(t && !t.contentId);
        assert.ok(isBgmAllowed(t, true));
        last = t.file;
    }
}

// 組が空なら null
assert.equal(pickBgm([], null, 0.5), null);
assert.equal(pickBgm(battleBgmPool('SENKA', true, BGM_CATALOG.filter(t => t.contentId)), null, 0.5), null);
assert.equal(titleBgm(true, BGM_CATALOG.filter(t => t.contentId)), null);

// 同じ曲を続けて流さない（絞り込んだ後の組に対して効く）。1 曲だけなら同じ曲でよい
const pool = battleBgmPool('SENKA', true);
for (const last of pool) {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) assert.notEqual(pickBgm(pool, last.file, r).file, last.file);
}
assert.equal(pickBgm(pool.slice(0, 1), pool[0].file, 0.3).file, pool[0].file);
// 前回の曲が絞り込みで消えていても選べる
assert.ok(pickBgm(pool, 'ouka.mp3', 0.999999));

// タイトル曲は配信モードでも流れる（Content ID の曲は元の曲に替わる）
assert.equal(titleBgm(false)?.file, 'tsuki_ni_mae_remix.mp3');
assert.equal(titleBgm(true)?.file, 'tenfubu.mp3');

for (const c of classes) {
    console.log(`${c}: normal ${battleBgmPool(c, false).length} / streaming ${battleBgmPool(c, true).length}`);
}
console.log('check-bgm-catalog PASS');
