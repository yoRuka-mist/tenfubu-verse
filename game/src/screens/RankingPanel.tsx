import React, { useEffect, useState } from 'react';
import type { ClassType } from '../core/types';
import { getAllClassRankings, updatePlayerName, type RankingEntry } from '../firebase/playerData';
import { getRankFromRating, RANK_DISPLAY_NAMES, type ClassRating, type RankType } from '../firebase/rating';
import { CLASS_INFO, CLASS_ORDER } from '../ui/classInfo';
import { Icon } from '../ui/Icon';

export const RANK_COLORS: Record<RankType, string> = {
    BRONZE: '#cd7f32', SILVER: '#c0c0c0', GOLD: '#ffd700', PLATINUM: '#e5e4e2', DIAMOND: '#b9f2ff', MASTER: '#ff4500',
};

const NO_RANKING: Record<ClassType, RankingEntry[]> = { SENKA: [], AJA: [], YORUKA: [], TSUBUMARU: [], GENEI: [] };

/** ランキングのタブ: クラスごとの順位 ＋ 自分のランク・戦績 ＋ 表示名の変更（前のプロフィール） */
export const RankingPanel: React.FC<{
    playerId?: string | null;
    playerName: string;
    activeClass: ClassType;
    classRatings: Partial<Record<ClassType, ClassRating>>;
    onPlayerNameUpdate?: (name: string) => void;
}> = ({ playerId, playerName, activeClass, classRatings, onPlayerNameUpdate }) => {
    const [ranking, setRanking] = useState(NO_RANKING);
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(playerName);
    const [nameError, setNameError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let alive = true;
        getAllClassRankings(5)
            .then(data => { if (alive) { setRanking(data); setState('ready'); } })
            .catch(error => { console.error('Failed to fetch rankings:', error); if (alive) setState('error'); });
        return () => { alive = false; };
    }, []);

    const saveName = async () => {
        const value = draft.trim();
        if (!value) return setNameError('名前を入れてください');
        if (value.length > 20) return setNameError('20文字まで');
        if (!playerId) return setNameError('通信できません');
        setSaving(true);
        try {
            await updatePlayerName(playerId, value);
            localStorage.setItem('playerName', value);
            onPlayerNameUpdate?.(value);
            setEditing(false);
            setNameError('');
        } catch (error) {
            console.error('Failed to update player name:', error);
            setNameError('変更できませんでした');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="v-rank">
            <div className="v-me v-panel v-rise">
                <div className="face" style={{ backgroundImage: `url(${CLASS_INFO[activeClass].leader})` }} />
                {editing ? <>
                    <input type="text" className="v-input" autoFocus maxLength={20} value={draft} disabled={saving}
                        onChange={event => { setDraft(event.target.value); setNameError(''); }}
                        onKeyDown={event => { if (event.key === 'Enter') void saveName(); if (event.key === 'Escape') setEditing(false); }} />
                    {nameError && <span className="err">{nameError}</span>}
                    <button type="button" className="v-btn" style={{ '--c': '#888' } as React.CSSProperties} disabled={saving} onClick={() => setEditing(false)}>やめる</button>
                    <button type="button" className="v-btn lit" style={{ '--c': '#e8a93a' } as React.CSSProperties} disabled={saving} onClick={() => void saveName()}><Icon name="check" />決定</button>
                </> : <>
                    <div className="nm t">{playerName || 'ゲスト'}</div>
                    <button type="button" className="v-btn" aria-label="表示名を変える" onClick={() => { setDraft(playerName); setNameError(''); setEditing(true); }}><Icon name="edit" />名前</button>
                </>}
            </div>
            <div className="v-rankcols">
                {CLASS_ORDER.map((cls, index) => {
                    const info = CLASS_INFO[cls];
                    const mine = classRatings[cls];
                    const rating = mine?.rating ?? 0;
                    const rank = getRankFromRating(rating);
                    return (
                        <section key={cls} className="v-rankcol v-panel v-rise" style={{ '--cc': info.color, animationDelay: `${0.05 + index * 0.05}s` } as React.CSSProperties}>
                            <div className="hd">
                                <div className="face" style={{ backgroundImage: `url(${info.leader})` }} />
                                <div className="cn">{info.name}</div>
                            </div>
                            <div className="mine">
                                <div className="rn" style={{ color: RANK_COLORS[rank] }}>{RANK_DISPLAY_NAMES[rank]}</div>
                                <div className="rt t">{rating}</div>
                                <div className="wl"><b>{mine?.wins ?? 0}</b> 勝 <b>{mine?.losses ?? 0}</b> 敗</div>
                            </div>
                            <div className="v-ranklist">
                                {state === 'loading' && <div className="v-ranknote">読み込み中…</div>}
                                {state === 'error' && <div className="v-ranknote">取得できませんでした</div>}
                                {state === 'ready' && ranking[cls].length === 0 && <div className="v-ranknote">まだいません</div>}
                                {state === 'ready' && ranking[cls].map((entry, position) => (
                                    <div key={entry.playerId} className="v-rankrow">
                                        <div className="pos t">{position + 1}</div>
                                        <div className="pn">{entry.playerName}</div>
                                        <div className="rt" style={{ color: RANK_COLORS[entry.rank] }}>{entry.rating}</div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    );
                })}
            </div>
        </div>
    );
};
