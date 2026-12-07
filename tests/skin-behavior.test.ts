import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveIdleBehavior, resolveSkin, resolveSkinExtra, skinPreferences, withSkinPreferences } from '../src/shared/skin-preferences';
import { pick } from '../src/shared/lines';
import { Controller } from '../src/pet/controller';
import { IdleScheduler } from '../src/pet/idle';
import { SpriteRenderer } from '../src/pet/sprite/renderer';
import type { Settings, SkinExtra, SkinInfo, SkinIdleBehavior } from '../src/shared/types';

const settings = { skinPreferences: {}, name: '胖胖' } as Settings;
const skin = {
  id: '/old/pangpang', preferenceKey: 'pangpang', defaultAddress: '姐姐', frameSize: [400, 400], displayWidth: 220,
  forms: [
    { id: 'companion', label: '陪伴', actions: {}, inputReactions: { keyboard: null, mouse: null } },
    { id: 'keyboard', label: '键鼠', actions: { idle: 'keyboard_idle', blink: 'keyboard_blink' },
      inputReactions: { keyboard: { action: 'typing', overlay: null }, mouse: { action: 'mousing', overlay: null } } },
  ],
  actions: Object.fromEntries(['idle','idle_cozy','blink','keyboard_idle','keyboard_blink','typing','mousing','beg_snack','pat_head'].map((a) =>
    [a, { frames: [`/${a}/001.png`, `/${a}/002.png`], fps: 4, loop: ['idle','idle_cozy','keyboard_idle','typing','mousing'].includes(a), sheet: null }])),
  inputReactions: { keyboard: null, mouse: null },
} as unknown as SkinInfo;

test('称呼和形态默认值、保存、移动路径、各皮肤隔离', () => {
  assert.deepEqual(skinPreferences(settings, skin), { address: '姐姐', form: 'companion' });
  const saved = withSkinPreferences(settings, skin, { address: '哥哥', form: 'keyboard' });
  assert.deepEqual(skinPreferences(saved, { ...skin, id: '/moved/pangpang' }), { address: '哥哥', form: 'keyboard' });
  assert.deepEqual(skinPreferences(saved, { ...skin, preferenceKey: 'another' }), { address: '姐姐', form: 'companion' });
  assert.deepEqual(settings.skinPreferences, {});
  const invalid = withSkinPreferences(settings, skin, { form: 'removed', address: 'invalid' as '姐姐' });
  assert.deepEqual(skinPreferences(invalid, skin), { address: '姐姐', form: 'companion' });
});

test('台词替换包括哥哥/姐姐，空台词安全，名字不作为第二次模板解析', () => {
  assert.equal(pick(['{address}，要吃零食！'], '胖胖', '哥哥'), '哥哥，要吃零食！');
  assert.equal(pick(['{name}喜欢{address}'], '胖胖', '姐姐'), '胖胖喜欢姐姐');
  assert.equal(pick([], '胖胖'), '');
  assert.equal(pick(['{name}喜欢{address}'], '{address}', '姐姐'), '{address}喜欢姐姐');
});

const greet: SkinExtra = {
  id: 'greet', label: '打招呼', icon: '/paw.png', action: 'wave_hi', bubble: ['基础台词'],
  addressVariants: {
    姐姐: { action: 'wave_hi', label: '和姐姐挥手', icon: '/wave.png', bubble: ['{address}好呀～'] },
    哥哥: { action: 'high_five', label: '和哥哥击掌', icon: '/five.png', bubble: ['{address}，击个掌！'] },
  },
};

test('称呼切换同时更新互动动作、图标、名称和台词，旧皮肤及基础配置不变', () => {
  const sister = resolveSkinExtra(greet, '姐姐');
  const brother = resolveSkinExtra(greet, '哥哥');
  assert.equal(sister.action, 'wave_hi');
  assert.equal(brother.action, 'high_five');
  assert.equal(brother.label, '和哥哥击掌');
  assert.equal(brother.icon, '/five.png');
  assert.equal(pick(brother.bubble, '团子', '哥哥'), '哥哥，击个掌！');
  assert.equal(greet.action, 'wave_hi');
  assert.equal(greet.label, '打招呼');
  assert.equal(resolveSkinExtra(greet, '你'), greet);
  const noOverride = { ...greet, addressVariants: { 哥哥: { action: 'high_five', label: null, icon: null, bubble: [] } } };
  assert.deepEqual(resolveSkinExtra(noOverride, '哥哥').bubble, []);
  assert.equal(resolveSkinExtra(noOverride, '哥哥').label, '打招呼');
  assert.equal(resolveSkinExtra(noOverride, '哥哥').icon, '/paw.png');
  const old = { ...greet, addressVariants: undefined };
  assert.equal(resolveSkinExtra(old, '哥哥'), old);
});

