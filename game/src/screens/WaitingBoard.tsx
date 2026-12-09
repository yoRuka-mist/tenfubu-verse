import React from 'react';
import type { ClassType } from '../core/types';
import { CLASS_INFO, TITLE_BG, useV2Rem } from '../ui/classInfo';
import { activeDeckInfo } from '../ui/deckUtil';
import '../ui/v2.css';

/**
 * 待機の板（ランダムマッチの相手さがし・ルームマッチの部屋で待つ を同じ形で出す）。
 * 「自分のデッキ VS 相手」＋今の様子＋やめる。つなぐ処理は LobbyScreen・MatchmakingScreen が持つ。
 */
export const WaitingBoard: React.FC<{
    title: string;
    tone: 'random' | 'room' | 'err';
    playerClass: ClassType;
    playerName?: string;
    /** 自分の名前の下に足す物（ランク・レート） */
    mySub?: React.ReactNode;
    /** 相手: さがし中（回る輪）・つながった・まだ居ない */
    foe: { state: 'wait' | 'ok' | 'idle'; label: string; sub?: React.ReactNode };
    /** 部屋の ID の行（ルームマッチのホスト） */
    roomRow?: React.ReactNode;
    status?: React.ReactNode;
    statusError?: boolean;
    options?: React.ReactNode;
    actions: React.ReactNode;
}> = ({ title, tone, playerClass, playerName, mySub, foe, roomRow, status, statusError, options, actions }) => {
    useV2Rem();
    const info = CLASS_INFO[playerClass];
    const deck = activeDeckInfo(playerClass);
    return (
        <div className="v2" style={{ '--cc': info.color } as React.CSSProperties}>
            <div className="v-bg dim" style={{ backgroundImage: `url(${TITLE_BG})` }} />
            <section className={`v-wait v-panel gem v-rise${roomRow ? ' room' : ''}`}>
                <h1 className={`t ${tone}`}>{title}</h1>
                {roomRow && <div className="roomid">{roomRow}</div>}
                <div className="v-side">
                    <div className="pic" style={{ backgroundImage: `url(${info.leader})` }} />
                    <div className="txt">
                        <div className="l1 t">{deck.name}</div>
                        <div className="l2">{playerName ? `${playerName} ・ ` : ''}{info.name}{mySub}</div>
                    </div>
                </div>
                <div className="v-vs t">VS</div>
                <div className="v-side">
                    <div key={foe.state} className={`pic q t${foe.state === 'wait' ? ' wait' : foe.state === 'ok' ? ' ok' : ''}`}>{foe.state === 'ok' ? '✓' : '？'}</div>
                    <div className="txt"><div className="l1 t">{foe.label}</div><div className="l2">{foe.sub}</div></div>
                </div>
                <div className={`status${statusError ? ' err' : ''}`} role="status">{status}</div>
                {options && <div className="opts">{options}</div>}
                <div className="acts">{actions}</div>
            </section>
        </div>
    );
};
