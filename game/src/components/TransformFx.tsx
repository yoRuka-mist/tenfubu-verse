import React from 'react';
import { resolveCardArt } from '../core/cardArt';
import { assetUrl } from '../ui/classInfo';

// 変化の見た目: 元の絵が勢いよく裏へ回り、光がはじけた所から新しいカードが表へ回ってくる（新しいカード側は Card.css の .card-transform）
const MOTES = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.22, d = 62 + (i * 37) % 34;
    return { '--mx': `${Math.cos(a) * d}%`, '--my': `${Math.sin(a) * d * 0.8}%`, '--ms': 0.6 + ((i * 53) % 50) / 60, animationDelay: `${250 + (i % 4) * 22}ms` } as React.CSSProperties;
});

export const TransformFx: React.FC<{ image?: string }> = ({ image }) => (
    <div className="transform-fx" aria-hidden="true">
        {image && <img className="transform-old" src={assetUrl(resolveCardArt(image))} alt="" />}
        <i className="transform-glow" />
        {MOTES.map((style, i) => <i key={i} className="transform-mote" style={style} />)}
    </div>
);
