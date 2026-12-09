// One preference for the archive UI, native workshop and detached AVS dialogs.
export const AVS_THEME_KEY='avs-ui-theme-v1';
export const AVS_THEME_MODES=Object.freeze({day:'日间',night:'夜间',default:'默认'});
export const normalizeAvsTheme=value=>typeof value==='string'&&Object.hasOwn(AVS_THEME_MODES,value)?value:'default';

const themeRoots=[
    '#avs-illustration-studio','#avs-mascot-v4-root','#avs-v4-api-modal','#avs-v4-floating-inspector',
    '#avs-v4-range-scan-modal','#avs-v4-choice-picker','#avs-reply-reading-view','#avs-v4-startup-hint',
    '.studio-prompt-review','.studio-library-window','.avs-academy-confirm','.avs-academy-toast','.avs-inline-popup','dialog.avs-q-modal'
];
// Higher specificity is needed for the legacy archive's important color rules.
const themeScope=':is('+themeRoots.map(s=>s.startsWith('dialog')?'dialog.avs-q-modal.avs-q-modal.avs-q-modal':s+s+s).join(',')+')';
const selectedTheme='html:is([data-avs-theme="day"],[data-avs-theme="night"]) ';
const surface=selectedTheme+themeScope;
const rule=(suffix,body)=>surface+suffix+'{'+body+'}\n';
export const AVS_THEME_CSS=`
html[data-avs-theme="day"]{
 --avs-theme-surface:#ffffff;--avs-theme-page:#f4f6f9;--avs-theme-raised:#ffffff;--avs-theme-soft:#edf2f7;
 --avs-theme-input:#ffffff;--avs-theme-text:#24354b;--avs-theme-muted:#52657c;--avs-theme-line:#d5dfe9;
 --avs-theme-accent:#0875ad;--avs-theme-selected:#dceffa;--avs-theme-primary:#086b9d;--avs-theme-on-primary:#ffffff;
 --avs-theme-pink:#a7487a;--avs-theme-purple:#6d55a5;--avs-theme-gold:#876125;--avs-theme-red:#a52c4b;
 --avs-theme-success:#137158;--avs-theme-success-bg:#e8f6ef;--avs-theme-warning-bg:#fff4da;--avs-theme-error-bg:#fcebf0;
 --avs-theme-shadow:0 16px 50px #213b5c24;--avs-theme-backdrop:#192d4666;--avs-theme-scheme:light;
}
html[data-avs-theme="night"]{
 --avs-theme-surface:#152235;--avs-theme-page:#101b2c;--avs-theme-raised:#1c2d44;--avs-theme-soft:#20334d;
 --avs-theme-input:#0e1929;--avs-theme-text:#e2ebf7;--avs-theme-muted:#a7bad0;--avs-theme-line:#374e6b;
 --avs-theme-accent:#78ccff;--avs-theme-selected:#284765;--avs-theme-primary:#78cfff;--avs-theme-on-primary:#10283e;
 --avs-theme-pink:#eea9d0;--avs-theme-purple:#bdb0f6;--avs-theme-gold:#ebcc86;--avs-theme-red:#ffacbd;
 --avs-theme-success:#92dec0;--avs-theme-success-bg:#173c36;--avs-theme-warning-bg:#3e3421;--avs-theme-error-bg:#432737;
 --avs-theme-shadow:0 16px 54px #00000066;--avs-theme-backdrop:#030b16ad;--avs-theme-scheme:dark;
}
${rule('',`color-scheme:var(--avs-theme-scheme)!important;color:var(--avs-theme-text)!important;
 --academy-ink:var(--avs-theme-text)!important;--academy-muted:var(--avs-theme-muted)!important;
 --academy-blue:var(--avs-theme-accent)!important;--academy-highlight:var(--avs-theme-accent)!important;
 --academy-edge:var(--avs-theme-line)!important;--academy-paper:var(--avs-theme-page)!important;
 --academy-wash:var(--avs-theme-soft)!important;--academy-raised:var(--avs-theme-raised)!important;
 --academy-selected:var(--avs-theme-selected)!important;--academy-shadow:var(--avs-theme-shadow)!important;
 --academy-heading:var(--avs-theme-surface)!important;--academy-action:var(--avs-theme-primary)!important;
 --academy-green:var(--avs-theme-success)!important;--academy-amber:var(--avs-theme-gold)!important;--academy-error:var(--avs-theme-red)!important;
 --sky-ink:var(--avs-theme-text)!important;--sky-muted:var(--avs-theme-muted)!important;--sky-blue:var(--avs-theme-accent)!important;
 --sky-pink:var(--avs-theme-pink)!important;--sky-purple:var(--avs-theme-purple)!important;--sky-gold:var(--avs-theme-gold)!important;--sky-red:var(--avs-theme-red)!important;
 --SmartThemeBodyColor:var(--avs-theme-text);--SmartThemeBlurTintColor:var(--avs-theme-surface);
 --bg:var(--avs-theme-surface)!important;--fg:var(--avs-theme-text)!important;--sub:var(--avs-theme-muted)!important;--line:var(--avs-theme-line)!important;--soft:var(--avs-theme-soft)!important;`)}
${rule(':is(dialog,.avs-academy-confirm,.avs-academy-toast,.studio-prompt-review,.avs-inline-popup)', 'background:var(--avs-theme-surface)!important;border-color:var(--avs-theme-line)!important;box-shadow:var(--avs-theme-shadow)!important;')}
${rule(' :is(.dialog,.avs4l-panel,section[role="dialog"],.studio-library-window,.avs-task-notice,.v402-outfit)', 'background:var(--avs-theme-surface)!important;color:var(--avs-theme-text)!important;border-color:var(--avs-theme-line)!important;box-shadow:var(--avs-theme-shadow)!important;')}
${rule(' :is(.body,.studio-scroll,.avs4l-scroll)', 'background:var(--avs-theme-page)!important;color:var(--avs-theme-text)!important;scrollbar-color:var(--avs-theme-line) transparent;')}
${rule(' :is(header,footer,.head,.studio-nav,.studio-subnav,.avs-academy-heading,.avs-academy-actions,.avs4l-head)', 'background:var(--avs-theme-surface)!important;color:var(--avs-theme-text)!important;border-color:var(--avs-theme-line)!important;')}
${rule(' .head::before', 'background:var(--avs-theme-soft)!important;border-color:var(--avs-theme-line)!important;')}
${rule(' :is(h2,h3,h4,h5,strong,b,label,legend,summary,dt,dd,.key,.content,.v58-prose,.v58-asset-title,.v58-asset-val,.studio-brand-caption,.avs4l-fact-value)', 'color:var(--avs-theme-text)!important;')}
${rule(' :is(p,small,.muted,.studio-note,.v58-caption,.v58-asset-key,.avs-prose-role,.avs4l-fact-key)', 'color:var(--avs-theme-muted)!important;')}
${rule(' :is(fieldset,.studio-card,.studio-group,.studio-prompt-view,.studio-output,.studio-preparation,.v58-fact,.v58-asset,.v58-asset-row,.v58-item,.row,.info,pre,details,.avs4l-card,.avs4l-fact-row)', 'background:var(--avs-theme-surface)!important;color:var(--avs-theme-text)!important;border-color:var(--avs-theme-line)!important;')}
${rule(' :is(.studio-setup-actions,.studio-reference-entry,.studio-reference-help,.studio-reference-entries,.studio-metadata,.avs-ensemble-heading,.v402-history-hub,.avs-entity-design,.studio-contextbar)', 'background:var(--avs-theme-soft)!important;color:var(--avs-theme-text)!important;border-color:var(--avs-theme-line)!important;')}
${rule(' :is(button,select,input,textarea)', 'color:var(--avs-theme-text)!important;background:var(--avs-theme-input)!important;border-color:var(--avs-theme-line)!important;accent-color:var(--avs-theme-accent);')}
${rule(' :is(option,optgroup)', 'color:var(--avs-theme-text)!important;background:var(--avs-theme-input)!important;')}
${rule(' :is(input,textarea)::placeholder', 'color:var(--avs-theme-muted)!important;opacity:.8;')}
${rule(' :is(a,svg.avs4-icon,.avs-reading-arrow,.avs-task-glyph)', 'color:var(--avs-theme-accent)!important;')}
${rule(' :is(.eight,.v402-history-hub,.studio-generation-nav)', 'background:var(--avs-theme-soft)!important;border-color:var(--avs-theme-line)!important;box-shadow:none!important;')}
${rule(' :is(.eight>button,.studio-nav button,.studio-subnav button,.studio-generation-nav button)', 'background:transparent!important;box-shadow:none!important;')}
${rule(' :is(button[aria-pressed="true"],button[aria-current],details[open]>summary,.studio-passage-list button[aria-selected="true"])', 'background:var(--avs-theme-selected)!important;color:var(--avs-theme-accent)!important;border-color:var(--avs-theme-accent)!important;')}
${rule(' :is(.studio-primary,.avs-y-deepen,.avs-q-generate,.avs4l-primary,[data-avs-emphasis="primary"],.q-actions>button:last-child,.t-actions>button:last-child)', 'background:var(--avs-theme-primary)!important;color:var(--avs-theme-on-primary)!important;border-color:var(--avs-theme-primary)!important;')}
${rule(' :is(.studio-primary,.avs-y-deepen,.avs-q-generate,.avs4l-primary,[data-avs-emphasis="primary"]) :is(span,strong,svg)', 'color:inherit!important;')}
${rule(' :is(.danger,.avs-q-delete,[data-avs-emphasis="danger"],[data-level="error"],.studio-review-error,[data-error="true"])', 'color:var(--avs-theme-red)!important;background:var(--avs-theme-error-bg)!important;')}
${rule(' :is([data-level="warning"],.v402-quality-warning,.v58-design-pending,.studio-artist-requirement,[data-field="creationReadiness"])', 'color:var(--avs-theme-gold)!important;background:var(--avs-theme-warning-bg)!important;')}
${rule(' [data-level="success"]', 'color:var(--avs-theme-success)!important;background:var(--avs-theme-success-bg)!important;')}
${rule(' .studio-brand-mark', 'background:linear-gradient(140deg,#168fcb,#35bbef)!important;color:#fff!important;')}
${rule(' .studio-brand-mark svg', 'color:#fff!important;')}
${rule(' .pet :is(.gear,img)', 'background:var(--avs-theme-surface)!important;color:var(--avs-theme-accent)!important;border-color:var(--avs-theme-line)!important;')}
${rule(' .pet .bubble', 'background:var(--avs-theme-pink)!important;color:var(--avs-theme-page)!important;')}
${rule(' :is(button,summary,input,textarea,select):focus-visible', 'outline-color:var(--avs-theme-accent)!important;')}
${rule(':is(dialog)::backdrop', 'background:var(--avs-theme-backdrop)!important;')}
${rule(' :is(dialog,.dialog)::backdrop', 'background:var(--avs-theme-backdrop)!important;')}
@media(hover:hover){${rule(' :is(button,summary,.row):not(:disabled):hover', 'background:var(--avs-theme-selected)!important;color:var(--avs-theme-accent)!important;')}}
${themeScope} .avs-theme-settings{display:block;min-width:0;margin:0 0 12px;padding:12px 0;border:0;border-bottom:1px solid var(--avs-theme-line,#dfedf7);font:400 12px/1.75 "AVS UI Sans",system-ui,sans-serif;color:inherit;}
${themeScope} .avs-theme-settings legend{padding:0;margin:0 0 8px;font:inherit;color:inherit;}
${themeScope} .avs-theme-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}
${themeScope} .avs-theme-options button{display:flex;align-items:center;justify-content:center;gap:5px;min-width:var(--avs-theme-control-hit-size,0px);min-height:var(--avs-theme-control-hit-size,40px);margin:0;padding:7px 5px;border:1px solid var(--avs-theme-line,#c7e3f4)!important;border-radius:5px;background:var(--avs-theme-surface,#fff)!important;color:var(--avs-theme-text,#355e7a)!important;font:400 11.5px/1.5 "AVS UI Sans",system-ui,sans-serif!important;cursor:pointer;touch-action:manipulation;transition:background-color .15s,transform .15s;}
${themeScope} .avs-theme-options button[aria-pressed="true"]{background:var(--avs-theme-selected,#e4f5ff)!important;color:var(--avs-theme-accent,#087fbd)!important;border-color:var(--avs-theme-accent,#35ade2)!important;box-shadow:inset 0 -2px 0 var(--avs-theme-accent,#35ade2);}
${themeScope} .avs-theme-options svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;}
${themeScope} .avs-theme-options button:active{transform:translateY(1px);}
${themeScope} .avs-theme-options button:focus-visible{outline:2px solid var(--avs-theme-accent,#35ade2);outline-offset:2px;}
${themeScope} .avs-theme-settings p{margin:7px 0 0!important;color:var(--avs-theme-muted,#657e95)!important;font:400 10.5px/1.75 "AVS UI Sans",system-ui,sans-serif!important;}
@media(prefers-reduced-motion:reduce){${themeScope}:not(:root[data-avs-workshop-motion="full"] #avs-illustration-studio) .avs-theme-options button{transition:none!important;transform:none!important;}}
`;

