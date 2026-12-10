'use strict';

const APP_VERSION = '2026.11.23.2';
const KEYS = { setup: 'fa.setup', data: 'fa.data', synced: 'fa.synced', buddy: 'fa.buddy', cycleView: 'fa.cycleView', links: 'fa.links' };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const baht = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
  del(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

// ?today=YYYY-MM-DD ใช้ทดสอบหน้าจอของวันอื่น (ไม่มีผลถ้าไม่ใส่)
const todayOverride = Calc.parseYmd(new URLSearchParams(location.search).get('today'));
function today() {
  if (todayOverride) return todayOverride;
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

/* ---------- ข้อมูลตัวอย่าง (ยังไม่ได้เชื่อม Sheet) เป็นตัวเลขสมมติทั้งหมด ---------- */
function demoData() {
  const key = Calc.cycleKeyOf(today());
  const label = (k) => {
    const p = Calc.budgetPeriod(k);
    return `${Calc.thDayMonth(p.start)}–${Calc.thDayMonth(p.end)}`;
  };
  const iso = (k, day) => {
    const d = Calc.ymDay(k, day);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const prev = Calc.ymAdd(key, -1);
  const row = (k, day, category, item, amount, type = Calc.EXPENSE) => ({ date: iso(k, day), cycle: label(k), type, category, item, amount, note: '' });
  const block = (k, shopee) => ({
    ym: k, total: 21500 + (shopee || 0), income: 30000, balance: 8500 - (shopee || 0),
    items: [{ name: 'Rent', amount: 8000 }, { name: 'Utilities', amount: 1000 }, { name: 'Living', amount: 6400 }, { name: 'Phone', amount: 500 }, { name: 'Loan', amount: 5600 }, { name: 'Shopee', amount: shopee }, { name: 'Other', amount: shopee == null ? null : 0 }],
  });
  return {
    fixCost: [block(key, 320), block(Calc.ymAdd(key, 1), 410), block(Calc.ymAdd(key, 2), null)],
    daily: [
      row(key, 26, 'กิน', 'ข้าวเที่ยง', 80), row(key, 27, 'เดินทาง', 'รถไฟฟ้า', 45), row(key, 28, 'ของใช้', 'ของใช้ในบ้าน', 260),
      row(key, 28, 'อื่นๆ', 'คืนเงินเพื่อน', 300, Calc.INCOME),
      row(prev, 27, 'กิน', 'กาแฟ', 65), row(prev, 28, 'เที่ยว', 'ดูหนัง', 240),
    ],
    accounts: [
      { label: 'บัญชี ก เหลือ', amount: 5000.5 }, { label: 'กระเป๋า ข เหลือ', amount: 200 },
      { label: 'ค่าสมาชิก ที่ยังไม่ตัด (อยู่ใน บัญชี ก)', amount: 150 },
    ],
    savings: {
      make: 42000, inThisCycle: 3000, outThisCycle: 800, stock: { symbol: 'ตัวอย่าง', value: 18500, cost: 17300, pnl: 1200 },
      rows: [
        ...[-5, -4, -3, -2, -1].flatMap((n) => [{ date: iso(Calc.ymAdd(key, n), 26), type: 'เข้า', category: '-', item: 'โอนเข้าเงินเก็บ', amount: 3000 },
          { date: iso(Calc.ymAdd(key, n), 27 + (n % 2)), type: 'ออก', category: 'กิน', item: 'ถอนค่ากิน', amount: -(400 + Math.abs(n) * 150) }]),
        { date: iso(key, 26), type: 'เข้า', category: '-', item: 'โอนเข้าเงินเก็บ', amount: 3000 },
        { date: iso(key, 28), type: 'ออก', category: 'กิน', item: 'ถอนค่ากิน', amount: -800 },
      ],
    },
    installments: [
      { name: 'ตัวอย่าง ก', monthly: 5600, totalMonths: 24, firstMonth: Calc.ymAdd(key, -10), dueDay: 25 },
      { name: 'ตัวอย่าง ข', monthly: 1500, totalMonths: 6, firstMonth: Calc.ymAdd(key, -2), dueDay: 25 },
      { name: 'ตัวอย่าง ค', monthly: 900, totalMonths: 3, firstMonth: Calc.ymAdd(key, -6), dueDay: 25 },
    ],
  };
}

const state = {
  setup: store.get(KEYS.setup, null),
  data: null,
  synced: store.get(KEYS.synced, null),
  loading: false,
  syncError: null,
  cycleKey: null, // รอบที่กำลังดูในหน้ารอบเงินเดือน
  fixYm: null,    // เดือนที่กำลังดูในหน้า Fixed cost
  tab: 'today',
  // ตัวละคร "คน" เดิมถูกแทนด้วย Alpha (ค่าเก่า 'person' ใช้ต่อได้ ไม่ต้องลบ key)
  buddy: ((b) => (b === 'person' ? 'alpha' : b))(store.get(KEYS.buddy, 'tree')),
  cycleView: store.get(KEYS.cycleView, 'category'),
  links: store.get(KEYS.links, {}),
};
state.data = state.setup ? store.get(KEYS.data, null) : demoData();

function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, ms);
}

/* ---------- API (Google Apps Script) ---------- */
// ตัวเรียก API อยู่ใน api.js (ใช้ร่วมกับ Hub)
function apiGet(setup, opts) { return FinanceApi.apiGet(setup, opts); }

function saveData(data) {
  state.data = data;
  state.synced = Date.now();
  state.syncError = null;
  store.set(KEYS.data, data);
  store.set(KEYS.synced, state.synced);
}

async function sync({ quiet = false } = {}) {
  if (!state.setup || state.loading) return;
  state.loading = true;
  renderSynced();
  try {
    saveData(await apiGet(state.setup, { fresh: !quiet })); // ดึงรีเฟรชเอง = ข้ามแคชของสคริปต์
    if (!quiet) toast(t('updated'));
  } catch (err) {
    console.error(err);
    state.syncError = err.message === 'unauthorized' ? t('bad_token') : !navigator.onLine ? t('offline') : err instanceof TypeError ? t('net_failed') : err.message;
    if (!quiet) toast(state.syncError, 3500);
  } finally {
    state.loading = false;
    render();
  }
}

/* ---------- ส่วนที่ใช้ร่วมกัน ---------- */
const CHEV_D = '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
const ICON_OK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ICON_UP = '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
const ICON_ALERT = '<svg viewBox="0 0 24 24"><path d="M12 4v10M12 19v.5"/></svg>';
const TABS = ['today', 'cycles', 'fixed', 'loans', 'settings'];

// ตัวเลขสรุปปัดเป็นบาทเต็ม ส่วนรายการใช้ยอดจริง (ไม่แสดง .00)
const plain = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '–');
// หน่วยเล็กกว่าตัวเลขเล็กน้อย whole และ money คืนค่าเป็น HTML ส่วน aria-label ใช้ moneyText
const unitTag = () => `<span class="u"> ${t('currency')}</span>`;
const amount = (n) => (Number.isInteger(n) ? plain(n) : baht(n));
const whole = (n) => `${plain(n)}${unitTag()}`;
const money = (n) => `${amount(n)}${unitTag()}`;
const moneyText = (n) => `${amount(n)} ${t('currency')}`;
const unit = () => `<i class="unit"> ${t('currency')}</i>`;
const signed = (n) => `${n > 0 ? '+' : '−'}${money(Math.abs(n))}`;
const bigNum = (n) => { const [w, d] = baht(Math.abs(n)).split('.'); return `${n < 0 ? '−' : ''}${w}<i>.${d} ${t('currency')}</i>`; };
// หลอดน้ำ: หลอดว่างไม่มีน้ำและไม่เรือง
const bar = (pct, over = false) => {
  const p = Math.max(0, Math.min(100, pct));
  if (p <= 0) return '<div class="tube"><div class="tube-in"></div></div>';
  const w = `width:${p.toFixed(1)}%`;
  return `<div class="tube${over ? ' over' : ''}"><span class="tube-glow" style="${w}"></span><div class="tube-in"><i style="${w}"></i></div></div>`;
};
// เลือกรอบด้วยการปัด จุดด้านล่างบอกตำแหน่งจากเก่าไปใหม่
const pager = (id, title, sub, back, pos, total) => {
  const from = Math.max(0, Math.min(pos - 3, total - 7));
  const dots = Array.from({ length: Math.min(7, total) }, (_, i) => `<i class="${from + i === pos ? 'on' : ''}"></i>`).join('');
  return `<div class="pager" id="${id}">
  <div class="pager-title"><b>${esc(title)}</b><small>${esc(sub)}</small></div>
  ${total > 1 ? `<div class="pager-dots" aria-hidden="true">${dots}</div>` : ''}
</div>${back ? `<div class="pager-back">${back}</div>` : ''}`;
};
const isNamed = (c) => !c.key.startsWith('x:');
const cycleTitle = (c) => (isNamed(c) ? Calc.cycleName(c.key) : (c.label || '-'));
const cycleRange = (c) => (c.start ? Calc.fmtRange(c.start, c.end) : t('range_unreadable'));
const dayLabel = (s) => { const d = Calc.parseYmd(s); return d ? Calc.fmtDate(d) : esc(s); };

const buddy = (b) => renderBuddy(state.buddy, b.leaves, b.mood);

function viewModel() {
  const data = state.data;
  const now = today();
  const key = Calc.cycleKeyOf(now);
  const cycles = Calc.buildCycles(data?.daily || [], now);
  const loans = Calc.installmentSummary(data?.installments || [], now);
  const blocks = data?.fixCost || [];
  const fixYm = Calc.fixYmOf(now);
  const current = cycles.find((c) => c.key === key);
  const savingsCycles = Calc.savingsByCycle(data?.savings?.rows);
  return {
    now, key, fixYm, cycles, current, budget: Calc.budgetSummary(current, now, data?.budget), loans, blocks, block: blocks.find((b) => b.ym === fixYm),
    savings: Calc.savingsSummary(data?.savings), savingsCycles,
  };
}

/* ---------- วันนี้ ---------- */
// สถานะมาจาก Calc.planStatus (ตัวเดียวกับ summary facts.status ที่ hub ใช้) · ข้อความ/ไอคอนแต่งที่นี่
function paceStatus(b) {
  if (b.status === 'bad') return { cls: 'bad', icon: ICON_ALERT, text: t('over_budget', money(-b.left)) };
  if (b.status === 'warn') return { cls: 'warn', icon: ICON_UP, text: t('ahead', money(b.ahead)) };
  return { cls: 'good', icon: ICON_OK, text: b.ahead < 0 ? t('behind', money(-b.ahead)) : t('on_plan') };
}

