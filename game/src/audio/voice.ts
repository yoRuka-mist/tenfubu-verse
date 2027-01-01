// ボイス（リーダーの声）。鳴らす仕組みは効果音と同じ（se.ts）。音は public/se/voice/
import type { AudioSettings, ClassType, StampId } from '../core/types';
import { playSe, preloadSe, seDurationMs } from './se';

/** ゲーム開始のセリフ「てんふぶバース　今、暁へ」 */
export const TITLE_VOICE = 'voice/title_call';

/**
 * 被弾の声。声は元になった人の希望を聞いてから足すので、書いていないクラスは鳴らさない。
 */
export const HIT_VOICES: Partial<Record<ClassType, readonly string[]>> = {
    YORUKA: ['voice/yoruka_hit_1', 'voice/yoruka_hit_2', 'voice/yoruka_hit_3', 'voice/yoruka_hit_4', 'voice/yoruka_hit_5', 'voice/yoruka_hit_6'],
};

/** start: 決闘開始の表示と同時 ／ lose: 体力が 0 になって爆発するまで ／ win: 勝利画面 */
export type LeaderLine = 'start' | 'lose' | 'win';

interface LeaderLines {
    lines: Record<LeaderLine, string>;
    /** 勝利画面に出すセリフの文字 */
    winText: string;
    stamps: Record<StampId, string>;
}

/** 決まった場面のセリフとスタンプの声。被弾の声と同じく、書いていないクラスは鳴らさない */
export const LEADER_LINES: Partial<Record<ClassType, LeaderLines>> = {
    YORUKA: {
        lines: { start: 'voice/yoruka_start', lose: 'voice/yoruka_lose', win: 'voice/yoruka_win' },
        winText: '鬼々怪々、力こそパワー。',
        stamps: {
            1: 'voice/yoruka_stamp_1', 2: 'voice/yoruka_stamp_2', 3: 'voice/yoruka_stamp_3', 4: 'voice/yoruka_stamp_4',
            5: 'voice/yoruka_stamp_5', 6: 'voice/yoruka_stamp_6', 7: 'voice/yoruka_stamp_7', 8: 'voice/yoruka_stamp_8',
        },
    },
};

/** play: 手札から使った時 ／ evolve・superEvolve: 進化した姿が見える時 ／ attack: 攻撃する相手を選ぼうと、場のカードをつかんだ時 */
export type CardLine = 'play' | 'evolve' | 'superEvolve' | 'attack';

/** カードごとのセリフ（カードの id で引く）。書いていないカード・場面は鳴らさない */
export const CARD_VOICES: Readonly<Record<string, Partial<Record<CardLine, string>>>> = {
    c_yoruka: { play: 'voice/card_yoruka_play', superEvolve: 'voice/card_yoruka_super_evolve', attack: 'voice/card_yoruka_super_evolve' },
    c_y: { play: 'voice/card_y_play', evolve: 'voice/card_y_evolve', superEvolve: 'voice/card_y_evolve', attack: 'voice/card_y_evolve' },
    s_michizure_onibi: { play: 'voice/card_michizure_onibi' },
    s_night_parade: { play: 'voice/card_night_parade' },
};

/** 先読み用。Y は共通のカードで、どのデッキからも出るので、クラスで分けずに全部読む */
export const CARD_VOICE_FILES: readonly string[] = [...new Set(Object.values(CARD_VOICES).flatMap(lines => Object.values(lines)))];

/** 続けて当たっても声が重ならないよう、同じ人の声はこれだけ空ける */
export const HIT_VOICE_GAP_MS = 450;

type VoiceSettings = Pick<AudioSettings, 'voice'> & { voiceEnabled?: boolean };

export function playVoice(name: string, settings: VoiceSettings, volume = 1, delay = 0, restart = false): void {
    if (settings.voiceEnabled === false) return;
    playSe(name, settings.voice * volume, { delay, restart });
}

/** 直前と同じ声を避けて 1 つ選ぶ */
export function pickVoice(list: readonly string[], last: string | undefined, random: () => number = Math.random): string {
    const rest = list.length > 1 ? list.filter(name => name !== last) : list;
    return rest[Math.min(rest.length - 1, Math.floor(random() * rest.length))];
}

const lastHit = new Map<string, { name: string; at: number }>();

/** リーダーが攻撃を受けた時の声。who は人の見分け（同じクラス同士でも別々に数える） */
export function playHitVoice(who: string, cls: ClassType | undefined, settings: VoiceSettings): void {
    const list = cls && HIT_VOICES[cls];
    if (!list) return;
    const now = performance.now();
    const last = lastHit.get(who);
    if (last && now - last.at < HIT_VOICE_GAP_MS) return;
    const name = pickVoice(list, last?.name);
    lastHit.set(who, { name, at: now });
    playVoice(name, settings);
}

const audible = (settings: VoiceSettings) => settings.voiceEnabled !== false && settings.voice > 0;

export function playLeaderLine(cls: ClassType | undefined, line: LeaderLine, settings: VoiceSettings): void {
    const name = cls && LEADER_LINES[cls]?.lines[line];
    if (name) playVoice(name, settings, 1.3);
}

/** セリフを言い終わるまでの長さ（ミリ秒）。声が無い・切ってある時は 0 */
export function leaderLineMs(cls: ClassType | undefined, line: LeaderLine, settings: VoiceSettings): number {
    const name = cls && LEADER_LINES[cls]?.lines[line];
    return name && audible(settings) ? seDurationMs(name) : 0;
}

/** スタンプの声。鳴らしたら true（呼ぶ側はスタンプの効果音を控えめにする） */
export function playStampVoice(cls: ClassType, stampId: StampId, settings: VoiceSettings): boolean {
    const name = LEADER_LINES[cls]?.stamps[stampId];
    if (!name || !audible(settings)) return false;
    playVoice(name, settings, 1.3);
    return true;
}

/** 同じセリフが鳴っている間にもう一度呼ぶと、頭から言い直す（つかむたびに鳴るので、声を重ねない） */
export function playCardVoice(cardId: string | undefined, line: CardLine, settings: VoiceSettings, delay = 0): void {
    const name = cardId && CARD_VOICES[cardId]?.[line];
    if (name) playVoice(name, settings, 1.3, delay, true);
}

/** 対戦する 2 人の声を先に読んでおく */
export function preloadLeaderVoices(classes: readonly (ClassType | undefined)[]): void {
    for (const cls of new Set(classes)) {
        if (!cls) continue;
        const own = LEADER_LINES[cls];
        preloadSe([...(HIT_VOICES[cls] ?? []), ...(own ? [...Object.values(own.lines), ...Object.values(own.stamps)] : [])]);
    }
}
