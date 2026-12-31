import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';

const LEAVE_MS = 180; // .v-leave の消える長さ

/** 権利表記と制作の説明。line は「©」の行（色を変えて出す） */
const CREDITS: readonly { heading: string; texts: readonly string[]; line?: string }[] = [
    {
        heading: 'この作品について',
        texts: [
            '個人が制作している非公式のファン作品です。ゲーム本体の販売や、ゲーム内での課金は行いません。',
            '下記の各社とは一切関係がなく、承認や協賛を受けたものではありません。',
        ],
    },
    {
        heading: 'ファンタシースターオンライン2 シリーズ',
        texts: ['キャラクター・名称などに、同シリーズをもとにしたパロディ要素が含まれます。', '同シリーズに関する権利は、株式会社セガに帰属します。'],
        line: '©SEGA',
    },
    {
        heading: 'Shadowverse シリーズ',
        texts: ['作品の名称やゲームのルールなどに、同シリーズをもとにしたパロディ要素が含まれます。', '同シリーズに関する権利は、株式会社Cygamesに帰属します。'],
        line: '© Cygames, Inc.',
    },
    {
        heading: 'そのほかの権利',
        texts: ['記載されている会社名・作品名などは、各社の商標または登録商標です。'],
    },
    {
        heading: 'AI の利用',
        texts: ['イラストやプログラムなどの制作に、生成 AI を利用しています。', 'リーダーの動きは、MiniMax H3（動画生成 AI）で作成しました。', '声は、Irodori-TTS（音声合成 AI）で作成しました。'],
    },
    {
        heading: 'BGM',
        texts: ['全曲、この作品の作者が Suno（音楽生成 AI）で制作しました。'],
    },
    {
        heading: 'フォント',
        texts: ['玉ねぎ楷書激無料版v7改（玉点堂）'],
    },
];

/** 設定から開くクレジット（ネイティブ dialog。Esc・外側・とじるで閉じる） */
export const CreditsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [leaving, setLeaving] = useState(false);
    const close = useCallback(() => setLeaving(true), []);

    // 画面から外れる前に close() したいので layout effect（外れた後だとフォーカスが戻らない）
    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
        // close() で、開く前に選んでいたボタンへフォーカスが戻る
        return () => dialog.close();
    }, []);

    useEffect(() => {
        if (!leaving) return;
        const timer = setTimeout(onClose, LEAVE_MS);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [leaving]);

    return (
        <dialog
            ref={dialogRef}
            className={`v-notice-dialog${leaving ? ' v-leave' : ''}`}
            aria-label="クレジット"
            lang="ja"
            onCancel={event => { event.preventDefault(); close(); }}
            onClick={event => { if (event.target === dialogRef.current) close(); }}
        >
            <section className="v-sheet v-credits v-panel gem v-rise">
                <div className="head">
                    <h1 className="t"><Icon name="info" />クレジット</h1>
                    <button type="button" className="v-btn" onClick={close}><Icon name="close" />とじる</button>
                </div>
                <div className="v-notice-article" tabIndex={0}>
                    {CREDITS.map(section => (
                        <div key={section.heading} className="v-notice-sec">
                            <h3>{section.heading}</h3>
                            {section.texts.map(text => <p key={text}>{text}</p>)}
                            {section.line && <p className="c">{section.line}</p>}
                        </div>
                    ))}
                </div>
            </section>
        </dialog>
    );
};