function budgetRing(b) {
  const cls = b.left < 0 ? 'bad' : ''; // เร็วกว่าแผนบอกที่ป้ายสถานะ วงเปลี่ยนสีเมื่อเกินงบเท่านั้น
  const used = b.pct > 0 ? `<circle class="ring-fill ${cls}" cx="60" cy="60" r="53" pathLength="100" stroke-dasharray="${b.pct.toFixed(2)} 100"/>` : '';
  const tick = `<circle class="ring-tick" cx="60" cy="60" r="53" pathLength="100" stroke-dasharray="0.7 100" stroke-dashoffset="${(-(b.plannedPct - 0.35)).toFixed(2)}"/>`;
  const glow = b.pct > 0 ? `<circle class="ring-glow ${cls}" cx="60" cy="60" r="53" pathLength="100" stroke-dasharray="${b.pct.toFixed(2)} 100" filter="url(#ringSoft)"/>` : '';
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(t('ring_aria', moneyText(b.used), moneyText(b.budget), moneyText(b.planned)))}"><defs><filter id="ringSoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter></defs><circle class="ring-track" cx="60" cy="60" r="53"/>${glow}${used}${tick}</svg>`;
}

// ยอดในบัญชีจากกล่องในชีต ถ้าสคริปต์ยังไม่ส่งข้อมูลนี้จะไม่แสดงการ์ด
function accountCards(rows) {
  const accounts = Calc.accountSummary(rows);
  if (!accounts.length) return '';
  return `<div class="pair accounts">${accounts.map((acc) => {
    const link = state.links[acc.name];
    const open = link ? ` role="link" tabindex="0" data-open-link="${esc(acc.name)}" aria-label="${esc(t('open_app', acc.name))}"` : '';
    return `<div class="panel tile${link ? ' linked' : ''}"${open}>
    <span>${esc(acc.name)}${link ? '<svg class="go" viewBox="0 0 24 24"><path d="M8 16L16 8M9 8h7v7"/></svg>' : ''}</span>
    <b class="${acc.amount < 0 ? 'bad' : ''}">${acc.amount < 0 ? '−' : ''}${baht(Math.abs(acc.amount))}${unit()}</b>
    ${acc.reserved.map((r) => `<small>${esc(t('includes', r.name, ''))}<span class="nb">${money(r.amount)}</span></small>`).join('')}
  </div>`;
  }).join('')}</div>`;
}

// เงินเก็บ: ค่าตรงจากกล่องสรุป H:I ของแท็บ "เงินเก็บ" · ไม่มีข้อมูล (สคริปต์เวอร์ชันเก่า) = ไม่แสดง
// เข้า/ออกรอบนี้ = I5 / I4 (ใส่ +/− เสมอ) · รายการล่าสุดของรอบนี้จาก A:G (แตะ "ดูทั้งหมด" กางทั้งรอบ)
const SAVE_RECENT = 3;
function savingsPanel(sv, vm) {
  if (!sv) return '';
  const st = sv.stock;
  const neg = (n) => `${n < 0 ? '−' : ''}${baht(Math.abs(n))}`;
  const sign = (n) => `${n < 0 ? '−' : '+'}${baht(Math.abs(n))}`;
  const line = (label, value, cls = '', sub = '') => `<div class="sv-row"><span>${label}${sub}</span><b class="${cls}">${value}</b></div>`;
  const inCycle = sv.inThisCycle ?? 0;
  const outCycle = Math.abs(sv.outThisCycle ?? 0);
  const rows = (vm.savingsCycles.get(vm.key)?.rows || [])
    .map((r, i) => ({ ...r, i, amt: Calc.parseNum(r.amount) }))
    .filter((r) => r.amt != null)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.i - a.i);
  const shown = state.savingsAll ? rows : rows.slice(0, SAVE_RECENT);
  const tx = shown.map((r) => {
    const d = Calc.parseYmd(r.date);
    const cat = r.category && r.category !== '-' ? r.category : r.type;
    return `<li class="sv-tx"><span class="d">${d ? Calc.fmtDayMonth(d) : esc(r.date)}</span><span class="n">${esc(r.item) || '–'}</span><span class="c">${esc(cat)}</span><b class="${r.amt < 0 ? 'bad' : 'good'}">${sign(r.amt)}</b></li>`;
  }).join('');
  return `<section class="panel savings">
    <div class="sv-head"><span>${t('savings_title')}</span>${sv.total != null ? `<div class="sv-total"><b>${baht(sv.total)}${unit()}</b><small>${t('savings_formula')}</small></div>` : ''}</div>
    <div class="sv-flow">
      <div class="in"><span>${t('save_in')}</span><b>${sign(inCycle)}</b></div>
      <div class="out"><span>${t('save_out')}</span><b>${sign(-outCycle)}</b></div>
    </div>
    ${sv.make != null ? line(t('make_left'), `${neg(sv.make)}${unit()}`, sv.make < 0 ? 'bad' : '') : ''}
    ${st && st.value != null ? line(t('stock_v', esc(st.symbol)), `${baht(st.value)}${unit()}`, '',
      st.pnl != null ? `<small class="${st.pnl < 0 ? 'bad' : 'good'}">${t('stock_pnl', sign(st.pnl))}</small>` : '') : ''}
    ${rows.length ? `<p class="sv-sub">${t('save_recent')}</p><ul class="sv-list">${tx}</ul>
      ${rows.length > SAVE_RECENT ? `<button type="button" class="sv-more" data-savings-all>${state.savingsAll ? t('show_less') : t('show_all', rows.length)}</button>` : ''}` : ''}
  </section>`;
}

/* ---------- การ์ดปัด v4 (#88 · 5 ธ.ค. 2026) แบบ mock: วันนี้ · รอบนี้ · ผ่อน · เงินเก็บ ----------
   แทนวงแหวน+ต้นไม้เดิม · ตัวเลขจาก vm เดียวกัน · จุดด้านล่าง = การ์ดที่ดูอยู่ (bindV4Swipe) */
const L4 = (th, en) => (LANG === 'en' ? en : th);
const SVG4 = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC4 = {
  back4: SVG4('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  wallet: SVG4('<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7z"/><path d="M4 7l11-3v3"/><circle cx="16" cy="13.5" r="1.2"/>'),
  cal: SVG4('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  bill: SVG4('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  back: SVG4('<path d="M15 5l-7 7 7 7"/>'),
  chart: SVG4('<path d="M4 19h16M7 15l4-4 3 3 5-6"/>'),
  food: SVG4('<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1-3 4-3 7h3v11"/>'),
  cart: SVG4('<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>'),
  bus: SVG4('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 20v-3M16 20v-3"/><circle cx="8.5" cy="13.5" r=".8"/><circle cx="15.5" cy="13.5" r=".8"/>'),
  more: SVG4('<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>'),
  bank: SVG4('<path d="M3 9l9-5 9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>'),
  home: SVG4('<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>'),
  bolt: SVG4('<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>'),
  card: SVG4('<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>'),
  income: SVG4('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  next: SVG4('<path d="M9 6l6 6-6 6"/>'),
  piggy: SVG4('<path d="M5 11a7 6 0 0 1 13-2h2v4l-2 1-1 3h-3v-2h-3v2H8l-1-3a5 5 0 0 1-2-3z"/><circle cx="15" cy="10.5" r=".8"/>'),
};
const seg4 = (p, n = 16) => `<div class="c4-seg" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < Math.round(Math.max(0, Math.min(1, p)) * n) ? 'on' : ''}" style="animation-delay:${i * 25}ms"></i>`).join('')}</div>`;
const card4 = (attrs, ic, v, name, pill, body) => `<div class="c4-card"${attrs}><div class="c4-k"><span class="c4-ic" style="background:var(--ic-${v})">${IC4[ic]}</span>${name}${pill}</div>${body}</div>`;
let v4Pos = 0;
// ไอคอนตามชื่อหมวด/รายการ (แบบ mock: ไอคอนในกล่องสีหน้าแต่ละแถว)
function icOf(name) {
  const n = String(name || '').toLowerCase();
  if (/กิน|อาหาร|ข้าว|food|กาแฟ/.test(n)) return 'food';
  if (/เดินทาง|รถ|น้ำมัน|ทางด่วน|bts|mrt|grab|bus|travel|fuel/.test(n)) return 'bus';
  if (/ของใช้|ช้อป|shop|cart/.test(n)) return 'cart';
  if (/หอ|บ้าน|เช่า|rent|home/.test(n)) return 'home';
  if (/ไฟ|น้ำ|เน็ต|internet|bill|utilit|โทร|มือถือ|phone/.test(n)) return 'bolt';
  if (/ค่าใช้|living|ใช้จ่าย|wallet/.test(n)) return 'wallet';
  if (/ผ่อน|งวด|loan|บัตร|card/.test(n)) return 'card';
  if (/เก็บ|ออม|save|make|dime/.test(n)) return 'piggy';
  return 'more';
}
const icv = (k) => ({ food: 'a', bus: 'b', cart: 'c', home: 'd', bolt: 'a', card: 'b', piggy: 'c', bank: 'd', more: 'd', cal: 'b', bill: 'd', wallet: 'a', income: 'c' })[k] || 'a';
const chip4 = (k) => `<span class="c4-ic" style="background:var(--ic-${icv(k)})">${IC4[k] || IC4.more}</span>`;
const li4 = (k, title, sub, val, attrs = '', cls = '') => `<div class="li4 ${cls}"${attrs}>${chip4(k)}<span class="t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${val != null ? `<span class="v">${val}</span>` : ''}</div>`;
const ymd4 = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
// ป้ายสถานะแผน (ทั้งรอบ) ใช้ทั้งการ์ด Today และค่ากิน ให้ตรงกับ Home / รายงานวันนี้ ใน hub
const pill4 = (st) => `<span class="c4-pill ${st.cls === 'good' ? '' : 'bad'}">${st.cls === 'good' ? L4('ตามแผน', 'On plan') : st.cls === 'bad' ? L4('เกินงบ', 'Over budget') : L4('เร็วกว่าแผน', 'Over pace')}</span>`;
function v4Cards(vm, st) {
  const b = vm.budget;
  const leftToday = b.allowedToday - b.spentToday;
  const cards = [];
  cards.push(['Today', card4('', 'wallet', 'a', L4('วันนี้', 'Today'), pill4(st),
    `<b class="c4-n ${leftToday < 0 ? 'bad' : ''}">${leftToday < 0 ? '−' : ''}${plain(Math.abs(leftToday))}<small>${t('currency')}</small></b>
     <span class="c4-s">${leftToday < 0 ? L4('ใช้เกินวันนี้', 'Over today') : L4('ใช้ได้อีกวันนี้', 'Left to spend today')} · ${L4('ใช้ไป', 'spent')} ${plain(b.spentToday)} / ${plain(b.allowedToday)}</span>
     ${seg4(b.allowedToday ? b.spentToday / b.allowedToday : 1)}`)]);
  cards.push(['Cycle', card4(' role="button" tabindex="0" data-goto="cycles"', 'cal', 'b', L4('รอบนี้', 'This cycle'), `<span class="c4-pill">${L4(`อีก ${b.days} วันเงินเข้า`, `Payday in ${b.days}d`)}</span>`,
    `<b class="c4-n">${Math.round(b.pct)}<small>% ${L4('ใช้ไป', 'used')}</small></b>
     <span class="c4-s">${L4('เหลือ', '')} ${plain(Math.abs(b.left))} ${t('currency')} ${b.left < 0 ? L4('(เกินงบ)', 'over budget') : L4(`จาก ${plain(b.budget)}`, `left of ${plain(b.budget)}`)}</span>
     ${seg4(b.pct / 100)}
     <span class="c4-s sm">${b.ahead > 0 ? L4(`เร็วกว่าแผน ${plain(b.ahead)} ${t('currency')}`, `${plain(b.ahead)} over plan`) : L4(`ช้ากว่าแผน ${plain(-b.ahead)} ${t('currency')}`, `${plain(-b.ahead)} under plan`)}</span>`)]);
  const sc0 = vm.savingsCycles.get(vm.key);
  if (vm.current && vm.current.categories) {
    const food = Calc.foodActual(vm.current, sc0);
    const plan = Math.round(food.budget * Math.min(1, (b.plannedPct || 0) / 100));
    const overF = food.total > plan;
    cards.push(['Food', card4(' role="button" tabindex="0" data-goto="cycles"', 'food', 'c', L4('ค่ากิน', 'Food'), pill4(st),
      `<b class="c4-n">${plain(Math.abs(plan - food.total))}<small>${t('currency')}</small></b>
       <span class="c4-s">${overF ? L4('เกินแผนค่ากินถึงวันนี้', 'Over the food plan so far') : L4('ต่ำกว่าแผนค่ากินถึงวันนี้', 'Under the food plan so far')} · ${plain(food.total)} / ${plain(food.budget)}</span>
       ${seg4(plan ? food.total / plan : 0, 10)}`)]);
  }
  const act = vm.loans.items.filter((i) => !i.done);
  if (act.length) {
    const big = act.slice().sort((x, y) => y.totalMonths - x.totalMonths)[0];
    const next = act.map((i) => i.nextDue).filter(Boolean).sort((x, y) => +new Date(x) - +new Date(y))[0];
    cards.push(['Loans', card4(' role="button" tabindex="0" data-goto="fixed"', 'bill', 'd', L4('ผ่อน', 'Loans'), next ? `<span class="c4-pill">${L4('งวดถัดไป', 'Next')} ${esc(Calc.fmtDate(next))}</span>` : '',
      `<b class="c4-n">${plain(vm.loans.now)}<small>${t('currency')}</small></b>
       <span class="c4-s">${L4(`ต่อเดือน · ${act.length} รายการ`, `a month · ${act.length} loans`)}</span>
       ${seg4(big.paid / big.totalMonths)}
       <span class="c4-s sm">${esc(big.name || '')} ${L4(`จ่ายแล้ว ${big.paid} จาก ${big.totalMonths} งวด`, `${big.paid} of ${big.totalMonths} paid`)}</span>`)]);
  }
  const sv = vm.savings;
  if (sv && sv.total != null) {
    const parts = [sv.make != null ? 'Make' : '', sv.stock?.value != null ? (sv.stock.symbol || L4('หุ้น', 'Stock')) : ''].filter(Boolean).join(' + ');
    cards.push(['Savings', card4(' role="button" tabindex="0" data-v4-sav', 'piggy', 'c', L4('เงินเก็บ', 'Savings'), '',
      `<b class="c4-n">${plain(sv.total)}<small>${t('currency')}</small></b>
       <span class="c4-s">${esc(parts)}</span>
       ${sv.stock?.pnl != null ? `<span class="c4-s sm ${sv.stock.pnl < 0 ? 'bad' : ''}">${t('stock_pnl', signed(sv.stock.pnl))}</span>` : ''}`)]);
  }
  v4Pos = Math.min(v4Pos, cards.length - 1);
  return `<div class="c4-sw" id="v4sw" aria-label="${L4('สรุป ปัดซ้ายขวา', 'Summary, swipe')}">${cards.map((c) => c[1]).join('')}</div>
    <div class="c4-dots" id="v4dots">${cards.length > 1 ? cards.map(([n], i) => `<button type="button" class="${i === v4Pos ? 'on' : ''}" data-i="${i}" aria-label="${n}"><i></i></button>`).join('') : ''}</div>`;
}
function bindV4Swipe() {
  const sw = $('#v4sw');
  if (!sw || sw.dataset.bound) return;
  sw.dataset.bound = '1';
  if (v4Pos && sw.children[v4Pos]) sw.scrollLeft = sw.children[v4Pos].offsetLeft - sw.children[0].offsetLeft;
  sw.addEventListener('scroll', () => {
    const first = sw.children[0]; if (!first) return;
    const i = Math.round(sw.scrollLeft / (first.offsetWidth + 12));
    if (i === v4Pos) return;
    v4Pos = i;
    $$('#v4dots button').forEach((x, k) => x.classList.toggle('on', k === i));
  }, { passive: true });
  $('#v4dots')?.addEventListener('click', (e) => {
    const x = e.target.closest('button[data-i]'); if (!x) return;
    const c = sw.children[Number(x.dataset.i)];
    if (c) sw.scrollTo({ left: c.offsetLeft - sw.children[0].offsetLeft, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
const sheetWrap = document.createElement('div');
sheetWrap.className = 'sheet4-wrap';
sheetWrap.hidden = true;
sheetWrap.innerHTML = '<div class="scrim4" data-x></div><div class="sheet4" role="dialog" aria-modal="true"><div class="grab4"></div><div class="sb4"></div></div>';
document.body.append(sheetWrap);
const sheetEl = $('.sheet4', sheetWrap);
function openSheet4(html) {
  $('.sb4', sheetWrap).innerHTML = html;
  sheetEl.scrollTop = 0;
  if (sheetWrap.hidden) { sheetWrap.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => sheetWrap.classList.add('on'))); }
}
function closeSheet4() {
  if (sheetWrap.hidden) return;
  sheetWrap.classList.remove('on');
  setTimeout(() => { sheetWrap.hidden = true; }, 380);
}
let sheetY = null;
sheetEl.addEventListener('touchstart', (e) => { sheetY = sheetEl.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
sheetEl.addEventListener('touchend', (e) => { if (sheetY != null && e.changedTouches[0].clientY - sheetY > 80) closeSheet4(); sheetY = null; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet4(); });
const TH_WD = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const EN_WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function sheetCycle() {
  const vm = viewModel();
  return { vm, c: vm.cycles.find((x) => x.key === state.cycleKey) || vm.current };
}
// วัน: ‹ วันที่ › · ใช้ไป / งบวันนี้ · แยกหมวดพร้อมรายการ (แบบ mock daySheet)
let day4Key = null;
function daySheet(key) {
  const prevKey = sheetWrap.hidden ? null : day4Key;
  day4Key = key;
  const { vm, c } = sheetCycle();
  const d = Calc.dailyBreakdown(c, vm.now);
  const days = d.days.filter((x) => Calc.parseYmd(x.date)).slice().reverse();
  const k = days.findIndex((x) => ymd4(Calc.parseYmd(x.date)) === key);
  if (k < 0) return;
  const day = days[k], date = Calc.parseYmd(day.date);
  const isToday = Calc.daysBetween(vm.now, date) === 0;
  const lim = d.limit || 0;
  const cats = new Map();
  day.rows.forEach((r) => { const n = r.category || L4('อื่นๆ', 'Other'); if (!cats.has(n)) cats.set(n, []); cats.get(n).push(r); });
  const nav = (dir, x) => `<button type="button" class="ib4" ${x ? `data-day4="${ymd4(Calc.parseYmd(x.date))}"` : 'disabled'} aria-label="${dir < 0 ? L4('วันก่อน', 'Previous day') : L4('วันถัดไป', 'Next day')}">${dir < 0 ? IC4.back : IC4.next}</button>`;
  openSheet4(`<div class="pg4-row">${nav(-1, days[k - 1])}<div class="pager-title"><b>${esc(Calc.fmtDate(date))}</b><small>${LANG === 'en' ? EN_WD[date.getDay()] : `วัน${TH_WD[date.getDay()]}`}${isToday ? L4(' · วันนี้', ' · today') : ''}</small></div>${nav(1, days[k + 1])}</div>
    <div class="card4 flat4 c4center"><small class="dim4">${L4('ใช้ไป / งบวันนี้', 'Spent / daily budget')}</small>
      <b class="big4 sm">${plain(day.total)}<i> / ${plain(lim)}</i></b>
      <div class="trk4 ${day.over ? 'bad' : ''}"><i style="width:${lim ? Math.min(100, (day.total / lim) * 100).toFixed(1) : 0}%"></i></div>
      <span class="c4-pill ${day.over ? 'bad' : ''}">${day.over ? `${L4('เกิน', 'Over by')} ${plain(day.total - lim)} ${t('currency')}` : `${L4('เหลือ', 'Left')} ${plain(lim - day.total)} ${t('currency')}`}</span></div>
    ${[...cats].map(([n, rows]) => `<div class="card4 flat4">${li4(icOf(n), esc(n), `${rows.length} ${L4('รายการ', 'items')}`, money(rows.reduce((a, r) => a + r.amount, 0)), '', 'flat')}
      <div class="hr4"></div>${rows.map((r) => `<div class="rowx4 it4"><span>${esc(r.item) || '–'}${r.note ? ` <i class="dim4">· ${esc(r.note)}</i>` : ''}</span><span>${money(r.amount)}</span></div>`).join('')}</div>`).join('')}`);
  if (prevKey && prevKey !== key && !RM4.matches) {
    const dir = key > prevKey ? 1 : -1;
    [...$('.sb4', sheetWrap).children].forEach((n, k) => n.animate && n.animate([{ transform: `translateX(${dir * 44}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 320, delay: Math.min(k, 5) * 26, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  }
}
// หมวด: ยอดรอบนี้ · กราฟ 10 วันล่าสุด · รายการแต่ละวัน (แตะ = ดูวันนั้น) (แบบ mock catSheet)
function catSheet(name) {
  const { vm, c } = sheetCycle();
  const income = name === '__income';
  const rows = income ? c.incomeRows : (c.categories.find((x) => x.name === name)?.rows || []);
  const total = rows.reduce((a, r) => a + (r.amount || 0), 0);
  const food = !income && name === 'กิน' && isNamed(c) ? Calc.foodActual(c, vm.savingsCycles.get(c.key)) : null;
  const byDay = new Map();
  rows.forEach((r) => { const d = Calc.parseYmd(r.date); const k = d ? ymd4(d) : '-'; if (!byDay.has(k)) byDay.set(k, { d, rows: [] }); byDay.get(k).rows.push(r); });
  const list = [...byDay.values()].sort((a, b) => (b.d || 0) - (a.d || 0));
  const sum = (x) => x.rows.reduce((a, r) => a + r.amount, 0);
  const pts = list.filter((x) => x.d).slice(0, 10).reverse().map((x) => ({ l: String(x.d.getDate()), v: sum(x) }));
  openSheet4(`<div class="li4 flat">${chip4(income ? 'income' : icOf(name))}<span class="t"><b class="h4x">${income ? t('income') : esc(name)}</b><small>${esc(cycleRange(c))}</small></span><span class="v">${money(food ? food.total : total)}${food ? `<small class="dim4">/ ${plain(food.budget)}</small>` : ''}</span></div>
    ${food ? `<div class="trk4 ${food.total > food.budget ? 'bad' : ''}"><i style="width:${Math.min(100, (food.total / food.budget) * 100).toFixed(1)}%"></i></div>` : ''}
    ${pts.length > 1 ? `${bars4(pts)}<p class="pg4-sub">${L4('10 วันล่าสุดที่มีรายการ', 'Last 10 days with spending')}</p>` : ''}
    <div class="card4 flat4 list4">${list.map((x) => `<div class="li4 tap" ${x.d ? `data-day4="${ymd4(x.d)}"` : ''}><span class="t"><b>${x.d ? esc(Calc.fmtDayMonth(x.d)) : t('no_date')}</b><small>${x.rows.map((r) => esc(r.item || '–')).join(' · ')}</small></span><span class="v">${money(sum(x))}</span></div>`).join('') || `<p class="empty">${t('no_expense')}</p>`}</div>`);
}
sheetWrap.addEventListener('click', (e) => {
  if (e.target.closest('[data-x]')) { closeSheet4(); return; }
  const d = e.target.closest('[data-day4]');
  if (d && !d.disabled) daySheet(d.dataset.day4);
});
$('#view-cycles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cal-day]');
  if (b) { daySheet(b.dataset.calDay); return; }
  const s = e.target.closest('summary[data-cat4]');
  if (s) { e.preventDefault(); catSheet(s.dataset.cat4); }
});
$('#view-today').addEventListener('click', (e) => {
  if (e.target.closest('[data-v4-sav]')) showTab('loans');
});

function renderToday(vm) {
  const el = $('#view-today');
  if (!state.data) {
    el.innerHTML = state.syncError
      ? `<div class="banner bad">${esc(t('load_failed', state.syncError))}</div>`
      : `<p class="empty-state">${t('loading')}</p>`;
    return;
  }
  const b = vm.budget;
  const over = b.spentToday > b.allowedToday;
  const st = paceStatus(b);
  const banner = !state.setup
    ? `<div class="banner">${t('demo')} <button data-tab="settings">${t('connect_sheet')}</button></div>`
    : state.syncError ? `<div class="banner bad">${esc(t('sync_failed', state.syncError))}</div>` : '';
  const invalid = vm.current.invalid ? `<p class="hint warn">${t('invalid_rows', vm.current.invalid)}</p>` : '';
  const blk = vm.block;
  el.innerHTML = `${banner}
    ${v4Cards(vm, st)}
    ${invalid}
    ${v4MoneyCard(vm)}
    ${v4NextPay(vm)}`;
}

// การ์ดบัญชี + เงินเก็บ แบบ mock: แถวบัญชี (ปุ่มเปิดแอปถ้าตั้งลิงก์ไว้) · เงินเก็บรวม · กล่อง Make / หุ้น
function v4MoneyCard(vm) {
  const accounts = Calc.accountSummary(state.data.accounts);
  const sv = vm.savings;
  if (!accounts.length && !(sv && sv.total != null)) return '';
  const acc = accounts.map((a) => `<div class="row4">${chip4('bank')}<span class="t"><small>${esc(a.name)}</small><b class="num4 ${a.amount < 0 ? 'bad' : ''}">${a.amount < 0 ? '−' : ''}${baht(Math.abs(a.amount))}${unit()}</b>
      ${a.reserved.map((r) => `<small>${esc(t('includes', r.name, ''))}${money(r.amount)}</small>`).join('')}</span>
      ${state.links[a.name] ? `<button type="button" class="btn4" data-open-link="${esc(a.name)}">${L4('เปิดแอป', 'Open app')}</button>` : ''}</div>`).join('<div class="hr4"></div>');
  const tiles = sv ? [sv.make != null ? ['Make', sv.make] : null, sv.stock?.value != null ? [sv.stock.symbol || L4('หุ้น', 'Stock'), sv.stock.value] : null].filter(Boolean) : [];
  const save = sv && sv.total != null ? `${acc ? '<div class="hr4"></div>' : ''}<div class="row4 tap" data-v4-sav>${chip4('piggy')}<span class="t"><small>${L4('เงินเก็บรวม', 'Total savings')}</small><b class="num4">${baht(sv.total)}${unit()}</b></span>${IC4.next}</div>
      ${tiles.length ? `<div class="grid4">${tiles.map(([n, v], k) => `<div class="acct4"><span><i class="sw4 ${k ? 'b' : ''}"></i>${esc(n)}</span><b class="num4">${baht(v)}${unit()}</b></div>`).join('')}</div>` : ''}` : '';
  return `<section class="panel card4">${acc}${save}</section>`;
}
function v4NextPay(vm) {
  const act = vm.loans.items.filter((i) => !i.done && i.nextDue);
  if (!act.length) return '';
  const n = act.slice().sort((a, b) => +new Date(a.nextDue) - +new Date(b.nextDue))[0];
  const days = Math.max(0, Calc.daysBetween(vm.now, new Date(n.nextDue)));
  return `<section class="panel card4 tap" data-goto="fixed">${li4('cal', esc(n.name), `${L4('จ่ายถัดไป', 'Next payment')} · ${days ? L4(`อีก ${days} วัน`, `in ${days} days`) : L4('วันนี้', 'today')} · ${esc(Calc.fmtDate(n.nextDue))}`, money(n.monthly))}</section>`;
}

/* ---------- รอบเงินเดือน ---------- */
const itemRow = (r) => `<li>
  <span class="item-name">${esc(r.item) || '–'}</span><span class="item-amt">${money(r.amount)}</span>
  <span class="item-sub">${dayLabel(r.date)}${r.note ? ` · ${esc(r.note)}` : ''}</span>
</li>`;


// ปฏิทินของรอบ แบบ mock: สีตามยอดต่อวันเทียบงบต่อวัน (ในงบ · เกือบเต็ม · เกิน) · แตะวัน = ดูรายการของวันนั้นใต้ปฏิทิน
function v4Calendar(c, now) {
  if (!c.start || !c.end) return cycleDays(c, now);
  const d = Calc.dailyBreakdown(c, now);
  const by = new Map(d.days.map((x) => { const p = Calc.parseYmd(x.date); return [p ? ymd4(p) : x.date, x]; }));
  const total = Calc.daysBetween(c.start, c.end) + 1;
  const pad = (new Date(c.start).getDay() + 6) % 7;
  const wd = LANG === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
  let cells = '';
  for (let k = 0; k < total; k++) {
    const day = new Date(c.start.getFullYear(), c.start.getMonth(), c.start.getDate() + k);
    const key = ymd4(day), x = by.get(key);
    const fut = Calc.daysBetween(now, day) > 0;
    const cls = x ? (x.over ? 'bad' : d.limit && x.total >= d.limit * 0.8 ? 'warn' : 'ok') : fut ? 'fut' : 'zero';
    const isToday = Calc.daysBetween(now, day) === 0;
    cells += `<button type="button" class="cal4-d ${cls}${isToday ? ' today' : ''}" data-cal-day="${key}" ${x ? '' : 'disabled'} style="${k === 0 ? `grid-column-start:${pad + 1}` : ''}">${day.getDate()}</button>`;
  }
  const sel = state.calDay && by.get(state.calDay);
  const selDate = sel && Calc.parseYmd(sel.date);
  return `<section class="panel card4 cal4">
    <div class="cal4-top"><div><small>${L4('งบต่อวัน', 'Daily budget')}</small><b class="num4">${d.limit != null ? plain(d.limit) : '–'}${unit()}</b></div>
      <div class="r"><b class="${d.overCount ? 'bad' : ''}">${L4(`เกิน ${d.overCount} จาก ${d.elapsed ?? 0} วัน`, `Over on ${d.overCount} of ${d.elapsed ?? 0} days`)}</b><small>${d.days.reduce((a, x) => a + x.rows.length, 0)} ${L4('รายการ', 'items')}</small></div></div>
    <div class="cal4-g">${wd.map((w) => `<span class="cal4-w">${w}</span>`).join('')}${cells}</div>
    <div class="cal4-leg"><span><i class="ok"></i>${L4('ในงบ', 'In budget')}</span><span><i class="warn"></i>${L4('เกือบเต็ม', 'Near')}</span><span><i class="bad"></i>${L4('เกิน', 'Over')}</span><em>${L4('แตะวันเพื่อดูรายการ', 'Tap a day')}</em></div>
    ${false ? `<div class="cal4-list"><b>${esc(selDate ? Calc.fmtDate(selDate) : sel.date)} · ${money(sel.total)}</b>${sel.rows.map((r) => li4(icOf(r.category || r.item), esc(r.item) || '–', esc(r.category || ''), money(r.amount))).join('')}</div>` : ''}
  </section>`;
}
function renderCycles(vm) {
  const el = $('#view-cycles');
  if (!state.data) { el.innerHTML = `<p class="empty-state">${t('no_data')}</p>`; return; }
  const list = vm.cycles;
  let idx = list.findIndex((c) => c.key === state.cycleKey);
  if (idx < 0) idx = list.findIndex((c) => c.key === vm.key);
  const c = list[idx];
  state.cycleKey = c.key;
  const left = Calc.round2(Calc.BUDGET - c.expense);
  const back = c.key === vm.key ? '' : `<button data-cycle-now>${t('back_current')}</button>`;
  const used = Math.min(1, c.expense / Calc.BUDGET);
  const older = list[idx + 1], newer = list[idx - 1];
  el.innerHTML = `<section class="panel card4 pager4 m4" id="cyclePager">
      <div class="pg4-row"><button type="button" class="ib4" data-cyc-step="1" ${older ? '' : 'disabled'} aria-label="${L4('รอบก่อน', 'Previous')}">${IC4.back}</button>
        <div class="pager-title"><b>${esc(cycleRange(c))}</b><small>${L4('ใช้', 'Spent')} ${plain(c.expense)} / ${plain(Calc.BUDGET)} ${t('currency')}</small></div>
        <button type="button" class="ib4" data-cyc-step="-1" ${newer ? '' : 'disabled'} aria-label="${L4('รอบถัดไป', 'Next')}">${IC4.next}</button></div>
      <div class="trk4 ${left < 0 ? 'bad' : ''}"><i style="width:${(used * 100).toFixed(1)}%"></i></div>
      ${c.key === vm.key ? '' : `<button type="button" class="now4" data-cycle-now>${IC4.back4}${L4('กลับรอบปัจจุบัน', 'Back to this cycle')}</button>`}
    </section>
    ${c.invalid ? `<p class="hint warn">${t('invalid_rows', c.invalid)}</p>` : ''}
    ${v4Calendar(c, vm.now)}
    <h3 class="sec4">${L4('แยกหมวด', 'By category')}</h3>
    ${cycleCategories(c, vm)}`;
}

// ต่อรอบ: ดึงจาก MAKE (แท็บเงินเก็บ ประเภท ออก) และค่ากินจริงเทียบงบ 6,400
function cycleExtras(c, vm) {
  if (!isNamed(c) || !state.data?.savings || state.data.savings.error) return '';
  const sc = vm.savingsCycles.get(c.key);
  const food = Calc.foodActual(c, sc);
  const over = food.over > 0;
  return `<section class="panel cycle-extra">
    <div class="sv-row"><span>${t('make_pulled')}</span><b>${money(sc ? sc.out : 0)}</b></div>
    <div class="sv-row"><span>${t('food_actual')}<small>Daily Log ${amount(food.daily)} + MAKE ${amount(food.fromMake)}</small></span><b class="${over ? 'bad' : ''}">${amount(food.total)}<i> / ${whole(food.budget)}</i></b></div>
    ${bar((food.total / food.budget) * 100, over)}
    <p class="sv-note ${over ? 'bad' : 'good'}">${over ? t('food_over', money(food.over)) : t('food_left', money(-food.over))}</p>
  </section>`;
}

function pickCycleView(name) {
  state.cycleView = name;
  store.set(KEYS.cycleView, name);
  renderCycles(viewModel());
}

function cycleCategories(c, vm) {
  // ค่ากินมีงบ (6,400) → แสดง ใช้ / งบ และ เหลือ/เกิน แบบ mock · หมวดอื่นแถบ = สัดส่วนของรอบ
  const food = vm && isNamed(c) ? Calc.foodActual(c, vm.savingsCycles.get(c.key)) : null;
  const catRow = (cat) => {
    const isFood = food && cat.name === 'กิน';
    const used = isFood ? food.total : cat.total;
    const p = isFood ? used / food.budget : (c.expense > 0 ? cat.total / c.expense : 0);
    const note = isFood ? (used > food.budget ? `<small class="bad">${L4('เกินงบ', 'Over by')} ${money(used - food.budget)}</small>` : `<small>${L4('เหลือ', 'Left')} ${money(food.budget - used)}</small>`)
      : `<small>${Math.round(p * 100)}% ${L4('ของรอบ', 'of the cycle')}</small>`;
    return `<details>
        <summary data-cat4="${esc(cat.name)}">${chip4(icOf(cat.name))}<span class="row-name">${esc(cat.name)}</span><b>${money(used)}${isFood ? `<i class="dim4"> / ${plain(food.budget)}</i>` : ''}</b>${CHEV_D}${bar(p * 100, isFood && used > food.budget)}${note}</summary>`;
  };
  return `<section class="panel list">
      ${c.categories.length ? c.categories.map((cat) => `${catRow(cat)}
        <ul class="items">${cat.rows.map(itemRow).join('')}</ul>
      </details>`).join('') : `<p class="empty">${t('no_expense')}</p>`}
    </section>
    ${c.incomeRows.length ? `<section class="panel list"><details>
      <summary data-cat4="__income">${chip4('income')}<span class="row-name">${t('income')}</span><b>${money(c.income)}</b>${CHEV_D}</summary>
      <ul class="items">${c.incomeRows.map(itemRow).join('')}</ul>
    </details></section>` : ''}`;
}

// รายวัน: หลอดเต็มเมื่อใช้ครบงบต่อวัน วันที่เกินเป็นสีแดงและมีข้อความบอกยอดที่เกิน
function cycleDays(c, now) {
  const d = Calc.dailyBreakdown(c, now);
  if (!d.days.length) return `<section class="panel list"><p class="empty">${t('no_expense')}</p></section>`;
  const dayName = (s) => {
    const date = Calc.parseYmd(s);
    if (!date) return t('no_date');
    return Calc.daysBetween(date, now) === 0 ? t('today_label') : Calc.fmtDayMonth(date);
  };
  const head = d.limit != null ? `<p class="day-head">${t('day_limit', money(d.limit))} · ${t('over_days', d.overCount, d.elapsed)}</p>` : '';
  return `${head}<section class="panel list">
    ${d.days.map((day) => `<details>
      <summary><span class="row-name">${esc(dayName(day.date))}</span><b class="${day.over ? 'bad' : ''}">${money(day.total)}</b>${CHEV_D}${bar(d.limit ? (day.total / d.limit) * 100 : 0, day.over)}${day.over ? `<small class="bad">${t('over_by', money(day.overBy))}</small>` : ''}</summary>
      <ul class="items">${day.rows.map((r) => `<li><span class="item-name">${esc(r.item) || '–'}</span><span class="item-amt">${money(r.amount)}</span>
        <span class="item-sub">${esc(r.category) || '-'}${r.note ? ` · ${esc(r.note)}` : ''}</span></li>`).join('')}</ul>
    </details>`).join('')}
  </section>`;
}

/* ---------- Fixed cost ---------- */
function renderFixed(vm) {
  const el = $('#view-fixed');
  const list = vm.blocks;
  if (!list.length) { el.innerHTML = `<p class="empty-state">${t('no_fix')}</p>`; return; }
  let idx = list.findIndex((x) => x.ym === (state.fixYm || vm.fixYm));
  if (idx < 0) idx = list.findIndex((x) => x.ym === vm.fixYm);
  if (idx < 0) idx = list.length - 1;
  const b = list[idx];
  state.fixYm = b.ym;
  const range = Calc.fixPeriod(b.ym);
  const loanItems = Calc.loanRows(b.items, vm.loans.items, b.ym);
  const ln = loanItems.reduce((a, i) => a + (i.amount || 0), 0);
  const fx = b.total - ln;
  const pc = (v) => (b.income ? Math.max(0, Math.min(100, (v / b.income) * 100)).toFixed(1) : 0);
  const { items, now: monthly, timeline, pending } = vm.loans;
  const active = items.filter((i) => !i.done);
  el.innerHTML = `<section class="panel card4 pager4 m4" id="fixPager">
      <div class="pg4-row"><button type="button" class="ib4" data-fix-step="-1" ${list[idx - 1] ? '' : 'disabled'} aria-label="${L4('เดือนก่อน', 'Previous month')}">${IC4.back}</button>
        <div class="pager-title"><b>${esc(Calc.fmtYmLong(b.ym))}</b><small>${esc(Calc.fmtRange(range.start, range.end))}</small></div>
        <button type="button" class="ib4" data-fix-step="1" ${list[idx + 1] ? '' : 'disabled'} aria-label="${L4('เดือนถัดไป', 'Next month')}">${IC4.next}</button></div>
      ${b.ym === vm.fixYm ? '' : `<button type="button" class="now4" data-fix-now>${IC4.back4}${L4('กลับเดือนปัจจุบัน', 'Back to this month')}</button>`}
    </section>
    <section class="panel card4 sum4">
      <small>${L4('เงินเดือน', 'Salary')}</small>
      <b class="big4">${plain(b.income)}<i>${t('currency')}</i></b>
      <div class="trk4 two"><i style="width:${pc(fx)}%"></i>${ln ? `<i class="b" style="width:${pc(ln)}%"></i>` : ''}</div>
      <div class="cols4 ${ln ? 'c3' : ''}"><div><span><i class="sw4"></i>Fixed</span><b>${plain(fx)}</b></div>${ln ? `<div><span><i class="sw4 b"></i>${L4('ผ่อน', 'Loans')}</span><b>${plain(ln)}</b></div>` : ''}<div><span>${L4('เหลือใช้', 'Left')}</span><b class="${b.balance < 0 ? 'bad' : 'acc4'}">${b.balance < 0 ? '−' : ''}${plain(Math.abs(b.balance))}</b></div></div>
      <p class="pg4-sub">${L4('จ่ายประจำรวม', 'Regular payments')} ${plain(b.total)} ${t('currency')} · ${b.income ? Math.round((b.total / b.income) * 100) : 0}% ${L4('ของเงินเดือน', 'of salary')}</p>
    </section>
    <h3 class="sec4">Fixed cost · ${esc(Calc.fmtYmLong(b.ym))}</h3>
    <section class="panel card4 list4">${b.items.filter((i) => !loanItems.includes(i)).map((i) => li4(icOf(i.name), esc(i.name), '', i.amount == null ? '-' : money(i.amount))).join('')}</section>
    ${items.length ? `<h3 class="sec4">${L4('ผ่อน', 'Loans')}</h3>
    ${active.map((i) => `<section class="panel card4">
        ${li4('card', esc(i.name), `${L4('งวดถัดไป', 'Next')} ${esc(Calc.fmtDate(i.nextDue))} · ${L4('หมด', 'ends')} ${esc(Calc.fmtYm(i.endMonth))}`, money(i.monthly), '', 'flat')}
        <div class="trk4"><i style="width:${Math.max(0, Math.min(100, i.pct)).toFixed(1)}%"></i></div>
        <div class="rowx4"><span>${L4('ผ่อนแล้ว', 'Paid')} ${money(i.paidAmount)} (${Math.round(i.pct)}%)</span><span>${L4('เหลือ', 'Left')} ${money(i.leftAmount)}</span></div>
      </section>`).join('') || `<p class="empty">${t('no_active')}</p>`}
    ${pending.length ? `<p class="hint">${esc(t('not_included', pending.map((i) => i.name).join(', ')))}</p>` : ''}
    <section class="panel card4"><b class="h4">${L4('ไทม์ไลน์ผ่อน', 'Loan timeline')}</b>${loanTimeline(monthly, timeline)}</section>` : ''}`;
}

/* ---------- การผ่อน ---------- */
// ไทม์ไลน์: อ่านเป็นลำดับเหตุการณ์ว่าเดือนไหนยอดเปลี่ยนเท่าไร
function loanTimeline(monthly, timeline) {
  if (!timeline.length) return `<p class="empty">${t('no_changes')}</p>`;
  const what = (e) => [...e.started.map((n) => t('tl_start', n)), ...e.ended.map((n) => t('tl_end', n))].join(' · ');
  return `<ol class="events">
    <li class="now"><i></i><b>${t('now')}</b><span class="ev-amt">${money(monthly)}</span></li>
    ${timeline.map((e) => `<li><i></i><b>${esc(Calc.fmtYm(e.ym))}</b><span class="ev-amt">${signed(e.delta)}</span>
      <small>${esc(what(e))}</small><small class="ev-left">${e.after > 0 ? t('tl_left', money(e.after)) : t('debt_free')}</small></li>`).join('')}
  </ol>`;
}

const fact = (k, v) => `<div><span>${esc(k)}</span><b>${v}</b></div>`;

function loanRow(i) {
  return `<details>
    <summary>${chip4('card')}<span class="row-name">${esc(i.name)}</span><b>${i.paid}/${i.totalMonths}</b>${CHEV_D}${bar(i.pct)}<small>${t('loan_line', money(i.monthly), esc(Calc.fmtYm(i.endMonth)))}</small></summary>
    <div class="facts">
      ${fact(t('paid'), money(i.paidAmount))}
      ${fact(t('remaining'), money(i.leftAmount))}
      ${fact(t('full_amount'), money(i.fullAmount))}
      ${fact(t('next_due'), esc(Calc.fmtDate(i.nextDue)))}
    </div>
  </details>`;
}

function bars4(pts) {
  const W = 300, H = 120, max = Math.max(1, ...pts.map((p) => Math.abs(p.v))) * 1.1, gap = W / pts.length, bw = Math.min(30, gap * 0.6);
  return `<svg class="bars4" viewBox="0 0 ${W} ${H + 18}" aria-hidden="true">${pts.map((p, k) => {
    const h = (Math.abs(p.v) / max) * H, x = k * gap + (gap - bw) / 2, last = k === pts.length - 1;
    return `<rect x="${x.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="5" class="${p.v < 0 ? 'neg' : ''}${last ? ' hi' : ''}"/>
      <text x="${(x + bw / 2).toFixed(1)}" y="${H + 14}" text-anchor="middle">${esc(p.l)}</text>${last ? `<text class="v" x="${(x + bw / 2).toFixed(1)}" y="${Math.max(10, H - h - 6).toFixed(1)}" text-anchor="middle">${p.v < 0 ? '−' : ''}${Math.abs(p.v) >= 1000 ? `${Math.round(Math.abs(p.v) / 1000)}k` : Math.round(Math.abs(p.v))}</text>` : ''}`;
  }).join('')}</svg>`;
}
function renderLoans(vm) {
  const el = $('#view-loans');
  const sv = vm.savings;
  if (!state.data || !sv) { el.innerHTML = `<p class="empty-state">${t('no_data')}</p>`; return; }
  const sign = (n) => `${n < 0 ? '−' : '+'}${baht(Math.abs(n))}`;
  const inC = sv.inThisCycle ?? 0, outC = Math.abs(sv.outThisCycle ?? 0), net = inC - outC;
  const st = sv.stock;
  const parts = [sv.make != null ? ['Make', sv.make, L4('บัญชีเงินเก็บหลัก', 'Main savings'), ''] : null,
    st && st.value != null ? [st.symbol || L4('หุ้น', 'Stocks'), st.value, L4('หุ้น / กองทุน', 'Stocks / funds'), 'b'] : null].filter(Boolean);
  const tot = sv.total ?? parts.reduce((a, p) => a + p[1], 0);
  // 6 รอบล่าสุด: เก็บเพิ่มสุทธิต่อรอบ (เข้า − ออก ของ MAKE) และยอด Make ย้อนหลัง (ยอดตอนนี้ − สุทธิของรอบหลังจากนั้น)
  const keys = Array.from({ length: 6 }, (_, k) => Calc.ymAdd(vm.key, k - 5));
  const nets = keys.map((k) => { const c = vm.savingsCycles.get(k); return c ? c.in - c.out : 0; });
  const lab = (k) => String(Calc.fmtYm(Calc.ymAdd(k, 1))).split(' ')[0];
  let bal = sv.make ?? tot;
  const bals = keys.map(() => 0);
  for (let k = 5; k >= 0; k--) { bals[k] = bal; bal -= nets[k]; }
  const mode = state.savChart || 'bal';
  const pts = keys.map((k, n) => ({ l: lab(k), v: mode === 'bal' ? bals[n] : nets[n] }));
  const f = state.savF || 'all';
  const rows = (vm.savingsCycles.get(vm.key)?.rows || [])
    .map((r, n) => { const a = Calc.parseNum(r.amount); return { ...r, n, amt: a == null ? null : (r.type === 'ออก' || a < 0 ? -Math.abs(a) : Math.abs(a)) }; })
    .filter((r) => r.amt != null && (f === 'all' || (f === 'in' ? r.amt > 0 : r.amt < 0)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.n - a.n);
  const shown = state.savingsAll ? rows : rows.slice(0, 12);
  const seg = (name, opts, cur) => `<div class="seg4" role="tablist">${opts.map(([k, l]) => `<button type="button" data-${name}="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  el.innerHTML = `<section class="panel card4 sum4 left">
      <small>${L4('เงินเก็บรวม', 'Total savings')}</small>
      <b class="big4">${plain(tot)}<i>${t('currency')}</i></b>
      <p class="sv4-line"><span class="${net < 0 ? 'bad' : 'good'}">${sign(net)} ${L4('รอบนี้', 'this cycle')}</span><span>· ${L4('เข้า', 'in')} ${baht(inC)} ${L4('ออก', 'out')} ${baht(outC)}</span></p>
      ${parts.length > 1 ? `<div class="trk4 two">${parts.map((p) => `<i class="${p[3]}" style="width:${tot ? ((p[1] / tot) * 100).toFixed(1) : 0}%"></i>`).join('')}</div>` : ''}
      <div class="grid4">${parts.map(([n, v, d, c]) => `<div class="acct4"><span><i class="sw4 ${c}"></i>${esc(n)}<em>${tot ? Math.round((v / tot) * 100) : 0}%</em></span><b class="num4">${baht(v)}${unit()}</b><small>${esc(d)}</small></div>`).join('')}</div>
    </section>
    <section class="panel card4">
      <b class="h4">${L4('กราฟ 6 เดือน', '6-month chart')}</b>
      ${seg('sav-chart', [['bal', L4('ยอดสะสม', 'Balance')], ['net', L4('เก็บเพิ่มต่อเดือน', 'Saved per month')]], mode)}
      ${bars4(pts)}
      <p class="pg4-sub">${mode === 'bal' ? `Make · ${L4('ยอดย้อนหลังคำนวณจากรายการเข้า-ออก', 'past balances worked out from transactions')}` : `${L4('เฉลี่ย', 'Average')} ${baht(Math.round(nets.reduce((a, x) => a + x, 0) / 6))} / ${L4('เดือน', 'month')}`}</p>
    </section>
    ${st && st.value != null ? `<section class="panel card4">${li4('chart', L4('หุ้น / กองทุน', 'Stocks / funds'), `${esc(st.symbol || '')} · ${L4('มูลค่า', 'value')} ${baht(st.value)}`, st.pnl != null ? `<span class="${st.pnl < 0 ? 'bad' : 'good'}">${sign(st.pnl)}</span>` : null, '', 'flat')}</section>` : ''}
    <h3 class="sec4">${L4('รายการเข้า-ออก', 'In and out')}</h3>
    ${seg('sav-f', [['all', L4('ทั้งหมด', 'All')], ['in', L4('เข้า', 'In')], ['out', L4('ออก', 'Out')]], f)}
    <section class="panel card4 list4">${shown.length ? shown.map((r) => {
      const d = Calc.parseYmd(r.date);
      const cat = r.category && r.category !== '-' ? r.category : r.type;
      return `<div class="li4"><i class="sw4 ${r.amt < 0 ? 'o' : ''}"></i><span class="t"><b>${esc(r.item) || '–'}</b><small>${d ? Calc.fmtDayMonth(d) : esc(r.date)} · ${esc(cat || '')}</small></span><span class="v ${r.amt < 0 ? 'bad' : 'good'}">${sign(r.amt)}</span></div>`;
    }).join('') : `<p class="empty">${L4('รอบนี้ยังไม่มีรายการ', 'Nothing this cycle yet')}</p>`}</section>
    ${rows.length > 12 ? `<button type="button" class="btn4 full" data-savings-all>${state.savingsAll ? t('show_less') : t('show_all', rows.length)}</button>` : ''}`;
}
$('#view-loans').addEventListener('click', (e) => {
  const a = e.target.closest('[data-sav-chart]'), b = e.target.closest('[data-sav-f]');
  if (a) { state.savChart = a.dataset.savChart; renderLoans(viewModel()); }
  if (b) { state.savF = b.dataset.savF; renderLoans(viewModel()); }
});
$('#refreshBtn').addEventListener('click', (e) => { const b = e.currentTarget; b.classList.add('spin'); Promise.resolve(sync()).finally(() => b.classList.remove('spin')); });
$('#view-fixed').addEventListener('click', (e) => {
  const x = e.target.closest('[data-fix-step]');
  if (!x || x.disabled) return;
  const vm = viewModel();
  const i = vm.blocks.findIndex((b) => b.ym === state.fixYm);
  const nb = vm.blocks[i + Number(x.dataset.fixStep)];
  if (nb) { state.fixYm = nb.ym; renderFixed(vm); slide4($('#view-fixed'), Number(x.dataset.fixStep)); }
});
$('#view-cycles').addEventListener('click', (e) => {
  const x = e.target.closest('[data-cyc-step]');
  if (!x || x.disabled) return;
  const vm = viewModel();
  const idx = vm.cycles.findIndex((c) => c.key === state.cycleKey);
  const c = vm.cycles[idx + Number(x.dataset.cycStep)];
  if (c) { state.cycleKey = c.key; renderCycles(vm); slide4($('#view-cycles'), -Number(x.dataset.cycStep)); }
});
// เลื่อนซ้ายขวาแบบแอป (5 ธ.ค. 2026): เนื้อหาใหม่ไหลเข้าจากฝั่งที่ไป (ย้อนหลัง = จากซ้าย · ถัดไป = จากขวา) · ปัดบนการ์ดเดือน/ปฏิทินก็เปลี่ยนได้
const RM4 = matchMedia('(prefers-reduced-motion: reduce)');
function slide4(root, dir) {
  if (!root || RM4.matches || !dir) return;
  [...root.children].forEach((c, i) => {
    const t = c.classList.contains('pager4') ? c.querySelector('.pager-title') : c;
    if (!t || !t.animate) return;
    t.animate([{ transform: `translateX(${dir * 44}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 340, delay: Math.min(i, 5) * 28, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  });
}
function swipe4(el, sel, cb) {
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', (e) => { x0 = e.target.closest(sel) ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) cb(dx < 0 ? 1 : -1);   // ปัดซ้าย = ไปข้างหน้า (ใหม่กว่า)
  });
}
swipe4($('#view-cycles'), '#cyclePager, .cal4', (d) => { const b = $(`#view-cycles [data-cyc-step="${-d}"]`); if (b && !b.disabled) b.click(); });
swipe4($('#view-fixed'), '#fixPager', (d) => { const b = $(`#view-fixed [data-fix-step="${d}"]`); if (b && !b.disabled) b.click(); });
swipe4(sheetEl, '.sb4', (d) => { const b = $(`.pg4-row .ib4[aria-label="${d < 0 ? L4('วันก่อน', 'Previous day') : L4('วันถัดไป', 'Next day')}"]`, sheetWrap); if (b && !b.disabled) b.click(); });

/* ---------- สลับหน้า ---------- */
function markTab(name) {
  $('#tabs').style.setProperty('--i', TABS.indexOf(name));
  $$('#tabs [data-tab]').forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}

let enterTimer;
// ชิ้นส่วนเลื่อนเข้าทีละชิ้นตามทิศทาง เอาคลาสออกเพื่อไม่ให้เล่นซ้ำตอน sync
function playEnter(els, dir) {
  els.forEach((el) => {
    el.style.setProperty('--dir', dir);
    el.classList.remove('enter');
    void el.offsetWidth;
    el.classList.add('enter');
  });
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => { $$('.enter').forEach((el) => el.classList.remove('enter')); }, 1100);
}

function showTab(name) {
  const dir = Math.sign(TABS.indexOf(name) - TABS.indexOf(state.tab));
  state.tab = name;
  markTab(name);
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  $('#scroll').scrollTop = 0;
  if (name === 'settings') initSettings();
  render();
  if (dir) playEnter([$(`#view-${name}`), $('#titles')], dir);
}

// เปลี่ยนภาษาทั้งแอป ข้อความในหน้า HTML ใช้ data-i18n ส่วนที่เหลือมาจาก render()
function applyLanguage() {
  document.documentElement.lang = LANG;
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $('#tabs').setAttribute('aria-label', t('nav_label'));
  if (state.tab === 'settings') initSettings();
  render();
}

function render() {
  const vm = viewModel();
  renderToday(vm);
  bindV4Swipe();
  renderCycles(vm);
  renderFixed(vm);
  renderLoans(vm);
  $('#pageTitle').textContent = t(`title_${state.tab}`);
  renderSynced();
  $('#pageSub').textContent = state.data && state.tab !== 'settings' && vm.current.start ? `${L4('รอบเงินเดือน', 'Pay cycle')} ${Calc.fmtDayMonth(vm.current.start)} – ${Calc.fmtDayMonth(vm.current.end)}` : '';
  $('#pageTitle').textContent = { today: 'Finance', cycles: 'This cycle', fixed: 'Bills', loans: 'Savings', settings: 'Settings' }[state.tab] || '';
  // ป้ายนับวันเงินเข้า: น้ำในป้ายเพิ่มตามวันที่ผ่านไปของรอบ
  const pay = $('#payday');
  pay.hidden = !state.data || state.tab === 'settings';
  $('span', pay).textContent = t('payday', vm.budget.days);
  $('i', pay).style.width = `${Math.max(8, vm.budget.plannedPct).toFixed(1)}%`;
}

// "อัปเดต 5 นาทีที่แล้ว" ใต้แถบบน · ระหว่างซิงก์ = "กำลังอัปเดต…"
function agoText(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  return m < 1 ? t('ago_now') : m < 60 ? t('ago_min', m) : m < 1440 ? t('ago_hr', Math.round(m / 60)) : t('ago_day', Math.round(m / 1440));
}
function renderSynced() {
  const el = $('#syncedAt');
  if (!el) return;
  el.textContent = !state.setup ? '' : state.loading ? t('updating') : state.synced ? t('updated_ago', agoText(state.synced)) : '';
  el.classList.toggle('err', !!state.syncError && !state.loading);
}
setInterval(renderSynced, 30000);

/* ---------- ตั้งค่า ---------- */
function parseSetup(text) {
  const s = text.trim();
  let u;
  try { u = new URL(s); } catch { return null; }
  const k = u.searchParams.get('k');
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(u.href) || !k) return null;
  return { url: `${u.origin}${u.pathname}`, k };
}

function markSeg(seg, value, attr) {
  const buttons = $$('button', seg);
  seg.style.setProperty('--n', buttons.length);
  seg.style.setProperty('--i', Math.max(0, buttons.findIndex((b) => b.dataset[attr] === value)));
  buttons.forEach((b) => b.classList.toggle('active', b.dataset[attr] === value));
}

function renderThemeControls() {
  const theme = loadTheme();
  const locked = PALETTES[theme.palette]?.force;
  $('#themeSeg').classList.toggle('locked', !!locked);
  markSeg($('#themeSeg'), locked || theme.mode, 'themeMode');
  const dark = document.documentElement.getAttribute('data-theme') === 'dark'
    || (theme.mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('#palettes').innerHTML = Object.entries(PALETTES).map(([id, p]) => `
    <button type="button" class="palette${id === theme.palette ? ' active' : ''}" data-palette="${id}" aria-pressed="${id === theme.palette}">
      <i style="background:${gradientOf((p[dark ? 'dark' : 'light'] || p.light || p.dark).g)}"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></i>${esc(t(`pal_${id}`))}
    </button>`).join('');
}

function renderBuddyChoices() {
  $('#buddies').innerHTML = BUDDIES.map((id) => `<button type="button" class="buddy-choice${id === state.buddy ? ' active' : ''}" data-choose="${id}" aria-pressed="${id === state.buddy}">
    <i>${renderBuddy(id, 1, 'good')}</i><span>${esc(t(`buddy_${id}`))}</span><small>${esc(t(`kind_${id}`))}</small>
  </button>`).join('');
}

// แสดงลิงก์ที่เข้ารหัสแล้วเป็นภาษาที่อ่านออก ถ้าถอดไม่ได้ให้แสดงตามที่เก็บไว้
const readableLink = (url) => { if (!url) return ''; try { return decodeURI(url); } catch { return url; } };

// ช่องลิงก์ของแต่ละบัญชีที่อ่านได้จากชีต บันทึกต่อเครื่อง
function renderLinks() {
  if (!$('#links')) return;
  const accounts = Calc.accountSummary(state.data?.accounts);
  $('#links').innerHTML = accounts.length ? `${accounts.map((acc) => `<label class="field link-row">
      <span>${esc(acc.name)}</span>
      <input type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" data-link-for="${esc(acc.name)}" value="${esc(readableLink(state.links[acc.name]))}" placeholder="kplus://">
    </label>`).join('')}<p class="hint">${esc(t('link_hint'))}</p>`
    : `<p class="hint">${esc(t('no_accounts_yet'))}</p>`;
}

function openAccountLink(name) {
  const url = state.links[name];
  if (!url) return;
  // ลิงก์เว็บเปิดนอกแอป ลิงก์ของแอปอื่นให้ iOS ส่งต่อเอง
  if (/^https?:/i.test(url)) window.open(url, '_blank', 'noopener');
  else location.href = url;
}

// แก้/เลิกเชื่อมต่อทำที่หน้าตั้งค่าของ Alpha แล้ว ที่นี่แสดงแค่สถานะ
function renderConnection(editing = false) {
  const connected = !!state.setup;
  $('#connCard').hidden = !connected;
  $('#connActions').hidden = true;
  $('#setupEditor').hidden = true;
  $('#cancelEditBtn').hidden = !connected;
  if (connected) {
    const at = new Date(state.synced);
    $('#connSynced').textContent = state.synced ? t('last_update', `${Calc.fmtDate(at)} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`) : '';
  }
  $('#setupInput').value = editing && connected ? `${state.setup.url}?k=${state.setup.k}` : '';
  $('#settingsStatus').textContent = connected ? '' : t('not_connected');
  $('#settingsStatus').className = 'hint';
  // ยังไม่เชื่อม: โชว์ข้อความสถานะนอกช่องแก้ (ช่องแก้ซ่อนแล้ว)
  $('#connNote').textContent = connected ? '' : t('not_connected');
}

function initSettings() {
  renderThemeControls();
  markSeg($('#langSeg'), LANG, 'lang');
  renderBuddyChoices();
  renderLinks();
  renderConnection();
  $('#appVersion').textContent = APP_VERSION;
}

function pickMode(mode) {
  saveTheme({ ...loadTheme(), mode });
  renderThemeControls();
}
function pickLanguage(lang) {
  setLanguage(lang);
  applyLanguage();
}
$('#themeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-mode]');
  if (b) pickMode(b.dataset.themeMode);
});
$('#langSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-lang]');
  if (b) pickLanguage(b.dataset.lang);
});
$('#palettes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-palette]');
  if (!b) return;
  saveTheme({ ...loadTheme(), palette: b.dataset.palette });
  renderThemeControls();
  renderBuddyChoices();
});
$('#buddies').addEventListener('click', (e) => {
  const b = e.target.closest('[data-choose]');
  if (!b) return;
  state.buddy = b.dataset.choose;
  store.set(KEYS.buddy, state.buddy);
  renderBuddyChoices();
  render();
});
$('#links')?.addEventListener('change', (e) => { // หน้า HTML เวอร์ชันเก่าอาจยังไม่มีช่องนี้
  const input = e.target.closest('[data-link-for]');
  if (!input) return;
  const url = Calc.normalizeLink(input.value);
  if (url === null) { input.setCustomValidity(t('bad_link')); input.reportValidity(); toast(t('bad_link'), 3500); return; }
  input.setCustomValidity('');
  const links = { ...state.links };
  if (url) links[input.dataset.linkFor] = url; else delete links[input.dataset.linkFor];
  state.links = links;
  store.set(KEYS.links, links);
  toast(t('link_saved'));
  render();
});
$('#editLinkBtn').addEventListener('click', () => { renderConnection(true); $('#setupInput').focus(); });
$('#cancelEditBtn').addEventListener('click', () => renderConnection());

$('#saveSetupBtn').addEventListener('click', async () => {
  const setup = parseSetup($('#setupInput').value);
  const status = $('#settingsStatus');
  if (!setup) {
    status.textContent = t('bad_setup');
    status.className = 'hint bad';
    return;
  }
  status.textContent = t('testing');
  status.className = 'hint';
  try {
    const data = await apiGet(setup);
    state.setup = setup;
    store.set(KEYS.setup, setup);
    saveData(data);
    state.cycleKey = null; state.fixYm = null;
    showTab('today');
    toast(t('connected_toast'));
  } catch (err) {
    status.textContent = err.message === 'unauthorized' ? t('bad_token') : t('connect_failed', err.message);
    status.className = 'hint bad';
  }
});

$('#clearSetupBtn').addEventListener('click', () => {
  if (!confirm(t('confirm_clear'))) return;
  [KEYS.setup, KEYS.data, KEYS.synced].forEach((k) => store.del(k));
  state.setup = null; state.synced = null; state.syncError = null;
  state.data = demoData();
  state.cycleKey = null; state.fixYm = null;
  showTab('today');
});

/* ---------- gesture: ดึงลงเพื่อรีเฟรช ---------- */
const PULL_TRIGGER = 70;
let g = null;

$('#scroll').addEventListener('touchstart', (e) => {
  if (e.touches.length > 1) return;
  const tc = e.touches[0];
  g = { y: tc.clientY, x: tc.clientX, mode: null, pull: 0, atTop: $('#scroll').scrollTop <= 0, inner: $('#page') };
}, { passive: true });

$('#scroll').addEventListener('touchmove', (e) => {
  if (!g) return;
  const tc = e.touches[0];
  const dx = tc.clientX - g.x, dy = tc.clientY - g.y;
  if (!g.mode) {
    if (dy > 8 && g.atTop && dy > Math.abs(dx)) { g.mode = 'pull'; g.inner.classList.add('pulling'); }
    else if (Math.abs(dy) > 8 || Math.abs(dx) > 10) g.mode = 'none';
  }
  if (g.mode !== 'pull') return;
  e.preventDefault();
  g.pull = Math.min(130, dy * 0.5);
  g.inner.style.transform = `translateY(${g.pull}px)`;
  const ptrEl = $('#ptr');
  const p = Math.min(1, g.pull / PULL_TRIGGER);
  ptrEl.style.opacity = p;
  ptrEl.style.transform = `translateY(${g.pull * 0.6 - 20}px) scale(${0.6 + p * 0.4})`;
}, { passive: false });

const endPull = () => {
  if (!g) return;
  const cur = g;
  g = null;
  if (cur.mode !== 'pull') return;
  cur.inner.classList.remove('pulling');
  if (cur.pull >= PULL_TRIGGER) refreshFromPull(cur.inner);
  else resetPull(cur.inner);
};
$('#scroll').addEventListener('touchend', endPull);
$('#scroll').addEventListener('touchcancel', endPull);

function resetPull(inner) {
  inner.style.transform = '';
  const ptrEl = $('#ptr');
  ptrEl.classList.remove('loading');
  ptrEl.style.opacity = '';
  ptrEl.style.transform = '';
}

async function refreshFromPull(inner) {
  const ptrEl = $('#ptr');
  inner.style.transform = 'translateY(56px)';
  ptrEl.style.transform = 'translateY(14px) scale(1)';
  ptrEl.style.opacity = 1;
  ptrEl.classList.add('loading');
  if (state.setup) await sync();
  else { await wait(600); toast(t('no_sheet')); }
  resetPull(inner);
}

/* ---------- ลากเลือก: ไฮไลท์ตามนิ้ว ปล่อยที่ตัวเลือกไหนก็เลือกตัวนั้น ใช้กับแถบเมนูและปุ่มในหน้าตั้งค่า ---------- */
function dragSelect(el, { names, preview, commit, restore }) {
  const START = 6; // ขยับเกินเท่านี้จึงนับเป็นการลาก น้อยกว่านี้เป็นการแตะปกติ
  let drag = null;
  let swallowClick = false;
  const geometry = () => {
    const r = el.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    return { left: r.left + el.clientLeft + pad, slot: (el.clientWidth - pad * 2) / names().length };
  };
  const finish = (name) => {
    el.classList.remove('dragging');
    el.style.removeProperty('--x');
    drag = null;
    if (name) commit(name); else restore();
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.x) < START) return;
      drag.moved = true;
      el.classList.add('dragging');
      try { el.setPointerCapture(e.pointerId); } catch { /* ไม่รองรับก็ลากได้ */ }
    }
    const { left, slot } = geometry();
    const list = names();
    const pos = Math.max(0, Math.min(slot * (list.length - 1), e.clientX - left - slot / 2));
    el.style.setProperty('--x', `${pos}px`);
    drag.name = list[Math.round(pos / slot)];
    preview(drag.name);
  });
  el.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) { drag = null; return; }
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 300);
    finish(drag.name);
  });
  el.addEventListener('pointercancel', () => { if (drag) finish(null); });
  el.addEventListener('click', (e) => {
    if (swallowClick) { swallowClick = false; e.stopPropagation(); }
  }, true);
}

