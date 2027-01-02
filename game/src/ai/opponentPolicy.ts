import type { ClassType } from '../core/types';

export type ClassPolicy = {
  faceBias: number;
  tradeBias: number;
  whiteTsubakiPriority: number;
  whiteTsubakiAnswer: number;
  baneBarrierStripValue: number;
  baneSetupLethalValue: number;
  /** 切り札（turnPlanner の isSuperFinisher）が手札・山札に残っている間、超進化 1 回を残しておく価値の上乗せ。大きいほど、なゆた等のつなぎに使わない */
  superEvolveHold?: number;
};

type OpponentAwarePolicy = {
  base: ClassPolicy;
  vs: Record<ClassType, Partial<ClassPolicy>>;
};

const POLICY_PROFILES: Record<ClassType, OpponentAwarePolicy> = {
  SENKA: {
    base: {
      faceBias: 1.2,
      tradeBias: 0.95,
      whiteTsubakiPriority: 1.25,
      whiteTsubakiAnswer: 1.25,
      baneBarrierStripValue: 24,
      baneSetupLethalValue: 22,
      superEvolveHold: 18,
    },
    vs: {
      SENKA: { faceBias: 1.08, tradeBias: 1.02, whiteTsubakiPriority: 1.18, whiteTsubakiAnswer: 1.35 },
      AJA: { faceBias: 1.3, tradeBias: 0.88, whiteTsubakiPriority: 1.4, whiteTsubakiAnswer: 1.15 },
      YORUKA: { faceBias: 1.12, tradeBias: 1.06, whiteTsubakiPriority: 1.08, whiteTsubakiAnswer: 1.48, baneBarrierStripValue: 30, baneSetupLethalValue: 28 },
      TSUBUMARU: { faceBias: 1.15, tradeBias: 1.0, whiteTsubakiPriority: 1.2, whiteTsubakiAnswer: 1.3 },
      GENEI: { faceBias: 1.15, tradeBias: 1.0 },
    },
  },
  AJA: {
    base: {
      faceBias: 0.92,
      tradeBias: 1.16,
      whiteTsubakiPriority: 0.9,
      whiteTsubakiAnswer: 1.1,
      baneBarrierStripValue: 30,
      baneSetupLethalValue: 26,
      superEvolveHold: 22,
    },
    vs: {
      SENKA: { faceBias: 0.86, tradeBias: 1.24, whiteTsubakiPriority: 0.95, whiteTsubakiAnswer: 1.2 },
      AJA: { faceBias: 0.9, tradeBias: 1.18, whiteTsubakiPriority: 0.82, whiteTsubakiAnswer: 1.06 },
      YORUKA: { faceBias: 0.98, tradeBias: 1.1, whiteTsubakiPriority: 0.88, whiteTsubakiAnswer: 1.28, baneBarrierStripValue: 34, baneSetupLethalValue: 30 },
      TSUBUMARU: { faceBias: 0.88, tradeBias: 1.2, whiteTsubakiPriority: 0.9, whiteTsubakiAnswer: 1.15, baneBarrierStripValue: 32, baneSetupLethalValue: 28 },
      GENEI: { faceBias: 0.95, tradeBias: 1.15 },
    },
  },
  YORUKA: {
    base: {
      faceBias: 1.0,
      tradeBias: 1.08,
      whiteTsubakiPriority: 0.95,
      whiteTsubakiAnswer: 1.4,
      baneBarrierStripValue: 42,
      baneSetupLethalValue: 40,
      superEvolveHold: 18,
    },
    vs: {
      SENKA: { faceBias: 0.96, tradeBias: 1.18, whiteTsubakiPriority: 0.9, whiteTsubakiAnswer: 1.58, baneBarrierStripValue: 48, baneSetupLethalValue: 44 },
      AJA: { faceBias: 1.08, tradeBias: 1.0, whiteTsubakiPriority: 1.02, whiteTsubakiAnswer: 1.26, baneBarrierStripValue: 38, baneSetupLethalValue: 36 },
      YORUKA: { faceBias: 1.0, tradeBias: 1.12, whiteTsubakiPriority: 0.92, whiteTsubakiAnswer: 1.46, baneBarrierStripValue: 44, baneSetupLethalValue: 42 },
      TSUBUMARU: { faceBias: 1.04, tradeBias: 1.1, whiteTsubakiPriority: 0.94, whiteTsubakiAnswer: 1.4, baneBarrierStripValue: 40, baneSetupLethalValue: 38 },
      GENEI: { faceBias: 1.04, tradeBias: 1.1 },
    },
  },
  TSUBUMARU: {
    base: {
      faceBias: 1.1,
      tradeBias: 1.0,
      whiteTsubakiPriority: 1.1,
      whiteTsubakiAnswer: 1.2,
      baneBarrierStripValue: 26,
      baneSetupLethalValue: 24,
      superEvolveHold: 22,
    },
    vs: {
      SENKA: { faceBias: 1.0, tradeBias: 1.1, whiteTsubakiPriority: 1.05, whiteTsubakiAnswer: 1.3 },
      AJA: { faceBias: 1.2, tradeBias: 0.92, whiteTsubakiPriority: 1.2, whiteTsubakiAnswer: 1.15 },
      YORUKA: { faceBias: 1.08, tradeBias: 1.05, whiteTsubakiPriority: 1.0, whiteTsubakiAnswer: 1.35, baneBarrierStripValue: 32, baneSetupLethalValue: 30 },
      TSUBUMARU: { faceBias: 1.1, tradeBias: 1.0, whiteTsubakiPriority: 1.1, whiteTsubakiAnswer: 1.2 },
      GENEI: { faceBias: 1.1, tradeBias: 1.0 },
    },
  },
  // 幻影の陣: 疾走・相手のリーダーへの 2 倍で押し切る型。自分のリーダーを削るので、取り合いより顔を寄りにする
  GENEI: {
    base: {
      faceBias: 1.18,
      tradeBias: 0.96,
      whiteTsubakiPriority: 1.0,
      whiteTsubakiAnswer: 1.2,
      baneBarrierStripValue: 26,
      baneSetupLethalValue: 24,
      superEvolveHold: 18,
    },
    vs: {
      SENKA: { faceBias: 1.12, tradeBias: 1.02 },
      AJA: { faceBias: 1.22, tradeBias: 0.92 },
      YORUKA: { faceBias: 1.14, tradeBias: 1.0 },
      TSUBUMARU: { faceBias: 1.16, tradeBias: 0.98 },
      GENEI: { faceBias: 1.18, tradeBias: 0.96 },
    },
  },
};

export function getOpponentAwarePolicy(selfClass: ClassType, enemyClass: ClassType): ClassPolicy {
  const profile = POLICY_PROFILES[selfClass] ?? POLICY_PROFILES.SENKA;
  const vs = profile.vs[enemyClass] ?? {};
  return { ...profile.base, ...vs };
}

export const OPPONENT_AWARE_POLICY_PROFILES = POLICY_PROFILES;
