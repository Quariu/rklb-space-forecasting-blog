/* Gleichschritt ohne Vorsprung, charts and interactions for the blog.
   No external libraries. All data comes from assets/data/blog-data.js,
   which blog/scripts/build_data.py generates from the project files.
   Every chart is redrawn at the width of its container, so text in the
   charts keeps its real size on phones and desktops. */
(function () {
  'use strict';

  var D = window.BLOG_DATA;
  if (!D) {
    document.querySelectorAll('.chart').forEach(function (n) {
      n.textContent = 'Die Daten für diese Grafik konnten nicht geladen werden.';
    });
    return;
  }

  // ------------------------------------------------------------------ constants
  var NS = 'http://www.w3.org/2000/svg';
  var C = {
    market: '#1f5fbf', space: '#2e9e4f', ink: '#1b1f24', ink2: '#3d434b',
    ink3: '#626973', rule: '#d9dde2', ruleSoft: '#eaecef', zero: '#8a8f98', band: '#eef0f3',
    paper: '#ffffff', bar: '#c4c9d0'
  };
  var GROUP = { RKLB: 'rklb', SPY: 'market', QQQ: 'market', RDW: 'space', PL: 'space', LUNR: 'space', ASTS: 'space' };
  var GROUP_COLOR = { rklb: C.ink, market: C.market, space: C.space };
  var NAMES = {
    RKLB: 'Rocket Lab', RDW: 'Redwire', PL: 'Planet Labs', LUNR: 'Intuitive Machines',
    ASTS: 'AST SpaceMobile', SPY: 'S&P 500 (SPY)', QQQ: 'Nasdaq-100 (QQQ)'
  };
  var MODEL = { zero: 'Zero Return', majority: 'Majority Direction', var: 'VAR', xgb: 'XGBoost', moirai: 'Moirai' };
  var WIN = { expanding: 'wachsend', moving: 'gleitend' };
  var WIN_SHORT = { expanding: 'w.', moving: 'g.' };
  var FEAT = { rklb: 'nur Rocket Lab', market: 'Market', space: 'Market + Space' };
  var MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  var MON_S = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
  var WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var PCT = ' %';
  var MINUS = '−';

  // ------------------------------------------------------------------ formatting
  function pd(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function ms(s) { return pd(s).getTime(); }
  function fmtDate(s, weekday) {
    var d = pd(s);
    var out = d.getUTCDate() + '. ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
    return weekday ? WD[d.getUTCDay()] + ', ' + out : out;
  }
  function fmtDateShort(s) { var d = pd(s); return d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCFullYear(); }
  function fixed(v, d) { var f = Math.pow(10, d); return (Math.round(Math.abs(v) * f * (1 + 1e-12)) / f).toFixed(d); }
  function num(v, d) {
    if (d === undefined) d = 1;
    var s = fixed(v, d);
    return (v < 0 && +s !== 0 ? MINUS : '') + s;
  }
  function signed(v, d) {
    if (d === undefined) d = 1;
    var s = fixed(v, d);
    if (+s === 0) return s;
    return (v < 0 ? MINUS : '+') + s;
  }

  // ------------------------------------------------------------------ svg helpers
  function el(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function txt(parent, x, y, str, attrs) {
    var a = attrs || {};
    a.x = x; a.y = y;
    // CSS (.chart text) would override a fill attribute, so colour goes into style
    if (a.fill) { a.style = 'fill:' + a.fill + (a['font-weight'] ? ';font-weight:' + a['font-weight'] : ''); delete a.fill; }
    var t = el('text', a, parent);
    t.textContent = str;
    return t;
  }
  function newSvg(container, w, h) {
    var old = container.querySelector('svg');
    if (old) old.remove();
    var s = el('svg', { viewBox: '0 0 ' + w + ' ' + h, width: w, height: h, 'aria-hidden': 'true', focusable: 'false' });
    container.appendChild(s);
    return s;
  }
  function lin(d0, d1, r0, r1) {
    var f = function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); };
    f.invert = function (p) { return d0 + (p - r0) / (r1 - r0) * (d1 - d0); };
    return f;
  }
  function logS(d0, d1, r0, r1) {
    var a = Math.log(d0), b = Math.log(d1);
    return function (v) { return r0 + (Math.log(v) - a) / (b - a) * (r1 - r0); };
  }
  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  function ticks(min, max, n) {
    var step = niceStep((max - min) / n), out = [];
    for (var v = Math.ceil(min / step - 1e-9) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function path(points) {
    var d = '';
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (p === null) continue;
      d += (d === '' || points[i - 1] === null ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1);
    }
    return d;
  }
  function yearTicks(t0, t1) {
    var out = [], y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear();
    for (var y = y0; y <= y1 + 1; y++) {
      var t = Date.UTC(y, 0, 1);
      if (t >= t0 && t <= t1) out.push({ t: t, label: String(y) });
    }
    return out;
  }
  function svgPoint(svg, e) {
    var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    return { x: (e.clientX - r.left) * vb.width / r.width, y: (e.clientY - r.top) * vb.height / r.height };
  }
  function nearestIndex(xs, x) {
    var lo = 0, hi = xs.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (xs[mid] < x) lo = mid; else hi = mid; }
    return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
  }
  // Marker shapes: identity is never colour alone
  function marker(g, kind, x, y, r) {
    if (kind === 'market') {
      el('circle', { cx: x, cy: y, r: r + 2, fill: C.paper }, g);
      return el('circle', { cx: x, cy: y, r: r, fill: C.market }, g);
    }
    if (kind === 'space') {
      var s = r * 1.15;
      el('path', { d: 'M' + x + ',' + (y - s - 2) + 'L' + (x + s + 2) + ',' + y + 'L' + x + ',' + (y + s + 2) + 'L' + (x - s - 2) + ',' + y + 'Z', fill: C.paper }, g);
      return el('path', { d: 'M' + x + ',' + (y - s) + 'L' + (x + s) + ',' + y + 'L' + x + ',' + (y + s) + 'L' + (x - s) + ',' + y + 'Z', fill: C.paper, stroke: C.space, 'stroke-width': 2 }, g);
    }
    // baseline (only Rocket Lab): grey square
    el('rect', { x: x - r - 2, y: y - r - 2, width: 2 * r + 4, height: 2 * r + 4, fill: C.paper }, g);
    return el('rect', { x: x - r * 0.85, y: y - r * 0.85, width: r * 1.7, height: r * 1.7, fill: C.zero }, g);
  }

  // ------------------------------------------------------------------ tooltip
  var tip = document.getElementById('tooltip');
  function placeTip(x, y) {
    var r = tip.getBoundingClientRect();
    var left = x + 14, top = y + 14;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > window.innerHeight - 8) top = y - r.height - 14;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }
  function showTip(html, e) { tip.innerHTML = html; tip.hidden = false; placeTip(e.clientX, e.clientY); }
  function hideTip() { tip.hidden = true; }
  function bindTip(node, html) {
    node.addEventListener('pointerenter', function (e) { showTip(typeof html === 'function' ? html() : html, e); });
    node.addEventListener('pointermove', function (e) { placeTip(e.clientX, e.clientY); });
    node.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') hideTip(); });
  }
  document.addEventListener('pointerdown', function (e) { if (!e.target.closest || !e.target.closest('.chart')) hideTip(); });
  window.addEventListener('scroll', hideTip, { passive: true });
  function row(label, value) { return '<div class="tt-row"><span>' + label + '</span><b>' + value + '</b></div>'; }

  // Crosshair for time series: xs are pixel positions in ascending order
  function crosshair(svg, box, xs, html, mark) {
    var g = el('g', {}, svg);
    var line = el('line', { class: 'hover-line', y1: box.top, y2: box.bottom, visibility: 'hidden' }, g);
    var dots = el('g', {}, g);
    var hit = el('rect', { x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top, class: 'hit' }, svg);
    function move(e) {
      var i = nearestIndex(xs, svgPoint(svg, e).x);
      line.setAttribute('x1', xs[i]); line.setAttribute('x2', xs[i]); line.setAttribute('visibility', 'visible');
      while (dots.firstChild) dots.removeChild(dots.firstChild);
      if (mark) mark(dots, i);
      showTip(html(i), e);
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', function (e) {
      line.setAttribute('visibility', 'hidden');
      while (dots.firstChild) dots.removeChild(dots.firstChild);
      if (e.pointerType !== 'touch') hideTip();
    });
  }

  function xAxisYears(svg, x, t0, t1, y, opts) {
    var g = el('g', { class: 'axis' }, svg);
    var tks = yearTicks(t0, t1);
    var startYear = new Date(t0).getUTCFullYear();
    if (Date.UTC(startYear, 0, 1) < t0 && (!tks.length || x(tks[0].t) - x(t0) > 44)) tks.unshift({ t: t0, label: String(startYear) });
    tks.forEach(function (tk) {
      var px = x(tk.t);
      el('line', { x1: px, x2: px, y1: y, y2: y + 4 }, g);
      txt(g, px + 3, y + 15, tk.label, { class: 't-muted' + (opts && opts.small ? ' t-small' : '') });
    });
  }

  // Axis titles: every axis says what it shows
  function axisTitle(svg, x, y, str, anchor) {
    return txt(svg, x, y, str, { class: 't-small t-axis', 'text-anchor': anchor || 'start' });
  }
  // y-axis title, turned by 90 degrees and centred along the axis
  function yTitle(svg, y0, y1, str, x) {
    var xx = x || 11, cy = (y0 + y1) / 2;
    return txt(svg, xx, cy, str, { class: 't-small t-axis', 'text-anchor': 'middle', transform: 'rotate(-90 ' + xx + ' ' + cy + ')' });
  }
  var YT = 22; // room on the left for a y-axis title

  // De-collide end labels vertically (simple relaxation)
  function spread(items, minGap, lo, hi) {
    items.sort(function (a, b) { return a.y - b.y; });
    for (var iter = 0; iter < 60; iter++) {
      var moved = false;
      for (var i = 1; i < items.length; i++) {
        var gap = items[i].y - items[i - 1].y;
        if (gap < minGap) {
          var push = (minGap - gap) / 2;
          items[i - 1].y -= push; items[i].y += push; moved = true;
        }
      }
      items.forEach(function (it) { it.y = Math.max(lo, Math.min(hi, it.y)); });
      if (!moved) break;
    }
    return items;
  }

  // ------------------------------------------------------------------ chart registry
  var charts = {};
  function register(name, fn) { charts[name] = fn; }

  // ================================================================== HERO
  register('hero', function (node, w) {
    var dates = D.prices.dates, vals = D.prices.rklb;
    var small = w < 560;
    var h = small ? 250 : Math.round(Math.min(400, Math.max(300, w * 0.36)));
    var m = { t: 16, r: small ? 8 : 84, b: 42, l: YT };
    var svg = newSvg(node, w, h);
    var t0 = ms(dates[0]), t1 = ms(dates[dates.length - 1]);
    var x = lin(t0, t1, m.l, w - m.r - (small ? 0 : 0));
    var y = lin(0, 160, h - m.b, m.t);
    var grid = el('g', { class: 'grid' }, svg);
    [0, 50, 100, 150].forEach(function (v) {
      el('line', { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), stroke: v === 0 ? C.rule : C.ruleSoft }, grid);
      if (v > 0) txt(svg, m.l, y(v) - 5, v + ' $', { class: 't-muted t-small' });
    });
    var pts = vals.map(function (v, i) { return [x(ms(dates[i])), y(v)]; });
    el('path', { d: path(pts) + 'L' + x(t1) + ',' + y(0) + 'L' + x(t0) + ',' + y(0) + 'Z', fill: C.ink, 'fill-opacity': 0.05 }, svg);
    el('path', { d: path(pts), fill: 'none', stroke: C.ink, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    xAxisYears(svg, x, t0, t1, h - m.b, { small: true });
    yTitle(svg, m.t, h - m.b, 'Schlusskurs in US-Dollar');
    axisTitle(svg, (m.l + w - m.r) / 2, h - 4, 'Datum', 'middle');

    // annotations: start, peak, end
    var iMax = vals.indexOf(Math.max.apply(null, vals)), iEnd = vals.length - 1, iStart = 0;
    var ann = el('g', {}, svg);
    function dot(i) { el('circle', { cx: pts[i][0], cy: pts[i][1], r: 4, fill: C.ink, stroke: C.paper, 'stroke-width': 2 }, ann); }
    dot(iStart); dot(iMax); dot(iEnd);
    // the day the article starts with
    var iJan = dates.indexOf(D.lede.date);
    if (iJan > 0) {
      var jx = pts[iJan][0], jy = pts[iJan][1];
      el('line', { x1: jx, x2: jx, y1: jy - 8, y2: jy - 46, stroke: C.ink3, 'stroke-width': 1 }, ann);
      dot(iJan);
      txt(ann, jx, jy - 64, small ? '21.1.2025' : '21. Januar 2025', { class: 't-small t-strong', 'text-anchor': 'middle' });
      txt(ann, jx, jy - 50, 'Rocket Lab ' + signed(D.lede.same.RKLB * 100, 1) + PCT, { class: 't-muted t-small', 'text-anchor': 'middle' });
    }
    var sx = pts[iStart][0], sy = pts[iStart][1];
    txt(ann, sx + 4, sy - 26, num(vals[iStart], 2) + ' $', { class: 't-strong' });
    txt(ann, sx + 4, sy - 12, small ? MON_S[pd(dates[iStart]).getUTCMonth()] + ' ' + dates[iStart].slice(0, 4) : fmtDate(dates[iStart]), { class: 't-muted t-small' });
    var px = pts[iMax][0], py = pts[iMax][1];
    txt(ann, px - 10, py + 4, num(vals[iMax], 2) + ' $', { class: 't-strong', 'text-anchor': 'end' });
    txt(ann, px - 10, py + 18, small ? 'Mai 2026' : 'Höchststand, ' + fmtDate(dates[iMax]), { class: 't-muted t-small', 'text-anchor': 'end' });
    var ex = pts[iEnd][0], ey = pts[iEnd][1];
    if (small) {
      txt(ann, ex, ey + 30, num(vals[iEnd], 2) + ' $', { class: 't-strong halo', 'text-anchor': 'end' });
      txt(ann, ex, ey + 44, 'Sept. 2026', { class: 't-muted t-small halo', 'text-anchor': 'end' });
    } else {
      txt(ann, ex + 8, ey + 4, num(vals[iEnd], 2) + ' $', { class: 't-strong' });
      txt(ann, ex + 8, ey + 18, '30. Sept. 2026', { class: 't-muted t-small' });
    }

    crosshair(svg, { left: m.l, right: w - m.r, top: m.t, bottom: h - m.b }, pts.map(function (p) { return p[0]; }),
      function (i) { return '<b>' + fmtDate(dates[i]) + '</b>' + row('Schlusskurs', num(vals[i], 2) + ' $'); },
      function (g, i) { el('circle', { cx: pts[i][0], cy: pts[i][1], r: 4, fill: C.ink }, g); });
  });

  // ================================================================== LEDE
  // One chart, one axis. The switch above the chart picks the day.
  var ledeState = { key: 'same' };
  register('lede', function (node, w) {
    var order = ['RKLB', 'RDW', 'PL', 'LUNR', 'ASTS', 'SPY', 'QQQ'];
    var key = ledeState.key;
    var date = key === 'same' ? D.lede.date : D.lede.next;
    var labelW = (w < 420 ? 112 : 170) + YT;
    var rowH = 30, top = 8;
    var h = top + order.length * rowH + 44;
    var svg = newSvg(node, w, h);
    var allVals = [];
    ['same', 'after'].forEach(function (k) { order.forEach(function (t) { allVals.push(D.lede[k][t] * 100); }); });
    var lo = Math.min(-10, Math.floor(Math.min.apply(null, allVals) / 10) * 10);
    var hi = Math.max(50, Math.ceil(Math.max.apply(null, allVals) / 10) * 10);
    var x = lin(lo, hi, labelW + 8, w - 60);
    var bottom = top + order.length * rowH;
    ticks(lo, hi, 6).forEach(function (v) {
      el('line', { x1: x(v), x2: x(v), y1: top, y2: bottom, stroke: v === 0 ? C.ink3 : C.ruleSoft }, svg);
      txt(svg, x(v), bottom + 16, (v > 0 ? '+' : '') + num(v, 0) + PCT, { class: 't-muted t-small', 'text-anchor': 'middle' });
    });
    yTitle(svg, top, bottom, 'Titel');
    axisTitle(svg, (labelW + 8 + w - 60) / 2, bottom + 36, 'Kursveränderung gegenüber dem Vortag in %', 'middle');
    order.forEach(function (t, i) {
      var v = D.lede[key][t] * 100;
      var yy = top + i * rowH;
      txt(svg, YT, yy + 19, t, { class: 't-strong' });
      txt(svg, YT + 48, yy + 19, NAMES[t].replace(/ \(.*\)/, ''), { class: 't-muted t-small' });
      var x0 = x(Math.min(0, v)), x1 = x(Math.max(0, v));
      var bar = el('rect', { x: x0, y: yy + 7, width: Math.max(1.5, x1 - x0), height: 16, fill: GROUP_COLOR[GROUP[t]], rx: 2 }, svg);
      txt(svg, v >= 0 ? x1 + 6 : x0 - 6, yy + 19, signed(v, 1) + PCT, { class: 't-small', 'text-anchor': v >= 0 ? 'start' : 'end', fill: C.ink });
      bindTip(bar, '<b>' + NAMES[t] + '</b>' + row(fmtDate(date, true), signed(v, 1) + PCT));
    });
  });

  // ================================================================== PRICE PATHS
  // All seven titles on one log axis. Clicking a name highlights that title.
  var multiState = { pinned: null };
  var MULTI_ORDER = ['RKLB', 'ASTS', 'RDW', 'PL', 'LUNR', 'QQQ', 'SPY'];
  function multiActive() { return multiState.pinned; }
  register('multiples', function (node, w) {
    var dates = D.prices.dates;
    var small = w < 560;
    var h = small ? 300 : 400;
    var m = { t: 12, r: small ? 64 : 120, b: 42, l: 40 + YT };
    var svg = newSvg(node, w, h);
    var t0 = ms(dates[0]), t1 = ms(dates[dates.length - 1]), tTest = ms(D.meta.testStart);
    var all = [];
    MULTI_ORDER.forEach(function (t) { all = all.concat(D.prices.rebased[t]); });
    var lo = Math.min.apply(null, all) * 0.9, hi = Math.max.apply(null, all) * 1.1;
    var x = lin(t0, t1, m.l, w - m.r), y = logS(lo, hi, h - m.b, m.t);
    el('rect', { x: x(tTest), y: m.t, width: w - m.r - x(tTest), height: h - m.b - m.t, class: 'test-band' }, svg);
    txt(svg, x(tTest) + 4, m.t + 12, 'Test', { class: 't-muted t-small' });
    [0.25, 0.5, 1, 2, 4, 8, 16, 32].filter(function (v) { return v >= lo && v <= hi; }).forEach(function (v) {
      el('line', { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), stroke: v === 1 ? C.ink3 : C.ruleSoft }, svg);
      txt(svg, m.l - 6, y(v) + 4, '×' + v, { class: 't-muted t-small', 'text-anchor': 'end' });
    });
    xAxisYears(svg, x, t0, t1, h - m.b, { small: true });
    yTitle(svg, m.t, h - m.b, 'Wert relativ zum Startwert (log. Skala)');
    axisTitle(svg, (m.l + w - m.r) / 2, h - 4, 'Datum', 'middle');

    var active = multiActive();
    var xs = dates.map(function (d) { return x(ms(d)); });
    var pts = {};
    MULTI_ORDER.forEach(function (t) { pts[t] = D.prices.rebased[t].map(function (v, i) { return [xs[i], y(v)]; }); });
    // draw faded lines first, the active (or Rocket Lab) line last
    var drawOrder = MULTI_ORDER.slice().reverse();
    var front = active || 'RKLB';
    drawOrder.splice(drawOrder.indexOf(front), 1); drawOrder.push(front);
    drawOrder.forEach(function (t) {
      var isActive = t === active;
      var color = active && !isActive ? '#c4c9d0' : GROUP_COLOR[GROUP[t]];
      var width = isActive ? 2.6 : t === 'RKLB' && !active ? 2.2 : 1.4;
      el('path', { d: path(pts[t]), fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-opacity': active && !isActive ? 0.9 : 1 }, svg);
    });
    // end labels, de-collided
    var labels = spread(MULTI_ORDER.map(function (t) {
      var s = D.prices.rebased[t];
      return { t: t, y: y(s[s.length - 1]) + 4, v: s[s.length - 1] };
    }), 15, m.t + 8, h - m.b);
    labels.forEach(function (l) {
      var dim = active && l.t !== active;
      txt(svg, w - m.r + 6, l.y, small ? l.t : l.t + '  ×' + num(l.v, l.v < 10 ? 1 : 0), { class: 't-small' + (dim ? ' t-muted' : ' t-strong') });
    });

    // hover shows the values of all titles on that day; highlighting only via the buttons
    var hit = el('rect', { x: m.l, y: m.t, width: w - m.r - m.l, height: h - m.b - m.t, class: 'hit' }, svg);
    var hl = el('line', { class: 'hover-line', y1: m.t, y2: h - m.b, visibility: 'hidden' }, svg);
    hit.addEventListener('pointermove', function (e) {
      var p = svgPoint(svg, e), i = nearestIndex(xs, p.x);
      var best = multiState.pinned;
      hl.setAttribute('x1', xs[i]); hl.setAttribute('x2', xs[i]); hl.setAttribute('visibility', 'visible');
      var rows = MULTI_ORDER.slice().sort(function (a, b) { return D.prices.rebased[b][i] - D.prices.rebased[a][i]; })
        .map(function (t) { var r = row(t, '×' + num(D.prices.rebased[t][i], 2)); return t === best ? r.replace('<span>', '<span><b>').replace('</span>', '</b></span>') : r; }).join('');
      showTip('<b>' + fmtDate(dates[i]) + '</b>' + rows, e);
    });
    hit.addEventListener('pointerleave', function (e) {
      hl.setAttribute('visibility', 'hidden');
      if (e.pointerType !== 'touch') hideTip();
    });
    syncLegend();
  });
  function redrawMulti() {
    var node = document.querySelector('[data-chart="multiples"]');
    if (node) charts.multiples(node, Math.round(node.getBoundingClientRect().width));
  }
  function syncLegend() {
    var active = multiActive();
    document.querySelectorAll('[data-legend="multiples"] .legend__item').forEach(function (b) {
      var on = b.getAttribute('data-t') === active;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', b.getAttribute('data-t') === multiState.pinned ? 'true' : 'false');
    });
  }
  (function buildLegend() {
    var box = document.querySelector('[data-legend="multiples"]');
    if (!box) return;
    MULTI_ORDER.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'legend__item'; b.setAttribute('data-t', t); b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<span class="legend__swatch" style="background:' + GROUP_COLOR[GROUP[t]] + '"></span>' + NAMES[t].replace(/ \(.*\)/, '');
      b.addEventListener('click', function () { multiState.pinned = multiState.pinned === t ? null : t; redrawMulti(); });
      box.appendChild(b);
    });
  })();

  // ================================================================== RKLB RETURNS
  register('returns', function (node, w) {
    var small = w < 560;
    var dates = D.returnsRklb.dates, vals = D.returnsRklb.log.map(function (v) { return v * 100; });
    var h = small ? 240 : 300;
    var m = { t: 26, r: 4, b: 40, l: 34 + YT };
    var svg = newSvg(node, w, h);
    var t0 = ms(dates[0]), t1 = ms(dates[dates.length - 1]), tTest = ms(D.meta.testStart);
    var maxAbs = Math.ceil(Math.max.apply(null, vals.map(Math.abs)) / 10) * 10;
    var x = lin(t0, t1, m.l, w - m.r), y = lin(-maxAbs, maxAbs, h - m.b, m.t);
    el('rect', { x: x(tTest), y: m.t, width: w - m.r - x(tTest), height: h - m.b - m.t, class: 'test-band' }, svg);
    txt(svg, x(tTest) + 4, m.t - 6, 'Testzeitraum', { class: 't-muted t-small' });
    ticks(-maxAbs, maxAbs, 4).forEach(function (v) {
      el('line', { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), stroke: v === 0 ? C.ink3 : C.ruleSoft }, svg);
      txt(svg, m.l - 6, y(v) + 4, (v > 0 ? '+' : '') + num(v, 0) + PCT, { class: 't-muted t-small', 'text-anchor': 'end' });
    });
    var bw = Math.max(0.8, (w - m.l - m.r) / dates.length * 0.72);
    var g = el('g', { fill: C.ink }, svg);
    var xs = [];
    vals.forEach(function (v, i) {
      var px = x(ms(dates[i]));
      xs.push(px);
      el('rect', { x: px - bw / 2, y: Math.min(y(v), y(0)), width: bw, height: Math.max(0.6, Math.abs(y(v) - y(0))) }, g);
    });
    xAxisYears(svg, x, t0, t1, h - m.b, { small: true });
    yTitle(svg, m.t, h - m.b, 'Log-Return in %');
    axisTitle(svg, (m.l + w - m.r) / 2, h - 4, 'Datum', 'middle');
    // annotate the largest gain and loss
    var iMax = vals.indexOf(Math.max.apply(null, vals)), iMin = vals.indexOf(Math.min.apply(null, vals));
    [iMax, iMin].forEach(function (i, k) {
      var px = xs[i], py = y(vals[i]);
      var anchor = px > w * 0.7 ? 'end' : 'start';
      var dx = anchor === 'end' ? -6 : 6;
      txt(svg, px + dx, py + (k === 0 ? 10 : -2), signed(vals[i], 1) + PCT + (small ? '' : ' am ' + fmtDateShort(dates[i])), { class: 't-small t-strong', 'text-anchor': anchor });
    });
    crosshair(svg, { left: m.l, right: w - m.r, top: m.t, bottom: h - m.b }, xs,
      function (i) { return '<b>' + fmtDate(dates[i]) + '</b>' + row('Log-Return', signed(vals[i], 1) + PCT); });
  });

  // ================================================================== SCATTER
  register('scatter', function (node, w) {
    var S = D.scatterRdw;
    var side = w >= 620, gap = 30;
    var pw = side ? (w - gap) / 2 : w;
    pw = Math.min(pw, 470);
    var m = { t: 46, r: 10, b: 38, l: 40 + YT };
    var ph = Math.min(pw, 460) - 10;
    var h = side ? ph : ph * 2 + 20;
    var totalW = side ? pw * 2 + gap : pw;
    var svg = newSvg(node, w, h);
    var offset = (w - totalW) / 2 > 0 && side ? 0 : 0;
    var L = 20;
    var panels = [
      { key: 'same', title: 'Rocket Lab am selben Tag', r: S.corrSame },
      { key: 'next', title: 'Rocket Lab am nächsten Handelstag', r: S.corrNext }
    ];
    panels.forEach(function (p, k) {
      var ox = side ? offset + k * (pw + gap) : 0, oy = side ? 0 : k * (ph + 20);
      var left = ox + m.l, right = ox + pw - m.r, top = oy + m.t, bottom = oy + ph - m.b;
      var size = Math.min(right - left, bottom - top);
      right = left + size; bottom = top + size;
      var x = lin(-L, L, left, right), y = lin(-L, L, bottom, top);
      var g = el('g', {}, svg);
      txt(g, ox, oy + 14, p.title, { class: 't-title' });
      txt(g, ox, oy + 31, 'Korrelation r = ' + num(p.r, 2), { class: 't-small', fill: C.ink, 'font-weight': 600 });
      [-20, -10, 0, 10, 20].forEach(function (v) {
        el('line', { x1: x(v), x2: x(v), y1: top, y2: bottom, stroke: v === 0 ? C.rule : C.ruleSoft }, g);
        el('line', { x1: left, x2: right, y1: y(v), y2: y(v), stroke: v === 0 ? C.rule : C.ruleSoft }, g);
        txt(g, x(v), bottom + 14, (v > 0 ? '+' : '') + num(v, 0), { class: 't-muted t-small', 'text-anchor': 'middle' });
        txt(g, left - 5, y(v) + 4, (v > 0 ? '+' : '') + num(v, 0), { class: 't-muted t-small', 'text-anchor': 'end' });
      });
      axisTitle(g, (left + right) / 2, bottom + 32, 'Return Redwire am Tag t in %', 'middle');
      yTitle(g, top, bottom, p.key === 'same' ? 'Return Rocket Lab am Tag t in %' : 'Return Rocket Lab am Tag t + 1 in %', ox + 11);

      var xs = S.x, ys = S[p.key], pts = [];
      var dg = el('g', {}, g);
      var outside = 0;
      for (var i = 0; i < xs.length; i++) {
        if (ys[i] === null) { pts.push(null); continue; }
        var vx = xs[i] * 100, vy = ys[i] * 100;
        var cx = Math.max(-L, Math.min(L, vx)), cy = Math.max(-L, Math.min(L, vy));
        var px = x(cx), py = y(cy);
        pts.push([px, py, i]);
        if (cx !== vx || cy !== vy) {
          outside++;
          el('path', { d: 'M' + px + ',' + (py - 4) + 'L' + (px + 3.5) + ',' + (py + 2.5) + 'L' + (px - 3.5) + ',' + (py + 2.5) + 'Z', fill: C.ink }, dg);
        } else {
          el('circle', { cx: px, cy: py, r: 2.3, fill: C.ink, 'fill-opacity': 0.32 }, dg);
        }
      }
      // least squares line over all points
      var n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (var j = 0; j < xs.length; j++) {
        if (ys[j] === null) continue;
        n++; sx += xs[j]; sy += ys[j]; sxx += xs[j] * xs[j]; sxy += xs[j] * ys[j];
      }
      var slope = (sxy - sx * sy / n) / (sxx - sx * sx / n), icpt = (sy - slope * sx) / n;
      var yA = (icpt + slope * (-L / 100)) * 100, yB = (icpt + slope * (L / 100)) * 100;
      el('line', { x1: x(-L), y1: y(Math.max(-L, Math.min(L, yA))), x2: x(L), y2: y(Math.max(-L, Math.min(L, yB))), stroke: C.ink, 'stroke-width': 2 }, g);

      var hit = el('rect', { x: left, y: top, width: right - left, height: bottom - top, class: 'hit' }, svg);
      var ring = el('circle', { r: 5, fill: 'none', stroke: C.ink, 'stroke-width': 1.5, visibility: 'hidden' }, svg);
      function move(e) {
        var pt = svgPoint(svg, e), best = null, bd = 400;
        for (var q = 0; q < pts.length; q++) {
          var pp = pts[q]; if (!pp) continue;
          var dd = (pp[0] - pt.x) * (pp[0] - pt.x) + (pp[1] - pt.y) * (pp[1] - pt.y);
          if (dd < bd) { bd = dd; best = pp; }
        }
        if (!best) { ring.setAttribute('visibility', 'hidden'); hideTip(); return; }
        var ii = best[2];
        ring.setAttribute('cx', best[0]); ring.setAttribute('cy', best[1]); ring.setAttribute('visibility', 'visible');
        showTip('<b>' + fmtDate(S.dates[ii]) + '</b>' + row('Redwire', signed(xs[ii] * 100, 1) + PCT) +
          row(p.key === 'same' ? 'Rocket Lab, gleicher Tag' : 'Rocket Lab, nächster Tag', signed(ys[ii] * 100, 1) + PCT), e);
      }
      hit.addEventListener('pointermove', move);
      hit.addEventListener('pointerdown', move);
      hit.addEventListener('pointerleave', function (e) { ring.setAttribute('visibility', 'hidden'); if (e.pointerType !== 'touch') hideTip(); });
      if (outside) txt(g, right, oy + 31, outside + ' Tage am Rand ▲', { class: 't-muted t-small', 'text-anchor': 'end' });
    });
  });

  // ================================================================== CORRELATION DUMBBELL
  register('corr', function (node, w) {
    var X = D.crossCorrelation;
    var order = Object.keys(X.series).sort(function (a, b) { return X.series[b][0] - X.series[a][0]; });
    var small = w < 560;
    var labelW = (small ? 108 : 150) + YT, rowH = 40, top = 44;
    var h = top + order.length * rowH + 52;
    var svg = newSvg(node, w, h);
    var x = lin(-0.1, 0.6, labelW + 6, w - 30);
    var bottom = top + order.length * rowH;
    el('rect', { x: x(-X.band), y: top - 6, width: x(X.band) - x(-X.band), height: bottom - top + 6, fill: C.band }, svg);
    txt(svg, x(0), top - 12, 'Zufallsbereich', { class: 't-muted t-small', 'text-anchor': 'middle' });
    ticks(-0.1, 0.6, 7).forEach(function (v) {
      el('line', { x1: x(v), x2: x(v), y1: top - 6, y2: bottom, stroke: Math.abs(v) < 1e-9 ? C.ink3 : C.ruleSoft }, svg);
      txt(svg, x(v), bottom + 16, num(v, 1), { class: 't-muted t-small', 'text-anchor': 'middle' });
    });
    axisTitle(svg, x(0.25), bottom + 34, 'Korrelation mit dem Tagesreturn von Rocket Lab', 'middle');
    yTitle(svg, top, bottom, 'Titel');
    order.forEach(function (t, i) {
      var s = X.series[t], cy = top + i * rowH + rowH / 2;
      var g = el('g', {}, svg);
      el('line', { x1: labelW, x2: w - 30, y1: cy, y2: cy, stroke: C.ruleSoft }, g);
      txt(g, YT, cy + 4, small ? NAMES[t].replace(/ \(.*\)/, '').replace('Intuitive Machines', 'Intuitive M.').replace('AST SpaceMobile', 'AST SpaceM.') : NAMES[t], { class: 't-strong' });
      el('line', { x1: x(s[1]), x2: x(s[0]), y1: cy, y2: cy, stroke: C.ink3, 'stroke-width': 1.2 }, g);
      for (var k = 2; k < s.length; k++) el('circle', { cx: x(s[k]), cy: cy, r: 2.6, fill: C.zero, 'fill-opacity': 0.75 }, g);
      el('circle', { cx: x(s[1]), cy: cy, r: 5, fill: C.paper, stroke: C.ink, 'stroke-width': 1.6 }, g);
      el('circle', { cx: x(s[0]), cy: cy, r: 7.5, fill: C.paper }, g);
      el('circle', { cx: x(s[0]), cy: cy, r: 6, fill: GROUP_COLOR[GROUP[t]] }, g);
      txt(g, x(s[0]) + 11, cy + 4, num(s[0], 2), { class: 't-small t-strong' });
      var hit = el('rect', { x: labelW, y: cy - rowH / 2, width: w - 30 - labelW, height: rowH, class: 'hit' }, g);
      var lagged = s.slice(1);
      bindTip(hit, '<b>' + NAMES[t] + '</b>' + row('gleicher Tag', num(s[0], 3)) + row('1 Tag später', num(s[1], 3)) +
        row('2 bis 10 Tage später', num(Math.min.apply(null, lagged.slice(1)), 3) + ' bis ' + num(Math.max.apply(null, lagged.slice(1)), 3)));
      if (i === 0) {
        txt(svg, x(s[0]), top - 12, 'gleicher Tag', { class: 't-small t-strong', 'text-anchor': 'middle' });
        txt(svg, x(s[1]) + 4, cy - 10, small ? '1 Tag' : '1 Tag später', { class: 't-small', 'text-anchor': 'start', fill: C.ink });
      }
    });
    // key for the grey dots
    txt(svg, labelW, h - 2, small ? 'grau = 2 bis 10 Tage später' : 'Graue Punkte zeigen die Werte 2 bis 10 Handelstage später', { class: 't-muted t-small' });
  });

  // ================================================================== WALK-FORWARD
  var walkState = { idx: 300 };
  register('walk', function (node, w) {
    var dates = D.returnsRklb.dates, n = dates.length;
    var small = w < 560;
    var labelW = small ? 70 : 96;
    var h = 190, top = 22;
    var svg = newSvg(node, w, h);
    var x = lin(0, n, labelW, w - 6);
    var nInit = D.meta.initialTrainDays, nDev = D.meta.nDevelopment;
    // period strip
    var segs = [
      { a: 0, b: nInit, label: small ? 'Start' : 'Starthistorie', fill: '#e2ded4' },
      { a: nInit, b: nDev, label: 'Entwicklung', fill: '#d1ccc0' },
      { a: nDev, b: n, label: 'Test', fill: C.ink2 }
    ];
    segs.forEach(function (s, k) {
      el('rect', { x: x(s.a), y: top, width: x(s.b) - x(s.a) - 2, height: 20, fill: s.fill }, svg);
      txt(svg, x(s.a) + 5, top + 14, s.label, { class: 't-small', fill: k === 2 ? C.paper : C.ink, 'font-weight': 600 });
    });
    txt(svg, 0, top + 14, 'Zeitraum', { class: 't-muted t-small' });
    var idx = Math.max(nInit, Math.min(n - 1, walkState.idx));
    var rowsY = [top + 42, top + 72];
    txt(svg, 0, rowsY[0] + 13, small ? 'wachsend' : 'Wachsend', { class: 't-strong t-small' });
    txt(svg, 0, rowsY[1] + 13, small ? 'gleitend' : 'Gleitend', { class: 't-strong t-small' });
    el('rect', { x: x(0), y: rowsY[0], width: x(idx) - x(0), height: 18, fill: C.ink2 }, svg);
    var mw = D.meta.movingWindow;
    el('rect', { x: x(idx - mw), y: rowsY[1], width: Math.max(2, x(idx) - x(idx - mw)), height: 18, fill: C.ink2 }, svg);
    [0, 1].forEach(function (k) {
      el('rect', { x: x(idx) + 1, y: rowsY[k], width: Math.max(3, x(idx + 1) - x(idx)), height: 18, fill: C.space }, svg);
    });
    var fx = x(idx) + 2;
    el('line', { x1: fx, x2: fx, y1: top - 4, y2: rowsY[1] + 26, stroke: C.space, 'stroke-width': 1.5 }, svg);
    var anchor = fx > w * 0.72 ? 'end' : 'start';
    txt(svg, fx + (anchor === 'end' ? -6 : 6), rowsY[1] + 38, 'Prognose für ' + fmtDateShort(dates[idx]), { class: 't-small t-strong', 'text-anchor': anchor });
    txt(svg, x(idx) - 6, rowsY[0] + 13, small ? '' : idx + ' Tage', { class: 't-small', fill: C.paper, 'text-anchor': 'end' });
    // year axis
    var yearIdx = [];
    dates.forEach(function (d, i) { if (i > 0 && d.slice(0, 4) !== dates[i - 1].slice(0, 4)) yearIdx.push(i); });
    yearIdx.forEach(function (i) {
      el('line', { x1: x(i), x2: x(i), y1: h - 34, y2: h - 29, stroke: C.rule }, svg);
      txt(svg, x(i) + 3, h - 20, dates[i].slice(0, 4), { class: 't-muted t-small' });
    });
    txt(svg, x(0) + 3, h - 20, dates[0].slice(0, 4), { class: 't-muted t-small' });
    axisTitle(svg, (labelW + w - 6) / 2, h - 3, 'Datum', 'middle');
    var period = idx >= nDev ? 'Testzeitraum' : 'Entwicklungszeitraum';
    var out = document.getElementById('walk-readout');
    if (out) out.textContent = 'Prognose für ' + fmtDate(dates[idx], true) + ' (' + period + '). Das wachsende Fenster umfasst ' +
      idx + ' Handelstage, das gleitende ' + mw + '.';
  });

  // ================================================================== FORECASTS
  var forecastState = { f: 'market' };
  register('forecasts', function (node, w) {
    var F = D.forecastWindow, f = forecastState.f;
    var small = w < 560;
    var models = ['var', 'xgb', 'moirai'];
    var ph = small ? 120 : 140, head = 22, gap = 14, m = { l: 36 + YT, r: 6 };
    var h = models.length * (ph + head + gap) + 34;
    var svg = newSvg(node, w, h);
    var color = f === 'market' ? C.market : C.space;
    var actual = F.actual.map(function (v) { return v * 100; });
    var all = actual.slice();
    ['market', 'space'].forEach(function (ff) { models.forEach(function (k) { all = all.concat(F.pred[ff][k].map(function (v) { return v * 100; })); }); });
    var L = Math.ceil(Math.max.apply(null, all.map(Math.abs)) / 5) * 5;
    var n = F.dates.length;
    var x = lin(-0.5, n - 0.5, m.l, w - m.r);
    var bw = (w - m.l - m.r) / n * 0.66;
    models.forEach(function (k, j) {
      var oy = j * (ph + head + gap);
      var top = oy + head, bottom = oy + head + ph;
      var y = lin(-L, L, bottom, top);
      var g = el('g', {}, svg);
      txt(g, 0, oy + 13, MODEL[k], { class: 't-title' });
      yTitle(g, top, bottom, 'Return in %');
      ticks(-L, L, 4).forEach(function (v) {
        el('line', { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), stroke: v === 0 ? C.ink3 : C.ruleSoft }, g);
        txt(g, m.l - 5, y(v) + 4, (v > 0 ? '+' : '') + num(v, 0) + PCT, { class: 't-muted t-small', 'text-anchor': 'end' });
      });
      actual.forEach(function (v, i) {
        el('rect', { x: x(i) - bw / 2, y: Math.min(y(v), y(0)), width: bw, height: Math.max(0.6, Math.abs(y(v) - y(0))), fill: C.bar }, g);
      });
      var pred = F.pred[f][k].map(function (v) { return v * 100; });
      var pm = F.pred.market[k], ps = F.pred.space[k];
      var pts = pred.map(function (v, i) { return [x(i), y(v)]; });
      el('path', { d: path(pts), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
      crosshair(svg, { left: m.l, right: w - m.r, top: top, bottom: bottom }, pts.map(function (p) { return p[0]; }),
        function (i) {
          return '<b>' + fmtDate(F.dates[i]) + '</b>' + row('tatsächlich', signed(actual[i], 1) + PCT) +
            row(MODEL[k] + ', Market', signed(pm[i] * 100, 2) + PCT) + row(MODEL[k] + ', Market + Space', signed(ps[i] * 100, 2) + PCT);
        },
        function (gg, i) { el('circle', { cx: pts[i][0], cy: pts[i][1], r: 4, fill: color }, gg); });
    });
    var last = '';
    F.dates.forEach(function (d, i) {
      var mo = d.slice(0, 7);
      if (mo !== last) {
        last = mo;
        var dd = pd(d);
        txt(svg, x(i), h - 20, MON_S[dd.getUTCMonth()] + ' ' + dd.getUTCFullYear(), { class: 't-muted t-small' });
      }
    });
    axisTitle(svg, (m.l + w - m.r) / 2, h - 3, 'Datum (Handelstage)', 'middle');
    var lg = el('g', {}, svg);
    var lx = w - m.r - (small ? 170 : 260);
    el('rect', { x: lx, y: 4, width: 9, height: 9, fill: C.bar }, lg);
    txt(lg, lx + 13, 12, small ? 'tatsächlich' : 'tatsächlicher Return', { class: 't-small' });
    el('line', { x1: lx + (small ? 78 : 130), x2: lx + (small ? 92 : 144), y1: 8, y2: 8, stroke: color, 'stroke-width': 2 }, lg);
    txt(lg, lx + (small ? 96 : 148), 12, f === 'market' ? 'Prognose Market' : 'Prognose Market + Space', { class: 't-small' });
  });

  // ================================================================== shared layout for model × window dot plots
  var RUN_ROWS = [
    ['var', 'expanding'], ['var', 'moving'], ['xgb', 'expanding'], ['xgb', 'moving'], ['moirai', 'expanding'], ['moirai', 'moving']
  ];
  function rowLabel(model, win, small) {
    return MODEL[model] + ', ' + (small ? WIN_SHORT[win] : WIN[win]);
  }
  function panelLayout(w, nRows, opts) {
    var side = w >= (opts.sideMin || 700);
    var small = w < 560;
    var labelW = (small ? 92 : 132) + YT;
    var rowH = opts.rowH || 30, head = 30;
    var gap = 28;
    var plotW = side ? (w - labelW - gap) / 2 : w - labelW;
    var panelH = head + nRows * rowH + 52;
    return {
      side: side, small: small, labelW: labelW, rowH: rowH, head: head, gap: gap, plotW: plotW, panelH: panelH,
      height: side ? panelH : panelH * 2 + 16,
      origin: function (k) {
        return side ? { x: labelW + k * (plotW + gap), y: 0 } : { x: labelW, y: k * (panelH + 16) };
      }
    };
  }
  var PERIODS = [
    { key: 'development', title: 'Entwicklung', sub: D.meta.nDevForecasts + ' Prognosetage' },
    { key: 'test', title: 'Test', sub: D.meta.nTestForecasts + ' Prognosetage' }
  ];

  // ================================================================== MAE vs ZERO
  register('mae', function (node, w) {
    var Lt = panelLayout(w, RUN_ROWS.length, { rowH: 32 });
    var svg = newSvg(node, w, Lt.height);
    // Fixed range for a calm layout, widened if a value would fall outside
    var maeVals = [];
    PERIODS.forEach(function (P) {
      Object.keys(D.metrics[P.key]).forEach(function (run) {
        var v = D.metrics[P.key][run].mae_vs_zero;
        if (v !== null && v !== undefined) maeVals.push(v);
      });
    });
    var lo = Math.min(-1, Math.floor(Math.min.apply(null, maeVals))), hi = Math.max(10, Math.ceil(Math.max.apply(null, maeVals)));
    PERIODS.forEach(function (P, k) {
      var o = Lt.origin(k);
      var x = lin(lo, hi, o.x + 6, o.x + Lt.plotW - 8);
      var top = o.y + Lt.head, bottom = top + RUN_ROWS.length * Lt.rowH;
      var g = el('g', {}, svg);
      txt(g, Lt.side ? o.x : 0, o.y + 14, P.title, { class: 't-title' });
      txt(g, (Lt.side ? o.x : 0) + (P.key === 'test' ? 34 : 82), o.y + 14, P.sub, { class: 't-muted t-small' });
      ticks(lo, hi, 5).forEach(function (v) {
        el('line', { x1: x(v), x2: x(v), y1: top, y2: bottom, stroke: v === 0 ? C.ink : C.ruleSoft, 'stroke-width': v === 0 ? 1.4 : 1 }, g);
        txt(g, x(v), bottom + 15, (v > 0 ? '+' : '') + num(v, 0) + PCT, { class: 't-muted t-small', 'text-anchor': 'middle' });
      });
      txt(g, x(0) - 4, bottom + 30, '← genauer', { class: 't-muted t-small', 'text-anchor': 'end' });
      txt(g, x(0) + 4, bottom + 30, 'ungenauer als null →', { class: 't-muted t-small' });
      axisTitle(g, x((lo + hi) / 2), bottom + 47, 'MAE im Vergleich zu Zero Return in %', 'middle');
      if (k === 0 || !Lt.side) yTitle(g, top, bottom, 'Modell, Fenster');
      RUN_ROWS.forEach(function (rw, i) {
        var cy = top + i * Lt.rowH + Lt.rowH / 2;
        if (i % 2 === 0 && i > 0) el('line', { x1: Lt.side && k === 1 ? o.x : 0, x2: o.x + Lt.plotW, y1: cy - Lt.rowH / 2, y2: cy - Lt.rowH / 2, stroke: C.rule }, g);
        if (k === 0 || !Lt.side) txt(g, YT, cy + 4, rowLabel(rw[0], rw[1], Lt.small), { class: i % 2 === 0 ? 't-strong' : '' , fill: C.ink });
        var mk = D.metrics[P.key][rw[0] + '_market_' + rw[1]], sp = D.metrics[P.key][rw[0] + '_space_' + rw[1]];
        el('line', { x1: x(mk.mae_vs_zero), x2: x(sp.mae_vs_zero), y1: cy, y2: cy, stroke: C.zero, 'stroke-width': 1.5 }, g);
        marker(g, 'space', x(sp.mae_vs_zero), cy, 5.5);
        marker(g, 'market', x(mk.mae_vs_zero), cy, 4.5);
        var hit = el('rect', { x: o.x, y: cy - Lt.rowH / 2, width: Lt.plotW, height: Lt.rowH, class: 'hit' }, g);
        bindTip(hit, '<b>' + MODEL[rw[0]] + ', ' + WIN[rw[1]] + 'es Fenster</b><br>' + P.title +
          row('Market', signed(mk.mae_vs_zero, 2) + PCT + ' (MAE ' + num(mk.mae * 100, 2) + ')') +
          row('Market + Space', signed(sp.mae_vs_zero, 2) + PCT + ' (MAE ' + num(sp.mae * 100, 2) + ')'));
      });
    });
  });

  // ================================================================== DIEBOLD-MARIANO
  register('dm', function (node, w) {
    var Lt = panelLayout(w, RUN_ROWS.length, { rowH: 32 });
    var svg = newSvg(node, w, Lt.height + 4);
    var reach = 0.25;
    PERIODS.forEach(function (P) {
      D.dm[P.key].forEach(function (r) { reach = Math.max(reach, Math.abs(r.diff * 100) + 1.96 * r.se * 100); });
    });
    reach = Math.ceil(reach * 20) / 20;
    var lo = -reach, hi = reach;
    PERIODS.forEach(function (P, k) {
      var o = Lt.origin(k);
      var x = lin(lo, hi, o.x + 8, o.x + Lt.plotW - 8);
      var top = o.y + Lt.head, bottom = top + RUN_ROWS.length * Lt.rowH;
      var g = el('g', {}, svg);
      txt(g, Lt.side ? o.x : 0, o.y + 14, P.title, { class: 't-title' });
      txt(g, (Lt.side ? o.x : 0) + (P.key === 'test' ? 34 : 82), o.y + 14, P.sub, { class: 't-muted t-small' });
      [-0.2, -0.1, 0, 0.1, 0.2].forEach(function (v) {
        el('line', { x1: x(v), x2: x(v), y1: top, y2: bottom, stroke: v === 0 ? C.ink : C.ruleSoft, 'stroke-width': v === 0 ? 1.4 : 1 }, g);
        txt(g, x(v), bottom + 15, (v > 0 ? '+' : '') + num(v, 1), { class: 't-muted t-small', 'text-anchor': 'middle' });
      });
      txt(g, x(0) - 4, bottom + 30, Lt.small ? '← Space genauer' : '← Market + Space genauer', { class: 't-muted t-small', 'text-anchor': 'end' });
      txt(g, x(0) + 4, bottom + 30, Lt.small ? 'Market genauer →' : 'Market genauer →', { class: 't-muted t-small' });
      axisTitle(g, x(0), bottom + 47, 'Differenz der MAE in Prozentpunkten', 'middle');
      if (k === 0 || !Lt.side) yTitle(g, top, bottom, 'Modell, Fenster');
      D.dm[P.key].forEach(function (r) {
        var i = RUN_ROWS.findIndex(function (rw) { return rw[0] === r.model && rw[1] === r.window; });
        var cy = top + i * Lt.rowH + Lt.rowH / 2;
        if (i % 2 === 0 && i > 0) el('line', { x1: Lt.side && k === 1 ? o.x : 0, x2: o.x + Lt.plotW, y1: cy - Lt.rowH / 2, y2: cy - Lt.rowH / 2, stroke: C.rule }, g);
        if (k === 0 || !Lt.side) txt(g, YT, cy + 4, rowLabel(r.model, r.window, Lt.small), { class: i % 2 === 0 ? 't-strong' : '', fill: C.ink });
        var d = r.diff * 100, half = 1.96 * r.se * 100;
        var sig = r.p < 0.05;
        var col = sig ? C.ink : C.ink;
        var a = Math.max(lo, d - half), b = Math.min(hi, d + half);
        el('line', { x1: x(a), x2: x(b), y1: cy, y2: cy, stroke: col, 'stroke-width': 2.2, 'stroke-linecap': 'round' }, g);
        [a, b].forEach(function (v) { el('line', { x1: x(v), x2: x(v), y1: cy - 5, y2: cy + 5, stroke: col, 'stroke-width': 1.5 }, g); });
        el('circle', { cx: x(d), cy: cy, r: 6.5, fill: C.paper }, g);
        el('circle', { cx: x(d), cy: cy, r: 4.5, fill: col }, g);
        if (sig) {
          var right = x(b) + 8;
          txt(g, right, cy + 4, 'p = ' + num(r.p, 3) + ', nach Holm ' + num(r.pHolm, 2), { class: 't-small', fill: C.ink, 'font-weight': 600 });
        }
        var hit = el('rect', { x: o.x, y: cy - Lt.rowH / 2, width: Lt.plotW, height: Lt.rowH, class: 'hit' }, g);
        bindTip(hit, '<b>' + MODEL[r.model] + ', ' + WIN[r.window] + 'es Fenster</b><br>' + P.title +
          row('Differenz', signed(d, 3) + ' Pp.') + row('95-%-Intervall', signed(d - half, 3) + ' bis ' + signed(d + half, 3)) +
          row('p-Wert', num(r.p, 3)) + row('p nach Holm', num(r.pHolm, 3)));
      });
    });
  });

  // ================================================================== BALANCED ACCURACY
  register('ba', function (node, w) {
    var rows = [['majority', 'expanding'], ['majority', 'moving']].concat(RUN_ROWS);
    var Lt = panelLayout(w, rows.length, { rowH: 28 });
    var svg = newSvg(node, w, Lt.height);
    var spread = 8;
    PERIODS.forEach(function (P) {
      Object.keys(D.metrics[P.key]).forEach(function (run) {
        var v = D.metrics[P.key][run].balanced_accuracy;
        if (v !== null && v !== undefined) spread = Math.max(spread, Math.ceil(Math.abs(v * 100 - 50)) + 1);
      });
    });
    var lo = 50 - Math.max(12, spread), hi = 50 + Math.max(8, spread);
    PERIODS.forEach(function (P, k) {
      var o = Lt.origin(k);
      var nDays = P.key === 'test' ? D.meta.nTestForecasts : D.meta.nDevForecasts;
      var chance = 1.96 * 0.5 / Math.sqrt(nDays) * 100;
      var x = lin(lo, hi, o.x + 6, o.x + Lt.plotW - 8);
      var top = o.y + Lt.head, bottom = top + rows.length * Lt.rowH;
      var g = el('g', {}, svg);
      txt(g, Lt.side ? o.x : 0, o.y + 14, P.title, { class: 't-title' });
      txt(g, (Lt.side ? o.x : 0) + (P.key === 'test' ? 34 : 82), o.y + 14, P.sub, { class: 't-muted t-small' });
      el('rect', { x: x(50 - chance), y: top, width: x(50 + chance) - x(50 - chance), height: bottom - top, fill: C.band }, g);
      [40, 45, 50, 55].forEach(function (v) {
        el('line', { x1: x(v), x2: x(v), y1: top, y2: bottom, stroke: v === 50 ? C.ink : C.ruleSoft, 'stroke-width': v === 50 ? 1.4 : 1 }, g);
        txt(g, x(v), bottom + 15, v + PCT, { class: 't-muted t-small', 'text-anchor': 'middle' });
      });
      txt(g, x(50), bottom + 30, 'Raten', { class: 't-muted t-small', 'text-anchor': 'middle' });
      axisTitle(g, x((lo + hi) / 2), bottom + 47, 'Balanced Accuracy in %', 'middle');
      if (k === 0 || !Lt.side) yTitle(g, top, bottom, 'Modell, Fenster');
      rows.forEach(function (rw, i) {
        var cy = top + i * Lt.rowH + Lt.rowH / 2;
        if (i % 2 === 0 && i > 0) el('line', { x1: Lt.side && k === 1 ? o.x : 0, x2: o.x + Lt.plotW, y1: cy - Lt.rowH / 2, y2: cy - Lt.rowH / 2, stroke: C.rule }, g);
        var label = rw[0] === 'majority' ? (Lt.small ? 'Majority, ' + WIN_SHORT[rw[1]] : 'Majority, ' + WIN[rw[1]]) : rowLabel(rw[0], rw[1], Lt.small);
        if (k === 0 || !Lt.side) txt(g, YT, cy + 4, label, { class: i % 2 === 0 ? 't-strong' : '', fill: C.ink });
        var html = '<b>' + (rw[0] === 'majority' ? 'Majority Direction' : MODEL[rw[0]]) + ', ' + WIN[rw[1]] + 'es Fenster</b><br>' + P.title;
        if (rw[0] === 'majority') {
          var mj = D.metrics[P.key]['majority_rklb_' + rw[1]];
          marker(g, 'base', x(mj.balanced_accuracy * 100), cy, 4.5);
          html += row('nur Rocket Lab', num(mj.balanced_accuracy * 100, 1) + PCT);
        } else {
          var mk = D.metrics[P.key][rw[0] + '_market_' + rw[1]], sp = D.metrics[P.key][rw[0] + '_space_' + rw[1]];
          el('line', { x1: x(mk.balanced_accuracy * 100), x2: x(sp.balanced_accuracy * 100), y1: cy, y2: cy, stroke: C.zero, 'stroke-width': 1.5 }, g);
          marker(g, 'space', x(sp.balanced_accuracy * 100), cy, 5);
          marker(g, 'market', x(mk.balanced_accuracy * 100), cy, 4);
          html += row('Market', num(mk.balanced_accuracy * 100, 1) + PCT) + row('Market + Space', num(sp.balanced_accuracy * 100, 1) + PCT);
        }
        var hit = el('rect', { x: o.x, y: cy - Lt.rowH / 2, width: Lt.plotW, height: Lt.rowH, class: 'hit' }, g);
        bindTip(hit, html + row('Zufallsbereich', '50 ± ' + num(chance, 1)));
      });
    });
  });

  // ================================================================== TABLE VIEWS
  function table(head, rows, numCols) {
    var t = '<table><thead><tr>' + head.map(function (h, i) { return '<th scope="col"' + (numCols.indexOf(i) >= 0 ? ' class="num"' : '') + '>' + h + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      t += '<tr>' + r.map(function (c, i) { return '<td' + (numCols.indexOf(i) >= 0 ? ' class="num"' : '') + '>' + c + '</td>'; }).join('') + '</tr>';
    });
    return t + '</tbody></table>';
  }
  var TABLES = {
    mae: function () {
      var rows = [];
      RUN_ROWS.forEach(function (rw) {
        ['market', 'space'].forEach(function (f) {
          var run = rw[0] + '_' + f + '_' + rw[1];
          var a = D.metrics.development[run], b = D.metrics.test[run];
          rows.push([MODEL[rw[0]], WIN[rw[1]], FEAT[f], num(a.mae * 100, 2), signed(a.mae_vs_zero, 2), num(b.mae * 100, 2), signed(b.mae_vs_zero, 2)]);
        });
      });
      rows.unshift(['Zero Return', 'entfällt', 'nur Rocket Lab', num(D.metrics.development.zero_rklb_expanding.mae * 100, 2), '0.00', num(D.metrics.test.zero_rklb_expanding.mae * 100, 2), '0.00']);
      return table(['Modell', 'Fenster', 'Eingaben', 'MAE Entw. (Pp.)', 'vs. null (%)', 'MAE Test (Pp.)', 'vs. null (%)'], rows, [3, 4, 5, 6]);
    },
    dm: function () {
      var rows = [];
      PERIODS.forEach(function (P) {
        D.dm[P.key].forEach(function (r) {
          var d = r.diff * 100, half = 1.96 * r.se * 100;
          rows.push([P.title, MODEL[r.model], WIN[r.window], signed(d, 3), signed(d - half, 3) + ' bis ' + signed(d + half, 3), num(r.stat, 2), num(r.p, 3), num(r.pHolm, 3)]);
        });
      });
      return table(['Zeitraum', 'Modell', 'Fenster', 'Differenz (Pp.)', '95-%-Intervall', 'DM', 'p', 'p nach Holm'], rows, [3, 5, 6, 7]);
    },
    ba: function () {
      var rows = [];
      [['majority', 'expanding', 'rklb'], ['majority', 'moving', 'rklb']].forEach(function (rw) {
        var run = 'majority_rklb_' + rw[1];
        rows.push(['Majority Direction', WIN[rw[1]], FEAT.rklb, num(D.metrics.development[run].balanced_accuracy * 100, 1), num(D.metrics.test[run].balanced_accuracy * 100, 1)]);
      });
      RUN_ROWS.forEach(function (rw) {
        ['market', 'space'].forEach(function (f) {
          var run = rw[0] + '_' + f + '_' + rw[1];
          rows.push([MODEL[rw[0]], WIN[rw[1]], FEAT[f], num(D.metrics.development[run].balanced_accuracy * 100, 1), num(D.metrics.test[run].balanced_accuracy * 100, 1)]);
        });
      });
      return table(['Modell', 'Fenster', 'Eingaben', 'Entwicklung (%)', 'Test (%)'], rows, [3, 4]);
    },
    metrics: function () {
      var order = ['zero_rklb_expanding', 'majority_rklb_expanding', 'majority_rklb_moving'];
      RUN_ROWS.forEach(function (rw) { ['market', 'space'].forEach(function (f) { order.push(rw[0] + '_' + f + '_' + rw[1]); }); });
      var out = '';
      PERIODS.forEach(function (P) {
        var rows = order.map(function (run) {
          var p = run.split('_'), m = D.metrics[P.key][run];
          var dash = 'entfällt';
          return [MODEL[p[0]], FEAT[p[1]], WIN[p[2]],
            m.mae === null ? dash : num(m.mae * 100, 2), m.rmse === null ? dash : num(m.rmse * 100, 2),
            num(m.directional_accuracy * 100, 1), num(m.balanced_accuracy * 100, 1), num(m.macro_f1, 2)];
        });
        out += '<p><strong>' + P.title + '</strong> (' + P.sub + ')</p>' +
          table(['Modell', 'Eingaben', 'Fenster', 'MAE (Pp.)', 'RMSE (Pp.)', 'Dir. Acc. (%)', 'Bal. Acc. (%)', 'Macro F1'], rows, [3, 4, 5, 6, 7]);
      });
      return out;
    }
  };
  document.querySelectorAll('[data-table]').forEach(function (n) {
    var fn = TABLES[n.getAttribute('data-table')];
    if (fn) n.innerHTML = fn();
  });

  // ================================================================== SWITCHES
  document.querySelectorAll('[data-switch]').forEach(function (group) {
    var target = group.getAttribute('data-switch');
    group.querySelectorAll('.switch__btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        group.querySelectorAll('.switch__btn').forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        var v = btn.getAttribute('data-value');
        if (target === 'lede') ledeState.key = v;
        if (target === 'forecasts') forecastState.f = v;
        var node = document.querySelector('[data-chart="' + target + '"]');
        if (node) charts[target](node, Math.round(node.getBoundingClientRect().width));
      });
    });
  });

  // ================================================================== WALK SLIDER
  (function () {
    var input = document.getElementById('walk-range');
    if (!input) return;
    var nInit = D.meta.initialTrainDays;
    input.max = D.meta.nDevForecasts + D.meta.nTestForecasts - 1;
    walkState.idx = nInit + (+input.value);
    input.setAttribute('aria-valuetext', fmtDate(D.returnsRklb.dates[walkState.idx]));
    input.addEventListener('input', function () {
      walkState.idx = nInit + (+input.value);
      input.setAttribute('aria-valuetext', fmtDate(D.returnsRklb.dates[walkState.idx]));
      var node = document.querySelector('[data-chart="walk"]');
      charts.walk(node, Math.round(node.getBoundingClientRect().width));
    });
  })();

  // ================================================================== RENDER + RESIZE
  var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-chart]'));
  var widths = new Map();
  function render(node, force) {
    var fn = charts[node.getAttribute('data-chart')];
    if (!fn) return;
    var w = Math.round(node.getBoundingClientRect().width);
    if (w <= 0) return;
    if (!force && widths.get(node) === w) return;
    widths.set(node, w);
    try { fn(node, w); } catch (err) {
      node.textContent = 'Diese Grafik konnte nicht gezeichnet werden.';
      if (window.console) console.error(err);
    }
  }
  nodes.forEach(function (n) { render(n, true); });
  if ('ResizeObserver' in window) {
    var ro = new ResizeObserver(function (entries) { entries.forEach(function (e) { render(e.target, false); }); });
    nodes.forEach(function (n) { ro.observe(n); });
  } else {
    var timer;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { nodes.forEach(function (n) { render(n, false); }); }, 150); });
  }

  // ================================================================== TABLE OF CONTENTS
  (function toc() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
    if (!links.length) return;
    var targets = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    function update() {
      var line = window.innerHeight * 0.3, current = 0;
      targets.forEach(function (t, i) { if (t && t.getBoundingClientRect().top - line <= 0) current = i; });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = targets.length - 1;
      links.forEach(function (a, i) { a.setAttribute('aria-current', i === current ? 'true' : 'false'); });
    }
    var queued = false;
    window.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; update(); });
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
  })();

  // ================================================================== PRINT: open all details
  var opened = [];
  window.addEventListener('beforeprint', function () {
    document.querySelectorAll('details:not([open])').forEach(function (d) { d.open = true; opened.push(d); });
  });
  window.addEventListener('afterprint', function () { opened.forEach(function (d) { d.open = false; }); opened = []; });
})();
