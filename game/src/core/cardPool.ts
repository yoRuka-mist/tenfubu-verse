import type { ClassType } from './types';

// ===== デッキに入れられるカードの所属表（Ver 2.0 デッキ構築） =====
// ここに載っているカードだけがデッキに入れられる。載っていないカード（トークン・他のカードから生成されるだけのカード）は入れられない。
// 所属: そのクラス専用 / NEUTRAL（どのクラスでも入れられる）/ クラスの配列（そのどれかのデッキに入れられる。ユウリ・ゆうなぎ）。
// 分類は設計書 docs/v2/CARD_DESIGN_v2.md 1 章（12-09 決定）。
// 所属を見る時は表を直接比べず、cardClassesOf・isCardAllowedInClass を使う。
export type CardAffiliation = ClassType | 'NEUTRAL' | readonly ClassType[];

export const CARD_POOL: Readonly<Record<string, CardAffiliation>> = {
    c_tenmuho_senka: 'SENKA',
    s_joint_training: 'SENKA',
    s_meteor_fist: 'SENKA',
    c_god_aja: 'AJA',
    s_visitor: 'AJA',
    s_delete_data: 'AJA',
    s_dream_ember: 'YORUKA',
    s_michizure_onibi: 'YORUKA',
    // --- SENKA 専用 ---
    c_senka_knuckler: 'SENKA',      // 盞華
    c_yuki: 'SENKA',                // ユキ
    c_white_tsubaki: 'SENKA',       // 白ツバキ
    c_shieko: 'SENKA',              // しゑこ
    c_sia: 'SENKA',                 // しあ
    c_potechi: 'SENKA',             // ぽてち
    s_tenfubu_yabe_hutari: 'SENKA', // てんふぶのヤベー2人
    s_samurai_tea: 'SENKA',         // 侍茶
    s_crazy_knucklers: 'SENKA',     // クレイジー・ナックラーズ
    s_knuckle_four: 'SENKA',        // ナックル・フォー
    // --- AJA 専用 ---
    s_final_cannon: 'AJA',          // 天下布舞・ファイナルキャノン
    c_barura: 'AJA',                // バルラ
    c_yunagi: ['AJA', 'GENEI'],     // ゆうなぎ（あじゃ・幻影の陣の両方）
    c_azya: 'AJA',                  // あじゃ
    c_urara: 'AJA',                 // ウララ
    c_amandava: 'AJA',              // amandava
    c_yuri: ['AJA', 'GENEI'],       // ユウリ（あじゃ・幻影の陣の両方）
    // --- YORUKA 専用 ---
    c_yoruka: 'YORUKA',             // yoRuka
    c_haruka: 'YORUKA',             // 遙
    c_setsuna: 'YORUKA',            // 刹那
    c_yuka: 'YORUKA',               // 悠霞
    s_hayakikoto: 'YORUKA',         // 疾きこと風の如く
    s_night_parade: 'YORUKA',       // ナイト・パレード
    // --- TSUBUMARU 専用 ---
    c_tsubumaru_truth: 'TSUBUMARU', // つぶまる(真の姿)
    c_dog: 'TSUBUMARU',             // 犬
    c_elephant: 'TSUBUMARU',        // エレガントエレファント
    c_ikirin: 'TSUBUMARU',          // イキリン
    c_panda: 'TSUBUMARU',           // パンダ
    c_tsulion: 'TSUBUMARU',         // ツライオン
    c_gorilla: 'TSUBUMARU',         // ゴリラ・ゴリラ・ゴリラ
    s_animal_paradise: 'TSUBUMARU', // アニマル・パラダイス
    s_leaving_early: 'TSUBUMARU',   // 早退します
    s_hamuchan_gather: 'TSUBUMARU', // 集まれハムチャン
    c_tsubumaru_human: 'TSUBUMARU', // つぶまる（人の姿）
    c_irakuma: 'TSUBUMARU',         // イラックマ（つぶまるクラスの動物・手札で働く仕組み）
    c_hamu_king: 'TSUBUMARU',       // ハムキング
    c_norinorisu: 'TSUBUMARU',      // ノリノリス
    c_gekiokojo: 'TSUBUMARU',       // 激オコジョ
    c_samishika: 'TSUBUMARU',       // サミシカ
    c_doyagi: 'TSUBUMARU',          // ドヤギ
    c_moukaeru: 'TSUBUMARU',        // モウカエル
    c_shintsubu: 'TSUBUMARU',       // つぶまる茶
    c_tsubumaru_ao: 'TSUBUMARU',    // つぶまる紺
    // --- GENEI（幻影の陣）専用（cardsGenei.ts）。死ぬなよ～！（TOKEN_SHINANAIYO）はトークンなので載せない ---
    c_soushippu: 'GENEI',           // 双疾風
    c_masasan: 'GENEI',             // まささん
    c_yuri_nt: 'GENEI',             // ユウリ-NT
    s_shindara: 'GENEI',            // 死んだらごめん。
    s_genei_jin: 'GENEI',           // 幻影の陣（コスト 10 なので制限カード）
    c_jinrai: 'GENEI',              // 迅雷
    c_tsukasa: 'GENEI',             // ツカサ
    // --- NEUTRAL（既定デッキの 2 クラス以上に入っている） ---
    s_3cats: 'NEUTRAL',             // 茶トラ
    c_ruiyu: 'NEUTRAL',             // ルイ・ユー
    c_y: 'NEUTRAL',                 // Y
    c_tsubumaru: 'NEUTRAL',         // つぶまる
    c_nayuta: 'NEUTRAL',            // なゆた
    c_kasuga: 'NEUTRAL',            // かすが
    c_bucchi: 'NEUTRAL',            // ぶっちー
    c_valkyrie: 'NEUTRAL',          // ヴァルキリー
    c_mono: 'NEUTRAL',              // Mono
    c_sara: 'NEUTRAL',              // sara（制限）
    c_blue_tsubaki: 'NEUTRAL',      // 青ツバキ
    c_alice: 'NEUTRAL',             // ありす
    s_keishou: 'YORUKA',            // 継承される力（yoRuka のデッキ専用・12-11 決定。1 枚まで・2027-01-02 決定）

    // デッキに入れられない（表に載せない）: TOKEN_* 全部、c_manary（ぶっちーが出す）、c_cyoriena（ルイ・ユーが出す）、
    // s_resignation_proxy（つぶまるが生成）、s_yucho_of_the_abyss・s_thats_mine（あじゃが生成）、
    // c_yamato（大和）・c_kyokune（曲音）は人物像と絵が決まるまで出さない（12-09 決定）
};

