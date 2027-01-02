import type { GameState, Player, Card, ClassType, BoardCard, GameAction, AbilityEffect, StampDefinition, StampId, StatFxEvent } from './types';
import { CARD_POOL, cardClassesOf, RESTRICTED_CARDS, LIMITED_COPIES, CLASS_COPY_LIMITS, DECK_SIZE, MAX_COPIES, MAX_RESTRICTED_COPIES, RESTRICTED_COST } from './cardPool.ts';
import { GENEI_CARDS } from './cardsGenei.ts';
import { APPROVED_CARDS, KNUCKLE_FOUR } from './cardsApproved.ts';
import { gainsGraveyardAtTurnStart, handLimitOf, healsAtTurnEnd, selfDamageAmount, survivesSelfDamage } from './leaderSkills.ts';

export const INITIAL_HP = 20;
export const MAX_BOARD_SIZE = 5;

// ===== スタンプ定義 =====
export const STAMP_DEFINITIONS: StampDefinition[] = [
    { id: 1, filename: '1_yoroshiku.png', label: 'よろしく', se: 'pa.mp3' },
    { id: 2, filename: '2_nandato.png', label: 'なん…だと…！？', se: 'shock.mp3' },
    { id: 3, filename: '3_thank.png', label: 'ありがとう！', se: 'thanks.mp3' },
    { id: 4, filename: '4_willwin.png', label: '勝ったな。', se: 'nt.mp3' },
    { id: 5, filename: '5_dontmind.png', label: 'ドンマイ！', se: 'boyon.mp3' },
    { id: 6, filename: '6_thinking.png', label: '考え中…', se: 'thinking.mp3' },
    { id: 7, filename: '7_gg.png', label: 'GG！', se: 'kiri.mp3' },
    { id: 8, filename: '8_sorry.png', label: 'ごめん', se: 'gomen.mp3' },
];

// スタンプ画像パス取得ヘルパー
// ClassType 'AJA' のフォルダ名は 'azya' なので明示的にマッピング
export const getStampImagePath = (stampId: StampId, playerClass: ClassType): string => {
    const stamp = STAMP_DEFINITIONS.find(s => s.id === stampId);
    if (!stamp) return '';
    // AJA -> azya, SENKA -> senka, YORUKA -> yoruka, TSUBUMARU -> tsubumaru
    // TODO: 幻影の陣（GENEI）専用のスタンプ画像を用意する（それまでは盞華のスタンプ）
    const classFolder = playerClass === 'AJA' ? 'azya' : playerClass === 'GENEI' ? 'senka' : playerClass.toLowerCase();
    return `/stamps/${classFolder}/${stamp.filename}`;
};

// スタンプSEファイル名取得ヘルパー
export const getStampSE = (stampId: StampId): string | null => {
    const stamp = STAMP_DEFINITIONS.find(s => s.id === stampId);
    return stamp?.se || null;
};

