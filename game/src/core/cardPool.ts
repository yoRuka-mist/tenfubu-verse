import type { ClassType } from './types';

// ===== デッキに入れられるカードの所属表（Ver 2.0 デッキ構築） =====
// ここに載っているカードだけがデッキに入れられる。載っていないカード（トークン・他のカードから生成されるだけのカード）は入れられない。
// 所属: そのクラス専用 / NEUTRAL（どのクラスでも入れられる）/ クラスの配列（そのどれかのデッキに入れられる。ユウリ・ゆうなぎ）。
// 分類は設計書 docs/v2/CARD_DESIGN_v2.md 1 章（12-09 決定）。拡張 1 弾（x1_*）は設計書 5.2 の所属。
// 所属を見る時は表を直接比べず、cardClassesOf・isCardAllowedInClass を使う。
export type CardAffiliation = ClassType | 'NEUTRAL' | readonly ClassType[];

export const CARD_POOL: Readonly<Record<string, CardAffiliation>> = {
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
    // --- GENEI（幻影の陣）専用（cardsGenei.ts）。死ぬなよ～！（TOKEN_SHINANAIYO）はトークンなので載せない ---
    c_soushippu: 'GENEI',           // 双疾風
    c_masasan: 'GENEI',             // まささん
    c_yuri_nt: 'GENEI',             // ユウリ-NT
    s_shindara: 'GENEI',            // 死んだらごめん。
    s_genei_jin: 'GENEI',           // 幻影の陣（コスト 10 なので制限カード）
    c_jinrai: 'GENEI',              // 迅雷（仮）
    c_tsukasa: 'GENEI',             // ツカサ（仮）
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
    s_keishou: 'YORUKA',            // 継承される力（yoRuka のデッキ専用・12-11 決定。制限にはしない）

    // ===== 拡張 1 弾『天下布舞 弐ノ舞 -ニュージェネシス-』 =====
    x1_yuki_momiji: 'SENKA',            // 〈紅葉拳〉ユキ
    x1_shieko_kitsune: 'SENKA',         // 〈狐面〉しゑこ
    x1_white_tsubaki_shihan: 'SENKA',   // 〈師範〉白ツバキ
    x1_potechi_sogeki: 'SENKA',         // 〈狙撃手〉ぽてち
    x1_senka_kensei: 'SENKA',           // 〈拳聖〉盞華
    x1_senka_gourei: 'SENKA',           // 〈号令〉盞華
    x1_urara_banshaku: 'AJA',           // 〈晩酌〉ウララ
    x1_azya_mamore: 'AJA',              // お前たち、俺を守れ
    x1_yunagi_hosaku: 'AJA',            // 〈豊作〉ゆうなぎ
    x1_barura_chushin: 'AJA',           // 〈忠臣〉バルラ
    x1_ruiyu_hanamizake: 'AJA',         // 〈花見酒〉ルイ・ユー
    x1_azya_shikikan: 'AJA',            // 〈指揮官〉あじゃ
    x1_setsuna_kagebashiri: 'YORUKA',   // 〈影走り〉刹那
    x1_haruka_kagenui: 'YORUKA',        // 影縫い
    x1_y_suminagashi: 'YORUKA',         // 〈墨流し〉Y
    x1_yuka_gekka: 'YORUKA',            // 〈月下〉悠霞
    x1_haruka_genei: 'YORUKA',          // 〈幻影〉遙
    x1_yoruka_sumizome: 'YORUKA',       // 〈墨染〉yoRuka
    x1_tsubumaru_osakini: 'TSUBUMARU',  // お先に失礼します
    x1_tsubumaru_oyabun: 'TSUBUMARU',   // 〈親分〉つぶまる
    x1_panda_okawari: 'TSUBUMARU',      // 〈おかわり〉パンダ
    x1_ikirin_totsugeki: 'TSUBUMARU',   // 〈突撃隊長〉イキリン
    x1_gorilla_drumming: 'TSUBUMARU',   // 〈ドラミング〉ゴリラ・ゴリラ・ゴリラ
    x1_tsubumaru_hamuou: 'TSUBUMARU',   // 〈ハム王〉つぶまる（制限）
    x1_manary_ashiyu: 'NEUTRAL',        // 〈足湯〉まなりー
    x1_tsubumaru_yofukashi: 'NEUTRAL',  // 〈夜更かし〉つぶまる
    x1_alice_renkin: 'NEUTRAL',         // 〈錬金術師〉ありす
    x1_bucchi_bucchiin: 'NEUTRAL',      // 〈ぶっち院〉ぶっちー
    x1_mono_jusou: 'NEUTRAL',           // 〈重装〉Mono
    x1_kasuga_setchu: 'NEUTRAL',        // 〈雪中〉かすが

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
    'x1_tsubumaru_hamuou',  // 〈ハム王〉つぶまる（ハムチャン 3 体。人の姿の超進化の疾走と重なる）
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
    c_sara: 2,              // sara（7 コストでランダム 2 体破壊。11 ターン以降の「すみませんが、これで終わりです。」）
    c_ruiyu: 2,             // ルイ・ユー
    c_y: 2,                 // Y（yoRuka のデッキだけ 3 枚まで。CLASS_COPY_LIMITS）
};
// クラスごとの上限の例外（そのクラスのデッキでは、こちらの枚数まで入れてよい）
export const CLASS_COPY_LIMITS: Readonly<Record<string, Partial<Record<ClassType, number>>>> = {
    c_y: { YORUKA: 3 },     // Y は yoRuka のデッキだけ 3 枚（12-11 決定）
};
// コストがこれ以上のカードは制限カード
export const RESTRICTED_COST = 10;
