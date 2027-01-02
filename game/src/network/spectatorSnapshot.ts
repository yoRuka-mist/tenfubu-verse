// 拡張子付き: scripts/check-*.mjs が node でそのまま読み込むため
import { sanitizeMatchLook, type MatchLook } from '../core/looks.ts';
import { getCardDefinition } from '../core/engine.ts';
import { isAttackFxId, isCutFx, type AttackFxId } from '../fx/attackFx.ts';
import { isLeaderFrameId, type LeaderFrameId } from '../core/leaderFrames.ts';
import type { BoardCard, Card, GameState, Player } from '../core/types';

export type SpectatorResultReason = 'normal' | 'surrender' | 'disconnect' | 'deckout';

// v2: 盤面の別名・攻撃/進化の状態・ログ末尾・（部屋の設定で）手札を足した写し
export const SPECTATOR_SNAPSHOT_VERSION = 2;
export const MAX_SPECTATOR_LOGS = 30;
const MAX_LOG_TEXT = 120;
// 墓地は枚数と、新しい方からこの枚数の名前だけ送る（長い試合・名前の長い拡張カードで写しが膨らまないように）
export const MAX_SPECTATOR_GRAVEYARD = 10;
// 写し 1 通の UTF-8 の目安。超えそうならログを古い方から削る。
// 送受信の本当の上限ではない（PeerJS の既定 binary は 16300 バイトごとに分けて送り、受け手で組み直す）が、
// 1 通が 16300 を超えると分割が要り、json の送り方に変えると送れなくなるので、余裕を持ってこの大きさに抑える
export const SPECTATOR_SNAPSHOT_BYTE_BUDGET = 8 * 1024;

// 本物の instanceId / card.id には乱数の種（token_${rngSeed}_…）と山札の位置（${playerId}_c${n}）が入る。
// 観戦者へは試合ごとの通し番号の別名（c1, c2…）だけを渡す。ハッシュにしない（種は 32 ビットで総当たりできる）。
export type SpectatorAlias = (key: string) => string;

export function createSpectatorAliases(): SpectatorAlias {
    const table = new Map<string, string>();
    return key => {
        let alias = table.get(key);
        if (!alias) {
            alias = `c${table.size + 1}`;
            table.set(key, alias);
        }
        return alias;
    };
}

const cardKey = (card: Card) => card.instanceId ?? card.id;

export interface SpectatorHandCard { alias: string; name: string; cost: number }

function publicHandCard(card: Card, alias: SpectatorAlias): SpectatorHandCard {
    return { alias: alias(cardKey(card)), name: card.name, cost: card.cost };
}

// 手札を見せない部屋では、ログからも手札に入ったカードの名前を消す
const HAND_LOG_RULES: [RegExp, string][] = [
    [/^(.+?) は .+? を手札に加えた.*$/, '$1 はカードを手札に加えた']
];
// 手札の中で起きた変化（手札で働く効果）の行は丸ごと消す。名前を伏せても、起きた事と時刻から持っているカードを推測できる
const HAND_LOG_DROP: RegExp[] = [
    /^.+? のコストが\d+下がった（手札で働く）$/
];

/** 見せない部屋へ送るログの 1 行。行ごと消す時は null */
export function redactHandLog(line: string): string | null {
    if (HAND_LOG_DROP.some(pattern => pattern.test(line))) return null;
    for (const [pattern, replacement] of HAND_LOG_RULES) {
        if (pattern.test(line)) return line.replace(pattern, replacement);
    }
    return line;
}