class Element {
  children: Element[] = [];
  style: Record<string,string> = {};
  src = '';
  className = '';
  draggable = false;
  classList = { toggle() {} };
  append(...els: Element[]) { this.children.push(...els); }
  appendChild(el: Element) { this.children.push(el); }
  remove() {}
  decode() { return Promise.resolve(); }
}
function browser(t: any) {
  t.mock.timers.enable({ apis: ['setTimeout','setInterval','Date'], now: 100000 });
  t.mock.method(globalThis, 'setTimeout', globalThis.setTimeout);
  (globalThis as any).window = globalThis;
  (globalThis as any).__TAURI_INTERNALS__ = { convertFileSrc: (p: string) => p };
  (globalThis as any).document = { createElement: () => new Element() };
  (globalThis as any).Image = Element;
  t.after(() => { delete (globalThis as any).window; delete (globalThis as any).document; delete (globalThis as any).Image; });
}
const src = (r: SpriteRenderer) => ((r.el as unknown as Element).children[0]).src;

test('双形态待机、眨眼映射和输入监听，副动作结束后恢复当前形态', (t) => {
  browser(t);
  const r = new SpriteRenderer(skin, 'keyboard');
  assert.equal(r.inputReactions.keyboard?.action, 'typing');
  assert.equal(r.play('idle'), null);
  assert.match(src(r), /keyboard_idle/);
  t.mock.timers.tick(12000);
  assert.match(src(r), /keyboard_idle/);
  r.blink();
  assert.match(src(r), /keyboard_blink/);
  t.mock.timers.tick(500);
  assert.match(src(r), /keyboard_idle/);
  r.play('beg_snack');
  assert.match(src(r), /beg_snack/);
  r.play('idle');
  assert.match(src(r), /keyboard_idle/);
  r.setForm('companion');
  assert.equal(r.inputReactions.keyboard, null);
  assert.doesNotMatch(src(r), /keyboard_/);
  r.destroy();
});

test('loopFrom：循环动作第一遍完整播放，之后只重复后半段', (t) => {
  browser(t);
  const r = new SpriteRenderer({ ...skin, actions: { ...skin.actions, sleep: {
    frames: ['/sleep/1.png', '/sleep/2.png', '/sleep/3.png', '/sleep/4.png'], fps: 4, loop: true, loopFrom: 3, sheet: null,
  } } } as unknown as SkinInfo, 'companion');
  assert.equal(r.play('sleep'), null);
  assert.match(src(r), /sleep\/1.png/);
  const seen: string[] = [];
  for (let k = 0; k < 7; k++) { t.mock.timers.tick(250); seen.push(src(r).replace(/\D/g, '')); }
  assert.deepEqual(seen, ['2', '3', '4', '3', '4', '3', '4']);
  r.destroy();
});

test('眨眼期间切换形态或销毁，不会被旧定时器复活', (t) => {
  browser(t);
  const r = new SpriteRenderer(skin, 'keyboard');
  r.play('idle'); r.blink(); r.setForm('companion');
  t.mock.timers.tick(1000);
  assert.doesNotMatch(src(r), /keyboard_/);
  r.blink(); const before = src(r); r.destroy();
  t.mock.timers.tick(1000);
  assert.equal(src(r), before);
});

