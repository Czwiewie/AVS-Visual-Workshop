const activationEvent = 'WORLD_INFO_ACTIVATED';
const supportedTypes = new Set(['normal', 'regenerate', 'swipe', 'continue']);
const markerPattern = /\[\[AVS:[^\[\]\r\n]{1,160}\]\]/gi;
const imagePattern = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const imageMarker = /\bdata-avs-art-id\s*=|\bavs-chat-inline-art\b/i;

export function supportsHostWorldInfo(context) {
    const emitter=context?.eventSource, events=context?.eventTypes;
    return typeof emitter?.on==='function'&&typeof (emitter.off??emitter.removeListener)==='function'&&
        [activationEvent,'GENERATION_STARTED','MESSAGE_RECEIVED','CHAT_CHANGED'].every(name=>!!events?.[name]);
}

export function stripWorkshopMarkers(value, preserveOffsets = false) {
    const blank = match => preserveOffsets ? match.replace(/[^\r\n]/g, ' ') : ' ';
    return String(value ?? '').replace(markerPattern, blank)
        .replace(imagePattern, match => imageMarker.test(match) ? blank(match) : match);
}

function chatScope(context) {
    const id = context?.chatId ?? context?.getCurrentChatId?.();
    if (!id) return '';
    return JSON.stringify(context.groupId ? ['group', context.groupId, id] : ['character', context.characterId, id]);
}

function parseTime(value) {
    if (value instanceof Date) return +value;
    return typeof value === 'number' ? value : Date.parse(value);
}

// ST 1.19.0 uses the filters as activation predicates on card filenames and tags.
export function worldInfoApplicability(entry) {
    const filter = entry?.characterFilter;
    if (!filter || typeof filter !== 'object') return undefined;
    const names = filter.names ?? [], tags = filter.tags ?? [];
    const valid = values => Array.isArray(values) && values.length <= 100 &&
        values.every(value => typeof value === 'string' && value.trim() && value.length <= 1000);
    if (!valid(names) || !valid(tags)) return {mode:'unknown',cardNames:[],tagIds:[]};
    if (!names.length && !tags.length) return undefined;
    return {mode:filter.isExclude === true ? 'exclude' : filter.isExclude === false || filter.isExclude === undefined ? 'include' : 'unknown',
        cardNames:[...new Set(names)],tagIds:[...new Set(tags)]};
}

function normalizeEntries(value) {
    if (!Array.isArray(value)) return [];
    const rows = new Map();
    for (const entry of value) {
        const world = entry?.world;
        const uid = entry?.uid;
        if (typeof world !== 'string' || !world.trim() || world.length > 512 ||
            !['number', 'string'].includes(typeof uid) || !/^\d+$/.test(String(uid))) continue;
        const id = 'book:' + world + '#' + uid;
        const keys = [entry.key, entry.keysecondary].flatMap(words => Array.isArray(words) ? words : [])
            .filter(key => typeof key === 'string');
        const decoratedKey = keys.some(key => stripWorkshopMarkers(key) !== key);
        const text = typeof entry.content === 'string' ? stripWorkshopMarkers(entry.content).trim() : '';
        const blocked = decoratedKey ? '来源含 AVS 激活标记，原生事件未指明实际触发词' :
            entry.disable || !text ? '来源停用或条目没有可用正文' : '';
        if (rows.size >= 1000) break;
        if (!rows.has(id)) rows.set(id, {
            id, world, uid: String(uid), title: String(entry.comment || '条目 '+uid).slice(0, 200),
            text: text.slice(0, 40000), blocked, applicability: worldInfoApplicability(entry),
        });
    }
    return [...rows.values()];
}

