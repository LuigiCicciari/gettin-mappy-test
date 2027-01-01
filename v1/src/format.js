/* global tableau, GMConfig, GMMatch */
// The Format window. Style saves on the click; everything else waits for Apply or Save and close.
(function () {
  'use strict';

  const KEY = 'gm-config';
  const $ = id => document.getElementById(id);
  const HEX = /^#[0-9a-f]{6}$/i;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const copy = o => JSON.parse(JSON.stringify(o));

  const MAPS = { auto: 'Automatic', 'us-states': 'US states', 'us-canada': 'US and Canada', canada: 'Canada', world: 'World', periodic: 'Periodic table', grid: 'Your own grid', parliament: 'Parliament' };
  const REAL = ['us-states', 'us-canada', 'canada', 'world'];
  const STYLES = { square: 'Squares', hex: 'Hexes', circle: 'Circles', sized: 'Sized squares', shape: 'Real shapes' };
  const PALETTES = {
    'blue-orange': ['Blue and orange', '#B35806', '#F1A340', '#F2F4F6', '#7FB0D6', '#1F5F99'],
    'purple-green': ['Purple and green', '#1B7837', '#7FBF7B', '#F2F4F6', '#AF8DC3', '#762A83'],
    blue: ['Blue', '#D8E6F2', '#7FB0D6', '#1F5F99'],
    orange: ['Orange', '#FDE3C3', '#F1A340', '#B35806'],
    purple: ['Purple', '#E7DDF0', '#AF8DC3', '#762A83'],
    gray: ['Gray', '#E3E6EA', '#9AA3AD', '#3F4851']
  };
  const TWO_SIDED = ['blue-orange', 'purple-green'];
  const SWATCHES = {
    single: [['Light blue', '#7FB0D6'], ['Dark blue', '#1F5F99'], ['Orange', '#F1A340'], ['Green', '#7FBF7B'], ['Purple', '#AF8DC3'], ['Gray', '#9AA3AD']],
    border: [['White', '#FFFFFF'], ['Light gray', '#D1D9E0'], ['Gray', '#6B7580'], ['Black', '#1F2328']],
    background: [['None', ''], ['White', '#FFFFFF'], ['Light gray', '#F6F8FA'], ['Pale blue', '#EEF3F9'], ['Dark', '#1D2430']]
  };
  // Where each control's setting lives.
  const HOME = { single: 'color', border: 'look', background: 'look' };
  const CHECKS = { colorReverse: ['color', 'reverse'], labelValue: ['label', 'value'], labelCallouts: ['label', 'callouts'], labelArrows: ['label', 'arrows'], lookEmpty: ['look', 'empty'], legendShow: ['legend', 'show'] };
  const LIST_HINTS = {
    all: 'Every place that commonly has data, including Taiwan and Kosovo.',
    un: 'UN names. Taiwan is drawn with China and Kosovo with Serbia.',
    iso: 'ISO names. Kosovo has no official code, so it is drawn with Serbia.',
    wb: 'World Bank names, such as West Bank and Gaza. Taiwan and Vatican City are not on its list, so they are left out.'
  };
  const SELECTS = { colorMode: ['color', 'mode'], labelName: ['label', 'name'], labelSize: ['label', 'size'], legendPos: ['legend', 'pos'] };
  const NUMBERS = { colorSteps: ['color', 'steps'], lookGap: ['look', 'gap'], lookCorner: ['look', 'corner'], seatCount: ['seats', 'count'] };
  const BUTTONS = ['save', 'apply', 'cancel', 'reset'];
  const UNSET = '?';      // a name nobody has decided on yet; never saved
  const EXAMPLE = [
    'Bookcases, Chairs, Furnishings, Tables',
    'Appliances, Art, Binders, Envelopes',
    'Fasteners, Labels, Paper, Storage',
    'Supplies, , ,',
    'Accessories, Copiers, Machines, Phones'
  ].join('\n');

  let info;               // what the map sent
  let original;           // the settings when the window opened
  let applied;            // the settings last sent to the map
  let draft;              // what the form shows
  let touched = false;    // something was saved since the window opened
  let failed = false;     // the last save did not go through
  let closing = false;
  let escArmed = false;
  let gridBefore = '';
  let gridTimer = 0;

  // ---------- small helpers ----------

  function el(tag, props, kids) {
    const n = document.createElement(tag);
    Object.keys(props || {}).forEach(k => { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(c => n.append(c));
    return n;
  }

  function say(text, bad) {
    $('status').textContent = (bad ? '! ' : '') + text;
    $('status').classList.toggle('err', !!bad);
  }

  function show(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }

  const count = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
  const picked = name => { const r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ''; };
  const pick = (name, value) => document.querySelectorAll('input[name="' + name + '"]').forEach(r => { r.checked = r.value === value; });
  const reason = e => e && e.message ? e.message : String(e);

  // The map the form points at. '' means Automatic will work it out after Apply.
  function mapNow() {
    const m = $('map').value;
    if (m !== 'auto') return m;
    return original.map === 'auto' ? info.map : '';
  }

  const print = c => JSON.stringify(Object.assign({}, c, { names: Object.keys(c.names).sort().map(k => [k, c.names[k]]) }));
  const dirty = () => failed || print(GMConfig.merge(read())) !== print(applied);

  // ---------- saving: one at a time, and the newest always goes last ----------

  let waiting = null, running = null;
  function persist(config) {
    waiting = JSON.stringify(GMConfig.merge(config));
    touched = true;
    if (!running) running = drain();
    return running;
  }
  async function drain() {
    let err = null;
    await null;           // so `running` is set before anything can fail
    while (waiting !== null) {
      const text = waiting;
      waiting = null;
      err = null;
      try {
        tableau.extensions.settings.set(KEY, text);
        await tableau.extensions.settings.saveAsync();
      } catch (e) { err = e || new Error('unknown'); }
    }
    running = null;
    failed = !!err;
    if (err) throw err;
  }

  async function pickStyle(style) {
    if (closing) return;
    escArmed = false;
    draft.style = style;
    applied = Object.assign({}, applied, { style });
    refresh();
    say('Saving...');
    try {
      await persist(applied);
      if (closing || applied.style !== style) return;
      say(STYLES[style] + (applied.styleParam ? ' saved, but the map follows a parameter.' : ' is on the map.') + (dirty() ? ' Your other changes are not applied yet.' : ''));
    } catch (e) { if (!closing) say('Could not save: ' + reason(e), true); }
  }

  // Stops on a color code that can't be read, and takes the author to it.
  function checkColors() {
    const bad = document.querySelector('.colorctl input[aria-invalid="true"]');
    // A box that is hidden for this style can't be fixed there, and its last good color is kept.
    if (!bad || bad.matches(':disabled') || bad.closest('.colorrow').hidden) return true;
    showTab('t-' + bad.closest('[role="tabpanel"]').id.slice(4));
    bad.focus();
    say('That color code can\'t be read. Use a code like #1F5F99.', true);
    return false;
  }

  async function apply() {
    if (closing || !checkColors()) return;
    const mine = applied = GMConfig.merge(read());
    draft = copy(applied);
    fill();
    say('Saving...');
    try {
      await persist(applied);
      if (!closing && applied === mine) say(dirty() ? 'Applied. You have newer changes that are not applied yet.' : 'Applied to the map.');
    } catch (e) { if (!closing) say('Could not save: ' + reason(e), true); }
  }

  function busy(on) {
    closing = on;
    BUTTONS.forEach(id => { $(id).disabled = on; });
  }

  async function saveAndClose() {
    if (closing || !checkColors()) return;
    const config = GMConfig.merge(read());
    busy(true);
    say('Saving...');
    try {
      await persist(config);
      tableau.extensions.ui.closeDialog('saved');
    } catch (e) { busy(false); $('save').focus(); say('Could not save: ' + reason(e), true); }
  }

  async function cancel() {
    if (closing) return;
    busy(true);
    try {
      if (touched) { say('Putting the map back...'); await persist(original); }
      tableau.extensions.ui.closeDialog('');
    } catch (e) { busy(false); $('cancel').focus(); say('Could not put the map back: ' + reason(e), true); }
  }

  // Escape closes like Cancel, but asks once more when that would lose something.
  function onKey(e) {
    if (e.key !== 'Escape') { escArmed = false; return; }
    if (e.defaultPrevented || e.repeat || closing) return;
    e.preventDefault();
    if (escArmed || (!touched && !dirty())) { cancel(); return; }
    escArmed = true;
    say('Press Escape again to cancel and put the map back as it was.');
  }

  // ---------- pictures ----------

  function svg(tag, attrs, kids) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(k => n.setAttribute(k, attrs[k]));
    (kids || []).forEach(c => n.append(c));
    return n;
  }

  function picture(style) {
    const A = '#1F5F99', B = '#7FB0D6', C = '#F1A340', D = '#C5DAEB', kids = [];
    // column, row, color, size
    const cells = [[0, 0, B, 9], [3, 0, A, 6], [4, 0, B, 12], [0, 1, C, 12], [1, 1, B, 5], [2, 1, A, 10], [3, 1, B, 14], [4, 1, D, 7], [1, 2, D, 13], [2, 2, C, 7], [3, 2, A, 11]];
    if (style === 'shape') {
      [['M8 8 L30 11 L28 27 L7 24 Z', B], ['M30 11 L54 12 L53 25 L40 29 L28 27 Z', A], ['M7 24 L28 27 L27 43 L14 41 L6 33 Z', C],
        ['M28 27 L40 29 L53 25 L55 42 L47 53 L41 45 L27 43 Z', D], ['M54 12 L66 16 L81 7 L80 18 L72 26 L53 25 Z', B], ['M53 25 L72 26 L69 36 L73 50 L66 43 L55 42 Z', A]
      ].forEach(p => kids.push(svg('path', { d: p[0], fill: p[1], stroke: '#fff', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })));
    } else if (style === 'hex') {
      cells.forEach(c => kids.push(svg('path', { d: 'M' + (8 + c[0] * 16 + (c[1] % 2 ? 8 : 0)) + ' ' + (7 + c[1] * 14) + 'l7.3 4.2v8.4l-7.3 4.2l-7.3 -4.2v-8.4z', fill: c[2] })));
    } else {
      cells.forEach(c => {
        const x = 1 + c[0] * 17.5, y = 4 + c[1] * 17.5;
        if (style === 'square') kids.push(svg('rect', { x, y, width: 16, height: 16, rx: 2, fill: c[2] }));
        if (style === 'circle') kids.push(svg('circle', { cx: x + 8, cy: y + 8, r: 8, fill: c[2] }));
        if (style === 'sized') {
          kids.push(svg('rect', { x: x + .5, y: y + .5, width: 15, height: 15, rx: 2, fill: '#fff', stroke: '#9AA3AD' }));
          kids.push(svg('rect', { x: x + 8 - c[3] / 2, y: y + 8 - c[3] / 2, width: c[3], height: c[3], rx: 1, fill: c[2] === D ? B : c[2] }));
        }
      });
    }
    return svg('svg', { viewBox: '0 0 88 60', 'aria-hidden': 'true', focusable: 'false' }, kids);
  }

  const tick = () => el('span', { className: 'tick', 'aria-hidden': 'true', textContent: '\u2713' });

  function buildGallery() {
    GMConfig.STYLES.forEach(s => {
      const input = el('input', { type: 'radio', name: 'style', value: s });
      if (s === 'shape') input.setAttribute('aria-describedby', 'shapeWhy');
      input.addEventListener('change', () => { if (input.checked) pickStyle(s); });
      $('gallery').append(el('label', { className: 'pick' }, [input, el('span', { className: 'card' }, [picture(s), el('span', { textContent: STYLES[s] }), tick()])]));
    });
  }

  function buildPalettes() {
    GMConfig.PALETTES.forEach(p => {
      const strip = el('span', { className: 'strip', 'aria-hidden': 'true' });
      strip.dataset.p = p;
      $('palettes').append(el('label', { className: 'pick' }, [el('input', { type: 'radio', name: 'palette', value: p }),
        el('span', { className: 'card' }, [strip, el('span', { className: 'cap' }, [el('span', { textContent: PALETTES[p][0] }), tick()])])]));
    });
  }

  function paintPalettes() {
    const flip = $('colorReverse').checked, smooth = $('colorMode').value === 'smooth';
    document.querySelectorAll('.strip').forEach(s => {
      const colors = PALETTES[s.dataset.p].slice(1);
      if (flip) colors.reverse();
      s.style.background = smooth ? 'linear-gradient(to right, ' + colors.join(', ') + ')' : '';
      s.replaceChildren(...(smooth ? [] : colors.map(c => { const i = el('i'); i.style.background = c; return i; })));
    });
  }

  // ---------- color boxes ----------

  function buildColors() {
    document.querySelectorAll('.colorctl').forEach(box => {
      const key = box.dataset.key;
      SWATCHES[key].forEach(([name, code]) => {
        const b = el('button', { type: 'button', className: code ? 'swatch' : 'swatch none', title: name });
        if (code) { b.style.background = code; b.setAttribute('aria-label', name); } else b.textContent = name;
        b.dataset.c = code;
        b.addEventListener('click', () => { setColor(key, code); changed(); });
        box.append(b);
      });
      const t = el('input', { type: 'text', maxLength: 7, spellcheck: false });
      t.setAttribute('aria-label', $('lb-' + key).textContent + ' color code' + (key === 'background' ? ', blank for none' : ''));
      t.addEventListener('input', () => {
        const typed = t.value.trim(), v = /^[0-9a-f]{6}$/i.test(typed) ? '#' + typed : typed;
        const ok = HEX.test(v) || (v === '' && key === 'background');
        if (ok) { draft[HOME[key]][key] = v.toUpperCase(); mark(box, key); }
        t.setAttribute('aria-invalid', String(!ok));
        changed();
      });
      // Said once, after typing, rather than on every letter.
      t.addEventListener('change', () => { if (t.getAttribute('aria-invalid') === 'true') say('That color code can\'t be read. Use a code like #1F5F99.', true); });
      box.append(t);
    });
  }

  function mark(box, key) {
    const now = draft[HOME[key]][key].toUpperCase();
    box.querySelectorAll('.swatch').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === now)));
  }

  function setColor(key, code) {
    draft[HOME[key]][key] = code;
    const box = document.querySelector('.colorctl[data-key="' + key + '"]'), t = box.querySelector('input');
    t.value = code;
    t.setAttribute('aria-invalid', 'false');
    mark(box, key);
  }

  // ---------- your own grid ----------

  // Uses the map's own reader, so the preview is what the map will draw.
  function drawGrid() {
    clearTimeout(gridTimer);
    const g = GMMatch.parseGrid($('gridText').value);
    const rows = g.places.reduce((m, p) => Math.max(m, p.t[1] + 1), 0), cols = g.places.reduce((m, p) => Math.max(m, p.t[0] + 1), 0);
    const text = rows ? count(g.places.length, 'name', 'names') + ' in ' + count(rows, 'row', 'rows') + ' and ' + count(cols, 'column', 'columns') + '.' : 'No names yet.';
    if ($('gridCount').textContent !== text) $('gridCount').textContent = text;
    const names = new Map();
    g.duplicates.forEach(d => { const k = GMMatch.norm(d) || d; if (!names.has(k)) names.set(k, d); });
    const list = Array.from(names.values());
    const warn = list.length ? '! Each name can be there only once. Only the first of each shows: ' + list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : '') + '.' : '';
    if ($('gridDup').textContent !== warn) show('gridDup', warn);
    const w = Math.min(cols, 40), h = Math.min(rows, 40), out = Array.from({ length: w * h }, () => el('span', { className: 'gap' }));
    g.places.forEach(p => {
      if (p.t[0] >= w || p.t[1] >= h) return;
      const dup = names.has(GMMatch.norm(p.name) || p.name), c = out[p.t[1] * w + p.t[0]];
      c.className = dup ? 'dup' : '';
      c.textContent = (dup ? '! ' : '') + p.name;
    });
    $('gridPreview').style.gridTemplateColumns = 'repeat(' + (w || 1) + ', minmax(0, 1fr))';
    $('gridPreview').replaceChildren(...out);
  }

  // ---------- names that didn't match ----------

  function buildNames() {
    const ids = new Set(info.places.map(p => p.id)), names = original.names;
    // Names fixed or left out earlier don't need attention. They stay listed so they can be changed.
    const settled = v => has(names, v) && (names[v] === '' || ids.has(names[v]));
    const left = info.unmatched.filter(v => settled(v) && names[v] === '').length;
    const fixes = Array.from(new Set(info.unmatched.concat(Object.keys(names)))).filter(settled);
    info.open = info.unmatched.filter(v => !settled(v));
    const matched = Math.max(0, info.matched - left);
    const list = document.createDocumentFragment();
    list.append(el('option', { value: UNSET, textContent: 'Pick a place' }), el('option', { value: '', textContent: 'Leave out' }));
    info.places.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach(p => list.append(el('option', { value: p.id, textContent: p.name })));
    info.rows = info.open.concat(fixes);
    $('nameRows').replaceChildren(...info.rows.map((v, i) => {
      const s = el('select', { id: 'name-' + i });
      s.append(list.cloneNode(true));
      s.dataset.i = i;
      return el('div', { className: 'namerow' }, [el('label', { htmlFor: 'name-' + i, textContent: v.trim() || '(blank)' }), s]);
    }));
    const n = info.open.length, sum = $('nameSummary');
    if (n) sum.textContent = info.more ? 'Here are the first ' + n + ' names with no match. Fix these and the rest will show.' : count(n, 'name', 'names') + ' in your data matched no place. ' + count(matched, 'name', 'names') + ' matched.';
    else if (matched) sum.replaceChildren(el('span', { className: 'ok', textContent: '\u2713 ' + (matched === 1 ? '1 place matched' : 'All ' + matched.toLocaleString('en-US') + ' places matched') }));
    else sum.textContent = info.has.location ? 'No names to check yet.' : 'Put a field on Location on the Marks card first.';
    if (!n && matched && fixes.length) sum.append('. These are your choices so far:');
  }

  // ---------- form ----------

  function options(select, list, value) {
    select.replaceChildren(...list.map(o => el('option', { value: o[0], textContent: o[1] })));
    select.value = value;
  }

  // A saved choice that is gone stays listed, marked, so it isn't silently replaced.
  function withSaved(list, saved, note) {
    return [['', 'None']].concat(saved && !list.some(o => o[0] === saved) ? [[saved, saved + ' ' + note]] : [], list);
  }

  function fill() {
    const c = draft;
    $('map').value = c.map;
    $('list').value = c.list;
    pick('palette', c.color.palette);
    Object.keys(CHECKS).forEach(id => { $(id).checked = c[CHECKS[id][0]][CHECKS[id][1]]; });
    Object.keys(SELECTS).forEach(id => { $(id).value = c[SELECTS[id][0]][SELECTS[id][1]]; });
    Object.keys(NUMBERS).forEach(id => { $(id).value = c[NUMBERS[id][0]][NUMBERS[id][1]]; });
    $('colorMid').value = c.color.mid;
    Object.keys(HOME).forEach(k => setColor(k, c[HOME[k]][k]));
    $('legendTitle').value = c.legend.title;
    $('gridText').value = c.grid.text;
    pick('seatMode', c.seats.mode);
    $('seatRowMode').value = c.seats.rows ? 'number' : 'auto';
    $('seatRows').value = c.seats.rows || 5;
    $('viewerSwitch').checked = c.viewerSwitch;
    $('tooltip').checked = c.tooltip;
    options($('styleParam'), withSaved(info.params.map(p => [p, p]), c.styleParam, '(not found)'), c.styleParam);
    options($('change'), withSaved(info.changeFields.map(f => [f.name, f.label]), c.change, '(not on the sheet now)'), c.change);
    document.querySelectorAll('#nameRows select').forEach(s => {
      const v = info.rows[s.dataset.i];
      s.value = has(c.names, v) ? c.names[v] : UNSET;
      if (s.selectedIndex < 0) s.value = UNSET;
    });
    drawGrid();
    refresh();
  }

  function read() {
    const c = copy(draft);
    c.map = $('map').value;
    c.list = $('list').value;
    c.color.palette = picked('palette');
    Object.keys(CHECKS).forEach(id => { c[CHECKS[id][0]][CHECKS[id][1]] = $(id).checked; });
    Object.keys(SELECTS).forEach(id => { c[SELECTS[id][0]][SELECTS[id][1]] = $(id).value; });
    Object.keys(NUMBERS).forEach(id => { if ($(id).value !== '') c[NUMBERS[id][0]][NUMBERS[id][1]] = Number($(id).value); });
    if (!$('colorMid').validity.badInput) c.color.mid = $('colorMid').value === '' ? '' : Number($('colorMid').value);
    c.legend.title = $('legendTitle').value.trim();
    c.grid.text = $('gridText').value;
    c.seats.mode = picked('seatMode');
    c.seats.rows = $('seatRowMode').value === 'auto' ? 0 : Math.max(1, Number($('seatRows').value) || 5);
    c.viewerSwitch = $('viewerSwitch').checked;
    c.tooltip = $('tooltip').checked;
    c.styleParam = $('styleParam').value;
    c.change = $('change').value;
    return c;
  }

  // Shows what applies to this map. Anything with no effect right now is greyed out, with the reason beside it.
  function refresh() {
    const m = mapNow(), house = m === 'parliament', noShape = m === 'periodic' || m === 'grid', style = draft.style;
    // A parameter or the viewers' buttons can show any style, so the settings for all of them stay open.
    const any = !!$('styleParam').value || $('viewerSwitch').checked;
    const off = (id, no) => { $(id).disabled = no; const l = $(id).closest('label'); if (l) l.classList.toggle('dim', no); };

    $('borderRow').hidden = house || (style !== 'shape' && !any) || noShape;
    ['styleBox', 'viewerStyle', 'tileLook', 'emptyRow', 'nameBox'].forEach(id => { $(id).hidden = house; });
    $('seatBox').hidden = !house;
    $('gridBox').hidden = m !== 'grid';
    $('calloutRow').hidden = !!m && !REAL.includes(m);

    $('mapHint').textContent = $('map').value === 'auto'
      ? (original.map !== 'auto' ? 'Works out the map from your data once you apply.'
        : !info.has.location ? 'Put a field on Location on the Marks card and the map is worked out from it.'
          : m ? 'Follows your data. Pick a map to keep it fixed.' : 'Your data doesn\'t look like any of these maps yet. Pick one here.')
      : house ? 'Draws seats in curved rows. It has no tile styles.'
        : m === 'periodic' ? 'One tile for each element. Use names or symbols, like Gold or Au.'
          : m === 'grid' ? 'Any names, in any layout you like.' : '';

    $('listRow').hidden = m !== 'world';
    $('listHint').textContent = LIST_HINTS[$('list').value] || '';

    // Style
    const param = $('styleParam').value, shapeLost = noShape && style === 'shape';
    document.querySelector('input[name="style"][value="shape"]').disabled = noShape;
    show('shapeWhy', noShape ? 'Real shapes is off because ' + (m === 'grid' ? 'your own grid' : 'the periodic table') + ' has no real borders to draw.' : '');
    pick('style', shapeLost ? '' : style);
    show('styleNote', param ? '! The style follows the parameter ' + param + ', so a pick here may not show. You can change that under Viewers.'
      : shapeLost ? '! This map can\'t use Real shapes, so it shows Squares.'
        : style === 'sized' && !info.has.size ? '! Put a measure on Size on the Marks card to set the size of the squares.' : '');
    $('paramHint').textContent = param && !info.params.includes(param) ? 'That parameter is not in this workbook now. Pick another or None.'
      : !info.params.length ? 'This workbook has no text parameters yet. Make one with the values square, hex, circle, sized and shape.'
        : 'The parameter\'s value picks the style: square, hex, circle, sized or shape.';

    // The names were checked against the map that was showing when the window opened.
    const moved = m === 'grid' && $('gridText').value !== original.grid.text, relist = m === 'world' && $('list').value !== original.list, same = m === info.map && !moved && !relist, n = same ? info.open.filter(v => !(has(draft.names || {}, v) && (draft.names[v] === '' || info.places.some(p => p.id === draft.names[v])))).length : 0;
    $('nameRows').hidden = $('nameSummary').hidden = !same;
    $('nameHint').hidden = !same || !info.rows.length;
    $('nameLegend').textContent = !same || n ? 'Names that didn\'t match' : 'Matching names';
    show('nameOther', same ? '' : (moved ? 'You changed your grid.' : relist && m === info.map ? 'You picked a different country list.' : 'You picked a different map.') + ' Save and close, then open Format again to check its names.');
    $('nameAlertText').textContent = '! ' + n + (info.more ? ' or more' : '') + (n === 1 ? ' name' : ' names') + ' didn\'t match.';
    $('nameAlert').hidden = !n || house;

    // Color
    // A parliament colors each party, unless one measure sets the seats and another is on Color.
    const kind = info.colorKind, two = TWO_SIDED.includes(picked('palette')), parties = house && kind !== 'dimension' && !(kind === 'measure' && info.has.size);
    const scaled = kind === 'measure' && !parties, single = kind === 'none' && !house;
    $('colorNote').textContent = parties ? 'Each party gets its own color. To use a palette, put the seats on Size and another measure on Color.'
      : kind === 'dimension' ? 'The field on Color is a dimension, so each value gets its own category color. The settings below don\'t change those colors. To use a palette, put a measure on Color.'
        : scaled ? 'A measure is on Color, so the map uses the palette below.'
          : 'Nothing is on Color, so every tile uses the single color. To use a palette, put a measure on Color on the Marks card.';
    $('paletteBox').disabled = !scaled;
    $('singleBox').disabled = !single;
    $('paletteBox').classList.toggle('dim', !scaled);
    $('singleBox').classList.toggle('dim', !single);
    $('singleHint').textContent = single ? '' : house ? 'Not used for a parliament.' : 'Only used when nothing is on Color.';
    off('colorSteps', $('colorMode').value === 'smooth');
    off('colorMid', !two);
    $('midHint').textContent = two ? 'The number where the two colors meet. Blank uses 0 when your numbers go below and above it. For a percentage, type 0.1 for 10%.' : 'Only for palettes with two colors.';
    paintPalettes();

    // Labels
    const sides = (style === 'shape' || any) && m !== 'world', loss = house ? scaled : info.colorKind === 'measure';
    off('labelCallouts', !sides);
    off('labelArrows', !loss);
    $('lossHint').textContent = loss ? 'Shows wherever the number itself doesn\'t, so a loss is never only a color. Next to change arrows it is a minus sign.' : house ? 'Only when a measure other than the seats is on Color.' : 'Only for a measure on Color.';
    $('valueHint').textContent = house ? 'The number of seats, beside each name.' : 'From Label on the Marks card, or from Color when Label is empty. Sized squares and the list at the side have room for the first one only.';
    $('calloutHint').textContent = style === 'shape' && !sides ? 'Not on the world map, which has too many small places to list.' : sides ? 'Places too small to hold a label, such as Rhode Island, get one at the side with a line.' : 'Only for Real shapes. The other styles have room for a label on every tile.';
    const change = $('change').value;
    $('change').disabled = !info.changeFields.length && !change;
    $('changeHint').textContent = !info.changeFields.length ? 'To show a change, put its field on Label or Tooltip on the Marks card first.'
      : change && !info.changeFields.some(f => f.name === change) ? 'That field is not on Label or Tooltip now. Put it back, or pick another.'
        : 'Lists the measures on Label and Tooltip. Above zero shows ▲, below zero shows ▼.' + (house ? ' It shows beside the seat numbers, so it needs Show the number, and up to 10 parties with room for their names.' : '');

    // Look
    const shaped = style === 'shape' && !noShape && !any;
    off('lookGap', shaped);
    off('lookCorner', !['square', 'sized'].includes(style) && !any);
    $('tileHint').textContent = shaped ? 'Real shapes keep their own borders, so these two don\'t apply.' : any ? 'Space is for every style but Real shapes. Rounded corners are for squares.' : style === 'hex' || style === 'circle' ? 'Rounded corners are only for squares.' : '';
    ['legendPos', 'legendTitle'].forEach(id => off(id, !$('legendShow').checked));

    // Parliament
    off('seatCount', picked('seatMode') === 'actual');
    $('seatRows').hidden = $('seatRowMode').value === 'auto';
  }

  function changed() {
    escArmed = false;
    refresh();
    say(dirty() ? 'Changes are not applied yet.' : '');
  }

  // Keeps a number inside its limits and says so.
  function limit(t) {
    if (t.type !== 'number' || t.id === 'colorMid') return '';
    const lo = Number(t.min), hi = Number(t.max), at = NUMBERS[t.id];
    const next = t.value === '' ? (at ? draft[at[0]][at[1]] : 5) : Math.min(hi, Math.max(lo, Math.round(Number(t.value))));
    if (t.value !== '' && next === Number(t.value)) return '';
    t.value = next;
    return 'Set to ' + next + '. This goes from ' + lo + ' to ' + hi.toLocaleString('en-US') + '.';
  }

  function showTab(id) {
    document.querySelectorAll('[role="tab"]').forEach(t => {
      const on = t.id === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    document.querySelector('main').scrollTop = 0;
  }

  function wire() {
    const tabs = Array.from(document.querySelectorAll('[role="tab"]')), main = document.querySelector('main');
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => showTab(t.id));
      t.addEventListener('keydown', e => {
        const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        const next = tabs[(to + tabs.length) % tabs.length];
        showTab(next.id);
        next.focus();
      });
    });
    main.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'style' || t.closest('.colorctl')) return;
      if (t.dataset.i !== undefined) { const v = info.rows[t.dataset.i]; if (t.value === UNSET) delete draft.names[v]; else draft.names[v] = t.value; }
      if (t.id === 'gridText') drawGrid();
      const note = limit(t);
      changed();
      if (note) say(note);
    });
    $('gridText').addEventListener('input', () => { clearTimeout(gridTimer); gridTimer = setTimeout(() => { drawGrid(); changed(); }, 300); });
    $('gridExample').addEventListener('click', () => {
      const now = $('gridText').value;
      if (now.trim() && now !== EXAMPLE) { gridBefore = now; $('gridBack').hidden = false; }
      $('gridText').value = EXAMPLE;
      drawGrid();
      changed();
      say('Example filled in: Sub-Category from Sample Superstore. Apply to use it.');
    });
    $('gridBack').addEventListener('click', () => { $('gridText').value = gridBefore; $('gridText').focus(); $('gridBack').hidden = true; drawGrid(); changed(); });
    $('goNames').addEventListener('click', () => { $('nameBox').scrollIntoView(); const s = document.querySelector('#nameRows select'); if (s) s.focus(); });
    $('reset').addEventListener('click', () => {
      draft = read();
      ['color', 'label', 'look', 'legend'].forEach(k => { draft[k] = copy(GMConfig.DEFAULTS[k]); });
      fill();
      changed();
      say('Color, labels, look and legend are back to how they started.' + (dirty() ? ' Apply to show it.' : ''));
    });
    $('apply').addEventListener('click', apply);
    $('save').addEventListener('click', saveAndClose);
    $('cancel').addEventListener('click', cancel);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', () => { escArmed = false; });
  }

  function start(payload) {
    let p = {};
    try { p = JSON.parse(payload || '{}') || {}; } catch (e) { p = {}; }
    const list = v => Array.isArray(v) ? v : [];
    const unmatched = Array.from(new Set(list(p.unmatched).map(String)));
    info = {
      map: has(MAPS, p.map) && p.map !== 'auto' ? p.map : '', has: p.has || {}, colorKind: ['measure', 'dimension'].includes(p.colorKind) ? p.colorKind : 'none',
      params: list(p.params).map(String), changeFields: list(p.changeFields).filter(f => f && f.name).map(f => ({ name: String(f.name), label: String(f.label || f.name) })),
      matched: Number(p.matched) || 0, unmatched, more: unmatched.length >= 200,
      open: [], places: list(p.places).filter(x => x && x.id).map(x => ({ id: String(x.id), name: String(x.name || x.id) })), rows: []
    };
    original = GMConfig.merge(p.config);
    applied = copy(original);
    draft = copy(original);
    const found = original.map === 'auto' && info.map && info.has.location ? ': found ' + MAPS[info.map] : '';
    options($('map'), GMConfig.MAPS.map(m => [m, MAPS[m] + (m === 'auto' ? found : '')]), original.map);
    $('ver').textContent = 'Gettin\' Mappy ' + (p.version || '');
    buildGallery();
    buildPalettes();
    buildColors();
    buildNames();
    fill();
    wire();
  }

  // Asked inside a promise so a missing Tableau is reported the same way as a failed start.
  Promise.resolve().then(() => tableau.extensions.initializeDialogAsync()).then(start).catch(() => {
    document.querySelector('main').hidden = true;
    BUTTONS.forEach(id => { $(id).disabled = true; });
    say('This window could not connect to Tableau. Close it and open Format from the map again.', true);
  });
})();
