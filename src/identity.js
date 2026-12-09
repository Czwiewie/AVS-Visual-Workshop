export const aliasKey = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();

export function archiveScope(ctx) {
    const chat = ctx.chatId || ctx.getCurrentChatId?.();
    return chat ? JSON.stringify([ctx.groupId ?? null, ctx.characterId ?? null, chat]) : '';
}

export function publicSource(value) {
    if (!value) return '';
    let url;
    try { url = new URL(value); } catch { /* The input still needs to be corrected. */ }
    if (!['http:','https:'].includes(url?.protocol) || url.username || url.password) throw Error('原作来源须为有效的网页链接。');
    return url.href;
}

function aliasSpans(line, alias) {
    const plainWord = /^[a-z0-9][a-z0-9 ._'’-]*$/i.test(alias);
    const wordChar = /[a-z0-9_]/;
    const spans = [];
    for (let start = line.indexOf(alias); start !== -1; start = line.indexOf(alias,start + 1)) {
        const end = start + alias.length;
        if (plainWord && (wordChar.test(line[start-1] ?? '') || wordChar.test(line[end] ?? ''))) continue;
        spans.push({start,end});
    }
    return spans;
}

export function matchingCharacters(people, sentence, speaker = '') {
    const names = people.flatMap(person => {
        const identity = person.identity;
        return [...new Set([person.name,...(person.aliases ?? []),identity?.name,identity?.romanName,...(identity?.aliases ?? [])].map(aliasKey).filter(Boolean))]
            .map(name => ({id:person.id,name}));
    });
    const line = aliasKey(sentence);
    const mentioned = names.flatMap(({id,name}) => aliasSpans(line,name).map(span => ({id,...span})));
    const ids = new Set(mentioned.filter(({start,end}) => !mentioned.some(other =>
        other.start <= start && other.end >= end && (other.start < start || other.end > end))).map(({id}) => id));
    if (!ids.size && speaker) {
        for (const {id,name} of names) if (aliasKey(speaker) === name) ids.add(id);
    }
    return [...ids];
}

export function briefCastHints(brief) {
    return [brief?.characters,brief?.women,brief?.men].filter(Boolean);
}

export function prepareIdentityRoles(plan, looks, source, natural, brief) {
    const visible = source.selectedText ?? source.visualText ?? source.text;
    const explicitCast = briefCastHints(brief);
    if(Array.isArray(source.explicitCastIds)){
        const byId=new Map(looks.map(person=>[person.id,person]));
        for(const role of plan.characters){
            const reported=typeof role.archiveId==='string'?role.archiveId.trim():'';
            const excerpt=role.evidence||role.label||'';
            const supported=excerpt&&(visible.includes(excerpt)||explicitCast.some(text=>text.includes(excerpt)));
            const matched=supported?matchingCharacters(looks,excerpt):[];
            const person=reported?byId.get(reported):matched.length===1?byId.get(matched[0]):undefined;
            if(reported&&!person)throw Error('提示词返回了未提供的人物编号 '+reported+'。请重新编写或手动核对人物。');
            if(reported&&matched.length&&!matched.includes(reported))throw Error('提示词中的人物编号和正文证据对应不同角色，请重新核对。');
            if(person&&(matched.length===1||source.explicitCastIds.includes(person.id))){
                role.archiveId=person.id;role.label=person.name;
            }else if(reported){
                // Unverified IDs must not authorize an album, redraw, costume or portrait.
                delete role.archiveId;
            }
        }
    }
    const people = looks.filter(person => person.identity?.type === 'fan');
    const verified = new Set();
    for (const role of plan.characters) {
        if (role.identityOverride === 'replace') continue;
        const person = people.find(candidate => candidate.id === role.archiveId);
        const quote = role.evidence;
        if (!person || verified.has(person.id) || !quote) continue;
        const fromReply = visible.includes(quote);
        if (!fromReply && !explicitCast.some(text=>text.includes(quote))) continue;
        const matches = matchingCharacters(looks,quote,fromReply ? source.speaker : '');
        if (matches.length !== 1 || matches[0] !== person.id) continue;
        verified.add(person.id);
        role.identity = person.identity;
        role.label = person.name;
        role.fandomSource = person.identity.source;
        const localChange = role.identityOverride === 'appearance' || (role.appearanceChange && visible.includes(role.appearanceChange));
        role.useReferenceImage = !localChange;
        if (plan.shot) {
            const {name,romanName,work,features,tags} = person.identity;
            role.drawIdentity = {name,romanName,work,features,tags};
            role.appearanceChanged = !!localChange;
        } else {
            const original = role.positive;
            const prefixed = identityCaption(person.identity,original,natural,localChange);
            role.identityBase = {original,prefixed};
            role.positive = prefixed;
        }
    }
    return plan;
}

export function identityCaption(identity, positive, natural, localChange = false) {
    const {name,romanName,work,features,tags} = identity;
    const who = (romanName || name) + ' (' + work + ')';
    if (!natural) return [who.toLowerCase(), localChange ? '' : tags || features, positive].filter(Boolean).join(', ');
    return ['Portray ' + who + '.', !localChange && features && 'Character identity cues: ' + features,
        'The selected scene determines any changes to appearance, apparel, pose and setting. ' + positive].filter(Boolean).join(' ');
}
