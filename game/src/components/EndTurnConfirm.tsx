import React, { useState } from 'react';
import { writeConfirmEndTurn } from '../core/playPrefs';
import { BattleOverlay, useLeave } from '../ui/BattleOverlay';
import { Icon } from '../ui/Icon';

/** まだできる事が残っている時の、ターン終了の確かめ */
export const EndTurnConfirm: React.FC<{ attack: boolean; play: boolean; onEnd: () => void; onClose: () => void }> = ({ attack, play, onEnd, onClose }) => {
    const [never, setNever] = useState(false);
    const { leaving, close } = useLeave(onClose);
    const save = () => { if (never) writeConfirmEndTurn(false); };
    const back = () => { save(); close(); };
    return (
        <BattleOverlay leaving={leaving} onDismiss={back} zIndex={11000}>
            <section className={`v-pop v-ask et-ask v-panel gem v-rise${leaving ? ' v-leave' : ''}`} role="alertdialog" aria-modal="true" aria-label="ターン終了の確認">
                <div className="left">
                    {attack && <p><Icon name="solo" />まだ攻撃できるカードがあります。</p>}
                    {play && <p><Icon name="deck" />まだ使用可能なカードがあります。</p>}
                </div>
                <h3 className="t">本当にターンを終了しますか？</h3>
                <div className="go">
                    <button type="button" className="v-btn gray" onClick={back}>戻る</button>
                    <button type="button" className="v-btn lit" onClick={() => { save(); onEnd(); }}>ターン終了</button>
                </div>
                <label className="never">
                    <input type="checkbox" checked={never} onChange={event => setNever(event.target.checked)} />
                    <span className="box"><Icon name="check" /></span>今後このウィンドウを表示しない
                </label>
            </section>
        </BattleOverlay>
    );
};
