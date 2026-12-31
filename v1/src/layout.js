// Where everything goes, in pixels. Nothing here knows about Tableau or the page.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.GMLayout = make();
})(this, function () {
  'use strict';

  const R3 = Math.sqrt(3), f1 = v => Math.round(v * 10) / 10;

  function hexPath(cx, cy, r) {
    let d = '';
    for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 90); d += (i ? 'L' : 'M') + f1(cx + r * Math.cos(a)) + ' ' + f1(cy + r * Math.sin(a)); }
    return d + 'Z';
  }
  function rectPath(cx, cy, w, h, r) {
    const x = cx - w / 2, y = cy - h / 2;
    r = Math.min(r, w / 2, h / 2);
    if (r < 0.5) return 'M' + f1(x) + ' ' + f1(y) + 'h' + f1(w) + 'v' + f1(h) + 'h' + f1(-w) + 'Z';
    const a = 'a' + f1(r) + ' ' + f1(r) + ' 0 0 1 ';
    return 'M' + f1(x + r) + ' ' + f1(y) + 'h' + f1(w - 2 * r) + a + f1(r) + ' ' + f1(r) + 'v' + f1(h - 2 * r) + a + f1(-r) + ' ' + f1(r) + 'h' + f1(2 * r - w) + a + f1(-r) + ' ' + f1(-r) + 'v' + f1(2 * r - h) + a + f1(r) + ' ' + f1(-r) + 'Z';
  }
  function circlePath(cx, cy, r) {
    return 'M' + f1(cx - r) + ' ' + f1(cy) + 'a' + f1(r) + ' ' + f1(r) + ' 0 1 0 ' + f1(2 * r) + ' 0a' + f1(r) + ' ' + f1(r) + ' 0 1 0 ' + f1(-2 * r) + ' 0Z';
  }

  // rw and rh are the room for text around the center.
  function tiles(set, style, o) {
    const xs = set.places.map(p => p.t[0]), ys = set.places.map(p => p.t[1]);
    if (!xs.length) return { items: [], w: 0, h: 0 };
    const x0 = xs.reduce((a, b) => Math.min(a, b)), y0 = ys.reduce((a, b) => Math.min(a, b));
    const cols = xs.reduce((a, b) => Math.max(a, b)) - x0 + 1, rows = ys.reduce((a, b) => Math.max(a, b)) - y0 + 1;
    const g = 1 - o.gap / 100;
    if (style === 'hex') {
      const R = Math.min(o.width / ((cols + (rows > 1 ? 0.5 : 0)) * R3), o.height / ((rows - 1) * 1.5 + 2)), w = R * R3;
      const tw = (cols + (rows > 1 ? 0.5 : 0)) * w, th = ((rows - 1) * 1.5 + 2) * R, ox = (o.width - tw) / 2, oy = (o.height - th) / 2;
      return { cell: w, items: set.places.map(p => {
        const y = p.t[1] - y0, x = p.t[0] - x0, off = (p.t[1] % 2 === 1) === (set.hexOdd !== 0) ? 0.5 : 0;
        const cx = ox + (x + off + 0.5) * w, cy = oy + R + y * 1.5 * R;
        return { id: p.id, cx: f1(cx), cy: f1(cy), d: hexPath(cx, cy, R * g), rw: w * g * 0.94, rh: R * g * 1.25 };
      }) };
    }
    const c = Math.min(o.width / cols, o.height / rows), ox = (o.width - c * cols) / 2, oy = (o.height - c * rows) / 2, s = c * g;
    return { cell: c, items: set.places.map(p => {
      const cx = ox + (p.t[0] - x0 + 0.5) * c, cy = oy + (p.t[1] - y0 + 0.5) * c, it = { id: p.id, cx: f1(cx), cy: f1(cy) };
      if (style === 'circle') { it.d = circlePath(cx, cy, s / 2); it.rw = s * 0.86; it.rh = s * 0.66; }
      else { it.d = rectPath(cx, cy, s, s, s * o.corner / 100); it.rw = s * 0.94; it.rh = s * 0.92; }
      if (style === 'sized') {
        const share = o.sizes ? o.sizes.get(p.id) : 1;
        if (share > 0) it.mark = rectPath(cx, cy, Math.max(4, s * Math.sqrt(share)), Math.max(4, s * Math.sqrt(share)), s * Math.sqrt(share) * o.corner / 100);
        it.top = f1(cy - s / 2); it.left = f1(cx - s / 2); it.side = s;
      }
      return it;
    }) };
  }

  // Real shapes. Places with no room for a label are listed at the right, each with a line to it.
  function shapes(set, file, o) {
    const want = o.callouts ? (set.callouts || []).filter(id => file.p[id]) : [];
    const side = want.length && o.width > 420 ? o.calloutWidth : 0;
    const k = Math.min((o.width - side) / file.w, o.height / file.h);
    const ox = (o.width - side - file.w * k) / 2, oy = (o.height - file.h * k) / 2;
    const items = [];
    set.places.forEach(p => {
      const s = file.p[p.id];
      if (!s) return;
      const r = s.r * k;
      items.push({ id: p.id, d: s.d, k, ox, oy, cx: f1(ox + s.c[0] * k), cy: f1(oy + s.c[1] * k), rw: r * 1.8, rh: r * 1.4 });
    });
    const small = side ? want.map(id => items.find(i => i.id === id)).filter(i => i.rw < o.minWidth || i.rh < o.minHeight) : [];
    if (small.length) {
      const step = Math.min(o.lineHeight, o.height / small.length), x = Math.min(o.width - side + 14, ox + file.w * k + 14);
      const total = step * small.length, first = small[0].cy - step, y0 = Math.max(0, Math.min(first, o.height - total));
      small.forEach((it, i) => { it.callout = { x: f1(x), y: f1(y0 + (i + 0.5) * step), h: step, w: o.width - x }; });
    }
    return { items, missing: set.places.filter(p => !file.p[p.id]).map(p => p.id) };
  }

  // Shares out whole seats so they add up exactly, giving leftovers to the largest remainders.
  function seatsFor(values, total) {
    const v = values.map(x => Math.max(0, x || 0)), sum = v.reduce((a, b) => a + b, 0);
    if (!sum) return v.map(() => 0);
    const raw = v.map(x => x / sum * total), out = raw.map(Math.floor);
    let left = total - out.reduce((a, b) => a + b, 0);
    raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(p => { if (left > 0) { out[p[1]]++; left--; } });
    return out;
  }

  function parliament(seats, o) {
    const total = seats.reduce((a, b) => a + b, 0);
    if (!total) return { seats: [], groups: [], total: 0 };
    const inner = 0.42;
    const radii = n => n === 1 ? [0.8] : Array.from({ length: n }, (_, i) => inner + (1 - inner) * i / (n - 1));
    let n = Math.min(o.rows || 0, total);
    if (!n) {
      let best = Infinity;
      for (let i = 1; i <= 30 && i <= total; i++) {
        const along = Math.PI * radii(i).reduce((a, b) => a + b, 0) / total, across = i > 1 ? (1 - inner) / (i - 1) : 0.5;
        const d = Math.abs(Math.log(along / across));
        if (d < best) { best = d; n = i; }
      }
    }
    const rad = radii(n), per = seatsFor(rad, total);
    let gap = n > 1 ? (1 - inner) / (n - 1) : 0.4;
    const places = [];
    rad.forEach((r, i) => {
      const c = per[i];
      if (c > 1) gap = Math.min(gap, Math.PI * r / (c - 1));
      for (let j = 0; j < c; j++) places.push({ a: c === 1 ? Math.PI / 2 : Math.PI * (1 - j / (c - 1)), r });
    });
    places.sort((p, q) => q.a - p.a || p.r - q.r);
    const seat = gap * 0.42, side = o.side || 0, top = o.top || 0;
    const K = Math.max(1, Math.min((o.width / 2 - side) / (1 + seat), (o.height - top - (o.bottom || 0)) / (1 + 2 * seat)));
    const cx = o.width / 2, cy = top + (o.height - top - (o.bottom || 0) - K * (1 + 2 * seat)) / 2 + K * (1 + seat);
    const out = [], groups = [];
    let at = 0;
    seats.forEach((count, g) => {
      const mine = places.slice(at, at + count);
      at += count;
      mine.forEach(p => out.push({ g, x: f1(cx + K * p.r * Math.cos(p.a)), y: f1(cy - K * p.r * Math.sin(p.a)) }));
      if (!mine.length) { groups.push(null); return; }
      const a = mine.reduce((s, p) => s + p.a, 0) / count, lr = K * (1 + seat) + 10;
      groups.push({ a, x: f1(cx + lr * Math.cos(a)), y: f1(cy - lr * Math.sin(a)), mx: f1(cx + K * 0.75 * Math.cos(a)), my: f1(cy - K * 0.75 * Math.sin(a)) });
    });
    return { seats: out, groups, total, r: f1(seat * K), cx: f1(cx), cy: f1(cy), rows: n, inner: inner * K };
  }

  // The nearest place in an arrow key's direction, favoring ones straight ahead.
  function next(items, id, key) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key], t = items.find(i => i.id === id);
    if (!t || !d) return id;
    let best = id, score = Infinity;
    for (const a of items) {
      const along = (a.cx - t.cx) * d[0] + (a.cy - t.cy) * d[1], off = Math.abs((a.cx - t.cx) * d[1]) + Math.abs((a.cy - t.cy) * d[0]);
      if (a === t || along <= 0.5) continue;
      const s = along + off * 2.5;
      if (s < score) { score = s; best = a.id; }
    }
    return best;
  }

  return { tiles, shapes, seatsFor, parliament, next, hexPath, rectPath, circlePath };
});