export function installAvsTheme(host){
    const slot='__AVS_UI_THEME__';if(host[slot]?.version===1)return host[slot];
    const {document}=host,root=document.documentElement;
    const context=()=>{try{return host.SillyTavern?.getContext?.();}catch{return undefined;}};
    let stored;try{stored=host.localStorage.getItem(AVS_THEME_KEY);}catch{}
    let mode=normalizeAvsTheme(stored??context()?.extensionSettings?.avsUiTheme),persisted=true;
    const style=document.createElement('style');style.id='avs-shared-ui-theme';style.textContent=AVS_THEME_CSS;document.head.append(style);
    const text=()=> '当前：'+AVS_THEME_MODES[mode]+(mode==='default'?' · 蔚蓝档案':'')+'。'+(persisted?'角色档案与视觉工坊同步切换，自动记住选择。':'本次已切换；界面偏好未能保存，请检查浏览器存储。');
    function update(){
        if(root.dataset.avsTheme!==mode)root.dataset.avsTheme=mode;
        for(const button of document.querySelectorAll('[data-avs-theme-choice]')){const active=String(button.dataset.avsThemeChoice===mode);if(button.getAttribute('aria-pressed')!==active)button.setAttribute('aria-pressed',active);}
        for(const node of document.querySelectorAll('[data-avs-theme-status]'))if(node.textContent!==text())node.textContent=text();
    }
    function set(value){
        if(!Object.hasOwn(AVS_THEME_MODES,value))throw Error('请选择日间、夜间或默认主题。');
        mode=value;persisted=false;
        try{host.localStorage.setItem(AVS_THEME_KEY,mode);persisted=true;}catch{}
        try{const ctx=context();if(ctx?.extensionSettings){ctx.extensionSettings.avsUiTheme=mode;ctx.saveSettingsDebounced?.();persisted=true;}}catch{}
        update();host.dispatchEvent(new host.CustomEvent('avs-theme-changed',{detail:{mode}}));return mode;
    }
    function mount(container){
        if(!container)return;const existing=container.querySelector('[data-avs-theme-settings]');if(existing)return existing;
        const card=document.createElement('fieldset');card.className='avs-theme-settings';card.dataset.avsThemeSettings='';
        const title=document.createElement('legend');title.textContent='系统主题';const row=document.createElement('div');row.className='avs-theme-options';row.setAttribute('role','group');row.setAttribute('aria-label','AVS 系统主题');
        const icons={day:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',night:'<path d="M20 15.4A8.8 8.8 0 0 1 8.6 4a8.8 8.8 0 1 0 11.4 11.4Z"/>',default:'<ellipse cx="12" cy="5.5" rx="7" ry="2.8"/><path d="m6 20 6-9 6 9M8.4 16.5h7.2"/>'};
        for(const value of ['day','night','default']){const button=document.createElement('button');button.type='button';button.dataset.avsThemeChoice=value;button.setAttribute('aria-pressed',String(value===mode));button.setAttribute('aria-label',AVS_THEME_MODES[value]+(value==='default'?' · 蔚蓝档案':''));const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.innerHTML=icons[value];const label=document.createElement('span');label.textContent=AVS_THEME_MODES[value];button.append(icon,label);button.onclick=()=>set(value);row.append(button);}
        const status=document.createElement('p');status.dataset.avsThemeStatus='';status.setAttribute('role','status');status.textContent=text();card.append(title,row,status);container.prepend(card);return card;
    }
    // The legacy scan/picker cards have inline important colors. Preserve their
    // exact default values as variable fallbacks rather than editing Core logic.
    const cards='#avs-v4-range-scan-modal>:first-child,#avs-v4-choice-picker>:first-child';
    function patchCards(){for(const card of document.querySelectorAll(cards))for(const [name,variable]of [['background','--avs-theme-surface'],['color','--avs-theme-text'],['border-color','--avs-theme-line']]){const old=card.style.getPropertyValue(name);if(old&&!old.includes(variable))card.style.setProperty(name,'var('+variable+','+old+')','important');}}
    const observer=new host.MutationObserver(records=>{if(records.some(r=>r.type==='childList'||r.target.matches?.(cards)))patchCards();});observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['style']});
    const onStorage=event=>{if(event.key!==AVS_THEME_KEY&&event.key!==null)return;mode=normalizeAvsTheme(event.newValue);persisted=true;update();};host.addEventListener('storage',onStorage);
    const api={version:1,get:()=>mode,set,mount,destroy(){observer.disconnect();host.removeEventListener('storage',onStorage);style.remove();delete root.dataset.avsTheme;if(host[slot]===api)delete host[slot];}};
    host[slot]=api;update();patchCards();return api;
}
