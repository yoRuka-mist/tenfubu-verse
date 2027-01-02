// 通信・進行不能対策の検証（エンジン・PeerJS ワイヤ同期・効果追い越し・失効キュー・修復・観戦同期）
// 検証範囲: コアエンジン・ワイヤ形式・観戦スナップショット変換のみ（ブラウザ UI 操作競合・タイマーは対象外）
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { pack, unpack } from 'peerjs-js-binarypack';

const log = console.log;
const warn = console.warn;
console.log = () => {};
console.warn = () => {};

let E;
try {
    const bundle = await build({
        stdin: {
            contents: `
                export * from './src/core/engine.ts';
                export * from './src/network/battleSync.ts';
                export { PROTOCOL_VERSION } from './src/network/types.ts';
                export * from './src/network/spectatorSnapshot.ts';
                export * from './src/network/spectatorView.ts';
            `,
            resolveDir: fileURLToPath(new URL('..', import.meta.url)),
        },
        bundle: true,
        platform: 'node',
        format: 'esm',
        write: false,
        logLevel: 'silent',
    });
    E = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

    const {
        PROTOCOL_VERSION, battleReducer, canPlayerEvolve, initializeGame, getCardDefinition, getStateCheck,
        unsentOutbox, queueBattleAction, refreshQueuedAction, ENEMY_LEADER_TARGET_ID,
        createSpectatorAliases, createSpectatorSnapshot, sanitizeSpectatorSnapshot,
        spectatorView, SpectatorFxQueue,
    } = E;

    assert.equal(PROTOCOL_VERSION, 18, 'PROTOCOL_VERSION must be 18');

    let seqId = 0;
    const wire = v => unpack(pack(v));
    const card = id => ({ ...getCardDefinition(id), instanceId: `oc_${++seqId}` });
    const unit = (id, opts = {}) => {
        const c = card(id);
        return {
            ...c,
            currentAttack: c.attack ?? 0,
            currentHealth: c.health ?? 1,
            maxHealth: c.health ?? 1,
            canAttack: true,
            attacksMade: 0,
            hasEvolved: false,
            turnPlayed: 1,
            hasBarrier: c.passiveAbilities?.includes('BARRIER') ?? false,
            passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : [],
            ...opts,
        };
    };

    const makePair = (p1Cls = 'SENKA', p2Cls = 'YORUKA', turn = 9) => {
        const host = initializeGame('Host', p1Cls, 'Guest', p2Cls, 20261229, true);
        host.turnCount = turn;
        host.activePlayerId = 'p1';
        host.actionSequence = 0;
        host.effectSequence = 0;
        for (const p of Object.values(host.players)) {
            Object.assign(p, { pp: 10, maxPp: 10, hp: 20, maxHp: 20, sep: 2, evolutionsUsed: 0, canEvolveThisTurn: true, hand: [], board: [], graveyard: [] });
        }
        return { host, guest: wire(host), sentSeq: 0, sentEff: 0 };
    };

    const applyBoth = (pair, action, { dropEffects = false, remote = false } = {}) => {
        const nextSeq = pair.host.actionSequence + 1;
        const effectsBefore = pair.host.effectSequence ?? 0;
        pair.host = battleReducer(pair.host, { type: 'BATTLE_ACTION', action, sequence: nextSeq, remote, outbox: true });
        const outbox = unsentOutbox(pair.host.netOutbox, pair.sentSeq);
        assert.ok(outbox.length === 1, 'outbox emits action');
        pair.sentSeq = outbox[0].sequence;

        const wireMsg = wire({ action: outbox[0].action, sequence: outbox[0].sequence, effectsBefore: outbox[0].effectsBefore });
        pair.guest = battleReducer(pair.guest, {
            type: 'BATTLE_ACTION', action: wireMsg.action, sequence: wireMsg.sequence, remote: !remote, effectsBefore: wireMsg.effectsBefore,
        });

        let steps = 0;
        while (pair.host.pendingEffects.length && !pair.host.winnerId) {
            assert.ok(++steps <= 64, 'effect chain must terminate');
            pair.host = battleReducer(pair.host, { type: 'EFFECT_RESOLUTION', expected: pair.host.pendingEffects[0] });
        }
        if (!dropEffects && (pair.host.effectSequence ?? 0) > 0) {
            const effMsg = wire({ sequence: pair.host.actionSequence, through: pair.host.effectSequence });
            pair.guest = battleReducer(pair.guest, { type: 'BATTLE_EFFECTS', sequence: effMsg.sequence, through: effMsg.through });
            assert.deepEqual(getStateCheck(pair.guest), getStateCheck(pair.host), `sync mismatch after ${action.type}`);
        }
        return { nextSeq, effectsBefore };
    };

    // 1) 道連れの鬼火（両者刹那・連鎖ラストワード・デバフ statFxEvents）
    {
        const p = makePair('YORUKA', 'YORUKA', 8);
        const onibi = card('s_michizure_onibi');
        const mySet = unit('c_setsuna');
        const foeSet = unit('c_setsuna');
        const foeKeep = unit('c_masasan', { currentHealth: 6, maxHealth: 6 });
        p.host.players.p1.hand = [onibi];
        p.host.players.p1.board = [mySet];
        p.host.players.p2.board = [foeSet, foeKeep];
        p.guest = wire(p.host);
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: onibi.instanceId, targetIds: [mySet.instanceId, foeSet.instanceId] } });
        assert.equal(p.host.players.p1.board.filter(Boolean).length, 0);
        assert.equal(p.host.players.p2.board.filter(Boolean).length, 1);
        assert.equal(p.host.players.p1.graveyard.length, 5, 'host p1 graveyard +5 (spell+ally+onibi+setsuna LW2)');
        assert.equal(p.guest.players.p1.graveyard.length, 5, 'guest p1 graveyard +5 (spell+ally+onibi+setsuna LW2)');
        assert.equal(p.host.players.p2.graveyard.length, 3, 'host p2 graveyard +3 (foe+setsuna LW2)');
        assert.equal(p.guest.players.p2.graveyard.length, 3, 'guest p2 graveyard +3 (foe+setsuna LW2)');
        assert.equal(p.host.players.p2.board[0].currentAttack, foeKeep.attack - 1);
        assert.ok((p.host.statFxEvents ?? []).some(e => e.atkDelta === -1 && e.targetInstanceId === foeKeep.instanceId));
    }

    // 2) 〈てんむほ〉盞華（プレイ→しゑこ召喚＆メテオフィスト生成→超進化→しゑこ疾走＆白ツバキ＆+1/+1→メテオフィスト連携2）
    {
        const p = makePair('SENKA', 'GENEI', 9);
        const senka = card('c_tenmuho_senka');
        const enemy = unit('c_masasan', { currentHealth: 8, maxHealth: 8 });
        p.host.players.p1.hand = [senka];
        p.host.players.p2.board = [enemy];
        p.guest = wire(p.host);

        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: senka.instanceId } });
        assert.equal(p.host.players.p1.board.filter(Boolean).length, 2, 'tenmuho + shieko');
        const mf = p.host.players.p1.hand.find(c => c.defId === 's_meteor_fist');
        assert.ok(mf, 'meteor fist generated with defId');
        const shieko = p.host.players.p1.board.find(c => c?.defId === 'c_shieko');
        assert.ok(shieko);

        // BATTLE_EFFECTS 欠落をシミュレートし、次 ACTION の effectsBefore で追いつけるか確認
        p.host.players.p1.pp = 10;
        p.guest = wire(p.host);
        applyBoth(p, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: true, targetId: shieko.instanceId } }, { dropEffects: true });
        assert.notEqual(getStateCheck(p.guest).hash, getStateCheck(p.host).hash, 'guest waits for overtaken effects');
        // 次の ACTION（生成メテオフィスト）が effectsBefore を運んで追いつく
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: mf.instanceId, targetId: enemy.instanceId } });
        assert.deepEqual(getStateCheck(p.guest), getStateCheck(p.host), 'guest caught up via effectsBefore');
        assert.equal(p.host.players.p2.board[0].currentHealth, 4, 'meteor fist rally 2 deals 1+3=4 to a follower');
        assert.ok(p.host.players.p1.board.find(c => c?.defId === 'c_shieko').passiveAbilities.includes('STORM'));
        assert.ok(p.host.players.p1.board.find(c => c?.defId === 'c_white_tsubaki'));
    }

    // 3) ユウリ-NT（ファンファーレ敵2/自1 + 進化敵2/自1 + DAMAGE_CAP）
    {
        const p = makePair('GENEI', 'SENKA', 7);
        const yuri = card('c_yuri_nt');
        const foe = unit('c_masasan', { currentHealth: 7, maxHealth: 7 });
        p.host.players.p1.hand = [yuri];
        p.host.players.p2.board = [foe];
        p.guest = wire(p.host);
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: yuri.instanceId, targetId: foe.instanceId } });
        assert.equal(p.host.players.p1.hp, 19);
        assert.equal(p.host.players.p2.board[0].currentHealth, 5);
        applyBoth(p, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: false, targetId: foe.instanceId } });
        assert.equal(p.host.players.p1.hp, 18);
        assert.equal(p.host.players.p2.board[0].currentHealth, 3);
        assert.ok(p.host.players.p1.board[0].passiveAbilities.includes('DAMAGE_CAP'));
    }

    // 4) amandava SET_HP + 観戦者匿名別名一致 + SpectatorFxQueue
    {
        const p = makePair('AJA', 'SENKA', 8);
        const ama = card('c_amandava');
        const f1 = unit('c_masasan', { currentHealth: 6, maxHealth: 6 });
        const f2 = unit('c_masasan', { currentHealth: 5, maxHealth: 5 });
        p.host.players.p1.hand = [ama];
        p.host.players.p2.board = [f1, f2];
        p.guest = wire(p.host);
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: ama.instanceId } });
        const alias = createSpectatorAliases();
        const snap = sanitizeSpectatorSnapshot(JSON.parse(JSON.stringify(createSpectatorSnapshot(p.host, 1, 'normal', true, { alias, handsVisible: false }))));
        const sv = spectatorView(snap);
        assert.equal(snap.setHpEvents.length, 2);
        const boardAliases = new Set(sv.players.p2.board.filter(Boolean).map(c => c.instanceId));
        assert.ok(sv.statFxEvents.every(ev => ev.reason === 'SET_HP' && boardAliases.has(ev.targetInstanceId)));

        const fq = new SpectatorFxQueue();
        assert.deepEqual(fq.push('e1', 2, 1), []);
        assert.deepEqual(fq.push('e2', 2, 1), []);
        assert.deepEqual(fq.release(2), ['e1', 'e2']);
    }

    // 5) s_knuckle_four choice 1 / 2 と s_final_cannon と s_genei_jin + s_delete_data + c_god_aja 耐性
    {
        for (const choice of [1, 2]) {
            const p = makePair('SENKA', 'AJA', 9);
            const kf = card('s_knuckle_four');
            p.host.players.p1.hand = [kf];
            p.host.players.p1.sep = 0;
            p.guest = wire(p.host);
            applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: kf.instanceId, choice } });
            if (choice === 1) assert.equal(p.host.players.p1.hand.length, 4, 'knuckle four choice 1 draws 4');
            else {
                assert.equal(p.host.players.p1.board.filter(Boolean).length, 2, 'knuckle four choice 2 summons 2');
                assert.equal(p.host.players.p1.hand[0]?.defId, 's_meteor_fist', 'knuckle four choice 2 adds meteor fist');
                assert.equal(p.host.players.p1.sep, 1, 'knuckle four choice 2 recovers 1 sep');
                assert.equal(p.guest.players.p1.sep, 1, 'guest sep matches host');
                assert.equal(p.guest.players.p1.hand[0]?.defId, 's_meteor_fist', 'guest hand matches host');
            }
        }
        {
            const p = makePair('AJA', 'SENKA', 11);
            const fc = card('s_final_cannon');
            p.host.players.p1.hand = [fc];
            p.host.players.p1.pp = 10;
            p.host.players.p2.hp = 20;
            p.host.players.p2.maxHp = 20;
            p.guest = wire(p.host);
            applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: fc.instanceId } });
            assert.equal(p.host.players.p2.hp, 5, 'final cannon sets opponent hp to 5');
            assert.equal(p.host.players.p2.maxHp, 20, 'final cannon keeps opponent maxHp 20');
            assert.equal(p.guest.players.p2.hp, 5, 'guest hp matches host');
            assert.equal(p.guest.players.p2.maxHp, 20, 'guest maxHp matches host');
        }
        const p = makePair('AJA', 'GENEI', 10);
        const god = unit('c_god_aja', { immuneToEffects: true });
        const norm = unit('c_yuki');
        const del = card('s_delete_data');
        const jin = card('s_genei_jin');
        p.host.players.p1.board = [god];
        p.host.players.p1.hand = [del];
        p.host.players.p2.board = [norm];
        p.host.players.p2.hand = [jin];
        p.guest = wire(p.host);
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: del.instanceId } });
        assert.equal(p.host.players.p1.board.filter(Boolean).length, 1, 'god aja survives delete data');
        assert.equal(p.host.players.p2.board.filter(Boolean).length, 0);
        applyBoth(p, { type: 'END_TURN', playerId: 'p1' });
        p.host.players.p2.pp = 10; p.guest = wire(p.host);
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p2', payload: { cardIndex: 0, instanceId: jin.instanceId } }, { remote: true });
        assert.ok(p.host.players.p2.leaderEffects.some(e => e.id === 'end_turn_self_damage'));
    }

    // 6) 重複 / 順不同 ACTION の無視 & 破損からの SYNC_STATE 修復 & statFxEvents 32件上限と hash 非干渉
    {
        const p = makePair('SENKA', 'AJA', 9);
        const beforeHash = getStateCheck(p.host).hash;
        // seq=2（飛んだ番号）・seq=0（過去）は無視
        const skipped = battleReducer(p.guest, { type: 'BATTLE_ACTION', action: { type: 'END_TURN', playerId: 'p1' }, sequence: 2, remote: false });
        assert.equal(getStateCheck(skipped).hash, beforeHash);
        const old = battleReducer(p.guest, { type: 'BATTLE_ACTION', action: { type: 'END_TURN', playerId: 'p1' }, sequence: 0, remote: false });
        assert.equal(getStateCheck(old).hash, beforeHash);

        // 意図的な破損を検知し SYNC_STATE で完全復帰
        const broken = wire(p.guest);
        broken.players.p1.hp = 1;
        assert.notEqual(getStateCheck(broken).hash, beforeHash);
        const repaired = battleReducer(broken, { type: 'SYNC_STATE', payload: wire(p.host) });
        assert.deepEqual(getStateCheck(repaired), getStateCheck(p.host));

        // 実際の battleReducer で 40 回 BUFF_STATS を解決し、statFxEvents の 32 件切り捨てとハッシュ非干渉を検証
        const fxPair = makePair('SENKA', 'AJA', 9);
        const target = unit('c_mono', { currentHealth: 5, maxHealth: 5 });
        fxPair.host.players.p1.board = [target];
        fxPair.guest = wire(fxPair.host);
        const baseSeqHash = getStateCheck(fxPair.host).hash;
        for (let i = 0; i < 40; i++) {
            const buffCard = {
                id: `buf_${i}`, instanceId: `buf_${i}`, defId: `buf_${i}`, name: '検証バフ', cost: 0, type: 'SPELL', description: '',
                triggers: [{ trigger: 'FANFARE', effects: [{ type: 'BUFF_STATS', value: 1, value2: 0, targetType: 'SELECT_ALLY_FOLLOWER' }] }],
            };
            fxPair.host.players.p1.hand = [buffCard];
            fxPair.host.players.p1.pp = 10;
            fxPair.guest = wire(fxPair.host);
            applyBoth(fxPair, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: buffCard.instanceId, targetId: target.instanceId } });
        }
        assert.equal(fxPair.host.statFxSeq, 40, 'statFxSeq increments for all 40 buffs');
        assert.equal(fxPair.host.statFxEvents.length, 32, 'statFxEvents caps at 32 entries');
        assert.equal(fxPair.host.statFxEvents[0].seq, 9, 'oldest 8 entries dropped');
        assert.equal(fxPair.host.statFxEvents.at(-1).seq, 40, 'latest entry kept');
        const noFx = wire(fxPair.host);
        delete noFx.statFxSeq;
        delete noFx.statFxEvents;
        assert.deepEqual(getStateCheck(noFx), getStateCheck(fxPair.host), 'statFxEvents excluded from state check hash');
        assert.notEqual(baseSeqHash, getStateCheck(fxPair.host).hash);

        // queueBattleAction / refreshQueuedAction 失効ケース（ATTACK / PLAY_CARD / EVOLVE）
        const atkBase = makePair('SENKA', 'AJA', 9).host;
        const a = unit('c_mono'); const e = unit('c_mono');
        atkBase.players.p1.board = [a]; atkBase.players.p2.board = [e];
        const atkQ = queueBattleAction(atkBase, { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: 0, targetIsLeader: false } });
        assert.ok(refreshQueuedAction(atkBase, atkQ));
        const eGone = wire(atkBase); eGone.players.p2.board = [];
        assert.equal(refreshQueuedAction(eGone, atkQ), undefined);

        const onibi = card('s_michizure_onibi');
        atkBase.players.p1.hand = [onibi];
        const onibiQ = queueBattleAction(atkBase, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: onibi.instanceId, targetIds: [a.instanceId, e.instanceId] } });
        assert.ok(refreshQueuedAction(atkBase, onibiQ));
        const aGone = wire(atkBase); aGone.players.p1.board = [];
        assert.equal(refreshQueuedAction(aGone, onibiQ), undefined);

        const tenmuho = unit('c_tenmuho_senka'); const ally = unit('c_shieko');
        const evoBase = makePair('SENKA', 'AJA', 9).host;
        evoBase.players.p1.board = [tenmuho, ally];
        const evoQ = queueBattleAction(evoBase, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: true, targetId: ally.instanceId } });
        assert.ok(refreshQueuedAction(evoBase, evoQ));
        const allyGone = wire(evoBase); allyGone.players.p1.board = [tenmuho];
        assert.equal(refreshQueuedAction(allyGone, evoQ), undefined);
    }

    // 7) 5 クラス総当たり 10 試合を決着まで Host/Guest ワイヤ往復（PLAY_CARD/playChoices・EVOLVE・ATTACK・END_TURN）
    {
        const clsList = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];
        const pairs = [];
        for (let i = 0; i < clsList.length; i++) {
            for (let j = i + 1; j < clsList.length; j++) pairs.push([clsList[i], clsList[j]]);
        }
        let totalActions = 0;
        for (const [pi, [c1, c2]] of pairs.entries()) {
            const p = makePair(c1, c2, 1);
            const real = initializeGame('Host', c1, 'Guest', c2, 900 + pi * 97, pi % 2 === 0);
            p.host = { ...real, actionSequence: 0, effectSequence: 0 };
            p.guest = wire(p.host);
            let actions = 0;
            for (let step = 0; step < 300 && !p.host.winnerId; step++) {
                const pid = p.host.activePlayerId;
                const opp = pid === 'p1' ? 'p2' : 'p1';
                const me = p.host.players[pid];
                const foe = p.host.players[opp];
                const remote = pid === 'p2';
                // PLAY_CARD（選択効果なし or playChoices 付きを優先）
                const playIdx = me.hand.findIndex(c => {
                    if (!E.canPlayCard(p.host, pid, c)) return false;
                    const ch = c.playChoices ? 1 : undefined;
                    return E.selectEffectsOf(c, 'PLAY', ch).length === 0;
                });
                if (playIdx >= 0) {
                    const hc = me.hand[playIdx];
                    const choice = hc.playChoices ? 1 : undefined;
                    applyBoth(p, { type: 'PLAY_CARD', playerId: pid, payload: { cardIndex: playIdx, instanceId: hc.instanceId, choice } }, { remote });
                    actions++;
                    continue;
                }
                // EVOLVE（canPlayerEvolve 使用・選択効果なし）
                const evoIdx = me.board.findIndex(c => c && !c.hasEvolved && canPlayerEvolve(me, p.host.turnCount, pid === p.host.firstPlayerId, false) && E.selectEffectsOf(c, 'EVOLVE').length === 0);
                if (evoIdx >= 0) {
                    applyBoth(p, { type: 'EVOLVE', playerId: pid, payload: { followerIndex: evoIdx, useSep: false } }, { remote });
                    actions++;
                    continue;
                }
                // ATTACK（守護を考慮して攻撃）
                const hasWard = foe.board.some(c => c?.passiveAbilities?.includes('WARD') && !c.passiveAbilities.includes('STEALTH'));
                const atkIdx = me.board.findIndex(c => c && c.canAttack);
                if (atkIdx >= 0) {
                    const attacker = me.board[atkIdx];
                    const ignoresWard = attacker.hadStealth || attacker.passiveAbilities?.includes('STEALTH');
                    const needsWard = hasWard && !ignoresWard;
                    const freshRush = attacker.turnPlayed === p.host.turnCount && attacker.passiveAbilities?.includes('RUSH') && !attacker.passiveAbilities?.includes('STORM');
                    const targetIdx = foe.board.findIndex(c => c && !c.passiveAbilities?.includes('STEALTH') && (!needsWard || c.passiveAbilities?.includes('WARD')));
                    if (!needsWard && !freshRush) {
                        applyBoth(p, { type: 'ATTACK', playerId: pid, payload: { attackerIndex: atkIdx, targetIndex: -1, targetIsLeader: true } }, { remote });
                        actions++;
                        continue;
                    }
                    if (targetIdx >= 0) {
                        applyBoth(p, { type: 'ATTACK', playerId: pid, payload: { attackerIndex: atkIdx, targetIndex: targetIdx, targetIsLeader: false } }, { remote });
                        actions++;
                        continue;
                    }
                }
                applyBoth(p, { type: 'END_TURN', playerId: pid }, { remote });
                actions++;
            }
            assert.ok(actions > 0, `pair ${c1}/${c2} executed actions`);
            assert.ok(p.host.winnerId, `pair ${c1}/${c2} reached winnerId`);
            assert.deepEqual(getStateCheck(p.guest), getStateCheck(p.host));
            totalActions += actions;
        }
        assert.ok(totalActions >= 100, `expected >=100 synced actions across 10 games, got ${totalActions}`);
    }

    // 8) s_meteor_fist 単体＋リーダー往復確認
    {
        const p = makePair('SENKA', 'AJA', 9);
        const mf = card('s_meteor_fist');
        p.host.players.p1.board = [unit('c_yuki'), unit('c_shieko'), unit('c_white_tsubaki')];
        p.host.players.p1.hand = [mf];
        p.guest = wire(p.host);
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: mf.instanceId, targetId: ENEMY_LEADER_TARGET_ID } });
        assert.equal(p.host.players.p2.hp, 18);
    }

    // 9) c_hamu_king ワイヤ同期＋hamuchanSummonedCount ハッシュ反映確認
    {
        const p = makePair('TSUBUMARU', 'AJA', 42);
        const hk = card('c_hamu_king');
        p.host.players.p1.pp = 10;
        p.host.players.p1.maxPp = 10;
        p.host.players.p1.hamuchanSummonedCount = 8;
        p.host.players.p1.hand = [hk];
        p.host.players.p2.board = [unit('c_yuki')];
        p.guest = wire(p.host);
        const diffCount = structuredClone(p.host);
        diffCount.players.p1.hamuchanSummonedCount = 9;
        assert.notEqual(getStateCheck(diffCount).hash, getStateCheck(p.host).hash, 'hamuchanSummonedCount must affect state check hash');
        applyBoth(p, { type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: 0, instanceId: hk.instanceId } });
        assert.ok(p.host.players.p1.board[0].passiveAbilities.includes('RUSH'), 'host ハムキングに RUSH');
        assert.ok(p.guest.players.p1.board[0].passiveAbilities.includes('RUSH'), 'guest ハムキングに RUSH');
        assert.equal(p.host.players.p1.board[0].canAttack, true, 'host ハムキングはプレイ直後に攻撃可');
        assert.equal(p.guest.players.p1.board[0].canAttack, true, 'guest ハムキングはプレイ直後に攻撃可');
        assert.equal(p.host.players.p1.hamuchanSummonedCount, 10);
        assert.equal(p.guest.players.p1.hamuchanSummonedCount, 10);
        applyBoth(p, { type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: 0, useSep: false } });
        assert.equal(p.host.players.p2.board.filter(Boolean).length, 0);
        assert.deepEqual(getStateCheck(p.guest), getStateCheck(p.host));
    }

    // 10) 決着理由の競合防止（通常決着後の降参／降参後の切断で winReason を上書きしない）
    {
        // Case A: 5ターン目の通常攻撃決着後に遅延した降参が来ても winReason は undefined（通常）のまま
        let st = initializeGame('H', 'SENKA', 'G', 'AJA', 77, true);
        st.turnCount = 5;
        st.activePlayerId = 'p1';
        st.actionSequence = 1;
        st.players.p2.hp = 1;
        st.players.p1.board = [unit('c_mono', { currentAttack: 3, canAttack: true, turnPlayed: 1 })];
        st = battleReducer(st, {
            type: 'BATTLE_ACTION',
            sequence: 2,
            remote: false,
            action: { type: 'ATTACK', playerId: 'p1', payload: { attackerIndex: 0, targetIndex: -1, targetIsLeader: true } },
        });
        assert.equal(st.winnerId, 'p1');
        assert.equal(st.winReason, undefined);
        st = battleReducer(st, {
            type: 'BATTLE_ACTION',
            sequence: 3,
            remote: true,
            action: { type: 'CONCEDE', playerId: 'p2' },
        });
        assert.equal(st.winnerId, 'p1');
        assert.equal(st.winReason, undefined, 'late CONCEDE must NOT overwrite normal lethal win');

        // Case B: 6ターン目の降参確定後に切断イベントが来ても winReason は SURRENDER のまま
        let stB = initializeGame('H', 'SENKA', 'G', 'AJA', 78, true);
        stB.turnCount = 6;
        stB.actionSequence = 1;
        stB = battleReducer(stB, {
            type: 'BATTLE_ACTION',
            sequence: 2,
            remote: true,
            action: { type: 'CONCEDE', playerId: 'p2' },
        });
        assert.equal(stB.winnerId, 'p1');
        assert.equal(stB.winReason, 'SURRENDER');
        stB = battleReducer(stB, { type: 'OPPONENT_DISCONNECT', winnerId: 'p1', log: 'dc' });
        assert.equal(stB.winReason, 'SURRENDER', 'disconnect must NOT overwrite settled SURRENDER');

        // Case C: 進行中の切断は DISCONNECT として決着する
        const stC = battleReducer(initializeGame('H', 'SENKA', 'G', 'AJA', 79, true), {
            type: 'OPPONENT_DISCONNECT',
            winnerId: 'p1',
            log: 'dc',
        });
        assert.equal(stC.phase, 'GAME_OVER');
        assert.equal(stC.winnerId, 'p1');
        assert.equal(stC.winReason, 'DISCONNECT');
    }
} finally {
    console.log = log;
    console.warn = warn;
}

log('check-online-sync PASS');
