/* Net-zero energy system transition (NZEST-style) calculator: pure functions over the CEUD explorer data.
   Method: for each end use, a share of the fossil fuel it burns is switched to electricity, hydrogen or bio-fuels.
   New carrier energy = fossil energy replaced x relative efficiency (J of new carrier per J of fossil fuel).
   Emissions: direct fuel emissions from the CEUD (excluding electricity) scale with the fossil fuel left;
   new electricity, hydrogen and bio-fuels carry the user's emission factors. */
(function (root) {
  'use strict';
  const M = root.CEUDModel || (typeof require !== 'undefined' ? require('./model.js') : null);
  const T = {};

  T.REGIONS = ['ca', 'atl', 'qc', 'on', 'mb', 'sk', 'ab', 'bct'];
  T.H2_HHV = 141.7;                 // MJ per kg of hydrogen (higher heating value)
  T.PJ_TO_TWH = 1 / 3.6;
  T.EN = 'Energy Use by Energy Source|PJ';
  T.GH = ['GHG Emissions by Energy Source (excl. electricity)|Mt of CO2e', 'GHG Emissions by Energy Source (incl. electricity)|Mt of CO2e'];

  /* fuel classification */
  T.HIDDEN = 'Not disclosed (X)';
  T.kind = function (fuel, sec) {
    if (fuel === T.HIDDEN) return 'hidden';
    if (fuel === 'Electricity') return 'elec';
    if (/Wood|Pulping|Ethanol|Biodiesel/.test(fuel)) return 'bio';
    if (fuel === 'Steam') return 'other';
    if (fuel === 'Other' && sec === 'agg') return 'other';          // industry "Other" = steam and waste fuels
    return 'fossil';                                                // natural gas, oils, gasoline, diesel, jet, propane, coal, coke, still gas
  };

  /* technology library: relative efficiency = J of new carrier per J of fossil fuel replaced
     (end-use efficiency of the fossil technology / end-use efficiency of the new one), after the NZEST relative-efficiency table */
  T.TECH = {
    heat: {name: 'Space heating', elec: [['Air-source heat pump, cold climate: COP 2.2 vs 92% furnace', 0.418], ['Air-source heat pump, moderate climate: COP 2.8 vs 92%', 0.329], ['Ground-source heat pump: COP 3.5 vs 92%', 0.263], ['Electric resistance: 100% vs 92%', 0.92]],
           h2: [['Hydrogen furnace or boiler (HHV basis)', 1.06]], bio: [['Renewable natural gas or bio-oil (drop-in)', 1.0]]},
    water: {name: 'Water heating', elec: [['Heat-pump water heater: COP 3 vs 85%', 0.283], ['Electric resistance: 100% vs 85%', 0.85]],
            h2: [['Hydrogen water heater (HHV basis)', 1.06]], bio: [['Renewable natural gas (drop-in)', 1.0]]},
    cook: {name: 'Appliances and equipment', elec: [['Induction or electric: 85% vs 32% gas cooking', 0.376], ['Electric, same end-use efficiency', 1.0]],
           h2: [['Hydrogen burner (HHV basis)', 1.06]], bio: [['Renewable natural gas (drop-in)', 1.0]]},
    cool: {name: 'Space cooling', elec: [['Electric chiller: COP 4 vs gas absorption COP 1', 0.25]],
           h2: [['Hydrogen-fired absorption chiller', 1.06]], bio: [['Renewable natural gas (drop-in)', 1.0]]},
    ldv: {name: 'Cars and light trucks', elec: [['Battery-electric: 76% vs 16% engine', 0.21]], h2: [['Fuel cell: 50% vs 20% engine', 0.40]], bio: [['Drop-in renewable gasoline or diesel', 1.0]]},
    hdv: {name: 'Medium and heavy trucks', elec: [['Battery-electric, highway: 76% vs 35%', 0.46], ['Battery-electric, city: 76% vs 30%', 0.39]],
          h2: [['Fuel cell, highway: 47% vs 40%', 0.85], ['Fuel cell, city: 50% vs 35%', 0.70]], bio: [['Renewable diesel (drop-in)', 1.0]]},
    bus: {name: 'Buses', elec: [['Battery-electric, city: 76% vs 25%', 0.33], ['Battery-electric, highway: 76% vs 30%', 0.39]], h2: [['Fuel cell, city: 50% vs 30%', 0.60]], bio: [['Renewable diesel (drop-in)', 1.0]]},
    air: {name: 'Aviation', bio: [['Sustainable aviation fuel (drop-in)', 1.0]], h2: [['Hydrogen turbine (LHV/HHV basis)', 1.1]], elec: [['Battery-electric, small aircraft only: 76% vs 30%', 0.39]]},
    marine: {name: 'Marine', bio: [['Renewable diesel or bio-oil (drop-in)', 1.0]], h2: [['Hydrogen combustion engine', 1.1]], elec: [['Battery-electric, short routes: 76% vs 30%', 0.39]]},
    rail: {name: 'Rail', elec: [['Electrified rail: 76% vs 30%', 0.39]], h2: [['Fuel-cell locomotive: 50% vs 35%', 0.70]], bio: [['Renewable diesel (drop-in)', 1.0]]},
    offroad: {name: 'Off-road vehicles', elec: [['Battery-electric equipment: 76% vs 30%', 0.39]], h2: [['Fuel-cell equipment: 50% vs 35%', 0.70]], bio: [['Renewable diesel (drop-in)', 1.0]]},
    ind: {name: 'Industrial process heat and fuel use', elec: [['Electric boilers and furnaces: 99% vs 85%', 0.86], ['Industrial heat pumps, low temperature: COP 3 vs 85%', 0.283]],
          h2: [['Hydrogen combustion (HHV basis)', 1.06]], bio: [['Biomass or biogas', 1.0]]},
    agr: {name: 'Agriculture', elec: [['Electric machinery and heat (mix): 76% vs 30%', 0.39]], h2: [['Fuel cell equipment: 50% vs 35%', 0.70]], bio: [['Renewable diesel (drop-in)', 1.0]]},
  };

  /* end-use rows */
  const IND = ['Construction', 'Pulp and Paper', 'Smelting and Refining', 'Petroleum Refining', 'Cement', 'Chemicals', 'Iron and Steel', 'Other Manufacturing', 'Forestry', 'Mining, Quarrying, Oil and Gas Extraction'];
  T.ROWS = [
    {id: 'R-SH', sec: 'res', group: 'Buildings', name: 'Homes: space heating', cls: 'heat', topic: 'res:Space Heating Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'R-WH', sec: 'res', group: 'Buildings', name: 'Homes: water heating', cls: 'water', topic: 'res:Water Heating Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'R-AP', sec: 'res', group: 'Buildings', name: 'Homes: appliances (gas ranges, dryers)', cls: 'cook', topic: 'res:Appliance Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'C-SH', sec: 'com', group: 'Buildings', name: 'Commercial: space heating', cls: 'heat', topic: 'com:Space Heating Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'C-WH', sec: 'com', group: 'Buildings', name: 'Commercial: water heating', cls: 'water', topic: 'com:Water Heating Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'C-AE', sec: 'com', group: 'Buildings', name: 'Commercial: auxiliary equipment', cls: 'cook', topic: 'com:Auxiliary Equipment Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'C-SC', sec: 'com', group: 'Buildings', name: 'Commercial: space cooling', cls: 'cool', topic: 'com:Space Cooling Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-CAR', sec: 'tran', group: 'Transportation', name: 'Cars', cls: 'ldv', topic: 'tran:Car Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-PLT', sec: 'tran', group: 'Transportation', name: 'Passenger light trucks', cls: 'ldv', topic: 'tran:Passenger Light Truck Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-FLT', sec: 'tran', group: 'Transportation', name: 'Freight light trucks', cls: 'ldv', topic: 'tran:Freight Light Truck Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-MHT', sec: 'tran', group: 'Transportation', name: 'Medium and heavy trucks', cls: 'hdv', topic: 'tran:Truck Secondary Energy Use and GHG Emissions by Energy Source', minus: 'tran:Light Truck Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-BUS', sec: 'tran', group: 'Transportation', name: 'Buses (school, urban, inter-city)', cls: 'bus', topic: 'tran:Bus Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-AIR', sec: 'tran', group: 'Transportation', name: 'Aviation (passenger and freight)', cls: 'air', topic: 'tran:Air Transportation Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-MAR', sec: 'tran', group: 'Transportation', name: 'Marine', cls: 'marine', topic: 'tran:Marine Transportation Secondary Energy Use and GHG Emissions by Energy Source'},
    {id: 'T-RAIL', sec: 'tran', group: 'Transportation', name: 'Rail (diesel assumed)', cls: 'rail', modes: ['Passenger Rail', 'Freight Rail'], fuel: 'Diesel Fuel Oil'},
    {id: 'T-OFF', sec: 'tran', group: 'Transportation', name: 'Off-road vehicles (diesel assumed)', cls: 'offroad', modes: ['Off-Road'], fuel: 'Diesel Fuel Oil'},
    {id: 'T-MOTO', sec: 'tran', group: 'Transportation', name: 'Motorcycles (gasoline assumed)', cls: 'ldv', modes: ['Motorcycles'], fuel: 'Motor Gasoline'},
    ...IND.map((n, i) => ({id: 'I-' + (i + 1), sec: 'agg', group: 'Industry', name: n.replace('Mining, Quarrying, Oil and Gas Extraction', 'Mining, oil and gas extraction'), cls: 'ind',
                           topic: `agg:${n} Secondary Energy Use and GHG Emissions`})),
    {id: 'A-ALL', sec: 'agr', group: 'Agriculture', name: 'Agriculture (all uses)', cls: 'agr', topic: 'agr:Secondary Energy Use and GHG Emissions by End-Use and Energy Source'},
  ];
  T.SUMMARY = {
    res: 'res:Secondary Energy Use and GHG Emissions by Energy Source', com: 'com:Secondary Energy Use and GHG Emissions by Energy Source',
    agg: 'agg:Secondary Energy Use and GHG Emissions by Energy Source', tran: 'tran:Secondary Energy Use by Energy Source',
    agr: 'agr:Secondary Energy Use and GHG Emissions by End-Use and Energy Source',
  };
  /* tables behind the transport rows that NRCan gives by mode only */
  T.MODE_TOPICS = ['tran:Secondary Energy Use by Transportation Mode', 'tran:GHG Emissions by Transportation Mode'];
  T.SECTOR_NAME = {res: 'Residential', com: 'Commercial/Institutional', agg: 'Industrial', tran: 'Transportation', agr: 'Agriculture'};
  T.SHARDS = ['res', 'com', 'agg', 'tran', 'agr', 'all'];

  const num = v => (M.isNum(v) ? v : 0);
  const block = (sec, reg, tid, bid) => {
    const sh = M.store[M.shardId(sec, reg)];
    return (sh && sh[tid] && sh[tid][bid]) || null;
  };
  const ghgBlock = (sec, reg, tid) => {
    for (const b of T.GH) { const x = block(sec, reg, tid, b); if (x) return x; }
    return null;
  };

  /* fuel inventory {fuel: {pj, mt}} for one row */
  T.inventory = function (row, reg, yi) {
    const inv = {};
    const put = (fuel, pj, mt) => { const o = inv[fuel] || (inv[fuel] = {pj: 0, mt: 0}); o.pj += pj; o.mt += mt; };
    if (row.modes) {
      const E = block('tran', reg, 'tran:Secondary Energy Use by Transportation Mode', 'Energy Use by Transportation Mode|PJ');
      let G = null;
      for (const b of ['GHG Emissions by Transportation Mode (excl. electricity)|Mt of CO2e', 'GHG Emissions by Transportation Mode (incl. electricity)|Mt of CO2e']) {
        G = block('tran', reg, 'tran:GHG Emissions by Transportation Mode', b); if (G) break;
      }
      row.modes.forEach(m => put(row.fuel, num(E && E[m] && E[m][yi]), num(G && G[m] && G[m][yi])));
      return inv;
    }
    const add = (tid, sign) => {
      const E = block(row.sec, reg, tid, T.EN), G = ghgBlock(row.sec, reg, tid);
      if (!E) return false;
      Object.keys(E).forEach(f => put(f, sign * num(E[f][yi]), sign * num(G && G[f] && G[f][yi])));
      return true;
    };
    if (!add(row.topic, 1)) return null;
    if (row.minus) add(row.minus, -1);
    Object.values(inv).forEach(o => { if (Math.abs(o.pj) < 1e-9) o.pj = 0; if (o.pj < 0) o.pj = 0; if (o.mt < 0) o.mt = 0; });
    // fuels suppressed for confidentiality (X): carry the gap between the table total and the listed fuels
    if (!row.minus) {
      const TOT = block(row.sec, reg, row.topic, 'Totals and indicators|PJ');
      const lab = TOT && Object.keys(TOT).find(k => /Energy Use$/.test(k));
      const total = lab ? num(TOT[lab][yi]) : 0;
      const listed = Object.values(inv).reduce((a, o) => a + o.pj, 0);
      if (total - listed > 0.005 * total + 0.01) inv[T.HIDDEN] = {pj: total - listed, mt: 0};
    }
    return inv;
  };

  /* energy by carrier for a sector from its summary table */
  T.sectorCarriers = function (sec, reg, yi) {
    const E = block(sec, reg, T.SUMMARY[sec], T.EN);
    const out = {fossil: 0, elec: 0, bio: 0, other: 0};
    if (!E) return null;
    Object.keys(E).forEach(f => { out[T.kind(f, sec)] += num(E[f][yi]); });
    return out;
  };

  T.defaults = function () {
    const tech = {};
    Object.keys(T.TECH).forEach(c => { tech[c] = {elec: T.TECH[c].elec[0][1], h2: T.TECH[c].h2[0][1], bio: T.TECH[c].bio[0][1]}; });
    const shares = {};
    T.ROWS.forEach(r => { shares[r.id] = {elec: 0, h2: 0, bio: 0}; });
    return {year: M.years[M.years.length - 1], grid: 30, h2ef: 0, bioef: 0, tech, shares};
  };

  /* main calculation: p = {year, grid (g CO2e/kWh), h2ef (kg CO2e/kg H2), bioef (g CO2e/MJ), tech{cls:{elec,h2,bio}}, shares{row:{elec,h2,bio} in %}} */
  T.run = function (reg, p) {
    const yi = M.years.indexOf(+p.year);
    const rows = [], warn = [];
    const tot = {fossil0: 0, ghg0: 0, dispPJ: 0, avoided: 0, newElec: 0, newH2: 0, newBio: 0, addGHG: 0};
    for (const r of T.ROWS) {
      const inv = T.inventory(r, reg, yi);
      if (!inv) { warn.push(`${r.name}: no table for ${M.regionName[reg]}.`); continue; }
      let fPJ = 0, fMt = 0;
      const fuels = [];
      Object.entries(inv).forEach(([f, o]) => {
        if (T.kind(f, r.sec) !== 'fossil') return;
        fPJ += o.pj; fMt += o.mt; if (o.pj > 0) fuels.push(f);
      });
      const hiddenPJ = inv[T.HIDDEN] ? inv[T.HIDDEN].pj : 0;
      if (hiddenPJ > 0.05) warn.push(`${r.name}: ${M.fmt(hiddenPJ)} PJ of fuel use is suppressed (X) by NRCan for confidentiality and is left out.`);
      const s = p.shares[r.id] || {elec: 0, h2: 0, bio: 0};
      let pe = s.elec / 100, ph = s.h2 / 100, pb = s.bio / 100;
      const sumP = pe + ph + pb;
      if (sumP > 1) { pe /= sumP; ph /= sumP; pb /= sumP; warn.push(`${r.name}: shares added to more than 100% and were scaled down.`); }
      const te = p.tech[r.cls];
      const newE = fPJ * pe * te.elec, newH = fPJ * ph * te.h2, newB = fPJ * pb * te.bio;
      const replaced = fPJ * (pe + ph + pb);
      const avoided = fMt * (pe + ph + pb);
      const add = newE * p.grid * 2.7778e-4 + newH * p.h2ef / T.H2_HHV + newB * p.bioef * 1e-3;
      rows.push({id: r.id, name: r.name, group: r.group, sec: r.sec, cls: r.cls, fuels, fossilPJ: fPJ, fossilMt: fMt, hiddenPJ,
                 ef: fPJ ? fMt / fPJ * 1000 : NaN, pe, ph, pb, replaced, avoided, newE, newH, newB, add, net: avoided - add});
      tot.fossil0 += fPJ; tot.ghg0 += fMt; tot.dispPJ += replaced; tot.avoided += avoided; tot.newElec += newE; tot.newH2 += newH; tot.newBio += newB; tot.addGHG += add;
    }
    // sector context (energy by carrier today) and the region's total emissions excluding electricity
    const sectors = {};
    let elecNow = 0;
    Object.keys(T.SUMMARY).forEach(sec => {
      const c = T.sectorCarriers(sec, reg, yi);
      if (!c) return;
      const rs = rows.filter(r => r.sec === sec);
      const d = rs.reduce((a, r) => ({rep: a.rep + r.replaced, e: a.e + r.newE, h: a.h + r.newH, b: a.b + r.newB}), {rep: 0, e: 0, h: 0, b: 0});
      sectors[sec] = {before: c, after: {fossil: c.fossil - d.rep, elec: c.elec + d.e, h2: d.h, bio: c.bio + d.b, other: c.other}};
      elecNow += c.elec;
    });
    const all = M.store[M.shardId('all', reg)];
    const ghgBlk = all && all['all:Secondary energy use and GHG emissions by sector']['GHG emissions excluding electricity|Mt of CO2e'];
    const regionGHG = ghgBlk ? num(ghgBlk['Total, all sectors shown'][yi]) : NaN;
    return {
      rows, warn, sectors, regionGHG, elecNow,
      newElecTWh: tot.newElec * T.PJ_TO_TWH, h2kt: tot.newH2 * 1e9 / T.H2_HHV / 1e6, ...tot,
      net: tot.avoided - tot.addGHG,
      coveredShare: regionGHG ? tot.ghg0 / regionGHG : NaN,
    };
  };

  T.PRESETS = {
    clear: {label: 'Clear all', apply: () => ({})},
    buildings: {label: 'Heat pumps in all buildings', apply: () => Object.fromEntries(T.ROWS.filter(r => r.group === 'Buildings').map(r => [r.id, {elec: 100, h2: 0, bio: 0}]))},
    lightvehicles: {label: 'Electric cars and light trucks', apply: () => Object.fromEntries(T.ROWS.filter(r => r.cls === 'ldv' || r.cls === 'bus').map(r => [r.id, {elec: 100, h2: 0, bio: 0}]))},
    pathway: {label: 'Illustrative net-zero mix', apply: () => {
      const o = {};
      T.ROWS.forEach(r => {
        o[r.id] = r.group === 'Buildings' ? {elec: 90, h2: 0, bio: 10}
          : r.cls === 'ldv' || r.cls === 'bus' ? {elec: 95, h2: 0, bio: 5}
          : r.cls === 'hdv' ? {elec: 50, h2: 40, bio: 10}
          : r.cls === 'air' ? {elec: 0, h2: 20, bio: 80}
          : r.cls === 'marine' ? {elec: 10, h2: 40, bio: 50}
          : r.cls === 'rail' || r.cls === 'offroad' || r.cls === 'agr' ? {elec: 60, h2: 20, bio: 20}
          : r.group === 'Industry' ? {elec: 50, h2: 30, bio: 20} : {elec: 0, h2: 0, bio: 0};
      });
      return o;
    }},
  };

  root.CEUDTransition = T;
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
})(typeof window !== 'undefined' ? window : globalThis);
