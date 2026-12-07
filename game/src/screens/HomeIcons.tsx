import React from 'react';

// ホーム画面のアイコン（自前の SVG。色は currentColor）
export type HomeIconName =
    | 'solo' | 'room' | 'random' | 'home' | 'ranking' | 'gallery' | 'settings'
    | 'easy' | 'normal' | 'hard' | 'host' | 'join' | 'casual' | 'ranked' | 'dice' | 'tournament';

const DARK = 'rgba(0, 0, 0, 0.5)';

// 右上を向いた剣（24x24 の中）
const sword = (
    <>
        <path d="M21.2 2.8l-1.3 4.6-7.2 7.2-2.3-2.3 7.2-7.2z" />
        <path d="M8.2 11.2l4.6 4.6-1.4 1.4-4.6-4.6z" />
        <path d="M8.6 14.4l1 1-3.4 3.4a1.5 1.5 0 0 1-2.1-2.1l3.4-3.4z" />
    </>
);

const house = <path d="M12 2.8L2.2 11.4h2.9v8.3a1 1 0 0 0 1 1h4.1v-5.9h3.6v5.9h4.1a1 1 0 0 0 1-1v-8.3h2.9z" />;

const ICONS: Record<HomeIconName, React.ReactNode> = {
    home: house,
    // カードと剣
    solo: (
        <>
            <rect x="2.8" y="6.6" width="9.6" height="13.4" rx="1.6" transform="rotate(-10 7.6 13.3)" opacity="0.55" />
            <g stroke="rgba(0, 0, 0, 0.55)" strokeWidth="1.1" strokeLinejoin="round" paintOrder="stroke">{sword}</g>
        </>
    ),
    // 向かい合う 2 枚のカード
    room: (
        <>
            <rect x="2.8" y="5.5" width="8.6" height="13" rx="1.5" transform="rotate(-9 7.1 12)" />
            <rect x="12.6" y="5.5" width="8.6" height="13" rx="1.5" transform="rotate(9 16.9 12)" />
            <path d="M7.1 9.4l1.9 2.6-1.9 2.6-1.9-2.6z" fill={DARK} transform="rotate(-9 7.1 12)" />
            <path d="M16.9 9.4l1.9 2.6-1.9 2.6-1.9-2.6z" fill={DARK} transform="rotate(9 16.9 12)" />
        </>
    ),
    // 交差する矢印
    random: (
        <>
            <path d="M3 7h3.6l8.4 10h3.6M3 17h3.6l2.3-2.7M12.7 9.7L15 7h3.6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M17.6 3.6L22 7l-4.4 3.4zM17.6 13.6L22 17l-4.4 3.4z" />
        </>
    ),
    // 王冠
    ranking: (
        <>
            <path d="M3.2 8.6l4.4 3.8L12 5.6l4.4 6.8 4.4-3.8-1.7 8.9H4.9z" />
            <rect x="4.9" y="18.6" width="14.2" height="2.2" rx="0.6" />
            <circle cx="3.2" cy="7.4" r="1.4" />
            <circle cx="12" cy="4.2" r="1.4" />
            <circle cx="20.8" cy="7.4" r="1.4" />
        </>
    ),
    // 額に入った絵
    gallery: (
        <>
            <rect x="3.1" y="4.6" width="17.8" height="14.8" rx="2" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="M5.6 17l4.3-5.2 3 3.5 2-2.2 3.5 3.9z" />
            <circle cx="8.6" cy="9.2" r="1.6" />
        </>
    ),
    // 歯車
    settings: (
        <>
            {[0, 45, 90, 135, 180, 225, 270, 315].map(deg => (
                <rect key={deg} x="10.4" y="1.6" width="3.2" height="5" rx="0.7" transform={`rotate(${deg} 12 12)`} />
            ))}
            <circle cx="12" cy="12" r="6.9" />
            <circle cx="12" cy="12" r="2.9" fill={DARK} />
        </>
    ),
    // 若葉
    easy: (
        <>
            <path d="M11 21.5v-7.8h2v7.8z" />
            <path d="M12 14.2C12 9.8 9 7 3.8 7c0 4.8 3 7.4 8.2 7.2z" />
            <path d="M12 11.8c0-4.2 2.8-6.8 8.2-6.8 0 4.8-3 7-8.2 6.8z" opacity="0.75" />
        </>
    ),
    // まっすぐな剣
    normal: (
        <>
            <path d="M12 1.8l2.3 3.2v9.2H9.7V5z" />
            <rect x="6.8" y="14.2" width="10.4" height="2.3" rx="0.8" />
            <rect x="10.8" y="16.5" width="2.4" height="3.6" />
            <circle cx="12" cy="21" r="1.5" />
        </>
    ),
    // 鬼の面
    hard: (
        <>
            <path d="M7.4 8.4C5.6 6.8 4.9 4.7 5.3 2.4c1.4 1.6 3 2.7 5 3.5z" />
            <path d="M16.6 8.4c1.8-1.6 2.5-3.7 2.1-6-1.4 1.6-3 2.7-5 3.5z" />
            <path d="M6 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4.2c0 4-2.7 7.3-6 7.3s-6-3.3-6-7.3z" />
            <path d="M8 11.6l3.2 1.3-.4 1.5-2.8-.7zM16 11.6l-3.2 1.3.4 1.5 2.8-.7z" fill={DARK} />
            <path d="M9 17h6l-.9 1.7H9.9z" fill={DARK} />
        </>
    ),
    // 家と＋
    host: (
        <>
            <path d="M11 4.8L2.2 12.5h2.6v7.2a1 1 0 0 0 1 1h3.6v-5.2h3.2v5.2h3.6a1 1 0 0 0 1-1v-7.2h2.6z" />
            <circle cx="18.6" cy="5.8" r="4.2" opacity="0.85" />
            <path d="M17.9 3.4h1.4v1.7H21v1.4h-1.7v1.7h-1.4V6.5h-1.7V5.1h1.7z" fill={DARK} />
        </>
    ),
    // 勝ち抜きの表と頂上の星
    tournament: (
        <>
            <path d="M3 21v-4.2h2v2.2h4v-2.2h2V21zm10 0v-4.2h2v2.2h4v-2.2h2V21z" opacity="0.6" />
            <path d="M6 16.8v-3.6h4v-3h4v3h4v3.6h-2v-1.6H8v1.6z" />
            <path d="M12 1.6l1.5 3.1 3.4.4-2.5 2.3.7 3.4-3.1-1.7-3.1 1.7.7-3.4-2.5-2.3 3.4-.4z" />
        </>
    ),
    // 開いた扉
    join: (
        <>
            <path d="M5 3.5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17.8h-2.2V4.7H7.2v16.6H5z" opacity="0.55" />
            <path d="M7.2 4.7l7.6 2.2v14.6l-7.6-1.5z" />
            <circle cx="12.8" cy="13.6" r="1" fill={DARK} />
        </>
    ),
    // 扇に持ったカード
    casual: (
        <>
            <rect x="8" y="4.5" width="8" height="12" rx="1.4" transform="rotate(-24 12 20)" opacity="0.5" />
            <rect x="8" y="4.5" width="8" height="12" rx="1.4" transform="rotate(24 12 20)" opacity="0.5" />
            <rect x="8" y="4.5" width="8" height="12" rx="1.4" />
            <path d="M12 7.8l1.8 2.7-1.8 2.7-1.8-2.7z" fill={DARK} />
        </>
    ),
    // さいころ
    dice: (
        <>
            <rect x="3" y="3" width="18" height="18" rx="3.6" />
            {[[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]].map(([cx, cy]) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.7" fill={DARK} />
            ))}
        </>
    ),
    // 交差する 2 本の剣
    ranked: (
        <>
            {sword}
            <g transform="matrix(-1 0 0 1 24 0)">{sword}</g>
        </>
    ),
};

export const HomeIcon: React.FC<{ name: HomeIconName }> = ({ name }) => (
    <svg className="home-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
        {ICONS[name]}
    </svg>
);
