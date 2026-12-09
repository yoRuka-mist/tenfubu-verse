# tenfubu-verse Ver 2.0 カード設計書（デッキ構築・拡張パック）

- 状態: 案（ユーザーの OK 待ち。実装はまだしない）
- 作成: 2026-12-09
- クラス: **4 つ**（SENKA 盞華・AJA あじゃ・YORUKA yoRuka・TSUBUMARU つぶまる）
- 元にした物: `game/src/core/engine.ts`（MOCK_CARDS・4 クラスのデッキテンプレート）、`game/src/core/types.ts`、`game/src/core/abilities.ts`、`game/public/cards/` のカード絵、ルール担当の仮の分類 `game/src/core/cardPool.ts`（ブランチ v2/deck-rules）

---

## 0. 先に決めてほしい事（ユーザーに確認）

| # | 確認したい事 | この設計書での仮の答え |
|---|---|---|
| Q1 | 「制限カードは 1 枚まで」は「**制限カード 1 種類につき 1 枚まで**」か「**デッキ全体で制限カードは合計 1 枚まで**」か | **1 種類につき 1 枚まで**。今の SENKA テンプレートに 10 コストが 2 種類（かすが・ナックル・フォー）、TSUBUMARU テンプレートにも 2 種類（かすが・アニマル・パラダイス）入っているので、「合計 1 枚」だとテンプレートが組めなくなる（ルール担当の `MAX_RESTRICTED_COPIES = 1` も 1 種類ごとの意味と読める） |
| Q2 | どのテンプレートにも入っていないカード（**大和**・**曲音**・**継承される力**・**イラックマ**）の扱い。ルール担当の仮の分類では 4 枚とも NEUTRAL。大和と曲音はフレーバーテキストが無く、曲音は絵（`kyokune.jpg`）も無い | 継承される力は NEUTRAL・制限。**イラックマはつぶまるクラスの動物（手札で働く効果もつぶまるクラスの仕組み）なので TSUBUMARU 専用を提案**（ルール担当の表と違う）。大和・曲音は「人物像と絵が決まるまで出さない」か、ルール担当の表どおり NEUTRAL で出すか |
| Q3 | つぶまるクラスの動物たち（犬・パンダ・イキリン・ゴリラ・ゴリラ・ゴリラ など）は、**仲間の誰かを表しているのか、ただの動物か**。フレーバーテキストが 1 枚も無いので分からない | 分からないので、拡張の TSUBUMARU の二つ名版は動物の見た目と既存の効果だけから作り、人物像は足していない。誰かを表しているなら、二つ名・フレーバーを本人に合わせて直す |
| Q4 | 二つ名の付け方の雰囲気（本人が嫌がらないか）。特に〈ぶっち院〉ぶっちー（盞華の呼び方「ぶっち院」を借りた。意味が分からないまま使っている）、〈重装〉Mono のフレーバー（四字熟語アンチをいじっている）、〈夜更かし〉つぶまる | 本人たちの普段の呼ばれ方に合わせて差し替えてよい。差し替え候補を 5.5 に書いた |
| Q5 | 既存の名前で判定している効果（あじゃの「つぶまる・ゆうなぎ・なゆた のコスト -2」、つぶまる（人の姿）の「ハムチャンに疾走」など）を、**二つ名版にも効かせるか** | **効かせる**（同じ人物なので）。ただし盞華の常在効果（ナックラーに疾走・コスト -2）は元の「盞華」のカード文にしか書いていないので、二つ名版の盞華には無い |

---

## 1. 既存カードの分類表

### 1.1 分け方の決まり（ルール担当の仮の分類と同じ）

1. **2 つ以上のクラスのテンプレートに入っているカード → NEUTRAL（共通）**。今の 4 つのテンプレートをそのまま合法なデッキとして残すため。
2. **1 つのクラスのテンプレートにだけ入っているカード → そのクラス専用**。
3. **どのテンプレートにも入っていないカード → 個別に判断**（Q2）。
4. **トークン（`tags: ['Token']`）と、他のカードが出す・手札に加える専用のカード → デッキに入れられない**。
5. クラスは「人」ではなく「カード」に付く。同じ人物でも、二つ名版は別のクラスにしてよい（例: つぶまるは NEUTRAL だが、二つ名版の〈親分〉つぶまるは TSUBUMARU 専用）。

テンプレートの枚数は「SE / AJ / YO / TS」の順（SENKA / AJA / YORUKA / TSUBUMARU）。
**ルール担当の `cardPool.ts` との違いはイラックマ 1 枚だけ**（こちらは TSUBUMARU を提案・Q2）。

### 1.2 SENKA（盞華）専用

| カード | コスト | 種類 | テンプレート (SE/AJ/YO/TS) | 理由 |
|---|---|---|---|---|
| 盞華 | 8 | フォロワー | 3/-/-/- | クラスの顔。ナックラーに疾走・コスト -2 |
| ユキ | 3 | フォロワー | 3/-/-/- | ナックラー。突進＋進化で全体 +1/+1 |
| 白ツバキ | 4 | フォロワー | 3/-/-/- | ナックラー。耐性・根性で殴り続ける |
| しゑこ | 2 | フォロワー | 3/-/-/- | ナックラー。白ツバキの相方 |
| ぽてち | 3 | フォロワー | 3/-/-/- | 守護＋ドロー。「てんふぶのヤベー2人」で出る |
| しあ | 2 | フォロワー | 2/-/-/- | SENKA にだけ入っている小型の除去。中身はどのクラスでも使えるので、NEUTRAL に移してもよい（どちらでも可） |
| 侍茶 | 2 | スペル | 3/-/-/- | 全体強化。横に並べる SENKA と相性がよい |
| てんふぶのヤベー2人 | 4 | スペル | 3/-/-/- | ユキ（ナックラー）とぽてちを出す |
| クレイジー・ナックラーズ | 5 | スペル | 2/-/-/- | 白ツバキ・しゑこを出す。ナックラー専用 |
| ナックル・フォー | 10 | スペル | 1/-/-/- | SENKA の 10 コスト。**制限** |

### 1.3 AJA（あじゃ）専用

| カード | コスト | 種類 | テンプレート | 理由 |
|---|---|---|---|---|
| あじゃ | 8 | フォロワー | -/3/-/- | クラスの顔 |
| ウララ | 3 | フォロワー | -/3/-/- | 守護・バリア・回復。AJA の守りの軸 |
| ゆうなぎ | 2 | フォロワー | -/3/-/- | あじゃのコスト -2 の対象。米（回復）を出す |
| バルラ | 4 | フォロワー | -/3/-/- | フレーバーがあじゃとの出会い |
| amandava | 5 | フォロワー | -/2/-/- | 体力 1 にする除去 |
| ユウリ | 5 | フォロワー | -/2/-/- | 水氷龍（守護・突進の一時壁） |
| 天下布舞・ファイナルキャノン | 10 | スペル | -/1/-/- | AJA の 10 コスト。**制限**。フレーバーは盞華の台詞だが、「最大体力 1」と SENKA の疾走ダメージが組み合わさると一撃で終わるので、AJA 専用のまま |

### 1.4 YORUKA（yoRuka）専用

| カード | コスト | 種類 | テンプレート | 理由 |
|---|---|---|---|---|
| yoRuka | 8 | フォロワー | -/-/3/- | クラスの顔。ネクロマンス 8 で蘇る |
| 遙 | 7 | フォロワー | -/-/3/- | 悠霞・刹那を出す。ネクロマンス |
| 悠霞 | 5 | フォロワー | -/-/3/- | 守護・オーラ。墓地を増やす |
| 刹那 | 3 | フォロワー | -/-/3/- | 疾走・必殺。墓地を増やす |
| 疾きこと風の如く | 4 | スペル | -/-/3/- | 刹那 2 体 |
| ナイト・パレード | 10 | スペル | -/-/1/- | YORUKA の 10 コスト。**制限** |

### 1.5 TSUBUMARU（つぶまる）専用

| カード | コスト | 種類 | テンプレート | 理由 |
|---|---|---|---|---|
| つぶまる（人の姿） | 6 | フォロワー | -/-/-/3 | クラスの顔。ハムチャンを出し、超進化でハムチャンに疾走 |
| つぶまる(真の姿) | 3 | フォロワー | -/-/-/3 | コンボの数だけ攻撃力が上がる疾走 |
| 犬 | 2 | フォロワー | -/-/-/3 | 味方を手札に戻す（出し直し） |
| エレガントエレファント | 4 | フォロワー | -/-/-/2 | 守護＋ランダム破壊 |
| イキリン | 3 | フォロワー | -/-/-/3 | 毎ターン ハムチャンを手札に |
| パンダ | 1 | フォロワー | -/-/-/3 | ハムチャン＋コンボ 3 で 3 ダメージ |
| ツライオン | 5 | フォロワー | -/-/-/3 | 2 ドロー。手札の枚数だけダメージ |
| ゴリラ・ゴリラ・ゴリラ | 8 | フォロワー | -/-/-/3 | 味方が場を離れるたびコスト -1 |
| 早退します | 1 | スペル | -/-/-/3 | 味方を手札に戻す＋2 ダメージ |
| 集まれハムチャン | 1 | スペル | -/-/-/3 | ハムチャン 2 枚 |
| アニマル・パラダイス | 10 | スペル | -/-/-/1 | TSUBUMARU の 10 コスト。**制限** |
| イラックマ（提案・Q2） | 6 | フォロワー | -/-/-/- | テンプレートに無いが、動物でつぶまるクラスの「手札で働く」仕組みのカード |