// Mock cards for MVP
export const MOCK_CARDS: Card[] = [
    // Cards

    {
        id: 's_3cats', name: '茶トラ', cost: 2, type: 'SPELL',
        description: '「茶トラ猫の日向ぼっこ」「サバトラ猫の散歩」「キジトラ猫のごはん」を1枚ずつ手札に加える。',
        flavorText: 'ホカホカ～パンチ！！',
        imageUrl: '/cards/chatora_three_cats.webp',
        relatedCards: ['TOKEN_CHATORA', 'TOKEN_SABATORA', 'TOKEN_KIJITORA'],
        triggers: [{
            trigger: 'FANFARE', effects: [
                { type: 'GENERATE_CARD', targetCardId: 'TOKEN_CHATORA' },
                { type: 'GENERATE_CARD', targetCardId: 'TOKEN_SABATORA' },
                { type: 'GENERATE_CARD', targetCardId: 'TOKEN_KIJITORA' }
            ]
        }]
    },
    {
        id: 's_final_cannon', name: '天下布舞・ファイナルキャノン', cost: 10, type: 'SPELL',
        description: '相手のリーダーの体力を5にする。',
        flavorText: '盞華「では皆さん、自分が"天下布舞～"って言ったら、その後に続いて"ファイナルキャノン！"と大きな声で言ってください。その後、地球へ向けてファイナルキャノンを発射してください。」',
        imageUrl: '/cards/final_cannon.webp',
        triggers: [{
            trigger: 'FANFARE', effects: [
                { type: 'SET_LEADER_HP', value: 5, targetType: 'OPPONENT' }
            ]
        }]
    },
    {
        id: 'c_senka_knuckler', name: '盞華', cost: 8, type: 'FOLLOWER',
        attack: 2, health: 5,
        description: '[疾走] [ダブル]\nファンファーレ：「クエイクハウリング」を1枚手札に加える。\n手札のナックラーすべてのコストを2軽減する。\n自分のナックラーすべては[疾走]を得る。（常在効果）\n超進化時：「フリッカージャブ」「バックハンドスマッシュ」を1枚ずつ手札に加える。',
        flavorText: 'いいですね\nあ～いいですね\nそうですね',
        imageUrl: '/cards/senka.webp',
        evolvedImageUrl: '/cards/senka_2.webp',
        tags: ['Knuckler'],
        passiveAbilities: ['STORM', 'DOUBLE_ATTACK'],
        attackEffectType: 'IMPACT',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'GENERATE_CARD', targetCardId: 'TOKEN_QUAKE_HOWLING' }] },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_FLICKER_JAB' },
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_BACKHAND_SMASH' }
                ]
            }
        ]
    },
    {
        id: 'c_ruiyu', name: 'ルイ・ユー', cost: 7, type: 'FOLLOWER',
        attack: 5, health: 5,
        description: 'ファンファーレ：自分のリーダーを4回復。「cyoriena」を場に出す。\n進化時：相手のフォロワー1体を破壊。自分のリーダーを4回復。',
        flavorText: '働きて　声なき功を　積みし尾に\n　花の香落ちて　盃あたたか',
        imageUrl: '/cards/ruiyu.webp',
        evolvedImageUrl: '/cards/ruiyu_2.webp',
        attackEffectType: 'BLUE_FIRE',
        relatedCards: ['c_cyoriena'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'HEAL_LEADER', value: 4, targetType: 'SELF' },
                    { type: 'SUMMON_CARD', targetCardId: 'c_cyoriena' }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' },
                    { type: 'HEAL_LEADER', value: 4, targetType: 'SELF' }
                ]
            }
        ]
    },
    {
        id: 'c_y', name: 'Y', cost: 6, type: 'FOLLOWER',
        attack: 3, health: 3,
        description: '[隠密]\nファンファーレ：相手のフォロワー1体に4ダメージ。相手のフォロワーすべてに2ダメージ。\n進化時：相手のフォロワーすべてに3ダメージ。',
        flavorText: 'どうも、製作者です。',
        imageUrl: '/cards/y.webp',
        evolvedImageUrl: '/cards/y_2.webp',
        passiveAbilities: ['STEALTH'],
        attackEffectType: 'SUMI',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DAMAGE', value: 4, targetType: 'SELECT_FOLLOWER' },
                    { type: 'AOE_DAMAGE', value: 2, targetType: 'ALL_FOLLOWERS' }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'AOE_DAMAGE', value: 3, targetType: 'ALL_FOLLOWERS' }
                ]
            }
        ]
    },

    {
        id: 'c_tsubumaru', name: 'つぶまる', cost: 2, type: 'FOLLOWER',
        attack: 1, health: 3,
        description: '[守護]\nファンファーレ：1枚ドローする。\n進化時：「退職代行」1枚を手札に加える。',
        flavorText: 'ﾊﾑﾁｭﾜｧｰﾝ……ｵｩｲｪ……\nｳｫｳｳｫｳﾊﾑﾁｬｧﾝ……ｼｬﾌﾞｯ……\nﾊﾑﾊﾑﾊﾑﾁｬﾝ……ﾍﾞｲﾍﾞﾍﾞｲﾍﾞ……',
        imageUrl: '/cards/tsubumaru.webp',
        evolvedImageUrl: '/cards/tsubumaru_2.webp',
        relatedCards: ['s_resignation_proxy'],
        passiveAbilities: ['WARD'],
        attackEffectType: 'SLASH',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DRAW', value: 1 }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'GENERATE_CARD', targetCardId: 's_resignation_proxy' }
                ]
            }
        ]
    },
    {
        id: 'c_barura', name: 'バルラ', cost: 4, type: 'FOLLOWER',
        attack: 3, health: 4,
        description: 'ファンファーレ：相手のフォロワー1体に2ダメージ。\n進化時：相手のフォロワー1体に3ダメージ。',
        flavorText: 'ーダークファルス・エイジスー\nあじゃとの運命の邂逅はここにあった。\nあじゃ「なんか座ってたらいきなり跪いてきた」',
        imageUrl: '/cards/barura.webp',
        evolvedImageUrl: '/cards/barura_2.webp',
        attackEffectType: 'FIRE',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DAMAGE', value: 2, targetType: 'SELECT_FOLLOWER' }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER' }
                ]
            }
        ]
    },
    // --- Tokens ---
    { id: 'TOKEN_CHATORA', name: '茶トラ猫の日向ぼっこ', cost: 0, type: 'FOLLOWER', attack: 1, health: 1, description: '', flavorText: 'ずっと寝ていたい。', imageUrl: '/cards/chatora.webp', attackEffectType: 'SLASH' },
    { id: 'TOKEN_SABATORA', name: 'サバトラ猫の散歩', cost: 1, type: 'FOLLOWER', attack: 1, health: 2, description: '[突進]', flavorText: '「ラーメン屋多くね…？」', passiveAbilities: ['RUSH'], imageUrl: '/cards/sabatora.webp', attackEffectType: 'SLASH' },
    { id: 'TOKEN_KIJITORA', name: 'キジトラ猫のごはん', cost: 2, type: 'FOLLOWER', attack: 2, health: 2, description: '[守護]', flavorText: 'うめ…うめ…', passiveAbilities: ['WARD'], imageUrl: '/cards/kijitora.webp', attackEffectType: 'SLASH' },

    // --- New Cards ---
    {
        id: 'TOKEN_RICE', name: '米', cost: 0, type: 'SPELL',
        description: '自分のリーダーを1回復する。',
        flavorText: '宮城の米 ひとめぼれ',
        imageUrl: '/cards/rice.webp',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'HEAL_LEADER', value: 1, targetType: 'SELF' }]
        }]
    },
    {
        id: 'c_yunagi', name: 'ゆうなぎ', cost: 2, type: 'FOLLOWER',
        attack: 2, health: 2,
        description: 'ファンファーレ：1枚ドローする。\n進化時：相手のフォロワー1体に1ダメージ。「大盛りごはん」を手札に加える。',
        flavorText: '先日、｢私が将来農家やってる未来が想像できない｣と言われ\n彼女にフラれました。\n\n今年の白菜も美味しそうですね',
        imageUrl: '/cards/yunagi.webp',
        evolvedImageUrl: '/cards/yunagi_2.webp',
        relatedCards: ['TOKEN_OOMORI_RICE'],
        attackEffectType: 'SLASH',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [{ type: 'DRAW', value: 1 }]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'DAMAGE', value: 1, targetType: 'SELECT_FOLLOWER' },
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_OOMORI_RICE' }
                ]
            }
        ]
    },
    {
        id: 'TOKEN_OOMORI_RICE', name: '大盛りごはん', cost: 0, type: 'SPELL',
        description: '自分のリーダーを3回復する。',
        flavorText: '上手に炊けました～！',
        imageUrl: '/cards/oomoririce.webp',
        tags: ['Token'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'HEAL_LEADER', value: 3, targetType: 'SELF' }]
        }]
    },

    // --- Azya Related Cards ---
    {
        id: 'c_nayuta', name: 'なゆた', cost: 4, type: 'FOLLOWER',
        attack: 3, health: 3,
        description: '[守護]\nファンファーレ：「なゆた」1体を出す。\n進化時：「なゆた」1体を出す。',
        flavorText: '俺基本的に敬語だよ',
        imageUrl: '/cards/nayuta.webp',
        evolvedImageUrl: '/cards/nayuta_2.webp',
        attackEffectType: 'RAY',
        passiveAbilities: ['WARD'],
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'SUMMON_CARD', targetCardId: 'c_nayuta' }] },
            { trigger: 'EVOLVE', effects: [{ type: 'SUMMON_CARD', targetCardId: 'c_nayuta' }] }
        ]
    },

    {
        id: 'c_azya', name: 'あじゃ', cost: 8, type: 'FOLLOWER',
        attack: 2, health: 3,
        description: '[オーラ]\nファンファーレ：自分のリーダーを2回復する。相手フォロワーをランダムに1体破壊し、1体を手札に戻す。\n超進化時：「つぶまる」「ゆうなぎ」「なゆた」を1体ずつ出す。自分の他のフォロワーすべてを+1/+1し[守護]と[突進]を付与する。「悠長・オブ・ジ・アビス」「それ俺のやぞ！」を手札に加える。次に自分のリーダーがダメージを受けるとき、そのダメージは0になる。',
        flavorText: 'あじゃ「お前たち、俺を守れ」\nつぶまる&ゆうなぎ&なゆた「ｳｽ」',
        imageUrl: '/cards/azya.webp',
        evolvedImageUrl: '/cards/azya_2.webp',
        attackEffectType: 'THUNDER',
        passiveAbilities: ['AURA'],
        relatedCards: ['c_tsubumaru', 'c_yunagi', 'c_nayuta', 's_yucho_of_the_abyss', 's_thats_mine'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'HEAL_LEADER', value: 2, targetType: 'SELF' },
                    { type: 'RANDOM_DESTROY', value: 1 },
                    { type: 'RANDOM_BOUNCE', value: 1 }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_tsubumaru' },
                    { type: 'SUMMON_CARD', targetCardId: 'c_yunagi' },
                    { type: 'SUMMON_CARD', targetCardId: 'c_nayuta' },
                    { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_OTHER_FOLLOWERS' },
                    { type: 'GRANT_PASSIVE', targetPassive: 'WARD', targetType: 'ALL_OTHER_FOLLOWERS' },
                    { type: 'GRANT_PASSIVE', targetPassive: 'RUSH', targetType: 'ALL_OTHER_FOLLOWERS' },
                    { type: 'GENERATE_CARD', targetCardId: 's_yucho_of_the_abyss' },
                    { type: 'GENERATE_CARD', targetCardId: 's_thats_mine' },
                    { type: 'GRANT_LEADER_DAMAGE_SHIELD' }
                ]
            }
        ]
    },
    {
        id: 'c_yuki', name: 'ユキ', cost: 3, type: 'FOLLOWER',
        attack: 3, health: 2,
        description: '[突進]\n進化時：自分のフォロワーすべてを+1/+1する。',
        flavorText: '一緒にクエストにいきましょう！！！',
        imageUrl: '/cards/yuki.webp',
        evolvedImageUrl: '/cards/yuki_2.webp',
        tags: ['Knuckler'],
        passiveAbilities: ['RUSH'],
        attackEffectType: 'IMPACT',
        triggers: [
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_FOLLOWERS' }
                ]
            }
        ]
    },
    {
        id: 'c_white_tsubaki', name: '白ツバキ', cost: 4, type: 'FOLLOWER',
        attack: 4, health: 3,
        description: '[突進]\n相手のターン中、相手のフォロワーからダメージを受けない。\n自分のターン中、ダメージを受けて体力が0になるとき、1残る。\n進化時：「しゑこ」1体を出す。',
        flavorText: '何を言われようとも、認めなければ敗北にはならない\nゆえに　ー「無敵」ー',
        imageUrl: '/cards/white_tsubaki.webp',
        evolvedImageUrl: '/cards/white_tsubaki_2.webp',
        tags: ['Knuckler'],
        passiveAbilities: ['RUSH', 'IMMUNE_TO_FOLLOWER_DAMAGE', 'GUTS_MY_TURN'],
        attackEffectType: 'ICE',
        relatedCards: ['c_shieko'],
        triggers: [
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_shieko' }
                ]
            }
        ]
    },
    {
        id: 'c_shieko', name: 'しゑこ', cost: 2, type: 'FOLLOWER',
        attack: 2, health: 1,
        description: '[突進]\n進化時：自分の他のフォロワー1体を+2/+2する。',
        flavorText: '白ツバキ「その服にそのアクセサリーということは、ナックラーをやるということでよろしいか」\nしゑこ「ハイ？」',
        imageUrl: '/cards/shieko.webp',
        evolvedImageUrl: '/cards/shieko_2.webp',
        tags: ['Knuckler'],
        passiveAbilities: ['RUSH'],
        attackEffectType: 'IMPACT',
        triggers: [
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'BUFF_STATS', value: 2, value2: 2, targetType: 'SELECT_OTHER_ALLY_FOLLOWER' }
                ]
            }
        ]
    },
    {
        id: 'c_urara', name: 'ウララ', cost: 3, type: 'FOLLOWER',
        attack: 2, health: 2,
        description: '[守護] [バリア]\nファンファーレ：自分のリーダーを2回復。\n進化時：自分のリーダーを2回復。',
        flavorText: '体の傷はアルコールで消毒\n心の傷もアルコールで治る',
        imageUrl: '/cards/urara.webp',
        evolvedImageUrl: '/cards/urara_2.webp',
        passiveAbilities: ['WARD', 'BARRIER'],
        attackEffectType: 'WATER',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'HEAL_LEADER', value: 2 }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'HEAL_LEADER', value: 2 }
                ]
            }
        ]
    },
    {
        id: 'c_kasuga', name: 'かすが', cost: 10, type: 'FOLLOWER',
        attack: 8, health: 8,
        description: 'ファンファーレ：他のフォロワーすべてを破壊する。',
        flavorText: '盞華「なんか規則的すぎるんですよね」\nかすが「おぎゃああ、おぎゃ、おぎゃああーーー」\n盞華「うわ、適応してきたんですけど！」',
        imageUrl: '/cards/kasuga.webp',
        evolvedImageUrl: '/cards/kasuga_2.webp',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DESTROY', targetType: 'ALL_OTHER_FOLLOWERS' }
                ]
            }
        ],
        attackEffectType: 'SLASH'
    },
    {
        id: 'c_kyokune', name: '曲音', cost: 4, type: 'FOLLOWER',
        attack: 4, health: 4,
        description: '進化時：「しあ」1体を出す。',
        imageUrl: '/cards/kyokune.jpg',
        relatedCards: ['c_sia'],
        triggers: [
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_sia' }
                ]
            }
        ],
        attackEffectType: 'SLASH'
    },
    {
        id: 'c_sia', name: 'しあ', cost: 2, type: 'FOLLOWER',
        attack: 2, health: 1,
        description: 'ファンファーレ：ランダムな相手のフォロワー2体に1ダメージ。',
        flavorText: 'みてみてっ♪おっぱいぷるんぷる～んっ♪',
        imageUrl: '/cards/sia.webp',
        evolvedImageUrl: '/cards/sia_2.webp',
        attackEffectType: 'SLASH',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'RANDOM_DAMAGE', value: 1, value2: 2, targetType: 'OPPONENT' }]
        }]
    },
    // --- Senka Tokens ---
    {
        id: 'TOKEN_BACKHAND_SMASH', name: 'バックハンドスマッシュ', cost: 0, type: 'SPELL',
        description: '相手のフォロワー1体に6ダメージ。',
        flavorText: '侍が刀の道を極めるように、彼は「ナックル」の道を10年以上にわたり追求してきた。\nその腕前は、伝説的な一撃に象徴される。',
        imageUrl: '/cards/BackhandSmash.jpg',
        tags: ['Token'],
        attackEffectType: 'IMPACT',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'DAMAGE', value: 6, targetType: 'SELECT_FOLLOWER' }]
        }]
    },
    {
        id: 'TOKEN_QUAKE_HOWLING', name: 'クエイクハウリング', cost: 0, type: 'SPELL',
        description: '相手のフォロワーすべてに2ダメージ。',
        flavorText: 'ドンドコドンドコｗｗ',
        imageUrl: '/cards/QuakeHowling.webp',
        tags: ['Token'],
        attackEffectType: 'IMPACT',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'AOE_DAMAGE', value: 2, targetType: 'ALL_FOLLOWERS' }]
        }]
    },
    {
        id: 'TOKEN_FLICKER_JAB', name: 'フリッカージャブ', cost: 0, type: 'SPELL',
        description: '相手のフォロワー1体に2ダメージ。',
        flavorText: '「あいつバックハンドスマッシュ中に「こんにちは！」ってチャットできるらしいぞ。」\n「フラッシュサウザンドですよ！BHSでできるわけないでしょ！」\n今年はフリッカージャブでできるようになりましょう。',
        imageUrl: '/cards/FlickerJab.webp',
        tags: ['Token'],
        attackEffectType: 'IMPACT',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'DAMAGE', value: 2, targetType: 'SELECT_FOLLOWER' }]
        }]
    },
    // --- New Cards (Round 2) ---
    {
        id: 'c_bucchi', name: 'ぶっちー', cost: 5, type: 'FOLLOWER',
        attack: 1, health: 3,
        description: '[隠密]\nファンファーレ：「まなりー」3体を出す。',
        flavorText: 'ぶっちー「やはりてんふぶバースか…私も同行しよう」\n盞華「ぶっち院」',
        imageUrl: '/cards/bucchi.webp',
        evolvedImageUrl: '/cards/bucchi_2.webp',
        passiveAbilities: ['STEALTH'],
        attackEffectType: 'SLASH',
        relatedCards: ['c_manary'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'SUMMON_CARD', targetCardId: 'c_manary' },
                { type: 'SUMMON_CARD', targetCardId: 'c_manary' },
                { type: 'SUMMON_CARD', targetCardId: 'c_manary' }
            ]
        }]
    },
    {
        id: 'c_valkyrie', name: 'ヴァルキリー', cost: 6, type: 'FOLLOWER',
        attack: 6, health: 6,
        description: '[守護] [バリア] [オーラ]\n自分のターン終了時、[バリア]を得る。',
        flavorText: 'ヴァルルルルル',
        imageUrl: '/cards/valkyrie.webp',
        evolvedImageUrl: '/cards/valkyrie_2.webp',
        passiveAbilities: ['WARD', 'BARRIER', 'AURA'],
        attackEffectType: 'RAY',
        triggers: [
            {
                trigger: 'END_OF_TURN',
                effects: [
                    { type: 'GRANT_PASSIVE', targetPassive: 'BARRIER', targetType: 'SELF' }
                ]
            }
        ]
    },
    {
        id: 'c_manary', name: 'まなりー', cost: 2, type: 'FOLLOWER',
        attack: 2, health: 2,
        description: '[守護] [ドレイン]',
        flavorText: 'チム木で足湯すんのきもちえ～^^',
        imageUrl: '/cards/manary.webp',
        evolvedImageUrl: '/cards/manary_2.webp',
        tags: ['Token'],
        passiveAbilities: ['WARD', 'DRAIN'],
        attackEffectType: 'WATER'
    },
    {
        id: 'c_potechi', name: 'ぽてち', cost: 3, type: 'FOLLOWER',
        attack: 2, health: 3,
        description: '[守護]\nファンファーレ：カードを1枚引く。\n進化時：相手のフォロワー1体を選び、3ダメージ。',
        flavorText: '心のおちんちんがキングギドラ',
        imageUrl: '/cards/potechi.webp',
        evolvedImageUrl: '/cards/potechi_2.webp',
        passiveAbilities: ['WARD'],
        attackEffectType: 'SHOT',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'DRAW', value: 1 }]
        }, {
            trigger: 'EVOLVE',
            effects: [{ type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER' }]
        }]
    },
    {
        id: 'c_mono', name: 'Mono', cost: 3, type: 'FOLLOWER',
        attack: 2, health: 1,
        description: 'ファンファーレ：相手のフォロワー1体に5ダメージ。\n進化時：相手のフォロワー1体に5ダメージ。',
        flavorText: '俺は四字熟語アンチですよ',
        imageUrl: '/cards/Mono.webp',
        evolvedImageUrl: '/cards/Mono_2.webp',
        attackEffectType: 'SHOT',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [{ type: 'DAMAGE', value: 5, targetType: 'SELECT_FOLLOWER' }]
            },
            {
                trigger: 'EVOLVE',
                effects: [{ type: 'DAMAGE', value: 5, targetType: 'SELECT_FOLLOWER' }]
            }
        ]
    },
    // --- Sara & Tokens ---
    {
        id: 'c_sara', name: 'sara', cost: 7, type: 'FOLLOWER',
        attack: 4, health: 6,
        description: 'ファンファーレ：ランダムな相手のフォロワー2体を破壊する。お互いの最大PPが10以上なら、「すみませんが、これで終わりです。」1枚を手札に加える。\n超進化時：相手のフォロワー1体を破壊する。',
        flavorText: '有罪w',
        imageUrl: '/cards/sara.webp',
        evolvedImageUrl: '/cards/sara_2.webp',
        relatedCards: ['TOKEN_SORRY_THE_END'],
        attackEffectType: 'SHOT',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'RANDOM_DESTROY', value: 2, targetType: 'OPPONENT' },
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_SORRY_THE_END', conditions: { bothMaxPpAtLeast: 10 } }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }
                ]
            }
        ]
    },
    {
        id: 'TOKEN_SORRY_THE_END', name: 'すみませんが、これで終わりです。', cost: 3, type: 'SPELL',
        description: '相手のフォロワーすべてに5ダメージ。相手のリーダーに5ダメージ。カードを3枚引く。「sara」1体を出す。',
        flavorText: '"それ"が聞こえたら、終わり。',
        imageUrl: '/cards/sorryTheEnd.webp',
        tags: ['Token'],
        attackEffectType: 'SHOT',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'AOE_DAMAGE', value: 5, targetType: 'ALL_FOLLOWERS' },
                { type: 'DAMAGE', value: 5, targetType: 'OPPONENT' },
                { type: 'DRAW', value: 3 },
                { type: 'SUMMON_CARD', targetCardId: 'c_sara' }
            ]
        }]
    },
    {
        id: 'c_blue_tsubaki', name: '青ツバキ', cost: 2, type: 'FOLLOWER',
        attack: 2, health: 2,
        description: 'ファンファーレ：カードを1枚引く。\n進化時：ランダムな相手のフォロワー1体を破壊する。',
        flavorText: '禁煙のコツは推し活をすることです',
        imageUrl: '/cards/blue_tsubaki.webp',
        evolvedImageUrl: '/cards/blue_tsubaki_2.webp',
        attackEffectType: 'SLASH',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [{ type: 'DRAW', value: 1 }]
            },
            {
                trigger: 'EVOLVE',
                effects: [{ type: 'RANDOM_DESTROY', value: 1, targetType: 'OPPONENT' }]
            }
        ]
    },
    {
        id: 's_resignation_proxy', name: '退職代行', cost: 0, type: 'SPELL',
        description: '相手のランダムなフォロワー1体を破壊する。1枚ドローする。',
        flavorText: '色々あって1年近く休職してたけど金さえあればいくらでもできるなという感想',
        imageUrl: '/cards/taisyokudaiko.webp',
        tags: ['Token'],
        attackEffectType: 'SLASH',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'RANDOM_DESTROY', targetType: 'OPPONENT', value: 1 },
                { type: 'DRAW', value: 1 }
            ]
        }]
    },
    {
        id: 's_yucho_of_the_abyss', name: '悠長・オブ・ジ・アビス', cost: 2, type: 'SPELL',
        description: '相手のランダムなフォロワー1体に1ダメージ。これを現在のターン数分行う。',
        flavorText: 'お前それはさすがに悠長・オブ・ジ・アビスやぞ',
        imageUrl: '/cards/yuchooftheabyss.webp',
        tags: ['Token'],
        attackEffectType: 'THUNDER',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'RANDOM_DAMAGE_BY_TURN', value: 1, targetType: 'OPPONENT' }
            ]
        }]
    },
    {
        id: 's_thats_mine', name: 'それ俺のやぞ！', cost: 2, type: 'SPELL',
        description: '相手のフォロワーを1体破壊する。破壊したフォロワーを自分の手札に加える。',
        flavorText: 'あじゃには言ってはいけないことがある。それは…',
        imageUrl: '/cards/thatsmine.webp',
        tags: ['Token'],
        attackEffectType: 'ICE',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'DESTROY_AND_GENERATE', value: 0, targetType: 'SELECT_FOLLOWER' }
            ]
        }]
    },
    {
        id: 's_tenfubu_yabe_hutari', name: 'てんふぶのヤベー2人', cost: 4, type: 'SPELL',
        description: '「ユキ」1体と「ぽてち」1体を出す。',
        flavorText: 'その二人は狂っていた。',
        imageUrl: '/cards/tenfubuyabehutari.webp',
        relatedCards: ['c_yuki', 'c_potechi'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'SUMMON_CARD', targetCardId: 'c_yuki' },
                { type: 'SUMMON_CARD', targetCardId: 'c_potechi' }
            ]
        }]
    },
    {
        id: 's_samurai_tea', name: '侍茶', cost: 2, type: 'SPELL',
        description: 'カードを1枚引く。自分のフォロワーすべてを+1/+1する。',
        flavorText: '今日件の大学内にあった"侍茶"なるものをある人からの「見間違いじゃない？」発言を受けて確認したところ実は"特茶"でああ自分は脳内幕末なんだなあってなりました。',
        imageUrl: '/cards/samuraitea.webp',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'DRAW', value: 1 },
                { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_FOLLOWERS' }
            ]
        }]
    },
    {
        id: 's_crazy_knucklers', name: 'クレイジー・ナックラーズ', cost: 5, type: 'SPELL',
        description: '「白ツバキ」と「しゑこ」を場に出す。それらは+1/+1される。1枚ドローする。',
        flavorText: '白ツバキ「さぁ！行きますよ、しゑこさん！」\nしゑこ「ちょwww おまwww」',
        imageUrl: '/cards/crazy_knucklers.webp',
        relatedCards: ['c_white_tsubaki', 'c_shieko'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'SUMMON_CARD_BUFFED', targetCardId: 'c_white_tsubaki', value: 1, value2: 1 },
                { type: 'SUMMON_CARD_BUFFED', targetCardId: 'c_shieko', value: 1, value2: 1 },
                { type: 'DRAW', value: 1 }
            ]
        }]
    },
    KNUCKLE_FOUR,
    {
        id: 'c_amandava', name: 'amandava', cost: 5, attack: 3, health: 4, type: 'FOLLOWER',
        description: 'ファンファーレ：ランダムな相手のフォロワー3体の体力を1にする。\n進化時：相手のフォロワーすべてに1ダメージ。',
        flavorText: '草',
        imageUrl: '/cards/amandava.webp',
        evolvedImageUrl: '/cards/amandava_2.webp',
        attackEffectType: 'SHOT',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'RANDOM_SET_HP', value: 3, value2: 1, targetType: 'OPPONENT' }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'AOE_DAMAGE', value: 1, targetType: 'ALL_FOLLOWERS' }
                ]
            }
        ]
    },
    {
        id: 'c_alice', name: 'ありす', cost: 3, attack: 1, health: 1, type: 'FOLLOWER',
        description: 'ファンファーレ：ランダムな相手のフォロワー2体に2ダメージ。\n進化時：ランダムな相手のフォロワー2体に2ダメージ。',
        flavorText: 'これは課金するべきか…？',
        imageUrl: '/cards/alice.webp',
        evolvedImageUrl: '/cards/alice_2.webp',
        attackEffectType: 'FIRE',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'RANDOM_DAMAGE', value: 2, value2: 2, targetType: 'OPPONENT' }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'RANDOM_DAMAGE', value: 2, value2: 2, targetType: 'OPPONENT' }
                ]
            }
        ]
    },
    // --- ユウリ & 水氷龍 ---
    {
        id: 'c_yuri', name: 'ユウリ', cost: 5, type: 'FOLLOWER',
        attack: 3, health: 4,
        description: 'ファンファーレ：「水氷龍」1体を出す。\n進化時：相手のフォロワー1体に3ダメージ。',
        flavorText: 'チーム名をペテルギウスファイナルキャノンにしないなら\n俺抜けるわ',
        imageUrl: '/cards/yuri.webp',
        evolvedImageUrl: '/cards/yuri_2.webp',
        attackEffectType: 'WATER',
        relatedCards: ['TOKEN_SUIHYORYU'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'TOKEN_SUIHYORYU' }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER' }
                ]
            }
        ]
    },
    {
        id: 'TOKEN_SUIHYORYU', name: '水氷龍', cost: 5, type: 'FOLLOWER',
        attack: 4, health: 4,
        description: '[突進] [守護]\n自分のターン開始時、このフォロワーを破壊する。',
        flavorText: '何これ知らん…こわ…',
        imageUrl: '/cards/suihyoryu.webp',
        evolvedImageUrl: '/cards/suihyoryu.webp',
        tags: ['Token'],
        passiveAbilities: ['RUSH', 'WARD'],
        attackEffectType: 'ICE',
        triggers: [
            {
                trigger: 'START_OF_TURN',
                effects: [
                    { type: 'DESTROY_SELF' }
                ]
            }
        ]
    },
    {
        id: 'c_cyoriena', name: 'cyoriena', cost: 2, type: 'FOLLOWER',
        attack: 1, health: 2,
        description: '[守護] [バリア]\nターン終了時、リーダーのHPを2回復。\n進化時：「翼」を手札に加える。',
        flavorText: 'ポテチは週7回まで',
        imageUrl: '/cards/cyoriena.webp',
        evolvedImageUrl: '/cards/cyoriena_2.webp',
        relatedCards: ['TOKEN_TSUBASA'],
        tags: ['Token'],
        passiveAbilities: ['WARD', 'BARRIER'],
        attackEffectType: 'RAY',
        triggers: [
            {
                trigger: 'END_OF_TURN',
                effects: [{ type: 'HEAL_LEADER', value: 2, targetType: 'SELF' }]
            },
            {
                trigger: 'EVOLVE',
                effects: [{ type: 'GENERATE_CARD', targetCardId: 'TOKEN_TSUBASA' }]
            }
        ]
    },
    {
        id: 'TOKEN_TSUBASA', name: '翼', cost: 1, type: 'SPELL',
        description: '自分のフォロワー1体は[疾走]を得る。',
        flavorText: 'いい翼をお持ちですね。',
        imageUrl: '/cards/tsubasa.webp',
        tags: ['Token'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'GRANT_PASSIVE', targetPassive: 'STORM', targetType: 'SELECT_ALLY_FOLLOWER' }]
        }]
    },
    // --- 大和 ---
    {
        id: 'c_yamato', name: '大和', cost: 5, type: 'FOLLOWER',
        attack: 5, health: 1,
        description: '[疾走]',
        imageUrl: '/cards/yamato.jpg',
        passiveAbilities: ['STORM'],
        attackEffectType: 'SLASH'
    },
    // --- yoRuka ---
    {
        id: 'c_yoruka', name: 'yoRuka', cost: 8, type: 'FOLLOWER',
        attack: 5, health: 5,
        description: 'ファンファーレ：相手のフォロワー1体を破壊する。\nラストワード：ネクロマンス 7：「yoRuka」1体を場に出す。\n超進化時：相手のフォロワーランダム2体を破壊する。',
        flavorText: 'Yは滅びぬ。何度でも蘇るさ。',
        imageUrl: '/cards/yoRuka.webp',
        evolvedImageUrl: '/cards/yoRuka_2.webp',
        attackEffectType: 'SUMI',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }
                ]
            },
            {
                trigger: 'LAST_WORD',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_yoruka', necromance: 7 }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'RANDOM_DESTROY', value: 2, targetType: 'OPPONENT' }
                ]
            }
        ]
    },
    // --- 遙 ---
    {
        id: 'c_haruka', name: '遙', cost: 7, type: 'FOLLOWER',
        attack: 2, health: 3,
        description: '[隠密]\nファンファーレ：「悠霞」を場に出す。それは[突進]を得る。「刹那」を1体場に出す。\nラストワード：墓地を4増やす。\n超進化時：「刹那」を1体場に出す。ネクロマンス 4：自分の他のフォロワーすべては+2/+0する。',
        flavorText: 'ファントムこそ完璧！',
        imageUrl: '/cards/haruka.webp',
        evolvedImageUrl: '/cards/haruka_2.webp',
        passiveAbilities: ['STEALTH'],
        attackEffectType: 'SLASH',
        relatedCards: ['c_yuka', 'c_setsuna'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'SUMMON_CARD_RUSH', targetCardId: 'c_yuka' },
                    { type: 'SUMMON_CARD', targetCardId: 'c_setsuna' }
                ]
            },
            {
                trigger: 'LAST_WORD',
                effects: [
                    { type: 'ADD_GRAVEYARD', value: 4 }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_setsuna' },
                    { type: 'BUFF_STATS', value: 2, value2: 0, targetType: 'ALL_OTHER_FOLLOWERS', necromance: 4 }
                ]
            }
        ]
    },
    // --- 刹那 ---
    {
        id: 'c_setsuna', name: '刹那', cost: 3, type: 'FOLLOWER',
        attack: 1, health: 1,
        description: '[疾走] [必殺]\nラストワード：相手のランダムなフォロワーの攻撃力を-1する。墓地を2増やす。',
        flavorText: 'ファントムこそ正義！',
        imageUrl: '/cards/setsuna.webp',
        evolvedImageUrl: '/cards/setsuna_2.webp',
        passiveAbilities: ['STORM', 'BANE'],
        attackEffectType: 'SUMI',
        triggers: [
            {
                trigger: 'LAST_WORD',
                effects: [
                    { type: 'BUFF_STATS', value: -1, value2: 0, targetType: 'RANDOM_FOLLOWER' },
                    { type: 'ADD_GRAVEYARD', value: 2 }
                ]
            }
        ]
    },
    // --- 悠霞 ---
    {
        id: 'c_yuka', name: '悠霞', cost: 5, type: 'FOLLOWER',
        attack: 1, health: 5,
        description: '[守護] [オーラ]\nファンファーレ：「刹那」を1体場に出す。\nラストワード：墓地を3増やす。\n進化時：相手のランダムなフォロワー1体に3ダメージ。これを2回行う。',
        flavorText: 'ファントムこそ至高！',
        imageUrl: '/cards/yuka.webp',
        evolvedImageUrl: '/cards/yuka_2.webp',
        passiveAbilities: ['WARD', 'AURA'],
        attackEffectType: 'SHOT',
        relatedCards: ['c_setsuna'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_setsuna' }
                ]
            },
            {
                trigger: 'LAST_WORD',
                effects: [
                    { type: 'ADD_GRAVEYARD', value: 3 }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'RANDOM_DAMAGE', value: 3, value2: 1, targetType: 'OPPONENT' },
                    { type: 'RANDOM_DAMAGE', value: 3, value2: 1, targetType: 'OPPONENT' }
                ]
            }
        ]
    },
    // --- 疾きこと風の如く ---
    {
        id: 's_hayakikoto', name: '疾きこと風の如く', cost: 4, type: 'SPELL',
        description: '「刹那」を2体場に出す。1枚ドローする。',
        flavorText: '速さを突き詰め続けた者の領域',
        imageUrl: '/cards/hayakikoto.webp',
        relatedCards: ['c_setsuna'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'c_setsuna' },
                    { type: 'SUMMON_CARD', targetCardId: 'c_setsuna' },
                    { type: 'DRAW', value: 1 }
                ]
            }
        ]
    },
    // --- 継承される力 ---
    {
        id: 's_keishou', name: '継承される力', cost: 9, type: 'SPELL',
        description: '相手の最も攻撃力の高いフォロワーを1体破壊する。破壊したフォロワーを自分の手札に加え、そのコストを-9する。',
        flavorText: 'かつての輝きは受け継がれ\n　静かに燃え上がる',
        imageUrl: '/cards/keisyopower.webp',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DESTROY_AND_GENERATE', targetType: 'HIGHEST_ATTACK_ENEMY_FOLLOWER', value: -9 }
                ]
            }
        ]
    },
    // --- ナイト・パレード ---
    {
        id: 's_night_parade', name: 'ナイト・パレード', cost: 10, type: 'SPELL',
        description: 'ネクロマンス 4：「刹那」を1体場に出す。これを場が上限になるまで繰り返す。\n自分のフォロワーすべては+1/+0する。',
        flavorText: '夜の宴は続く。',
        imageUrl: '/cards/nightparade.webp',
        relatedCards: ['c_setsuna'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'SUMMON_CARD_FILL_BOARD', targetCardId: 'c_setsuna', necromance: 4 },
                    { type: 'BUFF_STATS', value: 1, value2: 0, targetType: 'ALL_FOLLOWERS' }
                ]
            }
        ]
    },
    // ===== つぶまるデッキ 新カード =====
    // --- トークン: ハムチャン ---
    {
        id: 'TOKEN_HAMUCHAN', name: 'ハムチャン', cost: 1, type: 'FOLLOWER',
        attack: 1, health: 1,
        description: '[突進]',
        tags: ['Token'],
        passiveAbilities: ['RUSH'],
        imageUrl: '/cards/hamuchan.webp',
        evolvedImageUrl: '/cards/hamuchan_2.webp',
        attackEffectType: 'SLASH'
    },
    // --- つぶまる(真の姿) ---
    {
        id: 'c_tsubumaru_truth', name: 'つぶまる(真の姿)', cost: 3, type: 'FOLLOWER',
        attack: 0, health: 2,
        description: '[疾走]\nファンファーレ：コンボ X：自分を+X/+0する。',
        passiveAbilities: ['STORM'],
        imageUrl: '/cards/tsubumaru_truth.webp',
        evolvedImageUrl: '/cards/tsubumaru_truth_2.webp',
        attackEffectType: 'SLASH',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'COMBO_BUFF_SELF', value: 1, value2: 0 } // コンボ数分ATKバフ
            ]
        }]
    },
    // --- 犬 ---
    {
        id: 'c_dog', name: '犬', cost: 2, type: 'FOLLOWER',
        attack: 2, health: 2,
        description: '手札で働く：自分のフォロワーが超進化した時、このカードのコストを-1する。\nファンファーレ：自分の他のフォロワー1体を選び、手札に戻す。\n超進化時：自分のPPを3回復。',
        handEffect: { trigger: 'ON_SUPER_EVOLVE', effect: 'COST_REDUCTION', value: 1 },
        imageUrl: '/cards/dog.webp',
        evolvedImageUrl: '/cards/dog_2.webp',
        attackEffectType: 'SLASH',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'RETURN_TO_HAND_SELF', targetType: 'SELECT_OTHER_ALLY_FOLLOWER' }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'PP_RESTORE', value: 3 }
                ]
            }
        ]
    },
    // --- エレガントエレファント ---
    {
        id: 'c_elephant', name: 'エレガントエレファント', cost: 4, type: 'FOLLOWER',
        attack: 1, health: 2,
        description: '[守護]\nファンファーレ：相手のランダムなフォロワー1体を破壊する。',
        passiveAbilities: ['WARD'],
        imageUrl: '/cards/elephant.webp',
        evolvedImageUrl: '/cards/elephant_2.webp',
        attackEffectType: 'IMPACT',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'RANDOM_DESTROY', value: 1, targetType: 'OPPONENT' }
            ]
        }]
    },
    // --- イキリン ---
    {
        id: 'c_ikirin', name: 'イキリン', cost: 3, type: 'FOLLOWER',
        attack: 2, health: 2,
        description: 'ファンファーレ：相手のランダムなフォロワー1体に2ダメージ。\nターン終了時、「ハムチャン」を1枚手札に加える。',
        imageUrl: '/cards/ikirin.webp',
        evolvedImageUrl: '/cards/ikirin_2.webp',
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'RANDOM_DAMAGE', value: 2, value2: 1, targetType: 'OPPONENT' }
                ]
            },
            {
                trigger: 'END_OF_TURN',
                effects: [
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' }
                ]
            }
        ]
    },
    // --- パンダ ---
    {
        id: 'c_panda', name: 'パンダ', cost: 1, type: 'FOLLOWER',
        attack: 1, health: 1,
        description: 'ファンファーレ：「ハムチャン」1体を手札に加える。コンボ 3:ランダムな相手のフォロワー1体に3ダメージ。',
        imageUrl: '/cards/panda.webp',
        evolvedImageUrl: '/cards/panda_2.webp',
        attackEffectType: 'IMPACT',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' },
                { type: 'RANDOM_DAMAGE', value: 3, value2: 1, targetType: 'OPPONENT', conditions: { combo: 3 } }
            ]
        }]
    },
    // --- イラックマ ---
    {
        id: 'c_irakuma', name: 'イラックマ', cost: 6, type: 'FOLLOWER',
        attack: 4, health: 5,
        description: '[突進]\n手札で働く：相手のフォロワーが破壊された時、このカードのコストを-1する。',
        passiveAbilities: ['RUSH'],
        imageUrl: '/cards/irakuma.webp',
        attackEffectType: 'IMPACT',
        handEffect: {
            trigger: 'ON_ENEMY_FOLLOWER_DESTROY',
            effect: 'COST_REDUCTION',
            value: 1
        }
    },
    // --- ツライオン ---
    {
        id: 'c_tsulion', name: 'ツライオン', cost: 5, type: 'FOLLOWER',
        attack: 3, health: 3,
        description: '[突進]\nファンファーレ：山札から2枚ドローする。\n進化時：相手のランダムなフォロワー1体に1ダメージ。これを現在の自分の手札の枚数分行う。',
        passiveAbilities: ['RUSH'],
        imageUrl: '/cards/tsulion.webp',
        evolvedImageUrl: '/cards/tsulion_2.webp',
        attackEffectType: 'SLASH',
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'DRAW', value: 2 }
                ]
            },
            {
                trigger: 'EVOLVE',
                effects: [
                    { type: 'RANDOM_DAMAGE_BY_HAND', value: 1, targetType: 'OPPONENT' }
                ]
            }
        ]
    },
    // --- ゴリラ・ゴリラ・ゴリラ ---
    {
        id: 'c_gorilla', name: 'ゴリラ・ゴリラ・ゴリラ', cost: 8, type: 'FOLLOWER',
        attack: 4, health: 4,
        description: '手札で働く：自分のフォロワーが場から離れた時、このカードのコストを-1する。\nファンファーレ：相手のフォロワー1体に4ダメージ。コンボ 3：さらに、相手のランダムなフォロワー1体に3ダメージ。',
        imageUrl: '/cards/gorilla.webp',
        evolvedImageUrl: '/cards/gorilla_2.webp',
        attackEffectType: 'IMPACT',
        handEffect: {
            trigger: 'ON_ALLY_LEAVE_BOARD',
            effect: 'COST_REDUCTION',
            value: 1
        },
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'DAMAGE', value: 4, targetType: 'SELECT_FOLLOWER' },
                { type: 'RANDOM_DAMAGE', value: 3, value2: 1, targetType: 'OPPONENT', conditions: { combo: 3 } }
            ]
        }]
    },
    // --- アニマル・パラダイス ---
    {
        id: 's_animal_paradise', name: 'アニマル・パラダイス', cost: 10, type: 'SPELL',
        description: '自分の手札が最大枚数になるまでドローする。自分の手札のすべてのカードのコストを-1する。ただし、この効果でコストは0にはならない。自分のPPを7回復。',
        imageUrl: '/cards/animal_paradise.webp',
        attackEffectType: 'SLASH',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'DRAW_UNTIL' }, // value なし = 手札の最大枚数まで
                { type: 'REDUCE_ALL_HAND_COST', value: 1, minCost: 1 },
                { type: 'PP_RESTORE', value: 7 }
            ]
        }]
    },
    // --- 早退します ---
    {
        id: 's_leaving_early', name: '早退します', cost: 1, type: 'SPELL',
        description: '自分のフォロワー1体を選び、手札に戻す。相手のランダムなフォロワー1体に3ダメージ。',
        imageUrl: '/cards/leaving_early.webp',
        attackEffectType: 'SLASH',
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'RETURN_TO_HAND_SELF', targetType: 'SELECT_ALLY_FOLLOWER' },
                { type: 'RANDOM_DAMAGE', value: 3, value2: 1, targetType: 'OPPONENT' }
            ]
        }]
    },
    // --- 集まれハムチャン ---
    {
        id: 's_hamuchan_gather', name: '集まれハムチャン', cost: 1, type: 'SPELL',
        description: '「ハムチャン」2体を手札に加える。',
        imageUrl: '/cards/hamuchan_gather.webp',
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [{
            trigger: 'FANFARE',
            effects: [
                { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' },
                { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' }
            ]
        }]
    },
    // --- つぶまる（人の姿） ---
    {
        id: 'c_tsubumaru_human', name: 'つぶまる（人の姿）', cost: 6, type: 'FOLLOWER',
        attack: 4, health: 4,
        description: '[守護][オーラ]\nファンファーレ：「ハムチャン」2枚を手札に加え、そのコストを0にする。相手のランダムなフォロワー2体を「ハムチャン」に変化させる。お互いの最大PPが10以上で、このゲーム中に自分の場に出た「ハムチャン」の合計が10体以上なら、超進化する。\n超進化時：自分のリーダーは、「自分のハムチャンが場に出た時、それは疾走を得る」を持つ。「ハムチャン」を2体場に出す。',
        passiveAbilities: ['WARD', 'AURA'],
        imageUrl: '/cards/tsubumaru_human.webp',
        evolvedImageUrl: '/cards/tsubumaru_human_2.webp',
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            {
                trigger: 'FANFARE',
                effects: [
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN', generatedCost: 0 },
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN', generatedCost: 0 },
                    { type: 'TRANSFORM', value: 2, targetCardId: 'TOKEN_HAMUCHAN', targetType: 'OPPONENT' },
                    { type: 'SELF_EVOLVE', superEvolve: true, conditions: { bothMaxPpAtLeast: 10, hamuchanSummoned: 10 } }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE',
                effects: [
                    { type: 'GRANT_LEADER_EFFECT', conditions: { effectId: 'hamuchan_storm' } },
                    { type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN' },
                    { type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN' }
                ]
            }
        ]
    },
    // ===== 幻影の陣（GENEI）のカード（cardsGenei.ts） =====
    ...GENEI_CARDS,
    ...APPROVED_CARDS
];

// 定義の ID（defId）と所属パックを入れる。デッキ・生成・召喚のカードは定義を写して作るので、defId はどこでも残る
for (const card of MOCK_CARDS) {
    card.defId = card.id;
    card.pack ??= 'BASE';
}

// --- Deterministic RNG (Simple LCG) ---
export function createRNG(seed: number) {
    let currentSeed = seed;
    return () => {
        currentSeed = (currentSeed * 1664525 + 1013904223) % 4294967296;
        return currentSeed / 4294967296;
    };
}

// Fisher-Yates Shuffle with custom RNG
function shuffle<T>(array: T[], rng: () => number): T[] {
    let currentIndex = array.length, randomIndex;
    while (currentIndex != 0) {
        randomIndex = Math.floor(rng() * currentIndex);
        currentIndex--;
        [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
    }
    return array;
}

// --- State Checksum for Integrity ---
export function calculateStateHash(state: GameState): string {
    const p1 = state.players.p1;
    const p2 = state.players.p2;
    const components = [
        state.turnCount,
        state.activePlayerId,
        p1.hp, p1.maxHp, p1.pp, p1.maxPp, p1.sep, p1.evolutionsUsed,
        p2.hp, p2.maxHp, p2.pp, p2.maxPp, p2.sep, p2.evolutionsUsed,
        p1.board.map(c => c ? `${c.id}_${c.instanceId}_${c.currentHealth}_${c.hasBarrier ? 'B' : ''}` : 'null').join(','),
        p2.board.map(c => c ? `${c.id}_${c.instanceId}_${c.currentHealth}_${c.hasBarrier ? 'B' : ''}` : 'null').join(','),
        p1.hand.length,
        p2.hand.length,
        state.pendingEffects?.length || 0,
        state.rngSeed
    ];
    return components.join('|');
}

// --- 構築済みデッキ定義 ---
export const SENKA_DECK_TEMPLATE: { cardId: string, count: number }[] = [
    { cardId: 'c_senka_knuckler', count: 3 },  // 盞華
    { cardId: 'c_yuki', count: 3 },             // ユキ
    { cardId: 'c_white_tsubaki', count: 3 },    // 白ツバキ
    { cardId: 'c_shieko', count: 3 },           // しゑこ
    { cardId: 's_samurai_tea', count: 3 },      // 侍茶
    { cardId: 'c_bucchi', count: 2 },           // ぶっちー
    { cardId: 'c_valkyrie', count: 1 },         // ヴァルキリー
    { cardId: 'c_potechi', count: 3 },          // ぽてち
    { cardId: 's_tenfubu_yabe_hutari', count: 3 }, // てんふぶのヤベー2人
    { cardId: 's_crazy_knucklers', count: 2 },  // クレイジー・ナックラーズ
    { cardId: 'c_sia', count: 2 },              // しあ
    { cardId: 'c_mono', count: 3 },             // Mono
    { cardId: 'c_ruiyu', count: 1 },            // ルイ・ユー
    { cardId: 'c_kasuga', count: 1 },           // かすが
    { cardId: 'c_y', count: 2 },                // Y
    { cardId: 'c_sara', count: 1 },             // sara
    { cardId: 's_knuckle_four', count: 1 },     // ナックル・フォー
    { cardId: 'c_blue_tsubaki', count: 3 },     // 青ツバキ
];

export const AJA_DECK_TEMPLATE: { cardId: string, count: number }[] = [
    { cardId: 'c_azya', count: 3 },             // あじゃ
    { cardId: 'c_ruiyu', count: 2 },            // ルイ・ユー
    { cardId: 'c_y', count: 2 },                // Y
    { cardId: 'c_sara', count: 1 },             // sara（2 枚まで）
    { cardId: 'c_urara', count: 3 },            // ウララ
    { cardId: 'c_yunagi', count: 3 },           // ゆうなぎ
    { cardId: 'c_tsubumaru', count: 3 },        // つぶまる
    { cardId: 'c_nayuta', count: 3 },           // なゆた
    { cardId: 'c_yuri', count: 3 },             // ユウリ（sara を制限にした分 2→3）
    { cardId: 'c_alice', count: 3 },            // ありす
    { cardId: 'c_kasuga', count: 1 },           // かすが
    { cardId: 'c_barura', count: 3 },           // バルラ
    { cardId: 'c_valkyrie', count: 3 },         // ヴァルキリー
    { cardId: 's_3cats', count: 2 },            // 茶トラ
    { cardId: 's_final_cannon', count: 1 },     // 天下布舞・ファイナルキャノン
    { cardId: 'c_amandava', count: 2 },         // amandava
    { cardId: 'c_mono', count: 2 },             // Mono
];

export const YORUKA_DECK_TEMPLATE: { cardId: string, count: number }[] = [
    { cardId: 'c_yoruka', count: 3 },           // yoRuka
    { cardId: 'c_y', count: 3 },                // Y（yoRuka のデッキだけ 3 枚まで）
    { cardId: 'c_haruka', count: 3 },           // 遙
    { cardId: 'c_yuka', count: 3 },             // 悠霞
    { cardId: 'c_setsuna', count: 3 },          // 刹那
    { cardId: 's_hayakikoto', count: 3 },       // 疾きこと風の如く
    { cardId: 's_night_parade', count: 1 },     // ナイト・パレード
    { cardId: 'c_kasuga', count: 1 },           // かすが
    { cardId: 'c_blue_tsubaki', count: 3 },     // 青ツバキ
    { cardId: 'c_tsubumaru', count: 3 },        // つぶまる
    { cardId: 'c_nayuta', count: 3 },           // なゆた
    { cardId: 'c_mono', count: 2 },             // Mono
    { cardId: 'c_ruiyu', count: 1 },            // ルイ・ユー
    { cardId: 'c_sara', count: 1 },             // sara
    { cardId: 's_3cats', count: 3 },            // 茶トラ
    { cardId: 'c_bucchi', count: 2 },           // ぶっちー
    { cardId: 'c_alice', count: 2 },            // ありす
];

export const TSUBUMARU_DECK_TEMPLATE: { cardId: string, count: number }[] = [
    { cardId: 'c_tsubumaru', count: 3 },           // つぶまる
    { cardId: 'c_ruiyu', count: 2 },               // ルイ・ユー
    { cardId: 's_3cats', count: 3 },               // 茶トラ
    { cardId: 'c_tsubumaru_truth', count: 3 },     // つぶまる(真の姿)
    { cardId: 'c_y', count: 1 },                   // Y
    { cardId: 's_animal_paradise', count: 1 },     // アニマル・パラダイス
    { cardId: 's_leaving_early', count: 3 },       // 早退します
    { cardId: 's_hamuchan_gather', count: 3 },     // 集まれハムチャン
    { cardId: 'c_gorilla', count: 3 },             // ゴリラ・ゴリラ・ゴリラ
    { cardId: 'c_tsulion', count: 3 },             // ツライオン
    { cardId: 'c_dog', count: 3 },                 // 犬
    { cardId: 'c_elephant', count: 2 },            // エレガントエレファント
    { cardId: 'c_ikirin', count: 3 },              // イキリン
    { cardId: 'c_panda', count: 3 },               // パンダ
    { cardId: 'c_kasuga', count: 1 },              // かすが
    { cardId: 'c_tsubumaru_human', count: 3 },     // つぶまる（人の姿）
];

// 幻影の陣: シートの 30 枚（双疾風 3・まささん 3・ユウリ-NT 3・ユウリ 3・幻影の陣 1・かすが 1・Y 2・つぶまる 3・ゆうなぎ 3・死んだらごめん。2・迅雷 3・ツカサ 3）
// ＋自分のリーダーを削る分を補うニュートラル 10 枚（回復と除去のルイ・ユー、軽い除去の Mono・ありす、軽いドローの青ツバキ）
export const GENEI_DECK_TEMPLATE: { cardId: string, count: number }[] = [
    { cardId: 'c_soushippu', count: 3 },           // 双疾風
    { cardId: 'c_masasan', count: 3 },             // まささん
    { cardId: 'c_yuri_nt', count: 3 },             // ユウリ-NT
    { cardId: 'c_yuri', count: 3 },                // ユウリ（あじゃ・幻影の陣の両方）
    { cardId: 's_genei_jin', count: 1 },           // 幻影の陣
    { cardId: 'c_kasuga', count: 1 },              // かすが
    { cardId: 'c_y', count: 2 },                   // Y
    { cardId: 'c_tsubumaru', count: 3 },           // つぶまる
    { cardId: 'c_yunagi', count: 3 },              // ゆうなぎ（あじゃ・幻影の陣の両方）
    { cardId: 's_shindara', count: 2 },            // 死んだらごめん。
    { cardId: 'c_jinrai', count: 3 },              // 迅雷
    { cardId: 'c_tsukasa', count: 3 },             // ツカサ
    { cardId: 'c_ruiyu', count: 2 },               // ルイ・ユー（2 枚まで）
    { cardId: 'c_mono', count: 3 },                // Mono
    { cardId: 'c_blue_tsubaki', count: 3 },        // 青ツバキ
    { cardId: 'c_alice', count: 2 },               // ありす
];

// Helper to get card definition by ID or Name
export function getCardDefinition(cardIdOrName: string): Card | undefined {
    // First try to find by ID
    const byId = MOCK_CARDS.find(c => c.id === cardIdOrName);
    if (byId) return byId;
    // Then try to find by name
    return MOCK_CARDS.find(c => c.name === cardIdOrName);
}

// Get all card names for log highlighting (sorted by length descending for greedy matching)
export function getAllCardNames(): string[] {
    return MOCK_CARDS.map(c => c.name).sort((a, b) => b.length - a.length);
}

// このターンにまだ攻撃回数が残っているか（通常 1 回・[ダブル] 2 回）。
// 突進/疾走の付与や進化は召喚酔いを解くだけで、使った攻撃回数（attacksMade）は戻さない。
// canAttack を true にする時は必ずこれを通す（攻撃済みのフォロワーが同じターンにもう一度殴れないように）。
export function hasAttacksLeft(card: BoardCard): boolean {
    return (card.attacksMade || 0) < (card.passiveAbilities?.includes('DOUBLE_ATTACK') ? 2 : 1);
}

// ===== カードの見分け方（Ver 2.0・設計書 7.3） =====
// 特定のカード・能力の出どころ → defId、人物に効く効果 → character、場の同じ 1 体 → instanceId。
// デッキのカードは id が p1_c0 のように上書きされるので、id や名前でカードの種類を見分けない。
export const defIdOf = (card: Card | null | undefined): string | undefined => card ? (card.defId ?? card.id) : undefined;

/** 山札が無くてドローできない: そのプレイヤーの負け（Shadowverse と同じ。ターン開始のドローも効果のドローも） */
function loseByDeckOut(state: GameState, loserId: string): void {
    if (state.winnerId) return;
    state.winnerId = loserId === 'p1' ? 'p2' : 'p1';
    state.winReason = 'DECK_OUT';
    state.phase = 'GAME_OVER';
    state.logs.push(`${state.players[loserId].name} は山札が無くてドローできなかった（山札切れ）`);
}

/**
 * 場のフォロワーを手札に戻す時のカードを作る。元の定義から組み直すので、進化・強化・場で付いたタグや能力（ナックラー化で得た疾走など）は全部消える。
 * id（デッキの p1_cN）と instanceId は引き継ぐ。定義が見つからない（生成専用等）時は場だけの状態を外して戻す。
 */
export function toReturnedHandCard(card: BoardCard): Card {
    const originalDef = getCardDefinition(defIdOf(card)!) || getCardDefinition(card.name);
    if (originalDef) {
        return { ...originalDef, id: card.id, instanceId: card.instanceId };
    }
    const { currentHealth, maxHealth, canAttack, attacksMade, hasEvolved, baseAttack, baseHealth, turnPlayed, hasBarrier, ...baseCard } = card;
    return { ...baseCard } as Card;
}
// 人物指定の効果の対象になる人物名。スペルは絵に人物がいても人物指定の対象にしない（character を付けない）
export const characterOf = (card: Card): string => card.character ?? card.name;

// 元の盞華（常在効果: 手札のナックラー -2・ナックラーに疾走）。二つ名版の盞華には無い
const SENKA_AURA_ID = 'c_senka_knuckler';
const hasSenkaAura = (player: Player): boolean => player.board.some(c => defIdOf(c) === SENKA_AURA_ID);

// 効果の対象の絞り込み（tag・characterIn・passive）
// ===== 対象を選ぶ効果（1 体・複数） =====
export const ENEMY_LEADER_TARGET_ID = 'OPPONENT_LEADER';
export const SELECT_TARGET_TYPES: readonly string[] = ['SELECT_FOLLOWER', 'SELECT_ENEMY_OR_LEADER', 'SELECT_ALLY_FOLLOWER', 'SELECT_OTHER_ALLY_FOLLOWER'];

/** 対象を選ぶ効果で選べるフォロワーの instanceId（場の並び順）。相手のフォロワーは隠密・オーラを除く。SELECT_ENEMY_OR_LEADER では末尾に相手リーダー ID を含める */
export function selectCandidates(state: GameState, playerId: string, effect: AbilityEffect, sourceInstanceId?: string): string[] {
    const targetType = effect.targetType;
    if (!targetType || !SELECT_TARGET_TYPES.includes(targetType)) return [];
    const enemy = targetType === 'SELECT_FOLLOWER' || targetType === 'SELECT_ENEMY_OR_LEADER';
    const board = state.players[enemy ? (playerId === 'p1' ? 'p2' : 'p1') : playerId]?.board ?? [];
    const candidates = board
        .filter((card): card is BoardCard => !!card)
        .filter(card => !enemy || effect.ignoreHidden || (!card.passiveAbilities?.includes('STEALTH') && !card.passiveAbilities?.includes('AURA')))
        .filter(card => targetType !== 'SELECT_OTHER_ALLY_FOLLOWER' || card.instanceId !== sourceInstanceId)
        .map(card => card.instanceId!);
    if (targetType === 'SELECT_ENEMY_OR_LEADER') candidates.push(ENEMY_LEADER_TARGET_ID);
    return candidates;
}

/** 選ぶ数の範囲。選べる数が足りなければ min・max も選べる数まで下げる。select の無い効果は 1 体（min 1・max 1） */
export function selectRange(effect: AbilityEffect, candidateCount: number): { min: number; max: number } {
    const min = effect.select?.min ?? 1;
    const max = effect.select?.max ?? 1;
    return { min: Math.min(min, candidateCount), max: Math.min(max, candidateCount) };
}

/** その時に並ぶ、対象を選ぶ効果（出す: ファンファーレ。進化: 進化時。超進化: 進化時＋超進化時。古い書き方も含む） */
export function selectEffectsOf(card: Card, kind: 'PLAY' | 'EVOLVE' | 'SUPER_EVOLVE', choice?: number): AbilityEffect[] {
    const triggers = kind === 'PLAY' ? ['FANFARE'] : kind === 'EVOLVE' ? ['EVOLVE'] : ['EVOLVE', 'SUPER_EVOLVE'];
    const effects: AbilityEffect[] = [];
    if (kind === 'PLAY' && choice && card.playChoices?.[choice - 1]) {
        effects.push(...card.playChoices[choice - 1].effects);
    }
    effects.push(...(card.triggers ?? []).filter(t => triggers.includes(t.trigger)).flatMap(t => t.effects));
    const legacy = card.triggerAbilities?.[kind === 'PLAY' ? 'FANFARE' : 'EVOLVE'];
    if (legacy) effects.push(legacy);
    return effects.filter(e => e.targetType && SELECT_TARGET_TYPES.includes(e.targetType));
}

/** targetSlot が指定された効果をスロット番号順に並べる（同じスロットは先頭を採用） */
export function slottedSelectEffectsOf(effects: AbilityEffect[]): AbilityEffect[] {
    const seen = new Set<number>();
    return effects
        .filter(e => e.targetSlot !== undefined && e.targetType && SELECT_TARGET_TYPES.includes(e.targetType))
        .sort((a, b) => (a.targetSlot ?? 0) - (b.targetSlot ?? 0))
        .filter(e => {
            const slot = e.targetSlot!;
            if (seen.has(slot)) return false;
            seen.add(slot);
            return true;
        });
}

/** 選んだ対象（順番つき）が正しいか: 配列・重複なし・全部選べる対象・数が範囲内・requireTarget 時は候補必須 */
export function isValidSelection(state: GameState, playerId: string, effect: AbilityEffect, targetIds: unknown, sourceInstanceId?: string): boolean {
    if (!Array.isArray(targetIds) || !targetIds.every(id => typeof id === 'string')) return false;
    const candidates = selectCandidates(state, playerId, effect, sourceInstanceId);
    if (effect.requireTarget && candidates.length === 0) return false;
    const { min, max } = selectRange(effect, candidates.length);
    if (targetIds.length < min || targetIds.length > max) return false;
    if (new Set(targetIds).size !== targetIds.length) return false;
    return targetIds.every(id => candidates.includes(id));
}

/** PLAY_CARD 時の対象配列を検証する（targetSlot 方式・従来単体/複数選択の両方に対応） */
export function isValidPlayTargets(state: GameState, playerId: string, card: Card, chosen: unknown, choice?: number): boolean {
    const player = state.players[playerId];
    if (!player) return false;
    const nextCombo = (player.comboCount || 0) + 1;
    const effects = selectEffectsOf(card, 'PLAY', choice).filter(e => queueConditionsMet(e, state, player, card.instanceId, nextCombo));
    const slotted = slottedSelectEffectsOf(effects);
    if (slotted.length > 0) {
        if (!Array.isArray(chosen) || !chosen.every(id => typeof id === 'string')) return false;
        const maxSlot = Math.max(...slotted.map(e => e.targetSlot!));
        if (chosen.length !== maxSlot + 1) return false;
        if (new Set(chosen).size !== chosen.length) return false;
        for (const e of slotted) {
            if (!isValidSelection(state, playerId, e, [chosen[e.targetSlot!]], card.instanceId)) return false;
        }
        return true;
    }
    for (const e of effects) {
        if (!isValidSelection(state, playerId, e, chosen, card.instanceId)) return false;
    }
    return true;
}

/** 手札のカードを今の盤面でプレイ開始できるか（ターン・決着・PP・盤面空き・requireTarget 候補数） */
export function canPlayCard(state: GameState, playerId: string, card: Card): boolean {
    const player = state.players[playerId];
    if (!player || state.winnerId || state.phase === 'GAME_OVER') return false;
    if (state.activePlayerId !== playerId) return false;
    if (player.pp < card.cost) return false;
    if (card.type === 'FOLLOWER' && player.board.filter(c => c !== null).length >= MAX_BOARD_SIZE) return false;
    const nextCombo = (player.comboCount || 0) + 1;
    return selectEffectsOf(card, 'PLAY')
        .filter(e => queueConditionsMet(e, state, player, card.instanceId, nextCombo))
        .every(e => !e.requireTarget || selectCandidates(state, playerId, e, card.instanceId).length > 0);
}

/** 手札のカードを今出したら、条件つきの追加の効果（ネクロマンス・コンボ・連携・残夢・両者の最大PP）が発動するか。手札の光り方に使う。
 * 見るのは出した時の効果だけ（ラストワード・進化時のネクロマンスは、出しても発動しないので含めない） */
export function hasActivePlayBonus(state: GameState, playerId: string, card: Card): boolean {
    const player = state.players[playerId];
    if (!player) return false;
    const nextCombo = (player.comboCount || 0) + 1;
    const allies = player.board.filter(Boolean).length;
    const effects = [
        ...(card.playChoices ?? []).flatMap(c => c.effects),
        ...(card.triggers ?? []).filter(t => t.trigger === 'FANFARE').flatMap(t => t.effects),
    ];
    const conditional = effects.some(e => {
        // コンボ X（使った枚数だけ強くなる）: 1 枚目は X が 1 なので、2 枚目から
        if (e.type === 'COMBO_BUFF_SELF') return nextCombo >= 2;
        // 使ったスペル自身も墓地に入ってからネクロマンスを数える。場がいっぱいなら出せないので発動しない
        if (e.necromance) {
            const needsRoom = e.type.startsWith('SUMMON_') && allies >= MAX_BOARD_SIZE;
            return !needsRoom && player.graveyard.length + (card.type === 'SPELL' ? 1 : 0) >= e.necromance;
        }
        if (e.graveyardOverride) return player.graveyard.length >= e.graveyardOverride.min;
        const cond = e.conditions;
        if (cond?.minGraveyard !== undefined) return player.graveyard.length >= cond.minGraveyard;
        return !!cond && (cond.combo !== undefined || cond.allyCount !== undefined || cond.bothMaxPpAtLeast !== undefined)
            && queueConditionsMet(e, state, player, card.instanceId, nextCombo);
    });
    if (conditional || !card.rally) return conditional;
    // 連携でステータスが上がるフォロワー: ファンファーレで自分が出す味方も数える（場の空きまで）
    const summoned = effects.filter(e => e.type.startsWith('SUMMON_CARD')).reduce((n, e) => n + (e.value ?? 1), 0);
    return card.rally.some(tier => tier.allies <= Math.min(allies + summoned, MAX_BOARD_SIZE - 1));
}

/** 手札のカードから、今出しても条件（コンボ・連携など）を満たさない「対象を選ぶ効果」を外して返す。画面で対象を選ばせる前に使う。
 * 例: ドヤギのコンボ 3 の 5 ダメージは、コンボが足りない時は選ばせずにそのまま出す */
export function withActivePlayTargets<T extends Card>(state: GameState, playerId: string, card: T): T {
    const player = state.players[playerId];
    if (!player || !card.triggers) return card;
    const nextCombo = (player.comboCount || 0) + 1;
    const active = (e: AbilityEffect) => !e.targetType || !SELECT_TARGET_TYPES.includes(e.targetType)
        || queueConditionsMet(e, state, player, card.instanceId, nextCombo);
    return { ...card, triggers: card.triggers.map(t => t.trigger === 'FANFARE' ? { ...t, effects: t.effects.filter(active) } : t) };
}

// ===== 進化の中身（EP・SEP で進化する時と、カードの効果で進化する SELF_EVOLVE で同じ物を使う） =====
/** 進化・超進化したステータスと能力にする */
function applyEvolvedStats(follower: BoardCard, superEvolve: boolean): void {
    const gain = superEvolve ? 3 : 2;
    follower.hasEvolved = true;
    if (superEvolve && follower.immuneOnSuperEvolve) follower.immuneToEffects = true;
    follower.currentAttack += gain;
    follower.currentHealth += gain;
    follower.maxHealth += gain;
    follower.canAttack = hasAttacksLeft(follower); // 突進と同じく召喚酔いを解く。攻撃済みなら戻さない
    // 元の配列は定義と共有している事があるので、新しい配列にする
    const passives = [...(follower.passiveAbilities || [])];
    if (superEvolve && !passives.includes('IMMUNE_TO_DAMAGE_MY_TURN')) passives.push('IMMUNE_TO_DAMAGE_MY_TURN');
    if (!passives.includes('STORM') && !passives.includes('RUSH')) passives.push('RUSH'); // 疾走があれば突進は要らない
    follower.passiveAbilities = passives;
}

/** 進化時（超進化なら超進化時も）の効果。選ぶ効果（superEvolveChoices）は含まない */
function evolveTriggerEffects(follower: BoardCard, superEvolve: boolean): AbilityEffect[] {
    const of = (trigger: string) => (follower.triggers ?? []).filter(t => t.trigger === trigger).flatMap(t => t.effects);
    return [...of('EVOLVE'), ...(follower.triggerAbilities?.EVOLVE ? [follower.triggerAbilities.EVOLVE] : []), ...(superEvolve ? of('SUPER_EVOLVE') : [])];
}

/** 進化の効果を、条件とランダムな対象を決めて並べる */
function evolvePendingEffects(state: GameState, player: Player, playerId: string, follower: BoardCard, effects: AbilityEffect[], chosenIds: string[], rng: () => number): GameState['pendingEffects'] {
    const queue: GameState['pendingEffects'] = [];
    effects.forEach(queued => {
        const e: AbilityEffect = queued.valueFromAttack ? { ...queued, value: follower.currentAttack } : queued;
        // Check Conditions（出した時と同じ条件。残夢は解決の直前）
        if (!queueConditionsMet(e, state, player, follower.instanceId)) return;
        // Resolution of targets for visualization (EVOLVE)
        // CRITICAL: Pre-calculate targets at queue time for consistent effect application
        let resolvedTargetIds: string[] | undefined = undefined;
        let precalcRandom = false;
        const opponentPid = playerId === 'p1' ? 'p2' : 'p1';
        const selfPid = playerId;

        if (e.type === 'RANDOM_DESTROY' || e.type === 'RANDOM_SET_HP' || e.type === 'RANDOM_DAMAGE') {
            // Pre-calculate random targets for visualization
            // RANDOM_DAMAGE needs pre-calculation for correct effect display in online play
            const targetPid = e.targetType === 'SELF' ? selfPid : opponentPid;
            const targetBoard = state.players[targetPid].board;
            const count = e.type === 'RANDOM_DAMAGE' ? (e.value2 || 1) : (e.value || 1);

            const validIndices = targetBoard.map((c, i) => c ? i : -1).filter(i => i !== -1);
            if (isMultiTargetShuffleRandom(e.type, targetBoard, validIndices, count)) precalcRandom = true;
            for (let i = validIndices.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [validIndices[i], validIndices[j]] = [validIndices[j], validIndices[i]];
            }
            const selectedIndices = validIndices.slice(0, count);
            resolvedTargetIds = selectedIndices.map(i => targetBoard[i]!.instanceId);
            console.log(`[Engine EVOLVE] ${e.type}: Pre-calculated ${resolvedTargetIds.length} targets:`, resolvedTargetIds);
        }
        // CRITICAL: Pre-calculate ALL_FOLLOWERS targets at queue time
        else if (e.targetType === 'ALL_FOLLOWERS' || e.type === 'AOE_DAMAGE') {
            const targetBoard = state.players[opponentPid].board;
            resolvedTargetIds = targetBoard
                .filter(c => c !== null)
                .map(c => c!.instanceId);
            console.log(`[Engine EVOLVE] Pre-calculated ALL_FOLLOWERS targets: ${resolvedTargetIds.length} units`);
        }
        else if (e.targetType === 'ALL_OTHER_FOLLOWERS') {
            const targetBoard = state.players[selfPid].board;
            resolvedTargetIds = targetBoard
                .filter(c => c !== null && c.instanceId !== follower.instanceId)
                .map(c => c!.instanceId);
        }

        const requiresTargetSelection = !!e.targetType && SELECT_TARGET_TYPES.includes(e.targetType);
        const pendingItem = {
            sourceCard: follower,
            effect: e,
            sourcePlayerId: playerId,
            targetId: requiresTargetSelection && !e.select ? chosenIds[0] : undefined,
            targetIds: e.select ? [...chosenIds] : resolvedTargetIds
        };
        if (engineSimulationMode && precalcRandom) {
            simRandomPendingEffects.add(pendingItem);
        }
        queue.push(pendingItem);
    });
    return queue;
}

/** 味方が進化した時に、手札で働く効果 */
function applyEvolveHandEffects(state: GameState, player: Player, superEvolve: boolean): void {
    // 手札で働く効果: ON_EVOLVE（味方フォロワーが進化/超進化した時）・ON_SUPER_EVOLVE（超進化した時だけ）、手札カードのコストを減少
    player.hand = player.hand.map((handCard: any) => {
        const handTrigger = handCard.handEffect?.trigger;
        if ((handTrigger === 'ON_EVOLVE' || (superEvolve && handTrigger === 'ON_SUPER_EVOLVE')) && handCard.handEffect.effect === 'COST_REDUCTION') {
            const newCost = Math.max(0, handCard.cost - handCard.handEffect.value);
            if (newCost !== handCard.cost) {
                state.logs.push(`${handCard.name} のコストが${handCard.handEffect.value}下がった（手札で働く）`);
                return { ...handCard, cost: newCost, baseCost: newCost };
            }
        }
        return handCard;
    });
}

/** 進化・超進化の解禁条件（ターン・進化権・残数）。UI・エンジン・検証で単一化する */
export function canPlayerEvolve(player: Player, turnCount: number, isFirstPlayer: boolean, useSep: boolean): boolean {
    if (!player.canEvolveThisTurn) return false;
    if (useSep) return player.sep > 0 && turnCount >= (isFirstPlayer ? 7 : 6);
    return player.evolutionsUsed < 2 && turnCount >= (isFirstPlayer ? 5 : 4);
}

/** 超進化時に 1 つ選ぶ効果の番号が正しいか。選ぶ効果が無い進化では番号を送らない（PeerJS は undefined を null に変える） */
export function isValidEvolveChoice(follower: Card, useSep: boolean, choice: unknown): boolean {
    const choices = useSep ? follower.superEvolveChoices : undefined;
    if (!choices) return choice == null;
    return typeof choice === 'number' && Number.isInteger(choice) && choice >= 1 && choice <= choices.length;
}

/** 盤面のフォロワーを進化／超進化できるか（ターン・進化権・対象選択の妥当性） */
export function isValidEvolveTargets(state: GameState, playerId: string, follower: BoardCard, useSep: boolean, chosen: unknown): boolean {
    const player = state.players[playerId];
    if (!player || state.winnerId || state.phase === 'GAME_OVER') return false;
    if (state.activePlayerId !== playerId || follower.hasEvolved) return false;
    if (!canPlayerEvolve(player, state.turnCount, playerId === state.firstPlayerId, useSep)) return false;
    const effects = selectEffectsOf(follower, useSep ? 'SUPER_EVOLVE' : 'EVOLVE')
        .filter(e => queueConditionsMet(e, state, player, follower.instanceId));
    for (const e of effects) {
        if (!isValidSelection(state, playerId, e, chosen, follower.instanceId)) return false;
    }
    return true;
}

/** 操作で選んだ対象（順番つき）。旧形式の targetId だけなら 1 要素の配列。形が正しいかは isValidSelection が見る。
 * PeerJS は送らなかった targetIds（undefined）を null に変えて届けるので、null も「送っていない」として扱う */
export function chosenTargetIds(payload: { targetId?: string | null; targetIds?: unknown }): unknown {
    if (payload.targetIds != null) return payload.targetIds;
    return payload.targetId ? [payload.targetId] : [];
}

/** カードを出す・進化する時の、複数選ぶ効果（最初の 1 つ）。無ければ undefined */
export function multiSelectEffectOf(card: Card, trigger: 'FANFARE' | 'EVOLVE' | 'SUPER_EVOLVE'): AbilityEffect | undefined {
    return card.triggers?.filter(t => t.trigger === trigger).flatMap(t => t.effects).find(e => e.select);
}

export function matchesCardFilter(card: Card | BoardCard, conditions?: { [key: string]: any }): boolean {
    if (!conditions) return true;
    if (conditions.tag && !card.tags?.includes(conditions.tag)) return false;
    if (conditions.characterIn && !conditions.characterIn.includes(characterOf(card))) return false;
    if (conditions.passive && !card.passiveAbilities?.includes(conditions.passive)) return false;
    return true;
}

// 出した時（効果を並べる時）に判定する条件: minTurn・bothMaxPpAtLeast・combo（コンボ N：）・maxCombo（コンボ N：かわりに の反対側）・allyCount（連携 N：）
function queueConditionsMet(effect: AbilityEffect, state: GameState, player: Player, sourceInstanceId?: string, comboCountOverride?: number): boolean {
    const cond = effect.conditions;
    if (!cond) return true;
    const combo = comboCountOverride ?? player.comboCount;
    if (cond.minTurn && state.turnCount < cond.minTurn) return false;
    if (cond.bothMaxPpAtLeast !== undefined &&
        Math.min(state.players.p1.maxPp, state.players.p2.maxPp) < cond.bothMaxPpAtLeast) return false;
    if (cond.combo && combo < cond.combo) return false;
    if (cond.maxCombo !== undefined && combo > cond.maxCombo) return false;
    if (cond.hamuchanSummoned !== undefined && (player.hamuchanSummonedCount ?? 0) < cond.hamuchanSummoned) return false;
    if (cond.allyCount !== undefined) {
        const allies = player.board.filter(c => c && c.instanceId !== sourceInstanceId).length;
        if (allies < cond.allyCount) return false;
    }
    return true;
}

// 演出専用: 実際に変わったスタッツ増減を記録（0/0 は無視、最新 32 件を保持）
function recordStatFx(state: GameState, event: Omit<StatFxEvent, 'seq'>): void {
    if (!event.atkDelta && !event.hpDelta) return;
    const seq = (state.statFxSeq ?? 0) + 1;
    state.statFxSeq = seq;
    state.statFxEvents = [...(state.statFxEvents ?? []), { ...event, seq }].slice(-32);
}

// 場に出た時の共通の処理（プレイ・どの召喚でもここを通す）: 元の盞華がいればナックラーは疾走、リーダー効果でハムチャンは疾走
// 疾走を得ても使った攻撃回数は戻さない（hasAttacksLeft）
function applyEnterBoardEffects(state: GameState, player: Player, card: BoardCard): void {
    // 追加直前の実人数が、追加後に各自から見た「本人以外の味方」の数。
    const allies = player.board.filter((c): c is BoardCard => !!c);
    for (const unit of [...allies, card]) {
        if (!unit.rally) continue;
        const reached = unit.rallyReached ?? 0;
        let atkDelta = 0;
        let hpDelta = 0;
        for (const tier of unit.rally) {
            if (tier.allies <= reached || tier.allies > allies.length) continue;
            unit.currentAttack += tier.attack;
            unit.currentHealth += tier.health;
            unit.maxHealth += tier.health;
            atkDelta += tier.attack;
            hpDelta += tier.health;
            unit.rallyReached = Math.max(unit.rallyReached ?? 0, tier.allies);
            state.logs.push(unit.name + ' の連携 ' + tier.allies + ' が発動！ +' + tier.attack + '/+' + tier.health);
        }
        recordStatFx(state, { targetPid: player.id, targetInstanceId: unit.instanceId, atkDelta, hpDelta, reason: 'RALLY' });
    }
    if (!card.passiveAbilities) card.passiveAbilities = [];
    if (card.tags?.includes('Knuckler') && !card.passiveAbilities.includes('STORM') && hasSenkaAura(player)) {
        card.passiveAbilities.push('STORM');
        card.canAttack = hasAttacksLeft(card);
        state.logs.push(`${card.name} は 盞華 の効果で疾走を得た！`);
    }
    if (defIdOf(card) === 'TOKEN_HAMUCHAN') {
        player.hamuchanSummonedCount = (player.hamuchanSummonedCount ?? 0) + 1;
        if (player.leaderEffects?.some(e => e.id === 'hamuchan_storm') && !card.passiveAbilities.includes('STORM')) {
            card.passiveAbilities.push('STORM');
            card.canAttack = hasAttacksLeft(card);
            state.logs.push(`${card.name} はリーダー効果で疾走を得た！`);
        }
        if (player.hamuchanSummonedCount >= 10 && hasLeaderEffect(player, 'hamuchan_atk_10')) {
            if (card.baseAttack === undefined) card.baseAttack = card.attack ?? card.currentAttack;
            card.currentAttack += 1;
            state.logs.push(`${card.name} はリーダー効果で+1/+0された！（累計${player.hamuchanSummonedCount}体）`);
            recordStatFx(state, { targetPid: player.id, targetInstanceId: card.instanceId, atkDelta: 1, hpDelta: 0, reason: 'SUMMON_BUFF' });
        }
    }
}

// ===== 幻影の陣の仕組み: 1度だけ耐える・ダメージの上限・リーダー効果 =====
// リーダー効果（Player.leaderEffects の id）の説明文。画面（リーダーの所の表示・観戦）もここから引く
export const LEADER_EFFECT_TEXT: Readonly<Record<string, string>> = {
    hamuchan_storm: '自分のハムチャンが場に出た時、それは疾走を得る',
    hamuchan_atk_10: '自分の場に「ハムチャン」が出た時、このゲーム中に自分の場に出た「ハムチャン」の合計が10体以上なら+1/+0する。',
    guts_once: '自分のリーダーの体力が0になるとき、1度だけ体力1で耐える。',
    damage_cap_3: '自分のリーダーがダメージを受けるとき、3以上のダメージはすべて3になる。',
    follower_face_double: '自分のフォロワーが相手のリーダーにダメージを与えるとき、そのダメージを2倍にする。',
    end_turn_self_damage: '自分のリーダーは、自分のターン終了時に1ダメージを受ける。',
};
// フォロワーの被ダメ上限（DAMAGE_CAP。ユウリ-NT の進化後）・リーダーのダメージ上限（damage_cap_3）
export const FOLLOWER_DAMAGE_CAP = 3;
export const LEADER_DAMAGE_CAP_VALUE = 3;

export const hasLeaderEffect = (player: Player | undefined, effectId: string): boolean =>
    !!player?.leaderEffects?.some(effect => effect.id === effectId);

/** フォロワーが受けるダメージの量（被ダメ上限を入れた後）。バリア・無効化は呼ぶ側で見る */
export function cappedFollowerDamage(card: BoardCard, damage: number): number {
    if (card.immuneToEffects) return 0;
    return card.passiveAbilities?.includes('DAMAGE_CAP') ? Math.min(damage, FOLLOWER_DAMAGE_CAP) : damage;
}

/**
 * フォロワーにダメージを与える（どのダメージもここを通す）。被ダメ上限を入れて体力を減らし、
 * ダメージで体力が 0 以下になったら「1度だけ体力1で耐える」（GUTS_ONCE）を使って体力 1 で残す。破壊効果・必殺はここを通らないので耐えない。
 * describe があれば、耐えたログより先にダメージのログを出す。実際のダメージ量を返す
 */
function applyFollowerDamage(card: BoardCard, damage: number, logs: string[], describe?: (dealt: number) => string): number {
    const dealt = cappedFollowerDamage(card, damage);
    card.currentHealth -= dealt;
    if (describe) logs.push(describe(dealt));
    if (dealt > 0 && card.currentHealth <= 0 && card.passiveAbilities?.includes('GUTS_ONCE')) {
        card.currentHealth = 1;
        card.passiveAbilities = card.passiveAbilities.filter(passive => passive !== 'GUTS_ONCE');
        logs.push(`${card.name} は体力1で耐えた！`);
    }
    return dealt;
}

/**
 * リーダーにダメージを与える（効果・攻撃・リーダー効果のどれもここを通す）。順番:
 * 2倍（doubler = ダメージを与えるフォロワーの持ち主。相手のリーダーへの時だけ渡す）→ シールド → 上限（LEADER_DAMAGE_CAP のフォロワーで 1・リーダー効果で 3）
 * → 体力を減らす → 自傷では倒れない（selfInflicted・リーダースキル）→ 1度だけ耐える（guts_once）→ 決着。
 * selfInflicted は自分のカード・自分に付いた効果によるダメージ（自傷）。量はリーダースキルで先に減らし、0 になったら何も起きない（シールドも減らない）。target は state.players の物か、ATTACK の写し（呼ぶ側の持っている物）
 * 返り値は実際に与えたダメージ（シールドなら 0）
 */
function dealLeaderDamage(state: GameState, target: Player, targetPid: string, damage: number, sourceName: string,
    options: { doubler?: Player; prefix?: string; who?: string; selfInflicted?: boolean } = {}): number {
    const prefix = options.prefix ?? '';
    const who = options.who ?? `${target.name} のリーダー`;
    let amount = options.selfInflicted ? selfDamageAmount(target, damage) : damage;
    if (options.selfInflicted && amount < damage) state.logs.push(`${target.name} のリーダースキルで自傷ダメージが ${amount} になった`);
    if (options.selfInflicted && amount <= 0) return 0;
    if (options.doubler && options.doubler !== target && hasLeaderEffect(options.doubler, 'follower_face_double') && amount > 0) {
        amount *= 2;
        state.logs.push(`${prefix}${sourceName} のダメージはリーダー効果で2倍になった！（${amount}）`);
    }
    if (target.leaderDamageShield) {
        target.leaderDamageShield = false;
        state.logs.push(`${prefix}${sourceName} は ${who} に ${amount} ダメージを与えようとしたが、シールドにより無効化された！`);
        return 0;
    }
    let actual = amount;
    if (target.board.some(c => c?.passiveAbilities?.includes('LEADER_DAMAGE_CAP'))) actual = Math.min(actual, 1);
    if (hasLeaderEffect(target, 'damage_cap_3')) actual = Math.min(actual, LEADER_DAMAGE_CAP_VALUE);
    target.hp -= actual;
    state.logs.push(actual < amount
        ? `${prefix}${sourceName} は ${who} に ${amount} ダメージを与えようとしたが、${actual}ダメージに軽減された`
        : `${prefix}${sourceName} は ${who} に ${actual} ダメージを与えました`);
    if (options.selfInflicted && target.hp <= 0 && survivesSelfDamage(target)) {
        target.hp = 1;
        state.logs.push(`${target.name} のリーダーはリーダースキルで倒れない！`);
    }
    if (actual > 0 && target.hp <= 0 && hasLeaderEffect(target, 'guts_once')) {
        target.hp = 1;
        target.leaderEffects = (target.leaderEffects ?? []).filter(effect => effect.id !== 'guts_once');
        state.logs.push(`${target.name} のリーダーは体力1で耐えた！`);
    }
    if (target.hp <= 0 && !state.winnerId) {
        state.winnerId = getOpponentId(targetPid);
        state.logs.push(`${target.name} のリーダーが倒れた！`);
    }
    return actual;
}

/** 自分のリーダーを回復する（効果・ドレイン）。実際に 1 以上回復した 1 回につき 1 回、場のフォロワーごとに ON_LEADER_HEAL を発動 */
function healLeader(state: GameState, player: Player, amount: number, log: string): void {
    const before = player.hp;
    player.hp = Math.min(player.maxHp, player.hp + amount);
    state.logs.push(log);
    if (player.hp <= before) return;
    const healTriggers = player.board.flatMap(c => (c?.triggers ?? [])
        .filter(t => t.trigger === 'ON_LEADER_HEAL')
        .flatMap(t => t.effects.map(eff => ({ sourceCard: c!, effect: eff, sourcePlayerId: player.id }))));
    if (healTriggers.length > 0) state.pendingEffects = [...(state.pendingEffects || []), ...healTriggers];
}

// パッシブ能力を日本語に変換
function getPassiveJapaneseName(passive: string): string {
    const passiveNames: Record<string, string> = {
        'STORM': '疾走',
        'RUSH': '突進',
        'WARD': '守護',
        'BARRIER': 'バリア',
        'AURA': 'オーラ',
        'STEALTH': '隠密',
        'BANE': '必殺',
        'DRAIN': 'ドレイン',
        'DOUBLE_ATTACK': 'ダブル',
        'IMMUNE_TO_FOLLOWER_DAMAGE': '耐性',
        'GUTS_MY_TURN': '根性',
        'GUTS_ONCE': '「体力が0になるとき、1度だけ体力1で耐える。」',
        'DAMAGE_CAP': '「受けるダメージは最大で3」',
    };
    return passiveNames[passive] || passive;
}

// ===== デッキの決まり（Ver 2.0 デッキ構築） =====
// ちょうど DECK_SIZE 枚、同じカードは MAX_COPIES 枚まで、制限カード（コスト 10 と RESTRICTED_CARDS）は 1 枚まで、LIMITED_COPIES は表の枚数まで。
// 入れられるのは cardPool.ts の表に載っている自クラス専用（複数所属なら、そのどれか）と NEUTRAL のカードだけ。
export type DeckList = { cardId: string; count: number }[];

const DECK_TEMPLATES: Record<ClassType, DeckList> = {
    SENKA: SENKA_DECK_TEMPLATE,
    AJA: AJA_DECK_TEMPLATE,
    YORUKA: YORUKA_DECK_TEMPLATE,
    TSUBUMARU: TSUBUMARU_DECK_TEMPLATE,
    GENEI: GENEI_DECK_TEMPLATE,
};

const CLASS_LABELS: Record<ClassType, string> = { SENKA: 'せんか', AJA: 'あじゃ', YORUKA: 'Y', TSUBUMARU: 'つぶまる', GENEI: '幻影の陣' };

const isDeckClass = (cls: unknown): cls is ClassType =>
    typeof cls === 'string' && Object.prototype.hasOwnProperty.call(DECK_TEMPLATES, cls);

const findCardById = (cardId: string): Card | undefined => MOCK_CARDS.find(c => c.id === cardId);

// 既定のデッキ（今の構築済みデッキ）の写し。知らないクラスは今まで通り yoRuka
export function getDefaultDeck(cls: ClassType): DeckList {
    return (isDeckClass(cls) ? DECK_TEMPLATES[cls] : YORUKA_DECK_TEMPLATE).map(entry => ({ ...entry }));
}

// デッキに入れられる枚数の上限（入れられないカードは 0）。cls を渡すと、そのクラスの例外（CLASS_COPY_LIMITS）も見る
export function getDeckLimit(cardId: string, cls?: ClassType): number {
    if (typeof cardId !== 'string' || !Object.prototype.hasOwnProperty.call(CARD_POOL, cardId)) return 0;
    const def = findCardById(cardId);
    if (!def) return 0;
    if (def.cost >= RESTRICTED_COST || RESTRICTED_CARDS.includes(cardId)) return MAX_RESTRICTED_COPIES;
    const byClass = cls && Object.prototype.hasOwnProperty.call(CLASS_COPY_LIMITS, cardId) ? CLASS_COPY_LIMITS[cardId][cls] : undefined;
    if (byClass !== undefined) return byClass;
    return Object.prototype.hasOwnProperty.call(LIMITED_COPIES, cardId) ? LIMITED_COPIES[cardId] : MAX_COPIES;
}

// デッキリストの検証（保存・通信で受け取ったリストにも使うので、形が壊れていても投げない）
export function validateDeck(cls: ClassType, list: unknown): { ok: boolean; errors: string[] } {
    if (!isDeckClass(cls)) return { ok: false, errors: ['クラスが正しくありません。'] };
    if (!Array.isArray(list) || list.length > 200) return { ok: false, errors: ['デッキの形が正しくありません。'] };
    const counts = new Map<string, number>();
    for (const entry of list) {
        const cardId = (entry as { cardId?: unknown } | null)?.cardId;
        const count = (entry as { count?: unknown } | null)?.count;
        if (typeof cardId !== 'string' || typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
            return { ok: false, errors: ['デッキの形が正しくありません。'] };
        }
        counts.set(cardId, (counts.get(cardId) ?? 0) + count);
    }
    const errors: string[] = [];
    let total = 0;
    for (const [cardId, count] of counts) {
        total += count;
        const def = findCardById(cardId);
        const label = `「${def?.name ?? cardId}」`;
        const affiliation = cardClassesOf(cardId);
        if (!def) {
            errors.push(`${label}は存在しないカードです。`);
        } else if (!affiliation) {
            errors.push(`${label}はデッキに入れられないカードです。`);
        } else if (affiliation !== 'NEUTRAL' && !affiliation.includes(cls)) {
            errors.push(`${label}は${affiliation.map(c => CLASS_LABELS[c]).join('・')}専用のカードです。`);
        } else {
            const limit = getDeckLimit(cardId, cls);
            if (count > limit) {
                errors.push(limit < MAX_COPIES
                    ? `${label}は制限カードなので${limit}枚までです（今は${count}枚）。`
                    : `${label}は${limit}枚までです（今は${count}枚）。`);
            }
        }
    }
    if (total !== DECK_SIZE) errors.push(`デッキは${DECK_SIZE}枚ちょうどにしてください（今は${total}枚）。`);
    return { ok: errors.length === 0, errors };
}

// 渡されたリストが決まりを満たせばその写し、無い・満たさなければ既定のデッキ
export function resolveDeckList(cls: ClassType, list?: unknown): DeckList {
    if (list !== undefined && validateDeck(cls, list).ok) {
        return (list as DeckList).map(({ cardId, count }) => ({ cardId, count }));
    }
    if (list !== undefined) console.warn(`[Engine] Invalid deck list for ${cls}, using the default deck`);
    return getDefaultDeck(cls);
}

// Build deck from template
function buildDeckFromTemplate(template: { cardId: string, count: number }[], playerId: string): Card[] {
    const deck: Card[] = [];
    let cardIndex = 0;

    template.forEach(entry => {
        const cardDef = getCardDefinition(entry.cardId);
        if (cardDef) {
            for (let i = 0; i < entry.count; i++) {
                deck.push({
                    ...cardDef,
                    id: `${playerId}_c${cardIndex}`,
                    instanceId: `inst_${playerId}_c${cardIndex}`
                } as Card);
                cardIndex++;
            }
        } else {
            console.warn(`Card definition not found: ${entry.cardId}`);
        }
    });

    return deck;
}

// deckList: 使うデッキ（任意）。無い・決まりを満たさない時はクラスの既定デッキ
export function createPlayer(id: string, name: string, cls: ClassType, rng: () => number, deckList?: DeckList): Player {
    const rawDeck = buildDeckFromTemplate(resolveDeckList(cls, deckList), id);

    return {
        id,
        name,
        class: cls,
        hp: INITIAL_HP,
        maxHp: INITIAL_HP,
        pp: 0,
        maxPp: 0,
        sep: 2, // Start with 2 SEP
        deck: shuffle(rawDeck, rng),
        hand: [],
        graveyard: [],
        board: [],
        evolutionsUsed: 0,
        canEvolveThisTurn: false,
        // Extra PP (後攻救済システム)
        extraPpUsedEarly: false,  // 1~5ターン目で使用済みか
        extraPpUsedLate: false,   // 6ターン目以降で使用済みか
        extraPpActive: false,     // 現在のターンでエクストラPPを有効化しているか
        comboCount: 0,            // コンボカウンター（ターン中にプレイしたカード枚数）
        hamuchanSummonedCount: 0  // ゲーム中に自分の場に出たハムチャンの累計体数
    };
}

// decks: 各プレイヤーの使うデッキ（任意）。無い・決まりを満たさない時はクラスの既定デッキ
// リーダースキルの効果の「出どころ」。カードではないので、名前だけの仮のカードにする
const LEADER_SKILL_SOURCE: Card = { id: 'leader_skill', name: 'リーダースキル', cost: 0, type: 'SPELL', description: '' };

/** ターン開始時のリーダースキル（Y: 墓地+1）。先攻の最初のターンも含む */
function applyTurnStartSkill(player: Player, turnCount: number, logs: string[]): void {
    if (!gainsGraveyardAtTurnStart(player)) return;
    player.graveyard.push({ ...LEADER_SKILL_SOURCE, instanceId: `grave_skill_${player.id}_${turnCount}` } as BoardCard);
    logs.push(`${player.name} のリーダースキル！ 墓地が 1 増加`);
}

export function initializeGame(p1Name: string, p1Class: ClassType, p2Name: string, p2Class: ClassType, seed?: number, p1GoingFirst: boolean = true, decks?: { p1?: DeckList; p2?: DeckList }): GameState {
    const rngSeed = seed || Math.floor(Math.random() * 1000000);
    const rng = createRNG(rngSeed);

    const p1 = createPlayer('p1', p1Name, p1Class, rng, decks?.p1);
    const p2 = createPlayer('p2', p2Name, p2Class, rng, decks?.p2);

    // Draw 4 cards
    p1.hand = p1.deck.splice(0, 4);
    p2.hand = p2.deck.splice(0, 4);

    // Determine who goes first and set initial PP
    let activePlayerId: string;
    let firstPlayerName: string;

    if (p1GoingFirst) {
        // P1 goes first
        activePlayerId = 'p1';
        firstPlayerName = p1Name;
        p1.maxPp = 1;
        p1.pp = 1;
        p2.maxPp = 0;
        p2.pp = 0;
    } else {
        // P2 goes first (P1 is going second)
        activePlayerId = 'p2';
        firstPlayerName = p2Name;
        p1.maxPp = 0;
        p1.pp = 0;
        p2.maxPp = 1;
        p2.pp = 1;
    }

    const logs = [`ターン 1 - ${firstPlayerName} のターン`];
    applyTurnStartSkill(p1GoingFirst ? p1 : p2, 1, logs);

    return {
        phase: 'INIT',
        rngSeed: Math.floor(rng() * 1000000),
        activePlayerId: activePlayerId,
        firstPlayerId: activePlayerId, // The one who goes first
        players: { p1, p2 },
        turnCount: 1,
        pendingEffects: [],
        logs,
        winnerId: undefined
    };
}

// Helper Functions
function getOpponentId(playerId: string): string {
    return playerId === 'p1' ? 'p2' : 'p1';
}

function processSingleEffect(
    state: GameState,
    sourcePlayerId: string,
    sourceCard: Card | BoardCard,
    effect: AbilityEffect,
    targetId?: string,
    targetIds?: string[], // Pre-calculated targets
    precalcWasRandom = false
): GameState {
    // 残夢 N（minGraveyard）・その反対側（maxGraveyard）: 効果ごとに、解決する直前の自分の墓地の枚数で判定する。
    // スペルは出した時に墓地へ入っているので、スペル自身を除いた枚数で見る（設計書 6.0 M2）
    if (effect.conditions?.minGraveyard !== undefined || effect.conditions?.maxGraveyard !== undefined) {
        const graveyard = state.players[sourcePlayerId].graveyard.length - (sourceCard.type === 'SPELL' ? 1 : 0);
        if (effect.conditions.minGraveyard !== undefined && graveyard < effect.conditions.minGraveyard) return state;
        if (effect.conditions.maxGraveyard !== undefined && graveyard > effect.conditions.maxGraveyard) return state;
    }
    // 複数選ぶ効果: 選んだ順に 1 体ずつ、その順番の効果（slots[i]。無ければこの効果）を解決する。いなくなった対象は飛ばす
    if (effect.select) {
        let resolved = state;
        (targetIds ?? []).forEach((id, i) => {
            if (resolved.winnerId) return;
            const slot = effect.slots?.[i] ?? effect;
            resolved = processSingleEffect(resolved, sourcePlayerId, sourceCard,
                { ...slot, targetType: slot.targetType ?? effect.targetType, select: undefined, slots: undefined }, id);
        });
        return resolved;
    }
    const targetType = effect.targetType;
    if (targetType && SELECT_TARGET_TYPES.includes(targetType)) {
        if (targetType === 'SELECT_ENEMY_OR_LEADER' && targetId === ENEMY_LEADER_TARGET_ID) {
            // 相手リーダーは盤面のフォロワー検索を飛ばして通す
        } else {
            const targetPlayer = (targetType === 'SELECT_FOLLOWER' || targetType === 'SELECT_ENEMY_OR_LEADER') ? getOpponentId(sourcePlayerId) : sourcePlayerId;
            const target = targetId ? state.players[targetPlayer].board.find(card => card?.instanceId === targetId) : undefined;
            if (!target || target.immuneToEffects || (targetType === 'SELECT_OTHER_ALLY_FOLLOWER' && target.instanceId === sourceCard.instanceId)) return state;
        }
    }
    // Deep copy state to prevent mutations (same pattern as ATTACK)
    // NOTE: passiveAbilities配列もディープコピーしてReactの変更検知を確実にする
    let newState = {
        ...state,
        players: {
            p1: {
                ...state.players.p1,
                hand: [...state.players.p1.hand],
                deck: [...state.players.p1.deck],
                board: state.players.p1.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : []
                } : null),
                graveyard: [...state.players.p1.graveyard]
            },
            p2: {
                ...state.players.p2,
                hand: [...state.players.p2.hand],
                deck: [...state.players.p2.deck],
                board: state.players.p2.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : []
                } : null),
                graveyard: [...state.players.p2.graveyard]
            }
        },
        logs: engineSimulationMode ? [] : [...(state.logs || [])]
    } as GameState;

    const rng = createRNG(newState.rngSeed || 999);
    newState.rngSeed = Math.floor(rng() * 1000000);

    const opponentId = getOpponentId(sourcePlayerId);

    // Helper to find a follower on ANY board
    const getBoardCardById = (id: string): { card: BoardCard, player: Player, index: number } | null => {
        for (const pid of ['p1', 'p2'] as const) {
            const idx = newState.players[pid].board.findIndex(c => c?.instanceId === id);
            if (idx !== -1 && newState.players[pid].board[idx]) {
                return { card: newState.players[pid].board[idx]!, player: newState.players[pid], index: idx };
            }
        }
        return null;
    };

    // ネクロマンス処理: 墓地のカード枚数を消費
    // SUMMON_CARD_FILL_BOARDは独自のループ内でネクロマンスを処理するためスキップ
    if (effect.necromance !== undefined && effect.necromance > 0 && effect.type !== 'SUMMON_CARD_FILL_BOARD') {
        const player = newState.players[sourcePlayerId];
        if (player.graveyard.length < effect.necromance) {
            console.log(`[Engine] ネクロマンス失敗: 墓地${player.graveyard.length}枚 < 必要${effect.necromance}枚`);
            return newState; // 墓地が足りない場合、効果を発動しない
        }
        // 墓地からカードを消費（末尾からN枚削除）
        const consumed = player.graveyard.splice(-effect.necromance, effect.necromance);
        newState.logs.push(`${player.name} はネクロマンス ${effect.necromance} を発動！`);
        console.log(`[Engine] ネクロマンス発動: ${consumed.map(c => c.name).join(', ')} を消費`);
    }

    // 相手のランダムなフォロワー1体に damage を count 回。当てる相手を 1 発ずつ先に決める（倒れる分を数えて、倒れた相手には撃たない）。見せ方は連撃と同じ
    const queueRandomHits = (damage: number, count: number) => {
        const foes = newState.players[opponentId].board.filter((c): c is BoardCard => !!c).map(c => ({ id: c.instanceId, hp: c.immuneToEffects ? Infinity : c.currentHealth, barrier: !!c.hasBarrier }));
        const hits: string[] = [];
        for (let i = 0; damage > 0 && i < count; i++) {
            const alive = foes.filter(f => f.hp > 0);
            if (alive.length === 0) break;
            if (alive.length > 1) markSimRandom();
            const foe = alive[Math.floor(rng() * alive.length)];
            hits.push(foe.id);
            if (foe.barrier) foe.barrier = false; else foe.hp -= damage;
        }
        if (hits.length === 0) return;
        newState.pendingEffects = [...(newState.pendingEffects || []), {
            sourceCard, sourcePlayerId, targetIds: hits,
            effect: { type: 'RANDOM_DAMAGE_BY_TURN', value: damage, targetType: 'OPPONENT' }
        }];
    };

    // ラストワード発動ヘルパー: カード破壊時にpendingEffectsに追加
    // 新しい配列を作成してReactの変更検出とRESOLVE_EFFECTでの追加効果検出を確実にする
    const triggerLastWord = (deadCard: BoardCard, ownerId: string) => {
        const lastWordTrigger = deadCard.triggers?.find(t => t.trigger === 'LAST_WORD');
        if (lastWordTrigger) {
            const newEffects = lastWordTrigger.effects.map(eff => ({
                sourceCard: deadCard,
                effect: eff,
                sourcePlayerId: ownerId
            }));
            newState.pendingEffects = [...(newState.pendingEffects || []), ...newEffects];
            newState.logs.push(`${deadCard.name} のラストワードが発動！`);
            console.log(`[Engine] processSingleEffect: Last Word triggered for ${deadCard.name}. pendingEffects count: ${newState.pendingEffects.length}`);
        }
    };

    if (precalcWasRandom) markSimRandom();

    switch (effect.type) {
        case 'DAMAGE': {
            const damage = effect.value || 0;
            if (effect.targetType === 'SELECT_ENEMY_OR_LEADER' && targetId === ENEMY_LEADER_TARGET_ID) {
                dealLeaderDamage(newState, newState.players[opponentId], opponentId, effect.leaderValue ?? damage, sourceCard.name,
                    { doubler: sourceCard.type === 'FOLLOWER' ? newState.players[sourcePlayerId] : undefined, who: '相手リーダー' });
            } else if ((effect.targetType === 'SELECT_FOLLOWER' || effect.targetType === 'SELECT_ENEMY_OR_LEADER') && targetId) {
                const targetInfo = getBoardCardById(targetId);
                if (targetInfo) {
                    const { card: target, player: targetOwner, index: idx } = targetInfo;

                    if (target.hasBarrier && !target.immuneToEffects) {
                        target.hasBarrier = false;
                        newState.logs.push(`${target.name} のバリアがダメージを無効化しました`);
                    } else {
                        applyFollowerDamage(target, damage, newState.logs, dealt => `${sourceCard.name} は ${target.name} に ${dealt} ダメージを与えました`);

                        if (target.currentHealth <= 0) {
                            target.currentHealth = Math.min(0, target.currentHealth);
                            const ownerId = Object.keys(newState.players).find(pid => newState.players[pid] === targetOwner) || opponentId;
                            triggerLastWord(target, ownerId);
                            targetOwner.graveyard.push(target);
                            targetOwner.board[idx] = null;
                            newState.logs.push(`${target.name} は破壊されました`);
                        }
                    }
                }
            } else if (effect.targetType === 'OPPONENT') {
                // フォロワーの効果（ファンファーレ・ラストワード等）で相手のリーダーに与えるダメージは「自分のフォロワーが与える」に入る（2倍の判定）
                dealLeaderDamage(newState, newState.players[opponentId], opponentId, damage, sourceCard.name,
                    { doubler: sourceCard.type === 'FOLLOWER' ? newState.players[sourcePlayerId] : undefined, who: '相手リーダー' });
            } else if (effect.targetType === 'SELF') {
                // 自分のリーダーへのダメージ（ユウリ-NT・まささん・ツカサ）
                dealLeaderDamage(newState, newState.players[sourcePlayerId], sourcePlayerId, damage, sourceCard.name, { selfInflicted: true });
            }
            break;
        }
        case 'AOE_DAMAGE': {
            const damage = effect.value || 0;
            if (effect.targetType === 'ALL_FOLLOWERS') {
                const oppBoard = newState.players[opponentId].board;

                // CRITICAL: Use pre-calculated targetIds if available
                // This ensures we only hit targets that existed when the effect was triggered
                const targetsToHit = targetIds && targetIds.length > 0
                    ? new Set(targetIds)
                    : null; // null means hit all current followers (fallback for legacy)

                // Deal Damage
                oppBoard.forEach(c => {
                    if (c) {
                        // If targetIds was provided, only hit those specific units
                        if (targetsToHit && !targetsToHit.has(c.instanceId)) {
                            return; // Skip units not in the original target list
                        }

                        if (c.hasBarrier && !c.immuneToEffects) {
                            c.hasBarrier = false;
                            newState.logs.push(`${c.name} のバリアが範囲ダメージを無効化した！`);
                        } else {
                            applyFollowerDamage(c, damage, newState.logs);
                        }
                    }
                });

                // Identify dead BEFORE cleaning to avoid index shifting mid-loop if we were splicing?
                // Filter creates new array, so safe from mutation issues during check.
                const dead = oppBoard.filter(c => c && c.currentHealth <= 0);

                // Add to Graveyard and trigger Last Word
                dead.forEach(d => {
                    if (d) {
                        d.currentHealth = Math.min(0, d.currentHealth); // Ensure <= 0
                        triggerLastWord(d, opponentId);
                        newState.players[opponentId].graveyard.push(d);
                        newState.logs.push(`${d.name} は破壊されました`);
                    }
                });

                newState.logs.push(`${sourceCard.name} は相手の全フォロワーに ${damage} ダメージを与えました`);

                // Remove dead from board (keep stable null slots)
                oppBoard.forEach((c, idx) => {
                    if (c && c.currentHealth <= 0) {
                        oppBoard[idx] = null;
                    }
                });
            }
            break;
        }
        case 'DRAW': {
            const count = effect.value || 1;
            const player = newState.players[sourcePlayerId];
            for (let i = 0; i < count; i++) {
                if (player.deck.length === 0) {
                    loseByDeckOut(newState, sourcePlayerId);
                    break;
                }
                {
                    const c = player.deck.pop();
                    if (c) {
                        markSimRandom();
                        if (player.hand.length < handLimitOf(player)) {
                            player.hand.push(c);
                        } else {
                            player.graveyard.push(c);
                            newState.logs.push(`${player.name}の手札が上限に達したため、${c.name}は墓地へ送られました`);
                        }
                    }
                }
            }
            newState.logs.push(`${player.name} は ${count} 枚ドローしました`);
            break;
        }
        case 'ADD_GRAVEYARD': {
            // 墓地を増やす（ダミーカードを墓地に追加）
            const count = effect.value || 1;
            const player = newState.players[sourcePlayerId];
            for (let i = 0; i < count; i++) {
                // ダミーカードとして sourceCard のコピーを墓地に追加
                const dummyCard = {
                    ...sourceCard,
                    instanceId: `grave_${newState.rngSeed}_${Math.floor(rng() * 1000)}_${i}`
                } as BoardCard;
                player.graveyard.push(dummyCard);
            }
            newState.logs.push(`${player.name} の墓地が ${count} 増加`);
            break;
        }
        case 'HEAL_LEADER': {
            const amount = effect.value || 0;
            const player = newState.players[sourcePlayerId];
            healLeader(newState, player, amount, `${player.name} は ${amount} HP回復しました`);
            break;
        }
        case 'DESTROY': {
            // Helper: Check if follower is immune to destruction (super-evolved on their owner's turn)
            const isImmuneToDestruction = (follower: BoardCard, ownerId: string): boolean => {
                // Super-evolved followers are immune to destruction on their owner's turn
                return follower.immuneToEffects === true || follower.passiveAbilities?.includes('IMMUNE_TO_DAMAGE_MY_TURN') === true &&
                       newState.activePlayerId === ownerId;
            };

            if (effect.targetType === 'ALL_OTHER_FOLLOWERS') {
                // Destroy Opponent's Board (ALL) - Skip immune followers
                const oppBoard = newState.players[opponentId].board;
                const newOppBoard: (BoardCard | null)[] = [];
                oppBoard.forEach(c => {
                    if (c) {
                        if (isImmuneToDestruction(c, opponentId)) {
                            newOppBoard.push(c);
                            newState.logs.push(`${c.name} は破壊を無効化しました！`);
                        } else {
                            triggerLastWord(c, opponentId);
                            newState.players[opponentId].graveyard.push(c);
                        }
                    }
                });
                newState.players[opponentId].board = newOppBoard;

                // Destroy Self Board (Except Source) - Skip immune followers
                const selfBoard = newState.players[sourcePlayerId].board;
                const newSelfBoard: (BoardCard | null)[] = [];
                const sourceInstanceId = (sourceCard as any).instanceId;

                selfBoard.forEach(c => {
                    if (c) {
                        if (sourceInstanceId && c.instanceId === sourceInstanceId) {
                            newSelfBoard.push(c);
                        } else if (isImmuneToDestruction(c, sourcePlayerId)) {
                            newSelfBoard.push(c);
                            newState.logs.push(`${c.name} は破壊を無効化しました！`);
                        } else {
                            triggerLastWord(c, sourcePlayerId);
                            newState.players[sourcePlayerId].graveyard.push(c);
                        }
                    }
                });
                newState.players[sourcePlayerId].board = newSelfBoard;
                newState.logs.push(`${sourceCard.name} は他の全てのフォロワーを破壊した！`);

            } else if (effect.targetType === 'ALL_FOLLOWERS') {
                // 相手のフォロワーのうち、条件（守護を持つ等）に合うものすべて
                const oppBoard = newState.players[opponentId].board;
                [...oppBoard].forEach((c, idx) => {
                    if (!c || !matchesCardFilter(c, effect.conditions)) return;
                    if (isImmuneToDestruction(c, opponentId)) {
                        newState.logs.push(`${c.name} は破壊を無効化しました！`);
                        return;
                    }
                    c.currentHealth = 1; // Mark as DESTROYED (non-damage death)
                    triggerLastWord(c, opponentId);
                    newState.players[opponentId].graveyard.push(c);
                    newState.players[opponentId].board[idx] = null;
                    newState.logs.push(`${c.name} は ${sourceCard.name} の効果で破壊されました`);
                });
            } else if ((effect.targetType === 'SELECT_FOLLOWER' || effect.targetType === 'SELECT_ALLY_FOLLOWER' || effect.targetType === 'SELECT_OTHER_ALLY_FOLLOWER') && targetId) {
                const targetInfo = getBoardCardById(targetId);
                if (targetInfo) {
                    const { card, player: targetOwner, index: idx } = targetInfo;
                    const ownerId = Object.keys(newState.players).find(pid => newState.players[pid].board.includes(card)) || '';

                    // Check if immune to destruction
                    if (isImmuneToDestruction(card, ownerId)) {
                        newState.logs.push(`${card.name} は破壊を無効化しました！`);
                    } else {
                        card.currentHealth = 1; // Mark as DESTROYED (non-damage death)
                        triggerLastWord(card, ownerId);
                        targetOwner.graveyard.push(card);
                        targetOwner.board[idx] = null;
                        newState.logs.push(`${card.name} は ${sourceCard.name} の効果で破壊されました`);
                    }
                }
            }
            break;
        }
        case 'GENERATE_CARD': {
            if (effect.conditions?.minTurn && state.turnCount < effect.conditions.minTurn) {
                break; // Skip condition
            }
            const targetCardId = effect.targetCardId;
            // Search MOCK_CARDS
            const template = MOCK_CARDS.find(c => c.id === targetCardId);
            if (template) {
                const player = newState.players[sourcePlayerId];
                // CRITICAL FIX: Generate unique instanceId for generated cards
                // This prevents the bug where multiple generated cards share no instanceId,
                // causing the wrong card to be removed when one is played
                const uniqueInstanceId = `gen_${newState.rngSeed}_${Math.floor(rng() * 10000)}`;
                const newCard = {
                    ...template,
                    id: `token_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                    defId: template.defId ?? template.id,
                    instanceId: uniqueInstanceId,  // CRITICAL: Add instanceId
                    ...(effect.generatedCost !== undefined ? { cost: effect.generatedCost, baseCost: effect.generatedCost } : {})
                };
                if (player.hand.length < handLimitOf(player)) {
                    player.hand.push(newCard);
                    newState.logs.push(`${player.name} は ${template.name} を手札に加えた`);
                } else {
                    player.graveyard.push(newCard);
                    newState.logs.push(`${player.name}の手札が上限に達したため、${template.name}は墓地へ送られました`);
                }
            }
            break;
        }
        case 'REDUCE_HAND_COST': {
            // 手札の特定カード名のコストを減少させる
            const reduction = effect.value || 0;
            const player = newState.players[sourcePlayerId];

            let reducedCount = 0;
            player.hand = player.hand.map(card => {
                if (!matchesCardFilter(card, effect.conditions)) return card;
                const cost = Math.max(0, card.cost - reduction);
                if (cost === card.cost) return card;
                reducedCount++;
                return { ...card, cost, baseCost: cost };
            });
            if (reducedCount > 0) {
                newState.logs.push(`${sourceCard.name} の効果で手札のカードのコストを-${reduction}しました`);
            }
            break;
        }
        case 'GRANT_LEADER_DAMAGE_SHIELD': {
            // 次にリーダーがダメージを受ける時、そのダメージを0にする（1回限り）
            const player = newState.players[sourcePlayerId];
            player.leaderDamageShield = true;
            newState.logs.push(`${player.name} は次にダメージを受ける時、そのダメージは0になります`);
            break;
        }
        case 'RANDOM_DESTROY': {
            // Helper: Check if follower is immune to destruction (super-evolved on their owner's turn)
            const isImmuneToDestruction = (follower: BoardCard, ownerId: string): boolean => {
                return follower.immuneToEffects === true || follower.passiveAbilities?.includes('IMMUNE_TO_DAMAGE_MY_TURN') === true &&
                       newState.activePlayerId === ownerId;
            };

            const count = effect.value || 1;
            const targetPid = effect.targetType === 'SELF' ? sourcePlayerId : opponentId;
            const targetBoard = newState.players[targetPid].board;

            // Use pre-calculated targets if available, otherwise roll
            if (targetIds && targetIds.length > 0) {
                // Map IDs back to indices (or just find them)
                targetIds.forEach(tid => {
                    const idx = targetBoard.findIndex(c => c?.instanceId === tid);
                    if (idx !== -1 && targetBoard[idx]) {
                        const card = targetBoard[idx]!;
                        // Check if immune to destruction
                        if (isImmuneToDestruction(card, targetPid)) {
                            newState.logs.push(`${card.name} は破壊を無効化しました！`);
                        } else {
                            card.currentHealth = 1;
                            triggerLastWord(card, targetPid);
                            newState.players[targetPid].graveyard.push(card);
                            targetBoard[idx] = null;
                            newState.logs.push(`${card.name} は ${sourceCard.name} の効果で破壊されました`);
                        }
                    }
                });
            } else {
                // Fallback (shouldn't be hit for visualized effects but good for safety)
                // Get all valid indices (excluding immune followers)
                const validIndices = targetBoard.map((c, i) => {
                    if (!c) return -1;
                    if (isImmuneToDestruction(c, targetPid)) return -1;
                    return i;
                }).filter(i => i !== -1);

                // Shuffle
                if (isMultiTargetShuffleRandom(effect.type, targetBoard, validIndices, count)) markSimRandom();
                for (let i = validIndices.length - 1; i > 0; i--) {
                    const j = Math.floor(rng() * (i + 1));
                    [validIndices[i], validIndices[j]] = [validIndices[j], validIndices[i]];
                }

                const targets = validIndices.slice(0, count);
                targets.forEach(idx => {
                    const card = targetBoard[idx];
                    if (card) {
                        card.currentHealth = 1;
                        triggerLastWord(card, targetPid);
                        newState.players[targetPid].graveyard.push(card);
                        targetBoard[idx] = null;
                        newState.logs.push(`${card.name} は ${sourceCard.name} の効果で破壊されました`);
                    }
                });
            }
            break;
        }
        case 'RANDOM_SET_HP': {
            const count = effect.value || 1;
            const newHp = effect.value2 || 1;
            const targetPid = effect.targetType === 'SELF' ? sourcePlayerId : opponentId;
            const targetBoard = newState.players[targetPid].board;

            const applySetHp = (card: BoardCard) => {
                if (!card || card.immuneToEffects) return;
                const beforeHp = card.currentHealth;
                card.currentHealth = newHp;
                newState.logs.push(`${card.name} のHPは ${newHp} になりました`);
                recordStatFx(newState, { targetPid, targetInstanceId: card.instanceId, atkDelta: 0, hpDelta: card.currentHealth - beforeHp, reason: 'SET_HP' });
            };
            if (targetIds !== undefined) {
                targetIds.forEach(tid => {
                    const idx = targetBoard.findIndex(c => c?.instanceId === tid);
                    if (idx !== -1 && targetBoard[idx]) applySetHp(targetBoard[idx]!);
                });
            } else {
                // Get all valid indices
                const validIndices = targetBoard.map((c, i) => c ? i : -1).filter(i => i !== -1);
                if (validIndices.length > count) markSimRandom();
                // Shuffle
                for (let i = validIndices.length - 1; i > 0; i--) {
                    const j = Math.floor(rng() * (i + 1));
                    [validIndices[i], validIndices[j]] = [validIndices[j], validIndices[i]];
                }
                // Pick Top N
                const targets = validIndices.slice(0, count);
                // Set HP
                targets.forEach(idx => {
                    if (targetBoard[idx]) applySetHp(targetBoard[idx]!);
                });
            }
            break;
        }
        case 'RANDOM_DAMAGE': {
            const count = effect.value2 || 1;
            const damage = effect.value || 0;
            const targetPid = effect.targetType === 'SELF' ? sourcePlayerId : opponentId;
            const targetBoard = newState.players[targetPid].board;

            // Helper function to apply damage to a target
            const applyDamageToTarget = (idx: number) => {
                const target = targetBoard[idx];
                if (!target) return;
                if (target.hasBarrier && !target.immuneToEffects) {
                    target.hasBarrier = false;
                    newState.logs.push(`${target.name} のバリアがダメージを無効化しました`);
                } else {
                    applyFollowerDamage(target, damage, newState.logs, dealt => `${sourceCard.name} は ${target.name} に ${dealt} ダメージを与えました`);
                }
                if (target.currentHealth <= 0) {
                    target.currentHealth = 0;
                    // ラストワード発動
                    triggerLastWord(target, targetPid);
                    newState.players[targetPid].graveyard.push(target);
                    targetBoard[idx] = null;
                    newState.logs.push(`${target.name} は破壊されました`);
                }
            };

            // Track which cards have already been targeted to avoid hitting the same card twice
            const alreadyTargetedIds = new Set<string>();

            if (targetIds && targetIds.length > 0) {
                targetIds.forEach(tid => {
                    const idx = targetBoard.findIndex(c => c?.instanceId === tid);
                    if (idx !== -1 && targetBoard[idx]) {
                        // Target is still alive, apply damage
                        alreadyTargetedIds.add(tid);
                        applyDamageToTarget(idx);
                    } else {
                        // Target is already dead or removed - find a replacement target
                        // Get valid targets that haven't been hit yet
                        const validIndices = targetBoard
                            .map((c, i) => (c && !alreadyTargetedIds.has(c.instanceId)) ? i : -1)
                            .filter(i => i !== -1);

                        if (validIndices.length > 0) {
                            if (validIndices.length > 1) markSimRandom();
                            // Randomly select a new target
                            const randomIdx = Math.floor(rng() * validIndices.length);
                            const newTargetIdx = validIndices[randomIdx];
                            const newTarget = targetBoard[newTargetIdx]!;
                            alreadyTargetedIds.add(newTarget.instanceId);
                            applyDamageToTarget(newTargetIdx);
                        }
                        // If no valid targets remain, the damage fizzles (no target)
                    }
                });
            } else {
                const validIndices = targetBoard.map((c, i) => c ? i : -1).filter(i => i !== -1);
                if (isMultiTargetShuffleRandom(effect.type, targetBoard, validIndices, count)) markSimRandom();
                for (let i = validIndices.length - 1; i > 0; i--) {
                    const j = Math.floor(rng() * (i + 1));
                    [validIndices[i], validIndices[j]] = [validIndices[j], validIndices[i]];
                }
                const targets = validIndices.slice(0, count);
                targets.forEach(idx => {
                    applyDamageToTarget(idx);
                });
            }
            break;
        }
        case 'RANDOM_DAMAGE_BY_TURN': {
            // 現在のターン数分、ランダムなフォロワー1体に1ダメージを与える（targetIds がある時は、その回数・その相手に）
            const damage = effect.value || 1;
            const turnCount = newState.turnCount;
            const targetPid = effect.targetType === 'SELF' ? sourcePlayerId : opponentId;
            const targetBoard = newState.players[targetPid].board;

            // Helper function to apply damage to a target
            const applyDamageByTurn = (idx: number) => {
                const target = targetBoard[idx];
                if (!target) return false;
                if (target.hasBarrier && !target.immuneToEffects) {
                    target.hasBarrier = false;
                    newState.logs.push(`${target.name} のバリアがダメージを無効化しました`);
                    return true; // バリアは消費されたが、対象は生存
                } else {
                    applyFollowerDamage(target, damage, newState.logs, dealt => `${sourceCard.name} は ${target.name} に ${dealt} ダメージを与えました`);
                }
                if (target.currentHealth <= 0) {
                    target.currentHealth = 0;
                    // ラストワード発動（列を作り直す形でないと RESOLVE_EFFECT が新しい効果として拾わず、ネクロマンス等が消える）
                    triggerLastWord(target, targetPid);
                    newState.players[targetPid].graveyard.push(target);
                    targetBoard[idx] = null;
                    newState.logs.push(`${target.name} は破壊されました`);
                    return false; // 対象は破壊された
                }
                return true; // 対象は生存
            };

            // targetIdsが事前計算されている場合（オンライン対戦用）
            if (targetIds && targetIds.length > 0) {
                // 各ターン分のダメージを順番に適用
                for (let i = 0; i < targetIds.length; i++) {
                    const tid = targetIds[i];
                    const idx = targetBoard.findIndex(c => c?.instanceId === tid);
                    if (idx !== -1 && targetBoard[idx]) {
                        applyDamageByTurn(idx);
                    } else {
                        // 対象が既に破壊されている場合、新しいランダムターゲットを選択
                        const validIndices = targetBoard.map((c, i) => c ? i : -1).filter(i => i !== -1);
                        if (validIndices.length > 0) {
                            if (validIndices.length > 1) markSimRandom();
                            const randomIdx = Math.floor(rng() * validIndices.length);
                            applyDamageByTurn(validIndices[randomIdx]);
                        }
                    }
                }
            } else {
                // オフライン時：ターン数分のダメージを順番に適用
                for (let i = 0; i < turnCount; i++) {
                    const validIndices = targetBoard.map((c, idx) => c ? idx : -1).filter(idx => idx !== -1);
                    if (validIndices.length === 0) break; // ターゲットがいなくなったら終了
                    if (validIndices.length > 1) markSimRandom();
                    const randomIdx = Math.floor(rng() * validIndices.length);
                    applyDamageByTurn(validIndices[randomIdx]);
                }
            }
            break;
        }
        case 'SET_MAX_HP': {
            const value = effect.value || 20;
            if (effect.targetType === 'OPPONENT') {
                const opponent = newState.players[opponentId];
                opponent.maxHp = value;
                if (opponent.hp > value) opponent.hp = value;
                // newState.logs.push(`相手リーダーの最大HPが ${value} になった！`);
            } else if (effect.targetType === 'SELF') {
                const self = newState.players[sourcePlayerId];
                self.maxHp = value;
                if (self.hp > value) self.hp = value;
                newState.logs.push(`${self.name} のリーダーの体力の最大値が ${value} になった`);
            }
            break;
        }
        case 'SET_LEADER_HP': {
            // リーダーの体力を N にする（最大値まで。回復ではないので「回復するたび」は動かない）
            const target = newState.players[effect.targetType === 'OPPONENT' ? opponentId : sourcePlayerId];
            target.hp = Math.min(target.maxHp, effect.value ?? target.hp);
            newState.logs.push(`${target.name} のリーダーの体力が ${target.hp} になった`);
            break;
        }
        case 'SUMMON_CARD': {
            const targetCardId = effect.targetCardId;
            const template = MOCK_CARDS.find(c => c.id === targetCardId);
            if (template) {
                const player = newState.players[sourcePlayerId];
                // Count non-null cards on board (exclude destroyed cards that are still in array as null)
                const actualBoardCount = player.board.filter(c => c !== null).length;
                // keepFreeSlots: 場にこの数の空きを残す（〈ハム王〉つぶまる）
                if (actualBoardCount < MAX_BOARD_SIZE - (effect.conditions?.keepFreeSlots ?? 0)) {
                    const newCard: BoardCard = {
                        ...template,
                        instanceId: `token_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                        canAttack: template.passiveAbilities?.includes('STORM') || template.passiveAbilities?.includes('RUSH') || false,
                        currentHealth: template.health || 1,
                        maxHealth: template.health || 1,
                        attack: template.attack || 0,
                        currentAttack: template.attack || 0,
                        attacksMade: 0,
                        turnPlayed: newState.turnCount,
                        // NOTE: undefinedではなくfalse/[]で初期化し、React再レンダリング時のプロパティ不在による問題を回避
                        hasBarrier: template.passiveAbilities?.includes('BARRIER') ?? false,
                        passiveAbilities: template.passiveAbilities ? [...template.passiveAbilities] : [],
                        hadStealth: template.passiveAbilities?.includes('STEALTH') ?? false // 隠密持ちは守護無視効果を永続化
                    };
                    // targetPassive: 出したフォロワーがその能力を得る（幻影の陣の「1度だけ耐える」）
                    if (effect.targetPassive === 'BARRIER') newCard.hasBarrier = true;
                    else if (effect.targetPassive && !newCard.passiveAbilities!.includes(effect.targetPassive)) newCard.passiveAbilities!.push(effect.targetPassive);

                    applyEnterBoardEffects(newState, player, newCard);
                    player.board.push(newCard);
                    newState.logs.push(`${player.name} は ${template.name} を場に出した`);
                }
            }
            break;
        }
        case 'SUMMON_CARD_RUSH': {
            // 召喚して突進を付与
            const targetCardId = effect.targetCardId;
            const template = MOCK_CARDS.find(c => c.id === targetCardId);
            if (template) {
                const player = newState.players[sourcePlayerId];
                const actualBoardCount = player.board.filter(c => c !== null).length;
                if (actualBoardCount < 5) {
                    const newCard: BoardCard = {
                        ...template,
                        instanceId: `token_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                        canAttack: true, // RUSH付与なので攻撃可能
                        currentHealth: template.health || 1,
                        maxHealth: template.health || 1,
                        attack: template.attack || 0,
                        currentAttack: template.attack || 0,
                        attacksMade: 0,
                        turnPlayed: newState.turnCount,
                        // NOTE: undefinedではなくfalse/[]で初期化し、React再レンダリング時のプロパティ不在による問題を回避
                        hasBarrier: template.passiveAbilities?.includes('BARRIER') ?? false,
                        passiveAbilities: template.passiveAbilities ? [...template.passiveAbilities] : [],
                        hadStealth: template.passiveAbilities?.includes('STEALTH') ?? false // 隠密持ちは守護無視効果を永続化
                    };
                    // 場に出た時の効果で疾走を得たら、突進は付けない
                    const hadStorm = newCard.passiveAbilities!.includes('STORM');
                    applyEnterBoardEffects(newState, player, newCard);
                    const grantedStormFromSenka = !hadStorm && newCard.passiveAbilities!.includes('STORM');
                    newCard.canAttack = true; // RUSH付与なので攻撃可能

                    // 疾走が付与されなかった場合のみ突進を付与
                    if (!grantedStormFromSenka && !newCard.passiveAbilities!.includes('RUSH')) {
                        newCard.passiveAbilities!.push('RUSH');
                    }
                    player.board.push(newCard);
                    newState.logs.push(`${player.name} は ${template.name} を場に出した${grantedStormFromSenka ? '' : '（突進付与）'}`);
                }
            }
            break;
        }
        case 'SUMMON_CARD_BUFFED': {
            // 召喚してバフを付与
            const targetCardId = effect.targetCardId;
            const template = MOCK_CARDS.find(c => c.id === targetCardId);
            const attackBuff = effect.value || 0;
            const healthBuff = effect.value2 || 0;
            if (template) {
                const player = newState.players[sourcePlayerId];
                const actualBoardCount = player.board.filter(c => c !== null).length;
                if (actualBoardCount < 5) {
                    const originalAttack = template.attack || 0;
                    const originalHealth = template.health || 1;
                    const buffedAttack = originalAttack + attackBuff;
                    const buffedHealth = originalHealth + healthBuff;
                    const newCard: BoardCard = {
                        ...template,
                        instanceId: `token_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                        canAttack: false,
                        currentHealth: buffedHealth,
                        maxHealth: buffedHealth,
                        health: buffedHealth,
                        attack: buffedAttack,
                        currentAttack: buffedAttack,
                        // baseAttack/baseHealthを元の値に設定することで黄色表示になる
                        baseAttack: originalAttack,
                        baseHealth: originalHealth,
                        attacksMade: 0,
                        turnPlayed: newState.turnCount,
                        hasBarrier: template.passiveAbilities?.includes('BARRIER') ?? false,
                        passiveAbilities: template.passiveAbilities ? [...template.passiveAbilities] : [],
                        hadStealth: template.passiveAbilities?.includes('STEALTH') ?? false
                    };
                    if (effect.targetPassive === 'BARRIER') newCard.hasBarrier = true;
                    else if (effect.targetPassive && !newCard.passiveAbilities!.includes(effect.targetPassive)) newCard.passiveAbilities!.push(effect.targetPassive);
                    newCard.hadStealth = newCard.passiveAbilities?.includes('STEALTH') ?? false;
                    applyEnterBoardEffects(newState, player, newCard);
                    // 突進持ちの場合は攻撃可能に
                    if (newCard.passiveAbilities?.includes('RUSH') || newCard.passiveAbilities?.includes('STORM')) {
                        newCard.canAttack = true;
                    }
                    player.board.push(newCard);
                    newState.logs.push(`${player.name} は ${template.name} を場に出した（+${attackBuff}/+${healthBuff}）`);

                    // バフエフェクト表示用にpendingEffectsに追加（VISUAL_BUFF_ONLYは表示のみで処理なし）
                    newState.pendingEffects = [...(newState.pendingEffects || []), {
                        sourceCard: newCard,
                        effect: { type: 'VISUAL_BUFF_ONLY', value: attackBuff, value2: healthBuff },
                        sourcePlayerId
                    }];
                }
            }
            break;
        }
        case 'SUMMON_CARD_FILL_BOARD': {
            // 場が上限になるまで繰り返し召喚（ネクロマンス 4で1体ずつ、墓地が足りなくなるまで）
            const targetCardId = effect.targetCardId;
            const template = MOCK_CARDS.find(c => c.id === targetCardId);
            const necromanceCost = effect.necromance || 0;
            if (template) {
                const player = newState.players[sourcePlayerId];
                let summoned = 0;
                while (true) {
                    const actualBoardCount = player.board.filter(c => c !== null).length;
                    if (actualBoardCount >= 5) break; // 場が上限

                    // ネクロマンスコストをチェック
                    if (necromanceCost > 0 && player.graveyard.length < necromanceCost) {
                        if (summoned === 0) {
                            newState.logs.push(`墓地が足りず ${template.name} を召喚できなかった`);
                        }
                        break;
                    }

                    // ネクロマンスコストを消費
                    if (necromanceCost > 0) {
                        const consumed = player.graveyard.splice(-necromanceCost, necromanceCost);
                        newState.logs.push(`ネクロマンス ${necromanceCost} 発動（${consumed.map(c => c.name).join(', ')} 消費）`);
                    }

                    const newCard: BoardCard = {
                        ...template,
                        instanceId: `token_${newState.rngSeed}_${Math.floor(rng() * 1000)}_${summoned}`,
                        canAttack: template.passiveAbilities?.includes('STORM') || template.passiveAbilities?.includes('RUSH') || false,
                        currentHealth: template.health || 1,
                        maxHealth: template.health || 1,
                        attack: template.attack || 0,
                        currentAttack: template.attack || 0,
                        attacksMade: 0,
                        turnPlayed: newState.turnCount,
                        hasBarrier: template.passiveAbilities?.includes('BARRIER') ?? false,
                        passiveAbilities: template.passiveAbilities ? [...template.passiveAbilities] : [],
                        hadStealth: template.passiveAbilities?.includes('STEALTH') ?? false
                    };

                    applyEnterBoardEffects(newState, player, newCard);
                    player.board.push(newCard);
                    summoned++;
                    newState.logs.push(`${player.name} は ${template.name} を場に出した`);
                }
                if (summoned > 0) {
                    newState.logs.push(`計 ${summoned} 体の ${template.name} を召喚！`);
                }
            }
            break;
        }
        case 'DESTROY_AND_STEAL': {
            // 相手フォロワーを破壊して自分の場に出す（「継承される力」用）
            if (effect.targetType === 'SELECT_FOLLOWER' && targetId) {
                const targetInfo = getBoardCardById(targetId);
                if (targetInfo) {
                    const { card, player: targetOwner, index: idx } = targetInfo;
                    const ownerId = Object.keys(newState.players).find(pid => newState.players[pid] === targetOwner) || opponentId;

                    // 自分の場に空きがあるか確認
                    const myPlayer = newState.players[sourcePlayerId];
                    const myBoardCount = myPlayer.board.filter(c => c !== null).length;

                    if (myBoardCount < 5) {
                        // ラストワードを発動させない（奪取なので）
                        targetOwner.board[idx] = null;
                        newState.logs.push(`${card.name} は ${sourceCard.name} の効果で破壊されました`);

                        // 自分の場に出す（ステータスをリセット）
                        const stolenCard: BoardCard = {
                            ...card,
                            instanceId: `stolen_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                            canAttack: false, // 召喚酔い
                            currentHealth: card.health || card.currentHealth,
                            maxHealth: card.health || card.maxHealth,
                            currentAttack: card.attack || card.currentAttack,
                            attacksMade: 0,
                            turnPlayed: newState.turnCount,
                            hasEvolved: false // 進化状態をリセット
                        };
                    delete stolenCard.rallyReached;
                    delete stolenCard.selfEvolved;
                    applyEnterBoardEffects(newState, myPlayer, stolenCard);
                        myPlayer.board.push(stolenCard);
                        newState.logs.push(`${myPlayer.name} は ${stolenCard.name} を自分の場に出した`);
                    } else {
                        // 場に空きがない場合は墓地へ
                        triggerLastWord(card, ownerId);
                        targetOwner.graveyard.push(card);
                        targetOwner.board[idx] = null;
                        newState.logs.push(`${card.name} は ${sourceCard.name} の効果で破壊されました（場が満杯のため墓地へ）`);
                    }
                }
            }
            break;
        }
        case 'DESTROY_AND_GENERATE': {
            // 相手フォロワーを破壊して手札に加える（コスト修正付き）
            // NOTE: 破壊なのでラストワードは発動する（奪取ではなく、破壊してコピーを手札に加える）

            // ターゲット決定
            let destroyTargetInfo: { card: BoardCard, player: Player, index: number } | null = null;

            if (effect.targetType === 'SELECT_FOLLOWER' && targetId) {
                destroyTargetInfo = getBoardCardById(targetId);
            } else if (effect.targetType === 'HIGHEST_ATTACK_ENEMY_FOLLOWER') {
                // 対象はカードを出した時に決めてある（同じ攻撃力が並んだら、その中からランダム）
                if (targetIds?.[0]) destroyTargetInfo = getBoardCardById(targetIds[0]);
            } else if (effect.targetType === 'RANDOM_ENEMY_FOLLOWER') {
                // ランダムな相手フォロワーを選択
                const oppBoard = newState.players[opponentId].board;
                const validTargets = oppBoard
                    .map((c, idx) => ({ card: c, index: idx }))
                    .filter(t => t.card !== null) as { card: BoardCard, index: number }[];
                if (validTargets.length > 0) {
                    if (validTargets.length > 1) markSimRandom();
                    const randomIdx = Math.floor(rng() * validTargets.length);
                    const selected = validTargets[randomIdx];
                    destroyTargetInfo = {
                        card: selected.card,
                        player: newState.players[opponentId],
                        index: selected.index
                    };
                }
            }

            if (destroyTargetInfo?.card.immuneToEffects) {
                // 対象には選ばれるが、破壊も、手札に加える事もできない
                newState.logs.push(`${destroyTargetInfo.card.name} は破壊を無効化しました！`);
            } else if (destroyTargetInfo) {
                const { card, player: targetOwner, index: idx } = destroyTargetInfo;
                const ownerId = Object.keys(newState.players).find(pid => newState.players[pid] === targetOwner) || opponentId;

                // ラストワード発動（破壊なので発動する）
                triggerLastWord(card, ownerId);
                targetOwner.graveyard.push(card as BoardCard);
                targetOwner.board[idx] = null;
                newState.logs.push(`${card.name} は ${sourceCard.name} の効果で破壊されました`);

                // 手札に加えるカードを作成（元の定義の ID で検索）
                const myPlayer = newState.players[sourcePlayerId];
                const baseCardDef = getCardDefinition(defIdOf(card)!) ?? getCardDefinition(card.name);
                if (baseCardDef) {
                    // コスト減少を永続化するため、baseCostも減少後の値に設定
                    const reducedCost = Math.max(0, baseCardDef.cost + (effect.value || 0));
                    const generatedCard: Card = {
                        ...baseCardDef,
                        instanceId: `generated_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                        baseCost: reducedCost,
                        cost: reducedCost,
                        // NOTE: attackEffectTypeを明示的にコピー（元カード定義から継承）
                        attackEffectType: baseCardDef.attackEffectType
                    };
                    myPlayer.hand.push(generatedCard);
                    const costChange = effect.value || 0;
                    newState.logs.push(`${myPlayer.name} は ${generatedCard.name} を手札に加えた（コスト${costChange >= 0 ? '+' : ''}${costChange}）`);
                }
            }
            break;
        }
        case 'RETURN_TO_HAND': {
            const oppBoard = newState.players[opponentId].board;
            let targetIdx = -1;

            if (effect.targetType === 'SELECT_FOLLOWER' && targetId) {
                targetIdx = oppBoard.findIndex(c => c?.instanceId === targetId);
            } else if (effect.targetType === 'RANDOM_FOLLOWER' || !targetId) {
                // Pick Random
                if (oppBoard.length > 0) {
                    if (oppBoard.length > 1) markSimRandom();
                    targetIdx = Math.floor(rng() * oppBoard.length);
                }
            }

            if (targetIdx !== -1 && oppBoard[targetIdx] && !oppBoard[targetIdx]!.immuneToEffects) {
                const card = oppBoard[targetIdx]!;
                newState.players[opponentId].board[targetIdx] = null;

                // Add to hand if space
                const opponent = newState.players[opponentId];
                // 元の定義から組み直す（進化・強化・場で付いたタグや疾走は消える）
                const resetCard = toReturnedHandCard(card);

                if (opponent.hand.length < handLimitOf(opponent)) {
                    opponent.hand.push(resetCard);
                    newState.logs.push(`${card.name} は手札に戻された`);
                } else {
                    opponent.graveyard.push(resetCard);
                    newState.logs.push(`${card.name} は手札がいっぱいで消滅した（墓地へ）`);
                }
            }
            break;
        }
        case 'RANDOM_BOUNCE': {
            const bounceCount = effect.value || 1;
            const oppBoard = newState.players[opponentId].board;

            for (let i = 0; i < bounceCount; i++) {
                // Get valid targets (non-null cards)
                const validTargets = oppBoard.map((c, idx) => c ? idx : -1).filter(idx => idx !== -1);
                if (validTargets.length === 0) break;

                // Pick random target
                if (validTargets.length > 1) markSimRandom();
                const randomIdx = validTargets[Math.floor(rng() * validTargets.length)];
                const card = oppBoard[randomIdx]!;
                if (card.immuneToEffects) continue;

                // Remove from board
                oppBoard[randomIdx] = null;

                // Add to opponent's hand if space
                const opponent = newState.players[opponentId];
                // 元の定義から組み直す（進化・強化・場で付いたタグや疾走は消える）
                const resetCard = toReturnedHandCard(card);

                if (opponent.hand.length < handLimitOf(opponent)) {
                    opponent.hand.push(resetCard);
                    newState.logs.push(`${card.name} は手札に戻された`);
                } else {
                    opponent.graveyard.push(resetCard);
                    newState.logs.push(`${card.name} は手札がいっぱいで消滅した（墓地へ）`);
                }
            }
            break;
        }
        case 'SELF_EVOLVE': {
            // カードの効果で自分が進化する。EP・SEP と、その番の進化の権利は使わない
            const player = newState.players[sourcePlayerId];
            const follower = player.board.find(c => c?.instanceId === (sourceCard as BoardCard).instanceId);
            if (!follower || follower.hasEvolved) break; // 場を離れた・もう進化している
            const superEvolve = !!effect.superEvolve;
            applyEvolvedStats(follower, superEvolve);
            follower.selfEvolved = superEvolve ? 'SUPER_EVOLVE' : 'EVOLVE';
            newState.logs.push(`${follower.name} は効果で${superEvolve ? '超進化' : '進化'}した！`);
            const effects = evolveTriggerEffects(follower, superEvolve).filter(e => !e.targetType || !SELECT_TARGET_TYPES.includes(e.targetType));
            newState.pendingEffects = [...(newState.pendingEffects || []), ...evolvePendingEffects(newState, player, sourcePlayerId, follower, effects, [], rng)];
            applyEvolveHandEffects(newState, player, superEvolve);
            break;
        }
        case 'GRANT_TAG': {
            // 場の味方 1 体にタグを付ける（〈師範〉白ツバキ: ナックラーにする）。タグの配列は定義と共有している事があるので作り直す。
            // 手札に戻ると元の定義から作り直すので、付いたタグは消える
            const tag = effect.targetTag;
            const p = newState.players[sourcePlayerId];
            const c = targetId ? p.board.find(card => card?.instanceId === targetId) : undefined;
            if (!tag || !c) break;
            if (!c.tags?.includes(tag)) {
                c.tags = [...(c.tags ?? []), tag];
                newState.logs.push(`${c.name} は${tag === 'Knuckler' ? 'ナックラー' : tag}になった`);
            }
            // 元の盞華がいれば、ナックラーになった時点で疾走を得る（攻撃回数は戻さない）
            if (tag === 'Knuckler' && hasSenkaAura(p) && !c.passiveAbilities?.includes('STORM')) {
                c.passiveAbilities = [...(c.passiveAbilities ?? []), 'STORM'];
                c.canAttack = hasAttacksLeft(c);
                newState.logs.push(`${c.name} は 盞華 の効果で疾走を得た！`);
            }
            break;
        }
        case 'GRANT_PASSIVE': {
            const passive = effect.targetPassive;
            if (!passive) break;

            if (effect.targetType === 'SELF') {
                const card = sourceCard as BoardCard;
                if (card.instanceId) {
                    const p = newState.players[sourcePlayerId];
                    const boardCard = p.board.find(c => c?.instanceId === card.instanceId);
                    if (boardCard) {
                        if (passive === 'BARRIER') {
                            boardCard.hasBarrier = true;
                            newState.logs.push(`${boardCard.name} はバリアを獲得した`);
                        } else {
                            if (!boardCard.passiveAbilities) boardCard.passiveAbilities = [];
                            if (!boardCard.passiveAbilities.includes(passive)) {
                                boardCard.passiveAbilities.push(passive);
                                newState.logs.push(`${boardCard.name} は ${getPassiveJapaneseName(passive)} を得た`);
                            }
                            if (passive === 'STORM' || passive === 'RUSH') {
                                boardCard.canAttack = hasAttacksLeft(boardCard);
                            }
                        }
                    }
                }
            } else if ((effect.targetType === 'SELECT_FOLLOWER' || effect.targetType === 'SELECT_ALLY_FOLLOWER' || effect.targetType === 'SELECT_OTHER_ALLY_FOLLOWER') && targetId) {
                // SELECT_ALLY_FOLLOWER / SELECT_OTHER_ALLY_FOLLOWER: 味方フォロワーへのパッシブ付与
                const targetInfo = getBoardCardById(targetId);
                if (targetInfo) {
                    const { card: boardCard } = targetInfo;
                    if (boardCard.immuneToEffects) break;
                    if (passive === 'BARRIER') {
                        boardCard.hasBarrier = true;
                        newState.logs.push(`${boardCard.name} はバリアを獲得した`);
                    } else {
                        if (!boardCard.passiveAbilities) boardCard.passiveAbilities = [];
                        if (!boardCard.passiveAbilities.includes(passive)) {
                            boardCard.passiveAbilities.push(passive);
                            newState.logs.push(`${boardCard.name} は ${getPassiveJapaneseName(passive)} を得た`);
                        }
                        if (passive === 'STORM' || passive === 'RUSH') {
                            boardCard.canAttack = hasAttacksLeft(boardCard);
                        }
                    }
                }
            } else if (effect.targetType === 'ALL_FOLLOWERS') {
                const p = newState.players[sourcePlayerId];
                let count = 0;
                console.log(`[GRANT_PASSIVE] ALL_FOLLOWERS: Player board has ${p.board.filter(c => c).length} units, condition tag=${effect.conditions?.tag}`);
                p.board.forEach(c => {
                    if (c) {
                        console.log(`[GRANT_PASSIVE] Checking: ${c.name}, tags=${c.tags}, passives=${c.passiveAbilities}`);
                        // Check conditions (tag・characterIn・passive)
                        if (c.immuneToEffects || !matchesCardFilter(c, effect.conditions)) return;

                        if (passive === 'BARRIER') {
                            c.hasBarrier = true;
                            count++;
                        } else {
                            if (!c.passiveAbilities) c.passiveAbilities = [];
                            if (!c.passiveAbilities.includes(passive)) {
                                c.passiveAbilities.push(passive);
                                count++;
                                console.log(`[GRANT_PASSIVE] Granted ${passive} to ${c.name}`);
                                // CRITICAL: Enable attack for STORM/RUSH
                                if (passive === 'STORM' || passive === 'RUSH') {
                                    c.canAttack = hasAttacksLeft(c);
                                }
                            }
                        }
                    }
                });
                if (count > 0) {
                    newState.logs.push(`味方のフォロワー${count}体に ${getPassiveJapaneseName(passive)} を付与した`);
                }
                console.log(`[GRANT_PASSIVE] Total granted: ${count}`);
            } else if (effect.targetType === 'ALL_OTHER_FOLLOWERS') {
                // 自分以外の味方フォロワー全体にパッシブ付与
                const p = newState.players[sourcePlayerId];
                let count = 0;
                p.board.forEach(c => {
                    if (c && c.instanceId !== sourceCard.instanceId) {
                        // Check conditions
                        if (c.immuneToEffects || !matchesCardFilter(c, effect.conditions)) return;

                        if (passive === 'BARRIER') {
                            c.hasBarrier = true;
                            count++;
                        } else {
                            if (!c.passiveAbilities) c.passiveAbilities = [];
                            if (!c.passiveAbilities.includes(passive)) {
                                c.passiveAbilities.push(passive);
                                count++;
                                if (passive === 'STORM' || passive === 'RUSH') {
                                    c.canAttack = hasAttacksLeft(c);
                                }
                            }
                        }
                    }
                });
                if (count > 0) {
                    newState.logs.push(`他の味方フォロワー${count}体に ${getPassiveJapaneseName(passive)} を付与した`);
                }
            }
            break;
        }
        case 'BUFF_STATS': {
            const attackBuff = effect.value || 0;
            const healthBuff = effect.value2 || 0;

            if (effect.targetType === 'SELF') {
                // このフォロワー自身（〈晩酌〉ウララ）
                const c = newState.players[sourcePlayerId].board.find(card => card?.instanceId === sourceCard.instanceId);
                if (c) {
                    if (!c.baseAttack) c.baseAttack = c.attack || 0;
                    if (!c.baseHealth) c.baseHealth = c.health || 0;
                    const beforeAtk = c.currentAttack;
                    const beforeHp = c.currentHealth;
                    c.attack = (c.attack || 0) + attackBuff;
                    c.currentAttack = (c.currentAttack || 0) + attackBuff;
                    c.health = (c.health || 0) + healthBuff;
                    c.maxHealth = (c.maxHealth || 0) + healthBuff;
                    c.currentHealth = (c.currentHealth || 0) + healthBuff;
                    newState.logs.push(`${c.name} は +${attackBuff}/+${healthBuff} された`);
                    recordStatFx(newState, { targetPid: sourcePlayerId, targetInstanceId: c.instanceId, atkDelta: c.currentAttack - beforeAtk, hpDelta: c.currentHealth - beforeHp, reason: 'BUFF_STATS' });
                }
            } else if (effect.targetType === 'ALL_FOLLOWERS') {
                const p = newState.players[sourcePlayerId];
                p.board.forEach(c => {
                    if (c) {
                        // Apply conditions if present
                        if (c.immuneToEffects || !matchesCardFilter(c, effect.conditions)) return;

                        // Track original stats for display purposes
                        if (!c.baseAttack) c.baseAttack = c.attack || 0;
                        if (!c.baseHealth) c.baseHealth = c.health || 0;
                        const beforeAtk = c.currentAttack;
                        const beforeHp = c.currentHealth;

                        c.attack = (c.attack || 0) + attackBuff;
                        c.currentAttack = (c.currentAttack || 0) + attackBuff;
                        c.health = (c.health || 0) + healthBuff;
                        c.maxHealth = (c.maxHealth || 0) + healthBuff;
                        c.currentHealth = (c.currentHealth || 0) + healthBuff;

                        newState.logs.push(`${c.name} は +${attackBuff}/+${healthBuff} された`);
                        recordStatFx(newState, { targetPid: sourcePlayerId, targetInstanceId: c.instanceId, atkDelta: c.currentAttack - beforeAtk, hpDelta: c.currentHealth - beforeHp, reason: 'BUFF_STATS' });
                    }
                });
            } else if (effect.targetType === 'ALL_OTHER_FOLLOWERS') {
                // 自分以外の味方フォロワー全体にバフ
                const p = newState.players[sourcePlayerId];
                p.board.forEach(c => {
                    if (c && c.instanceId !== sourceCard.instanceId) {
                        // Apply conditions if present
                        if (c.immuneToEffects || !matchesCardFilter(c, effect.conditions)) return;

                        // Track original stats for display purposes
                        if (!c.baseAttack) c.baseAttack = c.attack || 0;
                        if (!c.baseHealth) c.baseHealth = c.health || 0;
                        const beforeAtk = c.currentAttack;
                        const beforeHp = c.currentHealth;

                        c.attack = (c.attack || 0) + attackBuff;
                        c.currentAttack = (c.currentAttack || 0) + attackBuff;
                        c.health = (c.health || 0) + healthBuff;
                        c.maxHealth = (c.maxHealth || 0) + healthBuff;
                        c.currentHealth = (c.currentHealth || 0) + healthBuff;

                        newState.logs.push(`${c.name} は +${attackBuff}/+${healthBuff} された`);
                        recordStatFx(newState, { targetPid: sourcePlayerId, targetInstanceId: c.instanceId, atkDelta: c.currentAttack - beforeAtk, hpDelta: c.currentHealth - beforeHp, reason: 'BUFF_STATS' });
                    }
                });
            } else if ((effect.targetType === 'SELECT_FOLLOWER' || effect.targetType === 'SELECT_ALLY_FOLLOWER' || effect.targetType === 'SELECT_OTHER_ALLY_FOLLOWER') && targetId) {
                const targetInfo = getBoardCardById(targetId);
                if (targetInfo) {
                    const { card: c, player: targetOwner } = targetInfo;
                    if (!c.baseAttack) c.baseAttack = (c as any).attack || 0;
                    if (!c.baseHealth) c.baseHealth = (c as any).health || 0;
                    const beforeAtk = c.currentAttack;
                    const beforeHp = c.currentHealth;

                    c.attack = (c.attack || 0) + attackBuff;
                    c.currentAttack = (c.currentAttack || 0) + attackBuff;
                    c.health = (c.health || 0) + healthBuff;
                    c.maxHealth = (c.maxHealth || 0) + healthBuff;
                    c.currentHealth = (c.currentHealth || 0) + healthBuff;

                    newState.logs.push(`${c.name} は +${attackBuff}/+${healthBuff} された`);
                    recordStatFx(newState, { targetPid: targetOwner.id, targetInstanceId: c.instanceId, atkDelta: c.currentAttack - beforeAtk, hpDelta: c.currentHealth - beforeHp, reason: 'BUFF_STATS' });
                }
            } else if (effect.targetType === 'RANDOM_FOLLOWER') {
                // 相手のランダムなフォロワー1体にバフ/デバフ
                const targetBoard = newState.players[opponentId].board;
                const validIndices = targetBoard.map((c, i) => c ? i : -1).filter(i => i !== -1);

                if (validIndices.length > 0) {
                    if (validIndices.length > 1) markSimRandom();
                    // ランダム選択
                    const randomIdx = validIndices[Math.floor(rng() * validIndices.length)];
                    const c = targetBoard[randomIdx]!;
                    if (c.immuneToEffects) break;

                    if (!c.baseAttack) c.baseAttack = c.attack || 0;
                    if (!c.baseHealth) c.baseHealth = c.health || 0;
                    const beforeAtk = c.currentAttack;
                    const beforeHp = c.currentHealth;

                    c.attack = (c.attack || 0) + attackBuff;
                    c.currentAttack = (c.currentAttack || 0) + attackBuff;
                    c.health = (c.health || 0) + healthBuff;
                    c.maxHealth = (c.maxHealth || 0) + healthBuff;
                    c.currentHealth = (c.currentHealth || 0) + healthBuff;

                    // 攻撃力が0未満にならないように
                    if (c.currentAttack < 0) c.currentAttack = 0;
                    if (c.attack && c.attack < 0) c.attack = 0;

                    const buffText = attackBuff >= 0 ? `+${attackBuff}` : `${attackBuff}`;
                    const hpText = healthBuff >= 0 ? `+${healthBuff}` : `${healthBuff}`;
                    newState.logs.push(`${c.name} は ${buffText}/${hpText} された`);
                    recordStatFx(newState, { targetPid: opponentId, targetInstanceId: c.instanceId, atkDelta: c.currentAttack - beforeAtk, hpDelta: c.currentHealth - beforeHp, reason: 'BUFF_STATS' });
                } else {
                    newState.logs.push(`対象となるフォロワーがいません`);
                }
            }
            break;
        }
        // ===== つぶまるデッキ用 新エフェクト =====
        case 'RETURN_TO_HAND_SELF': {
            // 味方フォロワーを手札に戻す（バウンス）
            if ((effect.targetType === 'SELECT_OTHER_ALLY_FOLLOWER' || effect.targetType === 'SELECT_ALLY_FOLLOWER') && targetId) {
                const player = newState.players[sourcePlayerId];
                const idx = player.board.findIndex(c => c?.instanceId === targetId);
                if (idx !== -1 && player.board[idx]) {
                    const card = player.board[idx]!;
                    // BoardCard → Card として手札に戻す（元のカード定義を使用。付いたタグ・能力も元に戻る）
                    {
                        const returnedCard = toReturnedHandCard(card);
                        if (player.hand.length < handLimitOf(player)) {
                            player.hand.push(returnedCard);
                            newState.logs.push(`${card.name} は手札に戻された`);
                        } else {
                            player.graveyard.push(card);
                            newState.logs.push(`${player.name}の手札が上限に達したため、${card.name}は墓地へ送られました`);
                        }
                    }
                    player.board[idx] = null;
                }
            }
            break;
        }
        case 'RECALL_ALLIES': {
            // 自分の他のフォロワーすべてを手札に戻し、戻した数 X だけ自分を強化する。その後、相手のランダムなフォロワー1体に hitDamage を X 回（モウカエル用）
            const player = newState.players[sourcePlayerId];
            let recalled = 0;
            player.board.forEach((card, i) => {
                if (!card || card.instanceId === sourceCard.instanceId || card.immuneToEffects) return;
                if (player.hand.length < handLimitOf(player)) {
                    player.hand.push(toReturnedHandCard(card));
                    newState.logs.push(`${card.name} は手札に戻された`);
                    recalled++;
                } else {
                    player.graveyard.push(card);
                    newState.logs.push(`${player.name}の手札が上限に達したため、${card.name}は墓地へ送られました`);
                }
                player.board[i] = null;
            });
            if (recalled === 0) break;
            const self = player.board.find(c => c?.instanceId === sourceCard.instanceId);
            if (self) {
                const atkUp = recalled * (effect.value ?? 0), hpUp = recalled * (effect.value2 ?? 0);
                if (!self.baseAttack && self.baseAttack !== 0) self.baseAttack = self.attack || 0;
                self.currentAttack += atkUp;
                self.currentHealth += hpUp;
                self.maxHealth += hpUp;
                newState.logs.push(`${self.name} は +${atkUp}/+${hpUp} された`);
                recordStatFx(newState, { targetPid: sourcePlayerId, targetInstanceId: self.instanceId, atkDelta: atkUp, hpDelta: hpUp, reason: 'BUFF_STATS' });
            }
            queueRandomHits(effect.hitDamage ?? 0, recalled);
            break;
        }
        case 'RANDOM_DAMAGE_BY_ALLIES':
            // 相手のランダムなフォロワー1体に value ダメージを、自分の場のフォロワーの数（自身を含む）だけ行う（ノリノリス用）
            queueRandomHits(effect.value ?? 0, newState.players[sourcePlayerId].board.filter(Boolean).length);
            break;
        case 'PP_RESTORE': {
            // PP回復
            const amount = effect.value || 0;
            const player = newState.players[sourcePlayerId];
            player.pp = Math.min(player.maxPp, player.pp + amount);
            newState.logs.push(`${player.name} のPPが ${amount} 回復した`);
            break;
        }
        case 'RECOVER_SEP': {
            // 超進化権（SEP）回復（上限2）
            const amount = effect.value || 1;
            const player = newState.players[sourcePlayerId];
            const before = player.sep;
            player.sep = Math.min(2, player.sep + amount);
            const recovered = player.sep - before;
            if (recovered > 0) {
                newState.logs.push(`${player.name} の超進化権が ${recovered} 回復した`);
            }
            break;
        }
        case 'DRAW_UNTIL': {
            // 手札がN枚になるまでドロー（value が無ければ手札の最大枚数まで。belowHandLimit はそこから引く枚数）
            const player = newState.players[sourcePlayerId];
            const targetCount = effect.value ?? handLimitOf(player) - (effect.belowHandLimit ?? 0);
            let drawn = 0;
            while (player.hand.length < targetCount) {
                if (player.deck.length === 0) {
                    loseByDeckOut(newState, sourcePlayerId);
                    break;
                }
                const c = player.deck.pop();
                if (c) {
                    markSimRandom();
                    player.hand.push(c);
                    drawn++;
                }
            }
            if (drawn > 0) {
                newState.logs.push(`${player.name} は手札が${targetCount}枚になるまで${drawn}枚ドローした`);
            }
            break;
        }
        case 'REDUCE_ALL_HAND_COST': {
            // 手札のすべてのカードのコストを減少
            const reduction = effect.value || 1;
            const minCost = effect.minCost ?? 0;
            const player = newState.players[sourcePlayerId];
            player.hand = player.hand.map((card: any) => {
                // minCost制限は「この効果で下がった結果」に対してのみ適用
                // 元々minCost以下のカードはコスト変更しない
                if (minCost > 0 && card.cost <= minCost) return card;
                const newCost = Math.max(minCost, card.cost - reduction);
                if (newCost === card.cost) return card;
                return { ...card, cost: newCost, baseCost: newCost };
            });
            newState.logs.push(`${player.name} の手札のすべてのカードのコストを-${reduction}した`);
            break;
        }
        case 'TRANSFORM': {
            // 相手のフォロワーを別のカードに変化させる（SELECT_FOLLOWER は選んだ 1 体、それ以外はランダムに value 体）
            const count = effect.value || 1;
            const transformCardId = effect.targetCardId;
            const template = MOCK_CARDS.find(c => c.id === transformCardId);
            if (!template) break;

            const targetPid = effect.targetType === 'SELF' ? sourcePlayerId : opponentId;
            const targetBoard = newState.players[targetPid].board;

            // ランダムな対象を選択
            const selected = effect.targetType === 'SELECT_FOLLOWER';
            const validIndices = targetBoard.map((c, i) => c && (!selected || c.instanceId === targetId) && !(effect.skipSameCard && defIdOf(c) === transformCardId) ? i : -1).filter(i => i !== -1);
            if (validIndices.length > count) markSimRandom();
            // Shuffle
            for (let i = validIndices.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [validIndices[i], validIndices[j]] = [validIndices[j], validIndices[i]];
            }
            const targets = validIndices.slice(0, count);

            targets.forEach(idx => {
                const oldCard = targetBoard[idx];
                if (oldCard && !oldCard.immuneToEffects) {
                    const transformed: BoardCard = {
                        ...template,
                        instanceId: `transform_${newState.rngSeed}_${Math.floor(rng() * 1000)}_${idx}`,
                        transformedFrom: { id: oldCard.instanceId, image: (oldCard.hasEvolved && oldCard.evolvedImageUrl) || oldCard.imageUrl },
                        currentAttack: template.attack || 0,
                        currentHealth: template.health || 1,
                        maxHealth: template.health || 1,
                        canAttack: false,
                        attacksMade: 0,
                        turnPlayed: newState.turnCount,
                        hasBarrier: template.passiveAbilities?.includes('BARRIER') ?? false,
                        passiveAbilities: template.passiveAbilities ? [...template.passiveAbilities] : [],
                        hadStealth: false
                    };
                    newState.logs.push(`${oldCard.name} は ${template.name} に変化した！`);
                    targetBoard[idx] = transformed;
                }
            });
            break;
        }
        case 'GRANT_LEADER_EFFECT': {
            // リーダーに永続効果を付与
            const player = newState.players[sourcePlayerId];
            const effectId = effect.conditions?.effectId;
            if (effectId) {
                if (!player.leaderEffects) player.leaderEffects = [];
                // 重複チェック
                if (!player.leaderEffects.find(e => e.id === effectId)) {
                    const desc = LEADER_EFFECT_TEXT[effectId] ?? '';
                    // 新しい配列にする（前の状態と配列を共有しているので、書き換えない）
                    player.leaderEffects = [...player.leaderEffects, { id: effectId, description: desc }];
                    newState.logs.push(`${player.name} のリーダーは「${desc}」を得た！`);

                    // hamuchan_storm: 場に既にいるハムチャンにも疾走を付与
                    if (effectId === 'hamuchan_storm') {
                        player.board.forEach(c => {
                            if (c && defIdOf(c) === 'TOKEN_HAMUCHAN' && !c.passiveAbilities?.includes('STORM')) {
                                if (!c.passiveAbilities) c.passiveAbilities = [];
                                c.passiveAbilities.push('STORM');
                                c.canAttack = hasAttacksLeft(c);
                                newState.logs.push(`${c.name} は[疾走]を得た！`);
                            }
                        });
                    }
                }
            }
            break;
        }
        case 'COMBO_BUFF_SELF': {
            // コンボ数 × value / value2 のバフを自分に付与（つぶまる(真の姿) は攻撃力だけ、激オコジョ は体力も）
            const player = newState.players[sourcePlayerId];
            const comboCount = player.comboCount; // 現在のコンボカウント（このカード含む）
            const boardCard = player.board.find(c => c?.instanceId === (sourceCard as BoardCard).instanceId);
            if (boardCard && comboCount > 0) {
                const atkUp = comboCount * (effect.value ?? 1), hpUp = comboCount * (effect.value2 ?? 0);
                boardCard.currentAttack += atkUp;
                boardCard.currentHealth += hpUp;
                boardCard.maxHealth += hpUp;
                if (!boardCard.baseAttack && boardCard.baseAttack !== 0) boardCard.baseAttack = boardCard.attack || 0;
                newState.logs.push(`${boardCard.name} はコンボ${comboCount}で+${atkUp}/+${hpUp}された！`);
                recordStatFx(newState, { targetPid: sourcePlayerId, targetInstanceId: boardCard.instanceId, atkDelta: atkUp, hpDelta: hpUp, reason: 'COMBO' });
            }
            break;
        }
        case 'RANDOM_DAMAGE_BY_HAND': {
            // 手札の枚数分、ランダムな相手フォロワー1体に1ダメージ（ツライオン進化時）
            const damage = effect.value || 1;
            const player = newState.players[sourcePlayerId];
            const handCount = player.hand.length;
            const targetPid = effect.targetType === 'SELF' ? sourcePlayerId : opponentId;
            const targetBoard = newState.players[targetPid].board;

            for (let i = 0; i < handCount; i++) {
                const validIndices = targetBoard.map((c, idx) => c ? idx : -1).filter(idx => idx !== -1);
                if (validIndices.length === 0) break;
                if (validIndices.length > 1) markSimRandom();
                const randomIdx = Math.floor(rng() * validIndices.length);
                const target = targetBoard[validIndices[randomIdx]];
                if (target) {
                    if (target.hasBarrier && !target.immuneToEffects) {
                        target.hasBarrier = false;
                        newState.logs.push(`${target.name} のバリアがダメージを無効化しました`);
                    } else {
                        applyFollowerDamage(target, damage, newState.logs, dealt => `${sourceCard.name} は ${target.name} に ${dealt} ダメージを与えました`);
                    }
                    if (target.currentHealth <= 0) {
                        target.currentHealth = 0;
                        triggerLastWord(target, targetPid);
                        newState.players[targetPid].graveyard.push(target);
                        targetBoard[validIndices[randomIdx]] = null;
                        newState.logs.push(`${target.name} は破壊されました`);
                    }
                }
            }
            if (handCount > 0) {
                newState.logs.push(`${sourceCard.name} は手札${handCount}枚分のダメージを与えた`);
            }
            break;
        }
    }

    return newState;
}

