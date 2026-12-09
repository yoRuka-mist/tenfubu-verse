import type { Card } from './types';

// ===== 拡張 1 弾『天下布舞 弐ノ舞 -ニュージェネシス-』の 30 枚（設計書 docs/v2/CARD_DESIGN_v2.md 5 章） =====
// 表示名は『〈二つ名〉名前』。人物（character）は元のカードと同じなので、人物に効く効果（あじゃのコスト -2 等）は二つ名版にも効く。
// 元の盞華の常在効果のような「そのカードだけの能力」は元のカード（defId）でしか出ない。
// 絵は game/public/cards/x1/<ID>.png（フォロワーは進化後 <ID>_2.png も）。絵が無い間は baseCardId のカードの絵を出す（cardArt.ts）。
const art = (id: string, follower = true): Pick<Card, 'imageUrl' | 'evolvedImageUrl'> => follower
    ? { imageUrl: `/cards/x1/${id}.png`, evolvedImageUrl: `/cards/x1/${id}_2.png` }
    : { imageUrl: `/cards/x1/${id}.png` };

export const X1_CARDS: Card[] = [
    // ----- SENKA -----
    {
        id: 'x1_yuki_momiji', name: '〈紅葉拳〉ユキ', character: 'ユキ', baseCardId: 'c_yuki', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 2, health: 2,
        description: '[突進]\n攻撃時：自分の他のナックラーすべてを+1/+0する。',
        flavorText: '一緒にクエストにいきましょう！！！\n……の前に、まず一発！',
        ...art('x1_yuki_momiji'),
        tags: ['Knuckler'],
        passiveAbilities: ['RUSH'],
        attackEffectType: 'IMPACT',
        triggers: [
            { trigger: 'ON_ATTACK', effects: [{ type: 'BUFF_STATS', value: 1, value2: 0, targetType: 'ALL_OTHER_FOLLOWERS', conditions: { tag: 'Knuckler' } }] }
        ]
    },
    {
        id: 'x1_shieko_kitsune', name: '〈狐面〉しゑこ', character: 'しゑこ', baseCardId: 'c_shieko', pack: 'X1',
        cost: 2, type: 'FOLLOWER', attack: 1, health: 2,
        description: '[突進]\nラストワード：「フリッカージャブ」1枚を手札に加える。',
        flavorText: 'しゑこ「ちょwww まだナックラーやるって言ってないwww」\n白ツバキ「お面はもう着けておられる」',
        ...art('x1_shieko_kitsune'),
        tags: ['Knuckler'],
        passiveAbilities: ['RUSH'],
        attackEffectType: 'IMPACT',
        relatedCards: ['TOKEN_FLICKER_JAB'],
        triggers: [
            { trigger: 'LAST_WORD', effects: [{ type: 'GENERATE_CARD', targetCardId: 'TOKEN_FLICKER_JAB' }] }
        ]
    },
    {
        id: 'x1_white_tsubaki_shihan', name: '〈師範〉白ツバキ', character: '白ツバキ', baseCardId: 'c_white_tsubaki', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 2, health: 3,
        description: 'ファンファーレ：自分の他のフォロワー1体を選ぶ。それはナックラーになり、+1/+1される。',
        flavorText: 'その服にそのアクセサリー……\nつまり、ナックラーということでよろしいか',
        ...art('x1_white_tsubaki_shihan'),
        tags: ['Knuckler'],
        attackEffectType: 'ICE',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'GRANT_TAG', targetTag: 'Knuckler', targetType: 'SELECT_OTHER_ALLY_FOLLOWER' },
                    { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'SELECT_OTHER_ALLY_FOLLOWER' }
                ]
            }
        ]
    },
    {
        id: 'x1_potechi_sogeki', name: '〈狙撃手〉ぽてち', character: 'ぽてち', baseCardId: 'c_potechi', pack: 'X1',
        cost: 4, type: 'FOLLOWER', attack: 3, health: 3,
        description: '[守護]\nファンファーレ：相手のフォロワー1体に3ダメージ。',
        flavorText: 'てんふぶのヤベー2人、その片割れは今日も屋上にいる。',
        ...art('x1_potechi_sogeki'),
        passiveAbilities: ['WARD'],
        attackEffectType: 'SHOT',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER' }] }
        ]
    },
    {
        id: 'x1_senka_kensei', name: '〈拳聖〉盞華', character: '盞華', baseCardId: 'c_senka_knuckler', pack: 'X1',
        cost: 5, type: 'FOLLOWER', attack: 3, health: 4,
        description: '[突進]\n攻撃時：ランダムな相手のフォロワー1体に1ダメージ。\n超進化時：「バックハンドスマッシュ」1枚を手札に加える。',
        flavorText: '侍が刀の道を極めるように、拳の道を10年以上。\nその一撃に、近道はない。',
        ...art('x1_senka_kensei'),
        tags: ['Knuckler'],
        passiveAbilities: ['RUSH'],
        attackEffectType: 'IMPACT',
        relatedCards: ['TOKEN_BACKHAND_SMASH'],
        triggers: [
            { trigger: 'ON_ATTACK', effects: [{ type: 'RANDOM_DAMAGE', value: 1, value2: 1, targetType: 'OPPONENT' }] },
            { trigger: 'SUPER_EVOLVE', effects: [{ type: 'GENERATE_CARD', targetCardId: 'TOKEN_BACKHAND_SMASH' }] }
        ]
    },
    {
        id: 'x1_senka_gourei', name: '〈号令〉盞華', character: '盞華', baseCardId: 'c_senka_knuckler', pack: 'X1',
        cost: 6, type: 'FOLLOWER', attack: 4, health: 4,
        description: 'ファンファーレ：自分の他のフォロワーすべてを+1/+1する。連携 3：それらは[突進]を得る。',
        flavorText: '盞華「では皆さん、自分が"天下布舞～"って言ったら、その後に続いて……今日は全員で殴りに行きます。」',
        ...art('x1_senka_gourei'),
        tags: ['Knuckler'],
        attackEffectType: 'IMPACT',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_OTHER_FOLLOWERS' },
                    { type: 'GRANT_PASSIVE', targetPassive: 'RUSH', targetType: 'ALL_OTHER_FOLLOWERS', conditions: { allyCount: 3 } }
                ]
            }
        ]
    },

    // ----- AJA -----
    {
        id: 'x1_urara_banshaku', name: '〈晩酌〉ウララ', character: 'ウララ', baseCardId: 'c_urara', pack: 'X1',
        cost: 2, type: 'FOLLOWER', attack: 1, health: 3,
        description: '[守護]\n自分のリーダーが回復するたび、このフォロワーを+1/+1する。',
        flavorText: '体の傷はアルコールで消毒\n今日の傷は、今日の一杯で',
        ...art('x1_urara_banshaku'),
        passiveAbilities: ['WARD'],
        attackEffectType: 'WATER',
        triggers: [
            { trigger: 'ON_LEADER_HEAL', effects: [{ type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'SELF' }] }
        ]
    },
    {
        id: 'x1_azya_mamore', name: 'お前たち、俺を守れ', character: 'あじゃ', baseCardId: 'c_azya', pack: 'X1',
        cost: 2, type: 'SPELL',
        description: '自分のフォロワー1体を+1/+2し、[守護]を与える。カードを1枚引く。',
        flavorText: 'あじゃ「お前たち、俺を守れ」\nつぶまる&ゆうなぎ&なゆた「ｳｽ」（本日2回目）',
        ...art('x1_azya_mamore', false),
        attackEffectType: 'THUNDER',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'BUFF_STATS', value: 1, value2: 2, targetType: 'SELECT_ALLY_FOLLOWER' },
                    { type: 'GRANT_PASSIVE', targetPassive: 'WARD', targetType: 'SELECT_ALLY_FOLLOWER' },
                    { type: 'DRAW', value: 1 }
                ]
            }
        ]
    },
    {
        id: 'x1_yunagi_hosaku', name: '〈豊作〉ゆうなぎ', character: 'ゆうなぎ', baseCardId: 'c_yunagi', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 2, health: 3,
        description: 'ファンファーレ：「米」2枚を手札に加える。\n進化時：「大盛りごはん」1枚を手札に加える。',
        flavorText: '今年の白菜も美味しそうですね\n米も、大豊作です',
        ...art('x1_yunagi_hosaku'),
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_RICE', 'TOKEN_OOMORI_RICE'],
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_RICE' },
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_RICE' }
                ]
            },
            { trigger: 'EVOLVE', effects: [{ type: 'GENERATE_CARD', targetCardId: 'TOKEN_OOMORI_RICE' }] }
        ]
    },
    {
        id: 'x1_barura_chushin', name: '〈忠臣〉バルラ', character: 'バルラ', baseCardId: 'c_barura', pack: 'X1',
        cost: 4, type: 'FOLLOWER', attack: 3, health: 4,
        description: '[守護]\nファンファーレ：自分の他の[守護]を持つフォロワーすべてを+0/+2する。',
        flavorText: 'ーダークファルス・エイジスー\n座っていたあじゃの前に、道化はふたたび跪いた。',
        ...art('x1_barura_chushin'),
        passiveAbilities: ['WARD'],
        attackEffectType: 'FIRE',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'BUFF_STATS', value: 0, value2: 2, targetType: 'ALL_OTHER_FOLLOWERS', conditions: { passive: 'WARD' } }] }
        ]
    },
    {
        id: 'x1_ruiyu_hanamizake', name: '〈花見酒〉ルイ・ユー', character: 'ルイ・ユー', baseCardId: 'c_ruiyu', pack: 'X1',
        cost: 5, type: 'FOLLOWER', attack: 3, health: 4,
        description: 'ファンファーレ：自分のリーダーを2回復する。\n自分のリーダーが回復するたび、相手のリーダーに1ダメージ。',
        flavorText: '花冷えの　夜に盃　重ねては\n　癒えし痛みも　肴とぞなる',
        ...art('x1_ruiyu_hanamizake'),
        attackEffectType: 'BLUE_FIRE',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'HEAL_LEADER', value: 2, targetType: 'SELF' }] },
            { trigger: 'ON_LEADER_HEAL', effects: [{ type: 'DAMAGE', value: 1, targetType: 'OPPONENT' }] }
        ]
    },
    {
        id: 'x1_azya_shikikan', name: '〈指揮官〉あじゃ', character: 'あじゃ', baseCardId: 'c_azya', pack: 'X1',
        cost: 6, type: 'FOLLOWER', attack: 4, health: 4,
        description: '[守護]\nファンファーレ：自分の他のフォロワーすべては[守護]を得る。連携 2：相手のフォロワー1体を破壊する。',
        flavorText: 'あじゃ「お前たち、俺を守れ」\nあじゃ「……守れたら、次は俺の番だ」',
        ...art('x1_azya_shikikan'),
        passiveAbilities: ['WARD'],
        attackEffectType: 'THUNDER',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'GRANT_PASSIVE', targetPassive: 'WARD', targetType: 'ALL_OTHER_FOLLOWERS' },
                    { type: 'DESTROY', targetType: 'SELECT_FOLLOWER', conditions: { allyCount: 2 } }
                ]
            }
        ]
    },

    // ----- YORUKA -----
    {
        id: 'x1_setsuna_kagebashiri', name: '〈影走り〉刹那', character: '刹那', baseCardId: 'c_setsuna', pack: 'X1',
        cost: 1, type: 'FOLLOWER', attack: 1, health: 1,
        description: '[隠密]\nラストワード：墓地を1増やす。',
        flavorText: 'ファントムこそ迅速！',
        ...art('x1_setsuna_kagebashiri'),
        passiveAbilities: ['STEALTH'],
        attackEffectType: 'SUMI',
        triggers: [
            { trigger: 'LAST_WORD', effects: [{ type: 'ADD_GRAVEYARD', value: 1 }] }
        ]
    },
    {
        id: 'x1_haruka_kagenui', name: '影縫い', character: '遙', baseCardId: 'c_haruka', pack: 'X1',
        cost: 2, type: 'SPELL',
        description: '相手のフォロワー1体に3ダメージ。残夢 6：かわりに5ダメージ。',
        flavorText: '影は、縫われたことに気づかない。',
        ...art('x1_haruka_kagenui', false),
        attackEffectType: 'SUMI',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER', conditions: { maxGraveyard: 5 } },
                    { type: 'DAMAGE', value: 5, targetType: 'SELECT_FOLLOWER', conditions: { minGraveyard: 6 } }
                ]
            }
        ]
    },
    {
        id: 'x1_y_suminagashi', name: '〈墨流し〉Y', character: 'Y', baseCardId: 'c_y', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 2, health: 3,
        description: 'ファンファーレ：墓地を2増やす。残夢 8：カードを1枚引く。',
        flavorText: 'どうも、製作者です。\n今日も墨で書いています。',
        ...art('x1_y_suminagashi'),
        attackEffectType: 'SUMI',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'ADD_GRAVEYARD', value: 2 },
                    { type: 'DRAW', value: 1, conditions: { minGraveyard: 8 } }
                ]
            }
        ]
    },
    {
        id: 'x1_yuka_gekka', name: '〈月下〉悠霞', character: '悠霞', baseCardId: 'c_yuka', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 2, health: 3,
        description: '[隠密]\n攻撃時：ランダムな相手のフォロワー1体に1ダメージ。',
        flavorText: 'ファントムこそ静寂！',
        ...art('x1_yuka_gekka'),
        passiveAbilities: ['STEALTH'],
        attackEffectType: 'SHOT',
        triggers: [
            { trigger: 'ON_ATTACK', effects: [{ type: 'RANDOM_DAMAGE', value: 1, value2: 1, targetType: 'OPPONENT' }] }
        ]
    },
    {
        id: 'x1_haruka_genei', name: '〈幻影〉遙', character: '遙', baseCardId: 'c_haruka', pack: 'X1',
        cost: 5, type: 'FOLLOWER', attack: 3, health: 3,
        description: '[隠密]\nファンファーレ：「〈影走り〉刹那」1体を出す。\n攻撃時：ランダムな相手のフォロワー1体に2ダメージ。',
        flavorText: 'ファントムこそ幻想！',
        ...art('x1_haruka_genei'),
        passiveAbilities: ['STEALTH'],
        attackEffectType: 'SLASH',
        relatedCards: ['x1_setsuna_kagebashiri'],
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'SUMMON_CARD', targetCardId: 'x1_setsuna_kagebashiri' }] },
            { trigger: 'ON_ATTACK', effects: [{ type: 'RANDOM_DAMAGE', value: 2, value2: 1, targetType: 'OPPONENT' }] }
        ]
    },
    {
        id: 'x1_yoruka_sumizome', name: '〈墨染〉yoRuka', character: 'yoRuka', baseCardId: 'c_yoruka', pack: 'X1',
        cost: 6, type: 'FOLLOWER', attack: 4, health: 4,
        description: 'ファンファーレ：相手のフォロワー1体を破壊する。\nラストワード：墓地を2増やす。\n超進化時：残夢 15：相手のフォロワーすべてに3ダメージ。',
        flavorText: 'Yは滅びぬ。\n墨は乾けば、もう消えない。',
        ...art('x1_yoruka_sumizome'),
        attackEffectType: 'SUMI',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'DESTROY', targetType: 'SELECT_FOLLOWER' }] },
            { trigger: 'LAST_WORD', effects: [{ type: 'ADD_GRAVEYARD', value: 2 }] },
            { trigger: 'SUPER_EVOLVE', effects: [{ type: 'AOE_DAMAGE', value: 3, targetType: 'ALL_FOLLOWERS', conditions: { minGraveyard: 15 } }] }
        ]
    },

    // ----- TSUBUMARU -----
    {
        id: 'x1_tsubumaru_osakini', name: 'お先に失礼します', character: 'つぶまる', baseCardId: 'c_tsubumaru', pack: 'X1',
        cost: 1, type: 'SPELL',
        description: '自分のフォロワー1体を選び、手札に戻す。カードを1枚引く。',
        flavorText: 'ﾊﾑﾁｭﾜｧｰﾝ……（定時）',
        ...art('x1_tsubumaru_osakini', false),
        attackEffectType: 'SLASH',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'RETURN_TO_HAND_SELF', targetType: 'SELECT_ALLY_FOLLOWER' },
                    { type: 'DRAW', value: 1 }
                ]
            }
        ]
    },
    {
        id: 'x1_tsubumaru_oyabun', name: '〈親分〉つぶまる', character: 'つぶまる', baseCardId: 'c_tsubumaru', pack: 'X1',
        cost: 2, type: 'FOLLOWER', attack: 1, health: 2,
        description: 'ファンファーレ：「ハムチャン」1体を出す。',
        flavorText: 'ｳｫｳｳｫｳﾊﾑﾁｬｧﾝ……\nﾊﾑﾁｬﾝ「ﾁｭｯ（ついていきます）」',
        ...art('x1_tsubumaru_oyabun'),
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN' }] }
        ]
    },
    {
        id: 'x1_panda_okawari', name: '〈おかわり〉パンダ', character: 'パンダ', baseCardId: 'c_panda', pack: 'X1',
        cost: 2, type: 'FOLLOWER', attack: 2, health: 2,
        description: 'ファンファーレ：ランダムな相手のフォロワー1体に2ダメージ。',
        flavorText: '笹、もう一本。',
        ...art('x1_panda_okawari'),
        attackEffectType: 'IMPACT',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'RANDOM_DAMAGE', value: 2, value2: 1, targetType: 'OPPONENT' }] }
        ]
    },
    {
        id: 'x1_ikirin_totsugeki', name: '〈突撃隊長〉イキリン', character: 'イキリン', baseCardId: 'c_ikirin', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 2, health: 2,
        description: 'ファンファーレ：自分の他の「ハムチャン」すべてを+1/+1する。',
        flavorText: 'イキリン「ついてこい、ハムチャンども！」',
        ...art('x1_ikirin_totsugeki'),
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_OTHER_FOLLOWERS', conditions: { characterIn: ['ハムチャン'] } }] }
        ]
    },
    {
        id: 'x1_gorilla_drumming', name: '〈ドラミング〉ゴリラ・ゴリラ・ゴリラ', character: 'ゴリラ・ゴリラ・ゴリラ', baseCardId: 'c_gorilla', pack: 'X1',
        cost: 6, type: 'FOLLOWER', attack: 4, health: 4,
        description: '手札で働く：自分のフォロワーが場から離れた時、このカードのコストを-1する。\nファンファーレ：相手のフォロワー1体に3ダメージ。コンボ 4：かわりに、相手のフォロワー1体を破壊する。',
        flavorText: 'ドンドコドンドコ（胸）',
        ...art('x1_gorilla_drumming'),
        attackEffectType: 'IMPACT',
        handEffect: { trigger: 'ON_ALLY_LEAVE_BOARD', effect: 'COST_REDUCTION', value: 1 },
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER', conditions: { maxCombo: 3 } },
                    { type: 'DESTROY', targetType: 'SELECT_FOLLOWER', conditions: { combo: 4 } }
                ]
            }
        ]
    },
    {
        id: 'x1_tsubumaru_hamuou', name: '〈ハム王〉つぶまる', character: 'つぶまる', baseCardId: 'c_tsubumaru', pack: 'X1',
        cost: 7, type: 'FOLLOWER', attack: 4, health: 5,
        description: 'ファンファーレ：「ハムチャン」を3体まで出す。ただし、自分の場に1体分の空きを残す。自分の「ハムチャン」すべてを+1/+0する。',
        flavorText: 'ﾊﾑﾊﾑﾊﾑﾁｬﾝ……ﾍﾞｲﾍﾞﾍﾞｲﾍﾞ……\n（全員集合）',
        ...art('x1_tsubumaru_hamuou'),
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN', conditions: { keepFreeSlots: 1 } },
                    { type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN', conditions: { keepFreeSlots: 1 } },
                    { type: 'SUMMON_CARD', targetCardId: 'TOKEN_HAMUCHAN', conditions: { keepFreeSlots: 1 } },
                    { type: 'BUFF_STATS', value: 1, value2: 0, targetType: 'ALL_OTHER_FOLLOWERS', conditions: { characterIn: ['ハムチャン'] } }
                ]
            }
        ]
    },

    // ----- NEUTRAL -----
    {
        id: 'x1_manary_ashiyu', name: '〈足湯〉まなりー', character: 'まなりー', baseCardId: 'c_manary', pack: 'X1',
        cost: 1, type: 'FOLLOWER', attack: 1, health: 2,
        description: 'ファンファーレ：自分のリーダーを1回復する。',
        flavorText: 'チム木で足湯すんのきもちえ～^^\n（2時間目）',
        ...art('x1_manary_ashiyu'),
        attackEffectType: 'WATER',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'HEAL_LEADER', value: 1, targetType: 'SELF' }] }
        ]
    },
    {
        id: 'x1_tsubumaru_yofukashi', name: '〈夜更かし〉つぶまる', character: 'つぶまる', baseCardId: 'c_tsubumaru', pack: 'X1',
        cost: 2, type: 'FOLLOWER', attack: 1, health: 4,
        description: '[守護]\nラストワード：「ハムチャン」1枚を手札に加える。',
        flavorText: 'ﾊﾑﾁｬﾝ……ﾈﾑｲ……ｼｬﾌﾞｯ……',
        ...art('x1_tsubumaru_yofukashi'),
        passiveAbilities: ['WARD'],
        attackEffectType: 'SLASH',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            { trigger: 'LAST_WORD', effects: [{ type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' }] }
        ]
    },
    {
        id: 'x1_alice_renkin', name: '〈錬金術師〉ありす', character: 'ありす', baseCardId: 'c_alice', pack: 'X1',
        cost: 2, type: 'FOLLOWER', attack: 1, health: 2,
        description: 'ファンファーレ：ランダムな相手のフォロワー1体に2ダメージ。\n進化時：カードを1枚引く。',
        flavorText: 'これは課金するべきか…？\nいや、錬成すればいい。',
        ...art('x1_alice_renkin'),
        attackEffectType: 'FIRE',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'RANDOM_DAMAGE', value: 2, value2: 1, targetType: 'OPPONENT' }] },
            { trigger: 'EVOLVE', effects: [{ type: 'DRAW', value: 1 }] }
        ]
    },
    {
        id: 'x1_bucchi_bucchiin', name: '〈ぶっち院〉ぶっちー', character: 'ぶっちー', baseCardId: 'c_bucchi', pack: 'X1',
        cost: 3, type: 'FOLLOWER', attack: 1, health: 2,
        description: 'ファンファーレ：「まなりー」1体を出す。',
        flavorText: 'ぶっちー「やはりてんふぶバースか…今日は一人だけ連れていこう」',
        ...art('x1_bucchi_bucchiin'),
        attackEffectType: 'SLASH',
        relatedCards: ['c_manary'],
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'SUMMON_CARD', targetCardId: 'c_manary' }] }
        ]
    },
    {
        id: 'x1_mono_jusou', name: '〈重装〉Mono', character: 'Mono', baseCardId: 'c_mono', pack: 'X1',
        cost: 5, type: 'FOLLOWER', attack: 4, health: 5,
        description: 'ファンファーレ：相手のフォロワー1体に4ダメージ。',
        flavorText: '俺は四字熟語アンチですよ\n（重装甲は三文字なのでセーフ）',
        ...art('x1_mono_jusou'),
        attackEffectType: 'SHOT',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'DAMAGE', value: 4, targetType: 'SELECT_FOLLOWER' }] }
        ]
    },
    {
        id: 'x1_kasuga_setchu', name: '〈雪中〉かすが', character: 'かすが', baseCardId: 'c_kasuga', pack: 'X1',
        cost: 6, type: 'FOLLOWER', attack: 5, health: 6,
        description: '[守護]\nラストワード：相手のフォロワーすべてに2ダメージ。',
        flavorText: '盞華「うわ、雪山にも適応してきたんですけど！」',
        ...art('x1_kasuga_setchu'),
        passiveAbilities: ['WARD'],
        attackEffectType: 'SLASH',
        triggers: [
            { trigger: 'LAST_WORD', effects: [{ type: 'AOE_DAMAGE', value: 2, targetType: 'ALL_FOLLOWERS' }] }
        ]
    },
];
