import type { AbilityEffect, Card, Player } from './types';

const team = ['c_yuki', 'c_shieko', 'c_white_tsubaki'];
const summon = (targetCardId: string): AbilityEffect => ({ type: 'SUMMON_CARD', targetCardId });
const knuckleFourRelated = ['c_tenmuho_senka', 'c_shieko', 's_meteor_fist'];

const options: NonNullable<Card['playChoices']> = [
    {
        text: '相手のフォロワーをランダムに4体破壊する。4枚ドローする。自分のリーダーを4回復。相手のリーダーに4ダメージ。',
        effects: [
            { type: 'RANDOM_DESTROY', value: 4, targetType: 'OPPONENT' },
            { type: 'DRAW', value: 4 },
            { type: 'HEAL_LEADER', value: 4, targetType: 'SELF' },
            { type: 'DAMAGE', value: 4, targetType: 'OPPONENT' }
        ]
    },
    {
        text: '「〈てんむほ〉盞華」「しゑこ」を1体ずつ自分の場に出す。「メテオフィスト」を1枚手札に加える。超進化権を1回復する。',
        effects: [
            summon('c_tenmuho_senka'),
            summon('c_shieko'),
            { type: 'GENERATE_CARD', targetCardId: 's_meteor_fist' },
            { type: 'RECOVER_SEP', value: 1 }
        ]
    }
];

export const KNUCKLE_FOUR: Card = {
    id: 's_knuckle_four', name: 'ナックル・フォー', cost: 10, type: 'SPELL',
    description: '次のうち1つを選んで発動する。\n① ' + options[0].text + '\n② ' + options[1].text,
    flavorText: '集まれ！ナックル・フォー！',
    imageUrl: '/cards/knucklefour.webp', attackEffectType: 'IMPACT',
    relatedCards: knuckleFourRelated, playChoices: options
};

// 返す番号はプレイヤーに表示する番号と同じ。①の4ダメージで勝てるなら①。あとは山切れ、相手の盤面と自分の空き枠を考慮。
export function cpuPlayChoice(card: Card, self: Player, enemy: Player): number | undefined {
    if (!card.playChoices) return;
    const guarded = enemy.leaderDamageShield || enemy.leaderEffects?.some(e => e.id === 'guts_once' || e.id === 'damage_cap_3')
        || enemy.board.some(c => c?.passiveAbilities?.includes('LEADER_DAMAGE_CAP'));
    if (enemy.hp <= 4 && !guarded && self.deck.length >= 4) return 1;
    const crowded = enemy.board.filter(c => c && !c.immuneToEffects).length >= 3;
    return self.deck.length < 4 || (!crowded && self.board.filter(Boolean).length <= 2 && self.hp > 6) ? 2 : 1;
}

/** 超進化時に 1 つ選ぶ効果の、CPU の選び方（ユウリ-NT）: 相手に守護がいればケイオスライザー、いなければハリケーンセンダー */
export function cpuEvolveChoice(card: Card, useSep: boolean, enemy: Player): number | undefined {
    if (!useSep || !card.superEvolveChoices) return;
    return enemy.board.some(c => c && !c.immuneToEffects && c.passiveAbilities?.includes('WARD')) ? 2 : 1;
}