// 盤面のカードは名前と今の値だけ送る。絵・元の攻撃力などは受け取った側が定義（getCardDefinition）から組み直す
function publicBoardCard(card: BoardCard, alias: SpectatorAlias) {
    // Runtime instance IDs may include the RNG seed or a card's original deck position.
    const {
        name, cost, passiveAbilities, currentAttack, currentHealth, maxHealth, hasEvolved, hasBarrier, baseAttack, baseHealth,
        canAttack, attacksMade, turnPlayed, hadStealth
    } = card;
    return {
        alias: alias(cardKey(card)), name, cost, passiveAbilities, currentAttack, currentHealth, maxHealth,
        hasEvolved, hasBarrier, baseAttack, baseHealth, canAttack, attacksMade, turnPlayed, hadStealth,
        ...(card.immuneToEffects ? { immuneToEffects: true } : {}),
        ...(card.selfEvolved ? { selfEvolved: card.selfEvolved } : {})
    };
}

function publicPlayer(player: Player, alias: SpectatorAlias, handsVisible: boolean, leaderFrame?: LeaderFrameId, look?: MatchLook) {
    const { name, class: playerClass, hp, maxHp, pp, maxPp, sep, leaderDamageShield, extraPpActive, comboCount } = player;
    return {
        name, class: playerClass, hp, maxHp, pp, maxPp, sep, leaderDamageShield, extraPpActive,
        ...(leaderFrame && isLeaderFrameId(leaderFrame) ? { leaderFrame } : {}),
        ...(look && Object.keys(look).length > 0 ? { look } : {}),
        // つぶまる: そのターンのコンボ数・ハムチャン累計と、リーダー効果（ID だけ。説明文は送らない）
        comboCount: comboCount ?? 0,
        hamuchanSummonedCount: player.hamuchanSummonedCount ?? 0,
        leaderEffects: (player.leaderEffects ?? []).map(effect => effect.id),
        evolutionsUsed: player.evolutionsUsed ?? 0,
        canEvolveThisTurn: player.canEvolveThisTurn === true,
        extraPpUsedEarly: player.extraPpUsedEarly === true,
        extraPpUsedLate: player.extraPpUsedLate === true,
        handCount: player.hand.length,
        // 見せない部屋では中身を作らない（別名も振らない。盤面か FX に出た時に初めて振る）
        hand: handsVisible ? player.hand.slice(0, MAX_SPECTATOR_HAND).map(card => publicHandCard(card, alias)) : undefined,
        deckCount: player.deck.length,
        // Drop empty slots before any cap: a follower behind a null slot must still be shown.
        board: player.board.filter((card): card is BoardCard => !!card).map(card => publicBoardCard(card, alias)),
        graveyardCount: player.graveyard.length,
        graveyard: player.graveyard.slice(-MAX_SPECTATOR_GRAVEYARD).map(card => card.name)
    };
}

export interface SpectatorSnapshotOptions {
    /** ハブの別名表。省略すると写しごとに新しい表（検査用） */
    alias?: SpectatorAlias;
    /** 部屋の設定「観戦者に手札を見せる」 */
    handsVisible?: boolean;
    /** 対戦者それぞれの装備中リーダー枠 */
    frames?: { p1?: LeaderFrameId; p2?: LeaderFrameId };
    /** 対戦者それぞれのバナー・アイコン・スリーブ */
    looks?: { p1?: MatchLook; p2?: MatchLook };
}

export interface SpectatorSetHpEvent { seq: number; target: string }
const MAX_SPECTATOR_SET_HP_EVENTS = 8;

