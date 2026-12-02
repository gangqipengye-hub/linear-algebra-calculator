const drawings = {
 layout:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m0-10h12"/>',
 scan:'<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M3 12h18"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
 shield:'<path d="M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6l8-3z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.4 9a2.65 2.65 0 1 1 4.5 2c-1.1.8-1.9 1.2-1.9 2.6m0 3h.01"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
 chevRight:'<path d="m9 6 6 6-6 6"/>',chevDown:'<path d="m6 9 6 6 6-6"/>',
 book:'<path d="M3 5c4-1 6-1 9 1 3-2 5-2 9-1v13c-4-1-6-1-9 1-3-2-5-2-9-1zM12 6v13"/>',
 upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
 grid:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18m6-18v18"/>',
 text:'<path d="M4 7V5h16v2m-8-2v14m-4 0h8"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
 play:'<path d="m7 4 13 8-13 8z" fill="currentColor" stroke-width="0"/>',
 eraser:'<path d="M4 13 14 3l7 7-10 10H8l-4-4a2 2 0 0 1 0-3zM9 9l7 7m-5 4h10"/>',
 result:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2m4 0h2m-8 4h2m4 0h2"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
 trash:'<path d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14m-9 4v6m4-6v6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 more:'<circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/>',
 check:'<path d="m4 12 5 5 11-11"/>',crop:'<path d="M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13"/>',
 image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.6"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
 restore:'<path d="M3 5v5h5M3 10a9 9 0 1 1 1 8M12 7v5l3 2"/>', keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01m4 0h.01m4 0h.01m4 0h.01M6 12h.01m4 0h.01m4 0h.01m4 0h.01M7 15h10"/>'
};
export function icon(k){
  return '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(drawings[k]||"")+'</svg>';
}
export function hydrateIcons(){document.querySelectorAll("[data-icon]").forEach(e=>{e.innerHTML=icon(e.dataset.icon);});}