### 1.6 NEUTRAL（共通）

| カード | コスト | 種類 | テンプレート (SE/AJ/YO/TS) | 理由 |
|---|---|---|---|---|
| かすが | 10 | フォロワー | 1/1/1/1 | 全クラスに 1 枚。**制限** |
| ルイ・ユー | 7 | フォロワー | 1/2/1/2 | 全クラス |
| Y | 6 | フォロワー | 2/2/3/1 | 全クラス。製作者（yoRuka と同じ見た目）だが YORUKA 専用にすると他のテンプレートが崩れる |
| sara | 7 | フォロワー | 1/2/1/- | 3 クラス。**制限（新規）**。2 章を参照 |
| Mono | 3 | フォロワー | 3/2/2/- | 3 クラス |
| つぶまる | 2 | フォロワー | -/3/3/3 | 3 クラス |
| 茶トラ | 2 | スペル | -/2/3/3 | 3 クラス |
| ヴァルキリー | 6 | フォロワー | 1/3/-/- | SENKA・AJA |
| ぶっちー | 5 | フォロワー | 2/-/2/- | SENKA・YORUKA |
| 青ツバキ | 2 | フォロワー | 3/-/3/- | SENKA・YORUKA |
| なゆた | 4 | フォロワー | -/3/3/- | AJA・YORUKA。あじゃのコスト -2 の対象 |
| ありす | 3 | フォロワー | -/3/2/- | AJA・YORUKA |
| 継承される力 | 9 | スペル | -/-/-/- | 未使用（Q2）。NEUTRAL・**制限** |
| 大和・曲音 | 5・4 | フォロワー | -/-/-/- | 未使用（Q2）。ルール担当の表では NEUTRAL。こちらは保留を提案 |

### 1.7 デッキに入れられないカード（トークン・生成専用）

| カード | 出どころ |
|---|---|
| 茶トラ猫の日向ぼっこ・サバトラ猫の散歩・キジトラ猫のごはん | 茶トラ |
| 米 | ゆうなぎ（守護版）、拡張の〈豊作〉ゆうなぎ |
| 大盛りごはん | ゆうなぎの進化時 |
| フリッカージャブ・クエイクハウリング・バックハンドスマッシュ | 盞華の超進化時 |
| まなりー | ぶっちー（`Token` タグ付き） |
| cyoriena | ルイ・ユー（`Token` タグ付き） |
| 翼 | cyoriena の進化時 |
| 水氷龍 | ユウリ |
| すみませんが、これで終わりです。 | sara（11 ターン以降） |
| 退職代行 | つぶまるの進化時 |
| 悠長・オブ・ジ・アビス・それ俺のやぞ！ | あじゃの超進化時 |
| ハムチャン | つぶまるクラスの各カード |
| ゆうなぎ（`c_yunagi_ward`）・なゆた（`c_nayuta_ward`） | **どこからも使われていない古い守護版**。元のカードと名前が同じなので、名前で探す処理（`getCardDefinition`）とぶつかる恐れがある。Ver 2.0 の実装の時に消すか、ID を変える |

---

## 2. 制限カード（デッキに 1 枚まで）

### 2.1 既存カード

| カード | クラス | コスト | 制限にする理由 |
|---|---|---|---|
| かすが | NEUTRAL | 10 | 10 コストは全部制限（決定済み）。自分以外を全部破壊して 8/8 が残る |
| ナックル・フォー | SENKA | 10 | 10 コスト。ランダム 4 体破壊＋4 ドロー＋4 回復 |
| 天下布舞・ファイナルキャノン | AJA | 10 | 10 コスト。相手の最大体力を 1 にする＝事実上の勝ち確定 |
| ナイト・パレード | YORUKA | 10 | 10 コスト。刹那（疾走・必殺）で盤面を埋める |
| アニマル・パラダイス | TSUBUMARU | 10 | 10 コスト。手札 9 枚まで引き、全部 -1、PP 7 回復＝同じターンにもう一度大きく動ける |
| 継承される力 | NEUTRAL | 9 | 相手の一番強いフォロワーを奪って 0 コストで出し直せる。3 枚だと相手の切り札を何度も奪えて、相手が大型を出せなくなる |
| sara | NEUTRAL | 7 | 7 コストでランダム 2 体破壊＋4/6。11 ターン以降は「すみませんが、これで終わりです。」（3 コストで相手全体 5・リーダー 5・3 ドロー・sara をもう 1 体）が手札に来る。3 枚積むと後半は毎ターン盤面を消されて取り返しがつかない |

`cardPool.ts` の `RESTRICTED_CARDS` に足すのは **`s_keishou`・`c_sara`**（10 コストは自動で制限）と、2.2 の 4 枚。

**テンプレートの直し（制限のせいで必要になる所だけ）**: AJA の sara を 2 → 1 枚にし、ユウリを 2 → 3 枚にする（40 枚のまま）。ほかのテンプレートは制限カードが元から 1 枚なので変えなくてよい。

### 2.2 拡張パックの制限カード（クラスごとに「拡張の切り札」を 1 枚ずつ）

| カード | クラス | 理由 |
|---|---|---|
| 〈号令〉盞華 | SENKA | 自分の全員 +1/+1 と、条件付きで全員に突進。2 枚目を引くと盤面の取り合いが一方的になる |
| 〈指揮官〉あじゃ | AJA | 自分の全員に守護＋条件付きで 1 体破壊。重ねると相手が攻めの道を失う |
| 〈墨染〉yoRuka | YORUKA | 墓地が溜まった後半に、除去・全体ダメージを 1 枚で両方こなす |
| 〈ハム王〉つぶまる | TSUBUMARU | 1 枚で盤面をハムチャンで埋める。つぶまる（人の姿）の超進化（ハムチャンに疾走）と重なると 1 ターンで大量のダメージ |

### 2.3 今は制限にしないが、実戦の結果を見るカード

| カード | 心配な所 |
|---|---|
| ヴァルキリー | 6 コスト 6/6 守護・バリア・オーラで、毎ターンバリアが戻る。AJA テンプレートに 3 枚入っている |
| Mono | 3 コストで 5 ダメージを 2 回。3 クラスで使われる |
| Y | 6 コストで 1 体に 4＋全体 2、進化で全体 3 |
| 〈花見酒〉ルイ・ユー | 回復のたびに相手のリーダーに 1。米を大量に出すと速すぎるかもしれない（5.3 の実装メモで上限を付けられる） |
| 〈突撃隊長〉イキリン | ハムチャンが多い時の全体強化。〈ハム王〉つぶまると同じターンに使うと強い |

元からの各クラスの顔（盞華・あじゃ・yoRuka・つぶまる（人の姿））は、クラスの遊び方そのものなので制限にしない。

---

## 3. クラスの戦い方と、拡張で増やす型

### 3.1 SENKA（盞華）— ナックラーで殴る速攻

- 今の戦い方: ユキ・白ツバキ・しゑこ（ナックラー・突進）で序盤から盤面を取り、侍茶・ユキの進化で全体を強くする。
- 8 コストの盞華を出すと、手札のナックラーのコストが -2・場のナックラー全員が疾走になり、盞華自身もダブル攻撃で一気に削る。
- 除去は Mono・Y・sara・青ツバキの共通カードに頼る。ナックル・フォーで後半に手札を取り戻す。
- 拡張で増やす型:
  - **拳撃型**（新トリガー「攻撃時」）: 殴るたびに味方のナックラーが強くなる・相手を削る。盞華の疾走と合わせると「出したターンから効果が出る」。
  - **総力型**（新条件「連携」）: 横に並べ、並んだ数で効果が強くなる。ナックラーでないフォロワーも〈師範〉白ツバキで「ナックラーにする」ので、盞華の疾走に乗れる。

### 3.2 AJA（あじゃ）— 守って回復し、あじゃで返す中速

