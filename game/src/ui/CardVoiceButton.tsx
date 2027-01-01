import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { loadAudioSettings } from '../audio/audioSettings';
import { cardVoiceSequence } from '../audio/cardVoice';
import { getCardVoicePlaying, playCardVoices, stopCardVoices, subscribeCardVoice } from '../audio/cardVoicePlayer';
import { Icon } from './Icon';

/** カードのセリフを順番に聞くボタン。もう一度押すと止まる。セリフの無いカードでは何も出さない */
export const CardVoiceButton: React.FC<{ cardId: string }> = ({ cardId }) => {
    const playing = useSyncExternalStore(subscribeCardVoice, getCardVoicePlaying);
    const [settings] = useState(loadAudioSettings); // 設定の画面とは同時に開かない
    useEffect(() => () => stopCardVoices(cardId), [cardId]); // 別のカードへ移る・閉じる時に止める

    const names = cardVoiceSequence({ id: cardId });
    if (names.length === 0) return null;
    const muted = !settings.voiceEnabled || settings.voice <= 0;
    const at = playing?.cardId === cardId ? playing.index : -1;
    const on = at >= 0;
    return (
        <button type="button" className={`v-btn say${on ? ' lit' : ''}`} disabled={muted}
            aria-label={muted ? 'ボイスは設定でオフになっています' : on ? 'ボイスを止める' : `ボイスを聞く（${names.length} 個）`}
            onClick={() => (on ? stopCardVoices() : playCardVoices(cardId))}>
            <span className="mark"><Icon name="voice" /><span className="bars" aria-hidden="true"><i /><i /><i /></span></span>
            {muted ? 'ボイスオフ' : 'ボイス'}
            {!muted && <span className="dots" aria-hidden="true">{names.map((name, index) => <i key={name} className={index === at ? 'now' : on && index < at ? 'done' : ''} />)}</span>}
        </button>
    );
};
