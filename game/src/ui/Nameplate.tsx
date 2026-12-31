import React from 'react';
import type { ClassType } from '../core/types';
import { lookItem } from '../core/looks';
import { CLASS_INFO, assetUrl, leaderFace } from './classInfo';
import './Nameplate.css';

/** アカウントのアイコン。「リーダー」を選んでいる時は、使うデッキのリーダーの顔 */
export const PlayerIcon: React.FC<{ icon?: string; cls: ClassType; className?: string }> = ({ icon, cls, className = '' }) => {
    const file = lookItem('icon', icon).file;
    return file
        ? <div className={`np-icon ${className}`} style={{ backgroundImage: `url(${assetUrl(file)})` }} />
        : <div className={`np-icon v-face ${className}`} style={leaderFace(CLASS_INFO[cls])} />;
};

/** 名札: バナーの上にアイコンと名前。大きさは font-size で変わる */
export const Nameplate: React.FC<{ name: string; cls: ClassType; banner?: string; icon?: string; className?: string; children?: React.ReactNode }> =
    ({ name, cls, banner, icon, className = '', children }) => (
        <div className={`np ${className}`} style={{ backgroundImage: `url(${assetUrl(lookItem('banner', banner).file!)})` }}>
            <PlayerIcon icon={icon} cls={cls} />
            <div className="np-txt">
                <strong title={name}>{name}</strong>
                {children && <div className="np-sub">{children}</div>}
            </div>
        </div>
    );