/** Observe ST's published event payload only. No prompt scan, model request, or host write. */
export function createHostWorldInfo(getContext, now = Date.now) {
    let emitter, types, pending, snapshots = new WeakMap();
    const clear = () => { pending = undefined; snapshots = new WeakMap(); };
    const ctx = () => { try { return getContext(); } catch { return undefined; } };
    const handlers = {
        GENERATION_STARTED: (type, _options, dryRun) => {
            pending = undefined;
            const context = ctx(), scope = chatScope(context);
            if (dryRun || !scope || !supportedTypes.has(type) || (context.groupId && context.characterId == null)) return;
            pending = {type, scope, started: now()};
        },
        [activationEvent]: entries => {
            const context = ctx();
            if (!pending || pending.scope !== chatScope(context)) return;
            // Multiple emissions have no public generation identifier. Leave attribution unavailable.
            if (pending.activation) { pending = undefined; return; }
            const rows = normalizeEntries(entries);
            if (rows.length) pending.activation = {rows, at: now(), floor: context.chat.length - 1};
        },
        MESSAGE_RECEIVED: (floor, type) => {
            const context = ctx(), current = pending;
            if (!current?.activation || current.scope !== chatScope(context)) return;
            const expectedType = current.type === 'regenerate' ? 'normal' : current.type;
            if (type !== current.type && type !== expectedType && !(current.type === 'continue' && type === 'appendFinal')) return;
            pending = undefined;
            const message = context.chat?.[floor];
            const expectedFloor = current.activation.floor + (['swipe', 'continue'].includes(current.type) ? 0 : 1);
            if (floor !== expectedFloor || floor !== context.chat.length - 1 || message?.is_user || message?.is_system || !message?.mes) return;
            const started = parseTime(message.gen_started);
            if (!Number.isFinite(started) || started < current.started - 120000 || started > current.activation.at) return;
            const swipe = message.swipe_id ?? 0;
            const versions = snapshots.get(message) ?? new Map();
            versions.set(swipe, {scope: current.scope, floor, raw: message.mes, rows: current.activation.rows});
            snapshots.set(message, versions);
        },
        CHAT_CHANGED: clear,
        WORLDINFO_SETTINGS_UPDATED: clear,
        WORLDINFO_UPDATED: clear,
        GENERATION_STOPPED: () => { pending = undefined; },
    };
    function dispose() {
        if (emitter) for (const [name, handler] of Object.entries(handlers)) {
            if (types[name]) (emitter.off ?? emitter.removeListener)?.call(emitter, types[name], handler);
        }
        emitter = undefined;
        clear();
    }
    function attach() {
        const current = ctx();
        const next = current?.eventSource, events = current?.eventTypes;
        if (!supportsHostWorldInfo(current)) return false;
        if (emitter === next) return true;
        dispose();
        emitter = next;
        types = events;
        for (const [name, handler] of Object.entries(handlers)) if (types[name]) emitter.on(types[name], handler);
        return true;
    }
    function read(context, source) {
        const available = attach();
        if (!available) return {state: 'unavailable'};
        const floor = source?.index, live = ctx();
        if (!Number.isInteger(floor) || floor < 0 || !chatScope(context) || chatScope(context) !== chatScope(live) ||
            context.chat?.[floor] !== live.chat?.[floor]) return {state: 'unbound'};
        const message = context.chat?.[floor], swipe = message?.swipe_id ?? 0;
        const row = message && snapshots.get(message)?.get(swipe);
        if (!row || row.floor !== floor || row.scope !== chatScope(context) || row.raw !== message.mes) return {state: 'unrecorded', floor};
        // The key also pins the exact swipe when a caller keeps a previous source snapshot.
        let key;
        try { key = JSON.parse(source.key); } catch { return {state: 'unbound'}; }
        if (!Array.isArray(key) || key[0] !== (context.groupId ?? null) ||
            (!context.groupId && key[1] !== (context.characterId ?? null)) ||
            key[2] !== (context.chatId || context.getCurrentChatId?.()) || key[3] !== floor || key[4] !== swipe) {
            return {state: 'unbound'};
        }
        return {state: 'captured', floor, swipe, rows: row.rows.map(entry => ({...entry,
            ...(entry.applicability&&{applicability:{...entry.applicability,
                cardNames:[...entry.applicability.cardNames],tagIds:[...entry.applicability.tagIds]}})}))};
    }
    return {attach, read, dispose};
}


// ST 1.19.0 exposes linked-book names from its own world-info module and
// loadWorldInfo from getContext(). Never consult similarly named window globals.
async function loadNativeBookSettings(){
    const location=new URL(import.meta.url);
    if(!['https:','http:'].includes(location.protocol)||
        !/\/scripts\/extensions\/(?:third-party\/)?[^/]+\/src\/[^/]+$/.test(location.pathname))
        throw Error('当前安装位置无法确认酒馆世界书模块。');
    const prefix=location.pathname.slice(0,location.pathname.lastIndexOf('/scripts/extensions/'));
    return import(new URL(prefix+'/scripts/world-info.js',location.origin).href);
}
export function nativeWorldBookReader(loadSettings=loadNativeBookSettings){
    return {
        async cardBooks(avatar){
            const {world_info}=await loadSettings();
            if(!world_info||typeof world_info!=='object')throw Error('酒馆没有返回附加世界书设置。');
            const stem=avatar?.replace(/\.[^/.]+$/,'');
            const row=stem&&Array.isArray(world_info.charLore)?world_info.charLore.find(entry=>entry.name===stem):null;
            return Array.isArray(row?.extraBooks)?[...row.extraBooks]:[];
        },
        async globalBooks(){
            const {selected_world_info}=await loadSettings();
            if(!Array.isArray(selected_world_info))throw Error('酒馆没有返回已启用的全局世界书。');
            return [...selected_world_info];
        }
    };
}
