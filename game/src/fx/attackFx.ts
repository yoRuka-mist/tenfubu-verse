// 攻撃・ダメージのエフェクト（連番の絵）の一覧。ここが唯一の置き場所。
//
// - 絵は tools/fxgen（GPU で描く道具）が書き出す。コマ数・列・速さは tools/fxgen/manifest.json と同じにする
//   （node scripts/check-attack-fx.mjs が照らし合わせる）
// - カードごとの割り当ては cardFxOverrides.ts（カード ID → エフェクト ID）。表に無いカードはカードの attackEffectType のまま
// - 通信・観戦では、相手の版が古くても困らないように「昔からある 12 種（legacy）」を effectType に入れ、
//   新しい種類は別の欄（fx）で送る。古い版は fx を読まずに effectType の絵を出す
import type { Card } from '../core/types.ts';
import { CARD_FX_OVERRIDES } from './cardFxOverrides.ts';

/** 昔からある種類（カードの attackEffectType・通信の effectType に入る値） */
export type LegacyEffectType = NonNullable<Card['attackEffectType']>;

export type FxBlend = 'normal' | 'screen';

export interface AttackFxSound {
    file: string;
    volume: number;
    /** 出てからの遅れ（ミリ秒）。絵の当たりのコマに合わせる */
    delay?: number;
}

export interface AttackFxDef {
    /** 画面に出す名前（見本の画面・表で使う） */
    label: string;
    /** 何を描いたか・どんなカードに向くか */
    note: string;
    /** public/ からの絵のパス */
    src: string;
    /** コマ数・シートの列と行・1 コマの画素・1 秒のコマ数 */
    frames: number;
    cols: number;
    rows: number;
    frameSize: number;
    fps: number;
    /** 画面での大きさ（カード 90×120 の画面での px。リーダーへはさらに 1.25 倍） */
    size: number;
    /** 重ね方。screen は光として足す（暗い所は透ける）*/
    blend: FxBlend;
    /** ぼかした光をもう 1 枚重ねる（軽量モードでは重ねない） */
    glow: boolean;
    /** 古い版へ送る時の代わりの種類 */
    legacy: LegacyEffectType;
    sounds: AttackFxSound[];
}

const sheet = (file: string, frames: number, cols: number, rows: number, fps = 30, frameSize = 320) =>
    ({ src: `/effects/${file}.webp`, frames, cols, rows, fps, frameSize });

const snd = (file: string, volume: number, delay = 0): AttackFxSound => ({ file, volume, delay });