/** カードの所属。表に無い（デッキに入れられない）なら undefined、どのクラスでも入れられるなら 'NEUTRAL'、そうでなければ入れられるクラスの一覧 */
export function cardClassesOf(cardId: string): readonly ClassType[] | 'NEUTRAL' | undefined {
    if (typeof cardId !== 'string' || !Object.prototype.hasOwnProperty.call(CARD_POOL, cardId)) return undefined;
    const affiliation = CARD_POOL[cardId];
    if (affiliation === 'NEUTRAL') return 'NEUTRAL';
    return typeof affiliation === 'string' ? [affiliation] : affiliation;
}

/** そのクラスのデッキに入れられるか（自クラス専用・複数所属に含まれる・NEUTRAL） */
export function isCardAllowedInClass(cardId: string, cls: ClassType): boolean {
    const classes = cardClassesOf(cardId);
    return classes === 'NEUTRAL' || (!!classes && classes.includes(cls));
}

/** クラス専用のカードか（NEUTRAL・表に無いカードは false。複数所属も専用として扱う） */
export const isClassOnlyCard = (cardId: string): boolean => {
    const classes = cardClassesOf(cardId);
    return !!classes && classes !== 'NEUTRAL';
};

// 制限カード（デッキに 1 枚まで）。コスト 10 のカードは自動で制限カードになるので、ここにはそれ以外を足す。
export const RESTRICTED_CARDS: readonly string[] = [
    's_keishou', // 継承される力（攻撃力が最も高い相手を破壊して手札に加えるようにした時に、1 枚までにした・2027-01-02 決定）
];

// カードのタグ（Card.tags）の表示名。表に無いタグはそのまま出す
export const TAG_LABELS: Readonly<Record<string, string>> = {
    Knuckler: 'ナックラー',
};
export const tagLabel = (tag: string): string => TAG_LABELS[tag] ?? tag;

export const DECK_SIZE = 40;
export const MAX_COPIES = 3;
export const MAX_RESTRICTED_COPIES = 1;
// 2 枚までのカード（12-11 決定）。制限カード（1 枚まで）より軽い枠
export const LIMITED_COPIES: Readonly<Record<string, number>> = {
    c_sara: 2,              // sara（7 コストでランダム 2 体破壊。両者の最大PPが10以上で「すみませんが、これで終わりです。」）
    c_ruiyu: 2,             // ルイ・ユー
    c_y: 2,                 // Y（yoRuka のデッキだけ 3 枚まで。CLASS_COPY_LIMITS）
};
// クラスごとの上限の例外（そのクラスのデッキでは、こちらの枚数まで入れてよい）
export const CLASS_COPY_LIMITS: Readonly<Record<string, Partial<Record<ClassType, number>>>> = {
    c_y: { YORUKA: 3 },     // Y は yoRuka のデッキだけ 3 枚（12-11 決定）
};
// コストがこれ以上のカードは制限カード
export const RESTRICTED_COST = 10;
