export type ClassType = 'SENKA' | 'AJA' | 'YORUKA' | 'TSUBUMARU' | 'GENEI';

export type AIDifficulty = 'EASY' | 'NORMAL' | 'HARD';

// Audio settings type (shared across screens)
export interface AudioSettings {
    bgm: number;
    se: number;
    voice: number;
    bgmEnabled: boolean;
    seEnabled: boolean;
    voiceEnabled: boolean;
    streamingMode: boolean; // 配信モード: Content ID に登録された BGM を流さない
}

export type CardType = 'FOLLOWER' | 'SPELL';

// Card Abilities
export type PassiveAbility = 'WARD' | 'STORM' | 'RUSH' | 'BANE' | 'DOUBLE_ATTACK' | 'COST_REDUCTION' | 'STEALTH' | 'IMMUNE_TO_FOLLOWER_DAMAGE' | 'IMMUNE_TO_DAMAGE_MY_TURN' | 'BARRIER' | 'AURA' | 'LEADER_DAMAGE_CAP' | 'GUTS_MY_TURN' | 'GUTS_ONCE' | 'DAMAGE_CAP' | 'DRAIN'; // 守護, 疾走, 突進, 必殺, ダブル, 節約, 隠密, 交戦ダメ無効, 自ターン無敵, バリア, オーラ, リーダーダメージ上限, 根性(自ターン), 1度だけ体力1で耐える, 受けるダメージは最大3, ドレイン
export type TriggerType = 'FANFARE' | 'LAST_WORD' | 'EVOLVE' | 'SUPER_EVOLVE' | 'END_OF_TURN' | 'START_OF_TURN' | 'ON_ATTACK' | 'ON_LEADER_HEAL'; // ファンファーレ, ラストワード, 進化時, 超進化時, ターン終了時, ターン開始時, 攻撃時, 自分のリーダーが回復するたび

export type EffectType =
    | 'DESTROY' | 'RANDOM_DESTROY' | 'DESTROY_SELF' | 'DESTROY_AND_STEAL' | 'DESTROY_AND_GENERATE'
    | 'BOUNCE' | 'RANDOM_BOUNCE'
    | 'RETURN_TO_HAND'
    | 'DRAW' | 'ADD_GRAVEYARD'
    | 'SUMMON' | 'SUMMON_CARD' | 'SUMMON_CARD_RUSH' | 'SUMMON_CARD_BUFFED' | 'SUMMON_CARD_FILL_BOARD'
    | 'GRANT_PASSIVE'
    | 'DAMAGE' | 'SELECT_DAMAGE' | 'RANDOM_DAMAGE' | 'AOE_DAMAGE' | 'SELECT_DAMAGE_ALL' | 'DAMAGE_LEADER' | 'RANDOM_DAMAGE_BY_TURN' | 'RANDOM_DAMAGE_BY_ALLIES'
    | 'SET_MAX_HP' | 'SET_LEADER_HP' // 最大体力を N に（targetType OPPONENT・SELF）、リーダーの体力を N に（幻影の陣）
    | 'HEAL_LEADER' | 'HEAL_FOLLOWER' | 'BUFF_STATS' | 'GENERATE_CARD' | 'COST_REDUCTION' | 'CUSTOM' | 'RANDOM_SET_HP'
    | 'REDUCE_HAND_COST' | 'GRANT_LEADER_DAMAGE_SHIELD' | 'VISUAL_BUFF_ONLY'
    | 'RETURN_TO_HAND_SELF' | 'RECALL_ALLIES' | 'PP_RESTORE' | 'RECOVER_SEP' | 'DRAW_UNTIL' | 'REDUCE_ALL_HAND_COST' | 'TRANSFORM' | 'GRANT_LEADER_EFFECT' | 'COMBO_BUFF_SELF' | 'RANDOM_DAMAGE_BY_HAND' // つぶまるデッキ用: バウンス(自), PP回復, 超進化権回復(上限2), N枚までドロー, 全手札コスト減, 変化, リーダー効果付与, コンボバフ, 手札枚数分ランダムダメージ
    | 'GRANT_TAG' // 場の味方にタグ（ナックラー等）を付ける
    | 'SELF_EVOLVE'; // このカード自身が進化する（superEvolve: true なら超進化）。EP・SEP も、その番の進化の権利も使わない。進化時・超進化時の効果は発動する（対象や効果を選ぶ物は、選べないので発動しない）