dragSelect($('#tabs'), {
  names: () => TABS,
  preview: markTab,
  commit: (name) => { if (name !== state.tab) showTab(name); else markTab(name); },
  restore: () => markTab(state.tab),
});
dragSelect($('#themeSeg'), {
  names: () => $$('#themeSeg button').map((b) => b.dataset.themeMode),
  preview: (name) => markSeg($('#themeSeg'), name, 'themeMode'),
  commit: pickMode,
  restore: renderThemeControls,
});
dragSelect($('#langSeg'), {
  names: () => $$('#langSeg button').map((b) => b.dataset.lang),
  preview: (name) => markSeg($('#langSeg'), name, 'lang'),
  commit: pickLanguage,
  restore: () => markSeg($('#langSeg'), LANG, 'lang'),
});

/* ---------- ปัดซ้ายขวาเพื่อเปลี่ยนรอบ ---------- */
function stepPeriod(kind, d) {
  const vm = viewModel();
  if (kind === 'cycles') {
    // รายการรอบเรียงใหม่ไปเก่า d = 1 คือรอบที่ใหม่กว่า
    const i = vm.cycles.findIndex((c) => c.key === state.cycleKey);
    const next = vm.cycles[i - d];
    if (!next) return false;
    state.cycleKey = next.key;
    renderCycles(vm);
  } else {
    const i = vm.blocks.findIndex((b) => b.ym === state.fixYm);
    const next = vm.blocks[i + d];
    if (!next) return false;
    state.fixYm = next.ym;
    renderFixed(vm);
  }
  return true;
}

