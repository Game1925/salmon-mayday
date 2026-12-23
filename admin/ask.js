// กล่องถามในหน้าเว็บ ใช้แทน confirm/prompt ของเบราว์เซอร์ เพราะบางแอปปิดกล่องพวกนั้นไว้ ทำให้กดปุ่มแล้วไม่มีอะไรเกิดขึ้น
function open(text, { ok = 'ยืนยัน', no = 'ไม่ใช่ตอนนี้', bad = false, value } = {}) {
  return new Promise((resolve) => {
    const typed = value !== undefined, before = document.activeElement;
    const box = document.createElement('div');
    box.className = 'ask';
    box.innerHTML = `<form class="ask-in" role="dialog" aria-modal="true" aria-labelledby="ask-t"><p id="ask-t"></p>${typed ? '<input id="ask-v" autocomplete="off" aria-labelledby="ask-t">' : ''}<div class="ask-b"><button type="button" class="ask-no"></button><button type="submit" class="ask-ok${bad ? ' bad' : ''}"></button></div></form>`;
    const $ = (s) => box.querySelector(s);
    $('#ask-t').textContent = text; $('.ask-ok').textContent = ok; $('.ask-no').textContent = no;
    if (typed) $('#ask-v').value = value;
    const close = (v) => {
      box.remove(); document.removeEventListener('keydown', onKey); removeEventListener('hashchange', cancel);
      if (before?.isConnected) before.focus();
      resolve(v);
    };
    const cancel = () => close(typed ? null : false);
    const onKey = (e) => {
      if (e.key === 'Escape') cancel();
      if (e.key === 'Tab') {
        const all = [...box.querySelectorAll('input, button')], i = all.indexOf(document.activeElement);
        e.preventDefault(); all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
      }
    };
    $('form').onsubmit = (e) => { e.preventDefault(); close(typed ? $('#ask-v').value : true); };
    $('.ask-no').onclick = cancel;
    box.onclick = (e) => { if (e.target === box) cancel(); };
    document.addEventListener('keydown', onKey); addEventListener('hashchange', cancel);
    document.body.appendChild(box);
    (typed ? $('#ask-v') : bad ? $('.ask-no') : $('.ask-ok')).focus();
  });
}
/** ถามยืนยัน คืน true/false */
export const ask = (text, opts) => open(text, opts);
/** ถามข้อความ คืนข้อความ หรือ null ถ้ายกเลิก */
export const askText = (text, value = '', opts) => open(text, { ok: 'ตกลง', no: 'ยกเลิก', ...opts, value: String(value) });
