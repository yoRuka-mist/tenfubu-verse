import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    NOTICE_ARTICLES,
    NOTICE_CATEGORY_META,
    filterNotices,
    isNoticeNew,
    type NoticeCategoryFilter,
} from '../core/notices';
import { Icon } from '../ui/Icon';

const CATEGORY_FILTERS: readonly { id: NoticeCategoryFilter; label: string }[] = [
    { id: 'ALL', label: 'すべて' },
    { id: 'PATCH', label: 'パッチノート' },
    { id: 'FEATURE', label: '新機能' },
    { id: 'INFO', label: 'お知らせ' },
];

/** ホーム画面から前面に開く「お知らせ・パッチノート」閲覧ウィンドウ（ネイティブ dialog でフォーカストラップ・背景操作抑止） */
export const NoticeModal: React.FC<{
    onClose: () => void;
    className?: string;
    previousLastSeenId?: string | null;
    returnFocusRef?: React.RefObject<HTMLElement | null>;
}> = ({ onClose, className = '', previousLastSeenId = null, returnFocusRef }) => {
    const [category, setCategory] = useState<NoticeCategoryFilter>('ALL');
    const filtered = useMemo(() => filterNotices(NOTICE_ARTICLES, category), [category]);
    const [selectedId, setSelectedId] = useState<string>(() => NOTICE_ARTICLES[0]?.id ?? '');
    const activeArticle = filtered.find(article => article.id === selectedId) ?? filtered[0] ?? null;
    const dialogRef = useRef<HTMLDialogElement>(null);
    const closeBtnRef = useRef<HTMLButtonElement>(null);
    const articlePaneRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (articlePaneRef.current) articlePaneRef.current.scrollTop = 0;
    }, [activeArticle?.id]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusTarget = returnFocusRef?.current ?? null;
        if (!dialog.open) {
            if (typeof dialog.showModal === 'function') {
                dialog.showModal();
            } else {
                dialog.setAttribute('open', '');
            }
        }
        closeBtnRef.current?.focus();
        return () => {
            if (dialog.open) {
                if (typeof dialog.close === 'function') {
                    dialog.close();
                } else {
                    dialog.removeAttribute('open');
                }
            }
            if (focusTarget && focusTarget.isConnected) {
                focusTarget.focus();
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <dialog
            ref={dialogRef}
            className={`v-notice-dialog${className}`}
            aria-label="お知らせ"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
            onClick={event => {
                if (event.target === dialogRef.current) onClose();
            }}
        >
            <section className="v-sheet v-notice-modal v-panel gem v-rise">
                <div className="head">
                    <h1 className="t"><Icon name="bell" />お知らせ</h1>
                    <div className="v-filter-grp" role="group" aria-label="記事カテゴリ">
                        {CATEGORY_FILTERS.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={category === item.id}
                                className={category === item.id ? 'on' : ''}
                                onClick={() => setCategory(item.id)}
                            >{item.label}</button>
                        ))}
                    </div>
                    <button ref={closeBtnRef} type="button" className="v-btn" onClick={onClose}>
                        <Icon name="close" />とじる
                    </button>
                </div>

                <div className="v-notice-body">
                    <div className="v-notice-list" aria-label="記事一覧">
                        {filtered.length === 0 && (
                            <div className="v-notice-empty">該当する記事はありません</div>
                        )}
                        {filtered.map(article => {
                            const meta = NOTICE_CATEGORY_META[article.category];
                            const isActive = activeArticle?.id === article.id;
                            const showNew = isNoticeNew(article.id, previousLastSeenId, NOTICE_ARTICLES);
                            return (
                                <button
                                    key={article.id}
                                    type="button"
                                    aria-pressed={isActive}
                                    className={`v-notice-item${isActive ? ' on' : ''}`}
                                    onClick={() => setSelectedId(article.id)}
                                >
                                    <div className="meta">
                                        <span className={`v-notice-badge ${meta.tone}`}>{meta.label}</span>
                                        <span className="dt">{article.date}</span>
                                        {showNew && <span className="v-notice-new">NEW</span>}
                                    </div>
                                    <div className="ttl">{article.title}</div>
                                </button>
                            );
                        })}
                    </div>

                    <div className="v-notice-article" ref={articlePaneRef}>
                        {activeArticle ? (() => {
                            const meta = NOTICE_CATEGORY_META[activeArticle.category];
                            return (
                                <>
                                    <div className="meta">
                                        <span className={`v-notice-badge ${meta.tone}`}>{meta.label}</span>
                                        <span className="dt">{activeArticle.date}</span>
                                        {activeArticle.version && <span className="ver">{activeArticle.version}</span>}
                                    </div>
                                    <h2 className="t">{activeArticle.title}</h2>
                                    <p className="sum">{activeArticle.summary}</p>
                                    {activeArticle.sections.map(section => (
                                        <div key={section.heading} className="v-notice-sec">
                                            <h3>{section.heading}</h3>
                                            <ul>
                                                {section.items.map((item, idx) => (
                                                    <li key={idx}>{item}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    ))}
                                </>
                            );
                        })() : (
                            <div className="v-notice-empty">該当する記事はありません</div>
                        )}
                    </div>
                </div>
            </section>
        </dialog>
    );
};
