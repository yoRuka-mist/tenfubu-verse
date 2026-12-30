import React, { useEffect, useMemo, useState } from 'react';
import type { ClassType } from '../core/types';
import { computeDeckAnalytics, type AnalyticsModeFilter } from '../core/matchAnalytics';
import { getAllClassRankings, getMatchRecords, updatePlayerName, type RankingEntry } from '../firebase/playerData';
import { getRankFromRating, RANK_DISPLAY_NAMES, type ClassRating, type MatchRecord, type RankType } from '../firebase/rating';
import { CLASS_INFO, CLASS_ORDER } from '../ui/classInfo';
import { Icon } from '../ui/Icon';

export const RANK_COLORS: Record<RankType, string> = {
    BRONZE: '#cd7f32', SILVER: '#c0c0c0', GOLD: '#ffd700', PLATINUM: '#e5e4e2', DIAMOND: '#b9f2ff', MASTER: '#ff4500',
};

const NO_RANKING: Record<ClassType, RankingEntry[]> = { SENKA: [], AJA: [], YORUKA: [], TSUBUMARU: [], GENEI: [] };

type DataSubTab = 'analytics' | 'ranking';
type ScopeFilter = 'ALL' | 'ME';

const MODE_FILTERS: { id: AnalyticsModeFilter; label: string }[] = [
    { id: 'ALL', label: 'すべて' },
    { id: 'RANKED_MATCH', label: 'ランク' },
    { id: 'CASUAL_MATCH', label: 'カジュアル' },
    { id: 'ROOM_MATCH', label: 'ルーム' },
];

const fmtPct = (value: number | null): string => (value === null ? '—' : `${value.toFixed(1)}%`);

const matchupTone = (winRate: number | null, isMirrorOverall: boolean): string => {
    if (winRate === null) return 'empty';
    if (isMirrorOverall) return 'mirror';
    if (winRate >= 55) return 'good';
    if (winRate < 45) return 'bad';
    return 'even';
};

