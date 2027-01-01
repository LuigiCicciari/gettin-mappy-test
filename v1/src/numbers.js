// Reads Tableau's own formatted numbers and writes new ones the same way. Shared with Totals Table.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.GMNumbers = make();
})(this, function () {
  'use strict';

  const NUM_RE = /^(\()?\s*(-)?\s*([$€£¥])?\s*(-)?\s*(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d+))?\s*([KMB])?\s*(%)?\s*(\))?$/;
  const SCALE = { K: 1e3, M: 1e6, B: 1e9 };
  // Separators and currency placement, set only for formats that aren't US style.
  const LOCALE_KEYS = ['dsep', 'gsep', 'curPost', 'curSp', 'pctSp'];

  function localeOf(spec) { const o = {}; if (spec) for (const k of LOCALE_KEYS) if (spec[k] !== undefined) o[k] = spec[k]; return o; }

  // Formats such as +5% or \u25BC5% carry their own sign marks. They are read as signs, never as a currency.
  const UP = /^[+\u25B2\u25B3\u25B4\u2191\u2B06]\uFE0F?\s*|\s*[\u25B2\u25B3\u25B4\u2191\u2B06]\uFE0F?$/g, DOWN = /^[\u25BC\u25BD\u25BE\u2193\u2B07]\uFE0F?\s*|\s*[\u25BC\u25BD\u25BE\u2193\u2B07]\uFE0F?$/g;
  function plainSign(fv) {
    if (typeof fv !== 'string') return fv;
    const s = fv.trim(), up = s.replace(UP, '');
    if (up !== s) return up;
    const down = s.replace(DOWN, '');
    return down === s ? fv : /[-\u2212(]/.test(down) ? down : '-' + down;
  }

  // US-style values ("$1,234.56") are read first. Others ("1.234,56 €", "12,5 %", "1 234,56", "CHF 1'234.50") are read
  // with their own separators and currency position; when "1.234" could be either, the raw number decides.
  function parseFormatted(fv, raw) {
    fv = plainSign(fv);
    const us = parseUS(fv);
    if (us && (raw === undefined || closeEnough(us.value, raw, us.spec))) return us;
    const alt = parseIntl(fv, raw);
    return alt || us;
  }

  const SEP = ".,'\u00A0\u202F ";
  const SPACE = /^[ \u00A0\u202F]$/;
  function parseIntl(fv, raw) {
    if (typeof fv !== 'string') return null;
    let s = fv.trim().replace(/\u2212/g, '-');
    if (!s) return null;
    let paren = false, neg = false, pct = false, pctSp = '', cur = '', curPost = false, curSp = '', scale = '';
    if (/^\(.*\)$/.test(s)) { paren = true; s = s.slice(1, -1).trim(); }
    const strip = () => { let m; if ((m = s.match(/^-\s*/)) || (m = s.match(/\s*-$/))) { neg = true; s = m.index ? s.slice(0, m.index) : s.slice(m[0].length); return true; } return false; };
    strip();
    let m = s.match(/([ \u00A0\u202F]?)%$/);
    if (m) { pct = true; pctSp = m[1]; s = s.slice(0, m.index); }
    m = s.match(/^([^\d\s.,'\u00A0\u202F%()-]+)([ \u00A0\u202F]?)/);
    if (m) { cur = m[1]; curSp = m[2]; s = s.slice(m[0].length); }
    else {
      m = s.match(/([ \u00A0\u202F]?)([^\d\s.,'\u00A0\u202F%()-]+)$/);
      if (m && !m[1] && SCALE[m[2]]) { scale = m[2]; s = s.slice(0, m.index); }
      else if (m) { cur = m[2]; curSp = m[1]; curPost = true; s = s.slice(0, m.index); }
    }
    strip();
    if (!scale) { m = s.match(/([KMB])$/); if (m) { scale = m[1]; s = s.slice(0, -1); } }
    if (!/^\d[\d.,'\u00A0\u202F ]*$/.test(s) || !/\d$/.test(s)) return null;
    const seps = s.replace(/\d/g, '');
    const kinds = Array.from(new Set(seps));
    const build = (dsep, gsep) => {
      const parts = dsep ? s.split(dsep) : [s];
      if (parts.length > 2) return null;
      const intPart = parts[0], frac = parts[1] || '';
      if (gsep) {
        const groups = intPart.split(gsep);
        if (groups.some((g, k) => !/^\d+$/.test(g) || (k > 0 && g.length !== 3) || (k === 0 && g.length > 3))) return null;
      } else if (!/^\d+$/.test(intPart)) return null;
      if (frac && !/^\d+$/.test(frac)) return null;
      let v = Number(intPart.split(gsep || '\u0000').join('') + (frac ? '.' + frac : ''));
      if (scale) v *= SCALE[scale];
      if (pct) v /= 100;
      if (neg || paren) v = -v;
      return { value: v, spec: { cur, pct, dec: frac.length, group: !!gsep, scale, neg: paren ? 'paren' : 'minus', dsep: dsep || '', gsep: gsep || '', curPost, curSp, pctSp } };
    };
    let cands;
    if (!kinds.length) cands = [build('', '')];
    else if (kinds.length === 2) cands = [build(seps[seps.length - 1], kinds.find(k => k !== seps[seps.length - 1]))];
    else if (kinds.length === 1) {
      const c = kinds[0];
      const once = seps.length === 1, after = s.length - s.lastIndexOf(c) - 1;
      if (SPACE.test(c) || c === "'" || !once) cands = [build('', c)];
      else if (after !== 3) cands = [build(c, '')];
      else cands = [build('', c), build(c, '')];
    } else return null;
    cands = cands.filter(Boolean);
    if (!cands.length) return null;
    const hit = raw === undefined ? null : cands.find(p => closeEnough(p.value, raw, p.spec));
    return hit || (raw === undefined ? cands[0] : null);
  }

  function parseUS(fv) {
    if (typeof fv !== 'string') return null;
    const s = fv.trim();
    if (!s) return null;
    const m = s.match(NUM_RE);
    if (!m || (m[5] == null && m[6] == null)) return null;
    if (!!m[1] !== !!m[9]) return null;
    const intPart = (m[5] || '0').replace(/,/g, '');
    let v = Number(intPart + (m[6] ? '.' + m[6] : ''));
    const neg = !!(m[1] || m[2] || m[4]);
    if (m[7]) v *= SCALE[m[7]];
    if (m[8]) v /= 100;
    if (neg) v = -v;
    return {
      value: v,
      spec: { cur: m[3] || '', pct: !!m[8], dec: m[6] ? m[6].length : 0, group: !!(m[5] && m[5].indexOf(',') >= 0), scale: m[7] || '', neg: m[1] ? 'paren' : 'minus' }
    };
  }

  function closeEnough(a, b, spec) {
    if (!isFinite(a) || !isFinite(b)) return false;
    let unit = Math.pow(10, -spec.dec);
    if (spec.pct) unit /= 100;
    if (spec.scale) unit *= SCALE[spec.scale];
    return Math.abs(a - b) <= unit * 0.51 + 1e-9 * Math.max(1, Math.abs(b));
  }

  // Infers one display format per column from Tableau's formatted strings, checked against the raw numbers.
  function inferSpec(samples) {
    let best = null;
    let seen = 0;
    for (const s of samples) {
      if (seen >= 300) break;
      const p = parseFormatted(s.f, s.v);
      if (!p || !isFinite(s.v)) continue;
      if (!closeEnough(p.value, s.v, p.spec)) continue;
      seen++;
      if (!best) { best = Object.assign({}, p.spec); continue; }
      if (p.spec.cur !== best.cur || p.spec.pct !== best.pct || p.spec.scale !== best.scale) continue;
      // Values without a decimal part can't show which separator is decimal, so they don't count against it.
      if (p.spec.dsep && best.dsep && p.spec.dsep !== best.dsep) continue;
      if (p.spec.dsep && !best.dsep) best.dsep = p.spec.dsep;
      if (p.spec.gsep && !best.gsep) best.gsep = p.spec.gsep;
      best.dec = Math.max(best.dec, p.spec.dec);
      best.group = best.group || p.spec.group;
      if (p.spec.neg === 'paren') best.neg = 'paren';
    }
    // Small values never show a separator, so only treat grouping as off if a big value appeared without one.
    if (best && !best.group && !best.pct) {
      const bigPlain = samples.some(s => Math.abs(s.v) >= 1000 && typeof s.f === 'string' && /\d{4}/.test(s.f));
      best.group = !bigPlain;
    }
    // Non-US formats: a group separator never seen is assumed from the decimal one ("," decimal means "." groups).
    if (best && best.dsep !== undefined) {
      if (!best.dsep) best.dsep = best.gsep === ',' ? '.' : best.gsep === '.' ? ',' : '.';
      if (!best.gsep) best.gsep = best.dsep === ',' ? '.' : ',';
      if (best.dsep === '.' && best.gsep === ',' && !best.curPost && !best.curSp && !best.pctSp) for (const k of LOCALE_KEYS) delete best[k];
    }
    return best;
  }

  // Building a number formatter is slow, so one is kept per decimals and grouping choice.
  const FORMATTERS = new Map();
  function formatter(min, max, group) {
    const k = min + '|' + max + '|' + group;
    let f = FORMATTERS.get(k);
    if (!f) FORMATTERS.set(k, f = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: group }));
    return f;
  }

  function formatNumber(v, spec) {
    if (v == null || !isFinite(v)) return '';
    if (!spec) return formatter(0, 2, true).format(v);
    let x = Math.abs(v);
    if (spec.pct) x *= 100;
    if (spec.scale) x /= SCALE[spec.scale];
    let body = formatter(spec.dec, spec.dec, !!spec.group).format(x);
    if ((spec.dsep && spec.dsep !== '.') || (spec.gsep && spec.gsep !== ',')) body = body.replace(/[.,]/g, ch => ch === '.' ? spec.dsep || '.' : spec.gsep || ',');
    body = body + (spec.scale || '') + (spec.pct ? (spec.pctSp || '') + '%' : '');
    if (spec.cur) body = spec.curPost ? body + (spec.curSp || '') + spec.cur : spec.cur + (spec.curSp || '') + body;
    const isNeg = v < 0 && Number(x.toFixed(spec.dec)) !== 0;
    if (!isNeg) return body;
    return spec.neg === 'paren' ? '(' + body + ')' : '-' + body;
  }

  // A shorter version of a long number for a small tile: $457,688 becomes $458K.
  function short(v, spec) {
    const a = Math.abs(v);
    if (!spec || spec.pct || spec.scale || a < 1000) {
      const x = spec && spec.pct ? a * 100 : spec && spec.scale ? a / SCALE[spec.scale] : a, max = spec ? spec.dec : 2;
      // Below 1, two digits that count are kept, so -0.36% doesn't turn into 0%.
      const dec = x > 0 && x < 1 ? Math.min(max, 1 - Math.floor(Math.log10(x))) : x < 10 && !(spec && spec.pct) ? Math.min(1, max) : 0;
      return formatNumber(v, Object.assign({}, spec, { dec }));
    }
    const u = a >= 999.5e6 ? 'B' : a >= 999.5e3 ? 'M' : 'K', x = a / SCALE[u];
    return formatNumber(v, Object.assign({}, spec, { scale: u, dec: x < 9.95 ? 1 : 0 }));
  }

  // Short, with as many decimals as it takes to be true: 2.5% stays 2.5%, for the legend.
  function exact(v, spec) {
    const a = Math.abs(v), s = Object.assign({}, spec);
    let by = 1;
    if (s.pct) by = 0.01;
    else if (s.scale) by = SCALE[s.scale];
    else if (a >= 1000) { s.scale = a >= 999.5e6 ? 'B' : a >= 999.5e3 ? 'M' : 'K'; by = SCALE[s.scale]; }
    const x = a / by;
    s.dec = 0;
    while (s.dec < 8 && Math.abs(Number(x.toFixed(s.dec)) - x) > 1e-9 * Math.max(1, x)) s.dec++;
    return formatNumber(v, s);
  }

  return { inferSpec, formatNumber, short, exact };
});
