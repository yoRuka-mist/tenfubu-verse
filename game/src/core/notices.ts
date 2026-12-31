// ゲーム内「お知らせ・パッチノート」定義と未読管理ロジック
// Node の scripts/check-*.mjs から直接読み込まれるため、実行時依存は持たない純粋モジュールにすること

export type NoticeCategory = 'PATCH' | 'FEATURE' | 'INFO';
export type NoticeCategoryFilter = 'ALL' | NoticeCategory;

export interface NoticeSection {
    heading: string;
    items: readonly string[];
}

export interface NoticeArticle {
    id: string;
    date: string; // YYYY/MM/DD
    category: NoticeCategory;
    version?: string;
    title: string;
    summary: string;
    sections: readonly NoticeSection[];
}

export interface NoticeStorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export const NOTICE_LAST_SEEN_KEY = 'tenfubu.lastSeenNoticeId.v1';

export const NOTICE_CATEGORY_META: Readonly<Record<NoticeCategory, { label: string; tone: 'patch' | 'feature' | 'info' }>> = {
    PATCH: { label: 'パッチノート', tone: 'patch' },
    FEATURE: { label: '新機能', tone: 'feature' },
    INFO: { label: 'お知らせ', tone: 'info' },
};

// 新しい順（先頭が最新記事）
export const NOTICE_ARTICLES: readonly NoticeArticle[] = [
    {
        id: '2026-12-31-leader-status-v2-18',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.18',
        title: 'リーダーに付いた効果が見やすくなりました',
        summary: 'リーダースキルと、リーダーに付いた効果の印を、新しい紋章の絵にしました。',
        sections: [
            {
                heading: 'リーダーの効果',
                items: [
                    'リーダーの横の紋章に重ねる（スマホでは押す）と、今付いている効果の名前と内容を、まとめて読めます。',
                    '「次のダメージを無効」「受けるダメージは最大1」「ハムチャンに疾走」も、紋章で表示します。',
                ],
            },
            {
                heading: 'フォロワー',
                items: ['「1度だけ耐える」「受けるダメージは最大3」の印も、同じ紋章にしました。'],
            },
        ],
    },
    {
        id: '2026-12-31-leader-skills-v2-17',
        date: '2026/12/31',
        category: 'FEATURE',
        version: 'Ver 2.17',
        title: 'リーダースキルを追加しました',
        summary: 'リーダーごとに、最初から持っている効果が付きました。対戦中はリーダーの横の印から内容を読めます。',
        sections: [
            {
                heading: 'リーダースキル（パッシブ）',
                items: [
                    'あじゃ：自分のターン終了時、自分のリーダーの体力が7未満なら、1回復。',
                    'Y：自分のターン開始時、墓地+1。',
                    'つぶまる：手札の最大枚数+1。',
                    '幻影の陣：自傷ダメージで自分のリーダーの体力が0にならない。自分のリーダーの体力が5以下の時、自傷ダメージ-1。',
                    '盞華は準備中です。',
                ],
            },
            { heading: 'カードの変更', items: ['「アニマル・パラダイス」：「手札が9枚になるまで」を「手札が最大枚数になるまで」に変更しました。'] },
            { heading: 'オンライン対戦', items: ['前の版の画面を開いたままの人とは対戦できません。ページを再読み込みしてください。'] },
        ],
    },
    {
        id: '2026-12-31-damage-number-position-v2-16',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.16',
        title: 'ダメージの数字の位置を直しました',
        summary: '続けてダメージを与えた時に、数字が別のカードの上に出ることがある不具合を直しました。',
        sections: [
            { heading: '不具合の修正', items: ['「ハリケーンセンダー」などで続けてダメージが発生した時、2回目以降の数字がずれて出ることがあったのを直しました。'] },
        ],
    },
    {
        id: '2026-12-31-lighter-cards-v2-15',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.15',
        title: 'カードの絵の読み込みを軽くしました',
        summary: 'カードの絵のファイルを軽くして、読み込みと通信量を減らしました。',
        sections: [
            { heading: '読み込み', items: ['カードの絵のファイルを約7分の1の大きさにしました。絵柄は変わりません。'] },
        ],
    },
    {
        id: '2026-12-31-voice-and-subtitle-v2-14',
        date: '2026/12/31',
        category: 'FEATURE',
        version: 'Ver 2.14',
        title: '副題「今、暁へ」とボイスを追加しました',
        summary: 'ゲーム開始時のセリフと、Yのリーダーの声を追加しました。',
        sections: [
            {
                heading: 'タイトル画面',
                items: [
                    'Ver 2.xの副題を「今、暁へ」にしました。',
                    'ゲームを始める時に、作品名を読み上げます。',
                ],
            },
            {
                heading: 'リーダーの声',
                items: [
                    'Yのリーダーに、試合開始・攻撃を受けた時・負けた時・勝利画面・スタンプの声を付けました。ほかのリーダーの声は、これから順に追加します。',
                    '設定と対戦中のメニューで、ボイスのオン・オフと音量を変えられます。',
                ],
            },
        ],
    },
    {
        id: '2026-12-31-new-spells-v2-13',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.13',
        title: '新しいスペル4枚＆カードの調整',
        summary: '「ハリケーンセンダー」など、対戦中に手札に加わる新しいスペルを4枚追加しました。ユウリ-NT・まささん・双疾風の効果で手に入ります。',
        sections: [
            {
                heading: '新しいスペル（デッキには入れられません）',
                items: [
                    'ハリケーンセンダー（1コスト）: 相手のフォロワーすべてに1ダメージ。これを3回行う。',
                    'ケイオスライザー（0コスト）: 相手の守護を持つフォロワーすべてを破壊する。',
                    'イリュージョンレイヴ（1コスト）: 相手のランダムなフォロワー1体に5ダメージ。',
                    'デッドリーサークル（4コスト）: 相手のフォロワー1体を選び、破壊する。隠密やオーラを持つフォロワーも選べる。',
                ],
            },
            {
                heading: '効果の追加',
                items: [
                    'ユウリ-NT: 超進化時に「ハリケーンセンダー」か「ケイオスライザー」のどちらかを選び、手札に加える。',
                    'まささん: 超進化時に「イリュージョンレイヴ」を手札に加える。',
                    '双疾風: ファンファーレで、お互いの最大PPが10以上なら「デッドリーサークル」を手札に加える。',
                    'ナックル・フォー: 1つ目の効果に「相手のリーダーに4ダメージ」を追加。',
                    '合同稽古: 「1枚ドローする」を追加。',
                ],
            },
            {
                heading: '数値の変更',
                items: [
                    'yoRuka: ラストワードのネクロマンスを8から7に変更。',
                    'ユウリ: 3/3から3/4に変更。',
                ],
            },
            {
                heading: 'オンライン対戦',
                items: [
                    '前の版を開いたままの相手とは対戦できません。2人ともページを再読み込みしてください。',
                ],
            },
        ],
    },
    {
        id: '2026-12-31-leader-hit-v2-12',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.12',
        title: 'リーダーの被弾の動き＆「幻影の陣」の強化',
        summary: 'リーダーがダメージを受けた時に、のけぞるなどの反応をするようになりました。10コストのスペル「幻影の陣」は、相手のフォロワーすべてに2ダメージも与えます。',
        sections: [
            {
                heading: '対戦画面',
                items: [
                    'ダメージを受けた時の動きを、リーダー5人それぞれに付けました。',
                    'あじゃ・つぶまる・Yがまばたきする時に、瞳が透けて見えるのを直しました。',
                ],
            },
            {
                heading: 'カードの変更',
                items: [
                    'スペル「幻影の陣」: 使った時に、先に相手のフォロワーすべてに2ダメージを与えるようになりました。',
                ],
            },
            {
                heading: 'オンライン対戦',
                items: [
                    '前の版を開いたままの相手とは対戦できません。2人ともページを再読み込みしてください。',
                ],
            },
            {
                heading: '枚数の表示・観戦',
                items: [
                    'つぶまるの手札・墓地・コンボ・ハムの枠を2段にまとめ、リーダーや体力に重ならないようにしました。',
                    '観戦で、相手側の手札も大きく開けるようになりました。右上の手札か「手札」の枠を押すと開き、もう一度枠を押すと閉じます（手札を見せる設定の部屋のみ）。',
                ],
            },
        ],
    },
    {
        id: '2026-12-31-leader-loop-v2-11',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.11',
        title: 'リーダーの動きをなめらかに',
        summary: '対戦画面のリーダーの動きが、くり返しのたびに一瞬止まって見えるのを直しました。',
        sections: [
            {
                heading: '対戦画面',
                items: [
                    'リーダー5人の待機の動きが、途切れずに続くようになりました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-31-leader-motion-and-deck-view-v2-1',
        date: '2026/12/31',
        category: 'FEATURE',
        version: 'Ver 2.1',
        title: 'リーダーが動くように＆デッキの中身を見る画面',
        summary: '対戦画面のリーダー5人に待機の動きが付きました。デッキの中身を1画面で見られるようになり、対戦後も好きなデッキを選んで再戦できます。',
        sections: [
            {
                heading: '対戦画面',
                items: [
                    '盞華・あじゃ・Y・つぶまる・双疾風が、まばたきや髪の揺れで動くようになりました。',
                    '「勝利」「敗北」の文字を、対戦画面の真ん中に出すようにしました。',
                    '対戦後に、クラスだけでなく使うデッキを選べるようになりました。',
                ],
            },
            {
                heading: 'デッキ・ホーム',
                items: [
                    'デッキの「セット」と「編集」の間のボタンから、入っているカードと枚数を1画面で見られるようになりました。',
                    'クラスごとに違っていたリーダーの顔の大きさと位置をそろえました。',
                    'ホームの回転するカードを、横を向いている時でもつかめるようにしました。',
                ],
            },
            {
                heading: 'クレジット',
                items: [
                    '起動画面に注意書きを出し、「設定」からクレジットを見られるようにしました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-31-cpu-ai-and-ui-polish-v9',
        date: '2026/12/31',
        category: 'PATCH',
        version: 'Ver 2.0β / 通信版 v9',
        title: 'CPU AI強化・ルームマッチ集計対応＆演出・バランス更新',
        summary: '「悠霞」「道連れの鬼火」の調整（通信版 v9）、CPU AI の進化判断改善・固定5デッキ刷新、ダメージ数字演出の刷新、ルームマッチ集計対応を行いました。',
        sections: [
            {
                heading: 'カード調整',
                items: [
                    '「悠霞」のスタッツを 1/6 → 1/5 に変更しました。',
                    '「道連れの鬼火」に「その後、自分の墓地を1増やす。」効果を追加しました。',
                    '通信版を v9 に更新しました。オンライン対戦で相手が古い版の場合はページ再読み込みをお願いします。',
                ],
            },
            {
                heading: 'データ分析（ルームマッチ集計）',
                items: [
                    '「データ」タブのデッキ分析で、ルームマッチ（大会の部屋戦を含む）の勝率・使用率・対面別勝率も集計・表示されるようになりました（「すべて」への合算および「ルーム」絞り込みに対応）。',
                    'ルームマッチも同様に、5ターン以下の降参および通信切断による決着は勝率集計から除外されます。',
                    '※本アップデート以降のルームマッチ対戦から集計対象となります。',
                ],
            },
            {
                heading: 'CPU AI 強化',
                items: [
                    'CPU戦の「ふつう」「オニ」に1ターン先読み探索（ビームサーチ）を導入しました。',
                    'コンボ順（つぶまる等）、守護突破からのリーサル、盤面空き作り、後攻エクストラPPの活用、進化・対象選択の精度を大幅に向上しています。',
                    '「死んだらごめん。」適用中や「ハムチャン」の疾走・強化併用時にCPUが攻撃を見送る不具合を修正しました。',
                    '進化・超進化の切り所を調整し、リターンが薄い場面での無駄撃ちを抑えて温存判断を強化しました。',
                    'CPUの使用デッキを全5クラス最新の固定構築へ更新し、再戦時のクラス選択・ランダム抽選を全5クラス対応へ修正しました。',
                    '「かんたん」は従来どおりのシンプルな思考のまま維持しています。',
                ],
            },
            {
                heading: 'UI・表示改善',
                items: [
                    'ダメージ数字の演出を刷新しました（明朝太字＋淡い金縁、ダメージ量に応じた5段階の大きさ・画面揺れ、8以上で衝撃の輪・12以上で白フラッシュ、回復は深緑・バリア/無効化の0は鋼青で表示）。',
                    'ショップ・報酬等のコインアイコンを専用イラストへ差し替えました。',
                    'ターンタイマーの残り時間ゲージが紋章・刻印とそろえて時計回りに減少するよう修正しました。',
                    '「yoRuka」デッキの表示名を「Y」デッキへ統一しました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-30-hamuking-rush',
        date: '2026/12/30',
        category: 'PATCH',
        version: 'Ver 2.0β / 通信版 v7',
        title: '「ハムキング」調整（突進を追加）',
        summary: 'つぶまる専用フォロワー「ハムキング」に[突進]を追加しました。',
        sections: [
            {
                heading: 'カード調整',
                items: [
                    '「ハムキング」に[突進]を追加しました（プレイしたターンから相手のフォロワーへ攻撃可能）。',
                    '通信版を v7 に更新しました。対戦相手が古い版の場合は更新をお願いします。',
                ],
            },
        ],
    },
    {
        id: '2026-12-30-notice-board',
        date: '2026/12/30',
        category: 'INFO',
        version: 'Ver 2.0β',
        title: 'ゲーム内「お知らせ・パッチノート」＆勝率集計ルール更新',
        summary: 'ホーム画面右上から過去のパッチノート・更新履歴を確認できるようになりました。あわせて「データ」タブのデッキ分析から早期降参・切断試合を除外するよう調整しています。',
        sections: [
            {
                heading: '新機能',
                items: [
                    'ホーム画面右上に「お知らせ」ボタンを追加し、過去のパッチノート・新機能・お知らせ記事をゲーム内で閲覧できるようになりました。',
                    'カテゴリ絞り込み（すべて／パッチノート／新機能／お知らせ）と未読バッジに対応しました。',
                ],
            },
            {
                heading: 'データ分析（勝率集計）',
                items: [
                    '5ターン以下の降参決着をデッキ分析の勝率・使用率集計から除外（ノーカウント）するよう変更しました。',
                    '通信エラー（切断）による決着はターン数にかかわらず集計から除外します。',
                    'ランクマッチのレート変動ルールは変更ありません（早期降参・切断によるレート回避防止のため）。',
                ],
            },
        ],
    },
    {
        id: '2026-12-30-hamuking',
        date: '2026/12/30',
        category: 'PATCH',
        version: 'Ver 2.0β / 通信版 v6',
        title: 'つぶまる新カード「ハムキング」＆「データ」タブ・リーダー枠ショップ追加',
        summary: 'つぶまる専用の新カード「ハムキング」を追加し、戦績分析が見られる「データ」タブ、リーダー枠ショップ「きせかえ」、バウンス3D演出を実装しました。',
        sections: [
            {
                heading: '新カード',
                items: [
                    '「ハムキング」（つぶまる／5コスト 2/3 フォロワー）を追加。専用イラスト（通常・進化後ともハムスターのまま黄金オーラ覚醒）を収録。',
                    'ファンファーレ：自分のリーダーに「自分の場に「ハムチャン」が出た時、このゲーム中に自分の場に出た「ハムチャン」の合計が10体以上なら+1/+0する。」を先に付与し、「ハムチャン」2体を場に出す（重複なし）。',
                    '進化時：相手のランダムなフォロワー1体を破壊する。',
                    'つぶまるのHUDに累計ハムチャン数を表示し、リーダー効果マークも追加しました。',
                ],
            },
            {
                heading: '新機能・演出',
                items: [
                    '「ランキング」タブを「データ」タブへ変更し、5×5対面勝率マトリクス・先攻/後攻勝率・使用率・得意/苦手対面を見られる「デッキ分析」サブタブを追加しました。',
                    '「デッキ・カード」に「きせかえ」ショップ（紅蓮・蒼月・桜金）と対戦終了時のコイン報酬を追加しました。',
                    'バウンス効果のカードを、場から1回転して浮き上がり手札へ収納される3Dアニメーションに変更しました。',
                ],
            },
            {
                heading: '不具合修正',
                items: [
                    '対戦履歴の保存時に未定義の項目が含まれて保存失敗していた問題を修正しました。',
                    '通信版を v6 に更新しました。対戦相手が古い版の場合は更新をお願いします。',
                ],
            },
        ],
    },
    {
        id: '2026-12-30-balance-v5',
        date: '2026/12/30',
        category: 'PATCH',
        version: 'Ver 2.0β / 通信版 v5',
        title: '「ナックル・フォー②」「天下布舞・ファイナルキャノン」調整＆ゴージャスUI実装',
        summary: '終盤のゲーム体験を見直す2枚のバランス調整と、カード・リーダー周りのゴージャスUI組み込みを行いました。',
        sections: [
            {
                heading: 'カード調整',
                items: [
                    'ナックル・フォー②：「〈てんむほ〉盞華」「しゑこ」を1体ずつ場に出し、「メテオフィスト」1枚を手札に加え、超進化権を1回復する効果へ変更。',
                    '天下布舞・ファイナルキャノン：「相手のリーダーの体力の最大値を1にする」から「相手のリーダーの体力を5にする」へ変更（回復可能・お手軽リーサル緩和）。',
                ],
            },
            {
                heading: 'UI・演出調整',
                items: [
                    'カードのコスト・攻撃力・体力バッジおよびリーダー枠・体力UIのゴージャスデザインを組み込みました。',
                    '〈ゴッド〉あじゃの超進化無敵オーラを、ゆっくり明滅する演出へ調整しました。',
                    '「夢の残り火」のイラストを調整しました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-29-onibi-v4',
        date: '2026/12/29',
        category: 'PATCH',
        version: 'Ver 2.0β / 通信版 v4',
        title: '新カード「道連れの鬼火」＆バランス調整・通信安定化',
        summary: 'yoRukaの新スペル「道連れの鬼火」を追加し、〈てんむほ〉盞華やユウリ-NTなどの調整、オンライン進行不能対策を実施しました。',
        sections: [
            {
                heading: '新カード・イラスト',
                items: [
                    'yoRuka新スペル「道連れの鬼火」（2コスト：自分のフォロワー1体と相手のフォロワー1体を選び、破壊する）と専用イラストを追加。',
                    '「夢の残り火」のカードイラストを専用絵へ差し替えました。',
                ],
            },
            {
                heading: 'バランス調整',
                items: [
                    '〈てんむほ〉盞華：6コスト化。ファンファーレで「しゑこ」召喚＋「メテオフィスト」追加、連携2/3でスタッツ上昇、進化時「ユキ」、超進化時「疾走付与＋白ツバキ＋他味方+1/+1」。',
                    'ユウリ-NT：ファンファーレの自傷ダメージを2→1に変更し、進化時に「相手フォロワー1体に2ダメージ・自リーダーに1ダメージ」を追加。',
                ],
            },
            {
                heading: 'UI・安定性改善',
                items: [
                    'スタッツが下がるデバフ時に青黒いエフェクトが出るよう追加しました。',
                    'デッキ構築画面でのカードクリックを「1回目：選択、2回目：追加」に変更しました。',
                    '通信対戦中の進行不能リスクに対する各種同期修正を行いました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-28-meteor-v3',
        date: '2026/12/28',
        category: 'PATCH',
        version: 'Ver 2.0β / 通信版 v3',
        title: '新カード「メテオフィスト」＆バランス調整・起動スプラッシュ追加',
        summary: 'せんか新スペル「メテオフィスト」の追加、複数カードのバランス調整、起動時の家紋スプラッシュ表示などを反映しました。',
        sections: [
            {
                heading: '新カード・エフェクト',
                items: [
                    'せんか新スペル「メテオフィスト」（1コスト：相手のフォロワーかリーダーを選び1ダメージ、連携3で追加1ダメージ）と、天から拳が降る橙色エフェクトを追加。',
                ],
            },
            {
                heading: 'カード調整',
                items: [
                    '迅雷：3コスト 1/3 守護・バリア、ファンファーレで2回復＋1ドロー、進化時3回復へ変更。',
                    'ウララ：ファンファーレに「自分のリーダーを2回復」を追加。',
                    '大盛りごはん：1コスト→0コストに変更。',
                    'amandava：対象数を2体→3体へ強化。',
                    '合同稽古：3体を+0/+1し、「ユキ」「しゑこ」のみに守護を付与（白ツバキには付与しない）。',
                    '盞華：スタッツを 2/5 に調整。',
                ],
            },
            {
                heading: '演出・イラスト',
                items: [
                    'フォント読込待ちの間に白い画面へ天下布舞の家紋を表示する起動スプラッシュを追加。',
                    '新規カードイラスト8枚および双疾風・死ぬなよ～！のイラストを反映しました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-17-yuri-sara',
        date: '2026/12/17',
        category: 'PATCH',
        version: 'Ver 2.0β',
        title: 'ユウリ-NT 調整・sara エフェクト修正・観戦改善',
        summary: 'ユウリ-NTのファンファーレ弱体化、sara系の攻撃エフェクト・SE復元、観戦およびデッキ構築の操作性を改善しました。',
        sections: [
            {
                heading: 'カード・エフェクト調整',
                items: [
                    'ユウリ-NT：ファンファーレの「相手のフォロワー1体を破壊」を「相手のフォロワー1体に2ダメージ」に変更。',
                    'sara・「すみませんが、これで終わりです。」の攻撃エフェクトとSEを、Monoと同じ銃の連射へ変更。',
                ],
            },
            {
                heading: 'デッキ構築・観戦改善',
                items: [
                    'デッキ構築画面のカードホバー上書きを修正し、カード拡大ボタンを追加しました。',
                    '観戦中に両側の盤面・公開手札のカード情報を閲覧・スクロールできるよう改善しました。',
                ],
            },
        ],
    },
    {
        id: '2026-12-13-ver2-genei',
        date: '2026/12/13',
        category: 'FEATURE',
        version: 'Ver 2.0β',
        title: 'Ver 2.0β「幻影の陣」＆デッキ構築・トーナメント公開',
        summary: '第5クラス「幻影の陣」や自由なデッキ構築機能、4人/8人トーナメント・観戦機能を備えたVer 2.0βを公開しました。',
        sections: [
            {
                heading: '主な追加要素',
                items: [
                    '第5クラス「幻影の陣」および関連カード・リーダー効果・双疾風の草原イラストを追加。',
                    '40枚デッキ構築機能、制限・枚数上限チェック、保存機能を実装。',
                    '4人/8人トーナメントモードと観戦機能（手札公開/非公開の切替対応）を追加。',
                    '金の霞文と青海波を用いた対戦開始演出を実装。',
                ],
            },
        ],
    },
];

export const filterNotices = (
    articles: readonly NoticeArticle[],
    category: NoticeCategoryFilter
): readonly NoticeArticle[] => (category === 'ALL' ? articles : articles.filter(article => article.category === category));

export const getLatestNoticeId = (articles: readonly NoticeArticle[]): string | null =>
    articles.length > 0 ? articles[0].id : null;

export const hasUnreadNotice = (
    lastSeenId: string | null | undefined,
    articles: readonly NoticeArticle[]
): boolean => {
    const latestId = getLatestNoticeId(articles);
    if (!latestId) return false;
    return lastSeenId !== latestId;
};

/** 記事一覧モーダル内で NEW バッジを付ける判定（初回は最新1件、前回既読 ID が分かればそれより新しい記事） */
export const isNoticeNew = (
    articleId: string,
    previousLastSeenId: string | null | undefined,
    articles: readonly NoticeArticle[]
): boolean => {
    const idx = articles.findIndex(article => article.id === articleId);
    if (idx < 0) return false;
    if (!previousLastSeenId) return idx === 0;
    const prevIdx = articles.findIndex(article => article.id === previousLastSeenId);
    if (prevIdx < 0) return idx === 0;
    return idx < prevIdx;
};

const defaultStorage = (): NoticeStorageLike | null => {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
};

export const readLastSeenNoticeId = (storage: NoticeStorageLike | null = defaultStorage()): string | null => {
    if (!storage) return null;
    try {
        const value = storage.getItem(NOTICE_LAST_SEEN_KEY);
        return typeof value === 'string' && value.length > 0 ? value : null;
    } catch {
        return null;
    }
};

export const markLatestNoticeSeen = (
    storage: NoticeStorageLike | null = defaultStorage(),
    articles: readonly NoticeArticle[] = NOTICE_ARTICLES
): boolean => {
    const latestId = getLatestNoticeId(articles);
    if (!storage || !latestId) return false;
    try {
        storage.setItem(NOTICE_LAST_SEEN_KEY, latestId);
        return true;
    } catch {
        return false;
    }
};
