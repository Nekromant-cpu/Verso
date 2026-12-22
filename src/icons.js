const paths = {
  cards:'<rect x="7" y="6" width="14" height="15" rx="2.8"/><path d="M3 16 1.8 5a2 2 0 0 1 1.8-2.2l10.2-1.1A2 2 0 0 1 16 3"/><path d="M11 11h6m-6 4h4"/>',
  book:'<path d="M12 6C9 4 5 3.5 2 4.5v14c3-1 7-.5 10 1.5 3-2 7-2.5 10-1.5v-14C19 3.5 15 4 12 6v14"/>',
  chart:'<path d="M4 20v-6m7.8 6V4M20 20V9" stroke-width="2.7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  share:'<path d="M12 15V2m-5 5 5-5 5 5M5 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1"/>',
  download:'<path d="M12 2v13m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  gear:'<path d="m9.2 4 .6-2h4.4l.6 2 2.4 1.4 2.1-.4 2.2 3.8-1.4 1.6v3.2l1.4 1.6-2.2 3.8-2.1-.4-2.4 1.4-.6 2H9.8l-.6-2-2.4-1.4-2.1.4-2.2-3.8 1.4-1.6v-3.2L2.5 8.8 4.7 5l2.1.4Z"/><circle cx="12" cy="12" r="3.3"/>',
  folder:'<path d="M3 18V6a2 2 0 0 1 2-2h5l2.5 3H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  left:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  right:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  swap:'<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
  smart:'<path d="M10 4c1.4 6.7 2.3 7.6 8.7 9-6.4 1.4-7.3 2.3-8.7 9-1.4-6.7-2.3-7.6-8-9 5.7-1.4 6.6-2.3 8-9ZM19 2v6m-3-3h6"/>',
  shuffle:'<path d="M3 6h2.5c5.5 0 7 12 13 12H21m-3.5-3.5L21 18l-3.5 3.5M3 18h2.5c2.2 0 3.2-1.5 4.3-3m4.5-6C15.5 7.3 16.7 6 18.5 6H21m-3.5-3.5L21 6l-3.5 3.5"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  star:'<path d="M12 2 15 8.35l7 .98-5.06 4.95 1.2 7L12 18l-6.14 3.28 1.2-7L2 9.33l7-.98Z"/>',
  edit:'<path d="m15 5 4 4M3 21l4.8-.8L21 7a2.8 2.8 0 0 0 0-4 2.8 2.8 0 0 0-4 0L3.8 16.2Z"/>',
  volume:'<path d="M11 4 5.7 9H2.5v6h3.2l5.3 5ZM15.2 8.6a5 5 0 0 1 0 6.8M18.5 5.5a9.3 9.3 0 0 1 0 13"/>',
  rotate:'<path d="M3 11a9 9 0 0 1 15-5l3 3m0-6v6h-6M21 13a9 9 0 0 1-15 5l-3-3m0 6v-6h6"/>',
  flip:'<rect x="7.5" y="2.5" width="9" height="19" rx="1.8"/><path d="M5 8.5c-2 .6-3.5 1.7-3.5 3 0 2.2 4.5 4 10.5 4 5.6 0 10.5-1.8 10.5-4 0-1.3-1.5-2.4-3.5-3M10 12.5l3 3-3 3"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  check:'<path d="m4 12 5 5 11-11"/>',
  hint:'<path d="M9 17c0-2-4-4-4-8a7 7 0 0 1 14 0c0 4-4 6-4 8ZM10 21h4"/>',
  search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  trash:'<path d="M3 6h18m-12 0V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7"/>',
  dots:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>',
  keyboard:'<rect x="1.5" y="5" width="21" height="14" rx="2"/><path d="M5 9h.1M9.5 9h.1M14 9h.1M18.5 9h.1M5 12h.1M9.5 12h.1M14 12h.1M18.5 12h.1M8 15h8"/>',
  layers:'<path d="M2 7.5 12 2l10 5.5L12 13ZM2 12l10 5.5L22 12M2 16.5 12 22l10-5.5"/>',
  play:'<path d="M6 3.5v17L20 12Z" fill="currentColor"/>'
};
function icon(name,size=20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
const logo = `@@LOGO@@`;
