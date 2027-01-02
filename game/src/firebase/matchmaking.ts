import { database } from './config';
import { child, ref, push, set, onValue, remove, get, onDisconnect, runTransaction } from 'firebase/database';
import type { DatabaseReference, DataSnapshot } from 'firebase/database';
import { ClassType } from '../core/types';
import { WAITING_ENTRY_MAX_AGE_MS } from '../core/liveCounts';

export type MatchType = 'casual' | 'ranked';

export interface WaitingPlayer {
    id: string;
    peerId: string;
    playerName: string;
    playerClass: ClassType;
    matchType: MatchType;
    playerId?: string;    // Firebase Auth UID (ランクマッチ用)
    rating?: number;      // 現在のレート (ランクマッチ用)
    timestamp: number;
}

export interface MatchResult {
    peerId: string;
    playerName: string;
    playerClass: ClassType;
    isHost: boolean;
    playerId?: string;    // Firebase Auth UID (ランクマッチ用)
    rating?: number;      // 現在のレート (ランクマッチ用)
}

// マッチング状態
export type MatchmakingStatus = 'idle' | 'searching' | 'matched' | 'error';


type WaitingEntry = { key: string; data: WaitingPlayer };

function compareWaitingEntries(a: WaitingEntry, b: WaitingEntry): number {
    return a.data.timestamp - b.data.timestamp || (a.key < b.key ? -1 : a.key === b.key ? 0 : 1);
}

async function takeWaitingEntry(entry: DatabaseReference, expectedPeerId: string, ownEntry = false): Promise<boolean> {
    try {
        let tookEntry = false;
        const result = await runTransaction(entry, (current: WaitingPlayer | null) => {
            tookEntry = current?.peerId === expectedPeerId;
            // A cold Firebase cache first supplies null. Returning null lets the server compare
            // against its value and retry the transaction if the entry actually exists.
            return tookEntry || current === null ? null : undefined;
        }, { applyLocally: false });
        return result.committed && tookEntry;
    } catch (error) {
        const { code, message } = error as { code?: string; message?: string };
        if (![code, message].some(reason => reason && /permission[ _-]denied/i.test(reason))) throw error;
        console.warn('[Matchmaking] Transaction denied, using P2P admission.');
        const snapshot = await get(entry);
        if (snapshot.val()?.peerId !== expectedPeerId) return false;
        if (ownEntry) await remove(entry);
        return true;
    }
}

export class MatchmakingManager {
    private stopSearch: (() => Promise<void>) | null = null;

    async startMatchmaking(
        peerId: string,
        playerName: string,
        playerClass: ClassType,
        matchType: MatchType,
        onStatusChange: (status: MatchmakingStatus) => void,
        onMatch: (result: MatchResult) => void,
        playerId?: string,
        rating?: number
    ): Promise<void> {
        void this.cancelMatchmaking();
        const waitingListRef = ref(database, `matchmaking/${matchType}`);
        let myEntry: DatabaseReference | undefined;
        let unsubscribe: (() => void) | undefined;

        const clearEntry = async (removeEntry: boolean) => {
            unsubscribe?.();
            unsubscribe = undefined;
            const entry = myEntry;
            myEntry = undefined;
            if (!entry) return;
            try {
                if (removeEntry) await remove(entry);
                await onDisconnect(entry).cancel();
            } catch (error) {
                console.error('[Matchmaking] Error cleaning up entry:', error);
            }
        };
        const stopSearch = () => clearEntry(true);
        this.stopSearch = stopSearch;
        const isActive = () => this.stopSearch === stopSearch;
        const finish = () => {
            void clearEntry(false);
            this.stopSearch = null;
            onStatusChange('matched');
        };
        const fail = (error: unknown) => {
            if (!isActive()) return;
            console.error('[Matchmaking] Error:', error);
            void this.cancelMatchmaking();
            onStatusChange('error');
        };
        const getCandidates = (snapshot: DataSnapshot): WaitingEntry[] => {
            const candidates: WaitingEntry[] = [];
            snapshot.forEach((child) => {
                const data = child.val() as WaitingPlayer;
                if (data.peerId === peerId || Date.now() - data.timestamp >= WAITING_ENTRY_MAX_AGE_MS) return;
                if (matchType === 'ranked' && data.playerId) {
                    if (data.playerId === playerId) return;
                    const lastMatch = localStorage.getItem(`rankedMatchStart_${data.playerId}`);
                    if (lastMatch && Date.now() - Number(lastMatch) < WAITING_ENTRY_MAX_AGE_MS) return;
                }
                candidates.push({ key: child.key!, data });
            });
            return candidates.sort(compareWaitingEntries);
        };
        const tryCandidates = async (candidates: WaitingEntry[]): Promise<boolean> => {
            for (const { key, data } of candidates) {
                if (!isActive()) return true;
                const taken = await takeWaitingEntry(child(waitingListRef, key), data.peerId);
                if (!isActive()) return true;
                if (taken) {
                    onMatch({
                        peerId: data.peerId,
                        playerName: data.playerName,
                        playerClass: data.playerClass,
                        isHost: false,
                        playerId: data.playerId,
                        rating: data.rating,
                    });
                    return true;
                }
            }
            return false;
        };
        const register = async (): Promise<void> => {
            const entry = push(waitingListRef);
            const key = entry.key!;
            const data: WaitingPlayer = {
                id: key,
                peerId,
                playerName,
                playerClass,
                matchType,
                ...(playerId != null && { playerId }),
                ...(rating != null && { rating }),
                timestamp: Date.now(),
            };
            myEntry = entry;
            await set(entry, data);
            if (!isActive()) return;
            void onDisconnect(entry).remove().catch((error) => {
                console.warn('[Matchmaking] Could not register disconnect cleanup:', error);
            });

            let withdrawing = false;
            const unsubscribeEntry = onValue(waitingListRef, (snapshot) => {
                if (!isActive() || withdrawing) return;
                if (!snapshot.hasChild(key)) {
                    // Our entry was taken, including when the whole list is now empty.
                    finish();
                    return;
                }

                const older = getCandidates(snapshot).filter(candidate => compareWaitingEntries(candidate, { key, data }) < 0);
                if (!older.length) return;
                withdrawing = true;
                void (async () => {
                    // If someone already took us, stay HOST. Otherwise become JOIN.
                    const withdrew = await takeWaitingEntry(entry, peerId, true);
                    if (!isActive()) return;
                    if (!withdrew) {
                        finish();
                        return;
                    }
                    void clearEntry(false);
                    const matched = await tryCandidates(older);
                    if (!matched && isActive()) await register();
                })().catch(fail);
            }, fail);
            if (isActive()) unsubscribe = unsubscribeEntry;
            else unsubscribeEntry();
        };

        try {
            onStatusChange('searching');
            const snapshot = await get(waitingListRef);
            if (!isActive()) return;
            if (matchType === 'ranked' && playerId) {
                const duplicateKeys: string[] = [];
                snapshot.forEach((entry) => {
                    if (entry.val().playerId === playerId) duplicateKeys.push(entry.key!);
                });
                for (const key of duplicateKeys) {
                    if (!isActive()) return;
                    await remove(child(waitingListRef, key));
                }
            }
            const matched = await tryCandidates(getCandidates(snapshot));
            if (!matched && isActive()) await register();
        } catch (error) {
            fail(error);
        }
    }

    async cancelMatchmaking(): Promise<void> {
        const stopSearch = this.stopSearch;
        this.stopSearch = null;
        await stopSearch?.();
    }
}
