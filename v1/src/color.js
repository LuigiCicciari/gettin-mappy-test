// Colors: ramps that stay readable with common color blindness, round-number steps, and text that always contrasts.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.GMColor = make();
})(this, function () {
  'use strict';

  // Diverging ramps run low, middle, high. Single ramps run light to dark.
  const RAMPS = {
    'blue-orange': { two: true, stops: ['#B35806', '#F1A340', '#F2F4F6', '#7FB0D6', '#1F5F99'] },
    'purple-green': { two: true, stops: ['#1B7837', '#7FBF7B', '#F2F4F6', '#AF8DC3', '#762A83'] },
    blue: { stops: ['#D8E6F2', '#7FB0D6', '#1F5F99'] },
    orange: { stops: ['#FDE3C3', '#F1A340', '#B35806'] },
    purple: { stops: ['#E7DDF0', '#AF8DC3', '#762A83'] },
    gray: { stops: ['#E3E6EA', '#9AA3AD', '#3F4851'] }
  };
  // Category colors each travel with a symbol, so color is never the only difference.
  const CATS = ['#1F5F99', '#F1A340', '#7FB0D6', '#762A83', '#B35806', '#7FBF7B', '#5B6570', '#E3B7D0'];
  const SYMBOLS = ['\u25CF', '\u25A0', '\u25C6', '\u2605', '\u271A', '\u2B22', '\u2716'];

  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const toHex = c => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
  function at(stops, t) {
    const p = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p));
    return mix(stops[i], stops[i + 1], p - i);
  }

  const lum = h => rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // The softer dark is used where it is readable; pure black covers the middle grays where neither it nor white is.
  function ink(fill) {
    if (contrast(fill, '#1B1F24') >= 4.5) return '#1B1F24';
    return contrast(fill, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#000000';
  }

  const NICE = [1, 2, 2.5, 5, 10];
  function niceStep(x) {
    if (!(x > 0) || !isFinite(x)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(x)));
    return NICE.find(n => n * p >= x * 0.999) * p;
  }
  const clean = v => Number(v.toPrecision(12));
  const quantile = (s, q) => { const p = (s.length - 1) * q, i = Math.floor(p); return s[i] + ((s[i + 1] === undefined ? s[i] : s[i + 1]) - s[i]) * (p - i); };
  function round2(v) {
    if (!v) return 0;
    const p = Math.pow(10, Math.floor(Math.log10(Math.abs(v))) - 1);
    return clean(Math.round(v / p) * p);
  }

  // Breaks between steps: round numbers, evenly spaced, or by share of places when a few values dwarf the rest.
  function breaksFor(sorted, n, mid) {
    const lo = sorted[0], hi = sorted[sorted.length - 1], whole = sorted.every(Number.isInteger);
    if (lo === hi && mid == null) return [];
    if (mid == null) {
      const med = quantile(sorted, 0.5);
      if (lo >= 0 && hi > med * 5 && sorted.length > n * 2) {
        const q = [];
        for (let i = 1; i < n; i++) { let b = round2(quantile(sorted, i / n)); if (whole) b = Math.round(b); if (b > lo && b < hi && !q.includes(b)) q.push(b); }
        if (q.length) return q.sort((a, b) => a - b);
      }
      const wide = niceStep((hi - lo) / n), st = whole ? Math.max(1, Math.ceil(wide)) : wide, out = [];
      for (let b = Math.floor(lo / st) * st + st; b < hi && out.length < n - 1; b += st) if (b > lo) out.push(clean(b));
      return out.length ? out : [hi]; // two values next to each other, such as 0 and 1, still get a color each
    }
    // Around a middle value. The outermost steps are open-ended, so one extreme value can't wash out the others.
    const far = sorted.map(v => Math.abs(v - mid)).sort((a, b) => a - b), reach = quantile(far, 0.9) || far[far.length - 1];
    if (!reach) return [];
    const below = Math.max(0, mid - lo), above = Math.max(0, hi - mid), span = Math.min(below, reach) + Math.min(above, reach);
    const count = (d, st) => d <= 0 ? 0 : Math.max(1, Math.ceil(Math.min(d, reach) / st - 1e-9));
    // The smallest round step that keeps both sides within the number of steps asked for.
    let pw = Math.pow(10, Math.floor(Math.log10(span / n)) - 1), st = 0, a = 0, b = 0;
    for (let k = 0; k < 12 && !st; k++, pw *= 10) for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5]) {
      if (whole && !Number.isInteger(clean(m * pw))) continue;
      a = count(below, m * pw); b = count(above, m * pw);
      if (a + b <= n) { st = m * pw; break; }
    }
    const out = [];
    for (let i = a - 1; i >= 1; i--) out.push(clean(mid - i * st));
    if (a && b) out.push(mid);
    for (let i = 1; i < b; i++) out.push(clean(mid + i * st));
    return out;
  }

  function measureScale(values, cfg) {
    const v = values.filter(x => typeof x === 'number' && isFinite(x)).sort((a, b) => a - b);
    const ramp = RAMPS[cfg.palette] || RAMPS['blue-orange'];
    if (!v.length) return { kind: 'none', bins: [], fill: () => cfg.single, bin: () => -1 };
    const lo = v[0], hi = v[v.length - 1];
    const given = cfg.mid !== '' && cfg.mid != null;
    const mid = given ? Number(cfg.mid) : lo < 0 && hi > 0 ? 0 : null;
    const centered = mid != null && ramp.two;
    const rev = cfg.reverse;
    const stops = rev ? ramp.stops.slice().reverse() : ramp.stops;
    // A two-sided ramp with values on one side only uses that side.
    const oneSide = () => {
      if (!ramp.two) return stops;
      return hi <= 0 && lo < 0 ? stops.slice(0, 3) : [mix(stops[2], stops[3], 0.35), stops[3], stops[4]];
    };
    if (cfg.mode === 'smooth') {
      const single = oneSide(), far = centered ? Math.max(Math.abs(lo - mid), Math.abs(hi - mid)) || 1 : 0;
      const fill = x => centered ? at(stops, 0.5 + (x - mid) / far / 2) : at(single, hi === lo ? 1 : (x - lo) / (hi - lo));
      return { kind: 'smooth', lo, hi, mid: centered ? mid : null, fill, bins: [], bin: () => -1 };
    }
    const breaks = breaksFor(v, cfg.steps, centered ? mid : null);
    const n = breaks.length + 1, colors = [];
    if (centered) {
      const neg = breaks.filter(b => b < mid).length + (lo < mid ? 1 : 0), pos = n - neg;
      for (let i = 0; i < neg; i++) colors.push(at(stops, 0.5 * i / neg));
      for (let i = 0; i < pos; i++) colors.push(at(stops, 0.5 + 0.5 * (i + 1) / pos));
    } else { const s = oneSide(); for (let i = 0; i < n; i++) colors.push(at(s, n === 1 ? 0.5 : i / (n - 1))); }
    const bin = x => { let i = 0; while (i < breaks.length && x >= breaks[i]) i++; return i; };
    return { kind: 'steps', lo, hi, mid: centered ? mid : null, bins: colors.map((c, i) => ({ color: c, from: i ? breaks[i - 1] : null, to: i < breaks.length ? breaks[i] : null })), fill: x => colors[bin(x)], bin };
  }

  // order remembers which look each name has, so a filter doesn't change the colors of what is left.
  function categoryScale(names, order) {
    const m = new Map(), at = order || new Map();
    names.forEach(k => { if (!m.has(k)) { if (!at.has(k)) at.set(k, at.size); const i = at.get(k); m.set(k, { name: k, color: CATS[i % CATS.length], symbol: SYMBOLS[i % SYMBOLS.length] }); } });
    return { kind: 'category', cats: Array.from(m.values()), get: k => m.get(k) };
  }

  const LOOKS = CATS.length * SYMBOLS.length;
  return { LOOKS, RAMPS, CATS, SYMBOLS, mix, at, contrast, ink, niceStep, breaksFor, measureScale, categoryScale };
});
