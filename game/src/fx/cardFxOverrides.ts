// カードごとの攻撃エフェクトの割り当て（カード ID → エフェクト ID）。
//
// 使い方: 1 行 = 1 枚。行があるカードは、攻撃・ダメージ・破壊のエフェクトがその種類になる。
//   行の頭に // を付けるか行を消すと、カードの定義の attackEffectType（前の見た目）に戻る。
//   ここに無いカードは、カードの定義の attackEffectType のまま。
//   エフェクトの見本は開発用の画面 fxlab.html（npm run dev のあと /tenfubu-verse/fxlab.html）で見られる。
//   一覧と理由は docs/v2/ATTACK_FX.md。
//
// 通信: 相手の版が古くても、相手には近い今までの種類（attackFx.ts の legacy）で見える。ずれて困る値ではない。
import type { AttackFxId } from './attackFx.ts';

export const CARD_FX_OVERRIDES: Readonly<Record<string, AttackFxId>> = {
    // ---- おすすめを全部有効にしてある（2026-12-11）。右のコメント: カード名・前の種類・理由 ----
    // 外したおすすめ（合わない・攻撃もダメージも出さないカードなので、行を置いていない）:
    //   集まれハムチャン（BITE）・アニマル・パラダイス（STOMP）
    //     → どれもダメージを与えないスペルで、エフェクトが出る場面が無い
    //   しあ（CLAW）・青ツバキ（MOONLIGHT）・かすが（TACKLE）→ カードの文と名前からは、その種類につながる物が見つからない（絵だけを根拠にしていた）
    // ナックラー・盞華
    c_senka_knuckler: 'MOMIJI_FIST',      // 盞華 / IMPACT / 炎の拳と紅葉の絵
    c_yuki: 'RAPID_PUNCH',                // ユキ / IMPACT / 炎の拳の連打
    c_shieko: 'RAPID_PUNCH',              // しゑこ / IMPACT / ナックラー
    TOKEN_FLICKER_JAB: 'RAPID_PUNCH',     // フリッカージャブ / IMPACT / ジャブの連打
    TOKEN_QUAKE_HOWLING: 'STOMP',         // クエイクハウリング / IMPACT / 地震（全体）
    s_knuckle_four: 'RAPID_PUNCH',        // ナックル・フォー / IMPACT / 4 人の拳
    s_meteor_fist: 'METEOR_FIST',         // メテオフィスト / IMPACT / 天から降る橙の拳
    c_potechi: 'SNIPE',                   // ぽてち / SHOT / 屋上でライフル

    // あじゃ
    c_barura: 'CARD_THROW',               // バルラ / FIRE / 道化
    c_yunagi: 'STOMP',                    // ゆうなぎ / SLASH / 鍬で田を打つ
    c_amandava: 'GUNFIRE',                // amandava / SHOT / 機械の翼で撃つ

    // yoRuka（ファントム）
    c_haruka: 'SHADOW_SLASH',             // 遙 / SLASH / 紫の剣
    c_setsuna: 'IAI',                     // 刹那 / SUMI / 刹那の一閃（必殺）
    c_yuka: 'SNIPE',                      // 悠霞 / SHOT / 銃

    // つぶまる（動物）
    c_tsubumaru: 'FEATHER',               // つぶまる / SLASH / シマエナガ
    s_leaving_early: 'FEATHER',           // 早退します / SLASH / 窓から飛んでいく鳥
    c_tsubumaru_truth: 'RAPID_PUNCH',     // つぶまる(真の姿) / SLASH / 筋肉で殴る
    c_tsubumaru_human: 'FEATHER',         // つぶまる（人の姿） / SLASH / 鷹を連れている
    TOKEN_HAMUCHAN: 'BITE',               // ハムチャン / SLASH / ハムスター
    c_hamu_king: 'STOMP',                 // ハムキング / IMPACT / 王者の威圧・踏みつけ
    c_norinorisu: 'TACKLE',               // ノリノリス / SLASH / 跳ねる体当たり
    c_gekiokojo: 'BITE',                  // 激オコジョ / SLASH / 牙をむく
    c_samishika: 'KICK',                  // サミシカ / IMPACT / 鹿の蹴り
    c_doyagi: 'TACKLE',                   // ドヤギ / IMPACT / 頭突き
    c_moukaeru: 'TACKLE',                 // モウカエル / IMPACT / 飛びかかる
    c_shintsubu: 'FEATHER',               // つぶまる茶 / SLASH / 鳥を連れている
    c_tsubumaru_ao: 'FEATHER',            // つぶまる紺 / ICE / 鳥を連れている
    c_dog: 'BITE',                        // 犬 / SLASH / 柴犬
    c_tsulion: 'BITE',                    // ツライオン / SLASH / ライオン
    c_irakuma: 'CLAW',                    // イラックマ / IMPACT / 熊
    c_elephant: 'STOMP',                  // エレガントエレファント / IMPACT / 象
    c_panda: 'TACKLE',                    // パンダ / IMPACT / 体当たり
    c_ikirin: 'KICK',                     // イキリン / SLASH / キリンの蹴り
    c_gorilla: 'SOUNDWAVE',               // ゴリラ・ゴリラ・ゴリラ / IMPACT / ドラム
    TOKEN_CHATORA: 'CLAW',                // 茶トラ猫 / SLASH / 猫
    TOKEN_SABATORA: 'CLAW',               // サバトラ猫 / SLASH / 猫
    TOKEN_KIJITORA: 'CLAW',               // キジトラ猫 / SLASH / 猫

    // ニュートラル・トークン
    c_kyokune: 'SOUNDWAVE',               // 曲音 / SLASH / 名前が「曲・音」
    c_bucchi: 'SHURIKEN',                 // ぶっちー / SLASH / 忍者の絵
    c_valkyrie: 'SPEAR',                  // ヴァルキリー / RAY / 槍を持つ
    c_mono: 'GUNFIRE',                    // Mono / SHOT / 機械の銃
    c_sara: 'GUNFIRE',                    // sara / SHOT / 銃の連射（Mono と同じ）
    TOKEN_SORRY_THE_END: 'GUNFIRE',       // すみませんが、これで終わりです。 / SHOT / 銃の連射（sara・Mono と同じ）
    s_resignation_proxy: 'IAI',           // 退職代行 / SLASH / すっぱり辞める
    c_cyoriena: 'SAKURA',                 // cyoriena / RAY / 桜と動物の絵
    c_yamato: 'IAI',                      // 大和 / SLASH / 和の刀
    TOKEN_SUIHYORYU: 'SNOWSTORM',         // 水氷龍 / ICE / 氷の龍
};
