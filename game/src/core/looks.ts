// きせかえ（バナー・アイコン・プレイマット・スリーブ）の品物の一覧。リーダー枠は leaderFrames.ts
// Node の scripts/check-*.mjs から直接読み込まれるため、実行時 import は拡張子付きにすること
import type { ClassType } from './types';
import { CARD_ICONS } from './cardIcons.ts';

/** プレイヤーごとに 1 つ選ぶ物。スリーブだけはデッキごと（deckStorage.ts） */
export type LookSlot = 'banner' | 'icon' | 'mat';

export interface LookItem {
    id: string;
    name: string;
    price: number;
    file?: string;
}

/** 品物を足す時はこの表に 1 行足す（先頭が既定。既定は必ず無料） */
export const LOOK_ITEMS: Record<LookSlot, readonly LookItem[]> = {
    banner: [
        { id: 'kurourushi', name: '黒漆', price: 0, file: '/ui/banner/kurourushi.webp' },
        { id: 'guren', name: '紅蓮', price: 300, file: '/ui/banner/guren.webp' },
        { id: 'sougetsu', name: '蒼月', price: 300, file: '/ui/banner/sougetsu.webp' },
        { id: 'oukin', name: '桜金', price: 300, file: '/ui/banner/oukin.webp' },
        { id: 'shiden', name: '紫電', price: 300, file: '/ui/banner/shiden.webp' },
        { id: 'suichiku', name: '翠竹', price: 300, file: '/ui/banner/suichiku.webp' },
        { id: 'rikka', name: '雪華', price: 300, file: '/ui/banner/rikka.webp' },
        { id: 'hatou', name: '波濤', price: 300, file: '/ui/banner/hatou.webp' },
        { id: 'kitsunebi', name: '狐火', price: 300, file: '/ui/banner/kitsunebi.webp' },
        { id: 'karakuri', name: '機巧', price: 300, file: '/ui/banner/karakuri.webp' },
        { id: 'hakuyoku', name: '白翼', price: 300, file: '/ui/banner/hakuyoku.webp' },
        { id: 'ryurin', name: '龍鱗', price: 300, file: '/ui/banner/ryurin.webp' },
    ],
    icon: [
        { id: 'leader', name: 'リーダー', price: 0 }, // 使うデッキのリーダーの顔
        ...CARD_ICONS.map(([id, name]) => ({ id, name, price: 0, file: `/ui/icon/${id}.webp` })),
    ],
    mat: [
        { id: 'plain', name: '標準', price: 0 },
        { id: 'momiji', name: '紅葉の都', price: 300, file: '/ui/mat/momiji.webp' },
        { id: 'tsukishiro', name: '月夜の城', price: 300, file: '/ui/mat/tsukishiro.webp' },
        { id: 'hanaikada', name: '夜桜の水辺', price: 300, file: '/ui/mat/hanaikada.webp' },
        { id: 'chikurin', name: '朝霧の竹林', price: 300, file: '/ui/mat/chikurin.webp' },
        { id: 'hanagasumi', name: '花霞の水路', price: 300, file: '/ui/mat/hanagasumi.webp' },
        { id: 'tourou', name: '灯籠の坂道', price: 300, file: '/ui/mat/tourou.webp' },
        { id: 'shurou', name: '朱楼の夕映え', price: 300, file: '/ui/mat/shurou.webp' },
        { id: 'kihou', name: '雲間の奇峰', price: 300, file: '/ui/mat/kihou.webp' },
        { id: 'taiju', name: '大樹の水辺', price: 300, file: '/ui/mat/taiju.webp' },
        { id: 'sakai', name: '月下の砂海', price: 300, file: '/ui/mat/sakai.webp' },
        { id: 'minasoko', name: '水底の都', price: 300, file: '/ui/mat/minasoko.webp' },
        { id: 'unjou', name: '雲上の白い城', price: 300, file: '/ui/mat/unjou.webp' },
        { id: 'matenrou', name: '湾岸の摩天楼', price: 300, file: '/ui/mat/matenrou.webp' },
        { id: 'amaji', name: '雨夜の路地', price: 300, file: '/ui/mat/amaji.webp' },
        { id: 'yukiakari', name: '雪明かりの街', price: 300, file: '/ui/mat/yukiakari.webp' },
        { id: 'hinoyama', name: '火の山の黄昏', price: 300, file: '/ui/mat/hinoyama.webp' },
    ],
};

