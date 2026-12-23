import { createClient } from '../vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { esc, baht, dateLabel, addDays } from '../common.js';

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById('app');
const $ = (id) => document.getElementById(id);
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const must = ({ data, error }) => { if (error) throw error; return data; };

// ลิงก์ตั้งบัญชีร้านครั้งแรกมี ?setup=รหัส ถ้าไม่มีจะไม่แสดงปุ่มสมัคร
const setup = new URLSearchParams(location.search).get('setup');
let view = 'up', timer;

function payState(o) {
  if (o.source !== 'customer') return o.paid ? 'paid' : 'unpaid';
  if (o.paid) return 'paid';
  if (o.status === 'cancelled') return o.auto_cancelled ? 'expired' : 'cancelled';
  if (o.slip_path) return 'slip';
  if (o.pay_later) return 'cash';
  if (o.pay_method === 'cash') return 'cash_wait';
  return Date.now() - new Date(o.created_at) > 30 * 60e3 ? 'expired' : 'awaiting';
}
const PAY = { paid: ['จ่ายแล้ว', 'ok'], slip: ['มีสลิป รอเช็คยอด', 'wait'], awaiting: ['รอลูกค้าโอน', 'wait'], expired: ['หมดเวลาโอน', 'bad'], cash: ['จ่ายสดตอนรับ', 'ok'], cash_wait: ['ขอจ่ายสด รอรับออเดอร์', 'wait'], cancelled: ['ยกเลิก', 'bad'], unpaid: ['ยังไม่จ่าย', 'wait'] };
// ออเดอร์ที่ต้องเตรียมของ: ไม่รวมที่ยังรอโอน รอรับออเดอร์ ยกเลิก หรือรับไปแล้ว
const toPrepare = (o) => o.status === 'pending' && !['awaiting', 'expired', 'cash_wait'].includes(payState(o));

async function start() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return renderLogin();
  if (!must(await db.rpc('is_shop_admin'))) { await db.auth.signOut(); return renderLogin('บัญชีนี้ไม่มีสิทธิ์จัดการร้าน'); }
  refresh();
}