- 今の戦い方: ウララ・なゆた・ヴァルキリー・つぶまるの守護で壁を作り、ルイ・ユー・ウララで回復して時間を稼ぐ。
- 除去が多い（ありす・amandava・Mono・Y・sara・ルイ・ユー）。あじゃは手札のつぶまる・ゆうなぎ・なゆたを -2 し、超進化で 3 人を出して全員を強化する。
- 最後はファイナルキャノン（相手の最大体力 1）か、あじゃの 3 ダメージで締める。
- 拡張で増やす型:
  - **宴型**（新トリガー「自分のリーダーが回復するたび」）: 今は「時間を稼ぐだけ」の回復を、フォロワーの強化や相手リーダーへのダメージに変える。ゆうなぎの米が燃料になる。
  - **親衛隊型**（新条件「連携」＋守護）: 「お前たち、俺を守れ」を形にした型。守護を配り、仲間が並んだ数で効果が出る。

### 3.3 YORUKA（yoRuka）— 墓地を使う変則型

- 今の戦い方: 刹那（疾走・必殺・ラストワードで墓地 +2）、遙・悠霞（ラストワードで墓地を増やす）で墓地を溜める。
- 溜めた墓地をネクロマンスで使い、yoRuka（8 コスト、ネクロマンス 8 で蘇る）・遙の超進化・ナイト・パレードで大きく返す。
- 隠密の Y・遙で、相手に狙わせずに盤面に残る。茶トラ・ぶっちー・つぶまるで数を出して墓地の燃料にする。
- 拡張で増やす型:
  - **残夢型**（新条件「残夢」＝墓地の枚数を見るだけで減らさない）: 今のネクロマンス（墓地を使い切る）と取り合いにならない、もう一つの墓地の使い方。
  - **影討ち型**（隠密＋新トリガー「攻撃時」）: 隠密で生き残り、攻撃した時に効果が出る。隠密が外れる＝攻撃した時なので、「隠れて、出た瞬間に仕事をする」型になる。

### 3.4 TSUBUMARU（つぶまる）— 手札を回してコンボでつなぐ

- 今の戦い方: パンダ・集まれハムチャン・イキリンでハムチャン（1 コスト 1/1 突進）を手札に溜め、1 ターンにたくさんのカードを出して「コンボ」を稼ぐ。
- 犬・早退しますで味方を手札に戻し、ファンファーレを出し直す。味方が場を離れるとゴリラ・ゴリラ・ゴリラのコストが下がる。
- つぶまる(真の姿)はコンボの数だけ攻撃力が上がる疾走で締める。つぶまる（人の姿）は相手を ハムチャンに変え、超進化で自分のハムチャン全員を疾走にする。アニマル・パラダイスで手札と PP を取り戻して、もう一回動く。
- 拡張で増やす型:
  - **ハムチャン軍団型**: ハムチャンを「手札に溜める」から「場に並べて強くする」へ。ハムチャンを直接出すカードと、ハムチャン全員の強化で横に広げる。
  - **早退（出し直し）型**: 手札に戻すカードを増やし、戻すたびに得をするカード（コストが下がる・ファンファーレが軽い）で回す。戻す＝もう一度出す＝コンボも増えるので、今のコンボの仕組みと重なる。

### 3.5 入れ替えの例（今のテンプレートからの差し替えだけで組める）

テンプレートは崩さず、**6〜8 枚を差し替えるだけで新しい型になる**ように作った。例:

| 型 | 抜く | 入れる |
|---|---|---|
| SENKA 拳撃型 | ぽてち 3・しあ 2・ぶっちー 1 | 〈紅葉拳〉ユキ 3・〈狐面〉しゑこ 2・〈拳聖〉盞華 1 |
| SENKA 総力型 | しあ 2・Mono 2・青ツバキ 1・sara 1 | 〈師範〉白ツバキ 3・〈狙撃手〉ぽてち 2・〈号令〉盞華 1 |
| AJA 宴型 | ありす 3・茶トラ 2・Mono 2 | 〈晩酌〉ウララ 3・〈豊作〉ゆうなぎ 2・〈花見酒〉ルイ・ユー 2 |
| AJA 親衛隊型 | ありす 3・茶トラ 2・amandava 1 | お前たち、俺を守れ 3・〈忠臣〉バルラ 2・〈指揮官〉あじゃ 1 |
| YORUKA 残夢型 | なゆた 3・ぶっちー 2・ありす 1 | 〈墨流し〉Y 3・影縫い 2・〈墨染〉yoRuka 1 |
| YORUKA 影討ち型 | つぶまる 3・茶トラ 3 | 〈影走り〉刹那 3・〈月下〉悠霞 2・〈幻影〉遙 1 |
| TSUBUMARU 軍団型 | ルイ・ユー 2・茶トラ 3・Y 1 | 〈親分〉つぶまる 3・〈突撃隊長〉イキリン 2・〈ハム王〉つぶまる 1 |
| TSUBUMARU 早退型 | 茶トラ 3・エレガントエレファント 2・ツライオン 1 | お先に失礼します 3・〈おかわり〉パンダ 2・〈ドラミング〉ゴリラ・ゴリラ・ゴリラ 1 |

（AJA は 2.1 の sara 1 枚・ユウリ 3 枚の直しの後のテンプレートが元。どの型も 40 枚のまま）
NEUTRAL の新カード（N1〜N6）は、どの型にも「あと 1〜2 枚の入れ替え候補」として入る。

---

## 4. 拡張パックの名前の候補

1. **『天下布舞 弐ノ舞 ―百面相―』**（にのまい ひゃくめんそう）: 2 つ目の舞台、みんなの別の顔。
2. **『てんふぶバース 異聞録』**（いぶんろく）: 本編とは別の姿・別の話の記録。
3. **『宵ノ宴』**（よいのうたげ）: 夜の宴。短くて呼びやすい。

---

## 5. 拡張パックの新カード（30 枚）

### 5.1 表記の形と、元のカードとの関係

- **表示名は『〈二つ名〉名前』**（例: 〈紅葉拳〉ユキ）。カードの枠では、二つ名を名前の上に小さく、名前を今と同じ大きさで出す。バトルログ・ギャラリーでは 1 行で『〈紅葉拳〉ユキ』。
- **元のカードとは別のカード**。デッキには元のカードと二つ名版を両方入れてよい。「同名 3 枚まで」は二つ名まで含めた名前で数える（ユキ 3 枚＋〈紅葉拳〉ユキ 3 枚は OK）。
- **人物（キャラ）としては同じ**。「『ゆうなぎ』のコストを -2」「ハムチャンに疾走」のような名前で人物を指す効果は、二つ名版にも効く（Q5）。逆に「『刹那』1 体を場に出す」のようにカードを出す効果は、書いてあるカードそのもの（元の刹那）を出す。
- スペルは人物を絵に描くが、名前は普通のスペル名にする（二つ名は付けない）。
- ID の形: `x1_<元の ID の短い名前>_<二つ名のローマ字>`（例: `x1_yuki_momiji`）。`x1` は拡張 1 弾の印。

### 5.2 一覧

配分: **各クラス 6 枚（型ごとに 3 枚）＋NEUTRAL 6 枚＝30 枚**。
種類: F＝フォロワー、S＝スペル。制限は「制」。

