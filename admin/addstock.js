// หน้า Add Stock แบบเกม: แตะของที่ซื้อมา -> ใส่ใบรับของ -> บันทึกทั้งบิลทีเดียว
import { icon, loadCart, saveCart, stockLevel, CAT, FULL_DAYS } from './stock-game.js?v=1';
import { ask, askText } from './ask.js?v=1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const dLabel = (iso, withDay) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d); return `${withDay ? TH_DAYS[dt.getDay()] + ' ' : ''}${d} ${TH_MONTHS[m - 1]}${withDay ? ' ' + (y + 543) : ''}`; };
const shopName = (s) => (s || '').replace(/\s*\(.*$/, '').trim();
const short = (n) => n;
const amount = (q, unit) => (unit === 'กรัม' && q >= 1000 ? `${num(q / 1000, q % 1000 ? 1 : 0)} กก.` : unit === 'มล.' && q >= 1000 ? `${num(q / 1000, q % 1000 ? 1 : 0)} ล.` : `${num(q, q % 1 ? 1 : 0)} ${unit || ''}`);

const BILL_KEY = 'salmon-bill';

/**
 * data: { ings, rows (stock_status), recent (purchases + ingredients(name)), monthSpend, monthCount, today, buffer }
 * api:  { insertPurchases(rows), deletePurchase(id), toast(msg, isError), reload(), legacy(el) }
 */
export function renderAddStock(el, data, api) {
  // วาดลงกล่องใหม่ทุกครั้ง ไม่ให้ตัวดักการกดของหน้าเก่าค้างอยู่ (เคยทำให้บันทึกทับวันอื่น)
  { const box = document.createElement('div'); el.replaceChildren(box); el = box; }
  const { ings, rows, recent, monthSpend, monthCount, today, buffer } = data;
  const ingById = Object.fromEntries(ings.map((i) => [i.id, i]));
  const rowById = Object.fromEntries(rows.map((r) => [r.ingredient_id, r]));
  const levelOf = (id) => (rowById[id] ? stockLevel(rowById[id], buffer) : 'idle');

  // ราคาต่อหน่วยครั้งล่าสุดของแต่ละอย่าง (ไว้เตือนถ้าราคาเปลี่ยน)
  const lastUnit = {};
  for (const p of recent) if (lastUnit[p.ingredient_id] == null && p.qty > 0) lastUnit[p.ingredient_id] = p.total_price / p.qty;

  const shops = [...new Set(ings.map((i) => shopName(i.shop)).filter(Boolean))];

  // ---- ใบรับของ (เก็บในเครื่องไว้ เผื่อปิดหน้าก่อนบันทึก) ----
  let bill;
  try { bill = JSON.parse(localStorage.getItem(BILL_KEY) || 'null'); } catch { bill = null; }
  if (!bill || !Array.isArray(bill.lines)) bill = { date: today, shop: '', lines: [] };
  bill.lines = bill.lines.filter((l) => ingById[l.id]);
  const saveBill = () => localStorage.setItem(BILL_KEY, JSON.stringify(bill));
  const lineOf = (id) => bill.lines.find((l) => l.id === id);
  const packPrice = (i) => Number(i.pack_price) || 0;
  const addLine = (id, packs = 1) => {
    const i = ingById[id]; const l = lineOf(id);
    if (l) { l.packs += packs; if (l.perPack != null) l.price = +(l.perPack * l.packs).toFixed(2); else l.price = packPrice(i) * l.packs; }
    else bill.lines.push({ id, packs, price: packPrice(i) * packs, perPack: null });
    if (!bill.shop && i.shop) bill.shop = shopName(i.shop);
  };

  let cart = loadCart();
  const suggest = (id) => {
    const i = ingById[id], r = rowById[id]; const pq = Number(i.pack_qty) || 1;
    if (!r || !(r.avg_per_day > 0)) return 1;
    return Math.max(1, Math.ceil((r.avg_per_day * FULL_DAYS - Math.max(0, r.balance)) / pq));
  };

  // บิลที่ผ่านมา จัดกลุ่มตามวัน
  const byDate = new Map();
  for (const p of recent) { if (!byDate.has(p.purchase_date)) byDate.set(p.purchase_date, []); byDate.get(p.purchase_date).push(p); }
  const lastBill = [...byDate.entries()][0];

  const catLine = () => {
    const inCart = [...cart.keys()].filter((id) => ingById[id] && !lineOf(id));
    if (bill.lines.length) return ['ok', `ในใบรับของมี ${bill.lines.length} อย่าง เช็กราคาให้ตรงบิลแล้วกดปุ่มเขียวได้เลย`];
    if (inCart.length) return ['roger', `ในตะกร้ามีของ ${inCart.length} อย่างที่ตั้งใจจะซื้อ ซื้อมาแล้วกด "+ ใส่บิล" ได้เลยเมี้ยว!`];
    return ['look', 'ซื้ออะไรมา แตะที่ของด้านล่างได้เลย แตะซ้ำเพื่อเพิ่มทีละแพ็ก'];
  };

  const crates = () => {
    const ids = [...cart.keys()].filter((id) => ingById[id]);
    if (!ids.length) return '';
    return `<div class="as-sec"><h2>📦 ของจากตะกร้า</h2><span class="muted small">จากหน้าสต็อก</span></div>
      ${ids.map((id) => { const i = ingById[id]; const packs = cart.get(id) || suggest(id); const inBill = !!lineOf(id);
        return `<div class="as-crate"><span class="sg-emoji">${icon(i.name)}</span><div class="nm"><b>${esc(i.name)}</b> × ${packs} แพ็ก<div class="muted small">${esc(shopName(i.shop) || 'ร้านอื่น')} • ~${num(packs * packPrice(i))} ฿</div></div>
          ${inBill ? '<span class="muted small">✓ อยู่ในบิล</span>' : `<button class="sg-say-btn as-go" data-crate="${id}" data-packs="${packs}">+ ใส่บิล</button>`}</div>`; }).join('')}
      ${ids.filter((id) => !lineOf(id)).length > 1 ? '<button class="as-all" id="as-all">+ ใส่บิลทั้งหมด</button>' : ''}`;
  };

  const tiles = () => ings.map((i) => {
    const lv = levelOf(i.id); const l = lineOf(i.id);
    const badge = l ? `<span class="dot n">${l.packs}</span>` : lv === 'neg' ? '<span class="dot">ติดลบ</span>' : lv === 'red' ? '<span class="dot">ใกล้หมด</span>' : '';
    return `<button class="as-tile ${l ? 'sel' : (lv === 'neg' || lv === 'red') ? 'low' : ''}" data-tile="${i.id}">${badge}<span class="e">${icon(i.name)}</span>${esc(short(i.name))}</button>`;
  }).join('');

  const billLines = () => {
    if (!bill.lines.length) return '<p class="muted small as-empty">ยังไม่มีของในบิล แตะของด้านบนเพื่อเพิ่ม</p>';
    return bill.lines.map((l) => {
      const i = ingById[l.id], r = rowById[l.id]; const pq = Number(i.pack_qty) || 1; const add = l.packs * pq;
      const days = r && r.avg_per_day > 0 ? ` → พอใช้ ~${num((Math.max(0, r.balance) + add) / r.avg_per_day, 0)} วัน` : '';
      const lu = lastUnit[l.id]; const nu = add ? l.price / add : 0;
      const warn = lu && nu && Math.abs(nu - lu) / lu > 0.05 ? `<span class="note">ราคาต่างจากครั้งก่อน (${num(lu * pq, 2)} → ${num(nu * pq, 2)} ฿/แพ็ก)</span>` : '';
      return `<div class="rl"><span class="sg-emoji sm">${icon(i.name)}</span><div class="nm"><b>${esc(i.name)}</b> <span class="muted small">แพ็กละ ${amount(pq, i.unit)}</span><div class="plus">+${amount(add, i.unit)}${days}</div>${warn}</div>
        <button class="link" data-rm="${l.id}" aria-label="เอาออก">✕</button>
        <div class="ctl"><span class="muted small">แพ็ก</span><div class="sg-step"><button data-step="-1" data-id="${l.id}" aria-label="ลด">−</button><input type="number" min="0.1" step="any" inputmode="decimal" value="${l.packs}" data-packs="${l.id}" aria-label="จำนวนแพ็ก"><button data-step="1" data-id="${l.id}" aria-label="เพิ่ม">+</button></div>
          <span class="muted small" style="margin-left:auto">ราคา</span><input class="price" type="number" min="0" step="any" inputmode="decimal" value="${+Number(l.price).toFixed(2)}" data-price="${l.id}" aria-label="ราคารวม"></div></div>`;
    }).join('');
  };
  const total = () => bill.lines.reduce((a, l) => a + (Number(l.price) || 0), 0);

  const history = () => {
    if (!byDate.size) return '<p class="muted small">ยังไม่มีบิล</p>';
    return [...byDate.entries()].slice(0, 12).map(([d, ps]) => {
      const sh = [...new Set(ps.map((p) => shopName(p.shop)).filter(Boolean))];
      const sum = ps.reduce((a, p) => a + Number(p.total_price || 0), 0);
      return `<details class="bill"><summary><div class="top"><div><b>${dLabel(d)}</b>${sh.length ? ' • ' + esc(sh.join(', ')) : ''}</div><span class="stamp">รับแล้ว</span></div>
        <div class="small" style="margin-top:4px">${ps.map((p) => `${icon(p.ingredients?.name || '')} ${esc(short(p.ingredients?.name || ''))} ${amount(p.qty, p.unit)}`).join(' • ')}</div>
        <div class="row spread" style="margin-top:6px"><span class="muted small">${ps.length} รายการ • แตะเพื่อดู/ลบ</span><b>${num(sum, sum % 1 ? 2 : 0)} ฿</b></div></summary>
        <div class="bill-rows">${ps.map((p) => `<div class="row spread small"><span>${esc(p.ingredients?.name)} ${amount(p.qty, p.unit)}<br><span class="muted">${esc(p.shop || '')}</span></span><span style="white-space:nowrap">${num(p.total_price, 2)} ฿ <button class="link" data-hdel="${p.id}">ลบ</button></span></div>`).join('')}</div></details>`;
    }).join('');
  };

  el.innerHTML = `<div class="sg as">
    <div class="sg-manager">
      <div class="sg-cat"><img id="as-cat" src="${CAT(catLine()[0])}" alt="น้องแมวผู้จัดการร้าน"></div>
      <div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble" id="as-say">${esc(catLine()[1])}</div></div>
    </div>
    <div class="as-spend"><div><span class="small">ซื้อของเดือนนี้</span><b>${num(monthSpend)} ฿</b><span class="small">${monthCount} รายการ</span></div>
      <div class="alt"><span class="small">บิลล่าสุด</span><b>${lastBill ? num(lastBill[1].reduce((a, p) => a + Number(p.total_price || 0), 0)) + ' ฿' : '-'}</b><span class="small">${lastBill ? `${dLabel(lastBill[0])} • ${lastBill[1].length} อย่าง` : 'ยังไม่มี'}</span></div></div>
    <div id="as-crates">${crates()}</div>
    <div class="as-sec"><h2>🛒 แตะของที่ซื้อมา</h2><span class="muted small">แตะซ้ำ = +1 แพ็ก</span></div>
    <div class="as-tiles" id="as-tiles">${tiles()}</div>
    <div class="as-sec"><h2>🧾 ใบรับของเข้าร้าน</h2>${bill.lines.length ? '<button class="link" id="as-clear">ล้างบิล</button>' : ''}</div>
    <div class="receipt">
      <div class="rc-head"><label class="muted small">📅 วันที่ซื้อ <input type="date" id="as-date" value="${esc(bill.date || today)}"></label>
        <div class="chips">${shops.map((s) => `<button class="chip ${bill.shop === s ? 'on' : ''}" data-shop="${esc(s)}">${esc(s)}</button>`).join('')}
          <button class="chip ${bill.shop && !shops.includes(bill.shop) ? 'on' : ''}" id="as-other">${bill.shop && !shops.includes(bill.shop) ? esc(bill.shop) : 'ร้านอื่น +'}</button></div></div>
      <div id="as-lines">${billLines()}</div>
      <div class="rc-total"><span>รวม</span><span id="as-total">${num(total(), total() % 1 ? 2 : 0)} ฿</span></div>
      <div class="muted small">จำนวนกับราคาเติมให้จากหน้าตั้งค่า แก้ราคาให้ตรงบิลจริงได้</div>
      <button class="as-save" id="as-save" ${bill.lines.length ? '' : 'disabled'}>✅ รับของเข้าสต็อก${bill.lines.length ? ` (${bill.lines.length} รายการ)` : ''}</button>
    </div>
    <div class="as-sec" style="margin-top:28px"><h2>📚 บิลที่ผ่านมา</h2></div>
    <div id="as-hist">${history()}</div>
    <details class="sg-detail"><summary>📊 ดูแบบละเอียด (ฟอร์มกับตารางเดิม)</summary><div id="as-legacy"></div></details>
  </div>`;
  api.legacy(el.querySelector('#as-legacy'));

  const say = (m, t) => { const img = el.querySelector('#as-cat'); img.src = CAT(m); img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop'); el.querySelector('#as-say').textContent = t; };
  // วาดส่วนที่เปลี่ยนใหม่ โดยไม่แตะช่องที่กำลังพิมพ์อยู่
  const refresh = (opts = {}) => {
    saveBill();
    el.querySelector('#as-crates').innerHTML = crates();
    el.querySelector('#as-tiles').innerHTML = tiles();
    if (!opts.keepLines) el.querySelector('#as-lines').innerHTML = billLines();
    el.querySelector('#as-total').textContent = `${num(total(), total() % 1 ? 2 : 0)} ฿`;
    const sv = el.querySelector('#as-save'); sv.disabled = !bill.lines.length; sv.textContent = `✅ รับของเข้าสต็อก${bill.lines.length ? ` (${bill.lines.length} รายการ)` : ''}`;
    el.querySelectorAll('[data-shop]').forEach((b) => b.classList.toggle('on', b.dataset.shop === bill.shop));
    const o = el.querySelector('#as-other'); const other = bill.shop && !shops.includes(bill.shop); o.classList.toggle('on', !!other); o.textContent = other ? bill.shop : 'ร้านอื่น +';
  };

  el.addEventListener('click', async (e) => {
    const t = e.target;
    const tile = t.closest('[data-tile]');
    if (tile) { const id = Number(tile.dataset.tile); addLine(id, 1); say('roger', `รับทราบ! ${ingById[id].name} ${lineOf(id).packs} แพ็ก`); refresh(); return; }
    const cr = t.closest('[data-crate]');
    if (cr) { addLine(Number(cr.dataset.crate), Number(cr.dataset.packs)); refresh(); return; }
    if (t.id === 'as-all') { for (const id of cart.keys()) if (ingById[id] && !lineOf(id)) addLine(id, cart.get(id) || suggest(id)); refresh(); return; }
    const st = t.closest('[data-step]');
    if (st) {
      const l = lineOf(Number(st.dataset.id)); const n = Math.max(1, Math.round(l.packs) + Number(st.dataset.step));
      if (n !== l.packs) { if (l.perPack == null) l.price = packPrice(ingById[l.id]) * n; else l.price = +(l.perPack * n).toFixed(2); l.packs = n; }
      refresh(); return;
    }
    const rm = t.closest('[data-rm]');
    if (rm) { bill.lines = bill.lines.filter((l) => l.id !== Number(rm.dataset.rm)); refresh(); return; }
    if (t.id === 'as-clear') { bill.lines = []; refresh(); return; }
    const sh = t.closest('[data-shop]');
    if (sh) { bill.shop = bill.shop === sh.dataset.shop ? '' : sh.dataset.shop; refresh({ keepLines: true }); return; }
    if (t.id === 'as-other') { const v = await askText('ชื่อร้าน', bill.shop && !shops.includes(bill.shop) ? bill.shop : ''); if (v != null) { bill.shop = v.trim(); refresh({ keepLines: true }); } return; }
    const del = t.closest("[data-hdel]");
    if (del) { e.preventDefault(); if (!(await ask('ลบรายการซื้อนี้?', { ok: 'ลบ', bad: true }))) return; await api.deletePurchase(Number(del.dataset.hdel)); api.toast('ลบแล้ว'); api.reload(); return; }
    if (t.id === 'as-save') {
      if (!bill.lines.length) return;
      if (!bill.date) return api.toast('เลือกวันที่ก่อน', true);
      if (bill.lines.some((l) => !(l.packs > 0))) return api.toast('จำนวนต้องมากกว่า 0', true);
      t.disabled = true;
      try {
        await api.insertPurchases(bill.lines.map((l) => {
          const i = ingById[l.id];
          // ถ้าซื้อร้านเดียวกับที่ตั้งไว้ ใช้ชื่อร้านเต็ม (มีชื่อสินค้าในวงเล็บ) เหมือนฟอร์มเดิม
          const shop = bill.shop ? (shopName(i.shop) === bill.shop ? i.shop : bill.shop) : (i.shop || null);
          return { purchase_date: bill.date, ingredient_id: l.id, qty: +(l.packs * (Number(i.pack_qty) || 1)).toFixed(4), unit: i.unit || null, total_price: Number(l.price) || 0, shop };
        }));
        for (const l of bill.lines) cart.delete(l.id);
        saveCart(cart);
        const n = bill.lines.length;
        bill = { date: today, shop: '', lines: [] }; saveBill();
        api.toast(`รับของเข้าสต็อกแล้ว ${n} รายการ`);
        await api.reload();
        const img = document.getElementById('as-cat'); if (img) { img.src = CAT('thanks'); document.getElementById('as-say').textContent = `ขอบคุณนะ! รับของเข้า ${n} รายการแล้ว สต็อกอัปเดตเรียบร้อย`; }
      } catch { t.disabled = false; }
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'as-date') { bill.date = t.value; saveBill(); return; }
    if (t.dataset.packs) { const l = lineOf(Number(t.dataset.packs)); const n = Math.max(0.1, Number(t.value) || 1); if (l.perPack == null) l.price = +(packPrice(ingById[l.id]) * n).toFixed(2); else l.price = +(l.perPack * n).toFixed(2); l.packs = n; refresh(); return; }
    if (t.dataset.price) { const l = lineOf(Number(t.dataset.price)); l.price = Math.max(0, Number(t.value) || 0); l.perPack = l.packs ? l.price / l.packs : null; refresh(); }
  });
}
