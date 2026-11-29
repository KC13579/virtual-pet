// 生成示例序列帧皮肤「团子」（skins/example-sprite），演示皮肤包的文件结构。
// 每一帧都是 400×400 的独立图片；你自己的皮肤用 PNG 即可。
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';

const root = new URL('../skins/example-sprite/', import.meta.url);
rmSync(new URL('actions/', root), { recursive: true, force: true });
rmSync(new URL('icons/', root), { recursive: true, force: true });
rmSync(new URL('overlays/', root), { recursive: true, force: true });

const body = ({ sx = 1, sy = 1, dy = 0, eyes = 'open', blush = 0.5, mouth = 'smile', heart = 0, dx = 0, berry = 0 }) => {
  const cx = 200 + dx, cy = 290 + dy;
  const eye = (x) =>
    eyes === 'open'
      ? `<ellipse cx="${x}" cy="${cy - 30}" rx="13" ry="16" fill="#3A2A22"/><circle cx="${x - 4}" cy="${cy - 36}" r="5" fill="#fff"/>`
      : eyes === 'closed'
        ? `<path d="M${x - 14} ${cy - 30} Q${x} ${cy - 20} ${x + 14} ${cy - 30}" stroke="#3A2A22" stroke-width="6" fill="none" stroke-linecap="round"/>`
        : `<path d="M${x - 14} ${cy - 24} Q${x} ${cy - 42} ${x + 14} ${cy - 24}" stroke="#3A2A22" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  const m = mouth === 'open'
    ? `<ellipse cx="${cx}" cy="${cy}" rx="10" ry="12" fill="#D4697A" stroke="#3A2A22" stroke-width="4"/>`
    : `<path d="M${cx - 14} ${cy - 4} Q${cx - 7} ${cy + 6} ${cx} ${cy - 4} Q${cx + 7} ${cy + 6} ${cx + 14} ${cy - 4}" stroke="#3A2A22" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  const h = heart
    ? `<path transform="translate(${cx + 90} ${cy - 150 - heart * 20}) scale(2.4)" d="M0 3 C0 -2 -7 -2 -7 3 C-7 7 0 11 0 12.5 C0 11 7 7 7 3 C7 -2 0 -2 0 3Z" fill="#F7899E" opacity="${1 - heart * 0.3}"/>`
    : '';
  // 草莓：berry = 1 完整，越小表示被吃掉越多
  const b = berry
    ? `<g transform="translate(${cx} ${cy + 40}) scale(${berry})">
        <path d="M0 -28 C24 -28 30 -6 22 12 C14 28 4 34 0 36 C-4 34 -14 28 -22 12 C-30 -6 -24 -28 0 -28Z" fill="#F0606E" stroke="#7A5444" stroke-width="5"/>
        <path d="M-14 -30 L0 -20 L14 -30 L6 -38 L0 -30 L-6 -38Z" fill="#7CC07A" stroke="#4E8A4C" stroke-width="3" stroke-linejoin="round"/>
        <g fill="#FFE7A0"><circle cx="-10" cy="-6" r="2.5"/><circle cx="8" cy="-10" r="2.5"/><circle cx="0" cy="8" r="2.5"/><circle cx="12" cy="10" r="2.5"/><circle cx="-12" cy="14" r="2.5"/></g>
      </g>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <ellipse cx="200" cy="382" rx="${120 * sx}" ry="12" fill="#7A5444" opacity=".15"/>
  <g transform="translate(${cx} 380) scale(${sx} ${sy}) translate(${-cx} -380)">
    <path d="M${cx - 130} 380 C${cx - 150} 250 ${cx - 90} 150 ${cx} 150 C${cx + 90} 150 ${cx + 150} 250 ${cx + 130} 380 Z" fill="#FFF3E2" stroke="#7A5444" stroke-width="8"/>
    <ellipse cx="${cx - 70}" cy="${cy + 8}" rx="22" ry="12" fill="#F7A3B2" opacity="${blush}"/>
    <ellipse cx="${cx + 70}" cy="${cy + 8}" rx="22" ry="12" fill="#F7A3B2" opacity="${blush}"/>
    ${eye(cx - 48)}${eye(cx + 48)}${m}
  </g>${b}${h}
</svg>`;
};

