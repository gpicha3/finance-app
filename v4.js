'use strict';
// v4 Soft Cream (#88 · 5 ธ.ค. 2026): ใช้สี Primary/Secondary ที่บอสตั้งในหน้า Alpha (/alpha-colors.js · localStorage alpha.colors)
// แปลง token ของ Alpha เป็นชื่อ token ของแอปนี้ แล้วใส่ที่ <html> ทับสีจาก theme.js · โหมดสว่าง/มืดยังตาม theme.js (data-theme)
(function () {
  const AC = window.AlphaColors;
  if (!AC || !AC.tokens) return;
  const root = document.documentElement;
  root.classList.add('v4');
  const isDark = () => {
    const m = root.getAttribute('data-theme');
    return m === 'dark' || (!m && matchMedia('(prefers-color-scheme: dark)').matches);
  };
  function apply() {
    const dark = isDark(), v = AC.tokens(dark);
    const map = {
      '--sky': v['--bg'], '--canvas': v['--bg'], '--panel': v['--card-solid'], '--panel-2': v['--well'],
      '--text': v['--ink'], '--muted': v['--dim'], '--line': v['--line'], '--track': v['--well'], '--hair': v['--line'],
      '--accent': v['--pri'], '--on-accent': v['--on-pri'], '--tick': v['--ink'],
      '--sec': v['--sec'], '--sec-ink': v['--sec-ink'], '--sec-soft': v['--sec-soft'],
      '--ic-a': v['--ic-a'], '--ic-b': v['--ic-b'], '--ic-c': v['--ic-c'], '--ic-d': v['--ic-d'],
      '--glass': v['--card'], '--glass-sheen': 'transparent', '--glass-edge': v['--glass-line'], '--glass-shadow': v['--shadow'],
      '--alpha-bg': v['--bg'], '--aura1': 'transparent', '--aura2': 'transparent', '--aura3': 'transparent', '--vi': v['--pri'], '--pk': v['--pri'], '--halo': 'transparent',
      '--nav-bg': v['--tab-bg'], '--nav-fg': v['--dim'], '--nav-edge': v['--glass-line'],
      '--nav-shadow': dark ? '0 20px 44px -14px rgba(0,0,0,.7)' : '0 20px 44px -14px rgba(42,36,30,.4)',
    };
    for (const k in map) root.style.setProperty(k, map[k]);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = v['--bg']; });
  }
  // theme.js ใส่สีของตัวเองทุกครั้งที่เปลี่ยนธีม/โหมด → ใส่สี v4 ทับต่อท้าย
  if (typeof window.applyTheme === 'function') {
    const orig = window.applyTheme;
    window.applyTheme = function (theme) { orig(theme); apply(); };
  }
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('storage', (e) => { if (e.key === 'alpha.colors') apply(); });
})();
