// カード一覧で、1 枚のカードのセリフを順番に聞く。同時に鳴らすのは 1 枚だけ（説明と大きく見る画面のボタンは同じ状態を見る）
import { loadAudioSettings } from './audioSettings';
import { cardVoiceSequence } from './cardVoice';
import { loadSe, seDurationMs, stopSe } from './se';
import { playVoice } from './voice';

/** セリフとセリフの間 */
const GAP_MS = 450;

export interface CardVoicePlaying { cardId: string; /** 今言っているセリフ（0 から） */ index: number }

let playing: CardVoicePlaying | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0; // 止めた・押し直した後に、前の続きが鳴らないようにする
const listeners = new Set<() => void>();

const set = (next: CardVoicePlaying | null) => { playing = next; listeners.forEach(listener => listener()); };

export const getCardVoicePlaying = (): CardVoicePlaying | null => playing;
export const subscribeCardVoice = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

/** 止める。cardId を渡すと、そのカードを鳴らしている時だけ止める */
export function stopCardVoices(cardId?: string): void {
    if (!playing || (cardId !== undefined && playing.cardId !== cardId)) return;
    run++;
    clearTimeout(timer);
    cardVoiceSequence({ id: playing.cardId }).forEach(stopSe);
    set(null);
}

export function playCardVoices(cardId: string): void {
    stopCardVoices();
    const names = cardVoiceSequence({ id: cardId });
    if (names.length === 0) return;
    const mine = ++run;
    const say = (index: number) => {
        if (mine !== run) return;
        if (index >= names.length) { set(null); return; }
        // 長さが分かってから鳴らす（先に全部読み始めてあるので、待つのは最初だけ）
        void loadSe(names[index]).then(() => {
            if (mine !== run) return;
            const ms = seDurationMs(names[index]);
            if (ms <= 0) { say(index + 1); return; } // 読めない音は飛ばす
            set({ cardId, index });
            playVoice(names[index], loadAudioSettings(), 1.3); // 大きさは対戦中と同じ
            timer = setTimeout(() => say(index + 1), ms + GAP_MS);
        });
    };
    set({ cardId, index: 0 });
    names.forEach(name => void loadSe(name));
    say(0);
}
