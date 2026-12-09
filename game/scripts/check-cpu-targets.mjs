// CPU の対象選び（pickCpuTargets）が、全部のカードのファンファーレ・進化・超進化でエンジンの検証を通る事を確かめる。
// 場の形を変えて回す: 相手に普通・隠密・オーラ＋味方あり / 相手が空で味方あり / 相手だけ / 隠密・オーラだけで味方なし
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export * from './src/core/engine.ts'; export * from './src/core/multiTarget.ts'; export * from './src/core/cardsTest.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame, MOCK_CARDS, TEST_MULTI_CARDS, pickCpuTargets, selectEffectsOf } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const quiet = console.log, warn = console.warn;
const rejections = [];
console.log = () => {};
console.warn = (...args) => { if (String(args[0]).includes('rejected')) rejections.push(String(args[0])); };
let checked = 0;
try {
    const unit = (defId, instanceId, passives = []) => {
        const def = getCardDefinition(defId);
        return { ...def, instanceId, currentAttack: def.attack, currentHealth: 9, maxHealth: 9, canAttack: true, attacksMade: 0,
            turnPlayed: -1, hasEvolved: false, hasBarrier: false, passiveAbilities: passives };
    };
    const boards = {
        '相手に普通・隠密・オーラ＋味方': [[unit('c_mono', 'e1'), unit('c_mono', 'e2', ['STEALTH']), unit('c_mono', 'e3', ['AURA'])], [unit('c_mono', 'a1'), unit('c_dog', 'a2')]],
        '相手が空で味方あり': [[], [unit('c_mono', 'a1'), unit('c_dog', 'a2')]],
        '相手だけ': [[unit('c_mono', 'e1')], []],
        '隠密・オーラだけで味方なし': [[unit('c_mono', 'e2', ['STEALTH']), unit('c_mono', 'e3', ['AURA'])], []],
    };
    const setup = (theirs, mine, hand = []) => {
        const s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 9, true));
        s.turnCount = 8; s.activePlayerId = 'p2'; s.firstPlayerId = 'p1'; s.pendingEffects = [];
        // CPU は p2。相手（人）は p1
        Object.assign(s.players.p2, { hand, pp: 10, maxPp: 10, board: structuredClone(mine), sep: 2, evolutionsUsed: 0, canEvolveThisTurn: true, comboCount: 0 });
        s.players.p1.board = structuredClone(theirs);
        return s;
    };
    const cards = [...MOCK_CARDS, ...TEST_MULTI_CARDS];
    for (const def of cards) {
        for (const kind of ['PLAY', 'EVOLVE', 'SUPER_EVOLVE']) {
            if (kind !== 'PLAY' && def.type !== 'FOLLOWER') continue;
            if (!selectEffectsOf(def, kind).length) continue;
            for (const [label, [theirs, mine]] of Object.entries(boards)) {
                for (const best of [true, false]) {
                    rejections.length = 0;
                    let s;
                    if (kind === 'PLAY') {
                        const card = { ...def, defId: def.id, id: 'p2_c99', instanceId: 'cpu_h' };
                        s = setup(theirs, mine, [card]);
                        const picked = pickCpuTargets(s, 'p2', card, kind, { best });
                        s = gameReducer(s, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: 'cpu_h', ...picked } });
                        assert.deepEqual(rejections, [], `${def.id} を出す（${label}）: ${JSON.stringify(picked)}`);
                        assert.equal(s.players.p2.hand.length, 0, `${def.id} を出せた（${label}）`);
                    } else {
                        const self = { ...unit(def.id, 'cpu_self'), passiveAbilities: [...(def.passiveAbilities ?? [])] };
                        s = setup(theirs, [self, ...mine]);
                        const picked = pickCpuTargets(s, 'p2', self, kind, { best });
                        s = gameReducer(s, { type: 'EVOLVE', playerId: 'p2', payload: { followerIndex: 0, useSep: kind === 'SUPER_EVOLVE', ...picked } });
                        assert.deepEqual(rejections, [], `${def.id} の${kind}（${label}）: ${JSON.stringify(picked)}`);
                        assert.equal(s.players.p2.board.find(c => c?.instanceId === 'cpu_self')?.hasEvolved, true, `${def.id} の${kind}が通った（${label}）`);
                    }
                    checked++;
                }
            }
        }
    }
    assert.ok(checked > 50, `回した数 ${checked}`);
    // しゑこ（他の味方を選ぶ進化）は味方から選ぶ。相手が空でも対象なしにならない
    const shieko = { ...unit('c_shieko', 'cpu_self') };
    if (selectEffectsOf(shieko, 'EVOLVE').some(e => e.targetType === 'SELECT_OTHER_ALLY_FOLLOWER')) {
        const s = setup([], [shieko, unit('c_mono', 'a1')]);
        assert.deepEqual(pickCpuTargets(s, 'p2', shieko, 'EVOLVE').targetIds, ['a1']);
    }
} finally {
    console.log = quiet; console.warn = warn;
}
console.log(`check-cpu-targets PASS (${checked} cases)`);
