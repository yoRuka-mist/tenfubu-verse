import type { ClassType } from './types';

// ===== デッキに入れられるカードの所属表（Ver 2.0 デッキ構築） =====
// ここに載っているカードだけがデッキに入れられる。載っていないカード（トークン・他のカードから生成されるだけのカード）は入れられない。
// 所属: そのクラス専用 / NEUTRAL（どのクラスでも入れられる）。正式な分類が決まったら、この表を差し替える。
// 仮の分類（2026-12-09）: 既定デッキで 1 クラスだけに入っているカード → そのクラス、2 クラス以上 → NEUTRAL、
// どの既定デッキにも無く、他のカードから生成されることも無いカード → NEUTRAL。
export type CardAffiliation = ClassType | 'NEUTRAL';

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
    c_yunagi: 'AJA',                // ゆうなぎ
    c_azya: 'AJA',                  // あじゃ
    c_urara: 'AJA',                 // ウララ
    c_amandava: 'AJA',              // amandava
    c_yuri: 'AJA',                  // ユウリ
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
    c_sara: 'NEUTRAL',              // sara
    c_blue_tsubaki: 'NEUTRAL',      // 青ツバキ
    c_alice: 'NEUTRAL',             // ありす
    // --- NEUTRAL（どの既定デッキにも無く、生成もされない） ---
    c_kyokune: 'NEUTRAL',           // 曲音
    c_yamato: 'NEUTRAL',            // 大和
    s_keishou: 'NEUTRAL',           // 継承される力
    c_irakuma: 'NEUTRAL',           // イラックマ
    // デッキに入れられない（表に載せない）: TOKEN_* 全部、c_yunagi_ward・c_nayuta_ward（生成専用）、
    // c_manary（ぶっちーが出す）、c_cyoriena（ルイ・ユーが出す）、s_resignation_proxy（つぶまるが生成）、
    // s_yucho_of_the_abyss・s_thats_mine（あじゃが生成）
};

// 制限カード（デッキに 1 枚まで）。コスト 10 のカードは自動で制限カードになるので、ここにはそれ以外を足す。
export const RESTRICTED_CARDS: readonly string[] = [];

export const DECK_SIZE = 40;
export const MAX_COPIES = 3;
export const MAX_RESTRICTED_COPIES = 1;
// コストがこれ以上のカードは制限カード
export const RESTRICTED_COST = 10;
