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
    /** 画面の真ん中から、自分の段・相手の段のカードの中心まで */
    row: number;
    oppRow: number;
    /** 90×120 のカードに対する大きさの倍率（カードの中の数字に使う） */
    cardZoom: number;
    /** リーダーの円の直径と、画面の外へはみ出す分 */
    leader: number;
    oppLeader: number;
    leaderOut: number;
    handW: number;
    handH: number;
    /** 手札を開いた時に見せる高さ（残りは画面の下へ。自分の体力と進化の玉を隠さないため） */
    handShow: number;
    /** ターン終了ボタン */
    turn: number;
    /** ターン終了の列の右の余白と、列の幅（余白も入れて） */
    turnRight: number;
    turnCol: number;
}

const DESKTOP: BoardLayout = { compact: false, side: 340, cardW: 90, cardH: 120, step: 108, row: 70, oppRow: 70, cardZoom: 1, leader: 240, oppLeader: 240, leaderOut: 20, handW: 90, handH: 120, handShow: 120, turn: 160, turnRight: 30, turnCol: 240 };
const TOUCH_PC: BoardLayout = { ...DESKTOP, side: 280, handW: 80, handH: 115, handShow: 115 };

const CARD_MAX = 122, SIDE = 240, CARD_GAP = 12, LEADER_OUT = 22;
/** 自分のリーダーの上の端から、体力の数字・進化の玉の下まで（少し余裕を入れて） */
const LEADER_STRIP = 78;
/** 盤面の左右に残す幅（左: 山札・枚数・使うボタン、右: ターン終了） */
const MARGIN = 268;

/** 画面の大きさ（scale で割った値）から、詰めた配置を決める */
export function compactLayout(width: number, height: number): BoardLayout {
    const field = width - SIDE;
    const cardW = Math.round(Math.max(90, Math.min(CARD_MAX, (field - MARGIN * 2 - CARD_GAP * 4) / 5)));
    const cardH = Math.round(cardW * 4 / 3);
    const handH = 178, handW = Math.round(handH * 80 / 115);
    // 盤面の上下の残りを分ける。自分の側は「体力・進化の玉の帯＋開いた手札」が入る分を取り、相手の側は少し小さくてよい
    const half = (cardH + CARD_GAP) / 2, rest = height - cardH * 2 - CARD_GAP;
    const top = Math.round(Math.max(150, Math.min(rest / 2, rest - LEADER_STRIP - handH))), shift = rest / 2 - top;
    const row = half - shift, oppRow = half + shift;
    const oppLeader = Math.min(260, top + LEADER_OUT), leader = Math.round(Math.min(260, rest - top + LEADER_OUT));
    const handShow = Math.min(handH, leader - LEADER_OUT - LEADER_STRIP);
    const margin = (field - cardW * 5 - CARD_GAP * 4) / 2;
    const turnRight = 26;
    const turn = Math.round(Math.max(160, Math.min(205, (margin - turnRight - 8) / 1.25)));
    return { compact: true, side: SIDE, cardW, cardH, step: cardW + CARD_GAP, row, oppRow, cardZoom: cardW / 90, leader, oppLeader, leaderOut: LEADER_OUT, handW, handH, handShow, turn, turnRight, turnCol: turn * 1.2 + turnRight };
}

const touch = (): boolean => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

/** 今の寸法。画面の大きさが変わった時に updateBoardLayout が書き換える（読む側はその都度ここから読む） */
export const layout: BoardLayout = { ...DESKTOP };

export function updateBoardLayout(width: number, height: number, scale: number): void {
    Object.assign(layout, !touch() ? DESKTOP : window.matchMedia('(pointer: coarse)').matches ? compactLayout(width / scale, height / scale) : TOUCH_PC);
}
