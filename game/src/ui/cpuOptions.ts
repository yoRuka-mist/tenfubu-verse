// CPU 戦の難しさと、相手クラスの選択（ホームと、ランダムマッチの待機の板で使う）
import type { AIDifficulty, ClassType } from '../core/types';
import { CLASS_ORDER } from './classInfo';

export const DIFFICULTIES: { id: AIDifficulty; label: string; color: string }[] = [
    { id: 'EASY', label: 'かんたん', color: '#3fb56e' },
    { id: 'NORMAL', label: 'ふつう', color: '#3d8fd6' },
    { id: 'HARD', label: 'オニ', color: '#d2374d' },
];

export type OpponentPick = ClassType | 'RANDOM';
const CPU_OPPONENT_KEY = 'tenfubu.cpuOpponent.v1';

/** 覚えている CPU の相手クラス */
export const loadCpuOpponent = (): OpponentPick => {
    try {
        const saved = localStorage.getItem(CPU_OPPONENT_KEY);
        return CLASS_ORDER.includes(saved as ClassType) ? saved as ClassType : 'RANDOM';
    } catch { return 'RANDOM'; }
};
export const saveCpuOpponent = (pick: OpponentPick): void => {
    try { localStorage.setItem(CPU_OPPONENT_KEY, pick); } catch { /* 覚えられなくても遊べる */ }
};