export interface AbilityEffect {
    graveyardOverride?: { min: number; value: number };
    type: EffectType;
    value?: number; // X value (damage, count, etc)
    value2?: number; // Y value (optional second param)
    leaderValue?: number; // DAMAGE + SELECT_ENEMY_OR_LEADER: リーダーを選んだ時のダメージ（無ければ value）
    targetType?: 'SELF' | 'OPPONENT' | 'ALL_FOLLOWERS' | 'ALL_OTHER_FOLLOWERS' | 'RANDOM_FOLLOWER' | 'RANDOM_ENEMY_FOLLOWER' | 'HIGHEST_ATTACK_ENEMY_FOLLOWER' | 'SELECT_FOLLOWER' | 'SELECT_ENEMY_OR_LEADER' | 'SELECT_ALLY_FOLLOWER' | 'SELECT_OTHER_ALLY_FOLLOWER'; // More specific usage
    targetPassive?: PassiveAbility; // For GRANT_PASSIVE。SUMMON_CARD に付けると出したフォロワーがこの能力を得る
    targetCardId?: string; // For SUMMON
    generatedCost?: number; // GENERATE_CARD: 手札に加えたカードのコストをこの値にする（無ければ元のコスト）
    targetTag?: string; // For GRANT_TAG
    // 条件。出した時（効果を並べる時）に判定: minTurn・bothMaxPpAtLeast（両者の最大PP）・combo・maxCombo・hamuchanSummoned（自分の場に出たハムチャンの累計）・allyCount（このカード以外の自分のフォロワーの数）
    // 解決の直前に判定: minGraveyard・maxGraveyard（自分の墓地の枚数。スペルは自身を除く）
    // 対象の絞り込み: tag・characterIn（人物名）・passive（その能力を持つものだけ）。召喚: keepFreeSlots（場にこの数の空きを残す）
    conditions?: { [key: string]: any }; // Flexible conditions
    necromance?: number; // ネクロマンス: 墓地のカードを消費して発動（指定数以上必要）
    valueFromAttack?: boolean; // 進化時・超進化時の効果: value の代わりに、進化した後のこのフォロワーの攻撃力を使う（効果を並べる時に value へ写す）
    skipSameCard?: boolean; // TRANSFORM: 変化した後と同じカードは、ランダムな対象から外す
    hitDamage?: number; // RECALL_ALLIES: 手札に戻した数だけ、相手のランダムなフォロワー1体にこのダメージ
    minCost?: number; // REDUCE_ALL_HAND_COST用: コスト減少の下限
    belowHandLimit?: number; // DRAW_UNTIL: 手札の最大枚数より何枚少ない所まで引くか
    // 対象を複数選ぶ（targetType の SELECT_* の中から、順番つきで min〜max 体）。選べる数が足りなければ min・max も選べる数まで下がる。
    // 出す時の操作で instanceId の配列（targetIds）を送り、ホストが数・順番・選べる対象かを確かめる
    select?: { min: number; max: number };
    // 選んだ順番ごとの効果（1 体目に slots[0]、2 体目に slots[1]…）。無ければこの効果そのものを選んだ全員に
    slots?: AbilityEffect[];
    /** 選べる対象が 1 体もいなければプレイ不可 */
    requireTarget?: boolean;
    /** PLAY_CARD.targetIds の何番目を使うか（未指定時は従来通り targetIds[0]） */
    targetSlot?: number;
    /** SELECT_FOLLOWER: 隠密・オーラを持つ相手のフォロワーも選べる */
    ignoreHidden?: boolean;
    /** AOE_DAMAGE: 対象を並べた時に決めず、解決する時に場にいる全員に当てる（同じ効果を続けて行うカード用） */
    liveTargets?: boolean;
    /** SELF_EVOLVE: true なら超進化 */
    superEvolve?: boolean;
}

export interface TriggerDefinition {
    trigger: TriggerType;
    effects: AbilityEffect[]; // Ordered list of effects
}

// 所属パック（BASE: 基本、X1: 拡張 1 弾『天下布舞 弐ノ舞 -ニュージェネシス-』）
export type CardPack = 'BASE' | 'X1';