/** 全部のエフェクト。前の 10 種は今までの名前のまま作り直した物、その後ろが新しい種類 */
export const ATTACK_FX = {
    // ---- 作り直した 10 種（名前・役割は今までどおり） ----
    SLASH: {
        label: '斬撃', note: '青白い三日月の一閃と、当たりのきらめきの輪。剣・刀・刃物全般',
        ...sheet('slash', 18, 6, 3), size: 250, blend: 'normal', glow: true, legacy: 'SLASH', sounds: [snd('slash.mp3', 0.5)],
    },
    IMPACT: {
        label: '打撃', note: '反転の 1 コマ → 衝撃の星と輪 → 火花と土煙。拳・殴打',
        ...sheet('impact', 24, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'IMPACT', sounds: [snd('panch1.mp3', 0.6, 100), snd('panch2.mp3', 0.6, 500)],
    },
    SHOT: {
        label: '射撃', note: '弾の筋 → 閃光 → ガラスのようなひびと硝煙',
        ...sheet('shot', 16, 5, 4), size: 200, blend: 'normal', glow: false, legacy: 'SHOT', sounds: [snd('shot.mp3', 0.6), snd('hibi.mp3', 0.4, 400)],
    },
    SUMI: {
        label: '墨', note: '墨の塊が叩きつけられて飛び散り、紫に光る大きな渦から水に溶けるように消える',
        ...sheet('sumi', 26, 7, 4), size: 250, blend: 'normal', glow: false, legacy: 'SUMI', sounds: [snd('yami.mp3', 0.6)],
    },
    WATER: {
        label: '水', note: '水の輪が弾け、渦を巻く大きな水の玉（泡・つや）になって、しぶきで弾ける',
        ...sheet('water', 26, 7, 4), size: 250, blend: 'normal', glow: true, legacy: 'WATER', sounds: [snd('water.mp3', 0.5)],
    },
    FIRE: {
        label: '炎', note: '渦を巻く大きな火の玉が膨らみ、ふちから炎が舐め上がって、煙と火の粉へ崩れる',
        ...sheet('fire', 26, 7, 4), size: 250, blend: 'normal', glow: true, legacy: 'FIRE', sounds: [snd('fire.mp3', 0.5)],
    },
    ICE: {
        label: '氷', note: '雪の結晶が咲いて、鋭い氷の欠片に砕ける',
        ...sheet('ice', 24, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'ICE', sounds: [snd('ice.mp3', 0.5)],
    },
    THUNDER: {
        label: '雷', note: '上から稲妻が落ちて明滅し、当たった所で電気の玉がはぜる',
        ...sheet('thunder', 22, 6, 4), size: 260, blend: 'screen', glow: true, legacy: 'THUNDER', sounds: [snd('thunder.mp3', 0.5)],
    },
    RAY: {
        label: '光', note: '光が集まって玉になり、弾けて光の筋',
        ...sheet('ray', 24, 6, 4), size: 250, blend: 'screen', glow: true, legacy: 'RAY', sounds: [snd('ray.mp3', 0.6)],
    },
    BLUE_FIRE: {
        label: '青い炎', note: '狐火。渦を巻く大きな青い炎の玉と、外を回る鬼火',
        ...sheet('blue_fire', 26, 7, 4), size: 250, blend: 'normal', glow: true, legacy: 'BLUE_FIRE', sounds: [snd('fire.mp3', 0.5)],
    },

    // ---- 新しい種類 ----
    BITE: {
        label: '噛みつき', note: '牙の並んだ上下のあごが加速して噛み合い、赤い閃光と噛み跡。犬・猫・ハムスター・ライオン',
        ...sheet('bite', 22, 6, 4), size: 240, blend: 'normal', glow: false, legacy: 'SLASH', sounds: [snd('panch2.mp3', 0.6, 90)],
    },
    CLAW: {
        label: '爪', note: '太い 3 本の爪あとが順に裂け、赤い閃光と火花。猫・熊・ライオン',
        ...sheet('claw', 20, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'SLASH', sounds: [snd('kiri.mp3', 0.55)],
    },
    STOMP: {
        label: '踏みつけ', note: '足の影 → 地面が放射に割れ、岩の欠片が跳ねて土煙が立つ。象・ゴリラ・大きな動物',
        ...sheet('stomp', 26, 7, 4), size: 260, blend: 'normal', glow: false, legacy: 'IMPACT', sounds: [snd('gan.mp3', 0.6, 60), snd('hibi.mp3', 0.4, 120)],
    },
    TACKLE: {
        label: '体当たり', note: '速さの線 → 横長の衝撃と風の輪。突進・突撃',
        ...sheet('tackle', 20, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'IMPACT', sounds: [snd('Buon.mp3', 0.45), snd('panch1.mp3', 0.6, 60)],
    },
    FEATHER: {
        label: '羽', note: 'つついて白い羽が舞う。鳥（つぶまる）',
        ...sheet('feather', 24, 6, 4), size: 250, blend: 'normal', glow: false, legacy: 'SLASH', sounds: [snd('fon.mp3', 0.5), snd('kirakira.mp3', 0.3, 80)],
    },
    RAPID_PUNCH: {
        label: '拳の連打', note: '小さな当たりが続いて最後に大きく。ナックラー・ジャブ',
        ...sheet('rapid_punch', 24, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'IMPACT',
        sounds: [snd('panch1.mp3', 0.45, 30), snd('panch2.mp3', 0.45, 100), snd('panch1.mp3', 0.45, 165), snd('panch2.mp3', 0.45, 230), snd('panch1.mp3', 0.45, 300), snd('panch2.mp3', 0.45, 365), snd('gan.mp3', 0.7, 430)],
    },
    MOMIJI_FIST: {
        label: '紅葉拳', note: '炎の拳の当たりと舞い散る紅葉。〈紅葉拳〉ユキ・盞華',
        ...sheet('momiji_fist', 24, 6, 4), size: 260, blend: 'normal', glow: true, legacy: 'IMPACT', sounds: [snd('panch1.mp3', 0.6, 30), snd('fire.mp3', 0.45, 60)],
    },
    METEOR_FIST: {
        label: 'メテオフィスト', note: '天から燃え上がる橙の拳が叩きつけられ、炎の衝撃波と地割れが走る。メテオフィスト',
        ...sheet('meteor_fist', 26, 7, 4), size: 270, blend: 'normal', glow: true, legacy: 'IMPACT',
        sounds: [snd('Buon.mp3', 0.45, 0), snd('gan.mp3', 0.65, 130), snd('fire.mp3', 0.5, 145)],
    },
    KICK: {
        label: '蹴り', note: '大きな弧の風と先の当たり。蹴り・脚の速い動物',
        ...sheet('kick', 20, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'IMPACT', sounds: [snd('Buon.mp3', 0.4), snd('panch2.mp3', 0.6, 100)],
    },
    GUNFIRE: {
        label: '銃の連射', note: '曳光弾が次々に当たり、閃光・弾痕・火花、最後に硝煙。機関銃・重装',
        ...sheet('gunfire', 24, 6, 4), size: 250, blend: 'normal', glow: false, legacy: 'SHOT',
        sounds: [0, 66, 133, 200, 266, 333, 400].map(d => snd('shot.mp3', 0.35, d)),
    },
    SNIPE: {
        label: '狙撃', note: '赤い照準が絞られ、1 発の光が画面を貫いて 2 重の輪と破片。狙撃手',
        ...sheet('snipe', 24, 6, 4), size: 260, blend: 'normal', glow: false, legacy: 'SHOT', sounds: [snd('pi.mp3', 0.35), snd('canon.mp3', 0.6, 165)],
    },
    SPEAR: {
        label: '槍', note: '金の光の槍が突き抜ける。槍・ヴァルキリー',
        ...sheet('spear', 20, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'SLASH', sounds: [snd('syakin.mp3', 0.5), snd('kin.mp3', 0.4, 66)],
    },
    SHURIKEN: {
        label: '手裏剣', note: '大きな手裏剣が回りながら 3 方から刺さり、煙玉。忍者',
        ...sheet('shuriken', 24, 6, 4), size: 250, blend: 'normal', glow: false, legacy: 'SHOT',
        sounds: [snd('fon.mp3', 0.4), snd('kin.mp3', 0.4, 100), snd('kin.mp3', 0.35, 133), snd('kin.mp3', 0.35, 166), snd('pa.mp3', 0.4, 300)],
    },
    CARD_THROW: {
        label: 'トランプ', note: '回るトランプが飛び込みカードの花火。道化・手品',
        ...sheet('card_throw', 24, 6, 4), size: 250, blend: 'normal', glow: false, legacy: 'SHOT', sounds: [snd('card_pick.mp3', 0.5), snd('pa.mp3', 0.5, 133), snd('kirakira.mp3', 0.3, 150)],
    },
    IAI: {
        label: '居合', note: '一瞬の静寂 → 横一文字の線が遅れて裂ける。和の刀',
        ...sheet('iai', 22, 6, 4), size: 260, blend: 'normal', glow: true, legacy: 'SLASH', sounds: [snd('syakin.mp3', 0.55), snd('kiri.mp3', 0.6, 133)],
    },
    SHADOW_SLASH: {
        label: '影の斬撃', note: '紫と黒の三日月が十字に交わる。ファントム・闇の剣',
        ...sheet('shadow_slash', 22, 6, 4), size: 250, blend: 'normal', glow: true, legacy: 'SLASH', sounds: [snd('slash.mp3', 0.5), snd('yami.mp3', 0.4, 66)],
    },
    KAGENUI: {
        label: '影縫い', note: '影のたまりが広がり、影の針が四方から刺さって紫の糸で縫い留める',
        ...sheet('kagenui', 24, 6, 4), size: 250, blend: 'normal', glow: false, legacy: 'SUMI', sounds: [snd('kin.mp3', 0.4, 60), snd('yami.mp3', 0.5, 300)],
    },
    INK_BRUSH: {
        label: '墨の筆', note: '筆の一払いとかすれ、朱の印。書・墨流し',
        ...sheet('ink_brush', 24, 6, 4), size: 260, blend: 'normal', glow: false, legacy: 'SUMI', sounds: [snd('Buon.mp3', 0.4), snd('sisiodosi.mp3', 0.5, 170)],
    },
    SAKURA: {
        label: '桜吹雪', note: '花びらが渦を巻いて集まり、桜の形の閃光で弾けて、大量の花びらが吹き散る。花見・桜',
        ...sheet('sakura', 28, 7, 4), size: 260, blend: 'normal', glow: false, legacy: 'RAY', sounds: [snd('kirakira.mp3', 0.5), snd('fon.mp3', 0.4, 160)],
    },
    SOUNDWAVE: {
        label: '音波', note: '拍に合わせて輪が 3 度はじけ音符が舞う。歌・ドラム',
        ...sheet('soundwave', 24, 6, 4), size: 260, blend: 'normal', glow: false, legacy: 'IMPACT', sounds: [snd('shock.mp3', 0.4), snd('shock.mp3', 0.4, 133), snd('shock.mp3', 0.45, 266)],
    },
    HOLY_PILLAR: {
        label: '光の柱', note: '天から太い光の柱が叩きつけられ、足もとに光の魔法陣。聖・天使・祈り',
        ...sheet('holy_pillar', 24, 6, 4), size: 280, blend: 'screen', glow: true, legacy: 'RAY', sounds: [snd('beam.mp3', 0.5), snd('kirakira.mp3', 0.4, 80)],
    },
    MOONLIGHT: {
        label: '月光', note: '満月が昇り、三日月の刃が 2 度斬り抜けて星がまたたく。月・夜',
        ...sheet('moonlight', 24, 6, 4), size: 260, blend: 'normal', glow: true, legacy: 'RAY', sounds: [snd('kiri.mp3', 0.5, 60), snd('kirakira.mp3', 0.35, 100)],
    },
    ALCHEMY: {
        label: '錬成', note: '金の魔法陣が描かれ薬の色の泡が弾ける。錬金・魔法',
        ...sheet('alchemy', 26, 7, 4), size: 260, blend: 'normal', glow: false, legacy: 'FIRE', sounds: [snd('magic_charge.mp3', 0.45), snd('pa.mp3', 0.55, 233)],
    },
    EXPLOSION: {
        label: '爆発', note: '白いとげの閃光 → 大きな火の玉 → 黒煙と破片。大技・爆弾',
        ...sheet('explosion', 30, 7, 5), size: 280, blend: 'normal', glow: true, legacy: 'FIRE', sounds: [snd('explosion.mp3', 0.6)],
    },
    SNOWSTORM: {
        label: '吹雪', note: '白い風が渦を巻き雪を集めて凍てつく閃き。雪・冬',
        ...sheet('snowstorm', 24, 6, 4), size: 260, blend: 'normal', glow: false, legacy: 'ICE', sounds: [snd('fon.mp3', 0.35), snd('ice.mp3', 0.5, 200)],
    },
    BARRIER_BREAK: {
        label: '結界割り', note: '六角の結界が張られ、ひびが入って砕ける。守り・結界',
        ...sheet('barrier_break', 24, 6, 4), size: 250, blend: 'normal', glow: false, legacy: 'ICE', sounds: [snd('hibi.mp3', 0.5, 130), snd('destroy.mp3', 0.5, 233)],
    },
} satisfies Record<string, AttackFxDef>;

export type AttackFxId = keyof typeof ATTACK_FX;

/** 旧い名前の言い換え（LIGHTNING は雷の絵） */
const ALIASES: Record<string, AttackFxId> = { LIGHTNING: 'THUNDER' };

export const isAttackFxId = (id: unknown): id is AttackFxId =>
    typeof id === 'string' && Object.prototype.hasOwnProperty.call(ATTACK_FX, id);

/** 言い換えを正しい ID に（知らない ID は undefined） */
export function canonicalFxId(id: string | null | undefined): AttackFxId | undefined {
    if (!id) return undefined;
    const key = ALIASES[id] ?? id;
    return isAttackFxId(key) ? key : undefined;
}

/** ID からエフェクトの定義を引く（言い換えも通す）。知らない ID は undefined */
export function fxDef(id: string | null | undefined): AttackFxDef | undefined {
    const key = canonicalFxId(id);
    return key ? ATTACK_FX[key] : undefined;
}

type CardLike = Pick<Card, 'id' | 'attackEffectType'> & { defId?: string };

/**
 * カードの攻撃エフェクト。割り当ての表（cardFxOverrides.ts）にあればそれ、無ければカードの attackEffectType。
 * どちらも無い時は fallback（攻撃は SLASH、破壊は IMPACT のように呼ぶ側が決める）
 */
export function attackFxOf(card: CardLike | null | undefined, fallback: string = 'SLASH'): string {
    if (!card) return fallback;
    const defId = card.defId ?? card.id;
    const picked = defId ? CARD_FX_OVERRIDES[defId] : undefined;
    if (picked && isAttackFxId(picked)) return picked;
    return card.attackEffectType || fallback;
}

/** 画面全体で描く斬撃（yoRuka の効果の破壊。絵は components/CutFx.tsx）。連番の絵は無い。古い版には墨の絵で出す */
export const CUT_FX = ['DARK_CUT', 'SPACE_CUT'] as const;
export const isCutFx = (id: unknown): id is typeof CUT_FX[number] => (CUT_FX as readonly unknown[]).includes(id);

/** 通信・観戦で送る形: 古い版も分かる effectType と、新しい種類の fx（今までの種類なら付けない） */
export function wireFx(id: string): { effectType: string; fx?: string } {
    if (isCutFx(id)) return { effectType: 'SUMI', fx: id };
    const def = fxDef(id);
    if (!def || !isAttackFxId(id) || id === def.legacy) return { effectType: id };
    return { effectType: def.legacy, fx: id };
}

/** 受け取った effectType と fx から、出すエフェクトを決める（fx を知らない古い版の絵なら effectType） */
export function fxFromWire(effectType: string, fx?: unknown): string {
    return isAttackFxId(fx) || isCutFx(fx) ? fx : effectType;
}

/** 当たりエフェクトの表示の長さ（ミリ秒） */
export const fxDurationMs = (def: AttackFxDef) => Math.round(def.frames / def.fps * 1000);
