// 効果音（Web Audio）。AudioContext は 1 つ、decode した buffer を使い回す。
// 同時に鳴る数に上限を置き、同じ音が同じ瞬間に重なって音量が跳ねるのを防ぐ。
// ファイルが無い音は黙って鳴らさない（音は後から public/se/ に足される）。

/** 拡張子の無い名前には .mp3 を付ける（`playSE('cancel')` でも鳴る） */
export const seFile = (name: string): string => (/\.[a-z0-9]+$/i.test(name) ? name : `${name}.mp3`);

/** 音の種類ごとの掛け目（書いていない音は 1）。呼ぶ側の音量 × 設定の SE 音量 × これ */
export const SE_GAIN: Record<string, number> = {
    // 操作の小さな音は控えめに
    'button.mp3': 0.7,
    'card_pick.mp3': 0.8,
    'card_return.mp3': 0.7,
    'timer_tick.mp3': 0.9,
    'pp_gain.mp3': 0.8,
    'damage_pop.mp3': 0.8,
    'buff.mp3': 0.8,
    // 場面の切り替わり・重い当たりは前に出す
    'turn_start.mp3': 0.9,
    'turn_start_opp.mp3': 1.0,
    'hit_leader.mp3': 1.15,
    'destroy.mp3': 1.0,
    'victory.mp3': 1.0,
    'defeat.mp3': 1.0,
};

/** 同時に鳴らす数の上限 */
export const MAX_VOICES = 14;
/** 同じ音は、この間隔より詰めては重ねない（全体攻撃で 5 枚に同時に当たる時など） */
export const SAME_FILE_GAP_MS = 45;
/** 同じ音を同時に重ねる数の上限 */
export const SAME_FILE_MAX = 3;

export interface VoiceInfo { file: string; start: number }

/**
 * 新しい音を鳴らしてよいか。鳴らす時、上限を超えるなら止める声の番号（一番古い物）を返す。
 * voices は鳴り始めの古い順。
 */
export function admitVoice(voices: readonly VoiceInfo[], file: string, now: number): { play: boolean; evict?: number } {
    let same = 0;
    for (const v of voices) {
        if (v.file !== file) continue;
        if (now - v.start < SAME_FILE_GAP_MS) return { play: false };
        same++;
    }
    if (same >= SAME_FILE_MAX) return { play: true, evict: voices.findIndex(v => v.file === file) };
    if (voices.length >= MAX_VOICES) return { play: true, evict: 0 };
    return { play: true };
}

const seUrl = (file: string) => `${import.meta.env.BASE_URL || '/'}se/${file}`;

interface Voice extends VoiceInfo { source: AudioBufferSourceNode; gain: GainNode }

let ctx: AudioContext | undefined;
let out: AudioNode | undefined;
// null = ファイルが無い・読めない（以後は黙る）
const buffers = new Map<string, AudioBuffer | null>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
const voices: Voice[] = [];

function context(): AudioContext | undefined {
    if (ctx) return ctx;
    if (typeof window === 'undefined') return undefined;
    const Ctor: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!Ctor) return undefined;
    try {
        ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
        return undefined;
    }
    // 重なった時に割れないよう、出口に軽いリミッターを置く
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    out = limiter;
    // 最初の操作まで止められている時は、操作で起こす
    const unlock = () => { if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined); };
    for (const type of ['pointerdown', 'keydown', 'touchstart'] as const) {
        window.addEventListener(type, unlock, { capture: true, passive: true });
    }
    return ctx;
}

/** 読み込んで decode する（2 度目からは使い回す）。無い・壊れている時は null */
export function loadSe(name: string): Promise<AudioBuffer | null> {
    const file = seFile(name);
    const done = buffers.get(file);
    if (done !== undefined) return Promise.resolve(done);
    const running = loading.get(file);
    if (running) return running;
    const c = context();
    if (!c) return Promise.resolve(null);
    const task = fetch(seUrl(file))
        .then(res => {
            // 開発サーバーは無いファイルに index.html を返すので、種類も見る
            if (!res.ok || (res.headers.get('content-type') ?? '').startsWith('text/html')) return null;
            return res.arrayBuffer().then(data => c.decodeAudioData(data));
        })
        .catch(() => null)
        .then(buffer => {
            buffers.set(file, buffer);
            loading.delete(file);
            return buffer;
        });
    loading.set(file, task);
    return task;
}

/** 読み終わっている音の長さ（ミリ秒）。まだ・無い時は 0 */
export function seDurationMs(name: string): number {
    return Math.round((buffers.get(seFile(name))?.duration ?? 0) * 1000);
}

/** 先読み（対戦の始まりにまとめて呼ぶ） */
export function preloadSe(names: readonly string[]): void {
    for (const name of names) void loadSe(name);
}

// 攻撃など、表示時間が決まっている音だけ末尾を絞る。短い素材は最後までそのまま。
export function seEnvelope(limitMs: number | undefined, duration: number) {
    if (!limitMs || duration <= limitMs / 1000) return;
    const end = limitMs / 1000;
    return { start: end - Math.min(0.22, end * 0.4), end };
}

/** 鳴っている音を、プツッと切れないよう短く絞って止める */
export function stopSe(name: string): void {
    const file = seFile(name);
    for (let i = voices.length - 1; i >= 0; i--) {
        if (voices[i].file !== file || !ctx) continue;
        const [{ source, gain }] = voices.splice(i, 1);
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        try { source.stop(ctx.currentTime + 0.05); } catch { /* もう止まっている */ }
    }
}

