import {castProfiles,castTokens} from './cast.js';
export const academySets = {
  "default": [
    "阿洛娜",
    "晴空信笺"
  ],
  "night": [
    "普拉娜",
    "静夜回声"
  ],
  "gehenna": [
    "日奈",
    "紫翼巡夜"
  ],
  "day": [
    "未花",
    "星屑茶会"
  ],
  "millennium": [
    "优香",
    "蓝图演算"
  ],
  "rio": [
    "莉音",
    "红线构式"
  ],
  "zhuang": [
    "庄方宜",
    "武陵青岚"
  ],
  "chen": [
    "陈千语",
    "剑过晴川"
  ],
  "perlica": [
    "佩丽卡",
    "协议微光"
  ]
};
export const academyPalettes = {
  "default": "f0f9ff ffffff ffffff e9f5fd f9fdff 133b59 40627a cde3f2 006995 deefff 08699e ffffff 934674 61529a 855816 b52d49 117058 e0f7ee fff4d9 ffeef3 113b53 118bbe 0969a2 006b8d 0e9fd6",
  "night": "131523 1d2030 23283b 282b42 171b2b eff1ff bac1de 373d59 bac7ff 303653 c0ccff 131d36 ffaac0 c9befd f3cc8f ff9aaa 83e3ca 173c40 49343b 512938 101522 9baafd bac7ff bba8fa 9a9ee1",
  "gehenna": "1c192a 252039 31294c 312a45 1d192d faf5ff d0c3de 433a59 e5c8ff 433055 d6b6f9 25152f f6afc9 d8bcff f6cd84 ff9c9f 91e7d2 233f44 493246 552e42 1e1830 ad7bdd e1c5ff dbaaf2 ba94eb",
  "day": "fef7f6 fffdfc ffffff fcf0f1 fffaf7 493145 785769 f0dce2 934063 f9e3ea 994362 ffffff 934663 6f5083 88561f ac3148 196c5a e6f6f0 fff4dd ffebef 493146 c37690 984367 8c4d72 cd738a",
  "millennium": "f0f5ff ffffff ffffff ebf1fd f9fbff 1b3155 4a6182 d6e2f4 234fa5 dceaff 2459ad ffffff 984f76 534fa3 825315 af3151 176956 e5f8f2 fff5da ffeaec 172f56 376bdd 2d56b9 21589c 1b79cf",
  "rio": "17191f 202229 282b33 2a2d36 191b22 f4f1f2 c6c3cb 41434b ffb6b5 433038 fdb1b0 35151d ffa8b0 c6bbe7 efc282 ff949a 82deca 1a3c3b 493b2d 4d2732 15171e ea6d74 fdb7b2 ee9a9d ed6971",
  "zhuang": "f2f8f5 ffffff fefffe e9f2ee f8fcf9 183733 496761 d4e4dd 11675c dbeee8 11695f ffffff 98535b 585380 856326 b03b49 116958 dff6eb fff4dd fee9eb 153b36 248777 14675b 175f59 249781",
  "chen": "f1f7fc ffffff ffffff e6f2fb f7fcff 1a3447 47627a d6e4ec 155e85 d9ebfc 175780 ffffff a0435b 615380 875518 b12b4a 176955 e1f7ed fbf2dc fdecef 133653 1482ab 195a89 1d5276 128cb3",
  "perlica": "f3f5f6 ffffff fdffff ecf0f2 f8fafc 223341 4b606b d6dfe4 265573 dfedf6 274c68 ffffff 94475d 575a7a 835710 aa3040 116b52 e2f5eb fff6d8 ffe9e8 212f3f 4d778e 304f6b 273c55 5986a0"
};
const academyKeys = 'page surface raised soft input text muted line accent selected primary on-primary pink purple gold red success success-bg warning-bg error-bg bar edge key key2 detail'.split(' ');
export function avsPaletteCss(){
 return castProfiles.map(p=>{
   const a=academyPalettes[p.key].split(' ');
   const vars=academyKeys.map((key,i)=>'--avs-theme-'+key+':#'+a[i]+';').join('');
   const shadow='--avs-theme-shadow:0 12px 42px #0a183032;--avs-theme-backdrop:'+(p.dark?'#060e1eb0':'#162e4560')+';--avs-theme-scheme:'+(p.dark?'dark':'light')+';';
   const banner=p.banner?'url("'+p.banner+'")':'var(--cast-art)';
   const tokens=castTokens(p)+'--cast-banner:'+banner+';--cast-art:url("'+p.image+'");--cast-aspect:'+p.aspect+';--avs-c1:var(--cast-mark);--avs-c2:var(--cast-light);';
   return 'html[data-avs-theme="'+p.key+'"]{'+vars+shadow+tokens+'}';
 }).join('\n')
}
const scopeROOT=':is(#avs-v4-designate,.avs-art-viewer,.avs-floor-actions,#avs-illustration-studio,#avs-mascot-v4-root,#avs-v4-api-modal,#avs-v4-range-scan-modal,#avs-v4-floating-inspector,#avs-v4-choice-picker,#avs-reply-reading-view,#avs-v4-startup-hint,.studio-prompt-review,.studio-library-window,.avs-academy-confirm,.avs-academy-toast,.avs-inline-popup,.avs-inline-image-tools,dialog.avs-q-modal)';
const scopeCheckbox=scopeROOT+' input[type=checkbox]:not(.avs-api-switch input)';
const scopeHEAD=':is(#avs-illustration-studio>.studio-brand-header,#avs-mascot-v4-root .head)';
const scopeSUB=':is(.studio-prompt-review>header,.studio-library-window>header,#avs-v4-api-modal .avs-academy-heading,#avs-v4-range-scan-modal .avs-archive-scan-scroll>h3,#avs-v4-choice-picker h3,#avs-reply-reading-view>div:first-child,.avs-q-modal>header,.avs-academy-confirm>header,.avs-q-modal :is(.q-content,.t-wrap)>h3,#avs-v4-floating-inspector .avs4l-head)';
const scopeWINDOW=':is(#avs-v4-designate,#avs-mascot-v4-root .dialog,#avs-illustration-studio,.studio-library-window,.studio-prompt-review,.avs-academy-confirm,#avs-reply-reading-view,dialog.avs-q-modal,#avs-v4-api-modal>section,#avs-v4-choice-picker>section,#avs-v4-range-scan-modal>section)';
export const academyCss=`
/* Higher priority than the compatibility layer. Geometry is kept in the
   owning dialogs so this sheet cannot move the host or style its menus. */
@layer avsSchool9 {
/* Shared by the archive settings overlay and the main workshop only. */
:is(#avs-mascot-v4-root,#avs-v4-api-modal,#avs-illustration-studio){--avs-frame-bottom:calc(3px + env(safe-area-inset-bottom,0px))}
${scopeROOT} {
 --a-paper:var(--avs-theme-surface)!important;--a-soft:var(--avs-theme-soft)!important;--a-stroke:var(--avs-theme-line)!important;
 --a-text:var(--avs-theme-text)!important;--a-sub:var(--avs-theme-muted)!important;--a-main:var(--avs-theme-accent)!important;--a-input:var(--avs-theme-input)!important;
 --a-ice:var(--avs-theme-selected)!important;--a-sky:var(--avs-theme-page)!important;
 --bar:var(--avs-theme-bar);--school:var(--avs-theme-edge);--pop:var(--avs-theme-key);
 --a-cta:linear-gradient(106deg,var(--pop),var(--avs-theme-key2))!important;--a-deep:#142f49!important;
 --a-edge:var(--avs-theme-shadow)!important;--card-edge:1px solid var(--a-stroke);--school-radius:5px;
 color-scheme:var(--avs-theme-scheme)!important;
}
${scopeWINDOW} {
 background:var(--a-paper)!important;color:var(--a-text)!important;box-shadow:var(--a-edge)!important;
 border:1px solid color-mix(in srgb,var(--a-stroke) 80%,transparent)!important;border-radius:10px!important;
}
${scopeROOT}:is(dialog)::backdrop,#avs-mascot-v4-root .dialog::backdrop{
 background:var(--avs-theme-backdrop)!important;backdrop-filter:blur(6px) saturate(.82)!important;
}
html[data-avs-theme=default] ${scopeROOT}{--a-cta:linear-gradient(108deg,#137ac2,#087fae)!important;--a-deep:#fff!important}
html[data-avs-theme=millennium] ${scopeROOT}{--a-cta:linear-gradient(108deg,#3369cb,#157aaf)!important;--a-deep:#fff!important}
/* Portrait band. Keep the character between the label and close control.
   Sheet rows use an inset on both sides to prevent fractional bleed. */
${scopeHEAD}{
 isolation:isolate;position:relative!important;overflow:hidden!important;
 min-height:clamp(84px,25.8vw,124px)!important;height:auto!important;flex:none!important;
 padding:8px 8px 8px 15px!important;align-items:center!important;gap:5px!important;
 background:var(--a-paper)!important;border:0!important;box-shadow:none!important;
 border-bottom:1px solid var(--a-stroke)!important;border-radius:0!important;
}
${scopeHEAD}:before{
 content:""!important;inset:0 0 0 auto!important;position:absolute!important;display:block!important;
 z-index:-1!important;pointer-events:none!important;width:min(88%,420px)!important;height:auto!important;
 border:0!important;transform:none!important;clip-path:none!important;opacity:1!important;
 background:var(--cast-art) center/contain no-repeat!important;
 mask-image:linear-gradient(103deg,transparent 1%,#0002 16%,#0004 33%,#000d 48%,#000 54%);
}
${scopeHEAD}:after{
 content:""!important;display:block!important;position:absolute!important;bottom:0!important;left:15px!important;
 height:2px!important;width:37px!important;border:0!important;transform:none!important;
 background:var(--avs-c1)!important;box-shadow:41px 0 var(--avs-c2),54px 0 #fed479!important;pointer-events:none!important;
}
${scopeHEAD} .avs-sign{display:flex!important;align-items:center!important;gap:9px!important;flex:1 1 auto!important;min-width:0!important}
${scopeHEAD} .avs-emblem{
 position:relative!important;display:grid!important;place-items:center!important;flex:0 0 33px!important;width:33px!important;
 height:37px!important;transform:skew(-9deg)!important;border-radius:6px!important;
 background:linear-gradient(155deg,var(--avs-c2),var(--avs-c1) 72%)!important;
 color:var(--a-paper)!important;box-shadow:2px 2px color-mix(in srgb,var(--avs-c1) 30%,transparent)!important;border:none!important;
}
${scopeHEAD} .avs-emblem svg{display:block!important;width:22px!important;height:22px!important;stroke:currentColor!important;stroke-width:1.5!important}
${scopeHEAD} .avs-emblem:after,${scopeHEAD} .avs-emblem:before,${scopeHEAD} .avs-release b{display:none!important}
${scopeHEAD} .avs-byline{display:grid!important;gap:4px!important;place-items:start!important}
${scopeHEAD} .avs-name{
 font:700 clamp(16px,4.3vw,19px)/1.25 "AVS UI Sans",system-ui,sans-serif!important;white-space:nowrap!important;letter-spacing:.025em!important;
 color:var(--a-text)!important;text-shadow:0 0 6px var(--a-paper),0 0 2px var(--a-paper)!important;transform:none!important;
}
${scopeHEAD} .avs-release{
 font:500 9px/1.2 "AVS UI Sans",system-ui,sans-serif!important;letter-spacing:.09em!important;
 color:var(--a-text)!important;text-shadow:0 0 3px var(--a-paper)!important;
}
${scopeHEAD} > button:not([data-field=pageMenu]){
 box-sizing:border-box!important;width:44px!important;min-width:44px!important;height:44px!important;min-height:44px!important;
 flex:0 0 44px!important;color:var(--a-text)!important;display:grid;place-items:center;
 background:radial-gradient(circle at center,color-mix(in srgb,var(--a-paper) 93%,transparent) 0 55%, transparent 58%)!important;
 border:0!important;border-radius:50%!important;box-shadow:none!important;outline-offset:-3px!important;padding:0!important;
}
${scopeHEAD}>button:last-child{align-self:flex-start!important}
${scopeHEAD} > button svg{width:21px!important;height:21px!important;color:inherit!important;stroke-width:1.85!important}
#avs-mascot-v4-root .head:has(>button:first-child:not([hidden])){padding-left:4px!important}
#avs-mascot-v4-root .head:has(>button:first-child:not([hidden])) .avs-emblem{display:none!important}
@media(max-width:370px){
 ${scopeHEAD}{padding-inline:11px 4px!important}
 ${scopeHEAD} .avs-emblem{flex-basis:29px!important;width:29px!important;height:34px!important}
 ${scopeHEAD} .avs-sign{gap:7px!important}
 ${scopeHEAD} .avs-name{font-size:15.5px!important}
}
@media(max-width:335px){${scopeHEAD} .avs-emblem{display:none!important}${scopeHEAD} .avs-name{font-size:14px!important}}
@media(max-height:600px){
 ${scopeHEAD}{min-height:52px!important;padding-block:4px!important}
 ${scopeHEAD}:before,${scopeHEAD} .avs-emblem,${scopeHEAD} .avs-release{display:none!important}
}
@media(max-height:535px){
 ${scopeHEAD}{min-height:52px!important;padding-block:4px!important}
 ${scopeHEAD} .avs-emblem,${scopeHEAD} .avs-release{display:none!important}
}
#avs-illustration-studio[data-compact]>.studio-brand-header{min-height:52px!important;padding:4px 10px!important;gap:6px!important;background:var(--a-paper)!important}
#avs-illustration-studio[data-compact] .studio-brand-header:before{display:none!important}
#avs-illustration-studio[data-compact] [data-field=pageMenu]{font-size:13px!important;min-width:66px!important;flex:0 0 auto!important;width:auto!important;background:var(--a-soft)!important}
/* Content */
${scopeROOT} :is(button,summary,input,textarea,select,.studio-file,[role=button],a[href]){touch-action:manipulation}
${scopeROOT} :is(button,summary,select,textarea,input,.studio-file,a[href]):focus-visible{outline:2px solid var(--school)!important;outline-offset:-3px!important}
${scopeROOT} :is(button,summary,select,.studio-file,a.studio-button){min-height:44px!important;box-sizing:border-box!important}
${scopeROOT} :is(button,.studio-file,summary):not(:disabled):not([aria-disabled=true]){cursor:pointer}
${scopeROOT} :is(button,.studio-file):not([data-tab],.studio-image-button,.avs-inline-tool,.dossier-entry,.studio-reference-entry,.avs-raw-link,.studio-profile-card) {
 border-radius:var(--school-radius)!important;letter-spacing:.008em!important;line-height:1.42!important;overflow-wrap:anywhere;white-space:normal!important;
}
${scopeROOT} :is(input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=color],[type=hidden]),textarea,select){
 color:var(--a-text)!important;background-color:var(--a-input)!important;border:1px solid var(--a-stroke)!important;
 border-radius:5px!important;min-height:44px!important;box-shadow:inset 0 1px 2px #12356009!important;
}
${scopeROOT} :is(input:not([type=checkbox],[type=radio]),textarea)::placeholder{color:var(--a-sub)!important;opacity:1!important}
${scopeROOT} :is(input,select,textarea):focus{border-color:var(--school)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--school) 18%,transparent)!important}
${scopeROOT} :is(input[type=radio],progress){accent-color:var(--school)!important}
/* ST derives its tick from the host text preference. Pair the AVS fill and
   glyph in this layer, keeping real inputs, labels and native change events. */
${scopeCheckbox}{
 -webkit-appearance:none!important;appearance:none!important;box-sizing:border-box!important;
 position:relative!important;opacity:1!important;width:18px;height:18px;min-width:18px;min-height:18px;
 padding:0!important;margin:0!important;vertical-align:middle;flex-shrink:0!important;
 outline:none!important;box-shadow:none!important;filter:none!important;transform:none!important;
 border:1.5px solid var(--a-sub)!important;border-radius:5px!important;
 background:var(--a-input)!important;color:var(--a-sub)!important;cursor:pointer;
}
${scopeCheckbox}:is(:checked,:indeterminate){
 border-color:var(--a-main)!important;background:var(--a-main)!important;color:var(--a-paper)!important;
}
${scopeCheckbox}::before,
${scopeCheckbox}::after{content:none!important}
${scopeCheckbox}:is(:checked,:indeterminate)::before{
 content:""!important;display:block!important;position:absolute!important;pointer-events:none!important;
 left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;
 width:13px!important;height:11px!important;opacity:1!important;box-shadow:none!important;
 background:currentColor!important;transition:none!important;
 clip-path:polygon(0 51%,13% 36%,40% 64%,87% 3%,100% 16%,41% 96%)!important;
}
${scopeCheckbox}:indeterminate::before{
 clip-path:none!important;width:11px!important;height:2.5px!important;border-radius:2px;
}
${scopeCheckbox}:disabled{
 cursor:not-allowed!important;border-style:dashed!important;background:var(--a-soft)!important;border-color:var(--a-sub)!important;color:var(--a-sub)!important;
}
${scopeCheckbox}:focus-visible{
 outline:2px solid var(--a-main)!important;outline-offset:3px!important;
}
@media (forced-colors:active){
 ${scopeCheckbox}{
  forced-color-adjust:none!important;--a-input:Canvas;--a-sub:CanvasText;--a-soft:Canvas;--a-main:Highlight;--a-paper:HighlightText;
 }
}
${scopeROOT} :is(label:has(>input[type=checkbox]),label:has(>input[type=radio])):not([hidden]){min-height:44px!important;align-items:center}
${scopeROOT} details:not([hidden])>summary{color:var(--a-text)!important;font-weight:650!important;padding-block:10px!important;border-radius:5px!important}
${scopeROOT} details[open]:not([hidden])>summary{color:var(--a-main)!important;background-color:var(--a-soft)!important}
${scopeROOT} details>summary::marker{color:var(--school)!important}
${scopeROOT} :is(button:disabled,[aria-disabled=true]){opacity:1!important;cursor:default!important}
${scopeROOT} :is(.studio-primary,.avs-character-poster,.avs-y-deepen,.avs-q-generate,[data-avs-emphasis=primary],[data-start],[data-review-confirm],.q-actions>button:last-child,.t-actions>button:last-child):not(:disabled):not([aria-disabled=true]){
 background:var(--a-cta)!important;color:var(--a-deep)!important;
 font-weight:700!important;border:1px solid transparent!important;
 box-shadow:none!important;text-shadow:none!important;
}
${scopeROOT} :is(.studio-primary,[data-avs-emphasis=primary],.avs-character-poster,[data-review-confirm]):not(:disabled) :is(svg,span,strong){color:inherit!important}
${scopeROOT} :is(.studio-primary,[data-avs-emphasis=primary],[data-review-confirm]):disabled{color:var(--a-sub)!important;background:var(--a-soft)!important;box-shadow:none!important}
${scopeROOT} :is(.danger,[data-avs-emphasis=danger],.avs-q-delete):not(:disabled){color:var(--avs-theme-red)!important;background:var(--avs-theme-error-bg)!important;border-color:color-mix(in srgb,var(--avs-theme-red) 35%,var(--a-paper))!important;box-shadow:none!important}
${scopeROOT} :is(.studio-actions,.avs-academy-actions,.avs-archive-scan-actions,.q-actions,.t-actions):not([hidden]){gap:8px!important}
${scopeROOT} :is(.studio-actions,.avs-archive-scan-actions,.avs-academy-actions)>button:not(.studio-grow,[hidden],.studio-image-button,.avs-shelf){min-width:0!important;padding:8px 10px!important}
${scopeROOT} :is(.studio-footer,.studio-action-dock, .studio-review-actions){gap:9px!important}
${scopeROOT} :is(.studio-footer,.studio-prompt-review>footer,.studio-library-window>footer,.avs-academy-actions){
 background:var(--a-paper)!important;box-shadow:none!important;border-color:var(--a-stroke)!important;
}
${scopeROOT} .studio-action-dock button{min-height:47px!important;font-size:14px!important;line-height:1.45!important}
${scopeROOT} .studio-action-dock .studio-primary:not(:disabled):before {background-color:currentColor!important;color:currentColor!important}
${scopeROOT} button:not(.pet,.studio-image-button,[data-field=pageMenu]){text-shadow:none!important}
${scopeROOT} :is(button,summary):not(.pet){-webkit-tap-highlight-color:transparent}
${scopeROOT} :is(button,summary)[data-avs-pressed]:not(.pet){transform:none!important;box-shadow:none!important}
#avs-mascot-v4-root .body,#avs-illustration-studio>.studio-scroll{background:var(--a-paper)!important}
/* One transparent hit area per command. Only the symbol has a coloured tile. */
#avs-mascot-v4-root .body .eight{
 display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:7px 2px!important;
 border:0!important;background:none!important;box-shadow:none!important;padding:0!important;margin:0 0 13px!important;
}
#avs-mascot-v4-root .body .eight>button{
 position:relative!important;min-height:68px!important;min-width:0!important;
 display:flex!important;align-items:center!important;justify-content:center!important;flex-direction:column!important;
 padding:4px 1px!important;gap:6px!important;background:none!important;color:var(--a-text)!important;
 font-size:13px!important;font-weight:500!important;line-height:1.25!important;letter-spacing:.025em!important;
 border:none!important;box-shadow:none!important;
}
#avs-mascot-v4-root .eight>button:before,#avs-mascot-v4-root .eight>button:after{display:none!important}
#avs-mascot-v4-root .body .eight>button svg,#avs-mascot-v4-root .body details summary.category-icon svg{
 width:41px!important;height:41px!important;flex:none!important;
 color:var(--tile-ink,var(--a-main))!important;stroke:currentColor!important;stroke-width:1.55!important;
 stroke-linecap:round!important;stroke-linejoin:round!important;fill:none!important;
 margin:0!important;padding:8.5px!important;box-sizing:border-box!important;
 background:var(--tile-bg,var(--a-ice))!important;border-radius:12px!important;
}
#avs-mascot-v4-root .eight [data-avs-action=录入],#avs-mascot-v4-root .category-icon[data-type=overview]{--tile-bg:var(--avs-c1);--tile-ink:var(--a-paper)}
#avs-mascot-v4-root .eight [data-avs-action=扫楼],#avs-mascot-v4-root .category-icon[data-type=clothing]{--tile-bg:color-mix(in srgb,var(--avs-c2) 20%,var(--a-paper));--tile-ink:var(--a-main)}
#avs-mascot-v4-root .eight [data-avs-action=待录],#avs-mascot-v4-root .category-icon[data-type=accessories]{--tile-bg:var(--avs-theme-warning-bg);--tile-ink:var(--avs-theme-gold)}
#avs-mascot-v4-root .eight [data-avs-action=历史],#avs-mascot-v4-root .category-icon[data-type=body]{--tile-bg:color-mix(in srgb,var(--avs-theme-purple) 13%,var(--a-paper));--tile-ink:var(--avs-theme-purple)}
#avs-mascot-v4-root .eight [data-avs-action=管理],#avs-mascot-v4-root .category-icon[data-type=beauty]{--tile-bg:var(--avs-theme-success-bg);--tile-ink:var(--avs-theme-success)}
#avs-mascot-v4-root .eight [data-avs-action=停止]{--tile-bg:var(--avs-theme-error-bg);--tile-ink:var(--avs-theme-red)}
#avs-mascot-v4-root .eight [data-avs-action=文生图],#avs-mascot-v4-root .category-icon[data-type=scene]{--tile-bg:linear-gradient(145deg,var(--avs-c2),var(--avs-c1));--tile-ink:var(--a-paper)}
#avs-mascot-v4-root .body .eight>button[data-avs-action=文生图]{font-weight:700!important;color:var(--a-main)!important}
#avs-mascot-v4-root .body .eight>button:is(:active,[data-avs-pressed]) svg{filter:brightness(.9)}
#avs-mascot-v4-root .dossier-status,#avs-mascot-v4-root .body .info.dossier-note{
 border:0!important;border-radius:5px!important;color:var(--a-sub)!important;background:var(--a-soft)!important;
 min-height:37px;box-sizing:border-box;padding:8px 12px!important;box-shadow:none!important;font-size:12px!important;
}
#avs-mascot-v4-root .body .dossier-note{display:flex;align-items:center;gap:9px;line-height:1.65!important}
#avs-mascot-v4-root .dossier-note:before{content:""!important;position:static!important;display:block!important;flex:0 0 6px;width:6px!important;height:6px!important;background:var(--avs-theme-gold)!important;border-radius:50%}
#avs-mascot-v4-root .dossier-status.ready:before{background:var(--avs-theme-success)!important;box-shadow:none!important}
#avs-mascot-v4-root .dossier-status strong{font-size:12px!important;font-weight:600!important;color:var(--a-text)!important}
#avs-mascot-v4-root .dossier-status span+span{border-color:var(--a-stroke)}
#avs-mascot-v4-root .dossier-entry{border-bottom:var(--card-edge)!important}
#avs-mascot-v4-root .dossier-glyph{border-radius:50%!important;transform:none!important;border:0!important;font-weight:500}
#avs-mascot-v4-root .dossier-state{padding:0!important;border:0!important;background:none!important;color:var(--a-sub)!important;font-size:12px!important}
#avs-mascot-v4-root .dossier-state.active{color:var(--a-main)!important}
#avs-mascot-v4-root .body h4,#avs-illustration-studio .studio-page-head h3{font-size:16px!important;font-weight:700!important;letter-spacing:.015em!important;text-align:start!important}
#avs-mascot-v4-root .body h4{padding-inline-start:13px!important}
#avs-mascot-v4-root .body h4:before,#avs-illustration-studio .studio-page-head h3:before{
 content:""!important;display:inline-block!important;vertical-align:middle;transform:skew(-15deg);
 margin-inline:2px 6px!important;width:4px!important;height:15px!important;border-radius:0!important;
 background:var(--school)!important;box-shadow:none!important;
}
#avs-mascot-v4-root .body :is(summary.category-icon,.v402-history-hub>button){min-height:48px!important}
#avs-mascot-v4-root .body summary.category-icon svg{color:var(--a-main)!important}
#avs-mascot-v4-root .body :is(.v58-fact,.v58-asset,.v58-item,.info){border-radius:5px!important;border-color:var(--a-stroke)!important;color:var(--a-text)!important}
#avs-mascot-v4-root .body .category-icon{padding-inline:8px!important}
#avs-mascot-v4-root .body .muted{font-size:12.5px!important}
/* Primary navigation and subpages. */
#avs-illustration-studio{--ink-accent:var(--a-main)!important;--ink-haze:var(--a-ice)!important}
#avs-illustration-studio .studio-nav:not([hidden]){
 background:var(--bar)!important;padding:0 8px!important;gap:0!important;overflow:hidden!important;border:0!important;
}
#avs-illustration-studio .studio-nav button{
 color:#dae9f6!important;height:44px!important;font-size:13.5px!important;position:relative;isolation:isolate;z-index:0;gap:5px!important;
}
#avs-illustration-studio .studio-nav button[aria-pressed=true]{font-weight:700!important;color:#fff!important}
#avs-illustration-studio .studio-nav button[aria-pressed=true]:after{
 content:""!important;position:absolute!important;z-index:-1!important;pointer-events:none!important;inset:auto 12% 0!important;
 height:3px!important;width:auto!important;transform:skew(-24deg)!important;border-radius:0!important;background:var(--avs-theme-detail)!important;box-shadow:none!important;
}
#avs-illustration-studio .studio-nav button svg{width:17px!important;height:17px!important;stroke-width:1.75!important}
#avs-illustration-studio .studio-nav button[aria-pressed=true] svg{color:var(--pop)!important}
#avs-illustration-studio .studio-nav button:focus-visible{outline-color:var(--pop)!important}
#avs-illustration-studio .studio-subnav:not([hidden]){
 margin:0!important;padding:0 9px!important;border-radius:0!important;gap:2px!important;
 border-bottom:var(--card-edge)!important;background:var(--a-paper)!important;
 grid-template-columns:1fr 1fr 1fr 1.2fr 1fr!important;
}
#avs-illustration-studio .studio-subnav button{
 color:var(--a-sub)!important;font-size:13.5px!important;border-radius:0!important;font-weight:500!important;
 position:relative!important;height:44px!important;box-shadow:none!important;background:none!important;
}
#avs-illustration-studio .studio-subnav button[aria-pressed=true]{color:var(--a-main)!important;font-weight:700!important}
#avs-illustration-studio .studio-subnav button[aria-pressed=true]:after{
 content:"";position:absolute;bottom:0;height:2px;left:22%;right:22%;background:var(--school);
}
#avs-illustration-studio .studio-subnav button[data-tab=prompts]:before{
 content:"";position:absolute;inset:14px auto 14px 0;width:1px;background:var(--a-stroke)
}
#avs-illustration-studio .studio-subnav button svg{display:none!important}
#avs-illustration-studio .avs-shortcuts{
 display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0!important;
 border:none!important;border-radius:5px!important;background:var(--a-soft)!important;
}
#avs-illustration-studio .avs-shortcuts>button{
 border-radius:0!important;box-shadow:none!important;border:0!important;background:none!important;
 padding:7px 12px!important;min-height:52px!important;position:relative!important;
}
#avs-illustration-studio .avs-shortcuts>button+button:before{content:"";position:absolute;inset:10px auto 10px 0;border-left:var(--card-edge)}
#avs-illustration-studio .avs-shortcut-label{color:var(--a-sub)!important;font-weight:400!important}
#avs-illustration-studio .avs-shortcut-label svg{display:none!important}
#avs-illustration-studio .avs-shortcut-label:after{width:5px!important;height:5px!important}
#avs-illustration-studio .avs-shortcut-value{font-size:13.5px!important;font-weight:600!important}
#avs-illustration-studio .studio-page-head h3:before{background:var(--ink-accent)!important}
#avs-illustration-studio .studio-page-head:not(.avs-section-title) h3:before{margin-inline-end:10px!important}
#avs-illustration-studio .studio-page-head:not(.avs-section-title) h3{display:flex;align-items:center}
#avs-illustration-studio .studio-stack>.studio-group-heading:not(summary){line-height:1.48!important;font-size:14px!important;color:var(--a-main)!important}
#avs-illustration-studio .studio-group:not(.avs-create-form){border-color:var(--a-stroke)!important}
#avs-illustration-studio :is(label,summary,.studio-check){font-size:13px!important}
#avs-illustration-studio :is(.studio-layout-strip,.avs-portrait-choices,.studio-setup-shortcuts,.studio-generation-nav)>button{background:var(--a-paper)!important}
#avs-illustration-studio .studio-setup-shortcuts{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important}
#avs-illustration-studio .studio-setup-shortcuts>button{display:flex!important;align-items:center!important;justify-content:center!important;padding:6px 1px!important;font-size:12px!important;line-height:1.45!important;font-weight:700!important;color:var(--a-main)!important;background-color:var(--a-soft)!important;min-width:0!important}
#avs-illustration-studio .studio-generation-nav button[aria-pressed=true]{background:var(--bar)!important;color:#fff!important;border-color:transparent!important;box-shadow:none!important}
#avs-illustration-studio :is([data-layout-choice],[data-portrait-composition]){position:relative;border-radius:5px!important;background:var(--a-paper)!important}
#avs-illustration-studio :is([data-layout-choice],[data-portrait-composition])[aria-pressed=true]{
 background:var(--a-ice)!important;color:var(--a-main)!important;border:1px solid var(--school)!important;box-shadow:none!important;
}
#avs-illustration-studio :is([data-layout-choice],[data-portrait-composition])[aria-pressed=true]:after{
 content:""!important;position:absolute;right:0;bottom:0;
 width:10px;height:10px;clip-path:polygon(100% 0,100% 100%,0 100%);background:var(--school);pointer-events:none
}
#avs-illustration-studio .studio-actions>.avs-shelf{
 position:relative;min-height:75px!important;overflow:hidden!important;background:var(--a-soft)!important;
 border:0!important;box-shadow:none!important;font-size:14px!important;font-weight:600!important;
}
#avs-illustration-studio .studio-actions>.avs-shelf span{transform:none!important;color:var(--a-main)!important;background:none!important;width:26px!important}
#avs-illustration-studio .studio-actions>.avs-shelf svg {color:inherit!important}
@media(max-width:365px){
 #avs-illustration-studio .studio-nav button{font-size:13px!important;gap:3px!important}
 #avs-illustration-studio .studio-subnav button{font-size:12px!important;gap:2px!important}
 #avs-illustration-studio .studio-setup-shortcuts>button{font-size:11.7px!important}
}
@media(max-width:342px){
 #avs-illustration-studio .studio-nav button svg{width:16px!important;height:16px!important}
 #avs-illustration-studio .studio-subnav button svg{display:none!important}
 #avs-illustration-studio .studio-subnav:not([hidden]){padding-inline:6px!important}
}
/* Detached secondary windows. */
${scopeSUB} {
 background:linear-gradient(114deg,var(--a-paper) 45%,var(--a-soft) 100%)!important;
 border-bottom:var(--card-edge)!important;box-shadow:none!important;color:var(--a-text)!important;
}
${scopeSUB} :is(h2,h3,.studio-review-title){font-size:16px!important;line-height:1.4!important;letter-spacing:.014em!important;text-align:start!important;font-weight:750!important}
${scopeSUB} :is(button,[role=button]){flex-shrink:0!important;min-width:44px!important;background-color:var(--a-paper)!important;border-radius:5px!important;color:var(--a-text)!important}
${scopeSUB} :is(.avs-api-close,[aria-label^=关闭],[data-review-back]){width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;line-height:1!important}
:is(.studio-library-window,.studio-prompt-review,.avs-academy-confirm) :is(footer,.studio-actions,.avs-academy-actions){gap:9px!important}
:is(.studio-library-window,.studio-prompt-review,.avs-academy-confirm) :is(footer,.avs-academy-actions)>button:not([hidden]){
 min-height:46px!important;line-height:1.45!important;overflow-wrap:anywhere!important;
}
#avs-v4-api-modal .avs-archive-reading-entry{border:0!important;background:var(--a-soft)!important}
#avs-v4-api-modal .avs-archive-reading-entry :is(small,span,strong){color:inherit!important}
#avs-v4-range-scan-modal :is([data-progress],[role=status]){color:var(--a-text)!important;background:var(--a-soft)!important}
:is(#avs-v4-api-modal,#avs-v4-choice-picker,#avs-v4-range-scan-modal,#avs-reply-reading-view) button:not([data-avs-emphasis=primary],[data-start],[data-avs-theme-choice],.avs-archive-reading-entry,:disabled){
 border-color:var(--a-stroke)!important;background-color:var(--a-input)!important;color:var(--a-text)!important;
}
.avs-academy-toast{border-radius:10px!important;border-left:4px solid var(--school)!important;background:var(--a-paper)!important;box-shadow:var(--a-edge)!important}
.avs-academy-toast[data-level=success]{border-left-color:var(--avs-theme-success)!important}
.avs-academy-toast[data-level=error]{border-left-color:var(--avs-theme-red)!important}
.avs-inline-popup{background:var(--a-paper)!important;border-radius:6px!important;box-shadow:var(--a-edge)!important}
.avs-inline-popup button{color:var(--a-text)!important;min-height:44px!important}
.avs-inline-image-tools .avs-inline-swap{background:var(--a-ice)!important;color:var(--a-main)!important;border-radius:7px!important}
${scopeROOT} .avs-theme-settings {
 display:block!important;border:0!important;border-bottom:1px solid var(--a-stroke)!important;border-radius:0!important;
 background:none!important;padding:3px 0 10px!important;margin:0 0 8px!important;width:100%!important;min-width:0!important;box-sizing:border-box!important;
}
${scopeROOT} .avs-theme-settings legend{font-size:15px!important;font-weight:750!important;margin:0 0 5px!important;color:var(--a-text)!important;line-height:1.5!important}
/* Use a fixed gutter outside the scrolling text. Padding let a fourth line show through. */
#avs-illustration-studio [data-field=excerpt]{
 padding-block:0!important;border-block:8px solid var(--a-soft)!important;
 max-height:calc(5.1em + 16px)!important;max-height:calc(3lh + 16px)!important;
 overflow-y:auto!important;overscroll-behavior:auto;scrollbar-width:thin;border-radius:6px!important;
}
${scopeROOT} .avs-theme-settings .avs-theme-line{display:flex!important;align-items:center!important;gap:5px!important;margin-top:6px!important;justify-content:space-between}
${scopeROOT} .avs-theme-settings .avs-theme-line [data-avs-theme-status]{font-size:12px!important;line-height:1.45!important;margin:0!important;color:var(--a-sub)!important}
${scopeROOT} .avs-theme-settings label[data-school-control]{display:flex!important;align-items:center!important;gap:6px!important;flex-shrink:0!important;width:auto!important;margin:0!important;min-height:44px!important;padding:0 3px!important;cursor:pointer;font-size:12px!important;color:var(--a-text)!important}
/* Surfaces attached to a single reply, plus the archive's detached editors. */
#chat .mes_block>.avs-floor-actions>button{
 color:var(--a-main)!important;border:1px solid var(--a-stroke)!important;background:var(--a-soft)!important;box-shadow:none!important
}
#chat .mes_block>.avs-floor-actions>button[data-avs-floor=comic]{color:var(--avs-theme-purple)!important}
#chat .mes_block>.avs-floor-actions>button[data-avs-floor=restyle]{color:var(--avs-theme-pink)!important}
.avs-inline-image-tools .avs-inline-menu-button{background:var(--a-paper)!important;color:var(--a-main)!important;border:var(--card-edge)!important}
.avs-inline-popup p{font-size:12px!important;color:var(--a-sub)!important}
.avs-inline-popup button:is(:focus-visible,:hover){background:var(--a-ice)!important}
dialog.avs-art-viewer{
 max-height:calc(var(--avs-visible-height,100dvh)*.85)!important;top:calc(var(--avs-visible-top,0px) + max(14px,var(--avs-visible-height,100dvh)*.025))!important;
 color:var(--a-text)!important;border:var(--card-edge)!important;box-shadow:var(--a-edge)!important;background:var(--a-paper)!important;border-radius:12px!important;
}
dialog.avs-art-viewer>header{gap:8px!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))}
dialog.avs-art-viewer>header button{width:100%;background:var(--a-soft)!important;color:var(--a-main)!important;border:var(--card-edge)!important;font-weight:700}
dialog.avs-art-viewer>div{background:#121925;border-radius:6px}
.avs-q-modal :is(.t-wrap,.q-content) h3{padding:10px 12px!important;font-size:16px!important;font-weight:700!important;line-height:1.5!important;border-radius:6px}
.avs-q-modal :is(.t-wrap,.q-content){max-height:calc(min(900px, var(--avs-visible-height,100dvh)*.85) - 4px)!important;box-sizing:border-box!important;overflow:auto!important;background:var(--a-paper)!important}
.avs-q-modal :is(.q-actions,.t-actions){background:var(--a-paper)!important;gap:8px!important}
#avs-v4-api-modal .avs-archive-reading-entry svg{color:var(--a-main)!important}
#avs-v4-api-modal .avs-archive-reading-entry small{color:var(--a-sub)!important}
#avs-v4-api-modal .avs-api-close{border-radius:6px!important}
#avs-v4-api-modal .avs-api-status{color:var(--a-sub)!important}
#avs-v4-api-modal .avs-api-status[data-level=error]{color:var(--avs-theme-red)!important}
#avs-v4-floating-inspector .avs4l-card{border-radius:6px!important}
#avs-illustration-studio .studio-setup-actions{padding:5px 0!important;background:var(--a-paper)!important;border:0!important}
#avs-illustration-studio .studio-setup-shortcuts{padding:0!important;background:var(--a-paper)!important;border:0!important}
#avs-illustration-studio [data-page=settings] .studio-page-head .studio-note{display:none!important}
#avs-illustration-studio [data-page=settings] [tabindex="-1"]:focus-visible{outline:2px solid var(--school)!important;outline-offset:1px!important}
#avs-illustration-studio .studio-action-dock button:not([disabled]):not(.studio-primary){background:var(--a-input)!important;color:var(--a-main)!important}
.avs-academy-confirm>header,.avs-t-update-modal>header{border-radius:5px!important}
.avs-academy-confirm>header{padding-inline:16px!important}
.avs-academy-confirm>footer button{flex:1 1 0!important;min-width:0!important}
${scopeROOT} .avs-theme-line label[data-school-control] input[type=checkbox]{min-width:18px!important;min-height:18px!important;width:18px!important;height:18px!important;flex:0 0 18px!important}
${scopeROOT} .avs-theme-line label[data-school-control]{gap:8px!important;opacity:1!important}
/* Each details summary gets a matching pair of surface and ink, even when closed. */
${scopeROOT} details:not([open]):not([hidden])>summary{background:var(--a-paper)!important;color:var(--a-text)!important}
#avs-v4-api-modal details:not([open]):not([hidden])>summary{background:var(--a-soft)!important}
#avs-v4-api-modal details:not([hidden])>summary{border-radius:5px!important;padding:10px 12px!important;line-height:1.6!important}
#avs-v4-api-modal details:not([hidden])>summary>*{color:inherit!important}
#avs-v4-api-modal details:not([hidden]){margin-bottom:6px!important}
${scopeROOT} :is(.avs-character-poster,.avs-y-deepen,.avs-t-update,.avs-archive-repair):disabled{
 color:var(--a-sub)!important;background:var(--a-soft)!important;opacity:1!important;border:1px dashed var(--a-stroke)!important;box-shadow:none!important;
}
#avs-mascot-v4-root .body .dossier-brief,#avs-mascot-v4-root .body .dossier-status{display:flex!important;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 11px!important;border-radius:6px!important;background:var(--a-soft)!important;font-size:12px!important;color:var(--a-text)!important}
#avs-mascot-v4-root .dossier-brief.locked{background:var(--avs-theme-warning-bg)!important;color:var(--avs-theme-gold)!important}
#avs-mascot-v4-root .dossier-brief>:last-child:not(:first-child){margin-inline-start:auto!important}
#avs-mascot-v4-root .dossier-brief button{min-width:0!important;font-size:12px!important;padding:6px!important;color:var(--a-main)!important}
#avs-mascot-v4-root .body .dossier-journal>summary{font-size:13px!important;font-weight:500!important;color:var(--a-sub)!important}
#avs-mascot-v4-root .dossier-journal-text{display:grid;gap:6px;line-height:1.7;padding:8px 12px 12px;background:var(--a-soft);color:var(--a-text);font-size:13px;overflow-wrap:anywhere}
#avs-mascot-v4-root .dossier-journal-text>details summary{font-size:13px!important;padding:10px 25px 10px 10px!important}
#avs-mascot-v4-root .body details:not([hidden])>summary.category-icon{
 display:flex!important;gap:11px!important;align-items:center!important;padding:7px 26px 7px 6px!important;
 font-size:14px!important;font-weight:600!important;line-height:1.4!important;min-height:53px!important;
}
#avs-mascot-v4-root .body details:not([hidden])>summary.category-icon svg{width:35px!important;height:35px!important;padding:6.5px!important;border-radius:10px!important}
#avs-mascot-v4-root .category-icon .field-count{margin-left:auto!important;font-weight:400!important;font-size:12px!important;color:var(--a-sub)!important}
#avs-mascot-v4-root .body .dossier-person{display:flex;align-items:center;gap:7px;min-height:64px;border-bottom:var(--card-edge);padding-inline:3px}
#avs-mascot-v4-root .body .dossier-person button.dossier-entry{width:auto!important;min-width:0!important;flex:1 1 auto!important;display:flex!important;gap:6px!important;align-items:center!important;padding:10px 0!important;border:none!important;background:none!important}
#avs-mascot-v4-root .body .dossier-person .dossier-title{font-size:14px!important;font-weight:600!important;overflow-wrap:anywhere!important}
#avs-mascot-v4-root .body .dossier-person .dossier-state{margin-left:auto;white-space:nowrap!important}
#avs-mascot-v4-root .body .dossier-person button.avs-person-face,#avs-mascot-v4-root .face-preview{
 border-radius:50%!important;border:1px solid var(--a-stroke)!important;box-shadow:none!important;background:var(--a-ice)!important;
 color:var(--a-main)!important;padding:0!important;overflow:hidden!important;display:grid!important;place-items:center!important;
 flex:none!important;width:46px!important;height:46px!important;line-height:1!important;font-weight:600!important;font-size:17px!important;
}
#avs-mascot-v4-root .body .dossier-person button.avs-person-face img,#avs-mascot-v4-root .face-preview img{width:100%!important;height:100%!important;object-fit:cover!important;display:block!important;max-height:none!important;border:0!important}
#avs-mascot-v4-root .face-preview{width:112px!important;height:112px!important;font-size:34px!important}
#avs-mascot-v4-root .avs-portrait-picker[open]{
 display:flex!important;flex-direction:column;position:fixed!important;top:clamp(14px,2.5dvh,24px)!important;left:0!important;right:0!important;bottom:auto!important;
 background:var(--a-paper)!important;color:var(--a-text)!important;border:var(--card-edge)!important;border-radius:11px!important;overflow:hidden!important;
 margin:0 auto!important;width:min(380px,calc(100vw - 32px))!important;max-width:none!important;max-height:85dvh!important;padding:0!important;pointer-events:auto;box-shadow:var(--a-edge)!important;
}
#avs-mascot-v4-root .avs-portrait-picker::backdrop{background:var(--avs-theme-backdrop);backdrop-filter:blur(5px)}
#avs-mascot-v4-root .avs-portrait-picker .portrait-bar{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:7px 8px 7px 17px;border-bottom:var(--card-edge);background:var(--a-soft)}
#avs-mascot-v4-root .portrait-bar h3{font-size:16px!important;margin:0!important;color:var(--a-text)!important}
#avs-mascot-v4-root .avs-portrait-picker .portrait-close{width:44px!important;height:44px!important;font-size:22px!important;background:none!important;border:none!important}
#avs-mascot-v4-root .portrait-content{display:flex;flex-direction:column;align-items:center;gap:9px;padding:18px 16px;overflow:auto;overscroll-behavior:contain;min-height:0}
#avs-mascot-v4-root .portrait-content strong{overflow-wrap:anywhere}
#avs-mascot-v4-root .avs-portrait-picker :is(.portrait-controls,.portrait-actions){display:flex;align-items:center;gap:9px;width:100%}
#avs-mascot-v4-root .avs-portrait-picker :is(.portrait-controls,.portrait-actions) button{flex:1;min-width:0;margin:0!important;font-size:14px!important}
#avs-mascot-v4-root .avs-portrait-picker .portrait-actions{padding:10px 14px;border-top:var(--card-edge)}
#avs-mascot-v4-root .avs-portrait-picker button.portrait-save:enabled{background:var(--a-cta)!important;color:var(--a-deep)!important;font-weight:700!important}
#avs-mascot-v4-root .avs-portrait-picker :is(small,p,.portrait-crop){font-size:12px!important;color:var(--a-sub)!important;line-height:1.5!important;margin:0!important}
#avs-mascot-v4-root .avs-portrait-picker [hidden]{display:none!important}
#avs-mascot-v4-root .avs-portrait-picker input[type=range]{height:44px!important;min-height:44px!important;margin:0!important;max-width:100%;width:100%;flex:none!important;accent-color:var(--a-main)}
/* The small guide only appears at a genuine empty state. */
#avs-mascot-v4-root .body .avs-empty-guide,#avs-illustration-studio [data-field=recentWorks]:not(:has(>button)):not(:empty):not([hidden]){
 display:flex!important;align-items:center!important;gap:10px!important;color:var(--a-text)!important;
 font-size:13px!important;padding:7px 12px!important;background:var(--a-soft)!important;border-radius:7px!important;
}
#avs-mascot-v4-root .avs-empty-guide:before,#avs-illustration-studio [data-field=recentWorks]:not(:has(>button)):not(:empty):before{
 content:""!important;width:54px!important;height:75px!important;flex:0 0 54px!important;
 display:block!important;background:var(--cast-art) center/contain no-repeat!important;
}
/* Light, white-backed two-level navigation, close to the 1.7.1 workshop. */
#avs-illustration-studio .studio-nav:not([hidden]){
 background:var(--a-paper)!important;padding:5px 9px!important;gap:4px!important;border-bottom:var(--card-edge)!important;
}
#avs-illustration-studio .studio-nav button{background:transparent!important;font-weight:500!important;color:var(--a-text)!important;gap:4px!important;border-radius:7px!important}
#avs-illustration-studio .studio-nav button[aria-pressed=true]{color:var(--a-main)!important;background:var(--a-ice)!important}
#avs-illustration-studio .studio-nav button[aria-pressed=true] svg{color:inherit!important}
#avs-illustration-studio .studio-nav button[aria-pressed=true]:after{background:var(--school)!important;transform:none!important;width:62%!important;left:19%!important;height:2px!important;border-radius:2px!important}
#avs-illustration-studio .studio-subnav:not([hidden]){background:var(--a-paper)!important}
#avs-illustration-studio .studio-subnav button[aria-pressed=true]:after{background:var(--school)!important;bottom:3px!important}
#avs-mascot-v4-root .body details:not([hidden])>summary.category-icon:after{top:calc(50% - 4px)!important}
#avs-mascot-v4-root .avs-portrait-picker .portrait-content input[type=range]{
 appearance:none!important;-webkit-appearance:none!important;
 background:none!important;box-shadow:none!important;outline-offset:0!important;border:none!important;
 padding:0 3px!important;border-radius:8px!important;cursor:pointer;
}
#avs-mascot-v4-root .avs-portrait-picker .portrait-content input[type=range]::-webkit-slider-runnable-track{
 height:4px!important;border:0!important;border-radius:8px!important;background:var(--a-stroke)!important;box-shadow:none!important;
}
#avs-mascot-v4-root .avs-portrait-picker .portrait-content input[type=range]::-webkit-slider-thumb{
 appearance:none!important;-webkit-appearance:none!important;box-shadow:0 1px 4px #062c5338!important;
 background:var(--a-main)!important;border:3px solid var(--a-paper)!important;border-radius:50%!important;
 width:23px!important;height:23px!important;margin-top:-9.5px!important;
}
#avs-mascot-v4-root .avs-portrait-picker .portrait-content input[type=range]::-moz-range-track{
 background:var(--a-stroke)!important;height:4px;border-radius:4px;
}
#avs-mascot-v4-root .avs-portrait-picker .portrait-content input[type=range]::-moz-range-thumb{
 background:var(--a-main)!important;border:3px solid var(--a-paper)!important;width:18px;height:18px;border-radius:50%;
}
#avs-mascot-v4-root .avs-portrait-picker .portrait-bar button.portrait-close{box-shadow:none!important}
#avs-mascot-v4-root .avs-portrait-picker .portrait-content small{opacity:1!important}
#avs-mascot-v4-root .body .dossier-time{padding:6px 10px!important;border-radius:4px!important;line-height:1.55!important;margin:3px 0!important}
#avs-mascot-v4-root .body .dossier-brief .dossier-time-label{display:grid;gap:1px;line-height:1.6}
#avs-mascot-v4-root .body .dossier-brief .dossier-time-label small{font-size:12px!important;color:inherit!important;opacity:1!important}

html[data-avs-theme="default"]{--av-first:#28b7f2;--av-dark:#00669e;--av-second:#2fd8cc;--av-mid:#006d75;--av-third:#85aafa;--av-fine:#34589a;--av-fourth:#6cbee8;--av-last:#195c88;--av-crest:var(--cast-symbol)}
html[data-avs-theme="night"]{--av-first:#749afa;--av-dark:#c6deff;--av-second:#92c9fd;--av-mid:#c8efff;--av-third:#a395f5;--av-fine:#e6d9ff;--av-fourth:#979dcd;--av-last:#e4e4ff;--av-crest:var(--cast-symbol)}
html[data-avs-theme="gehenna"]{--av-first:#f98091;--av-dark:#ffd2d5;--av-second:#c580bd;--av-mid:#ffd1ed;--av-third:#ffbc88;--av-fine:#ffdbb9;--av-fourth:#b494ec;--av-last:#eedcff;--av-crest:var(--cast-symbol)}
html[data-avs-theme="day"]{--av-first:#ffb550;--av-dark:#885009;--av-second:#f69abd;--av-mid:#963967;--av-third:#93bfeb;--av-fine:#345981;--av-fourth:#d49cdb;--av-last:#744078;--av-crest:var(--cast-symbol)}
html[data-avs-theme="millennium"]{--av-first:#508bff;--av-dark:#174caa;--av-second:#26cdec;--av-mid:#00667d;--av-third:#928bff;--av-fine:#543b9e;--av-fourth:#609cea;--av-last:#254e8e;--av-crest:var(--cast-symbol)}
/* Compact native chrome shared by the archive UI, the workshop and AVS portals. */
html[data-avs-theme] ${scopeROOT}{
 --av-tint:var(--av-first);--av-ink:var(--av-dark);--av-tile:42px;--av-radius:14px;
 --av-glisten:.78;--av-glow:.21;--av-dip:28%;--av-bounce:.22;--av-foam:55%;
}
html:is([data-avs-theme=night],[data-avs-theme=gehenna],[data-avs-theme=rio]) ${scopeROOT}{
 --av-glisten:.34;--av-glow:.1;--av-dip:18%;--av-bounce:.18;--av-foam:18%;
}
html[data-avs-theme=millennium] ${scopeROOT}{--av-radius:10px}
html[data-avs-theme=gehenna] ${scopeROOT}{--av-radius:13px 8px 13px 8px}
html[data-avs-theme=day] ${scopeROOT}{--av-radius:16px}
html[data-avs-theme] ${scopeHEAD}[data-av-bar]{
 min-height:clamp(83px,24.8vw,120px)!important;
 padding:5px 6px!important;align-items:center!important;justify-content:flex-start!important;gap:3px!important;
}
html[data-avs-theme] ${scopeHEAD} .avs-name{font-weight:700!important;font-size:clamp(15px,4vw,17px)!important;letter-spacing:.035em!important}
html[data-avs-theme] ${scopeHEAD} .avs-emblem{display:none!important}
html[data-avs-theme] ${scopeHEAD} .avs-byline{gap:3px!important}
html[data-avs-theme] ${scopeHEAD} .avs-release{
 display:inline-flex!important;align-items:center!important;gap:4px!important;
 font-weight:400!important;font-size:9.5px!important;letter-spacing:.045em!important;color:var(--a-sub)!important;
}
html[data-avs-theme] ${scopeHEAD} .avs-release:before{
 content:"";display:block!important;width:19px!important;height:17px!important;
 background:var(--a-main)!important;mask:var(--av-crest) center / contain no-repeat!important;
}
html[data-avs-theme] ${scopeHEAD}:after{left:50px!important;width:29px!important;box-shadow:32px 0 var(--avs-c2),46px 0 var(--av-third)!important}
html[data-avs-theme] ${scopeHEAD} .avs-release>b{display:none!important}
html[data-avs-theme] ${scopeHEAD} .avs-sign{flex:1 1 0!important;overflow:visible!important}
html[data-avs-theme] ${scopeHEAD}:before{-webkit-mask-image:linear-gradient(99deg,transparent 0%,transparent 20%,#0001 33%,#000a 47%,#000 55%)!important;mask-image:linear-gradient(99deg,transparent 0%,transparent 20%,#0001 33%,#000a 47%,#000 55%)!important}
@media(max-width:345px){
 html[data-avs-theme] ${scopeHEAD} .avs-name{font-size:14px!important}
 html[data-avs-theme] ${scopeHEAD} .avs-release{font-size:9px!important;letter-spacing:0!important;gap:2px!important}
}
@media(max-height:600px){html[data-avs-theme] ${scopeHEAD}[data-av-bar]{min-height:52px!important;padding-block:4px!important}
 html[data-avs-theme] ${scopeHEAD} .avs-release{display:none!important}}
html[data-avs-theme] #avs-illustration-studio[data-compact] .studio-brand-header[data-av-bar]{
 min-height:52px!important;padding-block:4px!important;
}
html[data-avs-theme] #avs-illustration-studio[data-compact] .avs-release{display:none!important}
html[data-avs-theme] ${scopeROOT} [data-av-bar=modal],
html[data-avs-theme] ${scopeROOT} .portrait-bar[data-av-bar]{
 display:flex!important;align-items:center!important;justify-content:space-between!important;
 min-height:54px!important;box-sizing:border-box!important;flex:none!important;gap:6px!important;
 padding:5px 6px!important;color:var(--a-text)!important;box-shadow:none!important;
 background:linear-gradient(107deg,var(--a-paper) 36%,var(--a-soft))!important;
 border-bottom:var(--card-edge)!important;text-align:left!important;max-width:100%!important;
}
html[data-avs-theme] ${scopeROOT} [data-av-bar=modal] > :is(h2,h3,strong,div,span){
 min-width:0!important;flex:1 1 auto!important;overflow-wrap:anywhere!important;
 font-size:15px!important;font-weight:600!important;line-height:1.45!important;margin:0!important;letter-spacing:.012em!important;
 color:var(--a-text)!important;text-align:left!important;
}
html[data-avs-theme] .studio-prompt-review [data-av-bar=modal] h2{font-size:15px!important;margin:0!important;line-height:1.5!important}
html[data-avs-theme] .studio-prompt-review [data-av-bar=modal] p{font-size:12px!important;line-height:1.5!important;font-weight:400!important;margin:2px 0!important}
html[data-avs-theme] :is(#avs-v4-range-scan-modal,#avs-reply-reading-view,.avs-q-modal) [data-av-bar=modal]{
 position:sticky!important;top:0!important;z-index:5!important;
}
html[data-avs-theme] #avs-v4-range-scan-modal .avs-archive-scan-scroll{padding-top:0!important}
html[data-avs-theme] #avs-v4-range-scan-modal .avs-archive-scan-scroll h3[data-av-bar]{border-radius:0!important}
html[data-avs-theme] .studio-comic-reader [data-av-bar=modal] {gap:1px!important}
html[data-avs-theme] .studio-comic-reader [data-av-bar] [data-label]{text-align:center!important;font-size:12px!important}
html[data-avs-theme] .studio-comic-reader [data-av-bar] :is([data-next],[data-back]){padding-inline:4px!important;font-size:12px!important}
html[data-avs-theme] ${scopeROOT} [data-av-bar] > button[data-av-nav]:not(.pet):not([hidden]){
 --nav-side:44px;
 box-sizing:border-box!important;display:grid!important;place-items:center!important;
 align-self:center!important;justify-self:center!important;flex:0 0 var(--nav-side)!important;
 width:var(--nav-side)!important;min-width:var(--nav-side)!important;max-width:var(--nav-side)!important;
 height:var(--nav-side)!important;min-height:var(--nav-side)!important;max-height:var(--nav-side)!important;
 margin:0!important;padding:0!important;position:relative!important;inset:auto!important;
 color:var(--a-text)!important;border:0!important;border-radius:50%!important;line-height:1!important;
 background:radial-gradient(circle closest-side,var(--a-paper) 73%,var(--a-stroke) 76%,transparent 80%)!important;
 box-shadow:none!important;outline-offset:-4px!important;
}
html[data-avs-theme] ${scopeROOT} [data-av-bar] > button[data-av-nav] svg{
 width:21px!important;height:21px!important;padding:0!important;display:block!important;stroke-width:1.75!important;
 background:transparent!important;pointer-events:none!important;fill:none!important;stroke:currentColor!important;color:inherit!important;
}
html[data-avs-theme] ${scopeROOT} [data-av-bar] > button[data-av-nav]:is(:hover,:focus-visible,:active){color:var(--a-main)!important}
html[data-avs-theme] ${scopeROOT} [data-av-bar] > button[data-av-nav]::before,html[data-avs-theme] ${scopeROOT} [data-av-bar] > button[data-av-nav]::after{display:none!important}
html[data-avs-theme] ${scopeROOT} [data-av-bar] > [data-av-nav=back]{order:-1!important}
html[data-avs-theme] ${scopeROOT} [data-av-bar] > [data-av-nav=close]{order:10!important}

/* A softly curved waterline, inset edge light and a short fading reflection.
   The glyph and its label stay independent of the ornament and hit area. */
#avs-mascot-v4-root .body :is(.eight>button,.category-icon)[data-av-tone="2"],
#avs-illustration-studio [data-av-tone="2"]{--av-tint:var(--av-second);--av-ink:var(--av-mid)}
#avs-mascot-v4-root .body :is(.eight>button,.category-icon)[data-av-tone="3"],
#avs-illustration-studio [data-av-tone="3"]{--av-tint:var(--av-third);--av-ink:var(--av-fine)}
#avs-mascot-v4-root .body :is(.eight>button,.category-icon)[data-av-tone="4"],
#avs-illustration-studio [data-av-tone="4"]{--av-tint:var(--av-fourth);--av-ink:var(--av-last)}
#avs-mascot-v4-root .body .eight>button[data-avs-action=停止]{--av-tint:#f394a7;--av-ink:var(--avs-theme-red)}
html[data-avs-theme] #avs-mascot-v4-root .body .eight{
 margin:1px 0 13px!important;gap:7px 2px!important;
}
html[data-avs-theme] #avs-mascot-v4-root .body .eight>button{
 gap:8px!important;min-height:70px!important;font-weight:400!important;font-size:12.5px!important;
 color:var(--a-text)!important;letter-spacing:.04em!important;
}
html[data-avs-theme] #avs-mascot-v4-root .body .eight>button[data-avs-action=文生图]{font-weight:600!important;color:var(--a-main)!important}
html[data-avs-theme] ${scopeROOT} .av-liquid{
 --av-color:color-mix(in srgb,var(--av-tint) var(--av-dip),var(--a-paper));
 width:var(--av-tile)!important;height:var(--av-tile)!important;flex:none!important;
 position:relative!important;isolation:isolate;box-sizing:border-box!important;pointer-events:none!important;
 background:
 radial-gradient(86% 49% at 29% 5%,rgb(255 255 255 / var(--av-glisten)),transparent 67%),
 radial-gradient(93% 97% at 84% 95%,color-mix(in srgb,var(--av-tint) 52%,transparent),transparent 82%),
 linear-gradient(138deg,color-mix(in srgb,var(--av-color),var(--a-paper) 24%),var(--av-color) 70%)!important;
 border-radius:var(--av-radius)!important;color:var(--av-ink)!important;
 display:grid!important;align-items:center!important;justify-items:center!important;
 box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--av-tint) 32%,transparent),
 inset 0 1.3px 2px rgb(255 255 255 / var(--av-glisten)),inset 0 -1.35px 1px rgb(255 255 255 / .26),
 0 1.4px 2.5px color-mix(in srgb,var(--av-tint) 18%,transparent)!important;
}
html[data-avs-theme] ${scopeROOT} .av-liquid:before{
 content:"";position:absolute;inset:1px;border-radius:inherit;z-index:-1;pointer-events:none;
 background:radial-gradient(ellipse 88% 44% at 26% 85%,rgb(255 255 255 / var(--av-glow)) 63%,transparent 67%),
 radial-gradient(ellipse 88% 37% at 92% 92%,color-mix(in srgb,var(--av-tint) 26%,transparent) 70%,transparent 73%),
 linear-gradient(165deg,transparent 57%,rgb(255 255 255 / var(--av-glow)) 59%,transparent 80%);
}
html[data-avs-theme] ${scopeROOT} .av-liquid:after{
 content:"";position:absolute;inset:calc(100% + 2px) 3px auto;height:7px;border-radius:36% 36% 55% 55%;
 background:linear-gradient(102deg,var(--av-tint),var(--av-ink) 48%,var(--av-tint))!important;
 opacity:var(--av-bounce);filter:blur(1.5px);mask-image:linear-gradient(#000,transparent 88%);pointer-events:none;
}
html[data-avs-theme] #avs-mascot-v4-root .body :is(.eight>button,details>summary.category-icon) .av-liquid svg,
html[data-avs-theme] #avs-illustration-studio :is(.studio-nav,.avs-shelf) .av-liquid svg{
 display:block!important;width:60%!important;height:60%!important;margin:0!important;padding:0!important;
 background:none!important;border-radius:0!important;stroke-width:1.5!important;stroke:currentColor!important;
 fill:none!important;filter:none!important;color:var(--av-ink)!important;
 stroke-linecap:round!important;stroke-linejoin:round!important;box-shadow:none!important;
}
html[data-avs-theme] #avs-mascot-v4-root .body details>summary.category-icon{
 --av-tile:34px;font-size:13.5px!important;font-weight:500!important;min-height:53px!important;
}
html[data-avs-theme] #avs-mascot-v4-root .body .dossier-person .dossier-title{font-size:13.5px!important;font-weight:500!important}
html[data-avs-theme] #avs-mascot-v4-root .body :is(h3,h4,.sec-title){font-size:15px!important;font-weight:600!important}
html[data-avs-theme] #avs-illustration-studio .studio-nav:not([hidden]){
 gap:3px!important;padding:6px 9px 4px!important;
}
html[data-avs-theme] #avs-illustration-studio .studio-nav button[data-group]{
 --av-tile:32px;position:relative!important;flex-direction:column!important;justify-content:center!important;
 align-items:center!important;gap:5px!important;padding:4px 1px!important;height:62px!important;min-height:62px!important;
 background:none!important;font-size:12.5px!important;font-weight:400!important;
}
html[data-avs-theme] #avs-illustration-studio .studio-nav button[aria-pressed=true]{font-weight:600!important;color:var(--a-main)!important}
html[data-avs-theme] #avs-illustration-studio .studio-nav button[aria-pressed=true]:after{left:32%!important;width:36%!important;bottom:-4px!important;height:2px!important}
html[data-avs-theme] #avs-illustration-studio .studio-nav button .av-liquid{border-radius:11px!important}
html[data-avs-theme] #avs-illustration-studio .studio-nav button .av-liquid svg{width:65%!important;height:65%!important;stroke-width:1.58!important}
html[data-avs-theme] #avs-illustration-studio .studio-nav button[aria-pressed=true] .av-liquid{--av-dip:48%;outline:1px solid color-mix(in srgb,var(--av-tint) 55%,transparent);outline-offset:1px}
html[data-avs-theme] #avs-illustration-studio .studio-subnav button{font-size:12.5px!important;font-weight:400!important}
html[data-avs-theme] #avs-illustration-studio .studio-subnav button[aria-pressed=true]{font-weight:600!important}
html[data-avs-theme] #avs-illustration-studio .avs-shelf .av-liquid{--av-tile:36px}
html[data-avs-theme] #avs-illustration-studio .studio-scroll :is(legend,summary,label,.studio-actions button,.studio-minor){font-size:13px!important;font-weight:400!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll :is(summary,legend){font-weight:500!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll :is(h2,h3){font-size:15px!important;font-weight:600!important}
html[data-avs-theme] #avs-illustration-studio .studio-action-dock button{font-size:14px!important;font-weight:600!important}
html[data-avs-theme] ${scopeROOT} :is(.avs-academy-actions,.t-actions,.q-actions,.avs-archive-scan-actions,.portrait-actions) button{font-size:13px!important;font-weight:500!important}
html[data-avs-theme] #avs-v4-api-modal details>summary{font-size:13px!important;font-weight:500!important}
html[data-avs-theme] #avs-v4-api-modal :is(p,small,label){font-weight:400!important}
html[data-avs-theme] #avs-v4-api-modal .avs-academy-heading>div{font-size:15px!important}
html[data-avs-theme] #avs-v4-range-scan-modal [role=note]{font-weight:400!important;font-size:13px!important}
html[data-avs-theme] ${scopeROOT} :is(button,summary) .av-liquid{transition:scale .23s cubic-bezier(.2,.85,.28,1)!important}
html[data-avs-theme] ${scopeROOT} :is(button,summary):is(:active,[data-avs-pressed]) .av-liquid{scale:.91}
@media(max-height:620px){
 html[data-avs-theme] #avs-illustration-studio .studio-nav button[data-group]{
  --av-tile:25px;flex-direction:row!important;height:44px!important;min-height:44px!important;
 }
}
@media(prefers-reduced-motion:reduce){html[data-avs-theme] ${scopeROOT} :is(button,summary) .av-liquid{transition:none!important;scale:1}}
html[data-avs-motion=reduce] ${scopeROOT} :is(button,summary) .av-liquid{transition:none!important;scale:1}
/* Page bars run edge to edge even when their old form uses padded scrolling. */
html[data-avs-theme] #avs-reply-reading-view{padding:0 16px 16px!important}
html[data-avs-theme] #avs-v4-range-scan-modal .avs-archive-scan-scroll{padding:0 16px!important}
html[data-avs-theme] #avs-v4-range-scan-modal .avs-archive-scan-actions{padding:12px 16px 16px!important}
html[data-avs-theme] ${scopeROOT} :is(.t-wrap,.q-content){padding:0 16px 16px!important}
html[data-avs-theme] ${scopeROOT} :is(.t-wrap,.q-content,.avs-archive-scan-scroll)>h3[data-av-bar=modal],
html[data-avs-theme] #avs-reply-reading-view>[data-av-bar=modal]:first-child{
 margin:0 -16px 12px!important;border-radius:0!important;max-width:none!important;width:calc(100% + 32px)!important;
}
html[data-avs-theme] #avs-v4-range-scan-modal .avs-archive-scan-scroll>h3[data-av-bar=modal]{margin-bottom:0!important}
html[data-avs-theme] .avs-art-viewer>div{height:calc(100% - 64px)!important}
html[data-avs-theme] ${scopeROOT}.avs-inline-popup{padding:0 6px 6px!important;width:min(300px,calc(100vw - 24px))!important;box-sizing:border-box!important}
html[data-avs-theme] ${scopeROOT}.avs-inline-popup>p[data-av-bar]{
 position:sticky!important;top:0!important;z-index:4!important;margin:0 -6px 4px!important;max-width:none!important;
}
html[data-avs-theme] ${scopeROOT}.avs-inline-popup>p[data-av-bar]>span{
 font-size:12px!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
}

html[data-avs-theme] #avs-v4-range-scan-modal label:has([data-review-empty]){
 grid-column:1/-1!important;
}


/* Movement belongs to AVS. Keep layout, scroll and focus independent of transitions. */
/* Dossier, saved outfits and floor snapshots share the actual visible frame. */
#avs-mascot-v4-root .dialog[data-avs-view]:is([data-avs-view=detail],[data-avs-view=wardrobe],[data-avs-view=wardrobeDetail],[data-avs-view=history],[data-avs-view=historyFloors]){
 --read-gap:max(calc(env(safe-area-inset-top,0px) + 14px),var(--avs-archive-overlay-top,20px));
 --read-height:max(0px,calc(var(--avs-reader-height,100dvh) - var(--read-gap) - var(--avs-frame-bottom,3px)));
 width:var(--avs-archive-dialog-width,min(760px,calc(100vw - 32px)))!important;max-width:var(--avs-archive-dialog-width,min(760px,calc(100vw - 32px)))!important;
 top:calc(var(--avs-reader-y,0px) + var(--read-gap))!important;height:var(--read-height)!important;
 min-height:0!important;max-height:var(--read-height)!important;box-sizing:border-box!important;
}
#avs-mascot-v4-root .dialog[data-avs-view]>.body{
 min-width:0!important;min-height:0!important;overflow-y:auto!important;overflow-x:hidden!important;
 -webkit-text-size-adjust:100%;text-size-adjust:100%;scroll-padding:6px;overscroll-behavior:contain;
}
#avs-mascot-v4-root .dialog:is([data-avs-view=detail],[data-avs-view=wardrobeDetail],[data-avs-view=historyFloors])>.body{
 padding:10px clamp(10px,3.45vw,22px) 20px!important;flex:1 1 auto!important;
}
#avs-mascot-v4-root .body :is(.avs432-history,.v402-outfit,.avs432-outfit-section,.avs432-piece,.avs72-opening,.v58-item){
 box-sizing:border-box!important;min-width:0!important;max-width:100%!important;background:transparent!important;
 box-shadow:none!important;overflow-wrap:anywhere!important;user-select:text;
}
#avs-mascot-v4-root .body :is(.avs432-history,.v402-outfit,.avs432-outfit-section,.avs432-piece,.avs72-opening){padding:0!important;margin-inline:0!important;border:0!important}
#avs-mascot-v4-root .body .avs432-history details,#avs-mascot-v4-root .body details.v402-outfit{
 border:0!important;box-shadow:none!important;background:transparent!important;padding:0!important;margin:0 0 12px!important;
}
#avs-mascot-v4-root .body section.v58-item[data-avs-field]{padding:11px 2px 13px!important;border:0!important;border-radius:0!important;border-top:1px solid var(--a-stroke)!important;margin:0!important}
#avs-mascot-v4-root .body :is(.v58-item,.avs432-old) .key{
 font-size:13px!important;color:var(--a-main)!important;font-weight:650!important;line-height:1.55!important;
 margin:0 0 5px!important;padding:0!important;background:transparent!important;letter-spacing:.01em!important;
}
#avs-mascot-v4-root .body .v58-item .avs432-next,#avs-mascot-v4-root .body .avs432-combined{margin-top:16px!important}
#avs-mascot-v4-root .dialog .body :is(.avs432-copy,.avs72-reading,.avs432-fact){
 padding:0!important;margin:0!important;border:0!important;background:transparent!important;box-shadow:none!important;
 color:var(--a-text)!important;font-size:12px!important;line-height:1.82!important;letter-spacing:.015em!important;
 font-weight:400!important;text-align:start!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;user-select:text!important;
}
#avs-mascot-v4-root .dialog .body .avs432-fact{margin-top:4px!important;font-size:11.75px!important;line-height:1.78!important;color:var(--a-sub)!important}
#avs-mascot-v4-root .body :is(.avs432-sub,.avs432-statehead){color:var(--a-main)!important;font-size:12px!important;font-weight:600!important;margin:10px 0 3px!important;line-height:1.6!important}
#avs-mascot-v4-root .body .avs432-statehead{display:flex!important;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:5px;margin-top:0!important;color:var(--a-sub)!important}
#avs-mascot-v4-root .body :is(.avs432-note,.v58-caption){display:block;font-size:11px!important;line-height:1.65!important;white-space:pre-line!important;color:var(--a-sub)!important;font-weight:400!important;overflow-wrap:anywhere}
#avs-mascot-v4-root .body :is(.avs432-meta,.avs432-blank),#avs-mascot-v4-root .body .avs432-origins .avs432-note{padding:8px 2px!important}
#avs-mascot-v4-root .body .v58-item .avs432-state{
 background:transparent!important;padding:8px 0 0!important;margin:10px 0 0!important;border:0!important;
 border-top:1px dashed var(--a-stroke)!important;box-shadow:none!important;border-radius:0!important;
}
#avs-mascot-v4-root .body .avs432-state .v58-asset-row{
 display:grid!important;grid-template-columns:5em minmax(0,1fr)!important;gap:6px!important;margin:0!important;
 padding:2px 0!important;border:0!important;line-height:1.6!important;align-items:baseline!important;
}
#avs-mascot-v4-root .body .avs432-state :is(.v58-asset-row,.v58-asset-key,.v58-asset-val){font-size:11px!important;font-weight:400!important;color:var(--a-sub)!important;line-height:1.62!important;min-width:0!important}
#avs-mascot-v4-root .body .avs432-state .v58-asset-val{text-align:end!important;color:var(--a-text)!important}
#avs-mascot-v4-root .body .avs432-group-title{font-size:14px!important;font-weight:650!important;color:var(--a-main)!important;line-height:1.5!important;margin:15px 0 5px!important;display:flex;align-items:center;gap:7px}
#avs-mascot-v4-root .body .avs432-group-title:before{content:"";width:3px;height:14px;background:var(--a-main);border-radius:2px}
#avs-mascot-v4-root .body .v402-outfit>.avs-q-outfit-head{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;width:100%;padding:0!important;margin:0 0 12px!important}
#avs-mascot-v4-root .dialog .body .avs-q-outfit-head>button{
 box-sizing:border-box!important;display:grid!important;place-items:center!important;width:100%!important;
 min-width:0!important;height:auto!important;min-height:44px!important;font-size:12px!important;padding:6px 2px!important;
 line-height:1.35!important;margin:0!important;white-space:normal!important;letter-spacing:0!important;
 color:var(--a-text)!important;border:1px solid var(--a-stroke)!important;background:var(--a-soft)!important;
}
#avs-mascot-v4-root .dialog .body .avs-q-outfit-head>button[data-avs-outfit-draft]{background:var(--a-cta)!important;color:var(--a-deep)!important;border-color:transparent!important;font-weight:650!important}
#avs-mascot-v4-root .dialog .body .avs-q-outfit-head>button.avs-q-delete{background:var(--avs-theme-error-bg)!important;color:var(--avs-theme-red)!important}
#avs-mascot-v4-root .body [data-avs-outfit-copy]{background:var(--a-input)!important;color:var(--a-text)!important;border:var(--card-edge)!important;padding:9px!important}
@media(min-width:600px){
 #avs-mascot-v4-root .dialog .body :is(.avs432-copy,.avs72-reading){font-size:13px!important}
 #avs-mascot-v4-root .dialog .body .avs432-fact{font-size:12.5px!important}
}

/* Use the same grid for controls with different native margins. Keep file inputs native. */
#avs-illustration-studio .studio-scroll .avs194-pair{
 display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important;
 align-items:stretch!important;box-sizing:border-box!important;width:100%!important;min-width:0!important;
 padding:0!important;margin:0!important;
}
#avs-illustration-studio .studio-scroll .avs194-pair>:is(button,label.studio-file-button,select):not([hidden]),
#avs-illustration-studio .studio-scroll .avs194-template>:is(button,input):not([hidden]),
#avs-illustration-studio .studio-scroll .avs194-template>label>:is(select,input),
#avs-illustration-studio .studio-scroll [data-field=portraitOutfitClear]:not([hidden]){
 box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:100%!important;
 height:auto!important;min-height:44px!important;align-self:stretch!important;justify-self:stretch!important;
 margin:0!important;padding:7px 6px!important;border:1px solid var(--a-stroke)!important;border-radius:5px!important;
 color:var(--a-text)!important;line-height:1.4!important;font-size:12.5px!important;letter-spacing:0!important;font-weight:500!important;
 text-shadow:none!important;white-space:normal!important;overflow-wrap:anywhere!important;box-shadow:none!important;background-color:var(--a-input)!important;
}
#avs-illustration-studio .studio-scroll .avs194-pair>:is(button,label.studio-file-button):not([hidden]),
#avs-illustration-studio .studio-scroll .avs194-template>button:not([hidden]){
 display:flex!important;align-items:center!important;justify-content:center!important;text-align:center!important;cursor:pointer;
 background:var(--a-soft)!important;color:var(--a-main)!important;touch-action:manipulation;
}
#avs-illustration-studio .studio-scroll .avs194-pair>select:not([hidden]),#avs-illustration-studio .studio-scroll .avs194-template>label>select{
 appearance:none!important;-webkit-appearance:none!important;text-overflow:ellipsis!important;padding-inline:8px 25px!important;white-space:nowrap!important;overflow:hidden!important;
}
#avs-illustration-studio .studio-scroll .avs194-pair>label.studio-file-button{position:relative!important;overflow:hidden!important}
#avs-illustration-studio .studio-scroll .avs194-pair>label.studio-file-button:focus-within{outline:2px solid var(--a-main)!important;outline-offset:-3px}
#avs-illustration-studio .studio-scroll .avs194-pair>label.studio-file-button>input[type=file]{
 display:block!important;position:absolute!important;inset:0!important;top:0!important;left:0!important;opacity:0!important;margin:0!important;padding:0!important;
 width:100%!important;height:100%!important;min-width:0!important;max-width:100%!important;cursor:pointer!important;
}
#avs-illustration-studio .studio-scroll .avs194-pair>[data-field=workPause]{grid-column:1/-1!important}
#avs-illustration-studio .studio-scroll .avs194-pair>button:disabled{cursor:default!important;opacity:1!important}
#avs-illustration-studio .studio-scroll .avs194-field,#avs-illustration-studio .studio-scroll .avs194-template>label{
 display:grid!important;gap:6px!important;width:100%!important;min-width:0!important;align-items:stretch!important;
 margin:0!important;padding:0!important;font-size:12.5px!important;font-weight:550!important;line-height:1.5!important;
 color:var(--a-text)!important;
}
#avs-illustration-studio .studio-scroll .avs194-field>label{margin:0!important;padding:0!important;font-size:12.5px!important;font-weight:550!important;line-height:1.5!important}
#avs-illustration-studio .studio-scroll .avs194-reference,#avs-illustration-studio .studio-scroll .avs194-template>summary{font-size:13px!important;line-height:1.5!important;font-weight:650!important;color:var(--a-main)!important;margin:0!important}
#avs-illustration-studio .studio-scroll .avs194-reference{padding:10px 0 0!important}
#avs-illustration-studio .studio-scroll .avs194-template[open]{display:block!important;padding:0!important}
#avs-illustration-studio .studio-scroll .avs194-template[open]>:not(summary):not([hidden]){margin:9px 0!important}
#avs-illustration-studio .studio-scroll .avs194-template[open]>button[data-field=portraitTemplateSave]{width:100%!important}
#avs-illustration-studio .studio-scroll :is(.avs194-field,.avs194-template,.avs194-pair)>[hidden]{display:none!important}
#avs-illustration-studio .studio-scroll .avs194-template[open]>button[data-field=portraitTemplateSave]{
 background:var(--a-soft)!important;color:var(--a-main)!important;display:flex!important;
 align-items:center!important;justify-content:center!important;
}

/* Detached dialogs retain the host's current AVS palette, including when it changes in place. */
html[data-avs-theme] #avs-v4-designate#avs-v4-designate{
 padding:0!important;border:1px solid var(--a-stroke)!important;border-radius:10px!important;
 background:var(--a-paper)!important;color:var(--a-text)!important;box-shadow:var(--a-edge)!important;color-scheme:var(--avs-theme-scheme)!important;
}
html[data-avs-theme] #avs-v4-designate::backdrop{background:var(--avs-theme-backdrop)!important;backdrop-filter:blur(3px)}
html[data-avs-theme] #avs-v4-designate .av193-heading,
html[data-avs-theme] dialog.avs-q-modal :is(h3,header){font-size:15px!important;font-weight:650!important;color:var(--a-text)!important;line-height:1.55!important}
html[data-avs-theme] #avs-v4-designate .av193-heading:before{background:var(--a-main)!important}
html[data-avs-theme] #avs-v4-designate .av193-buttons{background:var(--a-paper)!important;border-top:1px solid var(--a-stroke)!important;padding:9px 12px 11px!important}
html[data-avs-theme] #avs-v4-designate .av193-buttons button:not([hidden]),
html[data-avs-theme] dialog.avs-q-modal :is(.q-actions,.t-actions)>button{
 margin:0!important;display:flex!important;align-items:center!important;justify-content:center!important;
 border:1px solid var(--a-stroke)!important;background:var(--a-soft)!important;color:var(--a-text)!important;
 min-width:0!important;min-height:44px!important;letter-spacing:0!important;line-height:1.4!important;font-size:13px!important;
 padding:6px 3px!important;border-radius:5px!important;
}
html[data-avs-theme] #avs-v4-designate .av193-buttons button[data-confirm]:enabled,
html[data-avs-theme] #avs-v4-designate .av193-buttons button[data-ordinary]:enabled,
html[data-avs-theme] dialog.avs-q-modal :is(.q-actions,.t-actions)>button:last-child:enabled{
 background:var(--a-cta)!important;color:var(--a-deep)!important;border-color:transparent!important;font-weight:650!important;
}
html[data-avs-theme] #avs-v4-designate .av193-buttons button:disabled{opacity:1!important;cursor:default!important}
html[data-avs-theme] #avs-v4-designate .av193-sub,html[data-avs-theme] #avs-v4-designate .av193-scroll [data-hint],html[data-avs-theme] dialog.avs-q-modal p{font-size:12px!important;line-height:1.65!important;color:var(--a-sub)!important}
html[data-avs-theme] #avs-v4-designate .av193-scroll [data-hint]{background:var(--a-soft)!important;color:var(--a-text)!important;border-radius:5px!important}
html[data-avs-theme] #avs-v4-designate .av193-scroll [data-hint][data-issue="1"]{background:var(--avs-theme-warning-bg)!important;color:var(--avs-theme-gold)!important}
html[data-avs-theme] #avs-v4-designate .av193-scroll label{color:var(--a-text)!important;font-size:13px!important}
html[data-avs-theme] #avs-v4-designate .av193-scroll textarea{border:1px solid var(--a-stroke)!important;background:var(--a-input)!important;color:var(--a-text)!important;font:14px/1.6 "AVS UI Sans",system-ui,sans-serif!important;box-shadow:none!important}
html[data-avs-theme] #avs-v4-designate .av193-scroll textarea::placeholder{color:var(--a-sub)!important;opacity:1!important}
html[data-avs-theme] #avs-v4-designate [hidden]{display:none!important}
html[data-avs-theme] :is(#avs-v4-designate,dialog.avs-q-modal,#avs-v4-range-scan-modal) :is(input,textarea,select){accent-color:var(--a-main)!important;caret-color:var(--a-main)!important}
html[data-avs-theme] dialog.avs-q-modal :is(.q-actions,.t-actions){display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important;background:var(--a-paper)!important}
html[data-avs-theme] #avs-v4-designate .av193-buttons button[data-confirm]:only-of-type,
html[data-avs-theme] #avs-v4-designate .av193-buttons button[data-ordinary][hidden]+button[data-confirm]{grid-column:1/-1!important}


/* AVS 4.3.2 UI1 / R1.9.5. Keep labels visible in the disabled state.
   Only the native button/input controls availability. Never show a hidden step. */
html[data-avs-theme] #avs-illustration-studio#avs-illustration-studio [hidden],
html[data-avs-theme] #avs-mascot-v4-root#avs-mascot-v4-root .dialog [hidden]{display:none!important}
html[data-avs-theme] ${scopeROOT} :is(button:disabled,button[aria-disabled=true],label.studio-file[aria-disabled=true]),
html[data-avs-theme] #avs-illustration-studio .studio-scroll .avs194-pair>:is(button:disabled,label.studio-file-button[aria-disabled=true]),
html[data-avs-theme] #avs-illustration-studio .studio-scroll .avs194-template>button:disabled,
html[data-avs-theme] #avs-v4-designate .av193-buttons button:disabled,
html[data-avs-theme] :is(#avs-v4-api-modal,#avs-v4-range-scan-modal,dialog.avs-q-modal) button:disabled{
 background:var(--a-soft)!important;color:var(--a-sub)!important;-webkit-text-fill-color:currentColor!important;
 border:1px dashed var(--a-sub)!important;box-shadow:none!important;text-shadow:none!important;
 opacity:1!important;filter:none!important;cursor:default!important;
}
html[data-avs-theme] ${scopeROOT} button:disabled :is(span,svg,strong){color:inherit!important;-webkit-text-fill-color:currentColor!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll label:is(.studio-file-button,.studio-file)[aria-disabled=true]>input[type=file]:disabled{
 cursor:default!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll :is(.avs194-field,.avs194-template)>label:not(.studio-file-button){
 font-size:12.5px!important;line-height:1.5!important;font-weight:550!important;color:var(--a-text)!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .avs194-pair>:is(button,select,label.studio-file-button):not([hidden]){
 font-size:12.5px!important;line-height:1.4!important;font-weight:500!important;letter-spacing:0!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .avs194-pair>:only-child:not([hidden]){grid-column:1/-1!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .avs194-pair>:nth-child(1 of :not([hidden])):nth-last-child(1 of :not([hidden])){grid-column:1/-1!important}
/* Exactly one indicator, in the same layer as the theme input background. */
html[data-avs-theme] #avs-illustration-studio select:not([multiple]):not([size]){
 -webkit-appearance:none!important;appearance:none!important;
 background-image:linear-gradient(45deg,transparent 39%,currentColor 40%,currentColor 63%,transparent 64%),linear-gradient(135deg,transparent 39%,currentColor 40%,currentColor 63%,transparent 64%)!important;
 background-position:calc(100% - 15px) center,calc(100% - 10px) center!important;background-repeat:no-repeat!important;
 background-size:5px 5px!important;padding-inline-end:25px!important;text-overflow:ellipsis!important
}
html[data-avs-theme] #avs-illustration-studio .studio-nav button[data-group]{box-shadow:none!important}
html[data-avs-theme] #avs-illustration-studio .studio-nav button[data-group][aria-pressed=true]:after{bottom:0!important}
@media (forced-colors:active){
 html[data-avs-theme] #avs-illustration-studio select:not([multiple]):not([size]){appearance:auto!important;-webkit-appearance:auto!important;background-image:none!important}
}
/* Nested panels keep text and background in the same palette, including
   clients that ignore some of the compound selectors in older sheets. */
html[data-avs-theme] #avs-illustration-studio .studio-library-window,
html[data-avs-theme] #avs-illustration-studio .studio-library-window .studio-scroll,
html[data-avs-theme] #avs-illustration-studio .studio-library-window .studio-brief-form{
 color:var(--a-text)!important;background:var(--a-paper)!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-nai-adjustment,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-models,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-contextbar,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-reference-entries{
 color:var(--a-text)!important;background:var(--a-soft)!important;border-color:var(--a-stroke)!important
}
html[data-avs-theme] #avs-illustration-studio .studio-reference-entry{
 background:var(--a-paper)!important;color:var(--a-text)!important;border-color:var(--a-stroke)!important;
 min-height:48px!important;overflow-wrap:anywhere!important
}
html[data-avs-theme] #avs-illustration-studio .studio-reference-entry strong{font-size:12px!important;color:var(--a-text)!important}
html[data-avs-theme] #avs-illustration-studio .studio-reference-entry svg{color:var(--a-main)!important}
html[data-avs-theme] #avs-illustration-studio .studio-reference-entry span{font-size:11.5px!important;line-height:1.45!important;color:var(--a-sub)!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-contextbar .studio-note,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-nai-adjustment .studio-note{color:var(--a-sub)!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-generation-nav button[aria-pressed=false]:enabled,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-generation-nav button:not([aria-pressed]):enabled{
 color:var(--a-sub)!important;background:var(--a-paper)!important;font-size:12px!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-generation-nav button[aria-pressed=true]:enabled{font-size:12px!important}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-nai-adjust-buttons button:enabled,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-model-buttons button:enabled{
 color:var(--a-text)!important;background:var(--a-paper)!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-nai-adjust-buttons button[aria-pressed=true]:enabled,
html[data-avs-theme] #avs-illustration-studio .studio-scroll .studio-model-buttons button[aria-pressed=true]:enabled{
 color:var(--a-main)!important;background:var(--a-ice)!important;border-color:var(--a-main)!important;font-weight:600!important
}
html[data-avs-theme] #avs-illustration-studio input[type=range]{color:var(--a-text)!important;background-color:var(--a-input)!important;accent-color:var(--a-main)!important}
html[data-avs-theme] #avs-mascot-v4-root .dialog button.avs-q-generate:enabled,
html[data-avs-theme] #avs-mascot-v4-root .dialog button.avs-y-deepen:enabled,
html[data-avs-theme] #avs-v4-api-modal button[data-avs-emphasis=primary]:enabled{
 background:var(--a-cta)!important;color:var(--a-deep)!important;-webkit-text-fill-color:currentColor!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll label.studio-reference-entry[aria-disabled=true]{
 border:1px dashed var(--a-sub)!important;background:var(--a-soft)!important;cursor:default!important
}
html[data-avs-theme] #avs-illustration-studio .studio-scroll label.studio-reference-entry[aria-disabled=true] input{cursor:default!important}
html[data-avs-theme] #avs-mascot-v4-root .body .dossier-person .dossier-title{color:var(--a-text)!important}
html[data-avs-theme] #avs-v4-api-modal>section[role=dialog],
html[data-avs-theme] #avs-v4-api-modal .avs-academy-body,
html[data-avs-theme] #avs-v4-api-modal .avs-academy-body details{
 color:var(--a-text)!important;background-color:var(--a-paper)!important;border-color:var(--a-stroke)!important
}
html[data-avs-theme] #avs-v4-api-modal .avs-academy-body label>span{color:var(--a-text)!important}
html[data-avs-theme] #avs-v4-api-modal .avs-academy-body .avs-archive-reading-entry,
html[data-avs-theme] #avs-v4-api-modal .avs-academy-body .avs-archive-reading-entry :is(span,strong,small){color:var(--a-text)!important}
html[data-avs-theme] #avs-v4-api-modal .avs-academy-body .avs-archive-reading-entry small{font-size:11.5px!important;line-height:1.5!important}
html[data-avs-theme] #avs-v4-api-modal [data-avs-writing] article[data-qx-field] p{
 color:var(--a-text)!important;font-size:12px!important;line-height:1.85!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important
}
html[data-avs-theme] #avs-v4-api-modal .avs-academy-actions,
html[data-avs-theme] #avs-v4-range-scan-modal .avs-archive-scan-actions{
 color:var(--a-text)!important;background:var(--a-paper)!important;border-color:var(--a-stroke)!important
}
html[data-avs-theme] #avs-mascot-v4-root .body h4{position:relative!important;padding-left:14px!important}
html[data-avs-theme] #avs-mascot-v4-root .body h4:before{
 position:absolute!important;left:2px!important;top:50%!important;bottom:auto!important;margin:0!important;
 transform:translateY(-50%) skew(-15deg)!important;pointer-events:none!important
}
html[data-avs-theme] #avs-mascot-v4-root .head .avs-name{padding:0!important;min-height:0!important}
html[data-avs-theme] #avs-mascot-v4-root .head .avs-name:before,
html[data-avs-theme] #avs-mascot-v4-root .head .avs-name:after{content:none!important;display:none!important}
html[data-avs-theme] #avs-mascot-v4-root .head:before,
html[data-avs-theme] #avs-illustration-studio>.studio-brand-header:before{
 left:auto!important;top:0!important;bottom:0!important;right:0!important;border:0!important;transform:none!important
}
html[data-avs-theme] #avs-v4-api-modal .avs-academy-actions button{
 white-space:normal!important;line-height:1.45!important;min-height:44px!important;height:auto!important;text-wrap:balance;overflow-wrap:anywhere
}
@media(max-width:365px){
 html[data-avs-theme] #avs-v4-api-modal .avs-academy-actions button{
  padding-left:4px!important;padding-right:4px!important;font-size:12px!important;letter-spacing:0!important
 }
}
html[data-avs-theme] #avs-mascot-v4-root .head .avs-release:before,
html[data-avs-theme] #avs-illustration-studio .studio-brand-header .avs-release:before{
 -webkit-mask:var(--av-crest) center/contain no-repeat!important;mask:var(--av-crest) center/contain no-repeat!important
}

@keyframes avs12-arrive{from{opacity:.22;scale:.83} 53%{opacity:.955;scale:1}to{opacity:1;scale:1}}

@keyframes avs12-underline{from{opacity:.3;scale:.7 1}to{opacity:1;scale:1}}
@keyframes avs12-focus{from{opacity:.62;scale:.96}to{opacity:1;scale:1}}
@keyframes avs12-shade{from{opacity:0}to{opacity:1}}
@media(prefers-reduced-motion:no-preference){
 html:not([data-avs-motion=reduce]) :is(#avs-mascot-v4-root .dialog[open],#avs-illustration-studio[open],.studio-library-window[open],.studio-prompt-review[open],.avs-academy-confirm[open],.avs-inline-popup,.avs-academy-toast,.avs-art-viewer[open],#avs-reply-reading-view[open],.avs-q-modal[open],.avs-portrait-picker[open],#avs-v4-api-modal>section,#avs-v4-range-scan-modal>section,#avs-v4-choice-picker>section) {
 transform-origin:var(--avs-from-x,50%) var(--avs-from-y,24%)!important;animation:avs12-arrive .30s cubic-bezier(.2,.88,.25,1) backwards!important
 }
 html:not([data-avs-motion=reduce]) ${scopeROOT}:is(dialog)[open]::backdrop,html:not([data-avs-motion=reduce]) #avs-mascot-v4-root .dialog[open]::backdrop{animation:avs12-shade .15s ease-out both!important}
 html:not([data-avs-motion=reduce]) ${scopeROOT} :is(button,summary,.studio-file,select,input,textarea){
 transition:background-color .15s,border-color .13s,box-shadow .16s,color .14s,filter .1s,opacity .12s!important;
 }
 html:not([data-avs-motion=reduce]) ${scopeROOT} :is(button,summary):not(:disabled)>svg{transition:scale .14s ease-out!important}
 html:not([data-avs-motion=reduce]) ${scopeROOT} :is(button,summary):not(:disabled):active>svg{scale:.94}
 html:not([data-avs-motion=reduce]) ${scopeROOT} :is([data-layout-choice],[data-portrait-composition])[aria-pressed=true] svg{animation:avs12-focus .17s ease-out!important}
 html:not([data-avs-motion=reduce]) ${scopeROOT} .studio-nav [aria-pressed=true]:after{animation:avs12-underline .16s ease-out!important}
 html:not([data-avs-motion=reduce]) ${scopeROOT} details[open]>summary{animation:avs12-shade .13s ease-out!important}
}
${scopeROOT} :is(button,summary):active:not(:disabled){filter:brightness(.93)!important}
@media(hover:hover){${scopeROOT} :is(button,summary,.studio-file):hover:not(:disabled){filter:brightness(.96)}}
html[data-avs-motion=reduce] :is(${scopeROOT}, ${scopeROOT} *):not(.pet,.pet *){animation:none!important;transition:none!important;scroll-behavior:auto!important}
html[data-avs-motion=reduce] ${scopeROOT} :is(button,summary)::after{animation:none!important;transition:none!important}
@media(prefers-reduced-motion:reduce){:is(${scopeROOT},${scopeROOT} *):not(.pet,.pet *){animation:none!important;transition:none!important;scroll-behavior:auto!important}${scopeROOT} :is(button,summary)::after{animation:none!important;transition:none!important}}
}
/* Shared cast layer. Nested important rules outrank the old unlayered academy rules. */
@layer avsSchool9.cast {
${scopeROOT}{
 --av-crest:var(--cast-symbol)!important;--av-radius:var(--cast-corner)!important;
 --school-radius:var(--cast-corner)!important;--a-deep:var(--avs-theme-on-primary)!important;
 --a-cta:linear-gradient(109deg,var(--avs-theme-key),var(--avs-theme-key2))!important;
 --av-first:var(--cast-mark)!important;--av-dark:var(--a-main)!important;--av-second:var(--cast-light)!important;--av-mid:var(--avs-theme-purple)!important;
 --av-third:var(--avs-theme-gold)!important;--av-fine:var(--a-main)!important;--av-fourth:var(--avs-theme-pink)!important;--av-last:var(--a-main)!important;
 --cast-border:color-mix(in srgb,var(--cast-mark) 32%,var(--a-stroke));
 --cast-quiet:linear-gradient(120deg,var(--a-paper) 12%,color-mix(in srgb,var(--cast-tint) 62%,var(--a-paper)));
}
${scopeWINDOW},.avs-art-viewer,.avs-inline-popup,#avs-v4-floating-inspector .avs4l-panel,#avs-v4-choice-picker>:first-child,#avs-v4-range-scan-modal>:first-child{
 border-radius:var(--cast-corner)!important;border-color:var(--cast-border)!important;
 background-color:var(--a-paper)!important;color:var(--a-text)!important;
 box-shadow:0 14px 50px #0e1c303d,inset 0 1px var(--cast-border)!important
}
${scopeROOT} :is(button,.studio-file):not(.pet,.category-icon,.avs-layout-option,[data-av-nav],[data-layout-choice],[data-portrait-composition],.studio-nav button,.studio-subnav button){
 border-radius:var(--cast-control)!important;
 --SmartThemeBodyColor:var(--a-text);text-shadow:none!important
}
${scopeROOT} :is(input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=color]),textarea,select):not([hidden]){
 border-radius:min(11px,var(--cast-control))!important;caret-color:var(--a-main);accent-color:var(--a-main)!important
}
${scopeROOT} :is(button,summary,input,select,textarea,.studio-file):focus-visible{outline:2px solid var(--a-main)!important;outline-offset:-2px!important}
${scopeROOT} :is(button,select,textarea,input):focus-visible{box-shadow:0 0 0 1px var(--a-paper)!important}
${scopeROOT} :is(.studio-primary,.avs-y-deepen,.avs-q-generate,.avs4l-primary,[data-avs-emphasis=primary],.q-actions>button:last-child,.t-actions>button:last-child,.avs-academy-actions button:first-child,.avs-archive-scan-actions button:first-child,.avs-designate-actions button:last-child):not(.danger,.avs-q-delete,[data-avs-emphasis=danger],:disabled,[aria-disabled=true]){
 background:var(--a-cta)!important;color:var(--a-deep)!important;border:1px solid var(--avs-theme-key)!important;
 font-weight:650!important;box-shadow:inset 0 1px #ffffff22,0 3px 7px color-mix(in srgb,var(--cast-mark) 12%,transparent)!important
}
${scopeROOT} :is(button:disabled,[aria-disabled=true].studio-file){color:var(--a-sub)!important;opacity:1!important;background:var(--a-soft)!important;border:1px dashed var(--a-sub)!important;box-shadow:none!important}
${scopeROOT} :is(.studio-primary,.avs-y-deepen,[data-avs-emphasis=primary],.avs-q-generate,.avs4l-primary) :is(span,svg):not(.av-liquid *){color:inherit!important}
${scopeROOT} :is(.danger,.avs-q-delete,[data-avs-emphasis=danger]):not(:disabled){background:var(--avs-theme-error-bg)!important;color:var(--avs-theme-red)!important;border-color:color-mix(in srgb,var(--avs-theme-red) 37%,transparent)!important;box-shadow:none!important}
${scopeROOT} :is(.studio-card,.studio-group,.v58-asset,.row,.avs-archive-reading-entry,details.studio-help):not([hidden]){border-radius:min(15px,var(--cast-corner))!important}
${scopeHEAD}{
 position:relative!important;isolation:isolate!important;overflow:hidden!important;
 container-type:inline-size!important;
 background:linear-gradient(90deg,color-mix(in srgb,var(--a-paper) 93%,transparent) 0%,color-mix(in srgb,var(--a-paper) 84%,transparent) 34%,transparent 67%),var(--cast-banner) left center/276% auto no-repeat,var(--a-paper)!important;
 border-bottom:1px solid var(--cast-border)!important;
}
${scopeHEAD}:before{
 content:""!important;display:block!important;position:absolute!important;inset:0 0 0 auto!important;
 height:100%!important;aspect-ratio:var(--cast-wide)!important;width:auto!important;max-height:none!important;max-width:none!important;
 background:linear-gradient(90deg,color-mix(in srgb,var(--a-paper) 91%,transparent) 0%,color-mix(in srgb,var(--a-paper) 84%,transparent) max(6%,calc(100% - 66cqw)),transparent calc(100% - 41cqw)),var(--cast-banner) center/contain no-repeat!important;
 mask-image:linear-gradient(90deg,transparent,#000 26%)!important;-webkit-mask-image:linear-gradient(90deg,transparent,#000 26%)!important;
 transform:none!important;opacity:1!important;z-index:-1!important;border:0!important;pointer-events:none!important
}
${scopeHEAD}:after{background:var(--cast-mark)!important;box-shadow:39px 0 var(--cast-light)!important}
${scopeHEAD} :is(.avs-sign,.studio-brand-caption){min-width:0!important;position:relative!important;z-index:1!important}
${scopeHEAD} .avs-name{color:var(--a-text)!important;text-shadow:0 0 6px var(--a-paper),0 0 12px var(--a-paper)!important}
${scopeHEAD} .avs-release{color:var(--a-main)!important;text-shadow:0 0 6px var(--a-paper)!important}
${scopeHEAD} .avs-release:before{
 width:31px!important;height:24px!important;flex:0 0 31px!important;background:currentColor!important;mask:var(--cast-symbol) center/contain no-repeat!important;
 -webkit-mask:var(--cast-symbol) center/contain no-repeat!important
}
${scopeROOT} [data-av-bar]>button[data-av-nav]:not(.pet):not([hidden]){
 background:color-mix(in srgb,var(--a-paper) 93%,transparent)!important;color:var(--a-text)!important;border:1px solid var(--cast-border)!important;
 border-radius:var(--cast-control)!important;box-shadow:0 2px 6px #03162d0c!important
}
${scopeSUB},${scopeROOT} [data-av-bar=modal],#avs-v4-api-modal .avs-academy-heading,.avs-q-modal>header{
 color:var(--a-text)!important;background:var(--cast-quiet)!important;border-color:var(--cast-border)!important;
 box-shadow:inset 0 -2px color-mix(in srgb,var(--cast-mark) 32%,transparent)!important
}
${scopeSUB} :is(h1,h2,h3,h4,strong,.title){color:var(--a-text)!important}
${scopeROOT} :is(.avs-academy-actions,.avs-archive-scan-actions,.studio-bottom-actions,.studio-actions,.studio-taskbar){background-color:var(--a-paper)!important}
#avs-v4-designate,#avs-v4-range-scan-modal>:first-child,#avs-v4-choice-picker>:first-child,dialog.avs-q-modal,dialog.avs-academy-confirm,.studio-prompt-review,.studio-library-window{
 border-top:3px solid var(--cast-mark)!important
}
#avs-v4-designate :is(h2,h3),#avs-v4-choice-picker h3,#avs-v4-range-scan-modal h3{border-left-color:var(--cast-mark)!important;color:var(--a-text)!important}
${scopeROOT} :is(.eight [data-avs-action],.studio-nav>button,.studio-subnav>button){text-shadow:none!important}
${scopeROOT} :is(.studio-nav,.studio-subnav) button[aria-pressed=true]{color:var(--a-main)!important}
${scopeROOT} :is(.studio-nav,.studio-subnav) button[aria-pressed=true]:after{background:linear-gradient(110deg,var(--cast-mark) 0 73%,transparent 74% 79%,var(--cast-light) 80%)!important}
#avs-illustration-studio :is([data-layout-choice],[data-portrait-composition])[aria-pressed=true]{
 background:var(--a-ice)!important;color:var(--a-main)!important;border-color:var(--a-main)!important;box-shadow:inset 0 0 0 1px var(--a-main)!important
}
#avs-mascot-v4-root .body h4:before{background:var(--cast-mark)!important}
#avs-mascot-v4-root .avs-empty-guide:before,#avs-illustration-studio [data-field=recentWorks]:not(:has(>button)):not(:empty):before{
 background:var(--a-main)!important;mask:var(--cast-symbol) center/contain no-repeat!important;
 -webkit-mask:var(--cast-symbol) center/contain no-repeat!important;flex:0 0 27px!important;height:27px!important;width:27px!important;min-width:27px!important
}
${scopeROOT} .avs-theme-settings{min-width:0!important;padding:0!important;margin:0 0 12px!important;border:0!important}
${scopeROOT} .avs-theme-settings button.avs-cast-entry{
 position:relative!important;display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:11px!important;text-align:left!important;
 padding:9px 12px!important;background:var(--cast-quiet)!important;width:100%!important;min-width:0!important;min-height:73px!important;max-height:none!important;height:auto!important;
 border-radius:clamp(8px,var(--cast-corner),17px)!important;box-sizing:border-box!important;border:1px solid var(--cast-border)!important;margin:0!important;cursor:pointer!important;
 letter-spacing:normal!important;box-shadow:none!important;overflow:hidden!important
}
${scopeROOT} .avs-cast-entry:before,${scopeROOT} .avs-cast-entry:after{display:none!important;content:none!important}
${scopeROOT} .avs-cast-entry .avs-cast-icon{
 width:36px!important;height:36px!important;display:grid!important;place-items:center!important;background:var(--a-ice)!important;
 color:var(--a-main)!important;border-radius:min(12px,var(--cast-control))!important;flex:none!important
}
${scopeROOT} .avs-cast-entry .glyph{fill:none!important;width:20px!important;height:20px!important;flex:none!important;stroke:currentColor!important;color:var(--a-main)!important}
${scopeROOT} .avs-cast-entry .arrow{width:16px!important;height:16px!important}
${scopeROOT} .avs-cast-text{flex:1!important;min-width:0!important;display:block!important;text-align:left!important;white-space:normal!important}
${scopeROOT} .avs-cast-text strong{display:block!important;font:700 15px/1.5 "AVS UI Sans",system-ui,sans-serif!important;color:var(--a-text)!important}
${scopeROOT} .avs-cast-text small{display:block!important;font:400 11.5px/1.6 "AVS UI Sans",system-ui,sans-serif!important;color:var(--a-sub)!important;margin-top:1px!important;overflow-wrap:anywhere!important;white-space:normal!important}
${scopeROOT} .avs-cast-avatar{width:49px!important;height:49px!important;flex:none!important;border-radius:50%!important;position:relative!important;overflow:hidden!important;border:1px solid var(--a-paper)!important;background:var(--cast-tint)!important}
${scopeROOT} .avs-cast-avatar:before{content:""!important;position:absolute!important;top:52%!important;left:50%!important;height:var(--cast-zoom)!important;aspect-ratio:var(--cast-aspect)!important;width:auto!important;background:var(--cast-art) center/contain no-repeat!important;transform:translate(calc(0% - var(--cast-fx)),calc(0% - var(--cast-fy)))!important}
${scopeROOT} .avs-theme-line{justify-content:space-between!important;min-height:44px!important;padding:0 3px!important;margin:4px 0 0!important}
${scopeROOT} .avs-theme-line [data-avs-theme-status]{font-size:11px!important;color:var(--a-sub)!important;margin:0!important}
${scopeROOT} .avs-theme-line label{min-height:44px!important}
@media(max-width:360px){${scopeROOT} .avs-theme-settings button.avs-cast-entry{gap:7px!important;padding:8px!important}${scopeROOT} .avs-cast-avatar{width:40px!important;height:40px!important}${scopeROOT} .avs-cast-entry .avs-cast-icon{display:none!important}}
}

@layer avsSchool9.cast{
 #avs-mascot-v4-root .pet.icon-mode .avs-pet-art{position:absolute!important;display:block!important;inset:0!important;overflow:hidden!important;border-radius:28%!important;background:var(--cast-filigree),var(--cast-tint)!important;border:1px solid var(--cast-mark)!important;pointer-events:none!important;isolation:isolate}
 #avs-mascot-v4-root .pet.icon-mode .avs-pet-art:before{content:"";display:block;position:absolute;left:50%;top:56%;height:var(--cast-zoom);aspect-ratio:var(--cast-aspect);background:var(--cast-art) center/contain no-repeat;transform:translate(calc(0% - var(--cast-fx)),calc(0% - var(--cast-fy)))}
 #avs-mascot-v4-root .pet.icon-mode .bubble{background:var(--avs-theme-key)!important;color:var(--avs-theme-on-primary)!important}
}


@layer avsSchool9.cast{
 body:has(#avs-v4-api-modal,#avs-v4-designate,#avs-v4-range-scan-modal,#avs-v4-choice-picker,#avs-cast-center, #avs-illustration-studio[open],#avs-mascot-v4-root dialog[open]) #avs-v4-startup-hint{display:none!important}
 ${scopeHEAD} {column-gap:10px!important;padding-inline:9px!important}
 ${scopeHEAD} [data-av-nav]{outline-offset:-3px!important}
 ${scopeROOT} .avs-cast-text [data-current-work]{color:var(--a-sub)!important;opacity:1!important}
 ${scopeROOT} .avs-cast-entry .avs-cast-text{opacity:1!important}
 ${scopeROOT} .avs-theme-settings .avs-cast-entry .avs-cast-text small{opacity:1!important}
 ${scopeROOT} :is([data-av-bar=modal],.avs-academy-heading,.avs-archive-scan-head,.avs-q-header,.avs-q-modal>header){
  background:var(--cast-filigree),linear-gradient(116deg,var(--a-paper) 20%,var(--cast-tint))!important;background-blend-mode:normal!important
 }
 ${scopeROOT} [data-av-bar] button[data-av-nav]:not([hidden]){border-radius:var(--cast-control)!important}
 #avs-v4-api-modal button[aria-label="正文读取"] svg{color:var(--a-main)!important;stroke:currentColor!important}
 #avs-illustration-studio .studio-nav button .av-liquid{
  background:transparent!important;box-shadow:none!important;color:var(--a-sub)!important;outline:none!important;border:0!important;
  border-radius:min(15px,var(--cast-control))!important;filter:none!important;overflow:hidden!important
 }
 #avs-illustration-studio .studio-nav button[aria-pressed=true] .av-liquid{
  color:var(--a-deep)!important;background:var(--a-cta)!important;box-shadow:0 3px 7px color-mix(in srgb,var(--cast-mark) 16%,transparent)!important
 }
 #avs-illustration-studio .studio-nav button .av-liquid:before,#avs-illustration-studio .studio-nav button .av-liquid:after{display:none!important}
 #avs-illustration-studio .studio-nav button .av-liquid svg{
  color:inherit!important;filter:none!important;width:22px!important;height:22px!important;stroke:currentColor!important
 }
 #avs-mascot-v4-root .eight button:not([data-avs-action=停止]) .av-liquid{--av-ink:var(--a-main)!important;--av-tint:var(--cast-mark)!important;border-radius:min(15px,var(--cast-control))!important}
 #avs-mascot-v4-root .eight button:is([data-avs-action=录入],[data-avs-action=文生图]) .av-liquid{background:var(--a-cta)!important;--av-ink:var(--a-deep)!important}
 #avs-mascot-v4-root .eight button:is([data-avs-action=录入],[data-avs-action=文生图]) .av-liquid:before,#avs-mascot-v4-root .eight button:is([data-avs-action=录入],[data-avs-action=文生图]) .av-liquid:after{display:none!important}
 #avs-mascot-v4-root .pet.icon-mode .bubble{color:var(--avs-theme-on-primary)!important}
}


@layer avsSchool9.cast{
 #avs-v4-designate .av193-heading:before{
  content:""!important;display:block!important;flex:none!important;width:32px!important;height:26px!important;background:var(--a-main)!important;
  mask:var(--cast-symbol) center/contain no-repeat!important;-webkit-mask:var(--cast-symbol) center/contain no-repeat!important
 }
 #avs-v4-designate .av193-heading{letter-spacing:.03em!important}
 #avs-v4-range-scan-modal .avs-archive-scan-scroll > label:has([data-review-empty]){grid-column:1 / -1!important;width:100%!important}
 #avs-v4-designate .av193-buttons button:enabled:is([data-confirm],[data-ordinary]),#avs-v4-range-scan-modal button[data-start]:enabled{
  background:var(--a-cta)!important;color:var(--a-deep)!important;border:1px solid var(--avs-theme-key)!important
 }
}
@layer avsSchool9.cast{
 ${scopeROOT} .avs-cast-avatar,#avs-mascot-v4-root .pet.icon-mode .avs-pet-art{
  background:var(--cast-tint)!important
 }
 ${scopeROOT} [data-av-bar]>button[data-av-nav=close]:not(.pet):not([hidden]){
  background:radial-gradient(circle closest-side,color-mix(in srgb,var(--a-paper) 92%,transparent) 71%,transparent 76%)!important;box-shadow:none!important;border:0!important;align-self:flex-start!important;margin:0!important
 }
}

@layer avsSchool9.cast{
 ${scopeHEAD} .avs-release{display:inline-flex!important;align-items:center!important}
 @media (min-width:680px) and (min-height:740px){
  ${scopeHEAD}[data-av-bar]{min-height:clamp(123px,17dvh,152px)!important}
 }
 @media (max-height:600px){
  ${scopeHEAD}[data-av-bar]{
   --wing-gap:24px;
   min-height:clamp(69px,21.5vw,82px)!important;
   background:linear-gradient(90deg,color-mix(in srgb,var(--a-paper) 93%,transparent),color-mix(in srgb,var(--a-paper) 79%,transparent) 33%,color-mix(in srgb,var(--a-paper) 38%,transparent) 78%,color-mix(in srgb,var(--a-paper) 80%,transparent)),var(--cast-banner) left center/276% auto no-repeat,var(--a-paper)!important;
  }
  ${scopeHEAD}[data-av-bar]:before{
   inset:0 var(--wing-gap) 0 auto!important;
   mask-image:linear-gradient(90deg,transparent,#000 26%,#000 92%,transparent)!important;
   -webkit-mask-image:linear-gradient(90deg,transparent,#000 26%,#000 92%,transparent)!important;
  }
  ${scopeHEAD} .avs-byline{gap:1px!important}
  ${scopeHEAD} .avs-release:before{width:27px!important;height:20px!important;flex-basis:27px!important}
  ${scopeHEAD} .avs-name{line-height:1.24!important}
 }
 @media (max-height:534px){
  ${scopeHEAD}[data-av-bar]{--wing-gap:38px;min-height:58px!important}
 }
 @media (min-width:500px) and (max-height:600px){
  ${scopeHEAD}[data-av-bar]{--wing-gap:clamp(41px,9vw,80px)}
 }
 #avs-illustration-studio[data-compact]>.studio-brand-header .avs-sign{flex:0 1 auto!important}
 #avs-illustration-studio[data-compact]>.studio-brand-header [data-field=pageMenu]{margin-inline-end:auto!important}
 @media (max-width:450px) {
  #avs-illustration-studio[data-compact]>.studio-brand-header{gap:5px!important;padding-inline:5px!important}
  #avs-illustration-studio[data-compact]>.studio-brand-header .avs-name{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)!important}
  #avs-illustration-studio[data-compact]>.studio-brand-header .avs-release{font-size:0!important;letter-spacing:0!important;gap:0!important}
  #avs-illustration-studio[data-compact]>.studio-brand-header .avs-release:before{width:28px!important;height:23px!important;flex-basis:28px!important}
 }
}

`;
