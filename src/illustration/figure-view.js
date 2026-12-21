// A viewing direction belongs to the torso. A head turn alone does not change it.
// Scope occlusion to a single subject; a global prop is not evidence of occlusion.
import {legacyBodyKeys,shapeField} from './body-shape.js';
import {normalText} from './nai-vocabulary.js';

const rearFace=/^(脸型轮廓|面部肤质与妆面|虹膜与瞳孔|眼型与眼神|眉形与眉妆|睫毛与眼睑|唇型与唇妆|鼻型|眼妆|面部整体容貌|头面妆饰与花钿)$/;
const masks=[
    ['胸型与大小',/\b(?:chest|bust|upper body|torso)\b|胸(?:前|部|口)|上半身|躯干/],
    ['腰腹与腰线',/\b(?:waist(?:line)?|midriff|torso)\b|腰(?:间|腹|部|线)|躯干/],
    ['臀胯与身体曲线',/\b(?:hips?|lower body|pelvis)\b|臀(?:部|胯)|胯部|下半身/],
    ['双腿与膝部',/\b(?:legs|lower body)\b|双腿|腿部|下半身/]
];
function direction(text){
    const headings=[
        ['背面',/\b(?:from behind|back view|rear view|facing away|back to (?:the )?camera)\b|背影|背面|背对(?:镜头|观众)/],
        ['侧面',/\b(?:side view|body in profile|side on)\b|侧身|侧面/],
        ['正面',/\b(?:front view|frontal view|front facing|facing (?:the )?camera)\b|正面|正对镜头/]
    ].filter(([,re])=>re.test(text));
    return headings.length===1?headings[0][0]:'';
}
export function figureView(scene,role,input){
    const own=normalText([role.pose,role.positive,role.outfit].filter(Boolean).join(', '));
    const camera=normalText([scene.shot?.camera,scene.shot?.framing,input.shotDirection?.camera].join(', '));
    const view=direction(own)||direction(camera);
    const seated=/\b(?:sitting|seated)\b|坐姿|坐在|坐于/.test(own);
    const turned=/\b(?:looking back|looking over|head turned|face visible)\b|回眸|回头|转头|侧脸/.test(own);
    const masksHere=new Set();
    for(const clause of own.split(/[,，;；。.!！\n]/)){
        if(/\b(?:not|unobstructed|uncovered|without|no)\b|没有|并未|未被|不遮|无遮挡/.test(clause))continue;
        if(!/\b(?:obscur(?:es?|ed|ing)|hid(?:es?|den|ing)|occlud(?:es?|ed|ing)|conceal(?:s|ed|ing)?|blocked|out of frame|behind (?:the |a )?(?:desk|table|wall))\b|挡住|遮住|遮挡|遮蔽|藏在|不可见|出框/.test(clause))continue;
        for(const [key,re] of masks)if(re.test(clause))masksHere.add(key);
    }
    return {
        note:[view&&view+({正面:'看宽窄',侧面:'看前后起伏',背面:'保留后侧轮廓'})[view],seated?'坐姿':'',masksHere.size?'局部遮挡':''].filter(Boolean).join(' · '),
        view,seated,
        held(key){
            key=legacyBodyKeys[key]||key;
            if(view==='背面'&&(['胸型与大小','胸饰'].includes(key)||(!turned&&rearFace.test(key))))return '背面不可见';
            if(masksHere.has(key)||key==='胸饰'&&masksHere.has('胸型与大小')||
                /^(?:腿饰|丝袜)$/.test(key)&&masksHere.has('双腿与膝部')||key==='腰饰'&&masksHere.has('腰腹与腰线'))return '被遮挡';
            const contour=['胸型与大小','腰腹与腰线','臀胯与身体曲线'];
            if(contour.some(k=>masksHere.has(k))&&(key==='整体身形与体态'||key==='身高与身体比例'))return '轮廓被遮挡';
            return '';
        }
    };
}

// No prose or measurements are copied into the local draft receipt.
export function figureReceipt(report){
    const {name,id,floor,swipe,revision,view,prior,edition,wardrobe}=report;
    const rows=report.rows.filter(x=>shapeField(x.key)||x.itemId||/眉|眼妆|眼型|脸型|唇型|具体发型|发长|鼻型/.test(x.key)).map(({key,tags,reason,corrected,itemId,side})=>({key,tags,reason,corrected,...(itemId&&{itemId}),...(side&&{side})}));
    if(rows.length)return {name,id,floor,swipe,revision,view,prior,...(edition&&{edition}),...(wardrobe&&{wardrobe}),rows};
}
