// 拡張 1 弾『天下布舞 弐ノ舞 -ニュージェネシス-』の 30 枚と、その前提の土台の確かめ（設計書 docs/v2/CARD_DESIGN_v2.md）。
// - 7.3: カードの見分け方（defId・character・instanceId）。二つ名版の盞華がいても元の盞華の軽減・疾走は出ない 等
// - 7.3: 召喚の共通化（ハムチャンの疾走がどの召喚にも付く）
// - 6.0: 新しい仕組み M1 連携・M2 残夢・M3 攻撃時・M4 回復時・M5 ナックラーにする の判定の時点
// - 5.3: 各カードの主な効果、Codex が指摘した手順（〈紅葉拳〉ユキで 8PP 21 点が出ない・ハム王→イキリンが 10PP で成立）
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
    stdin: {
        contents: "export { X1_CARDS } from './scripts/fixtures/cardsX1.ts'; export * from './src/core/engine.ts'; export * from './src/core/cardPool.ts'; export { getCardArtFallback, resolveCardArt, markCardArtFailed } from './src/core/cardArt.ts';",
        resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
});
const { X1_CARDS, gameReducer, getCardDefinition, initializeGame, MOCK_CARDS, getCardArtFallback, resolveCardArt, markCardArtFailed } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

// ゲーム本体から外した旧案を、このテストのプロセス内だけで効果検証に使う。
assert.ok(!MOCK_CARDS.some(c => c.pack === 'X1' || c.id.startsWith('x1_')));
for (const c of X1_CARDS) {
    assert.equal(getCardDefinition(c.id), undefined);
    MOCK_CARDS.push({ ...c, defId: c.id });
}