// started: the engine keeps phase 'INIT' during play, so the host tells spectators explicitly
export function createSpectatorSnapshot(
    state: GameState, round: number, reason: SpectatorResultReason, started = true,
    { alias = createSpectatorAliases(), handsVisible = false, frames, looks }: SpectatorSnapshotOptions = {}
) {
    const { phase, turnCount, activePlayerId, winnerId, firstPlayerId } = state;
    // rngSeed・lastHash・pendingEffects・netOutbox・山札の中身は入れない
    // 消す行を先に消してから末尾を取る（消した分だけ表示の範囲がずれて、何かあったと分からないように）
    const logs = (state.logs ?? [])
        .map(line => handsVisible ? line : redactHandLog(line))
        .filter((line): line is string => line !== null)
        .slice(-MAX_SPECTATOR_LOGS)
        .map(line => line.slice(0, MAX_LOG_TEXT));
    const players = {
        p1: publicPlayer(state.players.p1, alias, handsVisible, frames?.p1, looks?.p1),
        p2: publicPlayer(state.players.p2, alias, handsVisible, frames?.p2, looks?.p2)
    };
    // 盤面に現存するカードの SET_HP 減少だけを匿名別名で渡す（未公開カードへの新規別名発行を防ぐ）
    const liveBoardIds = new Set<string>();
    for (const card of [...state.players.p1.board, ...state.players.p2.board]) {
        if (card?.instanceId) liveBoardIds.add(card.instanceId);
    }
    const setHpEvents: SpectatorSetHpEvent[] = (state.statFxEvents ?? [])
        .filter(ev => ev.reason === 'SET_HP' && ev.hpDelta < 0 && liveBoardIds.has(ev.targetInstanceId))
        .slice(-MAX_SPECTATOR_SET_HP_EVENTS)
        .map(ev => ({ seq: ev.seq, target: alias(ev.targetInstanceId) }));
    const snapshot = {
        v: SPECTATOR_SNAPSHOT_VERSION, handsVisible,
        round, started: started || Boolean(winnerId), phase, turnCount, activePlayerId, winnerId, firstPlayerId,
        reason: winnerId ? reason : undefined,
        players,
        logs,
        ...(setHpEvents.length ? { setHpEvents } : {})
    };
    // 目安を超えたら古いログから削る（ログ 1 行は JSON で「"…",」の分だけ減る）
    let bytes = utf8Bytes(JSON.stringify(snapshot));
    while (bytes > SPECTATOR_SNAPSHOT_BYTE_BUDGET && logs.length > 0) {
        bytes -= utf8Bytes(JSON.stringify(logs.shift())) + 1;
    }
    return snapshot;
}

const utf8Encoder = new TextEncoder();
const utf8Bytes = (value: string) => utf8Encoder.encode(value).byteLength;

/** ホストが送る形（中継・画面は sanitizeSpectatorSnapshot を通した SpectatorSnapshot を使う） */
export type SpectatorWireSnapshot = ReturnType<typeof createSpectatorSnapshot>;

export const MAX_SPECTATOR_HAND = 20;
export const MAX_SPECTATOR_BOARD = 5;
const MAX_GRAVEYARD = 60;
const MAX_NUMBER = 9999;
const MAX_TEXT = 40;
export const SPECTATOR_CLASSES: readonly string[] = ['SENKA', 'YORUKA', 'AJA', 'TSUBUMARU', 'GENEI'] satisfies Player['class'][];
const MAX_LEADER_EFFECTS = 8;
const REASONS = ['normal', 'surrender', 'disconnect', 'deckout'];

const isRecord = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
const int = (value: unknown, max = MAX_NUMBER) => typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.trunc(value))) : 0;
const text = (value: unknown) => typeof value === 'string' ? value.slice(0, MAX_TEXT) : '';

// Only app-internal paths ("/cards/x.webp") pass; "//host", "http:" and backslashes are dropped.
export function safeImagePath(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length > 200 || value[0] !== '/' || value[1] === '/') return undefined;
    return [...value].some(ch => ch === String.fromCharCode(92) || ch === ':' || ch <= ' ') ? undefined : value;
}

const ALIAS_PATTERN = /^c\d{1,6}$/;
const cleanAlias = (value: unknown) => typeof value === 'string' && ALIAS_PATTERN.test(value) ? value : undefined;
const playerId = (value: unknown) => value === 'p1' || value === 'p2' ? value : undefined;

// 名前でカードの定義を引く（ID では引かない）。定義に無い名前は名前だけのカードになる
function definitionByName(name: string): Card | undefined {
    const definition = name ? getCardDefinition(name) : undefined;
    return definition?.name === name ? definition : undefined;
}

