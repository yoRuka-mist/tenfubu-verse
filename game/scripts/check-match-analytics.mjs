// デッキタイプ別の使用率・勝率・先攻/後攻勝率・対面別勝率マトリクスの集計テスト
import assert from 'node:assert/strict';
import {
    ANALYTICS_CLASSES,
    computeDeckAnalytics,
} from '../src/core/matchAnalytics.ts';

const rec = (id, mode, p1Cls, p1Id, p1First, p2Cls, p2Id, winnerSide, extra = {}) => ({
    matchId: id,
    timestamp: 1000,
    gameMode: mode,
    player1: { playerId: p1Id, playerName: p1Id, playerClass: p1Cls, ratingBefore: 0, ratingAfter: 0, isFirst: p1First },
    player2: { playerId: p2Id, playerName: p2Id, playerClass: p2Cls, ratingBefore: 0, ratingAfter: 0, isFirst: !p1First },
    winnerId: winnerSide === 'player1' ? p1Id : p2Id,
    winnerSide,
    ...extra,
});

const records = [
    // SENKA vs AJA (SENKA先攻勝ち)
    rec('m1', 'RANKED_MATCH', 'SENKA', 'u1', true, 'AJA', 'u2', 'player1'),
    // SENKA vs AJA (SENKA後攻負け)
    rec('m2', 'RANKED_MATCH', 'SENKA', 'u1', false, 'AJA', 'u2', 'player2'),
    // AJA vs SENKA (AJA先攻勝ち => SENKA後攻負け)
    rec('m3', 'RANKED_MATCH', 'AJA', 'u2', true, 'SENKA', 'u3', 'player1'),
    // SENKA ミラー (先攻勝ち)
    rec('m4', 'CASUAL_MATCH', 'SENKA', 'u1', true, 'SENKA', 'u2', 'player1'),
    // YORUKA vs GENEI (YORUKA後攻勝ち)
    rec('m5', 'CASUAL_MATCH', 'YORUKA', 'u3', false, 'GENEI', 'u1', 'player1'),
    // 不正データ（除外されるべき）
    null,
    { matchId: 'bad1', gameMode: 'CPU' },
    rec('bad2', 'RANKED_MATCH', 'UNKNOWN', 'u1', true, 'AJA', 'u2', 'player1'),
    { ...rec('bad3', 'RANKED_MATCH', 'SENKA', 'u1', true, 'AJA', 'u2', 'player1'), winnerSide: 'draw' },
];

// 1. 全体集計（ALL）
const all = computeDeckAnalytics(records, { mode: 'ALL' });
assert.deepEqual([...ANALYTICS_CLASSES], ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI']);
assert.equal(all.totalMatches, 5, 'invalid records excluded');

// SENKA: m1(win,1st,vs AJA), m2(loss,2nd,vs AJA), m3(loss,2nd,vs AJA), m4(mirror: 1 win 1st + 1 loss 2nd)
const senka = all.byClass.SENKA;
assert.equal(senka.picks, 5);
assert.equal(senka.pickRate, 50, '5 / 10 class appearances = 50%');
assert.equal(senka.nonMirrorGames, 3);
assert.equal(senka.nonMirrorWins, 1);
assert.equal(senka.nonMirrorLosses, 2);
assert.equal(Math.round(senka.nonMirrorWinRate * 10) / 10, 33.3);
assert.equal(senka.firstGames, 2);
assert.equal(senka.firstWins, 2);
assert.equal(senka.secondGames, 3);
assert.equal(senka.secondWins, 0);

// 対面マトリクス: SENKA vs AJA = 1勝2敗、AJA vs SENKA = 2勝1敗
assert.equal(all.matchups.SENKA.AJA.wins, 1);
assert.equal(all.matchups.SENKA.AJA.losses, 2);
assert.equal(all.matchups.SENKA.AJA.games, 3);
assert.equal(all.matchups.AJA.SENKA.wins, 2);
assert.equal(all.matchups.AJA.SENKA.losses, 1);
assert.equal(all.matchups.AJA.SENKA.games, 3);

// ミラー全体: SENKA vs SENKA = 1戦、50%、先攻勝率100%
const mirror = all.matchups.SENKA.SENKA;
assert.equal(mirror.isMirror, true);
assert.equal(mirror.games, 1);
assert.equal(mirror.winRate, 50);
assert.equal(mirror.firstGames, 1);
assert.equal(mirror.firstWins, 1);

// 得意・苦手対面（データありの非ミラー対面から抽出）
assert.equal(all.byClass.AJA.bestMatchup?.opponent, 'SENKA');
assert.equal(all.byClass.SENKA.worstMatchup?.opponent, 'AJA');
assert.equal(all.byClass.TSUBUMARU.picks, 0);
assert.equal(all.byClass.TSUBUMARU.nonMirrorWinRate, null);

// 2. モード絞り込み（RANKED_MATCH）
const ranked = computeDeckAnalytics(records, { mode: 'RANKED_MATCH' });
assert.equal(ranked.totalMatches, 3);
assert.equal(ranked.byClass.YORUKA.picks, 0);

// 3. 自分戦績絞り込み（playerId = 'u1'）
const mine = computeDeckAnalytics(records, { mode: 'ALL', playerId: 'u1' });
// u1: m1(SENKA win vs AJA), m2(SENKA loss vs AJA), m4(SENKA win vs SENKA), m5(GENEI loss vs YORUKA)
assert.equal(mine.totalMatches, 4);
assert.equal(mine.byClass.SENKA.wins, 2);
assert.equal(mine.byClass.SENKA.losses, 1);
assert.equal(mine.matchups.SENKA.SENKA.wins, 1, 'personal mirror shows actual win');
assert.equal(mine.matchups.SENKA.SENKA.losses, 0);
assert.equal(mine.matchups.SENKA.SENKA.winRate, 100);
assert.equal(mine.byClass.GENEI.losses, 1);

console.log('check-match-analytics PASS');