| # | 表示名 | 元のキャラ | 所属 | コスト | 攻/体 | 種類 | 型 | 制 |
|---|---|---|---|---|---|---|---|---|
| S1 | 〈紅葉拳〉ユキ | ユキ | SENKA | 2 | 2/1 | F | 拳撃 | |
| S2 | 〈狐面〉しゑこ | しゑこ | SENKA | 2 | 1/2 | F | 拳撃 | |
| S3 | 〈師範〉白ツバキ | 白ツバキ | SENKA | 3 | 2/3 | F | 総力 | |
| S4 | 〈狙撃手〉ぽてち | ぽてち | SENKA | 4 | 3/3 | F | 総力 | |
| S5 | 〈拳聖〉盞華 | 盞華 | SENKA | 5 | 3/4 | F | 拳撃 | |
| S6 | 〈号令〉盞華 | 盞華 | SENKA | 6 | 4/4 | F | 総力 | 制 |
| A1 | 〈晩酌〉ウララ | ウララ | AJA | 2 | 1/3 | F | 宴 | |
| A2 | お前たち、俺を守れ | あじゃ | AJA | 2 | - | S | 親衛隊 | |
| A3 | 〈豊作〉ゆうなぎ | ゆうなぎ | AJA | 3 | 2/3 | F | 宴 | |
| A4 | 〈忠臣〉バルラ | バルラ | AJA | 4 | 3/4 | F | 親衛隊 | |
| A5 | 〈花見酒〉ルイ・ユー | ルイ・ユー | AJA | 5 | 3/4 | F | 宴 | |
| A6 | 〈指揮官〉あじゃ | あじゃ | AJA | 6 | 4/4 | F | 親衛隊 | 制 |
| Y1 | 〈影走り〉刹那 | 刹那 | YORUKA | 1 | 1/1 | F | 影討ち | |
| Y2 | 影縫い | 遙 | YORUKA | 2 | - | S | 残夢 | |
| Y3 | 〈墨流し〉Y | Y | YORUKA | 3 | 2/3 | F | 残夢 | |
| Y4 | 〈月下〉悠霞 | 悠霞 | YORUKA | 3 | 2/3 | F | 影討ち | |
| Y5 | 〈幻影〉遙 | 遙 | YORUKA | 5 | 3/3 | F | 影討ち | |
| Y6 | 〈墨染〉yoRuka | yoRuka | YORUKA | 6 | 4/4 | F | 残夢 | 制 |
| T1 | お先に失礼します | つぶまる | TSUBUMARU | 1 | - | S | 早退 | |
| T2 | 〈親分〉つぶまる | つぶまる | TSUBUMARU | 2 | 1/2 | F | 軍団 | |
| T3 | 〈おかわり〉パンダ | パンダ | TSUBUMARU | 2 | 1/1 | F | 早退 | |
| T4 | 〈突撃隊長〉イキリン | イキリン | TSUBUMARU | 3 | 2/2 | F | 軍団 | |
| T5 | 〈ドラミング〉ゴリラ・ゴリラ・ゴリラ | ゴリラ・ゴリラ・ゴリラ | TSUBUMARU | 6 | 4/4 | F | 早退 | |
| T6 | 〈ハム王〉つぶまる | つぶまる | TSUBUMARU | 7 | 4/5 | F | 軍団 | 制 |
| N1 | 〈足湯〉まなりー | まなりー | NEUTRAL | 1 | 1/2 | F | 汎用（宴） | |
| N2 | 〈夜更かし〉つぶまる | つぶまる | NEUTRAL | 2 | 1/3 | F | 汎用（親衛隊・軍団） | |
| N3 | 〈錬金術師〉ありす | ありす | NEUTRAL | 2 | 1/2 | F | 汎用 | |
| N4 | 〈ぶっち院〉ぶっちー | ぶっちー | NEUTRAL | 3 | 1/2 | F | 汎用（総力） | |
| N5 | 〈重装〉Mono | Mono | NEUTRAL | 5 | 4/4 | F | 汎用 | |
| N6 | 〈雪中〉かすが | かすが | NEUTRAL | 6 | 5/6 | F | 汎用 | |

内訳: SENKA 6（F6）／AJA 6（F5・S1）／YORUKA 6（F5・S1）／TSUBUMARU 6（F5・S1）／NEUTRAL 6（F6）＝ **30 枚**（フォロワー 27・スペル 3）。制限 4 枚。
まなりーは今はトークンでしか出ないが、二つ名版は構築に入れられるカードとして出す（本人がカードとして使えるようになる）。

### 5.3 カードの詳細

効果文は今の `description` と同じ書き方（キーワードは `[ ]`、行の頭に `ファンファーレ：`・`進化時：`・`超進化時：`・`ラストワード：`、全角のコロン）。新しい書き方は 6 章。
絵の指示は Codex に渡す英文（5.4 の共通の決まりも一緒に渡す）。

---

#### S1 〈紅葉拳〉ユキ（SENKA・2 コスト・2/1・フォロワー・ナックラー）

```
[突進]
攻撃時：自分の他のナックラーすべてを+1/+0する。
```
- 狙い: 拳撃型の 2 コスト。殴るたびに仲間のナックラーの攻撃力が上がる。
- 実装メモ: 新トリガー `ON_ATTACK`（6 章 M3）。効果は既存の `BUFF_STATS` ALL_OTHER_FOLLOWERS＋`conditions: { tag: 'Knuckler' }`。`tags: ['Knuckler']`。
- フレーバー: `一緒にクエストにいきましょう！！！\n……の前に、まず一発！`
- 絵: `Yuki (pink hair with a white flower ornament, green eyes, red-and-black martial outfit) throwing a blazing flame punch through a storm of red maple leaves, dynamic diagonal pose, painterly anime card illustration matching the existing tenfubu-verse style.`

#### S2 〈狐面〉しゑこ（SENKA・2 コスト・1/2・フォロワー・ナックラー）

```
[突進]
ラストワード：「フリッカージャブ」1枚を手札に加える。
```
- 狙い: 拳撃型の小物。相討ちしても 0 コストの 2 ダメージが手札に残る。
- 実装メモ: 既存だけで作れる（`LAST_WORD`＋`GENERATE_CARD` TOKEN_FLICKER_JAB）。`tags: ['Knuckler']`。
- フレーバー: `しゑこ「ちょwww まだナックラーやるって言ってないwww」\n白ツバキ「お面はもう着けておられる」`
- 絵: `Shieko (black-and-red fox mask, dark hair, black and gold outfit with plaid skirt) dashing under a vermilion torii gate with fists raised, autumn leaves swirling, painterly anime card illustration matching the existing tenfubu-verse style.`

#### S3 〈師範〉白ツバキ（SENKA・3 コスト・2/3・フォロワー・ナックラー）

```
ファンファーレ：自分の他のフォロワー1体を選ぶ。それはナックラーになり、+1/+1される。
```
- 狙い: 総力型と拳撃型の橋渡し。ナックラーでないフォロワー（ぽてち・ぶっちー・共通カードなど）をナックラーにして、盞華の疾走・〈紅葉拳〉ユキの強化の対象にする。
- 実装メモ: 新効果 `GRANT_TAG`（6 章 M5）＋既存の `BUFF_STATS` SELECT_OTHER_ALLY_FOLLOWER。`tags: ['Knuckler']`。
- フレーバー: `その服にそのアクセサリー……\nつまり、ナックラーということでよろしいか`
- 絵: `White Tsubaki (white hair, black face mask, white pleated hakama with dark long coat) calmly instructing a new recruit in a Japanese garden dojo beside an icy pond, frost glinting, painterly anime card illustration matching the existing tenfubu-verse style.`

#### S4 〈狙撃手〉ぽてち（SENKA・4 コスト・3/3・フォロワー）

```
[守護]
ファンファーレ：連携 2：相手のフォロワー1体に3ダメージ。
```
- 狙い: 総力型の中盤。2 体並んでいれば守護を置きながら除去もできる。
- 実装メモ: 新条件 `allyCount`（6 章 M1）。効果は既存の `DAMAGE` SELECT_FOLLOWER。
- フレーバー: `てんふぶのヤベー2人、その片割れは今日も屋上にいる。`
- 絵: `Potechi (messy black hair, black hoodie with purple accents) lying prone on a rooftop ledge aiming a long sniper rifle over a neon night city, dust kicking up, painterly anime card illustration matching the existing tenfubu-verse style.`

#### S5 〈拳聖〉盞華（SENKA・5 コスト・3/4・フォロワー・ナックラー）

```
[突進]
攻撃時：ランダムな相手のフォロワー1体に1ダメージ。
超進化時：「バックハンドスマッシュ」1枚を手札に加える。
```
- 狙い: 拳撃型の中型。8 コストの盞華より早く出せる「殴る盞華」。
- 実装メモ: `ON_ATTACK`＋既存の `RANDOM_DAMAGE`（value 1, value2 1）。超進化時は既存の `GENERATE_CARD`。`tags: ['Knuckler']`。**名前の判定に注意**（7.3）: 今のコードは「名前に『盞華』を含む」で手札のナックラーを -2 しているので、このカードが場にいるだけで元の盞華の効果が出てしまう。
- フレーバー: `侍が刀の道を極めるように、拳の道を10年以上。\nその一撃に、近道はない。`
- 絵: `Senka (brown ponytail, red scarf, crescent-moon head ornament, armored gauntlets) in a focused low stance delivering a backhand strike that splits falling maple leaves, ember sparks trailing, painterly anime card illustration matching the existing tenfubu-verse style.`

#### S6 〈号令〉盞華（SENKA・6 コスト・4/4・フォロワー・ナックラー）【制限】

```
ファンファーレ：自分の他のフォロワーすべてを+1/+1する。連携 3：それらは[突進]を得る。
```
- 狙い: 総力型の切り札。横に並べた盤面を一気に戦える形にする。
- 実装メモ: 既存の `BUFF_STATS`・`GRANT_PASSIVE` ALL_OTHER_FOLLOWERS＋新条件 `allyCount`。
- フレーバー: `盞華「では皆さん、自分が"天下布舞～"って言ったら、その後に続いて……今日は全員で殴りに行きます。」`
- 絵: `Senka raising one gauntleted fist high as she rallies the whole team behind her on an autumn hilltop, banners and maple leaves blowing, heroic low-angle shot, painterly anime card illustration matching the existing tenfubu-verse style.`

---

#### A1 〈晩酌〉ウララ（AJA・2 コスト・1/3・フォロワー）

