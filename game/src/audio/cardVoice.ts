// カードのセリフの表と、いつ言うかの判定。scripts/check-*.mjs から直接読むので、実行時の import を持たない
import type { GameState } from '../core/types';

/**
 * play: 手札から出した時（フォロワーは場に着いた時、スペルは使った時）
 * attack: 自分のカードは、攻撃する相手を選ぼうとつかんだ時（つかむたび）。相手のカードは、本当に攻撃した時だけ
 * evolve・superEvolve: 進化の演出が終わって場に戻り、効果が発動する時（効果の無い進化には付けない）
 * destroy: 破壊された時 ／ revive: ネクロマンスで自分を場に戻した時（この時は destroy を言わない）
 */
export type CardLine = 'play' | 'attack' | 'evolve' | 'superEvolve' | 'destroy' | 'revive';

/** カードごとのセリフ（元のカード定義の id で引く。実物のカードからは cardLinesOf を使う）。書いていないカード・場面は鳴らさない */
export const CARD_VOICES: Readonly<Record<string, Partial<Record<CardLine, string>>>> = {
    c_yoruka: {
        play: 'voice/card_yoruka_play', attack: 'voice/card_yoruka_super_evolve', superEvolve: 'voice/card_yoruka_super_evolve',
        destroy: 'voice/card_yoruka_destroy', revive: 'voice/card_yoruka_revive',
    },
    c_y: {
        play: 'voice/card_y_play', attack: 'voice/card_y_evolve', evolve: 'voice/card_y_evolve', superEvolve: 'voice/card_y_evolve',
        destroy: 'voice/card_y_destroy',
    },
    c_haruka: {
        play: 'voice/card_haruka_play', attack: 'voice/card_haruka_attack', superEvolve: 'voice/card_haruka_super_evolve',
        destroy: 'voice/card_haruka_destroy',
    },
    c_yuka: {
        play: 'voice/card_yuka_play', attack: 'voice/card_yuka_attack', evolve: 'voice/card_yuka_evolve', superEvolve: 'voice/card_yuka_evolve',
        destroy: 'voice/card_yuka_destroy',
    },
    c_setsuna: { play: 'voice/card_setsuna_play', attack: 'voice/card_setsuna_attack', destroy: 'voice/card_setsuna_destroy' },
    s_michizure_onibi: { play: 'voice/card_michizure_onibi' },
    s_night_parade: { play: 'voice/card_night_parade' },
    s_hayakikoto: { play: 'voice/card_hayakikoto' }, // 刹那の声
};

/** 実物のカードのセリフ。デッキに入ったカードは id が p1_c0 のように上書きされるので、defId を先に見る */
export const cardLinesOf = (card: { id: string; defId?: string } | null | undefined): Partial<Record<CardLine, string>> | undefined =>
    card ? CARD_VOICES[card.defId ?? card.id] : undefined;

const LINE_ORDER: readonly CardLine[] = ['play', 'attack', 'evolve', 'superEvolve', 'destroy', 'revive'];

/** カード一覧で順番に聞く時のセリフ（試合で流れる順。同じ声を使い回す場面は 1 回だけ） */
export const cardVoiceSequence = (card: Parameters<typeof cardLinesOf>[0]): string[] => {
    const lines = cardLinesOf(card);
    return lines ? [...new Set(LINE_ORDER.flatMap(line => lines[line] ?? []))] : [];
};

/** 先読み用。共通のカードはどのデッキからも出るので、クラスで分けずに全部読む */
export const CARD_VOICE_FILES: readonly string[] = [...new Set(Object.values(CARD_VOICES).flatMap(lines => Object.values(lines)))];

type DeadCard = { id: string; name: string; instanceId?: string };
type BattleView = Pick<GameState, 'logs' | 'pendingEffects' | 'players'>;

const NECROMANCE_LOG = /^(.+) はネクロマンス \d+ を発動！$/;

/** logs[index] のネクロマンスで場に出たカードの名前（出ていなければ undefined） */
export function necromanceSummon(logs: readonly string[], index: number): string | undefined {
    const owner = logs[index]?.match(NECROMANCE_LOG)?.[1];
    if (owner === undefined) return undefined;
    const head = `${owner} は `, tail = ' を場に出した';
    for (const log of logs.slice(index + 1, index + 3)) {
        if (log.startsWith(head) && log.endsWith(tail)) return log.slice(head.length, -tail.length);
    }
    return undefined;
}

/**
 * 破壊されたカードが、ラストワードのネクロマンスで戻ってくるか（もう戻ったか）。
 * 破壊が見える時には、効果の解決はまだのことも、済んでいることもある。
 * 観戦の写しは効果の列がいつも空なので、残りの墓地の枚数だけで見る。
 */
export function willRevive(state: BattleView, ownerId: string, card: DeadCard, cost: number, spectating = false): boolean {
    const died = state.logs.lastIndexOf(`${card.name} のラストワードが発動！`);
    if (died < 0) return false; // ラストワードを失っていた
    for (let i = died + 1; i < state.logs.length; i++) if (necromanceSummon(state.logs, i) === card.name) return true;
    let graveyard = state.players[ownerId].graveyard.length;
    if (spectating) return graveyard >= cost;
    for (const { effect, sourceCard, sourcePlayerId } of state.pendingEffects) {
        if (sourcePlayerId !== ownerId) continue;
        if ((sourceCard as DeadCard).instanceId === card.instanceId && effect.necromance) return graveyard >= effect.necromance;
        // 先に解決する効果が、墓地を増やす・使う分
        if (effect.necromance && graveyard >= effect.necromance) graveyard -= effect.necromance;
        if (effect.type === 'ADD_GRAVEYARD') graveyard += effect.value ?? 0;
    }
    return false; // もう解決が済んで、戻らなかった
}
