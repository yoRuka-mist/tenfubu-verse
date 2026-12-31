import type { Card } from './types';

// ===== 新クラス「幻影の陣」（GENEI）のカード =====
// 効果文はシートの文のまま。絵は game/public/cards/genei/<名前>.png（フォロワーは進化後 <名前>_2.png も）。
// 新しい仕組み（engine.ts）:
//   フォロワーの「体力が0になるとき、1度だけ体力1で耐える。」→ パッシブ GUTS_ONCE（ダメージで 0 になる時だけ。破壊効果では耐えない）
//   フォロワーの「受けるダメージは最大で3」→ パッシブ DAMAGE_CAP
//   リーダー効果（GRANT_LEADER_EFFECT の effectId。説明文は engine.ts の LEADER_EFFECT_TEXT）:
//     guts_once・damage_cap_3・follower_face_double・end_turn_self_damage
//   自分のリーダーへのダメージ → DAMAGE の targetType 'SELF'。リーダーの体力を N にする → SET_LEADER_HP
//   SUMMON_CARD に targetPassive を付けると、出したフォロワーがそのパッシブを得る（幻影の陣）
const art = (file: string, follower = true): Pick<Card, 'imageUrl' | 'evolvedImageUrl'> => follower
    ? { imageUrl: `/cards/genei/${file}.png`, evolvedImageUrl: `/cards/genei/${file}_2.png` }
    : { imageUrl: `/cards/genei/${file}.png` };

