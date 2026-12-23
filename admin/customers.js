// หน้าลูกค้า: รายชื่อคนที่แอดไลน์ร้าน + ส่งข้อความหาก่อนได้ (ส่งผ่าน edge function line-customers)
import { CAT } from './stock-game.js?v=1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CHAT_URL = 'https://chat.line.biz/';
const QUICK = [
  ['👋 ทักทาย', (n) => `สวัสดีครับคุณ ${n} ขอบคุณที่แอดไลน์ร้าน Salmon Mayday นะครับ 🍣 สนใจเซ็ตไหนทักมาได้เลยครับ`],
  ['🍣 ชวนสั่ง', () => 'วันนี้รับกุ้งดองหรือแซลมอนดองไหมครับ รับของได้เสาร์-อาทิตย์ 12:00-20:00 สั่งก่อน 20:00 ของวันก่อนรับครับ'],
  ['🙏 ขอบคุณ', (n) => `ขอบคุณที่อุดหนุนนะครับคุณ ${n} อร่อยไม่อร่อยบอกกันได้เลยครับ`],
];
const S = { tab: 'all', open: null, draft: {} };

// state: new = ยังไม่เคยคุย, sent = ร้านทักไปแล้ว รอตอบ, replied = ลูกค้าเคยพิมพ์มา (มีแชตใน LINE OA)
const stateOf = (c) => (c.replied ? 'replied' : c.sent_text ? 'sent' : 'new');
const TAG = { new: ['ยังไม่ได้ทัก', 'new'], sent: ['ทักแล้ว รอตอบ', 'warn'], replied: ['ตอบแล้ว คุยต่อได้', 'ok'] };

/**
 * data: { customers: [{ id, name, added, owner, replied, last_text, sent_text }], quota: { used, limit } }
 * api:  { send(id, text) -> Promise, ago(iso) }
 */
export function renderCustomers(root, data, api) {
  const el = document.createElement('div'); // กล่องใหม่ทุกครั้ง ไม่ดักการกดที่ #app
  root.replaceChildren(el);
  const { customers, quota } = data;
  const count = (s) => customers.filter((c) => !c.owner && stateOf(c) === s).length;
  const draw = () => {
    const list = customers.filter((c) => S.tab === 'all' || stateOf(c) === S.tab);
    const n = count('new');
    const left = Math.max(0, quota.limit - quota.used);
    el.innerHTML = `<div class="sg">
      <div class="sg-manager"><div class="sg-cat"><img src="${CAT(n ? 'look' : 'ok')}" alt="น้องแมวผู้จัดการร้าน"></div>
        <div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble">${n ? `มีลูกค้าใหม่ ${n} คนที่ยังไม่ได้ทัก ไปทักกันเลย!` : 'ทักครบทุกคนแล้ว เก่งมาก!'}</div></div></div>
      ${quota.limit == null || quota.used == null ? '' : `<div class="cu-quota"><div class="t"><b>💌 ข้อความที่ส่งได้เดือนนี้</b><span>เหลือ <b>${left}</b> จาก ${quota.limit}</span></div>
        <div class="b"><span style="width:${quota.limit ? Math.min(100, (left / quota.limit) * 100) : 0}%"></span></div>
        <small>ข้อความจากหน้านี้และแจ้งเตือนเข้า LINE คุณนับรวมกัน ส่วนคุยในแอป LINE OA ไม่นับ</small></div>`}
      <div class="po-bar-top"><h2>👥 ลูกค้าใน LINE (${customers.filter((c) => !c.owner).length})</h2><div class="po-tabs">
        ${[['all', 'ทั้งหมด'], ['new', 'ยังไม่ได้ทัก'], ['sent', 'รอตอบ'], ['replied', 'ตอบแล้ว']].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="cu-grid">${list.map(card).join('') || '<p class="muted">ไม่มีลูกค้าในกลุ่มนี้</p>'}</div></div>`;
  };
  const card = (c) => {
    const st = stateOf(c), [label, cls] = TAG[st], open = S.open === c.id;
    return `<div class="cu-card ${open ? 'open' : ''}">
      <div class="hd"><div class="av">${esc([...(c.name || '?')][0])}</div><div class="nm"><b>${esc(c.name || 'ไม่ทราบชื่อ')}</b><small>${c.owner ? 'LINE ของคุณเอง ไว้ลองส่ง' : `แอดร้าน ${esc(api.ago(c.added))}`}</small></div><span class="po-tg ${cls}">${label}</span></div>
      ${c.sent_text ? `<div class="ms me"><small>ร้าน</small>${esc(c.sent_text)}</div>` : ''}
      ${c.replied && c.last_text ? `<div class="ms"><small>ลูกค้า</small>${esc(c.last_text)}</div>` : ''}
      ${open ? `<div class="q">${QUICK.map(([l], i) => `<button data-q="${i}">${l}</button>`).join('')}</div>
        <textarea rows="4" maxlength="1000" placeholder="พิมพ์ข้อความถึงคุณ ${esc(c.name || 'ลูกค้า')}">${esc(S.draft[c.id] || '')}</textarea>
        <div class="row2"><button class="x" data-close>ปิด</button><button class="go" data-send="${esc(c.id)}">ส่งเข้า LINE</button></div>`
      : st === 'replied' ? `<div class="row2"><button class="x" data-open="${esc(c.id)}">ส่งจากตรงนี้</button><a class="go g" href="${CHAT_URL}" target="_blank" rel="noopener">เปิดแชต LINE OA</a></div>`
        : `<div class="row2"><button class="go" data-open="${esc(c.id)}">${st === 'new' ? '👋 ทักเลย' : 'ทักอีกครั้ง'}</button></div>`}
    </div>`;
  };
  el.addEventListener('input', (e) => { if (e.target.matches('textarea')) S.draft[S.open] = e.target.value; });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const c = customers.find((x) => x.id === S.open);
    if (b.dataset.tab) S.tab = b.dataset.tab;
    else if (b.dataset.open) S.open = b.dataset.open;
    else if ('close' in b.dataset) S.open = null;
    else if (b.dataset.q) S.draft[c.id] = QUICK[b.dataset.q][1](c.name || 'ลูกค้า');
    else if (b.dataset.send) {
      const text = (S.draft[c.id] || '').trim();
      if (!text) return;
      b.disabled = true; b.textContent = 'กำลังส่ง…';
      try { await api.send(c.id, text); c.sent_text = text; delete S.draft[c.id]; S.open = null; quota.used += 1; }
      catch { b.disabled = false; b.textContent = 'ส่งเข้า LINE'; return; } // api.send แจ้งข้อผิดพลาดเอง ข้อความที่พิมพ์ยังอยู่
    } else return;
    draw();
  });
  draw();
}
