// 対戦の盤面の寸法（どれも画面の倍率 scale を掛ける前の値）。PC は決まった値、スマホ・タブレットは画面の幅と高さから決める

export interface BoardLayout {
    /** 指で使う端末の詰めた配置か（タッチもできる PC は今までの配置のまま） */
    compact: boolean;
    /** 左のカード情報の幅 */
    side: number;
    cardW: number;
    cardH: number;
    /** 盤面のカードの中心どうしの間隔 */
    step: number;
    /** 画面の真ん中から、盤面のカードの中心まで */
    row: number;
    /** 90×120 のカードに対する大きさの倍率（カードの中の数字に使う） */
    cardZoom: number;
    /** リーダーの円の直径と、画面の外へはみ出す分 */
    leader: number;
    leaderOut: number;
    handW: number;
    handH: number;
    /** ターン終了ボタン */
    turn: number;
    /** ターン終了の列の右の余白と、列の幅（余白も入れて） */
    turnRight: number;
    turnCol: number;
}

const DESKTOP: BoardLayout = { compact: false, side: 340, cardW: 90, cardH: 120, step: 108, row: 70, cardZoom: 1, leader: 240, leaderOut: 20, handW: 90, handH: 120, turn: 160, turnRight: 30, turnCol: 240 };
const TOUCH_PC: BoardLayout = { ...DESKTOP, side: 280, handW: 80, handH: 115 };

const CARD_MAX = 122, SIDE = 240, CARD_GAP = 12, LEADER_OUT = 22;
/** 盤面の左右に残す幅（左: 山札・枚数・使うボタン、右: ターン終了） */
const MARGIN = 268;

/** 画面の大きさ（scale で割った値）から、詰めた配置を決める */
export function compactLayout(width: number, height: number): BoardLayout {
    const field = width - SIDE;
    const cardW = Math.round(Math.max(90, Math.min(CARD_MAX, (field - MARGIN * 2 - CARD_GAP * 4) / 5)));
    const cardH = Math.round(cardW * 4 / 3);
    const row = Math.round((cardH + CARD_GAP) / 2);
    const leader = Math.round(Math.min(260, height / 2 - row - cardH / 2 + LEADER_OUT));
    const margin = (field - cardW * 5 - CARD_GAP * 4) / 2;
    const turnRight = 26;
    const turn = Math.round(Math.max(160, Math.min(205, (margin - turnRight - 8) / 1.25)));
    const handH = Math.round(Math.min(178, height / 2 - row - cardH / 2 - 12)), handW = Math.round(handH * 80 / 115);
    return { compact: true, side: SIDE, cardW, cardH, step: cardW + CARD_GAP, row, cardZoom: cardW / 90, leader, leaderOut: LEADER_OUT, handW, handH, turn, turnRight, turnCol: turn * 1.2 + turnRight };
}

const touch = (): boolean => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

/** 今の寸法。画面の大きさが変わった時に updateBoardLayout が書き換える（読む側はその都度ここから読む） */
export const layout: BoardLayout = { ...DESKTOP };

export function updateBoardLayout(width: number, height: number, scale: number): void {
    Object.assign(layout, !touch() ? DESKTOP : window.matchMedia('(pointer: coarse)').matches ? compactLayout(width / scale, height / scale) : TOUCH_PC);
}
