// Settings: defaults, and a merge that ignores anything it does not recognize.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.GMConfig = make();
})(this, function () {
  'use strict';

  const MAPS = ['auto', 'us-states', 'us-canada', 'canada', 'world', 'periodic', 'grid', 'parliament'];
  const LISTS = ['all', 'un', 'iso', 'wb'];
  const STYLES = ['square', 'hex', 'circle', 'sized', 'shape'];
  const PALETTES = ['blue-orange', 'purple-green', 'blue', 'orange', 'purple', 'gray'];

  const DEFAULTS = {
    v: 1,
    map: 'auto',
    list: 'all',                // which country list the world map follows
    style: 'square',
    viewerSwitch: false,        // viewers get style buttons
    styleParam: '',             // a parameter whose value names the style
    color: { palette: 'blue-orange', mode: 'steps', steps: 5, mid: '', reverse: false, single: '#7FB0D6' },
    label: { name: 'code', value: true, size: 'normal', callouts: true, arrows: true },
    look: { gap: 6, corner: 10, border: '#FFFFFF', background: '', empty: true },
    legend: { show: true, pos: 'bottom', title: '' },
    grid: { text: '' },
    seats: { mode: 'auto', count: 100, rows: 0 },
    tooltip: true,
    change: '',                 // a field on Label or Tooltip shown as an up or down change
    names: {}                   // the author's fixes: value in the data -> place id
  };

  const one = list => v => list.includes(v) ? v : undefined;
  const bool = v => typeof v === 'boolean' ? v : undefined;
  const text = max => v => typeof v === 'string' ? v.slice(0, max) : undefined;
  const num = (lo, hi) => v => v !== '' && v != null && typeof v !== 'boolean' && isFinite(v) ? Math.min(hi, Math.max(lo, Number(v))) : undefined;
  const whole = (lo, hi) => v => { const n = num(lo, hi)(v); return n === undefined ? n : Math.round(n); };
  const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined;
  const orBlank = f => v => v === '' ? '' : f(v);

  const RULES = {
    map: one(MAPS), list: one(LISTS), style: one(STYLES), viewerSwitch: bool, styleParam: text(200), tooltip: bool, change: text(300),
    color: { palette: one(PALETTES), mode: one(['steps', 'smooth']), steps: whole(3, 7), mid: orBlank(num(-1e15, 1e15)), reverse: bool, single: hex },
    label: { name: one(['code', 'name', 'none']), value: bool, size: one(['small', 'normal', 'large']), callouts: bool, arrows: bool },
    look: { gap: num(0, 30), corner: num(0, 50), border: hex, background: orBlank(hex), empty: bool },
    legend: { show: bool, pos: one(['bottom', 'right', 'top']), title: text(80) },
    grid: { text: text(20000) },
    seats: { mode: one(['auto', 'actual', 'scaled']), count: whole(10, 1000), rows: whole(0, 20) }
  };

  function apply(rules, base, given) {
    const out = {};
    for (const k of Object.keys(rules)) {
      const g = given && typeof given === 'object' ? given[k] : undefined;
      if (typeof rules[k] === 'function') { const v = rules[k](g); out[k] = v === undefined ? base[k] : v; }
      else out[k] = apply(rules[k], base[k], g);
    }
    return out;
  }

  function merge(saved) {
    const out = Object.assign({ v: 1 }, apply(RULES, DEFAULTS, saved));
    out.names = {};
    const n = saved && saved.names;
    if (n && typeof n === 'object') Object.keys(n).slice(0, 2000).forEach(k => { if (k !== '__proto__' && typeof n[k] === 'string' && k.length <= 200) out.names[k] = n[k].slice(0, 300); });
    return out;
  }

  return { DEFAULTS, MAPS, LISTS, STYLES, PALETTES, merge };
});
