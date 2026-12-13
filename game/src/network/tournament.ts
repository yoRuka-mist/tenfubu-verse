// トーナメントの表（組み合わせ・勝ち上がり・不戦勝・優勝）と、大会の通信のメッセージの形と検証。
// 通信も画面も持たない純粋なロジック（scripts/check-tournament.mjs が node でそのまま読み込む）
import type { ClassType } from '../core/types';

export type TournamentSize = 4 | 8;
export const TOURNAMENT_SIZES: readonly TournamentSize[] = [4, 8];
export const TOURNAMENT_NAME_MAX = 20;
const CLASSES: readonly string[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'] satisfies ClassType[];
// 試合番号の上限（8 人で 0〜6）
const MAX_MATCH = 8 - 2;

export interface TournamentEntrant { id: string; name: string; class: ClassType }

/** 1 試合。a が表の左（部屋のホスト）、b が右。walkover は不戦勝 */
export interface TournamentMatch { a: string | null; b: string | null; winner: string | null; walkover: boolean }

/**
 * 表。matches は 1 回戦の左から順に、2 回戦、…、決勝（最後）。
 * 試合 i の勝者は試合 size/2 + floor(i/2) の i%2 の側（0 なら左）へ上がる
 */
export interface Bracket {
    size: TournamentSize;
    entrants: TournamentEntrant[];
    matches: TournamentMatch[];
    /** 抜けた人（不戦敗） */
    withdrawn: string[];
}

export const isTournamentSize = (value: unknown): value is TournamentSize => value === 4 || value === 8;

export function roundCount(size: TournamentSize): number {
    return size === 4 ? 2 : 3;
}

/** 試合の回戦（1 から） */
export function matchRound(size: TournamentSize, index: number): number {
    let start = 0;
    for (let round = 1, count = size / 2; count >= 1; round++, count /= 2) {
        if (index < start + count) return round;
        start += count;
    }
    return roundCount(size);
}

export function parentOf(size: TournamentSize, index: number): number | undefined {
    return index >= size - 2 ? undefined : size / 2 + Math.floor(index / 2);
}

/** 開始時にランダムに組む */
export function createBracket(entrants: TournamentEntrant[], random: () => number = Math.random): Bracket {
    const size = entrants.length;
    if (!isTournamentSize(size)) throw new Error(`大会の人数は 4 か 8: ${size}`);
    if (new Set(entrants.map(e => e.id)).size !== size) throw new Error('同じ参加者が 2 回');
    const order = entrants.map(e => ({ ...e }));
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const matches: TournamentMatch[] = Array.from({ length: size - 1 }, (_, i) => ({
        a: i < size / 2 ? order[i * 2].id : null,
        b: i < size / 2 ? order[i * 2 + 1].id : null,
        winner: null,
        walkover: false
    }));
    return { size, entrants: order, matches, withdrawn: [] };
}

/** 次の試合（左から、1 回戦から）。両方の選手がそろって未決着の最初の試合 */
export function nextMatch(bracket: Bracket): number | undefined {
    const index = bracket.matches.findIndex(m => m.a !== null && m.b !== null && m.winner === null);
    return index < 0 ? undefined : index;
}

export function championOf(bracket: Bracket): string | undefined {
    return bracket.matches[bracket.size - 2]?.winner ?? undefined;
}

function clone(bracket: Bracket): Bracket {
    return { ...bracket, entrants: bracket.entrants.map(e => ({ ...e })), matches: bracket.matches.map(m => ({ ...m })), withdrawn: [...bracket.withdrawn] };
}

function advance(bracket: Bracket, index: number, winner: string, walkover: boolean): void {
    const match = bracket.matches[index];
    match.winner = winner;
    match.walkover = walkover;
    const parent = parentOf(bracket.size, index);
    if (parent === undefined) return;
    if (index % 2 === 0) bracket.matches[parent].a = winner;
    else bracket.matches[parent].b = winner;
}

// 抜けた人の試合を不戦勝で決める（勝ち上がった先でも続ける）
function settle(bracket: Bracket): void {
    const out = new Set(bracket.withdrawn);
    for (let i = 0; i < bracket.matches.length; i++) {
        const { a, b, winner } = bracket.matches[i];
        if (winner !== null || a === null || b === null) continue;
        if (out.has(a)) advance(bracket, i, out.has(b) ? a : b, true);
        else if (out.has(b)) advance(bracket, i, a, true);
    }
}

/** 決着を書く。勝者がその試合の選手でない・決着済み・選手がそろっていない時は元の表を返す */
export function recordWinner(bracket: Bracket, index: number, winner: string, walkover = false): Bracket {
    const match = bracket.matches[index];
    if (!match || match.winner !== null || match.a === null || match.b === null) return bracket;
    if (winner !== match.a && winner !== match.b) return bracket;
    const next = clone(bracket);
    advance(next, index, winner, walkover);
    settle(next);
    return next;
}

/** 抜けた人（試合の前でも試合中でも）は不戦敗。相手がまだ決まっていなければ、決まった時に不戦勝 */
export function withdraw(bracket: Bracket, id: string): Bracket {
    if (bracket.withdrawn.includes(id) || !bracket.entrants.some(e => e.id === id)) return bracket;
    const next = clone(bracket);
    next.withdrawn.push(id);
    settle(next);
    return next;
}

/**
 * 選手からの決着の報告をどう扱うか。左（部屋のホスト）の報告を正にする。
 * 右の報告は「自分の負け」ならすぐ受け、「自分の勝ち」は左を待つ（左が大会から切れていれば受ける）
 */
export function judgeReport(match: TournamentMatch, reporter: string, winner: string, leftPresent: boolean): 'accept' | 'wait' | 'reject' {
    if (match.winner !== null || match.a === null || match.b === null) return 'reject';
    if (reporter !== match.a && reporter !== match.b) return 'reject';
    if (winner !== match.a && winner !== match.b) return 'reject';
    if (reporter === match.a || winner === match.a) return 'accept';
    return leftPresent ? 'wait' : 'accept';
}

// --- ID（ルームマッチの対戦用 ID「24桁-6桁」・観戦用 ID「24桁」と混ざらない形） ---

export function createTournamentIds(peerId: string, code: string): { entry: string; watch: string } {
    return { entry: `T-${peerId}-${code}`, watch: `TW-${peerId}` };
}

export function parseTournamentId(text: string): { kind: 'entry'; peerId: string; code: string } | { kind: 'watch'; peerId: string } | undefined {
    const value = text.trim().toLowerCase();
    const entry = /^t-([a-f0-9]{24})-([a-f0-9]{6})$/.exec(value);
    if (entry) return { kind: 'entry', peerId: entry[1], code: entry[2] };
    const watch = /^tw-([a-f0-9]{24})$/.exec(value);
    if (watch) return { kind: 'watch', peerId: watch[1] };
}

// --- メッセージ ---

/** 参加者・大会の観戦者 → 主催 */
export type TournamentClientMessage =
    | { type: 'T_HELLO'; name: string; class: ClassType }
    | { type: 'T_MATCH_READY'; match: number; invite: string; spectateId: string }
    | { type: 'T_MATCH_RESULT'; match: number; winner: string };

/** 主催 → 参加者・大会の観戦者 */
export type TournamentHubMessage =
    | { type: 'T_WELCOME'; you: string | null }
    | { type: 'T_REJECT'; reason: 'full' | 'invalid' | 'started' }
    | { type: 'T_LOBBY'; size: TournamentSize; showHands: boolean; entrants: TournamentEntrant[] }
    | { type: 'T_BRACKET'; bracket: Bracket }
    | { type: 'T_MATCH_HOST'; match: number }
    | { type: 'T_MATCH_JOIN'; match: number; invite: string }
    | { type: 'T_MATCH_WATCH'; match: number; spectateId: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isEntrantId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9]{1,16}$/.test(value);
const isMatchIndex = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_MATCH;
const isInvite = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{24}-[a-f0-9]{6}$/.test(value);
const isPeerId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
const isClass = (value: unknown): value is ClassType => typeof value === 'string' && CLASSES.includes(value);

/** 名前を整える（前後の空白を取り、長ければ切る。空なら既定の名前） */
export function cleanName(value: string): string {
    const name = Array.from(value.trim()).slice(0, TOURNAMENT_NAME_MAX).join('');
    return name || 'プレイヤー';
}

export function parseClientMessage(data: unknown): TournamentClientMessage | undefined {
    if (!isRecord(data)) return;
    switch (data.type) {
        case 'T_HELLO':
            if (typeof data.name !== 'string' || !isClass(data.class)) return;
            return { type: 'T_HELLO', name: cleanName(data.name), class: data.class };
        case 'T_MATCH_READY':
            if (!isMatchIndex(data.match) || !isInvite(data.invite) || !isPeerId(data.spectateId)) return;
            return { type: 'T_MATCH_READY', match: data.match, invite: data.invite, spectateId: data.spectateId };
        case 'T_MATCH_RESULT':
            if (!isMatchIndex(data.match) || !isEntrantId(data.winner)) return;
            return { type: 'T_MATCH_RESULT', match: data.match, winner: data.winner };
    }
}

function parseEntrants(value: unknown, max: number): TournamentEntrant[] | undefined {
    if (!Array.isArray(value) || value.length > max) return;
    const entrants: TournamentEntrant[] = [];
    for (const raw of value) {
        if (!isRecord(raw) || !isEntrantId(raw.id) || !isClass(raw.class) || typeof raw.name !== 'string') return;
        if (raw.name.length === 0 || Array.from(raw.name).length > TOURNAMENT_NAME_MAX) return;
        entrants.push({ id: raw.id, name: raw.name, class: raw.class });
    }
    if (new Set(entrants.map(e => e.id)).size !== entrants.length) return;
    return entrants;
}

function parseBracket(value: unknown): Bracket | undefined {
    if (!isRecord(value) || !isTournamentSize(value.size)) return;
    const size = value.size;
    const entrants = parseEntrants(value.entrants, size);
    if (!entrants || entrants.length !== size || !Array.isArray(value.matches) || value.matches.length !== size - 1) return;
    const ids = new Set(entrants.map(e => e.id));
    const slot = (v: unknown): v is string | null => v === null || (typeof v === 'string' && ids.has(v));
    const matches: TournamentMatch[] = [];
    for (const raw of value.matches) {
        if (!isRecord(raw) || !slot(raw.a) || !slot(raw.b) || !slot(raw.winner) || typeof raw.walkover !== 'boolean') return;
        if (raw.winner !== null && raw.winner !== raw.a && raw.winner !== raw.b) return;
        matches.push({ a: raw.a, b: raw.b, winner: raw.winner, walkover: raw.walkover });
    }
    if (!Array.isArray(value.withdrawn) || !value.withdrawn.every(id => typeof id === 'string' && ids.has(id))) return;
    return { size, entrants, matches, withdrawn: [...value.withdrawn] as string[] };
}

export function parseHubMessage(data: unknown): TournamentHubMessage | undefined {
    if (!isRecord(data)) return;
    switch (data.type) {
        case 'T_WELCOME':
            if (data.you !== null && !isEntrantId(data.you)) return;
            return { type: 'T_WELCOME', you: data.you };
        case 'T_REJECT':
            if (data.reason !== 'full' && data.reason !== 'invalid' && data.reason !== 'started') return;
            return { type: 'T_REJECT', reason: data.reason };
        case 'T_LOBBY': {
            if (!isTournamentSize(data.size) || typeof data.showHands !== 'boolean') return;
            const entrants = parseEntrants(data.entrants, data.size);
            if (!entrants) return;
            return { type: 'T_LOBBY', size: data.size, showHands: data.showHands, entrants };
        }
        case 'T_BRACKET': {
            const bracket = parseBracket(data.bracket);
            return bracket && { type: 'T_BRACKET', bracket };
        }
        case 'T_MATCH_HOST':
            if (!isMatchIndex(data.match)) return;
            return { type: 'T_MATCH_HOST', match: data.match };
        case 'T_MATCH_JOIN':
            if (!isMatchIndex(data.match) || !isInvite(data.invite)) return;
            return { type: 'T_MATCH_JOIN', match: data.match, invite: data.invite };
        case 'T_MATCH_WATCH':
            if (!isMatchIndex(data.match) || !isPeerId(data.spectateId)) return;
            return { type: 'T_MATCH_WATCH', match: data.match, spectateId: data.spectateId };
    }
}

// --- 画面へ渡す大会の様子（主催と参加者・観戦者で同じ形） ---

/** 今の試合で自分がすること。host: 部屋を作る（表の左）・join: 部屋に入る（右）・watch: 観戦 */
export type TournamentOrder =
    | { kind: 'host'; match: number }
    | { kind: 'join'; match: number; invite: string }
    | { kind: 'watch'; match: number; spectateId: string };

export interface TournamentView {
    status: 'connecting' | 'lobby' | 'running' | 'finished' | 'closed';
    /** 閉じた理由（切れた・断られた・中止） */
    error?: string;
    size: TournamentSize;
    showHands: boolean;
    entrants: TournamentEntrant[];
    bracket?: Bracket;
    /** 自分の参加者 ID（大会の観戦者は null） */
    me: string | null;
    /** 主催だけ: 参加用・観戦用の ID */
    ids?: { entry: string; watch: string };
    order?: TournamentOrder;
}

/** 主催（TournamentHub）と参加者・観戦者（TournamentClient）に共通の窓口 */
export interface TournamentSession {
    getView(): TournamentView;
    subscribe(listener: () => void): () => void;
    /** 表の左の選手: 部屋ができた */
    matchReady(match: number, invite: string, spectateId: string): void;
    /** 選手: 決着（winner は参加者 ID） */
    matchResult(match: number, winner: string): void;
    close(): void;
}

/** 試合の結果を見せる長さ（決着から表へ戻るまで）と、表を見せてから次の試合までの長さ */
export const RESULT_SHOW_MS = 8_000;
export const BRACKET_SHOW_MS = 5_000;
