import test from 'node:test';
import assert from 'node:assert/strict';
import { skinPreferences, withSkinPreferences } from '../src/shared/skin-preferences';
import { pick } from '../src/shared/lines';
import { Controller } from '../src/pet/controller';
import { IdleScheduler } from '../src/pet/idle';
import { SpriteRenderer } from '../src/pet/sprite/renderer';
import type { Settings, SkinInfo, SkinIdleBehavior } from '../src/shared/types';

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