const recalculateCosts = (state: GameState): GameState => {
    // Helper to recalculate costs for a player
    const updatePlayerCosts = (player: Player) => {
        // Check for Senka (on board) -> Savings Effect
        // Condition: "Senka" on board. 
        // Note: Checking by ID string loosely to catch evolved versions if needed, but ID usually persists.
        // Or check name? Name persists.
        // 元の盞華だけ（名前で見ると二つ名版の〈拳聖〉盞華・〈号令〉盞華でも軽減が出てしまう）
        const hasSenka = hasSenkaAura(player);

        const newHand = player.hand.map(c => {
            const base = c.baseCost !== undefined ? c.baseCost : c.cost;
            let current = base;

            // Apply Senka (Knuckler Cost -2)
            if (hasSenka && c.tags?.includes('Knuckler')) {
                current = Math.max(0, base - 2);
            }

            if (c.cost !== current) {
                return { ...c, cost: current, baseCost: base };
            }
            return c;
        });

        return { ...player, hand: newHand };
    };

    return {
        ...state,
        players: {
            p1: updatePlayerCosts(state.players.p1),
            p2: updatePlayerCosts(state.players.p2)
        }
    };
};

// 手札で働く効果: 状態の変化を検知して手札カードのコストを減少させる
const applyHandEffects = (prevState: GameState, newState: GameState): GameState => {
    for (const pid of ['p1', 'p2'] as const) {
        const prevPlayer = prevState.players[pid];
        const newPlayer = newState.players[pid];
        const oppPid = pid === 'p1' ? 'p2' : 'p1';
        const prevOpp = prevState.players[oppPid];
        const newOpp = newState.players[oppPid];

        // ON_ENEMY_FOLLOWER_DESTROY: 相手のフォロワーが破壊された数をカウント
        const prevOppFollowerIds = new Set(prevOpp.board.filter(c => c).map(c => c!.instanceId));
        const newOppFollowerIds = new Set(newOpp.board.filter(c => c).map(c => c!.instanceId));
        let enemyDestroyed = 0;
        prevOppFollowerIds.forEach(id => {
            if (!newOppFollowerIds.has(id)) enemyDestroyed++;
        });

        // ON_ALLY_LEAVE_BOARD: 味方フォロワーが場から離れた数をカウント
        const prevAllyFollowerIds = new Set(prevPlayer.board.filter(c => c).map(c => c!.instanceId));
        const newAllyFollowerIds = new Set(newPlayer.board.filter(c => c).map(c => c!.instanceId));
        let allyLeft = 0;
        prevAllyFollowerIds.forEach(id => {
            if (!newAllyFollowerIds.has(id)) allyLeft++;
        });

        // 手札で働く効果を適用。出来事の直前から手札にいた個体だけ（自分が場から戻った・引いたばかりのカードは数えない）
        if (enemyDestroyed > 0 || allyLeft > 0) {
            const prevHandIds = new Set(prevPlayer.hand.map(c => c.instanceId).filter(Boolean));
            let handChanged = false;
            const nextLogs: string[] = [];
            const nextHand = newPlayer.hand.map((handCard: any) => {
                if (!handCard.handEffect) return handCard;
                if (!handCard.instanceId || !prevHandIds.has(handCard.instanceId)) return handCard;
                const he = handCard.handEffect;
                if (he.effect !== 'COST_REDUCTION') return handCard;

                let reductions = 0;
                if (he.trigger === 'ON_ENEMY_FOLLOWER_DESTROY' && enemyDestroyed > 0) {
                    reductions = enemyDestroyed;
                } else if (he.trigger === 'ON_ALLY_LEAVE_BOARD' && allyLeft > 0) {
                    reductions = allyLeft;
                }

                if (reductions > 0) {
                    const totalReduction = he.value * reductions;
                    const newCost = Math.max(0, handCard.cost - totalReduction);
                    if (newCost !== handCard.cost) {
                        handChanged = true;
                        nextLogs.push(`${handCard.name} のコストが${handCard.cost - newCost}下がった（手札で働く）`);
                        return { ...handCard, cost: newCost, baseCost: newCost };
                    }
                }
                return handCard;
            });
            if (handChanged) {
                newState = {
                    ...newState,
                    players: {
                        ...newState.players,
                        [pid]: { ...newPlayer, hand: nextHand },
                    },
                    logs: engineSimulationMode ? [] : [...newState.logs, ...nextLogs],
                };
            }
        }
    }
    return newState;
};

