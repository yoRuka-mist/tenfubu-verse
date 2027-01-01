import React, { useState, useSyncExternalStore } from 'react';
import type { AudioSettings } from '../core/types';
import { AudioSettingRows, Switch } from '../ui/AudioSettingRows';
import { ConfirmEndTurnRow } from '../ui/ConfirmEndTurnRow';
import { FullscreenRow } from '../ui/Fullscreen';
import { Icon } from '../ui/Icon';
import { SupportButton } from '../ui/SupportButton';
import { CreditsModal } from './CreditsModal';
import type { DeckCloudStatus } from '../core/deckCloud';
import { deckCloud } from '../firebase/deckData';

const DECK_STATUS_TEXT: Readonly<Record<DeckCloudStatus, string>> = {
    off: '',
    syncing: 'デッキを保存しています…',
    saved: 'デッキはアカウントに保存済みです',
    error: 'デッキをアカウントに保存できませんでした（この端末には残っています）',
};

/** 設定のタブ: 音・配信モード・アカウント・クレジット */
export const SettingsPanel: React.FC<{
    audioSettings: AudioSettings;
    onAudioSettingsChange: (settings: Partial<AudioSettings>) => void;
    isAnonymous: boolean;
    userId?: string | null;
    onNavigateToRegister?: () => void;
    onNavigateToLogin?: () => void;
    onLogout?: () => void;
    timerEnabled: boolean;
    onTimerEnabledChange?: (enabled: boolean) => void;
}> = ({ audioSettings, onAudioSettingsChange, isAnonymous, userId, onNavigateToRegister, onNavigateToLogin, onLogout, timerEnabled, onTimerEnabledChange }) => {
    const deckStatus = useSyncExternalStore(deckCloud.subscribeStatus, deckCloud.getStatus);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [showCredits, setShowCredits] = useState(false);
    return (
        <>
            <div className="v-settings">
                <section className="v-setbox v-panel v-rise">
                    <h2 className="t">音・対戦</h2>
                    <AudioSettingRows settings={audioSettings} onChange={onAudioSettingsChange} />
                    <div className="v-setrow">
                        <div className="ico"><Icon name="timer" /></div>
                        <div className="lab">ターンのタイマー<small>CPU 戦・ルームマッチ（ランダムマッチは常にあり）</small></div>
                        <Switch on={timerEnabled} label="ターンのタイマー" onChange={on => onTimerEnabledChange?.(on)} />
                    </div>
                    <ConfirmEndTurnRow />
                    <FullscreenRow />
                </section>
                <div className="v-setcol">
                <section className="v-setbox v-panel v-rise" style={{ animationDelay: '.06s' }}>
                    <h2 className="t">アカウント</h2>
                    {isAnonymous ? <>
                        <div className="v-acct"><span className="dot" />ゲスト</div>
                        <div className="v-rowbtns">
                            <button type="button" className="v-btn vivid" style={{ '--c': '#3b8eea' } as React.CSSProperties} onClick={onNavigateToRegister}>アカウント登録</button>
                            <button type="button" className="v-btn" style={{ '--c': '#9ca3af' } as React.CSSProperties} onClick={onNavigateToLogin}>ログイン</button>
                        </div>
                        <p className="fine">登録すると、デッキとコインが消えにくくなり、別の端末でも続きから遊べます。ランクマッチにも参加できます</p>
                    </> : <>
                        <div className="v-acct"><span className="dot on" />ログイン中<b>{userId || '不明'}</b></div>
                        <div className="v-rowbtns">
                            <button type="button" className="v-btn" style={{ '--c': '#d2374d' } as React.CSSProperties} onClick={() => setConfirmLogout(true)}>ログアウト</button>
                        </div>
                        <p className={`fine${deckStatus === 'error' ? ' warn' : ''}`} role="status">{DECK_STATUS_TEXT[deckStatus]}</p>
                    </>}
                    <SupportButton streamingMode={audioSettings.streamingMode} className="in-settings" />
                </section>
                <section className="v-setbox v-panel v-rise" style={{ animationDelay: '.12s' }}>
                    <h2 className="t">この作品について</h2>
                    <div className="v-setrow">
                        <div className="ico"><Icon name="info" /></div>
                        <div className="lab">クレジット<small>権利表記・AI の利用</small></div>
                        <button type="button" className="v-btn v-credits-btn" aria-label="クレジットを見る" aria-haspopup="dialog" onClick={() => setShowCredits(true)}>見る</button>
                    </div>
                </section>
                </div>
            </div>
            {showCredits && <CreditsModal onClose={() => setShowCredits(false)} />}
            {confirmLogout && <>
                <div className="v-veil v-fade" onClick={() => setConfirmLogout(false)} />
                <section className="v-pop v-ask v-panel gem v-rise">
                    <h3 className="t">ログアウトしますか？</h3>
                    <div className="go">
                        <button type="button" className="v-btn gray" onClick={() => setConfirmLogout(false)}>やめる</button>
                        <button type="button" className="v-btn lit" style={{ '--c': '#d2374d' } as React.CSSProperties} onClick={() => { setConfirmLogout(false); onLogout?.(); }}>ログアウト</button>
                    </div>
                </section>
            </>}
        </>
    );
};
