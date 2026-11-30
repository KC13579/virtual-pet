// 桌宠主窗口：把渲染器、动作状态机、功能栏、气泡、提醒、作息串起来
import {
  availableMonitors,
  currentMonitor,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  primaryMonitor,
  type Monitor,
} from '@tauri-apps/api/window';
import { convertFileSrc } from '@tauri-apps/api/core';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { PRIORITY, type AnyAction } from './actions';
import { Controller, type ActionHandle } from './controller';
import { DaidaiRenderer } from './daidai/renderer';
import { IdleScheduler } from './idle';
import type { PetRenderer } from './renderer';
import { SpriteRenderer } from './sprite/renderer';
import { audio } from '../services/audio';
import { ReminderService } from '../services/reminders';
import { checkRoutine } from '../services/routine';
import { api, on } from '../shared/ipc';
import { LINES, pick } from '../shared/lines';
import { loadPetState, loadSettings, savePetState, saveSettings } from '../shared/store';
import { preferenceKey, resolveIdleBehavior, resolveSkin, resolveSkinExtra, skinPreferences, withSkinPreferences } from '../shared/skin-preferences';
import type { InputKind, PetState, Settings, SkinExtra } from '../shared/types';
import { Bubble } from '../ui/bubble';
import { ICONS } from '../ui/icons';
import { Toolbar, type ToolbarItem } from '../ui/toolbar';
import '../styles/pet.css';

type Mode = 'normal' | 'peek';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const SLEEP_AFTER = 300; // 无操作 5 分钟后睡觉（秒）

function workArea(m: Monitor) {
  const wa = m.workArea ?? { position: m.position, size: m.size };
  return { x: wa.position.x, y: wa.position.y, w: wa.size.width, h: wa.size.height };
}

