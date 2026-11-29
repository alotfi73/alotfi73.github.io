/* SVG charts for the Canada energy data explorer. Follows DESIGN.md: at most four categorical colours,
   the rest muted with one highlighted series, direct labels, light gridlines, no chart junk. */
(function (root) {
  'use strict';
  const C = {};
  const NS = 'http://www.w3.org/2000/svg';
  C.CAT = ['#12647e', '#ab6528', '#4676bf', '#2a8285', '#697694', '#9f55c2', '#6d7c4d', '#bd5558'];
  C.MUTED = '#b1b5b9'; C.MUTED2 = '#d3d5d8'; C.GRID = '#e6e9eb'; C.INK = '#000'; C.SUB = '#4d5459';
  C.SEQ = ['#e9f4fa', '#c9e6f5', '#a6d7f0', '#6fb3d6', '#3a8db5', '#12647e', '#094a60'];
  C.DIV = ['#094a60', '#3a8db5', '#c9e6f5', '#f5f7f8', '#e3c4a6', '#ab6528', '#744015'];
  const fmt = (v, d) => root.CEUDModel.fmt(v, d);

  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  C.el = el;
  const lin = (d0, d1, r0, r1) => v => r0 + (v - d0) / ((d1 - d0) || 1) * (r1 - r0);
  function step(range, n) {
    const raw = range / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw || 1))), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  /* nice axis from min..max (always includes 0 unless zero=false) */
  C.axis = function (lo, hi, n = 5, zero = true) {
    if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (lo === hi) { hi = lo + 1; }
    const st = step(hi - lo, n);
    const a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st;
    const ticks = []; for (let v = a; v <= b + st / 2; v += st) ticks.push(+v.toPrecision(12));
    return {lo: a, hi: b, ticks, step: st};
  };
  const tickFmt = (v, st) => { const d = st >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(st))); return fmt(v, d); };
  function svgBox(host, w, h, label) {
    host.innerHTML = '';
    return el('svg', {viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': label || 'chart', xmlns: NS, 'font-family': 'Open Sans, system-ui, sans-serif'}, host);
  }
  const pt = (svg, ev) => { const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  function spread(items, gap, lo, hi) {
    items.sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < gap) items[i].y = items[i - 1].y + gap;
    const over = items.length ? items[items.length - 1].y - hi : 0;
    if (over > 0) { items.forEach(it => { it.y -= over; }); for (let i = items.length - 2; i >= 0; i--) if (items[i + 1].y - items[i].y < gap) items[i].y = items[i + 1].y - gap; }
    items.forEach(it => { it.y = Math.max(lo, it.y); });
    return items;
  }
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  /* tooltip */
  let tip;
  C.tip = function (ev, html) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'cx-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.innerHTML = html; tip.style.display = 'block';
    tip.style.left = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8) + 'px';
  };
  C.hide = () => { if (tip) tip.style.display = 'none'; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  C.esc = esc;

  /* colours: <=4 series get categorical colours; otherwise one highlighted, the rest muted */
  C.colours = function (series, highlight) {
    if (series.length <= 4) return series.map((s, i) => ({c: C.CAT[i], strong: true}));
    return series.map(s => (s.key === highlight ? {c: C.CAT[0], strong: true} : {c: C.MUTED, strong: false}));
  };

  /* ---------- line chart ---------- */
  C.line = function (host, cfg) {
    const {series, years, i0, i1, unit} = cfg;
    const W = cfg.width || 820, H = cfg.height || 420;
    const trend = cfg.trend || null;            // {key: {fit, band(x)}}
    const xEnd = trend ? Math.max(years[i1], cfg.trendTo || 2035) : years[i1];
    const rightPad = series.length <= 4 || cfg.highlight ? 170 : 24;
    const m = {l: 64, r: rightPad, t: 24, b: 34};
    const svg = svgBox(host, W, H, cfg.label);
    let lo = Infinity, hi = -Infinity;
    series.forEach(s => { for (let i = i0; i <= i1; i++) if (s.v[i] !== null) { lo = Math.min(lo, s.v[i]); hi = Math.max(hi, s.v[i]); } });
    if (trend) Object.values(trend).forEach(tr => { for (let x = years[i1]; x <= xEnd; x++) { const f = tr.fit(x), b = tr.band(x); lo = Math.min(lo, f - b); hi = Math.max(hi, f + b); } });
    if (!isFinite(lo)) { el('text', {x: W / 2, y: H / 2, 'text-anchor': 'middle', fill: C.SUB}, svg, 'No data for this selection'); return svg; }
    const ax = C.axis(lo, hi, 5, cfg.zero !== false);
    const x = lin(years[i0], xEnd, m.l, W - m.r), y = lin(ax.lo, ax.hi, H - m.b, m.t);
    ax.ticks.forEach(t => {
      el('line', {x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: t === 0 ? '#72777d' : C.GRID}, svg);
      el('text', {x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 12, fill: C.SUB}, svg, tickFmt(t, ax.step));
    });
    el('text', {x: 2, y: 12, 'text-anchor': 'start', 'font-size': 12, fill: C.SUB}, svg, trunc(unit, 70));
    const span = xEnd - years[i0], every = span > 30 ? 10 : span > 12 ? 5 : span > 6 ? 2 : 1;
    for (let yr = years[i0]; yr <= xEnd; yr++) if ((yr - years[i0]) % every === 0 || yr === xEnd) el('text', {x: x(yr), y: H - 10, 'text-anchor': 'middle', 'font-size': 12, fill: C.SUB}, svg, yr);
    if (trend) {
      el('rect', {x: x(years[i1]), y: m.t, width: x(xEnd) - x(years[i1]), height: H - m.b - m.t, fill: '#fff'}, svg);
      el('text', {x: x(years[i1]) + 6, y: m.t + 12, 'font-size': 11, fill: C.SUB}, svg, 'Trend projection (illustrative)');
    }
    if (cfg.baseYear && cfg.baseYear >= years[i0] && cfg.baseYear <= years[i1]) {
      el('line', {x1: x(cfg.baseYear), x2: x(cfg.baseYear), y1: m.t, y2: H - m.b, stroke: '#000', 'stroke-dasharray': '3 4', 'stroke-width': 0.8}, svg);
    }
    const cols = C.colours(series, cfg.highlight);
    const order = series.map((s, i) => i).sort((a, b) => (cols[a].strong ? 1 : 0) - (cols[b].strong ? 1 : 0));
    const paths = [];
    order.forEach(k => {
      const s = series[k], col = cols[k];
      let d = '', pen = false;
      for (let i = i0; i <= i1; i++) {
        if (s.v[i] === null) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + x(years[i]).toFixed(1) + ',' + y(s.v[i]).toFixed(1); pen = true;
      }
      if (trend && trend[s.key] && (col.strong)) {
        const tr = trend[s.key];
        const pts = []; for (let xx = years[i1]; xx <= xEnd; xx++) pts.push(xx);
        el('path', {d: 'M' + pts.map(p => `${x(p)},${y(tr.fit(p) + tr.band(p))}`).join('L') + 'L' + pts.slice().reverse().map(p => `${x(p)},${y(tr.fit(p) - tr.band(p))}`).join('L') + 'Z', fill: col.c, 'fill-opacity': 0.12}, svg);
        el('path', {d: 'M' + pts.map(p => `${x(p)},${y(tr.fit(p))}`).join('L'), fill: 'none', stroke: col.c, 'stroke-width': 1.6, 'stroke-dasharray': '6 4'}, svg);
      }
      const p = el('path', {d, fill: 'none', stroke: col.c, 'stroke-width': col.strong ? 2.4 : 1.3, 'stroke-linejoin': 'round', 'data-key': s.key}, svg);
      paths.push({p, s, col});
      // flagged years: small x marks on the baseline
      for (let i = i0; i <= i1; i++) if (s.flags && s.flags[i] && s.v[i] === null && s.flags[i] !== 'partial') {
        el('text', {x: x(years[i]), y: H - m.b - 3, 'text-anchor': 'middle', 'font-size': 10, fill: col.strong ? col.c : '#72777d'}, svg, '×');
      }
      if (s.v.slice(i0, i1 + 1).filter(v => v !== null).length === 1) {
        const i = s.v.findIndex((v, j) => j >= i0 && j <= i1 && v !== null);
        el('circle', {cx: x(years[i]), cy: y(s.v[i]), r: 3, fill: col.c}, svg);
      }
    });
    // direct labels at the line ends (strong series only)
    const labels = [];
    series.forEach((s, k) => {
      if (!cols[k].strong) return;
      let i = i1; while (i >= i0 && s.v[i] === null) i--;
      if (i < i0) return;
      labels.push({y: y(s.v[i]) + 4, text: `${trunc(s.label, 26)} ${fmt(s.v[i])}`, c: cols[k].c});
    });
    if (rightPad > 100) spread(labels, 15, m.t + 4, H - m.b).forEach(l => el('text', {x: W - m.r + 8, y: l.y, 'font-size': 12, 'font-weight': 600, fill: l.c}, svg, l.text));
    // hover
    const cross = el('line', {y1: m.t, y2: H - m.b, stroke: '#000', 'stroke-width': 0.8, visibility: 'hidden', 'pointer-events': 'none'}, svg);
    svg.addEventListener('mousemove', ev => {
      const q = pt(svg, ev);
      if (q.x < m.l || q.x > W - m.r) { cross.setAttribute('visibility', 'hidden'); C.hide(); return; }
      const yr = Math.round(years[i0] + (q.x - m.l) / (W - m.r - m.l) * (xEnd - years[i0]));
      cross.setAttribute('x1', x(yr)); cross.setAttribute('x2', x(yr)); cross.setAttribute('visibility', 'visible');
      const i = years.indexOf(yr);
      let rows;
      if (i >= 0 && i <= i1) {
        rows = series.map((s, k) => ({l: s.label, v: s.v[i], f: s.flags && s.flags[i], c: cols[k].c}))
          .sort((a, b) => (b.v === null ? -Infinity : b.v) - (a.v === null ? -Infinity : a.v)).slice(0, 14)
          .map(r => `<span class="sw" style="background:${r.c}"></span>${esc(r.l)}: <b>${r.v === null ? (r.f === 'X' ? 'X (suppressed)' : r.f ? esc(r.f) : 'n.a.') : fmt(r.v)}</b>${r.f === 'partial' ? ' (some parts missing)' : ''}`);
      } else {
        rows = Object.entries(trend || {}).slice(0, 8).map(([k, tr]) => {
          const s = series.find(z => z.key === k);
          return `${esc(s ? s.label : k)}: <b>${fmt(tr.fit(yr))}</b> ± ${fmt(tr.band(yr))} (trend)`;
        });
      }
      C.tip(ev, `<b>${yr}</b><br>${rows.join('<br>')}<br><span class="u">${esc(unit)}</span>`);
    });
    svg.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); C.hide(); });
    paths.forEach(({p, s}) => {
      p.style.cursor = 'pointer';
      p.addEventListener('click', () => cfg.onHighlight && cfg.onHighlight(s.key));
    });
    return svg;
  };

  /* ---------- stacked area or stacked columns (one region) ---------- */
  C.stack = function (host, cfg) {
    const {series, years, i0, i1, unit} = cfg;
    const W = cfg.width || 820, H = cfg.height || 420, bars = cfg.mode === 'bars';
    const m = {l: 64, r: 190, t: 24, b: 34};
    const svg = svgBox(host, W, H, cfg.label);
    const N = i1 - i0 + 1;
    const lastVal = s => { for (let i = i1; i >= i0; i--) if (s.v[i] !== null) return s.v[i]; return 0; };
    const order = series.slice().sort((a, b) => lastVal(b) - lastVal(a));
    const colour = new Map(); order.forEach((s, k) => colour.set(s.key, k < 4 ? C.CAT[k] : (k % 2 ? C.MUTED2 : C.MUTED)));
    const tops = []; let acc = new Array(N).fill(0);
    order.forEach(s => {
      const lo = acc.slice();
      acc = acc.map((a, j) => a + Math.max(0, s.v[i0 + j] || 0));
      tops.push({s, lo, hi: acc.slice()});
    });
    const neg = series.some(s => s.v.slice(i0, i1 + 1).some(v => v !== null && v < 0));
    const ax = C.axis(0, Math.max(...acc, 0));
    const x = bars ? (j => m.l + (j + 0.5) * (W - m.l - m.r) / N) : lin(years[i0], years[i1], m.l, W - m.r);
    const xi = j => (bars ? x(j) : x(years[i0 + j]));
    const y = lin(ax.lo, ax.hi, H - m.b, m.t);
    ax.ticks.forEach(t => { el('line', {x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: C.GRID}, svg); el('text', {x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 12, fill: C.SUB}, svg, tickFmt(t, ax.step)); });
    el('text', {x: 2, y: 12, 'text-anchor': 'start', 'font-size': 12, fill: C.SUB}, svg, trunc(unit, 70));
    const every = N > 12 ? 5 : N > 6 ? 2 : 1;
    for (let j = 0; j < N; j++) if (j % every === 0 || j === N - 1) el('text', {x: xi(j), y: H - 10, 'text-anchor': 'middle', 'font-size': 12, fill: C.SUB}, svg, years[i0 + j]);
    const bw = (W - m.l - m.r) / N * 0.72;
    tops.forEach(tp => {
      const c = colour.get(tp.s.key);
      if (bars) {
        for (let j = 0; j < N; j++) {
          const h = y(tp.lo[j]) - y(tp.hi[j]);
          if (h <= 0) continue;
          const r = el('rect', {x: xi(j) - bw / 2, y: y(tp.hi[j]), width: bw, height: h, fill: c, stroke: '#fff', 'stroke-width': 0.6}, svg);
          r.addEventListener('mousemove', ev => C.tip(ev, `<b>${esc(tp.s.label)}, ${years[i0 + j]}</b><br>${fmt(tp.s.v[i0 + j])} ${esc(unit)} · ${fmt(acc[j] ? (tp.s.v[i0 + j] || 0) / acc[j] * 100 : 0, 1)}% of total`));
          r.addEventListener('mouseleave', C.hide);
        }
      } else {
        const d = 'M' + tp.hi.map((v, j) => `${xi(j).toFixed(1)},${y(v).toFixed(1)}`).join('L') + 'L' + tp.lo.map((v, j) => `${xi(j).toFixed(1)},${y(v).toFixed(1)}`).reverse().join('L') + 'Z';
        const p = el('path', {d, fill: c, 'fill-opacity': 0.9, stroke: '#fff', 'stroke-width': 0.8}, svg);
        p.addEventListener('mousemove', ev => {
          const q = pt(svg, ev), j = Math.max(0, Math.min(N - 1, Math.round((q.x - m.l) / (W - m.l - m.r) * (N - 1))));
          C.tip(ev, `<b>${esc(tp.s.label)}, ${years[i0 + j]}</b><br>${tp.s.v[i0 + j] === null ? 'n.a.' : fmt(tp.s.v[i0 + j])} ${esc(unit)} · ${fmt(acc[j] ? (tp.s.v[i0 + j] || 0) / acc[j] * 100 : 0, 1)}% of the stack`);
        });
        p.addEventListener('mouseleave', C.hide);
      }
    });
    const labels = tops.map(tp => ({y: y((tp.lo[N - 1] + tp.hi[N - 1]) / 2) + 4, text: `${trunc(tp.s.label, 24)} ${fmt(tp.s.v[i1])}`, c: colour.get(tp.s.key)}))
      .filter((l, k) => k < 10);
    spread(labels, 14, m.t + 4, H - m.b).forEach(l => el('text', {x: W - m.r + 8, y: l.y, 'font-size': 11.5, 'font-weight': 600, fill: l.c === C.MUTED || l.c === C.MUTED2 ? '#4c5157' : l.c}, svg, l.text));
    if (tops.length > 10) el('text', {x: W - m.r + 8, y: H - m.b + 4, 'font-size': 11, fill: C.SUB}, svg, `+ ${tops.length - 10} smaller (hover)`);
    if (neg) el('text', {x: m.l + 4, y: m.t + 12, 'font-size': 11, fill: '#9e4200'}, svg, 'Negative values are not stacked; use a line chart.');
    return svg;
  };

  /* ---------- horizontal bars (one year), optionally grouped ---------- */
  C.bars = function (host, cfg) {
    const rows = cfg.rows;                     // [{label, value, color, group?, note?, flag?}]
    const W = cfg.width || 820, rowH = cfg.rowH || 24;
    const groups = [...new Set(rows.map(r => r.group || ''))];
    const H = 54 + rows.length * rowH + (groups.length > 1 ? groups.length * 20 : 0);
    const m = {l: cfg.labelWidth || 260, r: 120, t: 10, b: 42};
    const svg = svgBox(host, W, H, cfg.label);
    const vals = rows.map(r => r.value).filter(v => v !== null && isFinite(v));
    if (!vals.length) { el('text', {x: W / 2, y: 30, 'text-anchor': 'middle', fill: C.SUB}, svg, 'No data for this selection'); return svg; }
    const ax = C.axis(Math.min(0, ...vals), Math.max(0, ...vals), 4);
    const x = lin(ax.lo, ax.hi, m.l, W - m.r);
    ax.ticks.forEach(t => { el('line', {x1: x(t), x2: x(t), y1: m.t, y2: H - m.b, stroke: t === 0 ? '#000' : C.GRID}, svg); el('text', {x: x(t), y: H - m.b + 16, 'text-anchor': 'middle', 'font-size': 11.5, fill: C.SUB}, svg, tickFmt(t, ax.step)); });
    let yy = m.t;
    groups.forEach(g => {
      if (groups.length > 1) { el('text', {x: 4, y: yy + 14, 'font-size': 12.5, 'font-weight': 600, fill: '#000'}, svg, g); yy += 20; }
      rows.filter(r => (r.group || '') === g).forEach(r => {
        el('text', {x: m.l - 8, y: yy + rowH / 2 + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#000'}, svg, trunc(r.label, Math.floor(m.l / 6.6)));
        if (r.value !== null && isFinite(r.value)) {
          const x0 = x(Math.min(0, r.value)), w = Math.max(1, Math.abs(x(r.value) - x(0)));
          const rect = el('rect', {x: x0, y: yy + 4, width: w, height: rowH - 8, fill: r.color || C.CAT[0], rx: 1}, svg);
          const txt = (cfg.valueFmt || fmt)(r.value) + (r.note ? ' ' + r.note : '');
          const roomLeft = x(r.value) - m.l, need = txt.length * 6.4 + 8;
          // negative bars: label left of the bar end if it fits, otherwise just right of the zero line
          const lx = r.value >= 0 ? x(r.value) + 5 : roomLeft > need ? x(r.value) - 5 : x(0) + 5;
          el('text', {x: lx, y: yy + rowH / 2 + 4, 'text-anchor': r.value < 0 && roomLeft > need ? 'end' : 'start', 'font-size': 11.5, 'font-weight': 600, fill: '#000'}, svg, txt);
          rect.addEventListener('mousemove', ev => C.tip(ev, `<b>${esc(r.label)}</b><br>${fmt(r.value)} ${esc(cfg.unit || '')}${r.tip ? '<br>' + r.tip : ''}`));
          rect.addEventListener('mouseleave', C.hide);
        } else {
          el('text', {x: x(0) + 5, y: yy + rowH / 2 + 4, 'font-size': 11.5, fill: C.SUB}, svg, r.flag === 'X' ? 'X (suppressed)' : 'n.a.');
        }
        yy += rowH;
      });
    });
    if (cfg.unit) el('text', {x: W - m.r, y: H - 4, 'text-anchor': 'end', 'font-size': 11.5, fill: C.SUB}, svg, trunc(cfg.unit, 40));
    return svg;
  };

  /* ---------- heatmap: rows = series, columns = years ---------- */
  C.heat = function (host, cfg) {
    const {series, years, i0, i1, unit, diverging} = cfg;
    const N = i1 - i0 + 1, cell = Math.max(18, Math.min(34, 560 / N)), rowH = 24;
    const m = {l: 250, r: 20, t: 26, b: 52};
    const W = m.l + N * cell + m.r, H = m.t + series.length * rowH + m.b;
    const svg = svgBox(host, W, H, cfg.label);
    let lo = Infinity, hi = -Infinity;
    series.forEach(s => { for (let i = i0; i <= i1; i++) if (s.v[i] !== null) { lo = Math.min(lo, s.v[i]); hi = Math.max(hi, s.v[i]); } });
    const pal = diverging ? C.DIV : C.SEQ;
    const lim = Math.max(Math.abs(lo), Math.abs(hi));
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const stops = pal.map(rgb);
    const colour = v => {                      // continuous interpolation between the palette stops
      if (v === null) return '#fff';
      let t = diverging ? (v + lim) / (2 * lim || 1) : (v - lo) / ((hi - lo) || 1);
      t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(t)), f = t - k;
      const c = stops[k].map((a, j) => Math.round(a + (stops[k + 1][j] - a) * f));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    };
    for (let j = 0; j < N; j++) if (N <= 14 || j % 2 === 0 || j === N - 1) el('text', {x: m.l + j * cell + cell / 2, y: m.t - 8, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.SUB}, svg, String(years[i0 + j]).slice(N > 14 ? 2 : 0));
    series.forEach((s, k) => {
      const yy = m.t + k * rowH;
      el('text', {x: m.l - 8, y: yy + rowH / 2 + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#000'}, svg, trunc(s.label, 38));
      for (let j = 0; j < N; j++) {
        const v = s.v[i0 + j];
        const r = el('rect', {x: m.l + j * cell, y: yy + 1, width: cell - 1, height: rowH - 2, fill: colour(v), stroke: v === null ? C.GRID : 'none'}, svg);
        if (v === null && s.flags && s.flags[i0 + j]) el('text', {x: m.l + j * cell + cell / 2, y: yy + rowH / 2 + 4, 'text-anchor': 'middle', 'font-size': 9, fill: C.SUB}, svg, s.flags[i0 + j] === 'X' ? 'X' : '–');
        r.addEventListener('mousemove', ev => C.tip(ev, `<b>${esc(s.label)}, ${years[i0 + j]}</b><br>${v === null ? (s.flags && s.flags[i0 + j]) || 'n.a.' : fmt(v)} ${esc(unit)}`));
        r.addEventListener('mouseleave', C.hide);
      }
    });
    // legend
    const ly = H - 26, lw = Math.min(280, N * cell);
    pal.forEach((c, i) => el('rect', {x: m.l + i * lw / pal.length, y: ly, width: lw / pal.length, height: 10, fill: c}, svg));
    el('text', {x: m.l, y: ly + 22, 'font-size': 11, fill: C.SUB}, svg, fmt(diverging ? -lim : lo));
    el('text', {x: m.l + lw, y: ly + 22, 'text-anchor': 'end', 'font-size': 11, fill: C.SUB}, svg, fmt(diverging ? lim : hi));
    el('text', {x: m.l + lw + 10, y: ly + 9, 'font-size': 11, fill: C.SUB}, svg, trunc(unit, 50));
    return svg;
  };

  /* ---------- small multiples: one mini line chart per panel ---------- */
  C.multiples = function (host, cfg) {
    host.innerHTML = '';
    const wrap = document.createElement('div'); wrap.className = 'cx-multiples'; host.appendChild(wrap);
    const {panels, years, i0, i1, unit} = cfg;
    let lo = Infinity, hi = -Infinity;
    panels.forEach(p => p.series.forEach(s => { for (let i = i0; i <= i1; i++) if (s.v[i] !== null) { lo = Math.min(lo, s.v[i]); hi = Math.max(hi, s.v[i]); } }));
    const shared = cfg.shared !== false && isFinite(lo);
    panels.forEach(p => {
      const box = document.createElement('div'); box.className = 'cx-panel';
      box.innerHTML = `<h4>${esc(p.title)}</h4>`; wrap.appendChild(box);
      const W = 300, H = 180, m = {l: 44, r: 54, t: 8, b: 20};
      const svg = el('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': p.title, xmlns: NS, 'font-family': 'Open Sans, system-ui, sans-serif'}, box);
      let plo = lo, phi = hi;
      if (!shared) { plo = Infinity; phi = -Infinity; p.series.forEach(s => { for (let i = i0; i <= i1; i++) if (s.v[i] !== null) { plo = Math.min(plo, s.v[i]); phi = Math.max(phi, s.v[i]); } }); }
      if (!isFinite(plo)) { el('text', {x: W / 2, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: C.SUB}, svg, 'no data'); return; }
      const ax = C.axis(plo, phi, 3);
      const x = lin(years[i0], years[i1], m.l, W - m.r), y = lin(ax.lo, ax.hi, H - m.b, m.t);
      ax.ticks.forEach(t => { el('line', {x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: C.GRID}, svg); el('text', {x: m.l - 5, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 10.5, fill: C.SUB}, svg, tickFmt(t, ax.step)); });
      el('text', {x: m.l, y: H - 4, 'font-size': 10.5, fill: C.SUB}, svg, years[i0]);
      el('text', {x: W - m.r, y: H - 4, 'text-anchor': 'end', 'font-size': 10.5, fill: C.SUB}, svg, years[i1]);
      const cols = p.series.length <= 4 ? p.series.map((s, k) => C.CAT[k]) : p.series.map((s, k) => (k === 0 ? C.CAT[0] : C.MUTED));
      p.series.forEach((s, k) => {
        let d = '', pen = false, last = null;
        for (let i = i0; i <= i1; i++) { if (s.v[i] === null) { pen = false; continue; } d += (pen ? 'L' : 'M') + x(years[i]).toFixed(1) + ',' + y(s.v[i]).toFixed(1); pen = true; last = i; }
        el('path', {d, fill: 'none', stroke: cols[k], 'stroke-width': 2}, svg);
        if (last !== null && k < 4) el('text', {x: W - m.r + 4, y: y(s.v[last]) + 4, 'font-size': 10.5, 'font-weight': 600, fill: cols[k]}, svg, fmt(s.v[last]));
      });
      svg.addEventListener('mousemove', ev => {
        const q = pt(svg, ev), yr = Math.round(years[i0] + (q.x - m.l) / (W - m.r - m.l) * (years[i1] - years[i0])), i = years.indexOf(yr);
        if (i < i0 || i > i1) { C.hide(); return; }
        C.tip(ev, `<b>${esc(p.title)}, ${yr}</b><br>` + p.series.map((s, k) => `<span class="sw" style="background:${cols[k]}"></span>${esc(s.item || s.label)}: <b>${s.v[i] === null ? 'n.a.' : fmt(s.v[i])}</b>`).join('<br>'));
      });
      svg.addEventListener('mouseleave', C.hide);
    });
    if (cfg.legend) {
      const lg = document.createElement('p'); lg.className = 'cx-legend';
      lg.innerHTML = cfg.legend.map((l, k) => `<span><span class="sw" style="background:${cfg.legend.length <= 4 ? C.CAT[k] : (k === 0 ? C.CAT[0] : C.MUTED)}"></span>${esc(l)}</span>`).join('') + ` <span class="u">${esc(unit)}${shared ? ', same scale in every panel' : ''}</span>`;
      host.appendChild(lg);
    }
  };

  /* ---------- export ---------- */
  /* svg as a file; footer lines (source and notice) are wrapped and drawn below the chart */
  C.svgFile = function (svg, footer) {
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', NS);
    const vb = svg.viewBox.baseVal;
    const size = 10.5, perLine = Math.max(40, Math.floor((vb.width - 16) / (size * 0.54))), lines = [];
    (footer || []).forEach(text => {
      let line = '';
      text.split(' ').forEach(word => {
        while (word.length > perLine) { if (line) lines.push(line); lines.push(word.slice(0, perLine)); word = word.slice(perLine); line = ''; }
        if (line && (line + ' ' + word).length > perLine) { lines.push(line); line = word; } else line = line ? line + ' ' + word : word;
      });
      if (line) lines.push(line);
    });
    const height = vb.height + (lines.length ? lines.length * 14 + 12 : 0);
    clone.setAttribute('viewBox', `0 0 ${vb.width} ${height}`);
    clone.setAttribute('width', vb.width); clone.setAttribute('height', height);
    lines.forEach((s, i) => el('text', {x: 8, y: vb.height + 14 + i * 14, 'font-size': size, 'font-family': 'Open Sans, system-ui, sans-serif', fill: C.SUB}, clone, s));
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#fff');
    clone.insertBefore(bg, clone.firstChild);
    return {width: vb.width, height, text: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone)};
  };
  C.download = function (name, blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  C.png = function (svg, name, footer) {
    const file = C.svgFile(svg, footer), scale = 2;
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = file.width * scale; cv.height = file.height * scale;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob(b => C.download(name, b), 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(file.text);
  };

  root.CEUDCharts = C;
})(typeof window !== 'undefined' ? window : globalThis);