```
[守護]
自分のリーダーが回復するたび、このフォロワーを+1/+1する。
```
- 狙い: 宴型の序盤。回復するほど育つ壁。
- 実装メモ: 新トリガー `ON_LEADER_HEAL`（6 章 M4）。`BUFF_STATS` に `targetType: 'SELF'` を足す小さな拡張が要る（今は SELF に対応していない）。
- フレーバー: `体の傷はアルコールで消毒\n今日の傷は、今日の一杯で`
- 絵: `Urara (dark hair with a white flower hairpin, white kimono-style coat with blue water patterns) relaxing on a wooden engawa at dusk with a small sake cup, cherry petals drifting, soft lantern light, painterly anime card illustration matching the existing tenfubu-verse style.`

#### A2 お前たち、俺を守れ（AJA・2 コスト・スペル）

```
自分のフォロワー1体を+0/+2し、[守護]を与える。カードを1枚引く。
```
- 狙い: 親衛隊型の繋ぎ。どのフォロワーでも守護にできる。
- 実装メモ: 既存だけで作れる（`BUFF_STATS` SELECT_ALLY_FOLLOWER＋`GRANT_PASSIVE` WARD SELECT_ALLY_FOLLOWER＋`DRAW`）。
- フレーバー: `あじゃ「お前たち、俺を守れ」\nつぶまる&ゆうなぎ&なゆた「ｳｽ」（本日2回目）`
- 絵: `Aja (white hood with ears, silver hair, kiseru pipe) seated on a glowing magic circle pointing forward with the pipe while Tsubumaru, Yunagi and Nayuta line up in front of her as guards, painterly anime card illustration matching the existing tenfubu-verse style.`

#### A3 〈豊作〉ゆうなぎ（AJA・3 コスト・2/3・フォロワー）

```
ファンファーレ：「米」2枚を手札に加える。
進化時：「大盛りごはん」1枚を手札に加える。
```
- 狙い: 宴型の燃料。米（0 コスト・1 回復）で回復の回数を稼ぐ。あじゃの -2 が効く（Q5）ので 1 コストにもなる。
- 実装メモ: 既存だけで作れる（`GENERATE_CARD` TOKEN_RICE ×2、TOKEN_OOMORI_RICE）。あじゃの `nameIn` 判定を人物名で行う直しが要る（7.3）。
- フレーバー: `今年の白菜も美味しそうですね\n米も、大豊作です`
- 絵: `Yunagi (long purple twin tails, small demon horns and bat wings, straw hat, denim apron) proudly holding up a huge bundle of golden rice in a harvest-time paddy field, bright autumn sky, painterly anime card illustration matching the existing tenfubu-verse style.`

#### A4 〈忠臣〉バルラ（AJA・4 コスト・3/4・フォロワー）

```
[守護]
ファンファーレ：自分の他の[守護]を持つフォロワーすべてを+0/+2する。
```
- 狙い: 親衛隊型の中盤。守護の壁を固くする。
- 実装メモ: 既存の `BUFF_STATS` ALL_OTHER_FOLLOWERS に、条件 `passive: 'WARD'`（「その能力を持つものだけ」）を足す。今の条件は `tag` と `nameIn` しかないので、同じ所に 1 行足す小さな拡張（新しい仕組みには数えない）。
- フレーバー: `ーダークファルス・エイジスー\n座っていたあじゃの前に、道化はふたたび跪いた。`
- 絵: `Barura (clown with a red afro, white face paint, blue tailcoat and yellow trousers) kneeling theatrically with a fan of playing cards like a knight's oath before a hooded figure, magical blue-red ribbons swirling, painterly anime card illustration matching the existing tenfubu-verse style.`

#### A5 〈花見酒〉ルイ・ユー（AJA・5 コスト・3/4・フォロワー）

```
ファンファーレ：自分のリーダーを2回復する。
自分のリーダーが回復するたび、相手のリーダーに1ダメージ。
```
- 狙い: 宴型の勝ち筋。回復を相手リーダーへのダメージに変える。ファイナルキャノン以外の締め方を作る。
- 実装メモ: `ON_LEADER_HEAL`＋既存の `DAMAGE` OPPONENT。**回復量が 1 以上の時だけ発動**（体力が満タンなら米を使っても発動しない）。速すぎる時は「1 ターンに 3 回まで」の上限を足す（2.3）。
- フレーバー: `花冷えの　夜に盃　重ねては\n　癒えし痛みも　肴とぞなる`
- 絵: `Rui Yu (long blonde hair, fox ears and fluffy tail, blue and white kimono with floral pattern) sitting on a wooden veranda at night pouring sake under a glowing cherry tree with lanterns, petals falling, painterly anime card illustration matching the existing tenfubu-verse style.`

#### A6 〈指揮官〉あじゃ（AJA・6 コスト・4/4・フォロワー）【制限】

```
ファンファーレ：自分の他のフォロワーすべては[守護]を得る。連携 2：相手のフォロワー1体を破壊する。
```
- 狙い: 親衛隊型の切り札。仲間を全員守護にして、2 体以上いれば 1 体除去。
- 実装メモ: 既存の `GRANT_PASSIVE` ALL_OTHER_FOLLOWERS（あじゃの超進化で既に使っている）＋新条件 `allyCount`＋既存の `DESTROY` SELECT_FOLLOWER。
- フレーバー: `あじゃ「お前たち、俺を守れ」\nあじゃ「……守れたら、次は俺の番だ」`
- 絵: `Aja (white hood with ears and red accents, silver hair, kiseru pipe trailing smoke) standing atop a huge purple magic circle commanding a line of guardians, crescent moon and lightning behind her, painterly anime card illustration matching the existing tenfubu-verse style.`

---

#### Y1 〈影走り〉刹那（YORUKA・1 コスト・1/1・フォロワー）

```
[隠密]
ラストワード：墓地を1増やす。
```
- 狙い: 影討ち型の 1 コスト。残夢型の燃料にもなる。
- 実装メモ: 既存だけで作れる（`LAST_WORD`＋`ADD_GRAVEYARD`）。
- フレーバー: `ファントムこそ迅速！`
- 絵: `Setsuna (black-purple high ponytail, black face mask, white and purple outfit) sprinting low through a dark forest leaving a purple afterimage, almost invisible in the shadows, painterly anime card illustration matching the existing tenfubu-verse style.`

#### Y2 影縫い（YORUKA・2 コスト・スペル）

```
相手のフォロワー1体に2ダメージ。残夢 6：かわりに4ダメージ。
```
- 狙い: 残夢型の除去。墓地が溜まると強くなる。
- 実装メモ: 新条件 `minGraveyard`（6 章 M2）。「かわりに」は、`DAMAGE` 2（`maxGraveyard: 5`）と `DAMAGE` 4（`minGraveyard: 6`）の 2 つを並べて、どちらか片方だけが出る形で作る。
- フレーバー: `影は、縫われたことに気づかない。`
- 絵: `Haruka (purple hair with a large black ribbon, black face mask) pinning an enemy's shadow to the ground with a glowing purple kunai in a moonlit forest, painterly anime card illustration matching the existing tenfubu-verse style.`

#### Y3 〈墨流し〉Y（YORUKA・3 コスト・2/3・フォロワー）

```
ファンファーレ：墓地を2増やす。残夢 8：カードを1枚引く。
```
- 狙い: 残夢型の燃料。墓地を増やし、溜まっていれば 1 枚引く。
- 実装メモ: 既存の `ADD_GRAVEYARD`＋新条件 `minGraveyard`＋`DRAW`。
- フレーバー: `どうも、製作者です。\n今日も墨で書いています。`
- 絵: `Y (long lavender hair, small dark horns, white sleeves) drawing a sweeping ink brushstroke that turns into black ink spirits around her, monochrome ink-wash background with purple accents, painterly anime card illustration matching the existing tenfubu-verse style.`

#### Y4 〈月下〉悠霞（YORUKA・3 コスト・2/3・フォロワー）

```
[隠密]
攻撃時：ランダムな相手のフォロワー1体に1ダメージ。
```
- 狙い: 影討ち型の中盤。攻撃するたびに相手を 1 ずつ削る。
- 実装メモ: `ON_ATTACK`＋既存の `RANDOM_DAMAGE`。
- フレーバー: `ファントムこそ静寂！`
- 絵: `Yuka (long dark purple hair with an ahoge, black face mask, black outfit) crouched on a tree branch under a full moon aiming a long dark rifle, wisps of purple energy, painterly anime card illustration matching the existing tenfubu-verse style.`

#### Y5 〈幻影〉遙（YORUKA・5 コスト・3/3・フォロワー）

