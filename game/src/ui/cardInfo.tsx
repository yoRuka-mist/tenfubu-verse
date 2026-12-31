import React from 'react';
import type { Card, ClassType } from '../core/types';
import { getDeckLimit } from '../core/engine';
import { isCardAllowedInClass, tagLabel } from '../core/cardPool';
import { KeywordNotes, renderEffectText } from '../components/EffectText';
import { CLASS_INFO } from './classInfo';
import { isClassCard, isExpansion, isRestricted } from './deckUtil';
import { Icon } from './Icon';

// デッキ構築の説明・カードを大きく見る画面・デッキを見る画面で、同じ物を出す

// [疾走] などの能力の名前を金色にする
const keywordInline = (text: string): React.ReactNode =>
    text.split(/(\[[^\]]+\])/).map((part, index) => part.startsWith('[') ? <span key={index} className="kw">{part}</span> : part);

/** カードの所属・種類・制限・能力の印 */
export const CardTags: React.FC<{ card: Card; cls: ClassType }> = ({ card, cls }) => {
    const allowed = isCardAllowedInClass(card.id, cls);
    return <>
        {allowed && <span className={`v-tag${isClassCard(card.id) ? ' cls' : ''}`}>{isClassCard(card.id) ? CLASS_INFO[cls].name : '共通'}</span>}
        <span className="v-tag"><Icon name={card.type === 'FOLLOWER' ? 'follower' : 'spell'} />{card.type === 'FOLLOWER' ? 'フォロワー' : 'スペル'}</span>
        {allowed && isRestricted(card.id, cls) && <span className="v-tag lim"><Icon name="lock" />制限 {getDeckLimit(card.id, cls)} 枚</span>}
        {card.tags?.map(tag => <span key={tag} className="v-tag kw">{tagLabel(tag)}</span>)}
        {isExpansion(card) && <span className="v-tag ex">拡張</span>}
        {!allowed && <span className="v-tag">デッキに入らないカード</span>}
    </>;
};

/** カードの効果・能力の説明・フレーバーテキスト */
export const CardText: React.FC<{ card: Card }> = ({ card }) => <>
    {renderEffectText(card.description, keywordInline)}
    <KeywordNotes description={card.description} />
    {card.flavorText && <span className="flavor">{card.flavorText}</span>}
</>;