export interface Card {
    id: string; // デッキに入れると p1_c0 のように上書きされる。カードの種類を見分ける時は defId
    defId?: string; // 元のカード定義の ID（上書きしない）。特定のカード・能力の出どころの判定に使う
    character?: string; // 人物名（二つ名版も元と同じ）。無ければ name。人物に効く効果の判定に使う
    baseCardId?: string; // 二つ名版の元のカード（絵が無い時の代わりの絵）
    pack?: CardPack;
    name: string;
    cost: number;
    baseCost?: number; // Original cost for recalculation
    type: CardType;
    attack?: number; // For followers
    health?: number; // For followers
    description: string;
    attackEffectType?: 'SLASH' | 'FIREBALL' | 'LIGHTNING' | 'IMPACT' | 'SHOT' | 'SUMI' | 'WATER' | 'RAY' | 'ICE' | 'THUNDER' | 'FIRE' | 'BLUE_FIRE';
    tags?: string[]; // e.g. 'Knuckler'

    playChoices?: { text: string; effects: AbilityEffect[] }[];
    /** 超進化時に 1 つ選ぶ効果（EVOLVE の payload.choice で 1 から数えた番号を送る）。対象を選ぶ効果（SELECT_*）は入れられない */
    superEvolveChoices?: { text: string; effects: AbilityEffect[] }[];
    rally?: { allies: number; attack: number; health: number }[];
    immuneOnSuperEvolve?: boolean;

    // New ability system
    passiveAbilities?: PassiveAbility[];
    triggers?: TriggerDefinition[]; // List of triggers with composed effects

    // Legacy support (to be migrated)
    effectId?: string;
    triggerAbilities?: { [key: string]: AbilityEffect };

    // 手札で働く効果（条件を満たすとコスト減少等）
    handEffect?: {
        trigger: 'ON_EVOLVE' | 'ON_SUPER_EVOLVE' | 'ON_ENEMY_FOLLOWER_DESTROY' | 'ON_ALLY_LEAVE_BOARD'; // 発動条件
        effect: 'COST_REDUCTION'; // 効果
        value: number; // 減少値
    };

    imageUrl?: string;
    evolvedImageUrl?: string; // 進化後の画像URL
    flavorText?: string; // フレーバーテキスト（カードの世界観説明）
    relatedCards?: string[]; // ギャラリー用：このカードが召喚/生成するカードのID配列

    // Instance ID for cards in hand/deck (runtime)
    instanceId?: string;
}

export interface BoardCard extends Card {
    transformedFrom?: { id: string; image?: string }; // 変化で場に出たカードの、元のカード（同じ場所で入れ替わって見せるため）
    selfEvolved?: 'EVOLVE' | 'SUPER_EVOLVE'; // カードの効果で進化した（盤面の上でくるっと回る簡単な演出を出すため）
    rallyReached?: number;
    immuneToEffects?: boolean;
    instanceId: string;
    currentAttack: number;
    currentHealth: number;
    maxHealth: number;
    canAttack: boolean;
    attacksMade: number; // Track for double attack
    hasEvolved?: boolean; // Track evolution state
    turnPlayed: number; // For Rush turn restriction
    hasBarrier?: boolean; // Barrier state (Damage 0 once)
    baseAttack?: number; // Original attack before buffs
    baseHealth?: number; // Original health before buffs
    hadStealth?: boolean; // Had Stealth when played (for Ward ignore after Stealth is removed)
}

export interface Player {
    id: string;
    name: string;
    class: ClassType;
    hp: number;
    maxHp: number;
    pp: number;
    maxPp: number;
    sep: number; // Super Evolution Points
    deck: Card[];
    hand: Card[];
    graveyard: Card[];
    board: (BoardCard | null)[]; // Max 5 slots

    // Evolution tracking
    evolutionsUsed: number; // Number of evolutions used (max 2)
    canEvolveThisTurn: boolean; // Can only evolve once per turn

    // Extra PP (後攻救済システム)
    // 後攻のみ使用可能: 1~5ターン目に1回、6ターン目以降に1回、計2回まで
    extraPpUsedEarly: boolean;  // 1~5ターン目で使用済みか
    extraPpUsedLate: boolean;   // 6ターン目以降で使用済みか
    extraPpActive: boolean;     // 現在のターンでエクストラPPを有効化しているか

