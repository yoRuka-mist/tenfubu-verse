import { GameAction, GameState, ClassType } from '../core/types';
import type { StateCheck } from './battleSync';
import type { DeckList } from '../core/engine';
import type { LeaderFrameId } from '../core/leaderFrames';
import type { MatchLook } from '../core/looks';

// 対戦の通信の版。HANDSHAKE で送り合い、相手が古い（proto が無い・小さい）時は対戦を始めない。
// 2: Ver 2.0 デッキ構築（ゲストが使うデッキを HANDSHAKE・REMATCH_REQUEST で送る）
// 3: メテオフィスト・SELECT_ENEMY_OR_LEADER・合同稽古の守護・迅雷/ウララ/大盛りごはん/amandava/盞華の調整（旧版との対戦は状態不一致になるため拒否）
// 4: 道連れの鬼火・〈てんむほ〉盞華の調整・ユウリ-NT調整・targetSlot/requireTarget・スタッツ演出イベント
// 5: ナックル・フォー②の変更（RECOVER_SEP）・天下布舞・ファイナルキャノン（相手リーダー体力5）
// 6: つぶまる新カード「ハムキング」・hamuchanSummonedCount・リーダー効果 hamuchan_atk_10
// 7: ハムキングに [突進] を追加
// 8: 道連れの鬼火に墓地+1効果を追加
// 9: 悠霞のスタッツを 1/6 → 1/5 に変更
// 10: スペル「幻影の陣」に、相手のフォロワーすべてへの2ダメージを追加
// 11: 新カード 4 枚（ハリケーンセンダー等）・超進化時の選択（EVOLVE の choice）・双疾風/まささん/ユウリ-NT の効果追加・yoRuka のネクロマンス 7・ユウリ 3/4・ナックル・フォー①に4ダメージ・合同稽古に1ドロー
// 12: リーダースキル（あじゃ・Y・つぶまる・幻影の陣。core/leaderSkills.ts）
// 13: 対戦前の演出を短くした（古い版とは盤面が出る時刻がずれる）・バナー/アイコン/スリーブを送り合う（look）
// 14: メテオフィストの連携 3 の追加ダメージを、フォロワー 3・リーダー 1 に変更。〈てんむほ〉盞華を 1/2・連携 +1/+2・[ダブル] に変更
// 15: 〈てんむほ〉盞華が加えるメテオフィストのコストを 0 に。盞華のクエイクハウリングを超進化時からファンファーレへ移動
// 16: つぶまる（人の姿）が加えるハムチャンのコストを 0 に
// 17: あじゃの弱体化（Ver 2.28 で上げ忘れた分も）・2/3、まなりーの [ドレイン]、ぶっちーの [隠密]、悠長・オブ・ジ・アビスのコスト 2、リーダー枠 8 種・つぶまるの新カード 5 枚の追加
// 18: メテオフィストの追加ダメージの条件を連携 3 から 2 に。ぽてちに、進化時の 3 ダメージを追加
// 19: つぶまるの新カード 2 枚（つぶまる茶・つぶまる紺）の追加
// 20: カードの効果での進化（SELF_EVOLVE）。つぶまる（人の姿）が条件を満たすと、出した時に超進化する。継承される力を、攻撃力が最も高い相手の破壊・1 枚制限に
export const PROTOCOL_VERSION = 20;

// Protocol Types
export type NetworkMessage =
    | { type: 'HANDSHAKE'; payload: { name: string; class: ClassType; timer?: boolean; proto?: number; deck?: DeckList; frame?: LeaderFrameId; look?: MatchLook } }
    | { type: 'ROOM_ACCEPT' }
    | { type: 'ROOM_REJECT'; reason: 'full' | 'invalid' }
    | { type: 'MATCH_FULL' }
    | { type: 'GAME_STATE'; payload: GameState; repair?: boolean }
    | { type: 'STATE_CHECK'; payload: StateCheck }
    | { type: 'BATTLE_EFFECTS'; sequence: number; through: number }
    | { type: 'ACTION'; payload: GameAction; sequence?: number; effectsBefore?: number; request?: number }
    | { type: 'CLASS_INFO'; playerClass: ClassType; spectatorHands?: boolean }
    | { type: 'PLAYER_INFO'; playerName: string; playerClass: ClassType; playerId?: string; rating?: number }
    | { type: 'INIT_GAME'; payload: GameState }
    | { type: 'EVOLVE_ANIM'; payload: { playerId: string; followerIndex: number; useSep: boolean; targetId?: string; instanceId?: string } }
    | { type: 'PLAY_CARD_ANIM'; payload: { playerId: string; cardIndex: number; card: any; targetBoardIndex?: number } }
    // fx: 新しい種類の攻撃エフェクト（src/fx/attackFx.ts）。古い版は読まずに effectType（今までの種類）を出す
    | { type: 'EFFECT'; payload: { effectType: string; fx?: string; targetPlayerId: string; targetIndex: number; targetInstanceId?: string; isBuff?: boolean; atkBuff?: number; hpBuff?: number } }
    | { type: 'REMATCH_REQUEST'; playerClass?: ClassType; deck?: DeckList; frame?: LeaderFrameId; look?: MatchLook }
    | { type: 'REMATCH_ACCEPT'; playerClass?: ClassType; frame?: LeaderFrameId; look?: MatchLook }
    | { type: 'GAME_RESULT'; winnerId: string; sequence: number; winReason?: GameState['winReason'] | 'NORMAL'; turnCount?: number }
    | { type: 'SPECTATE_COUNT'; count: number }
    | { type: 'READY_FOR_INTRO' }  // Signal that player is ready for BattleIntro
    | { type: 'START_INTRO' };     // Signal to start BattleIntro simultaneously

export interface NetworkAdapter {
    isHost: boolean;
    connect(targetId?: string): Promise<string>; // Returns own ID or connection status
    send(message: NetworkMessage): void;
    onMessage(callback: (msg: NetworkMessage) => void): () => void;
    onConnection(callback: () => void): void; // Called when connection is established
    onClose(callback: () => void): () => void; // Called when connection is closed
    isConnected(): boolean;
    disconnect(): void;
}
