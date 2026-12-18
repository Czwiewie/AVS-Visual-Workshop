const officialMarks={
schale:new URL('../../assets/emblems/schale.png',import.meta.url).href,
gehenna:new URL('../../assets/emblems/gehenna.png',import.meta.url).href,
trinity:new URL('../../assets/emblems/trinity.png',import.meta.url).href,
millennium:new URL('../../assets/emblems/millennium.png',import.meta.url).href,
hongshan:new URL('../../assets/emblems/hongshan.png',import.meta.url).href,
endfield:new URL('../../assets/emblems/endfield.png',import.meta.url).href
};
export const castProfiles=[
{"aspect":"1536 / 1024","key": "default", "game": "ba", "name": "阿洛娜", "en": "ARONA", "caption": "晴空信笺", "note": "纸飞机的尖角对准了敞开的窗。海风先一步翻动窗帘，课桌下的水光在阿洛娜的袖口跳了两下。", "cx": 51, "cy": 39, "zoom": 130, "radius": 18, "icon": "plane", "tints": ["36ACE7", "6BDCD9", "CEEFFF"], "dark": false, "credit": "AVS 人物与场景二创", "affiliation": "沙勒", "location": "什亭之箱的海上教室", "place": "什亭之箱 · 晴昼", "crest": "schale", "wideRatio": 2.95082,emblem:officialMarks.schale,image:new URL('../../assets/scenes/arona.webp',import.meta.url).href,thumb:new URL('../../assets/preview/arona.webp',import.meta.url).href,banner:new URL('../../assets/panorama/arona.webp',import.meta.url).href},
{"aspect":"1536 / 1024","key": "night", "game": "ba", "name": "普拉娜", "en": "PLANA", "caption": "静夜回声", "note": "普拉娜把纸船托在手心。窗外的月光落在船沿，水里的星轨被桌脚分开，晃一晃又接在一起。", "cx": 65, "cy": 38, "zoom": 148, "radius": 9, "icon": "ring", "tints": ["B4BDFE", "FF799A", "363655"], "dark": true, "credit": "AVS 人物与场景二创", "affiliation": "沙勒", "location": "什亭之箱的夜间教室", "place": "什亭之箱 · 月夜", "crest": "schale", "wideRatio": 2.938776,emblem:officialMarks.schale,image:new URL('../../assets/scenes/plana.webp',import.meta.url).href,thumb:new URL('../../assets/preview/plana.webp',import.meta.url).href,banner:new URL('../../assets/panorama/plana.webp',import.meta.url).href},
{"aspect":"1536 / 1024","key": "gehenna", "game": "ba", "name": "日奈", "en": "HINA", "caption": "紫翼巡夜", "note": "远处的钟楼沉入暮色，日奈把最后一份卷宗合在胸前。桌上只亮着一盏灯，金链和黑羽的边缘都沾了一点暖光。", "cx": 55, "cy": 38, "zoom": 181, "radius": 7, "icon": "wing", "tints": ["BF95E9", "F2C77C", "483260"], "dark": true, "credit": "AVS 人物与场景二创", "affiliation": "格黑娜学园", "location": "风纪委员会办公室", "place": "格黑娜 · 风纪委", "crest": "gehenna", "wideRatio": 2.95082,emblem:officialMarks.gehenna,image:new URL('../../assets/scenes/hina.webp',import.meta.url).href,thumb:new URL('../../assets/preview/hina.webp',import.meta.url).href,banner:new URL('../../assets/panorama/hina.webp',import.meta.url).href},
{"aspect":"1536 / 1024","key": "day", "game": "ba", "name": "未花", "en": "MIKA", "caption": "星屑茶会", "note": "钟声从白石回廊那头传来。未花端起描金茶杯，风把玫瑰花瓣送过露台，落在她轻轻展开的羽翼旁。", "cx": 65, "cy": 40, "zoom": 156, "radius": 22, "icon": "star", "tints": ["D785A3", "D8AA63", "F8E2E9"], "dark": false, "credit": "AVS 人物与场景二创", "affiliation": "圣三一综合学园", "location": "茶话会的玫瑰露台", "place": "圣三一 · 茶话会", "crest": "trinity", "wideRatio": 2.938776,emblem:officialMarks.trinity,image:new URL('../../assets/scenes/mika.webp',import.meta.url).href,thumb:new URL('../../assets/preview/mika.webp',import.meta.url).href,banner:new URL('../../assets/panorama/mika.webp',import.meta.url).href},
{"aspect":"1536 / 1024","key": "millennium", "game": "ba", "name": "优香", "en": "YUUKA", "caption": "蓝图演算", "note": "优香把笔尖停在账目上方。身后的蓝色图表还亮着，晨光穿过两楼间的连廊，在桌边的计算器上移了一格。", "cx": 57, "cy": 34, "zoom": 162, "radius": 10, "icon": "graph", "tints": ["5781F1", "36C4CD", "D6E5FA"], "dark": false, "credit": "AVS 人物与场景二创", "affiliation": "千年科学学园", "location": "研讨会财务办公室", "place": "千年 · 研讨会", "crest": "millennium", "wideRatio": 2.95082,emblem:officialMarks.millennium,image:new URL('../../assets/scenes/yuuka.webp',import.meta.url).href,thumb:new URL('../../assets/preview/yuuka.webp',import.meta.url).href,banner:new URL('../../assets/panorama/yuuka.webp',import.meta.url).href},
{"aspect":"1536 / 1024","key": "rio", "game": "ba", "name": "莉音", "en": "RIO", "caption": "红线构式", "note": "街灯沿着高架桥一列列亮起。莉音把平板往下放了些，桌面上的红色城市投影映在玻璃上，与窗外的道路重叠。", "cx": 66, "cy": 34, "zoom": 172, "radius": 4, "icon": "hex", "tints": ["F28388", "E3D9C8", "3C343E"], "dark": true, "credit": "AVS 人物与场景二创", "affiliation": "千年科学学园", "location": "要塞都市埃里都的指挥室", "place": "千年 · 埃里都", "crest": "millennium", "wideRatio": 2.938776,emblem:officialMarks.millennium,image:new URL('../../assets/scenes/rio.webp',import.meta.url).href,thumb:new URL('../../assets/preview/rio.webp',import.meta.url).href,banner:new URL('../../assets/panorama/rio.webp',import.meta.url).href},
{"aspect":"2098 / 749","key": "zhuang", "game": "ef", "name": "庄方宜", "en": "ZHUANG FANGYI", "caption": "武陵青岚", "note": "雨刚停，庄方宜把手肘搁在还湿着的栏杆上。方块在她掌心转过半面，檐下那汪青碧的湖水便在指尖亮了一回。", "cx": 71, "cy": 34, "zoom": 245, "radius": 13, "icon": "jade", "tints": ["238C7A", "C39957", "D1EAE2"], "dark": false, "credit": "AVS 人物与场景二创", "affiliation": "宏山科学院", "location": "武陵科学发展区的临水廊台", "place": "宏山科学院 · 武陵", "crest": "hongshan", "wideRatio": 2.801068, "fullratio": 0.800285,emblem:officialMarks.hongshan,image:new URL('../../assets/panorama/zhuang.webp',import.meta.url).href,thumb:new URL('../../assets/preview/zhuang.webp',import.meta.url).href,land:new URL('../../assets/scenes/wuling.webp',import.meta.url).href,full:new URL('../../assets/story/zhuang.webp',import.meta.url).href},
{"aspect":"2098 / 749","key": "chen", "game": "ef", "name": "陈千语", "en": "CHEN QIANYU", "caption": "剑过晴川", "note": "索道越过峡谷，缆车的影子从黄栏杆上一晃而过。陈千语按着剑柄，朝镜头比了个手势，身后的红围巾已经被风扯直了。", "cx": 70, "cy": 30, "zoom": 237, "radius": 5, "icon": "blade", "tints": ["2898C0", "EC5662", "D1E9F4"], "dark": false, "credit": "AVS 人物与场景二创", "affiliation": "终末地工业", "location": "四号谷地的前线平台", "place": "四号谷地 · 前线", "crest": "endfield", "wideRatio": 2.801068, "fullratio": 0.800285,emblem:officialMarks.endfield,image:new URL('../../assets/panorama/chen.webp',import.meta.url).href,thumb:new URL('../../assets/preview/chen.webp',import.meta.url).href,land:new URL('../../assets/scenes/valley.webp',import.meta.url).href,full:new URL('../../assets/story/chen.webp',import.meta.url).href},
{"aspect":"2098 / 749","key": "perlica", "game": "ef", "name": "佩丽卡", "en": "PERLICA", "caption": "协议微光", "note": "第一缕日光越过塔卫二，照亮了舷窗前的一绺银发。佩丽卡的手指停在星图上方，指尖和远方的日出之间，只隔了一层淡蓝的光。", "cx": 67, "cy": 31, "zoom": 207, "radius": 6, "icon": "signal", "tints": ["6092B2", "F1C13F", "D9E5EE"], "dark": false, "credit": "AVS 人物与场景二创", "affiliation": "终末地工业", "location": "帝江号的轨道指挥舱", "place": "帝江号 · 舰桥", "crest": "endfield", "wideRatio": 2.801068, "fullratio": 0.800285,emblem:officialMarks.endfield,image:new URL('../../assets/panorama/perlica.webp',import.meta.url).href,thumb:new URL('../../assets/preview/perlica.webp',import.meta.url).href,land:new URL('../../assets/scenes/dijiang.webp',import.meta.url).href,full:new URL('../../assets/story/perlica.webp',import.meta.url).href}
];