function cleanCard(raw: unknown) {
    if (!isRecord(raw)) return null;
    const name = text(raw.name);
    const definition = definitionByName(name);
    return {
        id: name, name, cost: int(raw.cost), type: (definition?.type ?? (raw.type === 'SPELL' ? 'SPELL' : 'FOLLOWER')) as Card['type'],
        attack: definition?.attack ?? int(raw.attack), health: definition?.health ?? int(raw.health),
        imageUrl: safeImagePath(definition?.imageUrl) ?? safeImagePath(raw.imageUrl),
        evolvedImageUrl: safeImagePath(definition?.evolvedImageUrl) ?? safeImagePath(raw.evolvedImageUrl),
        attackEffectType: definition?.attackEffectType,
        passiveAbilities: Array.isArray(raw.passiveAbilities) ? raw.passiveAbilities.slice(0, 12).map(text) as any[] : undefined,
        description: '',
        alias: cleanAlias(raw.alias),
        currentAttack: int(raw.currentAttack), currentHealth: int(raw.currentHealth), maxHealth: int(raw.maxHealth),
        hasEvolved: raw.hasEvolved === true, hasBarrier: raw.hasBarrier === true,
        baseAttack: typeof raw.baseAttack === 'number' ? int(raw.baseAttack) : undefined,
        baseHealth: typeof raw.baseHealth === 'number' ? int(raw.baseHealth) : undefined,
        canAttack: raw.canAttack === true, attacksMade: int(raw.attacksMade, 9), turnPlayed: int(raw.turnPlayed, 1000),
        hadStealth: raw.hadStealth === true,
        ...(raw.immuneToEffects === true ? { immuneToEffects: true } : {}),
        ...(raw.selfEvolved === 'EVOLVE' || raw.selfEvolved === 'SUPER_EVOLVE' ? { selfEvolved: raw.selfEvolved } : {})
    };
}

function cleanHandCard(raw: Record<string, any>): SpectatorHandCard {
    return { alias: cleanAlias(raw.alias) ?? '', name: text(raw.name), cost: int(raw.cost, 99) };
}

function cleanPlayer(raw: unknown, handsVisible: boolean) {
    if (!isRecord(raw) || !Array.isArray(raw.board) || !Array.isArray(raw.graveyard)) return undefined;
    return {
        name: text(raw.name), class: (SPECTATOR_CLASSES.includes(raw.class) ? raw.class : 'SENKA') as Player['class'],
        ...(isLeaderFrameId(raw.leaderFrame) ? { leaderFrame: raw.leaderFrame as LeaderFrameId } : {}),
        ...(isRecord(raw.look) ? { look: sanitizeMatchLook(raw.look) } : {}),
        hp: int(raw.hp), maxHp: int(raw.maxHp), pp: int(raw.pp), maxPp: int(raw.maxPp), sep: int(raw.sep),
        leaderDamageShield: raw.leaderDamageShield === true, extraPpActive: raw.extraPpActive === true,
        comboCount: int(raw.comboCount, 99),
        hamuchanSummonedCount: int(raw.hamuchanSummonedCount, 999),
        leaderEffects: Array.isArray(raw.leaderEffects) ? raw.leaderEffects.slice(0, MAX_LEADER_EFFECTS).map(text) : [],
        evolutionsUsed: int(raw.evolutionsUsed, 9), canEvolveThisTurn: raw.canEvolveThisTurn === true,
        extraPpUsedEarly: raw.extraPpUsedEarly === true, extraPpUsedLate: raw.extraPpUsedLate === true,
        handCount: int(raw.handCount, MAX_SPECTATOR_HAND),
        // 見せない部屋の写しに手札が付いていても転送しない
        hand: handsVisible && Array.isArray(raw.hand)
            ? raw.hand.filter(isRecord).slice(0, MAX_SPECTATOR_HAND).map(cleanHandCard) : undefined,
        deckCount: int(raw.deckCount, 60),
        board: raw.board.filter(isRecord).slice(0, MAX_SPECTATOR_BOARD).map(cleanCard),
        // 墓地の枚数（無い古い写しは名前の数）と、新しい方の名前
        graveyardCount: int(typeof raw.graveyardCount === 'number' ? raw.graveyardCount : raw.graveyard.length, 999),
        graveyard: raw.graveyard.slice(-MAX_GRAVEYARD).map(text)
    };
}

