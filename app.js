import { SUPABASE_URL, SUPABASE_KEY, LINE_ID } from './config.js';
import { esc, baht, dateLabel, addDays } from './common.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const testKey = params.get('k');
const homeUrl = testKey ? `./?k=${encodeURIComponent(testKey)}` : './';
const $ = (id) => document.getElementById(id);
const chatUrl = (text) => `https://line.me/R/oaMessage/${LINE_ID}/?${encodeURIComponent(text)}`;

async function rpc(fn, body) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.message || 'เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง');
  return j;
}

// จำออเดอร์ล่าสุดไว้ในเครื่อง ให้ปุ่มใน LINE เปิดกลับมาได้
const lastOrder = () => { try { return localStorage.getItem('salmon-last-order'); } catch { return null; } };
const rememberOrder = (token) => { try { localStorage.setItem('salmon-last-order', token); } catch { /* เบราว์เซอร์ไม่ให้เก็บ */ } };

// ลิงก์โฆษณา ?src=รหัส จำไว้ 7 วัน แล้วเก็บไปกับออเดอร์
const SRC_KEY = 'salmon-src', SRC_OK = /^[A-Za-z0-9-]{1,40}$/;
let memSrc = null;
const saveSrc = (code) => {
  if (!SRC_OK.test(code ?? '')) return;
  memSrc = code;
  try { localStorage.setItem(SRC_KEY, JSON.stringify({ code, until: Date.now() + 7 * 864e5 })); } catch { /* จำได้แค่หน้านี้ */ }
};
const adSrc = () => {
  if (memSrc) return memSrc;
  try { const s = JSON.parse(localStorage.getItem(SRC_KEY)); return s && s.until > Date.now() && SRC_OK.test(s.code) ? s.code : null; } catch { return null; }
};
saveSrc(params.get('src'));

// เบราว์เซอร์ในแอป (Facebook, Instagram, LINE) มักโหลดไฟล์ไม่ได้ ให้กดค้างที่รูปแทน
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|\bLine\//i.test(navigator.userAgent);

let shop = null;
const qty = {};

const messageCard = (title, text, link) => `<div class="card center"><h2>${title}</h2><p class="muted">${text}</p>${link}</div>`;
const lineButton = (text) => `<a class="btn line block" href="${chatUrl(text)}">ทักแชทร้านใน LINE</a>`;

async function load() {
  const token = params.get('o') || (params.has('last') && lastOrder());
  if (token) return showOrder(token);
  if (params.has('last')) { app.innerHTML = messageCard('ไม่พบออเดอร์ในเครื่องนี้', 'เปิดจากเครื่องที่ใช้สั่ง หรือทักแชทร้านได้เลย', `<a class="btn block" href="${homeUrl}">สั่งพรีออเดอร์</a>`); return; }
  try { shop = await rpc('public_menu', { p_key: testKey }); } catch {
    app.innerHTML = messageCard('โหลดเมนูไม่ได้', 'ลองเปิดหน้านี้ใหม่ หรือทักแชทร้านได้เลย', lineButton('สนใจสั่งพรีออเดอร์'));
    return;
  }
  if (!shop.open) {
    app.innerHTML = messageCard('ยังไม่เปิดรับออเดอร์ทางเว็บ', 'ตอนนี้สั่งผ่านแชทของร้านได้เลย', lineButton('สนใจสั่งพรีออเดอร์'));
    return;
  }
  shop.items.forEach((m) => { qty[m.id] = 0; });
  renderForm();
}

function itemRow(m) {
  return `<div class="item"><div><div class="name">${esc(m.name)}</div>${m.detail ? `<div class="muted small">${esc(m.detail)}</div>` : ''}<div class="muted small">${baht(m.price)} บาท</div></div>
    <div class="stepper"><button type="button" data-step="-1" data-id="${m.id}" aria-label="ลด ${esc(m.name)}">−</button><span class="q" id="q${m.id}" aria-live="polite">0</span><button type="button" data-step="1" data-id="${m.id}" aria-label="เพิ่ม ${esc(m.name)}">+</button></div></div>`;
}

