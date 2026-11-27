// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, a filterable table, a per-protocol detail view with the model's own inputs and the
// protocol's farm plan, and the live-token set kept apart. No network: every byte it shows is in data.js.
//
// The page recomputes each row's implied value from the snapshot figures and checks the number
// board.json carries, and it re-derives each farm plan from the same rules main.ts uses, so the page's
// code and the board's data are visibly the same arithmetic. It also shows where the value sits
// (a histogram of implied values), what each category holds (a category overview), and how the
// model is built (a methodology section with the comparable multiples). Deep links:
// #detail=<slug> opens a protocol, #cat=<category> filters to a category, #q=<text> searches, #tab=live shows live tokens.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(3) + 'x';
  }
  function medianOf(sorted) {
    if (!sorted.length) return null;
    var m = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
  }

  // Each category's median 7-day change, for the growth check.
  var catGrowth = {};
  (DATA.category_growth || []).forEach(function (g) { catGrowth[g.category] = g.median_change; });
  function categoryMedianChange(category) {
    var v = catGrowth[category || 'Uncategorized'];
    return v === undefined ? null : v;
  }

  // The model in one function, the same arithmetic lib/model.ts runs: TVL times the category multiple,
  // times a tanh-dampened growth factor measured against the protocol's own category, times a
  // saturating age factor. The page recomputes every row and checks it against board.json, so a
  // screen with no data behind it cannot stand.
  function growthFactor(change7d, category) {
    var g = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, change7d === null || change7d === undefined ? 0 : change7d));
    var rel = g - (categoryMedianChange(category) || 0);
    return 1 + DATA.model.growth_weight * Math.tanh(rel / 100);
  }
  function ageFactor(ageDays) {
    var a = ageDays === null || ageDays === undefined ? DATA.median_age_days : ageDays;
    var f = DATA.model.age_floor + DATA.model.age_range * (1 - Math.exp(-Math.max(0, a) / DATA.model.age_scale));
    return Math.min(1, f);
  }
  function impliedOf(row) {
    return Math.max(1, Math.round(row.tvl_usd * row.multiple * growthFactor(row.change_7d, row.category) * ageFactor(row.age_days)));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child !== null && child !== undefined) node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1e9) return 200;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 60;
    if (age < 180) return 90;
    if (age < 730) return 60;
    return 45;
  }
  function gasFor(chain) {
    if (chain === 'Ethereum') return '$6–$15 of gas per transaction';
    if (chain === 'Bitcoin') return 'a few dollars of network fees';
    if (chain === 'Solana' || chain === 'Tron') return 'a few cents of network fees';
    var cheap = ['Base', 'Arbitrum', 'Optimism', 'Polygon', 'BNB Chain', 'Avalanche', 'zkSync Era', 'Linea', 'Blast', 'Scroll', 'Mantle', 'Mode', 'Ink', 'Sonic', 'Berachain', 'Sei', 'Sui', 'Aptos', 'Near', 'Starknet', 'Abstract', 'Unichain', 'World Chain', 'Fraxtal', 'Celo', 'Gnosis', 'Fantom', 'Cronos', 'Kava', 'Hyperliquid'];
    if (cheap.indexOf(chain) >= 0) return 'under $1 of gas';
    return 'a few dollars of gas';
  }
  function gasTotalFor(chain) {
    if (chain === 'Ethereum') return 'about $48–$120 of gas across the farm';
    if (chain === 'Bitcoin') return 'about $10–$20 of network fees across the farm';
    if (chain === 'Solana' || chain === 'Tron') return 'under $1 of network fees across the farm';
    var cheap = ['Base', 'Arbitrum', 'Optimism', 'Polygon', 'BNB Chain', 'Avalanche', 'zkSync Era', 'Linea', 'Blast', 'Scroll', 'Mantle', 'Mode', 'Ink', 'Sonic', 'Berachain', 'Sei', 'Sui', 'Aptos', 'Near', 'Starknet', 'Abstract', 'Unichain', 'World Chain', 'Fraxtal', 'Celo', 'Gnosis', 'Fantom', 'Cronos', 'Kava', 'Hyperliquid'];
    if (cheap.indexOf(chain) >= 0) return 'under $8 of gas across the farm';
    return 'about $10–$25 of gas across the farm';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' as collateral and borrow a small amount against it.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and hold the LP position.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s main yield vault on " + chain + ' and hold the shares.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of ' + name + "'s yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('risk curator') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + '-curated vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('allocator') >= 0) return 'Allocate $' + capital + ' of USDC to a ' + name + ' vault on ' + chain + ' and hold the shares.';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and put the bridged funds to work in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' and hold the receipt.';
    if (c.indexOf('basis trading') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s basis vault on " + chain + ' and hold the position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and take one market position on ' + name + '.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('payment') >= 0) return 'Route $' + capital + ' of payments through ' + name + ' on ' + chain + ' over the next month.';
    if (c.indexOf('stablecoin') >= 0 || c.indexOf('stable') >= 0) return 'Mint $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('index') >= 0) return 'Buy $' + capital + ' of ' + name + "'s index on " + chain + ' and hold it.';
    if (c.indexOf('governance') >= 0) return 'Lock $' + capital + " of assets in " + name + "'s governance program on " + chain + ' and vote once.';
    if (c.indexOf('interest rate') >= 0) return 'Deposit $' + capital + ' into ' + name + "'s rate market on " + chain + ' and hold the position.';
    if (c.indexOf('leveraged farm') >= 0) return 'Open a $' + capital + ' leveraged farm position on ' + name + ' on ' + chain + ' at a conservative leverage.';
    if (c.indexOf('liquidity manager') >= 0) return 'Deposit $' + capital + ' into a ' + name + '-managed liquidity position on ' + chain + '.';
    if (c.indexOf('otc') >= 0) return 'Place one $' + capital + ' order through ' + name + ' on ' + chain + '.';
    if (c.indexOf('anchor') >= 0 || c.indexOf('decentralized btc') >= 0 || c.indexOf('btc') >= 0) return 'Deposit $' + capital + ' of BTC-backed assets through ' + name + ' on ' + chain + ' and hold the receipt.';
    if (c.indexOf('farm') >= 0) return 'Deposit $' + capital + ' into ' + name + "'s farm on " + chain + ' and hold the position.';
    if (c.indexOf('card') >= 0) return 'Order the card and spend $' + capital + ' through ' + name + ' over the next month.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to the ' + name + ' chain and use one of its native apps.';
    if (c.indexOf('cede') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and use its CeFi-DeFi yield product.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow a small amount against the collateral you supplied, then repay it within the week, so the wallet shows both sides of the market.';
    if (c.indexOf('dex') >= 0) return 'Swap a small amount through the pool once, so the wallet shows trading as well as liquidity.';
    if (c.indexOf('yield') >= 0) return "Claim the vault's rewards once and restake them, so the position compounds.";
    if (c.indexOf('risk curator') >= 0 || c.indexOf('allocator') >= 0) return 'Move a small part of the deposit to a second vault the same curator runs, so the wallet shows a real allocation choice.';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0) return 'Close the hedged position and open a fresh one at a smaller size, so the wallet shows active use.';
    if (c.indexOf('rwa') >= 0) return 'Redeem a small part of the yield-bearing asset and mint it again, so the wallet shows both directions.';
    if (c.indexOf('bridge') >= 0) return 'Bridge a small amount back the other way, so the wallet shows round-trip use.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Unstake a small part and restake it, so the wallet shows active staking.';
    if (c.indexOf('basis trading') >= 0) return "Claim the vault's funding payout once and leave it in the position.";
    if (c.indexOf('prediction') >= 0) return 'Settle one market and open a second, so the wallet shows repeat use.';
    return 'Use one more of ' + name + "'s own features — a swap, a vote or a claim — with a small amount, so the wallet reads as a user of the app, not a single deposit.";
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var second = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    var capital = capitalFor(p);
    var half = Math.round(capital / 2);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var steps = [
      { text: 'Open a fresh wallet on ' + chain + ' that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot or a chat.', cost: 'nothing to open', time: '10 minutes', cost_usd: 0, minutes: 10 },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up', cost_usd: capital, minutes: 15 },
    ];
    if (second) steps.push({ text: 'Use the same wallet on ' + second + ' too: repeat the core action there with another $' + half + ' so the activity spans more than one chain.', cost: 'another $' + half + ' of capital and ' + gasFor(second), time: '20 minutes', cost_usd: half, minutes: 20 });
    else steps.push({ text: 'Add a second position in the protocol\'s main pool on ' + chain + ' with another $' + half + ' so the wallet shows depth, not a single deposit.', cost: 'another $' + half + ' of capital and ' + gas, time: '15 minutes', cost_usd: half, minutes: 15 });
    steps.push(
      { text: secondActionFor(p, chain), cost: gas, time: '10 minutes', cost_usd: 0, minutes: 10 },
      { text: 'Return once a week and repeat one qualifying action — a deposit, a swap, a vote or a borrow, whichever the protocol counts — so the wallet reads as a user, not a passer-by.', cost: gas + ' a week', time: '10 minutes a week', cost_usd: 0, minutes: 0 },
      { text: "Check the protocol's own points or rewards page every week and write down what the wallet has earned, so you know whether the farm is still qualifying before the snapshot.", cost: 'nothing to check', time: '5 minutes a week', cost_usd: 0, minutes: 0 },
      { text: 'Hold the position for at least ' + hold + ' days and claim only from links the protocol itself publishes; a link in a chat or a search ad is never the protocol.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days, 5 minutes a week to check', cost_usd: 0, minutes: 0 },
      { text: 'Keep a farm log — wallet, dates, amounts, transaction hashes — and when you unwind, withdraw in two steps over two days so the position\'s history stays readable.', cost: gas + ' to unwind', time: '5 minutes to log, 10 minutes to exit', cost_usd: 0, minutes: 15 },
    );
    return steps.map(function (s) {
      var t = s.text + ' Cost: ' + s.cost + '. Time: ' + s.time + '.';
      if (t.length > 600) t = t.slice(0, 596) + '...';
      return t;
    });
  }
  function farmSummary(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p) + Math.round(capitalFor(p) / 2);
    var setup = 10 + 15 + (p.chains && p.chains.length > 1 ? 20 : 15) + 10 + 15;
    return { capital_usd: capital, setup_minutes: setup, hold_days: holdDaysFor(p.age_days), weekly_minutes: 15, gas: gasTotalFor(chain) };
  }
  function planAgrees(row) {
    var mine = farmSteps(row);
    if (mine.length !== row.farm_steps.length) return false;
    for (var i = 0; i < mine.length; i++) if (mine[i] !== row.farm_steps[i]) return false;
    return true;
  }

  // A self-check on load: every row's implied value recomputed from the
  // snapshot figures, and every farm plan re-derived from the same rules.
  // The counts are shown in the footer and kept on window.RADAR_SELFTEST,
  // so a screen with no data behind it cannot stand.
  var selfTest = (function () {
    var vOk = 0, pOk = 0;
    DATA.rows.forEach(function (r) {
      var rec = impliedOf(r);
      if (Math.abs(rec - r.implied_value_usd) <= Math.max(1, Math.round(r.implied_value_usd * 1e-6))) vOk++;
      if (planAgrees(r)) pOk++;
    });
    return { values: vOk, plans: pOk, rows: DATA.rows.length };
  })();
  window.RADAR_SELFTEST = selfTest;

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { seen[r.category || 'Uncategorized'] = true; });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Uncategorized') !== state.category) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function sortedRows(rows) {
    var key = state.sort;
    var dir = state.dir;
    return rows.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'implied') { av = a.implied_value_usd; bv = b.implied_value_usd; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else { av = a.rank; bv = b.rank; }
      if (av === bv) return a.slug < b.slug ? -1 : 1;
      return (av - bv) * dir;
    });
  }

  function setHash() {
    var parts = [];
    if (state.tab !== 'pre') parts.push('tab=' + state.tab);
    if (state.category !== 'all') parts.push('cat=' + encodeURIComponent(state.category));
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.selected) parts.push('detail=' + state.selected);
    try { history.replaceState(null, '', parts.length ? '#' + parts.join('&') : '#'); } catch (e) { /* file:// may refuse */ }
  }
  function readHash() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (pair) {
      var kv = pair.split('=');
      var k = kv[0], v = decodeURIComponent(kv[1] || '');
      if (k === 'tab' && (v === 'pre' || v === 'live')) state.tab = v;
      if (k === 'cat') state.category = v;
      if (k === 'q') state.q = v;
      if (k === 'detail') state.selected = v;
    });
  }

  /** Where the value sits: a histogram of implied values on a log scale, drawn as inline SVG. */
  function buildHistogram() {
    var edges = [1e5, 1e6, 3e6, 1e7, 3e7, 1e8, 3e8, 1e9];
    var labels = ['<$1M', '$1–3M', '$3–10M', '$10–30M', '$30–100M', '$100–300M', '$300M–1B', '>$1B'];
    var counts = [0, 0, 0, 0, 0, 0, 0, 0];
    DATA.rows.forEach(function (r) {
      var v = r.implied_value_usd;
      var b = 0;
      while (b < edges.length - 1 && v >= edges[b + 1]) b++;
      counts[b]++;
    });
    var max = 0;
    counts.forEach(function (c) { if (c > max) max = c; });
    if (!max) return null;
    var W = 900, H = 200, padL = 8, padB = 28, padT = 26, gap = 10;
    var bw = (W - padL * 2 - gap * (counts.length - 1)) / counts.length;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'hist-svg', role: 'img', 'aria-label': 'Histogram of implied values' });
    counts.forEach(function (c, i) {
      var x = padL + i * (bw + gap);
      var h = Math.max(c > 0 ? 4 : 0, (H - padT - padB) * c / max);
      var y = H - padB - h;
      svg.appendChild(svgEl('rect', { x: x.toFixed(1), y: y.toFixed(1), width: bw.toFixed(1), height: h.toFixed(1), rx: '4', fill: i === counts.length - 1 ? '#f5a524' : '#2dd4a7' }));
      svg.appendChild(svgEl('text', { x: (x + bw / 2).toFixed(1), y: (y - 6).toFixed(1), 'text-anchor': 'middle', class: 'hist-num' }, document.createTextNode(String(c))));
      svg.appendChild(svgEl('text', { x: (x + bw / 2).toFixed(1), y: (H - 8).toFixed(1), 'text-anchor': 'middle', class: 'hist-lab' }, document.createTextNode(labels[i])));
    });
    var med = medianOf(DATA.rows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; }));
    return el('section', { class: 'hist', 'aria-label': 'Where the value sits' },
      el('h2', { text: 'Where the value sits' }),
      svg,
      el('p', { text: 'Most of the board is small: the median implied value is ' + fmtUsd(med) + ', while the top ' + DATA.rows.filter(function (r) { return r.implied_value_usd >= 1e8; }).length + ' protocols clear $100M. A launch is a long tail, not a flat field.' }),
    );
  }

  /** What each category holds: protocols, median implied value, median TVL, and its top protocol. */
  function buildCategoryOverview() {
    var groups = {};
    DATA.rows.forEach(function (r) {
      var k = r.category || 'Uncategorized';
      if (!groups[k]) groups[k] = [];
      groups[k].push(r);
    });
    var cats = Object.keys(groups).map(function (k) {
      var rs = groups[k];
      var medImp = medianOf(rs.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; }));
      var medTvl = medianOf(rs.map(function (r) { return r.tvl_usd; }).sort(function (a, b) { return a - b; }));
      var top = rs.slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; })[0];
      return { category: k, n: rs.length, medImp: medImp, medTvl: medTvl, top: top };
    }).sort(function (a, b) { return b.medImp - a.medImp || (a.category < b.category ? -1 : 1); });
    var bodyRows = cats.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: fmtUsd(c.medImp) }),
        el('td', { class: 'num', text: fmtUsd(c.medTvl) }),
        el('td', null, el('span', { text: '#' + c.top.rank + ' ' + c.top.name + ' ' }), el('span', { class: 'slug', text: fmtUsd(c.top.implied_value_usd) })),
      );
    });
    return el('section', { class: 'cats', 'aria-label': 'Category overview' },
      el('h2', { text: 'Categories at a glance' }),
      el('p', { class: 'cats-note', text: 'Risk Curators hold the top of the board, but the median category is far smaller — the overview ranks categories by their median protocol, not by their biggest name.' }),
      el('table', { class: 'cat-table' },
        el('caption', { text: 'Every category on the board, by median implied value.' }),
        el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Protocols' }), el('th', { text: 'Median implied' }), el('th', { text: 'Median TVL' }), el('th', { text: 'Top protocol' }))),
        el('tbody', null, bodyRows),
      ),
    );
  }

  /** The detail view for one board row: the model broken down, the protocol against its category, and the farm plan. */
  function buildDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return null;
    var recomputed = impliedOf(row);
    // Exact agreement is expected (the page recomputes from the same figures
    // at full precision); a 1-part-per-million slack absorbs a last-bit
    // difference between JavaScript engines, not a model change.
    var agrees = Math.abs(recomputed - row.implied_value_usd) <= Math.max(1, Math.round(row.implied_value_usd * 1e-6));
    var planOk = planAgrees(row);
    var cat = row.category || 'Uncategorized';
    var catRows = DATA.rows.filter(function (r) { return (r.category || 'Uncategorized') === cat; });
    var catRank = 1 + catRows.filter(function (r) { return r.implied_value_usd > row.implied_value_usd; }).length;
    var catMedImp = medianOf(catRows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; }));
    var catMult = null;
    (DATA.multiples || []).forEach(function (m) { if (m.category === cat) catMult = m.multiple; });
    if (catMult === null) catMult = DATA.global_multiple;
    var sum = farmSummary(row);
    return el('section', { class: 'detail', 'aria-label': 'Protocol detail' },
      el('header', null,
        el('div', null,
          el('h2', { text: '#' + row.rank + ' — ' + row.name }),
          el('p', { class: 'sub', text: cat + ' · ' + (row.chains || []).join(', ') + ' · records no token · listed ' + (row.listed_at || 'unknown') }),
        ),
        el('button', { type: 'button', class: 'close', onclick: function () { state.selected = null; setHash(); render(); }, text: 'Close' }),
      ),
      el('div', { class: 'math' },
        el('div', null, el('div', { class: 'k', text: 'TVL' }), el('div', { class: 'v', text: fmtUsd(row.tvl_usd) }), el('div', { class: 'n', text: 'snapshot figure' })),
        el('div', null, el('div', { class: 'k', text: 'Multiple' }), el('div', { class: 'v', text: fmtMult(row.multiple) }), el('div', { class: 'n', text: (row.multiple_comps === 1 ? '1 live comp' : row.multiple_comps + ' live comps') + ' in ' + cat + ' (' + row.multiple_kept + ' kept after trim)' })),
        el('div', null, el('div', { class: 'k', text: 'Growth factor' }), el('div', { class: 'v', text: row.growth_factor.toFixed(3) + '×' }), el('div', { class: 'n', text: '7d ' + fmtPct(row.change_7d) + ' vs category median ' + fmtPct(row.category_median_change) })),
        el('div', null, el('div', { class: 'k', text: 'Age factor' }), el('div', { class: 'v', text: row.age_factor.toFixed(3) + '×' }), el('div', { class: 'n', text: fmtAge(row.age_days) + ' since listing' })),
        el('div', null, el('div', { class: 'k', text: 'Implied value' }), el('div', { class: 'v', text: fmtUsd(row.implied_value_usd) }), el('div', { class: 'n', text: agrees ? 'recomputed here: ' + fmtFull(recomputed) + ' — matches the board' : 'recomputed here: ' + fmtFull(recomputed) + ' — differs from the board' })),
      ),
      el('p', { class: 'vsline', text: 'Against its category: #' + catRank + ' of ' + catRows.length + ' in ' + cat + ' · category median multiple ' + fmtMult(catMult) + ' · category median 7d ' + fmtPct(categoryMedianChange(cat)) + ' · category median implied ' + fmtUsd(catMedImp) + '.' }),
      el('h3', { text: 'How to farm it' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) { return el('li', { text: s }); })),
      el('p', { class: 'totals', text: 'Farm totals: $' + sum.capital_usd + ' of capital across 2 positions · about ' + sum.setup_minutes + ' minutes to set up · hold at least ' + sum.hold_days + ' days · ' + sum.weekly_minutes + ' minutes a week after that · ' + sum.gas + '.' }),
      el('p', { class: 'live-note', text: planOk ? 'Farm plan recomputed in this page from the same rules — matches the board.' : 'Farm plan differs from the page’s recomputation.' }),
    );
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    while (app.firstChild) app.removeChild(app.firstChild);
    var shell = el('div', { class: 'shell' });

    var top = el('div', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'sweep' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Watchlist ', el('b', { class: 'num', text: String(DATA.watchlist_size) })),
        el('span', null, 'Board ', el('b', { class: 'num', text: String(DATA.board_size) })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version })),
      ),
    );
    shell.appendChild(top);

    shell.appendChild(el('div', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'Protocols that record no token, ranked by what a launch would be worth.' }),
        el('p', null, 'Every row is a protocol whose DefiLlama record carries no token. The board prices it ',
          el('b', { text: 'by the market’s own yardstick' }),
          ': what live tokens in the same line of business trade at per dollar of TVL, bent by how its 7-day growth compares with its own category and how long it has run with no token. It does not predict whether or when a token is issued.'),
      ),
      el('div', { class: 'facts' },
        el('div', null, el('span', { text: 'Protocols in snapshot' }), el('b', { class: 'num', text: String(DATA.protocols_size) })),
        el('div', null, el('span', { text: 'Watchlist protocols' }), el('b', { class: 'num', text: String(DATA.watchlist_size) })),
        el('div', null, el('span', { text: 'Board rows (all rankable)' }), el('b', { class: 'num', text: String(DATA.board_size) })),
        el('div', null, el('span', { text: 'Early finds below the floor' }), el('b', { class: 'num', text: String(DATA.early_size) })),
        el('div', null, el('span', { text: 'Pre-token in snapshot' }), el('b', { class: 'num', text: String(DATA.scope.pre_token) })),
        el('div', null, el('span', { text: 'Left out by the house rule' }), el('b', { class: 'num', text: String(DATA.scope.excluded) })),
        el('div', null, el('span', { text: 'Live tokens set aside' }), el('b', { class: 'num', text: String(DATA.live_size) })),
        el('div', null, el('span', { text: 'Watchlist floor' }), el('b', { class: 'num', text: fmtUsd(DATA.floor_usd) })),
      ),
    ));

    var hist = buildHistogram();
    if (hist) shell.appendChild(hist);

    var model = el('section', { class: 'model' },
      el('h2', { text: 'How the value is priced' }),
      el('div', { class: 'formula' }, el('b', { text: 'implied value' }), document.createTextNode('  =  TVL  ×  category multiple  ×  growth factor  ×  age factor')),
      el('p', null, el('b', { text: 'Category multiple. ' }), 'For each category, the median market-cap-per-dollar-of-TVL of the live tokens in it, after dropping the ratios outside 1.5 × IQR (four or more comps only), shrunk toward the market-wide median (weight 4) when the category has few traded comps, then clamped to 0.03–', fmtMult(2 * DATA.global_multiple), '. Each live token counts once: weighting by TVL would let a few giants set every price, and the raw ratios run from 0.000x to 400x. A category with no live comps takes the market-wide median of ', fmtMult(DATA.global_multiple), '.'),
      el('p', null, el('b', { text: 'Growth factor. ' }), '1 + 0.35 × tanh((7-day change − category median 7-day change) ÷ 100), the change clamped to −80…+200%. Growth is measured against the protocol’s own line of business: a protocol that grows while its category shrinks earns the boost, and one that merely rides its category’s wave earns none.'),
      el('p', null, el('b', { text: 'Age factor. ' }), '0.8 + 0.2 × (1 − e^(−age ÷ 365)), capped at 1.0. Each year a protocol survives with no token adds less than the last, and there is no hard cutoff. A protocol with no listed date counts at the median pre-token age of ', String(DATA.median_age_days), ' days.'),
      el('p', null, 'The board ranks all ', String(DATA.scope.ranked), ' protocols the house rule leaves rankable, of ', String(DATA.scope.pre_token), ' that record no token. ', String(DATA.scope.excluded), ' are left out: ', DATA.scope.excluded_by_category.map(function (e) { return e.count + ' ' + e.category; }).join(', '), ' by category, and ', String(DATA.scope.excluded_by_name), ' more are versioned pools, wrapped or staked products, or exchange-branded names. No name is special-cased: the same function scores every row, and this page recomputes each row from the snapshot figures and checks the number the board carries.'),
    );
    var multRows = DATA.multiples.map(function (m) {
      return el('tr', null,
        el('td', { text: m.category }),
        el('td', { class: 'num', text: fmtMult(m.multiple) }),
        el('td', { class: 'num', text: String(m.comps) }),
        el('td', { class: 'num', text: String(m.kept) }),
        el('td', { class: 'num', text: m.raw_median === null ? '—' : fmtMult(m.raw_median) }),
      );
    });
    model.appendChild(el('table', { class: 'mult-table' },
      el('caption', { text: 'Comparable multiples by category — Kept is the comps left after the IQR trim.' }),
      el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Multiple' }), el('th', { text: 'Live comps' }), el('th', { text: 'Kept' }), el('th', { text: 'Raw median' }))),
      el('tbody', null, multRows),
    ));
    // The board comes first on the page: the model section follows it, so the
    // first screen a reader sees is the ranked board itself.

    var controls = el('div', { class: 'controls' },
      el('div', { class: 'tabs' },
        el('button', { type: 'button', 'aria-pressed': state.tab === 'pre' ? 'true' : 'false', onclick: function () { state.tab = 'pre'; state.selected = null; setHash(); render(); } }, 'Pre-token board'),
        el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', onclick: function () { state.tab = 'live'; state.selected = null; setHash(); render(); } }, 'Live tokens'),
      ),
      el('input', { type: 'search', placeholder: 'Search name, slug or category…', value: state.q, 'aria-label': 'Search protocols', oninput: function (e) { state.q = e.target.value; setHash(); render(); } }),
      el('select', { 'aria-label': 'Filter by category', onchange: function (e) { state.category = e.target.value; setHash(); render(); } },
        el('option', { value: 'all', text: 'All categories' }),
        categories().map(function (c) { return el('option', { value: c, selected: state.category === c ? 'selected' : null, text: c }); }),
      ),
      el('select', { 'aria-label': 'Sort by', onchange: function (e) { var v = e.target.value; if (v === 'rank') { state.sort = 'rank'; state.dir = 1; } else { state.sort = v; state.dir = -1; } setHash(); render(); } },
        el('option', { value: 'implied', selected: state.sort === 'implied' ? 'selected' : null, text: 'Sort: implied value' }),
        el('option', { value: 'tvl', selected: state.sort === 'tvl' ? 'selected' : null, text: 'Sort: TVL' }),
        el('option', { value: 'growth', selected: state.sort === 'growth' ? 'selected' : null, text: 'Sort: 7-day change' }),
        el('option', { value: 'age', selected: state.sort === 'age' ? 'selected' : null, text: 'Sort: age' }),
        el('option', { value: 'rank', selected: state.sort === 'rank' ? 'selected' : null, text: 'Sort: rank' }),
      ),
      el('span', { class: 'count', id: 'count' }),
    );
    shell.appendChild(controls);

    // The detail view, when one is open, sits directly under the controls and
    // above the table: a deep link (#detail=<slug>) lands on it without any
    // scrolling, and a row click brings the protocol's dossier up at once.
    if (state.selected) {
      var detail = buildDetail(state.selected);
      if (detail) shell.appendChild(detail);
    }

    if (state.tab === 'live') {
      shell.appendChild(el('p', { class: 'live-note', text: 'These protocols already trade. The board shows the market’s own value for them — market cap, not a model — and never ranks them against the pre-token board.' }));
      var liveRows = DATA.live.map(function (p) {
        return el('tr', null,
          el('td', { class: 'num', text: '—' }),
          el('td', null, el('span', { text: p.name + ' ' }), el('span', { class: 'slug', text: p.slug })),
          el('td', { text: p.category || '—' }),
          el('td', { class: 'chains', text: (p.chains || []).slice(0, 2).join(', ') + (p.chains && p.chains.length > 2 ? ' +' + (p.chains.length - 2) : '') }),
          el('td', { class: 'tvl num', text: fmtUsd(p.tvl_usd) }),
          el('td', { class: 'growth num ' + (p.change_7d === null ? '' : p.change_7d >= 0 ? 'up' : 'down'), text: fmtPct(p.change_7d) }),
          el('td', { class: 'age num', text: '—' }),
          el('td', { class: 'value num', text: fmtUsd(p.mcap_usd) }),
        );
      });
      shell.appendChild(el('table', { class: 'board' },
        el('caption', { text: 'Live tokens, by market cap — kept apart from the pre-token board.' }),
        el('thead', null, el('tr', null,
          el('th', { text: 'Rank' }), el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'Chains' }),
          el('th', { text: 'TVL' }), el('th', { text: '7d' }), el('th', { text: 'Age' }), el('th', { text: 'Market cap' }),
        )),
        el('tbody', null, liveRows),
      ));
      var countEl = controls.querySelector('#count');
      if (countEl) countEl.textContent = DATA.live.length + ' live tokens';
    } else {
      var rows = sortedRows(filteredRows());
      var bodyRows = rows.map(function (r) {
        var growthCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down';
        return el('tr', { class: state.selected === r.slug ? 'selected' : null, onclick: function () { state.selected = r.slug; setHash(); render(); } },
          el('td', { class: 'rank', text: String(r.rank) }),
          el('td', null, el('span', { text: r.name + ' ' }), el('span', { class: 'slug', text: r.slug })),
          el('td', { text: r.category || '—' }),
          el('td', { class: 'chains', text: (r.chains || []).slice(0, 2).join(', ') + (r.chains && r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') }),
          el('td', { class: 'tvl num', text: fmtUsd(r.tvl_usd) }),
          el('td', { class: 'growth num ' + growthCls, text: fmtPct(r.change_7d) }),
          el('td', { class: 'age num', text: fmtAge(r.age_days) }),
          el('td', { class: 'value num', text: fmtUsd(r.implied_value_usd) }),
        );
      });
      var table = el('table', { class: 'board' },
        el('caption', { text: 'Pre-token protocols, ranked by implied value. Click a row for its model and farm plan.' }),
        el('thead', null, el('tr', null,
          el('th', null, el('button', { type: 'button', onclick: function () { state.sort = 'rank'; state.dir = 1; render(); }, text: 'Rank' })),
          el('th', { text: 'Protocol' }),
          el('th', { text: 'Category' }),
          el('th', { text: 'Chains' }),
          el('th', null, el('button', { type: 'button', onclick: function () { state.sort = 'tvl'; state.dir = -1; render(); }, text: 'TVL' })),
          el('th', null, el('button', { type: 'button', onclick: function () { state.sort = 'growth'; state.dir = -1; render(); }, text: '7d' })),
          el('th', null, el('button', { type: 'button', onclick: function () { state.sort = 'age'; state.dir = -1; render(); }, text: 'Age' })),
          el('th', null, el('button', { type: 'button', onclick: function () { state.sort = 'implied'; state.dir = -1; render(); }, text: 'Implied value' })),
        )),
        el('tbody', null, bodyRows.length ? bodyRows : [el('tr', null, el('td', { colspan: '8', class: 'empty', text: 'No protocols match this filter.' }))]),
      );
      shell.appendChild(table);
      var countEl2 = controls.querySelector('#count');
      if (countEl2) countEl2.textContent = rows.length + ' of ' + DATA.rows.length + ' rows';
    }

    shell.appendChild(buildCategoryOverview());
    shell.appendChild(model);
    shell.appendChild(el('footer', { class: 'note' },
      el('p', null, 'Implied values are this entry’s own claim, never make.fun’s, and they price a launch as if the protocol’s record stayed as it is. They do not predict whether or when a token is issued. “Records no token” means the snapshot’s DefiLlama record carries none; a protocol may still have a token its record does not carry.'),
      el('p', null, 'Self-check on load: ', String(selfTest.values), ' of ', String(selfTest.rows), ' implied values recomputed to the board’s number; ', String(selfTest.plans), ' of ', String(selfTest.rows), ' farm plans match the page’s recomputation.'),
      el('p', null, 'Snapshot: ', DATA.source, ' · as of ', DATA.as_of, ' · watchlist floor ', fmtUsd(DATA.floor_usd), '.'),
    ));

    app.appendChild(shell);
  }

  readHash();
  render();
})();