function renderLogin(msg = '') {
  clearTimeout(timer);
  app.innerHTML = `<form class="card narrow" id="login"><h2>${setup ? 'ตั้งบัญชีร้าน' : 'เข้าสู่ระบบร้าน'}</h2>
    ${setup ? '<p class="muted">ใส่อีเมลและตั้งรหัสผ่านใหม่อย่างน้อย 8 ตัว ถ้าตั้งไว้แล้ว ใส่ของเดิมเพื่อเข้าสู่ระบบ</p>' : ''}
    <label class="field">อีเมล<input id="email" type="email" autocomplete="username" required></label>
    <label class="field">รหัสผ่าน<input id="pass" type="password" autocomplete="current-password" required minlength="8"></label>
    <div class="err" id="err" role="alert">${esc(msg)}</div>
    <button class="btn block" type="submit">${setup ? 'ตั้งบัญชีและเข้าสู่ระบบ' : 'เข้าสู่ระบบ'}</button></form>`;
  $('login').onsubmit = async (e) => {
    e.preventDefault();
    const creds = { email: $('email').value.trim(), password: $('pass').value };
    let { data, error } = await db.auth.signInWithPassword(creds);
    if (setup && error?.code === 'invalid_credentials') ({ data, error } = await db.auth.signUp({ ...creds, options: { data: { setup }, emailRedirectTo: location.href.split(/[?#]/)[0] } }));
    if (!error && data.session) return start();
    $('err').textContent = !error || error.code === 'email_not_confirmed' ? 'ส่งลิงก์ยืนยันไปที่อีเมลแล้ว กดยืนยัน แล้วกลับมาเข้าสู่ระบบที่หน้านี้'
      : error.code === 'invalid_credentials' ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
      : /Database error|ปิดรับ|ต้องใช้ลิงก์/.test(error.message) ? 'มีบัญชีร้านอยู่แล้ว ตรวจอีเมลและรหัสผ่านอีกครั้ง' : error.message;
  };
}

const tabs = () => `<nav class="tabs">${[['up', 'ที่จะถึง'], ['past', 'ที่ผ่านมา'], ['cancel', 'ยกเลิก'], ['set', 'ตั้งค่า']].map(([k, t]) => `<button data-view="${k}" aria-current="${k === view}">${t}</button>`).join('')}<button id="out">ออกจากระบบ</button></nav>`;
function bindTabs() {
  app.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => { view = b.dataset.view; refresh(); }; });
  $('out').onclick = async () => { await db.auth.signOut(); renderLogin(); };
}

async function refresh() {
  clearTimeout(timer);
  const shown = view;
  try {
    if (shown === 'set') return await renderSettings();
    let q = db.from('preorders').select('*, preorder_items(qty, unit_price, products(name, sort_order))').limit(200);
    if (shown === 'cancel') q = q.eq('status', 'cancelled').order('created_at', { ascending: false });
    else q = shown === 'up' ? q.neq('status', 'cancelled').gte('pickup_date', today()).order('pickup_date').order('id') : q.neq('status', 'cancelled').lt('pickup_date', today()).order('pickup_date', { ascending: false }).order('id');
    const orders = must(await q);
    if (shown !== view) return;
    renderOrders(orders);
    const unseen = orders.filter((o) => !o.seen).map((o) => o.id);
    if (unseen.length) must(await db.from('preorders').update({ seen: true }).in('id', unseen));
  } catch (e) {
    app.innerHTML = `${tabs()}<div class="card err" role="alert">โหลดไม่สำเร็จ: ${esc(e.message)}</div>`; bindTabs();
  }
  if (view !== 'set') timer = setTimeout(refresh, 30000);
}

const total = (o) => o.preorder_items.reduce((t, i) => t + i.qty * i.unit_price, 0);
const sorted = (o) => [...o.preorder_items].sort((a, b) => a.products.sort_order - b.products.sort_order);

function actions(o) {
  const p = payState(o), out = [];
  const add = (act, label, main) => out.push(`<button data-act="${act}" data-id="${o.id}" class="${main ? 'main' : ''}">${label}</button>`);
  if (o.slip_path) add('slip', 'ดูสลิป');
  if (o.status === 'cancelled') { add('restore', 'กู้คืน'); return out.join(''); }
  if (o.status === 'picked') { add('unpick', 'ยังไม่ได้รับ'); return out.join(''); }
  if (p === 'cash_wait') add('cash', 'รับออเดอร์', true);
  if (['slip', 'awaiting', 'expired', 'unpaid'].includes(p)) add('paid', 'เงินเข้าแล้ว', p === 'slip');
  if (toPrepare(o) && p !== 'slip') add('ready', 'ทำเสร็จแล้ว', true);
  if (o.status === 'ready') add('pick', 'ลูกค้ารับแล้ว', true);
  add('cancel', 'ยกเลิก');
  return out.join('');
}

function card(o) {
  const [label, cls] = PAY[payState(o)];
  return `<div class="card"><div class="head"><span class="small muted">#${o.id}${o.is_test ? ' ทดสอบ' : ''}${o.seen ? '' : ' <b>ใหม่</b>'}</span><span class="tag ${cls}">${label}</span></div>
    <h2>${esc(o.customer)}</h2><p class="small">${esc(o.contact ?? '')}<br>เวลา: ${esc(o.pickup_time || 'ไม่ระบุ')}${o.note ? `<br>${esc(o.note)}` : ''}</p>
    <table>${sorted(o).map((i) => `<tr><td>${esc(i.products.name)} ×${i.qty}</td><td class="num">${baht(i.qty * i.unit_price)}</td></tr>`).join('')}<tr class="total"><td>รวม</td><td class="num">${baht(total(o))} บาท</td></tr></table>
    ${o.status === 'ready' ? '<p class="small">ทำเสร็จแล้ว รอลูกค้ารับ</p>' : o.status === 'picked' ? '<p class="small">ลูกค้ารับแล้ว</p>' : ''}
    <div class="acts">${actions(o)}</div></div>`;
}

function prepBox(list) {
  const sums = new Map();
  for (const o of list.filter(toPrepare)) for (const i of sorted(o)) sums.set(i.products.name, (sums.get(i.products.name) || 0) + i.qty);
  return sums.size ? `<div class="prep"><span>ต้องเตรียม</span>${[...sums].map(([n, q]) => `<span>${esc(n)} <b>${q}</b></span>`).join('')}</div>` : '';
}

function renderOrders(orders) {
  const days = [...new Set(orders.map((o) => o.pickup_date))];
  const when = (d) => (d === today() ? 'วันนี้ ' : d === addDays(today(), 1) ? 'พรุ่งนี้ ' : '') + dateLabel(d);
  app.innerHTML = tabs() + (orders.length ? days.map((d) => { const list = orders.filter((o) => o.pickup_date === d); return `<div class="day">${when(d)}</div>${view === 'up' ? prepBox(list) : ''}<div class="grid">${list.map(card).join('')}</div>`; }).join('') : '<div class="card center muted">ยังไม่มีออเดอร์</div>');
  bindTabs();
  app.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => act(orders.find((o) => o.id === Number(b.dataset.id)), b.dataset.act, b); });
}

const CHANGES = {
  paid: () => ({ paid: true, paid_at: new Date().toISOString() }),
  cash: () => ({ pay_later: true }),
  ready: () => ({ status: 'ready' }),
  pick: (o) => ({ status: 'picked', ...(o.paid ? {} : { paid: true, paid_at: new Date().toISOString() }) }),
  unpick: () => ({ status: 'ready' }),
  cancel: () => ({ status: 'cancelled', auto_cancelled: false }),
  // ออเดอร์ที่หมดเวลาโอน กู้คืนแล้วให้จ่ายตอนรับ ไม่อย่างนั้นระบบจะยกเลิกซ้ำ
  restore: (o) => ({ status: 'pending', auto_cancelled: false, ...(o.paid || o.slip_path || o.pay_method === 'cash' ? {} : { pay_later: true }) }),
};
const ASK = { paid: (o) => `เช็คแล้วว่าเงิน ${baht(total(o))} บาท เข้าบัญชีจริง`, cancel: (o) => `ยกเลิกออเดอร์ของ ${o.customer}`, pick: (o) => (o.paid ? '' : `ลูกค้ารับของและจ่ายครบ ${baht(total(o))} บาทแล้ว`) };

async function act(o, name, btn) {
  if (name === 'slip') return showSlip(o);
  const ask = ASK[name]?.(o);
  if (ask && !confirm(ask + '?')) return;
  btn.disabled = true;
  try { must(await db.from('preorders').update(CHANGES[name](o)).eq('id', o.id)); await refresh(); } catch (e) { btn.disabled = false; alert('บันทึกไม่สำเร็จ: ' + e.message); }
}

async function showSlip(o) {
  const { data, error } = await db.storage.from('slips').createSignedUrl(o.slip_path, 600);
  if (error) return alert('เปิดสลิปไม่ได้: ' + error.message);
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h2>สลิปออเดอร์ #${o.id} ยอด ${baht(total(o))} บาท</h2><img class="slip-img" style="max-height:60vh" alt="สลิป" src="${esc(data.signedUrl)}"><p class="small muted">อ้างอิง ${esc(o.slip_ref)} เช็คยอดในแอปธนาคารก่อนกดยืนยัน</p><button class="btn block" type="button">ปิด</button></div>`;
  box.onclick = (e) => { if (e.target === box || e.target.matches('.btn')) box.remove(); };
  document.body.appendChild(box);
}

const FLAGS = ['order_open', 'cash_enabled'];
const LABELS = { order_open: 'เปิดรับออเดอร์จากลูกค้า', cash_enabled: 'ให้จ่ายเงินสดตอนรับ', order_cutoff_hour: 'ปิดรับออเดอร์ของพรุ่งนี้ตอนกี่โมง (0-23)', max_sets_per_day: 'รับได้สูงสุดต่อวัน (เซ็ต)' };
async function renderSettings() {
  const [settings, products, info] = (await Promise.all([db.from('settings').select(), db.from('products').select().order('sort_order'), db.rpc('shop_info')])).map(must);
  if (view !== 'set') return;
  const val = Object.fromEntries(settings.map((s) => [s.key, Number(s.value)]));
  const testUrl = new URL('../?k=' + info.test_key, location.href).href;
  app.innerHTML = `${tabs()}<form class="card" id="setForm"><h2>การรับออเดอร์</h2>
    ${Object.keys(LABELS).map((k) => `<label class="set-row"><span>${LABELS[k]}</span>${FLAGS.includes(k) ? `<input type="checkbox" name="${k}" ${val[k] ? 'checked' : ''}>` : `<input type="number" name="${k}" min="0" ${k === 'order_cutoff_hour' ? 'max="23"' : ''} required value="${val[k]}">`}</label>`).join('')}
    <h2 style="margin-top:20px">ราคาและเมนูที่เปิดขาย</h2>
    ${products.map((p) => `<div class="set-row"><span>${esc(p.name)}</span><span class="pair"><input type="number" min="0" step="any" required name="price${p.id}" value="${p.price}" aria-label="ราคา ${esc(p.name)}"><input type="checkbox" name="active${p.id}" ${p.active ? 'checked' : ''} aria-label="เปิดขาย ${esc(p.name)}"></span></div>`).join('')}
    <button class="btn block">บันทึก</button><div class="center save-msg" id="setMsg" role="status"></div></form>
    <form class="card" id="ppForm"><h2>พร้อมเพย์รับเงิน</h2><p>${info.promptpay_tail ? `ตั้งไว้แล้ว ลงท้ายด้วย ${esc(info.promptpay_tail)}` : 'ยังไม่ได้ตั้ง ลูกค้าจะยังไม่เห็น QR'}</p>
    <label class="field">เบอร์พร้อมเพย์ เลขบัตรประชาชน หรือ e-Wallet<input id="pp" inputmode="numeric" autocomplete="off" required></label><button class="btn block">บันทึกพร้อมเพย์</button><div class="center save-msg" id="ppMsg" role="status"></div></form>
    <div class="card"><h2>ลิงก์ทดสอบ</h2><p class="muted">สั่งทดสอบได้แม้ยังไม่เปิดรับลูกค้า อย่าส่งลิงก์นี้ให้ลูกค้า</p><a class="btn ghost block" href="${esc(testUrl)}">เปิดหน้าสั่งแบบทดสอบ</a></div>`;
  bindTabs();
  $('setForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      for (const k of Object.keys(LABELS)) must(await db.from('settings').update({ value: FLAGS.includes(k) ? Number(f[k].checked) : Number(f[k].value) }).eq('key', k));
      for (const p of products) must(await db.from('products').update({ price: Number(f['price' + p.id].value), active: f['active' + p.id].checked }).eq('id', p.id));
      $('setMsg').textContent = 'บันทึกแล้ว';
    } catch (err) { $('setMsg').textContent = 'บันทึกไม่สำเร็จ: ' + err.message; }
  };
  $('ppForm').onsubmit = async (e) => {
    e.preventDefault();
    try { must(await db.rpc('set_promptpay', { p_id: $('pp').value })); refresh(); } catch (err) { $('ppMsg').textContent = err.message; }
  };
}

start();
