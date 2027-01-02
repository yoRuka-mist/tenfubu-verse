// ホームに出す、ランダムマッチの待機人数の数え方
import assert from 'node:assert/strict';
import { WAITING_ENTRY_MAX_AGE_MS, countWaiting } from '../src/core/liveCounts.ts';

const now = 1_800_000_000_000;
const at = age => ({ peerId: 'p', timestamp: now - age });
assert.deepEqual(countWaiting(null, now), { casual: 0, ranked: 0 });
assert.deepEqual(countWaiting({ casual: { a: at(0), b: at(60_000) }, ranked: { c: at(1000) } }, now), { casual: 2, ranked: 1 });
// 切断で消え残った古い登録・壊れた登録は数えない
assert.deepEqual(countWaiting({ casual: { a: at(WAITING_ENTRY_MAX_AGE_MS), b: at(WAITING_ENTRY_MAX_AGE_MS - 1), c: null, d: { peerId: 'x' } } }, now), { casual: 1, ranked: 0 });
// 相手の時計が少し進んでいても数える
assert.deepEqual(countWaiting({ ranked: { a: at(-30_000) } }, now), { casual: 0, ranked: 1 });
console.log('OK');
