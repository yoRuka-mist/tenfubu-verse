import React from 'react';
import type { WaitingCounts } from '../core/liveCounts';
import { watchOnline, watchVisits, watchWaiting } from '../firebase/presence';

export const useWaitingCounts = (): WaitingCounts | null => {
    const [counts, setCounts] = React.useState<WaitingCounts | null>(null);
    React.useEffect(() => watchWaiting(next => setCounts(old => old && next && old.casual === next.casual && old.ranked === next.ranked ? old : next)), []);
    return counts;
};

/** ランダムマッチのボタンの角に付ける、待っている人数 */
export const WaitingBadge: React.FC<{ count?: number }> = ({ count }) => count === undefined ? null : (
    <span className={`v-waiting${count ? ' on' : ''}`}><i aria-hidden="true" />待機中 <b key={count}>{count}人</b></span>
);

/** ホームの上に出す、アクセス中の人数と累計 */
export const OnlineCounts: React.FC = () => {
    const [online, setOnline] = React.useState<number | null>(null);
    const [visits, setVisits] = React.useState<number | null>(null);
    React.useEffect(() => watchOnline(setOnline), []);
    React.useEffect(() => watchVisits(setVisits), []);
    if (!online && visits === null) return null;
    return (
        <div className="v-online">
            {!!online && <span><i aria-hidden="true" />アクセス中 <b key={online}>{online}人</b></span>}
            {visits !== null && <span>累計アクセス <b key={visits}>{visits.toLocaleString('ja-JP')}</b></span>}
        </div>
    );
};
