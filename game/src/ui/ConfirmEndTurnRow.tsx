import React, { useState } from 'react';
import { readConfirmEndTurn, writeConfirmEndTurn } from '../core/playPrefs';
import { Switch } from './AudioSettingRows';
import { Icon } from './Icon';

/** 設定の行: ターン終了の確認（ホームの設定と、対戦中のメニュー） */
export const ConfirmEndTurnRow: React.FC = () => {
    const [on, setOn] = useState(readConfirmEndTurn);
    return (
        <div className="v-setrow">
            <div className="ico"><Icon name="check" /></div>
            <div className="lab">ターン終了の確認<small>攻撃・使用できるカードが残っている時</small></div>
            <Switch on={on} label="ターン終了の確認" onChange={next => { writeConfirmEndTurn(next); setOn(next); }} />
        </div>
    );
};
