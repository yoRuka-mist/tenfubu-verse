import React from 'react';
import { SUPPORT_URL } from '../config/support';
import { Icon } from './Icon';

/** 応援する（外部の支援ページを新しいタブで開く）。URL が空・配信モードの間は出さない */
export const SupportButton: React.FC<{ streamingMode: boolean; className?: string }> = ({ streamingMode, className = '' }) => {
    const url = SUPPORT_URL.trim();
    if (!url || streamingMode) return null;
    return (
        <a className={`v-btn v-support ${className}`} href={url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
            <Icon name="heart" />応援する
        </a>
    );
};
