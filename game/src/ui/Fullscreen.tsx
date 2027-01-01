import React, { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { appShell } from '../core/appShell';
import { enterFullscreen, exitFullscreen, FULLSCREEN_MODE, isFullscreen, isTouchDevice, subscribeFullscreen } from '../core/fullscreen';
import { Switch } from './AudioSettingRows';
import { useLeave, useV2Zoom } from './BattleOverlay';
import { Icon } from './Icon';

const useIsFullscreen = (): boolean => useSyncExternalStore(subscribeFullscreen, isFullscreen);

const UA = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const IN_APP = /Line\/|FBAN|FBAV|Instagram|Twitter/i.test(UA);
const SHARE_HINT = /CriOS/.test(UA) ? 'アドレスバーの右端' : '見当たらない時は「…」の中';

/** iPhone: ホーム画面に追加して、バー無しで開く手順 */
const IosGuide: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { leaving, close } = useLeave(onClose);
    const zoom = useV2Zoom();
    const scaled = document.documentElement.classList.contains('v2-rem'); // ホームは文字の単位がもう画面に合っている
    const out = leaving ? ' v-leave' : '';
    return createPortal(
        <div className="v2" lang="ja" style={{ zIndex: 12000, background: 'transparent', zoom: scaled ? 1 : zoom } as React.CSSProperties} onClick={event => event.stopPropagation()}>
            <div className={`v-veil v-fade${out}`} onClick={close} />
            <section className={`v-pop v-ask fs-guide v-panel gem v-rise${out}`} role="dialog" aria-modal="true" aria-label="全画面で遊ぶ">
                <h3 className="t">全画面で遊ぶ</h3>
                {IN_APP && <p className="warn">先に、Safari か Chrome で開き直してください</p>}
                <ol>
                    <li><i><Icon name="share" /></i><b>共有ボタン</b><small>{SHARE_HINT}</small></li>
                    <li><i><Icon name="plus" /></i><b>ホーム画面に追加</b><small>一覧を下へ進めた所</small></li>
                    <li><i className="app"><img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" /></i><b>アイコンから開く</b><small>バーが消え、縦向きロックのままでも横画面になります</small></li>
                </ol>
                <p className="fine">アイコンから開くと、ゲストのデッキとコインは引き継がれません。<br />先にアカウント登録をしておくと、ログインして続きから遊べます。</p>
                <div className="go"><button type="button" className="v-btn lit" onClick={close}>閉じる</button></div>
            </section>
        </div>,
        document.body,
    );
};

/** 全画面のボタン（ホームの右上・タイトルの右上）。タッチの端末だけに出す */
export const FullscreenButton: React.FC<{ className?: string }> = ({ className = 'v-btn v-round-btn' }) => {
    const on = useIsFullscreen();
    const [guide, setGuide] = useState(false);
    if (FULLSCREEN_MODE === 'none' || !isTouchDevice()) return null;
    const press = (event: React.MouseEvent) => {
        event.stopPropagation(); // タイトルでは、後ろの GAME START を押した事にしない
        if (FULLSCREEN_MODE === 'guide') setGuide(true);
        else void (on ? exitFullscreen() : enterFullscreen());
    };
    return <>
        <button type="button" className={`${className}${on ? ' on' : ''}`} aria-label={on ? '全画面をやめる' : '全画面にする'} onClick={press}><Icon name={on ? 'shrink' : 'expand'} /></button>
        {guide && <IosGuide onClose={() => setGuide(false)} />}
    </>;
};

/** アイコンから開いた時の設定の行: 縦向きのまま反対の持ち方で遊ぶ人のために、画面の上下を入れ替える */
const FlipRow: React.FC = () => {
    const [on, setOn] = useState(() => !!appShell()?.isFlipped());
    return (
        <div className="v-setrow">
            <div className="ico"><Icon name="expand" /></div>
            <div className="lab">画面の上下を逆にする<small>スマホを反対向きに持つ時</small></div>
            <Switch on={on} label="画面の上下を逆にする" onChange={next => { appShell()?.flip(); setOn(next); }} />
        </div>
    );
};

/** 設定の行（ホームの設定と、対戦中のメニュー） */
export const FullscreenRow: React.FC = () => {
    const on = useIsFullscreen();
    const [guide, setGuide] = useState(false);
    if (appShell()) return <FlipRow />;
    if (FULLSCREEN_MODE === 'none') return null;
    return (
        <div className="v-setrow">
            <div className="ico"><Icon name="expand" /></div>
            <div className="lab">全画面<small>ブラウザのバーを隠して広く使う</small></div>
            {FULLSCREEN_MODE === 'api'
                ? <Switch on={on} label="全画面" onChange={next => void (next ? enterFullscreen() : exitFullscreen())} />
                : <button type="button" className="v-btn v-credits-btn" aria-label="全画面の方法を見る" aria-haspopup="dialog" onClick={() => setGuide(true)}>方法</button>}
            {guide && <IosGuide onClose={() => setGuide(false)} />}
        </div>
    );
};
