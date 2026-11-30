// 小窝窗口：首次起名 / 计时提醒 / 设置
import { getCurrentWindow } from '@tauri-apps/api/window';
import { convertFileSrc } from '@tauri-apps/api/core';
import { DAIDAI_FACE_SVG } from '../pet/daidai/svg';
import '../pet/daidai/daidai.css';
import { api, on } from '../shared/ipc';
import {
  computeNext,
  describeReminder,
  loadReminders,
  loadSettings,
  saveReminders,
  saveSettings,
  uid,
} from '../shared/store';
import type { Reminder, ReminderKind, SkinInfo } from '../shared/types';
import { preferenceKey, resolveSkin, resolveSkinExtra, skinPreferences, withSkinPreferences } from '../shared/skin-preferences';
import './panel.css';

const PRESETS: { title: string; kind: ReminderKind; minutes: number }[] = [
  { title: '站起来活动一下', kind: 'interval', minutes: 45 },
  { title: '休息一下眼睛', kind: 'interval', minutes: 20 },
  { title: '喝口水', kind: 'interval', minutes: 60 },
];

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmtTime = (t: number) => {
  const d = new Date(t);
  const same = d.toDateString() === new Date().toDateString();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return same ? hm : `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
};

export async function startPanel(initial: string) {
  const win = getCurrentWindow();
  const root = document.getElementById('app')!;
  document.body.classList.add('panel-body');
  let settings = await loadSettings();
  let view = initial;

  const setTitle = () => win.setTitle(view === 'welcome' ? '你好呀' : `${settings.name}的小窝`);

  async function render() {
    const scrollY = window.scrollY;
    const sameView = root.dataset.view === view;
    settings = await loadSettings();
    setTitle();
    if (view === 'welcome') return renderWelcome();
    root.innerHTML = `
      <nav class="tabs">
        <button data-v="reminders" class="${view === 'reminders' ? 'on' : ''}">计时提醒</button>
        <button data-v="settings" class="${view === 'settings' ? 'on' : ''}">设置</button>
      </nav>
      <main id="view"></main>`;
    root.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) =>
      b.addEventListener('click', () => {
        view = b.dataset.v!;
        render();
      }),
    );
    const main = root.querySelector<HTMLElement>('#view')!;
    if (view === 'settings') await renderSettings(main);
    else await renderReminders(main);
    // 同一页面刷新时保持滚动位置
    root.dataset.view = view;
    if (sameView) window.scrollTo(0, scrollY);
  }

  // ---------------- 首次起名 ----------------
  function renderWelcome() {
    root.innerHTML = `
      <div class="welcome">
        <div class="avatar">${DAIDAI_FACE_SVG}</div>
        <h1>给你的小猫起个名字吧～</h1>
        <p class="sub">以后它会用这个名字陪着你、提醒你</p>
        <input id="name" maxlength="12" value="${esc(settings.name || '呆呆')}" />
        <button id="ok" class="primary big">就叫这个！</button>
        <p class="hint">之后也可以在「设置」里随时改名</p>
      </div>`;
    const input = root.querySelector<HTMLInputElement>('#name')!;
    input.focus();
    input.select();
    const submit = async () => {
      const name = input.value.trim() || '呆呆';
      settings.name = name;
      settings.named = true;
      try {
        const info = await api.appInfo();
        if (!info.debug) await api.setAutostart(true); // 默认开机自启
      } catch {
        /* 忽略 */
      }
      await saveSettings(settings);
      await win.close();
    };
    root.querySelector('#ok')!.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
  }

  // ---------------- 计时提醒 ----------------
  async function renderReminders(main: HTMLElement) {
    const list = await loadReminders();
    main.innerHTML = `
      <section class="card">
        <h2>快速添加</h2>
        <div class="chips">
          ${PRESETS.map((p, i) => `<button class="chip" data-p="${i}">${p.title}<small>每 ${p.minutes} 分钟</small></button>`).join('')}
        </div>
      </section>
      <section class="card">
        <h2>新建提醒</h2>
        <label class="field"><span>提醒内容</span><input id="r-title" maxlength="30" placeholder="比如：站起来伸个懒腰" /></label>
        <div class="seg" id="r-kind">
          <button data-k="once" class="on">倒计时一次</button>
          <button data-k="interval">循环提醒</button>
          <button data-k="daily">每天定时</button>
        </div>
        <div class="row" id="r-when">
          <label class="field inline" id="w-min"><input id="r-min" type="number" min="1" max="1440" value="15" /><span id="w-min-text">分钟后提醒我</span></label>
          <label class="field inline hidden" id="w-time"><span>每天</span><input id="r-time" type="time" value="15:00" /><span>提醒我</span></label>
        </div>
        <button class="primary" id="r-add">添加提醒</button>
      </section>
      <section class="card">
        <h2>我的提醒</h2>
        <div class="list">
          ${
            list.length
              ? list
                  .map(
                    (r) => `
            <div class="item ${r.enabled ? '' : 'off'}" data-id="${r.id}">
              <div class="item-main">
                <div class="item-title">${esc(r.title)}</div>
                <div class="item-sub">${describeReminder(r)}${r.enabled && r.nextAt ? ` · 下次 ${fmtTime(r.nextAt)}` : r.enabled ? '' : ' · 已暂停'}</div>
              </div>
              <label class="switch"><input type="checkbox" data-act="toggle" ${r.enabled ? 'checked' : ''}/><i></i></label>
              <button class="del" data-act="del" title="删除">×</button>
            </div>`,
                  )
                  .join('')
              : `<div class="empty">${DAIDAI_FACE_SVG}<p>还没有提醒哦～<br/>加一个让${esc(settings.name)}帮你记着吧</p></div>`
          }
        </div>
      </section>`;

    let kind: ReminderKind = 'once';
    const seg = main.querySelector('#r-kind')!;
    seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        kind = b.dataset.k as ReminderKind;
        seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        main.querySelector('#w-min')!.classList.toggle('hidden', kind === 'daily');
        main.querySelector('#w-time')!.classList.toggle('hidden', kind !== 'daily');
        main.querySelector('#w-min-text')!.textContent = kind === 'once' ? '分钟后提醒我' : '分钟提醒我一次';
      }),
    );

    const add = async (r: Omit<Reminder, 'id' | 'nextAt' | 'enabled'>) => {
      const rem: Reminder = { ...r, id: uid(), enabled: true, nextAt: null };
      rem.nextAt = computeNext(rem, Date.now());
      const cur = await loadReminders();
      cur.push(rem);
      await saveReminders(cur);
    };

    main.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) =>
      b.addEventListener('click', () => add(PRESETS[Number(b.dataset.p)])),
    );
    main.querySelector('#r-add')!.addEventListener('click', async () => {
      const titleEl = main.querySelector<HTMLInputElement>('#r-title')!;
      const title = titleEl.value.trim();
      if (!title) {
        titleEl.classList.add('shake');
        titleEl.focus();
        setTimeout(() => titleEl.classList.remove('shake'), 500);
        return;
      }
      if (kind === 'daily') {
        await add({ title, kind, time: main.querySelector<HTMLInputElement>('#r-time')!.value || '15:00' });
      } else {
        const m = Math.round(Number(main.querySelector<HTMLInputElement>('#r-min')!.value));
        await add({ title, kind, minutes: Math.min(1440, Math.max(1, m || 15)) });
      }
    });

    main.querySelectorAll<HTMLElement>('.item').forEach((el) => {
      const id = el.dataset.id!;
      el.querySelector('[data-act="toggle"]')!.addEventListener('change', async (e) => {
        const cur = await loadReminders();
        const r = cur.find((x) => x.id === id);
        if (!r) return;
        r.enabled = (e.target as HTMLInputElement).checked;
        r.nextAt = r.enabled ? computeNext(r, Date.now()) : null;
        await saveReminders(cur);
      });
      el.querySelector('[data-act="del"]')!.addEventListener('click', async () => {
        const cur = await loadReminders();
        await saveReminders(cur.filter((x) => x.id !== id));
      });
    });
  }

  // ---------------- 设置 ----------------
  async function renderSettings(main: HTMLElement) {
    const [autostart, info, skins] = await Promise.all([
      api.getAutostart().catch(() => false),
      api.appInfo(),
      api.listSkins().catch(() => [] as SkinInfo[]),
    ]);
    const scales = [0.75, 1, 1.25, 1.5];
    const selected = resolveSkin(settings, skins);
    const selectedId = selected?.id ?? settings.skin;
    const prefs = selected ? skinPreferences(settings, selected) : null;
    main.innerHTML = `
      <section class="card">
        <h2>猫咪</h2>
        <label class="field"><span>名字</span><input id="s-name" maxlength="12" value="${esc(settings.name)}" /></label>
        <div class="field"><span>大小</span>
          <div class="seg" id="s-scale">${scales.map((s) => `<button data-s="${s}" class="${settings.scale === s ? 'on' : ''}">${s * 100}%</button>`).join('')}</div>
        </div>
      </section>
      ${selected && prefs && (selected.ownerAddress || selected.forms.length) ? `
      <section class="card skin-personalization">
        <h2>${esc(selected.name)} · 陪伴设置</h2>
        ${selected.ownerAddress ? `<div class="field"><span>希望它怎么称呼你</span>
          <div class="seg" id="s-address">${(['哥哥', '姐姐'] as const).map((a) => `<button data-address="${a}" class="${prefs.address === a ? 'on' : ''}" aria-pressed="${prefs.address === a}">${a}</button>`).join('')}</div>
        </div><p class="hint">称呼会保存在这只桌宠的设置中；有专属称呼互动时，动作和台词也会一起切换。</p>` : ''}
        ${selected.forms.length ? `<div class="field"><span>陪伴形态</span>
          <div class="seg" id="s-form">${selected.forms.map((f) => `<button data-form="${esc(f.id)}" class="${prefs.form === f.id ? 'on' : ''}" aria-pressed="${prefs.form === f.id}">${esc(f.label)}</button>`).join('')}</div>
        </div><p class="hint">也可以把鼠标放在桌宠身上，用侧边功能栏切换形态。</p>` : ''}
      </section>` : ''}
      <section class="card">
        <h2>作息</h2>
        <div class="field"><span>吃饭时间</span>
          <div class="row">${settings.mealTimes.map((t, i) => `<input type="time" class="meal" data-i="${i}" value="${t}" />`).join('')}</div>
        </div>
        ${toggle('s-water', '喝水时提醒我也喝口水', settings.waterNudge, `${esc(settings.name)}每 40 分钟喝一次水`)}
      </section>
      <section class="card">
        <h2>通用</h2>
        ${toggle('s-auto', '开机自动启动', autostart, info.debug ? '开发模式下不建议开启' : '')}
        ${toggle('s-notify', '提醒时总是发送系统通知', settings.alwaysNotify, '猫咪躲起来时会自动发送')}
        ${toggle('s-sound', '声音', false, '即将推出', true)}
      </section>
      <section class="card">
        <h2>皮肤</h2>
        <div class="skins">
          ${skinCard({ id: 'default', name: '呆呆（默认 Q 版暹罗猫）', ok: true })}
          ${skins.map((s) => skinCard({ id: s.id, name: s.name, ok: !s.errors.length, info: s })).join('')}
        </div>
        <div class="row">
          <button id="s-refresh">刷新皮肤列表</button>
          <button id="s-open">打开皮肤文件夹</button>
        </div>
        <p class="hint">自己做皮肤：参考项目里的 SKIN_GUIDE.md，做好后放进皮肤文件夹，点「刷新」。</p>
      </section>
      <p class="about">呆呆桌宠 v${info.version} · 数据保存在 ${esc(info.data_dir)}</p>`;

    function toggle(id: string, label: string, on: boolean, hint = '', disabled = false) {
      return `<div class="toggle-row ${disabled ? 'disabled' : ''}"><div><div>${label}</div>${hint ? `<small>${hint}</small>` : ''}</div>
        <label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}/><i></i></label></div>`;
    }
    function skinCard(s: { id: string; name: string; ok: boolean; info?: SkinInfo }) {
      const on = selectedId === s.id;
      const msgs = s.info
        ? [
            ...s.info.errors.map((e) => `<li class="err">${esc(e)}</li>`),
            ...s.info.warnings.map((w) => `<li class="warn">${esc(w)}</li>`),
          ].join('')
        : '';
      return `<div class="skin ${on ? 'on' : ''} ${s.ok ? '' : 'bad'}" data-id="${esc(s.id)}">
        ${s.info?.preview ? `<img class="skin-preview" src="${esc(convertFileSrc(s.info.preview))}" alt="" draggable="false" />` : ''}
        <div class="skin-head"><span class="dot"></span><b>${esc(s.name)}</b>${s.ok ? (on ? '<em>使用中</em>' : '') : '<em class="bad">有问题</em>'}</div>
        ${extrasLine(s.info)}
        ${msgs ? `<ul>${msgs}</ul>` : ''}</div>`;
    }

    function extrasLine(info?: SkinInfo) {
      if (!info) return '';
      const parts: string[] = [];
      const address = skinPreferences(settings, info).address;
      if (info.interactions.length) parts.push(`专属互动：${info.interactions.map((x) => esc(resolveSkinExtra(x, address).label)).join('、')}`);
      if (info.snacks.length) parts.push(`额外零食：${info.snacks.map((x) => esc(resolveSkinExtra(x, address).label)).join('、')}`);
      return parts.length ? `<div class="skin-extras">${parts.join(' · ')}</div>` : '';
    }

    const save = () => saveSettings(settings);
    if (selected) {
      const savePreference = async (patch: Parameters<typeof withSkinPreferences>[2]) => {
        const fresh = await loadSettings();
        if (resolveSkin(fresh, skins)?.id !== selected.id) return;
        settings = withSkinPreferences(fresh, selected, patch);
        await saveSettings(settings);
        await render();
      };
      main.querySelectorAll<HTMLButtonElement>('#s-address button').forEach((b) =>
        b.addEventListener('click', () => savePreference({ address: b.dataset.address as '哥哥' | '姐姐' })),
      );
      main.querySelectorAll<HTMLButtonElement>('#s-form button').forEach((b) =>
        b.addEventListener('click', () => savePreference({ form: b.dataset.form! })),
      );
    }
    const nameEl = main.querySelector<HTMLInputElement>('#s-name')!;
    nameEl.addEventListener('change', () => {
      settings.name = nameEl.value.trim() || '呆呆';
      nameEl.value = settings.name;
      save();
    });
    main.querySelectorAll<HTMLButtonElement>('#s-scale button').forEach((b) =>
      b.addEventListener('click', () => {
        settings.scale = Number(b.dataset.s);
        main.querySelectorAll('#s-scale button').forEach((x) => x.classList.toggle('on', x === b));
        save();
      }),
    );
    main.querySelectorAll<HTMLInputElement>('.meal').forEach((el) =>
      el.addEventListener('change', () => {
        if (el.value) settings.mealTimes[Number(el.dataset.i)] = el.value;
        save();
      }),
    );
    const bind = (id: string, fn: (v: boolean) => void) =>
      main.querySelector<HTMLInputElement>(`#${id}`)!.addEventListener('change', (e) => fn((e.target as HTMLInputElement).checked));
    bind('s-water', (v) => { settings.waterNudge = v; save(); });
    bind('s-notify', (v) => { settings.alwaysNotify = v; save(); });
    bind('s-auto', async (v) => {
      try {
        await api.setAutostart(v);
      } catch (err) {
        alert(`设置开机自启失败：${err}`);
      }
    });
    main.querySelectorAll<HTMLElement>('.skin').forEach((el) =>
      el.addEventListener('click', () => {
        if (el.classList.contains('bad')) return;
        settings.skin = el.dataset.id!;
        const picked = skins.find((s) => s.id === settings.skin);
        settings.skinKey = picked && preferenceKey(picked);
        save();
      }),
    );
    main.querySelector('#s-refresh')!.addEventListener('click', () => render());
    main.querySelector('#s-open')!.addEventListener('click', () => api.openSkinsDir());
  }

  // 数据变化时刷新（例如桌宠窗口更新了提醒的下次时间）
  on<string>('data-changed', (key) => {
    if (view === 'welcome') return;
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === 'INPUT' && (active as HTMLInputElement).type !== 'checkbox')) return;
    if (key === 'reminders' || key === 'settings') render();
  });
  on<string>('navigate', (v) => {
    view = v;
    render();
  });

  await render();
}
