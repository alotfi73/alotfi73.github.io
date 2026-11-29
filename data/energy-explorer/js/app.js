/* Canada energy data explorer: UI. Tabs: Explore the data, Region profile, Net-zero transition. */
(function () {
  'use strict';
  const M = window.CEUDModel, T = window.CEUDTransition, C = window.CEUDCharts;
  M.init(window.CEUD_CATALOG);
  window.CEUD = {add: M.add};
  const Y = M.years, LAST = Y[Y.length - 1];
  const $ = id => document.getElementById(id);
  const esc = C.esc, fmt = M.fmt, sgn = M.sgn;
  const poss = n => (n.endsWith('s') ? n + '’' : n + '’s');
  const PROV = ['nl', 'pe', 'ns', 'nb', 'qc', 'on', 'mb', 'sk', 'ab', 'bc', 'tr'];
  const SEC_COL = {res: '#4676bf', com: '#2a8285', agg: '#12647e', tran: '#ab6528', agr: '#b1b5b9'};
  const SEC_NAME = {res: 'Residential', com: 'Commercial', agg: 'Industrial', tran: 'Transportation', agr: 'Agriculture'};

  /* ---------- data loading (script tags work from disk and on the web) ---------- */
  const pending = {};
  function loadShard(sec, reg) {
    const id = M.shardId(sec, reg);
    if (M.store[id]) return Promise.resolve();
    if (!M.sector[sec] || !M.sector[sec].regions.includes(reg)) return Promise.resolve();
    if (!pending[id]) pending[id] = new Promise(res => {
      const s = document.createElement('script');
      s.src = 'data/shards/' + id + '.js';
      s.onload = () => res(); s.onerror = () => { delete pending[id]; console.warn('Could not load', id); res(); };
      document.head.appendChild(s);
    });
    return pending[id];
  }
  const loadMany = pairs => Promise.all(pairs.map(([s, r]) => loadShard(s, r)));

  /* ---------- explorer state ---------- */
  const DEF = {sec: 'res', topic: 'res:Secondary Energy Use and GHG Emissions by End-Use', block: 'Energy Use by End-Use|PJ',
               items: ['Space Heating', 'Water Heating', 'Appliances', 'Lighting', 'Space Cooling'], regions: ['ca'],
               chart: 'area', split: 'none', transform: 'value', per: '', combine: 'none', y0: Y[0], y1: LAST, base: 2005, year: LAST, trend: false, shared: true, hl: ''};
  let S = clone(DEF);
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  const PRESETS = [
    {label: 'Homes by end use, Canada', s: {}},
    {label: 'Industry by industry: Alberta', s: {sec: 'agg', topic: 'agg:Secondary Energy Use and GHG Emissions by Industry', block: 'Energy Use by Industry|PJ', items: null, regions: ['ab'], chart: 'area'}},
    {label: 'Space heating per m², all provinces', s: {sec: 'res', topic: 'res:Space Heating Secondary Energy Use and GHG Emissions by Energy Source', block: 'Totals and indicators|PJ', items: ['Total Space Heating Energy Use'], regions: PROV,
      per: 'res:Space Heating Secondary Energy Use and GHG Emissions by Energy Source||Totals and indicators|million m2||Total Floor Space', chart: 'rank'}},
    {label: 'Heating systems in Quebec homes', s: {sec: 'res', topic: 'res:Space Heating Secondary Energy Use by System Type', block: 'Energy Use by System Type|PJ', items: null, regions: ['qc'], chart: 'area'}},
    {label: 'Cars vs passenger light trucks', s: {sec: 'tran', topic: 'tran:Secondary Energy Use by Transportation Mode', block: 'Energy Use by Transportation Mode|PJ', items: ['Cars', 'Passenger Light Trucks'], regions: M.SEVEN, chart: 'line', split: 'region'}},
    {label: 'Oil and gas extraction fuels: AB, SK, BC', s: {sec: 'agg', topic: 'agg:Mining, Quarrying, Oil and Gas Extraction Secondary Energy Use and GHG Emissions', block: 'Energy Use by Energy Source|PJ', items: ['Natural Gas', 'Electricity', 'Diesel Fuel Oil, Light Fuel Oil and Kerosene'], regions: ['ab', 'sk', 'bct'], chart: 'line', split: 'region'}},
    {label: 'Offices by end use, Ontario', s: {sec: 'com', topic: 'com:Offices Secondary Energy Use and GHG Emissions by End Use', block: 'Energy Use by End Use|PJ', items: null, regions: ['on'], chart: 'bars'}},
    {label: 'Weather-normalised home energy', s: {sec: 'res', topic: 'res:Secondary Energy Use and GHG Emissions by Energy Source', block: 'Totals and indicators|PJ', items: ['Total Energy Use'], regions: ['ca'],
      per: 'res:Secondary Energy Use and GHG Emissions by Energy Source||Totals and indicators|-||Heating Degree-Day Index', chart: 'line', trend: true}},
    {label: 'Emissions change by region, heat map', s: {sec: 'all', topic: 'all:Secondary energy use and GHG emissions by sector', block: 'GHG emissions excluding electricity|Mt of CO2e', items: ['Total, all sectors shown'], regions: M.SEVEN, chart: 'heat', transform: 'pct'}},
    {label: 'Truck GHG by region (sum = Canada)', s: {sec: 'tran', topic: 'tran:Truck Secondary Energy Use and GHG Emissions by Truck Type', block: 'GHG Emissions by Truck Type (excl. electricity)|Mt of CO2e', items: null, regions: M.SEVEN, chart: 'line', combine: 'regions'}},
  ];

  /* ---------- URL hash ---------- */
  let used = false;
  for (const ev of ['click', 'change', 'input', 'keydown']) window.addEventListener(ev, e => { if (e.target.closest && e.target.closest('#explorer')) used = true; }, true);
  function writeHash() {
    if (!used) return;
    const q = new URLSearchParams();
    q.set('tab', currentTab);
    if (currentTab === 'explore') {
      q.set('s', S.sec); q.set('t', S.topic); q.set('b', S.block); q.set('i', S.items.join('~')); q.set('r', S.regions.join('~'));
      q.set('c', S.chart); q.set('x', S.transform); q.set('sp', S.split); q.set('m', S.combine); if (S.per) q.set('p', S.per);
      q.set('y0', S.y0); q.set('y1', S.y1); q.set('base', S.base); q.set('yr', S.year); if (S.trend) q.set('tr', '1'); if (S.shared === false) q.set('sh', '0'); if (S.hl) q.set('hl', S.hl);
    } else if (currentTab === 'profile') { q.set('pr', $('pf-reg').value); q.set('py', $('pf-year').value); q.set('pb', $('pf-base').value); q.set('pm', $('pf-measure').value); }
    try { history.replaceState(null, '', location.href.split('#')[0] + '#' + q.toString()); } catch (e) { /* a failed link update must not stop rendering */ }
  }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.has('tab')) return 'explore';
    if (q.get('tab') === 'explore' && q.has('t') && M.topic[q.get('t')]) {
      S = Object.assign(clone(DEF), {
        sec: q.get('s'), topic: q.get('t'), block: q.get('b'), items: (q.get('i') || '').split('~').filter(Boolean),
        regions: (q.get('r') || 'ca').split('~').filter(Boolean), chart: q.get('c') || 'line', transform: q.get('x') || 'value',
        split: q.get('sp') || 'none', combine: q.get('m') || 'none', per: q.get('p') || '', y0: +q.get('y0') || Y[0], y1: +q.get('y1') || LAST,
        base: +q.get('base') || 2005, year: +q.get('yr') || LAST, trend: q.get('tr') === '1', shared: q.get('sh') !== '0', hl: q.get('hl') || ''});
    }
    if (q.get('tab') === 'profile') {
      ['pr', 'py', 'pb', 'pm'].forEach((k, j) => { if (q.get(k)) $(['pf-reg', 'pf-year', 'pf-base', 'pf-measure'][j]).value = q.get(k); });
    }
    return q.get('tab');
  }

  /* ---------- tabs ---------- */
  let currentTab = 'explore';
  const TABS = ['explore', 'profile', 'transition'];
  function showTab(name) {
    currentTab = name;
    TABS.forEach(t => {
      const b = $('tab-' + t), p = $('p-' + t), on = t === name;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; p.hidden = !on;
    });
    writeHash();
    return name === 'explore' ? refreshExplore() : name === 'profile' ? renderProfile() : renderTransition(true);
  }
  TABS.forEach((t, k) => {
    const b = $('tab-' + t);
    b.addEventListener('click', () => showTab(t));
    b.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        const n = TABS[(k + (ev.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        $('tab-' + n).focus(); showTab(n);
      }
    });
  });

  /* ===================================================== EXPLORE ===================================================== */
  const yearOpts = (sel, val) => { sel.innerHTML = Y.map(y => `<option value="${y}"${y === +val ? ' selected' : ''}>${y}</option>`).join(''); };
  function fillStatic() {
    $('sec').innerHTML = M.cat.sectors.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    $('presets').innerHTML = PRESETS.map((p, k) => `<button type="button" class="btn" data-preset="${k}">${esc(p.label)}</button>`).join('');
    ['y0', 'y1', 'base', 'year'].forEach(id => yearOpts($(id), S[id === 'year' ? 'year' : id]));
  }
  /* shorter table names: drop the boilerplate NRCan repeats in almost every title */
  const shortTopic = n => n
    .replace(/^Secondary Energy Use and GHG Emissions by /, 'Energy and GHG by ')
    .replace(/ Secondary Energy Use and GHG Emissions by /, ': energy and GHG by ')
    .replace(/ Secondary Energy Use and GHG Emissions$/, ': energy and GHG')
    .replace(/ Secondary Energy Use, GHG Emissions and /, ': energy, GHG and ')
    .replace(/^Secondary Energy Use by /, 'Energy by ')
    .replace(/ Secondary Energy Use by /, ': energy by ')
    .replace(/ GHG Emissions by /, ': GHG by ')
    .replace(/ - Excluding Electricity-Related Emissions$/, ' (excl. electricity)');
  function fillTopics() {
    const sec = M.sector[S.sec], q = $('tq').value.trim().toLowerCase();
    const list = sec.topics.filter(t => !q || t.name.toLowerCase().includes(q) || t.blocks.some(b => b.items.some(i => i[0].toLowerCase().includes(q))));
    $('topic').innerHTML = list.map(t => {
      const n = t.regions.length;
      return `<label title="${esc(t.name)}"><input type="radio" name="topic" value="${esc(t.id)}"${t.id === S.topic ? ' checked' : ''}>
        <span>${esc(shortTopic(t.name))} <small>· ${n === 1 ? esc(M.regionName[t.regions[0]]) + ' only' : n + ' regions'}</small></span></label>`;
    }).join('') || '<p class="sub">No table matches.</p>';
    $('tcount').textContent = `(${list.length} of ${sec.topics.length})`;
    const sel = $('topic').querySelector('input:checked');
    if (sel) sel.closest('label').scrollIntoView({block: 'nearest'});
  }
  function blockLabel(b) { return `${b.s} (${M.unitLabel(b.u)})`; }
  function fillBlocks() {
    const t = M.topic[S.topic];
    $('block').innerHTML = t.blocks.map(b => `<option value="${esc(b.id)}"${b.id === S.block ? ' selected' : ''}>${esc(blockLabel(b))}</option>`).join('');
  }
  function defaultBlock(t) {
    return (t.blocks.find(b => b.u === 'PJ' && !b.s.startsWith('Totals')) || t.blocks.find(b => b.u === 'PJ') || t.blocks[0]).id;
  }
  function defaultItems(b) {
    const all = b.items.map(i => i[0]);
    if (b.s.startsWith('Totals')) return all.slice(0, 1);
    return all.slice(0, 8);
  }
  function fillItems() {
    const t = M.topic[S.topic], b = t.blockById[S.block], q = $('iq').value.trim().toLowerCase();
    $('items').innerHTML = b.items.filter(i => !q || i[0].toLowerCase().includes(q)).map(i => {
      const regs = b.itemRegions[i[0]], avail = S.regions.some(r => regs.includes(r));
      const der = b.derivedSet.has(i[0]) ? ' <small>(Canada derived)</small>' : '';
      return `<label class="${avail ? '' : 'na'}"><input type="checkbox" value="${esc(i[0])}"${S.items.includes(i[0]) ? ' checked' : ''}>
        <span>${esc(i[0])}${der}${avail ? '' : ' <small>(not in the selected regions)</small>'}</span></label>`;
    }).join('') || '<p class="sub">No rows match.</p>';
  }
  function fillRegions() {
    const t = M.topic[S.topic];
    $('regions').innerHTML = M.cat.regions.map(r => {
      const ok = t.regions.includes(r.id);
      return `<label class="${ok ? '' : 'na'}"><input type="checkbox" value="${r.id}"${S.regions.includes(r.id) ? ' checked' : ''}${ok ? '' : ' disabled'}>
        <span>${esc(r.name)}${ok ? '' : ' <small>(not in this table)</small>'}</span></label>`;
    }).join('');
  }
  function fillPer() {
    const t = M.topic[S.topic], dens = M.denominators(t);
    if (S.per && !dens.some(d => d.key === S.per)) S.per = '';
    $('per').innerHTML = '<option value="">Nothing (values as published)</option>' + dens.map(d =>
      `<option value="${esc(d.key)}"${d.key === S.per ? ' selected' : ''}>${esc(d.label)} (${esc(M.unitLabel(d.unit))})${d.tid !== t.id ? ' · sector summary' : ''}</option>`).join('');
  }
  function syncControls() {
    $('sec').value = S.sec;
    fillTopics(); fillBlocks(); fillRegions(); fillItems(); fillPer();
    $('transform').value = S.transform; $('combine').value = S.combine; $('split').value = S.split;
    $('y0').value = S.y0; $('y1').value = S.y1; $('base').value = S.base; $('year').value = S.year; $('trend').checked = S.trend; $('shared').checked = S.shared !== false;
    document.querySelectorAll('#chart button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.chart === S.chart)));
  }
  function setTopic(id, keepItems) {
    const t = M.topic[id]; if (!t) return;
    S.topic = id; S.sec = t.sec;
    if (!t.blockById[S.block]) S.block = defaultBlock(t);
    const b = t.blockById[S.block];
    if (!keepItems || !S.items.some(i => b.itemRegions[i])) S.items = defaultItems(b);
    S.items = S.items.filter(i => b.itemRegions[i]);
    S.regions = S.regions.filter(r => t.regions.includes(r));
    if (!S.regions.length) S.regions = [t.regions.includes('ca') ? 'ca' : t.regions[0]];
    S.hl = '';
  }
  async function refreshExplore() {
    syncControls();
    const t = M.topic[S.topic];
    const pairs = S.regions.map(r => [t.sec, r]);
    if (S.per) { const dt = M.topic[S.per.split('||')[0]]; if (dt) S.regions.forEach(r => pairs.push([dt.sec, r])); }
    if (pairs.some(([s, r]) => !M.hasShard(s, r))) $('x-chart').innerHTML = '<p class="loading">Loading data…</p>';
    await loadMany(pairs);
    fillItems();
    renderExplore();
  }

  /* source, NRCan's complete table titles, who did the calculations, and the non-commercial notice */
  function viewCitation() {
    return ['Source: ' + M.sourceCitation(), 'Tables: ' + M.viewTables(S, lastRes ? lastRes.series : []).join('; ') + '.',
            `Chart and calculations: ChemProcessEng, ${M.PAGE}.`, M.NOTICE];
  }
  /* the same for results that use many tables (region profile and transition) */
  function citationFor(uses, derivedIds, what) {
    return ['Source: ' + M.sourceCitation(), 'Tables: ' + M.tablesUsed(uses, derivedIds).join('; ') + '.', `${what}: ChemProcessEng, not NRCan, ${M.PAGE}.`, M.NOTICE];
  }
  const csvCell = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  let lastRes = null;
  function renderExplore() {
    const t = M.topic[S.topic], b = t.blockById[S.block];
    const res = M.buildSeries(S);
    lastRes = res;
    const regs = S.regions.map(r => M.regionName[r]);
    const transformName = $('transform').selectedOptions[0].textContent;
    const what = b.s.startsWith('Totals') ? (S.items.length === 1 ? S.items[0] : S.items.length + ' indicators') : b.s;
    const perParts = S.per ? S.per.split('||') : null;
    const perBlock = perParts && M.topic[perParts[0]] && M.topic[perParts[0]].blockById[perParts[1]];
    const perTxt = perParts ? (perBlock && perBlock.u === '-' ? ', weather-normalised' : ' per ' + M.denomNoun(perParts[2], perBlock ? perBlock.u : '')) : '';
    $('x-title').textContent = `${what}${perTxt}: ${regs.length > 3 ? regs.length + ' regions' : regs.join(', ')}`;
    $('x-sub').textContent = `${M.sector[t.sec].name} · ${t.name} · ${res.unit} · ${Y[res.i0]}–${Y[res.i1]}${S.transform !== 'value' ? ' · ' + transformName : ''}`;
    const notes = res.notes.slice();
    if (res.series.some(s => s.derived)) notes.push('Canada values marked "derived" are the sum of the seven regions (NRCan publishes the national series only including electricity-related emissions).');
    if (S.combine !== 'regions' && S.chart !== 'line' && S.chart !== 'rank' && S.chart !== 'heat' && S.regions.length > 1 && S.split === 'none') notes.push('Stacked charts show one region each: one panel per region below.');
    if ((S.chart === 'area' || S.chart === 'bars') && !['value', 'share'].includes(S.transform)) notes.push('Stacking only makes sense for values or shares; lines are shown instead.');
    if (S.trend && !(S.chart === 'line' && ['value'].includes(S.transform))) notes.push('The trend line is drawn on line charts of values (optionally divided by an activity).');
    $('x-notes').innerHTML = notes.map(n => `<li>${esc(n)}</li>`).join('');
    drawExplore(res);
    // insights
    const ins = M.insights(res);
    if (S.trend && S.chart === 'line' && S.transform === 'value') {
      (res.series.length <= 4 ? res.series : res.series.filter(s => s.key === S.hl)).forEach(s => {
        const st = M.stats(s.level, res.i0, res.i1);
        if (st && st.fit) ins.push(`${s.label}: if the ${st.y0}–${st.y1} straight-line trend continued, about ${fmt(st.fit.fit(2030))} in 2030 (95% band ±${fmt(M.predInterval(st.fit, 2030))}); a description of the past, not a forecast.`);
      });
    }
    $('x-ins').innerHTML = ins.map(x => `<li>${esc(x)}</li>`).join('') || '<li>Select at least one row and one region.</li>';
    // statistics
    $('x-win').textContent = `${Y[res.i0]}–${Y[res.i1]}, ${res.levelUnit}`;
    const rows = res.series.map(s => ({s, st: M.stats(s.level, res.i0, res.i1)})).filter(x => x.st);
    $('x-stats').innerHTML = '<thead><tr><th scope="col">Series</th><th scope="col">First</th><th scope="col">Last</th><th scope="col">Change</th><th scope="col">% change</th><th scope="col">Per year (CAGR)</th><th scope="col">Low (year)</th><th scope="col">Peak (year)</th><th scope="col">Trend per year</th><th scope="col">R²</th></tr></thead><tbody>' +
      rows.map(({s, st}) => `<tr><td>${esc(s.label)}${s.derived ? ' <small>(derived)</small>' : ''}</td><td>${fmt(st.v0)} <small>(${st.y0})</small></td><td>${fmt(st.v1)} <small>(${st.y1})</small></td><td>${sgn(st.diff, Math.abs(st.diff) < 10 ? 2 : 1)}</td><td>${isFinite(st.pct) ? sgn(st.pct, 1) + '%' : 'n.a.'}</td><td>${isFinite(st.cagr) ? sgn(st.cagr, 2) + '%' : 'n.a.'}</td><td>${fmt(st.min[1])} <small>(${st.min[0]})</small></td><td>${fmt(st.max[1])} <small>(${st.max[0]})</small></td><td>${isFinite(st.slope) ? sgn(st.slope, Math.abs(st.slope) < 1 ? 3 : 2) : 'n.a.'}</td><td>${isFinite(st.r2) ? st.r2.toFixed(2) : 'n.a.'}</td></tr>`).join('') + '</tbody>';
    // data table
    const yrs = []; for (let i = res.i0; i <= res.i1; i++) yrs.push(i);
    $('x-data').innerHTML = `<thead><tr><th scope="col">Year</th>${res.series.map(s => `<th scope="col">${esc(s.label)}</th>`).join('')}</tr></thead><tbody>` +
      yrs.map(i => `<tr><td>${Y[i]}</td>${res.series.map(s => `<td>${s.v[i] === null ? (s.flags[i] === 'X' ? 'X' : s.flags[i] || 'n.a.') : fmt(s.v[i])}</td>`).join('')}</tr>`).join('') + '</tbody>';
    // citation
    $('x-cite').textContent = viewCitation().join(' ');
    writeHash();
  }

  function drawExplore(res) {
    const host = $('x-chart'), legend = $('x-legend');
    host.className = 'chart'; legend.innerHTML = '';
    if (!res.series.length) { host.innerHTML = '<p class="loading">Nothing to plot: choose rows and regions that this table covers.</p>'; return; }
    const base = {years: Y, i0: res.i0, i1: res.i1, unit: res.unit, label: $('x-title').textContent};
    const stackable = ['value', 'share'].includes(S.transform);
    let chart = S.chart;
    if ((chart === 'area' || chart === 'bars') && !stackable) chart = 'line';
    const groupsBy = key => {
      const g = new Map();
      res.series.forEach(s => { const k = s[key]; if (!g.has(k)) g.set(k, []); g.get(k).push(s); });
      return g;
    };
    if (chart === 'heat') {
      host.classList.add('heat');
      C.heat(host, Object.assign({series: res.series, diverging: ['diff', 'pct', 'yoy'].includes(S.transform)}, base));
      return;
    }
    if (chart === 'rank') {
      const i = Y.indexOf(+S.year);
      const multiR = new Set(res.series.map(s => s.region)).size > 1, multiI = new Set(res.series.map(s => s.item)).size > 1;
      let rows = res.series.map(s => ({label: multiR && multiI ? s.item : s.label, group: multiR && multiI ? (M.regionName[s.region] || 'Combined regions') : '',
        value: s.v[i], flag: s.flags[i], color: s.region === 'ca' && multiR && !multiI ? '#697694' : C.CAT[0],
        tip: s.flags[i] === 'partial' ? 'some parts missing' : ''}));
      if (!(multiR && multiI)) rows.sort((a, b) => (b.value === null ? -Infinity : b.value) - (a.value === null ? -Infinity : a.value));
      else {
        const items = [...new Set(res.series.map(s => s.item))];
        rows.forEach(r => { const k = items.indexOf(r.label); r.color = items.length <= 4 ? C.CAT[k] : (k === 0 ? C.CAT[0] : C.MUTED); });
      }
      C.bars(host, {rows, unit: res.unit, label: base.label, labelWidth: multiR && multiI ? 220 : 260});
      legend.innerHTML = `<span class="sub">Year ${S.year}${rows.some(r => r.color === '#697694') ? ' · Canada in grey-blue for reference' : ''}</span>`;
      return;
    }
    const split = S.split !== 'none' ? S.split : ((chart === 'area' || chart === 'bars') && new Set(res.series.map(s => s.region)).size > 1 ? 'region' : 'none');
    if (split !== 'none' && chart === 'line') {
      const g = groupsBy(split);
      const panels = [...g.entries()].map(([k, ss]) => ({title: split === 'region' ? (M.regionName[k] || 'Combined regions') : k,
        series: ss.map(s => Object.assign({}, s, {item: split === 'region' ? s.item : (M.regionName[s.region] || 'Combined')}))}));
      const legendNames = split === 'region' ? [...new Set(res.series.map(s => s.item))] : [...new Set(res.series.map(s => M.regionName[s.region] || 'Combined'))];
      C.multiples(host, Object.assign({panels, legend: legendNames, shared: S.shared !== false}, base));
      return;
    }
    if (split !== 'none') {           // stacked, one panel per group
      host.innerHTML = '';
      const g = groupsBy(split === 'item' ? 'item' : 'region');
      const wrap = document.createElement('div'); wrap.className = 'cx-multiples wide'; host.appendChild(wrap);
      g.forEach((ss, k) => {
        const box = document.createElement('div'); box.className = 'cx-panel';
        box.innerHTML = `<h4>${esc(split === 'item' ? k : (M.regionName[k] || 'Combined regions'))}</h4>`; wrap.appendChild(box);
        const div = document.createElement('div'); box.appendChild(div);
        C.stack(div, Object.assign({series: ss.map(s => Object.assign({}, s, {label: split === 'item' ? (M.regionName[s.region] || 'Combined') : s.item})), mode: chart, width: 640, height: 360}, base));
      });
      return;
    }
    if (chart === 'area' || chart === 'bars') {
      C.stack(host, Object.assign({series: res.series, mode: chart}, base));
      return;
    }
    // line chart
    let trend = null;
    if (S.trend && S.transform === 'value') {
      trend = {};
      const strong = res.series.length <= 4 ? res.series : res.series.filter(s => s.key === S.hl);
      strong.forEach(s => { const st = M.stats(s.level, res.i0, res.i1); if (st && st.fit) trend[s.key] = {fit: st.fit.fit, band: x => M.predInterval(st.fit, x)}; });
    }
    if (res.series.length > 4 && !res.series.some(s => s.key === S.hl)) {
      const lastv = s => { for (let i = res.i1; i >= res.i0; i--) if (s.v[i] !== null) return s.v[i]; return -Infinity; };
      S.hl = res.series.slice().sort((a, b) => lastv(b) - lastv(a))[0].key;
    }
    C.line(host, Object.assign({series: res.series, highlight: res.series.length > 4 ? S.hl : '', trend, baseYear: ['index', 'diff', 'pct'].includes(S.transform) ? S.base : null,
      zero: !['index'].includes(S.transform), onHighlight: k => { S.hl = k; renderExplore(); }}, base));
    if (res.series.length > 4) {
      legend.innerHTML = '<span class="sub">Highlight:</span>' + res.series.map(s => `<button type="button" data-hl="${esc(s.key)}" aria-pressed="${s.key === S.hl}"><span class="sw" style="background:${s.key === S.hl ? C.CAT[0] : C.MUTED}"></span>${esc(s.label)}</button>`).join('');
    }
  }

  /* explore events */
  $('sec').addEventListener('change', e => {
    S.sec = e.target.value; $('tq').value = '';
    const sec = M.sector[S.sec];
    const pref = sec.topics.find(t => t.regions.length > 1) || sec.topics[0];
    S.block = ''; setTopic(pref.id); refreshExplore();
  });
  $('tq').addEventListener('input', fillTopics);
  $('topic').addEventListener('change', e => { if (e.target.name !== 'topic') return; S.block = ''; setTopic(e.target.value); refreshExplore(); });
  $('block').addEventListener('change', e => { S.block = e.target.value; const b = M.topic[S.topic].blockById[S.block]; S.items = defaultItems(b); S.hl = ''; fillItems(); renderExplore(); });
  $('iq').addEventListener('input', fillItems);
  $('items').addEventListener('change', e => {
    if (e.target.type !== 'checkbox') return;
    const v = e.target.value;
    S.items = e.target.checked ? [...S.items, v] : S.items.filter(i => i !== v);
    const b = M.topic[S.topic].blockById[S.block];
    S.items = b.items.map(i => i[0]).filter(i => S.items.includes(i));   // keep table order
    renderExplore();
  });
  document.querySelectorAll('[data-items]').forEach(btn => btn.addEventListener('click', () => {
    const b = M.topic[S.topic].blockById[S.block], all = b.items.map(i => i[0]);
    const mode = btn.dataset.items;
    if (mode === 'all') S.items = all;
    else if (mode === 'none') S.items = [];
    else if (mode === 'nototal') S.items = all.filter(i => !/^Total/i.test(i));
    else if (mode === 'top5') {
      const yi = Y.indexOf(+S.year);
      const size = i => Math.max(...S.regions.map(r => { const v = M.raw(M.topic[S.topic].sec, r, S.topic, S.block, i); return v && M.isNum(v[yi]) ? Math.abs(v[yi]) : -1; }));
      S.items = all.filter(i => !/^Total/i.test(i)).sort((a, c) => size(c) - size(a)).slice(0, 5);
    }
    S.hl = ''; fillItems(); renderExplore();
  }));
  $('regions').addEventListener('change', async e => {
    if (e.target.type !== 'checkbox') return;
    const v = e.target.value;
    S.regions = e.target.checked ? [...S.regions, v] : S.regions.filter(r => r !== v);
    S.regions = M.cat.regions.map(r => r.id).filter(r => S.regions.includes(r));
    S.hl = '';
    await refreshExplore();
  });
  document.querySelectorAll('[data-regs]').forEach(btn => btn.addEventListener('click', () => {
    const t = M.topic[S.topic], m = btn.dataset.regs;
    S.regions = m === 'ca' ? ['ca'] : m === 'seven' ? M.SEVEN.slice() : m === 'prov' ? PROV.slice() : [];
    S.regions = S.regions.filter(r => t.regions.includes(r));
    if (m === 'prov' && !S.regions.length) S.regions = M.SEVEN.filter(r => t.regions.includes(r));
    S.hl = ''; refreshExplore();
  }));
  document.querySelectorAll('#chart button').forEach(btn => btn.addEventListener('click', () => {
    S.chart = btn.dataset.chart;
    document.querySelectorAll('#chart button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    renderExplore();
  }));
  [['transform', 'transform'], ['combine', 'combine'], ['split', 'split'], ['per', 'per']].forEach(([id, key]) => $(id).addEventListener('change', e => { S[key] = e.target.value; S.hl = ''; refreshExplore(); }));
  ['y0', 'y1', 'base', 'year'].forEach(id => $(id).addEventListener('change', e => {
    S[id] = +e.target.value;
    if (S.y0 > S.y1) { const tmp = S.y0; S.y0 = S.y1; S.y1 = tmp; $('y0').value = S.y0; $('y1').value = S.y1; }
    renderExplore();
  }));
  $('trend').addEventListener('change', e => { S.trend = e.target.checked; renderExplore(); });
  $('shared').addEventListener('change', e => { S.shared = e.target.checked; renderExplore(); });
  $('x-legend').addEventListener('click', e => { const b = e.target.closest('[data-hl]'); if (b) { S.hl = b.dataset.hl; renderExplore(); } });
  $('presets').addEventListener('click', e => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    const p = PRESETS[+b.dataset.preset];
    S = Object.assign(clone(DEF), clone(Object.assign({}, p.s, {items: p.s.items || []})));
    const t = M.topic[S.topic];
    if (!p.s.items) S.items = t.blockById[S.block].items.map(i => i[0]).filter(i => !/^Total/i.test(i));
    S.regions = S.regions.filter(r => t.regions.includes(r));
    $('tq').value = ''; $('iq').value = '';
    refreshExplore();
  });

  /* downloads */
  function exportSVG() {
    const svgs = [...$('x-chart').querySelectorAll('svg')];
    if (svgs.length === 1) return svgs[0];
    const NS = 'http://www.w3.org/2000/svg', cols = Math.min(3, svgs.length), pw = 320, ph = 210;
    const out = document.createElementNS(NS, 'svg');
    const rows = Math.ceil(svgs.length / cols);
    out.setAttribute('viewBox', `0 0 ${cols * pw} ${rows * ph}`);
    svgs.forEach((s, k) => {
      const g = s.cloneNode(true), vb = s.viewBox.baseVal, x = (k % cols) * pw, y = Math.floor(k / cols) * ph;
      const title = s.closest('.cx-panel') ? s.closest('.cx-panel').querySelector('h4').textContent : '';
      const tx = document.createElementNS(NS, 'text'); tx.setAttribute('x', x + 6); tx.setAttribute('y', y + 14); tx.setAttribute('font-size', 12); tx.setAttribute('font-weight', 600); tx.textContent = title; out.appendChild(tx);
      g.setAttribute('x', x); g.setAttribute('y', y + 18); g.setAttribute('width', pw - 10); g.setAttribute('height', (pw - 10) * vb.height / vb.width);
      out.appendChild(g);
    });
    return out;
  }
  const fname = ext => 'canada-energy-' + (S.topic.split(':')[1] || 'data').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 50) + '.' + ext;
  $('dl-svg').addEventListener('click', () => { const s = exportSVG(); if (s) C.download(fname('svg'), new Blob([C.svgFile(s, viewCitation()).text], {type: 'image/svg+xml'})); });
  $('dl-png').addEventListener('click', () => { const s = exportSVG(); if (s) C.png(s, fname('png'), viewCitation()); });
  $('dl-csv').addEventListener('click', () => {
    if (!lastRes) return;
    const t = M.topic[S.topic], b = t.blockById[S.block];
    const q = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [['region', 'sector', 'table', 'variable', 'row', 'year', 'value_shown', 'unit_shown', 'value_level', 'unit_level', 'flag', 'derived'].join(',')];
    lastRes.series.forEach(s => { for (let i = lastRes.i0; i <= lastRes.i1; i++) lines.push([M.regionName[s.region] || 'Combined regions', M.sector[t.sec].name, t.name, blockLabel(b), s.item, Y[i], s.v[i] === null ? '' : +s.v[i].toPrecision(8), lastRes.unit, s.level[i] === null ? '' : +s.level[i].toPrecision(8), lastRes.levelUnit, s.flags[i] || '', s.derived ? 'yes' : ''].map(q).join(',')); });
    lines.push('', ...viewCitation().map(q), q('NRCan terms and conditions: ' + M.cat.source.terms));
    if (location.protocol !== 'file:') lines.push(q('View: ' + location.href));      // a local address would reveal a folder path
    C.download(fname('csv'), new Blob([lines.join('\n')], {type: 'text/csv'}));
  });
  $('copy-link').addEventListener('click', async () => {
    writeHash();
    try { await navigator.clipboard.writeText(location.href); $('copy-link').textContent = 'Link copied'; } catch (e) { prompt('Copy this link:', location.href); }
    setTimeout(() => { $('copy-link').textContent = 'Copy link to this view'; }, 1800);
  });

  /* ===================================================== PROFILE ===================================================== */
  const PF_REGS = ['ca', ...M.SEVEN];
  const ALLT = 'all:Secondary energy use and GHG emissions by sector';
  const PF_SECTORS = [['Residential', 'res'], ['Commercial/Institutional', 'com'], ['Industrial', 'agg'], ['Transportation', 'tran'], ['Agriculture', 'agr']];
  const PF_ITEMS = {   // [sec, topic, energy block, ghg-excl block, prefix]
    res: ['res:Secondary Energy Use and GHG Emissions by End-Use', 'Energy Use by End-Use|PJ', 'GHG Emissions by End-Use (excl. electricity)|Mt of CO2e', 'Homes: '],
    com: ['com:Secondary Energy Use and GHG Emissions by End Use', 'Energy Use by End Use|PJ', 'GHG Emissions by End Use (excl. electricity)|Mt of CO2e', 'Commercial: '],
    agg: ['agg:Secondary Energy Use and GHG Emissions by Industry', 'Energy Use by Industry|PJ', 'GHG Emissions by Industry (excl. electricity)|Mt of CO2e', 'Industry: '],
    tran: [['tran:Secondary Energy Use by Transportation Mode', 'tran:GHG Emissions by Transportation Mode'], 'Energy Use by Transportation Mode|PJ', 'GHG Emissions by Transportation Mode (excl. electricity)|Mt of CO2e', 'Transport: '],
    agr: ['agr:Secondary Energy Use and GHG Emissions by End-Use and Energy Source', 'Energy Use by End-Use|PJ', 'GHG Emissions by End-Use (excl. electricity)|Mt of CO2e', 'Agriculture: '],
  };
  const FG = ['Electricity', 'Natural gas', 'Petroleum products', 'Biomass and biofuels', 'Other'];
  const FCOL = {'Electricity': '#12647e', 'Natural gas': '#4676bf', 'Petroleum products': '#ab6528', 'Biomass and biofuels': '#6d7c4d', 'Other': '#b1b5b9'};
  const fuelGroup = (f, sec) => {
    if (f === 'Electricity') return 'Electricity';
    if (f === 'Natural Gas') return 'Natural gas';
    if (/Wood|Pulping|Ethanol|Biodiesel/.test(f)) return 'Biomass and biofuels';
    if (/Coal|Coke|Steam|^Other/.test(f)) return 'Other';
    return 'Petroleum products';
  };
  function fillProfileControls() {
    $('pf-reg').innerHTML = PF_REGS.map(r => `<option value="${r}">${esc(M.regionName[r])}</option>`).join('');
    $('pf-reg').value = 'ab';
    yearOpts($('pf-year'), LAST); yearOpts($('pf-base'), 2005);
    $('tr-reg').innerHTML = T.REGIONS.map(r => `<option value="${r}">${esc(M.regionName[r])}</option>`).join('');
    $('tr-reg').value = 'ca';
    yearOpts($('tr-year'), LAST);
  }
  const getv = (sec, reg, tid, bid, lab, i) => { const v = M.raw(sec, reg, tid, bid, lab); return v && M.isNum(v[i]) ? v[i] : null; };
  function pfItems(reg, measure, yi, bi) {
    const out = [];
    Object.entries(PF_ITEMS).forEach(([sec, [tids, eb, gb, pre]]) => {
      const tE = Array.isArray(tids) ? tids[0] : tids, tG = Array.isArray(tids) ? tids[1] : tids;
      const tid = measure === 'energy' ? tE : tG, bid = measure === 'energy' ? eb : gb;
      const blk = M.store[M.shardId(sec, reg)] && M.store[M.shardId(sec, reg)][tid] && M.store[M.shardId(sec, reg)][tid][bid];
      if (!blk) return;
      Object.entries(blk).forEach(([lab, v]) => out.push({sec, label: pre + lab.replace('Mining, Quarrying, and Oil and Gas Extraction', 'Mining, oil and gas extraction').replace(' Energy Use', ''),
        v: M.isNum(v[yi]) ? v[yi] : null, b: M.isNum(v[bi]) ? v[bi] : null, tid, bid, item: lab}));
    });
    return out;
  }
  function stackFromAll(reg, bid) {
    const blk = M.store[M.shardId('all', reg)][ALLT][bid];
    return PF_SECTORS.filter(([n]) => blk[n]).map(([n, sec]) => ({key: sec, label: n.replace('Commercial/Institutional', 'Commercial'), item: n, region: reg, v: blk[n].map(x => (M.isNum(x) ? x : null)), flags: blk[n].map(() => null)}));
  }
  async function renderProfile() {
    const reg = $('pf-reg').value, yi = Y.indexOf(+$('pf-year').value), bi = Y.indexOf(+$('pf-base').value), measure = $('pf-measure').value;
    const yr = Y[yi], by = Y[bi], rn = M.regionName[reg];
    await loadMany(['all', 'res', 'com', 'agg', 'tran', 'agr'].flatMap(s => [[s, reg], [s, 'ca']]));
    const allR = M.store[M.shardId('all', reg)][ALLT], allC = M.store[M.shardId('all', 'ca')][ALLT];
    const E = allR['Energy use|PJ']['Total, all sectors shown'], G = allR['GHG emissions excluding electricity|Mt of CO2e']['Total, all sectors shown'];
    const Ec = allC['Energy use|PJ']['Total, all sectors shown'], Gc = allC['GHG emissions excluding electricity|Mt of CO2e']['Total, all sectors shown'];
    const secE = PF_SECTORS.map(([n, s]) => ({n, s, v: (allR['Energy use|PJ'][n] || [])[yi] || 0})).sort((a, b) => b.v - a.v);
    const items = pfItems(reg, measure, yi, bi).filter(x => x.v !== null);
    const movers = items.filter(x => x.b !== null).map(x => Object.assign({}, x, {d: x.v - x.b})).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    const up = movers.filter(x => x.d > 0)[0];
    $('pf-kpis').innerHTML = [
      ['Total end-use energy, ' + yr, fmt(E[yi], 0), 'PJ', `${sgn(M.isNum(E[bi]) ? (E[yi] / E[bi] - 1) * 100 : NaN, 1)}% vs ${by}${reg !== 'ca' ? ` · ${fmt(E[yi] / Ec[yi] * 100, 1)}% of Canada` : ''}`],
      ['GHG excl. electricity, ' + yr, fmt(G[yi], 1), 'Mt', `${sgn((G[yi] / G[bi] - 1) * 100, 1)}% vs ${by}${reg !== 'ca' ? ` · ${fmt(G[yi] / Gc[yi] * 100, 1)}% of Canada` : ''}`],
      ['Largest sector by energy', esc(secE[0].n.replace('Commercial/Institutional', 'Commercial')), '', `${fmt(secE[0].v / E[yi] * 100, 1)}% of ${poss(rn)} end-use energy`],
      ['Biggest increase since ' + by, up ? esc(up.label.replace(/^[^:]+: /, '')) : 'none', '', up ? `${sgn(up.d, 1)} ${measure === 'energy' ? 'PJ' : 'Mt'} (${up.label.split(':')[0]})` : ''],
    ].map(([l, v, u, c]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v} <small>${u}</small></div><div class="cmp">${c}</div></div>`).join('');
    // P1, P2
    const unit = measure === 'energy' ? 'PJ' : 'Mt CO₂e', data = [], itemTables = items.map(x => x.tid);
    const uses = itemTables.map(id => [id, [reg]]).concat([...M.SUMMARY_TABLES.energy, ...M.SUMMARY_TABLES.ghg].map(id => [id, [reg, 'ca']]));
    const put = (fig, item, year, value, u, note = '') => data.push([fig, item, year, value, u, note]);
    [[1, 'Energy use|PJ', 'PJ'], [2, 'GHG emissions excluding electricity|Mt of CO2e', 'Mt CO₂e']].forEach(([fig, bid, u]) =>
      stackFromAll(reg, bid).forEach(s => Y.forEach((y, i) => put(fig, s.label, y, s.v[i], u))));
    const base = {years: Y, i0: 0, i1: Y.length - 1};
    C.stack($('pf-c1'), Object.assign({series: stackFromAll(reg, 'Energy use|PJ'), unit: 'PJ', mode: 'area', width: 640, height: 340}, base));
    C.stack($('pf-c2'), Object.assign({series: stackFromAll(reg, 'GHG emissions excluding electricity|Mt of CO2e'), unit: 'Mt CO₂e', mode: 'area', width: 640, height: 340}, base));
    $('pf-t1').textContent = `${secE[0].n.replace('Commercial/Institutional', 'Commercial')} uses ${fmt(secE[0].v / E[yi] * 100, 0)}% of ${poss(rn)} end-use energy`;
    const secG = PF_SECTORS.map(([n]) => ({n, v: (allR['GHG emissions excluding electricity|Mt of CO2e'][n] || [])[yi] || 0})).sort((a, b) => b.v - a.v);
    $('pf-t2').textContent = `${secG[0].n.replace('Commercial/Institutional', 'Commercial')} emits ${fmt(secG[0].v / G[yi] * 100, 0)}% of the region's direct emissions`;
    // P3 top items
    const top = items.slice().sort((a, b) => b.v - a.v).slice(0, 15);
    top.forEach(x => { put(3, x.label, by, x.b, unit); put(3, x.label, yr, x.v, unit); });
    C.bars($('pf-c3'), {rows: top.map(x => ({label: x.label, value: x.v, color: SEC_COL[x.sec], note: x.b ? `(${sgn((x.v / x.b - 1) * 100)}%)` : '', tip: `${by}: ${fmt(x.b)}`})), unit, width: 640, labelWidth: 250});
    $('pf-t3').textContent = top.length ? `${top[0].label} is the largest single use in ${yr}` : 'No breakdown available';
    // P4 fuel mix
    drawFuelMix($('pf-c4'), reg, yi, bi).forEach(r => FG.forEach(f => put(4, `${r.name}: ${f}`, r.year, r.g[f], 'PJ', r.tot ? fmt(r.g[f] / r.tot * 100, 1) + '% of the sector' : '')));
    $('pf-t4').textContent = `How each sector in ${rn} was supplied in ${yr}`;
    // P5 intensity vs Canada
    if (reg === 'ca') { $('pf-c5').innerHTML = '<p class="loading">Choose a region to compare it with Canada.</p>'; $('pf-t5').textContent = 'Comparison with Canada'; }
    else {
      const R1 = 'res:Secondary Energy Use and GHG Emissions by Energy Source', COM = 'com:Secondary Energy Use and GHG Emissions by Energy Source';
      const metrics = [
        ['Homes: energy per household', 'res', R1, 'Totals and indicators|GJ/household', 'Energy Intensity', 'GJ'],
        ['Homes: energy per m²', 'res', R1, 'Totals and indicators|GJ/m2', 'Energy Intensity', 'GJ/m²'],
        ['Homes: space heating per m²', 'res', 'res:Space Heating Secondary Energy Use and GHG Emissions by Energy Source', 'Totals and indicators|GJ/m2', 'Energy Intensity', 'GJ/m²'],
        ['Commercial: energy per m²', 'com', COM, 'Totals and indicators|GJ/m2', 'Energy Intensity', 'GJ/m²'],
        ['Cars: energy per passenger-km', 'tran', 'tran:Car Secondary Energy Use and GHG Emissions by Energy Source', 'Totals and indicators|MJ/Pkm', 'Energy Intensity', 'MJ'],
        ['Passenger light trucks: energy per passenger-km', 'tran', 'tran:Passenger Light Truck Secondary Energy Use and GHG Emissions by Energy Source', 'Totals and indicators|MJ/Pkm', 'Energy Intensity', 'MJ'],
        ['Freight light trucks: energy per tonne-km', 'tran', 'tran:Freight Light Truck Secondary Energy Use and GHG Emissions by Energy Source', 'Totals and indicators|MJ/Tkm', 'Energy Intensity', 'MJ'],
      ];
      const rows = [];
      metrics.forEach(([l, s, tid, bid, lab, u]) => {
        const a = getv(s, reg, tid, bid, lab, yi), c = getv(s, 'ca', tid, bid, lab, yi);
        if (a !== null && c) rows.push({label: l, value: (a / c - 1) * 100, color: a < c ? '#3a8db5' : '#ab6528', tip: `${rn}: ${fmt(a)} ${u}<br>Canada: ${fmt(c)} ${u}`});
      });
      PF_SECTORS.forEach(([n]) => {
        const e1 = (allR['Energy use|PJ'][n] || [])[yi], g1 = (allR['GHG emissions excluding electricity|Mt of CO2e'][n] || [])[yi];
        const e0 = (allC['Energy use|PJ'][n] || [])[yi], g0 = (allC['GHG emissions excluding electricity|Mt of CO2e'][n] || [])[yi];
        if (e1 && g1 !== undefined && e0 && g0) { const a = g1 / e1 * 1000, c = g0 / e0 * 1000; rows.push({label: `${n.replace('Commercial/Institutional', 'Commercial')}: direct GHG per TJ`, value: (a / c - 1) * 100, color: a < c ? '#3a8db5' : '#ab6528', tip: `${rn}: ${fmt(a)} t/TJ<br>Canada: ${fmt(c)} t/TJ`}); }
      });
      uses.push(...metrics.map(x => [x[2], [reg, 'ca']]));
      rows.forEach(x => put(5, x.label, yr, x.value, '% vs Canada', x.tip.replace('<br>', '; ')));
      C.bars($('pf-c5'), {rows, unit: '% vs Canada', width: 640, labelWidth: 300, valueFmt: v => sgn(v, 0) + '%'});
      const best = rows.slice().sort((a, b) => a.value - b.value)[0], worst = rows.slice().sort((a, b) => b.value - a.value)[0];
      $('pf-t5').textContent = !rows.length ? 'Comparison with Canada'
        : worst.value >= 5 ? `Furthest above Canada: ${worst.label} (${sgn(worst.value, 0)}%)`
        : `At or below Canada on every measure; furthest below: ${best.label} (${sgn(best.value, 0)}%)`;
    }
    // P6 movers
    const mv = movers.slice(0, 12).sort((a, b) => b.d - a.d);
    C.bars($('pf-c6'), {rows: mv.map(x => ({label: x.label, value: x.d, color: x.d >= 0 ? '#ab6528' : '#3a8db5', note: x.b ? `(${sgn((x.v / x.b - 1) * 100)}%)` : '', tip: `${by}: ${fmt(x.b)} → ${yr}: ${fmt(x.v)}`})), unit: `change, ${unit}`, width: 640, labelWidth: 250, valueFmt: v => sgn(v, 1)});
    mv.forEach(x => put(6, x.label, `${by}–${yr}`, x.d, unit + ' change'));
    $('pf-data').innerHTML = '<thead><tr>' + ['Figure', 'Item', 'Year', 'Value', 'Unit', 'Note'].map(h => `<th scope="col">${h}</th>`).join('') + '</tr></thead><tbody>' +
      data.map(r => '<tr>' + r.map((v, k) => `<td>${k === 3 ? (unitIsPct(r) ? sgn(v, 1) : fmt(v)) : esc(v)}</td>`).join('') + '</tr>').join('') + '</tbody>';
    const cite = citationFor(uses, reg === 'ca' && measure === 'ghg' ? itemTables : [], 'Charts, rankings and comparisons');
    $('pf-cite').textContent = cite.join(' ');
    lastProfile = {name: `${reg}-${yr}`, rn, data, cite};
    $('pf-t6').textContent = mv.length ? `Since ${by}: ${mv[0].label.replace(/^[^:]+: /, '')} rose most, ${mv[mv.length - 1].label.replace(/^[^:]+: /, '')} fell most` : '';
    writeHash();
  }
  let lastProfile = null;
  const unitIsPct = r => r[4] === '% vs Canada' || / change$/.test(r[4]);
  $('pf-csv').addEventListener('click', () => {
    if (!lastProfile) return;
    const {name, rn, data, cite} = lastProfile, num = v => (M.isNum(v) ? +v.toPrecision(8) : v);
    const lines = [['region', 'figure', 'item', 'year', 'value', 'unit', 'note'], ...data.map(r => [rn, ...r.map(num)])].map(r => r.map(csvCell).join(','));
    C.download(`canada-energy-profile-${name}.csv`, new Blob([[...lines, '', ...cite.map(csvCell), csvCell('NRCan terms and conditions: ' + M.cat.source.terms)].join('\n')], {type: 'text/csv'}));
  });
  function drawFuelMix(host, reg, yi, bi) {
    const NS = 'http://www.w3.org/2000/svg', W = 640, rowH = 26, m = {l: 150, r: 20, t: 10};
    const rows = [];
    PF_SECTORS.forEach(([n, sec]) => {
      const tid = T.SUMMARY[sec], blk = M.store[M.shardId(sec, reg)] && M.store[M.shardId(sec, reg)][tid] && M.store[M.shardId(sec, reg)][tid]['Energy Use by Energy Source|PJ'];
      if (!blk) return;
      [bi, yi].forEach(i => {
        const g = {}; FG.forEach(f => { g[f] = 0; });
        Object.entries(blk).forEach(([f, v]) => { if (M.isNum(v[i])) g[fuelGroup(f, sec)] += v[i]; });
        const tot = Object.values(g).reduce((a, x) => a + x, 0);
        rows.push({label: `${n.replace('Commercial/Institutional', 'Commercial')} ${Y[i]}`, name: n, year: Y[i], g, tot, strong: i === yi});
      });
    });
    const H = m.t + rows.length * rowH + 50;
    host.innerHTML = '';
    const svg = C.el('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Fuel mix by sector', xmlns: NS}, host);
    const x = v => m.l + v * (W - m.l - m.r);
    rows.forEach((r, k) => {
      const yy = m.t + k * rowH + (Math.floor(k / 2) * 6);
      C.el('text', {x: m.l - 8, y: yy + rowH / 2 + 3, 'text-anchor': 'end', 'font-size': 11.5, fill: r.strong ? '#000' : '#5f646a', 'font-weight': r.strong ? 600 : 400}, svg, r.label);
      let acc = 0;
      FG.forEach(f => {
        const sh = r.tot ? r.g[f] / r.tot : 0; if (sh <= 0) return;
        const rect = C.el('rect', {x: x(acc), y: yy + 3, width: Math.max(0.5, x(acc + sh) - x(acc)), height: rowH - 8, fill: FCOL[f], 'fill-opacity': r.strong ? 1 : 0.6}, svg);
        if (sh >= 0.09) C.el('text', {x: x(acc + sh / 2), y: yy + rowH / 2 + 3, 'text-anchor': 'middle', 'font-size': 10.5, fill: f === 'Other' ? '#000' : '#fff'}, svg, Math.round(sh * 100) + '%');
        rect.addEventListener('mousemove', ev => C.tip(ev, `<b>${esc(r.label)}</b><br>${f}: ${fmt(r.g[f])} PJ (${fmt(sh * 100, 1)}%)`));
        rect.addEventListener('mouseleave', C.hide);
        acc += sh;
      });
    });
    let lx = m.l; const ly = H - 22;
    FG.forEach(f => { C.el('rect', {x: lx, y: ly, width: 10, height: 10, fill: FCOL[f]}, svg); C.el('text', {x: lx + 14, y: ly + 9, 'font-size': 11, fill: '#4d5459'}, svg, f); lx += 22 + f.length * 6; });
    return rows;
  }
  ['pf-reg', 'pf-year', 'pf-base', 'pf-measure'].forEach(id => $(id).addEventListener('change', renderProfile));
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    const reg = $('pf-reg').value;
    S = Object.assign(clone(DEF), {sec: 'all', topic: ALLT, block: b.dataset.open === 'p1' ? 'Energy use|PJ' : 'GHG emissions excluding electricity|Mt of CO2e',
      items: PF_SECTORS.map(p => p[0]), regions: [reg], chart: 'area'});
    showTab('explore');
  }));

  /* ===================================================== TRANSITION ===================================================== */
  const TS = T.defaults();
  function renderTransitionTable() {
    const groups = [...new Set(T.ROWS.map(r => r.group))];
    $('tr-table').innerHTML = '<thead><tr><th scope="col">End use</th><th scope="col">Fossil PJ</th><th scope="col">Mt CO₂e</th><th scope="col">t/TJ</th><th scope="col">% to electricity</th><th scope="col">% to hydrogen</th><th scope="col">% to bio-fuels</th><th scope="col">Net Mt cut</th></tr></thead><tbody>' +
      groups.map(g => `<tr class="grp"><td colspan="8">${g}</td></tr>` + T.ROWS.filter(r => r.group === g).map(r => {
        const s = TS.shares[r.id];
        const inp = k => `<input type="number" min="0" max="100" step="5" value="${s[k]}" data-row="${r.id}" data-k="${k}" aria-label="${esc(r.name)}: % to ${k === 'elec' ? 'electricity' : k === 'h2' ? 'hydrogen' : 'bio-fuels'}">`;
        return `<tr id="trr-${r.id}"><td>${esc(r.name)}</td><td class="pj"></td><td class="mt"></td><td class="ef"></td><td>${inp('elec')}</td><td>${inp('h2')}</td><td>${inp('bio')}</td><td class="net"></td></tr>`;
      }).join('')).join('') + '</tbody>';
    // technology assumptions
    let h = '<div class="h">End use</div><div class="h">Electricity</div><div class="h">Hydrogen</div><div class="h">Bio-fuels</div>';
    Object.entries(T.TECH).forEach(([cls, tc]) => {
      h += `<div>${esc(tc.name)}</div>` + ['elec', 'h2', 'bio'].map(k => `<div><select data-cls="${cls}" data-k="${k}" aria-label="${esc(tc.name)} ${k}">${tc[k].map(([n, v]) => `<option value="${v}"${v === TS.tech[cls][k] ? ' selected' : ''}>${esc(n)} · ${v}</option>`).join('')}<option value="custom">Custom…</option></select>
        <input type="number" min="0.05" max="3" step="0.01" value="${TS.tech[cls][k]}" data-cls="${cls}" data-k="${k}" aria-label="${esc(tc.name)} ${k} relative efficiency" style="margin-top:3px"></div>`).join('');
    });
    $('tr-tech').innerHTML = h;
    $('tr-presets').innerHTML = Object.entries(T.PRESETS).map(([k, p]) => `<button type="button" class="btn" data-trp="${k}">${esc(p.label)}</button>`).join('');
  }
  async function renderTransition(rebuild) {
    const reg = $('tr-reg').value;
    if (rebuild) renderTransitionTable();
    await loadMany(T.SHARDS.map(s => [s, reg]));
    TS.year = +$('tr-year').value; TS.grid = +$('tr-grid').value || 0; TS.h2ef = +$('tr-h2').value || 0; TS.bioef = +$('tr-bio').value || 0;
    const out = T.run(reg, TS);
    const rn = M.regionName[reg];
    out.rows.forEach(r => {
      const tr = $('trr-' + r.id); if (!tr) return;
      tr.querySelector('.pj').textContent = fmt(r.fossilPJ);
      tr.querySelector('.mt').textContent = fmt(r.fossilMt);
      tr.querySelector('.ef').textContent = isFinite(r.ef) ? fmt(r.ef, 0) : '–';
      tr.querySelector('.net').textContent = r.replaced ? sgn(r.net, 2) : '';
    });
    T.ROWS.forEach(r => { if (!out.rows.some(x => x.id === r.id)) { const tr = $('trr-' + r.id); if (tr) tr.querySelector('.pj').textContent = 'n.a.'; } });
    const pctE = out.elecNow ? out.newElec / out.elecNow * 100 : NaN;
    $('tr-kpis').innerHTML = [
      ['Fossil fuel replaced', fmt(out.dispPJ, 0), 'PJ', `${fmt(out.fossil0 ? out.dispPJ / out.fossil0 * 100 : 0, 1)}% of the ${fmt(out.fossil0, 0)} PJ of fossil fuel in these end uses`],
      ['New electricity demand', fmt(out.newElecTWh, 1), 'TWh/yr', `${fmt(out.newElec, 0)} PJ, ${isFinite(pctE) ? sgn(pctE, 0) + '%' : 'n.a.'} on today's ${fmt(out.elecNow * T.PJ_TO_TWH, 0)} TWh of end-use electricity`],
      ['Hydrogen demand', fmt(out.h2kt, 0), 'kt H₂/yr', `${fmt(out.newH2, 1)} PJ at ${T.H2_HHV} MJ/kg (HHV)`],
      ['Bio-fuels', fmt(out.newBio, 1), 'PJ/yr', `at ${TS.bioef} g CO₂e/MJ`],
      ['Net GHG reduction', fmt(out.net, 1), 'Mt CO₂e/yr', `${isFinite(out.regionGHG) ? fmt(out.net / out.regionGHG * 100, 1) + '% of ' + poss(rn) + ' ' + fmt(out.regionGHG, 1) + ' Mt (excl. electricity)' : ''}; new carriers add ${fmt(out.addGHG, 2)} Mt`],
    ].map(([l, v, u, c]) => `<div class="kpi"><div class="lab">${l}</div><div class="val">${v} <small>${u}</small></div><div class="cmp">${c}</div></div>`).join('');
    // chart 1: before/after by carrier
    drawCarriers($('tr-c1'), out);
    $('tr-t1').textContent = out.dispPJ ? `End-use energy falls from ${fmt(sumC(out, 'before'), 0)} to ${fmt(sumC(out, 'after'), 0)} PJ as fuels are replaced by more efficient carriers` : `${poss(rn)} end-use energy by carrier in ${TS.year}`;
    // chart 2: net reduction by row
    const rows = out.rows.filter(r => r.replaced > 0).sort((a, b) => b.net - a.net).slice(0, 16);
    if (rows.length) {
      C.bars($('tr-c2'), {rows: rows.map(r => ({label: r.name, value: r.net, color: r.net >= 0 ? '#12647e' : '#ab6528', tip: `Avoided ${fmt(r.avoided, 2)} Mt; new carriers emit ${fmt(r.add, 2)} Mt<br>Electricity ${fmt(r.newE, 1)} PJ · H₂ ${fmt(r.newH, 1)} PJ · bio ${fmt(r.newB, 1)} PJ`})), unit: 'Mt CO₂e/yr', width: 560, labelWidth: 230, valueFmt: v => fmt(v, 2)});
      $('tr-t2').textContent = `${rows[0].name} gives the largest cut: ${fmt(rows[0].net, 1)} Mt a year`;
    } else {
      const ranked = out.rows.slice().sort((a, b) => b.fossilMt - a.fossilMt).slice(0, 12);
      C.bars($('tr-c2'), {rows: ranked.map(r => ({label: r.name, value: r.fossilMt, color: '#b1b5b9'})), unit: 'Mt CO₂e/yr today', width: 560, labelWidth: 230, valueFmt: v => fmt(v, 1)});
      $('tr-t2').textContent = `Largest direct emitters in ${rn}: set shares in the table or pick a preset`;
    }
    $('tr-warn').innerHTML = out.warn.map(w => `<li>${esc(w)}</li>`).join('');
    const rowTables = T.ROWS.flatMap(r => [r.topic, r.minus]).concat(T.MODE_TOPICS).filter(Boolean);
    const cite = citationFor([...rowTables, ...M.SUMMARY_TABLES.energy, ...M.SUMMARY_TABLES.ghg].map(id => [id, [reg]]), reg === 'ca' ? rowTables : [], 'Transition calculations');
    $('tr-cite').textContent = [cite[0], 'The CSV lists every NRCan table used.', cite[2], cite[3]].join(' ');
    lastTransition = {reg, out, cite};
  }
  let lastTransition = null;
  const sumC = (out, k) => Object.values(out.sectors).reduce((a, s) => a + Object.values(s[k]).reduce((x, y) => x + y, 0), 0);
  function drawCarriers(host, out) {
    const NS = 'http://www.w3.org/2000/svg', KEYS = [['fossil', 'Fossil fuels', '#ab6528'], ['elec', 'Electricity', '#12647e'], ['h2', 'Hydrogen', '#4676bf'], ['bio', 'Bio-fuels and biomass', '#6d7c4d'], ['other', 'Steam and other', '#b1b5b9']];
    const secs = Object.keys(out.sectors);
    const max = Math.max(...secs.flatMap(s => ['before', 'after'].map(k => Object.values(out.sectors[s][k]).reduce((a, x) => a + Math.max(0, x || 0), 0))), 1);
    const ax = C.axis(0, max, 4);
    const W = 560, rowH = 22, m = {l: 130, r: 80, t: 8};
    const H = m.t + secs.length * (2 * rowH + 10) + 66;
    host.innerHTML = '';
    const svg = C.el('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Energy by carrier before and after', xmlns: NS}, host);
    const x = v => m.l + v / ax.hi * (W - m.l - m.r);
    ax.ticks.forEach(t => { C.el('line', {x1: x(t), x2: x(t), y1: m.t, y2: H - 62, stroke: '#e6e9eb'}, svg); C.el('text', {x: x(t), y: H - 48, 'text-anchor': 'middle', 'font-size': 11, fill: '#4d5459'}, svg, fmt(t, 0)); });
    secs.forEach((s, k) => {
      const yy = m.t + k * (2 * rowH + 10);
      C.el('text', {x: m.l - 8, y: yy + rowH + 4, 'text-anchor': 'end', 'font-size': 12, 'font-weight': 600}, svg, SEC_NAME[s]);
      ['before', 'after'].forEach((ph, j) => {
        let acc = 0;
        const v = out.sectors[s][ph];
        KEYS.forEach(([key, name, col]) => {
          const val = Math.max(0, v[key] || 0); if (!val) return;
          const r = C.el('rect', {x: x(acc), y: yy + j * rowH + 2, width: Math.max(0.5, x(acc + val) - x(acc)), height: rowH - 4, fill: col, 'fill-opacity': j ? 1 : 0.55}, svg);
          r.addEventListener('mousemove', ev => C.tip(ev, `<b>${SEC_NAME[s]}, ${ph === 'before' ? 'today' : 'after the switch'}</b><br>${name}: ${fmt(val)} PJ`));
          r.addEventListener('mouseleave', C.hide);
          acc += val;
        });
        C.el('text', {x: x(acc) + 4, y: yy + j * rowH + rowH / 2 + 4, 'font-size': 10.5, fill: '#4d5459'}, svg, `${ph === 'before' ? 'today' : 'after'} ${fmt(acc, 0)}`);
      });
    });
    let lx = m.l;
    let ly = H - 30; KEYS.forEach(([, name, col]) => { const w = 24 + name.length * 5.8; if (lx + w > W - 4) { lx = m.l; ly += 15; } C.el('rect', {x: lx, y: ly, width: 10, height: 10, fill: col}, svg); C.el('text', {x: lx + 14, y: ly + 9, 'font-size': 11, fill: '#4d5459'}, svg, name); lx += w; });
  }
  $('tr-table').addEventListener('input', e => {
    const inp = e.target.closest('input[data-row]'); if (!inp) return;
    TS.shares[inp.dataset.row][inp.dataset.k] = Math.max(0, Math.min(100, +inp.value || 0));
    renderTransition(false);
  });
  $('tr-tech').addEventListener('change', e => {
    const el = e.target, cls = el.dataset.cls, k = el.dataset.k; if (!cls) return;
    const num = $('tr-tech').querySelector(`input[data-cls="${cls}"][data-k="${k}"]`), sel = $('tr-tech').querySelector(`select[data-cls="${cls}"][data-k="${k}"]`);
    if (el.tagName === 'SELECT') { if (el.value !== 'custom') { TS.tech[cls][k] = +el.value; num.value = el.value; } else num.focus(); }
    else { const v = +el.value; if (v > 0) { TS.tech[cls][k] = v; sel.value = [...sel.options].some(o => +o.value === v) ? String(v) : 'custom'; } }
    renderTransition(false);
  });
  $('tr-presets').addEventListener('click', e => {
    const b = e.target.closest('[data-trp]'); if (!b) return;
    const set = T.PRESETS[b.dataset.trp].apply();
    T.ROWS.forEach(r => { TS.shares[r.id] = set[r.id] ? Object.assign({}, set[r.id]) : {elec: 0, h2: 0, bio: 0}; });
    if (b.dataset.trp === 'clear') T.ROWS.forEach(r => { TS.shares[r.id] = {elec: 0, h2: 0, bio: 0}; });
    renderTransition(true);
  });
  ['tr-reg', 'tr-year', 'tr-grid', 'tr-h2', 'tr-bio'].forEach(id => $(id).addEventListener(id.startsWith('tr-reg') || id === 'tr-year' ? 'change' : 'input', () => renderTransition(false)));
  $('tr-csv').addEventListener('click', () => {
    if (!lastTransition) return;
    const {reg, out, cite} = lastTransition;
    const q = v => { const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['region', 'year', 'group', 'end_use', 'fossil_PJ', 'direct_GHG_Mt', 'implied_t_per_TJ', 'pct_to_electricity', 'pct_to_hydrogen', 'pct_to_bio', 'fossil_replaced_PJ', 'new_electricity_PJ', 'new_hydrogen_PJ', 'new_bio_PJ', 'GHG_avoided_Mt', 'GHG_added_Mt', 'net_reduction_Mt', 'suppressed_PJ'];
    const lines = [head.join(',')].concat(out.rows.map(r => [M.regionName[reg], TS.year, r.group, r.name, r.fossilPJ, r.fossilMt, r.ef, r.pe * 100, r.ph * 100, r.pb * 100, r.replaced, r.newE, r.newH, r.newB, r.avoided, r.add, r.net, r.hiddenPJ].map(v => (typeof v === 'number' ? +v.toPrecision(6) : v)).map(q).join(',')));
    lines.push('', `"Assumptions: grid ${TS.grid} g/kWh; hydrogen ${TS.h2ef} kg CO2e/kg; bio-fuels ${TS.bioef} g/MJ; relative efficiencies ${q(JSON.stringify(TS.tech))}"`, ...cite.map(q),
      q('NRCan terms and conditions: ' + M.cat.source.terms));
    C.download(`net-zero-transition-${reg}-${TS.year}.csv`, new Blob([lines.join('\n')], {type: 'text/csv'}));
  });

  /* hook for automated checks (headless browser) */
  window.CEUDApp = {
    presets: PRESETS,
    async preset(k) { $('presets').querySelectorAll('[data-preset]')[k].click(); await new Promise(r => setTimeout(r, 0)); await refreshExplore(); return {title: $('x-title').textContent, n: lastRes ? lastRes.series.length : 0, notes: [...$('x-notes').children].map(li => li.textContent), svgs: $('x-chart').querySelectorAll('svg').length}; },
    async setState(o) { Object.assign(S, o); setTopic(S.topic, true); await refreshExplore(); return {n: lastRes.series.length, svgs: $('x-chart').querySelectorAll('svg').length, title: $('x-title').textContent}; },
    showTab, renderProfile, renderTransition, TS,
  };

  /* release facts (years, counts, release stamp) come from data/catalog.js, so a data update refreshes the text */
  function fillReleaseText() {
    const facts = M.facts();
    document.querySelectorAll('[data-cat]').forEach(el => { el.textContent = facts[el.dataset.cat]; });
  }

  [['to-source', 'source'], ['to-ctrl', 'ctrl']].forEach(([link, target]) => $(link).addEventListener('click', e => {
    e.preventDefault(); $(target).scrollIntoView(); $(target).focus({preventScroll: true});   // keeps the view saved in the link
  }));

  /* ---------- start ---------- */
  fillReleaseText();
  fillStatic();
  fillProfileControls();
  const openFromAddress = () => { const tab = readHash(); setTopic(S.topic, true); return showTab(TABS.includes(tab) ? tab : 'explore'); };
  const section = /^#[\w-]+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
  openFromAddress().then(() => { if (section) section.scrollIntoView(); });      // the chart changes the page height, so jump once it is drawn
  window.addEventListener('hashchange', () => { if (location.hash.includes('tab=')) openFromAddress(); });
  window.addEventListener('resize', () => { if (currentTab === 'explore' && lastRes) drawExplore(lastRes); });
})();
