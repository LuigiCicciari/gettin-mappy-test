/* global tableau, GMConfig, GMNumbers, GMMatch, GMColor, GMLayout, GMData */
// Draws the map and keeps it in step with the worksheet, the settings, the size of the sheet and the viewer.
(function () {
  'use strict';

  const VERSION = '1.0.0', KEY = 'gm-config', AUTO = 'gm-auto';
  const SETS = ['us-states', 'canada', 'us-canada', 'world', 'periodic'];
  const STYLE_NAMES = { square: 'Squares', hex: 'Hexes', circle: 'Circles', sized: 'Sized squares', shape: 'Real shapes' };
  const NS = 'http://www.w3.org/2000/svg';
  const root = document.getElementById('gm');
  const files = new Map();
  // loaded is the newest data. data is what the picture on screen was made from, so a redraw never mixes the two.
  let cfg = GMConfig.merge(null), loaded = null, loadedChange = null, data = null, view = null, params = [], picked = null, selected = new Set(), focusId = null;
  let gen = 0, hoverT = 0, hovering = null, drawn = '', problem = '', dialogOpen = false, own = 0;
  const heard = new Set();

  const authoring = () => tableau.extensions.environment.mode === 'authoring';
  const sheet = () => tableau.extensions.worksheetContent.worksheet;
  const later = p => Promise.resolve(p).catch(() => { /* Tableau's tooltips and selection are best effort */ });

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v != null && v !== false) n.setAttribute(k, v === true ? '' : v); });
    n.append(...kids.filter(k => k != null));
    return n;
  }
  function svg(tag, attrs, ...kids) {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v != null) n.setAttribute(k, v); });
    n.append(...kids);
    return n;
  }

  // Files sit beside this page. A failed load is not remembered, so the next draw tries again.
  function file(name) {
    if (!files.has(name)) files.set(name, fetch('data/' + name + '.json?v=3').then(r => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.json(); }).catch(e => { files.delete(name); throw e; }));
    return files.get(name);
  }

  // ---------- what to show ----------

  function styleFromParam() {
    if (!cfg.styleParam) return null;
    const p = params.find(x => x.name === cfg.styleParam), v = p && GMMatch.norm(p.currentValue && (p.currentValue.formattedValue != null ? p.currentValue.formattedValue : p.currentValue.value));
    if (!v) return null;
    const words = { square: ['square', 'squares', 'tile', 'tiles', 'tile map'], hex: ['hex', 'hexes', 'hexagon', 'hexagons', 'hex map'], circle: ['circle', 'circles'], sized: ['sized', 'sized squares', 'sized tiles'], shape: ['shape', 'shapes', 'real shapes', 'real', 'map'] };
    return Object.keys(words).find(k => words[k].includes(v)) || null;
  }

  // The map Automatic found is remembered, and saved in the workbook while editing, so a viewer's filter can't swap it.
  // Each answer is saved once per session at most, so that Undo isn't undone.
  let found = null;
  const savedOnce = new Set();
  const held = () => found || tableau.extensions.settings.get(AUTO) || null;
  function hold(id) {
    found = id;
    if (!authoring() || savedOnce.has(id) || tableau.extensions.settings.get(AUTO) === id) return;
    savedOnce.add(id);
    try { tableau.extensions.settings.set(AUTO, id); later(tableau.extensions.settings.saveAsync()); } catch (e) { /* kept for this session only */ }
  }

  // Category looks last for the session, per field.
  const looks = new Map();
  function categories(field, names) {
    if (!looks.has(field)) looks.set(field, new Map());
    return GMColor.categoryScale(names, looks.get(field));
  }
  const parties = () => categories('seats ' + data.fields.location.name, view.plan.ids);

  async function resolve() {
    const data = loaded;
    data.mixed.clear();
    const names = data.has.location ? Array.from(data.groups.keys()) : [];
    let set = null, map = cfg.map;
    if (map === 'auto') {
      set = GMMatch.detect(await Promise.all(SETS.map(file)), names, cfg.names, held());
      map = set ? set.id : 'none';
      if (set && names.length) hold(map);
    } else if (map === 'grid') set = GMMatch.parseGrid(cfg.grid.text);
    else if (map !== 'parliament') set = await file(map);
    const list = map === 'world' && cfg.list !== 'all' ? (await file('lists'))[cfg.list] : null;
    if (list) set = GMMatch.withList(set, list);
    const v = { map, set, names, data, places: new Map(), missing: [], style: null, where: new Map() };
    if (map === 'parliament') {
      v.style = 'parliament';
      names.forEach(n => { v.where.set(n, n); v.places.set(n, data.entry([data.groups.get(n)])); });
    } else if (set) {
      const m = GMMatch.match(set, names, cfg.names), by = new Map();
      m.found.forEach((id, n) => { if (!by.has(id)) by.set(id, []); by.get(id).push(data.groups.get(n)); });
      by.forEach((list, id) => v.places.set(id, data.entry(list)));
      v.missing = m.missing;
      v.where = m.found;
      const allowed = GMConfig.STYLES.filter(s => s !== 'shape' || !['grid', 'periodic'].includes(map));
      const want = cfg.viewerSwitch && picked || styleFromParam() || cfg.style;
      v.styles = allowed;
      v.style = allowed.includes(want) ? want : 'square';
      // Without the shapes the map falls back to squares, so viewers keep a map and the style buttons.
      if (v.style === 'shape') try { v.file = GMMatch.shapesWithList(await file(map + '.shapes'), list); } catch (e) { v.style = 'square'; v.lost = true; }
    }
    // One color scale for the whole map.
    const es = Array.from(v.places.values());
    v.scale = !data.fields.color ? null : data.fields.color.measure
      ? GMColor.measureScale(es.map(e => e.color && e.color.v), Object.assign({}, cfg.color))
      : categories(data.fields.color.name, es.map(e => e.color && e.color.f).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    const top = es.reduce((m, e) => Math.max(m, e.size && e.size.v > 0 ? e.size.v : 0), 0);
    v.sizes = data.fields.size ? new Map(Array.from(v.places).map(([id, e]) => [id, e.size && e.size.v > 0 ? e.size.v / top : 0])) : null;
    v.below = data.fields.size ? Array.from(v.places.values()).filter(e => e.size && e.size.v < 0).map(e => e.names[0]) : [];
    v.topSize = top;
    return v;
  }

  function fillOf(e) {
    if (!e) return null;
    if (!view.scale) return cfg.color.single;
    if (view.scale.kind === 'category') { const c = e.color && view.scale.get(e.color.f); return c ? c.color : null; }
    return e.color && e.color.v != null ? view.scale.fill(e.color.v) : null;
  }
  const symbolOf = e => { const c = e && e.color && view.scale && view.scale.kind === 'category' && view.scale.get(e.color.f); return c ? c.symbol : ''; };

  function changeText(e, short) {
    const c = e && e.change;
    if (!c || c.v == null) return '';
    const spec = data.fields.change.spec, a = Math.abs(c.v), t = short ? GMNumbers.short(a, spec) : GMNumbers.formatNumber(a, spec);
    return (c.v > 0 ? '\u25B2 ' : c.v < 0 ? '\u25BC ' : '\u2013 ') + t;
  }

  // A whole number is the last resort, and never a 0 that hides a change.
  function changeWhole(e, t) {
    const s = Object.assign({}, data.fields.change.spec, { dec: 0 }), v = GMNumbers.formatNumber(Math.abs(e.change.v), s);
    return /[1-9]/.test(v) && data.fields.change.spec ? [t.slice(0, 2) + v] : [];
  }

  const marked = (l, mark) => ({ bold: true, name: l.name, t: l.t.length ? l.t.map(s => s + ' ' + mark) : [mark], last: (l.last || []).concat(l.t.length ? [mark] : []) });

  // Text for a tile, from longest to shortest, so each line can use the longest version that fits.
  function linesFor(e, place) {
    const out = [], L = cfg.label, tick = selected.has(place.id) ? '\u2713 ' : '', sym = symbolOf(e);
    const lead = tick + (sym ? sym + ' ' : '');
    // The last resort is the symbol by itself, so a small place never relies on color alone.
    if (L.name !== 'none') out.push({ bold: true, name: L.name === 'name', t: (L.name === 'name' ? [lead + place.name] : []).concat(lead + place.code), last: sym ? [tick + sym, sym] : tick ? ['\u2713'] : [] });
    else if (lead) out.push({ bold: true, t: [lead.trim()], last: sym ? [tick + sym, sym] : [] });
    if (!e) return out;
    const F = data.fields, both = (c, f) => c ? c.v == null ? [c.f] : [c.f, GMNumbers.short(c.v, f.spec)] : null;
    if (L.value) {
      const vals = F.labels.length ? F.labels.map((f, i) => both(e.labels[i], f)) : F.color && F.color.measure ? [both(e.color, F.color)] : [];
      vals.forEach(t => { if (t) out.push({ t, value: true }); });
    }
    // A loss whose number isn't written gets a mark, so it never shows by color alone. Next to change arrows it is a minus, not an arrow.
    if (L.arrows && F.color && F.color.measure && e.color && e.color.v < 0) {
      out.mark = F.change ? '\u2212' : '\u25BC';
      // A format without a sign, or a loss that rounds to 0%, doesn't show the loss either.
      if (!L.value || F.labels.length || !/[-\u2212(\u25BC\u25BD\u2193]/.test(e.color.f) || !/[-\u2212(]/.test(GMNumbers.short(e.color.v, F.color.spec))) { if (out[0] && out[0].bold) out[0] = marked(out[0], out.mark); else out.unshift(marked({ bold: true, t: [] }, out.mark)); }
    }
    if (F.change && e.change && e.change.v != null) out.push({ t: [changeText(e), changeText(e, true)].concat(changeWhole(e, changeText(e))), change: true });
    return out;
  }

  // Read out by screen readers. Only values, never field names, which viewers should not see.
  function spoken(id, name, e) {
    const parts = [name];
    if (!e) parts.push('no data');
    else {
      [e.color, e.size].concat(e.labels).forEach(c => { if (c && !parts.includes(c.f)) parts.push(c.f); });
      if (data.fields.color && !e.color) parts.push('value not available');
      parts.push(...spokenChange(e));
    }
    return parts.join(', ').trim();
  }
  const spokenChange = e => !e.change || e.change.v == null ? [] : [e.change.v ? (e.change.v > 0 ? 'up ' : 'down ') + GMNumbers.formatNumber(Math.abs(e.change.v), data.fields.change.spec) : 'no change'];

  // ---------- drawing ----------

  const pen = document.createElement('canvas').getContext('2d'), MIN = 8, LEAD = 1.12;
  let widths = new Map(), font = '';
  function wide(t, px, bold) {
    const f = getComputedStyle(root).fontFamily || 'Arial', k = (bold ? 'b' : 'n') + t;
    if (f !== font || widths.size > 20000) { font = f; widths = new Map(); }
    if (!widths.has(k)) { pen.font = (bold ? '600 ' : '') + '100px ' + f; widths.set(k, pen.measureText(t).width / 100); }
    return widths.get(k) * px;
  }
  const sizeOf = (l, size) => l.bold ? size : size * 0.9;

  const withLast = lines => lines.map(l => l.last && l.last.length ? Object.assign({}, l, { t: l.t.concat(l.last), last: null }) : l);

  // One text size and one number style for all tiles, when there is a combination that fits every one of them.
  function together(list, px) {
    const most = list.reduce((m, x) => Math.max(m, x.lines.length), 0);
    if (!most) return null;
    for (let size = px; size >= MIN; size -= 0.5) {
      if (most * size * LEAD > list[0].it.rh) continue;
      const levels = [];
      for (let j = 0; j < most; j++) {
        const top = list.reduce((m, x) => Math.max(m, x.lines[j] ? x.lines[j].t.length : 0), 0);
        let v = 0;
        while (v < top && !list.every(x => !x.lines[j] || wide(x.lines[j].t[Math.min(v, x.lines[j].t.length - 1)], sizeOf(x.lines[j], size), x.lines[j].bold) <= x.it.rw)) v++;
        if (v === top) break;
        levels.push(v);
      }
      if (levels.length === most) return { size, levels };
    }
    return null;
  }

  // Names come first: a symbol by itself is used only when no text size fits the name.
  // Full names are used on every tile when a size fits them all. Otherwise each tile picks its name or its code.
  const plans = (list, px) => list[0].lines[0] && list[0].lines[0].name ? together(list.map(x => ({ it: x.it, lines: x.lines.map(l => l.name ? { bold: true, t: l.t.slice(0, 1) } : l) })), px) : together(list, px) || together(list.map(x => ({ it: x.it, lines: withLast(x.lines) })), px);

  function write(g, show, it, size, color) {
    const y0 = it.cy - (show.length - 1) * size * LEAD / 2;
    show.forEach((c, i) => g.append(svg('text', { x: it.cx, y: (y0 + i * size * LEAD).toFixed(1), fill: color, 'font-size': sizeOf(c.l, size).toFixed(1), 'font-weight': c.l.bold ? 600 : null }, c.s)));
    return show.length;
  }

  // With too little room the change goes before the values, since the author asked for it by name.
  const rank = l => l.bold ? 0 : l.change ? 1 : 2;

  // Puts as many lines as fit, biggest text first. Values that don't fit are left out rather than cut off.
  function putText(g, lines, it, px, color, plan) {
    if (plan) return write(g, lines.map((l, j) => { const t = l.last ? l.t.concat(l.last) : l.t; return { l, s: t[Math.min(plan.levels[j], t.length - 1)] }; }), it, plan.size, color);
    for (let size = px; size >= MIN; size -= 0.5) {
      const chosen = lines.map(l => ({ l, s: l.t.find(s => wide(s, sizeOf(l, size), l.bold) <= it.rw * (lines.quiet ? 1.1 : 1)) }));
      const room = Math.floor(it.rh / (size * LEAD)), all = chosen.every(c => c.s != null) && room >= lines.length;
      if (!all && size - 0.5 >= MIN) continue;
      if (!chosen.length) return 0;
      if (lines.mark && !lines.quiet && (chosen.slice(0, Math.max(1, room)).every(c => !c.l.value || c.s == null))) {
        const short = [marked(lines[0].bold ? lines[0] : { t: [] }, lines.mark)].concat(lines.filter(l => l.change));
        short.quiet = short.mark = lines.mark;
        if (cfg.label.value && !data.fields.labels.length) return putText(g, short, it, px, color);
      }
      if (chosen[0].s == null) return lines[0].last && lines[0].last.length ? putText(g, withLast(lines.slice(0, 1)), it, px, color) : 0;
      return write(g, chosen.filter(c => c.s != null).sort((a, b) => rank(a.l) - rank(b.l)).slice(0, Math.max(1, room)), it, size, color);
    }
    return 0;
  }

  // How much of its color a place keeps while others are picked. Its text is chosen again to stay readable.
  const FADE = 0.45;
  const FONT = { small: 0.82, normal: 1, large: 1.22 };

  // Windows high contrast replaces the page color, so the map's text has to follow it.
  const forced = matchMedia('(forced-colors: active)');
  function canvasColor() {
    const p = el('i', { style: 'background:Canvas' });
    root.append(p);
    const c = (getComputedStyle(p).backgroundColor.match(/\d+/g) || [255, 255, 255]).slice(0, 3).map(v => Number(v).toString(16).padStart(2, '0')).join('');
    p.remove();
    return '#' + c.toUpperCase();
  }

  // A shade of the fill dark (or light) enough to show where a pale tile ends.
  function edge(fill, page, ink) {
    if (GMColor.contrast(fill, page) >= 3) return null;
    for (let t = 0.1; t < 1; t += 0.1) { const c = GMColor.mix(fill, ink, t); if (GMColor.contrast(c, page) >= 3) return c; }
    return ink;
  }

  function draw(tight) {
    if (!view) return;
    view.tight = tight === true;
    const at = document.activeElement, inside = at && root.contains(at), styleAt = inside && at.dataset.style, noteAt = inside && !!at.closest('.gm-note'), hadFocus = inside && !!at.closest('.pl, .gm-empty');
    const bg = cfg.look.background || '';
    const page = forced.matches ? canvasColor() : bg || '#FFFFFF', pageInk = GMColor.ink(page);
    root.style.background = bg;
    root.style.setProperty('--ink', pageInk);
    root.style.setProperty('--line', GMColor.contrast(page, '#6B7682') >= 3 ? '#6B7682' : pageInk);
    root.style.setProperty('--none', GMColor.contrast(page, '#6B7682') >= 3 ? '#6B7682' : pageInk);
    root.style.setProperty('--focus', GMColor.contrast(page, '#1F5F99') >= 3 ? '#1F5F99' : pageInk);
    const body = el('div', { class: 'gm-body ' + cfg.legend.pos }), stage = el('div', { class: 'gm-stage' });
    const kids = [];
    if (cfg.viewerSwitch && view.styles) kids.push(switcher());
    const none = emptyText();
    if (none) body.append(el('p', { class: 'gm-empty', tabindex: -1 }, none));
    else {
      body.append(stage);
      if (cfg.legend.show || view.map === 'parliament' && !seatNames(root.clientWidth)) { const l = legend(); if (l) body.append(l); }
    }
    kids.push(body);
    const n = authorNote();
    if (n) kids.push(n);
    const live = root.querySelector('.gm-live') || el('div', { class: 'gm-sr gm-live', role: 'status' });
    kids.push(live);
    root.replaceChildren(...kids);
    if (styleAt) { const b = root.querySelector('.gm-switch [data-style="' + styleAt + '"]'); if (b) b.focus({ preventScroll: true }); }
    if (noteAt) { const b = root.querySelector('.gm-note button'); if (b) b.focus({ preventScroll: true }); }
    if (none && live.textContent !== none) live.textContent = none;
    else if (!none && live.textContent && !selected.size && !/picked$/.test(live.textContent)) live.textContent = '';
    if (none) { drawn = ''; if (hadFocus) root.querySelector('.gm-empty').focus({ preventScroll: true }); return; }
    const w = Math.max(40, stage.clientWidth), h = Math.max(40, stage.clientHeight);
    drawn = root.clientWidth + 'x' + root.clientHeight;
    const s = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'group', tabindex: -1, 'aria-label': (view.map === 'parliament' ? 'Parliament chart' : 'Map') + '. Use the arrow keys to move and Enter to pick.' });
    view.items = view.map === 'parliament' ? drawSeats(s, w, h, page) : drawPlaces(s, w, h, page, pageInk);
    if (!view.items) { view.items = []; return draw(true); }
    stage.append(s);
    if (!view.items.some(i => i.id === focusId)) focusId = view.items.length ? (view.items.find(i => i.has) || view.items[0]).id : null;
    view.items.forEach(i => i.node.setAttribute('tabindex', i.id === focusId ? 0 : -1));
    wire(s);
    if (hadFocus) { const i = view.items.find(x => x.id === focusId); if (i) { i.node.focus({ preventScroll: true }); ring(i); } }
  }

  function node(id, name, e) {
    const has = !!e, on = selected.has(id);
    return svg('g', { class: 'pl ' + (has ? 'has' : 'none') + (selected.size && !on ? ' dim' : ''), role: 'button', 'data-id': id, 'aria-label': spoken(id, name, e), 'aria-pressed': has ? String(on) : null, 'aria-disabled': has ? null : 'true' });
  }

  function drawPlaces(s, w, h, page, pageInk) {
    const L = cfg.look, k = FONT[cfg.label.size], style = view.style, base = 12 * k;
    const anyLabel = cfg.label.name !== 'none' || cfg.label.value || !!data.fields.change;
    const lay = style === 'shape'
      ? GMLayout.shapes(view.set, view.file, { width: w, height: h, callouts: cfg.label.callouts && anyLabel, calloutWidth: 30 + wide('WW $000K', base) + 14, minWidth: base * 2, minHeight: base * 1.1, lineHeight: base * 1.45 })
      : GMLayout.tiles(view.set, style, { width: w, height: h, gap: L.gap, corner: L.corner, sizes: view.sizes });
    const byId = new Map(view.set.places.map(p => [p.id, p])), items = [];
    const under = svg('g'), over = svg('g'), lines = svg('g', { 'aria-hidden': 'true' });
    const shown = lay.items.filter(it => L.empty || view.places.has(it.id));
    const textFor = new Map(shown.map(it => [it.id, linesFor(view.places.get(it.id), byId.get(it.id))]));
    const tilePx = it => Math.max(MIN, Math.min(it.rh * 0.36, 20) * k);
    const plan = style === 'shape' || style === 'sized' || !shown.length ? null : plans(shown.map(it => ({ it, lines: textFor.get(it.id) })), tilePx(shown[0]));
    const loosePx = it => !plan && cfg.label.name === 'name' ? Math.min(tilePx(it), 10.5 * k) : tilePx(it);
    shown.forEach(it => {
      const p = byId.get(it.id), e = view.places.get(it.id);
      const g = node(it.id, p.name, e), on = selected.has(it.id), full = fillOf(e), fill = full && selected.size && !on ? GMColor.mix(page, full, FADE) : full;
      const tf = it.k ? 'translate(' + it.ox.toFixed(1) + ' ' + it.oy.toFixed(1) + ') scale(' + it.k.toFixed(4) + ')' : null;
      const shape = extra => svg('path', Object.assign({ d: it.d, transform: tf, 'vector-effect': 'non-scaling-stroke' }, extra));
      const sized = style === 'sized' && it.mark && e;
      if (!e || fill == null) { g.classList.add('none'); g.append(shape({ class: 'fill' })); }
      else if (style === 'sized') {
        g.append(shape({ class: 'fill', fill: GMColor.mix(page, pageInk, 0.05), stroke: GMColor.mix(page, pageInk, 0.18) }));
        if (sized) g.append(svg('path', { d: it.mark, fill, stroke: edge(fill, page, pageInk) }));
      } else g.append(shape({ class: 'fill', fill, stroke: it.k && GMColor.contrast(L.border, page) >= 3 ? L.border : edge(fill, page, pageInk) || (it.k ? L.border : null), 'stroke-width': it.k ? 0.8 : null }));
      if (on) g.append(shape({ fill: 'none', stroke: pageInk, 'stroke-width': 2.5 }));
      // Text
      const text = textFor.get(it.id);
      if (anyLabel || on || text.length) {
        if (style === 'sized') sizedText(g, text, it, base, page, pageInk);
        else if (it.callout) calloutText(lines, over, g, text, it, base, pageInk, e ? fill : null);
        else {
          const lines1 = putText(g, text, it, it.k ? base : loosePx(it), e && fill ? GMColor.ink(fill) : pageInk, plan);
          // A place too small for any text still gets its symbol or mark, with an outline to lift it off the map.
          if (!lines1 && e) {
            const s = (text.mark || symbolOf(e) || '') && ((on ? '\u2713' : '') + (symbolOf(e) || text.mark));
            if (s) over.append(svg('text', { x: it.cx, y: it.cy, fill: pageInk, stroke: page, 'stroke-width': 2.5, 'paint-order': 'stroke', 'font-size': MIN, 'font-weight': 600 }, s));
          }
        }
      }
      items.push({ id: it.id, cx: it.cx, cy: it.cy, node: g, has: !!e, it, tf, name: p.name });
      under.append(g);
    });
    s.append(under, lines, over);
    return items;
  }

  // The longest mix of value and change that fits on one line.
  function oneLine(text, px, room) {
    const v = text.find(x => x.value), c = text.find(x => x.change), vs = v ? v.t : [], cs = c ? c.t : [];
    const all = vs.flatMap(a => cs.map(b => a + ' ' + b)).concat(cs, c ? [] : vs);
    let s = null, size = px;
    for (; size >= MIN && !s; size -= 0.5) s = all.find(q => wide(q, size, false) <= room);
    size += 0.5;
    if (!s && c && v) { size = px; s = vs.find(q => wide(q, px, false) <= room); }
    return { s, size, valued: !!s && !!v && v.t.some(a => s.startsWith(a)) };
  }
  const needsMark = (text, o) => text.mark && cfg.label.value && !data.fields.labels.length && !o.valued;

  // Sized squares keep the code in the corner. The value goes at the bottom when the square leaves room for it.
  function sizedText(g, text, it, base, page, pageInk) {
    const px = Math.max(MIN, Math.min(base, it.side * 0.26)), small = Math.max(MIN, px * 0.9), halo = { fill: pageInk, stroke: page, 'stroke-width': 3, 'paint-order': 'stroke' };
    const o = it.side >= 40 ? oneLine(text, small, it.side - 6) : { s: null, valued: false };
    const head = text[0] && text[0].bold ? needsMark(text, o) ? marked(text[0], text.mark) : text[0] : needsMark(text, o) ? marked({ t: [] }, text.mark) : null;
    if (head) {
      const all = head.t.concat(head.last || []), code = all.find(s => wide(s, px, true) <= it.side - 6) || (head.last || []).slice(-1)[0];
      if (code) g.append(svg('text', Object.assign({ x: it.left + Math.min(4, it.side * 0.1), y: it.top + px * 0.75, 'font-size': px, 'font-weight': 600, style: 'text-anchor:start' }, halo), code));
    }
    if (o.s) g.append(svg('text', Object.assign({ x: it.left + it.side - 4, y: it.top + it.side - small * 0.7, 'font-size': o.size, style: 'text-anchor:end' }, halo), o.s));
  }

  function calloutText(lines, over, g, text, it, base, pageInk, fill) {
    const c = it.callout, px = Math.min(base, c.h * 0.8);
    lines.append(svg('path', { d: 'M' + it.cx + ' ' + it.cy + 'L' + (c.x - 4) + ' ' + c.y, fill: 'none', stroke: pageInk, 'stroke-width': 0.7 }));
    g.append(svg('path', { d: GMLayout.rectPath(c.x + 5, c.y, 10, Math.min(10, c.h - 2), 2), fill: fill || 'none', stroke: pageInk, 'stroke-width': 0.8, 'stroke-dasharray': fill ? null : '2 2' }));
    const room = c.w - 16, head = text[0] && text[0].bold ? text[0] : null;
    let s = head ? head.t.find(q => wide(q, px, true) <= room) || head.t[head.t.length - 1] : '';
    const o = oneLine(text, px * 1.05, room - wide(s + ' ', px, true));
    const fits = o.s && wide(s + ' ' + o.s, px, true) <= room;
    if (needsMark(text, { valued: fits && o.valued })) s = (head ? marked(head, text.mark).t : [text.mark]).find(q => wide(q + (fits ? ' ' + o.s : ''), px, true) <= room) || s + ' ' + text.mark;
    if (fits) s += ' ' + o.s;
    s = s.trim();
    g.append(svg('rect', { class: 'hit', x: c.x, y: c.y - c.h / 2, width: c.w, height: c.h }));
    g.append(svg('text', { x: c.x + 14, y: c.y, fill: pageInk, 'font-size': px.toFixed(1), style: 'text-anchor:start' }, s));
  }

  function seatPlan() {
    const F = data.fields, ids = Array.from(view.places.keys()), src = F.size ? 'size' : F.color && F.color.measure ? 'color' : null;
    const raw = ids.map(id => { const e = view.places.get(id), c = src && e[src]; return c && c.v > 0 ? c.v : 0; });
    const sum = raw.reduce((a, b) => a + b, 0), exact = raw.every(v => Number.isInteger(v)) && sum > 0 && sum <= 1000;
    const actual = src && exact && cfg.seats.mode !== 'scaled';
    return { ids, src, seats: actual ? raw : GMLayout.seatsFor(raw, cfg.seats.count), actual, tooMany: cfg.seats.mode === 'actual' && !actual };
  }

  // Names sit beside the seats when there is room. When there isn't, the legend shows even if it was turned off.
  const seatNames = w => !view.tight && (cfg.label.name !== 'none' || cfg.label.value) && view.places.size <= 10 && w > 360;

  function drawSeats(s, w, h, page) {
    const k = FONT[cfg.label.size], base = 13 * k, plan = view.plan, F = data.fields;
    const label = seatNames(root.clientWidth), named = cfg.label.name !== 'none';
    const cat = view.scale && view.scale.kind === 'category' ? null : parties();
    const names = plan.ids.map((id, i) => ({ id, e: view.places.get(id), n: plan.seats[i] }));
    const side = label ? Math.min(w * 0.24, names.reduce((m, p) => Math.max(m, wide('\u2713 \u25CF ' + p.id, base, true)), 0) + 14) : 6;
    const lay = GMLayout.parliament(plan.seats, { width: w, height: h, rows: cfg.seats.rows, side, top: label ? base * 2.6 : 4, bottom: 4 });
    const items = [], boxes = [], over = svg('g', { 'aria-hidden': 'true' });
    names.forEach((p, i) => {
      const at = lay.groups[i];
      if (!at) return;
      // With a measure on Color its scale is used, except when that measure is what sets the seats.
      const byScale = view.scale && (view.scale.kind === 'category' || plan.src !== 'color');
      const loss = cfg.label.arrows && byScale && view.scale.kind !== 'category' && p.e.color && p.e.color.v < 0 ? F.change ? '\u2212' : '\u25BC' : '';
      const c = byScale ? { color: fillOf(p.e), symbol: symbolOf(p.e) || loss } : cat.get(p.id);
      const g = node(p.id, p.id, p.e);
      g.setAttribute('aria-label', [p.id, p.n + ' of ' + lay.total + ' seats'].concat(p.e.color && plan.src !== 'color' ? [p.e.color.f] : [], spokenChange(p.e)).join(', '));
      const on = selected.has(p.id);
      lay.seats.filter(q => q.g === i).forEach(q => g.append(svg('circle', { cx: q.x, cy: q.y, r: lay.r, fill: c.color ? selected.size && !on ? GMColor.mix(page, c.color, FADE) : c.color : 'none', stroke: on || !c.color ? 'var(--ink)' : edge(c.color, page, GMColor.ink(page)) || 'none', 'stroke-width': on ? 2 : 1 })));
      // Without names beside the seats, each seat carries its party's symbol, since colors repeat after eight.
      if (!label && c.color && c.symbol && lay.r >= 6) lay.seats.filter(q => q.g === i).forEach(q => g.append(svg('text', { x: q.x, y: q.y, fill: GMColor.ink(selected.size && !on ? GMColor.mix(page, c.color, FADE) : c.color), 'font-size': (lay.r * 1.1).toFixed(1) }, c.symbol)));
      if (!label && c.symbol && lay.r < 6) over.append(svg('text', { x: at.mx, y: at.my, fill: 'var(--ink)', stroke: page, 'stroke-width': 3, 'paint-order': 'stroke', 'font-size': 11, 'font-weight': 600 }, c.symbol));
      if (label) {
        const right = Math.cos(at.a) > 0.25, left = Math.cos(at.a) < -0.25, lead = (on ? '\u2713 ' : '') + (c.symbol ? c.symbol + ' ' : '');
        let t = named ? lead + p.id : lead.trim();
        const room = right ? w - at.x : left ? at.x : side * 2;
        while (t.length > lead.length + 2 && wide(t, base, true) > room) t = t.slice(0, -2).trimEnd() + '\u2026';
        const style = 'text-anchor:' + (right ? 'start' : left ? 'end' : 'middle');
        const ly = Math.max(base * 0.7, at.y - base * (right || left ? 0.6 : cfg.label.value ? 1.5 : 0.6));
        const lw = Math.max(wide(t, base, true), cfg.label.value ? wide(p.n + (F.change && p.e.change ? '  ' + changeText(p.e, true) : ''), base * 0.9) : 0), x0 = right ? at.x : left ? at.x - lw : at.x - lw / 2;
        boxes.push({ x0, x1: x0 + lw, y0: ly - base * 0.5, y1: ly + base * (cfg.label.value ? 1.5 : 0.5), g });
        g.append(svg('text', { x: at.x, y: ly, fill: 'var(--ink)', 'font-size': base, 'font-weight': 600, style }, t));
        if (cfg.label.value) g.append(svg('text', { x: at.x, y: ly + base * 1.1, fill: 'var(--ink)', 'font-size': base * 0.9, style }, p.n + (F.change && p.e.change ? '  ' + changeText(p.e, true) : '')));
      }
      s.append(g);
      items.push({ id: p.id, cx: at.mx, cy: at.my, node: g, has: true, name: p.id, seats: true });
      p.color = c;
    });
    s.append(over);
    // Names that would print over each other move up a little. If that isn't enough, symbols on the seats and the legend take over.
    const cross = (a, z) => a.x0 < z.x1 && z.x0 < a.x1 && a.y0 < z.y1 && z.y0 < a.y1, put = [];
    for (const a of boxes.sort((x, y) => y.y0 - x.y0)) {
      let up = 0;
      for (let hit; (hit = put.find(z => cross(a, z)));) { const d = a.y1 - hit.y0 + 1; a.y0 -= d; a.y1 -= d; up += d; }
      if (up > base * 4 || a.y0 < 0 && up) return null;
      if (up) a.g.querySelectorAll('text').forEach(x => x.setAttribute('y', x.getAttribute('y') - up));
      put.push(a);
    }
    if (lay.inner > 50) {
      const big = Math.min(34, lay.inner * 0.36) * k;
      s.append(svg('text', { x: lay.cx, y: lay.cy - big * 0.75, fill: 'var(--ink)', 'font-size': big, 'font-weight': 600 }, String(lay.total)), svg('text', { x: lay.cx, y: lay.cy, fill: 'var(--ink)', 'font-size': base * 0.9 }, 'seats'));
    }
    return items;
  }

  // ---------- around the map ----------

  function key(color, text, symbol, cls) {
    const i = el('i', { class: cls, 'aria-hidden': 'true' }, symbol || '');
    if (color) { i.style.background = color; i.style.color = GMColor.ink(color); }
    return el('span', { class: 'gm-key' }, i, text);
  }

  function legend() {
    const out = [], F = data.fields, sc = view.scale;
    if (cfg.legend.title) out.push(el('b', {}, cfg.legend.title));
    const n = out.length;
    const byScale = view.map !== 'parliament' || sc && (sc.kind === 'category' || view.plan.src !== 'color');
    if (!byScale || view.map === 'parliament' && !sc) {
      const cat = parties();
      view.plan.ids.forEach((id, i) => { if (view.plan.seats[i]) { const c = cat.get(id); out.push(key(c.color, id + ' ' + view.plan.seats[i], c.symbol)); } });
    } else if (sc && sc.kind === 'category') sc.cats.forEach(c => out.push(key(c.color, c.name, c.symbol)));
    else if (sc && sc.kind === 'steps') {
      const d = v => GMNumbers.exact(v, F.color.spec);
      if (sc.bins.length === 1) out.push(key(sc.bins[0].color, 'All ' + GMNumbers.formatNumber(sc.lo, F.color.spec)));
      else sc.bins.forEach(b => out.push(key(b.color, b.from == null ? 'Below ' + d(b.to) : b.to == null ? d(b.from) + ' and up' : d(b.from) + ' to ' + d(b.to))));
    } else if (sc && sc.kind === 'smooth') {
      const f = v => GMNumbers.short(v, F.color.spec), k = key(null, f(sc.hi), '', 'ramp');
      k.firstChild.style.background = 'linear-gradient(90deg,' + Array.from({ length: 9 }, (_, i) => sc.fill(sc.lo + (sc.hi - sc.lo) * i / 8)).join(',') + ')';
      k.prepend(f(sc.lo));
      out.push(k);
    }
    if (view.style === 'sized' && view.sizes && view.topSize) out.push(el('span', { class: 'gm-key' }, 'Largest square: ' + GMNumbers.short(view.topSize, F.size.spec)));
    if (F.change && (view.map !== 'parliament' || cfg.label.value)) out.push(el('span', { class: 'gm-key' }, '\u25B2 up  \u25BC down'));
    if (view.set && (cfg.look.empty && view.set.places.some(p => !view.places.has(p.id)) || Array.from(view.places.values()).some(e => fillOf(e) == null))) out.push(key(null, 'No data', '', 'none'));
    return out.length > n ? el('div', { class: 'gm-legend' }, ...out) : null;
  }

  function switcher() {
    const f = el('div', { class: 'gm-switch', role: 'group', 'aria-label': 'Map style' });
    view.styles.forEach(s => {
      if (s === 'sized' && !view.sizes) return;
      const b = el('button', { type: 'button', 'data-style': s, 'aria-pressed': String(s === view.style) }, STYLE_NAMES[s]);
      // Drawing puts the focus back on this button only if it is still here.
      b.addEventListener('click', () => { picked = s; b.focus(); refresh(); });
      f.append(b);
    });
    return f;
  }

  function emptyText() {
    const a = authoring();
    if (problem) return a ? problem : 'The map could not be shown. Try refreshing.';
    if (!data.has.location) return a ? 'Drag a field with places to Location on the Marks card, for example State/Province.' : 'Nothing to show yet.';
    if (view.map === 'grid' && !view.set.places.length) return a ? 'Your own grid is empty. Open Format and paste a layout.' : 'Nothing to show yet.';
    if (!data.groups.size && !(view.set && cfg.look.empty)) return 'No data to show.';
    if (view.map === 'none') return a ? data.groups.size ? 'None of these names match a built-in map. Open Format to pick a map, paste your own grid or make a parliament chart.' : 'No data to show.' : 'Nothing to show yet.';
    if (view.map === 'parliament') {
      view.plan = seatPlan();
      if (!view.plan.src) return a ? 'Drag a measure to Size to set the number of seats.' : 'Nothing to show yet.';
      if (!view.plan.seats.some(Boolean)) return 'No data to show.';
    }
    return '';
  }

  function authorNote() {
    if (!authoring() || !data.has.location) return null;
    const p = [], list = a => a.slice(0, 6).join(', ') + (a.length > 6 ? ' and ' + (a.length - 6) + ' more' : '');
    if (view.missing.length && view.map !== 'none') p.push('! ' + view.missing.length + (view.missing.length === 1 ? " place didn't match: " : " places didn't match: ") + list(view.missing) + '.');
    if (data.mixed.size) p.push('! Left out: ' + list(Array.from(data.mixed)) + '. Some places have more than one row, and these values can\'t be added up. Take extra fields off the Marks card.');
    if (view.style === 'sized' && !data.has.size) p.push('! Sized squares need a measure on Size.');
    if (view.set && view.set.duplicates && view.set.duplicates.length) p.push('! Your grid repeats: ' + list(view.set.duplicates) + '. Only the first is used.');
    if (view.file) { const gone = view.set.places.filter(q => !view.file.p[q.id] && view.places.has(q.id)); if (gone.length) p.push('! Too small for real shapes: ' + list(gone.map(q => q.name)) + '. The other styles show them.'); }
    if (view.plan && view.plan.tooMany) p.push('! These values aren\'t whole seats, or there are more than 1,000, so they are scaled to ' + cfg.seats.count + '.');
    if (view.lost) p.push('! Real shapes could not be loaded, so this shows squares. Check the connection and refresh.');
    if (view.below.length && (view.style === 'sized' || view.map === 'parliament')) p.push('! Below zero on Size, so no ' + (view.map === 'parliament' ? 'seats' : 'square') + ': ' + list(view.below) + '.');
    if (data.blank) p.push('! Left out: ' + data.blank + (data.blank === 1 ? ' row' : ' rows') + ' with nothing in Location.');
    if (view.scale && view.scale.kind === 'category' && view.scale.cats.length > GMColor.LOOKS) p.push('! Color has more than ' + GMColor.LOOKS + ' values, so some look the same.');
    if (cfg.change && !data.fields.change) p.push('! The change field is no longer on Label or Tooltip.');
    if (!p.length) return null;
    const b = el('button', { type: 'button' }, 'Open Format');
    b.addEventListener('click', openFormat);
    return el('div', { class: 'gm-note' }, el('p', {}, el('b', {}, 'Only you see this while editing.')), ...p.map(t => el('p', {}, t)), b);
  }

  // ---------- picking, pointing, keyboard ----------

  function ring(i) {
    const s = i.node.ownerSVGElement;
    if (!s) return;
    s.querySelectorAll('.ring').forEach(r => r.remove());
    const box = i.node.getBBox(), dash = { class: 'ring', fill: 'none', 'aria-hidden': 'true', 'pointer-events': 'none' };
    const add = a => s.append(svg(i.seats ? 'rect' : 'path', Object.assign({}, dash, i.seats ? { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6, rx: 4 } : { d: i.it.d, transform: i.tf, 'vector-effect': 'non-scaling-stroke' }, a)));
    add({ stroke: cfg.look.background || '#FFFFFF', 'stroke-width': 6 });
    add({ stroke: 'var(--focus)', 'stroke-width': 3 });
  }

  function wire(s) {
    const get = t => { const g = t.closest && t.closest('.pl'); return g ? view.items.find(i => i.node === g) : null; };
    s.addEventListener('click', e => {
      const i = get(e.target);
      if (i) { moveFocus(i, true); pick(i, e.ctrlKey || e.metaKey, { x: e.clientX, y: e.clientY }); }
      else if (selected.size) clear();
    });
    s.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { const i = get(e.target); if (i && i.has) point(i, e.clientX, e.clientY); else unpoint(); } });
    s.addEventListener('pointerleave', unpoint);
    s.addEventListener('focusin', e => { const i = get(e.target); if (i) moveFocus(i, true); if (i && i.node.matches(':focus-visible')) { ring(i); if (i.has && !own) { const c = center(i); point(i, c.x, c.y); } } });
    s.addEventListener('focusout', () => { s.querySelectorAll('.ring').forEach(r => r.remove()); unpoint(); });
    s.addEventListener('keydown', e => {
      const i = get(e.target);
      if (!i) return;
      const go = id => { e.preventDefault(); moveFocus(view.items.find(x => x.id === id)); };
      if (i.seats && e.key.startsWith('Arrow') && !e.altKey) {
        const at = view.items.indexOf(i) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
        go((view.items[at] || i).id);
      } else if (e.key.startsWith('Arrow') && !e.altKey) go(GMLayout.next(view.items, i.id, e.key));
      else if (e.key === 'Home') go(view.items[0].id);
      else if (e.key === 'End') go(view.items[view.items.length - 1].id);
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) pick(i, e.ctrlKey || e.metaKey, center(i)); }
      else if (e.key === 'Escape') { unpoint(); if (selected.size) clear(); }
    });
  }

  const center = i => { const b = i.node.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; };

  function moveFocus(i, quiet) {
    if (!i) return;
    const was = view.items.find(x => x.id === focusId);
    if (was) was.node.setAttribute('tabindex', -1);
    focusId = i.id;
    i.node.setAttribute('tabindex', 0);
    if (!quiet) i.node.focus({ preventScroll: true });
  }

  const idsOf = id => { const e = view.places.get(id); return e ? e.ids : []; };

  function pick(i, add, at) {
    if (!i.has) return;
    if (add) { if (selected.has(i.id)) selected.delete(i.id); else selected.add(i.id); }
    else if (selected.size === 1 && selected.has(i.id)) selected.clear();
    else selected = new Set([i.id]);
    if (!selected.size) return clear();
    send(at);
    draw();
    say();
  }

  // Our own picks come back as selection events, so those are told apart from ones made elsewhere.
  function send(at) {
    clearTimeout(hoverT);
    const ids = Array.from(selected).flatMap(idsOf), mark = ++own;
    heardWhileOwn = 0;
    const tip = cfg.tooltip && at ? { tooltipAnchorPoint: at } : undefined;
    let p;
    try { p = ids.length ? sheet().selectTuplesAsync(ids, tableau.SelectOptions.Simple, tip) : sheet().clearSelectedMarksAsync ? sheet().clearSelectedMarksAsync() : sheet().selectTuplesAsync([], tableau.SelectOptions.Simple); } catch (e) { p = null; }
    later(p).then(() => setTimeout(() => { if (own !== mark) return; own = 0; if (heardWhileOwn > 1) selectionChanged(); }, 400));
  }

  function clear() { selected.clear(); send(); draw(); say(); }

  function say() {
    const live = root.querySelector('.gm-live');
    const names = (view.items || []).filter(i => selected.has(i.id)).map(i => i.name);
    if (live) live.textContent = !names.length ? 'Nothing picked' : names.length > 3 ? names.length + ' places picked' : names.join(', ') + ' picked';
  }

  function point(i, x, y) {
    if (!cfg.tooltip || hovering === i.id) return;
    const ids = idsOf(i.id);
    // Tableau's tooltip describes one mark, so a place made of several rows shows none.
    if (ids.length !== 1) return unpoint();
    clearTimeout(hoverT);
    hovering = i.id;
    hoverT = setTimeout(() => { try { later(sheet().hoverTupleAsync(ids[0], { tooltipAnchorPoint: { x: Math.round(x), y: Math.round(y) } })); } catch (e) { /* older Tableau */ } }, 120);
  }
  function unpoint() {
    clearTimeout(hoverT);
    if (hovering == null) return;
    hovering = null;
    try { later(sheet().hoverTupleAsync(null)); } catch (e) { /* older Tableau */ }
  }

  let heardWhileOwn = 0, selReads = 0;
  async function selectionChanged() {
    if (own) { heardWhileOwn++; return; }
    if (!view || !data || !data.fields.location) return;
    const mine = ++selReads;
    try {
      const got = await sheet().getSelectedMarksAsync(), now = new Set();
      if (own || mine !== selReads) return;
      got.data.forEach(t => {
        const c = (t.columns || []).find(x => x.fieldName === data.fields.location.name);
        if (c) (t.data || []).forEach(r => { const id = view.where.get(GMData.text(r[c.index])); if (id && view.places.has(id)) now.add(id); });
      });
      if (now.size === selected.size && Array.from(now).every(id => selected.has(id))) return;
      selected = now;
      draw();
      say();
    } catch (e) { /* the picks simply stay */ }
  }

  // ---------- keeping up ----------

  async function openFormat() {
    if (dialogOpen) return;
    dialogOpen = true;
    await loadParams();
    try {
      const url = new URL('format.html' + (/[?&]mock\b/.test(location.search) ? '?mock' : ''), location.href).href;
      const payload = {
        config: cfg, version: VERSION, map: view ? view.map : 'none', has: data ? data.has : {}, colorKind: data ? data.colorKind : 'none',
        params: params.filter(p => p.dataType === 'string').map(p => p.name), changeFields: data ? data.changeFields : [],
        matched: view && view.set ? view.names.length - view.missing.length : 0, unmatched: view ? view.missing.concat(Object.keys(cfg.names).filter(n => view.names.includes(n) && !view.missing.includes(n))).slice(0, 200) : [],
        places: view && view.set ? view.set.places.map(p => ({ id: p.id, name: p.name })) : []
      };
      await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify(payload), { width: 560, height: 720 });
    } catch (e) { /* closed with the X */ }
    dialogOpen = false;
    loadConfig();
    if (cfg.change !== loadedChange) reload(); else refresh();
  }

  function loadConfig() {
    let saved = null;
    try { saved = JSON.parse(tableau.extensions.settings.get(KEY) || 'null'); } catch (e) { saved = null; }
    cfg = GMConfig.merge(saved);
  }

  let paramReads = 0;
  async function loadParams() {
    const mine = ++paramReads;
    let got = [];
    try { got = await sheet().getParametersAsync(); } catch (e) { got = []; }
    if (mine !== paramReads) return;
    params = got;
    params.forEach(p => {
      const id = p.id || p.name;
      if (heard.has(id)) return;
      heard.add(id);
      try { p.addEventListener(tableau.TableauEventType.ParameterChanged, async ev => { if (p.name !== cfg.styleParam) return; try { await ev.getParameterAsync(); } catch (e) { /* read again below */ } picked = null; await loadParams(); refresh(); }); } catch (e) { /* no events for this one */ }
    });
  }

  // Redraws from what is loaded. The newest call wins, so a slow file can't draw over a later change.
  async function refresh() {
    if (!loaded) return reload();
    const mine = ++gen;
    let v = null, bad = '';
    try { v = await resolve(); } catch (e) { bad = 'A map file could not be loaded. Check the connection and refresh.'; }
    if (mine !== gen) return;
    problem = bad;
    data = v ? v.data : loaded;
    view = v || { map: 'none', set: null, names: [], places: new Map(), missing: [], styles: null, below: [] };
    const had = selected.size;
    selected = new Set(Array.from(selected).filter(id => view.places.has(id)));
    unpoint();
    draw();
    if (selected.size !== had) say();
  }

  let reads = 0;
  async function reload() {
    const mine = ++reads;
    const change = cfg.change;
    let d = null;
    for (let go = 0; go < 2 && !d && mine === reads; go++) {
      if (go) await new Promise(r => setTimeout(r, 400));
      try { d = await GMData.load(sheet(), { change }); } catch (e) { d = null; }
    }
    if (mine !== reads) return;
    if (d && cfg.change !== change) return reload();
    if (d) { loaded = d; loadedChange = change; return refresh(); }
    // Old numbers are worse than none, so they go.
    gen++;
    loaded = data = view = loadedChange = null;
    selected.clear();
    root.replaceChildren(el('p', { class: 'gm-empty', role: 'alert' }, 'The data could not be read. Try refreshing.'));
  }

  async function start() {
    root.append(el('p', { class: 'gm-empty' }, 'Loading.'));
    await tableau.extensions.initializeAsync({ configure: () => { openFormat(); return {}; } });
    loadConfig();
    sheet().addEventListener(tableau.TableauEventType.SummaryDataChanged, () => { loadParams().then(reload); });
    try { sheet().addEventListener(tableau.TableauEventType.MarkSelectionChanged, selectionChanged); } catch (e) { /* not offered here */ }
    tableau.extensions.settings.addEventListener(tableau.TableauEventType.SettingsChanged, () => { loadConfig(); picked = null; if (!loaded || cfg.change !== loadedChange) reload(); else refresh(); });
    let t = 0;
    new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (view && drawn && drawn !== root.clientWidth + 'x' + root.clientHeight) draw(); }, 60); }).observe(root);
    forced.addEventListener('change', () => draw());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (forced.matches) draw(); });
    await loadParams();
    await reload();
  }

  start().catch(e => {
    console.info('Gettin\' Mappy works inside Tableau. Add it to a worksheet with its .trex file.', e);
    root.replaceChildren(el('p', { class: 'gm-empty', role: 'alert' }, 'The map could not be shown. Try refreshing.'));
  });
})();
