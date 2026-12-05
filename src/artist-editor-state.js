import {readArtistString} from './anime-art.js';

// A name is optional in the quick editor, while saved entries always have one.
export function artistEditorEntry({name,positive,negative,adaptive=false,template},fallbackName='我的画师串') {
    return {...readArtistString({name:typeof name==='string' && name.trim()?name:fallbackName,positive,negative}),
        mode:adaptive?'adaptive':'raw',...(template?{template}: {})};
}

// Existing entries keep their old mode; new/pasted/imported entries use raw text.
export function artistEditorAdaptive(saved,draft) {
    return draft ? draft.mode==='adaptive' : !!saved && saved.mode!=='raw';
}
