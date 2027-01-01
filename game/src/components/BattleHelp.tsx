import React, { useState } from 'react';
import { HELP_TABS } from '../core/helpTerms';
import { BattleOverlay, useLeave } from '../ui/BattleOverlay';
import { Icon, type IconName } from '../ui/Icon';
import { statusIconUrl } from '../ui/statusIcons';

const TAB_ICON: Readonly<Record<(typeof HELP_TABS)[number]['id'], IconName>> = { rule: 'deck', ability: 'follower', timing: 'timer', word: 'spell', evolve: 'crown' };

/** 対戦中のヘルプ。中身は core/helpTerms.ts */
export const BattleHelp: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { leaving, close } = useLeave(onClose);
    const [tab, setTab] = useState(HELP_TABS[0]);
    return (
        <BattleOverlay leaving={leaving} onDismiss={close} zIndex={10000}>
            <section className={`bh v-panel gem v-rise${leaving ? ' v-leave' : ''}`} role="dialog" aria-modal="true" aria-label="ヘルプ">
                <nav className="bh-tabs" role="tablist">
                    {HELP_TABS.map(item => (
                        <button key={item.id} type="button" role="tab" aria-selected={item === tab} className={item === tab ? 'on' : ''} onClick={() => setTab(item)}>
                            <Icon name={TAB_ICON[item.id]} />{item.name}
                        </button>
                    ))}
                </nav>
                <div key={tab.id} className="bh-body" role="tabpanel">
                    {tab.terms.map((term, index) => (
                        <div key={term.word} className="row" style={{ '--c': term.color ?? '#e8c877', animationDelay: `${index * 0.025}s` } as React.CSSProperties}>
                            <b>{term.icon && <img src={statusIconUrl(term.icon)} alt="" />}{term.word}</b>
                            <p>{term.text}</p>
                        </div>
                    ))}
                </div>
                <button type="button" className="v-btn bh-shut" aria-label="閉じる" onClick={close}><Icon name="close" /></button>
            </section>
        </BattleOverlay>
    );
};
