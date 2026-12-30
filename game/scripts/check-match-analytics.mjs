// デッキタイプ別の使用率・勝率・先攻/後攻勝率・対面別勝率マトリクスの集計テスト
import assert from 'node:assert/strict';
import {
    ANALYTICS_CLASSES,
    EARLY_SURRENDER_MAX_TURN,
    buildRoomMatchRecordParams,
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

// 4. 5ターン以下の降参・通信切断（disconnect）は集計除外（ノーカウント）
{
    assert.equal(EARLY_SURRENDER_MAX_TURN, 5);
    const mixed = [
        // 切断: ターン3でもターン9でも常に除外
        rec('dc1', 'RANKED_MATCH', 'SENKA', 'u1', true, 'AJA', 'u2', 'player1', { turnCount: 3, finishReason: 'disconnect' }),
        rec('dc2', 'CASUAL_MATCH', 'YORUKA', 'u3', false, 'GENEI', 'u2', 'player2', { turnCount: 9, finishReason: 'disconnect' }),
        // 早期降参: 1ターン・5ターンは除外
        rec('sr1', 'RANKED_MATCH', 'SENKA', 'u1', true, 'TSUBUMARU', 'u3', 'player2', { turnCount: 1, finishReason: 'surrender' }),
        rec('sr5', 'CASUAL_MATCH', 'AJA', 'u2', false, 'TSUBUMARU', 'u1', 'player1', { turnCount: 5, finishReason: 'surrender' }),
        // 6ターン降参は集計対象
        rec('sr6', 'RANKED_MATCH', 'SENKA', 'u1', true, 'AJA', 'u2', 'player2', { turnCount: 6, finishReason: 'surrender' }),
        // 5ターン以内の通常決着・山札切れは集計対象
        rec('nm4', 'CASUAL_MATCH', 'YORUKA', 'u1', true, 'GENEI', 'u3', 'player1', { turnCount: 4, finishReason: 'normal' }),
        rec('do5', 'RANKED_MATCH', 'TSUBUMARU', 'u2', false, 'GENEI', 'u3', 'player2', { turnCount: 5, finishReason: 'deckout' }),
        // 旧データ（turnCount / finishReason なし）は後方互換で集計対象
        rec('legacy', 'CASUAL_MATCH', 'AJA', 'u1', true, 'SENKA', 'u3', 'player1'),
    ];
    const exAll = computeDeckAnalytics(mixed, { mode: 'ALL' });
    assert.equal(exAll.totalMatches, 4, 'sr6, nm4, do5, legacy only');
    assert.equal(exAll.excludedMatches, 4);
    assert.equal(exAll.excludedDisconnects, 2);
    assert.equal(exAll.excludedEarlySurrenders, 2);
    assert.equal(exAll.byClass.SENKA.picks, 2, 'dc1 & sr1 excluded; sr6 & legacy kept');

    // モード絞り込み時は該当モードの除外数のみ数える
    const exRanked = computeDeckAnalytics(mixed, { mode: 'RANKED_MATCH' });
    assert.equal(exRanked.totalMatches, 2, 'sr6, do5');
    assert.equal(exRanked.excludedMatches, 2, 'dc1, sr1');
    assert.equal(exRanked.excludedDisconnects, 1);
    assert.equal(exRanked.excludedEarlySurrenders, 1);

    // 自分絞り込み時は自分が参加した除外試合のみ数える
    const exMine = computeDeckAnalytics(mixed, { mode: 'ALL', playerId: 'u1' });
    assert.equal(exMine.totalMatches, 3, 'sr6, nm4, legacy');
    assert.equal(exMine.excludedMatches, 3, 'dc1, sr1, sr5');
    assert.equal(exMine.excludedDisconnects, 1);
    assert.equal(exMine.excludedEarlySurrenders, 2);
}

// 5. ROOM_MATCH 集計・ALL合算・既存モードへの非混入・匿名ゲスト・除外ルール
{
    const roomRecords = [
        ...records,
        // ルーム戦: ホスト(u1, SENKA先攻) 勝利 vs ゲスト(u9, GENEI後攻)
        rec('r1', 'ROOM_MATCH', 'SENKA', 'u1', true, 'GENEI', 'u9', 'player1', { turnCount: 7, finishReason: 'normal' }),
        // ルーム戦: 匿名ゲスト('', TSUBUMARU後攻) 勝利 vs ホスト(u1, AJA先攻)
        {
            matchId: 'r2',
            timestamp: 2000,
            gameMode: 'ROOM_MATCH',
            player1: { playerId: 'u1', playerName: 'Host', playerClass: 'AJA', ratingBefore: 0, ratingAfter: 0, isFirst: true },
            player2: { playerId: '', playerName: 'Guest', playerClass: 'TSUBUMARU', ratingBefore: 0, ratingAfter: 0, isFirst: false },
            winnerId: '',
            winnerSide: 'player2',
            turnCount: 8,
            finishReason: 'normal',
        },
        // ルーム戦: 匿名ゲスト敗北 vs ホスト(u2, YORUKA後攻)
        {
            matchId: 'r3',
            timestamp: 2001,
            gameMode: 'ROOM_MATCH',
            player1: { playerId: 'u2', playerName: 'Host2', playerClass: 'YORUKA', ratingBefore: 0, ratingAfter: 0, isFirst: false },
            player2: { playerId: '', playerName: 'Guest2', playerClass: 'SENKA', ratingBefore: 0, ratingAfter: 0, isFirst: true },
            winnerId: 'u2',
            winnerSide: 'player1',
            turnCount: 6,
            finishReason: 'surrender',
        },
        // ルーム戦: 5T降参・切断は除外
        rec('r_sr5', 'ROOM_MATCH', 'SENKA', 'u1', true, 'AJA', 'u9', 'player2', { turnCount: 5, finishReason: 'surrender' }),
        rec('r_dc', 'ROOM_MATCH', 'YORUKA', 'u1', false, 'TSUBUMARU', 'u9', 'player1', { turnCount: 9, finishReason: 'disconnect' }),
    ];

    const onlyRoom = computeDeckAnalytics(roomRecords, { mode: 'ROOM_MATCH' });
    assert.equal(onlyRoom.totalMatches, 3, 'r1, r2, r3 counted');
    assert.equal(onlyRoom.excludedMatches, 2, 'r_sr5, r_dc excluded');
    assert.equal(onlyRoom.excludedEarlySurrenders, 1);
    assert.equal(onlyRoom.excludedDisconnects, 1);
    assert.equal(onlyRoom.byClass.TSUBUMARU.wins, 1, 'anonymous guest win counted overall');
    assert.equal(onlyRoom.byClass.SENKA.wins, 1, 'r1 win');
    assert.equal(onlyRoom.byClass.SENKA.losses, 1, 'r3 loss');
    assert.equal(onlyRoom.byClass.YORUKA.wins, 1, '6T surrender counts');

    const withAll = computeDeckAnalytics(roomRecords, { mode: 'ALL' });
    assert.equal(withAll.totalMatches, 8, '5 base + 3 room matches');
    assert.equal(withAll.excludedMatches, 2);

    const onlyRanked = computeDeckAnalytics(roomRecords, { mode: 'RANKED_MATCH' });
    assert.equal(onlyRanked.totalMatches, 3, 'room matches must not leak into RANKED_MATCH');
    assert.equal(onlyRanked.excludedMatches, 0);

    const onlyCasual = computeDeckAnalytics(roomRecords, { mode: 'CASUAL_MATCH' });
    assert.equal(onlyCasual.totalMatches, 2, 'room matches must not leak into CASUAL_MATCH');
    assert.equal(onlyCasual.excludedMatches, 0);

    // 自分絞り込み: ホスト u1 の戦績には r1(勝ち) と r2(負け) が入り、無関係な u3 には匿名ゲスト戦は混ざらない
    const u1Mine = computeDeckAnalytics(roomRecords, { mode: 'ROOM_MATCH', playerId: 'u1' });
    assert.equal(u1Mine.totalMatches, 2);
    assert.equal(u1Mine.byClass.SENKA.wins, 1);
    assert.equal(u1Mine.byClass.AJA.losses, 1);

    const u3Mine = computeDeckAnalytics(roomRecords, { mode: 'ROOM_MATCH', playerId: 'u3' });
    assert.equal(u3Mine.totalMatches, 0, 'unrelated user must never match anonymous guest');

    // ゲストUID付きの不正な ROOM_MATCH レコードがあっても個人戦績（自分）には混入しない
    const u9RoomMine = computeDeckAnalytics(roomRecords, { mode: 'ROOM_MATCH', playerId: 'u9' });
    assert.equal(u9RoomMine.totalMatches, 0, 'ROOM_MATCH guest side must be excluded from personal analytics');
    const u9AllMine = computeDeckAnalytics(roomRecords, { mode: 'ALL', playerId: 'u9' });
    assert.equal(u9AllMine.totalMatches, 0, 'ROOM_MATCH guest side must be excluded from ALL personal analytics');
}

// 6. buildRoomMatchRecordParams の検証（ゲストUIDは常に空文字・第三者戦績へ混入不可）
{
    // 未認証ホスト / 勝者未確定は null
    assert.equal(buildRoomMatchRecordParams({
        hostPlayerId: '', hostPlayerName: 'H', hostPlayerClass: 'SENKA',
        guestPlayerName: 'G', guestPlayerClass: 'AJA',
        hostIsFirst: true, winnerSeat: 'p1', hostSeat: 'p1', turnCount: 6, finishReason: 'normal',
    }), null);
    assert.equal(buildRoomMatchRecordParams({
        hostPlayerId: 'h1', hostPlayerName: 'H', hostPlayerClass: 'SENKA',
        guestPlayerName: 'G', guestPlayerClass: 'AJA',
        hostIsFirst: true, winnerSeat: undefined, hostSeat: 'p1', turnCount: 6, finishReason: 'normal',
    }), null);

    // ゲスト勝利でも opponentPlayerId / winnerId は ''、winnerSide は 'player2'
    const guestWin = buildRoomMatchRecordParams({
        hostPlayerId: 'host_u',
        hostPlayerName: 'Host',
        hostPlayerClass: 'GENEI',
        guestPlayerName: 'Guest',
        guestPlayerClass: 'TSUBUMARU',
        hostIsFirst: false,
        winnerSeat: 'p2',
        hostSeat: 'p1',
        turnCount: 7,
        finishReason: 'normal',
    });
    assert.ok(guestWin);
    assert.equal(guestWin.gameMode, 'ROOM_MATCH');
    assert.equal(guestWin.myPlayerId, 'host_u');
    assert.equal(guestWin.opponentPlayerId, '');
    assert.equal(guestWin.winnerSide, 'player2');
    assert.equal(guestWin.winnerId, '');
    assert.equal(guestWin.myRatingBefore, 0);
    assert.equal(guestWin.myRatingAfter, 0);
    assert.equal(guestWin.opponentRatingBefore, 0);
    assert.equal(guestWin.opponentRatingAfter, 0);
    assert.equal(guestWin.myIsFirst, false);
    assert.equal(guestWin.myPlayerClass, 'GENEI');
    assert.equal(guestWin.opponentPlayerClass, 'TSUBUMARU');

    // ホスト勝利
    const hostWin = buildRoomMatchRecordParams({
        hostPlayerId: 'host_u',
        hostPlayerName: 'Host',
        hostPlayerClass: 'YORUKA',
        guestPlayerName: 'Guest',
        guestPlayerClass: 'SENKA',
        hostIsFirst: true,
        winnerSeat: 'p1',
        hostSeat: 'p1',
        turnCount: 9,
        finishReason: 'surrender',
    });
    assert.ok(hostWin);
    assert.equal(hostWin.winnerSide, 'player1');
    assert.equal(hostWin.winnerId, 'host_u');
    assert.equal(hostWin.opponentPlayerId, '');
    assert.equal(hostWin.turnCount, 9);
    assert.equal(hostWin.finishReason, 'surrender');

    // buildRoomMatchRecordParams の出力がそのまま computeDeckAnalytics の全体集計に入る（第三者IDへは混入しない）
    const builtAsRecord = {
        matchId: 'rm_built',
        timestamp: 3000,
        gameMode: guestWin.gameMode,
        player1: { playerId: guestWin.myPlayerId, playerName: guestWin.myPlayerName, playerClass: guestWin.myPlayerClass, ratingBefore: 0, ratingAfter: 0, isFirst: guestWin.myIsFirst },
        player2: { playerId: guestWin.opponentPlayerId, playerName: guestWin.opponentPlayerName, playerClass: guestWin.opponentPlayerClass, ratingBefore: 0, ratingAfter: 0, isFirst: !guestWin.myIsFirst },
        winnerId: guestWin.winnerId,
        winnerSide: guestWin.winnerSide,
        turnCount: guestWin.turnCount,
        finishReason: guestWin.finishReason,
    };
    assert.equal(computeDeckAnalytics([builtAsRecord], { mode: 'ROOM_MATCH' }).byClass.TSUBUMARU.wins, 1);
    assert.equal(computeDeckAnalytics([builtAsRecord], { mode: 'ROOM_MATCH', playerId: 'third_party' }).totalMatches, 0);
}

console.log('check-match-analytics PASS');