export const LOOK_SLOTS: readonly LookSlot[] = ['banner', 'icon', 'mat'];
export const LOOK_SLOT_NAME: Record<LookSlot, string> = { banner: 'バナー', icon: 'アイコン', mat: 'プレイマット' };

export const findLookItem = (slot: LookSlot, id: unknown): LookItem | undefined =>
    typeof id === 'string' && LOOK_SLOTS.includes(slot) ? LOOK_ITEMS[slot].find(item => item.id === id) : undefined;
/** 知らない id・未設定は既定の品物 */
export const lookItem = (slot: LookSlot, id: unknown): LookItem => findLookItem(slot, id) ?? LOOK_ITEMS[slot][0];

/** プレイマットの一覧用の小さい絵（docs/v2/art/customize/mats.py が一緒に作る） */
export const matThumb = (file: string): string => file.replace('/mat/', '/mat/s/');

/** 持ち物の印（例 'banner:guren'）。無料の物は書かない */
export const lookKey = (slot: LookSlot, id: string): string => `${slot}:${id}`;
export const isPaidLookKey = (value: unknown): value is string => {
    if (typeof value !== 'string') return false;
    const [slot, id] = value.split(':');
    return (findLookItem(slot as LookSlot, id)?.price ?? 0) > 0;
};

export type PlayerLook = Partial<Record<LookSlot, string>>;

// ===== スリーブ（デッキごと） =====
export const SLEEVES: readonly LookItem[] = [
    { id: 'auto', name: '標準', price: 0 }, // リーダーごとに決まった絵
    { id: 'senka', name: '盞華', price: 0, file: '/sleeves/senka_sleeve.png' },
    { id: 'azya', name: 'あじゃ', price: 0, file: '/sleeves/azya_sleeve.png' },
    { id: 'yoruka', name: 'yoRuka', price: 0, file: '/sleeves/yoruka_sleeve.png' },
    { id: 'tsubu_engawa', name: 'つぶまる 縁側', price: 0, file: '/sleeves/tsubu_engawa.webp' },
    { id: 'tsubu_ishidan', name: 'つぶまる 石段', price: 0, file: '/sleeves/tsubu_ishidan.webp' },
    { id: 'tsubu_nirami', name: 'つぶまる にらみ', price: 0, file: '/sleeves/tsubu_nirami.webp' },
];
// 幻影の陣は専用の絵がまだ無いので、盞華の絵を使う
const CLASS_SLEEVE: Record<ClassType, string> = { SENKA: 'senka', AJA: 'azya', YORUKA: 'yoruka', TSUBUMARU: 'tsubu_engawa', GENEI: 'senka' };

export const isSleeveId = (value: unknown): value is string => SLEEVES.some(item => item.id === value);
export const sleeveFile = (id: unknown, cls: ClassType): string =>
    (SLEEVES.find(item => item.id === id && item.file) ?? SLEEVES.find(item => item.id === CLASS_SLEEVE[cls]) ?? SLEEVES[1]).file!;

// ===== 対戦相手・観戦者に見せる分（プレイマットは自分の画面だけなので送らない） =====
export interface MatchLook {
    banner?: string;
    icon?: string;
    sleeve?: string;
}

/** 相手から届いた値は、一覧にある id だけ残す */
export const sanitizeMatchLook = (raw: unknown): MatchLook => {
    if (!raw || typeof raw !== 'object') return {};
    const { banner, icon, sleeve } = raw as Record<string, unknown>;
    return {
        ...(findLookItem('banner', banner) ? { banner: banner as string } : {}),
        ...(findLookItem('icon', icon) ? { icon: icon as string } : {}),
        ...(isSleeveId(sleeve) ? { sleeve } : {}),
    };
};