// จุดรับของ ที่อยู่เต็มมาเมื่อฐานข้อมูลอนุญาตเท่านั้น นอกนั้นได้แค่เขต
const pickupCard = (p) => (p ? `<div class="card"><h2>จุดรับของ</h2>${p.url
  ? `<p>${esc(p.address)}</p>${p.name && p.name !== 'Salmon Mayday' ? `<p class="small muted">ตอนนี้ใน Google Maps ยังใช้ชื่อเดิม ${esc(p.name)}</p>` : ''}<a class="btn ghost block" href="${esc(p.url)}" target="_blank" rel="noopener">เปิดแผนที่</a>`
  : `<p>${esc(p.area)}</p><p class="small muted">ร้านรับออเดอร์แล้ว ที่อยู่และแผนที่จะขึ้นในหน้าออเดอร์</p>`}${p.hours ? `<p class="small muted">เวลารับของ ${esc(p.hours)}</p>` : ''}</div>` : '');

// วันที่รับของได้ ถ้าร้านเปิดบางวันจะข้ามวันที่ปิด (1 = จันทร์ … 7 = อาทิตย์)
function pickupDates() {
  const open = (d) => !shop.days || shop.days.includes(new Date(`${d}T00:00:00Z`).getUTCDay() || 7);
  return Array.from({ length: 31 }, (_, i) => addDays(shop.min_date, i)).filter(open).slice(0, 14);
}

function renderForm() {
  const days = pickupDates();
  const group = (kind) => shop.items.filter((m) => m.kind === kind).map(itemRow).join('');
  const toppings = group('topping');
  app.className = 'has-bar';
  app.innerHTML = `
    ${shop.test ? '<div class="note">โหมดทดสอบ ออเดอร์นี้ไม่ใช่ออเดอร์จริง</div>' : ''}
    ${lastOrder() ? `<p class="center small"><a href="${homeUrl}${testKey ? '&' : '?'}last=1">ดูออเดอร์ล่าสุดของคุณ</a></p>` : ''}
    <div class="card"><h2>เลือกเซ็ต</h2>${group('set')}</div>
    ${toppings ? `<div class="card"><h2>เพิ่มท็อปปิ้ง</h2>${toppings}</div>` : ''}
    ${pickupCard(shop.pickup)}
    <div class="card">
      <h2>วันและเวลารับ</h2>
      <label class="field">วันรับ<select id="date">${days.map((d) => `<option value="${d}">${dateLabel(d)}</option>`).join('')}</select></label>
      <p class="small muted">สั่งก่อน ${shop.cutoff_hour}:00 ${shop.days ? 'ของวันก่อนวันรับ' : 'รับได้วันถัดไป'}</p>
      <label class="field">เวลาที่สะดวก<input id="time" maxlength="30" placeholder="เช่น 12:00 หรือ ช่วงพักเที่ยง"></label>
      <label class="field">${shop.pickup ? 'ที่อยู่ / จุดนัดรับ (ถ้าไม่ได้มารับที่ร้าน)' : 'ที่อยู่ / จุดรับ'}<textarea id="place" maxlength="200" placeholder="หรือแชร์โลเคชันในแชท LINE ทีหลังก็ได้"></textarea></label>
    </div>
    <div class="card">
      <h2>ข้อมูลผู้สั่ง</h2>
      <label class="field">ชื่อ<input id="name" maxlength="60" autocomplete="name"></label>
      <label class="field">ชื่อ LINE หรือเบอร์โทร<input id="contact" maxlength="60" placeholder="ไว้ให้ร้านติดต่อกลับ"></label>
      <label class="field">หมายเหตุ (ถ้ามี)<input id="note" maxlength="100"></label>
    </div>
    <div class="card">
      <h2>วิธีจ่ายเงิน</h2>
      <label class="pay-opt"><input type="radio" name="pay" value="promptpay" checked><span><b>โอนเงินตอนนี้</b><br><span class="small muted">โอนแล้วแนบสลิปภายใน 30 นาที ร้านเริ่มทำเมื่อเช็คยอดแล้ว</span></span></label>
      ${shop.cash ? '<label class="pay-opt"><input type="radio" name="pay" value="cash"><span><b>จ่ายเงินสดตอนรับของ</b><br><span class="small muted">รอร้านกดรับออเดอร์ ดูสถานะได้ในหน้าออเดอร์</span></span></label>' : ''}
    </div>
    <div class="err center" id="err" role="alert" hidden></div>
    <div class="bar"><div class="in"><div class="sum" id="sum"></div><button class="btn" id="send" type="button">ตรวจออเดอร์</button></div></div>`;
  app.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => { const id = b.dataset.id; qty[id] = Math.min(50, Math.max(0, qty[id] + Number(b.dataset.step))); updateSum(); }; });
  $('send').onclick = submit;
  updateSum();
}

