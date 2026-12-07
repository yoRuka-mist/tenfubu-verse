import { GameAction, GameState, ClassType } from '../core/types';
import type { StateCheck } from './battleSync';

// Protocol Types
export type NetworkMessage =
    | { type: 'HANDSHAKE'; payload: { name: string; class: ClassType; timer?: boolean } }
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
    | { type: 'EFFECT'; payload: { effectType: string; targetPlayerId: string; targetIndex: number; targetInstanceId?: string; isBuff?: boolean; atkBuff?: number; hpBuff?: number } }
    | { type: 'REMATCH_REQUEST'; playerClass?: ClassType }
    | { type: 'REMATCH_ACCEPT'; playerClass?: ClassType }
    | { type: 'GAME_RESULT'; winnerId: string; sequence: number }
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
