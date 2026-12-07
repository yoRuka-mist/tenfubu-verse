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