    // Leader damage shield (次にリーダーが受けるダメージを0にする)
    leaderDamageShield?: boolean;

    // コンボカウンター（そのターンにプレイしたカードの枚数）
    comboCount: number;

    // このゲーム中に自分の場に出た「ハムチャン」の累計体数
    hamuchanSummonedCount?: number;

    // リーダー効果（永続的な効果、例: ハムチャンが場に出た時疾走を得る）
    leaderEffects?: LeaderEffect[];
}

// リーダー効果定義
export interface LeaderEffect {
    id: string; // 効果識別子
    description: string; // 効果説明
}

export type GamePhase = 'INIT' | 'MULLIGAN' | 'TURN_START' | 'MAIN' | 'COMBAT' | 'TURN_END' | 'GAME_OVER';

export interface StatFxEvent {
    seq: number;
    targetPid: string;
    targetInstanceId: string;
    atkDelta: number;
    hpDelta: number;
    reason: 'BUFF_STATS' | 'COMBO' | 'RALLY' | 'SET_HP' | 'SUMMON_BUFF';
}

export type MatchFinishReason = 'normal' | 'surrender' | 'disconnect' | 'deckout';

export interface GameState {
    phase: GamePhase;
    turnCount: number;
    activePlayerId: string;
    players: { [id: string]: Player };
    winnerId?: string;
    winReason?: 'DECK_OUT' | 'SURRENDER' | 'DISCONNECT'; // 決着の理由（山札切れ・降参はエンジン、切断はローカル reducer で確定）
    logs: string[];
    rngSeed: number;
    firstPlayerId: string;
    lastHash?: string;
    actionSequence?: number;
    effectSequence?: number;
    rejectedEndTurn?: boolean;
    // 演出専用（getStateCheck の照合対象外）: 実際に変わったスタッツ変化の記録
    statFxSeq?: number;
    statFxEvents?: StatFxEvent[];
    // Host only: battle actions waiting to be sent after render (never sent over the wire).
    netOutbox?: { action: GameAction; sequence: number; effectsBefore: number; request?: number }[];
    pendingEffects: {
        sourceCard: Card | BoardCard;
        effect: AbilityEffect;
        targetId?: string;
        targetIds?: string[]; // Multiple targets
        sourcePlayerId: string;
    }[];
}

export type GameAction =
    | { type: 'START_GAME' }
    | { type: 'PLAY_CARD'; playerId: string; payload: { cardIndex: number; choice?: number; targetId?: string; targetIds?: string[]; instanceId?: string } }
    | { type: 'ATTACK'; playerId: string; payload: { attackerIndex: number; targetIndex: number; targetIsLeader: boolean; attackerInstanceId?: string; targetInstanceId?: string } }
    | { type: 'EVOLVE'; playerId: string; payload: { followerIndex: number; targetId?: string; targetIds?: string[]; useSep?: boolean; choice?: number } }
    | { type: 'RESOLVE_EFFECT'; playerId: string; payload: { targetId?: string } }
    | { type: 'END_TURN'; playerId: string }
    | { type: 'CONCEDE'; playerId: string }
    | { type: 'SYNC_STATE'; payload: GameState }
    | { type: 'REINIT_GAME'; payload: { p1Class: ClassType; p2Class: ClassType } }
    | { type: 'TOGGLE_EXTRA_PP'; playerId: string; active?: boolean } // エクストラPPの有効化/無効化（active: 望む状態。無ければ反転）
    | { type: 'UPDATE_PLAYER_NAME'; payload: { playerId: string; name: string } } // プレイヤー名の更新
    | { type: 'SET_FIRST_PLAYER_ID'; payload: { firstPlayerId: string } }; // 先攻プレイヤーIDの設定

// ===== スタンプ機能 =====

// スタンプID (1-8)
export type StampId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

// スタンプ定義
export interface StampDefinition {
    id: StampId;
    filename: string;
    label: string;
    se: string; // SEファイル名
}

// スタンプ表示状態
export interface StampDisplay {
    stampId: StampId;
    playerId: string;
    playerClass: ClassType;
    timestamp: number;
}
