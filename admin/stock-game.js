// หน้าสต็อกแบบเกมร้านค้า มีน้องแมวเป็นผู้จัดการร้าน
// renderStockGame(el, data) — data มาจาก Supabase (ดู stock() ใน app.js)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const CART_KEY = 'salmon-cart';
const FULL_DAYS = 14; // หลอดเต็มเมื่อของพอใช้ 14 วัน และตะกร้าแนะนำให้ซื้อพอ 14 วัน
const WARN_DAYS = 7;

const CAT = (m) => `img/cat/cat-${m}.webp`;
const CAT_IDLE = [
  ['roger', 'รับทราบ! ผู้จัดการพร้อมทำงานแล้ว'],
  ['love', 'วันนี้ก็ดองให้อร่อยนะ'],
  ['look', 'มองไร? ไปเช็กของในตู้เย็นสิ'],
  ['mmm', 'อืมมม~ แซลมอนดองวันนี้น่ากินจัง'],
  ['cool', 'ร้านนี้มีผู้จัดการเท่ที่สุดในย่าน'],
  ['peek', 'แอบดูอยู่นะ ว่าวันนี้ขายได้กี่ชิ้น'],
  ['lazy', 'ขี้เกียจจัง แต่สต็อกต้องไม่ขาดนะ'],
];

function icon(name) {
  const rules = [[/แซลมอน|ปลา/, '🐟'], [/กุ้ง/, '🦐'], [/กระเทียม/, '🧄'], [/พริก/, '🌶️'], [/สาหร่าย/, '🟩'], [/ไข่/, '🥚'], [/หอม/, '🧅'], [/มะนาว|เลมอน/, '🍋'], [/งา/, '⚪'], [/น้ำตาล|เกลือ/, '🧂'],
    [/น้ำจิ้ม|ซอส|ซีอิ๊ว|โชยุ|มิริน|น้ำ/, '🍶'], [/ข้าว/, '🍚'], [/ถุงมือ/, '🧤'], [/ถุง/, '🛍️'], [/สติ๊กเกอร์|สติกเกอร์/, '🏷️'], [/บรรจุ|กล่อง|กระปุก/, '📦']];
  for (const [re, e] of rules) if (re.test(name)) return e;
  return '🧺';
}
const fillIcon = (name) => (/แซลมอน/.test(name) ? '🍣' : /กุ้ง/.test(name) ? '🦐' : /กระเทียม/.test(name) ? '🧄' : /พริก/.test(name) ? '🌶️' : /สาหร่าย/.test(name) ? '🟩' : /น้ำจิ้ม/.test(name) ? '🥣' : '🍱');

// ตะกร้า = Map(ingredient_id -> จำนวนแพ็ก) เก็บในเครื่อง
const loadCart = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return new Map(v.map((x) => (Array.isArray(x) ? [Number(x[0]), Number(x[1]) || null] : [Number(x), null])));
  } catch { return new Map(); }
};
const saveCart = (c) => localStorage.setItem(CART_KEY, JSON.stringify([...c]));