let engineSimulationMode = false;
let engineSimulationRandomHit = false;
const simRandomPendingEffects = new WeakSet<object>();
const markSimRandom = (): void => {
    if (engineSimulationMode) engineSimulationRandomHit = true;
};
export interface SimulationStateSnapshot {
    enabled: boolean;
    randomHit: boolean;
}
/** 仮想実行モードへ入り、直前のモードとランダム検知フラグをスナップショットで返す（try/finally で restoreSimulationMode を呼ぶこと） */
export function enterSimulationMode(enabled = true): SimulationStateSnapshot {
    const snap: SimulationStateSnapshot = { enabled: engineSimulationMode, randomHit: engineSimulationRandomHit };
    engineSimulationMode = enabled;
    if (enabled) engineSimulationRandomHit = false;
    return snap;
}
/** enterSimulationMode で保存したモードとランダム検知フラグを復元する */
export function restoreSimulationMode(snap: SimulationStateSnapshot): void {
    engineSimulationMode = snap.enabled;
    engineSimulationRandomHit = snap.randomHit;
}
/** AI 探索などの仮想実行中のみログ配列のコピーを止める（直前の値を返すので try/finally で復元すること） */
export function setEngineSimulationMode(enabled: boolean): boolean {
    const prev = engineSimulationMode;
    engineSimulationMode = enabled;
    return prev;
}
/** 仮想実行中の非決定性（ランダム対象選択・ドロー）フラグをリセット */
export function resetSimulationRandomFlag(): void {
    engineSimulationRandomHit = false;
}
/** 仮想実行中にランダム対象選択・ドローが起きたかを読み取ってリセット */
export function consumeSimulationRandomFlag(): boolean {
    const hit = engineSimulationRandomHit;
    engineSimulationRandomHit = false;
    return hit;
}

