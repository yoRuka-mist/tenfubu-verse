import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AIDifficulty, AudioSettings, ClassType } from '../core/types';
import { MOCK_CARDS } from '../core/engine';
import { DECK_SIZE } from '../core/cardPool';
import { getActiveClass, takeInvalidActiveDecks } from '../core/deckStorage';
import { loadLocalCosmetics, onGuestCoinsMoved, subscribeCosmetics, syncCosmeticsWithFirebase, takeMovedCoins } from '../core/leaderFrameStorage';
import { deckCloud } from '../firebase/deckData';
import { getAllClassRatings } from '../firebase/playerData';
import { getRankFromRating, RANK_DISPLAY_NAMES, type ClassRating } from '../firebase/rating';
import { parseBattleInvite } from '../network/peerConfig';
import { parseTournamentId, type TournamentSize } from '../network/tournament';
import type { TournamentRequest } from '../App';
import { CLASS_INFO, CLASS_ORDER, TITLE_BG, assetUrl, useV2Rem, leaderFace } from '../ui/classInfo';
import { DIFFICULTIES, loadCpuOpponent, saveCpuOpponent, type OpponentPick } from '../ui/cpuOptions';
import { activeDeckInfo, cardById, cardImage, deckSignature, summarize } from '../ui/deckUtil';
import { resolveCardArt, useCardArtVersion } from '../core/cardArt';
import { Icon, type IconName } from '../ui/Icon';
import { FullscreenButton } from '../ui/Fullscreen';
import { SupportButton } from '../ui/SupportButton';
import { OnlineCounts, WaitingBadge, useWaitingCounts } from '../ui/LiveCounts';
import { Nameplate } from '../ui/Nameplate';
import { ClickFx } from '../ui/ClickFx';
import { DeckSelectPanel, type BuilderTarget } from './DeckSelectPanel';
import { DeckBuilderScreen } from './DeckBuilderScreen';
import { RankingPanel } from './RankingPanel';
import { SettingsPanel } from './SettingsPanel';
import { NoticeModal } from './NoticeModal';
import { NOTICE_ARTICLES, getLatestNoticeId, hasUnreadNotice, markLatestNoticeSeen, readLastSeenNoticeId } from '../core/notices';
import '../ui/v2.css';

type Tab = 'home' | 'deck' | 'ranking' | 'settings';
type StartMode = 'CPU' | 'HOST' | 'JOIN' | 'CASUAL_MATCH' | 'RANKED_MATCH' | 'RANDOM_MATCH';
type Overlay =
    | { kind: 'deck'; backTo?: AIDifficulty } // backTo: CPU 戦の確認から開いた時は、選んだ後に確認へ戻る
    | { kind: 'cpu'; difficulty: AIDifficulty }
    | { kind: 'opponent' }
    | { kind: 'join' }
    | { kind: 'tournament' }
    | { kind: 'notices' };

const TABS: { id: Tab; icon: IconName; label: string; color: string }[] = [
    { id: 'home', icon: 'home', label: 'ホーム', color: '#f5a623' },
    { id: 'deck', icon: 'deck', label: 'デッキ・カード', color: '#e0669a' },
    { id: 'ranking', icon: 'chart', label: 'データ', color: '#9a6cf0' },
    { id: 'settings', icon: 'gear', label: '設定', color: '#9aa0aa' },
];

// CPU 戦の前に、確認を済ませたデッキ（初回とデッキを変えた直後だけ確認を出す）
const CPU_CONFIRMED_KEY = 'tenfubu.cpuConfirmedDeck.v1';
const SHOW_HANDS_KEY = 'spectatorShowHands';
const readStored = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const writeStored = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* 覚えられなくても遊べる */ } };

