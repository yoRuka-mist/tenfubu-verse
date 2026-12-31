import { useEffect, type CSSProperties } from 'react';
import type { ClassType } from '../core/types';

/** GitHub Pages の置き場所（base）つきの URL にする */
export const assetUrl = (path: string): string => {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}${path.startsWith('/') ? path.slice(1) : path}`;
};

export const CLASS_ORDER: readonly ClassType[] = ['SENKA', 'AJA', 'YORUKA', 'TSUBUMARU', 'GENEI'];

export interface ClassInfo {
    name: string;
    color: string;
    leader: string;
    /** リーダー絵の中の顔の位置（絵の高さを 1 とした、上からの目とあご先の高さ）。絵を差し替えたら測り直す */
    face: { eye: number; chin: number };
}

export const CLASS_INFO: Record<ClassType, ClassInfo> = {
    SENKA: { name: '盞華', color: '#d2374d', leader: assetUrl('/leaders/senka_leader.png'), face: { eye: 0.354, chin: 0.478 } },
    AJA: { name: 'あじゃ', color: '#3d8fd6', leader: assetUrl('/leaders/azya_leader.png'), face: { eye: 0.328, chin: 0.468 } },
    YORUKA: { name: 'Y', color: '#9a5fe0', leader: assetUrl('/leaders/yoRuka_leader.png'), face: { eye: 0.333, chin: 0.460 } },
    TSUBUMARU: { name: 'つぶまる', color: '#3fb56e', leader: assetUrl('/leaders/tsubumaru_leader.png'), face: { eye: 0.289, chin: 0.420 } },
    // 幻影の陣: リーダーは双疾風（今は仮の絵）
    GENEI: { name: '幻影の陣', color: '#2ab3b8', leader: assetUrl('/cards/genei/leader_soushippu.webp'), face: { eye: 0.256, chin: 0.365 } },
};

/**
 * リーダーの顔のアイコン（className に v-face を付けた正方形の要素に渡す）。
 * 絵ごとに顔の大きさと位置が違うので、目からあごまでの長さと目の高さを枠に対してそろえる。
 * 枠ごとの大きさと高さは CSS の --fu・--fy（v2.css の .v-face を参照）
 */
export const leaderFace = (info: ClassInfo): CSSProperties => ({
    backgroundImage: `url(${info.leader})`,
    '--f-eye': info.face.eye,
    '--f-scale': 1 / (info.face.chin - info.face.eye),
} as CSSProperties);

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
