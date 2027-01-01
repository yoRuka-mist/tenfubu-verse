// カードのセリフ: 表の音がそろっているか、yoRuka の「何度でも蘇る」と「もう無理」の言い分けが、エンジンの結果と合うか。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { CARD_VOICES, CARD_VOICE_FILES, cardLinesOf, cardVoiceSequence, necromanceSummon, willRevive } from '../src/audio/cardVoice.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const bundle = await build({
    stdin: { contents: "export * from './src/core/engine.ts';", resolveDir: root },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { gameReducer, getCardDefinition, initializeGame } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

for (const name of CARD_VOICE_FILES) assert.ok(existsSync(`${root}public/se/${name}.mp3`), `音が無い: ${name}`);
for (const [id, lines] of Object.entries(CARD_VOICES)) {
    const card = getCardDefinition(id);
    assert.ok(card, `カードが無い: ${id}`);
    const has = trigger => card.triggers?.some(t => t.trigger === trigger);
    // 進化のセリフは効果に紐づく。超進化は「進化時」の効果も発動する
    if (lines.evolve) assert.ok(has('EVOLVE'), `${card.name}: 進化の効果が無い`);
    if (lines.superEvolve) assert.ok(has('EVOLVE') || has('SUPER_EVOLVE'), `${card.name}: 超進化の効果が無い`);
}

// カード一覧で順番に聞くセリフ: そのカードの声が全部、1 回ずつ。同じ声を使い回す場面は重ねない
for (const [id, lines] of Object.entries(CARD_VOICES)) {
    const order = cardVoiceSequence({ id });
    assert.deepEqual([...order].sort(), [...new Set(Object.values(lines))].sort(), `${id}: 聞けない声・重なる声がある`);
    assert.equal(order[0], lines.play, `${id}: 出した時のセリフから始まる`);
}
assert.deepEqual(cardVoiceSequence({ id: 'c_y' }), ['voice/card_y_play', 'voice/card_y_evolve', 'voice/card_y_destroy']);
assert.deepEqual(cardVoiceSequence({ id: 'c_mono' }), []);

const log = console.log; console.log = () => {};
// デッキから引いたカードは id が p1_c0 のように変わる。それでもセリフを引けるか（Ver 2.28 の作成中に、ここで全部無言になっていた）
const dealt = Object.values(initializeGame('A', 'YORUKA', 'B', 'YORUKA', 1234, true).players).flatMap(p => [...p.hand, ...p.deck]);
for (const id of ['c_yoruka', 'c_y', 'c_haruka', 'c_yuka', 'c_setsuna']) {
    const cards = dealt.filter(c => c.name === getCardDefinition(id).name);
    assert.ok(cards.length > 0 && cards.every(c => c.id !== id), `${id}: デッキのカードで試せていない`);
    for (const card of cards) assert.equal(cardLinesOf(card), CARD_VOICES[id], `${card.name}（${card.id}）のセリフが引けない`);
}
let cases = 0, revives = 0;
try {
    const boardCard = (id, instanceId) => {
        const def = structuredClone(getCardDefinition(id));
        return { ...def, instanceId, currentAttack: def.attack, currentHealth: 1, maxHealth: def.health, canAttack: false, turnPlayed: 0 };
    };
    // p1 が全体に 1 ダメージを出し、p2 の場が同時に倒れる
    for (const ids of [['c_yoruka'], ['c_setsuna', 'c_yoruka'], ['c_yoruka', 'c_setsuna'], ['c_yoruka', 'c_yoruka']]) {
        for (let grave = 0; grave <= 16; grave++) {
            let s = structuredClone(initializeGame('A', 'AJA', 'B', 'YORUKA', 1234, true));
            Object.assign(s, { phase: 'INIT', turnCount: 3, activePlayerId: 'p1', coinTossPhase: 'DONE' });
            s.players.p2.board = ids.map((id, i) => boardCard(id, `v${i}`));
            s.players.p2.graveyard = Array.from({ length: grave }, (_, i) => boardCard('c_setsuna', `g${i}`));
            const dead = s.players.p2.board.filter(c => c.id === 'c_yoruka');
            s.pendingEffects = [{ sourceCard: boardCard('c_y', 'src'), sourcePlayerId: 'p1', effect: { type: 'AOE_DAMAGE', value: 2, targetType: 'ALL_FOLLOWERS' } }];
            const step = () => { s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} }); };
            step();
            assert.ok(!s.players.p2.board.some(Boolean), '全部倒れている');
            const guess = dead.map(card => willRevive(s, 'p2', card, 7));
            if (ids.length === 1) assert.equal(willRevive({ ...s, pendingEffects: [] }, 'p2', dead[0], 7, true), guess[0], '観戦でも同じ');
            while (s.pendingEffects.length) step();
            const back = s.players.p2.board.filter(c => c?.id === 'c_yoruka').length;
            const spoken = s.logs.filter((_, i) => necromanceSummon(s.logs, i) === 'yoRuka').length;
            assert.equal(guess.filter(Boolean).length, back, `${ids} 墓地 ${grave}: 見込み`);
            assert.equal(spoken, back, `${ids} 墓地 ${grave}: 復活のセリフ`);
            if (dead.length === 1) assert.equal(willRevive(s, 'p2', dead[0], 7), back === 1, `${ids} 墓地 ${grave}: 解決の後`);
            cases++; revives += back;
        }
    }
} finally { console.log = log; }
assert.ok(revives > 0 && revives < cases * 2);
console.log(`check-card-voice: OK（${cases} 通り・復活 ${revives} 回）`);
