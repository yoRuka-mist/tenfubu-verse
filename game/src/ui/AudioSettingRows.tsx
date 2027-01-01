import React from 'react';
import type { AudioSettings } from '../core/types';
import { Icon, type IconName } from './Icon';

const Gauge: React.FC<{ value: number; disabled: boolean; label: string; onChange: (value: number) => void }> = ({ value, disabled, label, onChange }) => (
    <div className="v-gauge">
        <input type="range" min={0} max={1} step={0.05} value={value} disabled={disabled} aria-label={label}
            style={{ '--p': `${Math.round(value * 100)}%` } as React.CSSProperties}
            onChange={event => onChange(parseFloat(event.target.value))} />
        <b className="t">{Math.round(value * 100)}</b>
    </div>
);

export const Switch: React.FC<{ on: boolean; label: string; onChange: (on: boolean) => void }> = ({ on, label, onChange }) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`v-switch${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
);

const ROWS: readonly { name: string; icon: IconName; on: 'bgmEnabled' | 'seEnabled' | 'voiceEnabled'; volume: 'bgm' | 'se' | 'voice' }[] = [
    { name: 'BGM', icon: 'note', on: 'bgmEnabled', volume: 'bgm' },
    { name: '効果音', icon: 'sound', on: 'seEnabled', volume: 'se' },
    { name: 'ボイス', icon: 'voice', on: 'voiceEnabled', volume: 'voice' },
];

/** 音の設定の行（ホームの設定と、対戦中のメニューで同じ物を使う） */
export const AudioSettingRows: React.FC<{ settings: AudioSettings; onChange: (settings: Partial<AudioSettings>) => void }> = ({ settings, onChange }) => <>
    {ROWS.map(row => (
        <div key={row.name} className="v-setrow">
            <div className="ico"><Icon name={row.icon} /></div>
            <div className="lab">{row.name}</div>
            <Switch on={settings[row.on]} label={row.name} onChange={on => onChange({ [row.on]: on })} />
            <Gauge value={settings[row.volume]} disabled={!settings[row.on]} label={`${row.name}の大きさ`} onChange={value => onChange({ [row.volume]: value })} />
        </div>
    ))}
    <div className="v-setrow">
        <div className="ico"><Icon name="cast" /></div>
        <div className="lab">配信モード<small>権利の確認が入る曲を流さない</small></div>
        <Switch on={!!settings.streamingMode} label="配信モード" onChange={on => onChange({ streamingMode: on })} />
    </div>
</>;
