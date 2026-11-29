// 将审核通过的私有美术资源整理成可加载的皮肤；不上传私人美术。
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(project, 'skins/private/pangpang');
const art = join(project, 'skins/private/pangpang-art-review');
const source = existsSync(join(art, 'actions')) ? art : root;
if (!existsSync(join(source, 'actions/idle/001.png'))) {
  throw new Error('找不到胖胖美术资源，请先把审核包放到 skins/private/pangpang-art-review/，或安装已有的 pangpang 皮肤文件夹。');
}
mkdirSync(root, { recursive: true });
if (source !== root) {
  for (const name of ['actions', 'icons', 'preview.png', 'preview-keyboard.png']) {
    cpSync(join(source, name), join(root, name), { recursive: true });
  }
}
const looping = new Set(['idle', 'idle_cozy', 'idle_curious', 'sleep', 'lifted', 'peek', 'run', 'talk', 'remind', 'keyboard_idle', 'typing', 'mousing']);
const actions = {};
for (const name of readdirSync(join(root, 'actions'))) {
  const files = readdirSync(join(root, 'actions', name)).filter((f) => f.endsWith('.png'));
  if (!files.length) throw new Error(`动作 ${name} 没有 PNG 帧`);
  for (const file of files) {
    const data = readFileSync(join(root, 'actions', name, file));
    if (data.readUInt32BE(16) !== 400 || data.readUInt32BE(20) !== 400 || data[25] !== 6) {
      throw new Error(`动作 ${name}/${file} 不是 400×400 透明 PNG`);
    }
  }
  const isIdle = name === 'idle' || name.startsWith('idle_') || name === 'keyboard_idle';
  const fps = isIdle ? 0.5 : name.includes('blink') ? 12 : name === 'sleep' ? 0.8 : name === 'typing' || name === 'run' ? 6 :
    name.startsWith('snack') || ['eat_meal', 'drink', 'beg_snack', 'ask_pat', 'give_gift'].includes(name) ? 1.6 :
    name === 'jump_back' ? 6 : 2.5;
  actions[name] = { fps, loop: looping.has(name), ...(name === 'idle' ? { weight: 5 } : name.startsWith('idle_') ? { weight: 0.5 } : {}) };
}
const extra = (action, label, bubble) => ({ id: action, label, icon: `icons/${action}.png`, action, bubble });
const interactions = [
  extra('beg_snack', '讨零食', ['{address}，要吃零食！']),
  extra('play_yarn', '玩毛线球', ['这个毛线球归胖胖啦～', '{address}，来陪我玩呀！']),
  extra('ask_pat', '求摸摸', ['{address}，摸摸胖胖嘛～', '最喜欢{address}的摸摸啦～']),
  extra('hug_heart', '抱心心', ['送给{address}一颗小心心～']),
  extra('knead', '踩奶', ['软乎乎的，踩一踩～', '陪着{address}，好安心～']),
  extra('give_gift', '送小礼物', ['{address}，这是胖胖给你的礼物！']),
];
const skin = {
  name: '胖胖 · 桌面小窝', author: 'Ken · AI-assisted artwork', preferenceKey: 'pangpang',
  frameSize: [400, 400], displayWidth: 220, mirror: true,
  hitAreas: { head: [55, 70, 345, 240], body: [50, 240, 355, 365], peek: [205, 40, 400, 350] },
  anchors: { bubble: [200, 65], bubbleSide: 'top', sign: [200, 282] },
  ownerAddress: true, defaultAddress: '姐姐',
  interactions,
  snacks: [
    extra('snack_milk', '喝奶奶', ['咕嘟咕嘟～谢谢{address}！']),
    extra('snack_strawberry', '小草莓', ['酸酸甜甜！分给{address}一口～']),
    extra('snack_pudding', '小布丁', ['软软甜甜，胖胖喜欢！', '谢谢{address}的小布丁～']),
  ],
  hideDefaultSnacks: false,
  idleBehaviors: interactions.map((it, i) => ({
    action: it.action, bubble: it.bubble, weight: [3, 4, 3, 1.2, 2, 0.8][i],
    cooldown: [90000, 45000, 65000, 90000, 60000, 180000][i],
  })),
  forms: [
    { id: 'companion', label: '陪伴形态', icon: 'icons/paw.png', actions: {} },
    {
      id: 'keyboard', label: '键鼠形态', icon: 'icons/keyboard.png',
      actions: { idle: 'keyboard_idle', blink: 'keyboard_blink' },
      inputReactions: { keyboard: { action: 'typing', hold: 650 }, mouse: { action: 'mousing', hold: 450 } },
    },
  ],
  actions, sounds: {},
};
writeFileSync(join(root, 'skin.json'), JSON.stringify(skin, null, 2) + '\n');
writeFileSync(join(root, 'README.md'), `# 胖胖 · 桌面小窝

需要支持 forms / idleBehaviors / ownerAddress 的新版呆呆桌宠。

设置 → 皮肤 → 选择「胖胖 · 桌面小窝」。陪伴设置中选择哥哥或姐姐；
鼠标悬浮在胖胖身上，点击侧边栏的形态按钮，可以一键切换陪伴／键鼠形态。
无键鼠形态关闭输入监听，键鼠形态响应打字和鼠标点击。
互动菜单有讨零食、玩毛线球、求摸摸、抱心心、踩奶、送礼物；
它们也会随机出现，有冷却时间。投食菜单另有奶、草莓、布丁。
空闲时约每40–50秒尝试一次随机动作，待机动画每8秒一轮，起伏幅度更轻。
玩耍、吃饭、睡觉时暂时收起键鼠，结束后自动恢复选择的形态。

所有标准动作和四向探头帧均已包含；图片为400×400透明PNG。
这是私人非商业美术包，请勿随公共代码仓库上传。
`);
console.log(`胖胖皮肤已准备：${Object.keys(actions).length} 组动作，2 种形态，6 个专属互动，3 种额外零食。`);
if (process.argv.includes('--bundle')) {
  const config = join(project, 'skins/private/pangpang-bundle.json');
  const defaults = join(project, 'skins/private/pangpang-defaults.json');
  writeFileSync(defaults, JSON.stringify({ name: '胖胖', preferenceKey: 'pangpang' }));
  writeFileSync(config, JSON.stringify({
    bundle: { resources: { [root + '/']: 'skins/pangpang/', [defaults]: 'skins/defaults.json' } },
  }, null, 2));
  const args = [join(project, 'node_modules/@tauri-apps/cli/tauri.js'), 'build', '--config', config];
  if (process.platform === 'darwin') args.push('--bundles', 'app');
  const result = spawnSync(process.execPath, args, { cwd: project, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
