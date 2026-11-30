// 功能栏的线条小图标（24×24，圆角描边）
const wrap = (body: string) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  snack: wrap('<path d="M3 12c3.2-4.2 8-5 12-2l4.5-3.2v10.4L15 14c-4 3-8.8 2.2-12-2z"/><circle cx="8" cy="11.2" r=".9" fill="currentColor"/>'),
  timer: wrap('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 1.8M9.5 3h5M19 6l1.5-1.5"/>'),
  hide: wrap('<path d="M19 3v18"/><path d="M19 8.5c-1.5-.9-3.2-1.5-5-1.5-3.6 0-6.6 2.2-8.5 5 1.9 2.8 4.9 5 8.5 5 1.8 0 3.5-.6 5-1.5"/><circle cx="12.5" cy="12" r="2.2"/>'),
  dnd: wrap('<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2z"/>'),
  settings: wrap('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  exit: wrap('<path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>'),
  fish: wrap('<path d="M3 12c3.2-4.2 8-5 12-2l4.5-3.2v10.4L15 14c-4 3-8.8 2.2-12-2z"/><circle cx="8" cy="11.2" r=".9" fill="currentColor"/>'),
  stick: wrap('<rect x="8.5" y="2.5" width="7" height="19" rx="2.5"/><path d="M8.5 9h7M8.5 12.5h7"/>'),
  cookie: wrap('<circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="9.5" r="1" fill="currentColor"/><circle cx="14.5" cy="9" r="1" fill="currentColor"/><circle cx="13" cy="14.5" r="1" fill="currentColor"/><circle cx="8.5" cy="14" r=".8" fill="currentColor"/>'),
  play: wrap('<circle cx="12" cy="12" r="8.5"/><path d="M5.5 8.5c4 .5 8.5 3.5 10.5 10.5M4 13.5c3.5 0 6.5 2 8.5 6.5M9.5 3.8c2 3 6 5.2 10.5 5"/>'),
  back: wrap('<path d="M14.5 6 8.5 12l6 6"/>'),
};