/** 複数対象のシャッフルで非決定性が生じるか（対象数超過、または破壊・ダメージの順序依存ラストワードあり） */
function isMultiTargetShuffleRandom(
    effectType: AbilityEffect['type'],
    board: (BoardCard | null)[],
    validIndices: number[],
    count: number
): boolean {
    if (validIndices.length > count) return true;
    if (validIndices.length > 1 && (effectType === 'RANDOM_DESTROY' || effectType === 'RANDOM_DAMAGE')) {
        return validIndices.some(idx => !!board[idx]?.triggers?.some(t => t.trigger === 'LAST_WORD'));
    }
    return false;
}

/** 攻撃力（今の値）が最も高いフォロワー。同じ値なら全員。効果を受けない物（超進化した〈ゴッド〉あじゃ）も、隠密・オーラも外さない */
export function highestAttackFollowers(board: readonly (BoardCard | null)[]): BoardCard[] {
    const followers = board.filter((c): c is BoardCard => !!c);
    const top = Math.max(...followers.map(c => c.currentAttack));
    return followers.filter(c => c.currentAttack === top);
}

/** 攻撃合法性の単一判定（エンジン・AI 探索・再評価で共用） */
export function canFollowerAttackTarget(
    state: GameState,
    attackerPlayerId: string,
    attacker: BoardCard | null | undefined,
    targetIsLeader: boolean,
    targetIndex: number
): boolean {
    if (!attacker || !attacker.canAttack || !hasAttacksLeft(attacker)) return false;
    const defPlayer = state.players[getOpponentId(attackerPlayerId)];
    if (!defPlayer) return false;
    const targetCard = targetIsLeader ? null : defPlayer.board[targetIndex];
    if (!targetIsLeader) {
        if (!targetCard) return false;
        if (targetCard.passiveAbilities?.includes('STEALTH')) return false;
    }
    const hasTargetableWard = defPlayer.board.some(c =>
        c &&
        c.passiveAbilities?.includes('WARD') &&
        !c.passiveAbilities?.includes('STEALTH')
    );
    const attackerIgnoresWard = !!(attacker.passiveAbilities?.includes('STEALTH') || attacker.hadStealth);
    if (hasTargetableWard && !attackerIgnoresWard) {
        if (targetIsLeader) return false;
        if (!targetCard?.passiveAbilities?.includes('WARD')) return false;
    }
    const hasRush = !!attacker.passiveAbilities?.includes('RUSH');
    const hasStorm = !!attacker.passiveAbilities?.includes('STORM');
    if (hasRush && !hasStorm && targetIsLeader && attacker.turnPlayed === state.turnCount) {
        return false;
    }
    return true;
}

