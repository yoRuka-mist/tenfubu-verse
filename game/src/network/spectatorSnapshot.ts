import type { BoardCard, Card, GameState, Player } from '../core/types';

export type SpectatorResultReason = 'normal' | 'surrender' | 'disconnect';

function publicCard(card: Card): Card {
    const { name, cost, type, attack, health, imageUrl, evolvedImageUrl, passiveAbilities } = card;
    return { id: name, name, cost, type, attack, health, imageUrl, evolvedImageUrl, passiveAbilities, description: '' };
}

function publicBoardCard(card: BoardCard) {
    // Runtime instance IDs may include the RNG seed or a card's original deck position.
    const {
        currentAttack, currentHealth, maxHealth, hasEvolved, hasBarrier, baseAttack, baseHealth
    } = card;
    return {
        ...publicCard(card), currentAttack, currentHealth, maxHealth,
        hasEvolved, hasBarrier, baseAttack, baseHealth
    };
}

function publicPlayer(player: Player) {
    const { name, class: playerClass, hp, maxHp, pp, maxPp, sep, leaderDamageShield, extraPpActive, comboCount } = player;
    return {
        name, class: playerClass, hp, maxHp, pp, maxPp, sep, leaderDamageShield, extraPpActive,
        // つぶまる: そのターンのコンボ数と、リーダー効果（ID だけ。説明文は送らない）
        comboCount: comboCount ?? 0,
        leaderEffects: (player.leaderEffects ?? []).map(effect => effect.id),
        handCount: player.hand.length,
        deckCount: player.deck.length,
        // Drop empty slots before any cap: a follower behind a null slot must still be shown.
        board: player.board.filter((card): card is BoardCard => !!card).map(publicBoardCard),
        graveyard: player.graveyard.map(card => card.name)
    };
}

// started: the engine keeps phase 'INIT' during play, so the host tells spectators explicitly
export function createSpectatorSnapshot(state: GameState, round: number, reason: SpectatorResultReason, started = true) {
    const { phase, turnCount, activePlayerId, winnerId, firstPlayerId } = state;
    return {
        round, started: started || Boolean(winnerId), phase, turnCount, activePlayerId, winnerId, firstPlayerId,
        reason: winnerId ? reason : undefined,
        players: { p1: publicPlayer(state.players.p1), p2: publicPlayer(state.players.p2) }
    };
}

export type SpectatorSnapshot = ReturnType<typeof createSpectatorSnapshot>;

export const MAX_SPECTATOR_HAND = 20;
export const MAX_SPECTATOR_BOARD = 5;
const MAX_GRAVEYARD = 60;
const MAX_NUMBER = 9999;
const MAX_TEXT = 40;
export const SPECTATOR_CLASSES: readonly string[] = ['SENKA', 'YORUKA', 'AJA', 'TSUBUMARU'] satisfies Player['class'][];
const MAX_LEADER_EFFECTS = 8;
const REASONS = ['normal', 'surrender', 'disconnect'];

const isRecord = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
const int = (value: unknown, max = MAX_NUMBER) => typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.trunc(value))) : 0;
const text = (value: unknown) => typeof value === 'string' ? value.slice(0, MAX_TEXT) : '';

// Only app-internal paths ("/cards/x.png") pass; "//host", "http:" and backslashes are dropped.
export function safeImagePath(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length > 200 || value[0] !== '/' || value[1] === '/') return undefined;
    return [...value].some(ch => ch === String.fromCharCode(92) || ch === ':' || ch <= ' ') ? undefined : value;
}

function cleanCard(raw: unknown) {
    if (!isRecord(raw)) return null;
    return {
        id: text(raw.name), name: text(raw.name), cost: int(raw.cost), type: raw.type === 'SPELL' ? 'SPELL' as const : 'FOLLOWER' as const,
        attack: int(raw.attack), health: int(raw.health), imageUrl: safeImagePath(raw.imageUrl), evolvedImageUrl: safeImagePath(raw.evolvedImageUrl),
        passiveAbilities: Array.isArray(raw.passiveAbilities) ? raw.passiveAbilities.slice(0, 12).map(text) as any[] : undefined,
        description: '',
        currentAttack: int(raw.currentAttack), currentHealth: int(raw.currentHealth), maxHealth: int(raw.maxHealth),
        hasEvolved: raw.hasEvolved === true, hasBarrier: raw.hasBarrier === true,
        baseAttack: int(raw.baseAttack), baseHealth: int(raw.baseHealth)
    };
}

function cleanPlayer(raw: unknown) {
    if (!isRecord(raw) || !Array.isArray(raw.board) || !Array.isArray(raw.graveyard)) return undefined;
    return {
        name: text(raw.name), class: (SPECTATOR_CLASSES.includes(raw.class) ? raw.class : 'SENKA') as Player['class'],
        hp: int(raw.hp), maxHp: int(raw.maxHp), pp: int(raw.pp), maxPp: int(raw.maxPp), sep: int(raw.sep),
        leaderDamageShield: raw.leaderDamageShield === true, extraPpActive: raw.extraPpActive === true,
        comboCount: int(raw.comboCount, 99),
        leaderEffects: Array.isArray(raw.leaderEffects) ? raw.leaderEffects.slice(0, MAX_LEADER_EFFECTS).map(text) : [],
        handCount: int(raw.handCount, MAX_SPECTATOR_HAND), deckCount: int(raw.deckCount, 60),
        board: raw.board.filter(isRecord).slice(0, MAX_SPECTATOR_BOARD).map(cleanCard),
        graveyard: raw.graveyard.slice(0, MAX_GRAVEYARD).map(text)
    };
}

// Relays are third-party browsers: never trust or forward a snapshot before clamping it.
export function sanitizeSpectatorSnapshot(raw: unknown): SpectatorSnapshot | undefined {
    if (!isRecord(raw) || !isRecord(raw.players)) return undefined;
    const p1 = cleanPlayer(raw.players.p1);
    const p2 = cleanPlayer(raw.players.p2);
    if (!p1 || !p2) return undefined;
    const id = (value: unknown) => value === 'p1' || value === 'p2' ? value : undefined;
    return {
        round: int(raw.round, 1_000_000), started: raw.started === true, phase: text(raw.phase) as GameState['phase'],
        turnCount: int(raw.turnCount, 1000), activePlayerId: id(raw.activePlayerId) as any, winnerId: id(raw.winnerId) as any,
        firstPlayerId: id(raw.firstPlayerId) as any, reason: REASONS.includes(raw.reason) ? raw.reason : undefined,
        players: { p1, p2 }
    } as SpectatorSnapshot;
}