// カードリストで効果が決まった8枚。夢の残り火・道連れの鬼火も専用絵を使用。
export const APPROVED_CARDS: Card[] = [
    {
        id: 'c_tenmuho_senka', name: '〈てんむほ〉盞華', character: '盞華', baseCardId: 'c_senka_knuckler',
        cost: 6, type: 'FOLLOWER', attack: 1, health: 2, attackEffectType: 'IMPACT',
        imageUrl: '/cards/tenmuho_senka.webp', evolvedImageUrl: '/cards/tenmuho_senka_2.webp',
        description: '[突進] [ダブル]\nファンファーレ：「しゑこ」1体を自分の場に出す。「メテオフィスト」を1枚手札に加え、そのコストを0にする。\n連携 2：このフォロワーを+1/+2する。\n連携 3：さらに、このフォロワーを+1/+2する。\n進化時：「ユキ」1体を自分の場に出す。\n超進化時：このフォロワー以外の自分のフォロワー1体を選び、[疾走]を付与する。「白ツバキ」1体を自分の場に出す。このフォロワー以外の自分のフォロワーすべてを+1/+1する。',
        passiveAbilities: ['RUSH', 'DOUBLE_ATTACK'], relatedCards: [...team, 's_meteor_fist'],
        rally: [{ allies: 2, attack: 1, health: 2 }, { allies: 3, attack: 1, health: 2 }],
        triggers: [
            { trigger: 'FANFARE', effects: [summon('c_shieko'), { type: 'GENERATE_CARD', targetCardId: 's_meteor_fist', generatedCost: 0 }] },
            { trigger: 'EVOLVE', effects: [summon('c_yuki')] },
            { trigger: 'SUPER_EVOLVE', effects: [
                { type: 'GRANT_PASSIVE', targetPassive: 'STORM', targetType: 'SELECT_OTHER_ALLY_FOLLOWER' },
                summon('c_white_tsubaki'),
                { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_OTHER_FOLLOWERS' }
            ] }
        ]
    },
    {
        id: 's_joint_training', name: '合同稽古', cost: 7, type: 'SPELL',
        description: '「ユキ」「しゑこ」「白ツバキ」を1体ずつ自分の場に出し、それぞれを+0/+1する。この効果で出た「ユキ」と「しゑこ」は[守護]を得る。1枚ドローする。',
        imageUrl: '/cards/joint_training.webp', attackEffectType: 'IMPACT', relatedCards: team,
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'SUMMON_CARD_BUFFED', targetCardId: 'c_yuki', value: 0, value2: 1, targetPassive: 'WARD' },
            { type: 'SUMMON_CARD_BUFFED', targetCardId: 'c_shieko', value: 0, value2: 1, targetPassive: 'WARD' },
            { type: 'SUMMON_CARD_BUFFED', targetCardId: 'c_white_tsubaki', value: 0, value2: 1 },
            { type: 'DRAW', value: 1 }
        ] }]
    },
    {
        id: 'c_god_aja', name: '〈ゴッド〉あじゃ', character: 'あじゃ', baseCardId: 'c_azya',
        cost: 8, type: 'FOLLOWER', attack: 7, health: 7, attackEffectType: 'THUNDER',
        imageUrl: '/cards/god_aja.webp', evolvedImageUrl: '/cards/god_aja_2.webp',
        description: 'ファンファーレ：自分のリーダーを2回復。\n超進化時：このフォロワーは他のすべてのカードの効果を受けず、ダメージも受けない。（破壊、バウンス、必殺、デバフも無効）',
        triggers: [{ trigger: 'FANFARE', effects: [{ type: 'HEAL_LEADER', targetType: 'SELF', value: 2 }] }],
        immuneOnSuperEvolve: true
    },
    {
        id: 's_visitor', name: 'おまえはビジターや！', cost: 2, type: 'SPELL',
        description: '相手のフォロワー1体に2ダメージ。\n自分のリーダーを1回復。',
        imageUrl: '/cards/visitor.webp', attackEffectType: 'THUNDER',
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'DAMAGE', targetType: 'SELECT_FOLLOWER', value: 2 },
            { type: 'HEAL_LEADER', targetType: 'SELF', value: 1 }
        ] }]
    },
    {
        id: 's_delete_data', name: '人生縛り・データ消去', cost: 6, type: 'SPELL',
        description: '場のフォロワーすべてを破壊する。',
        imageUrl: '/cards/delete_data.webp', attackEffectType: 'THUNDER',
        triggers: [{ trigger: 'FANFARE', effects: [{ type: 'DESTROY', targetType: 'ALL_OTHER_FOLLOWERS' }] }]
    },
    {
        id: 's_meteor_fist', name: 'メテオフィスト', cost: 1, type: 'SPELL',
        description: '相手のフォロワーかリーダーを選び、1ダメージを与える。\n連携 2：さらに追加で、フォロワーなら3ダメージ、リーダーなら1ダメージ。',
        imageUrl: '/cards/meteor_fist.webp',
        attackEffectType: 'IMPACT',
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'DAMAGE', targetType: 'SELECT_ENEMY_OR_LEADER', value: 1 },
            { type: 'DAMAGE', targetType: 'SELECT_ENEMY_OR_LEADER', value: 3, leaderValue: 1, conditions: { allyCount: 2 } }
        ] }]
    },
    {
        id: 's_dream_ember', name: '夢の残り火', cost: 2, type: 'SPELL',
        description: '相手のフォロワー1体に2ダメージ。\n残夢 5：2ダメージではなく5ダメージ。\nその後、自分の墓地を1増やす。',
        imageUrl: '/cards/dream_ember.webp', attackEffectType: 'BLUE_FIRE',
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'DAMAGE', targetType: 'SELECT_FOLLOWER', value: 2, graveyardOverride: { min: 5, value: 5 } },
            { type: 'ADD_GRAVEYARD', value: 1 }
        ] }]
    },
    {
        id: 's_michizure_onibi', name: '道連れの鬼火', cost: 2, type: 'SPELL',
        description: '自分のフォロワー1体と相手のフォロワー1体を選び、破壊する。\nその後、自分の墓地を1増やす。',
        imageUrl: '/cards/michizure_onibi.webp', attackEffectType: 'FIRE',
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'DESTROY', targetType: 'SELECT_ALLY_FOLLOWER', targetSlot: 0, requireTarget: true },
            { type: 'DESTROY', targetType: 'SELECT_FOLLOWER', targetSlot: 1, requireTarget: true },
            { type: 'ADD_GRAVEYARD', value: 1 }
        ] }]
    },
    {
        id: 'c_hamu_king', name: 'ハムキング', cost: 5, type: 'FOLLOWER', attack: 2, health: 3, attackEffectType: 'IMPACT',
        imageUrl: '/cards/hamuking.webp', evolvedImageUrl: '/cards/hamuking_2.webp',
        description: '[突進]\nファンファーレ：自分のリーダーは、「自分の場に「ハムチャン」が出た時、このゲーム中に自分の場に出た「ハムチャン」の合計が10体以上なら+1/+0する。」を得る。「ハムチャン」2体を場に出す。\n進化時：相手のランダムなフォロワー1体を破壊する。',
        passiveAbilities: ['RUSH'],
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [
            { trigger: 'FANFARE', effects: [
                { type: 'GRANT_LEADER_EFFECT', conditions: { effectId: 'hamuchan_atk_10' } },
                summon('TOKEN_HAMUCHAN'),
                summon('TOKEN_HAMUCHAN')
            ] },
            { trigger: 'EVOLVE', effects: [
                { type: 'RANDOM_DESTROY', value: 1, targetType: 'OPPONENT' }
            ] }
        ]
    },
    // つぶまるの動物 5 枚（Ver 2.29）
    {
        id: 'c_norinorisu', name: 'ノリノリス', cost: 2, type: 'FOLLOWER', attack: 2, health: 1, attackEffectType: 'SLASH',
        imageUrl: '/cards/norinorisu.webp', evolvedImageUrl: '/cards/norinorisu_2.webp',
        description: 'ファンファーレ：コンボ 3：自分の他のフォロワーすべてを+1/+1する。\nコンボ 6：自分の他のフォロワー1体を選び、[疾走]を付与する。\n進化時：相手のランダムなフォロワー1体に1ダメージ。これをX回行う。Xは自分の場のフォロワーの数。',
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_OTHER_FOLLOWERS', conditions: { combo: 3 } },
            { type: 'GRANT_PASSIVE', targetPassive: 'STORM', targetType: 'SELECT_OTHER_ALLY_FOLLOWER', conditions: { combo: 6 } }
        ] }, { trigger: 'EVOLVE', effects: [
            { type: 'RANDOM_DAMAGE_BY_ALLIES', value: 1 }
        ] }]
    },
    {
        id: 'c_gekiokojo', name: '激オコジョ', cost: 2, type: 'FOLLOWER', attack: 1, health: 1, attackEffectType: 'SLASH',
        imageUrl: '/cards/gekiokojo.webp', evolvedImageUrl: '/cards/gekiokojo_2.webp',
        description: '[突進]\nファンファーレ：コンボ X：自分を+X/+Xする。\n進化時：相手のフォロワーを1体選び、Xダメージ。Xはこのフォロワーの攻撃力。',
        passiveAbilities: ['RUSH'],
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'COMBO_BUFF_SELF', value: 1, value2: 1 }
        ] }, { trigger: 'EVOLVE', effects: [
            { type: 'DAMAGE', targetType: 'SELECT_FOLLOWER', valueFromAttack: true }
        ] }]
    },
    {
        id: 'c_samishika', name: 'サミシカ', cost: 2, type: 'FOLLOWER', attack: 2, health: 1, attackEffectType: 'IMPACT',
        imageUrl: '/cards/samishika.webp', evolvedImageUrl: '/cards/samishika_2.webp',
        description: 'ファンファーレ：「ハムチャン」を2枚手札に加える。',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' },
            { type: 'GENERATE_CARD', targetCardId: 'TOKEN_HAMUCHAN' }
        ] }]
    },
    {
        id: 'c_doyagi', name: 'ドヤギ', cost: 3, type: 'FOLLOWER', attack: 1, health: 3, attackEffectType: 'IMPACT',
        imageUrl: '/cards/doyagi.webp', evolvedImageUrl: '/cards/doyagi_2.webp',
        description: 'ファンファーレ：「ハムチャン」を2体場に出す。コンボ 3：さらに、相手のフォロワー1体に5ダメージ。',
        relatedCards: ['TOKEN_HAMUCHAN'],
        triggers: [{ trigger: 'FANFARE', effects: [
            summon('TOKEN_HAMUCHAN'),
            summon('TOKEN_HAMUCHAN'),
            { type: 'DAMAGE', value: 5, targetType: 'SELECT_FOLLOWER', conditions: { combo: 3 } }
        ] }]
    },
    {
        // コンボ 4 からは、選ぶ 1 体の代わりに全員へ
        id: 'c_shintsubu', name: 'つぶまる茶', cost: 3, type: 'FOLLOWER', attack: 2, health: 2, attackEffectType: 'SLASH',
        imageUrl: '/cards/shintsubu.webp', evolvedImageUrl: '/cards/shintsubu_2.webp',
        description: 'ファンファーレ：相手のフォロワーを1体選び、4ダメージ。\nコンボ 4：1体ではなく、相手のフォロワーすべてに4ダメージ。\n超進化時：[疾走]を得る。',
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'DAMAGE', value: 4, targetType: 'SELECT_FOLLOWER', conditions: { maxCombo: 3 } },
            { type: 'AOE_DAMAGE', value: 4, targetType: 'ALL_FOLLOWERS', conditions: { combo: 4 } }
        ] }, { trigger: 'SUPER_EVOLVE', effects: [
            { type: 'GRANT_PASSIVE', targetPassive: 'STORM', targetType: 'SELF' }
        ] }]
    },
    {
        id: 'c_tsubumaru_ao', name: 'つぶまる紺', cost: 8, type: 'FOLLOWER', attack: 3, health: 3, attackEffectType: 'ICE',
        imageUrl: '/cards/tsubumaru_ao.webp', evolvedImageUrl: '/cards/tsubumaru_ao_2.webp',
        description: '[守護]\nファンファーレ：相手のフォロワー1体を選び、「ハムチャン」に変化させる。「つぶまる茶」、「つぶまる」、「ハムチャン」を場に出す。それらは[突進]を得る。自分の手札が最大枚数-3になるまでドローする。\n超進化時：相手の「ハムチャン」以外のランダムなフォロワー2体を「ハムチャン」に変化させる。自分の他のフォロワーすべてを+1/+1する。「退職代行」1枚を手札に加える。',
        passiveAbilities: ['WARD'],
        relatedCards: ['c_shintsubu', 'c_tsubumaru', 'TOKEN_HAMUCHAN', 's_resignation_proxy'],
        triggers: [{ trigger: 'FANFARE', effects: [
            { type: 'TRANSFORM', value: 1, targetCardId: 'TOKEN_HAMUCHAN', targetType: 'SELECT_FOLLOWER' },
            { type: 'SUMMON_CARD_RUSH', targetCardId: 'c_shintsubu' },
            { type: 'SUMMON_CARD_RUSH', targetCardId: 'c_tsubumaru' },
            { type: 'SUMMON_CARD_RUSH', targetCardId: 'TOKEN_HAMUCHAN' },
            { type: 'DRAW_UNTIL', belowHandLimit: 3 }
        ] }, { trigger: 'SUPER_EVOLVE', effects: [
            { type: 'TRANSFORM', value: 2, targetCardId: 'TOKEN_HAMUCHAN', targetType: 'OPPONENT', skipSameCard: true },
            { type: 'BUFF_STATS', value: 1, value2: 1, targetType: 'ALL_OTHER_FOLLOWERS' },
            { type: 'GENERATE_CARD', targetCardId: 's_resignation_proxy' }
        ] }]
    },
    {
        id: 'c_moukaeru', name: 'モウカエル', cost: 3, type: 'FOLLOWER', attack: 1, health: 2, attackEffectType: 'IMPACT',
        imageUrl: '/cards/moukaeru.webp', evolvedImageUrl: '/cards/moukaeru_2.webp',
        description: 'ファンファーレ：自分の他のフォロワーすべてを手札に戻す。自分を+X/+Xする。相手のランダムなフォロワー1体に2ダメージ。これをX回行う。Xは手札に戻したフォロワーの数。\n進化時：相手のフォロワー1体に3ダメージ。',
        triggers: [
            { trigger: 'FANFARE', effects: [
                { type: 'RECALL_ALLIES', value: 1, value2: 1, hitDamage: 2, targetType: 'ALL_OTHER_FOLLOWERS' }
            ] },
            { trigger: 'EVOLVE', effects: [
                { type: 'DAMAGE', value: 3, targetType: 'SELECT_FOLLOWER' }
            ] }
        ]
    }
];