```
[隠密]
ファンファーレ：「〈影走り〉刹那」1体を出す。
攻撃時：ランダムな相手のフォロワー1体に2ダメージ。
```
- 狙い: 影討ち型の中心。隠密 2 体を一度に出す。
- 実装メモ: 既存の `SUMMON_CARD`（targetCardId は Y1 の ID）＋`ON_ATTACK`＋`RANDOM_DAMAGE`。
- フレーバー: `ファントムこそ幻想！`
- 絵: `Haruka (purple hair with a large black ribbon, black face mask, katana with purple glow) splitting into several shadowy afterimages mid-slash in a misty night forest, painterly anime card illustration matching the existing tenfubu-verse style.`

#### Y6 〈墨染〉yoRuka（YORUKA・6 コスト・4/4・フォロワー）【制限】

```
ファンファーレ：残夢 10：相手のフォロワー1体を破壊する。
ラストワード：墓地を2増やす。
超進化時：残夢 15：相手のフォロワーすべてに3ダメージ。
```
- 狙い: 残夢型の切り札。8 コストの yoRuka より早く出て、墓地が溜まるほど強い。
- 実装メモ: 既存の `DESTROY`・`ADD_GRAVEYARD`・`AOE_DAMAGE`＋新条件 `minGraveyard`。
- フレーバー: `Yは滅びぬ。\n墨は乾けば、もう消えない。`
- 絵: `yoRuka (long lavender hair, small horns, white kimono with purple sash) drawing her katana in a storm of black ink in a bamboo forest, high-contrast monochrome ink style with purple accents like her original card, painterly anime card illustration matching the existing tenfubu-verse style.`

---

#### T1 お先に失礼します（TSUBUMARU・1 コスト・スペル）

```
自分のフォロワー1体を選び、手札に戻す。カードを1枚引く。
```
- 狙い: 早退型の繋ぎ。「早退します」（戻す＋2 ダメージ）の、ダメージの代わりにドローする版。
- 実装メモ: 既存だけで作れる（`RETURN_TO_HAND_SELF` SELECT_ALLY_FOLLOWER＋`DRAW`）。
- フレーバー: `ﾊﾑﾁｭﾜｧｰﾝ……（定時）`
- 絵: `Tsubumaru as a round fluffy long-tailed tit bird waving a tiny wing goodbye while hopping out of an office door at sunset, a small bag on its back, soft watercolor-like style matching the original Tsubumaru card.`

#### T2 〈親分〉つぶまる（TSUBUMARU・2 コスト・1/2・フォロワー）

```
ファンファーレ：「ハムチャン」1体を出す。
```
- 狙い: 軍団型の 2 コスト。ハムチャンを手札でなく場に出す。早退型で出し直すと毎回 1 体増える。
- 実装メモ: 既存だけで作れる（`SUMMON_CARD` TOKEN_HAMUCHAN）。
- フレーバー: `ｳｫｳｳｫｳﾊﾑﾁｬｧﾝ……\nﾊﾑﾁｬﾝ「ﾁｭｯ（ついていきます）」`
- 絵: `Tsubumaru as a round fluffy long-tailed tit bird puffing up proudly while a line of tiny hamsters marches behind it across a desk, soft watercolor-like style matching the original Tsubumaru card.`

#### T3 〈おかわり〉パンダ（TSUBUMARU・2 コスト・1/1・フォロワー）

```
ファンファーレ：ランダムな相手のフォロワー1体に2ダメージ。
```
- 狙い: 早退型の「出し直したいファンファーレ」。犬・早退します・お先に失礼しますで戻して何度も使う。
- 実装メモ: 既存だけで作れる。
- フレーバー: `（ユーザーに確認: パンダが誰を表すか分かったら書く）` 仮: `笹、もう一本。`
- 絵: `A chubby panda happily reaching for a second bowl of bamboo shoots, playful paw swipe sending leaves flying, bright cheerful lighting, painterly card illustration matching the existing Panda card.`

#### T4 〈突撃隊長〉イキリン（TSUBUMARU・3 コスト・2/2・フォロワー）

```
ファンファーレ：自分の他の「ハムチャン」すべてを+1/+1する。
```
- 狙い: 軍団型の強化。並べたハムチャン（1/1）を 2/2 にする。
- 実装メモ: 既存の `BUFF_STATS` ALL_OTHER_FOLLOWERS＋`conditions: { nameIn: ['ハムチャン'] }`。
- フレーバー: `（ユーザーに確認）` 仮: `イキリン「ついてこい、ハムチャンども！」`
- 絵: `A cocky giraffe wearing a tiny captain's armband leading a charge of small hamsters, dynamic forward-leaning pose, dust clouds, painterly card illustration matching the existing Ikirin card.`

#### T5 〈ドラミング〉ゴリラ・ゴリラ・ゴリラ（TSUBUMARU・6 コスト・4/4・フォロワー）

```
手札で働く：自分のフォロワーが場から離れた時、このカードのコストを-1する。
ファンファーレ：相手のフォロワー1体に3ダメージ。コンボ 4：かわりに、相手のフォロワー1体を破壊する。
```
- 狙い: 早退型の大技。戻すたびに安くなり、同じターンにたくさん出していれば破壊になる。8 コストのゴリラより軽い。
- 実装メモ: 既存だけで作れる。`handEffect` の `ON_ALLY_LEAVE_BOARD` は、今のコード（`engine.ts` 2938 行付近）で「場から消えた味方の数」を数えているので、手札に戻した時も下がる。コンボ 4 の「かわりに」は、`DAMAGE` 3 に `maxCombo: 3`、`DESTROY` に `combo: 4` を付けて片方だけ出す（`maxCombo` は `combo` の隣に 1 行足す小さな拡張）。
- フレーバー: `（ユーザーに確認）` 仮: `ドンドコドンドコ（胸）`
- 絵: `A huge gorilla pounding its chest with a powerful drumming motion, shockwaves rippling through a jungle clearing, painterly card illustration matching the existing Gorilla card.`

#### T6 〈ハム王〉つぶまる（TSUBUMARU・7 コスト・4/5・フォロワー）【制限】

```
ファンファーレ：「ハムチャン」1体を出す。これを場が上限になるまで繰り返す。自分の「ハムチャン」すべてを+1/+0する。
```
- 狙い: 軍団型の切り札。1 枚で盤面を埋める。
- 実装メモ: 既存の `SUMMON_CARD_FILL_BOARD`（ナイト・パレードと同じ。ネクロマンス無し）＋`BUFF_STATS` ALL_FOLLOWERS `nameIn: ['ハムチャン']`。
- フレーバー: `ﾊﾑﾊﾑﾊﾑﾁｬﾝ……ﾍﾞｲﾍﾞﾍﾞｲﾍﾞ……\n（全員集合）`
- 絵: `Tsubumaru as a round fluffy long-tailed tit bird wearing a tiny golden crown, perched on a throne made of stacked keyboards while a crowd of hamsters cheers below, soft watercolor-like style matching the original Tsubumaru card.`

---

#### N1 〈足湯〉まなりー（NEUTRAL・1 コスト・1/2・フォロワー）

```
ファンファーレ：自分のリーダーを1回復する。
```
- 狙い: どのクラスでも使える 1 コスト。AJA の宴型では回復の回数を稼ぐ。TSUBUMARU ではコンボの数を稼ぐ。
- 実装メモ: 既存だけで作れる。
- フレーバー: `チム木で足湯すんのきもちえ～^^\n（2時間目）`
- 絵: `Manary (long silver-green twin tails, maid headdress, black jacket) soaking her feet in a glowing green pool at the roots of a giant twisting tree, relaxed smile, sparkling particles, painterly anime card illustration matching the existing tenfubu-verse style.`

#### N2 〈夜更かし〉つぶまる（NEUTRAL・2 コスト・1/3・フォロワー）

```
[守護]
ラストワード：「ハムチャン」1枚を手札に加える。
```
- 狙い: どのクラスでも使える壁。TSUBUMARU 以外のクラスにもハムチャンを少しだけ持ち込む。
- 実装メモ: 既存だけで作れる（`LAST_WORD`＋`GENERATE_CARD` TOKEN_HAMUCHAN）。
- フレーバー: `ﾊﾑﾁｬﾝ……ﾈﾑｲ……ｼｬﾌﾞｯ……`
- 絵: `Tsubumaru as a round fluffy long-tailed tit bird sleepily typing at a computer desk late at night with glowing monitors and crumpled paper, plain unbranded drink cans, soft watercolor-like style matching the original Tsubumaru card.`

#### N3 〈錬金術師〉ありす（NEUTRAL・2 コスト・1/2・フォロワー）