const actions = {
  idle: [{}, { sy: 0.99, sx: 1.01 }, { sy: 0.98, sx: 1.02, dy: 2 }, { sy: 0.99, sx: 1.01 }],
  // 待机变体：idle_2（左右晃晃）、idle_3（眯眼发呆）。程序每次待机会随机挑一个
  idle_2: [{ dx: -6 }, { dx: -3, sy: 0.99 }, { dx: 0 }, { dx: 3, sy: 0.99 }, { dx: 6 }, { dx: 3, sy: 0.99 }, { dx: 0 }, { dx: -3, sy: 0.99 }],
  idle_3: [{ eyes: 'happy', blush: 0.7 }, { eyes: 'happy', blush: 0.75, sy: 0.99, sx: 1.01 }, { eyes: 'happy', blush: 0.8, sy: 0.98, sx: 1.02 }, { eyes: 'happy', blush: 0.75, sy: 0.99, sx: 1.01 }],
  blink: [{ eyes: 'closed' }, { eyes: 'closed' }, {}],
  pat_head: [{ eyes: 'happy', sy: 0.94, sx: 1.05, dy: 6, blush: 0.9 }, { eyes: 'happy', blush: 0.9, heart: 0.1 },
    { eyes: 'happy', sy: 0.95, sx: 1.04, dy: 5, blush: 0.9, heart: 0.5 }, { eyes: 'happy', blush: 0.8, heart: 1 }],
  poke_body: [{ eyes: 'closed', mouth: 'open', sx: 1.08, sy: 0.9 }, { mouth: 'open', sx: 0.95, sy: 1.06 }, { sx: 1.03, sy: 0.97 }, {}],
  // 专属互动「转圈圈」：在 skin.json 的 interactions 里引用
  spin: [{ sx: 1 }, { sx: 0.6, eyes: 'happy' }, { sx: 0.15, eyes: 'happy' }, { sx: 0.6, eyes: 'happy', dy: -10 }, { sx: 1, eyes: 'happy', dy: -16 },
    { sx: 0.6, eyes: 'happy', dy: -10 }, { sx: 0.15, eyes: 'happy' }, { sx: 0.6, eyes: 'happy' }, { sx: 1, eyes: 'happy', heart: 0.3 }, { eyes: 'happy', heart: 0.8 }],
  // 专属零食「草莓」：在 skin.json 的 snacks 里引用
  snack_strawberry: [{ berry: 1, mouth: 'open' }, { berry: 0.95, eyes: 'happy', sy: 0.97, dy: 4 }, { berry: 0.75, eyes: 'happy', mouth: 'open' },
    { berry: 0.75, eyes: 'happy', sy: 0.97, dy: 4 }, { berry: 0.5, eyes: 'happy', mouth: 'open' }, { berry: 0.3, eyes: 'happy', sy: 0.97, dy: 4 },
    { eyes: 'happy', blush: 0.9, heart: 0.2 }, { eyes: 'happy', blush: 0.9, heart: 0.7 }],
  // 探头：画成躲在右边缘后面（画布右边缘 = 屏幕边缘）
  peek: [{ dx: 150, dy: -20 }, { dx: 145, dy: -22 }],
};

for (const [name, frames] of Object.entries(actions)) {
  const dir = new URL(`actions/${name}/`, root);
  mkdirSync(dir, { recursive: true });
  frames.forEach((f, i) => writeFileSync(new URL(`${String(i + 1).padStart(3, '0')}.svg`, dir), body(f)));
}

