// การ์ดในแท็บ "ร้าน": เชื่อม LINE พร้อมเพย์ และลิงก์ทดสอบ
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * info: { promptpay_tail, test_key }
 * api:  { setPromptpay(v), line({ action, ... }), toast, reload }
 */
export function renderShopExtras(el, info, api) {
  const testUrl = new URL('../?k=' + info.test_key, location.href).href;
  el.innerHTML = `
    <div class="st-card" id="ln"><h3>💬 LINE ของร้าน</h3><p class="muted small">กำลังตรวจ…</p></div>
    <form class="st-card" id="pp-f"><h3>💸 พร้อมเพย์รับเงิน</h3>
      <p class="small">${info.promptpay_tail ? `ตั้งไว้แล้ว ลงท้ายด้วย <b>${esc(info.promptpay_tail)}</b>` : 'ยังไม่ได้ตั้ง ลูกค้าจะยังไม่เห็น QR'}</p>
      <label class="field">เบอร์พร้อมเพย์ เลขบัตรประชาชน หรือ e-Wallet<input id="pp" inputmode="numeric" autocomplete="off" required></label>
      <button class="st-csave">💾 บันทึกพร้อมเพย์</button></form>
    <div class="st-card"><h3>🧪 ลิงก์ทดสอบ</h3><p class="muted small">สั่งทดสอบได้แม้ยังไม่เปิดรับลูกค้า อย่าส่งลิงก์นี้ให้ลูกค้า</p><a href="${esc(testUrl)}" target="_blank" rel="noopener">เปิดหน้าสั่งแบบทดสอบ →</a></div>`;

  const pp = el.querySelector('#pp-f');
  pp.onsubmit = async (e) => {
    e.preventDefault();
    const b = pp.querySelector('button'); b.disabled = true;
    try { await api.setPromptpay(el.querySelector('#pp').value); api.toast('บันทึกพร้อมเพย์แล้ว'); api.reload(); } catch { b.disabled = false; }
  };

  const box = el.querySelector('#ln');
  const head = '<h3>💬 LINE ของร้าน</h3>';
  const step = (ok, t) => `<div class="sg-q ${ok ? 'done' : ''}"><span class="sg-check">${ok ? '✓' : ''}</span><span style="flex:1">${t}</span></div>`;
  const draw = async () => {
    let s;
    try { s = await api.line({ action: 'status' }); } catch (e) { box.innerHTML = `${head}<p class="neg small">${esc(e.message)}</p>`; return; }
    if (!box.isConnected) return;
    if (!s.connected) {
      box.innerHTML = `${head}<p class="small">เปิด LINE OA Manager ของ Salmon Mayday แล้วไปที่ ตั้งค่า → Messaging API คัดลอก 2 ค่ามาวางตรงนี้</p>
        <form id="ln-f" style="display:flex;flex-direction:column;gap:10px">
          <label class="field">Channel ID<input id="ln-id" inputmode="numeric" autocomplete="off" required></label>
          <label class="field">Channel secret<input id="ln-sec" type="password" autocomplete="off" required></label>
          <button class="st-csave">เชื่อม LINE</button><div class="small neg" id="ln-err" role="alert"></div></form>`;
      box.querySelector('#ln-f').onsubmit = async (e) => {
        e.preventDefault();
        const b = box.querySelector('button'); b.disabled = true; b.textContent = 'กำลังเชื่อม…';
        try { await api.line({ action: 'connect', channel_id: box.querySelector('#ln-id').value.trim(), channel_secret: box.querySelector('#ln-sec').value.trim() }); api.toast('เชื่อม LINE แล้ว'); draw(); }
        catch (err) { box.querySelector('#ln-err').textContent = err.message; b.disabled = false; b.textContent = 'เชื่อม LINE'; }
      };
      return;
    }
    box.innerHTML = `${head}${step(true, `เชื่อมกับ ${esc(s.name)} (${esc(s.basic_id)}) แล้ว`)}${step(s.webhook, 'LINE ส่งข้อความเข้าระบบร้าน')}${step(s.owners > 0, 'ผูก LINE ของเจ้าของร้าน')}${step(s.live, 'เปิดเมนูและคำตอบอัตโนมัติให้ลูกค้าทุกคน')}
      ${s.owners ? '' : `<p class="small">พิมพ์ข้อความนี้ในแชต Salmon Mayday จาก LINE ของคุณ<br><b style="font-size:18px;user-select:all">เจ้าของร้าน ${esc(s.owner_code)}</b></p><button type="button" class="st-csave" id="ln-re">ส่งแล้ว ตรวจอีกครั้ง</button>`}
      ${s.owners && !s.live ? '<p class="muted small">ตอนนี้เห็นเฉพาะ LINE ของเจ้าของร้าน ลูกค้ายังเห็นของเดิม</p>' : ''}`;
    const re = box.querySelector('#ln-re'); if (re) re.onclick = draw;
  };
  draw();
}