```
ファンファーレ：ランダムな相手のフォロワー1体に1ダメージ。
進化時：カードを1枚引く。
```
- 狙い: どのクラスでも使える小さな除去。元のありす（3 コスト）より軽くて弱い、2 コスト帯の選択肢。
- 実装メモ: 既存だけで作れる。
- フレーバー: `これは課金するべきか…？\nいや、錬成すればいい。`
- 絵: `Alice (long blonde hair, small golden crown, black gothic dress with frills) brewing a glowing potion over a bubbling cauldron in a sunlit study full of books and flasks, painterly anime card illustration matching the existing tenfubu-verse style.`

#### N4 〈ぶっち院〉ぶっちー（NEUTRAL・3 コスト・1/2・フォロワー）

```
ファンファーレ：「まなりー」1体を出す。
```
- 狙い: 元のぶっちー（5 コスト・まなりー 3 体）の軽い版。総力型・親衛隊型・軍団型の数合わせ。
- 実装メモ: 既存だけで作れる。
- フレーバー: `ぶっちー「やはりてんふぶバースか…今日は一人だけ連れていこう」`（「ぶっち院」の意味が分からないので、二つ名ごとユーザーに確認・Q4）
- 絵: `Bucchi (long silver ponytail, animal ears, black armored ninja suit, red scarf, face mask) leaping across neon cyberpunk rooftops in the rain, painterly anime card illustration matching the existing tenfubu-verse style.`

#### N5 〈重装〉Mono（NEUTRAL・5 コスト・4/4・フォロワー）

```
ファンファーレ：相手のフォロワー1体に3ダメージ。
```
- 狙い: どのクラスでも使える中型＋除去。元の Mono（3 コスト）とは別のコストの役割。
- 実装メモ: 既存だけで作れる。
- フレーバー: `俺は四字熟語アンチですよ\n（重装甲は三文字なのでセーフ）`
- 絵: `Mono as a heavy dark gray combat mech with a large assault rifle, standing firm in a desert ruin with spent shells flying and thrusters glowing, painterly sci-fi card illustration matching the existing Mono card.`

#### N6 〈雪中〉かすが（NEUTRAL・6 コスト・5/6・フォロワー）

```
[守護]
ラストワード：相手のフォロワーすべてに2ダメージ。
```
- 狙い: どのクラスでも使える大きな壁。10 コストのかすが（制限）とは別の、重くない選択肢。
- 実装メモ: 既存だけで作れる（`LAST_WORD`＋`AOE_DAMAGE`）。
- フレーバー: `盞華「うわ、雪山にも適応してきたんですけど！」`
- 絵: `Kasuga (short brown hair, muscular, yellow swim briefs and sandals) standing defiantly in a snowy mountain blizzard with a confident grin, golden energy swirling around him, painterly anime card illustration matching the existing tenfubu-verse style.`

### 5.4 Codex で仮の絵を描く時の共通の決まり

- 正方形（既存のカード絵と同じ）。元のカードの絵（`game/public/cards/<元の絵>.png`）を参照画像として渡し、髪型・髪色・服・小物を保つ。つぶまるは鳥（エナガ）の水彩風、yoRuka は墨の白黒＋紫、と元の絵の画風も保つ。
- 元の絵と同じ構図にしない（別イラストなので、場所・時間帯・動きを変える）。
- 実在のブランドのロゴを描かない（つぶまるの元の絵には飲み物の缶が描かれているが、新しい絵では無地にする）。
- 置き場所の案: `game/public/cards/x1/<ID>.png`（後で本番の絵に差し替える時は同じ名前で上書き）。

### 5.5 二つ名の差し替え候補（Q4 で気になる時用）

| カード | 今の二つ名 | 差し替え候補 |
|---|---|---|
| ぶっちー | 〈ぶっち院〉 | 〈夜駆け〉・〈電脳忍〉 |
| Mono | 〈重装〉 | 〈砂塵〉・〈鋼鉄〉 |
| つぶまる | 〈夜更かし〉 | 〈まんまる〉・〈おやすみ〉 |
| ゆうなぎ | 〈豊作〉 | 〈田植え〉・〈新米〉 |
| つぶまる | 〈ハム王〉 | 〈ハムチャン大将〉 |

### 5.6 予備のカード案（今回の 30 枚から外した物。第 2 弾や差し替えに使う）

4 クラスにしたので各クラス 6 枚に絞り、次の 6 枚を外した。中身はそのまま使える。

| 表示名 | 所属 | コスト | 効果 |
|---|---|---|---|
| いいですね | SENKA・スペル | 1 | 自分のフォロワー1体を+1/+1する。カードを1枚引く。 |
| ドンドコ・ハウリング | SENKA・スペル | 3 | 相手のフォロワーすべてに1ダメージ。自分のナックラーすべてを+1/+0する。 |
| 〈春告げ〉cyoriena | AJA・1/3 | 3 | [守護] 自分のターン終了時、自分のリーダーを1回復する。進化時：「翼」1枚を手札に加える。 |
| 〈紅翼〉amandava | AJA・2/4 | 4 | ファンファーレ：ランダムな相手のフォロワー1体の体力を1にする。自分のリーダーが回復するたび、ランダムな相手のフォロワー1体に1ダメージ。 |
| 〈夜景〉青ツバキ | YORUKA・2/1 | 2 | [隠密] 攻撃時：カードを1枚引く。 |
| 何度でも蘇るさ | YORUKA・スペル | 5 | 残夢 12：「yoRuka」1体を場に出す。そうでないなら、「刹那」1体を場に出し、墓地を2増やす。 |

---

## 6. 新しい仕組み（5 つ）

ほかのカードは全部、既存の EffectType・TriggerType の組み合わせで作る。

| # | 名前（カードの書き方） | 種類 | 中身 | 使うカード |
|---|---|---|---|---|
| M1 | **連携 N**（`連携 2：…`） | 条件（`conditions.allyCount`） | 「このカード以外の自分のフォロワーが N 体以上いるなら」。`ネクロマンス 8：`・`コンボ 3:` と同じ書き方 | 〈狙撃手〉ぽてち・〈号令〉盞華・〈指揮官〉あじゃ |
| M2 | **残夢 N**（`残夢 10：…`） | 条件（`conditions.minGraveyard`、「かわりに」用に `maxGraveyard`） | 「自分の墓地が N 枚以上なら」。**ネクロマンスと違って墓地を減らさない** | 影縫い・〈墨流し〉Y・〈墨染〉yoRuka |
| M3 | **攻撃時**（`攻撃時：…`） | 新トリガー `ON_ATTACK` | このフォロワーが攻撃する時（相手に当たる前）に発動。リーダー・フォロワーどちらへの攻撃でも出る。対象は「ランダム」か「すべて」だけにする（攻撃の途中で選ぶ画面を作らない） | 〈紅葉拳〉ユキ・〈拳聖〉盞華・〈月下〉悠霞・〈幻影〉遙 |
| M4 | **自分のリーダーが回復するたび**（`自分のリーダーが回復するたび、…`） | 新トリガー `ON_LEADER_HEAL` | このフォロワーが場にいる間、自分のリーダーの体力が**実際に 1 以上増えた時**に発動（満タンなら出ない） | 〈晩酌〉ウララ・〈花見酒〉ルイ・ユー |
| M5 | **ナックラーにする** | 新 EffectType `GRANT_TAG` | 選んだ味方フォロワーにタグ（今は `Knuckler` だけ）を付ける。付けた後は盞華の疾走・ナックラー強化の対象になる | 〈師範〉白ツバキ |

TSUBUMARU の 6 枚は新しい仕組みを使わず、既存のコンボ・ハムチャン・手札に戻す・手札で働く効果だけで作った。

### 6.1 新しい仕組みに数えない小さな拡張

| 拡張 | 理由 |
|---|---|
| `BUFF_STATS` の `targetType: 'SELF'` | 〈晩酌〉ウララ。今は SELF に対応していない（つぶまる(真の姿)は専用の `COMBO_BUFF_SELF` を使っている） |
| 条件 `passive`（「その能力を持つものだけ」） | 〈忠臣〉バルラ。今の条件 `tag`・`nameIn` と同じ所に足すだけ |
| 条件 `maxCombo` | 〈ドラミング〉ゴリラの「コンボ 4：かわりに」。今の `combo` の隣に足すだけ |
| 条件の判定をファンファーレ以外（攻撃時・回復時・超進化時・ラストワード）でも行う | 今の条件判定（`minTurn`・`combo`）はファンファーレの所にある。M1・M2 を全部のトリガーで使えるようにする |

---

## 7. バランスの考え方

### 7.1 方針

- **強さの上限は上げない**。新カードは「同じコストの既存カードと同じくらい」か「条件付きで少し上」にとどめ、条件（連携・残夢・回復・ナックラー・ハムチャン・手札に戻す）を満たす組み方をした時だけ得をする。
- **新しい型の切り札は 1 枚だけ（制限）**。型が完成しても、同じ切り札を 3 回使えないようにする。
- **既存のテンプレートは弱くならない**。既存カードの数値は変えない（制限で変わるのは AJA の sara 1 枚だけ）。