export type SpectatorPlayer = NonNullable<ReturnType<typeof cleanPlayer>>;
export type SpectatorSnapshot = NonNullable<ReturnType<typeof sanitizeSpectatorSnapshot>>;

// Relays are third-party browsers: never trust or forward a snapshot before clamping it.
export function sanitizeSpectatorSnapshot(raw: unknown) {
    if (!isRecord(raw) || !isRecord(raw.players)) return undefined;
    const handsVisible = raw.handsVisible === true;
    const p1 = cleanPlayer(raw.players.p1, handsVisible);
    const p2 = cleanPlayer(raw.players.p2, handsVisible);
    if (!p1 || !p2) return undefined;
    const liveAliases = new Set<string>();
    for (const side of [p1, p2]) {
        for (const card of side.board) {
            if (card?.alias) liveAliases.add(card.alias);
        }
    }
    const seenSeq = new Set<number>();
    const setHpEvents: SpectatorSetHpEvent[] = Array.isArray(raw.setHpEvents)
        ? raw.setHpEvents
            .filter(isRecord)
            .map(item => ({ seq: int(item.seq, 1_000_000), target: cleanAlias(item.target) }))
            .filter((item): item is SpectatorSetHpEvent => item.seq > 0 && !!item.target && liveAliases.has(item.target))
            .sort((a, b) => a.seq - b.seq)
            .filter(item => seenSeq.has(item.seq) ? false : (seenSeq.add(item.seq), true))
            .slice(-MAX_SPECTATOR_SET_HP_EVENTS)
        : [];
    return {
        v: int(raw.v, 99), handsVisible,
        round: int(raw.round, 1_000_000), started: raw.started === true, phase: text(raw.phase) as GameState['phase'],
        turnCount: int(raw.turnCount, 1000), activePlayerId: playerId(raw.activePlayerId) as string, winnerId: playerId(raw.winnerId) as string | undefined,
        firstPlayerId: playerId(raw.firstPlayerId) as string, reason: (REASONS.includes(raw.reason) ? raw.reason : undefined) as SpectatorResultReason | undefined,
        players: { p1, p2 },
        logs: Array.isArray(raw.logs)
            ? raw.logs.filter((line): line is string => typeof line === 'string').slice(-MAX_SPECTATOR_LOGS).map(line => line.slice(0, MAX_LOG_TEXT))
            : [],
        setHpEvents: setHpEvents.length ? setHpEvents : undefined
    };
}

// ===== 演出の出来事（SPECTATE_FX）: 写しの差分では分からない攻撃・プレイ・進化・効果 =====

export const SPECTATOR_EFFECT_TYPES = [
    'SLASH', 'FIREBALL', 'LIGHTNING', 'IMPACT', 'SHOT', 'SUMI', 'WATER', 'RAY', 'ICE', 'THUNDER', 'FIRE', 'BLUE_FIRE', 'HEAL', 'BUFF'
] as const;
export type SpectatorEffectType = typeof SPECTATOR_EFFECT_TYPES[number];
type Pid = 'p1' | 'p2';

export type SpectatorFx =
    | {
        kind: 'attack'; pid: Pid; attacker: string; targetIsLeader: boolean; target?: string;
        effectType?: SpectatorEffectType; power: number; counterEffectType?: SpectatorEffectType;
        /** 新しい種類のエフェクト（古い版は読まずに effectType を出す） */
        fx?: AttackFxId; counterFx?: AttackFxId
    }
    | { kind: 'play'; pid: Pid; card: SpectatorHandCard & { type: 'FOLLOWER' | 'SPELL' }; targetBoardIndex?: number }
    | { kind: 'evolve'; pid: Pid; card: string; useSep: boolean }
    | {
        kind: 'effect'; effectType: SpectatorEffectType; targetPid: Pid; targetIndex: number; target?: string;
        buff?: { atk: number; hp: number }; fx?: AttackFxId
    };

