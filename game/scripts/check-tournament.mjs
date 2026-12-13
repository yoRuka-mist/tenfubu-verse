// トーナメントの表・試合の順番・勝ち上がり・不戦勝・優勝・ID・受け取ったメッセージの検証
import assert from 'node:assert/strict';
import {
    createBracket, nextMatch, recordWinner, withdraw, championOf, matchRound, roundCount, parentOf,
    judgeReport, createTournamentIds, parseTournamentId, parseHubMessage, parseClientMessage,
    TOURNAMENT_NAME_MAX
} from '../src/network/tournament.ts';

const entrants = n => Array.from({ length: n }, (_, i) => ({ id: `e${i + 1}`, name: `選手${i + 1}`, class: ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'][i % 5] }));
// 決まった並びにする乱数（毎回 0 → 並べ替えない…ではなく、Fisher-Yates で j = 0 を選び続ける）
const fixedRandom = () => 0;
let seed = 1;
const seeded = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// --- 表の作成 ---
for (const size of [4, 8]) {
    const b = createBracket(entrants(size), seeded);
    assert.equal(b.size, size);
    assert.equal(b.matches.length, size - 1);
    assert.equal(roundCount(size), size === 4 ? 2 : 3);
    // 1 回戦は全員がちょうど 1 回ずつ入る
    const firstRound = b.matches.slice(0, size / 2).flatMap(m => [m.a, m.b]);
    assert.deepEqual([...firstRound].sort(), entrants(size).map(e => e.id).sort());
    // 2 回戦から先はまだ空
    for (const m of b.matches.slice(size / 2)) assert.deepEqual([m.a, m.b, m.winner], [null, null, null]);
}
assert.throws(() => createBracket(entrants(5)));
assert.throws(() => createBracket(entrants(2)));
assert.throws(() => createBracket([...entrants(3), entrants(1)[0]]), '同じ人が 2 回');

// ランダムな組み合わせ（何度か作ると並びが変わる）
const orders = new Set();
for (let i = 0; i < 30; i++) orders.add(createBracket(entrants(8), seeded).matches.slice(0, 4).map(m => `${m.a}-${m.b}`).join(','));
assert.ok(orders.size > 5, `組み合わせがばらつかない: ${orders.size}`);

// 回戦と親
assert.deepEqual([0, 1, 2].map(i => matchRound(4, i)), [1, 1, 2]);
assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(i => matchRound(8, i)), [1, 1, 1, 1, 2, 2, 3]);
assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(i => parentOf(8, i)), [4, 4, 5, 5, 6, 6, undefined]);
assert.deepEqual([0, 1, 2].map(i => parentOf(4, i)), [2, 2, undefined]);

// --- 試合の順番・勝ち上がり・優勝（8 人。左の選手が勝ち続ける） ---
{
    let b = createBracket(entrants(8), fixedRandom);
    const played = [];
    for (let guard = 0; guard < 10; guard++) {
        const m = nextMatch(b);
        if (m === undefined) break;
        played.push(m);
        b = recordWinner(b, m, b.matches[m].a);
    }
    assert.deepEqual(played, [0, 1, 2, 3, 4, 5, 6], '左から・1 回戦から');
    const champion = championOf(b);
    assert.equal(champion, b.matches[6].a);
    assert.equal(b.matches[6].winner, champion);
    // 勝った人が親の正しい側へ
    assert.equal(b.matches[4].a, b.matches[0].winner);
    assert.equal(b.matches[4].b, b.matches[1].winner);
    assert.equal(b.matches[5].b, b.matches[3].winner);
}

// 不正な勝者・決着済み・範囲外は変えない
{
    const b = createBracket(entrants(4), fixedRandom);
    assert.equal(recordWinner(b, 0, 'nobody'), b);
    assert.equal(recordWinner(b, 2, b.matches[0].a), b, 'まだ選手のいない試合');
    assert.equal(recordWinner(b, 9, b.matches[0].a), b);
    const done = recordWinner(b, 0, b.matches[0].b);
    assert.notEqual(done, b);
    assert.equal(b.matches[0].winner, null, '元の表は変えない');
    assert.equal(recordWinner(done, 0, done.matches[0].a), done, '決着済み');
}

// --- 不戦勝 ---
{
    // 試合の前に抜けた人（1 回戦の 2 試合目の左）
    let b = createBracket(entrants(4), fixedRandom);
    const quitter = b.matches[1].a;
    const rival = b.matches[1].b;
    b = withdraw(b, quitter);
    assert.equal(b.matches[1].winner, rival);
    assert.equal(b.matches[1].walkover, true);
    assert.equal(b.matches[2].b, rival);
    assert.equal(nextMatch(b), 0, '1 試合目はまだ');
    b = recordWinner(b, 0, b.matches[0].a);
    assert.equal(nextMatch(b), 2);
    // 試合中に切れた人（決勝の左）
    const finalLeft = b.matches[2].a;
    b = withdraw(b, finalLeft);
    assert.equal(championOf(b), rival);
    assert.equal(b.matches[2].walkover, true);
    assert.equal(nextMatch(b), undefined);
    // 抜けた人をもう一度抜いても変わらない
    assert.equal(withdraw(b, finalLeft), b);
}
{
    // 2 回戦の相手が決まる前に抜けた → 相手が決まった時に不戦勝
    let b = createBracket(entrants(8), fixedRandom);
    const early = b.matches[0].a;
    b = recordWinner(b, 0, early);
    b = withdraw(b, early);
    assert.equal(b.matches[4].winner, null, '相手がまだいない');
    b = recordWinner(b, 1, b.matches[1].b);
    assert.equal(b.matches[4].winner, b.matches[1].b);
    assert.equal(b.matches[4].walkover, true);
    assert.equal(b.matches[6].a, b.matches[1].b);
    assert.equal(nextMatch(b), 2);
}
{
    // 同じ試合の 2 人とも抜けた → 先に抜けた人の相手が上がり、次の相手の不戦勝に
    let b = createBracket(entrants(4), fixedRandom);
    const [x, y] = [b.matches[0].a, b.matches[0].b];
    b = withdraw(withdraw(b, x), y);
    assert.equal(b.matches[0].winner, y);
    b = recordWinner(b, 1, b.matches[1].a);
    assert.equal(championOf(b), b.matches[1].a);
    // 抜けた人どうしが当たった → 左を上げる（試合は止めない）
    let c = createBracket(entrants(4), fixedRandom);
    c = recordWinner(recordWinner(c, 0, c.matches[0].a), 1, c.matches[1].a);
    c = withdraw(withdraw(c, c.matches[2].a), c.matches[2].b);
    assert.equal(championOf(c), c.matches[2].b, '先に抜けた左の相手（右）の不戦勝');
}
assert.equal(withdraw(createBracket(entrants(4), fixedRandom), 'nobody').withdrawn.length, 0);

// --- 決着の報告（左＝部屋のホストの報告を正にする） ---
{
    const m = { a: 'e1', b: 'e2', winner: null, walkover: false };
    assert.equal(judgeReport(m, 'e1', 'e1', true), 'accept');
    assert.equal(judgeReport(m, 'e1', 'e2', true), 'accept');
    assert.equal(judgeReport(m, 'e2', 'e1', true), 'accept', '右が自分の負けを報告');
    assert.equal(judgeReport(m, 'e2', 'e2', true), 'wait', '右の勝ちの報告は左を待つ');
    assert.equal(judgeReport(m, 'e2', 'e2', false), 'accept', '左が切れていれば右の報告');
    assert.equal(judgeReport(m, 'e3', 'e1', true), 'reject');
    assert.equal(judgeReport(m, 'e1', 'e3', true), 'reject');
    assert.equal(judgeReport({ ...m, winner: 'e1' }, 'e1', 'e1', true), 'reject', '決着済み');
}

// --- ID（ルームマッチの対戦用・観戦用と混ざらない） ---
{
    const peer = 'a'.repeat(24);
    const ids = createTournamentIds(peer, '0f0f0f');
    assert.match(ids.entry, /^T-/);
    assert.match(ids.watch, /^TW-/);
    assert.deepEqual(parseTournamentId(ids.entry), { kind: 'entry', peerId: peer, code: '0f0f0f' });
    assert.deepEqual(parseTournamentId(` ${ids.watch.toUpperCase().replace('TW-', 'tw-')} `), { kind: 'watch', peerId: peer });
    assert.equal(parseTournamentId(`${peer}-0f0f0f`), undefined, 'ルームマッチの対戦用 ID');
    assert.equal(parseTournamentId(peer), undefined, 'ルームマッチの観戦用 ID');
    assert.equal(parseTournamentId('T-xyz'), undefined);
}

// --- 受け取ったメッセージの検証 ---
{
    // 参加者 → 主催
    assert.deepEqual(parseClientMessage({ type: 'T_HELLO', name: ' あい ', class: 'AJA' }), { type: 'T_HELLO', name: 'あい', class: 'AJA' });
    assert.equal(parseClientMessage({ type: 'T_HELLO', name: 'x'.repeat(TOURNAMENT_NAME_MAX + 1), class: 'AJA' })?.name.length, TOURNAMENT_NAME_MAX, '長い名前は切る');
    assert.equal(parseClientMessage({ type: 'T_HELLO', name: '', class: 'AJA' })?.name, 'プレイヤー', '空の名前');
    assert.equal(parseClientMessage({ type: 'T_HELLO', name: 'a', class: 'HACKER' }), undefined, 'クラスの許可リスト');
    assert.equal(parseClientMessage({ type: 'T_HELLO', name: 5, class: 'AJA' }), undefined);
    const invite = `${'b'.repeat(24)}-123abc`;
    assert.deepEqual(parseClientMessage({ type: 'T_MATCH_READY', match: 2, invite, spectateId: 'b'.repeat(24) }),
        { type: 'T_MATCH_READY', match: 2, invite, spectateId: 'b'.repeat(24) });
    assert.equal(parseClientMessage({ type: 'T_MATCH_READY', match: 2, invite: 'bad', spectateId: 'b'.repeat(24) }), undefined);
    assert.equal(parseClientMessage({ type: 'T_MATCH_READY', match: 7, invite, spectateId: 'b'.repeat(24) }), undefined, '試合番号の範囲（8 人で 0〜6）');
    assert.equal(parseClientMessage({ type: 'T_MATCH_RESULT', match: -1, winner: 'e1' }), undefined);
    assert.equal(parseClientMessage({ type: 'T_MATCH_RESULT', match: 1.5, winner: 'e1' }), undefined);
    assert.deepEqual(parseClientMessage({ type: 'T_MATCH_RESULT', match: 1, winner: 'e1' }), { type: 'T_MATCH_RESULT', match: 1, winner: 'e1' });
    assert.equal(parseClientMessage({ type: 'T_MATCH_RESULT', match: 1, winner: '<script>' }), undefined);
    assert.equal(parseClientMessage(null), undefined);
    assert.equal(parseClientMessage({ type: 'T_LOBBY' }), undefined, '主催の送る種類は受けない');

    // 主催 → 参加者
    const lobby = { type: 'T_LOBBY', size: 4, showHands: true, entrants: entrants(3) };
    assert.deepEqual(parseHubMessage(lobby), lobby);
    assert.equal(parseHubMessage({ ...lobby, size: 6 }), undefined, '人数');
    assert.equal(parseHubMessage({ ...lobby, entrants: entrants(5) }), undefined, '定員より多い');
    assert.equal(parseHubMessage({ ...lobby, entrants: [{ id: 'e1', name: 'a', class: 'BAD' }] }), undefined);
    assert.equal(parseHubMessage({ ...lobby, entrants: [{ id: 'e1', name: 'x'.repeat(50), class: 'AJA' }] }), undefined, '名前の長さ');
    assert.equal(parseHubMessage({ ...lobby, entrants: [entrants(1)[0], entrants(1)[0]] }), undefined, '同じ ID');

    const bracket = recordWinner(createBracket(entrants(4), fixedRandom), 0, 'e1');
    assert.deepEqual(parseHubMessage({ type: 'T_BRACKET', bracket }), { type: 'T_BRACKET', bracket });
    const broken = structuredClone(bracket);
    broken.matches[1].winner = 'e9';
    assert.equal(parseHubMessage({ type: 'T_BRACKET', bracket: broken }), undefined, '試合に出ていない勝者');
    const short = structuredClone(bracket);
    short.matches.pop();
    assert.equal(parseHubMessage({ type: 'T_BRACKET', bracket: short }), undefined, '試合の数');
    const ghost = structuredClone(bracket);
    ghost.matches[2].b = 'e9';
    assert.equal(parseHubMessage({ type: 'T_BRACKET', bracket: ghost }), undefined, '表にいない人');

    assert.deepEqual(parseHubMessage({ type: 'T_WELCOME', you: 'e2' }), { type: 'T_WELCOME', you: 'e2' });
    assert.deepEqual(parseHubMessage({ type: 'T_WELCOME', you: null }), { type: 'T_WELCOME', you: null });
    assert.deepEqual(parseHubMessage({ type: 'T_REJECT', reason: 'full' }), { type: 'T_REJECT', reason: 'full' });
    assert.equal(parseHubMessage({ type: 'T_REJECT', reason: 'other' }), undefined);
    assert.deepEqual(parseHubMessage({ type: 'T_MATCH_HOST', match: 0 }), { type: 'T_MATCH_HOST', match: 0 });
    assert.deepEqual(parseHubMessage({ type: 'T_MATCH_JOIN', match: 0, invite }), { type: 'T_MATCH_JOIN', match: 0, invite });
    assert.equal(parseHubMessage({ type: 'T_MATCH_JOIN', match: 0, invite: 'x' }), undefined);
    assert.deepEqual(parseHubMessage({ type: 'T_MATCH_WATCH', match: 3, spectateId: 'c'.repeat(24) }), { type: 'T_MATCH_WATCH', match: 3, spectateId: 'c'.repeat(24) });
    assert.equal(parseHubMessage({ type: 'T_MATCH_WATCH', match: 3, spectateId: 'zz' }), undefined);
    assert.equal(parseHubMessage({ type: 'T_HELLO', name: 'a', class: 'AJA' }), undefined, '参加者の送る種類は受けない');
}

console.log('check-tournament: ok');
