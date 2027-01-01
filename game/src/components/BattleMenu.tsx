import React, { useState } from 'react';
import type { AudioSettings, ClassType } from '../core/types';
import { AudioSettingRows } from '../ui/AudioSettingRows';
import { ConfirmEndTurnRow } from '../ui/ConfirmEndTurnRow';
import { BattleOverlay, useLeave } from '../ui/BattleOverlay';
import { CLASS_INFO, leaderFace } from '../ui/classInfo';
import { FullscreenRow } from '../ui/Fullscreen';
import { Icon } from '../ui/Icon';

interface Side { cls: ClassType; name: string; hp: number }

const SidePlate: React.FC<{ side: Side; foe?: boolean }> = ({ side, foe }) => (
    <div className={`bm-side${foe ? ' foe' : ''}`} style={{ '--cc': CLASS_INFO[side.cls].color } as React.CSSProperties}>
        <div className="pic v-face" style={leaderFace(CLASS_INFO[side.cls])} />
        <div className="who"><b>{side.name}</b><span><Icon name="heart" />{Math.max(0, side.hp)}</span></div>
    </div>
);

/** 対戦中のメニュー: 左に音の設定、右に今の対戦と、戻る・ヘルプ・降参 */
export const BattleMenu: React.FC<{
    audioSettings: AudioSettings;
    onAudioSettingsChange: (settings: Partial<AudioSettings>) => void;
    me: Side;
    foe: Side;
    turn: number;
    onHelp: () => void;
    onSurrender: () => void;
    onClose: () => void;
}> = ({ audioSettings, onAudioSettingsChange, me, foe, turn, onHelp, onSurrender, onClose }) => {
    const [asking, setAsking] = useState(false);
    const menu = useLeave(onClose);
    const ask = useLeave(() => setAsking(false));
    const out = menu.leaving ? ' v-leave' : '';
    return (
        <BattleOverlay leaving={menu.leaving} onDismiss={asking ? ask.close : menu.close} zIndex={4000}>
            <section className={`bm v-panel gem v-rise${out}`} role="dialog" aria-modal="true" aria-label="メニュー">
                <div className="v-setbox set">
                    <h2 className="t">設定</h2>
                    <AudioSettingRows settings={audioSettings} onChange={onAudioSettingsChange} />
                    <ConfirmEndTurnRow />
                    <FullscreenRow />
                </div>
                <div className="side">
                    <div className="bm-vs">
                        <SidePlate side={foe} foe />
                        <div className="mid"><i /><span className="t">ターン {turn}</span><i /></div>
                        <SidePlate side={me} />
                    </div>
                    <button type="button" className="v-btn lit back" onClick={menu.close}><Icon name="back" />対戦に戻る</button>
                    <div className="two">
                        <button type="button" className="v-btn vivid help" onClick={onHelp}><Icon name="info" />ヘルプ</button>
                        <button type="button" className="v-btn vivid give" onClick={() => setAsking(true)}><Icon name="door" />降参</button>
                    </div>
                </div>
            </section>
            {asking && <>
                <div className={`v-veil v-fade${ask.leaving ? ' v-leave' : ''}`} style={{ zIndex: 10 }} onClick={ask.close} />
                <section className={`v-pop v-ask bm-ask v-panel gem v-rise${ask.leaving ? ' v-leave' : ''}`} role="alertdialog" aria-modal="true" aria-label="降参しますか？">
                    <h3 className="t">降参しますか？</h3>
                    <div className="go">
                        <button type="button" className="v-btn gray" onClick={ask.close}>やめる</button>
                        <button type="button" className="v-btn lit" onClick={onSurrender}>降参する</button>
                    </div>
                </section>
            </>}
        </BattleOverlay>
    );
};
