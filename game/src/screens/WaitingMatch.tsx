import React, { useEffect, useState } from 'react';
import type { ClassType } from '../core/types';
import { CLASS_INFO } from '../ui/classInfo';
import './WaitingMatch.css';

/** 相手が見つかってから、本番の対戦へ移るまで（CPU 戦の途中で急に切り替えない） */
export const MATCH_FOUND_MS = 2600;

/** 待ち始めてからの時間。毎秒ここだけ描き直す（CPU 戦の画面を巻き込まない） */
export const Elapsed: React.FC<{ since: number }> = ({ since }) => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [since]);
    const seconds = Math.max(0, Math.floor((now - since) / 1000));
    return <>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</>;
};

/** CPU 戦の間、メニューの横に出す待機の印 */
export const WaitingChip: React.FC<{ state: 'search' | 'connect' | 'stop'; since: number }> = ({ state, since }) => (
    <span className={`wm-chip${state === 'stop' ? ' stop' : ''}`} role="status">
        <i />{state === 'search' ? <>相手をさがし中<b aria-hidden="true"><Elapsed since={since} /></b></> : state === 'connect' ? '相手に接続中' : 'さがすのを停止中'}
    </span>
);

/** 相手が見つかった知らせ。CPU 戦の上に重ね、操作を受け止めて本番へつなぐ */
export const MatchFound: React.FC<{ name: string; playerClass: ClassType }> = ({ name, playerClass }) => {
    const info = CLASS_INFO[playerClass];
    return (
        <div className="wm-found" role="alert" style={{ '--cc': info.color, '--t': `${MATCH_FOUND_MS}ms` } as React.CSSProperties}>
            <div className="wm-band">
                <div className="face" style={{ backgroundImage: `url(${info.leader})` }} />
                <div className="tx"><h2>対戦相手が見つかりました</h2><p>{name}<span>{info.name}</span></p></div>
            </div>
        </div>
    );
};