function fakeRenderer() {
  const played: string[] = [];
  return { played, has: (a: string) => ['idle','beg_snack','pat_head'].includes(a),
    play: (a: string) => { played.push(a); return a === 'idle' ? null : 500; }, blink() {} } as any;
}
test('随机专属动作有气泡、冷却、暂停；提醒和睡眠不会被打断', (t) => {
  browser(t);
  t.mock.method(Math, 'random', () => 0);
  const r = fakeRenderer(), ctl = new Controller(r);
  let bubbles = 0;
  const behaviors: SkinIdleBehavior[] = [{ action:'beg_snack', bubble:['{address}，要吃零食！'], weight:1, cooldownMs:60000 }];
  const idle = new IdleScheduler(ctl, () => r, () => behaviors, () => bubbles++);
  idle.start(); t.mock.timers.tick(39999);
  assert.equal(bubbles,0);
  t.mock.timers.tick(1);
  assert.equal(bubbles,1); assert.equal(ctl.currentAction,'beg_snack');
  t.mock.timers.tick(500); t.mock.timers.tick(39500);
  assert.equal(bubbles,1);
  idle.paused = true; t.mock.timers.tick(80000); assert.equal(bubbles,1);
  idle.paused = false;
  const held=ctl.request({ action:'pat_head',priority:80,hold:true });
  t.mock.timers.tick(40000); assert.equal(bubbles,1); held.release();
  ctl.setBase('sleep'); t.mock.timers.tick(40000); assert.equal(bubbles,1);
  ctl.setBase('idle'); t.mock.timers.tick(40000); assert.equal(bubbles,2);
  idle.stop();
});

test('随机互动在40–50秒的区间内触发，不会提前出现', (t) => {
  browser(t);
  t.mock.method(Math, 'random', () => 0.9);
  const r = fakeRenderer(), ctl = new Controller(r);
  let triggered = 0;
  const b = { action: 'beg_snack', bubble: [], weight: 1, cooldownMs: 8000 };
  const idle = new IdleScheduler(ctl, () => r, () => [b], () => triggered++);
  idle.start();
  t.mock.timers.tick(48999);
  assert.equal(triggered, 0);
  t.mock.timers.tick(1);
  assert.equal(triggered, 1);
  idle.stop();
});

test('随机互动实时读取称呼分支，哥哥不会触发姐姐专属的动作，并保留各动作冷却', (t) => {
  browser(t);
  t.mock.method(Math, 'random', () => 0);
  let address = '姐姐';
  const started: string[] = [];
  const r = { has: (a: string) => ['wave_hi', 'high_five'].includes(a),
    play: (a: string) => a === 'idle' ? null : 500, blink() {} } as any;
  const ctl = new Controller(r);
  const behavior: SkinIdleBehavior = { action: greet.action, bubble: greet.bubble,
    weight: 1, cooldownMs: 180000, addressVariants: greet.addressVariants };
  const idle = new IdleScheduler(ctl, () => r, () => [resolveIdleBehavior(behavior, address)],
    (b) => started.push(b.action));
  idle.start();
  t.mock.timers.tick(40000);
  assert.equal(ctl.currentAction, 'wave_hi');
  t.mock.timers.tick(500);
  address = '哥哥';
  t.mock.timers.tick(39500);
  assert.equal(ctl.currentAction, 'high_five');
  t.mock.timers.tick(40000);
  assert.deepEqual(started, ['wave_hi', 'high_five']);
  address = '姐姐';
  t.mock.timers.tick(40000);
  assert.deepEqual(started, ['wave_hi', 'high_five']);
  idle.stop();
});