const LOAD_MS = 420; // ตัวเลขเป็นแถบโหลดครู่หนึ่งหลังปล่อยนิ้ว แล้วยอดใหม่ค่อย ๆ ปรากฏ
let revealTimer;

// ปัดเปลี่ยนเดือน: การ์ดอยู่กับที่ เลื่อนเฉพาะชื่อเดือน ลากเกินครึ่งจอตัวเลขจะจางเหมือนกำลังโหลด
// ปล่อยแล้วชื่อเดือนใหม่เลื่อนเข้ามา ตัวเลขเป็นแถบโหลดครู่หนึ่ง แล้วยอดใหม่ค่อย ๆ ปรากฏ
function swipePeriods(view, kind) {
  const FLICK = 0.6; // พิกเซลต่อมิลลิวินาที ปัดเร็วแม้ยังไม่ถึงครึ่งจอก็นับ
  let s = null;
  let swallowClick = false;
  const title = () => $('.pager-title', view);
  const hasNext = (d) => {
    const vm = viewModel();
    if (kind === 'cycles') return !!vm.cycles[vm.cycles.findIndex((c) => c.key === state.cycleKey) - d];
    return !!vm.blocks[vm.blocks.findIndex((b) => b.ym === state.fixYm) + d];
  };
  const reset = () => {
    view.classList.remove('loading');
    const el = title();
    if (!el) return;
    el.classList.add('pager-back-anim');
    el.style.transform = '';
    el.style.opacity = '';
    setTimeout(() => el.classList.remove('pager-back-anim'), 300);
  };

  view.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('.segmented')) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: false, dx: 0 };
  });
  view.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
      if (Math.abs(dx) < 12) return;
      s.on = true;
      s.width = view.clientWidth || 1;
      s.can = { 1: hasNext(1), '-1': hasNext(-1) };
      try { view.setPointerCapture(e.pointerId); } catch { /* ไม่รองรับก็ปัดได้ */ }
    }
    s.dx = dx;
    const d = dx < 0 ? 1 : -1;
    const ok = s.can[d];
    const move = ok ? dx : dx * 0.2; // สุดรอบแล้ว ยืดได้นิดเดียว
    const el = title();
    el.style.transform = `translateX(${move.toFixed(1)}px)`;
    el.style.opacity = (1 - Math.min(1, Math.abs(move) / s.width) * 0.7).toFixed(3);
    s.armed = ok && Math.abs(dx) > s.width / 2;
    view.classList.toggle('loading', s.armed);
  });
  view.addEventListener('pointerup', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const cur = s;
    s = null;
    if (!cur.on) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 300);
    const d = cur.dx < 0 ? 1 : -1;
    const fast = Math.abs(cur.dx) / Math.max(1, performance.now() - cur.t) > FLICK && Math.abs(cur.dx) > 40;
    if (!(cur.can[d] && (cur.armed || fast))) { reset(); return; }
    view.classList.add('loading');
    view.classList.remove('reveal');
    stepPeriod(kind, d);
    const el = title();
    el.style.setProperty('--from', `${d * 60}px`);
    el.classList.add('pager-in');
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      view.classList.remove('loading');
      view.classList.add('reveal');
      revealTimer = setTimeout(() => view.classList.remove('reveal'), 400);
    }, LOAD_MS);
  });
  view.addEventListener('pointercancel', () => { if (s?.on) reset(); s = null; });
  view.addEventListener('click', (e) => {
    if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); }
  }, true);
}
swipePeriods($('#view-cycles'), 'cycles');