export const GENEI_CARDS: Card[] = [
    {
        id: 'c_soushippu', name: '双疾風', cost: 6, type: 'FOLLOWER', attack: 4, health: 2,
        description: '[疾走]\nファンファーレ：相手のフォロワーすべてに3ダメージ。\n超進化時：自分のリーダーの体力の最大値を10にする。自分のリーダーの体力を10にする。自分のリーダーは、「自分のリーダーがダメージを受けるとき、3以上のダメージはすべて3になる。」を得る。',
        ...art('soushippu'),
        passiveAbilities: ['STORM'],
        attackEffectType: 'SLASH',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'AOE_DAMAGE', value: 3, targetType: 'ALL_FOLLOWERS' }] },
            {
                trigger: 'SUPER_EVOLVE', effects: [
                    { type: 'SET_MAX_HP', value: 10, targetType: 'SELF' },
                    { type: 'SET_LEADER_HP', value: 10, targetType: 'SELF' },
                    { type: 'GRANT_LEADER_EFFECT', conditions: { effectId: 'damage_cap_3' } }
                ]
            }
        ]
    },
    {
        id: 'c_masasan', name: 'まささん', cost: 8, type: 'FOLLOWER', attack: 4, health: 4,
        description: '[突進]\nファンファーレ：「死ぬなよ～！」を手札に加える。「ユウリ-NT」を1枚場に出す。\n超進化時：自分のリーダーは5ダメージ受ける。自分のリーダーは「自分のフォロワーが相手のリーダーにダメージを与えるとき、そのダメージを2倍にする。」を得る。',
        ...art('masasan'),
        passiveAbilities: ['RUSH'],
        attackEffectType: 'FIRE',
        relatedCards: ['TOKEN_SHINANAIYO', 'c_yuri_nt'],
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'GENERATE_CARD', targetCardId: 'TOKEN_SHINANAIYO' },
                    { type: 'SUMMON_CARD', targetCardId: 'c_yuri_nt' }
                ]
            },
            {
                trigger: 'SUPER_EVOLVE', effects: [
                    { type: 'DAMAGE', value: 5, targetType: 'SELF' },
                    { type: 'GRANT_LEADER_EFFECT', conditions: { effectId: 'follower_face_double' } }
                ]
            }
        ]
    },
    {
        id: 'c_yuri_nt', name: 'ユウリ-NT', character: 'ユウリ', cost: 4, type: 'FOLLOWER', attack: 3, health: 4,
        description: '[突進][守護][バリア]\nファンファーレ：相手のフォロワー1体に2ダメージ。自分のリーダーに1ダメージ。\n進化時：相手のフォロワー1体に2ダメージ。自分のリーダーに1ダメージ。このフォロワーがダメージを受ける時、受けるダメージは最大で3になる。',
        ...art('yuri_nt'),
        passiveAbilities: ['RUSH', 'WARD', 'BARRIER'],
        attackEffectType: 'WATER',
        triggers: [
            {
                trigger: 'FANFARE', effects: [
                    { type: 'DAMAGE', value: 2, targetType: 'SELECT_FOLLOWER' },
                    { type: 'DAMAGE', value: 1, targetType: 'SELF' }
                ]
            },
            {
                trigger: 'EVOLVE', effects: [
                    { type: 'DAMAGE', value: 2, targetType: 'SELECT_FOLLOWER' },
                    { type: 'DAMAGE', value: 1, targetType: 'SELF' },
                    { type: 'GRANT_PASSIVE', targetPassive: 'DAMAGE_CAP', targetType: 'SELF' }
                ]
            }
        ]
    },
    // まささんが手札に加える（デッキには入れられない）
    {
        id: 'TOKEN_SHINANAIYO', name: '死ぬなよ～！', cost: 0, type: 'SPELL',
        description: '自分の場にあるすべてのフォロワーは、「体力が0になるとき、1度だけ体力1で耐える。」を得る。',
        ...art('shinanaiyo', false),
        triggers: [{ trigger: 'FANFARE', effects: [{ type: 'GRANT_PASSIVE', targetPassive: 'GUTS_ONCE', targetType: 'ALL_FOLLOWERS' }] }]
    },
    {
        id: 's_shindara', name: '死んだらごめん。', cost: 1, type: 'SPELL',
        description: '1枚ドローする。自分のリーダーは、「自分のリーダーの体力が0になるとき、1度だけ体力1で耐える。」を得る。',
        ...art('shindara', false),
        triggers: [{
            trigger: 'FANFARE', effects: [
                { type: 'DRAW', value: 1 },
                { type: 'GRANT_LEADER_EFFECT', conditions: { effectId: 'guts_once' } }
            ]
        }]
    },
    // 出したフォロワーのファンファーレは発動しない（SUMMON_CARD は場に出すだけ）
    {
        id: 's_genei_jin', name: '幻影の陣', cost: 10, type: 'SPELL',
        description: '相手のフォロワーすべてに2ダメージ。「双疾風」「まささん」「ユウリ-NT」を場に出す。それらすべては「体力が0になるとき、1度だけ体力1で耐える。」を得る。自分のリーダーは「自分のリーダーは、自分のターン終了時に1ダメージを受ける。」を得る。',
        ...art('genei_jin', false),
        relatedCards: ['c_soushippu', 'c_masasan', 'c_yuri_nt'],
        triggers: [{
            trigger: 'FANFARE', effects: [
                { type: 'AOE_DAMAGE', value: 2, targetType: 'ALL_FOLLOWERS' },
                { type: 'SUMMON_CARD', targetCardId: 'c_soushippu', targetPassive: 'GUTS_ONCE' },
                { type: 'SUMMON_CARD', targetCardId: 'c_masasan', targetPassive: 'GUTS_ONCE' },
                { type: 'SUMMON_CARD', targetCardId: 'c_yuri_nt', targetPassive: 'GUTS_ONCE' },
                { type: 'GRANT_LEADER_EFFECT', conditions: { effectId: 'end_turn_self_damage' } }
            ]
        }]
    },
    {
        id: 'c_jinrai', name: '迅雷', cost: 3, type: 'FOLLOWER', attack: 1, health: 3,
        description: '[守護] [バリア]\nファンファーレ：自分のリーダーを2回復。1枚ドローする。\n進化時：自分のリーダーを3回復。',
        ...art('jinrai'),
        passiveAbilities: ['WARD', 'BARRIER'],
        attackEffectType: 'THUNDER',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'HEAL_LEADER', value: 2 }, { type: 'DRAW', value: 1 }] },
            { trigger: 'EVOLVE', effects: [{ type: 'HEAL_LEADER', value: 3 }] }
        ]
    },
    {
        id: 'c_tsukasa', name: 'ツカサ', cost: 3, type: 'FOLLOWER', attack: 3, health: 2,
        description: '[疾走]\nファンファーレ：自分のリーダーに2ダメージ。\n進化時：相手のフォロワー1体に3ダメージ。',
        ...art('tsukasa'),
        passiveAbilities: ['STORM'],
        attackEffectType: 'RAY',
        triggers: [
            { trigger: 'FANFARE', effects: [{ type: 'DAMAGE', value: 2, targetType: 'SELF' }] },
            { trigger: 'EVOLVE', effects: [{ type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER' }] }
        ]
    },
];
