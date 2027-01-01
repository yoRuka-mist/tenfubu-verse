// 遊び方の設定（この端末に残す）
const KEY = 'tenfubu.confirmEndTurn.v1';

/** まだできる事が残っている時、ターンを終える前に確かめるか（初めはオン） */
export const readConfirmEndTurn = (): boolean => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
export const writeConfirmEndTurn = (on: boolean): void => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 覚えられなくても遊べる */ } };