/* ---------- wiring ---------- */
// แถบบนย่อตัวเมื่อเลื่อนลง
$('#scroll').addEventListener('scroll', (e) => {
  $('.shell').classList.toggle('scrolled', e.target.scrollTop > 12);
}, { passive: true });

// การ์ดที่กดขยาย: เลื่อนให้เห็นครบ ไม่โดนแถบเมนูบัง ถ้าสูงเกินจอให้เห็นหัวการ์ดก่อน
$('#scroll').addEventListener('toggle', (e) => {
  const el = e.target;
  if (el.tagName !== 'DETAILS' || !el.open) return;
  requestAnimationFrame(() => {
    const r = el.getBoundingClientRect();
    const bottom = $('#tabs').getBoundingClientRect().top - 14;
    const top = $('#appBar').getBoundingClientRect().bottom + 6;
    const dy = Math.min(r.bottom - bottom, r.top - top);
    if (dy > 0) $('#scroll').scrollBy({ top: dy, behavior: 'smooth' });
  });
}, true);

document.addEventListener('click', (e) => {
  const pet = e.target.closest('[data-buddy]');
  if (pet) {
    if (pet.closest('#buddies')) return; // ในหน้าตั้งค่าแตะเพื่อเลือก ไม่ใช่เล่น
    const kind = pet.dataset.buddy;
    const cls = kind === 'tree' ? 'shake' : kind === 'alpha' ? 'talk' : 'bliss';
    pet.classList.remove(cls);
    void pet.offsetWidth;
    pet.classList.add(cls);
    if (kind === 'tree') burstLeaves(pet);
    setTimeout(() => pet.classList.remove(cls), cls === 'bliss' ? 1700 : cls === 'talk' ? 2600 : 800);
    return;
  }
  const linked = e.target.closest('[data-open-link]');
  if (linked) { openAccountLink(linked.dataset.openLink); return; }
  const cycleView = e.target.closest('[data-cycle-view]');
  if (cycleView) { pickCycleView(cycleView.dataset.cycleView); return; }
  const tab = e.target.closest('[data-tab]');
  if (tab) { showTab(tab.dataset.tab); return; }
  const goto = e.target.closest('[data-goto]');
  if (goto) {
    if (goto.dataset.fix) state.fixYm = goto.dataset.fix;
    showTab(goto.dataset.goto);
    return;
  }
  if (e.target.closest('[data-cycle-now]')) { state.cycleKey = null; render(); slide4($('#view-cycles'), 1); return; }
  if (e.target.closest('[data-savings-all]')) { state.savingsAll = !state.savingsAll; render(); return; }
  if (e.target.closest('[data-fix-now]')) { state.fixYm = null; render(); slide4($('#view-fixed'), 1); }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.setup) sync({ quiet: true });
  else render(); // วันอาจเปลี่ยนระหว่างที่พับแอปไว้
});

// ปิดการซูม: บีบนิ้ว และแตะสองครั้ง
['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouchEnd < 300 && !e.target.closest('input, textarea')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(console.error);
}

applyLanguage();
if (state.setup) sync({ quiet: true });

// ลิงก์ตรงจาก Hub เช่น /finance-app/#loans, #cycles, #fixed, #settings
function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (TABS.includes(id) && id !== state.tab) showTab(id);
}
openFromHash();
window.addEventListener('hashchange', openFromHash);
