// 生成示例序列帧皮肤「团子」（skins/example-sprite），演示皮肤包的文件结构。
// 每一帧都是 400×400 的独立图片；你自己的皮肤用 PNG 即可。
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';

const root = new URL('../skins/example-sprite/', import.meta.url);
rmSync(new URL('actions/', root), { recursive: true, force: true });

const body = ({ sx = 1, sy = 1, dy = 0, eyes = 'open', blush = 0.5, mouth = 'smile', heart = 0, dx = 0 }) => {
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <ellipse cx="200" cy="382" rx="${120 * sx}" ry="12" fill="#7A5444" opacity=".15"/>
  <g transform="translate(${cx} 380) scale(${sx} ${sy}) translate(${-cx} -380)">
    <path d="M${cx - 130} 380 C${cx - 150} 250 ${cx - 90} 150 ${cx} 150 C${cx + 90} 150 ${cx + 150} 250 ${cx + 130} 380 Z" fill="#FFF3E2" stroke="#7A5444" stroke-width="8"/>
    <ellipse cx="${cx - 70}" cy="${cy + 8}" rx="22" ry="12" fill="#F7A3B2" opacity="${blush}"/>
    <ellipse cx="${cx + 70}" cy="${cy + 8}" rx="22" ry="12" fill="#F7A3B2" opacity="${blush}"/>
    ${eye(cx - 48)}${eye(cx + 48)}${m}
  </g>${h}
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
  // 探头：画成躲在右边缘后面（画布右边缘 = 屏幕边缘）
  peek: [{ dx: 150, dy: -20 }, { dx: 145, dy: -22 }],
};

for (const [name, frames] of Object.entries(actions)) {
  const dir = new URL(`actions/${name}/`, root);
  mkdirSync(dir, { recursive: true });
  frames.forEach((f, i) => writeFileSync(new URL(`${String(i + 1).padStart(3, '0')}.svg`, dir), body(f)));
}

writeFileSync(new URL('skin.json', root), JSON.stringify({
  name: '团子（示例皮肤）',
  author: 'daidai-pet',
  frameSize: [400, 400],
  displayWidth: 180,
  mirror: true,
  hitAreas: { head: [70, 150, 330, 280], body: [70, 280, 330, 390] },
  anchors: { bubble: [200, 140], bubbleSide: 'top', sign: [200, 300] },
  actions: { idle: { fps: 4 }, idle_2: { fps: 6 }, idle_3: { fps: 3, weight: 0.5 }, blink: { fps: 12 }, pat_head: { fps: 6 }, poke_body: { fps: 8 }, peek: { fps: 2 } },
  sounds: {},
}, null, 2) + '\n');
console.log('example skin written');