// Wrapper for Reducer to apply constraints (costs)
// 勝敗が決まった後は受けない操作（状態の写し・やり直しの準備は受ける）
const ACTIONS_AFTER_GAME_OVER_REJECTED: ReadonlySet<GameAction['type']> = new Set(['PLAY_CARD', 'ATTACK', 'EVOLVE', 'RESOLVE_EFFECT', 'END_TURN', 'CONCEDE', 'TOGGLE_EXTRA_PP']);

export const gameReducer = (state: GameState, action: GameAction & { isRemote?: boolean }): GameState => {
    if (state.winnerId && ACTIONS_AFTER_GAME_OVER_REJECTED.has(action.type)) {
        console.warn('[Engine] Ignoring action after the game ended', action.type);
        return state;
    }
    if (action.type === 'END_TURN' && action.playerId !== state.activePlayerId) {
        console.warn('[Engine] Ignoring END_TURN outside the active turn', {
            player: action.playerId, active: state.activePlayerId, turn: state.turnCount, remote: action.isRemote === true
        });
        return state;
    }
    if (action.type === 'END_TURN' && state.pendingEffects.length > 0 && !state.winnerId) {
        // A timer can end a turn while animations are still resolving the queue.
        for (let count = 0; state.pendingEffects.length && !state.winnerId && count < 128; count++) {
            const next = state.pendingEffects[0];
            state = gameReducer(state, { type: 'RESOLVE_EFFECT', playerId: next.sourcePlayerId, payload: {} });
        }
        if (state.winnerId) return state;
        if (state.pendingEffects.length) {
            console.warn('[Engine] Effect chain exceeded the turn limit', state.turnCount);
            state = { ...state, pendingEffects: [] };
        }
    }
    // 写し（ホストの状態）は計算し終えた物なので、手札で働く効果・コストの計算をもう一度かけない（かけるとコストが二重に下がる）
    if (action.type === 'SYNC_STATE') {
        const synced = internalGameReducer(state, action);
        return { ...synced, lastHash: calculateStateHash(synced) };
    }
    let newState = internalGameReducer(state, action);
    newState = applyHandEffects(state, newState); // 手札で働く効果
    newState = recalculateCosts(newState);
    if (engineSimulationMode) newState.logs = [];
    newState.lastHash = calculateStateHash(newState);
    return newState;
};