/** データタブ: デッキタイプ分析（対面別勝率マトリクス・先攻/後攻・使用率）＋ クラス別ランキング */
export const RankingPanel: React.FC<{
    playerId?: string | null;
    playerName: string;
    activeClass: ClassType;
    classRatings: Partial<Record<ClassType, ClassRating>>;
    onPlayerNameUpdate?: (name: string) => void;
}> = ({ playerId, playerName, activeClass, classRatings, onPlayerNameUpdate }) => {
    const [subTab, setSubTab] = useState<DataSubTab>('analytics');
    const [ranking, setRanking] = useState(NO_RANKING);
    const [rankState, setRankState] = useState<'loading' | 'ready' | 'error'>('loading');

    const [matchRecords, setMatchRecords] = useState<MatchRecord[]>([]);
    const [dataState, setDataState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [modeFilter, setModeFilter] = useState<AnalyticsModeFilter>('ALL');
    const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
    const [selectedCls, setSelectedCls] = useState<ClassType>(activeClass);
    const [focusedOpp, setFocusedOpp] = useState<ClassType | null>(null);

    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(playerName);
    const [nameError, setNameError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let alive = true;
        getAllClassRankings(5)
            .then(data => { if (alive) { setRanking(data); setRankState('ready'); } })
            .catch(error => { console.error('Failed to fetch rankings:', error); if (alive) setRankState('error'); });
        getMatchRecords(1000)
            .then(records => { if (alive) { setMatchRecords(records); setDataState('ready'); } })
            .catch(error => { console.error('Failed to fetch match records:', error); if (alive) setDataState('error'); });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        if (!playerId && scopeFilter === 'ME') setScopeFilter('ALL');
    }, [playerId, scopeFilter]);

    const analytics = useMemo(
        () => computeDeckAnalytics(matchRecords, {
            mode: modeFilter,
            playerId: scopeFilter === 'ME' && playerId ? playerId : null,
        }),
        [matchRecords, modeFilter, scopeFilter, playerId]
    );

    const selectedStats = analytics.byClass[selectedCls];
    const selectedInfo = CLASS_INFO[selectedCls];
    const focusedMatchup = focusedOpp ? analytics.matchups[selectedCls][focusedOpp] : null;
    const isOverallScope = scopeFilter === 'ALL' || !playerId;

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
            <div className="v-data-top">
                <div className="v-subtabs" role="tablist" aria-label="データ表示切り替え">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={subTab === 'analytics'}
                        className={subTab === 'analytics' ? 'on' : ''}
                        onClick={() => setSubTab('analytics')}
                    >デッキ分析</button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={subTab === 'ranking'}
                        className={subTab === 'ranking' ? 'on' : ''}
                        onClick={() => setSubTab('ranking')}
                    >ランキング</button>
                </div>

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
            </div>

            {subTab === 'analytics' ? (
                <section className="v-data-wrap v-panel gem v-rise">
                    <div className="v-data-filters">
                        <div className="v-filter-grp" role="group" aria-label="対戦モード">
                            {MODE_FILTERS.map(item => (
                                <button
                                    key={item.id}
                                    type="button"
                                    aria-pressed={modeFilter === item.id}
                                    className={modeFilter === item.id ? 'on' : ''}
                                    onClick={() => setModeFilter(item.id)}
                                >{item.label}</button>
                            ))}
                        </div>
                        <div className="v-filter-grp" role="group" aria-label="集計範囲">
                            <button
                                type="button"
                                aria-pressed={scopeFilter === 'ALL'}
                                className={scopeFilter === 'ALL' ? 'on' : ''}
                                onClick={() => setScopeFilter('ALL')}
                            >全体</button>
                            {playerId && (
                                <button
                                    type="button"
                                    aria-pressed={scopeFilter === 'ME'}
                                    className={scopeFilter === 'ME' ? 'on' : ''}
                                    onClick={() => setScopeFilter('ME')}
                                >自分</button>
                            )}
                        </div>
                        <div className="v-data-count">
                            集計 <b>{dataState === 'ready' ? analytics.totalMatches.toLocaleString() : '—'}</b> 戦
                            <small>
                                （全モード合計・直近最大1,000戦・5T以下降参/切断除外
                                {dataState === 'ready' && analytics.excludedMatches > 0 ? ` ${analytics.excludedMatches.toLocaleString()}戦` : ''}）
                            </small>
                        </div>
                    </div>

                    {dataState === 'loading' && <div className="v-data-empty">対戦データを読み込み中…</div>}
                    {dataState === 'error' && <div className="v-data-empty">対戦データを取得できませんでした</div>}
                    {dataState === 'ready' && (
                        <div className="v-data-body">
                            <div className="v-matrix-pane">
                                <div className="v-matrix-cap">
                                    対面別勝率マトリクス（行：使用 ／ 列：相手）
                                    {!isOverallScope && (modeFilter === 'ALL' || modeFilter === 'ROOM_MATCH') && (
                                        <span className="v-room-note"> ※ルームマッチの個人戦績は、部屋を作成した側の対戦のみ集計されます。</span>
                                    )}
                                </div>
                                <div className="v-matrix-scroll">
                                    <table className="v-matrix">
                                        <thead>
                                            <tr>
                                                <th className="corner">使用 ＼ 相手</th>
                                                {CLASS_ORDER.map(opp => (
                                                    <th key={opp} style={{ '--cc': CLASS_INFO[opp].color } as React.CSSProperties}>
                                                        <div className="mh">
                                                            <div className="face" style={{ backgroundImage: `url(${CLASS_INFO[opp].leader})` }} />
                                                            <span>{CLASS_INFO[opp].name}</span>
                                                        </div>
                                                    </th>
                                                ))}
                                                <th className="sum">総合</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {CLASS_ORDER.map(cls => {
                                                const rowStats = analytics.byClass[cls];
                                                const isRowSelected = cls === selectedCls;
                                                return (
                                                    <tr key={cls} className={isRowSelected ? 'sel' : ''} style={{ '--cc': CLASS_INFO[cls].color } as React.CSSProperties}>
                                                        <th className="rh">
                                                            <button type="button" onClick={() => { setSelectedCls(cls); setFocusedOpp(null); }}>
                                                                <div className="face" style={{ backgroundImage: `url(${CLASS_INFO[cls].leader})` }} />
                                                                <div>
                                                                    <div className="cn">{CLASS_INFO[cls].name}</div>
                                                                    <div className="pr">使用 {rowStats.pickRate.toFixed(1)}%</div>
                                                                </div>
                                                            </button>
                                                        </th>
                                                        {CLASS_ORDER.map(opp => {
                                                            const m = analytics.matchups[cls][opp];
                                                            const isMirrorOverall = m.isMirror && isOverallScope;
                                                            const tone = matchupTone(m.winRate, isMirrorOverall);
                                                            const isFocused = isRowSelected && focusedOpp === opp;
                                                            return (
                                                                <td key={opp}>
                                                                    <button
                                                                        type="button"
                                                                        className={`v-mcell ${tone}${isFocused ? ' foc' : ''}`}
                                                                        onClick={() => { setSelectedCls(cls); setFocusedOpp(opp); }}
                                                                        aria-label={`${CLASS_INFO[cls].name} 対 ${CLASS_INFO[opp].name}: ${fmtPct(m.winRate)}`}
                                                                    >
                                                                        <span className="pct">{m.games > 0 ? `${Math.round(m.winRate ?? 0)}%` : '—'}</span>
                                                                        <span className="rec">
                                                                            {m.games === 0 ? '0戦' : isMirrorOverall ? `${m.games}戦` : `${m.wins}-${m.losses}`}
                                                                        </span>
                                                                    </button>
                                                                </td>
                                                            );
                                                        })}
                                                        <td>
                                                            <button
                                                                type="button"
                                                                className={`v-mcell sum ${matchupTone(rowStats.nonMirrorWinRate, false)}`}
                                                                onClick={() => { setSelectedCls(cls); setFocusedOpp(null); }}
                                                            >
                                                                <span className="pct">{rowStats.nonMirrorWinRate !== null ? `${rowStats.nonMirrorWinRate.toFixed(1)}%` : '—'}</span>
                                                                <span className="rec">{rowStats.nonMirrorWins}-{rowStats.nonMirrorLosses}</span>
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                {analytics.totalMatches === 0 && (
                                    <div className="v-data-zero">条件に合う対戦履歴はまだありません（ランク／カジュアル／ルーム対戦終了後に集計されます）</div>
                                )}
                            </div>

                            <aside className="v-detail-pane" style={{ '--cc': selectedInfo.color } as React.CSSProperties}>
                                <div className="v-detail-hd">
                                    <div className="face" style={{ backgroundImage: `url(${selectedInfo.leader})` }} />
                                    <div>
                                        <div className="cn t">{selectedInfo.name}</div>
                                        <div className="sub">使用率 {selectedStats.pickRate.toFixed(1)}% ・ {selectedStats.picks} 回使用</div>
                                    </div>
                                </div>

                                <div className="v-stat-grid">
                                    <div className="v-stat-box">
                                        <span>総合勝率（同門除）</span>
                                        <b>{fmtPct(selectedStats.nonMirrorWinRate)}</b>
                                        <small>{selectedStats.nonMirrorWins}勝 {selectedStats.nonMirrorLosses}敗</small>
                                    </div>
                                    <div className="v-stat-box">
                                        <span>先攻 / 後攻</span>
                                        <b className="fs">{fmtPct(selectedStats.firstWinRate)} / {fmtPct(selectedStats.secondWinRate)}</b>
                                        <small>{selectedStats.firstGames}戦 / {selectedStats.secondGames}戦</small>
                                    </div>
                                    <div className="v-stat-box good">
                                        <span>得意な対面</span>
                                        <b>{selectedStats.bestMatchup ? CLASS_INFO[selectedStats.bestMatchup.opponent].name : '—'}</b>
                                        <small>{selectedStats.bestMatchup ? `${selectedStats.bestMatchup.winRate.toFixed(1)}% (${selectedStats.bestMatchup.wins}-${selectedStats.bestMatchup.losses})` : 'データ不足'}</small>
                                    </div>
                                    <div className="v-stat-box bad">
                                        <span>苦手な対面</span>
                                        <b>{selectedStats.worstMatchup ? CLASS_INFO[selectedStats.worstMatchup.opponent].name : '—'}</b>
                                        <small>{selectedStats.worstMatchup ? `${selectedStats.worstMatchup.winRate.toFixed(1)}% (${selectedStats.worstMatchup.wins}-${selectedStats.worstMatchup.losses})` : 'データ不足'}</small>
                                    </div>
                                </div>

                                {focusedMatchup && (
                                    <div className="v-foc-box">
                                        <div className="ft">
                                            対 <b>{CLASS_INFO[focusedMatchup.opponent].name}</b>
                                            {focusedMatchup.isMirror && isOverallScope && <small>（同門：総合50%固定／先後別を表示）</small>}
                                        </div>
                                        <div className="fb">
                                            <span>先攻 {fmtPct(focusedMatchup.firstWinRate)}（{focusedMatchup.firstWins}/{focusedMatchup.firstGames}）</span>
                                            <span>後攻 {fmtPct(focusedMatchup.secondWinRate)}（{focusedMatchup.secondWins}/{focusedMatchup.secondGames}）</span>
                                        </div>
                                    </div>
                                )}

                                <div className="v-mu-bars">
                                    {CLASS_ORDER.filter(opp => opp !== selectedCls).map(opp => {
                                        const m = analytics.matchups[selectedCls][opp];
                                        const rate = m.winRate ?? 0;
                                        const tone = matchupTone(m.winRate, false);
                                        return (
                                            <button
                                                key={opp}
                                                type="button"
                                                className={`v-mu-row${focusedOpp === opp ? ' on' : ''}`}
                                                onClick={() => setFocusedOpp(opp)}
                                            >
                                                <div className="nm">{CLASS_INFO[opp].name}</div>
                                                <div className="bar"><i className={tone} style={{ width: `${m.games > 0 ? Math.min(100, Math.max(4, rate)) : 0}%` }} /></div>
                                                <div className="val">{fmtPct(m.winRate)} <small>{m.wins}-{m.losses}</small></div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </aside>
                        </div>
                    )}
                </section>
            ) : (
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
                                    {rankState === 'loading' && <div className="v-ranknote">読み込み中…</div>}
                                    {rankState === 'error' && <div className="v-ranknote">取得できませんでした</div>}
                                    {rankState === 'ready' && ranking[cls].length === 0 && <div className="v-ranknote">まだいません</div>}
                                    {rankState === 'ready' && ranking[cls].map((entry, position) => (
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
            )}
        </div>
    );
};