// ホストが手元の値（本物の instanceId・カード）で渡す形。ハブが別名に置き換えて SpectatorFx にする
export type SpectatorFxSource =
    | {
        kind: 'attack'; pid: string; attackerInstanceId?: string; targetIsLeader: boolean; targetInstanceId?: string;
        effectType?: string; power: number; counterEffectType?: string | null; fx?: string; counterFx?: string
    }
    | { kind: 'play'; pid: string; card: Card | undefined; targetBoardIndex?: number }
    | { kind: 'evolve'; pid: string; instanceId?: string; useSep: boolean }
    | {
        kind: 'effect'; effectType: string; targetPid: string; targetIndex?: number; targetInstanceId?: string;
        buff?: { atk: number; hp: number }; fx?: string
    };

const effectType = (value: unknown) =>
    (SPECTATOR_EFFECT_TYPES as readonly unknown[]).includes(value) ? value as SpectatorEffectType : undefined;
/** 新しい種類のエフェクトの欄（知っている ID の時だけ付ける。無い時は欄ごと付けない） */
const fxField = (key: 'fx' | 'counterFx', value: unknown) => (isAttackFxId(value) || isCutFx(value) ? { [key]: value } : {});
const signed = (value: unknown, max = 99) => typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(-max, Math.trunc(value))) : 0;
// -1 はリーダー
const slot = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_SPECTATOR_BOARD ? value : -1;

/** 本物の ID を別名に置き換える。送れない（ID が無い・種類が許可外）時は undefined */
export function createSpectatorFx(source: SpectatorFxSource, toAlias: SpectatorAlias): SpectatorFx | undefined {
    const pid = (value: string) => playerId(value);
    const aliasOf = (instanceId?: string) => instanceId ? toAlias(instanceId) : undefined;
    switch (source.kind) {
        case 'attack': {
            const p = pid(source.pid);
            if (!p || !source.attackerInstanceId || (!source.targetIsLeader && !source.targetInstanceId)) return;
            return {
                kind: 'attack', pid: p, attacker: toAlias(source.attackerInstanceId), targetIsLeader: source.targetIsLeader,
                target: source.targetIsLeader ? undefined : aliasOf(source.targetInstanceId),
                effectType: effectType(source.effectType), power: int(source.power, 99),
                counterEffectType: effectType(source.counterEffectType),
                ...fxField('fx', source.fx), ...fxField('counterFx', source.counterFx)
            };
        }
        case 'play': {
            const p = pid(source.pid);
            const card = source.card;
            if (!p || !card || typeof card.name !== 'string') return;
            return {
                kind: 'play', pid: p,
                card: { ...publicHandCard(card, toAlias), type: card.type === 'SPELL' ? 'SPELL' : 'FOLLOWER' },
                targetBoardIndex: typeof source.targetBoardIndex === 'number' ? slot(source.targetBoardIndex) : undefined
            };
        }
        case 'evolve': {
            const p = pid(source.pid);
            if (!p || !source.instanceId) return;
            return { kind: 'evolve', pid: p, card: toAlias(source.instanceId), useSep: source.useSep === true };
        }
        case 'effect': {
            const p = pid(source.targetPid);
            const type = effectType(source.effectType);
            if (!p || !type) return;
            return {
                kind: 'effect', effectType: type, targetPid: p, targetIndex: slot(source.targetIndex),
                target: aliasOf(source.targetInstanceId),
                buff: source.buff ? { atk: signed(source.buff.atk), hp: signed(source.buff.hp) } : undefined,
                ...fxField('fx', source.fx)
            };
        }
    }
}

