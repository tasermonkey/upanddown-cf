// Small helpers shared by every part of the page: DOM lookup, card text, escaping, storage and the toast.
export const $ = (s) => document.querySelector(s);
export const SY = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const rl = (c) => (c[0] === 'T' ? '10' : c[0]),
  su = (c) => c[1];
export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m],
  );
export const maxFor = (n) => Math.floor(51 / Math.max(n, 2));
export const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
};

export const myName = () => ($('#myName').value.trim() || 'Player').slice(0, 20);

export function toast(t) {
  const e = $('#toast');
  e.textContent = t;
  e.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (e.hidden = true), 3500);
}

export const cardHTML = (c, cls = '') =>
  `<span class="card ${'HD'.includes(c[1]) ? 'red' : ''} ${cls}" aria-label="${rl(c)} of ${c[1]}"><span class="r">${rl(c)}<i>${SY[c[1]]}</i></span><span class="s">${SY[c[1]]}</span></span>`;

// Phone layout and reduced motion, as media queries the code can test and listen to.
export const NARROW = matchMedia('(max-width:640px)'),
  REDUCE = matchMedia('(prefers-reduced-motion: reduce)');
