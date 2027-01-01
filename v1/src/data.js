/* global GMNumbers */
// Reads the Marks card and the worksheet's data, one entry per value on Location.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./numbers.js')); else root.GMData = make(root.GMNumbers);
})(this, function (N) {
  'use strict';

  const TILES = ['location', 'color', 'size', 'label'], PAGE_ROWS = 10000;
  const isNull = dv => !dv || dv.value === null || dv.value === undefined || dv.value === '%null%';
  const text = dv => isNull(dv) ? 'Null' : String(dv.formattedValue != null ? dv.formattedValue : dv.value);
  function num(dv) {
    if (isNull(dv)) return null;
    const v = dv.nativeValue != null ? dv.nativeValue : dv.value;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    return typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : null;
  }

  async function shelves(ws) {
    const out = { location: [], color: [], size: [], label: [], tooltip: [] };
    const spec = await ws.getVisualSpecificationAsync(), i = spec.activeMarksSpecificationIndex;
    const ms = spec.marksSpecifications && spec.marksSpecifications[i >= 0 ? i : 0];
    ((ms && ms.encodings) || []).forEach(e => { if (e.field && Object.prototype.hasOwnProperty.call(out, e.id)) out[e.id].push({ name: String(e.field.name), id: e.field.fieldId != null ? e.field.fieldId : e.field.id, role: e.field.role, agg: e.field.aggregation }); });
    return out;
  }

  async function openReader(ws) {
    const base = { ignoreSelection: true, includeDataValuesOption: 'all-values' };
    try { return await ws.getSummaryDataReaderAsync(PAGE_ROWS, Object.assign({ applyWorksheetFormatting: true }, base)); } catch (e) { /* older Tableau */ }
    return ws.getSummaryDataReaderAsync(PAGE_ROWS, base);
  }

  async function table(ws) {
    const reader = await openReader(ws), rows = [], ids = [];
    let columns = [];
    try {
      for (let p = 0; p < reader.pageCount; p++) {
        const page = await reader.getPageAsync(p);
        columns = page.columns;
        page.data.forEach((r, i) => {
          const m = page.marksInfo && page.marksInfo[i];
          ids.push(m && m.tupleId != null ? m.tupleId : rows.length + 1);
          rows.push(r);
        });
      }
    } finally { try { await reader.releaseAsync(); } catch (e) { /* already released */ } }
    return { columns, rows, ids };
  }

  // A field's column: by id when this Tableau's ids can be compared, otherwise by a name only one column has.
  function column(columns, f, idsWork) {
    let c = f.id != null ? columns.find(x => x.fieldId != null && String(x.fieldId) === String(f.id)) : null;
    if (!c && !(f.id != null && idsWork)) { const same = columns.filter(x => String(x.fieldName) === f.name); c = same.length === 1 ? same[0] : null; }
    return c ? { index: c.index != null ? c.index : columns.indexOf(c), type: c.dataType } : null;
  }

  function wraps(n) {
    let deep = 0;
    for (let i = 0; i < n.length; i++) { if (n[i] === '(') deep++; else if (n[i] === ')' && --deep === 0) return i === n.length - 1; }
    return false;
  }
  const cleanName = n => { const m = wraps(n) && /^[A-Z_]+\((.*)\)$/.exec(n); return (m ? m[1] : n).replace(/^\[|\]$/g, ''); };
  // How several rows for one place combine. Only sums, counts, minimums and maximums can be; anything else must agree.
  // Tableau says how a field is aggregated. Without that, only a name that is one whole SUM(...) counts, not SUM(a)/SUM(b).
  function combiner(name, agg) {
    const m = /^([A-Z_]+)\(/i.exec(name), a = typeof agg === 'string' && agg ? agg.toUpperCase() : m && wraps(name) ? m[1].toUpperCase() : '';
    if (a === 'SUM' || a === 'COUNT' || a === 'CNT') return (x, y) => x + y;
    if (a === 'MIN') return Math.min;
    if (a === 'MAX') return Math.max;
    return null;
  }

  function combine(field, cells) {
    const live = cells.filter(c => !isNull(c));
    if (!live.length) return null;
    if (!field.measure) { const t = new Set(live.map(text)); return t.size === 1 ? { f: text(live[0]) } : { mixed: true }; }
    const v = live.map(num).filter(x => x != null);
    if (!v.length) return null;
    if (cells.length === 1) return { v: v[0], f: text(live[0]) };
    // Two rows that happen to agree still can't stand for the whole place: 1 customer and 1 customer may be 2.
    if (!field.join) return { mixed: true };
    const t = v.reduce((a, b) => field.join(a, b));
    return { v: t, f: null };
  }

  async function load(ws, opt) {
    const [sh, t] = await Promise.all([shelves(ws), table(ws)]);
    const all = TILES.concat('tooltip').flatMap(k => sh[k]);
    const idsWork = all.some(f => f.id != null && t.columns.some(c => c.fieldId != null && String(c.fieldId) === String(f.id)));
    const field = f => {
      const c = f && column(t.columns, f, idsWork);
      if (!c) return null;
      return { name: f.name, clean: cleanName(f.name), index: c.index, measure: (c.type === 'int' || c.type === 'float') && f.role !== 'dimension', join: combiner(f.name, f.agg) };
    };
    const F = { location: field(sh.location[0]), color: field(sh.color[0]), size: field(sh.size[0]), labels: sh.label.map(field).filter(Boolean) };
    const change = sh.label.concat(sh.tooltip).map(field).filter(f => f && f.measure);
    F.change = change.find(f => f.name === (opt && opt.change)) || null;
    F.labels = F.labels.filter(f => !F.change || f.name !== F.change.name);
    if (F.size && !F.size.measure) F.size = null;

    const groups = new Map();
    let blank = 0;
    if (F.location) t.rows.forEach((r, i) => {
      const dv = r[F.location.index];
      if (isNull(dv)) { blank++; return; }
      const k = text(dv);
      if (!groups.has(k)) groups.set(k, { name: k, ids: [], rows: [] });
      const g = groups.get(k);
      g.ids.push(t.ids[i]); g.rows.push(r);
    });
    const mixed = new Set();
    const used = [F.color, F.size, F.change].concat(F.labels).filter(Boolean);
    used.forEach(f => {
      f.spec = f.measure ? N.inferSpec(t.rows.slice(0, 2000).map(r => ({ v: num(r[f.index]), f: isNull(r[f.index]) ? null : text(r[f.index]) })).filter(s => s.v != null && s.f != null)) : null;
    });
    // Reads one field for one or more groups, so two spellings of a place can be joined later.
    const read = (f, rows) => {
      if (!f) return null;
      const c = combine(f, rows.map(r => r[f.index]));
      if (c && c.mixed) { mixed.add(f.clean); return null; }
      if (c && c.f == null) c.f = N.formatNumber(c.v, f.spec);
      return c;
    };
    const entry = list => {
      const rows = list.flatMap(g => g.rows);
      return { names: list.map(g => g.name), ids: list.flatMap(g => g.ids), color: read(F.color, rows), size: read(F.size, rows), labels: F.labels.map(f => read(f, rows)), change: read(F.change, rows) };
    };
    return {
      fields: F, groups, entry, mixed, blank, rowCount: t.rows.length,
      has: { location: sh.location.length > 0, color: sh.color.length > 0, size: sh.size.length > 0, label: sh.label.length > 0 },
      colorKind: F.color ? F.color.measure ? 'measure' : 'dimension' : 'none',
      changeFields: change.map(f => ({ name: f.name, label: f.clean }))
    };
  }

  return { load, cleanName, num, text };
});