/** 中継から来た出来事を許可リストで組み直す。おかしな物は undefined（捨てる） */
export function sanitizeSpectatorFx(raw: unknown): SpectatorFx | undefined {
    if (!isRecord(raw)) return;
    switch (raw.kind) {
        case 'attack': {
            const p = playerId(raw.pid);
            const attacker = cleanAlias(raw.attacker);
            if (!p || !attacker) return;
            const targetIsLeader = raw.targetIsLeader === true;
            const target = targetIsLeader ? undefined : cleanAlias(raw.target);
            if (!targetIsLeader && !target) return;
            return {
                kind: 'attack', pid: p, attacker, targetIsLeader, target,
                effectType: effectType(raw.effectType), power: int(raw.power, 99), counterEffectType: effectType(raw.counterEffectType),
                ...fxField('fx', raw.fx), ...fxField('counterFx', raw.counterFx)
            };
        }
        case 'play': {
            const p = playerId(raw.pid);
            if (!p || !isRecord(raw.card)) return;
            const card = cleanHandCard(raw.card);
            if (!card.alias || !card.name) return;
            return {
                kind: 'play', pid: p, card: { ...card, type: raw.card.type === 'SPELL' ? 'SPELL' : 'FOLLOWER' },
                targetBoardIndex: typeof raw.targetBoardIndex === 'number' ? slot(raw.targetBoardIndex) : undefined
            };
        }
        case 'evolve': {
            const p = playerId(raw.pid);
            const card = cleanAlias(raw.card);
            if (!p || !card) return;
            return { kind: 'evolve', pid: p, card, useSep: raw.useSep === true };
        }
        case 'effect': {
            const p = playerId(raw.targetPid);
            const type = effectType(raw.effectType);
            if (!p || !type) return;
            return {
                kind: 'effect', effectType: type, targetPid: p, targetIndex: slot(raw.targetIndex), target: cleanAlias(raw.target),
                buff: isRecord(raw.buff) ? { atk: signed(raw.buff.atk), hp: signed(raw.buff.hp) } : undefined,
                ...fxField('fx', raw.fx)
            };
        }
        default:
            return;
    }
}

/** 出来事が指す別名（中継で「知らない別名」を確かめる用）。play のカードは新しく出る物なので含めない */
export function spectatorFxAliases(fx: SpectatorFx): string[] {
    switch (fx.kind) {
        case 'attack': return fx.target ? [fx.attacker, fx.target] : [fx.attacker];
        case 'evolve': return [fx.card];
        case 'effect': return fx.target ? [fx.target] : [];
        case 'play': return [];
    }
}

// 出来事は 1 秒 40 件まで。超えた分は捨てる（中継が送りつけてきても下流と画面を守る）
export const MAX_SPECTATOR_FX_PER_SECOND = 40;
const MAX_KNOWN_ALIASES = 2_000;

/** 中継の関所: 写しに出た別名を覚え、数の上限・形・知らない別名を確かめてから出来事を通す */
export function createSpectatorFxGate() {
    let known = new Set<string>();
    let round: number | undefined;
    let windowStart = -Infinity;
    let inWindow = 0;
    return {
        remember(snapshot: SpectatorSnapshot): void {
            if (snapshot.round !== round || known.size > MAX_KNOWN_ALIASES) {
                round = snapshot.round;
                known = new Set();
            }
            for (const player of [snapshot.players.p1, snapshot.players.p2]) {
                for (const card of [...player.board, ...(player.hand ?? [])]) {
                    if (card?.alias) known.add(card.alias);
                }
            }
        },
        accept(raw: unknown, now = Date.now()): SpectatorFx | undefined {
            if (now - windowStart >= 1_000) {
                windowStart = now;
                inWindow = 0;
            }
            if (++inWindow > MAX_SPECTATOR_FX_PER_SECOND) return;
            const fx = sanitizeSpectatorFx(raw);
            if (!fx || !spectatorFxAliases(fx).every(alias => known.has(alias))) return;
            // 出たばかりのカードは次の写しより先に攻撃・進化の対象になり得る
            if (fx.kind === 'play') known.add(fx.card.alias);
            return fx;
        }
    };
}
