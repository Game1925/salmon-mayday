// หน้าพรีออเดอร์แบบเกม: กล่อง "ต้องเตรียม" + บอร์ดออเดอร์ 3 ช่อง (รอทำ / ทำเสร็จ รอรับ / รับแล้ว) + ฟอร์มปุ่ม −/+
import { CAT, fillIcon } from './stock-game.js?v=1';
import { ask } from './ask.js?v=1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (v) => num(v, Number(v) % 1 ? 2 : 0);
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_D = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = parse(iso); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ออเดอร์จากเว็บต้องจ่ายก่อน: awaiting = รอโอน (30 นาที), expired = ไม่แนบสลิปเกิน 30 นาที, slip = มีสลิปรอเช็ค, paid = เงินเข้าแล้ว
export function payState(o) {
  if (o.source !== 'customer') return null;
  if (o.paid) return 'paid';
  if (o.slip_path) return 'slip';
  if (o.status === 'cancelled') return o.auto_cancelled ? 'expired' : 'cancelled';
  if (o.pay_later) return 'cash';
  if (o.pay_method === 'cash') return 'cash_wait';
  return Date.now() - new Date(o.created_at) > 30 * 60000 ? 'expired' : 'awaiting';
}
export const countsForPrep = (o) => !['awaiting', 'expired', 'cash_wait'].includes(payState(o));
const PAY_TAG = { paid: ['จ่ายแล้ว ✓', 'ok'], slip: ['มีสลิป รอเช็ค', 'warn'], awaiting: ['รอโอน', 'warn'], expired: ['หมดเวลาโอน', 'bad'], cash: ['จ่ายสดตอนรับ', 'warn'], cash_wait: ['จ่ายสด รอยืนยัน', 'warn'] };
const unpaidWeb = (o) => o.status === 'pending' && ['awaiting', 'expired', 'cash_wait'].includes(payState(o));

// สถานะของหน้า (อยู่ข้ามการวาดใหม่)
const S = { view: 'up', day: null, form: false, editId: null };

/**
 * data: { orders (พร้อม preorder_items), fills, today, view }
 * api:  { setView(v), save(row, items, editing), slip(o), markPaid(o), ready(o), pick(o), unpick(o), cancel(o), restore(o), del(o), toast, reload }
 */
