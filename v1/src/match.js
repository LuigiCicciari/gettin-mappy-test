// Matches the values in the data to places, forgiving case, accents and punctuation.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.GMMatch = make();
})(this, function () {
  'use strict';

  const norm = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').trim()
    // 1.1 and -5 are not 11 and 5.
    .replace(/[.'\u2018\u2019]/g, (c, i, s) => c === '.' && /\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '') ? '.' : '')
    .replace(/[,\-_/]+/g, (c, i, s) => c === '-' && i === 0 && /\d/.test(s[1] || '') ? '-' : ' ').replace(/\s+/g, ' ').trim();

  // Codes and names win over aliases when a spelling could mean both.
  function index(set) {
    const m = new Map();
    const add = (k, id) => { const n = norm(k); if (n && !m.has(n)) m.set(n, id); };
    set.places.forEach(p => add(p.name, p.id));
    set.places.forEach(p => { add(p.code, p.id); add(p.id, p.id); });
    set.places.forEach(p => (p.alias || []).forEach(a => add(a, p.id)));
    return m;
  }

  // fixes: the author's own matches from Format, value -> place id. An empty id leaves the value out on purpose.
  function match(set, values, fixes) {
    const ix = index(set), ids = new Set(set.places.map(p => p.id));
    const found = new Map(), missing = [], left = [];
    for (const v of values) {
      const own = fixes && Object.prototype.hasOwnProperty.call(fixes, v) ? fixes[v] : null;
      if (own === '') { left.push(v); continue; }
      const id = own && ids.has(own) ? own : ix.get(norm(v));
      if (id) found.set(v, id); else missing.push(v);
    }
    return { found, missing, left };
  }

  // A country list leaves some places out and names others its own way. Every other spelling keeps working.
  function withList(set, list) {
    if (!list) return set;
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    return Object.assign({}, set, { places: set.places.filter(p => !has(list.out, p.id)).map(p => has(list.names, p.id) ? Object.assign({}, p, { name: list.names[p.id], alias: [p.name].concat(p.alias || []) }) : p) });
  }

  // Land of a place that was left out is drawn with the country the list puts it in.
  function shapesWithList(file, list) {
    if (!list) return file;
    const p = Object.assign({}, file.p);
    Object.keys(list.out).forEach(k => { const to = list.out[k], one = to && file.j && file.j[to + '+' + k]; delete p[k]; if (one) p[to] = one; });
    return Object.assign({}, file, { p });
  }

  // The set that recognizes the most values. On a tie, spelling codes exactly counts (Li is lithium, LI is Liechtenstein),
  // then the earlier set wins. Plain numbers say nothing about the map: 12 could be a month, a state or magnesium.
  // keep: the id found before. It stays while it does as well as any other, so a filter down to Georgia doesn't swap the country for the state.
  function detect(sets, values, fixes, keep) {
    const real = values.filter(v => !/^\s*\d+\s*$/.test(v));
    const held = sets.find(s => s.id === keep);
    if (held && !values.length) return held;
    let best = null, most = 0, exact = 0;
    for (const s of sets) {
      const found = match(s, real, fixes).found, n = new Set(found.values()).size;
      if (!n || n < most) continue;
      const codes = new Set(s.places.map(p => p.code)), names = new Set(s.places.map(p => p.name));
      const e = Array.from(found.keys()).filter(v => codes.has(v) || names.has(v)).length;
      if (n > most || e > exact) { most = n; exact = e; best = s; }
    }
    if (held && most && new Set(match(held, real, fixes).found.values()).size >= most) return held;
    return best;
  }

  // Pasted grid: a line is a row, commas or tabs split it, a blank cell is a gap.
  function parseGrid(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    while (lines.length && !lines[0].trim()) lines.shift();
    const tab = lines.some(l => l.includes('\t'));
    const places = [], seen = new Set(), duplicates = [];
    lines.slice(0, 200).forEach((l, y) => split(l, tab ? '\t' : ',').slice(0, 200).forEach((c, x) => {
      const name = c.trim();
      if (!name) return;
      const k = norm(name) || name;
      if (seen.has(k)) { duplicates.push(name); return; }
      seen.add(k);
      places.push({ id: 'cell:' + k, code: name, name, t: [x, y] });
    }));
    return { id: 'grid', name: 'Your own grid', hexOdd: 1, places, callouts: [], duplicates };
  }

  function split(line, sep) {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch !== '"') cur += ch; else if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else if (ch === '"' && !cur.trim()) { q = true; cur = ''; }
      else if (ch === sep) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  return { norm, index, match, detect, parseGrid, withList, shapesWithList };
});