### 7.2 同じコストの既存カードとの比べ

| 新カード | 比べる既存カード | 判断 |
|---|---|---|
| 〈影走り〉刹那（1・1/1 隠密・ラストワード墓地 +1） | パンダ（1・1/1・ハムチャン 1 枚） | 1 コストの小物。強くはない（燃料役） |
| 〈足湯〉まなりー（1・1/2・1 回復） | パンダ（1・1/1） | 1 コストの普通の大きさ |
| お先に失礼します（1・戻す＋1 ドロー） | 早退します（1・戻す＋ランダム 2 ダメージ） | ダメージとドローの入れ替え。同じくらい |
| 〈紅葉拳〉ユキ（2・2/1 突進・攻撃時に他のナックラー +1/+0） | しゑこ（2・2/1 突進・進化で他 1 体 +2/+2） | 体は同じ。効果はナックラーが他にいる時だけ。同じくらい |
| 〈狐面〉しゑこ（2・1/2 突進・ラストワードで 0 コスト 2 ダメージ） | しゑこ（2・2/1 突進） | 攻撃力 1 少ない代わりに後に 2 ダメージが残る。同じくらい |
| 〈晩酌〉ウララ（2・1/3 守護・回復で成長） | つぶまる（2・1/3 守護・1 ドロー） | ドローの代わりに回復で育つ。回復しないと育たない。同じくらい |
| お前たち、俺を守れ（2・+0/+2・守護・1 ドロー） | 侍茶（2・全体 +1/+1・1 ドロー） | 1 体だけだが守護を付けられる。同じくらい |
| 影縫い（2・2 ダメージ、残夢 6 で 4） | Mono（3・2/1・5 ダメージ×2） | 墓地が溜まってもMono より弱い。条件の分だけ安い除去 |
| 〈親分〉つぶまる（2・1/2＋1/1 突進） | 犬（2・2/2）・ゆうなぎ（2・2/2・1 ドロー） | 能力値の合計 2/3。同じくらい |
| 〈おかわり〉パンダ（2・1/1・ランダム 2 ダメージ） | イキリン（3・2/2・ランダム 2・毎ターン ハムチャン） | イキリンの軽い版。出し直しで価値が出る |
| 〈錬金術師〉ありす（2・1/2・1 ダメージ・進化 1 ドロー） | ゆうなぎ（2・2/2・1 ドロー） | 同じくらい |
| 〈夜更かし〉つぶまる（2・1/3 守護・ラストワードでハムチャン） | つぶまる（2・1/3 守護・1 ドロー） | ドローが後回しになり、1/1 になる。少し下 |
| 〈師範〉白ツバキ（3・2/3・味方 1 体 +1/+1＋ナックラー化） | ユキ（3・3/2 突進） | 能力値の合計は 6（2/3＋1/1）で 5 より少し上。ただし味方がいないと何もしない |
| 〈豊作〉ゆうなぎ（3・2/3・米 2 枚） | ぽてち（3・2/3 守護・1 ドロー） | 守護とドローの代わりに 2 回復（米 2 枚）。同じくらい |
| 〈墨流し〉Y・〈月下〉悠霞（3・2/3） | Mono（3・2/1・5 ダメージ×2）・ありす（3） | Mono よりはっきり弱い。墓地・隠密の型でだけ使う |
| 〈突撃隊長〉イキリン（3・2/2・ハムチャン全員 +1/+1） | イキリン（3・2/2・ランダム 2・毎ターン ハムチャン） | ハムチャンが 2 体以上いないと元のイキリンより下 |
| 〈ぶっち院〉ぶっちー（3・1/2＋2/2 守護） | ぶっちー（5・1/3＋2/2 守護×3） | 1 体分を 3 コストで。同じくらい |
| 〈狙撃手〉ぽてち（4・3/3 守護・連携 2 で 3 ダメージ） | なゆた（4・3/3 守護＋もう 1 体のなゆた）・バルラ（4・3/4・1 ドロー） | 条件を満たして、なゆたと同じくらい |
| 〈忠臣〉バルラ（4・3/4 守護・守護に +0/+2） | バルラ（4・3/4・1 ドロー） | ドローの代わりに守護と壁の強化。同じくらい |
| 〈拳聖〉盞華（5・3/4 突進・攻撃時 1 ダメージ・超進化で BHS） | 大和（5・5/1 疾走）・ユウリ（5・3/3＋4/4 の一時壁） | 体は小さめ。超進化（全体で 2 回だけ）を使えば強い |
| 〈花見酒〉ルイ・ユー（5・3/4・2 回復・回復のたび相手リーダーに 1） | ルイ・ユー（7・5/5・4 回復＋cyoriena・進化で破壊） | 体と即効性はずっと下。回復を重ねた時だけ強い。速すぎたら 1 ターンの上限（2.3） |
| 〈幻影〉遙（5・3/3 隠密＋1/1 隠密・攻撃時 2 ダメージ） | 悠霞（5・1/6 守護＋刹那）・ユウリ | 同じくらい |
| 〈重装〉Mono（5・4/4・3 ダメージ） | ユウリ（5・3/3＋4/4 の一時壁・進化で 3 ダメージ） | 同じくらい |
| 〈ドラミング〉ゴリラ（6・4/4・3 ダメージ、コンボ 4 で破壊・戻すとコスト -1） | ゴリラ・ゴリラ・ゴリラ（8・4/4・4 ダメージ＋コンボ 3 でランダム 3） | 2 コスト軽い代わりに、通常は 3 ダメージだけ。コンボ 4 は手札を大きく使うので重い条件 |
| 〈号令〉盞華（6・4/4・全体 +1/+1・連携 3 で全体突進）【制限】 | ヴァルキリー（6・6/6 守護・バリア・オーラ）・Y（6） | 盤面次第で一番強い 6 コスト。だから制限 |
| 〈指揮官〉あじゃ（6・4/4・全体守護・連携 2 で破壊）【制限】 | Y（6）・ヴァルキリー（6） | 同じく盤面次第。制限 |
| 〈墨染〉yoRuka（6・4/4・残夢 10 で破壊・超進化で残夢 15 の全体 3）【制限】 | Y（6）・ルイ・ユー（7） | 墓地が溜まれば Y 以上。制限 |
| 〈雪中〉かすが（6・5/6 守護・ラストワード相手全体 2） | ヴァルキリー（6・6/6 守護・バリア・オーラ） | ヴァルキリーよりはっきり下。共通の選択肢を増やすだけ |
| 〈ハム王〉つぶまる（7・4/5＋ハムチャン最大 4 体を 2/1 突進で）【制限】 | ナイト・パレード（10・刹那で埋める＋全体 +1/+0）・ルイ・ユー（7） | 埋める数はナイト・パレードと同じで、体は刹那（疾走・必殺）より弱いハムチャン。3 コスト安い分、制限 |

### 7.3 実装の前に要る土台の直し（Ver 2.0 のデッキ構築と一緒に）

1. **カードを名前で見分けている所を、カードの元の ID（定義の ID）か「人物」で見分けるようにする**。デッキを作る時にカードの `id` が `p1_c0` のように上書きされるので、今のコードは名前でカードを見分けている。二つ名版を入れると次の所が壊れる:
   - 盞華の手札のナックラー -2: `c.name.includes('盞華')` → 〈拳聖〉盞華・〈号令〉盞華でも効いてしまう
   - 盞華のナックラーに疾走: `c.name === '盞華'` → こちらは効かない（正しい）が、上と食い違う
   - あじゃの `nameIn: ['つぶまる','ゆうなぎ','なゆた']` → 二つ名版に効かない（Q5 で効かせるなら直す）
   - ハムチャンの疾走（`name === 'ハムチャン'`）、手札に戻す時の `MOCK_CARDS.find(c => c.name === card.name)`（二つ名版でも名前は一意なので壊れないが、定義の ID で探す方が安全）
   - 案: カードの定義に `defId`（元の ID、上書きしない）と `character`（人物名、例 `'盞華'`）を足す。
2. **カードの所属と制限**: ルール担当の `cardPool.ts`（`CARD_POOL`・`RESTRICTED_CARDS`）に、1 章・2 章の表と拡張 30 枚を入れる。違いはイラックマ（Q2）と、`RESTRICTED_CARDS` に `s_keishou`・`c_sara`・拡張の制限 4 枚を足す所。
3. **使われていない古いカード `c_yunagi_ward`・`c_nayuta_ward` を消す**（名前が元のカードと同じなので、名前で探すと取り違える）。
4. **AI（CPU 対戦）**: 新しいトリガー（攻撃時・回復時）と条件（連携・残夢）を、AI の評価が分かるようにする必要がある（`game/src/ai/`）。この設計書の範囲外だが、実装の見積もりに入れる。
