/** 잠깐 떴다 사라지는 알림 (gold: 화면 섬광) */
export function toast(text: string, gold = false) {
  const add = (css: string, t = '') => {
    const d = document.createElement('div'); d.textContent = t; d.style.cssText = `position:fixed;z-index:8;pointer-events:none;${css}`;
    document.body.appendChild(d); setTimeout(() => d.remove(), 1500); return d;
  };
  add('left:50%;bottom:18%;transform:translateX(-50%);width:max-content;max-width:88vw;text-align:center;word-break:keep-all;background:#171a1f;color:#ffe28a;border:1px solid #c9a45c;padding:8px 14px', text);
  if (gold) add('inset:0;background:radial-gradient(circle,#ffd75a99,transparent 70%)').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, fill: 'forwards' });
}