test('皮肤换位置后按标识或文件夹名找回，不会误选别的皮肤', () => {
  const at = (id: string, preferenceKey: string, errors: string[] = []) => ({ ...skin, id, preferenceKey, errors }) as SkinInfo;
  const old = 'C:\\App\\skins\\cat', moved = at('C:\\Users\\me\\skins\\cat', 'cat'), dog = at('C:\\App\\skins\\dog', 'dog');
  const find = (s: { skin: string; skinKey?: string }, list: SkinInfo[]) => resolveSkin(s, list)?.id;
  // 路径有效时只看路径，哪怕记下的标识已经过时
  assert.equal(find({ skin: dog.id, skinKey: 'cat' }, [moved, dog]), dog.id);
  // 路径失效：按标识；改了文件夹名也能找到
  assert.equal(find({ skin: old, skinKey: 'cat' }, [dog, moved]), moved.id);
  assert.equal(find({ skin: old, skinKey: 'cat' }, [dog, at('/new/kitty', 'cat')]), '/new/kitty');
  // 有标识但皮肤已删除：不因为文件夹同名而换成别的皮肤
  assert.equal(find({ skin: old, skinKey: 'cat' }, [at('/x/cat', 'other')]), undefined);
  // 旧设置没有标识 / 皮肤没写 preferenceKey：按文件夹名，正反斜杠都行，重名不猜
  assert.equal(find({ skin: old }, [dog, moved]), moved.id);
  assert.equal(find({ skin: old, skinKey: old }, [dog, at('/x/Cat', '/x/Cat')]), '/x/Cat');
  assert.equal(find({ skin: old }, [moved, at('/x/cat', 'cat2')]), undefined);
  // 选中的那份损坏时，用同一皮肤的完好副本；默认形象不受影响
  assert.equal(find({ skin: old, skinKey: 'cat' }, [at(old, old, ['坏了']), moved]), moved.id);
  assert.equal(find({ skin: 'default', skinKey: 'cat' }, [moved]), undefined);
});

test('换肤时单次动作的结束时间按新资源计算，提醒仍保持直到确认', (t) => {
  browser(t);
  const r=fakeRenderer(), ctl=new Controller(r);
  ctl.request({action:'beg_snack',priority:20});
  t.mock.timers.tick(400);
  ctl.setRenderer(r); t.mock.timers.tick(100);
  assert.equal(ctl.currentAction,'beg_snack');
  t.mock.timers.tick(400); assert.equal(ctl.currentAction,'idle');
  const held=ctl.request({action:'pat_head',priority:80,hold:true});
  ctl.setRenderer(r);t.mock.timers.tick(10000);
  assert.equal(ctl.currentAction,'pat_head');held.release();
  assert.equal(ctl.currentAction,'idle');
});

test('免打扰：正在播和排队的动作都收到结束通知，期间请求被丢弃，结束后恢复', async (t) => {
  browser(t);
  const r = fakeRenderer(), ctl = new Controller(r);
  let paused = 0;
  r.pause = () => paused++;
  const ended: string[] = [];
  ctl.request({ action: 'remind', priority: 80, hold: true, queueable: true, onEnd: () => ended.push('current') });
  ctl.request({ action: 'eat_meal', priority: 60, queueable: true, onEnd: () => ended.push('queued') });
  ctl.suspend();
  assert.deepEqual(ended, ['current', 'queued']);
  assert.equal(paused, 1);
  assert.equal(ctl.busy, false);

  const before = r.played.length;
  let started = false;
  ctl.request({ action: 'pat_head', priority: 100, onStart: () => (started = true), onEnd: () => ended.push('dropped') });
  ctl.setBase('peek');
  t.mock.timers.tick(60000);
  await Promise.resolve();
  assert.equal(started, false);
  assert.equal(ended.at(-1), 'dropped');
  assert.equal(r.played.length, before);

  // 免打扰期间换皮肤：新皮肤也保持暂停
  const next = fakeRenderer();
  next.pause = () => paused++;
  ctl.setRenderer(next);
  assert.equal(paused, 2);
  assert.deepEqual(next.played, []);

  ctl.resume();
  assert.deepEqual(next.played, ['peek']);
  ctl.request({ action: 'pat_head', priority: 40 });
  assert.equal(ctl.currentAction, 'pat_head');
});

test('免打扰：没有任何改动的皮肤也能暂停、停帧并恢复，形态不变', (t) => {
  browser(t);
  const r = new SpriteRenderer(skin, 'keyboard');
  r.play('idle');
  r.blink();
  r.pause();
  const frozen = src(r);
  t.mock.timers.tick(60000);
  assert.equal(src(r), frozen);
  // 没有 wave_bye 的皮肤：告别动作按现有规则落到 idle
  r.play('wave_bye');
  assert.match(src(r), /keyboard_idle/);
  r.pause();
  r.play('idle');
  assert.match(src(r), /keyboard_idle/);
  const first = src(r);
  t.mock.timers.tick(300);
  assert.notEqual(src(r), first);
  r.destroy();
});