// Card art, visual accents and every label are selected from one keyed record.
const looks={
 default:'浅蓝发梢卷起一圈淡粉。她歪着头，把白纸的折痕又捏了一遍，露在刘海外的那只蓝眼睛笑得眯了起来。',
 night:'她把最后一道折痕抚平，手指还护在船舷两侧。白色发辫垂在深蓝的领巾旁，发梢晃过一线淡紫色的月光。',
 gehenna:'她抬眼望来，压着卷宗的手指略微松开。散在肩上的银发被晚风吹向一侧，露出黑羽下的一截金链。',
 day:'未花把茶杯举到唇边，笑着停了一停。粉色发尾从披肩背后翻上来，白羽旁一枚小小的月牙也跟着晃动。',
 millennium:'她从平板上抬起眼，笔尖在半空顿住。宽大的白袖顺着手肘堆出两道软褶，袖子里那抹亮蓝便格外显眼。',
 rio:'她在椅背前稍稍侧身，银色发夹闪了一下。窗外一道红光沿着黑色长发滑下去，没入西装平整的肩线。',
 zhuang:'庄方宜略一偏头，散在肩前的两绺墨发便随风掠过红绳。她轻轻抬起掌心，方块的棱线在手套上投下一道薄荷色的光。',
 chen:'陈千语倚着栏杆，冲你扬起两根手指。风把围巾一角送到肩头，耳旁那束短发也跟着翘了起来。',
 perlica:'银灰色的外套在臂弯里叠出几道厚褶。佩丽卡俯身点向星图，手套上一小片磨亮的皮面，正映着那颗金色的光点。'
};
const castWorks={ba:'蔚蓝档案',ef:'明日方舟：终末地'};
const marks={
 left:'M15 5 8 12l7 7',right:'M9 5l7 7-7 7',yes:'M4 12.5 9.4 18 21 6',close:'M5 5l14 14M5 19 19 5',
 shrink:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
 expand:'M9 4H4v5m16 0V4h-5M4 15v5h5m6 0h5v-5',
 paint:'M12 2a10 10 0 0 0 0 20c5 0 0-6 4-6h2c7 0 5-14-6-14ZM7 9h.1M11 6h.1M16 8h.1M6 13h.1',
 reader:'M3 5c4-1 7-1 9 1 3-2 6-2 9-1v14c-4-1-7-1-9 1-2-2-5-2-9-1ZM12 6v14',
 camera:'M2 7h5l2-3h6l2 3h5v13H2V7ZM8 13a4 4 0 1 0 8 0 4 4 0 0 0-8 0Z',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 pin:'M6 4h12v17l-6-4-6 4z'
};
const mark=(id,cls='')=>`<svg aria-hidden="true" viewBox="0 0 24 24" class="glyph ${cls}" stroke="currentColor" fill="none" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="${marks[id]||marks.grid}"/></svg>`;
const patterns={
 plane:'radial-gradient(ellipse at 90% 100%,#fff9 0 18%,transparent 18.5%),linear-gradient(122deg,transparent 62%,#fff6 62.5% 65%,transparent 65.5%)',
 ring:'radial-gradient(circle at 71% 51%,transparent 0 31%,#e288a856 31% 31.6%,transparent 32% 38%,#e1deff31 38.2% 38.6%,transparent 39%),repeating-linear-gradient(60deg,transparent 0 22px,#dedbff0b 23px,transparent 24px)',
 wing:'repeating-linear-gradient(126deg,transparent 0 20px,#cfa1fa14 21px 24px,transparent 24px 30px),linear-gradient(36deg,transparent 53%,#cea4ff1a 54% 72%,transparent 72%)',
 star:'radial-gradient(ellipse at 66% 68%,transparent 0 45%,#e4b37555 45.1% 45.8%,transparent 46.3% 54%,#d79ead55 54.1% 54.8%,transparent 55%),linear-gradient(120deg,#fff6,transparent)',
 graph:'repeating-linear-gradient(90deg,transparent 0 17px,#416aba18 17px 18px),repeating-linear-gradient(0deg,transparent 0 17px,#416aba18 17px 18px)',
 hex:'linear-gradient(122deg,transparent 0 44%,#ff718f28 44.1% 44.6%,transparent 45% 62%,#f3547354 62.1% 63%,transparent 63%),repeating-linear-gradient(58deg,transparent 0 33px,#e6e6ff0e 34px 35px)',
 jade:'repeating-linear-gradient(50deg,transparent 0 55px,#30785314 55px 56px),repeating-linear-gradient(-50deg,transparent 0 55px,#be963228 55px 56px)',
 blade:'linear-gradient(-53deg,transparent 0 24%,#e342651c 24% 26%,transparent 26% 55%,#fff7 55% 60%,transparent 60%),repeating-linear-gradient(-53deg,transparent 0 48px,#447da426 49px 50px)',
 signal:'repeating-linear-gradient(90deg,transparent 0 27px,#2438490d 27px 28px),linear-gradient(134deg,transparent 66%,#f0cd5759 66% 79%,transparent 79%)'
};
const castBy=key=>castProfiles.find(r=>r.key===key)||castProfiles[0];
const emblem=p=>`<i class="faction" role="img" aria-label="${p.affiliation}标志" title="${p.affiliation}"></i>`;
export function castTokens(p){
 const [a,b,t]=p.tints,round=p.radius;
 return `--cast-wide:${p.wideRatio};--cast-story:${p.fullratio||1.5};--cast-tint:#${t};--cast-mark:#${a};--cast-light:#${b};--cast-corner:${round}px;--cast-control:${p.game==='ba'&&round>=18?24:Math.min(13,round)}px;--cast-filigree:${patterns[p.icon]};--cast-symbol:url("${p.emblem}");--cast-fx:${p.cx}%;--cast-fy:${p.cy}%;--cast-zoom:${p.zoom}%;`
}
const centerCss=":host{all:initial;color-scheme:light;font-family:\"AVS UI Sans\",\"PingFang SC\",\"Noto Sans CJK SC\",\"Microsoft YaHei\",sans-serif;line-height:1.55;font-size:14px}\n*,*::before,*::after{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\n[hidden]{display:none!important}button{background:none;border:0;color:inherit;font:inherit;padding:0;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;cursor:pointer;touch-action:manipulation;user-select:none;line-height:1.35}\ninput{font:inherit;color:inherit}\nbutton:focus-visible,input:focus-visible{outline:2px solid var(--tint);outline-offset:-3px}\nsvg,img{display:block;pointer-events:none}.glyph{flex:none;width:20px;height:20px}\nbutton:active{filter:brightness(.91)}\ndialog{width:min(100vw,520px);height:100vh;height:100dvh;max-width:none;max-height:none;margin:auto;border:none;background:transparent;position:fixed;inset:0;padding:0;overflow:hidden;z-index:2147483647;color:inherit;font:inherit;isolation:isolate}\ndialog::backdrop{background:rgba(8,19,32,.45);backdrop-filter:blur(8px)}\n@media(min-width:540px) and (min-height:540px){dialog{height:min(93dvh,900px);border-radius:24px;box-shadow:0 24px 80px #102b3b30}}\n.view{--pad:clamp(15px,4.8vw,24px);position:relative;height:100%;display:flex;flex-direction:column;overflow:hidden;isolation:isolate;color:var(--ink);background:var(--page);padding:env(safe-area-inset-top,0px) 0 0;font-weight:400;letter-spacing:.01em;-webkit-text-size-adjust:100%}\nh1,h2,h3,p{margin:0}h1,h2,h3,b{font-weight:700}\nheader{display:flex;flex:none;align-items:center;justify-content:space-between;background:var(--paper);padding:7px 9px;min-height:56px}\nheader h1{font-size:17px;line-height:1.5;outline:none;letter-spacing:.04em}\n.topbtn{color:var(--ink);border-radius:50%}.topbtn .glyph{width:21px;height:21px}\n.worknav{display:flex;flex:none;align-items:center;justify-content:center;background:var(--paper);border-bottom:1px solid var(--edge);padding:0 var(--pad)}\n.work{white-space:nowrap;color:var(--sub);font-weight:500;flex:1;position:relative;min-height:49px;font-size:14px}\n.work[aria-pressed=\"true\"]{color:var(--tint);font-weight:700}\n.work[aria-pressed=\"true\"]:after{content:\"\";position:absolute;height:3px;bottom:0;background:currentColor;width:28px;border-radius:5px}\n.work+.work:before{content:\"\";width:1px;height:13px;background:var(--edge);position:absolute;left:0}\n.scroller{flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--edge) transparent}\n.scroller::-webkit-scrollbar{width:3px}.scroller::-webkit-scrollbar-thumb{background:var(--edge)}\n.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px 13px;padding:var(--pad) var(--pad) 0}\n.topic{position:relative;display:flex;flex-direction:column;width:100%;isolation:isolate;overflow:hidden;align-items:stretch;justify-content:flex-start;background:var(--paper);color:var(--ink);border-radius:16px;box-shadow:0 3px 10px #0a20350b,0 0 0 1px #233e4f13}\n.topic[aria-current=true]:after{content:\"\";position:absolute;inset:0;border:2px solid var(--tint);border-radius:inherit;pointer-events:none}\n.canvas,.hero,.picture{display:block;overflow:hidden;position:relative;isolation:isolate;background:var(--cast-filigree),linear-gradient(130deg,var(--cast-tint),var(--soft))}\n.art{position:absolute;inset:0;display:block;overflow:hidden;pointer-events:none}\n.using{z-index:1;font-weight:600;position:absolute;bottom:9px;right:9px;display:flex;align-items:center;font-size:11px;color:var(--on);background:var(--key);border-radius:20px;padding:4px 9px;box-shadow:0 2px 4px #1522362d}\n.using .glyph{width:13px;height:13px;stroke-width:2.4;margin-right:3px}\n.signature{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 11px 14px;text-align:left;color:var(--ink);background:var(--paper);flex:1}\n.signature b{font-size:15px;display:block;letter-spacing:.04em}\n.signature small{margin-top:3px;color:var(--sub);display:block;font-size:11.5px;line-height:1.54}\n.signature .glyph{width:16px;height:16px;color:var(--tint)}\n.bottomnote{padding:17px var(--pad) calc(20px + env(safe-area-inset-bottom,0px));color:var(--sub);font-size:12px;text-align:center;line-height:1.8}\n.view[data-page=detail] .detail{background:var(--paper)}\n.hero{height:auto;border-radius:var(--cast-corner);margin:4px var(--pad) 0}\n.enlarge{position:absolute;bottom:7px;right:7px;color:var(--ink)}\n.enlarge:before{content:\"\";position:absolute;border-radius:50%;width:33px;height:33px;background:var(--paper);opacity:.93}\n.enlarge .glyph{position:relative;width:16px;height:16px}\n.story,.credit{margin:18px var(--pad);font-size:14px;line-height:1.9;letter-spacing:.025em;text-align:justify}\n.credit{font-size:11px;color:var(--sub);text-align:center;letter-spacing:.02em}\n.seg{margin:0 var(--pad) 12px;display:flex;align-items:center;gap:4px;border-bottom:1px solid var(--edge)}\n.seg button{min-width:76px;font-size:13px;gap:6px;position:relative;color:var(--sub)}\n.seg button[aria-pressed=true]{font-weight:700;color:var(--tint)}\n.seg button[aria-pressed=true]:after{content:\"\";height:2px;width:60%;background:currentColor;position:absolute;bottom:-1px}\n.seg .glyph{height:16px;width:16px}\n.demo,.pop{position:relative;padding:15px 16px 14px;border-radius:var(--cast-corner);border:1px solid var(--edge);overflow:hidden;background:var(--panel)}\n.demo{margin:0 var(--pad)}\n.demo h3,.pop h2{font-size:15px;display:flex;align-items:center;gap:8px;margin-bottom:6px}\n.demo h3:before{content:\"\";display:inline-block;width:3px;height:15px;background:var(--cast-mark);transform:skewX(-12deg)}\n.demo p,.pop p{font-size:13px;line-height:1.8;color:var(--sub)}\n.tools,footer{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-top:10px}\n.key,.ghost,.formats span{border-radius:var(--cast-control);font-weight:600;min-height:44px;font-size:13px;padding:0 16px;gap:6px;white-space:nowrap}\n.key{color:var(--on);background:linear-gradient(113deg,var(--key),var(--alt));border:1px solid var(--key);box-shadow:0 4px 12px color-mix(in srgb,var(--key) 13%,transparent)}\n.key .glyph{width:17px;height:17px}\n.ghost,.formats span{color:var(--tint);background:var(--soft)}\n.formats{display:flex;gap:6px;align-items:center;padding:6px 0}\n.formats span{flex:1;display:flex;align-items:center;justify-content:center;font-weight:400;font-size:12px;padding:0 4px;color:var(--sub);min-height:35px}\n.formats span.checked{color:var(--tint);background:var(--hi);font-weight:600}\n.formats .glyph{width:14px;height:14px}\nfooter{flex:none;background:var(--paper);border-top:1px solid var(--edge);margin:0;padding:12px var(--pad) calc(12px + env(safe-area-inset-bottom,0px))}\nfooter .key{flex:1;height:48px;font-size:15px}\nfooter .ghost{padding:0 21px;height:48px}\n.picture{display:flex;align-items:center;justify-content:center;flex-direction:column;flex:1;min-height:0;padding:16px}\n.picture b{margin:8px 0 2px;font-size:19px}\n.picture small{color:var(--sub);margin-bottom:env(safe-area-inset-bottom,0px)}\n.blank{flex:auto;overflow-y:auto;display:flex;align-items:flex-start;justify-content:center;padding:var(--pad);background:var(--cast-filigree),linear-gradient(45deg,var(--cast-tint),var(--soft))}\n.pop{width:min(350px,100%);margin:auto 0;padding:22px;box-shadow:0 10px 35px #0d183121}\n.pop .rail{position:absolute;top:0;left:0;width:100%;height:4px;background:linear-gradient(110deg,var(--cast-mark) 0 61%,transparent 61% 62%,var(--cast-light) 62%)}\n.pop h2{font-size:18px}.pop h2 .glyph{color:var(--tint);width:21px;height:21px}\n.pop small{display:block;font-size:11px;color:var(--sub);margin:10px 0}\n.pop label{font-size:13px;display:block;margin-top:14px}\n.pop input{margin-top:5px;border:1px solid var(--edge);border-radius:min(12px,var(--cast-control));padding:10px;min-height:44px;background:var(--soft);width:100%}\n.pop input::placeholder{color:var(--sub);opacity:1}\n.pop .tools{margin-top:16px}.pop .key{min-width:110px}\n.unavailable{position:absolute;bottom:14%;right:14%;font-size:11px;color:var(--sub);background:var(--paper);padding:4px}\n@media(max-width:359px){.signature{padding:8px 10px}.cards{gap:11px}.work{font-size:13px}.story{font-size:13px}.tools{gap:8px}.key,.ghost{padding:0 11px}.identity small{font-size:9px}.identity .sig{font-size:11px}}\n@media(max-height:520px){header{min-height:44px;padding:0 8px}.work{min-height:44px}.cards{grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.view{--pad:13px}.signature{padding:6px 10px}.signature b{font-size:13px}.signature small{font-size:11px}footer{padding:6px var(--pad)}footer button.key,footer button.ghost{height:44px}}\n@media(max-height:520px) and (max-width:375px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}}\n@media(prefers-reduced-motion:no-preference){:host-context(html:not([data-avs-motion=reduce])) .topic{transition:filter .14s}:host-context(html:not([data-avs-motion=reduce])) button:active{transform:scale(.985)}}\n\n/* The card itself reserves the entire illustration. Labels live outside BA artwork. */\n.art,.subject{display:block;position:absolute;inset:0;overflow:hidden}\n.art img{position:absolute;display:block;pointer-events:none;user-select:none;max-width:none;max-height:none}\n.art .landscape,.stage-full .landscape{inset:0;width:100%;height:100%;object-fit:cover}\n[data-work=ba] .canvas,[data-work=ba] .hero{aspect-ratio:3 / 2}\n.canvas{width:100%;flex:none}\n[data-work=ba] .subject img{width:100%;height:100%;object-fit:contain}\n .faction{display:inline-block;flex:none;width:31px;height:25px;background:currentColor;-webkit-mask:var(--cast-symbol) center/contain no-repeat;mask:var(--cast-symbol) center/contain no-repeat;vertical-align:middle}\n.place .faction,.pop .faction{color:var(--tint)}\n.character-mark{position:absolute;top:7px;left:7px;z-index:2;color:white;background:#0818269c;backdrop-filter:blur(8px);display:grid;place-items:center;border-radius:8px;width:32px;height:29px;border:1px solid #ffffff45;box-shadow:0 2px 6px #10273f25}\n.character-mark .faction{width:28px;height:22px}\n[data-work=ba] .using{left:7px;right:auto;bottom:7px;border-radius:8px;padding:3px 6px;font-size:10px}\n[data-work=ba] .signature small{letter-spacing:0;line-height:1.35;overflow-wrap:anywhere}\n[data-work=ba] .signature{padding-block:12px}\n[data-work=ef] .cards{grid-template-columns:1fr;counter-reset:operator}\n[data-work=ef] .topic{border-radius:var(--cast-corner);counter-increment:operator}\n[data-work=ef] .canvas,[data-work=ef] .hero{aspect-ratio:1.91}\n[data-work=ef] .subject img{width:100%;height:100%;object-fit:cover;object-position:90% 50%}\n[data-work=ef] .signature{\n position:absolute;inset:0;display:flex;align-items:flex-end;gap:7px;\n background:linear-gradient(31deg,#061728e8 0%,#0a172cac 11%,#08192a4d 31%,transparent 51%);\n color:white;padding:clamp(13px,4.2vw,20px);text-shadow:0 1px 6px #071323a6;\n}\n[data-work=ef] .signature b{font-size:clamp(21px,5.8vw,28px);font-weight:700;line-height:1.25;letter-spacing:.09em}\n[data-work=ef] .signature small{font-size:12px;color:white;font-weight:500;line-height:1.45;letter-spacing:.04em;margin-top:5px}\n[data-work=ef] .signature svg{color:white;width:23px;height:23px;filter:drop-shadow(0 1px 4px #000a)}\n[data-work=ef] .character-mark{top:11px;left:12px;width:40px;height:36px;border-radius:7px}\n[data-work=ef] .character-mark .faction{width:32px;height:29px}\n[data-work=ef] .using{bottom:auto;right:auto;left:61px;top:14px;background:#0d2430cf;color:white;border-radius:5px;padding:3px 7px}\n[data-work=ef] .topic[aria-current=true]:after{border-color:var(--tint);box-shadow:inset 0 0 0 1px #fff}\n.enlarge{bottom:auto;top:5px;right:5px;filter:drop-shadow(0 1px 4px #13254722)}\n.byline,.place{margin:0 var(--pad);display:flex;align-items:center;gap:10px}\n.byline{padding-top:13px;line-height:1.4}\n.byline h2{font-weight:700;font-size:22px;color:var(--ink);letter-spacing:.05em}\n.byline span{font-size:14px;font-weight:600;color:var(--tint)}\n.byline small{margin-left:auto;font:600 10px/1.45 Arial,sans-serif;letter-spacing:.1em;color:var(--sub)}\n.place{color:var(--tint);font-size:12px;gap:6px;line-height:1.55;padding:7px 0 0}\n.place svg{width:16px;height:16px}\n.place small{color:var(--sub);font-size:11.5px;border-left:1px solid var(--edge);padding-left:8px;margin-left:3px}\n.story{margin-top:11px;margin-bottom:10px;font-size:13.5px;line-height:1.85}\n.detail{padding-block-end:12px}\n@media(max-width:359px){.byline small{font-size:9px;letter-spacing:.02em}.byline h2{font-size:20px}.signature small{font-size:11px}.signature{padding-inline:9px}.place{font-size:11px}}\ndialog:has([data-page=art]){width:min(100vw,1180px);height:min(100dvh,1080px);border-radius:0}\n.picture{--ratio:1.5;--fit-height:calc(100dvh - 225px);container-type:size;\n background:var(--cast-filigree),linear-gradient(132deg,var(--paper),var(--cast-tint));gap:20px;padding:12px var(--pad) max(12px,env(safe-area-inset-bottom));overflow:auto;text-align:center}\n.picture[data-scene=body]{--ratio:var(--cast-story)}\n.picture[data-scene=closeup]{--ratio:1.82}\n.picture[data-scene=wide]{--ratio:var(--cast-wide)}\n.picture[data-scene=landscape]{--ratio:1.777}\n.viewer,.visor{position:relative;aspect-ratio:var(--ratio);width:100%;min-width:0;flex:none;overflow:hidden;border-radius:var(--cast-corner);isolation:isolate}\n.viewer{width:min(100%,calc(var(--ratio) * var(--fit-height)));box-shadow:0 10px 26px #182b4316}\n.visor{overflow:auto;scrollbar-width:none;overscroll-behavior:contain}\n.visor::-webkit-scrollbar{display:none}\n.viewer .enlarge{right:3px;top:3px;border-radius:50%}\n.visor:focus-visible{outline:2px solid var(--tint);outline-offset:-3px}\n.stage-full{position:relative;isolation:isolate;width:100%;aspect-ratio:var(--ratio);overflow:hidden;cursor:zoom-in}\n.zoomed .stage-full{width:200%;cursor:zoom-out}\n.stage-full .landscape,.operator,.operator img{display:block;position:absolute}\n.stage-full .landscape{z-index:-2;object-position:30% center}\n.operator{inset:0}\n.operator img{height:100%;width:100%;object-fit:contain}\n[data-scene=landscape] .operator{visibility:hidden}\n.picture:not([data-scene=landscape]) .landscape{visibility:hidden}\n[data-scene=closeup] .operator img{object-fit:cover;object-position:91% 50%}\n.description{display:flex;flex-direction:column;gap:18px;align-items:center;width:100%;flex:none}\n.caption{display:grid;gap:3px;line-height:1.55}\n.picture .caption b{font-size:18px;margin:0 0 3px;letter-spacing:.03em}\n.picture .caption small{font-size:12px}\n.views{display:flex;width:min(100%,380px);gap:4px;background:var(--paper);border-radius:var(--cast-control);padding:4px;box-shadow:0 0 0 1px var(--edge);flex:none}\n.views button{flex:1;min-width:44px;border-radius:max(3px,calc(var(--cast-control) - 2px));font-size:13px;color:var(--sub)}\n.views button[aria-pressed=true]{color:var(--on);background:var(--key);font-weight:600}\n@supports(width:1cqh){.picture{--fit-height:calc(100cqh - 170px)}}\n@media(max-height:620px) and (orientation:landscape){\n .picture{display:grid;grid-template-columns:minmax(0,auto) 139px;grid-template-rows:1fr;align-content:center;justify-content:center;justify-items:center;gap:12px 16px;padding:9px var(--pad);--fit-height:calc(100dvh - 80px)}\n .viewer{grid-column:1;grid-row:1;width:min(calc(100vw - 198px),calc(var(--ratio) * (100dvh - 86px)))}\n .description{grid-column:2;grid-row:1;gap:12px}.views{flex-direction:column}.views button{flex:auto}\n .picture .caption b{font-size:14px;line-height:1.4;margin:0}.picture .caption small{font-size:11px}\n}\n@media(max-height:360px) and (orientation:landscape){.picture{gap:6px 12px}.description{gap:7px}.views{gap:1px;padding:2px}.caption{gap:0}.picture .caption small:last-child{display:none}}\n\n\n.views{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}\n.views:not(:has(button:nth-child(3))){grid-template-columns:repeat(2,minmax(0,1fr))}\n@media(max-height:620px) and (orientation:landscape){\n .views:has(button:nth-child(4)){grid-template-columns:repeat(2,minmax(0,1fr))}\n .views:not(:has(button:nth-child(3))){grid-template-columns:1fr}\n}\n";
const ccButton=(act,txt,cls='',access='',extra='')=>`<button type="button" data-route="${act}" class="${cls}" ${access?'aria-label="'+access+'"':''} ${extra}>${txt}</button>`;
const castArt=p=>`<span class="art" aria-hidden="true"><span class="subject"><img data-face="${p.key}" alt="" draggable="false" decoding="async"></span></span>`;
function castStyle(p,palette){
 const a=palette[p.key].split(' ');
 return castTokens(p)+`--paper:#${a[1]};--page:#${a[0]};--panel:#${a[2]};--soft:#${a[3]};--ink:#${a[5]};--sub:#${a[6]};--edge:#${a[7]};--tint:#${a[8]};--hi:#${a[9]};--key:#${a[10]};--on:#${a[11]};--alt:#${a[23]};color-scheme:${p.dark?'dark':'light'};`;
}
export function installCastCenter(host,source){
 const doc=host.document;
 let hostNode,root,dialog,view,returnTo,group,chosen,owner,mini='reader',openView,returnScroll=0;
 function close(){
   const origin=returnTo;
   if(dialog?.open)dialog.close?.();
   hostNode?.remove();hostNode=root=dialog=view=returnTo=owner=null;
   if(origin?.isConnected)origin.focus({preventScroll:true});
 }
 function visible(){return !!hostNode?.isConnected}
 function back(){
    if(openView==='art'||openView==='sample'){paint('detail');return}
    if(openView==='detail'){paint('list',chosen);return}
    close()
 }
 function workNav(){
   return '<div class="worknav" role="group" aria-label="按游戏作品选择">'+Object.entries(castWorks).map(([game,title])=>ccButton('work:'+game,`<span>${title}</span>`,'work','',`aria-pressed="${game===group}"`)).join('')+'</div>';
 }
 function list(){
   const here=source.get(),options=castProfiles.filter(q=>q.game===group);
   return workNav()+`<div class="scroller"><div class="cards">${options.map(p=>ccButton('preview:'+p.key,
    `<span class="canvas"><span class="character-mark">${emblem(p)}</span>${castArt(p)}${p.key===here?'<span class="using">'+mark('yes')+'使用中</span>':''}</span><span class="signature" data-en="${p.en}"><span><b>${p.name}</b><small>${p.place}</small></span>${mark('right')}</span>`,
    'topic',p.name+' · '+p.place+(p.key===here?' · 使用中':''),`data-card="${p.key}" data-family="${p.game}" style="${castStyle(p,source.palette).replaceAll('"','&quot;')}" aria-current="${p.key===here}"`)
    ).join('')}</div><p class="bottomnote">点选角色预览主题，确认后同步到档案与工坊。</p></div>`
 }
 function detail(p){
   const using=source.get()===p.key;
   const segment=`<div class="seg" role="group" aria-label="查看示例">${[['reader','档案'],['camera','工坊']].map(([k,t])=>ccButton('mini:'+k,mark(k)+t,'','',`aria-pressed="${mini===k}"`)).join('')}</div>`;
   let demo=mini==='reader'?`<h3>角色档案</h3><p>${looks[p.key]}</p><div class="tools">${ccButton('sample','预览弹窗','ghost')+ccButton('art','查看大图'+mark('right'),'key')}</div>`:
   `<h3>视觉工坊</h3><div class="formats"><span class="checked">${mark('yes')}插画</span><span>漫画</span><span>海报</span></div><div class="tools">${ccButton('art','查看大图','ghost')+ccButton('sample',mark('camera')+'预览弹窗','key')}</div>`;
   return `<div class="scroller detail"><section class="hero">${castArt(p)}${ccButton('art',mark('expand'),'enlarge','查看大图')}</section><div class="byline"><h2>${p.name}</h2><span>${p.caption}</span><small>${p.en}</small></div>
   <div class="place">${emblem(p)}<span>${p.location}</span><small>${p.affiliation}</small></div><p class="story">${p.note}</p>${segment}<div class="demo">${demo}</div>
   <div class="credit">${p.credit}</div></div>
   <footer>${ccButton('back','返回列表','ghost')+ccButton(using?'done':'apply',mark('yes')+(using?'已应用 · 完成':'应用主题'),'key')}</footer>`
 }
 function paint(next,focus){
   const mode=castBy(source.get());openView=next;
   const p=next==='list'?(mode.game===group?mode:castProfiles.find(v=>v.game===group)):castBy(chosen);
   view.style.cssText=castStyle(p,source.palette);view.dataset.skin=p.key;view.dataset.work=p.game;view.dataset.page=next;
   const top=`<header>${ccButton('back',mark('left'),'topbtn','返回')}<h1 id="cc-title">${next==='list'?'设置主题':castWorks[p.game]}</h1>${ccButton('done',mark('close'),'topbtn','关闭主题设置')}</header>`;
   let content=next==='list'?list():next==='detail'?detail(p):next==='art'?
   `<div class="picture" data-scene="${p.land?'closeup':'art'}">
   <div class="viewer"><div class="visor" tabindex="0" aria-label="${p.name} · ${p.location}"><div class="stage-full">${p.land?'<img class="landscape" data-land="'+p.key+'" alt="">':''}<div class="operator"><img alt="${p.name} · ${p.location}" data-full="${p.key}"></div></div></div>
   ${ccButton('zoom',mark('expand'),'enlarge zoom','放大查看')}</div>
   <div class="description"><div class="caption"><b>${p.name} · ${p.caption}</b><small>${p.location}</small><small>${p.credit}</small></div>
   <div class="views" role="group" aria-label="选择画面">${(p.land?[['closeup','近景'],['wide','全景'],['body','全身'],['landscape','空镜']]:[['art','人物插画'],['wide','场景横幅']]).map(([k,v])=>ccButton(k,v,'','',`aria-pressed="${k===(p.land?'closeup':'art')}"`)).join('')}</div></div></div>`:
   `<div class="blank"><div class="pop"><div class="rail"></div><h2>${emblem(p)}${mini==='reader'?'角色录入':'保存设计'}</h2><p>${mini==='reader'?'填写角色姓名，或保留原有的自动录入方式。':'将这份设计存入作品集，稍后可以继续调整。'}</p>${mini==='reader'?'<label>角色姓名或称号<input placeholder="输入姓名" aria-label="角色姓名或称号"></label>':''}<small>弹窗样式预览，不会写入数据</small><div class="tools">${ccButton('back','取消','ghost')+ccButton('back',mini==='reader'?'确定':'保存','key')}</div></div></div>`;
   view.innerHTML=top+content;
   for(const img of view.querySelectorAll('img')){
     const src=castBy(img.dataset.face||img.dataset.full||img.dataset.land);
     img.onerror=()=>{if(img.src===src.thumb){img.src=src.image;return}img.hidden=true;const msg=doc.createElement('span');msg.className='unavailable';msg.textContent='插图未加载';img.parentNode.append(msg)};
     img.src=next==='list'?src.thumb:img.dataset.land?src.land:src.image
   }
   if(next==='list'&&focus){const sc=view.querySelector('.scroller');sc.scrollTop=returnScroll}
   (focus&&view.querySelector('[data-card="'+focus+'"]')||view.querySelector('h1')).setAttribute('tabindex',focus?'0':'-1');
   (focus&&view.querySelector('[data-card="'+focus+'"]')||view.querySelector('h1')).focus({preventScroll:true})
 }
 function handle(e){
   const b=e.target.closest('button[data-route]')||(e.target.closest('.stage-full')&&view.querySelector('.zoom'));if(!b)return;
   const [action,value]=b.dataset.route.split(':');
   if(['zoom','wide','closeup','landscape','body'].includes(action)||(action==='art'&&openView==='art')){
    const viewer=view.querySelector('.picture'),pane=viewer.querySelector('.visor'),ctl=viewer.querySelector('.zoom');
    if(action!=='zoom'){
     viewer.dataset.scene=action;
     const img=viewer.querySelector('[data-full]'),p=castBy(chosen);
     const target=action==='body'?p.full:action==='wide'?(p.banner||p.image):p.image;
     if(img.src!==target){img.hidden=false;img.parentElement.querySelector('.unavailable')?.remove();img.src=target}
     for(const item of viewer.querySelectorAll('.views button'))item.setAttribute('aria-pressed',String(item===b));
    }
    const zoomed=action==='zoom'&&!viewer.classList.contains('zoomed');
    viewer.classList.toggle('zoomed',zoomed);ctl.setAttribute('aria-pressed',String(zoomed));
    ctl.setAttribute('aria-label',zoomed?'还原画面':'放大查看');
    ctl.innerHTML=mark(zoomed?'shrink':'expand');
    pane.scrollLeft=zoomed?(pane.scrollWidth-pane.clientWidth)/2:0;
    pane.scrollTop=zoomed?(pane.scrollHeight-pane.clientHeight)*.37:0;
    return
   }
   if(action==='back')return back();
   if(action==='done')return close();
   if(action==='work'){if(group!==value){group=value;returnScroll=0;paint('list')}}
   if(action==='preview'){returnScroll=view.querySelector('.scroller').scrollTop;chosen=value;mini='reader';paint('detail')}
   if(action==='art'||action==='sample')paint(action);
   if(action==='mini'){const y=view.querySelector('.scroller').scrollTop;mini=value;paint('detail');view.querySelector('.scroller').scrollTop=y;view.querySelector('[data-route="mini:'+value+'"]').focus({preventScroll:true})}
   if(action==='apply'){source.set(chosen);paint('list',chosen);const status=view.querySelector('.bottomnote');status.setAttribute('role','status');status.textContent=source.persisted()?'已应用「'+castBy(chosen).name+'」，档案与工坊已同步。':'仅本页生效，存储不可用。'}
 }
 function open(button){
   if(visible())return;
   if(hostNode)close();
   owner=button?.closest?.('#avs-v4-api-modal,#avs-illustration-studio')||null;
   returnTo=button||doc.activeElement;group=castBy(source.get()).game;returnScroll=0;chosen=source.get();
   hostNode=doc.createElement('div');hostNode.id='avs-cast-center';root=hostNode.attachShadow({mode:'open'});
   root.innerHTML='<style>'+centerCss+'</style><dialog aria-labelledby="cc-title"><div class="view"></div></dialog>';
   doc.body.append(hostNode);dialog=root.querySelector('dialog');view=root.querySelector('.view');
   let drag=null,suppress=false;
   view.addEventListener('pointerdown',e=>{
    suppress=false;
    const el=e.target.closest('.zoomed .visor');
    if(!el||e.pointerType!=='mouse'||e.button!==0)return;
    drag={el,x:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop};
    e.preventDefault()
   });
   view.addEventListener('pointermove',e=>{
    if(!drag||!(e.buttons&1))return;
    const dx=drag.x-e.clientX,dy=drag.y-e.clientY;
    if(!suppress&&Math.hypot(dx,dy)<4)return;
    suppress=true;drag.el.setPointerCapture(e.pointerId);
    drag.el.scrollTo(drag.left+dx,drag.top+dy)
   });
   const release=()=>{drag=null};
   for(const type of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(type,release);
   view.addEventListener('click',e=>{if(!suppress||e.detail===0)handle(e);suppress=false});
   dialog.addEventListener('cancel',e=>{e.preventDefault();back()});
   dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();back()}});
   dialog.addEventListener('click',e=>{if(e.target===dialog)close()});
   dialog.addEventListener('close',e=>{if(e.target===dialog)close()});
   if(typeof dialog.showModal==='function'){try{dialog.showModal()}catch{dialog.setAttribute('open','')}}
   else dialog.setAttribute('open','');
   paint('list')
 }
 function entry(){
    const b=doc.createElement('button');b.type='button';b.className='avs-cast-entry';b.dataset.avsThemeOpen='';b.setAttribute('aria-haspopup','dialog');
    b.setAttribute('aria-label','设置主题');
    b.innerHTML='<span class="avs-cast-icon">'+mark('paint')+'</span><span class="avs-cast-text"><strong>设置主题</strong><small data-current-work></small></span><span class="avs-cast-avatar"></span>'+mark('right','arrow');
    b.addEventListener('click',()=>open(b));return b
 }
 function sync(){
    const p=castBy(source.get());
    for(const b of doc.querySelectorAll('[data-avs-theme-open]')){
     const s=b.querySelector('[data-current-work]');const title=castWorks[p.game]+' · '+p.name;
     if(s&&s.textContent!==title)s.textContent=title;
     if(b.dataset.cast!==p.key)b.dataset.cast=p.key
    }
    if(visible()&&openView==='list'){group=p.game;returnScroll=view.querySelector('.scroller').scrollTop;paint('list');view.querySelector('.scroller').scrollTop=returnScroll}
 }
 return {open,close,entry,sync,visible,dismissOrphan(){if(visible()&&owner&&(!owner.isConnected||owner.matches('dialog:not([open]),[hidden]')))close()}}
}

