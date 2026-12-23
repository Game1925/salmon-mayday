// โหมดมืด/สว่าง: ครั้งแรกตามเครื่อง กดปุ่มแล้วจำไว้ในเครื่อง ใช้ร่วมกันทั้งหน้าลูกค้าและหลังบ้าน โหลดใน head กันหน้าจอกะพริบ
(() => {
  const KEY = 'salmon-theme', root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let chosen = saved();
  const apply = () => {
    const dark = ['dark', 'light'].includes(chosen) ? chosen === 'dark' : system.matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? meta.dataset.dark : meta.dataset.light;
    document.querySelectorAll('.theme-btn').forEach((b) => {
      b.textContent = dark ? '☀️' : '🌙';
      b.title = dark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
      b.setAttribute('aria-label', b.title);
    });
  };
  apply();
  document.addEventListener('DOMContentLoaded', apply);
  system.addEventListener('change', apply);
  addEventListener('storage', (e) => { if (e.key === KEY) { chosen = e.newValue; apply(); } });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.theme-btn')) return;
    chosen = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, chosen); } catch { /* เบราว์เซอร์ไม่ให้เก็บ ใช้ได้เฉพาะหน้านี้ */ }
    apply();
  });
})();
