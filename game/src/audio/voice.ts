// ボイス（リーダーの声）。鳴らす仕組みは効果音と同じ（se.ts）。音は public/se/voice/
import type { AudioSettings, ClassType } from '../core/types';
import { playSe, preloadSe } from './se';

/** ゲーム開始のセリフ「てんふぶバース　今、暁へ」 */
export const TITLE_VOICE = 'voice/title_call';

/**
 * 被弾の声。声は元になった人の希望を聞いてから足すので、書いていないクラスは鳴らさない。
 */
export const HIT_VOICES: Partial<Record<ClassType, readonly string[]>> = {
    YORUKA: ['voice/yoruka_hit_1', 'voice/yoruka_hit_2', 'voice/yoruka_hit_3', 'voice/yoruka_hit_4', 'voice/yoruka_hit_5', 'voice/yoruka_hit_6'],
};

/** 続けて当たっても声が重ならないよう、同じ人の声はこれだけ空ける */
export const HIT_VOICE_GAP_MS = 450;

type VoiceSettings = Pick<AudioSettings, 'voice'> & { voiceEnabled?: boolean };

export function playVoice(name: string, settings: VoiceSettings, volume = 1): void {
    if (settings.voiceEnabled === false) return;
    playSe(name, settings.voice * volume);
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

export function preloadHitVoices(classes: readonly (ClassType | undefined)[]): void {
    for (const cls of new Set(classes)) if (cls && HIT_VOICES[cls]) preloadSe(HIT_VOICES[cls]!);
}