function start(c: AudioContext, file: string, buffer: AudioBuffer, volume: number, rate: number, limitMs?: number): void {
    const now = performance.now();
    const verdict = admitVoice(voices, file, now);
    if (!verdict.play) return;
    if (verdict.evict !== undefined && verdict.evict >= 0) {
        const [old] = voices.splice(verdict.evict, 1);
        try { old.source.stop(); } catch { /* もう止まっている */ }
    }
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = c.createGain();
    gain.gain.value = Math.max(0, Math.min(2, volume * (SE_GAIN[file] ?? 1)));
    source.connect(gain).connect(out ?? c.destination);
    const voice: Voice = { file, start: now, source, gain };
    voices.push(voice);
    source.onended = () => {
        const index = voices.indexOf(voice);
        if (index >= 0) voices.splice(index, 1);
        gain.disconnect();
    };
    const fade = seEnvelope(limitMs, buffer.duration / rate);
    const at = c.currentTime;
    if (fade) {
        gain.gain.setValueAtTime(gain.gain.value, at + fade.start);
        gain.gain.linearRampToValueAtTime(0, at + fade.end);
    }
    source.start(at);
    if (fade) source.stop(at + fade.end);
}

// Web Audio が使えない・まだ起きていない時だけの控え（今までと同じ鳴らし方）
function playWithElement(file: string, volume: number, limitMs?: number): void {
    if (buffers.get(file) === null) return;
    try {
        const audio = new Audio(seUrl(file));
        audio.volume = Math.max(0, Math.min(1, volume * (SE_GAIN[file] ?? 1)));
        if (limitMs) {
            const level = audio.volume;
            audio.onplaying = () => {
                audio.onplaying = null;
                const fade = seEnvelope(limitMs, audio.duration);
                if (!fade) return;
                const tick = window.setInterval(() => {
                    const t = audio.currentTime;
                    if (t >= fade.end || audio.ended || audio.paused) {
                        window.clearInterval(tick);
                        audio.pause();
                    } else if (t > fade.start) {
                        audio.volume = level * (fade.end - t) / (fade.end - fade.start);
                    }
                }, 20);
            };
        }
        audio.play().catch(() => undefined);
    } catch { /* 鳴らせない環境では黙る */ }
}

/**
 * 効果音を鳴らす。volume は設定の SE 音量を掛けた後の値（0 以下は鳴らさない）。
 * rate は再生の速さ（高さも変わる。弱体を低く鳴らす等）。
 */
export function playSe(name: string, volume = 1, options: { delay?: number; rate?: number; limitMs?: number } = {}): void {
    if (!(volume > 0)) return;
    const { delay = 0, rate = 1, limitMs } = options;
    if (delay > 0) {
        setTimeout(() => playSe(name, volume, { rate, limitMs }), delay);
        return;
    }
    const file = seFile(name);
    const c = context();
    if (!c) {
        playWithElement(file, volume, limitMs);
        return;
    }
    if (c.state !== 'running') {
        void c.resume().catch(() => undefined);
        playWithElement(file, volume, limitMs);
        return;
    }
    const buffer = buffers.get(file);
    if (buffer === null) return;
    if (buffer) {
        start(c, file, buffer, volume, rate, limitMs);
        return;
    }
    // まだ読めていない音: 読み終わりが間に合えば鳴らす（遅れた音を後から鳴らさない）
    const asked = performance.now();
    void loadSe(file).then(loaded => {
        if (loaded && performance.now() - asked < 250 && c.state === 'running') start(c, file, loaded, volume, rate, limitMs);
    });
}

/**
 * 保存してある音の設定（SE のオンオフ・音量）を読んで鳴らす。
 * 設定を props で受け取っていない画面（観戦など）から 1 行で鳴らすための入口。
 */
export function playSeSaved(name: string, volume = 0.5, options: { delay?: number; rate?: number; limitMs?: number } = {}): void {
    let level = 0.5;
    try {
        const saved = JSON.parse(localStorage.getItem('audioSettings') || '{}');
        if (saved.seEnabled === false || saved.enabled === false) return;
        if (typeof saved.se === 'number') level = saved.se;
    } catch {
        // 設定が読めない時は既定の音量で鳴らす
    }
    playSe(name, volume * level, options);
}

/** 対戦で使う音（先読みの対象。aura・kirakira・beam は音量を動かすので別の鳴らし方のまま） */
export const BATTLE_SE: readonly string[] = [
    // 新しい音
    'card_pick', 'card_return', 'button', 'pp_gain', 'turn_start', 'turn_start_opp',
    'hit_leader', 'destroy', 'damage_pop', 'buff', 'timer_tick', 'victory', 'defeat',
    // 今までの音
    'card', 'gan', 'fon', 'cancel', 'Buon', 'sisiodosi', 'explosion', 'vs', 'coin',
    'slash', 'panch1', 'panch2', 'shot', 'hibi', 'thunder', 'fire', 'ice', 'water', 'ray', 'yami', 'heal',
    'magic_charge', 'syakin', 'KO', 'revive', 'evolve_flow',
    // 切り札の登場
    'entrance_senka', 'entrance_aja', 'entrance_god_aja', 'entrance_yoruka', 'entrance_tsubumaru', 'entrance_soushippu', 'entrance_masasan', 'entrance_yuri_nt', 'entrance_ruiyu', 'descent_god_aja',
    // yoRuka の超進化（影の海）と、効果の破壊（闇の斬撃・次元斬）
    'emerge_yoruka', 'cut_dark', 'cut_space',
];
