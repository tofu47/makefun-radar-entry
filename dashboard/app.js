// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, a filterable table, a per-protocol detail view with the model's own inputs and the
// protocol's farm plan, and the live-token set kept apart. No network: every byte it shows is in data.js.
//
// The page recomputes each row's implied value from the snapshot figures and checks the number
// board.json carries, and it re-derives each farm plan from the same rules main.ts uses, so the page's
// code and the board's data are visibly the same arithmetic. Deep links: #detail=<slug> opens a
// protocol, #cat=<category> filters to a category, #q=<text> searches, #tab=live shows live tokens.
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

  // The model in one function, the same arithmetic lib/model.ts runs: TVL times the category multiple,
  // times a tanh-dampened growth factor, times a log age factor. The page recomputes every row and
  // checks it against board.json, so a screen with no data behind it cannot stand.
  function growthFactor(change7d) {
    var g = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, change7d === null || change7d === undefined ? 0 : change7d));
    return 1 + DATA.model.growth_weight * Math.tanh(g / 100);
  }
  function ageFactor(ageDays) {
    var a = ageDays === null || ageDays === undefined ? DATA.median_age_days : ageDays;
    var f = DATA.model.age_floor + DATA.model.age_range * (Math.log(1 + Math.max(0, a)) / Math.log(1 + DATA.model.age_days));
    return Math.min(1, f);
  }
  function impliedOf(row) {
    return Math.max(1, Math.round(row.tvl_usd * row.multiple * growthFactor(row.change_7d) * ageFactor(row.age_days)));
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
  function farmSteps(p) {
    var chain = chainOf(p);
    var second = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var steps = [
      { text: 'Open a fresh wallet on ' + chain + ' that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot or a chat.', cost: 'nothing to open', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: 'Return once a week and repeat one qualifying action — a deposit, a swap, a vote or a borrow, whichever the protocol counts — so the wallet reads as a user, not a passer-by.', cost: gas + ' a week', time: '10 minutes a week' },
    ];
    if (second) steps.push({ text: 'Use the same wallet on ' + second + ' too: repeat the core action there with another $' + Math.round(capital / 2) + ' so the activity spans more than one chain.', cost: 'another $' + Math.round(capital / 2) + ' of capital and ' + gasFor(second), time: '20 minutes' });
    else steps.push({ text: 'Add a second position in the protocol’s main pool on ' + chain + ' with another $' + Math.round(capital / 2) + ' so the wallet shows depth, not a single deposit.', cost: 'another $' + Math.round(capital / 2) + ' of capital and ' + gas, time: '15 minutes' });
    steps.push(
      { text: 'Hold the position for at least ' + hold + ' days and check the protocol’s own points or rewards page weekly; claim only from links the protocol itself publishes.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days, 5 minutes a week to check' },
      { text: 'Keep a farm log — wallet, dates, amounts, transaction hashes — and when you unwind, withdraw in two steps over two days so the position’s history stays readable.', cost: gas + ' to unwind', time: '5 minutes to log, 10 minutes to exit' },
    );
    return steps.map(function (s) {
      var t = s.text + ' Cost: ' + s.cost + '. Time: ' + s.time + '.';
      if (t.length > 600) t = t.slice(0, 596) + '...';
      return t;
    });
  }
  function planAgrees(row) {
    var mine = farmSteps(row);
    if (mine.length !== row.farm_steps.length) return false;
    for (var i = 0; i < mine.length; i++) if (mine[i] !== row.farm_steps[i]) return false;
    return true;
  }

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

  /** The detail view for one board row: the model broken down and the farm plan. */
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
    return el('section', { class: 'detail', 'aria-label': 'Protocol detail' },
      el('header', null,
        el('div', null,
          el('h2', { text: '#' + row.rank + ' — ' + row.name }),
          el('p', { class: 'sub', text: (row.category || 'Uncategorized') + ' · ' + (row.chains || []).join(', ') + ' · records no token · listed ' + (row.listed_at || 'unknown') }),
        ),
        el('button', { type: 'button', class: 'close', onclick: function () { state.selected = null; setHash(); render(); }, text: 'Close' }),
      ),
      el('div', { class: 'math' },
        el('div', null, el('div', { class: 'k', text: 'TVL' }), el('div', { class: 'v', text: fmtUsd(row.tvl_usd) }), el('div', { class: 'n', text: 'snapshot figure' })),
        el('div', null, el('div', { class: 'k', text: 'Multiple' }), el('div', { class: 'v', text: fmtMult(row.multiple) }), el('div', { class: 'n', text: row.multiple_comps + ' live comps in ' + (row.category || 'Uncategorized') })),
        el('div', null, el('div', { class: 'k', text: 'Growth factor' }), el('div', { class: 'v', text: row.growth_factor.toFixed(3) + '×' }), el('div', { class: 'n', text: '7d ' + fmtPct(row.change_7d) })),
        el('div', null, el('div', { class: 'k', text: 'Age factor' }), el('div', { class: 'v', text: row.age_factor.toFixed(3) + '×' }), el('div', { class: 'n', text: fmtAge(row.age_days) + ' since listing' })),
        el('div', null, el('div', { class: 'k', text: 'Implied value' }), el('div', { class: 'v', text: fmtUsd(row.implied_value_usd) }), el('div', { class: 'n', text: agrees ? 'recomputed here: ' + fmtFull(recomputed) + ' — matches the board' : 'recomputed here: ' + fmtFull(recomputed) + ' — differs from the board' })),
      ),
      el('h3', { text: 'How to farm it' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) { return el('li', { text: s }); })),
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
          ': what live tokens in the same line of business trade at per dollar of TVL, bent by the protocol’s own 7-day growth and how long it has run with no token. It does not predict whether or when a token is issued.'),
      ),
      el('div', { class: 'facts' },
        el('div', null, el('span', { text: 'Protocols in snapshot' }), el('b', { class: 'num', text: String(DATA.protocols_size) })),
        el('div', null, el('span', { text: 'Watchlist protocols' }), el('b', { class: 'num', text: String(DATA.watchlist_size) })),
        el('div', null, el('span', { text: 'Board rows (all rankable)' }), el('b', { class: 'num', text: String(DATA.board_size) })),
        el('div', null, el('span', { text: 'Early finds below the floor' }), el('b', { class: 'num', text: String(DATA.early_size) })),
        el('div', null, el('span', { text: 'Live tokens set aside' }), el('b', { class: 'num', text: String(DATA.live_size) })),
        el('div', null, el('span', { text: 'Watchlist floor' }), el('b', { class: 'num', text: fmtUsd(DATA.floor_usd) })),
      ),
    ));

    var model = el('section', { class: 'model' },
      el('h2', { text: 'How the value is priced' }),
      el('div', { class: 'formula' }, el('b', { text: 'implied value' }), document.createTextNode('  =  TVL  ×  category multiple  ×  growth factor  ×  age factor')),
      el('p', null, el('b', { text: 'Category multiple. ' }), 'For each category, the median market-cap-per-dollar-of-TVL of the live tokens in it, shrunk toward the market-wide median (weight 4) when the category has few traded comps, then clamped to 0.03–', fmtMult(2 * DATA.global_multiple), '. A category with no live comps takes the market-wide median of ', fmtMult(DATA.global_multiple), '.'),
      el('p', null, el('b', { text: 'Growth factor. ' }), '1 + 0.35 × tanh(7-day change ÷ 100), the change clamped to −80…+200%. A tanh curve, so one wild week cannot double a value and a bad week cannot halve it.'),
      el('p', null, el('b', { text: 'Age factor. ' }), '0.8 + 0.2 × ln(1 + age) ÷ ln(731), capped at 1.0. A newborn counts at 0.8, a two-year protocol at 1.0. A protocol with no listed date counts at the median pre-token age.'),
      el('p', null, 'No name is special-cased: the same function scores every row, and this page recomputes each row from the snapshot figures and checks the number the board carries.'),
    );
    var multRows = DATA.multiples.map(function (m) {
      return el('tr', null,
        el('td', { text: m.category }),
        el('td', { class: 'num', text: fmtMult(m.multiple) }),
        el('td', { class: 'num', text: String(m.comps) }),
        el('td', { class: 'num', text: m.raw_median === null ? '—' : fmtMult(m.raw_median) }),
      );
    });
    model.appendChild(el('table', { class: 'mult-table' },
      el('caption', { text: 'Comparable multiples by category' }),
      el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Multiple' }), el('th', { text: 'Live comps' }), el('th', { text: 'Raw median' }))),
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

    shell.appendChild(model);
    shell.appendChild(el('footer', { class: 'note' },
      el('p', null, 'Implied values are this entry’s own claim, never make.fun’s, and they price a launch as if the protocol’s record stayed as it is. They do not predict whether or when a token is issued. “Records no token” means the snapshot’s DefiLlama record carries none; a protocol may still have a token its record does not carry.'),
      el('p', null, 'Snapshot: ', DATA.source, ' · as of ', DATA.as_of, ' · watchlist floor ', fmtUsd(DATA.floor_usd), '.'),
    ));

    app.appendChild(shell);
  }

  readHash();
  render();
})();