// 功能栏按钮图标（24×24 左右的小图即可，png / webp / svg 都行）
mkdirSync(new URL('icons/', root), { recursive: true });
writeFileSync(new URL('icons/spin.svg', root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#8A6552" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M17 2.5v4h4"/><circle cx="12" cy="12" r="2" fill="#F7A3B2" stroke="none"/></svg>\n`);
writeFileSync(new URL('icons/strawberry.svg', root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 7c4.5 0 6 3.5 4.6 7-1.2 3.2-3.4 5.6-4.6 6.5-1.2-.9-3.4-3.3-4.6-6.5C6 10.5 7.5 7 12 7z" fill="#F0606E" stroke="#8A6552" stroke-width="1.6"/><path d="M8.5 6.5 12 8.5l3.5-2-1.5-2.5-2 1.5-2-1.5z" fill="#7CC07A" stroke="#4E8A4C" stroke-width="1.2" stroke-linejoin="round"/><g fill="#FFE7A0"><circle cx="10" cy="11.5" r=".9"/><circle cx="14" cy="11" r=".9"/><circle cx="12" cy="14.5" r=".9"/></g></svg>\n`);

// 键盘 / 鼠标反应的叠加图：和帧一样是 400×400 的透明画布，只画「亮起来」的部分
mkdirSync(new URL('overlays/', root), { recursive: true });
const keys = [];
for (let r = 0; r < 3; r++) {
  for (let c = 0; c < 8; c++) {
    const hue = ['#FFB3C1', '#FFD59E', '#B8E6C9', '#B5D8FF'][(r + c) % 4];
    keys.push(`<rect x="${58 + c * 17}" y="${340 + r * 13}" width="13" height="9" rx="2.5" fill="${hue}"/>`);
  }
}
writeFileSync(new URL('overlays/keyboard_lit.svg', root), `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <defs><filter id="glow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="6"/></filter></defs>
  <rect x="44" y="328" width="168" height="56" rx="10" fill="#FFE7A0" opacity=".7" filter="url(#glow)"/>
  <rect x="50" y="332" width="156" height="50" rx="9" fill="#FFF8EC" stroke="#7A5444" stroke-width="5"/>
  ${keys.join('')}
</svg>\n`);
writeFileSync(new URL('overlays/mouse_lit.svg', root), `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <defs><filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="7"/></filter></defs>
  <ellipse cx="318" cy="356" rx="30" ry="36" fill="#B5D8FF" opacity=".8" filter="url(#glow)"/>
  <rect x="294" y="324" width="48" height="62" rx="24" fill="#FFF8EC" stroke="#7A5444" stroke-width="5"/>
  <path d="M318 324 V350 M294 350 H342" stroke="#7A5444" stroke-width="4"/>
  <path d="M297 348 V340 A21 21 0 0 1 315 327 V348 Z" fill="#9CCBFF"/>
</svg>\n`);

writeFileSync(new URL('skin.json', root), JSON.stringify({
  name: '团子（示例皮肤）',
  author: 'daidai-pet',
  frameSize: [400, 400],
  displayWidth: 180,
  mirror: true,
  hitAreas: { head: [70, 150, 330, 280], body: [70, 280, 330, 390] },
  anchors: { bubble: [200, 140], bubbleSide: 'top', sign: [200, 300] },
  // 专属互动：显示在功能栏「互动」里
  interactions: [
    { id: 'spin', label: '转圈圈', icon: 'icons/spin.svg', action: 'spin', bubble: ['转呀转～', '{name}转晕啦～'] },
  ],
  // 额外零食：显示在功能栏「投食」里，排在内置零食后面
  snacks: [
    { id: 'strawberry', label: '草莓', icon: 'icons/strawberry.svg', action: 'snack_strawberry', bubble: ['草莓！酸酸甜甜～'] },
  ],
  hideDefaultSnacks: false,
  // 用户敲键盘 / 点鼠标时的反应：叠加一张「亮起来」的图（也可以用 action 播放动作）
  inputReactions: {
    keyboard: { overlay: 'overlays/keyboard_lit.svg', hold: 150 },
    mouse: { overlay: 'overlays/mouse_lit.svg', hold: 200 },
  },
  actions: { spin: { fps: 10 }, snack_strawberry: { fps: 5 }, idle: { fps: 4 }, idle_2: { fps: 6 }, idle_3: { fps: 3, weight: 0.5 }, blink: { fps: 12 }, pat_head: { fps: 6 }, poke_body: { fps: 8 }, peek: { fps: 2 } },
  sounds: {},
}, null, 2) + '\n');
console.log('example skin written');
