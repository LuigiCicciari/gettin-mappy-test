/* global tableau, GMLogic */
(function () {
  'use strict';
  const L = GMLogic, VERSION = '0.0.1';
  const DATA = 'gm-data', META = 'gm-meta';
  const SIZES = [100e3, 500e3, 1e6, 2e6, 5e6];
  const root = document.getElementById('gm-root');
  const log = {};              // report line -> text, kept in the order first written
  const count = { click: 0, clickFail: 0, hover: 0, hoverFail: 0, events: 0 };
  let marks = new Map(), selected = new Set(), focus = 'CA', gen = 0, hoverTimer = 0, hovering = null, busy = false;

  const $ = id => document.getElementById(id);
  const authoring = () => tableau.extensions.environment.mode === 'authoring';
  const sheet = () => tableau.extensions.worksheetContent.worksheet;
  const msg = e => (e && e.message) || String(e);

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v === true) n.setAttribute(k, ''); else if (v !== false && v != null) n.setAttribute(k, v); });
    n.append(...kids);
    return n;
  }

  function note(key, text) {
    log[key] = text;
    const out = $('report');
    if (out) out.value = ["Gettin' Mappy quick test " + VERSION].concat(Object.entries(log).map(([k, v]) => k + ': ' + v)).join('\n');
  }

  function say(text) { $('status').textContent = text; }

  // ---------- page ----------

  function build() {
    const author = authoring();
    root.append(
      el('h1', {}, "Gettin' Mappy quick test"),
      el('p', { id: 'status', role: 'status' }, 'Starting.'),
      el('section', { 'aria-labelledby': 'h-map' },
        el('h2', { id: 'h-map' }, '1. Point and click'),
        el('p', {}, 'Point at a state, then click one. Hold Ctrl or Cmd to click several. With the keyboard, use the arrow keys, then Enter.'),
        el('div', { id: 'map', role: 'group', 'aria-label': 'Tile map of US states' }),
        el('p', { id: 'picked' }, 'Nothing picked.'),
        question('Tooltip', "Did Tableau's tooltip appear when you pointed at a state?"),
        question('Filter', 'If a filter action is set up, did the other sheet change when you clicked?')),
      el('section', { 'aria-labelledby': 'h-store' },
        el('h2', { id: 'h-store' }, '2. Storage in the workbook'),
        el('p', { id: 'stored' }, ''),
        author ? el('div', { class: 'row', id: 'sizes' }, ...SIZES.map(b => {
          const x = el('button', { type: 'button', 'data-bytes': b }, 'Save ' + L.size(b));
          x.addEventListener('click', () => store(b));
          return x;
        }), clearButton()) : '',
        author ? el('p', {}, 'After each size, save the workbook, close it, open it again and read the line above.') : '')
    );
    if (author) {
      const open = el('button', { type: 'button' }, 'Open the test window');
      open.addEventListener('click', openWindow);
      root.append(el('section', { 'aria-labelledby': 'h-win' },
        el('h2', { id: 'h-win' }, '3. Picking a file in a window'), el('p', {}, open), el('p', { id: 'win' }, '')));
    }
    const area = el('textarea', { id: 'report', readonly: true, rows: 16, 'aria-label': 'Report' });
    const copy = el('button', { type: 'button' }, 'Copy report');
    copy.addEventListener('click', async () => {
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* tried below */ }
      if (!ok) { try { await navigator.clipboard.writeText(area.value); ok = true; } catch (e) { /* told below */ } }
      say(ok ? '✓ Report copied.' : '! Copying is blocked here. The report is selected, so press Ctrl+C or Cmd+C.');
    });
    root.append(el('section', { 'aria-labelledby': 'h-rep' },
      el('h2', { id: 'h-rep' }, 'Report'),
      el('p', {}, 'No field names, values or file names are in it.'), area, el('p', {}, copy)));
    drawMap();
  }

  function question(key, text) {
    const f = el('fieldset', {}, el('legend', {}, text));
    ['Yes', 'No', 'Not tried'].forEach(a => {
      const i = el('input', { type: 'radio', name: 'q-' + key, value: a });
      i.addEventListener('change', () => note('You said, ' + key.toLowerCase(), a));
      f.append(el('label', {}, i, ' ' + a));
    });
    return f;
  }

  function clearButton() {
    const x = el('button', { type: 'button', id: 'clear' }, 'Remove stored test data');
    x.addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      try {
        tableau.extensions.settings.erase(DATA);
        tableau.extensions.settings.erase(META);
        await tableau.extensions.settings.saveAsync();
        showStored(true);
        say('✓ Stored test data removed.');
      } catch (e) { say('✕ Could not remove it: ' + msg(e)); }
      setBusy(false);
    });
    return x;
  }

  function setBusy(on) {
    busy = on;
    root.querySelectorAll('#sizes button').forEach(b => b.setAttribute('aria-disabled', String(on)));
  }

  // ---------- map ----------

  function drawMap() {
    const map = $('map');
    L.TILES.forEach(t => {
      const b = el('button', { type: 'button', class: 'tile', 'data-code': t.code, tabindex: t.code === focus ? 0 : -1 });
      b.style.gridColumn = t.x + 1;
      b.style.gridRow = t.y + 1;
      b.addEventListener('click', e => pick(t.code, e.ctrlKey || e.metaKey, e));
      b.addEventListener('pointerenter', e => hover(t.code, e.clientX, e.clientY));
      b.addEventListener('pointerleave', unhover);
      map.append(b);
    });
    map.addEventListener('keydown', e => {
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      tile(focus).tabIndex = -1;
      focus = L.nextTile(e.target.dataset.code || focus, e.key);
      tile(focus).tabIndex = 0;
      tile(focus).focus();
    });
    map.addEventListener('focusin', e => {
      if (!e.target.dataset.code || e.target.dataset.code === focus) return;
      tile(focus).tabIndex = -1;
      focus = e.target.dataset.code;
      tile(focus).tabIndex = 0;
    });
    paint();
  }

  const tile = code => $('map').querySelector('[data-code="' + code + '"]');

  function paint() {
    L.TILES.forEach(t => {
      const b = tile(t.code), has = marks.has(t.code), on = selected.has(t.code);
      b.classList.toggle('empty', !has);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', L.NAMES[t.code] + (has ? '' : ', no data'));
      b.textContent = (on ? '✓ ' : '') + t.code;
    });
  }

  function interactionReport() {
    note('Clicks', count.click + ' accepted, ' + count.clickFail + ' failed, ' + count.events + ' selection events back' + (count.clickError ? ' (' + count.clickError + ')' : ''));
    note('Tooltips', count.hover + ' accepted, ' + count.hoverFail + ' failed' + (count.hoverError ? ' (' + count.hoverError + ')' : ''));
  }

  async function pick(code, add, e) {
    if (!marks.has(code)) { $('picked').textContent = L.NAMES[code] + ' has no data.'; return; }
    if (add) { if (selected.has(code)) selected.delete(code); else selected.add(code); }
    else if (selected.size === 1 && selected.has(code)) selected.clear();
    else selected = new Set([code]);
    paint();
    $('picked').textContent = selected.size ? 'Picked: ' + Array.from(selected, c => L.NAMES[c]).join(', ') + '.' : 'Nothing picked.';
    const ids = Array.from(selected).flatMap(c => marks.get(c));
    // Enter reports a click at 0, 0, so the tooltip is placed on the tile instead.
    const box = tile(code).getBoundingClientRect();
    const point = e.detail ? { x: e.clientX, y: e.clientY } : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    try {
      if (ids.length) await sheet().selectTuplesAsync(ids, tableau.SelectOptions.Simple, { tooltipAnchorPoint: point });
      else if (sheet().clearSelectedMarksAsync) await sheet().clearSelectedMarksAsync();
      else await sheet().selectTuplesAsync([], tableau.SelectOptions.Simple);
      count.click++;
    } catch (err) { count.clickFail++; count.clickError = msg(err); }
    interactionReport();
  }

  function hover(code, x, y) {
    clearTimeout(hoverTimer);
    if (!marks.has(code)) return;
    hoverTimer = setTimeout(async () => {
      hovering = code;
      try { await sheet().hoverTupleAsync(marks.get(code)[0], { tooltipAnchorPoint: { x, y } }); count.hover++; }
      catch (e) { count.hoverFail++; count.hoverError = msg(e); }
      interactionReport();
    }, 120);
  }

  function unhover() {
    clearTimeout(hoverTimer);
    if (hovering == null) return;
    hovering = null;
    Promise.resolve(sheet().hoverTupleAsync(null)).catch(() => { /* nothing to hide */ });
  }

  // ---------- data ----------

  async function load() {
    const mine = ++gen, t0 = performance.now();
    const rows = [], ids = [];
    let cols = [];
    try {
      const reader = await sheet().getSummaryDataReaderAsync(10000, { ignoreSelection: true, includeDataValuesOption: 'all-values' });
      try {
        for (let p = 0; p < reader.pageCount; p++) {
          const page = await reader.getPageAsync(p);
          if (mine !== gen) return;
          cols = page.columns;
          page.data.forEach((r, i) => {
            const m = page.marksInfo && page.marksInfo[i];
            ids.push(m && m.tupleId != null ? m.tupleId : rows.length + 1);
            rows.push(r);
          });
        }
      } finally { try { await reader.releaseAsync(); } catch (e) { /* already released */ } }
    } catch (e) {
      if (mine !== gen) return;
      note('Data', 'could not be read: ' + msg(e));
      say('✕ The data could not be read.');
      return;
    }
    if (mine !== gen) return;
    marks = L.marksByState(rows, ids, L.findStateColumn(rows, cols.length));
    selected = new Set(Array.from(selected).filter(c => marks.has(c)));
    paint();
    note('Data', rows.length + ' rows, ' + cols.length + ' fields, ' + marks.size + ' states matched, ' + Math.round(performance.now() - t0) + ' ms');
    note('Field types', cols.map(c => c.dataType).join(', ') || 'none');
    const sp = cols.findIndex(c => c.dataType === 'spatial');
    const first = sp < 0 ? null : rows.map(r => r[sp]).find(Boolean);
    note('Spatial field', sp < 0 ? 'none on the card' : first ? 'value is ' + L.describeValue(first.value) + '; native is ' + L.describeValue(first.nativeValue) + '; formatted is ' + L.describeValue(first.formattedValue) : 'present, but every value is empty');
    say(marks.size ? '✓ Ready. ' + marks.size + ' states have data.'
      : authoring() ? '! No states found yet. Drag State/Province to Location on the Marks card.' : '! No states to show.');
  }

  // ---------- storage ----------

  function showStored(fresh) {
    const S = tableau.extensions.settings;
    let meta = null;
    try { meta = JSON.parse(S.get(META) || 'null'); } catch (e) { /* treated as none */ }
    const r = L.verify(meta, S.get(DATA));
    const text = r.state === 'none' ? 'Nothing is stored yet.'
      : r.state === 'intact' ? '✓ ' + L.size(r.bytes) + ' is stored and came back intact.'
      : r.state === 'missing' ? '✕ ' + L.size(r.bytes) + ' was stored, but it is gone.'
      : '✕ ' + L.size(r.bytes) + ' was stored, but only ' + L.size(r.got) + ' came back or it changed.';
    $('stored').textContent = text;
    note(fresh ? 'Storage now' : 'Storage when opened', text);
  }

  async function store(bytes) {
    if (busy) return;
    setBusy(true);
    say('Saving ' + L.size(bytes) + '.');
    const S = tableau.extensions.settings, t0 = performance.now();
    try {
      const s = L.payload(bytes, bytes);
      S.set(DATA, s);
      S.set(META, JSON.stringify({ bytes, sum: L.checksum(s) }));
      await S.saveAsync();
      note('Save ' + L.size(bytes), 'accepted in ' + Math.round(performance.now() - t0) + ' ms');
      say('✓ Tableau accepted ' + L.size(bytes) + '. Now save, close and reopen the workbook.');
    } catch (e) {
      note('Save ' + L.size(bytes), 'refused: ' + msg(e));
      say('✕ Tableau refused ' + L.size(bytes) + ': ' + msg(e));
    }
    showStored(true);
    setBusy(false);
  }

  // ---------- window ----------

  async function openWindow() {
    try {
      const url = new URL('window.html' + (/[?&]mock\b/.test(location.search) ? '?mock' : ''), location.href).href;
      const back = await tableau.extensions.ui.displayDialogAsync(url, '', { width: 520, height: 380 });
      $('win').textContent = '✓ ' + back;
      note('Window', back);
    } catch (e) {
      const text = 'closed without saving, or could not open: ' + msg(e);
      $('win').textContent = '! ' + text;
      note('Window', text);
    }
  }

  // ---------- start ----------

  async function browserChecks() {
    const got = [];
    try { const r = await fetch('data/ping.json'); got.push('data file ' + ((await r.json()).ok ? 'loads' : 'wrong')); } catch (e) { got.push('data file fails: ' + msg(e)); }
    try {
      const zip = new Response(new Blob(['mappy']).stream().pipeThrough(new CompressionStream('gzip')));
      const back = new Response((await zip.blob()).stream().pipeThrough(new DecompressionStream('gzip')));
      got.push('built-in unzip ' + (await back.text() === 'mappy' ? 'works' : 'wrong'));
    } catch (e) { got.push('built-in unzip missing'); }
    note('Browser', got.join(', '));
    const v = /(?:Chrome|Version)\/(\d+)/.exec(navigator.userAgent);
    note('Browser version', v ? v[0] : 'unknown');
  }

  async function start() {
    try { await tableau.extensions.initializeAsync({ configure: () => { openWindow(); return {}; } }); }
    catch (e) { root.append(el('p', { role: 'alert' }, '✕ Could not connect to Tableau. Open this page through the .trex file, on a worksheet. ' + msg(e))); return; }
    build();
    const env = tableau.extensions.environment;
    note('Where', env.context + ', ' + env.mode + ', Tableau ' + env.tableauVersion + ', ' + env.operatingSystem + ', API ' + env.apiVersion);
    showStored(false);
    sheet().addEventListener(tableau.TableauEventType.SummaryDataChanged, load);
    try { sheet().addEventListener(tableau.TableauEventType.MarkSelectionChanged, () => { count.events++; interactionReport(); }); }
    catch (e) { note('Selection events', 'not available: ' + msg(e)); }
    await browserChecks();
    await load();
  }

  start();
})();
