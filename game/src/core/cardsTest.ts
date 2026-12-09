import type { Card } from './types';

// 複数の対象を選ぶ仕組みの試験用カード。MOCK_CARDS・カードの所属表に入れないので、デッキ・ギャラリーには出ない（scripts/check-multi-target.mjs で使う）
export const TEST_MULTI_CARDS: Card[] = [
    {
        id: 'test_multi_bolt', name: '試験: 三連の雷', cost: 1, type: 'SPELL',
        description: '相手のフォロワーを1〜3体選ぶ。1体目に3ダメージ、2体目に2ダメージ、3体目に1ダメージ。',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{
                type: 'DAMAGE', targetType: 'SELECT_FOLLOWER', value: 1, select: { min: 1, max: 3 },
                slots: [{ type: 'DAMAGE', value: 3 }, { type: 'DAMAGE', value: 2 }, { type: 'DAMAGE', value: 1 }],
            }],
        }],
    },
    {
        id: 'test_multi_bless', name: '試験: 二人への祝福', cost: 1, type: 'FOLLOWER', attack: 1, health: 1,
        description: 'ファンファーレ：自分の他のフォロワーを0〜2体選ぶ。それらを+1/+1する。',
        triggers: [{
            trigger: 'FANFARE',
            effects: [{ type: 'BUFF_STATS', targetType: 'SELECT_OTHER_ALLY_FOLLOWER', value: 1, value2: 1, select: { min: 0, max: 2 } }],
        }],
    },
];
