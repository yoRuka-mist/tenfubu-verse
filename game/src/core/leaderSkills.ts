import type { ClassType, Player } from './types';

// リーダースキル: クラスごとに最初から持っている効果。クラスから決まるので、対戦の状態には何も足さない
// （通信・観戦・やり直しでも、クラスさえ合っていれば同じになる）。効果の処理は engine.ts、数値と説明はここが正本
export interface LeaderSkill {
    kind: 'PASSIVE' | 'ACTIVE';
    /** 説明文。null は「検討中」（効果なし） */
    text: string | null;
}

export const LEADER_SKILLS: Readonly<Record<ClassType, LeaderSkill>> = {
    // 盞華は「強い。」という文だけで、処理は何も無い（2027-01-01 ユーザー決定。スキル無しでも勝率が 1 位のため）
    SENKA: { kind: 'PASSIVE', text: '強い。' },
    AJA: { kind: 'PASSIVE', text: '自分のターン終了時、自分のリーダーの体力が7未満なら、1回復。' },
    YORUKA: { kind: 'PASSIVE', text: '自分のターン開始時、墓地+1。' },
    TSUBUMARU: { kind: 'PASSIVE', text: '手札の最大枚数+1。' },
    GENEI: { kind: 'PASSIVE', text: '自傷ダメージで自分のリーダーの体力が0にならない。自分のリーダーの体力が5以下の時、自傷ダメージ-1。' },
};

export const LEADER_SKILL_KIND_NAME: Readonly<Record<LeaderSkill['kind'], string>> = { PASSIVE: 'パッシブ', ACTIVE: 'アクティブ' };

const BASE_HAND_LIMIT = 9;

/** 手札の最大枚数（つぶまるは 1 枚多い） */
export const handLimitOf = (player: Pick<Player, 'class'>): number => BASE_HAND_LIMIT + (player.class === 'TSUBUMARU' ? 1 : 0);

/** あじゃ: ターン終了時に回復するか */
export const healsAtTurnEnd = (player: Pick<Player, 'class' | 'hp'>): boolean => player.class === 'AJA' && player.hp < 7;

/** Y: ターン開始時に墓地が増えるか */
export const gainsGraveyardAtTurnStart = (player: Pick<Player, 'class'>): boolean => player.class === 'YORUKA';

/** 幻影の陣: 自傷ダメージ（自分のカード・自分に付いた効果で、自分のリーダーが受けるダメージ）で倒れないか */
export const survivesSelfDamage = (player: Pick<Player, 'class'>): boolean => player.class === 'GENEI';

/** 自傷ダメージの量（幻影の陣は体力 5 以下の時に 1 減る） */
export const selfDamageAmount = (player: Pick<Player, 'class' | 'hp'>, damage: number): number =>
    player.class === 'GENEI' && player.hp <= 5 ? Math.max(0, damage - 1) : damage;

/** 今まさに働く条件を満たしているか（画面の印を光らせる） */
export const isLeaderSkillReady = (player: Pick<Player, 'class' | 'hp'>): boolean =>
    healsAtTurnEnd(player) || (player.class === 'GENEI' && player.hp <= 5);