function updateSum() {
  let count = 0, total = 0;
  for (const m of shop.items) { count += qty[m.id]; total += qty[m.id] * m.price; $('q' + m.id).textContent = qty[m.id]; }
  app.querySelectorAll('[data-step="-1"]').forEach((b) => { b.disabled = qty[b.dataset.id] === 0; });
  $('sum').innerHTML = count ? `${count} รายการ<br><b>${baht(total)} บาท</b>` : '<span class="muted">ยังไม่ได้เลือก</span>';
  $('send').disabled = !count;
}

async function submit() {
  const err = $('err'), btn = $('send');
  const showErr = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  err.hidden = true;
  const v = Object.fromEntries(['name', 'contact', 'date', 'time', 'place', 'note'].map((id) => [id, $(id).value.trim()]));
  if (!v.name) return showErr('กรุณาใส่ชื่อ');
  if (!v.contact) return showErr('กรุณาใส่ชื่อ LINE หรือเบอร์โทร ให้ร้านติดต่อกลับได้');
  const items = shop.items.filter((m) => qty[m.id] > 0);
  const pay = document.querySelector('input[name="pay"]:checked').value;
  if (!(await review(items, v, pay))) return;
  btn.disabled = true; btn.textContent = 'กำลังส่ง…';
  try {
    const o = await rpc('place_order', {
      p_customer: v.name, p_contact: v.contact, p_pickup_date: v.date, p_pickup_time: v.time,
      p_note: [v.place && `ที่อยู่/จุดรับ: ${v.place}`, v.note].filter(Boolean).join(' • '),
      p_items: items.map((m) => ({ id: m.id, qty: qty[m.id] })), p_pay: pay, p_key: testKey, ...(adSrc() ? { p_src: adSrc() } : {}),
    });
    rememberOrder(o.token);
    history.replaceState(null, '', `?o=${o.token}${testKey ? `&k=${encodeURIComponent(testKey)}` : ''}`);
    scrollTo(0, 0);
    showOrder(o.token);
  } catch (e) { btn.disabled = false; btn.textContent = 'ตรวจออเดอร์'; showErr(e.message); }
}

