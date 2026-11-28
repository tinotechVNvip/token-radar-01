// Token Radar's dashboard (model radar-2). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a top-10 chart, a filterable table, and a per-protocol
// detail drawer with the model's full score breakdown and the protocol's farm plan. No network:
// every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, watchlistOnly: false };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtUsdCompact(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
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
  function fmtMult(n) { return 'x' + Number(n).toFixed(3); }
  // The model in one function: a row's implied value is its TVL times the five multipliers the model
  // stored for it. The page recomputes the product so the reader can verify the board's arithmetic;
  // the stored multipliers are rounded to four decimals, so a recomputation can differ in the last
  // digits, and rank tie-breaks step a value down by a dollar when rounding ties two neighbours.
  function impliedOf(row) {
    return Math.max(1, Math.round(row.tvl_usd * row.base_multiple * row.growth_multiplier * row.maturity_multiplier * row.breadth_multiplier * row.confidence_multiplier));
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

  // The farm plan below is the same derivation main.ts writes to board.json (lib/model.ts farmSteps):
  // category family, chains, TVL tier, seven-day trend and age decide every step's words. Keep the two
  // implementations in step: the detail drawer must show the plan board.json carries.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 300;
    if (p.tvl_usd >= 1e9) return 250;
    if (p.tvl_usd >= 2.5e8) return 175;
    if (p.tvl_usd >= 5e7) return 125;
    if (p.tvl_usd >= 1.5e7) return 100;
    return 60;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 45;
    if (age < 180) return 60;
    if (age < 365) return 45;
    if (age < 730) return 40;
    return 30;
  }
  function familyOf(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('bridge') >= 0 || c.indexOf('canonical') >= 0) return 'bridge';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('uncollateralized') >= 0) return 'lending';
    if (c.indexOf('liquid staking') >= 0 || c.indexOf('liquid restaking') >= 0 || c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'staking';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'derivatives';
    if (c.indexOf('prediction') >= 0) return 'prediction';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'curator';
    if (c.indexOf('stable') >= 0) return 'stablecoin';
    if (c.indexOf('rwa') >= 0) return 'rwa';
    if (c.indexOf('insurance') >= 0) return 'insurance';
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) return 'dex';
    if (c === 'chain') return 'chain';
    if (c.indexOf('payments') >= 0 || c.indexOf('card') >= 0) return 'payments';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('basis') >= 0 || c.indexOf('indexes') >= 0 || c.indexOf('index') >= 0) return 'yield';
    return 'generic';
  }
  function actionFor(p, capital, chain) {
    var name = p.name;
    switch (familyOf(p)) {
      case 'lending': return 'Supply $' + capital + ' of USDC as collateral to ' + name + ' on ' + chain + ' and leave the deposit untouched so it accrues a full history.';
      case 'dex': return 'Provide $' + capital + ' split evenly across both sides of ' + name + "'s most liquid pool on " + chain + ' and keep the LP position open.';
      case 'bridge': return 'Bridge $' + capital + ' of USDC from Ethereum to ' + chain + ' through ' + name + ', then spend or deposit the bridged funds instead of bridging straight back.';
      case 'staking': return 'Stake $' + capital + ' of the native staking asset through ' + name + ' on ' + chain + ' and keep the liquid receipt token in the same wallet.';
      case 'derivatives': return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small position hedged against a spot holding elsewhere.';
      case 'prediction': return 'Fund ' + name + ' with $' + capital + ' and take one position in its most liquid market, sized so a total loss is acceptable.';
      case 'curator': return 'Deposit $' + capital + ' into the largest ' + name + ' vault on ' + chain + ' and keep the vault shares unmoved for the full holding window.';
      case 'stablecoin': return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it rather than swapping out the same day.';
      case 'rwa': return 'Mint $' + capital + ' of ' + name + "'s yield-bearing asset on " + chain + ' and hold it so the position spans several yield distributions.';
      case 'insurance': return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' for a protocol you actually use, and keep the policy until it expires.';
      case 'chain': return 'Bridge $' + capital + ' of USDC to ' + name + ' and make it your active wallet there for a month of ordinary transactions.';
      case 'payments': return 'Fund a ' + name + ' account with $' + capital + ' and route one real payment or card purchase through it each week.';
      case 'yield': return 'Deposit $' + capital + ' into ' + name + "'s flagship strategy on " + chain + ' and leave auto-compounding switched on.';
      default: return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' through its main app and keep the position open.';
    }
  }
  function secondActionFor(p, capital, chain) {
    var name = p.name;
    var half = Math.max(25, Math.round(capital / 2));
    switch (familyOf(p)) {
      case 'lending': return 'Borrow about $' + half + ' against that collateral on ' + name + ', repay it in full a week later, and repeat once so the wallet shows a complete borrow-repay cycle.';
      case 'dex': return 'Make two swaps of about $' + half + ' each through ' + name + "'s own interface on different days, so the wallet reads as a trader and not only a liquidity provider.";
      case 'bridge': return 'Bridge a second, smaller amount of about $' + half + ' through ' + name + ' at least two weeks later, in the opposite direction, to show two-way usage.';
      case 'staking': return 'Restake or redeposit the receipt token from ' + name + ' into one integrated vault it lists, keeping at least $' + half + ' of the position there.';
      case 'derivatives': return 'Place one limit order and one stop order on ' + name + ' in addition to the hedge, so the account shows ordinary risk management rather than a single trade.';
      case 'prediction': return 'Take a position in a second ' + name + ' market that settles on a different date, keeping the combined stake under $' + capital + '.';
      case 'curator': return 'Add about $' + half + ' to a second ' + name + ' vault with a different risk profile, so the wallet is diversified across the curator' + "'s strategies.";
      case 'stablecoin': return 'Use $' + half + ' of the stable asset inside one app that integrates ' + name + ', such as a lending market, instead of leaving the whole balance idle.';
      case 'rwa': return 'Claim one yield distribution from ' + name + ' through its own page and restake or hold the proceeds in the same wallet.';
      case 'insurance': return 'Renew or extend the ' + name + ' cover once before it lapses, so the wallet shows a continuing policy rather than a one-off purchase.';
      case 'chain': return 'Use two native apps on ' + name + ' each week (one swap, one lending or NFT action) so the wallet builds a believable on-chain footprint.';
      case 'payments': return 'Make one cross-border or online payment of about $' + half + ' through ' + name + ' in a different week from the first, and keep the receipt.';
      case 'yield': return 'Move about $' + half + ' into a second ' + name + ' strategy or vault for at least two weeks, then move it back, to register as an active allocator.';
      default: return 'Repeat the core action on ' + name + ' with about $' + half + ' at least two weeks later, so the wallet shows returning usage instead of a single visit.';
    }
  }
  function trendStepFor(p) {
    var name = p.name;
    var chg = p.change_7d;
    if (chg === null || chg === undefined) {
      return { text: 'The snapshot records no seven-day TVL change for ' + name + ', so start with half the planned capital and add the rest only after two weekly checks show its ' + fmtUsdCompact(p.tvl_usd) + ' TVL holding steady.', cost: 'half the capital committed at first', time: 'two weekly checks of 5 minutes' };
    }
    var pct = (chg > 0 ? '+' : '') + chg.toFixed(1) + '%';
    if (chg <= -10) {
      return { text: name + "'s TVL fell " + pct + " in the snapshot's seven days, so split the position into three weekly tranches and pause if TVL drops another 10% below " + fmtUsdCompact(p.tvl_usd) + ' before adding more.', cost: 'the same capital, committed in thirds', time: 'three weekly tranches' };
    }
    if (chg >= 15) {
      return { text: name + "'s TVL jumped " + pct + ' in seven days, so phase in over two weeks instead of chasing the spike, and size the position as if TVL settles back toward ' + fmtUsdCompact(p.tvl_usd * 0.9) + '.', cost: 'the same capital, committed in halves', time: 'two weekly tranches' };
    }
    return { text: name + "'s TVL moved " + pct + " over the snapshot's seven days, a steady range, so keep a fixed weekly action on the same weekday and let the streak, not the size, build the record.", cost: 'about $2 of gas a week', time: '10 minutes a week' };
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var age = p.age_days;
    var ageText = (age === null || age === undefined) ? 'an unrecorded listing date' : age >= 365 ? (age / 365).toFixed(1) + ' years since listing' : age + ' days since listing';
    var steps = [
      { text: 'Set up a fresh wallet for ' + p.name + ' on ' + chain + ', fund it with about $' + (capital + 25) + ' (position plus gas), and keep its seed phrase offline and never reused elsewhere.', cost: 'under $3 of gas for the setup transaction', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: secondActionFor(p, capital, chain), cost: 'about $' + Math.max(25, Math.round(capital / 2)) + ' more capital and $3 of gas', time: '15 minutes, at least a week after the first action' }
    ];
    if (p.chains && p.chains.length > 1) {
      steps.push({ text: p.name + ' runs on ' + p.chains.length + ' chains in the snapshot, so repeat a $' + Math.max(25, Math.round(capital / 2)) + ' position on ' + p.chains[1] + ' as well; multi-chain usage is the footprint a points program can verify most easily.', cost: 'about $' + Math.max(25, Math.round(capital / 2)) + ' more capital and $5 of bridge and gas fees', time: '20 minutes' });
    } else {
      steps.push({ text: p.name + ' is single-chain on ' + chain + ' in the snapshot, so depth beats spread: add about 10% to the position each month instead of opening wallets on chains it does not serve.', cost: 'about 10% more capital a month', time: '10 minutes a month' });
    }
    steps.push(trendStepFor(p));
    steps.push({ text: 'Hold the combined position for at least ' + hold + ' days' + ' — ' + p.name + ' has ' + ageText + ' and ' + fmtUsdCompact(p.tvl_usd) + ' of TVL, so a hold that spans several weekly snapshots is what separates a farmer from a passer-by.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' });
    steps.push({ text: 'Before withdrawing anything from ' + p.name + ", open its own points or rewards page, claim only from the link it publishes, and log the wallet, dates and every transaction hash in a farm log you keep.", cost: 'no fee to check, and never pay anyone to claim', time: '10 minutes' });
    return steps.map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // On this board a row at or above the floor is a watchlist row by construction: the only other
  // rows are early protocols below the floor.
  function isWatchlist(r) { return r.tvl_usd >= DATA.floor_usd; }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !isWatchlist(r)) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'confidence') { av = a.confidence_multiplier; bv = b.confidence_multiplier; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds all ' + DATA.early_size + ' rankable pre-token protocols below that floor, not a truncated sample. Each implied value is calibrated from the ' + DATA.calibration.peers + ' protocols in this same snapshot that already trade, whose median market cap is ' + DATA.calibration.global_multiple.toFixed(3) + 'x their TVL. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Calibration peers trading' }), el('b', { text: String(DATA.calibration.peers) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function topChart() {
    var top = DATA.rows.slice(0, 10);
    var max = top.length ? top[0].implied_value_usd : 1;
    return el('section', { class: 'panel chart' },
      el('h2', { text: 'Top 10 by implied value' }),
      el('div', { class: 'chart-rows' }, top.map(function (r) {
        return el('button', { type: 'button', class: 'chart-row', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'chart-rank num', text: '#' + r.rank }),
          el('span', { class: 'chart-name', text: r.name }),
          el('span', { class: 'bar chart-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        );
      }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.watchlistOnly ? 'checked' : null });
    wl.addEventListener('change', function () { state.watchlistOnly = wl.checked; render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Scope' }), el('label', { class: 'check' }, wl, el('span', { text: 'Watchlist only' }))),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = Math.max.apply(null, list.map(function (r) { return r.implied_value_usd; }).concat([1]));
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var conf = Math.round(r.confidence_multiplier * 100);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (isWatchlist(r) ? ' · watchlist' : ' · early') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: String((r.chains || []).length) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'conf' + (conf < 100 ? ' conf-low' : ''), text: conf + '%' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Confidence is the model discount for data the snapshot does not record. Select a row for its score breakdown and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            el('th', { scope: 'col', text: 'Chains' }),
            sortHeader('implied', 'Implied value'),
            sortHeader('confidence', 'Confidence')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and their market-cap-to-TVL ratios are the calibration set the pre-token multiples come from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var top = DATA.rows[0];
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed (' + DATA.model_version + ')' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl x calibrated_multiple x growth x maturity x breadth x confidence )'
      ),
      el('ul', { class: 'method' },
        el('li', null, el('b', { text: 'Calibrated multiple. ' }), 'The snapshot\'s own trading protocols are the yardstick: for each, market cap divided by TVL. A row\'s multiple is the geometric blend of two shrinkage-weighted medians of that set — its category\'s median and its TVL band\'s median — each pulled toward the global median (' + DATA.calibration.global_multiple.toFixed(3) + 'x across ' + DATA.calibration.peers + ' peers) when few peers back it, and clipped to [0.03, 1.50]. This captures the size effect a flat multiple misses: in this snapshot, big protocols trade at far lower multiples of TVL than small ones.'),
        el('li', null, el('b', { text: 'Growth. ' }), 'Seven-day TVL change with gains damped logarithmically (a +4,000% week is an anomaly, not a trend) and losses counted close to face value down to -60%.'),
        el('li', null, el('b', { text: 'Maturity. ' }), 'Age since first listing, saturating at four years: the best record of how long a protocol has run, and survived, with no token.'),
        el('li', null, el('b', { text: 'Breadth. ' }), '+3% per extra chain served, capped at six: distribution already achieved before any token exists.'),
        el('li', null, el('b', { text: 'Confidence. ' }), 'A discount for what the snapshot does not record: no seven-day change (x0.92), no listing date (x0.93), a one-week move beyond 150% (x0.90), or a category with no trading peers to calibrate from (x0.95).')
      ),
      top ? el('p', { class: 'sub', text: 'Worked example, rank 1: ' + top.name + ' — TVL ' + fmtUsd(top.tvl_usd) + ' x multiple ' + top.base_multiple.toFixed(4) + ' x growth ' + top.growth_multiplier.toFixed(3) + ' x maturity ' + top.maturity_multiplier.toFixed(3) + ' x breadth ' + top.breadth_multiplier.toFixed(3) + ' x confidence ' + top.confidence_multiplier.toFixed(3) + ' = ' + fmtUsd(top.implied_value_usd) + '. Open any row for its own breakdown.' }) : null
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (isWatchlist(row) ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    var recomputed = impliedOf(row);
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value: score breakdown' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Calibrated multiple (' + row.calibration_peers + ' category peers)' }), el('b', { class: 'num', text: row.base_multiple.toFixed(4) + 'x' })),
        el('div', null, el('span', { text: 'Seven-day growth ' + fmtPct(row.change_7d) }), el('b', { class: 'num', text: fmtMult(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity, age ' + fmtAge(row.age_days) }), el('b', { class: 'num', text: fmtMult(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Breadth, ' + (row.chains || []).length + ' chains' }), el('b', { class: 'num', text: fmtMult(row.breadth_multiplier) })),
        el('div', null, el('span', { text: 'Confidence in the data' }), el('b', { class: 'num', text: fmtMult(row.confidence_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. Multiplying the figures above gives ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : '; the small difference is the rounding of the displayed multipliers and any one-dollar rank tie-break.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    if (state.tab === 'pre-token') shell.appendChild(topChart());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