const quiet = console.log; console.log = () => {};
let serial = 0;
try {
    // 手札のカード（デッキと同じく id は p1_cN に上書きされる。defId は定義のまま）
    const handCard = (defId, extra = {}) => ({ ...getCardDefinition(defId), id: `p1_c${900 + serial}`, instanceId: `hand_${serial++}`, ...extra });
    // 場のフォロワー（前のターンから居る = 召喚酔いなし）
    const boardCard = (defId, instanceId, extra = {}) => {
        const def = getCardDefinition(defId);
        return {
            ...def, id: `p1_c${800 + serial++}`, instanceId, currentAttack: def.attack, currentHealth: def.health, maxHealth: def.health,
            canAttack: true, attacksMade: 0, turnPlayed: -1, hasEvolved: false, hasBarrier: def.passiveAbilities?.includes('BARRIER') ?? false,
            passiveAbilities: [...(def.passiveAbilities || [])], ...extra,
        };
    };
    const setup = ({ mine = [], theirs = [], hand = [], pp = 10, turn = 8, hp = 20, grave = 0, oppGrave = 0 } = {}) => {
        let s = structuredClone(initializeGame('A', 'SENKA', 'B', 'AJA', 1234, true));
        s.turnCount = turn; s.activePlayerId = 'p1'; s.firstPlayerId = 'p1';
        const p1 = s.players.p1, p2 = s.players.p2;
        p1.hand = hand; p1.pp = pp; p1.maxPp = Math.max(pp, 1); p1.sep = 2; p1.evolutionsUsed = 0; p1.canEvolveThisTurn = true;
        p1.board = mine; p1.hp = hp; p1.maxHp = 20; p1.comboCount = 0;
        p1.graveyard = Array.from({ length: grave }, (_, i) => ({ ...getCardDefinition('c_setsuna'), instanceId: `g1_${i}` }));
        p2.board = theirs; p2.hp = 20; p2.maxHp = 20;
        p2.graveyard = Array.from({ length: oppGrave }, (_, i) => ({ ...getCardDefinition('c_setsuna'), instanceId: `g2_${i}` }));
        s.pendingEffects = [];
        return s;
    };
    const resolveAll = (s) => {
        for (let i = 0; i < 64 && s.pendingEffects?.length && !s.winnerId; i++) {
            s = gameReducer(s, { type: 'RESOLVE_EFFECT', playerId: s.pendingEffects[0].sourcePlayerId, payload: {} });
        }
        assert.equal(s.winnerId ? 0 : s.pendingEffects.length, 0, '効果の列が解決しきる');
        return s;
    };
    const mine = (s, instanceId) => s.players.p1.board.find(c => c && c.instanceId === instanceId);
    const theirs = (s, instanceId) => s.players.p2.board.find(c => c && c.instanceId === instanceId);
    const alive = s => s.players.p1.board.filter(Boolean);
    const play = (s, instanceId, targetId) => resolveAll(gameReducer(s, {
        type: 'PLAY_CARD', playerId: 'p1', payload: { cardIndex: s.players.p1.hand.findIndex(c => c.instanceId === instanceId), instanceId, targetId },
    }));
    const attack = (s, attackerId, targetId) => {
        const attackerIndex = s.players.p1.board.findIndex(c => c?.instanceId === attackerId);
        const targetIndex = targetId ? s.players.p2.board.findIndex(c => c?.instanceId === targetId) : -1;
        return resolveAll(gameReducer(s, {
            type: 'ATTACK', playerId: 'p1',
            payload: { attackerIndex, attackerInstanceId: attackerId, targetIsLeader: !targetId, targetIndex, targetInstanceId: targetId },
        }));
    };
    const evolve = (s, instanceId, useSep = false, targetId) => resolveAll(gameReducer(s, {
        type: 'EVOLVE', playerId: 'p1', payload: { followerIndex: s.players.p1.board.findIndex(c => c?.instanceId === instanceId), useSep, targetId },
    }));
    const handOf = (s, instanceId) => s.players.p1.hand.find(c => c.instanceId === instanceId);
    const handIds = s => s.players.p1.hand.map(c => c.defId);
    const stats = c => [c.currentAttack, c.currentHealth];
    let s, h, h2;

    // ===== 0. 定義: 30 枚・効果文・絵の置き場所 =====
    const x1 = MOCK_CARDS.filter(c => c.pack === 'X1');
    assert.equal(x1.length, 30);
    assert.equal(new Set(MOCK_CARDS.map(c => c.name)).size, MOCK_CARDS.length, 'カード名は全部違う（名前で定義を探す画面の処理が取り違えない）');
    for (const c of x1) {
        assert.match(c.id, /^x1_[a-z0-9_]+$/, `ID の形: ${c.id}`);
        if (c.type === 'FOLLOWER') assert.ok(c.character, `人物: ${c.id}`);
        assert.ok(getCardDefinition(c.baseCardId), `元のカード: ${c.id}`);
        assert.ok(c.flavorText, `フレーバー: ${c.id}`);
        assert.equal(c.imageUrl, `/cards/x1/${c.id}.webp`, `絵: ${c.id}`);
        if (c.type === 'FOLLOWER') assert.equal(c.evolvedImageUrl, `/cards/x1/${c.id}_2.webp`, `進化後の絵: ${c.id}`);
        // 進化時・超進化時の行は『進化時：』『超進化時：』で始める（色分けがこの頭で判定される）
        for (const line of c.description.split('\n')) {
            if (line.includes('進化')) assert.match(line, /^(進化時：|超進化時：)/, `${c.name}: ${line}`);
        }
        // 効果の種類が今のエンジンで分かる物だけ（知らない種類は何もしないので気づけない）
        for (const t of c.triggers ?? []) {
            assert.ok(['FANFARE', 'LAST_WORD', 'EVOLVE', 'SUPER_EVOLVE', 'ON_ATTACK', 'ON_LEADER_HEAL'].includes(t.trigger), `${c.id}: ${t.trigger}`);
            if (t.trigger === 'ON_ATTACK') for (const e of t.effects) assert.ok(!e.targetType?.startsWith('SELECT'), `攻撃時は選ばせない: ${c.id}`);
        }
    }
    // 絵が無い間の代わり: 元のカードの絵（進化後は元の進化後の絵）
    assert.equal(getCardArtFallback('/cards/x1/x1_yuki_momiji.webp'), '/cards/yuki.webp');
    assert.equal(getCardArtFallback('http://localhost:5173/cards/x1/x1_yuki_momiji_2.webp'), '/cards/yuki_2.webp');
    assert.equal(getCardArtFallback('/cards/x1/x1_azya_mamore.webp'), '/cards/azya.webp');
    assert.equal(getCardArtFallback('/cards/x1/x1_manary_ashiyu_2.webp'), '/cards/manary_2.webp');
    // 表示箇所で共有する解決: 読めないと分かるまでは拡張の絵、分かったら <img> でも CSS の背景でも元の絵。拡張でない絵はそのまま
    assert.equal(resolveCardArt('/cards/x1/x1_yuki_momiji.webp'), '/cards/x1/x1_yuki_momiji.webp');
    markCardArtFailed('http://localhost:5173/cards/x1/x1_yuki_momiji.webp');
    assert.equal(resolveCardArt('/cards/x1/x1_yuki_momiji.webp'), '/cards/yuki.webp');
    assert.equal(resolveCardArt('/cards/x1/x1_yuki_momiji_2.webp'), '/cards/x1/x1_yuki_momiji_2.webp', '進化後の絵は別に確かめる');
    assert.equal(resolveCardArt('/cards/yuki.webp'), '/cards/yuki.webp');
    assert.equal(resolveCardArt(undefined), undefined);
    assert.equal(getCardArtFallback('/cards/yuki.webp'), undefined, '拡張の絵でなければ差し替えない');
    for (const c of x1) assert.ok(getCardArtFallback(c.imageUrl), `代わりの絵がある: ${c.id}`);

    // ===== 1. 見分け方（7.3）: 二つ名版の盞華では元の盞華の常在効果が出ない =====
    for (const other of ['x1_senka_kensei', 'x1_senka_gourei']) {
        s = setup({ mine: [boardCard(other, 'senka_x')], hand: [handCard('c_shieko'), handCard('x1_yuki_momiji')] });
        s = gameReducer(s, { type: 'START_GAME' }); // 何もしない操作でもコストの計算は通る
        assert.deepEqual(s.players.p1.hand.map(c => c.cost), [2, 3], `${other} では手札のナックラーは安くならない`);
    }
    s = setup({ mine: [boardCard('c_senka_knuckler', 'senka_1')], hand: [handCard('c_shieko'), handCard('x1_yuki_momiji'), handCard('x1_senka_kensei')] });
    s = gameReducer(s, { type: 'START_GAME' });
    assert.deepEqual(s.players.p1.hand.map(c => c.cost), [0, 1, 3], '元の盞華は二つ名版のナックラーも -2（〈拳聖〉盞華自身もナックラーなので 5→3）');
    // 召喚されたナックラーの疾走も元の盞華だけ（てんふぶのヤベー2人のユキ）
    h = handCard('s_tenfubu_yabe_hutari');
    s = play(setup({ mine: [boardCard('x1_senka_kensei', 'kensei')], hand: [h] }), h.instanceId);
    assert.ok(!alive(s).find(c => c.defId === 'c_yuki').passiveAbilities.includes('STORM'), '〈拳聖〉盞華では疾走を得ない');
    h = handCard('s_tenfubu_yabe_hutari');
    s = play(setup({ mine: [boardCard('c_senka_knuckler', 'senka_1')], hand: [h] }), h.instanceId);
    assert.ok(alive(s).find(c => c.defId === 'c_yuki').passiveAbilities.includes('STORM'), '元の盞華なら疾走');
    // 二つ名版の盞華を出しても既存のナックラーに疾走は付かない。元の盞華なら付く
    h = handCard('x1_senka_kensei');
    s = play(setup({ mine: [boardCard('c_white_tsubaki', 'wt', { passiveAbilities: [] })], hand: [h] }), h.instanceId);
    assert.ok(!mine(s, 'wt').passiveAbilities.includes('STORM'));
    // 人物に効く効果は二つ名版にも効く（あじゃが持っていた「手札のコスト -2」。Ver 2.28 でカードからは外したので、ここで付けて仕組みを見る）。別の人物（つぶまる（人の姿））には効かない
    const cheaper = { triggers: [{ trigger: 'FANFARE', effects: [{ type: 'REDUCE_HAND_COST', value: 2, conditions: { characterIn: ['つぶまる', 'ゆうなぎ', 'なゆた'] } }] }] };
    h = { ...handCard('c_azya'), ...cheaper };
    const hosaku = handCard('x1_yunagi_hosaku'), yofukashi = handCard('x1_tsubumaru_yofukashi'), human = handCard('c_tsubumaru_human'), yunagi = handCard('c_yunagi');
    s = play(setup({ hand: [h, hosaku, yofukashi, human, yunagi], pp: 10 }), h.instanceId);
    assert.deepEqual([hosaku, yofukashi, human, yunagi].map(c => handOf(s, c.instanceId).cost), [1, 0, 6, 0], 'あじゃ: 〈豊作〉ゆうなぎ・〈夜更かし〉つぶまるも -2、人の姿は別人');
    // 手札に戻すと元の定義から作り直す（デッキの id は p1_cN でも defId で探す）
    h = handCard('x1_tsubumaru_osakini');
    s = play(setup({ mine: [boardCard('x1_yuki_momiji', 'yuki_x', { currentAttack: 7 })], hand: [h] }), h.instanceId, 'yuki_x');
    const back = s.players.p1.hand.find(c => c.instanceId === 'yuki_x');
    assert.ok(back, 'お先に失礼します: 手札に戻る');
    assert.equal(back.defId, 'x1_yuki_momiji');
    assert.equal(back.name, '〈紅葉拳〉ユキ');
    // Codex 指摘 1: 手札に戻すと、ナックラー化で得た疾走・タグも消える（自分で戻す・相手に戻される どちらも）
    h = handCard('x1_tsubumaru_osakini');
    s = play(setup({ mine: [boardCard('c_mono', 'mono_k', { tags: ['Knuckler'], passiveAbilities: ['STORM'] })], hand: [h] }), h.instanceId, 'mono_k');
    assert.deepEqual([handOf(s, 'mono_k').passiveAbilities ?? [], handOf(s, 'mono_k').tags ?? []], [[], []], '自分で戻す: 疾走・ナックラーが消える');
    h = handCard('c_azya');
    s = setup({ theirs: [1, 2].map(i => boardCard('c_mono', `mk${i}`, { tags: ['Knuckler'], passiveAbilities: ['STORM'], currentAttack: 9 })), hand: [h] });
    s.players.p2.hand = [];
    s = play(s, h.instanceId);
    const bounced = s.players.p2.hand.find(c => ['mk1', 'mk2'].includes(c.instanceId));
    assert.ok(bounced, 'あじゃ: 相手の Mono を手札に戻す');
    assert.deepEqual([bounced.passiveAbilities ?? [], bounced.tags ?? [], bounced.attack, bounced.currentAttack], [[], [], getCardDefinition('c_mono').attack, undefined], '相手に戻される: 疾走・タグ・場の数値が消える');
    // Codex 指摘 2: スペルは絵に人物がいても人物指定の対象にならない（お先に失礼します はあじゃで下がらない）
    for (const c of MOCK_CARDS.filter(c => c.type === 'SPELL')) assert.equal(c.character, undefined, `スペルに人物を付けない: ${c.id}`);
    h = { ...handCard('c_azya'), ...cheaper }; h2 = handCard('x1_tsubumaru_osakini');
    s = play(setup({ hand: [h, h2] }), h.instanceId);
    assert.equal(handOf(s, h2.instanceId).cost, getCardDefinition('x1_tsubumaru_osakini').cost, 'お先に失礼します はあじゃで下がらない');
    // Codex 指摘 3: 〈ドラミング〉ゴリラ自身が戻った出来事・その時に引いたゴリラでは下がらない
    h = handCard('x1_tsubumaru_osakini');
    s = setup({ mine: [boardCard('x1_gorilla_drumming', 'gor')], hand: [h] });
    s.players.p1.deck = [handCard('x1_gorilla_drumming', { instanceId: 'gor_drawn' })];
    s = play(s, h.instanceId, 'gor');
    assert.deepEqual([handOf(s, 'gor').cost, handOf(s, 'gor_drawn').cost], [6, 6], '自身が戻った・引いたばかりのゴリラは 6 のまま');
    // 継承される力（相手のカードを手札に）も defId で元の定義を探す
    h = handCard('s_keishou');
    s = play(setup({ theirs: [boardCard('x1_mono_jusou', 'mono_x', { id: 'p2_c3' })], hand: [h] }), h.instanceId);
    assert.deepEqual(handIds(s), ['x1_mono_jusou']);
    assert.equal(s.players.p1.hand[0].cost, 0, '5 - 9 → 0');

    // ===== 2. 召喚の共通化（7.3）: リーダー効果のハムチャンの疾走は、どの召喚でも付く =====
    const hamStormBoard = () => {
        const st = setup();
        st.players.p1.leaderEffects = [{ id: 'hamuchan_storm', description: '' }];
        return st;
    };
    for (const type of ['SUMMON_CARD', 'SUMMON_CARD_FILL_BOARD', 'SUMMON_CARD_BUFFED', 'SUMMON_CARD_RUSH']) {
        s = hamStormBoard();
        s.pendingEffects = [{ sourceCard: getCardDefinition('c_tsubumaru_human'), sourcePlayerId: 'p1', effect: { type, targetCardId: 'TOKEN_HAMUCHAN', value: 1, value2: 1 } }];
        s = resolveAll(s);
        assert.ok(alive(s).length > 0 && alive(s).every(c => c.passiveAbilities.includes('STORM') && c.canAttack), `${type}: ハムチャンは疾走`);
    }
    s = hamStormBoard();
    h = handCard('x1_tsubumaru_oyabun');
    s.players.p1.hand = [h];
    s = play(s, h.instanceId);
    assert.ok(alive(s).find(c => c.defId === 'TOKEN_HAMUCHAN').passiveAbilities.includes('STORM'), '〈親分〉つぶまるのハムチャンも疾走');

    // ===== 3. M3 攻撃時（6.0）: 攻撃権を使う → 効果 → 対象を instanceId で確かめ直す → 戦闘 =====
    // 〈紅葉拳〉ユキ: 攻撃するたび、他のナックラーすべて +1/+0（自分とナックラーでない味方は上がらない）
    s = setup({ mine: [boardCard('x1_yuki_momiji', 'momiji'), boardCard('c_shieko', 'shieko'), boardCard('c_potechi', 'potechi')] });
    s = attack(s, 'momiji');
    assert.equal(s.players.p2.hp, 18, 'リーダーへの攻撃も通る');
    assert.deepEqual([mine(s, 'momiji').currentAttack, mine(s, 'shieko').currentAttack, mine(s, 'potechi').currentAttack], [2, 3, 2]);
    assert.equal(mine(s, 'momiji').canAttack, false, '攻撃権は使った');
    // 〈拳聖〉盞華: 攻撃時の 1 ダメージで攻撃の対象が倒れたら、戦闘は起きない（リーダーにも流さない）。攻撃権は使う
    s = setup({ mine: [boardCard('x1_senka_kensei', 'kensei')], theirs: [boardCard('c_sia', 'sia')] });
    s = attack(s, 'kensei', 'sia');
    assert.equal(theirs(s, 'sia'), undefined, 'しあ（体力 1）は攻撃時の効果で倒れた');
    assert.deepEqual(stats(mine(s, 'kensei')), [3, 4], '戦闘が無いので反撃も受けない');
    assert.equal(s.players.p2.hp, 20, 'リーダーにダメージは流れない');
    assert.equal(mine(s, 'kensei').attacksMade, 1);
    s = attack(s, 'kensei');
    assert.equal(s.players.p2.hp, 20, '攻撃権は戻らない');
    // 対象が生き残れば戦闘する（攻撃時の 1 ダメージ＋戦闘の 3 ダメージ）
    s = setup({ mine: [boardCard('x1_senka_kensei', 'kensei')], theirs: [boardCard('c_valkyrie', 'valk', { hasBarrier: false })] });
    s = attack(s, 'kensei', 'valk');
    assert.equal(theirs(s, 'valk').currentHealth, 2, '6 - 1 - 3');
    assert.equal(mine(s, 'kensei'), undefined, 'ヴァルキリーの反撃 6 で倒れる');
    // 〈拳聖〉盞華の超進化: バックハンドスマッシュ
    s = evolve(setup({ mine: [boardCard('x1_senka_kensei', 'kensei')] }), 'kensei', true);
    assert.deepEqual(handIds(s), ['TOKEN_BACKHAND_SMASH']);
    // 〈月下〉悠霞: 隠密は攻撃で外れ、攻撃時に 1 ダメージ（守護を無視してリーダーへ）
    s = setup({ mine: [boardCard('x1_yuka_gekka', 'gekka')], theirs: [boardCard('c_potechi', 'pote')] });
    s = attack(s, 'gekka');
    assert.equal(s.players.p2.hp, 18);
    assert.equal(theirs(s, 'pote').currentHealth, 2);
    assert.ok(!mine(s, 'gekka').passiveAbilities.includes('STEALTH'), '隠密は外れる');
    // 〈幻影〉遙: 〈影走り〉刹那を出す（元の刹那ではない）。攻撃時に 2 ダメージ
    h = handCard('x1_haruka_genei');
    s = play(setup({ theirs: [boardCard('c_tsubumaru', 'tb')], hand: [h] }), h.instanceId);
    assert.deepEqual(alive(s).map(c => c.defId), ['x1_haruka_genei', 'x1_setsuna_kagebashiri']);
    assert.ok(alive(s).every(c => c.passiveAbilities.includes('STEALTH')));
    s.players.p1.board.forEach(c => { c.canAttack = true; c.turnPlayed = -1; });
    s = attack(s, h.instanceId);
    assert.equal(theirs(s, 'tb').currentHealth, 1, 'つぶまる 3 - 2');
    assert.equal(s.players.p2.hp, 17);

    // ===== 4. 〈紅葉拳〉ユキで 8PP 21 点が出ない（Codex の手順）=====
    // 空の盤面・8PP・手札に元の盞華と〈紅葉拳〉ユキ 2 枚。盞華を出すとユキは 3-2=1 コストで、PP が残らず出せない
    const momiji1 = handCard('x1_yuki_momiji'), momiji2 = handCard('x1_yuki_momiji'), senka = handCard('c_senka_knuckler');
    s = setup({ hand: [senka, momiji1, momiji2], pp: 8, turn: 8 });
    s = play(s, senka.instanceId);
    assert.equal(s.players.p1.pp, 0);
    assert.deepEqual([handOf(s, momiji1.instanceId).cost, handOf(s, momiji2.instanceId).cost], [1, 1], '〈紅葉拳〉ユキは 1 コスト残る');
    const before = s;
    s = play(s, momiji1.instanceId);
    assert.equal(s.players.p1.board.filter(Boolean).length, 1, 'PP が足りず出せない');
    s = evolve(before, senka.instanceId, true);
    s = attack(s, senka.instanceId);
    s = attack(s, senka.instanceId);
    assert.equal(20 - s.players.p2.hp, 10, '超進化した盞華のダブル攻撃 5+5 = 10 点まで（21 点の即死は出ない）');

    // ===== 5. M5 ナックラーにする（〈師範〉白ツバキ） =====
    h = handCard('x1_white_tsubaki_shihan');
    s = play(setup({ mine: [boardCard('c_potechi', 'pote')], hand: [h] }), h.instanceId, 'pote');
    assert.ok(mine(s, 'pote').tags.includes('Knuckler'), 'ぽてちがナックラーになる');
    assert.deepEqual(stats(mine(s, 'pote')), [3, 4], '+1/+1');
    assert.equal(getCardDefinition('c_potechi').tags, undefined, '元の定義のタグは変わらない');
    assert.ok(!mine(s, 'pote').passiveAbilities.includes('STORM'), '元の盞華がいなければ疾走は無い');
    // 元の盞華がいれば疾走を得る。ただし攻撃済みなら攻撃権は戻らない
    h = handCard('x1_white_tsubaki_shihan');
    s = setup({ mine: [boardCard('c_senka_knuckler', 'senka_1'), boardCard('c_potechi', 'pote'), boardCard('c_mono', 'mono')], hand: [h] });
    s = attack(s, 'mono');
    assert.equal(s.players.p2.hp, 18);
    s = play(s, h.instanceId, 'mono');
    assert.ok(mine(s, 'mono').passiveAbilities.includes('STORM'), 'ナックラーになった時点で疾走');
    assert.equal(mine(s, 'mono').canAttack, false, '攻撃済みなので攻撃権は戻らない');
    s = attack(s, 'mono');
    assert.equal(s.players.p2.hp, 18, '2 回目は殴れない');
    // ナックラーになった後は手札のナックラー強化・〈紅葉拳〉ユキの対象。手札に戻ると付いたタグは消える
    h = handCard('x1_white_tsubaki_shihan'); h2 = handCard('x1_tsubumaru_osakini');
    s = play(setup({ mine: [boardCard('c_potechi', 'pote'), boardCard('x1_yuki_momiji', 'momiji')], hand: [h, h2] }), h.instanceId, 'pote');
    s = attack(s, 'momiji');
    assert.equal(mine(s, 'pote').currentAttack, 4, '〈紅葉拳〉ユキの攻撃時で +1');
    s = play(s, h2.instanceId, 'pote');
    assert.equal(handOf(s, 'pote').tags, undefined, '手札に戻るとナックラーではなくなる');
    // 味方がいない時は何も起きない（止まらない）
    h = handCard('x1_white_tsubaki_shihan');
    s = play(setup({ hand: [h] }), h.instanceId);
    assert.deepEqual(alive(s).map(c => c.defId), ['x1_white_tsubaki_shihan']);

    // ===== 6. M1 連携（6.0）: このカード自身は数えない・出た時にいた仲間だけ =====
    // 〈号令〉盞華: 他 2 体なら +1/+1 だけ、他 3 体なら突進も
    h = handCard('x1_senka_gourei');
    s = play(setup({ mine: [boardCard('c_potechi', 'a'), boardCard('c_mono', 'b')], hand: [h] }), h.instanceId);
    assert.deepEqual(stats(mine(s, 'a')), [3, 4]);
    assert.ok(!mine(s, 'a').passiveAbilities.includes('RUSH'), '連携 2 では突進なし');
    h = handCard('x1_senka_gourei');
    s = setup({ mine: [boardCard('c_potechi', 'a'), boardCard('c_mono', 'b'), boardCard('c_valkyrie', 'c', { hasBarrier: false })], hand: [h] });
    s = attack(s, 'b');
    s = play(s, h.instanceId);
    assert.ok(['a', 'b', 'c'].every(id => mine(s, id).passiveAbilities.includes('RUSH')), '連携 3 で突進');
    assert.ok(!mine(s, h.instanceId).passiveAbilities.includes('RUSH'), '自分は対象外');
    assert.equal(mine(s, 'b').canAttack, false, '攻撃済みの Mono は突進を得ても攻撃権は戻らない');
    // 同じファンファーレの前の効果で出たフォロワーは数えない（試験用のカード: 1 体出してから 連携 1）
    const probe = { ...handCard('c_bucchi'), triggers: [{ trigger: 'FANFARE', effects: [
        { type: 'SUMMON_CARD', targetCardId: 'c_manary' },
        { type: 'GRANT_PASSIVE', targetPassive: 'STORM', targetType: 'ALL_OTHER_FOLLOWERS', conditions: { allyCount: 1 } },
    ] }] };
    s = play(setup({ hand: [probe] }), probe.instanceId);
    assert.ok(!alive(s).find(c => c.defId === 'c_manary').passiveAbilities.includes('STORM'), '出た時に仲間 0 体なので連携 1 は出ない');
    // 〈指揮官〉あじゃ: 他の全員に守護。連携 2 で 1 体破壊
    h = handCard('x1_azya_shikikan');
    s = play(setup({ mine: [boardCard('c_mono', 'a')], theirs: [boardCard('c_yuki', 'e')], hand: [h] }), h.instanceId, 'e');
    assert.ok(mine(s, 'a').passiveAbilities.includes('WARD'));
    assert.ok(theirs(s, 'e'), '仲間 1 体では破壊しない');
    h = handCard('x1_azya_shikikan');
    s = play(setup({ mine: [boardCard('c_mono', 'a'), boardCard('c_sia', 'b')], theirs: [boardCard('c_yuki', 'e')], hand: [h] }), h.instanceId, 'e');
    assert.equal(theirs(s, 'e'), undefined, '仲間 2 体で破壊');
    assert.ok(mine(s, h.instanceId).passiveAbilities.includes('WARD'), '自身も守護');

    // ===== 7. M2 残夢（6.0）: 効果ごとに解決の直前の墓地。スペルは自身を除く =====
    // 影縫い: 墓地 5 なら 3 点、6 なら 5 点（どちらか片方だけ）
    for (const [grave, damage] of [[5, 3], [6, 5]]) {
        h = handCard('x1_haruka_kagenui');
        // ヴァルキリーのオーラは外す（オーラは相手の効果で選べない）
        s = play(setup({ theirs: [boardCard('c_valkyrie', 'valk', { hasBarrier: false, passiveAbilities: [] })], hand: [h], grave }), h.instanceId, 'valk');
        assert.equal(theirs(s, 'valk').currentHealth, 6 - damage, `影縫い: 墓地 ${grave} で ${damage} 点`);
    }
    // 〈墨流し〉Y: 墓地を 2 増やした後で判定（6 から出しても 8 になってドロー）。5 からなら 7 でドローしない
    for (const [grave, draws] of [[6, 1], [5, 0]]) {
        h = handCard('x1_y_suminagashi');
        s = setup({ hand: [h], grave });
        s.players.p1.deck = [handCard('c_mono')];
        s = play(s, h.instanceId);
        assert.equal(s.players.p1.graveyard.length, grave + 2);
        assert.equal(s.players.p1.hand.length, draws, `〈墨流し〉Y: 墓地 ${grave} → ${grave + 2} でドロー ${draws}`);
    }
    // 残夢は墓地を減らさない
    assert.equal(s.players.p1.graveyard.length, 7);
    // 〈墨染〉yoRuka: ファンファーレで破壊、ラストワードで墓地 +2、超進化は残夢 15 で相手全体 3
    h = handCard('x1_yoruka_sumizome');
    s = play(setup({ theirs: [boardCard('c_valkyrie', 'valk', { passiveAbilities: ['WARD', 'BARRIER'] })], hand: [h] }), h.instanceId, 'valk');
    assert.equal(theirs(s, 'valk'), undefined, '無条件で破壊');
    for (const [grave, hit] of [[14, false], [15, true]]) {
        s = setup({ mine: [boardCard('x1_yoruka_sumizome', 'sumi')], theirs: [boardCard('c_mono', 'm'), boardCard('c_ruiyu', 'r')], grave });
        s = evolve(s, 'sumi', true);
        assert.equal(theirs(s, 'm') === undefined, hit, `超進化: 墓地 ${grave}`);
        assert.equal(theirs(s, 'r').currentHealth, hit ? 2 : 5);
        assert.equal(s.players.p1.graveyard.length, grave, '残夢は墓地を減らさない');
    }
    s = setup({ mine: [boardCard('x1_yoruka_sumizome', 'sumi', { currentHealth: 1 })], theirs: [boardCard('c_mono', 'm')] });
    s = attack(s, 'sumi', 'm');
    assert.equal(s.players.p1.graveyard.length, 1 + 2, '倒れた本体 1 ＋ ラストワード 2');
    // 〈影走り〉刹那: 隠密・ラストワードで墓地 +1
    s = setup({ mine: [boardCard('x1_setsuna_kagebashiri', 'kage')], theirs: [boardCard('c_mono', 'm')] });
    s = attack(s, 'kage', 'm');
    assert.equal(s.players.p1.graveyard.length, 2);

    // ===== 8. M4 回復時（6.0）: 実際に 1 以上回復した 1 回の処理につき 1 回 =====
    // 〈晩酌〉ウララ: 米（1 回復）で +1/+1。満タンなら出ない
    h = handCard('TOKEN_RICE');
    s = play(setup({ mine: [boardCard('x1_urara_banshaku', 'urara')], hand: [h], hp: 15 }), h.instanceId);
    assert.deepEqual(stats(mine(s, 'urara')), [2, 4]);
    h = handCard('TOKEN_RICE');
    s = play(setup({ mine: [boardCard('x1_urara_banshaku', 'urara')], hand: [h], hp: 20 }), h.instanceId);
    assert.deepEqual(stats(mine(s, 'urara')), [1, 3], '満タンでは発動しない');
    // 大盛りごはん（3 回復）でも 1 回
    h = handCard('TOKEN_OOMORI_RICE');
    s = play(setup({ mine: [boardCard('x1_urara_banshaku', 'urara')], hand: [h], hp: 10 }), h.instanceId);
    assert.deepEqual(stats(mine(s, 'urara')), [2, 4], '3 回復でも 1 回');
    // 〈花見酒〉ルイ・ユー: 自身のファンファーレの回復でも出る。満タンなら出ない
    h = handCard('x1_ruiyu_hanamizake');
    s = play(setup({ hand: [h], hp: 15 }), h.instanceId);
    assert.deepEqual([s.players.p1.hp, s.players.p2.hp], [17, 19]);
    h = handCard('x1_ruiyu_hanamizake');
    s = play(setup({ hand: [h], hp: 20 }), h.instanceId);
    assert.equal(s.players.p2.hp, 20, '満タンでは発動しない');
    // 2 体並ぶと米 1 枚で 2 点（反応したフォロワーごと）
    h = handCard('TOKEN_RICE');
    s = play(setup({ mine: [boardCard('x1_ruiyu_hanamizake', 'r1'), boardCard('x1_ruiyu_hanamizake', 'r2')], hand: [h], hp: 10 }), h.instanceId);
    assert.equal(s.players.p2.hp, 18);
    // ターン終了時の回復（cyoriena）でも出る
    s = setup({ mine: [boardCard('c_cyoriena', 'cyo'), boardCard('x1_ruiyu_hanamizake', 'r1')], hp: 10 });
    s = resolveAll(gameReducer(s, { type: 'END_TURN', playerId: 'p1' }));
    assert.equal(s.players.p2.hp, 19);
    // 相手のリーダーの回復には反応しない
    h = handCard('TOKEN_RICE');
    s = setup({ mine: [boardCard('x1_ruiyu_hanamizake', 'r1')], hp: 10 });
    s.pendingEffects = [{ sourceCard: getCardDefinition('TOKEN_RICE'), sourcePlayerId: 'p2', effect: { type: 'HEAL_LEADER', value: 1, targetType: 'SELF' } }];
    s.players.p2.hp = 10;
    s = resolveAll(s);
    assert.deepEqual([s.players.p2.hp, s.players.p1.hp], [11, 10]);

    // ===== 9. 各カードの主な効果 =====
    // 〈狐面〉しゑこ: ラストワードでフリッカージャブ
    s = attack(setup({ mine: [boardCard('x1_shieko_kitsune', 'k')], theirs: [boardCard('c_mono', 'm')] }), 'k', 'm');
    assert.deepEqual(handIds(s), ['TOKEN_FLICKER_JAB']);
    // 〈狙撃手〉ぽてち: 守護・3 ダメージ
    h = handCard('x1_potechi_sogeki');
    s = play(setup({ theirs: [boardCard('c_ruiyu', 'r')], hand: [h] }), h.instanceId, 'r');
    assert.equal(theirs(s, 'r').currentHealth, 2);
    assert.ok(mine(s, h.instanceId).passiveAbilities.includes('WARD'));
    // お前たち、俺を守れ: +1/+2・守護・1 ドロー
    h = handCard('x1_azya_mamore');
    s = setup({ mine: [boardCard('c_mono', 'm')], hand: [h] });
    s.players.p1.deck = [handCard('c_mono')];
    s = play(s, h.instanceId, 'm');
    assert.deepEqual(stats(mine(s, 'm')), [3, 3]);
    assert.ok(mine(s, 'm').passiveAbilities.includes('WARD'));
    assert.equal(s.players.p1.hand.length, 1);
    // 〈豊作〉ゆうなぎ: 米 2 枚・進化で大盛りごはん
    h = handCard('x1_yunagi_hosaku');
    s = play(setup({ hand: [h] }), h.instanceId);
    assert.deepEqual(handIds(s), ['TOKEN_RICE', 'TOKEN_RICE']);
    s = evolve(setup({ mine: [boardCard('x1_yunagi_hosaku', 'y')] }), 'y');
    assert.deepEqual(handIds(s), ['TOKEN_OOMORI_RICE']);
    // 〈忠臣〉バルラ: 他の守護持ちだけ +0/+2
    h = handCard('x1_barura_chushin');
    s = play(setup({ mine: [boardCard('c_potechi', 'ward'), boardCard('c_mono', 'plain')], hand: [h] }), h.instanceId);
    assert.deepEqual([stats(mine(s, 'ward')), stats(mine(s, 'plain')), stats(mine(s, h.instanceId))], [[2, 5], [2, 1], [3, 4]]);
    // お先に失礼します: 戻す＋1 ドロー（戻ると〈ドラミング〉ゴリラのコストが下がる）
    h = handCard('x1_tsubumaru_osakini'); h2 = handCard('x1_gorilla_drumming');
    s = setup({ mine: [boardCard('c_dog', 'dog')], hand: [h, h2] });
    s.players.p1.deck = [handCard('c_mono')];
    s = play(s, h.instanceId, 'dog');
    assert.deepEqual(handIds(s).sort(), ['c_dog', 'c_mono', 'x1_gorilla_drumming'].sort());
    assert.equal(handOf(s, h2.instanceId).cost, 5, '味方が場を離れて 6→5');
    // 〈ドラミング〉ゴリラ: コンボ 3 以下は 3 ダメージ、コンボ 4 で破壊
    for (const [combo, destroyed] of [[2, false], [3, true]]) {
        h = handCard('x1_gorilla_drumming');
        s = setup({ theirs: [boardCard('c_valkyrie', 'valk', { hasBarrier: false, passiveAbilities: [] })], hand: [h] });
        s.players.p1.comboCount = combo; // このカードで +1
        s = play(s, h.instanceId, 'valk');
        if (destroyed) assert.equal(theirs(s, 'valk'), undefined, 'コンボ 4: 破壊');
        else assert.equal(theirs(s, 'valk').currentHealth, 3, 'コンボ 3: 3 ダメージだけ');
    }
    // 〈おかわり〉パンダ・〈錬金術師〉ありす: ランダム 2 ダメージ。ありすは進化で 1 ドロー
    for (const id of ['x1_panda_okawari', 'x1_alice_renkin']) {
        h = handCard(id);
        s = play(setup({ theirs: [boardCard('c_ruiyu', 'r')], hand: [h] }), h.instanceId);
        assert.equal(theirs(s, 'r').currentHealth, 3, id);
    }
    s = setup({ mine: [boardCard('x1_alice_renkin', 'al')] });
    s.players.p1.deck = [handCard('c_mono')];
    s = evolve(s, 'al');
    assert.equal(s.players.p1.hand.length, 1);
    // 〈突撃隊長〉イキリン: 他のハムチャンだけ +1/+1
    h = handCard('x1_ikirin_totsugeki');
    s = play(setup({ mine: [boardCard('TOKEN_HAMUCHAN', 'h1'), boardCard('c_mono', 'm')], hand: [h] }), h.instanceId);
    assert.deepEqual([stats(mine(s, 'h1')), stats(mine(s, 'm'))], [[2, 2], [2, 1]]);
    // 〈ハム王〉つぶまる: 3 体まで・1 枠残す・ハムチャン +1/+0。続けて〈突撃隊長〉イキリンが 10PP で成立（Codex の手順）
    h = handCard('x1_tsubumaru_hamuou'); h2 = handCard('x1_ikirin_totsugeki');
    s = play(setup({ hand: [h, h2], pp: 10 }), h.instanceId);
    let hams = alive(s).filter(c => c.defId === 'TOKEN_HAMUCHAN');
    assert.equal(hams.length, 3);
    assert.equal(alive(s).length, 4, '1 枠空いている');
    assert.ok(hams.every(c => c.currentAttack === 2 && c.currentHealth === 1), 'ハムチャン 2/1');
    assert.equal(s.players.p1.pp, 3);
    s = play(s, h2.instanceId);
    hams = alive(s).filter(c => c.defId === 'TOKEN_HAMUCHAN');
    assert.equal(alive(s).length, 5, 'イキリンが空けた 1 枠に出る');
    assert.ok(hams.every(c => c.currentAttack === 3 && c.currentHealth === 2), 'ハムチャン 3 体が 3/2');
    assert.equal(s.players.p1.pp, 0);
    // 場に 2 体いれば 1 体だけ出す
    h = handCard('x1_tsubumaru_hamuou');
    s = play(setup({ mine: [boardCard('c_mono', 'a'), boardCard('c_mono', 'b')], hand: [h] }), h.instanceId);
    assert.equal(alive(s).length, 4);
    // つぶまる（人の姿）の超進化の後なら、〈ハム王〉のハムチャンは全部疾走
    h = handCard('x1_tsubumaru_hamuou');
    s = hamStormBoard(); s.players.p1.hand = [h];
    s = play(s, h.instanceId);
    assert.ok(alive(s).filter(c => c.defId === 'TOKEN_HAMUCHAN').every(c => c.passiveAbilities.includes('STORM') && c.canAttack));
    // 〈足湯〉まなりー: 1 回復
    h = handCard('x1_manary_ashiyu');
    s = play(setup({ hand: [h], hp: 10 }), h.instanceId);
    assert.equal(s.players.p1.hp, 11);
    // 〈夜更かし〉つぶまる: 守護・ラストワードでハムチャンを手札に
    s = attack(setup({ mine: [boardCard('x1_tsubumaru_yofukashi', 'y', { currentHealth: 1 })], theirs: [boardCard('c_mono', 'm')] }), 'y', 'm');
    assert.deepEqual(handIds(s), ['TOKEN_HAMUCHAN']);
    // 〈ぶっち院〉ぶっちー: まなりー 1 体
    h = handCard('x1_bucchi_bucchiin');
    s = play(setup({ hand: [h] }), h.instanceId);
    assert.deepEqual(alive(s).map(c => c.defId), ['x1_bucchi_bucchiin', 'c_manary']);
    // 〈重装〉Mono: 4 ダメージ
    h = handCard('x1_mono_jusou');
    s = play(setup({ theirs: [boardCard('c_ruiyu', 'r')], hand: [h] }), h.instanceId, 'r');
    assert.equal(theirs(s, 'r').currentHealth, 1);
    // 〈雪中〉かすが: 守護・ラストワードで相手全体 2
    s = setup({ mine: [boardCard('x1_kasuga_setchu', 'k', { currentHealth: 1 })], theirs: [boardCard('c_mono', 'm'), boardCard('c_ruiyu', 'r')] });
    assert.ok(mine(s, 'k').passiveAbilities.includes('WARD'));
    s = attack(s, 'k', 'm');
    assert.equal(mine(s, 'k'), undefined, '反撃で倒れる');
    assert.equal(theirs(s, 'm'), undefined);
    assert.equal(theirs(s, 'r').currentHealth, 3, 'ラストワードで相手全体 2');
} finally {
    console.log = quiet;
}
console.log('check-x1-cards PASS');