// ให้ลูกค้าเช็คออเดอร์ก่อนยืนยัน คืน true ถ้ากดยืนยัน
function review(items, v, pay) {
  return new Promise((resolve) => {
    const total = items.reduce((t, m) => t + qty[m.id] * m.price, 0);
    const row = (label, text) => (text ? `<br><b>${label}</b> ${esc(text)}` : '');
    const box = document.createElement('div');
    box.className = 'modal';
    box.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="rvTitle">
      <h2 id="rvTitle">เช็คออเดอร์ก่อนยืนยัน</h2>
      <table>${items.map((m) => `<tr><td>${esc(m.name)} ×${qty[m.id]}</td><td class="num">${baht(qty[m.id] * m.price)}</td></tr>`).join('')}
        <tr class="total"><td>รวม</td><td class="num">${baht(total)} บาท</td></tr></table>
      <p><b>รับ</b> ${esc(dateLabel(v.date))} ${esc(v.time)}${row('ที่อยู่/จุดรับ', v.place)}${row('ชื่อ', `${v.name} (${v.contact})`)}${row('หมายเหตุ', v.note)}${row('จ่ายเงิน', pay === 'cash' ? 'เงินสดตอนรับของ' : 'โอนตอนนี้')}</p>
      <button class="btn block" data-ok="1" type="button">${pay === 'cash' ? 'ยืนยันสั่ง' : 'ยืนยันและไปจ่ายเงิน'}</button>
      <button class="btn ghost block" data-ok="" type="button">กลับไปแก้</button></div>`;
    document.body.appendChild(box);
    const close = (ok) => { box.remove(); document.removeEventListener('keydown', onKey); resolve(ok); };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    document.addEventListener('keydown', onKey);
    box.onclick = (e) => { if (e.target === box) close(false); else if (e.target.dataset.ok !== undefined) close(!!e.target.dataset.ok); };
    box.querySelector('.btn').focus();
  });
}

// ---------- จ่ายเงิน / สถานะออเดอร์ ----------
let pollTimer, tickTimer;
const STATES = {
  cash_wait: ['ส่งออเดอร์ถึงร้านแล้ว', 'รอร้านรับออเดอร์', 'wait', 'ร้านกดรับแล้ว หน้านี้จะเปลี่ยนเอง'],
  slip: ['ได้รับสลิปแล้ว', 'รอร้านเช็คยอด', 'wait', 'ร้านยืนยันแล้ว หน้านี้จะเปลี่ยนเอง'],
  cash: ['ร้านรับออเดอร์แล้ว', 'จ่ายเงินสดตอนรับ', 'ok', 'เตรียมเงินสดไว้ตอนรับของได้เลย'],
  paid: ['ร้านยืนยันแล้ว', 'ชำระแล้ว', 'ok', 'ร้านจะเตรียมของให้ตามวันรับ'],
  ready: ['ของพร้อมรับแล้ว', 'พร้อมรับ', 'ok', ''],
  picked: ['รับของแล้ว ขอบคุณที่อุดหนุน', 'เสร็จสิ้น', 'ok', ''],
  cancelled: ['ออเดอร์นี้ถูกยกเลิก', 'ยกเลิก', 'bad', 'ถ้ามีคำถามทักแชทร้านได้เลย'],
};

const slipCard = (title) => `<div class="card"><h2>${title}</h2>
  <div id="slipPrev" hidden><img id="slipImg" class="slip-img" alt="รูปสลิปที่เลือก"><button class="btn block" id="slipSend" type="button">ส่งสลิป</button></div>
  <label class="btn block" id="slipPick" for="slip">เลือกรูปสลิป</label><input type="file" id="slip" accept="image/*" hidden>
  <p class="small muted">ใช้รูปสลิปเต็มใบที่แอปธนาคารบันทึกให้ ต้องเห็น QR บนสลิป</p><div class="err" id="err" role="alert" hidden></div></div>`;

async function showOrder(token) {
  clearTimeout(pollTimer); clearInterval(tickTimer);
  let o;
  try { o = await rpc('order_status', { p_token: token }); } catch (e) {
    // เน็ตหลุดระหว่างรอ: เก็บหน้าเดิมไว้แล้วลองใหม่เอง
    if (!app.querySelector('.card')) app.innerHTML = messageCard('โหลดออเดอร์ไม่ได้', esc(e.message), '');
    pollTimer = setTimeout(() => showOrder(token), 20000);
    return;
  }
  app.className = '';
  if (!o) { app.innerHTML = messageCard('ไม่พบออเดอร์นี้', 'เช็คลิงก์อีกครั้ง หรือสั่งใหม่', `<a class="btn block" href="${homeUrl}">สั่งใหม่</a>`); return; }

  const when = `${dateLabel(o.pickup_date)}${o.pickup_time ? ' ' + o.pickup_time : ''}`;
  const table = `<table>${o.items.map((l) => `<tr><td>${esc(l.name)} ×${l.qty}</td><td class="num">${baht(l.sub)}</td></tr>`).join('')}<tr class="total"><td>รวม</td><td class="num">${baht(o.total)} บาท</td></tr></table><p>รับ${esc(when)}</p>`;
  const summary = `ออเดอร์ #${o.id}\nชื่อ: ${o.customer}\nรับ: ${when}\n${o.items.map((l) => `${l.name} ×${l.qty}`).join('\n')}\nรวม ${baht(o.total)} บาท\nรหัสออเดอร์: ${token.slice(0, 13)}`;
  const foot = `${lineButton(summary)}<p class="center small muted">กดส่งข้อความนี้ในแชท แล้วกด "แจ้งโอน" เพื่อเช็คสถานะใน LINE ได้ทุกเมื่อ</p><p class="center small muted">เก็บลิงก์หน้านี้ไว้ เปิดดูสถานะออเดอร์ได้ตลอด</p>`;
  const note = o.test ? '<div class="note">โหมดทดสอบ ออเดอร์นี้ไม่ใช่ออเดอร์จริง ไม่ต้องโอนเงิน</div>' : '';

  if (o.pay === 'expired') {
    app.innerHTML = `${note}<div class="card center"><h2>หมดเวลาโอน</h2><p>ออเดอร์ #${o.id} ไม่ได้แนบสลิปภายใน 30 นาที ระบบจึงยกเลิกให้</p><a class="btn ghost block" href="${homeUrl}">สั่งใหม่</a></div>${slipCard('โอนไปแล้ว? แนบสลิปตรงนี้')}<div class="card">${table}</div>${foot}`;
    bindSlip(token);
    return;
  }
  if (o.pay === 'awaiting') {
    app.innerHTML = `${note}<div class="card center"><h2>ออเดอร์ #${o.id}</h2><div class="amount">${baht(o.total)} บาท</div>
      ${o.qr ? `<canvas id="qr" class="qr"></canvas><p>สแกนด้วยแอปธนาคารได้เลย ยอดใส่ไว้ให้แล้ว</p>${IN_APP ? '<p class="small muted">กดค้างที่ QR เพื่อบันทึก หรือแคปหน้าจอ แล้วเปิดในแอปธนาคาร</p>' : '<a class="btn ghost block" id="saveQr">บันทึก QR ไว้เปิดในแอปธนาคาร</a>'}` : '<p>ทักแชทร้านเพื่อขอเลขบัญชี แล้วกลับมาแนบสลิปที่หน้านี้</p>'}
      <p class="small muted" id="left"></p></div>${slipCard('โอนแล้ว แนบสลิปตรงนี้')}<div class="card">${table}</div>${foot}`;
    bindSlip(token);
    const tick = () => {
      const s = Math.floor((new Date(o.expires_at) - Date.now()) / 1000);
      if (s <= 0) { clearInterval(tickTimer); pollTimer = setTimeout(() => showOrder(token), 1500); return; }
      $('left').textContent = `แนบสลิปภายใน ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} นาที`;
    };
    tick(); tickTimer = setInterval(tick, 1000);
    if (o.qr) {
      const { toCanvas } = await import('./vendor/qrcode.js');
      await toCanvas($('qr'), o.qr, { width: 500, margin: 2, errorCorrectionLevel: 'M' });
      const png = $('qr').toDataURL('image/png');
      if (IN_APP) $('qr').replaceWith(Object.assign(new Image(), { id: 'qr', className: 'qr', src: png, alt: 'QR พร้อมเพย์' }));
      else Object.assign($('saveQr'), { href: png, download: `salmon-mayday-${o.id}.png` });
    }
    return;
  }
  const key = ['ready', 'picked', 'cancelled'].includes(o.status) ? o.status : o.pay;
  const [title, tag, cls, sub] = STATES[key];
  app.innerHTML = `${note}<div class="card"><p class="small muted">ออเดอร์ #${o.id} <span class="tag ${cls}">${tag}</span></p><h2>${title}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}${table}</div>${['picked', 'cancelled'].includes(key) ? '' : pickupCard(o.pickup)}${foot}<p class="center"><a href="${homeUrl}">สั่งเพิ่มอีกออเดอร์</a></p>`;
  if (!['picked', 'cancelled'].includes(key)) pollTimer = setTimeout(() => showOrder(token), 20000);
}

// ย่อรูปเป็น JPEG ไม่เกิน 1000px ให้ส่งเร็วและเซิร์ฟเวอร์อ่าน QR ได้
async function toJpeg(file) {
  try {
    const bm = await createImageBitmap(file), k = Math.min(1, 1000 / Math.max(bm.width, bm.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bm.width * k), height: Math.round(bm.height * k) });
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
    const b = await new Promise((r) => { c.toBlob(r, 'image/jpeg', 0.9); });
    return b ? new File([b], 'slip.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

function bindSlip(token) {
  let picked = null;
  $('slip').onchange = (e) => {
    if (!e.target.files[0]) return;
    picked = e.target.files[0]; e.target.value = '';
    $('err').hidden = true; $('slipImg').src = URL.createObjectURL(picked); $('slipPrev').hidden = false;
    $('slipPick').textContent = 'เปลี่ยนรูป'; $('slipPick').classList.add('ghost');
  };
  $('slipSend').onclick = async () => {
    const btn = $('slipSend'), err = $('err');
    btn.disabled = true; btn.textContent = 'กำลังตรวจสลิป…'; err.hidden = true;
    const fd = new FormData(); fd.append('token', token); fd.append('file', await toJpeg(picked));
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/order-slip`, { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'ส่งไม่สำเร็จ ลองใหม่อีกครั้ง');
      scrollTo(0, 0); showOrder(token);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'ส่งสลิป';
      err.textContent = `${e.message} ถ้าส่งไม่ผ่าน ส่งสลิปในแชท LINE ได้เลย`; err.hidden = false;
    }
  };
}

load();
