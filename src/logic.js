// The parts that need neither Tableau nor a page, so they can be tested on their own.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.GMLogic = make();
})(this, function () {
  'use strict';

  const TILES = 'AK 0 0,ME 11 0,VT 10 1,NH 11 1,WA 1 2,ID 2 2,MT 3 2,ND 4 2,MN 5 2,IL 6 2,WI 7 2,MI 8 2,NY 9 2,RI 10 2,MA 11 2,OR 1 3,NV 2 3,WY 3 3,SD 4 3,IA 5 3,IN 6 3,OH 7 3,PA 8 3,NJ 9 3,CT 10 3,CA 1 4,UT 2 4,CO 3 4,NE 4 4,MO 5 4,KY 6 4,WV 7 4,VA 8 4,MD 9 4,DE 10 4,AZ 2 5,NM 3 5,KS 4 5,AR 5 5,TN 6 5,NC 7 5,SC 8 5,DC 9 5,OK 4 6,LA 5 6,MS 6 6,AL 7 6,GA 8 6,HI 0 7,TX 4 7,FL 9 7'
    .split(',').map(s => { const p = s.split(' '); return { code: p[0], x: +p[1], y: +p[2] }; });
  const NAMES = { AK: 'Alaska', ME: 'Maine', VT: 'Vermont', NH: 'New Hampshire', WA: 'Washington', ID: 'Idaho', MT: 'Montana', ND: 'North Dakota', MN: 'Minnesota', IL: 'Illinois', WI: 'Wisconsin', MI: 'Michigan', NY: 'New York', RI: 'Rhode Island', MA: 'Massachusetts', OR: 'Oregon', NV: 'Nevada', WY: 'Wyoming', SD: 'South Dakota', IA: 'Iowa', IN: 'Indiana', OH: 'Ohio', PA: 'Pennsylvania', NJ: 'New Jersey', CT: 'Connecticut', CA: 'California', UT: 'Utah', CO: 'Colorado', NE: 'Nebraska', MO: 'Missouri', KY: 'Kentucky', WV: 'West Virginia', VA: 'Virginia', MD: 'Maryland', DE: 'Delaware', AZ: 'Arizona', NM: 'New Mexico', KS: 'Kansas', AR: 'Arkansas', TN: 'Tennessee', NC: 'North Carolina', SC: 'South Carolina', DC: 'District of Columbia', OK: 'Oklahoma', LA: 'Louisiana', MS: 'Mississippi', AL: 'Alabama', GA: 'Georgia', HI: 'Hawaii', TX: 'Texas', FL: 'Florida' };
  const BY_NAME = new Map();
  Object.keys(NAMES).forEach(k => { BY_NAME.set(k.toLowerCase(), k); BY_NAME.set(NAMES[k].toLowerCase(), k); });
  BY_NAME.set('washington dc', 'DC').set('washington, d.c.', 'DC');

  const stateCode = v => BY_NAME.get(String(v == null ? '' : v).trim().toLowerCase()) || null;

  // The text column holding the most state names is the location, whatever it is called.
  function findStateColumn(rows, count) {
    let best = -1, most = 0;
    for (let c = 0; c < count; c++) {
      const hits = new Set();
      for (const r of rows) { const s = r[c] && stateCode(r[c].formattedValue != null ? r[c].formattedValue : r[c].value); if (s) hits.add(s); }
      if (hits.size > most) { most = hits.size; best = c; }
    }
    return best;
  }

  // Every state's marks. Several rows can share a state, for example when Category is also on the card.
  function marksByState(rows, tupleIds, col) {
    const out = new Map();
    if (col < 0) return out;
    rows.forEach((r, i) => {
      const s = r[col] && stateCode(r[col].formattedValue != null ? r[col].formattedValue : r[col].value);
      if (!s) return;
      if (!out.has(s)) out.set(s, []);
      out.get(s).push(tupleIds[i]);
    });
    return out;
  }

  // Repeatable text that does not shrink when zipped, as a packed boundary file would not.
  function payload(bytes, seed) {
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let x = (seed || 1) >>> 0;
    const parts = [];
    let chunk = '';
    for (let i = 0; i < bytes; i++) {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      chunk += abc[x >>> 26];
      if (chunk.length === 8192) { parts.push(chunk); chunk = ''; }
    }
    parts.push(chunk);
    return parts.join('');
  }

  function checksum(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  const size = b => b >= 1e6 ? (b / 1e6).toFixed(b % 1e6 ? 1 : 0) + ' MB' : Math.round(b / 1e3) + ' KB';

  // What came back after saving, or after the workbook was reopened.
  function verify(meta, data) {
    if (!meta) return { state: 'none' };
    if (!data) return { state: 'missing', bytes: meta.bytes };
    const ok = data.length === meta.bytes && checksum(data) === meta.sum;
    return { state: ok ? 'intact' : 'damaged', bytes: meta.bytes, got: data.length };
  }

  // A value's shape, never the value: spatial fields may hold licensed boundaries.
  function describeValue(v) {
    if (v === null || v === undefined) return 'nothing';
    if (typeof v === 'object') return 'object with ' + Object.keys(v).length + ' parts';
    const s = String(v);
    const m = /^\s*(MULTIPOLYGON|POLYGON|MULTIPOINT|POINT|MULTILINESTRING|LINESTRING|GEOMETRYCOLLECTION)\b\s*(\()?/i.exec(s);
    if (m) return (m[2] ? 'full shape text (' : 'only the word (') + m[1].toLowerCase() + '), ' + s.length + ' characters';
    if (/^\s*\{/.test(s)) return 'text starting with {, ' + s.length + ' characters';
    return typeof v + ', ' + s.length + ' characters';
  }

  function fileKind(name, head) {
    const h = head || [];
    if (h[0] === 0x50 && h[1] === 0x4b) return 'zip';
    if (h[0] === 0 && h[1] === 0 && h[2] === 0x27 && h[3] === 0x0a) return 'shapefile (.shp)';
    const m = /\.([a-z0-9]{1,8})$/i.exec(name || '');
    return m ? '.' + m[1].toLowerCase() : 'no extension';
  }

  // Arrow keys go to the nearest tile that way, favoring ones in the same row or column.
  function nextTile(code, key) {
    const t = TILES.find(a => a.code === code);
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    if (!t || !d) return code;
    let best = code, score = Infinity;
    for (const a of TILES) {
      const along = (a.x - t.x) * d[0] + (a.y - t.y) * d[1];
      const off = Math.abs((a.x - t.x) * d[1]) + Math.abs((a.y - t.y) * d[0]);
      if (along <= 0) continue;
      const s = along + off * 3;
      if (s < score) { score = s; best = a.code; }
    }
    return best;
  }

  return { TILES, NAMES, stateCode, findStateColumn, marksByState, payload, checksum, size, verify, describeValue, fileKind, nextTile };
});