const internalGameReducer = (state: GameState, action: GameAction): GameState => {
    console.log(`[Reducer] Action: ${action.type}, isRemote: ${(action as any).isRemote}`);
    // CRITICAL: Deep copy state to prevent mutations
    // NOTE: passiveAbilities配列もディープコピーしてReactの変更検知を確実にする
    let newState = {
        ...state,
        players: {
            p1: {
                ...state.players.p1,
                hand: [...state.players.p1.hand],
                deck: [...state.players.p1.deck],
                board: state.players.p1.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : []
                } : null),
                graveyard: [...state.players.p1.graveyard]
            },
            p2: {
                ...state.players.p2,
                hand: [...state.players.p2.hand],
                deck: [...state.players.p2.deck],
                board: state.players.p2.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : []
                } : null),
                graveyard: [...state.players.p2.graveyard]
            }
        },
        logs: engineSimulationMode ? [] : [...(state.logs || [])]
    } as GameState;  // Type assertion to preserve GameState type

    const rng = createRNG(newState.rngSeed || 999);
    newState.rngSeed = Math.floor(rng() * 1000000);

    switch (action.type) {
        case 'START_GAME':
            return state;

        case 'END_TURN': {
            const activePlayerId = state.activePlayerId;
            const currentPlayer = newState.players[activePlayerId];

            // エクストラPPは使う優先度が最低: 有効にしたまま +1 分を払わずに終えたターンは回数を減らさない
            // （使用済みになるのは PLAY_CARD で基本の PP を超えて払った時だけ）
            if (currentPlayer.extraPpActive) {
                currentPlayer.extraPpActive = false;
                currentPlayer.pp = Math.max(0, currentPlayer.pp - 1); // 払わなかった +1 を戻す
            }

            // コンボカウンターリセット（ターン終了時）
            currentPlayer.comboCount = 0;

            // リーダー効果「自分のターン終了時に1ダメージを受ける」（幻影の陣）。倒れたらターンを渡さずに終わる
            if (hasLeaderEffect(currentPlayer, 'end_turn_self_damage')) {
                dealLeaderDamage(newState, currentPlayer, activePlayerId, 1, 'リーダー効果', { selfInflicted: true });
                if (newState.winnerId) return newState;
            }

            // Trigger END_OF_TURN effects
            const newPendingEffects = [...(newState.pendingEffects || [])];
            // リーダースキル（あじゃ）: ターン終了時の回復。回復の演出と「回復するたび」を動かすため、カードの効果と同じ列に積む
            if (healsAtTurnEnd(currentPlayer)) {
                newState.logs.push(`${currentPlayer.name} のリーダースキル！`);
                newPendingEffects.push({ sourceCard: LEADER_SKILL_SOURCE, effect: { type: 'HEAL_LEADER', value: 1, targetType: 'SELF' }, sourcePlayerId: activePlayerId });
            }
            currentPlayer.board.forEach(c => {
                if (c && c.triggers) {
                    c.triggers.filter(t => t.trigger === 'END_OF_TURN').forEach(t => {
                        t.effects.forEach(e => {
                            newPendingEffects.push({
                                sourceCard: c,
                                effect: e,
                                sourcePlayerId: activePlayerId
                            });
                        });
                    });
                }
            });

            const nextPlayerId = getOpponentId(activePlayerId);
            const nextPlayer = newState.players[nextPlayerId];

            // Trigger START_OF_TURN effects for next player (before PP/draw)
            nextPlayer.board.forEach((c, idx) => {
                if (c && c.triggers) {
                    c.triggers.filter(t => t.trigger === 'START_OF_TURN').forEach(t => {
                        t.effects.forEach(e => {
                            if (e.type === 'DESTROY_SELF') {
                                // Immediate self-destruction
                                if (c) {
                                    newState.players[nextPlayerId].graveyard.push(c);
                                    newState.players[nextPlayerId].board[idx] = null;
                                    newState.logs.push(`${c.name} は破壊されました`);
                                }
                            } else {
                                newPendingEffects.push({
                                    sourceCard: c,
                                    effect: e,
                                    sourcePlayerId: nextPlayerId
                                });
                            }
                        });
                    });
                }
            });
            // Clean up null slots from START_OF_TURN destructions
            newState.players[nextPlayerId].board = newState.players[nextPlayerId].board.filter(Boolean) as (BoardCard | null)[];

            // PP Logic: Max 10. Increment by 1.
            nextPlayer.maxPp = Math.min(10, nextPlayer.maxPp + 1);
            nextPlayer.pp = nextPlayer.maxPp;

            if (nextPlayer.deck.length === 0) {
                loseByDeckOut(newState, nextPlayerId);
            } else {
                const drawnCard = nextPlayer.deck.pop();
                if (drawnCard) {
                    if (nextPlayer.hand.length < handLimitOf(nextPlayer)) {
                        nextPlayer.hand.push(drawnCard);
                    } else {
                        nextPlayer.graveyard.push(drawnCard);
                        newState.logs.push(`${nextPlayer.name}の手札が上限に達したため、${drawnCard.name}は墓地へ送られました`);
                    }
                }
            }

            // Reset Board Attack Status (召喚酔い解除)
            // turnPlayed を -1 に設定することで、このターンに召喚されていないことを示す
            // これにより、相手のターン中に召喚されたカードも自分のターン開始時に攻撃可能になる
            nextPlayer.board = nextPlayer.board.filter(Boolean);
            nextPlayer.board.forEach(c => {
                if (c) {
                    c.canAttack = true;
                    c.attacksMade = 0; // Reset attacksMade for DOUBLE_ATTACK
                    c.turnPlayed = -1; // Mark as not played this turn (summoning sickness cleared)
                }
            });

            // Reset Evolution Rights
            nextPlayer.canEvolveThisTurn = true;

            newState.activePlayerId = nextPlayerId;
            newState.pendingEffects = newPendingEffects;

            // Turn Count: Increment when returning to the FIRST player (Round Logic)
            // This ensures turnCount represents the actual turn number for both players
            if (nextPlayerId === state.firstPlayerId) {
                newState.turnCount += 1;
            }

            newState.logs.push(`ターン ${newState.turnCount} - ${nextPlayer.name} のターン`);
            applyTurnStartSkill(nextPlayer, newState.turnCount, newState.logs);
            return newState;
        }

        // 降参処理
        case 'CONCEDE': {
            const concedingPlayerId = action.playerId;
            const concedingPlayer = newState.players[concedingPlayerId];

            // 防御的チェック: プレイヤーが存在しない場合は無視
            if (!concedingPlayer) {
                console.warn(`[Engine] CONCEDE: Unknown playerId: ${concedingPlayerId}. Ignoring.`);
                return state;
            }

            // 既にゲーム終了している場合は無視（通常決着後に遅延到着した降参で winReason を上書きしない）
            if (state.phase === 'GAME_OVER' || state.winnerId) {
                console.warn(`[Engine] CONCEDE: Game already over. Ignoring.`);
                return state;
            }

            const opponentId = getOpponentId(concedingPlayerId);

            newState.phase = 'GAME_OVER';
            newState.winnerId = opponentId;
            newState.winReason = 'SURRENDER';
            newState.logs.push(`${concedingPlayer.name} が降参しました`);

            console.log(`[Engine] CONCEDE: ${concedingPlayerId} surrendered. Winner: ${opponentId}`);
            return newState;
        }

        case 'RESOLVE_EFFECT': {
            if (!newState.pendingEffects || newState.pendingEffects.length === 0) return newState;

            // Immutable: Create new array without first element
            const [currentEffect, ...remainingEffects] = newState.pendingEffects;

            console.log(`[Engine] RESOLVE_EFFECT: Processing ${currentEffect.effect.type} from ${currentEffect.sourceCard.name}. Remaining: ${remainingEffects.length}`);

            const targetId = action.payload?.targetId || currentEffect.targetId;

            const precalcWasRandom = engineSimulationMode && simRandomPendingEffects.has(currentEffect);
            let processedState = processSingleEffect(
                newState,
                currentEffect.sourcePlayerId,
                currentEffect.sourceCard,
                currentEffect.effect,
                targetId,
                (currentEffect as any).targetIds,
                precalcWasRandom
            );

            // processSingleEffect内でラストワード等の新しい効果が追加された可能性がある
            // それらを残りの効果の後に追加する
            const newlyAddedEffects = (processedState.pendingEffects || []).filter(
                e => !newState.pendingEffects?.includes(e)
            );
            const finalPendingEffects = [...remainingEffects, ...newlyAddedEffects];

            console.log(`[Engine] RESOLVE_EFFECT done. Remaining: ${remainingEffects.length}, NewlyAdded: ${newlyAddedEffects.length}, Final: ${finalPendingEffects.length}`);

            // Cleanup null board slots if no effects remain
            if (finalPendingEffects.length === 0) {
                Object.values(processedState.players).forEach(p => {
                    p.board = p.board.filter(Boolean);
                });
            }

            // Return completely new state object with updated pendingEffects
            return {
                ...processedState,
                pendingEffects: finalPendingEffects
            };
        }

        case 'PLAY_CARD': {
            // Skip activePlayerId check for remote actions (already validated on sender side)
            if (!(action as any).isRemote && newState.activePlayerId !== action.playerId) return newState;

            const { cardIndex, targetId, instanceId } = action.payload;

            // 1. Create Fully Independent Copies (Like ATTACK)
            const p1 = { ...newState.players.p1, hand: [...newState.players.p1.hand], deck: [...newState.players.p1.deck], board: [...newState.players.p1.board], graveyard: [...newState.players.p1.graveyard] };
            const p2 = { ...newState.players.p2, hand: [...newState.players.p2.hand], deck: [...newState.players.p2.deck], board: [...newState.players.p2.board], graveyard: [...newState.players.p2.graveyard] };

            const player = action.playerId === 'p1' ? p1 : p2;

            console.log(`[Engine] PLAY_CARD: playerId=${action.playerId}, cardIndex=${cardIndex}, instanceId=${instanceId}, handLength=${player.hand.length}, isRemote=${(action as any).isRemote}`);
            console.log(`[Engine] PLAY_CARD: hand cards:`, player.hand.map(c => `${c.name}(${c.instanceId})`));

            // Find the actual index using instanceId (more reliable when hand changes)
            let actualCardIndex = cardIndex;
            if (instanceId) {
                const foundIndex = player.hand.findIndex(c => c.instanceId === instanceId);
                if (foundIndex >= 0) {
                    actualCardIndex = foundIndex;
                    console.log(`[Engine] PLAY_CARD: Using instanceId ${instanceId}, found at index ${foundIndex} (was ${cardIndex})`);
                } else {
                    console.log(`[Engine] PLAY_CARD: instanceId ${instanceId} not found in hand!`);
                    return newState;
                }
            }

            if (actualCardIndex < 0 || actualCardIndex >= player.hand.length) {
                console.log(`[Engine] PLAY_CARD: Invalid cardIndex! Returning unchanged state.`);
                return newState;
            }
            const card = player.hand[actualCardIndex];
            const choice = action.payload.choice;
            if (card.playChoices) {
                if (typeof choice !== 'number' || !Number.isInteger(choice) || choice < 1 || choice > card.playChoices.length) return state;
            } else if (choice != null) return state; // PeerJS は選択のない通常カードの undefined を null に変換する

            // 対象・PP・盤面空き・requireTarget を、ログ追加・PP消費・乱数進行の前に検証する
            if (player.pp < card.cost) return state;
            const actualBoardCount = player.board.filter(c => c !== null).length;
            if (card.type === 'FOLLOWER' && actualBoardCount >= MAX_BOARD_SIZE) return state;
            if (!(action as any).isRemote && !canPlayCard(state, action.playerId, card)) return state;
            const chosen = chosenTargetIds(action.payload);
            if (!isValidPlayTargets(state, action.playerId, card, chosen, choice)) {
                console.warn('[Engine] PLAY_CARD rejected: invalid targets', chosen);
                return state;
            }

            let targetName = choice ? '（選択 ' + choice + '）' : '';
            if (targetId) {
                const opponentPlayer = action.playerId === 'p1' ? p2 : p1;
                const targetC = opponentPlayer.board.find(c => c?.instanceId === targetId);
                if (targetC) targetName = ` (対象: ${targetC.name})`;
            }
            newState.logs.push(`${player.name} は ${card.name} をプレイしました${targetName}`);

            // Pay Cost
            const ppBeforeCost = player.pp;
            player.pp -= card.cost;

            // エクストラPP消費チェック: エクストラPPがアクティブで、通常PPだけでは払えなかった場合
            // つまり、エクストラPP分（+1）を使った場合は使用済みフラグを立てる
            if (player.extraPpActive) {
                // エクストラPP有効化前の実PP = ppBeforeCost - 1
                const normalPpBefore = ppBeforeCost - 1;

                // エクストラPP分を使用した = 通常PPだけでは足りなかった
                if (normalPpBefore < card.cost) {
                    // エクストラPPを消費した！使用済みフラグを立てる
                    const isSecondPlayer = player.id !== state.firstPlayerId;
                    if (isSecondPlayer) {
                        if (newState.turnCount <= 5) {
                            player.extraPpUsedEarly = true;
                        } else {
                            player.extraPpUsedLate = true;
                        }
                    }
                    player.extraPpActive = false;
                    // PPを0にする（マイナスにならないように）
                    if (player.pp < 0) {
                        player.pp = 0;
                    }
                    console.log('[Engine] PLAY_CARD: Extra PP consumed, marked as used');
                    // エクストラPPを実際に消費した時にログを表示
                    newState.logs.push(`${player.name} がエクストラPPを使用！`);
                }
            }
            player.hand.splice(actualCardIndex, 1);

            // コンボカウンター更新（カードをプレイした枚数）
            player.comboCount = (player.comboCount || 0) + 1;

            let sourceCard: BoardCard | Card = card;
            if (card.type === 'FOLLOWER') {
                const newFollower: BoardCard = {
                    ...card,
                    instanceId: action.payload.instanceId || `inst_${newState.rngSeed}_${Math.floor(rng() * 1000)}`,
                    currentAttack: card.attack || 0,
                    currentHealth: card.health || 0,
                    maxHealth: card.health || 0,
                    canAttack: false,
                    hasEvolved: false,
                    attacksMade: 0,
                    turnPlayed: newState.turnCount,
                    // NOTE: undefinedではなくfalse/[]で初期化し、React再レンダリング時のプロパティ不在による問題を回避
                    hasBarrier: card.passiveAbilities?.includes('BARRIER') ?? false,
                    passiveAbilities: card.passiveAbilities ? [...card.passiveAbilities] : [],
                    hadStealth: card.passiveAbilities?.includes('STEALTH') ?? false // 隠密を持っていた場合、守護無視効果を永続化
                };
                delete newFollower.selfEvolved; // 手札に戻ったカードを出し直した時に、進化の演出が残らないように
                if (card.passiveAbilities?.includes('STORM') || card.passiveAbilities?.includes('RUSH')) {
                    newFollower.canAttack = true;
                }

                // 場に出た時の共通の処理（盞華のナックラーに疾走・ハムチャンの疾走）
                applyEnterBoardEffects(newState, player, newFollower);

                player.board.push(newFollower);
                sourceCard = newFollower;

                // 元の盞華がプレイされた時、既存の味方ナックラーすべてに疾走を付与（常在効果。二つ名版には無い）
                if (defIdOf(newFollower) === SENKA_AURA_ID) {
                    player.board.forEach(boardCard => {
                        if (boardCard && !boardCard.immuneToEffects && boardCard.tags?.includes('Knuckler') && boardCard.instanceId !== newFollower.instanceId) {
                            if (!boardCard.passiveAbilities?.includes('STORM')) {
                                if (!boardCard.passiveAbilities) {
                                    boardCard.passiveAbilities = [];
                                }
                                boardCard.passiveAbilities.push('STORM');
                                boardCard.canAttack = hasAttacksLeft(boardCard);
                                newState.logs.push(`${boardCard.name} は 盞華 の効果で疾走を得た！`);
                            }
                        }
                    });
                }
            } else {
                player.graveyard.push({ ...card, instanceId: `spell_${newState.rngSeed}_${Math.floor(rng() * 1000)}` } as BoardCard);
            }

            // Queue Effects
            const effectsToQueue: AbilityEffect[] = [];
            if (choice && card.playChoices) effectsToQueue.push(...card.playChoices[choice - 1].effects);
            card.triggers?.filter((t: any) => t.trigger === 'FANFARE').forEach((t: any) => effectsToQueue.push(...t.effects));
            if (card.triggerAbilities?.FANFARE) {
                effectsToQueue.push(card.triggerAbilities.FANFARE);
            }

            // 対象検証はプレイ確定前に実施済み。ここでは targetSlot 順に pendingEffects へ渡す
            const chosenIds: string[] = Array.isArray(chosen) ? chosen : [];

            let newPendingEffects = [...(newState.pendingEffects || [])];
            effectsToQueue.forEach(e => {
                // 使用したスペルや後続の墓地追加を数えず、演出と通信にも確定したダメージを渡す。
                if (e.graveyardOverride && state.players[action.playerId].graveyard.length >= e.graveyardOverride.min) {
                    e = { ...e, value: e.graveyardOverride.value };
                }
                // Check Conditions（出した時に判定する条件: ターン・コンボ・連携。残夢は解決の直前に processSingleEffect で判定）
                if (!queueConditionsMet(e, newState, player, sourceCard.instanceId)) return;

                // Resolution of RANDOM targets for visualization
                let resolvedTargetIds: string[] | undefined = undefined;
                let precalcRandom = false;

                if (e.targetType === 'HIGHEST_ATTACK_ENEMY_FOLLOWER') {
                    const highest = highestAttackFollowers(newState.players[action.playerId === 'p1' ? 'p2' : 'p1'].board);
                    if (highest.length > 1) precalcRandom = true;
                    resolvedTargetIds = highest.length > 0 ? [highest[Math.floor(rng() * highest.length)].instanceId] : [];
                } else if (e.targetType === 'OPPONENT' || e.targetType === 'SELF' || e.targetType === 'ALL_FOLLOWERS' || e.targetType === 'ALL_OTHER_FOLLOWERS' || e.type === 'RANDOM_DESTROY' || e.type === 'RANDOM_SET_HP' || e.type === 'AOE_DAMAGE' || e.type === 'RANDOM_DAMAGE' || e.type === 'RANDOM_DAMAGE_BY_TURN') {
                    // Pre-calculate targets for visualization and to snapshot the board state at effect queue time
                    // This ensures effects hit the targets that existed when the effect was triggered, not when resolved
                    const opponentPid = action.playerId === 'p1' ? 'p2' : 'p1';
                    const selfPid = action.playerId;

                    if (e.type === 'RANDOM_DAMAGE_BY_TURN') {
                        // ターン数分のランダムターゲットを事前計算
                        const targetPid = e.targetType === 'SELF' ? selfPid : opponentPid;
                        const targetBoard = newState.players[targetPid].board;
                        const count = newState.turnCount; // ターン数分

                        resolvedTargetIds = [];
                        for (let i = 0; i < count; i++) {
                            const validIndices = targetBoard.map((c, idx) => c ? idx : -1).filter(idx => idx !== -1);
                            if (validIndices.length === 0) break;
                            if (validIndices.length > 1) precalcRandom = true;
                            const randomIdx = Math.floor(rng() * validIndices.length);
                            resolvedTargetIds.push(targetBoard[validIndices[randomIdx]]!.instanceId);
                        }
                        console.log(`[Engine PLAY_CARD] RANDOM_DAMAGE_BY_TURN: Pre-calculated ${resolvedTargetIds.length} targets (turn ${count}):`, resolvedTargetIds);
                    } else if (e.type === 'RANDOM_DESTROY' || e.type === 'RANDOM_SET_HP' || e.type === 'RANDOM_DAMAGE') {
                        // Pre-calculate random targets for visualization
                        // RANDOM_DAMAGE needs pre-calculation for correct effect display in online play
                        const targetPid = e.targetType === 'SELF' ? selfPid : opponentPid;
                        const targetBoard = newState.players[targetPid].board;
                        const count = e.type === 'RANDOM_DAMAGE' ? (e.value2 || 1) : (e.value || 1);

                        const validIndices = targetBoard.map((c, i) => c ? i : -1).filter(i => i !== -1);
                        if (isMultiTargetShuffleRandom(e.type, targetBoard, validIndices, count)) precalcRandom = true;
                        for (let i = validIndices.length - 1; i > 0; i--) {
                            const j = Math.floor(rng() * (i + 1));
                            [validIndices[i], validIndices[j]] = [validIndices[j], validIndices[i]];
                        }
                        const selectedIndices = validIndices.slice(0, count);
                        resolvedTargetIds = selectedIndices.map(i => targetBoard[i]!.instanceId);
                        console.log(`[Engine PLAY_CARD] ${e.type}: Pre-calculated ${resolvedTargetIds.length} targets:`, resolvedTargetIds);
                    }
                    // CRITICAL: Pre-calculate ALL_FOLLOWERS and ALL_OTHER_FOLLOWERS targets at queue time
                    // This ensures effects only hit units that existed when the effect was triggered
                    else if (e.targetType === 'ALL_FOLLOWERS' || e.type === 'AOE_DAMAGE') {
                        // GRANT_PASSIVE with ALL_FOLLOWERS targets ALLY followers (e.g., Senka's Knuckler buff)
                        // AOE_DAMAGE and other damage effects target ENEMY followers
                        const isAllyTargetEffect = e.type === 'GRANT_PASSIVE' || e.type === 'BUFF_STATS';
                        const targetPid = isAllyTargetEffect ? selfPid : opponentPid;
                        const targetBoard = newState.players[targetPid].board;
                        // liveTargets は解決する時の場で決める。DESTROY の全体は条件（守護を持つ等）に合うものだけ
                        resolvedTargetIds = e.liveTargets ? undefined : targetBoard
                            .filter(c => c !== null && (e.type !== 'DESTROY' || matchesCardFilter(c, e.conditions)))
                            .map(c => c!.instanceId);
                        console.log(`[Engine] Pre-calculated ALL_FOLLOWERS targets (${isAllyTargetEffect ? 'ally' : 'enemy'}): ${resolvedTargetIds?.length ?? 'live'} units`);
                    }
                    else if (e.targetType === 'ALL_OTHER_FOLLOWERS') {
                        // ALL_OTHER_FOLLOWERS targets all own followers except the source
                        const targetBoard = newState.players[selfPid].board;
                        resolvedTargetIds = targetBoard
                            .filter(c => c !== null && c.instanceId !== sourceCard.instanceId)
                            .map(c => c!.instanceId);
                    }
                }

                // CRITICAL: Only set targetId for effects that require target selection
                // Effects like OPPONENT (leader damage) should not inherit the selected follower's targetId
                const requiresTargetSelection = !!e.targetType && SELECT_TARGET_TYPES.includes(e.targetType);

                const pendingItem = {
                    sourceCard: sourceCard,
                    effect: e,
                    sourcePlayerId: action.playerId,
                    targetId: requiresTargetSelection && !e.select ? chosenIds[e.targetSlot ?? 0] : undefined,
                    targetIds: e.select ? [...chosenIds] : resolvedTargetIds
                };
                if (engineSimulationMode && precalcRandom) {
                    simRandomPendingEffects.add(pendingItem);
                }
                newPendingEffects.push(pendingItem);
            });

            console.log(`[Engine] PLAY_CARD: Queued ${effectsToQueue.length} effects. Total pending: ${newPendingEffects.length}`);

            // Commit - Completely Fresh State
            const finalState = {
                ...newState,
                players: { p1, p2 },
                pendingEffects: newPendingEffects
            };
            return finalState;
        }

        case 'EVOLVE': {
            const { followerIndex, useSep } = action.payload;

            // 1. Create Fully Independent Copies with DEEP copy of board cards
            const p1 = {
                ...newState.players.p1,
                hand: [...newState.players.p1.hand],
                deck: [...newState.players.p1.deck],
                board: newState.players.p1.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : undefined
                } : null), // Deep copy board cards with passiveAbilities
                graveyard: [...newState.players.p1.graveyard]
            };
            const p2 = {
                ...newState.players.p2,
                hand: [...newState.players.p2.hand],
                deck: [...newState.players.p2.deck],
                board: newState.players.p2.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : undefined
                } : null), // Deep copy board cards with passiveAbilities
                graveyard: [...newState.players.p2.graveyard]
            };

            const player = action.playerId === 'p1' ? p1 : p2;
            const follower = player.board[followerIndex];

            if (!follower || follower.hasEvolved) return newState;
            const evolveChoice = action.payload.choice;
            if (!isValidEvolveChoice(follower, !!useSep, evolveChoice)) {
                console.warn('[Engine] EVOLVE rejected: invalid choice', evolveChoice);
                return state;
            }

            const isRemote = (action as any).isRemote;

            console.log(`[Engine] EVOLVE Logic: name=${follower.name}, useSep=${useSep}, isRemote=${isRemote}, turn=${state.turnCount}`);

            newState.logs.push(`${player.name} は ${follower.name} を${useSep ? '超進化' : '進化'}させました！`);

            if (useSep) {
                // Super Evolve Logic
                if (!isRemote && !canPlayerEvolve(player, state.turnCount, action.playerId === state.firstPlayerId, true)) {
                    console.log(`[Engine] Cannot Super Evolve: Turn ${state.turnCount}, first=${action.playerId === state.firstPlayerId}, sep=${player.sep}, canEvolveThisTurn=${player.canEvolveThisTurn}`);
                    return newState;
                }

                player.sep = Math.max(0, player.sep - 1);
                player.canEvolveThisTurn = false; // Consume turn evolution right (shared with normal evolve)

                // player.evolutionsUsed += 1; // Super Evolve doesn't consume EP


                applyEvolvedStats(follower, true);

                console.log(`[Engine] Super Evolved ${follower.name}! SEP remaining: ${player.sep}`);

            } else {
                // Normal Evolve
                if (!isRemote && !canPlayerEvolve(player, state.turnCount, action.playerId === state.firstPlayerId, false)) {
                    console.log(`[Engine] Cannot Evolve: Turn ${state.turnCount}, first=${action.playerId === state.firstPlayerId}, used=${player.evolutionsUsed}, canEvolveThisTurn=${player.canEvolveThisTurn}`);
                    return newState;
                }

                player.evolutionsUsed += 1;
                player.canEvolveThisTurn = false; // Consume turn evolution right
                applyEvolvedStats(follower, false);
            }

            // Queue Effects (EVOLVE or SUPER_EVOLVE trigger)
            const effectsToQueue: AbilityEffect[] = [];

            effectsToQueue.push(...evolveTriggerEffects(follower, !!useSep));
            if (useSep && evolveChoice && follower.superEvolveChoices) effectsToQueue.push(...follower.superEvolveChoices[evolveChoice - 1].effects);

            // 対象を選ぶ効果（1 体・複数）: 出す時と同じ検証。正しくなければ進化ごと無かった事にする（ホストの検証）
            const chosen = chosenTargetIds(action.payload);
            for (const e of effectsToQueue) {
                if (!e.targetType || !SELECT_TARGET_TYPES.includes(e.targetType) || !queueConditionsMet(e, newState, player, follower.instanceId)) continue;
                if (!isValidSelection(state, action.playerId, e, chosen, follower.instanceId)) {
                    console.warn('[Engine] EVOLVE rejected: invalid targets', chosen);
                    return state;
                }
            }
            const chosenIds: string[] = Array.isArray(chosen) ? chosen : [];

            const newPendingEffects = [...(newState.pendingEffects || []), ...evolvePendingEffects(newState, player, action.playerId, follower, effectsToQueue, chosenIds, rng)];

            console.log(`[Engine] EVOLVE: Queued ${effectsToQueue.length} effects. Total pending: ${newPendingEffects.length}`);

            applyEvolveHandEffects(newState, player, !!useSep);

            // Commit - Completely Fresh State
            const finalState = {
                ...newState,
                players: { p1, p2 },
                pendingEffects: newPendingEffects
            };
            return finalState;
        }


        case 'ATTACK': {
            console.log(`[Engine] ATTACK received. Incoming state P1 HP: ${state.players.p1.hp}, P2 HP: ${state.players.p2.hp}`);
            const { attackerIndex, targetIsLeader } = action.payload;
            let targetIndex = action.payload.targetIndex;

            // 1. Create Fully Independent Copies for this transaction with DEEP copy of board cards
            // This ensures potential mutations don't hit the old state and references are definitely new.
            let p1 = {
                ...newState.players.p1,
                board: newState.players.p1.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : undefined
                } : null), // Deep copy board cards with passiveAbilities
                graveyard: [...newState.players.p1.graveyard]
            };
            let p2 = {
                ...newState.players.p2,
                board: newState.players.p2.board.map(c => c ? {
                    ...c,
                    passiveAbilities: c.passiveAbilities ? [...c.passiveAbilities] : undefined
                } : null), // Deep copy board cards with passiveAbilities
                graveyard: [...newState.players.p2.graveyard]
            };

            const isAttackerP1 = action.playerId === 'p1';
            let attPlayer = isAttackerP1 ? p1 : p2;
            let defPlayer = isAttackerP1 ? p2 : p1;

            // 2. Resolve Attacker（instanceId優先解決）
            // ボード圧縮（filter(Boolean)）によりインデックスがズレる可能性があるため、
            // instanceIdがある場合は常にそちらを優先して正しいカードを特定する
            let resolvedAttackerIndex = attackerIndex;
            let attacker = attPlayer.board[attackerIndex];

            if (action.payload.attackerInstanceId) {
                const foundIdx = attPlayer.board.findIndex(
                    (c: any) => c && c.instanceId === action.payload.attackerInstanceId
                );
                if (foundIdx >= 0) {
                    if (foundIdx !== attackerIndex) {
                        console.log(`[Engine] Attacker resolved by instanceId at index ${foundIdx} (original: ${attackerIndex})`);
                    }
                    resolvedAttackerIndex = foundIdx;
                    attacker = attPlayer.board[resolvedAttackerIndex];
                }
            }
            if (!attacker || !attacker.canAttack || !hasAttacksLeft(attacker)) return newState;

            // 2b. Resolve Target Index（instanceId優先解決）
            // WARD/STEALTHチェックの前にターゲットを正しく解決する
            if (!targetIsLeader && action.payload.targetInstanceId) {
                const foundIdx = defPlayer.board.findIndex(
                    (c: any) => c && c.instanceId === action.payload.targetInstanceId
                );
                if (foundIdx >= 0) {
                    if (foundIdx !== targetIndex) {
                        console.log(`[Engine] Target resolved by instanceId at index ${foundIdx} (original: ${targetIndex})`);
                    }
                    targetIndex = foundIdx;
                }
            }

            // PRE-VALIDATION: ターゲット存在・守護・隠密・召喚ターンの突進を共通関数で検証
            if (!canFollowerAttackTarget(newState, action.playerId, attacker, targetIsLeader, targetIndex)) {
                console.log(`[Engine] ATTACK blocked: illegal target (player=${action.playerId}, targetIsLeader=${targetIsLeader}, targetIndex=${targetIndex})`);
                return newState;
            }

            // Remove STEALTH from Attacker on attack declaration
            // （ターゲット存在確認後に実行：攻撃が成立する場合のみSTEALTH解除）
            if (attacker.passiveAbilities?.includes('STEALTH')) {
                attacker.passiveAbilities = attacker.passiveAbilities.filter(p => p !== 'STEALTH');
                newState.logs.push(`　${attacker.name} の隠密が解除されました`);
            }

            attacker.canAttack = false;
            attacker.attacksMade = (attacker.attacksMade || 0) + 1;
            if (hasAttacksLeft(attacker)) {
                attacker.canAttack = true; // [ダブル]の 2 回目
            }

            // 攻撃時（ON_ATTACK）: 攻撃権を使った後・戦闘の前に、その場で解決する（設計書 6.0 M3）。
            // 対象はランダムか「すべて」だけ（攻撃の途中で選ばせない）。解決の後、攻撃したフォロワーと攻撃の対象が
            // まだ場にいるかを instanceId で確かめ直し、どちらかがいなければ戦闘は止める（リーダーにも流さない）
            const onAttackEffects = (attacker.triggers ?? []).filter(t => t.trigger === 'ON_ATTACK').flatMap(t => t.effects);
            if (onAttackEffects.length > 0) {
                const attackerInstanceId = attacker.instanceId;
                const targetInstanceId = targetIsLeader ? undefined : defPlayer.board[targetIndex]?.instanceId;
                let attackState = { ...newState, players: { p1, p2 } } as GameState;
                attackState.logs.push(`　${attacker.name} の攻撃時の効果！`);
                for (const effect of onAttackEffects) {
                    const source = attackState.players[action.playerId].board.find(c => c?.instanceId === attackerInstanceId);
                    if (!source || attackState.winnerId) break;
                    if (!queueConditionsMet(effect, attackState, attackState.players[action.playerId], attackerInstanceId)) continue;
                    attackState = processSingleEffect(attackState, action.playerId, source, effect);
                }
                newState = attackState;
                p1 = attackState.players.p1 as typeof p1;
                p2 = attackState.players.p2 as typeof p2;
                attPlayer = isAttackerP1 ? p1 : p2;
                defPlayer = isAttackerP1 ? p2 : p1;
                resolvedAttackerIndex = attPlayer.board.findIndex(c => c?.instanceId === attackerInstanceId);
                const stillAttacker = resolvedAttackerIndex >= 0 ? attPlayer.board[resolvedAttackerIndex] : null;
                if (!targetIsLeader) targetIndex = defPlayer.board.findIndex(c => c?.instanceId === targetInstanceId);
                if (!stillAttacker || stillAttacker.currentHealth <= 0 || (!targetIsLeader && targetIndex < 0) || newState.winnerId) {
                    newState.logs.push(`　攻撃の対象がいなくなったので、戦闘は起きなかった`);
                    return { ...newState, players: { p1, p2 } };
                }
                attacker = stillAttacker;
            }

            const damage = attacker.currentAttack;
            console.log(`[Engine] Attack: ${attacker.name} (${damage}) -> Target (Leader? ${targetIsLeader}). DefHP before: ${defPlayer.hp}`);

            // ラストワード発動ヘルパー（ATTACK内用）
            // 新しい配列を作成してReactの変更検出を確実にする
            const triggerLastWordInAttack = (deadCard: BoardCard, ownerId: string) => {
                const lastWordTrigger = deadCard.triggers?.find(t => t.trigger === 'LAST_WORD');
                if (lastWordTrigger) {
                    const newEffects = lastWordTrigger.effects.map(eff => ({
                        sourceCard: deadCard,
                        effect: eff,
                        sourcePlayerId: ownerId
                    }));
                    newState.pendingEffects = [...(newState.pendingEffects || []), ...newEffects];
                    newState.logs.push(`${deadCard.name} のラストワードが発動！`);
                    console.log(`[Engine] Last Word triggered for ${deadCard.name}. pendingEffects count: ${newState.pendingEffects.length}`);
                }
            };

            // ドレイン: 攻撃で実際に与えたダメージと同じ量、自分のリーダーを回復する（反撃で与えたダメージでは回復しない）
            const drain = (dealt: number) => {
                if (dealt > 0 && attacker!.passiveAbilities?.includes('DRAIN')) {
                    healLeader(newState, attPlayer, dealt, `　${attacker!.name} のドレインで ${attPlayer.name} は ${dealt} HP回復しました`);
                }
            };

            // 3. Resolve Damage
            if (targetIsLeader) {
                const targetName = "相手リーダー";
                newState.logs.push(`　${attacker.name} は ${targetName} を攻撃！`);

                // シールド・上限・2倍（攻撃したフォロワーの持ち主のリーダー効果）・1度だけ耐える・決着
                drain(dealLeaderDamage(newState, defPlayer, isAttackerP1 ? 'p2' : 'p1', damage, attacker.name, { doubler: attPlayer, prefix: '　', who: targetName }));
            } else {
                const defender = defPlayer.board[targetIndex];
                if (!defender) {
                    // プレバリデーション通過後に到達した場合のフォールバック
                    // （通常はプレバリデーションで弾かれるため到達しない）
                    console.log(`[Engine] Attack target at index ${targetIndex} no longer exists (post-validation fallback). Skipping.`);
                    return newState;
                }
                // Attack log with defender's actual name
                newState.logs.push(`　${attacker.name} は ${defender.name} を攻撃！`);

                // Check Immunity (White Tsubaki Effect)
                let actualDamage = damage;
                if (defender.immuneToEffects || defender.passiveAbilities?.includes('IMMUNE_TO_FOLLOWER_DAMAGE')) {
                    actualDamage = 0;
                    newState.logs.push(`　${defender.name} はダメージを無効化しました！`);
                } else if (defender.hasBarrier && actualDamage > 0) {
                    actualDamage = 0;
                    defender.hasBarrier = false;
                    newState.logs.push(`　${defender.name} のバリアがダメージを無効化しました！`);
                } else {
                    actualDamage = cappedFollowerDamage(defender, actualDamage);
                    newState.logs.push(`　${attacker.name} は ${defender.name} に ${actualDamage} ダメージを与えました`);
                }

                applyFollowerDamage(defender, actualDamage, newState.logs);

                // 必殺(BANE)チェック: 攻撃者が必殺を持っている場合、即死（効果による破壊扱い）
                // 白ツバキの無効化やバリアを貫通する（ダメージが0でも発動）
                // ただし、超進化フォロワーの「自分のターン中に破壊されない」効果は貫通できない
                const defOwnerId = isAttackerP1 ? 'p2' : 'p1';
                const defenderIsImmune = defender.immuneToEffects || defender.passiveAbilities?.includes('IMMUNE_TO_DAMAGE_MY_TURN') &&
                                         newState.activePlayerId === defOwnerId;
                if (attacker.passiveAbilities?.includes('BANE') && defender.currentHealth > 0) {
                    if (defenderIsImmune) {
                        newState.logs.push(`　${defender.name} は必殺を無効化！`);
                    } else {
                        defender.currentHealth = 0;
                        (defender as any).killedByBane = true; // Mark as killed by BANE for visual effect
                        newState.logs.push(`　${attacker.name} の必殺効果で ${defender.name} は即死！`);
                    }
                }

                let counterDamage = defender.currentAttack;

                // Check Attacker Immunity (Super Evolve)
                if (attacker.passiveAbilities?.includes('IMMUNE_TO_DAMAGE_MY_TURN')) {
                    counterDamage = 0;
                    newState.logs.push(`　${attacker.name} は反撃ダメージを無効化しました！`);
                }

                if (attacker.hasBarrier && counterDamage > 0) {
                    counterDamage = 0;
                    attacker.hasBarrier = false;
                    newState.logs.push(`　${attacker.name} のバリアが反撃ダメージを無効化しました！`);
                } else if (counterDamage > 0) {
                    counterDamage = cappedFollowerDamage(attacker, counterDamage);
                    newState.logs.push(`　${defender.name} は ${attacker.name} に ${counterDamage} ダメージを与え返しました`);
                }

                applyFollowerDamage(attacker, counterDamage, newState.logs);

                // GUTS_MY_TURN: 自分のターン中、致死ダメージを受けた時に1で耐える（毎回発動）
                const attOwnerId = isAttackerP1 ? 'p1' : 'p2';
                if (attacker.currentHealth <= 0 && attacker.passiveAbilities?.includes('GUTS_MY_TURN') &&
                    newState.activePlayerId === attOwnerId) {
                    attacker.currentHealth = 1;
                    newState.logs.push(`　${attacker.name} は根性で耐えた！（体力1）`);
                }

                // 必殺(BANE)チェック: 防御者が必殺を持っている場合、即死（効果による破壊扱い）
                // バリアを貫通する（ダメージが0でも発動）
                // ただし、超進化フォロワーの「自分のターン中に破壊されない」効果は貫通できない
                const attackerIsImmune = attacker.immuneToEffects || attacker.passiveAbilities?.includes('IMMUNE_TO_DAMAGE_MY_TURN') &&
                                         newState.activePlayerId === attOwnerId;
                if (defender.passiveAbilities?.includes('BANE') && attacker.currentHealth > 0) {
                    if (attackerIsImmune) {
                        newState.logs.push(`　${attacker.name} は必殺を無効化！`);
                    } else {
                        attacker.currentHealth = 0;
                        (attacker as any).killedByBane = true; // Mark as killed by BANE for visual effect
                        newState.logs.push(`　${defender.name} の必殺効果で ${attacker.name} は即死！`);
                    }
                }

                // 重複定義削除: triggerLastWordInAttackは上で定義済み

                // 4. 交戦終了後の死亡処理
                // ラストワードは交戦の全処理が終わってからキューする
                // そのため、先に両者をボードから削除してからラストワードをキューする
                const defenderDied = defender.currentHealth <= 0;
                const attackerDied = attacker.currentHealth <= 0;

                // 4a. まず両者をボードから削除（ラストワードの抽選対象から外す）
                if (defenderDied) {
                    defender.currentHealth = Math.min(0, defender.currentHealth);
                    defPlayer.graveyard.push(defender);
                    defPlayer.board[targetIndex] = null;
                    newState.logs.push(`　${defender.name} は破壊されました`);
                }

                if (attackerDied) {
                    attacker.currentHealth = Math.min(0, attacker.currentHealth);
                    attPlayer.graveyard.push(attacker);
                    attPlayer.board[resolvedAttackerIndex] = null;
                    newState.logs.push(`　${attacker.name} は破壊されました`);
                }

                drain(actualDamage);

                // 4b. 両者がボードから削除された後にラストワードをキュー
                if (defenderDied) {
                    const defOwnerId = isAttackerP1 ? 'p2' : 'p1';
                    triggerLastWordInAttack(defender, defOwnerId);
                }

                if (attackerDied) {
                    const attOwnerId = isAttackerP1 ? 'p1' : 'p2';
                    triggerLastWordInAttack(attacker, attOwnerId);
                }
            }

            // 5. Commit Updates - Create COMPLETELY fresh state
            console.log(`[Engine] Committing state. P1 HP: ${p1.hp}, P2 HP: ${p2.hp}`);
            const finalState = {
                ...newState,
                players: { p1, p2 }
            };
            console.log(`[Engine] After commit. finalState.players.p1.hp: ${finalState.players.p1.hp}, finalState.players.p2.hp: ${finalState.players.p2.hp}`);

            return finalState;
        }

        // For online play: Reinitialize game with both players' correct classes
        case 'REINIT_GAME': {
            const { p1Class, p2Class } = action.payload;
            console.log(`[Engine] REINIT_GAME: p1=${p1Class}, p2=${p2Class}`);
            return initializeGame('Player 1', p1Class, 'Player 2', p2Class);
        }

        // For online play: Sync state from host
        case 'SYNC_STATE': {
            console.log('[Engine] SYNC_STATE received');
            return action.payload;
        }

        // プレイヤー名の更新（オンライン対戦でHANDSHAKE受信時）
        case 'UPDATE_PLAYER_NAME': {
            const { playerId, name } = action.payload;
            console.log('[Engine] UPDATE_PLAYER_NAME:', playerId, name);
            // Defensive check: ensure player exists
            if (!state.players[playerId]) {
                console.warn('[Engine] UPDATE_PLAYER_NAME: Unknown playerId:', playerId);
                return state;
            }
            return {
                ...state,
                players: {
                    ...state.players,
                    [playerId]: {
                        ...state.players[playerId],
                        name: name
                    }
                }
            };
        }

        // 先攻プレイヤーIDの設定（CASUAL_MATCH/RANKED_MATCHでHOST側が決定）
        case 'SET_FIRST_PLAYER_ID': {
            const { firstPlayerId } = action.payload;
            console.log('[Engine] SET_FIRST_PLAYER_ID:', firstPlayerId);
            return {
                ...state,
                firstPlayerId: firstPlayerId
            };
        }

        // エクストラPPの有効化/無効化
        case 'TOGGLE_EXTRA_PP': {
            const playerId = action.playerId;
            const player = newState.players[playerId];

            // 後攻プレイヤーのみ使用可能
            const isSecondPlayer = playerId !== state.firstPlayerId;
            if (!isSecondPlayer) {
                console.log('[Engine] TOGGLE_EXTRA_PP: Only second player can use Extra PP');
                return state;
            }

            // 自分のターンのみ使用可能
            if (state.activePlayerId !== playerId) {
                console.log('[Engine] TOGGLE_EXTRA_PP: Can only toggle on your turn');
                return state;
            }

            // 望む状態が載っていれば反転でなくその値にする（再送されても意図が変わらない）
            if (action.active !== undefined && action.active === !!player.extraPpActive) {
                return state;
            }

            // 現在オンの場合はオフにする（トグル）
            if (player.extraPpActive) {
                player.extraPpActive = false;
                player.pp = Math.max(0, player.pp - 1); // エクストラPP分を減らす
                console.log('[Engine] TOGGLE_EXTRA_PP: Deactivated, PP now', player.pp);
                return newState;
            }

            // 使用可能かチェック
            // 1~5ターン目の間
            if (newState.turnCount <= 5) {
                if (player.extraPpUsedEarly) {
                    console.log('[Engine] TOGGLE_EXTRA_PP: Already used in early turns');
                    return state;
                }
            } else {
                // 6ターン目以降
                if (player.extraPpUsedLate) {
                    console.log('[Engine] TOGGLE_EXTRA_PP: Already used in late turns');
                    return state;
                }
            }

            // エクストラPPを有効化
            player.extraPpActive = true;
            player.pp += 1; // PP+1
            console.log('[Engine] TOGGLE_EXTRA_PP: Activated, PP now', player.pp);
            // ログはカードをプレイして実際に消費した時に表示する
            return newState;
        }

        default:
            return state;
    }
};

// getCardDefinition is defined above (line 664)
