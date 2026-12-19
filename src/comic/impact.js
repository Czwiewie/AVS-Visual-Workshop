// Original tapered display lettering. Coordinates are design units in a 100-unit em.
// Closed strokes let the key line run around the entire word without internal white seams.
const forms={
    '轰':[
        'M-7 14 L90 5 L99 12 L65 17 L-2 24 Z',
        'M46 -10 L63 -5 L29 34 L86 25 L81 37 L10 46 L8 38 Z',
        'M47 25 L62 21 L54 57 L43 61 Z',
        'M-6 54 L91 39 L109 47 L82 50 L0 65 Z',
        'M0 70 L34 63 L42 68 Q29 98 -17 117 L6 98 L-5 102 Q15 89 24 76 L5 80 Z',
        'M4 78 Q22 77 44 97 L31 106 L17 91 Z',
        'M47 64 L84 55 L92 60 Q79 97 30 113 L50 97 L45 97 Q66 82 73 68 L51 74 Z',
        'M46 73 Q66 82 116 88 L89 96 L101 99 L80 101 Q52 86 46 73 Z'
    ],
    '隆':[
        'M-1 9 L27 3 L35 8 L24 37 Q46 68 16 77 L9 59 Q28 61 14 39 L21 16 L-1 23 Z',
        'M1 14 L14 13 L9 98 L-1 117 Z',
        'M51 -6 L67 -2 Q56 22 26 33 L43 14 Z',
        'M53 10 L85 3 L94 7 Q78 34 29 49 L48 34 L41 36 L73 16 L52 21 Z',
        'M45 19 Q69 26 113 27 L92 36 L105 38 Q79 45 45 19 Z',
        'M46 43 L86 37 L90 45 L50 52 Z',
        'M40 52 L51 55 Q40 73 18 85 Z',
        'M43 59 L92 49 L97 58 L39 69 Z',
        'M34 76 L91 65 L87 75 L38 85 Z',
        'M61 52 L75 47 L68 93 L56 95 Z',
        'M18 94 L98 78 L115 88 L71 94 L84 96 L14 107 Z'
    ],
    '砰':[
        'M-4 16 L35 8 L43 16 L-1 27 Z',
        'M14 19 L27 21 Q15 52 -13 69 L3 44 Z',
        'M4 44 L15 42 L18 87 L6 92 Z',
        'M11 43 L35 35 L40 40 L34 79 L11 84 L10 75 L24 71 L27 49 L13 53 Z',
        'M38 9 L89 0 L100 9 L41 20 Z',
        'M56 13 L72 8 L68 98 L54 121 Z',
        'M36 23 L54 41 L45 49 Z M90 15 L105 23 L72 44 Z',
        'M32 55 L98 42 L116 52 L86 56 L99 58 L29 68 Z'
    ]
};
const glyphCache=new Map();
export function impactGlyph(ctx,ch,size,ink,paper){
    if(!Object.hasOwn(forms,ch)||typeof Path2D!=='function'||!ctx.scale)return false;
    if(!glyphCache.has(ch))glyphCache.set(ch,forms[ch].map(d=>new Path2D(d)));
    const strokes=glyphCache.get(ch);
    ctx.save();ctx.scale(size*.0098,size*.0098);ctx.translate(-49,-50);
    ctx.strokeStyle=paper;ctx.lineWidth=10;ctx.lineJoin='round';for(const path of strokes)ctx.stroke(path);
    ctx.fillStyle=ink;for(const path of strokes)ctx.fill(path);
    ctx.strokeStyle=ink;ctx.lineWidth=1.25;for(const path of strokes)ctx.stroke(path);ctx.restore();return true;
}

