const STORAGE='avs-workshop-page-memory-v1';
const pages=new Set(['draw','poster','comic','styles','gallery','settings']);
const libraries=new Set(['images','comics','assets']);
const categories=new Set(['connections','preferences','theme','data']);
const numericTop=value=>Number.isFinite(value)?Math.max(0,Math.min(1000000,Math.round(value))):0;
const stableId=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value)?value:'';
const dateValue=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Date.parse(value)>=0&&new Date(value).toISOString().slice(0,10)===value?value:'';

export function pageFilter(page,value={}){
    value=value&&typeof value==='object'?value:{};
    const scopes=page==='assets'?['all','chat','card','unassigned']:['all','current'];
    const filter={scope:scopes.includes(value.scope)?value.scope:'all',favorite:value.favorite===true};
    if(page==='assets'){
        filter.mode=['illustration','poster','comic'].includes(value.mode)?value.mode:'';
        for(const key of ['characterId','artistId','outfitId'])filter[key]=stableId(value[key]);
        for(const key of ['from','to'])filter[key]=dateValue(value[key]);
        if(filter.from&&filter.to&&filter.from>filter.to)filter.from=filter.to='';
    }
    return filter;
}

function location(scope,page,project){
    if(typeof scope!=='string'||!scope||scope.length>2000||!pages.has(page)&&!libraries.has(page)&&page!=='workbench')return '';
    if(project&&(page!=='poster'&&page!=='comic'||!stableId(project)))return '';
    return JSON.stringify([scope,page,project||'']);
}

function entry(page,value={}){
    if(page==='workbench')return {page:pages.has(value.page)?value.page:'draw',poster:stableId(value.poster)};
    const row={top:numericTop(value.top)};
    if(libraries.has(page))return {...row,anchor:stableId(value.anchor),filter:pageFilter(page,value.filter)};
    if(page==='settings')row.category=categories.has(value.category)?value.category:'connections';
    return row;
}

/** Store navigation metadata separately from drafts, requests, and credentials. */
export function createWorkshopPageMemory(storage){
    let unsaved=new Map();
    function load(){
        try{
            const rows=JSON.parse(storage?.getItem(STORAGE)||'[]');
            return new Map(Array.isArray(rows)?rows.filter(row=>Array.isArray(row)&&row.length===2&&typeof row[0]==='string').slice(-200):[]);
        }catch{return new Map();}
    }
    return {
        read(scope,page,project){
            const key=location(scope,page,project),value=unsaved.get(key)??load().get(key);
            return key&&value?entry(page,value):undefined;
        },
        write(scope,page,value,project){
            const key=location(scope,page,project);
            if(!key)return;
            const merged=load();
            for(const [pending,row] of unsaved){merged.delete(pending);merged.set(pending,row);}
            const next=entry(page,value);
            if(!unsaved.size&&JSON.stringify(merged.get(key))===JSON.stringify(next))return;
            merged.delete(key);merged.set(key,next);
            unsaved.set(key,next);
            if(unsaved.size>200)unsaved.delete(unsaved.keys().next().value);
            try{storage?.setItem(STORAGE,JSON.stringify([...merged].slice(-200)));unsaved=new Map();}catch{/* Keep the latest navigation in this page. */}
        },
    };
}

export function applyPageScroll(scroll,top){
    scroll.scrollTop=Math.min(numericTop(top),Math.max(0,scroll.scrollHeight-scroll.clientHeight));
}

export function workAnchorScroll(scroll,card,top){
    const viewport=scroll.getBoundingClientRect(),bounds=card.getBoundingClientRect();
    const start=scroll.scrollTop+bounds.top-viewport.top;
    const saved=numericTop(top);
    applyPageScroll(scroll,saved<start-scroll.clientHeight+Math.min(bounds.height,44)||saved>start?start:saved);
}

export function createHistoryPageMemory({memory,getScope,page,field,prefix}){
    let scope,anchor='',suspended=false;
    const modal=()=>field(page==='images'?'imageLibrary':'comicLibrary');
    const scroll=()=>modal().querySelector('.studio-scroll');
    const container=()=>field(page==='images'?'history':'comicHistoryCards');
    const filter=()=>pageFilter(page,{scope:field(prefix+'Scope').value,favorite:field(prefix+'Favorites').checked});
    function save(){
        if(scope&&!suspended){
            const selective=!!field(prefix+'Search').value.trim();
            const viewport=scroll().getBoundingClientRect();
            const visible=[...container().children].find(card=>card.dataset.workId&&card.getBoundingClientRect().bottom>viewport.top);
            // Free-form search is transient, along with any position it narrows.
            memory.write(scope,page,{filter:filter(),top:selective?0:scroll().scrollTop,anchor:selective?'':anchor||visible?.dataset.workId});
        }
    }
    return {
        start(){
            scope=getScope();anchor='';suspended=true;
            const state=memory.read(scope,page),saved=pageFilter(page,state?.filter);
            field(prefix+'Scope').value=saved.scope;
            field(prefix+'Favorites').checked=saved.favorite;
            field(prefix+'Search').value='';
            return state;
        },
        selected(id){anchor=id||'';save();},
        restore(state,card){
            if(card){anchor=state.anchor;workAnchorScroll(scroll(),card,state.top);}
            else applyPageScroll(scroll(),state?.anchor?0:state?.top);
            suspended=false;
        },
        reset(){anchor='';suspended=false;applyPageScroll(scroll(),0);save();},
        save,
        close(){save();scope=undefined;anchor='';suspended=false;},
    };
}