export function renderPreorders(el, data, api) {
  // วาดลงกล่องใหม่ทุกครั้ง ไม่ให้ตัวดักการกดของหน้าเก่าค้างอยู่
  const root = el;
  { const box = document.createElement('div'); el.replaceChildren(box); el = box; }
  const { orders, fills, today } = data;
  S.view = data.view;
  const fById = Object.fromEntries(fills.map((f) => [f.id, f]));
  const total = (o) => o.preorder_items.reduce((t, i) => t + i.qty * i.unit_price, 0);
  const pieces = (o) => o.preorder_items.reduce((t, i) => t + i.qty, 0);
  const due = (o) => (o.paid ? 0 : Math.max(total(o) - Number(o.deposit || 0), 0));
  const dShort = (iso) => (iso === today ? 'วันนี้' : iso === addDays(today, 1) ? 'พรุ่งนี้' : `${TH_D[parse(iso).getDay()]} ${parse(iso).getDate()}`);
  const dLong = (iso) => { const d = parse(iso); return `${TH_D[d.getDay()]} ${d.getDate()} ${TH_MONTHS[d.getMonth()]}`; };
  const editing = S.editId ? orders.find((o) => o.id === S.editId) : null;
  if (S.editId && !editing) { S.editId = null; S.form = false; }

  // ยอดที่ต้องเตรียมต่อวัน (ยังไม่รับ ไม่ยกเลิก และออเดอร์เว็บต้องแนบสลิป/จ่ายแล้ว)
  // w / wByF = ออเดอร์เว็บที่ยังรอโอน (ยังไม่ต้องทำ แต่โชว์ให้เห็นยอด)
  const prep = {};
  if (S.view === 'up') for (const o of orders) {
    if (o.status === 'picked' || o.status === 'cancelled') continue;
    const ps = payState(o);
    if (ps === 'expired') continue;
    const d = (prep[o.pickup_date] ??= { n: 0, byF: {}, w: 0, wByF: {} });
    const wait = ps === 'awaiting' || ps === 'cash_wait';
    for (const i of o.preorder_items) {
      if (wait) { d.wByF[i.product_id] = (d.wByF[i.product_id] || 0) + i.qty; d.w += i.qty; }
      else { d.byF[i.product_id] = (d.byF[i.product_id] || 0) + i.qty; d.n += i.qty; }
    }
  }
  const live = orders.filter((o) => o.status !== 'cancelled');
  const days = [...new Set(live.map((o) => o.pickup_date))].sort();
  if (S.view === 'up' && (!S.day || !days.includes(S.day))) S.day = days.includes(today) ? today : days[0] || today;
  const cancelled = orders.filter((o) => o.status === 'cancelled');

  // ---------- น้องแมวพูด ----------
  const fresh = orders.filter((o) => !o.seen && o.status !== 'cancelled').length;
  const slips = orders.filter((o) => payState(o) === 'slip' && o.status !== 'cancelled').length;
  const todayLeft = prep[today]?.n || 0;
  const waits = orders.filter((o) => unpaidWeb(o) && payState(o) === 'awaiting').length;
  const cashW = orders.filter((o) => unpaidWeb(o) && payState(o) === 'cash_wait').length;
  const [mood, line] = cashW ? ['huh', `มีลูกค้าขอจ่ายเงินสดตอนรับ ${cashW} ออเดอร์ กดรับหรือยกเลิกได้เลยเมี้ยว`] : slips ? ['peek', `มีสลิปรอเช็ค ${slips} อัน ไปดูเงินเข้าในแอปธนาคารก่อนนะเมี้ยว`]
    : fresh ? ['huh', `มีออเดอร์ใหม่ ${fresh} อัน! มาดูกันว่าใครสั่งอะไร`]
    : waits ? ['peek', `มีออเดอร์รอลูกค้าโอน ${waits} อัน ยังไม่ต้องทำนะ รอสลิปก่อน`]
    : todayLeft ? ['roger', `วันนี้ต้องทำพรีออเดอร์ ${num(todayLeft)} ชิ้น สู้ๆ เมี้ยว`]
    : days.length ? ['cool', 'วันนี้ไม่มีพรีค้าง ออเดอร์ถัดไปรออยู่ข้างล่าง'] : ['sleep', 'ยังไม่มีพรีออเดอร์เลย... ขอนอนก่อนนะ'];

  // ---------- กล่องต้องเตรียม ----------
  const prepDays = Object.keys(prep).sort();
  const pd = S.view === 'up' ? (prep[S.day] ? S.day : null) : null;
  const prepBox = () => {
    if (S.view !== 'up') return '';
    const p = pd ? prep[pd] : { n: 0, byF: {}, w: 0, wByF: {} };
    const ids = new Set([...Object.keys(p.byF), ...Object.keys(p.wByF)].map(Number));
    const shown = fills.filter((f) => ids.has(f.id) || !ids.size);
    const extra = [...ids].filter((id) => !fById[id]);
    const w = (n) => (n ? `<small class="po-w">+ รอ ${num(n)}</small>` : '');
    return `<div class="po-prep">
      <div class="top"><b>🍳 ต้องเตรียม${pd ? ` • ${esc(dLong(pd))}` : ''}</b>
        <div class="po-dchips">${prepDays.length ? prepDays.map((d) => `<button class="${d === S.day ? 'on' : ''}" data-day="${d}">${esc(dShort(d))} • ${num(prep[d].n)} ชิ้น${prep[d].w ? ` +${num(prep[d].w)}` : ''}</button>`).join('') : '<span class="muted small" style="color:#cbbba4">ยังไม่มีของต้องเตรียม</span>'}</div></div>
      ${pd ? `<div class="po-pf">${shown.map((f) => `<div>${fillIcon(f.name)} ${esc(f.name)}<b>${num(p.byF[f.id] || 0)}</b>${w(p.wByF[f.id])}</div>`).join('')}${extra.map((id) => `<div>🍣 เมนูที่ปิดขาย<b>${num(p.byF[id] || 0)}</b>${w(p.wByF[id])}</div>`).join('')}<div class="tot">รวม<b>${num(p.n)} ชิ้น</b>${w(p.w)}</div></div>
      <div class="ft"><span class="po-note">ตัวใหญ่ = ต้องทำ (จ่ายแล้ว/มีสลิป/ออเดอร์ที่จดเอง) • "+ รอ" = ลูกค้าสั่งแล้วแต่ยังไม่โอน หรือขอจ่ายสดแต่ร้านยังไม่กดรับ ยังไม่ต้องทำ</span></div>` : ''}
    </div>`;
  };

  // ---------- ตั๋วออเดอร์ ----------
  const ticket = (o) => {
    const ps = payState(o), d = due(o);
    const tags = `${o.seen ? '' : '<span class="po-tg new">ใหม่</span>'}${o.is_test ? '<span class="po-tg warn">ทดสอบ</span>' : ''}${o.source === 'customer' ? '<span class="po-tg web">เว็บ</span>' : ''}${PAY_TAG[ps] ? `<span class="po-tg ${PAY_TAG[ps][1]}">${PAY_TAG[ps][0]}</span>` : ''}${o.status === 'cancelled' && ps !== 'expired' ? '<span class="po-tg bad">ยกเลิก</span>' : ''}`;
    const items = o.preorder_items.map((i) => `<span title="${esc(fById[i.product_id]?.name ?? 'เมนูที่ปิดขาย')}">${fById[i.product_id] ? fillIcon(fById[i.product_id].name) + ' ' + esc(fById[i.product_id].name) : '🍣 เมนูที่ปิดขาย'} ×${i.qty}</span>`).join('');
    const sm = (k, t, cls = '') => `<button class="sm ${cls}" data-act="${k}" data-id="${o.id}">${t}</button>`;
    const go = (k, t, cls = '') => `<button class="go ${cls}" data-act="${k}" data-id="${o.id}">${t}</button>`;
    let acts = '';
    if (o.slip_path) acts += sm('slip', '🧾 ดูสลิป', 'slip');
    if (o.status === 'cancelled') acts += sm('restore', '↩ กู้คืน', 'ok') + sm('del', '🗑 ลบ', 'bad');
    else if (o.status === 'picked') acts += sm('unpick', '↩ ยกเลิกการรับ');
    else {
      if (ps === 'cash_wait') acts += `<div class="wait">💵 ลูกค้าขอจ่ายเงินสดตอนรับ กดรับออเดอร์ หรือ ✕ ยกเลิก</div>` + go('cash', '💵 รับออเดอร์ (จ่ายสดตอนรับ)');
      const unpaid = ps === 'awaiting' || ps === 'expired';
      if (unpaid) acts += `<div class="wait">${ps === 'expired' ? '⌛ ลูกค้าไม่แนบสลิปภายใน 30 นาที กำลังยกเลิกให้เอง' : '⏳ รอลูกค้าโอนเงิน ยังไม่ต้องทำ'}</div>` + sm('paid', '✓ จ่ายแล้ว (สลิปทาง LINE/เงินสด)', 'ok') + sm('cash', '💵 รับออเดอร์ จ่ายสดตอนรับ', 'ok');
      if (ps === 'slip') acts += go('paid', '✓ เงินเข้าแล้ว');
      if (ps === 'cash_wait') acts += '';
      else if (o.status === 'pending') acts += ps === 'slip' || unpaid ? sm('ready', '🍣 ทำเสร็จ') + sm('pick', '🎉 รับแล้ว') : go('ready', '🍣 ทำเสร็จ', 'o') + sm('pick', '🎉 รับแล้ว');
      else acts += ps === 'slip' || unpaid ? sm('pick', '🎉 รับแล้ว') : go('pick', '🎉 ลูกค้ารับแล้ว');
      acts += sm('edit', '✎ แก้') + sm('cancel', '✕', 'x');
    }
    return `<div class="po-tk ${o.status}">
      <div class="h"><span class="time">🕐 ${esc(o.pickup_time || 'ไม่ระบุเวลา')}</span><span>${tags}</span></div>
      ${o.status === 'picked' ? '<span class="stamp">รับแล้ว</span>' : ''}
      <div class="nm">${esc(o.customer)}</div>
      ${o.src ? `<div class="ct">📣 โฆษณา: <b>${esc(o.src)}</b></div>` : ''}
      ${o.contact || o.note ? `<div class="ct">${[o.contact, o.note].filter(Boolean).map(esc).join(' • ')}</div>` : ''}
      <div class="it">${items}</div>
      <div class="mn"><span>${num(pieces(o))} ชิ้น • ${money(total(o))} ฿</span>${d > 0 ? `<span class="due">ค้าง ${money(d)} ฿</span>` : '<span class="full">จ่ายครบ</span>'}</div>
      <div class="act">${acts}</div>
    </div>`;
  };

  // ---------- บอร์ด ----------
  const board = () => {
    if (S.view === 'cancel') return cancelled.length ? `<div class="po-grid">${cancelled.map(ticket).join('')}</div>` : '<p class="muted">ไม่มีออเดอร์ที่ยกเลิก</p>';
    if (S.view === 'past') {
      const byD = {};
      for (const o of orders) (byD[o.pickup_date] ??= []).push(o);
      const ds = Object.keys(byD).sort().reverse();
      return ds.length ? ds.map((d) => { const l = byD[d].filter((o) => o.status !== 'cancelled');
        return `<h3 class="po-dh">${esc(dLong(d))} <span class="muted small">${l.length} ออเดอร์ • ${num(l.reduce((t, o) => t + pieces(o), 0))} ชิ้น • ${money(l.reduce((t, o) => t + total(o), 0))} ฿</span></h3><div class="po-grid">${byD[d].map(ticket).join('')}</div>`; }).join('')
        : '<p class="muted">ยังไม่มีออเดอร์ที่ผ่านมา</p>';
    }
    const list = live.filter((o) => o.pickup_date === S.day);
    const col = (st, h, extra = '') => { const l = st === 'wait' ? list.filter(unpaidWeb) : list.filter((o) => o.status === st && !unpaidWeb(o));
      if (st === 'wait' && !l.length) return '';
      return `<div class="po-col"><h3>${h} <span>${l.length}</span></h3>${l.map(ticket).join('') || '<div class="empty">ว่าง</div>'}${extra}</div>`; };
    const picked = list.filter((o) => o.status === 'picked');
    const left = list.filter((o) => o.status !== 'picked').reduce((t, o) => t + pieces(o), 0);
    return `${days.length > 1 ? `<div class="po-days">${days.map((d) => `<button class="${d === S.day ? 'on' : ''}" data-day="${d}">${esc(dShort(d))}<small>${live.filter((o) => o.pickup_date === d).length} ออเดอร์</small></button>`).join('')}</div>` : ''}
      ${list.length ? `<div class="po-board${list.some(unpaidWeb) ? ' four' : ''}">
        ${col('wait', '💸 รอโอน / รอยืนยัน', '<div class="hint">ยังไม่ต้องทำ • โอนไม่ทันใน 30 นาทียกเลิกเอง • จ่ายสดรอร้านกดรับ</div>')}
        ${col('pending', '⏳ รอทำ')}
        ${col('ready', '🛍️ ทำเสร็จ รอรับ', '<div class="hint">กด "ลูกค้ารับแล้ว" ยอดจะบวกเข้าบันทึกรายวันให้เอง</div>')}
        ${col('picked', '✅ รับแล้ว', picked.length ? `<div class="po-sum"><b>ขายพรีแล้ว ${num(picked.reduce((t, o) => t + pieces(o), 0))} ชิ้น • ${money(picked.reduce((t, o) => t + total(o), 0))} ฿</b><div class="muted small">ยังไม่รับอีก ${num(left)} ชิ้น</div></div>` : '')}
      </div>` : '<p class="muted">ยังไม่มีออเดอร์ตั้งแต่วันนี้ กด "＋ เพิ่มออเดอร์" เพื่อจดออเดอร์จาก LINE</p>'}`;
  };

  // ---------- ฟอร์ม ----------
  const form = () => {
    if (!S.form) return '';
    const e = editing;
    const q = (fid) => e?.preorder_items.find((i) => i.product_id === fid)?.qty ?? 0;
    const date = e?.pickup_date ?? (S.view === 'up' && S.day >= today ? S.day : today);
    const formFills = fills.slice();
    if (e) for (const i of e.preorder_items) if (!fById[i.product_id]) formFills.push({ id: i.product_id, name: 'เมนูที่ปิดขาย', price: i.unit_price });
    return `<div class="po-form" id="po-form">
      <h2>${e ? `✎ แก้ออเดอร์ของ ${esc(e.customer)}` : '📝 เพิ่มออเดอร์ใหม่'}</h2>
      <div class="cols"><div>
        <div class="fl"><span>👤 ชื่อลูกค้า</span><input id="po-cust" value="${esc(e?.customer ?? '')}" placeholder="ชื่อ"></div>
        <div class="fl"><span>💬 LINE / เบอร์</span><input id="po-contact" value="${esc(e?.contact ?? '')}" placeholder="-"></div>
        <div class="fl"><span>📅 วันรับ</span><span class="po-dch"><button type="button" data-setd="${today}">วันนี้</button><button type="button" data-setd="${addDays(today, 1)}">พรุ่งนี้</button><input type="date" id="po-date" value="${date}"></span></div>
        <div class="fl"><span>🕐 เวลารับ</span><input id="po-time" value="${esc(e?.pickup_time ?? '')}" placeholder="เช่น 12:00"></div>
        <div class="fl"><span>📝 หมายเหตุ</span><input id="po-note" value="${esc(e?.note ?? '')}" placeholder="-"></div>
      </div><div>
        ${formFills.map((f) => `<div class="fl"><span>${fillIcon(f.name)} ${esc(f.name)} <span class="muted small">${money(f.price)} ฿</span></span>
          <span class="po-st"><button type="button" data-st="-1">−</button><input type="number" min="0" inputmode="numeric" class="po-q" data-f="${f.id}" data-p="${e?.preorder_items.find((i) => i.product_id === f.id)?.unit_price ?? f.price}" value="${q(f.id)}"><button type="button" class="p" data-st="1">+</button></span></div>`).join('')}
        <div class="fl"><span>💵 มัดจำที่รับแล้ว</span><label class="po-dep"><input type="number" min="0" step="any" id="po-dep" value="${e?.deposit ? Number(e.deposit) : ''}" placeholder="0"> ฿</label></div>
        <div class="fl"><span>จ่ายครบแล้ว</span><label class="st-sw"><input type="checkbox" id="po-paid" ${e?.paid ? 'checked' : ''}><i></i></label></div>
      </div></div>
      <div class="po-bar"><span id="po-sum"></span><span class="btns"><button type="button" class="ghost" id="po-close">ยกเลิก</button><button type="button" class="save" id="po-save">${e ? '💾 บันทึกการแก้' : '＋ เพิ่มออเดอร์'}</button></span></div>
    </div>`;
  };

  el.innerHTML = `<div class="sg po">
    <div class="sg-manager">
      <div class="sg-cat"><img src="${CAT(mood)}" alt="น้องแมวผู้จัดการร้าน"></div>
      <div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble">${esc(line)}</div></div>
    </div>
    ${prepBox()}
    <div class="po-bar-top"><h2>📋 ${S.view === 'up' ? `บอร์ดออเดอร์${list0()}` : S.view === 'past' ? 'ออเดอร์ที่ผ่านมา' : 'ออเดอร์ที่ยกเลิก'}</h2>
      <div class="r"><div class="po-tabs"><button data-view="up" class="${S.view === 'up' ? 'on' : ''}">ที่จะถึง</button><button data-view="past" class="${S.view === 'past' ? 'on' : ''}">ที่ผ่านมา</button><button data-view="cancel" class="${S.view === 'cancel' ? 'on' : ''}">ยกเลิก${S.view !== 'past' && cancelled.length ? ` (${cancelled.length})` : ''}</button></div>
        ${S.form ? '' : '<button class="po-add" id="po-add">＋ เพิ่มออเดอร์</button>'}</div></div>
    ${form()}
    ${board()}
  </div>`;
  function list0() { return S.view === 'up' && days.length ? ` • ${esc(dLong(S.day))}` : ''; }

  // ---------- ปุ่มต่างๆ ----------
  const find = (id) => orders.find((o) => o.id === Number(id));
  el.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { S.day = b.dataset.day; renderPreorders(root, data, api); }));
  el.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => {
    if (b.dataset.view === S.view) return;
    S.editId = null; S.form = false;
    // "ยกเลิก" ใช้ข้อมูลชุดเดียวกับ "ที่จะถึง" (ยกเลิกในอดีตดูได้ในแท็บที่ผ่านมา)
    const needFetch = (b.dataset.view === 'past') !== (S.view === 'past');
    if (needFetch) api.setView(b.dataset.view); else { data.view = b.dataset.view; renderPreorders(root, data, api); }
  }));
  el.querySelector('#po-add')?.addEventListener('click', () => { S.form = true; S.editId = null; renderPreorders(root, data, api); root.querySelector('#po-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  el.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
    const o = find(b.dataset.id), act = b.dataset.act;
    if (act === 'edit') { S.form = true; S.editId = o.id; renderPreorders(root, data, api); root.querySelector('#po-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (act === 'slip') return api.slip(o);
    if (act === 'paid' && !(await ask(`ได้รับเงิน ${money(total(o))} บาท จาก ${o.customer} แล้ว? (เช็คแอปธนาคาร หรือรับเงินสดแล้ว)`, { ok: 'เงินเข้าแล้ว' }))) return;
    if (act === 'cash' && !(await ask(`รับออเดอร์ของ ${o.customer} ให้จ่ายเงินสด ${money(total(o))} บาท ตอนมารับ?\nออเดอร์จะย้ายไปช่องรอทำ และไม่ถูกยกเลิกอัตโนมัติ`, { ok: 'รับออเดอร์' }))) return;
    if (act === 'cancel' && !(await ask(`ยกเลิกออเดอร์ของ ${o.customer}?`, { ok: 'ยกเลิกออเดอร์', no: 'ไม่ยกเลิก', bad: true }))) return;
    if (act === 'del' && !(await ask('ลบออเดอร์นี้ถาวร?', { ok: 'ลบ', bad: true }))) return;
    if (act === 'pick' && !(await ask(`${o.customer} รับของแล้ว?\nยอด ${pieces(o)} ชิ้น จะบวกเข้าบันทึกวันที่ ${dLong(o.pickup_date)} ทั้งช่องทำและขาย`, { ok: 'รับของแล้ว' }))) return;
    if (act === 'unpick' && !(await ask(`ยกเลิกการรับของ ${o.customer}?\nยอด ${pieces(o)} ชิ้น จะถูกหักออกจากบันทึกวันที่ ${dLong(o.pickup_date)} แล้วออเดอร์จะกลับไปเป็น "ทำเสร็จ รอรับ" แก้ไขได้อีกครั้ง`, { ok: 'ยกเลิกการรับ', no: 'ไม่ยกเลิก', bad: true }))) return;
    b.disabled = true;
    try { await api[{ paid: 'markPaid', cash: 'payLater', ready: 'ready', pick: 'pick', unpick: 'unpick', cancel: 'cancel', restore: 'restore', del: 'del' }[act]](o); }
    finally { b.disabled = false; }
  }));

  if (S.form) {
    const $ = (s) => el.querySelector(s);
    const calc = () => {
      let n = 0, t = 0;
      el.querySelectorAll('.po-q').forEach((i) => { const v = Math.max(Math.round(Number(i.value) || 0), 0); n += v; t += v * Number(i.dataset.p); });
      const dep = Number($('#po-dep').value) || 0, paid = $('#po-paid').checked;
      $('#po-sum').innerHTML = n ? `${num(n)} ชิ้น • ${paid ? 'จ่ายครบ' : `ค้างจ่าย ${money(Math.max(t - dep, 0))} ฿`} • รวม <b>${money(t)} ฿</b>` : 'ยังไม่ได้ใส่จำนวน';
    };
    el.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => {
      const i = b.parentElement.querySelector('input'); i.value = Math.max((Number(i.value) || 0) + Number(b.dataset.st), 0); calc();
    }));
    el.querySelectorAll('.po-q, #po-dep').forEach((i) => (i.oninput = calc));
    $('#po-paid').onchange = calc;
    el.querySelectorAll('[data-setd]').forEach((b) => (b.onclick = () => { $('#po-date').value = b.dataset.setd; }));
    $('#po-close').onclick = () => { S.form = false; S.editId = null; renderPreorders(root, data, api); };
    calc();
    $('#po-save').onclick = async (ev) => {
      const customer = $('#po-cust').value.trim(), pickup_date = $('#po-date').value;
      const items = [...el.querySelectorAll('.po-q')].map((i) => ({ product_id: Number(i.dataset.f), qty: Math.max(Math.round(Number(i.value) || 0), 0), unit_price: Number(i.dataset.p) })).filter((i) => i.qty > 0);
      if (!customer) return api.toast('ใส่ชื่อลูกค้า', true);
      if (!pickup_date) return api.toast('เลือกวันรับ', true);
      if (!items.length) return api.toast('ใส่จำนวนอย่างน้อย 1 เมนู', true);
      const row = { customer, contact: $('#po-contact').value.trim() || null, pickup_date, pickup_time: $('#po-time').value.trim() || null,
        deposit: Number($('#po-dep').value) || 0, paid: $('#po-paid').checked, note: $('#po-note').value.trim() || null };
      const b = ev.currentTarget; b.disabled = true;
      try {
        await api.save(row, items, editing);
        api.toast(editing ? 'แก้ออเดอร์แล้ว' : 'เพิ่มออเดอร์แล้ว');
        S.form = false; S.editId = null; S.day = pickup_date; api.reload();
      } finally { b.disabled = false; }
    };
  }
}
