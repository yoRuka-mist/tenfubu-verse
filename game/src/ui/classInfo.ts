import { useEffect } from 'react';
import type { ClassType } from '../core/types';

/** GitHub Pages の置き場所（base）つきの URL にする */
export const assetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}${path.startsWith('/') ? path.slice(1) : path}`;
};

export const CLASS_ORDER: readonly ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];

export const CLASS_INFO: Record<ClassType, { name: string; color: string; leader: string }> = {
    SENKA: { name: '盞華', color: '#d2374d', leader: assetUrl('/leaders/senka_leader.png') },
    AJA: { name: 'あじゃ', color: '#3d8fd6', leader: assetUrl('/leaders/azya_leader.png') },
    YORUKA: { name: 'yoRuka', color: '#9a5fe0', leader: assetUrl('/leaders/yoRuka_leader.png') },
    TSUBUMARU: { name: 'つぶまる', color: '#3fb56e', leader: assetUrl('/leaders/tsubumaru_leader.png') },
    // 幻影の陣: リーダーは双疾風（今は仮の絵）
    GENEI: { name: '幻影の陣', color: '#2ab3b8', leader: assetUrl('/cards/genei/leader_soushippu.png') },
};

export const TITLE_BG = assetUrl('/title/background.png');

// Ver 2.0 の画面が出ている間だけ html に v2-rem を付ける（1rem を画面に合わせる。v2.css の先頭を参照）
let v2Users = 0;
export function useV2Rem(): void {
    useEffect(() => {
        v2Users += 1;
        document.documentElement.classList.add('v2-rem');
        return () => {
            v2Users -= 1;
            if (v2Users <= 0) document.documentElement.classList.remove('v2-rem');
        };
    }, []);
}

/** スマホ横向きの配置か（v2.css の @media と同じ条件） */
export const isPhoneLayout = (): boolean =>
    typeof window !== 'undefined' && window.matchMedia('(max-height: 500px)').matches;
