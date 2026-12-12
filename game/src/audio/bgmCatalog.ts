import type { ClassType } from '../core/types';

// BGM の一覧（曲を足す時はここに 1 行足すだけ）
// contentId: YouTube の Content ID に登録済みの曲。配信モードでは流さない
// classes: 対戦曲が入るクラスの組。'ALL' は全クラス
export type BgmUse = 'TITLE' | 'BATTLE';

export interface BgmTrack {
    file: string;
    title: string;
    use: BgmUse;
    contentId: boolean;
    classes: readonly ClassType[] | 'ALL';
}

export const BGM_CATALOG: readonly BgmTrack[] = [
    // タイトル・ホームの曲は、流してよい物のうち上にある方。月に舞え（Remix ver）は Content ID の登録を確かめるまで true とし、配信モードの間だけ前の曲を流す
    { file: 'tsuki_ni_mae_remix.mp3', title: '月に舞え（Remix ver）', use: 'TITLE', contentId: true, classes: 'ALL' },
    { file: 'tenfubu.mp3', title: 'tenfubu', use: 'TITLE', contentId: false, classes: 'ALL' },
    // 夜霞・つぶまる・幻影の陣は専用の組が無く、閃華の組を流す
    { file: 'ouka.mp3', title: 'ouka', use: 'BATTLE', contentId: true, classes: ['SENKA', 'YORUKA', 'TSUBUMARU', 'GENEI'] },
    { file: 'Green Misty Mountains.mp3', title: 'Green Misty Mountains', use: 'BATTLE', contentId: true, classes: ['AJA'] },
    { file: 'Jade Moon.mp3', title: 'Jade Moon', use: 'BATTLE', contentId: true, classes: 'ALL' },
    { file: 'amaama.mp3', title: 'amaama', use: 'BATTLE', contentId: true, classes: 'ALL' },
    { file: 'kingetsu.mp3', title: 'kingetsu', use: 'BATTLE', contentId: true, classes: 'ALL' },
    { file: 'feylight_grove.mp3', title: 'Feylight Grove', use: 'BATTLE', contentId: false, classes: 'ALL' },
    { file: 'snowbloom_city.mp3', title: 'Snowbloom City', use: 'BATTLE', contentId: false, classes: 'ALL' },
    { file: 'seido_no_enzan_kiko.mp3', title: '聖堂の演算機構', use: 'BATTLE', contentId: false, classes: 'ALL' },
    // 2026-12-07 ユーザー確認: 追加した曲はすべて Content ID 未登録
    { file: 'hana_hirari.mp3', title: '花ひらり 月を掠めて 雪と舞う', use: 'BATTLE', contentId: false, classes: 'ALL' },
    { file: 'rinne_seikan.mp3', title: '輪廻星還 -Where Souls Return-', use: 'BATTLE', contentId: false, classes: 'ALL' },
    { file: 'ima_akatsuki_e.mp3', title: '今、暁へ（Instrumental ver）', use: 'BATTLE', contentId: false, classes: 'ALL' },
];

/** public/ からのパス（getAssetUrl に渡す形） */
export const bgmPath = (track: BgmTrack): string => `/bgm/${track.file}`;

/** 配信モードで流してよい曲か */
export const isBgmAllowed = (track: BgmTrack, streamingMode: boolean): boolean =>
    !(streamingMode && track.contentId);

export const findBgm = (file: string | null | undefined, catalog: readonly BgmTrack[] = BGM_CATALOG): BgmTrack | null =>
    catalog.find(t => t.file === file) ?? null;

/** タイトル曲（配信モードで許されなければ null） */
export const titleBgm = (streamingMode: boolean, catalog: readonly BgmTrack[] = BGM_CATALOG): BgmTrack | null =>
    catalog.find(t => t.use === 'TITLE' && isBgmAllowed(t, streamingMode)) ?? null;

/** クラスの対戦曲の組（配信モードの絞り込み済み） */
export const battleBgmPool = (className: string, streamingMode: boolean, catalog: readonly BgmTrack[] = BGM_CATALOG): BgmTrack[] =>
    catalog.filter(t =>
        t.use === 'BATTLE'
        && (t.classes === 'ALL' || (t.classes as readonly string[]).includes(className))
        && isBgmAllowed(t, streamingMode));

/**
 * 組から 1 曲選ぶ。前回の曲は組が 2 曲以上なら外す。組が空なら null（無音）
 * random は [0, 1) の値（Math.random() を渡す）
 */
export const pickBgm = (pool: readonly BgmTrack[], lastPlayedFile: string | null, random: number): BgmTrack | null => {
    if (pool.length === 0) return null;
    const available = pool.length > 1 ? pool.filter(t => t.file !== lastPlayedFile) : pool;
    const candidates = available.length > 0 ? available : pool;
    return candidates[Math.min(candidates.length - 1, Math.floor(random * candidates.length))];
};
