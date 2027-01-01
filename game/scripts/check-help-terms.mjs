// 対戦中のヘルプに、カードの説明文に出てくる言葉の抜けが無いかの確かめ。
// 説明文から [能力]・「〇〇：」の発動の時機・「〇〇 N：」の条件・（常在効果）などを機械で拾い、全部ヘルプの見出しにあるかを見る。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const bundle = await build({
    stdin: { contents: "export { MOCK_CARDS } from './src/core/engine.ts'; export { HELP_TABS } from './src/core/helpTerms.ts';", resolveDir: root },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { MOCK_CARDS, HELP_TABS } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const words = HELP_TABS.flatMap(tab => tab.terms.map(term => term.word));
assert.equal(new Set(words).size, words.length, '見出しの重なり');

const found = new Map(); // 言葉 → それが出てくるカード
const add = (word, card) => found.set(word, [...(found.get(word) ?? []), card.name]);
// 決まった形で拾えない言葉（説明文の書き方 → ヘルプの見出し）
const PHRASES = [
    [/1度だけ体力1で耐える/, '1度だけ体力1で耐える'], [/受けるダメージは最大で3|3以上のダメージはすべて3/, '受けるダメージは最大で3'],
    [/手札に戻す/, '手札に戻す'], [/変化させる/, '変化'], [/1つ(を|選ん)/, '1つを選ぶ'], [/効果を受けず/, '効果を受けない'],
    [/そのダメージは0になる/, '次のダメージは0'], [/ターン終了時/, 'ターン終了時'], [/ターン開始時/, 'ターン開始時'],
];
for (const card of MOCK_CARDS) {
    const text = card.description ?? '';
    for (const [, word] of text.matchAll(/\[([^\]]+)\]/g)) add(word, card);
    for (const [, word] of text.matchAll(/([ァ-ヶー一-龠]+) ?[0-9X]+ ?[:：]/g)) add(word, card);
    for (const line of text.split('\n')) {
        const head = line.match(/^([^。、「」①② 0-9]+)：/);
        if (head) add(head[1], card);
    }
    for (const [, word] of text.matchAll(/（([^）、]+効果)）/g)) add(word, card);
    for (const [pattern, word] of PHRASES) if (pattern.test(text)) add(word, card);
}
assert.ok(found.size >= 24, `拾えた言葉が少なすぎる（${found.size}）`);
const missing = [...found].filter(([word]) => !words.includes(word));
assert.deepEqual(missing.map(([word, cards]) => `${word}（${cards.slice(0, 3).join('・')}）`), [], 'ヘルプに書いていない言葉');

// ヘルプの文の中の [能力] も、見出しにある物だけ
for (const term of HELP_TABS.flatMap(tab => tab.terms)) {
    for (const [, word] of term.text.matchAll(/\[([^\]]+)\]/g)) assert.ok(words.includes(word), `${term.word} の文の [${word}]`);
}
console.log(`check-help-terms PASS（カードから ${found.size} 語）: ${[...found.keys()].join('・')}`);
