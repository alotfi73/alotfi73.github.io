/* Canada energy data explorer: data model (no DOM). Works in the browser and in Node for tests.
   Data: NRCan Comprehensive Energy Use Database (CEUD); years and release facts are in data/catalog.js. */
(function (root) {
  'use strict';
  const M = {};
  M.store = {};          // shard id -> data
  M.cat = null;

  /* ---------- catalogue ---------- */
  M.init = function (cat) {
    M.cat = cat;
    M.years = cat.years;
    M.regionName = {};
    cat.regions.forEach(r => { M.regionName[r.id] = r.name; });
    M.sector = {}; M.topic = {};
    cat.sectors.forEach(s => {
      M.sector[s.id] = s;
      s.topics.forEach(t => {
        t.sec = s.id;
        t.blockById = {};
        t.blocks.forEach(b => {
          t.blockById[b.id] = b;
          b.itemRegions = {};
          b.items.forEach(it => { b.itemRegions[it[0]] = it[1] || t.regions; });
          b.derivedSet = new Set(b.derived || []);
        });
        M.topic[t.id] = t;
      });
    });
    return M;
  };
  M.add = function (id, data) { M.store[id] = data; };
  M.shardId = (sec, reg) => sec + '_' + reg;
  M.hasShard = (sec, reg) => !!M.store[M.shardId(sec, reg)];

  /* overlapping regions: Canada contains everything; Atlantic and BC+Territories contain sub-regions */
  M.PARTS = {atl: ['nl', 'pe', 'ns', 'nb'], bct: ['bc', 'tr']};
  M.SEVEN = ['atl', 'qc', 'on', 'mb', 'sk', 'ab', 'bct'];
  M.overlaps = function (regs) {
    const out = [];
    if (regs.includes('ca') && regs.length > 1) out.push('Canada already includes every region you selected.');
    for (const [agg, parts] of Object.entries(M.PARTS)) {
      const inside = parts.filter(p => regs.includes(p));
      if (regs.includes(agg) && inside.length) out.push(`${M.regionName[agg]} already includes ${inside.map(p => M.regionName[p]).join(', ')}.`);
    }
    return out;
  };

  M.isNum = v => typeof v === 'number' && isFinite(v);
  M.raw = function (sec, reg, tid, bid, label) {
    const sh = M.store[M.shardId(sec, reg)];
    const v = sh && sh[tid] && sh[tid][bid] && sh[tid][bid][label];
    return v || null;
  };

  /* ---------- units ---------- */
  const SUP = s => s.replace(/m2\b/g, 'm²').replace(/CO2e/g, 'CO₂e');
  M.unitLabel = u => (u === '-' ? 'index' : SUP(u));
  M.ADDITIVE = new Set(['PJ', 'Mt of CO2e', 'thousands', 'million m2', 'millions', 'million $2017']);
  M.isActivityUnit = u => ['thousands', 'million m2', 'millions', 'million $2017'].includes(u);
  M.denomNoun = function (label, unit) {
    const l = label.toLowerCase();
    if (unit === 'million m2') return 'm²';
    if (unit === 'million $2017') return '$2017 of GDP';
    if (l.includes('passenger-kilometre')) return 'passenger-km';
    if (l.includes('tonne-kilometre')) return 'tonne-km';
    if (l.includes('vehicle-kilometre')) return 'vehicle-km';
    if (l.includes('household')) return 'household';
    if (unit === 'thousands' || unit === 'millions') return 'unit (' + label.replace(/^Total\s+/i, '') + ')';
    return label;
  };
  /* factor converts numerator/denominator in their table units to the display unit */
  M.unitConv = function (num, den, denLabel) {
    const noun = M.denomNoun(denLabel, den);
    if (den === '-') return {f: 1, unit: SUP(num) + ' (weather-normalised)'};
    if (num === den) return {f: 100, unit: '% of ' + denLabel};
    const T = {
      'PJ|thousands': [1e3, 'GJ per ' + noun], 'PJ|million m2': [1, 'GJ per m²'], 'PJ|millions': [1e3, 'MJ per ' + noun],
      'PJ|million $2017': [1e3, 'MJ per $2017 of GDP'],
      'Mt of CO2e|thousands': [1e3, 't CO₂e per ' + noun], 'Mt of CO2e|million m2': [1e3, 'kg CO₂e per m²'],
      'Mt of CO2e|millions': [1e6, 'g CO₂e per ' + noun], 'Mt of CO2e|million $2017': [1e3, 'kg CO₂e per $2017 of GDP'],
      'Mt of CO2e|PJ': [1e3, 't CO₂e per TJ'], 'PJ|Mt of CO2e': [1e-3, 'TJ per t CO₂e'],
    };
    const k = T[num + '|' + den];
    return k ? {f: k[0], unit: k[1]} : {f: 1, unit: SUP(num) + ' per ' + SUP(den)};
  };

  /* candidate denominators ("divide by") for a topic in the sector: activity rows, degree-day indices, energy totals */
  M.denominators = function (topic) {
    const out = [];
    const add = (t, b, label) => {
      const key = [t.id, b.id, label].join('||');
      if (!out.some(o => o.key === key)) out.push({key, tid: t.id, bid: b.id, label, unit: b.u, topicName: t.name});
    };
    const scan = t => t.blocks.forEach(b => b.items.forEach(it => {
      const label = it[0];
      if (M.isActivityUnit(b.u) || (b.u === '-' && /Degree-Day Index/.test(label)) ||
          (b.u === 'PJ' && /^Total .*Energy Use$|^Total Energy Use$/.test(label))) add(t, b, label);
    }));
    scan(topic);
    const sec = M.sector[topic.sec];
    const summary = sec && sec.topics.find(t => /^Secondary Energy Use and GHG Emissions by Energy Source$|^Secondary Energy Use by Transportation Mode$|^Secondary Energy Use and GHG Emissions by End-Use and Energy Source$/.test(t.name));
    if (summary && summary !== topic) scan(summary);
    return out;
  };

  /* ---------- series ---------- */
  /* state: {sec, topic, block, items[], regions[], combine, per, transform, base, y0, y1} */
  M.buildSeries = function (st) {
    const t = M.topic[st.topic], b = t && t.blockById[st.block];
    const Y = M.years, notes = [], N = Y.length;
    if (!t || !b) return {series: [], notes: ['Choose a table and a variable.'], unit: ''};
    let unit = b.u;
    let base = [];
    for (const r of st.regions) {
      for (const it of st.items) {
        const v = M.raw(t.sec, r, t.id, b.id, it);
        if (!v) { if (M.hasShard(t.sec, r)) notes.push(`"${it}" is not published for ${M.regionName[r]}.`); continue; }
        base.push({region: r, item: it, v: v.map(x => (M.isNum(x) ? x : null)),
                   flags: v.map(x => (x === 'X' ? 'X' : x === 'na' ? 'n.a.' : null)),
                   derived: r === 'ca' && b.derivedSet.has(it)});
      }
    }
    // combine
    const sumGroup = (arr, label, region, item) => {
      const v = [], flags = [];
      for (let i = 0; i < N; i++) {
        const xs = arr.map(s => s.v[i]);
        if (xs.every(x => x === null)) { v.push(null); flags.push(arr.find(s => s.flags[i]) ? arr.find(s => s.flags[i]).flags[i] : null); continue; }
        const miss = xs.some(x => x === null);
        v.push(xs.reduce((a, x) => a + (x || 0), 0));
        flags.push(miss ? 'partial' : null);
      }
      return {region, item, v, flags, label, derived: arr.some(s => s.derived), combined: arr.length};
    };
    if (st.combine === 'items' && base.length) {
      if (!M.ADDITIVE.has(unit)) notes.push(`Adding values in ${M.unitLabel(unit)} may not be meaningful.`);
      base = st.regions.filter(r => base.some(s => s.region === r)).map(r => {
        const g = base.filter(s => s.region === r);
        return sumGroup(g, `Sum of ${g.length} item${g.length > 1 ? 's' : ''}`, r, `Sum of ${g.length} items`);
      });
    } else if (st.combine === 'regions' && base.length) {
      notes.push(...M.overlaps(st.regions));
      if (!M.ADDITIVE.has(unit)) notes.push(`Adding values in ${M.unitLabel(unit)} across regions is not meaningful.`);
      base = st.items.filter(it => base.some(s => s.item === it)).map(it => {
        const g = base.filter(s => s.item === it);
        return sumGroup(g, `${it}, ${g.length} regions combined`, 'sum', it);
      });
    }
    // divide by an activity series of the same region
    if (st.per) {
      const [dtid, dbid, dlabel] = st.per.split('||');
      const dt = M.topic[dtid], db = dt && dt.blockById[dbid];
      if (dt && db) {
        const conv = M.unitConv(unit, db.u, dlabel);
        base.forEach(s => {
          let den;
          if (s.region === 'sum') {
            const parts = st.regions.map(r => M.raw(dt.sec, r, dtid, dbid, dlabel)).filter(Boolean);
            den = Y.map((_, i) => (parts.length && parts.every(p => M.isNum(p[i])) ? parts.reduce((a, p) => a + p[i], 0) : null));
          } else {
            const d = M.raw(dt.sec, s.region, dtid, dbid, dlabel);
            den = d ? d.map(x => (M.isNum(x) ? x : null)) : null;
          }
          if (!den) { notes.push(`"${dlabel}" is not available for ${M.regionName[s.region] || 'the combined regions'}; that series is left out.`); s.drop = true; return; }
          s.v = s.v.map((x, i) => (x !== null && den[i] ? x / den[i] * conv.f : null));
        });
        base = base.filter(s => !s.drop);
        unit = conv.unit;
      }
    } else unit = M.unitLabel(unit);
    // keep the level values for statistics, then transform
    base.forEach(s => { s.level = s.v.slice(); });
    const bi = Y.indexOf(+st.base);
    let tunit = unit;
    if (st.transform === 'index') { tunit = `index, ${st.base} = 100`; base.forEach(s => { const b0 = s.level[bi]; s.v = s.level.map(x => (x !== null && b0 ? x / b0 * 100 : null)); }); }
    else if (st.transform === 'diff') { tunit = `change from ${st.base}, ${unit}`; base.forEach(s => { const b0 = s.level[bi]; s.v = s.level.map(x => (x !== null && b0 !== null ? x - b0 : null)); }); }
    else if (st.transform === 'pct') { tunit = `% change from ${st.base}`; base.forEach(s => { const b0 = s.level[bi]; s.v = s.level.map(x => (x !== null && b0 ? (x / b0 - 1) * 100 : null)); }); }
    else if (st.transform === 'yoy') { tunit = '% change from previous year'; base.forEach(s => { s.v = s.level.map((x, i) => (i > 0 && x !== null && s.level[i - 1] ? (x / s.level[i - 1] - 1) * 100 : null)); }); }
    else if (st.transform === 'share') {
      tunit = '% of the selected items';
      const groups = {};
      base.forEach(s => { (groups[s.region] = groups[s.region] || []).push(s); });
      Object.values(groups).forEach(g => {
        for (let i = 0; i < N; i++) {
          const tot = g.reduce((a, s) => a + (s.level[i] || 0), 0);
          g.forEach(s => { s.v[i] = s.level[i] !== null && tot ? s.level[i] / tot * 100 : null; });
        }
      });
      if (!M.ADDITIVE.has(b.u) || st.per) notes.push('Shares assume the selected items add up to a meaningful total.');
    }
    if ((st.transform === 'index' || st.transform === 'diff' || st.transform === 'pct') && base.some(s => s.level[bi] === null))
      notes.push(`Some series have no value in ${st.base}, so they cannot be compared with it.`);
    // label each series
    const multiR = new Set(base.map(s => s.region)).size > 1, multiI = new Set(base.map(s => s.item)).size > 1;
    base.forEach(s => {
      const rn = s.region === 'sum' ? 'Combined regions' : M.regionName[s.region];
      s.label = s.label || (multiR && multiI ? `${rn}: ${s.item}` : multiR ? rn : multiI ? s.item : `${rn}: ${s.item}`);
      s.key = s.region + '|' + s.item;
    });
    const i0 = Y.indexOf(+st.y0), i1 = Y.indexOf(+st.y1);
    return {series: base, notes: [...new Set(notes)], unit: tunit, levelUnit: unit, i0: Math.max(0, i0), i1: i1 < 0 ? N - 1 : i1,
            topic: t, block: b, per: st.per || '', transform: st.transform || 'value'};
  };

  /* ---------- statistics ---------- */
  M.ols = function (xs, ys) {
    const n = xs.length;
    if (n < 3) return null;
    const mx = xs.reduce((a, x) => a + x, 0) / n, my = ys.reduce((a, y) => a + y, 0) / n;
    let sxx = 0, sxy = 0, syy = 0;
    xs.forEach((x, i) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; });
    if (!sxx) return null;
    const b = sxy / sxx, a = my - b * mx;
    const sse = ys.reduce((s, y, i) => s + (y - a - b * xs[i]) ** 2, 0);
    const se = Math.sqrt(sse / Math.max(1, n - 2));
    return {a, b, r2: syy ? 1 - sse / syy : 1, se, n, mx, sxx, fit: x => a + b * x};
  };
  M.t975 = df => [12.71, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069][Math.max(1, Math.min(df, 23)) - 1];
  M.predInterval = (fit, x) => M.t975(fit.n - 2) * fit.se * Math.sqrt(1 + 1 / fit.n + (x - fit.mx) ** 2 / fit.sxx);

  M.stats = function (level, i0, i1) {
    const Y = M.years, pts = [];
    for (let i = i0; i <= i1; i++) if (level[i] !== null && level[i] !== undefined) pts.push([Y[i], level[i]]);
    if (!pts.length) return null;
    const [y0, v0] = pts[0], [y1, v1] = pts[pts.length - 1];
    let mn = pts[0], mx = pts[0];
    pts.forEach(p => { if (p[1] < mn[1]) mn = p; if (p[1] > mx[1]) mx = p; });
    const fit = M.ols(pts.map(p => p[0]), pts.map(p => p[1]));
    const yrs = y1 - y0;
    return {y0, v0, y1, v1, diff: v1 - v0, pct: v0 ? (v1 / v0 - 1) * 100 : NaN,
            cagr: v0 > 0 && v1 > 0 && yrs > 0 ? (Math.pow(v1 / v0, 1 / yrs) - 1) * 100 : NaN,
            min: mn, max: mx, slope: fit ? fit.b : NaN, r2: fit ? fit.r2 : NaN, n: pts.length, fit};
  };

  /* plain-language insights for the plotted series (level values, chosen window) */
  M.insights = function (res) {
    const out = [], S = res.series.map(s => ({s, st: M.stats(s.level, res.i0, res.i1)})).filter(x => x.st);
    if (!S.length) return out;
    const Y = M.years, f = v => M.fmt(v), u = res.levelUnit;
    const byPct = S.filter(x => isFinite(x.st.pct)).sort((a, b) => b.st.pct - a.st.pct);
    if (S.length === 1) {
      const {st} = S[0];
      out.push(`From ${st.y0} to ${st.y1} it went from ${f(st.v0)} to ${f(st.v1)} ${u} (${M.sgn(st.pct, 1)}%${isFinite(st.cagr) ? `, ${M.sgn(st.cagr, 2)}% a year` : ''}).`);
      out.push(`Peak: ${f(st.max[1])} in ${st.max[0]}. Low: ${f(st.min[1])} in ${st.min[0]}.`);
      if (isFinite(st.slope)) out.push(`Straight-line trend: ${M.sgn(st.slope, 2)} ${u} per year (R² = ${st.r2.toFixed(2)}).`);
    } else {
      if (byPct.length) {
        const a = byPct[0], z = byPct[byPct.length - 1];
        const hiTxt = a.st.pct >= 0 ? 'Grew most' : 'Fell least';
        const loTxt = z.st.pct < 0 ? 'fell most' : 'grew least';
        out.push(`${hiTxt}: ${a.s.label} (${M.sgn(a.st.pct, 1)}%, ${a.st.y0}–${a.st.y1}); ${loTxt}: ${z.s.label} (${M.sgn(z.st.pct, 1)}%).`);
      }
      const big = S.slice().sort((a, b) => b.st.v1 - a.st.v1)[0];
      out.push(`Largest in ${big.st.y1}: ${big.s.label} at ${f(big.st.v1)} ${u}.`);
      if (M.ADDITIVE.has(res.block.u) && !res.per) {
        const groups = {};
        S.forEach(x => { (groups[x.s.region] = groups[x.s.region] || []).push(x); });
        Object.entries(groups).forEach(([r, g]) => {
          if (g.length < 2) return;
          const d = g.map(x => ({l: x.s.item, d: x.st.diff})).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
          out.push(`${M.regionName[r] || 'Combined'}: the biggest absolute change among the selected items was ${d.l} (${M.sgn(d.d, 1)} ${u}).`);
        });
      }
    }
    const flagged = res.series.some(s => s.flags.slice(res.i0, res.i1 + 1).some(Boolean));
    if (flagged) out.push('Some years are missing: NRCan marks values as X (suppressed for confidentiality) or n.a. (not available); they are left as gaps.');
    return out;
  };

  /* ---------- citation ---------- */
  M.NOTICE = 'Reproduced for non-commercial purposes. This is not an official version and has not been produced in affiliation with, ' +
             'or with the endorsement of, Natural Resources Canada or the Government of Canada.';
  M.PAGE = 'https://chemprocesseng.com/data/energy-explorer/';
  M.longDate = d => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'}) : '');   // 22 November 2026
  /* author organization, complete title, years, page address, download date */
  M.sourceCitation = function () {
    const s = M.cat.source;
    return `${s.author}. ${s.title}, ${s.span}. ${s.url}` + (s.downloaded ? ` (downloaded ${M.longDate(s.downloaded)})` : '') + '.';
  };
  /* release facts shown in the page text (data-cat="..."); scripts/fill_page.js also writes them into index.html */
  M.facts = function () {
    const c = M.cat, out = Object.assign({}, c.source, {citation: M.sourceCitation(), downloaded: M.longDate(c.source.downloaded) || 'not recorded'});
    Object.keys(c.counts).forEach(k => { out[k] = c.counts[k].toLocaleString('en-CA'); });
    return out;
  };
  /* NRCan's own table numbers and complete titles for the regions used, e.g. 'Table 2: ... (Canada)' */
  M.tableTitles = function (topic, regions) {
    const groups = new Map();
    regions.filter(r => topic.tables[r] && topic.tables[r] !== 'derived').forEach(r => {
      const key = `${topic.tables[r]}: ${(topic.titles && topic.titles[r]) || topic.name}`;
      groups.set(key, (groups.get(key) || []).concat(M.regionName[r]));
    });
    return [...groups].map(([title, names]) => `${M.sector[topic.sec].name}, ${title} (${names.join(', ')})`);
  };
  /* NRCan tables behind the all-sector summary: scripts/build_explorer.py takes each sector's total from these */
  M.SUMMARY_TABLES = {
    energy: ['res:Secondary Energy Use and GHG Emissions by Energy Source', 'com:Secondary Energy Use and GHG Emissions by Energy Source',
             'agg:Secondary Energy Use and GHG Emissions by Energy Source', 'tran:Secondary Energy Use by Energy Source',
             'agr:Secondary Energy Use and GHG Emissions by End-Use and Energy Source'],
    ghg: ['res:Secondary Energy Use and GHG Emissions by Energy Source', 'com:Secondary Energy Use and GHG Emissions by Energy Source',
          'agg:Secondary Energy Use and GHG Emissions by Energy Source', 'agg:GHG Emissions by Energy Source - Excluding Electricity-Related Emissions',
          'tran:GHG Emissions by Energy Source',
          'agr:Secondary Energy Use and GHG Emissions by End-Use and Energy Source',
          'agr:GHG Emissions by End-Use and Energy Source - Excluding Electricity-Related Emissions'],
  };
  const DERIVED_NOTE = ' [for the derived Canada series]';
  /* complete titles for uses = [[table id, regions], ...]; derivedIds = tables whose derived Canada values (sums of the 7 regions) are used */
  M.tablesUsed = function (uses, derivedIds) {
    const by = new Map();
    uses.filter(([id]) => M.topic[id]).forEach(([id, regs]) => by.set(id, new Set([...(by.get(id) || []), ...regs])));
    const out = [...by].flatMap(([id, regs]) => M.tableTitles(M.topic[id], [...regs]));
    [...new Set(derivedIds)].map(id => M.topic[id]).filter(t => t && t.blocks.some(b => b.derivedSet.size))
      .forEach(t => out.push(...M.tableTitles(t, M.SEVEN).map(x => x + DERIVED_NOTE)));
    return out;
  };
  /* what a view is based on: the tables shown, the "divide by" table, and anything the explorer calculated */
  M.viewTables = function (st, series) {
    const t = M.topic[st.topic];
    const out = t.sec !== 'all' ? M.tableTitles(t, st.regions)
      : M.tablesUsed(M.SUMMARY_TABLES[(st.block || '').startsWith('GHG') ? 'ghg' : 'energy'].map(id => [id, st.regions]), []);
    if (st.per) {
      const d = M.topic[st.per.split('||')[0]];
      if (d && d !== t) out.push(...M.tableTitles(d, st.regions));
    }
    if (t.sec === 'all') out[out.length - 1] += ' [sector totals combined by ChemProcessEng]';
    if (series.some(s => s.derived)) out.push(...M.tableTitles(t, M.SEVEN.filter(r => !st.regions.includes(r))).map(x => x + DERIVED_NOTE));
    return out;
  };

  /* ---------- number formatting ---------- */
  M.fmt = function (v, d) {
    if (v === null || v === undefined || !isFinite(v)) return 'n.a.';
    if (d === undefined) { const a = Math.abs(v); d = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 3 : 4; }
    return v.toLocaleString('en-CA', {minimumFractionDigits: d, maximumFractionDigits: d});
  };
  M.sgn = (v, d = 0) => (!isFinite(v) ? 'n.a.' : (v > 0 ? '+' : v < 0 ? '−' : '') + M.fmt(Math.abs(v), d));

  root.CEUDModel = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : globalThis);
