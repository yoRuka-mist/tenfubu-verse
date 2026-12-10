// カードごとの攻撃エフェクトの割り当て（カード ID → エフェクト ID）。
//
// 使い方: 下の「おすすめ」の行の頭の // を消すと、そのカードの攻撃・ダメージ・破壊のエフェクトが変わる。
//   ここに無いカードは、カードの定義の attackEffectType のまま（今の見た目）。
//   エフェクトの見本は開発用の画面 fxlab.html（npm run dev のあと /tenfubu-verse/fxlab.html）で見られる。
//   一覧と理由は docs/v2/ATTACK_FX.md。
//
// 通信: 相手の版が古くても、相手には近い今までの種類（attackFx.ts の legacy）で見える。ずれて困る値ではない。
// 二つ名版（x1_*）は元のカードと別の ID なので、別々に決められる。
import type { AttackFxId } from './attackFx.ts';

export const CARD_FX_OVERRIDES: Readonly<Record<string, AttackFxId>> = {
    // ---- おすすめ（今は全部しまってある）。右のコメント: カード名・今の種類・理由 ----
    // ナックラー・盞華
    // c_senka_knuckler: 'MOMIJI_FIST',      // 盞華 / IMPACT / 炎の拳と紅葉の絵
    // c_yuki: 'RAPID_PUNCH',                // ユキ / IMPACT / 炎の拳の連打
    // c_shieko: 'RAPID_PUNCH',              // しゑこ / IMPACT / ナックラー
    // x1_yuki_momiji: 'MOMIJI_FIST',        // 〈紅葉拳〉ユキ / IMPACT / 二つ名そのもの
    // x1_shieko_kitsune: 'BLUE_FIRE',       // 〈狐面〉しゑこ / IMPACT / 狐面と青い火花の絵
    // x1_white_tsubaki_shihan: 'IMPACT',    // 〈師範〉白ツバキ / ICE / 掌打の絵
    // x1_senka_gourei: 'TACKLE',            // 〈号令〉盞華 / IMPACT / 全員で殴りに行く突撃
    // TOKEN_FLICKER_JAB: 'RAPID_PUNCH',     // フリッカージャブ / IMPACT / ジャブの連打
    // TOKEN_QUAKE_HOWLING: 'STOMP',         // クエイクハウリング / IMPACT / 地震（全体）
    // s_knuckle_four: 'RAPID_PUNCH',        // ナックル・フォー / IMPACT / 4 人の拳
    // x1_potechi_sogeki: 'SNIPE',           // 〈狙撃手〉ぽてち / SHOT / 狙撃手
    // c_potechi: 'SNIPE',                   // ぽてち / SHOT / 屋上でライフル
    // c_sia: 'CLAW',                        // しあ / SLASH / 狐の娘

    // あじゃ
    // c_barura: 'CARD_THROW',               // バルラ / FIRE / 道化
    // x1_barura_chushin: 'CARD_THROW',      // 〈忠臣〉バルラ / FIRE / 道化
    // c_yunagi: 'STOMP',                    // ゆうなぎ / SLASH / 鍬で田を打つ
    // x1_yunagi_hosaku: 'STOMP',            // 〈豊作〉ゆうなぎ / SLASH / 米俵
    // x1_azya_mamore: 'BARRIER_BREAK',      // お前たち、俺を守れ / THUNDER / 守りの結界の絵
    // x1_ruiyu_hanamizake: 'SAKURA',        // 〈花見酒〉ルイ・ユー / BLUE_FIRE / 花見
    // c_amandava: 'GUNFIRE',                // amandava / SHOT / 機械の翼で撃つ

    // yoRuka（ファントム）
    // c_haruka: 'SHADOW_SLASH',             // 遙 / SLASH / 紫の剣
    // x1_haruka_genei: 'SHADOW_SLASH',      // 〈幻影〉遙 / SLASH / 紫の剣
    // c_setsuna: 'IAI',                     // 刹那 / SUMI / 刹那の一閃（必殺）
    // x1_setsuna_kagebashiri: 'SHADOW_SLASH', // 〈影走り〉刹那 / SUMI / 影の刃
    // x1_haruka_kagenui: 'KAGENUI',         // 影縫い / SUMI / 名前そのもの
    // x1_y_suminagashi: 'INK_BRUSH',        // 〈墨流し〉Y / SUMI / 墨で書く
    // x1_yoruka_sumizome: 'INK_BRUSH',      // 〈墨染〉yoRuka / SUMI / 墨染の白黒の絵
    // c_yuka: 'SNIPE',                      // 悠霞 / SHOT / 銃
    // x1_yuka_gekka: 'MOONLIGHT',           // 〈月下〉悠霞 / SHOT / 満月の下

    // つぶまる（動物）
    // c_tsubumaru: 'FEATHER',               // つぶまる / SLASH / シマエナガ
    // x1_tsubumaru_osakini: 'FEATHER',      // お先に失礼します / SLASH / 飛んで帰る
    // x1_tsubumaru_oyabun: 'FEATHER',       // 〈親分〉つぶまる / SLASH / シマエナガ
    // x1_tsubumaru_hamuou: 'FEATHER',       // 〈ハム王〉つぶまる / SLASH / シマエナガ
    // x1_tsubumaru_yofukashi: 'FEATHER',    // 〈夜更かし〉つぶまる / SLASH / シマエナガ
    // s_leaving_early: 'FEATHER',           // 早退します / SLASH / 窓から飛んでいく鳥
    // c_tsubumaru_truth: 'RAPID_PUNCH',     // つぶまる(真の姿) / SLASH / 筋肉で殴る
    // c_tsubumaru_human: 'FEATHER',         // つぶまる（人の姿） / SLASH / 鷹を連れている
    // TOKEN_HAMUCHAN: 'BITE',               // ハムチャン / SLASH / ハムスター
    // s_hamuchan_gather: 'BITE',            // 集まれハムチャン / SLASH / ハムスター
    // c_dog: 'BITE',                        // 犬 / SLASH / 柴犬
    // c_tsulion: 'BITE',                    // ツライオン / SLASH / ライオン
    // c_irakuma: 'CLAW',                    // イラックマ / IMPACT / 熊
    // c_elephant: 'STOMP',                  // エレガントエレファント / IMPACT / 象
    // c_panda: 'TACKLE',                    // パンダ / IMPACT / 体当たり
    // x1_panda_okawari: 'BITE',             // 〈おかわり〉パンダ / IMPACT / 笹をかじる
    // c_ikirin: 'KICK',                     // イキリン / SLASH / キリンの蹴り
    // x1_ikirin_totsugeki: 'TACKLE',        // 〈突撃隊長〉イキリン / SLASH / 突撃
    // c_gorilla: 'SOUNDWAVE',               // ゴリラ・ゴリラ・ゴリラ / IMPACT / ドラム
    // x1_gorilla_drumming: 'SOUNDWAVE',     // 〈ドラミング〉ゴリラ / IMPACT / ドラミング
    // s_animal_paradise: 'STOMP',           // アニマル・パラダイス / SLASH / 動物の大群
    // TOKEN_CHATORA: 'CLAW',                // 茶トラ猫 / SLASH / 猫
    // TOKEN_SABATORA: 'CLAW',               // サバトラ猫 / SLASH / 猫
    // TOKEN_KIJITORA: 'CLAW',               // キジトラ猫 / SLASH / 猫

    // ニュートラル・トークン
    // c_kyokune: 'SOUNDWAVE',               // 曲音 / SLASH / 名前が「曲・音」
    // c_bucchi: 'SHURIKEN',                 // ぶっちー / SLASH / 忍者の絵
    // x1_bucchi_bucchiin: 'SHURIKEN',       // 〈ぶっち院〉ぶっちー / SLASH / 忍者
    // c_valkyrie: 'SPEAR',                  // ヴァルキリー / RAY / 槍を持つ
    // c_mono: 'GUNFIRE',                    // Mono / SHOT / 機械の銃
    // x1_mono_jusou: 'GUNFIRE',             // 〈重装〉Mono / SHOT / 重装の機械
    // c_sara: 'HOLY_PILLAR',                // sara / SHOT / 「有罪」の裁き
    // TOKEN_SORRY_THE_END: 'EXPLOSION',     // すみませんが、これで終わりです。 / SHOT / 全体の大技
    // c_blue_tsubaki: 'MOONLIGHT',          // 青ツバキ / SLASH / 夜の屋上
    // s_resignation_proxy: 'IAI',           // 退職代行 / SLASH / すっぱり辞める
    // c_cyoriena: 'SAKURA',                 // cyoriena / RAY / 桜と動物の絵
    // c_yamato: 'IAI',                      // 大和 / SLASH / 和の刀
    // c_kasuga: 'TACKLE',                   // かすが / SLASH / 体ひとつ
    // x1_kasuga_setchu: 'SNOWSTORM',        // 〈雪中〉かすが / SLASH / 雪山
    // x1_alice_renkin: 'ALCHEMY',           // 〈錬金術師〉ありす / FIRE / 錬金
    // TOKEN_SUIHYORYU: 'SNOWSTORM',         // 水氷龍 / ICE / 氷の龍
};