export async function startPet() {
  const win = getCurrentWindow();
  let settings: Settings = await loadSettings();
  const pstate: PetState = await loadPetState();

  // ---------- DOM ----------
  const app = document.getElementById('app')!;
  app.innerHTML = `
    <div id="stage">
      <div class="pet-slot">
        <div class="pet-flip"><div class="pet-breathe"></div></div>
        <div class="sign-text"></div>
        <div class="pet-hitbox hit"></div>
      </div>
    </div>
    <button class="dnd-dot" aria-label="结束免打扰" title="结束免打扰"></button>`;
  const stage = document.getElementById('stage')!;
  const slot = stage.querySelector<HTMLDivElement>('.pet-slot')!;
  const flip = stage.querySelector<HTMLDivElement>('.pet-flip')!;
  const breathe = stage.querySelector<HTMLDivElement>('.pet-breathe')!;
  const signText = stage.querySelector<HTMLDivElement>('.sign-text')!;
  const hitbox = stage.querySelector<HTMLDivElement>('.pet-hitbox')!;

  // ---------- 状态 ----------
  let renderer: PetRenderer = await createRenderer(settings);
  breathe.appendChild(renderer.el);
  const ctl = new Controller(renderer);
  const idle = new IdleScheduler(ctl, () => renderer,
    () => (skinInfo()?.idleBehaviors ?? []).map((b) => resolveIdleBehavior(b, address())), (b) => {
    if (b.bubble.length) bubble.show(line(b.bubble), { duration: 3500 });
  });
  function skinInfo() { return renderer instanceof SpriteRenderer ? renderer.skin : null; }
  function address() {
    const info = skinInfo();
    return info?.ownerAddress ? skinPreferences(settings, info).address : '你';
  }
  const line = (lines: string[]) => pick(lines, settings.name, address());
  let mode: Mode = 'normal';
  let side: 'left' | 'right' = 'right';
  let peekOut = false;
  let sleeping = false;
  let dragging = false;
  /** 免打扰：桌宠完全隐藏，只剩托盘图标和系统通知 */
  let dnd = false;
  let exiting = false;
  /** 缩成小圆点之前的窗口位置；null 表示没有在显示小圆点 */
  let dotHome: { x: number; y: number } | null = null;
  let programmaticMove = false;
  let stageW = 340;
  let stageH = 330;
  let slotPos = { x: 70, y: 120, flipped: false };

  const toolbar = new Toolbar(stage);
  const bubble = new Bubble(
    stage,
    () => {
      const a = renderer.anchors().bubble;
      const ax = slotPos.flipped ? renderer.width - a.x : a.x;
      let s = a.side;
      if (slotPos.flipped && s !== 'top') s = s === 'left' ? 'right' : 'left';
      return { x: slotPos.x + ax, y: slotPos.y + a.y, side: s };
    },
    () => ({ w: stageW, h: stageH }),
  );
  bubble.onChange = () => syncHits();
  // 猫咪滑动（探头 / 回来）结束后，重新上报可点击区域，否则点击区域会停在滑动前的位置
  slot.addEventListener('transitionend', () => syncHits());

  // ---------- 布局与点击区域 ----------
  function layout() {
    stageW = Math.max(340, Math.round(renderer.width + 140));
    stageH = Math.max(330, Math.round(renderer.height + 130));
    stage.style.width = `${stageW}px`;
    stage.style.height = `${stageH}px`;
    stage.style.transform = `scale(${settings.scale})`;

    const w = renderer.width;
    const h = renderer.height;
    let x = (stageW - w) / 2;
    const y = stageH - h - 8;
    let flipped = false;
    if (mode === 'peek') {
      if (side === 'right') x = peekOut ? stageW - w - 6 : stageW - w + renderer.peekOffset;
      else {
        x = peekOut ? 6 : -renderer.peekOffset;
        flipped = canMirror();
      }
    }
    slotPos = { x, y, flipped };
    slot.style.width = `${w}px`;
    slot.style.height = `${h}px`;
    slot.style.left = `${x}px`;
    slot.style.top = `${y}px`;
    flip.style.transform = flipped ? 'scaleX(-1)' : '';

    const hb = renderer.hitBox();
    hitbox.style.left = `${flipped ? w - hb.x - hb.w : hb.x}px`;
    hitbox.style.top = `${hb.y}px`;
    hitbox.style.width = `${hb.w}px`;
    hitbox.style.height = `${hb.h}px`;

    const sa = renderer.anchors().sign;
    signText.classList.toggle('sprite-sign', renderer instanceof SpriteRenderer);
    signText.style.left = `${flipped ? w - sa.x : sa.x}px`;
    signText.style.top = `${sa.y}px`;
    if (bubble.visible) bubble.position();
    syncHits();
  }

  function canMirror() {
    return !(renderer instanceof SpriteRenderer) || (renderer as SpriteRenderer & { skinMirror?: boolean }).skinMirror !== false;
  }

  async function applyWindowSize() {
    if (dotHome) return; // 窗口正缩成小圆点，结束免打扰时再恢复大小
    await win.setSize(new LogicalSize(Math.ceil(stageW * settings.scale), Math.ceil(stageH * settings.scale)));
  }

  let hitsQueued = false;
  function syncHits() {
    if (hitsQueued) return;
    hitsQueued = true;
    requestAnimationFrame(() => {
      hitsQueued = false;
      const rects = [...stage.querySelectorAll<HTMLElement>('.hit')]
        .filter((el) => !el.classList.contains('bubble') || bubble.interactive)
        .filter((el) => !el.classList.contains('toolbar') || toolbar.visible)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height };
        });
      api.setHitRects(rects);
    });
  }

  // ---------- 窗口位置 ----------
  async function monitorFor(x: number, y: number): Promise<Monitor | null> {
    const list = await availableMonitors();
    return (
      list.find((m) => {
        const a = workArea(m);
        return x >= a.x - 10 && x < a.x + a.w && y >= a.y - 10 && y < a.y + a.h;
      }) ?? null
    );
  }

  async function currentArea() {
    const m = (await currentMonitor()) ?? (await primaryMonitor());
    return m ? workArea(m) : { x: 0, y: 0, w: 1440, h: 900 };
  }

  function animateTo(x: number, y: number, ms: number) {
    return new Promise<void>(async (resolve) => {
      programmaticMove = true;
      const from = await win.outerPosition();
      const t0 = performance.now();
      const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        const k = ease(t);
        win.setPosition(new PhysicalPosition(Math.round(from.x + (x - from.x) * k), Math.round(from.y + (y - from.y) * k)));
        if (t < 1) requestAnimationFrame(step);
        else {
          setTimeout(() => (programmaticMove = false), 250);
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  async function savePosition() {
    const p = await win.outerPosition();
    pstate.pos = { x: p.x, y: p.y };
    await savePetState(pstate);
  }

  async function placeInitially() {
    await applyWindowSize();
    const size = await win.outerSize();
    let target = pstate.pos;
    if (target && !(await monitorFor(target.x + size.width / 2, target.y + size.height / 2))) target = undefined;
    if (!target) {
      const a = await currentArea();
      target = { x: a.x + a.w - size.width - 40, y: a.y + a.h - size.height };
    }
    programmaticMove = true;
    await win.setPosition(new PhysicalPosition(target.x, target.y));
    setTimeout(() => (programmaticMove = false), 300);
    if (pstate.hidden) {
      const m = await monitorFor(target.x + size.width / 2, target.y + size.height / 2);
      const a = m ? workArea(m) : await currentArea();
      side = pstate.hidden;
      const x = side === 'right' ? a.x + a.w - size.width : a.x;
      await win.setPosition(new PhysicalPosition(x, target.y));
      setMode('peek');
    }
  }

  // ---------- 模式：正常 / 探头 ----------
  function setMode(m: Mode) {
    mode = m;
    stage.classList.toggle('peeking', m === 'peek');
    ctl.setBase(m === 'peek' ? 'peek' : sleeping ? 'sleep' : 'idle');
    api.setInteraction(m === 'peek', false);
    if (m === 'peek') hideToolbar();
    layout();
  }

  async function hidePet() {
    if (mode === 'peek') return;
    hideToolbar();
    bubble.hide();
    if (sleeping) setSleeping(false);
    const pos = await win.outerPosition();
    const size = await win.outerSize();
    const a = await currentArea();
    side = pos.x + size.width / 2 < a.x + a.w / 2 ? 'left' : 'right';
    pstate.restorePos = { x: pos.x, y: pos.y };
    const tx = side === 'right' ? a.x + a.w - size.width : a.x;
    const ty = clamp(pos.y, a.y, a.y + a.h - size.height);
    const run = ctl.request({ action: 'run', priority: PRIORITY.exit - 1, hold: true });
    flip.style.transform = side === 'left' ? 'scaleX(-1)' : '';
    await animateTo(tx, ty, Math.min(900, 250 + Math.abs(tx - pos.x) * 0.5));
    run.release();
    setMode('peek');
    pstate.hidden = side;
    pstate.pos = { x: tx, y: ty };
    await savePetState(pstate);
  }

  async function unhidePet() {
    if (mode !== 'peek') return;
    peekOut = false;
    setMode('normal');
    ctl.request({ action: 'jump_back', priority: PRIORITY.interact + 5 });
    const size = await win.outerSize();
    const a = await currentArea();
    const back = pstate.restorePos ?? {
      x: side === 'right' ? a.x + a.w - size.width - 160 : a.x + 160,
      y: (await win.outerPosition()).y,
    };
    await animateTo(clamp(back.x, a.x, a.x + a.w - size.width), clamp(back.y, a.y, a.y + a.h - size.height), 450);
    pstate.hidden = null;
    await savePosition();
    bubble.show(pick(LINES.back, settings.name), { duration: 1800 });
  }

  // ---------- 睡觉 ----------
  function setSleeping(v: boolean) {
    if (sleeping === v) return;
    sleeping = v;
    stage.classList.toggle('sleeping', v);
    if (mode === 'normal') ctl.setBase(v ? 'sleep' : 'idle');
  }
  function wakeUp() {
    if (!sleeping) return;
    setSleeping(false);
    ctl.request({ action: 'wake', priority: PRIORITY.wake });
    if (Math.random() < 0.5) bubble.show(pick(LINES.wake, settings.name), { duration: 1800 });
  }

  // ---------- 功能栏 ----------
  let exitArmed = false;
  let exitTimer = 0;
  /** 当前皮肤提供的专属互动 / 零食（默认呆呆没有） */
  function skinExtras() {
    const info = renderer instanceof SpriteRenderer ? renderer.skin : null;
    return {
      interactions: info?.interactions ?? [],
      snacks: info?.snacks ?? [],
      hideDefaultSnacks: info?.hideDefaultSnacks ?? false,
    };
  }
  const extraIcon = (path: string | null, fallback: string) =>
    path ? `<img class="tb-img" src="${convertFileSrc(path)}" alt="" draggable="false" />` : fallback;
  const backItem = (): ToolbarItem => ({ id: 'back', label: '返回', icon: ICONS.back, onClick: () => setToolbarItems(mainItems()) });

  function mainItems(): ToolbarItem[] {
    const items: ToolbarItem[] = [
      { id: 'snack', label: '投食', icon: ICONS.snack, onClick: () => setToolbarItems(snackItems()) },
    ];
    if (skinExtras().interactions.length) {
      items.push({ id: 'play', label: '互动', icon: ICONS.play, onClick: () => setToolbarItems(interactionItems()) });
    }
    const info = skinInfo();
    if (info && info.forms.length > 1) {
      const current = skinPreferences(settings, info).form;
      const next = info.forms[(info.forms.findIndex((f) => f.id === current) + 1) % info.forms.length];
      items.push({
        id: 'form',
        label: `切换至${next.label}`,
        icon: extraIcon(next.icon, ICONS.play),
        onClick: () => changeForm(next.id),
      });
    }
    items.push(
      { id: 'timer', label: '计时提醒', icon: ICONS.timer, onClick: () => api.openPanel('reminders') },
      { id: 'hide', label: '躲起来', icon: ICONS.hide, onClick: () => hidePet() },
      { id: 'dnd', label: '免打扰', icon: ICONS.dnd, onClick: () => enterDnd() },
      { id: 'settings', label: '设置', icon: ICONS.settings, onClick: () => api.openPanel('settings') },
      { id: 'exit', label: '退出', icon: ICONS.exit, onClick: () => onExitClick() },
    );
    return items;
  }

  function snackItems(): ToolbarItem[] {
    const ex = skinExtras();
    const builtIn: ToolbarItem[] = [
      { id: 'fish', label: '小鱼干', icon: ICONS.fish, onClick: () => feed('snack_fish', LINES.snack_fish) },
      { id: 'stick', label: '猫条', icon: ICONS.stick, onClick: () => feed('snack_stick', LINES.snack_stick) },
      { id: 'cookie', label: '小饼干', icon: ICONS.cookie, onClick: () => feed('snack_cookie', LINES.snack_cookie) },
    ];
    const custom: ToolbarItem[] = ex.snacks.map((base) => {
      const sn = resolveSkinExtra(base, address());
      return {
        id: `skin-snack-${sn.id}`,
        label: sn.label,
        icon: extraIcon(sn.icon, ICONS.snack),
        onClick: () => {
          const current = resolveSkinExtra(base, address());
          feed(current.action, current.bubble);
        },
      };
    });
    // 皮肤要求隐藏内置零食时，只有在它自己提供了零食的情况下才隐藏
    const base = ex.hideDefaultSnacks && custom.length ? [] : builtIn;
    return [...base, ...custom, backItem()];
  }

  function interactionItems(): ToolbarItem[] {
    return [
      ...skinExtras().interactions.map((base) => {
        const it = resolveSkinExtra(base, address());
        return {
          id: `skin-play-${it.id}`,
          label: it.label,
          icon: extraIcon(it.icon, ICONS.play),
          onClick: () => playInteraction(resolveSkinExtra(base, address())),
        };
      }),
      backItem(),
    ];
  }

  async function changeForm(form: string) {
    const info = skinInfo();
    if (!info) return;
    try {
      // 从磁盘重新读取，避免覆盖设置窗口刚修改的名字、称呼等选项。
      const fresh = await loadSettings();
      if (fresh.skin !== settings.skin) return;
      await saveSettings(withSkinPreferences(fresh, info, { form }));
    } catch (error) {
      api.log(`切换形态失败：${error}`);
      if (!ctl.busy) bubble.show('没有保存成功，请再试一次～');
    }
  }

  /** 换按钮列表；功能栏开着时重新摆放位置（列表长短会变） */
  function setToolbarItems(items: ToolbarItem[]) {
    toolbar.setItems(items);
    if (toolbar.visible) {
      placeToolbar(toolbar.side);
      syncHits();
    }
  }

  function placeToolbar(s: 'left' | 'right') {
    const tbH = toolbar.el.offsetHeight || 210;
    const top = clamp(slotPos.y + renderer.height / 2 - tbH / 2, 4, stageH - tbH - 4);
    const x = s === 'left' ? Math.max(6, slotPos.x - 58) : Math.min(stageW - 52, slotPos.x + renderer.width + 10);
    toolbar.show(s, top, x);
  }

  function playInteraction(it: SkinExtra) {
    setToolbarItems(mainItems());
    if (sleeping) setSleeping(false);
    ctl.request({
      action: it.action,
      priority: PRIORITY.interact + 2,
      onStart: () => {
        if (it.bubble.length) bubble.show(line(it.bubble), { duration: 3000 });
        audio.play('meow');
      },
    });
  }

  toolbar.setItems(mainItems());
  toolbar.el.classList.add('hit');

  let toolbarArea = { x: 0, y: 0, w: 1440 };
  async function refreshArea() {
    const a = await currentArea();
    toolbarArea = { x: a.x, y: a.y, w: a.w };
  }

  async function showToolbar() {
    if (mode !== 'normal' || dragging || dnd) return;
    const pos = await win.outerPosition();
    const size = await win.outerSize();
    const centerX = pos.x + size.width / 2;
    // 猫在屏幕右半边 → 功能栏在左边
    const s: 'left' | 'right' = centerX > toolbarArea.x + toolbarArea.w / 2 ? 'left' : 'right';
    placeToolbar(s);
    idle.paused = true;
    syncHits();
  }

  function hideToolbar() {
    if (!toolbar.visible) return;
    toolbar.hide();
    toolbar.setItems(mainItems());
    exitArmed = false;
    idle.paused = false;
    syncHits();
  }

  function onExitClick() {
    if (!exitArmed) {
      exitArmed = true;
      toolbar.setConfirm('exit', '真的要走吗？');
      clearTimeout(exitTimer);
      exitTimer = window.setTimeout(() => {
        exitArmed = false;
        toolbar.setConfirm('exit', null);
      }, 3000);
      return;
    }
    doExit();
  }

  async function doExit() {
    if (exiting) return;
    exiting = true;
    hideToolbar();
    idle.stop();
    if (mode === 'peek') { peekOut = true; layout(); }
    ctl.request({ action: 'wave_bye', priority: PRIORITY.exit, hold: true });
    bubble.show(pick(LINES.bye, settings.name), { sticky: true });
    audio.play('bye');
    await sleep(1800);
    stage.classList.add('leaving');
    await sleep(480);
    await api.quit();
  }

  // ---------- 投食 ----------
  let feeds: number[] = [];
  /** 投喂：内置零食和皮肤提供的零食都走这里，共用「吃太多会饱」的规则 */
  function feed(action: AnyAction, lines: string[]) {
    setToolbarItems(mainItems());
    if (sleeping) setSleeping(false);
    const now = Date.now();
    feeds = feeds.filter((t) => now - t < 120_000);
    if (feeds.length >= 3) {
      ctl.request({ action: 'full', priority: PRIORITY.snack, onStart: () => bubble.show(pick(LINES.full, settings.name)) });
      return;
    }
    ctl.request({
      action,
      priority: PRIORITY.snack,
      onStart: () => {
        feeds.push(Date.now());
        if (lines.length) bubble.show(line(lines), { duration: 3000 });
        audio.play('snack');
      },
      onEnd: () => renderer.fx('hearts'),
    });
  }

  // ---------- 点击与拖动 ----------
  let down: { x: number; y: number } | null = null;
  let clicks: number[] = [];
  let lifted: ActionHandle | null = null;
  let dragEndTimer = 0;

  hitbox.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || dnd) return;
    down = { x: e.screenX, y: e.screenY };
  });
  hitbox.addEventListener('pointermove', (e) => {
    if (!down || dragging) return;
    if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) {
      down = null;
      beginDrag();
    }
  });
  hitbox.addEventListener('pointerup', (e) => {
    if (down && !dragging) onPetClick(e);
    down = null;
  });

  /** 探头时被拖出来：直接恢复正常形态，跟着鼠标走 */
  function leavePeekByDrag() {
    if (mode !== 'peek') return;
    peekOut = false;
    pstate.hidden = null;
    setMode('normal');
    bubble.show(pick(LINES.back, settings.name), { duration: 1600 });
  }

  function beginDrag() {
    leavePeekByDrag();
    dragging = true;
    hideToolbar();
    if (sleeping) setSleeping(false);
    api.setInteraction(false, true);
    lifted ??= ctl.request({ action: 'lifted', priority: PRIORITY.drag, hold: true });
    win.startDragging().finally(() => scheduleDragEnd(500));
  }
  function scheduleDragEnd(ms: number) {
    clearTimeout(dragEndTimer);
    dragEndTimer = window.setTimeout(endDrag, ms);
  }
  function endDrag() {
    if (!dragging) return;
    dragging = false;
    lifted?.release();
    lifted = null;
    api.setInteraction(mode === 'peek', false);
    savePosition();
    refreshArea();
  }
  win.onMoved(() => {
    if (programmaticMove || dnd) return;
    if (!dragging) {
      leavePeekByDrag();
      dragging = true;
      hideToolbar();
      lifted ??= ctl.request({ action: 'lifted', priority: PRIORITY.drag, hold: true });
    }
    scheduleDragEnd(400);
  });

  function onPetClick(e: PointerEvent) {
    if (mode === 'peek') {
      unhidePet();
      return;
    }
    if (ctl.currentAction === 'remind' || exiting) return;
    const now = Date.now();
    clicks = clicks.filter((t) => now - t < 2000);
    clicks.push(now);
    if (clicks.length >= 5) {
      clicks = [];
      ctl.request({
        action: 'angry',
        priority: PRIORITY.interact + 1,
        onStart: () => bubble.show(pick(LINES.angry, settings.name), { duration: 2000 }),
        onEnd: () => bubble.show(pick(LINES.calmDown, settings.name), { duration: 1600 }),
      });
      audio.play('angry');
      return;
    }
    if (sleeping) {
      wakeUp();
      return;
    }
    const r = slot.getBoundingClientRect();
    const k = settings.scale;
    let lx = (e.clientX - r.left) / k;
    const ly = (e.clientY - r.top) / k;
    if (slotPos.flipped) lx = renderer.width - lx;
    const zone = renderer.hitZone(lx, ly);
    ctl.request({ action: zone === 'head' ? 'pat_head' : 'poke_body', priority: PRIORITY.interact });
    audio.play(zone === 'head' ? 'purr' : 'meow');
    if (Math.random() < 0.4) bubble.show(pick(zone === 'head' ? LINES.pat : LINES.poke, settings.name), { duration: 1600 });
  }

  // ---------- 鼠标位置（来自 Rust）：悬浮、眼睛跟随 ----------
  let hoverTimer = 0;
  let leaveTimer = 0;
  let lastRetreat = 0;
  const inRect = (x: number, y: number, r: DOMRect, pad = 0) =>
    x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;

  on<{ x: number; y: number; inside: boolean }>('cursor', ({ x, y, inside }) => {
    if (dnd) return;
    const pr = slot.getBoundingClientRect();
    const k = settings.scale;
    // 眼睛跟随
    if (inside || mode === 'peek') {
      const cx = pr.left + pr.width / 2;
      const cy = pr.top + pr.height * 0.43;
      let dx = clamp((x - cx) / (170 * k), -1, 1);
      const dy = clamp((y - cy) / (150 * k), -1, 1);
      if (slotPos.flipped) dx = -dx;
      renderer.look(dx, dy);
    } else renderer.look(0, 0);

    const hb = hitbox.getBoundingClientRect();
    const overPet = inside && inRect(x, y, hb);
    if (overPet && sleeping) wakeUp();

    // 探头时鼠标靠近：缩回去一点
    if (mode === 'peek' && !ctl.busy && !peekOut) {
      const d = Math.hypot(x - (hb.left + hb.width / 2), y - (hb.top + hb.height / 2));
      if (d < 120 * k && Date.now() - lastRetreat > 4000) {
        lastRetreat = Date.now();
        ctl.request({ action: 'peek_retreat', priority: PRIORITY.interact });
      }
    }

    if (mode !== 'normal' || dragging) return;
    const overBar = toolbar.visible && inRect(x, y, toolbar.el.getBoundingClientRect(), 10 * k);
    if (overPet && !toolbar.visible) {
      if (!hoverTimer) hoverTimer = window.setTimeout(() => { hoverTimer = 0; showToolbar(); }, 300);
    } else if (!overPet) {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
    }
    if (toolbar.visible) {
      if (overPet || overBar) {
        clearTimeout(leaveTimer);
        leaveTimer = 0;
      } else if (!leaveTimer) {
        leaveTimer = window.setTimeout(() => { leaveTimer = 0; hideToolbar(); }, 600);
      }
    }
  });

  // ---------- 提醒 ----------
  async function notify(title: string, body: string) {
    try {
      let ok = await isPermissionGranted();
      if (!ok) ok = (await requestPermission()) === 'granted';
      if (ok) sendNotification({ title, body });
    } catch {
      /* 某些环境不支持系统通知，忽略 */
    }
  }

  const reminders = new ReminderService(async (title) => {
    if (dnd) {
      // 免打扰：桌宠不出现、不出声，只发系统通知
      notify(`${settings.name}提醒你`, title);
      return;
    }
    audio.play('remind');
    let shown = false;
    const visible = await win.isVisible();
    let notified = mode === 'peek' || settings.alwaysNotify || !visible;
    if (notified) notify(`${settings.name}提醒你`, title);
    if (sleeping) setSleeping(false);
    let handle: ActionHandle;
    handle = ctl.request({
      action: 'remind',
      priority: PRIORITY.remind,
      queueable: true,
      hold: true,
      onStart: () => {
        shown = true;
        if (mode === 'peek') { peekOut = true; layout(); }
        hideToolbar();
        // 只有皮肤画了举牌动作时，才把文字写到牌子上
        if (renderer.has('remind')) {
          signText.textContent = title.length > 8 ? `${title.slice(0, 7)}…` : title;
          signText.classList.add('show');
        }
        bubble.show(`${settings.name}提醒你：${title}`, {
          buttons: [
            { label: '好的 ✓', primary: true, onClick: () => handle.release() },
            { label: '5 分钟后', onClick: () => { reminders.snooze(title, 5); handle.release(); } },
          ],
        });
      },
      onEnd: () => {
        // 还在排队、没来得及举牌就进入了免打扰：补发系统通知，不漏掉
        if (dnd && !shown && !notified) {
          notified = true;
          notify(`${settings.name}提醒你`, title);
        }
        if (!shown) return;
        signText.classList.remove('show');
        bubble.hide();
        if (peekOut) { peekOut = false; layout(); }
      },
    });
  });
  await reminders.load();

  // ---------- 作息：吃饭、喝水、睡觉 ----------
  async function tick() {
    if (exiting) return;
    await reminders.check();
    const changed = checkRoutine(pstate, settings, {
      meal: () => {
        if (mode === 'peek' || dnd) return;
        if (sleeping) setSleeping(false);
        ctl.request({
          action: 'eat_meal',
          priority: PRIORITY.routine,
          queueable: true,
          onStart: () => {
            bubble.show(pick(LINES.meal, settings.name), { duration: 2500 });
            audio.play('eat');
          },
        });
      },
      drink: () => {
        if (mode === 'peek' || dnd) return;
        if (sleeping) setSleeping(false);
        ctl.request({
          action: 'drink',
          priority: PRIORITY.routine,
          queueable: true,
          onStart: () => {
            bubble.show(pick(settings.waterNudge ? LINES.drinkNudge : LINES.drink, settings.name), { duration: 4000 });
            audio.play('drink');
          },
        });
      },
    });
    if (changed) savePetState(pstate);
    if (dnd) {
      refreshDot(); // 别的程序开关会让菜单栏图标重新排列
      return;
    }

    try {
      const idleSec = await api.idleSeconds();
      if (!sleeping && idleSec > SLEEP_AFTER && mode === 'normal' && !ctl.busy) setSleeping(true);
      else if (sleeping && idleSec < 15) wakeUp();
    } catch {
      /* ignore */
    }
  }

  // ---------- 键盘 / 鼠标反应（皮肤声明了 inputReactions 才启用） ----------
  const inputHandles: Record<InputKind, ActionHandle | null> = { keyboard: null, mouse: null };
  const inputOffTimers: Record<InputKind, number> = { keyboard: 0, mouse: 0 };
  const reactionFor = (kind: InputKind) =>
    renderer instanceof SpriteRenderer ? renderer.inputReactions?.[kind] ?? null : null;

  function applyInputWatch() {
    for (const kind of ['keyboard', 'mouse'] as const) setInputLit(kind, false);
    api.setInputWatch(!dnd && !!(reactionFor('keyboard') || reactionFor('mouse')));
  }

  function setInputLit(kind: InputKind, on: boolean) {
    clearTimeout(inputOffTimers[kind]);
    renderer.setInputLit?.(kind, on);
    const action = reactionFor(kind)?.action;
    if (on && action && !inputHandles[kind] && mode === 'normal' && !dragging && ctl.base === 'idle') {
      // 优先级比闲置小动作略高，比点击互动低：用户点猫咪时会打断它
      inputHandles[kind] = ctl.request({
        action,
        priority: PRIORITY.idle + 5,
        hold: true,
        onEnd: () => (inputHandles[kind] = null),
      });
    } else if (!on && inputHandles[kind]) {
      inputHandles[kind]!.release();
      inputHandles[kind] = null;
    }
  }

  on<Record<InputKind, boolean>>('input-activity', (st) => {
    if (dnd) return;
    for (const kind of ['keyboard', 'mouse'] as const) {
      const r = reactionFor(kind);
      if (!r) continue;
      if (st[kind]) {
        if (sleeping) wakeUp();
        setInputLit(kind, true);
      } else {
        clearTimeout(inputOffTimers[kind]);
        inputOffTimers[kind] = window.setTimeout(() => setInputLit(kind, false), r.holdMs);
      }
    }
  });

  // ---------- 免打扰 ----------
  const trayName = navigator.userAgent.includes('Windows') ? '右下角托盘' : '菜单栏';
  let dndRun = 0; // 每次开关加一，让还没播完的告别流程作废

  function updateTooltip() {
    api.setTrayTooltip(dnd ? `${settings.name}（免打扰中）` : settings.name);
  }

  /** 全部在程序层完成，不依赖皮肤：告别动作用标准的 wave_bye，皮肤没画时按原有规则代替 */
  async function enterDnd() {
    if (dnd || exiting) return;
    const run = ++dndRun;
    dnd = true;
    clearTimeout(hoverTimer);
    clearTimeout(leaveTimer);
    hoverTimer = leaveTimer = 0;
    if (dragging) endDrag();
    down = null;
    hideToolbar();
    idle.stop();
    setSleeping(false);
    applyInputWatch();
    api.setDnd(true);
    updateTooltip();
    if (mode === 'peek') { peekOut = true; layout(); }
    ctl.request({ action: 'wave_bye', priority: PRIORITY.exit, hold: true });
    const way = (await api.trayIconHidden()) ? '屏幕边上的小圆点' : `${trayName}的小猫图标`;
    if (run !== dndRun) return;
    bubble.show(pick(LINES.dnd, settings.name).replace('{way}', way), { sticky: true });
    await sleep(2600);
    if (run !== dndRun) return;
    stage.classList.add('leaving');
    await sleep(480);
    if (run !== dndRun) return;
    ctl.suspend();
    bubble.hide();
    stage.classList.add('dnd');
    hidden = true;
    refreshDot();
  }

  /** 窗口的显示 / 隐藏 / 小圆点一律排队执行，连续快速开关也不会互相覆盖 */
  let hidden = false;
  let windowJob: Promise<void> = Promise.resolve();
  const dotEl = app.querySelector<HTMLButtonElement>('.dnd-dot')!;
  dotEl.addEventListener('click', () => leaveDnd());

  function refreshDot() {
    const run = dndRun;
    windowJob = windowJob.then(async () => {
      if (!hidden || run !== dndRun) return;
      const need = await api.trayIconHidden();
      if (!hidden || run !== dndRun) return;
      if (need && !dotHome) await showDot();
      else if (!need) {
        await win.hide();
        await removeDot();
      }
    }).catch((e) => void api.log(`免打扰窗口：${e}`));
  }

  /** 把桌宠窗口缩成贴着屏幕边缘的小圆点，不用另开一个窗口 */
  async function showDot() {
    await win.hide();
    const pos = await win.outerPosition();
    const size = await win.outerSize();
    const cx = pos.x + size.width / 2;
    const m = await monitorFor(cx, pos.y + size.height / 2);
    const a = m ? workArea(m) : await currentArea();
    dotHome = { x: pos.x, y: pos.y };
    const px = Math.round(24 * (await win.scaleFactor()));
    await win.setSize(new LogicalSize(24, 24));
    await win.setPosition(new PhysicalPosition(
      cx < a.x + a.w / 2 ? a.x : a.x + a.w - px,
      Math.round(clamp(pos.y + size.height / 2, a.y, a.y + a.h - px)),
    ));
    dotEl.classList.add('show');
    await api.setClickThrough(false);
    await win.show();
  }

  async function removeDot() {
    if (!dotHome) return;
    const home = dotHome;
    dotHome = null;
    dotEl.classList.remove('show');
    await applyWindowSize();
    await win.setPosition(new PhysicalPosition(home.x, home.y));
  }

  async function leaveDnd(quiet = false) {
    if (!dnd) return;
    const run = ++dndRun;
    hidden = false;
    programmaticMove = true; // 窗口恢复位置不算用户拖动
    // 告别动作还没播完就结束时，也走一遍 suspend 收干净；要在 dnd 变回 false 之前，排队的提醒才会补发通知
    ctl.suspend();
    dnd = false;
    bubble.hide();
    peekOut = false;
    ctl.resume();
    api.setDnd(false);
    updateTooltip();
    const job = windowJob.then(() => restoreWindow(run));
    windowJob = job.catch((e) => void api.log(`结束免打扰：${e}`));
    await windowJob;
    if (run !== dndRun) return;
    applyInputWatch();
    idle.start();
    if (quiet || mode === 'peek') return;
    ctl.request({ action: 'jump_back', priority: PRIORITY.interact + 5 });
    bubble.show(pick(LINES.back, settings.name), { duration: 1800 });
  }

  async function restoreWindow(run: number) {
    if (dotHome) await win.hide();
    await removeDot();
    stage.classList.remove('dnd', 'leaving');
    layout();
    // 隐藏期间可能拔掉了显示器，确认位置还在屏幕里
    const pos = await win.outerPosition();
    const size = await win.outerSize();
    if (!(await monitorFor(pos.x + size.width / 2, pos.y + size.height / 2))) await placeInitially();
    if (run === dndRun) await win.show();
    setTimeout(() => { if (!dnd) programmaticMove = false; }, 300);
  }

  /** 旧版本的设置只有路径：路径还有效时补上皮肤标识，以后换位置也能找回 */
  async function rememberSkinKey() {
    const info = skinInfo();
    if (!info) return;
    const fresh = await loadSettings();
    const key = preferenceKey(info);
    if (fresh.skin !== info.id || fresh.skinKey === key) return;
    settings = { ...fresh, skinKey: key };
    await saveSettings(settings);
  }

  // ---------- 设置变化 / 托盘 ----------
  async function swapSkin() {
    for (const kind of ['keyboard', 'mouse'] as const) setInputLit(kind, false);
    const next = await createRenderer(settings);
    renderer.destroy();
    renderer = next;
    breathe.appendChild(renderer.el);
    ctl.setRenderer(renderer);
    idle.reset();
    // 换皮肤后重新加载功能栏：专属互动 / 零食跟着皮肤走
    hideToolbar();
    toolbar.setItems(mainItems());
    applyInputWatch();
    layout();
    await applyWindowSize();
  }

  on<string>('data-changed', async (key) => {
    if (key === 'settings') {
      const prev = settings;
      settings = await loadSettings();
      updateTooltip();
      if (prev.scale !== settings.scale) {
        layout();
        await applyWindowSize();
      }
      if (prev.skin !== settings.skin) await swapSkin();
      else if (renderer instanceof SpriteRenderer) {
        const before = skinPreferences(prev, renderer.skin);
        const after = skinPreferences(settings, renderer.skin);
        if (before.form !== after.form) {
          for (const kind of ['keyboard', 'mouse'] as const) setInputLit(kind, false);
          renderer.setForm(after.form);
          if (dnd) renderer.pause();
          applyInputWatch();
          setToolbarItems(mainItems());
          layout();
        }
        if (before.address !== after.address) {
          setToolbarItems(mainItems());
          if (renderer.skin.ownerAddress && !ctl.busy && !dnd) {
            bubble.show(`${after.address}，记住啦～`, { duration: 2500 });
          }
        }
      }
      if (!prev.named && settings.named) {
        ctl.request({ action: 'pat_head', priority: PRIORITY.interact });
        bubble.show(pick(LINES.hello, settings.name), { duration: 3500 });
      }
    } else if (key === 'reminders') {
      await reminders.load();
    }
  });

  on<string>('tray', async (id) => {
    if (id === 'quit') {
      if (!dnd && (await win.isVisible())) doExit();
      else api.quit();
    } else if (id === 'dnd-on') {
      enterDnd();
    } else if (id === 'dnd-off') {
      await leaveDnd();
    } else if (id === 'center') {
      await leaveDnd(true);
      await win.show();
      if (mode === 'peek') { peekOut = false; setMode('normal'); pstate.hidden = null; }
      const size = await win.outerSize();
      const a = await currentArea();
      await animateTo(a.x + (a.w - size.width) / 2, a.y + (a.h - size.height) / 2, 400);
      savePosition();
    }
  });
  on('tick', () => tick());

  // ---------- 启动 ----------
  layout();
  await placeInitially();
  await refreshArea();
  await win.show();
  updateTooltip();
  await rememberSkinKey();
  idle.start();
  applyInputWatch();
  syncHits();
  setTimeout(tick, 3000);
  if (!settings.named) setTimeout(() => api.openPanel('welcome'), 600);
}

async function createRenderer(settings: Settings): Promise<PetRenderer> {
  const skin = settings.skin;
  if (skin && skin !== 'default') {
    try {
      const info = resolveSkin(settings, await api.listSkins());
      if (info) {
        const r = new SpriteRenderer(info, skinPreferences(settings, info).form) as SpriteRenderer & { skinMirror?: boolean };
        r.skinMirror = info.mirror;
        return r;
      }
    } catch {
      /* 回退到默认皮肤 */
    }
  }
  return new DaidaiRenderer();
}