// ---- ภารกิจวันนี้ / เลเวลร้าน (ใช้ทั้งหน้าภาพรวมและหน้าสต็อก) ----
function stockLevel(s, buffer) {
  if (s.balance < 0) return 'neg';
  if (!(s.avg_per_day > 0)) return 'idle';
  if (s.balance <= s.reorder_point) return 'red';
  return s.days_left < Math.max(WARN_DAYS, buffer) ? 'yellow' : 'green';
}
export function questData({ rows, logs, set, monthProfit, today }) {
  const buffer = set.stock_buffer_days || 7;
  const lvls = rows.map((s) => stockLevel(s, buffer));
  const negN = lvls.filter((l) => l === 'neg').length, redN = lvls.filter((l) => l === 'red').length;
  const todayLogs = logs.filter((l) => l.log_date === today);
  const madeToday = todayLogs.reduce((a, l) => a + (l.made || 0), 0);
  const soldToday = todayLogs.reduce((a, l) => a + (l.sold || 0), 0);
  const dailyTarget = Math.max(1, Math.ceil((set.target_per_month || 500) / 30));
  const quests = [
    { t: `ทำวันนี้ให้ได้ ${dailyTarget} ชิ้น`, done: madeToday >= dailyTarget, p: `${madeToday}/${dailyTarget}` },
    { t: 'ขายหมดเกลี้ยง ของเสีย 0 ชิ้น', done: madeToday > 0 && soldToday >= madeToday, p: madeToday ? `เสีย ${Math.max(0, madeToday - soldToday)}` : 'ยังไม่ได้บันทึก' },
    { t: 'ไม่มีของติดลบในสต็อก', done: negN === 0, p: negN ? `${negN} อย่าง` : '' },
    { t: 'ไม่มีของใกล้หมด (การ์ดแดง)', done: negN + redN === 0, p: negN + redN ? `${negN + redN} อย่าง` : '' },
  ];
  const stars = quests.filter((q) => q.done).length;
  const totalSold = logs.reduce((a, l) => a + (l.sold || 0), 0);
  const goal = set.profit_goal_per_month || 20000;
  return { quests, stars, totalSold, lv: Math.floor(totalSold / 100) + 1, xp: totalSold % 100, goal, monthProfit, goalPct: Math.max(0, Math.min(100, (monthProfit / goal) * 100)) };
}
export function renderStockGame(el, data) {
  // วาดลงกล่องใหม่ทุกครั้ง ไม่ให้ตัวดักการกดของหน้าเก่าค้างอยู่ (เคยทำให้บันทึกทับวันอื่น)
  { const box = document.createElement('div'); el.replaceChildren(box); el = box; }
  const { rows, ings, fills, recipe, logs, set, monthProfit, today } = data;
  const buffer = set.stock_buffer_days || 7;
  const ingById = Object.fromEntries(ings.map((i) => [i.ingredient_id ?? i.id, i]));

  // ---- สถานะของแต่ละอย่าง ----
  const items = rows.map((s) => {
    const used = s.avg_per_day > 0;
    const level = stockLevel(s, buffer);
    const pct = s.balance <= 0 ? 0 : !used ? 100 : Math.max(4, Math.min(100, (s.days_left / FULL_DAYS) * 100));
    return { ...s, used, level, pct, ing: ingById[s.ingredient_id] || {} };
  });
  const rank = { neg: 0, red: 1, yellow: 2, green: 3, idle: 4 };
  items.sort((a, b) => rank[a.level] - rank[b.level] || (a.days_left ?? 1e9) - (b.days_left ?? 1e9));
  const byId = Object.fromEntries(items.map((i) => [i.ingredient_id, i]));

  // ---- ทำได้อีกกี่ชิ้น ----
  const active = fills.filter((f) => f.active && f.kind === 'set'); // ท็อปปิ้งไม่นับเป็นชิ้นที่ทำได้
  const perFill = active.map((f) => {
    const rs = recipe.filter((r) => r.product_id === f.id && r.qty_per_piece > 0 && byId[r.ingredient_id]);
    let best = Infinity, limit = null;
    for (const r of rs) { const n = Math.floor(Math.max(0, byId[r.ingredient_id].balance) / r.qty_per_piece); if (n < best) { best = n; limit = byId[r.ingredient_id]; } }
    return { ...f, n: rs.length ? best : 0, limit, known: rs.length > 0 };
  });
  const sharedIds = active.length ? [...new Set(recipe.map((r) => r.ingredient_id))].filter((id) => byId[id] && active.every((f) => recipe.some((r) => r.product_id === f.id && r.ingredient_id === id && r.qty_per_piece > 0))) : [];
  let shared = Infinity, sharedLimit = null;
  for (const id of sharedIds) {
    const q = Math.max(...recipe.filter((r) => r.ingredient_id === id).map((r) => r.qty_per_piece));
    const n = Math.floor(Math.max(0, byId[id].balance) / q);
    if (n < shared) { shared = n; sharedLimit = byId[id]; }
  }
  const sumFill = perFill.reduce((a, f) => a + f.n, 0);
  const total = Math.min(shared, sumFill);
  const firstOut = perFill.filter((f) => f.known && f.n === 0);

  const negs = items.filter((i) => i.level === 'neg');
  const reds = items.filter((i) => i.level === 'red');
  const yellows = items.filter((i) => i.level === 'yellow');
  const { quests, stars } = questData({ rows, logs, set, monthProfit, today });

  // ---- บทพูดของผู้จัดการ ----
  const lines = [];
  for (const i of negs) lines.push({ m: 'hungry', t: `${i.name}ติดลบ ${num(Math.abs(i.balance), 0)} ${i.unit} แล้วเมี้ยว! มีบิลซื้อที่ยังไม่ได้บันทึกหรือเปล่า`, act: ['#purchases', 'ไปหน้า Add Stock'] });
  for (const i of reds) lines.push({ m: 'sigh', t: `เห้อ… ${i.name}เหลือพออีกแค่ ${num(i.days_left, 0)} วันเอง ไปซื้อด่วนเลย`, cart: i.ingredient_id });
  for (const i of yellows) lines.push({ m: 'bored', t: `${i.name}เหลือพอ ${num(i.days_left, 0)} วันแล้วนะ เตรียมใส่ตะกร้าไว้ได้เลย`, cart: i.ingredient_id });
  if (!items.length) lines.push({ m: 'look', t: 'ยังไม่มีวัตถุดิบในระบบ เพิ่มของที่ใช้และสูตรก่อนนะเมี้ยว แล้วจะคิดสต็อกกับต้นทุนให้', act: ['#settings', 'ไปหน้าตั้งค่า'] });
  if (stars === quests.length) lines.push({ m: 'thanks', t: 'ภารกิจวันนี้ครบทุกข้อ ขอบคุณที่ดูแลร้านนะ ♥' });
  if (items.length && !negs.length && !reds.length && !yellows.length) lines.push({ m: 'king', t: 'ของครบทุกอย่าง ร้านนี้ไม่มีอะไรต้องห่วง เพราะมีผู้จัดการเก่ง' });
  if (firstOut.length && !negs.length) lines.push({ m: 'huh', t: `${firstOut.map((f) => f.name).join(', ')}ทำไม่ได้แล้วนะ ของหมด` });
  lines.push(...CAT_IDLE.map(([m, t]) => ({ m, t })));
  let lineIdx = 0;
  const urgent = lines.length - CAT_IDLE.length;

  let cart = loadCart();
  for (const [id, n] of [...cart]) if (!byId[id]) cart.delete(id); else if (!n) cart.set(id, null);

  const suggest = (i) => {
    const pq = Number(i.ing.pack_qty) || 1;
    const need = i.used ? i.avg_per_day * FULL_DAYS - Math.max(0, i.balance) : pq;
    const packs = Math.max(1, Math.ceil(need / pq));
    return { packs, pq, price: Number(i.ing.pack_price) || 0, shop: i.ing.shop || '' };
  };
  // จำนวนที่เลือกในตะกร้า (ถ้ายังไม่เลือกใช้จำนวนแนะนำ)
  const pick = (i) => {
    const s = suggest(i);
    const packs = cart.get(i.ingredient_id) || s.packs;
    return { ...s, rec: s.packs, packs, cost: packs * s.price };
  };
  const cartList = () => items.filter((i) => cart.has(i.ingredient_id)).map((i) => ({ i, ...pick(i) }));

  const card = (i) => {
    const tag = { neg: 'ติดลบ!', red: 'ใกล้หมด', yellow: 'เริ่มน้อย', green: 'เต็มพลัง', idle: 'ยังไม่ใช้' }[i.level];
    const days = i.level === 'neg' ? `ขาด ${num(Math.abs(i.balance), 0)} ${esc(i.unit)}` : !i.used ? `มี ${num(i.balance, 0)} ${esc(i.unit)}` : `พอ ${num(i.days_left, i.days_left < 10 ? 1 : 0)} วัน`;
    const inCart = cart.has(i.ingredient_id);
    return `<div class="sg-item lv-${i.level}">
      <div class="sg-item-top"><span class="sg-emoji">${icon(i.name)}</span><span class="sg-tag">${tag}</span></div>
      <div class="sg-name">${esc(i.name)}</div>
      <div class="sg-hp"><span style="width:${i.pct}%"></span></div>
      <div class="sg-days">${days}</div>
      <div class="sg-left muted small">เหลือ ${num(i.balance, 0)} ${esc(i.unit)}${i.used ? ` • ใช้วันละ ${num(i.avg_per_day, i.avg_per_day < 10 ? 1 : 0)}` : ''}</div>
      <button class="sg-add ${inCart ? 'in' : ''}" data-cart="${i.ingredient_id}">${inCart ? '✓ อยู่ในตะกร้า' : '🧺 ใส่ตะกร้า'}</button>
    </div>`;
  };

  const cartHTML = () => {
    const list = cartList();
    if (!list.length) return '<p class="muted small" style="margin:0">ยังไม่มีของในตะกร้า กด "ใส่ตะกร้า" ที่การ์ดของที่จะซื้อ</p>';
    const sum = list.reduce((a, x) => a + x.cost, 0);
    const rowsH = list.map(({ i, packs, pq, cost, rec, shop }) => `<div class="sg-cart-row">
      <span class="sg-emoji sm">${icon(i.name)}</span>
      <div style="flex:1;min-width:0"><b>${esc(i.name)}</b> <span class="muted small">(แพ็กละ ${num(pq)} ${esc(i.unit)})</span>
        <div class="muted small">รวม ${num(packs * pq)} ${esc(i.unit)}${i.used ? ` • พอ ~${num((Math.max(0, i.balance) + packs * pq) / i.avg_per_day, 0)} วัน` : ''} • แนะนำ ${rec} แพ็ก</div>
        ${shop ? `<div class="muted small sg-shop">${esc(shop)}</div>` : ''}</div>
      <div class="sg-step"><button data-step="-1" data-id="${i.ingredient_id}" aria-label="ลด">−</button><input type="number" min="1" step="1" inputmode="numeric" value="${packs}" data-qty="${i.ingredient_id}" aria-label="จำนวนแพ็ก"><button data-step="1" data-id="${i.ingredient_id}" aria-label="เพิ่ม">+</button></div>
      <b class="sg-cost">${num(cost)} ฿</b><button class="link" data-uncart="${i.ingredient_id}" aria-label="เอาออก">✕</button></div>`).join('');
    return `${rowsH}<div class="sg-cart-total"><span>รวมประมาณ</span><b>${num(sum)} บาท</b></div>
      <p class="muted small" style="margin:4px 0 10px">กด − / + เพื่อเลือกจำนวนแพ็กเอง • จำนวนแนะนำคิดให้พอใช้ ${FULL_DAYS} วัน • ราคาจากหน้าตั้งค่า</p>
      <div class="row"><button class="primary" id="sg-img">🖼️ บันทึกเป็นรูป</button><button id="sg-copy">📋 คัดลอกข้อความ</button><button id="sg-clear">ล้างตะกร้า</button></div>`;
  };

  el.innerHTML = `
  <div class="sg">
    <div class="sg-manager">
      <button class="sg-cat" id="sg-cat" aria-label="คุยกับผู้จัดการ"><img id="sg-cat-img" src="${CAT(lines[0].m)}" alt="น้องแมวผู้จัดการร้าน"></button>
      <div class="sg-bubble-wrap">
        <div class="sg-role">🐾 ผู้จัดการร้าน</div>
        <div class="sg-bubble"><div id="sg-say"></div><div class="sg-say-act" id="sg-act"></div></div>
        <div class="muted small sg-hint">${urgent > 1 ? `มีเรื่องจะบอก ${urgent} เรื่อง • ` : ''}แตะที่แมวเพื่อฟังต่อ</div>
      </div>
    </div>

    <div class="sg-hero">
      <div class="sg-hero-main">
        <div class="sg-hero-label">ของที่มีตอนนี้ทำได้อีก</div>
        <div class="sg-hero-num">${num(total)} <span>ชิ้น</span></div>
        <div class="sg-hero-sub">${sharedLimit && shared <= sumFill ? `${icon(sharedLimit.name)} ${esc(sharedLimit.name)}จะหมดก่อน` : ''}${firstOut.length ? ` • ${esc(firstOut.map((f) => f.name).join(', '))}ทำไม่ได้` : ''}</div>
      </div>
      <div class="sg-coins">${perFill.map((f) => `<div class="sg-coin ${f.known && f.n === 0 ? 'zero' : ''}" title="${f.limit ? 'ติดที่ ' + esc(f.limit.name) : ''}"><span class="sg-emoji sm">${fillIcon(f.name)}</span><div><div class="small">${esc(f.name)}</div><b>${f.known ? num(Math.min(f.n, shared)) : 'ยังไม่มีสูตร'}</b></div></div>`).join('')}</div>
    </div>

    <a class="sg-quest-link" href="#dashboard">⭐ ภารกิจวันนี้ ${stars}/${quests.length} ดาว • ดูเลเวลร้านที่หน้าภาพรวม →</a>

    <div class="row spread" style="margin:22px 0 10px"><h2 style="margin:0">🏪 ชั้นวางวัตถุดิบ</h2><span class="muted small">เรียงจากของที่ต้องรีบซื้อ</span></div>
    <div class="sg-shelf">${items.map(card).join('')}</div>

    <div class="sg-cart card" id="sg-cart"><h2>🧺 ตะกร้าเติมของ</h2><div id="sg-cart-body">${cartHTML()}</div></div>

    <details class="sg-detail"><summary>📊 ดูแบบละเอียด (ตารางตัวเลข)</summary><div id="sg-table"></div></details>

    <button class="sg-fab" id="sg-fab" ${cart.size ? '' : 'hidden'}>🧺 <span id="sg-fab-n">${cart.size}</span></button>
  </div>`;

  // ---- การโต้ตอบ ----
  const say = (line) => {
    const img = el.querySelector('#sg-cat-img');
    img.src = CAT(line.m); img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop');
    el.querySelector('#sg-say').textContent = line.t;
    const act = el.querySelector('#sg-act');
    act.innerHTML = line.act ? `<a href="${line.act[0]}" class="sg-say-btn">${esc(line.act[1])} →</a>`
      : line.cart ? `<button class="sg-say-btn" data-cart="${line.cart}">${cart.has(line.cart) ? '✓ อยู่ในตะกร้าแล้ว' : '🧺 ใส่ตะกร้าเลย'}</button>` : '';
  };
  say(lines[0]);
  el.querySelector('#sg-cat').onclick = () => { lineIdx = (lineIdx + 1) % lines.length; say(lines[lineIdx]); };

  const refreshCart = () => {
    saveCart(cart);
    el.querySelector('#sg-cart-body').innerHTML = cartHTML();
    el.querySelectorAll('.sg-add').forEach((b) => { const on = cart.has(Number(b.dataset.cart)); b.classList.toggle('in', on); b.textContent = on ? '✓ อยู่ในตะกร้า' : '🧺 ใส่ตะกร้า'; });
    const fab = el.querySelector('#sg-fab'); fab.hidden = !cart.size; el.querySelector('#sg-fab-n').textContent = cart.size;
  };
  el.addEventListener('click', async (e) => {
    const add = e.target.closest('[data-cart]');
    if (add) {
      const id = Number(add.dataset.cart);
      if (cart.has(id)) cart.delete(id); else { cart.set(id, null); say({ m: 'roger', t: `รับทราบ! ใส่${byId[id].name}ลงตะกร้าแล้ว` }); }
      refreshCart(); return;
    }
    const rm = e.target.closest('[data-uncart]');
    if (rm) { cart.delete(Number(rm.dataset.uncart)); refreshCart(); return; }
    const st = e.target.closest('[data-step]');
    if (st) { const id = Number(st.dataset.id); const cur = pick(byId[id]).packs; cart.set(id, Math.max(1, cur + Number(st.dataset.step))); refreshCart(); return; }
    if (e.target.id === 'sg-img') { saveListImage(cartList(), say); return; }
    if (e.target.id === 'sg-clear') { cart.clear(); refreshCart(); return; }
    if (e.target.id === 'sg-fab') { el.querySelector('#sg-cart').scrollIntoView({ behavior: 'smooth' }); return; }
    if (e.target.id === 'sg-copy') {
      const list = cartList(); const sum = list.reduce((a, x) => a + x.cost, 0);
      const txt = ['🧺 รายการซื้อของ Salmon Mayday', ...list.map(({ i, packs, cost, shop }) => `- ${i.name} × ${packs} แพ็ก (~${num(cost)} บาท)${shop ? ' @ ' + shop : ''}`), `รวมประมาณ ${num(sum)} บาท`].join('\n');
      try { await navigator.clipboard.writeText(txt); say({ m: 'ok', t: 'คัดลอกรายการแล้ว เอาไปวางใน LINE ได้เลย' }); }
      catch { say({ m: 'huh', t: 'คัดลอกไม่ได้ ลองกดค้างที่รายการแล้วคัดลอกเองนะ' }); }
    }
  });
  el.addEventListener('change', (e) => {
    const q = e.target.closest('[data-qty]');
    if (q) { cart.set(Number(q.dataset.qty), Math.max(1, Math.round(Number(q.value)) || 1)); refreshCart(); }
  });
  return el.querySelector('#sg-table');
}

