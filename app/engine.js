// Runs Pine Script with PineTS and reduces the result to what the chart draws.
// Loaded in a worker (see app.js) so a slow script never freezes the page.
function aggregate(b, tf) {
  if (tf === '1') return b;
  const out = [];
  let cur = null,
    key = null;
  for (const x of b) {
    const ist = x.openTime + 198e5,
      day = Math.floor(ist / 864e5);
    const k = /^\d+$/.test(tf)
      ? day * 1e4 + Math.floor(((ist % 864e5) / 6e4 - 555) / +tf)
      : /W/.test(tf)
        ? Math.floor((day + 3) / 7)
        : /M/.test(tf)
          ? new Date(ist).toISOString().slice(0, 7)
          : day;
    if (k !== key) {
      key = k;
      cur = { ...x };
      out.push(cur);
    } else {
      cur.high = Math.max(cur.high, x.high);
      cur.low = Math.min(cur.low, x.low);
      cur.close = x.close;
      cur.volume += x.volume;
      cur.closeTime = x.closeTime;
    }
  }
  return out;
}
async function runPine(lib, base, bars, tf, code, inputs, name = 'NIFTY') {
  const provider = {
    getMarketData: async (sym, t, limit) => {
      const asked = String(sym).split(':').pop();
      if (asked !== name)
        throw Error(`This script asks for ${asked}. Scripts here can only read the symbol on the chart.`);
      const r = !t || t === tf ? bars : aggregate(base, String(t).toUpperCase());
      return limit ? r.slice(-limit) : r;
    },
    getSymbolInfo: async () => ({
      ticker: name,
      tickerid: 'NSE:' + name,
      prefix: 'NSE',
      description: name,
      type: name === 'NIFTY' ? 'index' : 'stock',
      timezone: 'Asia/Kolkata',
      session: '0915-1530',
      mintick: 0.05,
      currency: 'INR',
      pointvalue: 1,
    }),
  };
  const ind = new lib.Indicator(code, inputs || {});
  const meta = ind.getInputsMeta() || [];
  const ctx = await new lib.PineTS(provider, 'NSE:' + name, tf, bars.length).run(ind);
  const info =
    ctx.indicator && ctx.indicator.title ? ctx.indicator : (ctx.strategy && ctx.strategy.config) || {};
  const n = bars.length,
    at = new Map(bars.map((b, i) => [b.openTime, i]));
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : NaN);
  const o = {
    title: info.title || 'Script',
    overlay: !!info.overlay,
    meta,
    series: [],
    hlines: [],
    fills: [],
    shapes: [],
    bg: [],
    bars: [],
    candles: [],
    boxes: [],
    lines: [],
    labels: [],
    tables: [],
    skipped: [],
    strat: null,
  };
  for (const [key, p] of Object.entries(ctx.plots)) {
    const op = p.options || {},
      st = String(op.style || 'line').replace('style_', ''),
      over = op.force_overlay || o.overlay,
      data = p.data || [];
    const each = (f) =>
      data.forEach((d, j) => {
        const i = at.has(d.time) ? at.get(d.time) : j;
        f(d, i, d.options || {});
      });
    if (key.startsWith('__')) {
      const live = ((data[0] && data[0].value) || []).filter((x) => x && !x._deleted);
      const X = (v, loc) => (v == null ? NaN : loc === 'bt' ? nearest(bars, v) : v);
      if (key === '__boxes__')
        o.boxes = live.map((b) => ({
          x1: X(b.left, b.xloc),
          x2: X(b.right, b.xloc),
          y1: b.top,
          y2: b.bottom,
          c: b.border_color,
          w: b.border_width,
          s: b.border_style,
          bg: b.bgcolor,
          t: b.text,
          tc: b.text_color,
          ext: b.extend,
          over: b.force_overlay || o.overlay,
        }));
      else if (key === '__lines__')
        o.lines = live.map((l) => ({
          x1: X(l.x1, l.xloc),
          x2: X(l.x2, l.xloc),
          y1: l.y1,
          y2: l.y2,
          c: l.color,
          w: l.width,
          s: l.style,
          ext: l.extend,
          over: l.force_overlay || o.overlay,
        }));
      else if (key === '__labels__')
        o.labels = live.map((l) => ({
          x: X(l.x, l.xloc),
          y: l.y,
          yl: l.yloc,
          t: l.text,
          c: l.color,
          tc: l.textcolor,
          s: l.style,
          over: l.force_overlay || o.overlay,
        }));
      else if (key === '__tables__')
        o.tables = live.map((t) => ({
          pos: t.position,
          bg: t.bgcolor,
          cells: (t.cells || []).map((r) =>
            (r || []).map((c) => c && { t: c.text, c: c.text_color, bg: c.bgcolor }),
          ),
        }));
      else if (live.length) o.skipped.push(key.replace(/_/g, ''));
    } else if (st === 'hline')
      o.hlines.push({
        key,
        y: num((data[0] || {}).value),
        c: op.color,
        s: op.linestyle,
        w: op.linewidth,
        over,
      });
    else if (st === 'fill') {
      const c = new Array(n);
      each((d, i, q) => (c[i] = q.color || null));
      o.fills.push({ a: p.plot1 || op.plot1, b: p.plot2 || op.plot2, c, over });
    } else if (st === 'background') each((d, i, q) => q.color && d.value && o.bg.push([i, q.color, over]));
    else if (st === 'barcolor') each((d, i, q) => q.color && d.value && o.bars.push([i, q.color]));
    else if (st === 'candle' || st === 'bar') {
      const v = [];
      each(
        (d, i, q) =>
          Array.isArray(d.value) && d.value.every(isFinite) && v.push([i, ...d.value, q.color || op.color]),
      );
      o.candles.push({ v, over });
    } else if (st === 'shape' || st === 'char')
      each((d, i, q) => {
        if (
          (!d.value && d.value !== 0) ||
          d.value === false ||
          Number.isNaN(d.value) ||
          (d.value === 0 && !/Abs/.test(q.location || op.location))
        )
          return;
        o.shapes.push({
          i: i + (q.offset || op.offset || 0),
          v: num(d.value),
          loc: q.location || op.location || 'AboveBar',
          s: q.shape || op.shape || '',
          ch: q.char || op.char,
          t: q.text || op.text,
          c: q.color || op.color || '#2962ff',
          tc: q.textcolor || op.textcolor,
          over,
        });
      });
    else {
      const v = new Float64Array(n).fill(NaN),
        c = new Array(n),
        off = op.offset || 0;
      let many = false,
        first;
      each((d, i, q) => {
        const j = i + off;
        if (j < 0 || j >= n) return;
        v[j] = num(d.value);
        c[j] = q.color;
        if (q.color) {
          first ??= q.color;
          if (q.color !== first) many = true;
        } else if (!isNaN(v[j]) && q.color === null) many = true;
      });
      o.series.push({
        key,
        title: p.title || key,
        st,
        w: op.linewidth || 1,
        c: first || op.color || '#2962ff',
        v,
        cs: many ? c : null,
        over,
      });
    }
  }
  const closed = ctx.strategy && ctx.strategy.closedtrades;
  if (closed && ctx.strategy.config && /strategy\s*\(/.test(code)) {
    let eq = 0,
      top = 0,
      dd = 0;
    const t = closed.map((x) => {
      eq += x.profit;
      top = Math.max(top, eq);
      dd = Math.max(dd, top - eq);
      return {
        a: x.entry_bar_index,
        b: x.exit_bar_index,
        p: x.entry_price,
        q: x.exit_price,
        long: x.size > 0,
        pnl: x.profit,
      };
    });
    o.strat = {
      trades: t,
      net: eq,
      dd,
      wins: t.filter((x) => x.pnl > 0).length,
      open: (ctx.strategy.opentrades || []).length,
    };
  }
  return o;
}
function nearest(b, t) {
  let a = 0,
    z = b.length - 1;
  while (a < z) {
    const m = (a + z) >> 1;
    b[m].openTime < t ? (a = m + 1) : (z = m);
  }
  return a;
}