/** ホーム画面に表示するカード: ゆっくり回り、つかんで回せる（裏は進化後の絵） */
const HomeCard: React.FC<{ cardId: string }> = ({ cardId }) => {
    useCardArtVersion(); // 拡張の絵が読めないと分かったら元の絵で描き直す
    const card = cardById(cardId);
    const spinRef = useRef<HTMLDivElement>(null);
    const state = useRef({ angle: 25, velocity: 0, dragging: false, lastX: 0, lastT: 0, idleSince: 0 });
    const [dragging, setDragging] = useState(false);

    useEffect(() => {
        let frame = 0;
        let previous = performance.now();
        const tick = (now: number) => {
            const s = state.current;
            const dt = Math.min(50, now - previous);
            previous = now;
            if (!s.dragging) {
                if (Math.abs(s.velocity) > 0.005) {
                    s.angle += s.velocity * dt;
                    s.velocity *= Math.pow(0.95, dt / 16.7);
                    s.idleSince = now;
                } else if (now - s.idleSince > 2000) {
                    s.angle += 0.012 * dt; // つかんでいない時はゆっくり回る
                }
            }
            if (spinRef.current) spinRef.current.style.transform = `rotateY(${s.angle}deg)`;
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, []);

    if (!card) return null;
    const front = assetUrl(cardImage(card));
    const back = card.type === 'FOLLOWER' && card.evolvedImageUrl ? assetUrl(resolveCardArt(card.evolvedImageUrl)) : front;
    return (
        // つかむ判定は回るカードではなく、動かない外枠で受ける（真横を向いて細く見える時もつかめる）
        <div className={`v-homecard v-rise${dragging ? ' drag' : ''}`} style={{ animationDelay: '.03s' }}
            onPointerDown={event => {
                event.currentTarget.setPointerCapture(event.pointerId);
                Object.assign(state.current, { dragging: true, velocity: 0, lastX: event.clientX, lastT: performance.now() });
                setDragging(true);
            }}
            onPointerMove={event => {
                const s = state.current;
                if (!s.dragging) return;
                const now = performance.now();
                const dx = event.clientX - s.lastX;
                s.angle += dx * 0.5;
                if (now > s.lastT) s.velocity = dx * 0.5 / (now - s.lastT);
                s.lastX = event.clientX; s.lastT = now;
            }}
            onPointerUp={() => { Object.assign(state.current, { dragging: false, idleSince: performance.now() }); setDragging(false); }}
            onPointerCancel={() => { Object.assign(state.current, { dragging: false, idleSince: performance.now() }); setDragging(false); }}>
            <div ref={spinRef} className="spin">
                <div className="side" style={{ backgroundImage: `url(${front})` }} />
                <div className="side back" style={{ backgroundImage: `url(${back})` }} />
            </div>
        </div>
    );
};

export interface HomeScreenProps {
    version: string;
    onStartConfig: (mode: StartMode, roomId?: string, classType?: ClassType, aiDifficulty?: AIDifficulty, opponentClass?: ClassType) => void;
    onSpectate: (roomId: string) => void;
    onTournament?: (request: TournamentRequest) => void;
    audioSettings: AudioSettings;
    onAudioSettingsChange: (settings: Partial<AudioSettings>) => void;
    playerId?: string | null;
    onSetHomeCard?: (cardId: string) => void;
    homeCardId?: string | null;
    isAnonymous?: boolean;
    userId?: string | null;
    currentPlayerName?: string;
    onPlayerNameUpdate?: (newName: string) => void;
    onNavigateToRegister?: () => void;
    onNavigateToLogin?: () => void;
    onLogout?: () => void;
    /** ターンのタイマー（CPU 戦・ルームマッチ。ランダムマッチは常にあり） */
    timerEnabled?: boolean;
    onTimerEnabledChange?: (enabled: boolean) => void;
}

/**
 * ホーム（Ver 2.0）: 左下に「使うデッキ」、右に遊び方 3 つ。押すとすぐ対戦へ進む。
 * 下のタブは ホーム／デッキ・カード／ランキング／設定 の 4 つ。
 */
export const HomeScreen: React.FC<HomeScreenProps> = ({
    version, onStartConfig, onSpectate, onTournament, audioSettings, onAudioSettingsChange, playerId,
    onSetHomeCard, homeCardId = null, isAnonymous = true, userId = null, currentPlayerName = '',
    onPlayerNameUpdate, onNavigateToRegister, onNavigateToLogin, onLogout, timerEnabled = true, onTimerEnabledChange,
}) => {
    useV2Rem();
    const waiting = useWaitingCounts();
    const [tab, setTab] = useState<Tab>('home');
    const [overlay, setOverlay] = useState<Overlay | null>(null);
    const [leaving, setLeaving] = useState(false);
    const [builder, setBuilder] = useState<BuilderTarget | null>(null);
    const [deckVersion, setDeckVersion] = useState(0); // 保存・使うデッキが変わるたびに増やして読み直す
    const [swapKey, setSwapKey] = useState(0);
    const [classRatings, setClassRatings] = useState<Partial<Record<ClassType, ClassRating>>>({});
    const [cpuOpponent, setCpuOpponent] = useState<OpponentPick>(loadCpuOpponent);
    const [joinId, setJoinId] = useState('');
    const [joinNotice, setJoinNotice] = useState('');
    const [tournamentSize, setTournamentSize] = useState<TournamentSize>(4);
    const [tournamentShowHands, setTournamentShowHands] = useState(() => readStored(SHOW_HANDS_KEY) !== '0');
    const [tournamentId, setTournamentId] = useState('');
    const [tournamentNotice, setTournamentNotice] = useState('');
    // 使うデッキが対戦に使えなくなって既定に戻った時の知らせ（1 回だけ）
    const [deckNotice, setDeckNotice] = useState<{ text: string; key: number }>();
    const [lastSeenNoticeId, setLastSeenNoticeId] = useState<string | null>(() => readLastSeenNoticeId());
    const hasUnread = hasUnreadNotice(lastSeenNoticeId, NOTICE_ARTICLES);
    const [noticePrevSeenId, setNoticePrevSeenId] = useState<string | null>(null);
    const noticeBtnRef = useRef<HTMLButtonElement>(null);
    const [randomCardId] = useState(() => MOCK_CARDS[Math.floor(Math.random() * MOCK_CARDS.length)].id);
    const leaveTimer = useRef<ReturnType<typeof setTimeout>>();

    // 読み直すたびに、使えなくなった使うデッキを既定に戻し、あれば短く知らせる（activeDeckInfo より先に）
    const fallbacks = useMemo(() => takeInvalidActiveDecks(), [deckVersion]);
    useEffect(() => {
        // 何クラス分でも 1 回の知らせにまとめる（1 つ目だけにすると、残りの切り替えは二度と知らせられない）
        // 知らせは 1 行（nowrap）なので、2 つ以上は数だけにして画面からはみ出さないようにする
        if (fallbacks.length === 1) setDeckNotice({ text: `「${fallbacks[0].name}」は要修正のため既定デッキにしました`, key: Date.now() });
        else if (fallbacks.length > 1) setDeckNotice({ text: `${fallbacks.length} 個のデッキが要修正のため既定デッキにしました`, key: Date.now() });
    }, [fallbacks]);
    // アカウントのデッキを取り込んだ・別のタブで変えた時に読み直す
    useEffect(() => deckCloud.subscribeDecks(() => setDeckVersion(version => version + 1)), []);
    useEffect(() => {
        const tell = () => {
            const moved = takeMovedCoins();
            if (moved > 0) setDeckNotice({ text: `ゲストのコイン ${moved.toLocaleString()} 枚をアカウントに移しました`, key: Date.now() });
        };
        tell();
        return onGuestCoinsMoved(tell);
    }, []);
    const activeClass = useMemo(() => getActiveClass(), [deckVersion]);
    const [browseClass, setBrowseClass] = useState<ClassType>(activeClass); // デッキを選ぶ板で開いているクラス
    const deck = useMemo(() => activeDeckInfo(activeClass), [activeClass, deckVersion]);
    const deckSummary = useMemo(() => summarize(deck.cards), [deck]);
    // 確認済みの印: クラス＋デッキ＋中身。同じデッキを上書き保存して中身が変わった時も、もう一度確認を出す
    const deckKey = `${activeClass}:${deck.id ?? 'default'}:${deckSignature(deck.cards)}`;
    const classInfo = CLASS_INFO[activeClass];
    const rating = classRatings[activeClass]?.rating ?? 0;
    const rankName = RANK_DISPLAY_NAMES[getRankFromRating(rating)];
    const playerLabel = currentPlayerName || 'ゲスト';
    const [look, setLook] = useState(() => loadLocalCosmetics(playerId).look);
    useEffect(() => {
        setLook(loadLocalCosmetics(playerId).look);
        return subscribeCosmetics(playerId, data => setLook(data.look));
    }, [playerId]);

    useEffect(() => {
        if (!playerId) return;
        let alive = true;
        getAllClassRatings(playerId)
            .then(ratings => { if (alive) setClassRatings(ratings); })
            .catch(error => console.error('Failed to fetch class ratings:', error));
        void syncCosmeticsWithFirebase(playerId);
        return () => { alive = false; };
    }, [playerId]);
    useEffect(() => () => clearTimeout(leaveTimer.current), []);

    // 重ねた板は、少し薄れてから消す
    const closeOverlay = useCallback((then?: () => void) => {
        clearTimeout(leaveTimer.current);
        setLeaving(true);
        leaveTimer.current = setTimeout(() => {
            setLeaving(false);
            setOverlay(null);
            then?.();
        }, 180);
    }, []);
    const openOverlay = (next: Overlay) => {
        clearTimeout(leaveTimer.current);
        setLeaving(false);
        setOverlay(next);
    };
    const openNotices = () => {
        setNoticePrevSeenId(lastSeenNoticeId);
        markLatestNoticeSeen(undefined, NOTICE_ARTICLES);
        setLastSeenNoticeId(getLatestNoticeId(NOTICE_ARTICLES));
        openOverlay({ kind: 'notices' });
    };
    const out = leaving ? ' v-leave' : '';

    const startCpu = (difficulty: AIDifficulty) => {
        writeStored(CPU_CONFIRMED_KEY, deckKey);
        const opponent = cpuOpponent === 'RANDOM' ? undefined : cpuOpponent;
        onStartConfig('CPU', undefined, activeClass, difficulty, opponent);
    };
    // CPU 戦は押すとすぐ始まる。初回と、デッキを変えた直後だけ確認を出す
    const pressCpu = (difficulty: AIDifficulty) => {
        if (readStored(CPU_CONFIRMED_KEY) === deckKey) startCpu(difficulty);
        else openOverlay({ kind: 'cpu', difficulty });
    };
    const pickOpponent = (pick: OpponentPick) => {
        setCpuOpponent(pick);
        saveCpuOpponent(pick);
    };
    const opponentLabel = cpuOpponent === 'RANDOM' ? 'ランダム' : CLASS_INFO[cpuOpponent].name;

    const join = () => {
        const id = joinId.trim();
        const tournamentTarget = parseTournamentId(id);
        if (tournamentTarget?.kind === 'entry') return onTournament?.({ kind: 'join', id, playerClass: activeClass });
        if (!parseBattleInvite(id)) return setJoinNotice('観戦用 ID は「観戦する」で入れます');
        onStartConfig('JOIN', id, activeClass);
    };
    const spectate = () => {
        const id = joinId.trim();
        const tournamentTarget = parseTournamentId(id);
        if (parseBattleInvite(id) || tournamentTarget?.kind === 'entry') return setJoinNotice('対戦用 ID は「入る」で入れます');
        if (tournamentTarget?.kind === 'watch') return onTournament?.({ kind: 'watch', id });
        onSpectate(id);
    };
    const tournamentJoin = (kind: 'entry' | 'watch') => {
        const id = tournamentId.trim();
        const target = parseTournamentId(id);
        if (target?.kind !== kind) {
            return setTournamentNotice(!target ? '大会の ID を入れてください' : kind === 'entry' ? '観戦用 ID は「観戦」で入れます' : '参加用 ID は「参加」で入れます');
        }
        onTournament?.(kind === 'entry' ? { kind: 'join', id, playerClass: activeClass } : { kind: 'watch', id });
    };

    const deckPicked = () => {
        setDeckVersion(value => value + 1);
        setSwapKey(value => value + 1);
        if (overlay?.kind === 'deck') {
            const backTo = overlay.backTo;
            closeOverlay(backTo ? () => setOverlay({ kind: 'cpu', difficulty: backTo }) : undefined);
        }
    };

    if (builder) {
        return (
            <>
                <DeckBuilderScreen target={builder} homeCardId={homeCardId} onSetHomeCard={onSetHomeCard}
                    onClose={changed => {
                        setBuilder(null);
                        if (changed) setDeckVersion(value => value + 1);
                    }} />
                <ClickFx audioSettings={audioSettings} />
            </>
        );
    }

    const oppPicker = (
        <div className="v-oppick">
            <button type="button" className={`t${cpuOpponent === 'RANDOM' ? ' on' : ''}`} style={{ '--cc': '#c8933a' } as React.CSSProperties}
                aria-label="ランダム" aria-pressed={cpuOpponent === 'RANDOM'} onClick={() => pickOpponent('RANDOM')}>？</button>
            {CLASS_ORDER.map(cls => (
                <button type="button" key={cls} className={cpuOpponent === cls ? 'on' : ''} style={{ '--cc': CLASS_INFO[cls].color } as React.CSSProperties}
                    aria-label={CLASS_INFO[cls].name} aria-pressed={cpuOpponent === cls} onClick={() => pickOpponent(cls)}>
                    <div className="pic v-face" style={leaderFace(CLASS_INFO[cls])} />
                </button>
            ))}
        </div>
    );

    return (
        <div className="v2" style={{ '--cc': classInfo.color } as React.CSSProperties}>
            <div className={`v-bg ${tab === 'home' ? 'soft' : 'dim'}`} style={{ backgroundImage: `url(${TITLE_BG})` }} />
            {deckNotice && <div key={deckNotice.key} className="v-toast" role="status">{deckNotice.text}</div>}
            <ClickFx audioSettings={audioSettings} />

            <div className="v-tabbody v-fade" key={tab}>
                {tab === 'home' && <>
                    <button type="button" className="v-who v-rise" aria-label="データと戦績を見る" onClick={() => setTab('ranking')}>
                        <Nameplate name={playerLabel} cls={activeClass} banner={look?.banner} icon={look?.icon}><span className="rk">{rankName} <b>{rating}</b></span></Nameplate>
                    </button>
                    <div className="v-topright">
                        <OnlineCounts />
                        <FullscreenButton />
                        <button type="button" className={`v-btn v-bgm-btn${audioSettings.bgmEnabled ? '' : ' mute'}`} aria-pressed={audioSettings.bgmEnabled}
                            aria-label={audioSettings.bgmEnabled ? 'BGM をオフにする' : 'BGM をオンにする'}
                            onClick={() => onAudioSettingsChange({ bgmEnabled: !audioSettings.bgmEnabled })}>
                            <span className="nt" aria-hidden="true">♪</span><i aria-hidden="true" />
                        </button>
                        <button
                            ref={noticeBtnRef}
                            type="button"
                            className={`v-btn v-notice-btn${hasUnread ? ' has-unread' : ''}`}
                            aria-label={hasUnread ? 'お知らせ（未読あり）' : 'お知らせ'}
                            onClick={openNotices}
                        >
                            <Icon name="bell" />
                            <span>お知らせ</span>
                            {hasUnread && <i className="v-unread-dot" aria-hidden="true" />}
                        </button>
                        <SupportButton streamingMode={audioSettings.streamingMode} />
                    </div>

                    <HomeCard key={homeCardId || randomCardId} cardId={homeCardId || randomCardId} />

                    {/* 使うデッキ: ルームマッチの左に小さく置く（コストの棒グラフはデッキ・カードの方で見る） */}
                    <section className={`v-deckplate v-panel gem v-rise${swapKey ? ' swap' : ''}`} style={{ animationDelay: '.2s' }}>
                        <div className="cap t">使うデッキ</div>
                        <div className="leader v-face" key={`l${swapKey}`} style={leaderFace(classInfo)} />
                        <div className="info" key={`i${swapKey}`}>
                            <div className="row"><div className="cls"><i />{classInfo.name}</div><div className="cnt t">{deckSummary.count}<small>/{DECK_SIZE}</small></div></div>
                            <div className="dn t">{deck.name}</div>
                        </div>
                        <button type="button" className="v-btn v-sheen" onClick={() => { setBrowseClass(activeClass); openOverlay({ kind: 'deck' }); }}><Icon name="swap" />デッキを変える</button>
                    </section>

                    <section className="v-modes">
                        <div className="v-mode v-panel v-rise" style={{ '--c': '#e0445c', animationDelay: '.08s' } as React.CSSProperties}>
                            <h2 className="t">
                                <span className="orb"><Icon name="solo" /></span>ひとりで遊ぶ
                                <button type="button" className="opt" onClick={() => openOverlay({ kind: 'opponent' })}>相手 <b>{opponentLabel}</b> ▾</button>
                            </h2>
                            <div className="chips">
                                {DIFFICULTIES.map(({ id, label, color }) => (
                                    <button type="button" key={id} className="v-btn vivid" style={{ '--c': color } as React.CSSProperties} onClick={() => pressCpu(id)}><span>{label}</span></button>
                                ))}
                            </div>
                        </div>
                        <div className="v-mode v-panel v-rise" style={{ '--c': '#35c27a', animationDelay: '.13s' } as React.CSSProperties}>
                            <h2 className="t"><span className="orb"><Icon name="random" /></span>ランダムマッチ</h2>
                            <div className="chips">
                                <div className="v-queue">
                                    <button type="button" className="v-btn vivid" style={{ '--c': '#35c27a' } as React.CSSProperties} onClick={() => onStartConfig('CASUAL_MATCH', undefined, activeClass)}><span>カジュアル</span></button>
                                    <WaitingBadge count={waiting?.casual} />
                                </div>
                                <div className="v-queue">
                                    {isAnonymous ? (
                                        <button type="button" className="v-btn vivid off" style={{ '--c': '#e8a93a' } as React.CSSProperties} onClick={() => setTab('settings')}>
                                            <Icon name="lock" /><span>ランク</span><small>要アカウント登録</small>
                                        </button>
                                    ) : (
                                        <button type="button" className="v-btn vivid" style={{ '--c': '#e8a93a' } as React.CSSProperties} onClick={() => onStartConfig('RANKED_MATCH', undefined, activeClass)}>
                                            <span>ランク</span><small>{rankName} {rating}</small>
                                        </button>
                                    )}
                                    <WaitingBadge count={waiting?.ranked} />
                                </div>
                            </div>
                        </div>
                        <div className="v-mode v-panel v-rise" style={{ '--c': '#4f8fe8', animationDelay: '.18s' } as React.CSSProperties}>
                            <h2 className="t"><span className="orb"><Icon name="room" /></span>ルームマッチ</h2>
                            <div className="chips">
                                <button type="button" className="v-btn vivid" style={{ '--c': '#4f8fe8' } as React.CSSProperties} onClick={() => onStartConfig('HOST', undefined, activeClass)}><Icon name="plus" /><span>部屋を作る</span></button>
                                <button type="button" className="v-btn vivid" style={{ '--c': '#9a5fe0' } as React.CSSProperties} onClick={() => { setJoinNotice(''); openOverlay({ kind: 'join' }); }}><Icon name="door" /><span>部屋に入る</span></button>
                                <button type="button" className="v-btn vivid" style={{ '--c': '#e8a93a' } as React.CSSProperties} onClick={() => { setTournamentNotice(''); openOverlay({ kind: 'tournament' }); }}><Icon name="cup" /><span>トーナメント</span></button>
                            </div>
                        </div>
                    </section>
                    <div className="v-ver">{version}</div>
                </>}

                {tab === 'deck' && (
                    <DeckSelectPanel mode="tab" activeClass={activeClass} cls={browseClass} onClassChange={setBrowseClass} version={deckVersion} playerId={playerId} playerName={playerLabel} onPicked={deckPicked} onEdit={setBuilder}
                        onRegister={isAnonymous ? onNavigateToRegister : undefined} />
                )}
                {tab === 'ranking' && (
                    <RankingPanel playerId={playerId} playerName={currentPlayerName} activeClass={activeClass} classRatings={classRatings} onPlayerNameUpdate={onPlayerNameUpdate} />
                )}
                {tab === 'settings' && (
                    <SettingsPanel audioSettings={audioSettings} onAudioSettingsChange={onAudioSettingsChange} isAnonymous={isAnonymous} userId={userId}
                        onNavigateToRegister={onNavigateToRegister} onNavigateToLogin={onNavigateToLogin} onLogout={onLogout}
                        timerEnabled={timerEnabled} onTimerEnabledChange={onTimerEnabledChange} />
                )}
            </div>

            <nav className="v-menubar">
                {TABS.map(item => (
                    <button type="button" key={item.id} className={`v-btn${tab === item.id ? ' lit' : ''}`} style={{ '--c': item.color } as React.CSSProperties}
                        aria-current={tab === item.id ? 'page' : undefined} onClick={() => setTab(item.id)}>
                        <Icon name={item.icon} /><span>{item.label}</span>
                    </button>
                ))}
            </nav>

            {overlay && overlay.kind !== 'notices' && <div className={`v-veil v-fade${out}`} onClick={() => closeOverlay()} />}

            {overlay?.kind === 'deck' && (
                <div className={out} style={{ position: 'absolute', inset: 0, zIndex: 9, pointerEvents: 'none' }}>
                    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'auto' }} onClick={() => closeOverlay()} />
                    <div style={{ pointerEvents: 'auto' }}>
                        <DeckSelectPanel mode="overlay" activeClass={activeClass} cls={browseClass} onClassChange={setBrowseClass} version={deckVersion} onPicked={deckPicked} onEdit={setBuilder}
                            onClose={() => { const backTo = overlay.backTo; closeOverlay(backTo ? () => setOverlay({ kind: 'cpu', difficulty: backTo }) : undefined); }} />
                    </div>
                </div>
            )}

            {overlay?.kind === 'cpu' && (
                <section className={`v-pop v-confirm v-panel gem v-rise${out}`}>
                    <h3 className="t">ひとりで遊ぶ ・ {DIFFICULTIES.find(d => d.id === overlay.difficulty)?.label}</h3>
                    <div className="vsrow">
                        <div className="v-side">
                            <div className="pic v-face" style={leaderFace(classInfo)} />
                            <div className="txt">
                                <div className="l1 t">{deck.name}</div><div className="l2">{classInfo.name}</div>
                                <button type="button" className="v-btn" onClick={() => { setBrowseClass(activeClass); setOverlay({ kind: 'deck', backTo: overlay.difficulty }); }}><Icon name="swap" />変える</button>
                            </div>
                        </div>
                        <div className="v-vs t">VS</div>
                        <div className="v-side">
                            {cpuOpponent === 'RANDOM'
                                ? <div className="pic q t">？</div>
                                : <div className="pic v-face" style={leaderFace(CLASS_INFO[cpuOpponent])} />}
                            <div className="txt"><div className="l1 t">{opponentLabel}</div><div className="l2">CPU</div></div>
                        </div>
                    </div>
                    <div className="v-opphead">相手を選ぶ</div>
                    {oppPicker}
                    <div className="go">
                        <button type="button" className="v-btn gray" onClick={() => closeOverlay()}>もどる</button>
                        <button type="button" className="v-btn lit v-sheen t" onClick={() => startCpu(overlay.difficulty)}>対戦開始</button>
                    </div>
                </section>
            )}

            {overlay?.kind === 'opponent' && (
                <section className={`v-pop v-panel gem v-rise${out}`}>
                    <h3 className="t">CPU の相手 ・ {opponentLabel}</h3>
                    {oppPicker}
                    <div className="go"><button type="button" className="v-btn lit" style={{ minWidth: '12rem' }} onClick={() => closeOverlay()}>決定</button></div>
                </section>
            )}

            {overlay?.kind === 'join' && (
                <section className={`v-pop v-join v-panel gem v-rise${out}`}>
                    <h3 className="t">部屋に入る</h3>
                    <input type="text" className="v-input" aria-label="部屋の ID" autoFocus inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="ID を貼り付け" value={joinId}
                        onChange={event => { setJoinId(event.target.value); setJoinNotice(''); }}
                        onKeyDown={event => { if (event.key === 'Enter' && joinId.trim()) join(); }} />
                    <p className="v-note" role="status">{joinNotice}</p>
                    <div className="go" style={{ marginTop: '.4rem' }}>
                        <button type="button" className="v-btn gray" onClick={() => closeOverlay()}>もどる</button>
                        <button type="button" className="v-btn" style={{ '--c': '#9a5fe0' } as React.CSSProperties} disabled={!joinId.trim()} onClick={spectate}><Icon name="eye" />観戦する</button>
                        <button type="button" className="v-btn lit" style={{ minWidth: '10rem' }} disabled={!joinId.trim()} onClick={join}><Icon name="door" />入る</button>
                    </div>
                </section>
            )}

            {overlay?.kind === 'notices' && (
                <NoticeModal className={out} previousLastSeenId={noticePrevSeenId} returnFocusRef={noticeBtnRef} onClose={() => closeOverlay()} />
            )}

            {overlay?.kind === 'tournament' && (
                <section className={`v-pop v-tourney v-panel gem v-rise${out}`} data-tournament-panel>
                    <h3 className="t" style={{ color: '#ffd98a' }}>トーナメント</h3>
                    <div className="cols">
                        <div className="col">
                            <h4 className="t">大会を開く</h4>
                            <div className="v-rowbtns" role="group" aria-label="人数">
                                {([4, 8] as const).map(size => (
                                    <button type="button" key={size} aria-pressed={tournamentSize === size} className={`v-btn${tournamentSize === size ? ' lit' : ''}`}
                                        style={{ '--c': '#d9a03a' } as React.CSSProperties} onClick={() => setTournamentSize(size)}>{size}人</button>
                                ))}
                            </div>
                            <button type="button" className={`v-btn v-toggle${tournamentShowHands ? ' lit' : ''}`} aria-pressed={tournamentShowHands}
                                onClick={() => { const next = !tournamentShowHands; setTournamentShowHands(next); writeStored(SHOW_HANDS_KEY, next ? '1' : '0'); }}>
                                <Icon name="eye" />観戦者に手札を{tournamentShowHands ? '見せる' : '見せない'}
                            </button>
                            <div className="v-rowbtns">
                                <button type="button" className="v-btn vivid" style={{ '--c': '#e8a93a' } as React.CSSProperties}
                                    onClick={() => onTournament?.({ kind: 'host', size: tournamentSize, showHands: tournamentShowHands, playerClass: activeClass })}>
                                    <Icon name="cup" />大会を開く
                                </button>
                            </div>
                        </div>
                        <i aria-hidden="true" />
                        <div className="col">
                            <h4 className="t">大会に入る</h4>
                            <input type="text" className="v-input" aria-label="大会の ID" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="大会の ID を貼り付け" value={tournamentId}
                                onChange={event => { setTournamentId(event.target.value); setTournamentNotice(''); }} />
                            <div className="v-rowbtns">
                                <button type="button" className="v-btn vivid" style={{ '--c': '#4f8fe8' } as React.CSSProperties} disabled={!tournamentId.trim()} onClick={() => tournamentJoin('entry')}>参加</button>
                                <button type="button" className="v-btn" style={{ '--c': '#9a5fe0' } as React.CSSProperties} disabled={!tournamentId.trim()} onClick={() => tournamentJoin('watch')}><Icon name="eye" />観戦</button>
                            </div>
                            <p className="v-note" role="status" style={{ margin: 0 }}>{tournamentNotice}</p>
                        </div>
                    </div>
                    <div className="go"><button type="button" className="v-btn gray" onClick={() => closeOverlay()}>もどる</button></div>
                </section>
            )}
        </div>
    );
};