// ---- บันทึกรายการซื้อเป็นรูป (แยกตามร้าน มีช่องติ๊ก) ----
async function saveListImage(list, say) {
  if (!list.length) return;
  try { await document.fonts.load('700 20px "Noto Sans Thai"'); await document.fonts.load('400 20px "Noto Sans Thai"'); } catch {}
  const shopName = (s) => (s || 'ร้านอื่น ๆ').replace(/\s*\(.*$/, '').trim() || 'ร้านอื่น ๆ';
  const groups = new Map();
  for (const x of list) { const k = shopName(x.shop); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const W = 1080, pad = 64, rowH = 104, F = '"Noto Sans Thai", sans-serif';
  const H = 360 + [...groups.values()].reduce((a, g) => a + 84 + g.length * rowH, 0) + 200;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff6e8'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3b2a1a'; g.fillRect(0, 0, W, 250);
  const cat = new Image(); cat.src = CAT('roger');
  try { await cat.decode(); const h = 220, w = cat.width * h / cat.height; g.drawImage(cat, W - w - 40, 18, w, h); } catch {}
  g.fillStyle = '#ffd166'; g.font = `700 64px ${F}`; g.fillText('🧺 รายการซื้อของ', pad, 120);
  g.fillStyle = '#fff'; g.font = `400 32px ${F}`;
  const d = new Date(); g.fillText(`Salmon Mayday • ${d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`, pad, 185);
  let y = 320, sum = 0;
  for (const [shop, xs] of groups) {
    g.fillStyle = '#e2771b'; g.font = `700 38px ${F}`; g.fillText(`📍 ${shop}`, pad, y); y += 30;
    for (const x of xs) {
      sum += x.cost;
      g.fillStyle = '#fff'; g.strokeStyle = '#3b2a1a'; g.lineWidth = 3;
      g.beginPath(); g.roundRect(pad, y + 14, W - pad * 2, rowH - 16, 18); g.fill(); g.stroke();
      g.beginPath(); g.roundRect(pad + 24, y + 36, 44, 44, 10); g.stroke();
      g.fillStyle = '#3b2a1a'; g.font = `700 36px ${F}`; g.fillText(`${icon(x.i.name)} ${x.i.name}`, pad + 92, y + 66);
      g.textAlign = 'right'; g.font = `700 36px ${F}`; g.fillText(`× ${x.packs} แพ็ก`, W - pad - 170, y + 66);
      g.fillStyle = '#7a7468'; g.font = `400 30px ${F}`; g.fillText(`~${num(x.cost)} ฿`, W - pad - 24, y + 66);
      g.textAlign = 'left'; y += rowH;
    }
    y += 54;
  }
  g.strokeStyle = '#e9cfa6'; g.setLineDash([12, 10]); g.beginPath(); g.moveTo(pad, y - 20); g.lineTo(W - pad, y - 20); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#3b2a1a'; g.font = `700 44px ${F}`; g.fillText('รวมประมาณ', pad, y + 40);
  g.textAlign = 'right'; g.fillText(`${num(sum)} บาท`, W - pad, y + 40); g.textAlign = 'left';
  g.fillStyle = '#8a5a2b'; g.font = `400 28px ${F}`; g.fillText('ซื้อแล้วอย่าลืมบันทึกในหน้า "Add Stock" นะเมี้ยว 🐾', pad, y + 100);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const name = `shopping-list-${d.toISOString().slice(0, 10)}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: 'รายการซื้อของ' }); say({ m: 'ok', t: 'ส่งรูปรายการซื้อแล้ว เก็บไว้ดูตอนไปซื้อของได้เลย' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  say({ m: 'ok', t: 'บันทึกรูปรายการซื้อแล้ว อยู่ในโฟลเดอร์ดาวน์โหลดนะ' });
  return c;
}
export { saveListImage as _saveListImage, icon, fillIcon, loadCart, saveCart, stockLevel, CAT, FULL_DAYS };
