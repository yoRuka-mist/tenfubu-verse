import React from 'react';

// カードの説明文を行ごとに色分けする。進化時の行は黄色、超進化時の行は紫（ルール説明の色と同じ）
export const EVOLVE_TEXT_COLOR = '#faf089';
export const SUPER_EVOLVE_TEXT_COLOR = '#b794f4';

function lineColor(line: string): string | undefined {
    const head = line.trimStart();
    if (head.startsWith('超進化時')) return SUPER_EVOLVE_TEXT_COLOR;
    if (head.startsWith('進化時')) return EVOLVE_TEXT_COLOR;
    return undefined;
}

/** 説明文を行に分け、進化時・超進化時の行に色を付ける。renderInline は行の中身の描き方（カード名のリンク等） */
export function renderEffectText(
    description: string,
    renderInline: (text: string) => React.ReactNode = text => text
): React.ReactNode {
    const lines = description.split('\n');
    return lines.map((line, index) => {
        const color = lineColor(line);
        const body = renderInline(line);
        return (
            <React.Fragment key={index}>
                {color ? <span style={{ color }}>{body}</span> : body}
                {index < lines.length - 1 && '\n'}
            </React.Fragment>
        );
    });
}


// 条件の言葉の短い説明（説明文に出てくる物だけを、説明文の下に並べる）。似た条件の違いが分かるように書く
const KEYWORD_NOTES: { word: string; note: string }[] = [
    { word: '[ドレイン]', note: 'ドレイン：攻撃時に与えたダメージと同じ量、自分のリーダーを回復する' },
    { word: 'ネクロマンス', note: 'ネクロマンス N：自分の墓地を N 枚使って発動（墓地は N 枚減る）' },
    { word: '残夢', note: '残夢 N：自分の墓地が N 枚以上なら発動（墓地は減らない）' },
    { word: '連携', note: '連携 N：味方が場に出た時、本人以外の味方が N 体以上なら各段階1回だけ発動。味方が減っても強化は残る' },
    { word: '1度だけ体力1で耐える', note: '1度だけ耐える：ダメージで体力が0になる時だけ体力1で残る（破壊・必殺では耐えない）。使うと消える。場では「耐」の印' },
    { word: '最大で3', note: '受けるダメージは最大で3：攻撃・効果のダメージを3までに減らす。場では「≤3」の印' },
];

/** 説明文に出てくる条件の言葉の説明。無ければ null */
export function KeywordNotes({ description, style, className }: { description?: string; style?: React.CSSProperties; className?: string }): React.ReactElement | null {
    const notes = KEYWORD_NOTES.filter(k => description?.includes(k.word));
    if (notes.length === 0) return null;
    return (
        <div className={className} style={{ display: 'flex', flexDirection: 'column', gap: '.15em', marginTop: '.5em', paddingTop: '.4em', borderTop: '1px dashed rgba(255,255,255,.18)', fontSize: '.82em', lineHeight: 1.35, color: '#a9b4c8', whiteSpace: 'normal', ...style }}>
            {notes.map(k => <span key={k.word}>{k.note}</span>)}
        </div>
    );
}
