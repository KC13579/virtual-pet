// 从默认皮肤的 SVG 里提取猫头，生成应用图标源文件 (app-icon.svg)
// 用法：node scripts/make-icon.mjs <输出路径>
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/pet/daidai/svg.ts', import.meta.url), 'utf8');
const vars = { OUT: '#7A5444', POINT: '#6B4A3A', POINT_DARK: '#5A3D30' };
let svg = src.slice(src.indexOf('`', src.indexOf('export const DAIDAI_SVG')) + 1);
svg = svg.slice(0, svg.indexOf('</svg>`') + 6).replace(/\$\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const defs = svg.slice(svg.indexOf('<defs>'), svg.indexOf('</defs>') + 7);
let head = svg.slice(svg.indexOf('<g class="dd-head">'), svg.indexOf('<!-- 前爪 -->'));
const drop = ['dd-eyes-happy', 'dd-eyes-closed', 'dd-eyes-squish', 'dd-mouth-open', 'dd-anger'];
for (const c of drop) head = head.replace(new RegExp(`<g class="${c}"[\\s\\S]*?</g>\\s*`, 'g'), (m) => {
  // 嵌套 g 的情况：mouth-open 里没有嵌套，eyes 组里都是 path，直接删
  return '';
});
head = head.replace(/<path class="dd-sweat"[^>]*\/>/, '');
const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
${defs}
<rect x="40" y="40" width="944" height="944" rx="220" fill="#FFE7D1"/>
<rect x="40" y="40" width="944" height="944" rx="220" fill="none" stroke="#F3C9A9" stroke-width="16"/>
<g transform="translate(512 560) scale(5.4) translate(-100 -78)">${head}</g></svg>`;
writeFileSync(process.argv[2] ?? 'app-icon.svg', out);
console.log('written');
