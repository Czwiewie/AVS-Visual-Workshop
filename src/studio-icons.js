const shapes={
    create:'<path d="m15 4 5 5-9 9-5 1 1-5Z"/><path d="m13 6 5 5M4 21h16"/>',
    styles:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4 2 2 0 0 1 1-4h3a3 3 0 0 0 3-3c0-4-4-7-9-7Z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="10" cy="6.8" r=".8"/><circle cx="15" cy="7" r=".8"/>',
    gallery:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.4"/><path d="m4 18 5-5 3 3 4-6 5 7"/>',
    settings:'<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h3m4 0h9"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
    draw:'<path d="M4 5h8M4 5v14h15v-7"/><path d="m16 3 5 5-9 9H7v-5Z"/>',
    comic:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 10h18M12 10v11M7 6h8"/>',
    poster:'<rect x="5" y="3" width="14" height="18" rx="1"/><circle cx="12" cy="9" r="2"/><path d="M8 17c0-4 8-4 8 0M8 19h8"/>',
    prompts:'<path d="M5 4h14M12 4v16M8 20h8M4 9V4m16 5V4"/>',
    tasks:'<rect x="5" y="4" width="15" height="17" rx="2"/><path d="M9 3h7v3H9zM8 11l1.5 1.5L12 10m2 2h3M8 16h2m4 0h3"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    play:'<path d="m9 5 11 7-11 7Z"/><path d="M4 5v14"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    back:'<path d="m10 5-7 7 7 7M3 12h18"/>',
    save:'<path d="M5 3h12l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8"/>',
    analyze:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
    refresh:'<path d="M20 8V3l-3 3a8 8 0 1 0 3 11M20 8h-5"/>',
    expression:'<circle cx="12" cy="12" r="9"/><path d="M8 10h.1m7.9 0h.1M8 15c2 2 6 2 8 0"/>',
    pose:'<circle cx="13" cy="5" r="2"/><path d="m11 9 4 2 4-3m-8 1-4 4-3-1m8-3 1 7 4 5m-4-5-5 5"/>',
    camera:'<path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="4"/>',
    environment:'<path d="m3 20 6-10 4 6 3-4 5 8ZM3 20h18"/><circle cx="17" cy="6" r="2"/>',
    lighting:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    outfit:'<path d="m8 3 4 2 4-2 5 5-4 3v10H7V11L3 8Z"/>',
    accessories:'<path d="m7 3-4 6 9 12 9-12-4-6ZM3 9h18M7 3l5 18 5-18"/>',
    hair:'<path d="M5 19V9a7 7 0 0 1 14 0v10M5 12c2-1 4-4 5-7 1 4 4 6 9 7M8 15c0 6 8 6 8 0"/>',
    materials:'<path d="m4 8 8-5 8 5-8 5ZM4 12l8 5 8-5M4 16l8 5 8-5"/>',
    props:'<path d="m3 7 9-4 9 4v12l-9 3-9-3ZM3 7l9 4 9-4M12 11v11M8 5l9 4"/>',
    style:'<path d="m16 3 5 5-10 10H6v-5Z"/><path d="M3 21h18M14 5l5 5"/>',
    composite:'<rect x="3" y="3" width="12" height="12" rx="2"/><path d="M18 8h3v13H8v-3M8 8h10v10H8Z"/>'
};
export function studioIcon(name){
    if(!Object.hasOwn(shapes,name))throw Error('Unknown studio icon: '+name);
    return '<svg xmlns="http://www.w3.org/2000/svg" class="studio-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shapes[name]+'</svg>';
}
export function studioIconUrl(name){return 'url("data:image/svg+xml,'+encodeURIComponent(studioIcon(name))+'")';}
