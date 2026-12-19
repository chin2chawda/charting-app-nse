{
  const $ = (i) => document.getElementById(i),
    LC = LightweightCharts,
    IST = 19800;
  const PINETS = 'lib/pinets-0.13.1.js';
  const css = (v) => {
    const s = document.createElement('i');
    s.style.color = `var(${v})`;
    document.body.append(s);
    const c = getComputedStyle(s).color;
    s.remove();
    return c;
  };
  const el = (t, p = {}, ...k) => {
    const e = Object.assign(document.createElement(t), p);
    e.append(...k);
    return e;
  };
  const f2 = (v) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const save = (k, v) => {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
    load = (k) => {
      try {
        return JSON.parse(localStorage.getItem(k));
      } catch {
        return null;
      }
    };

  const PRE = {
    'EMA 9 / 21 with VWAP': `//@version=6
indicator("EMA 9 / 21 with VWAP", overlay=true)
fast = ta.ema(close, input.int(9, "Fast length", minval=1))
slow = ta.ema(close, input.int(21, "Slow length", minval=1))
plot(fast, "Fast", color.orange, 2)
plot(slow, "Slow", color.blue, 2)
plot(ta.vwap(hlc3), "VWAP", color.gray)`,
    'Failed breakout, then breakdown': null,
    RSI: `//@version=6
indicator("RSI")
len = input.int(14, "Length", minval=1)
r = ta.rsi(close, len)
hi = hline(70, "Upper", color.gray, hline.style_dashed)
lo = hline(30, "Lower", color.gray, hline.style_dashed)
fill(hi, lo, color.new(color.blue, 92))
plot(r, "RSI", color.purple, 2)`,
    MACD: `//@version=6
indicator("MACD")
[m, s, h] = ta.macd(close, 12, 26, 9)
plot(h, "Histogram", h >= 0 ? color.teal : color.red, style=plot.style_columns)
plot(m, "MACD", color.blue)
plot(s, "Signal", color.orange)`,
    'Bollinger Bands': `//@version=6
indicator("Bollinger Bands", overlay=true)
len = input.int(20, "Length", minval=1)
mult = input.float(2.0, "Deviation", step=0.1)
[mid, up, dn] = ta.bb(close, len, mult)
plot(mid, "Middle", color.orange)
a = plot(up, "Upper", color.blue)
b = plot(dn, "Lower", color.blue)
fill(a, b, color.new(color.blue, 90))`,
    Supertrend: `//@version=6
indicator("Supertrend", overlay=true)
factor = input.float(3.0, "Factor", step=0.1)
len = input.int(10, "ATR length", minval=1)
[st, dir] = ta.supertrend(factor, len)
plot(dir < 0 ? st : na, "Up", color.green, 2, style=plot.style_linebr)
plot(dir > 0 ? st : na, "Down", color.red, 2, style=plot.style_linebr)
plotshape(ta.change(dir) < 0, "Buy", shape.triangleup, location.belowbar, color.green)
plotshape(ta.change(dir) > 0, "Sell", shape.triangledown, location.abovebar, color.red)`,
    'EMA cross strategy': `//@version=6
strategy("EMA cross strategy", overlay=true)
fast = ta.ema(close, input.int(20, "Fast length", minval=1))
slow = ta.ema(close, input.int(50, "Slow length", minval=1))
plot(fast, "Fast", color.orange)
plot(slow, "Slow", color.blue)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short)`,
  };

  const LIVE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname); // served by server.py
  const NIFTY = { s: 'NIFTY', n: 'Nifty 50', t: 'index', y: '^NSEI' };
  let base = [],
    bars = [],
    tf = '1',
    scripts = [],
    sel = null,
    focus = null,
    hits = [],
    nifty = [],
    SYM = NIFTY,
    custom = !LIVE;

  /* ---------- chart ---------- */
  const chart = LC.createChart($('chart'), {
    autoSize: true,
    layout: {
      fontFamily: 'Geist, system-ui, sans-serif',
      fontSize: 12,
      attributionLogo: true,
      background: { color: 'transparent' },
    },
    crosshair: { mode: 0 },
    timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 6, minBarSpacing: 0.05 },
  });
  const cs = chart.addSeries(LC.CandlestickSeries, {
    borderVisible: false,
    priceFormat: { type: 'price', precision: 2, minMove: 0.05 },
  });
  function theme() {
    const l = css('--line'),
      up = css('--up'),
      dn = css('--dn');
    chart.applyOptions({
      layout: { textColor: css('--dim'), panes: { separatorColor: l } },
      grid: { vertLines: { color: l, style: 1 }, horzLines: { color: l, style: 1 } },
      rightPriceScale: { borderColor: l },
      timeScale: { borderColor: l },
    });
    cs.applyOptions({ upColor: up, downColor: dn, wickUpColor: up, wickDownColor: dn });
  }
  theme();
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
  new MutationObserver(theme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  const vol = chart.addSeries(LC.HistogramSeries, {
    priceScaleId: 'vol',
    priceFormat: { type: 'volume' },
    priceLineVisible: false,
    lastValueVisible: false,
  });
  vol.priceScale().applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
  const ts = chart.timeScale(),
    T = (i) => bars[i].openTime / 1000 + IST;
  const dash = (g, s) => g.setLineDash(/dash/.test(s) ? [6, 4] : /dot/.test(s) ? [2, 3] : []);

  // Everything Pine draws that is not a plain series goes through this painter.
  class Painter {
    constructor(host, get) {
      this.h = host;
      this.get = get;
      const v = (z, f) => ({
        zOrder: () => z,
        renderer: () => ({
          draw: (t) =>
            t.useMediaCoordinateSpace((s) => {
              const g = s.context;
              g.save();
              try {
                f.call(this, g, s.mediaSize);
              } finally {
                g.restore();
              }
            }),
        }),
      });
      this.v = [v('bottom', this.back), v('top', this.front)];
    }
    paneViews() {
      return this.v;
    }
    updateAllViews() {}
    x(i) {
      return ts.logicalToCoordinate(i);
    }
    y(p) {
      return this.h.priceToCoordinate(p);
    }
    back(g, { width: W, height: H }) {
      const d = this.get(),
        r = ts.getVisibleLogicalRange();
      if (!d || !r) return;
      const a = Math.max(0, Math.floor(r.from) - 1),
        z = Math.min(bars.length - 1, Math.ceil(r.to) + 1),
        bw = ts.options().barSpacing;
      for (const [i, c] of d.bg || [])
        if (i >= a && i <= z) {
          g.fillStyle = c;
          g.fillRect(this.x(i) - bw / 2, 0, bw + 0.5, H);
        }
      for (const f of d.fills || [])
        for (let i = a; i < z;) {
          const c = f.c[i + 1],
            bad = (k) => isNaN(f.A(k)) || isNaN(f.B(k));
          if (!c || bad(i) || bad(i + 1)) {
            i++;
            continue;
          }
          let e = i + 1;
          while (e < z && f.c[e + 1] === c && !bad(e + 1)) e++;
          g.fillStyle = c;
          g.beginPath();
          for (let k = i; k <= e; k++) g.lineTo(this.x(k), this.y(f.A(k)));
          for (let k = e; k >= i; k--) g.lineTo(this.x(k), this.y(f.B(k)));
          g.fill();
          i = e;
        }
      for (const b of d.boxes || []) {
        if ((b.x2 < a && b.ext !== 'r') || b.x1 > z) continue;
        const x1 = /^(l|b|left|both)$/.test(b.ext) ? 0 : this.x(b.x1),
          x2 = /^(r|b|right|both)$/.test(b.ext) ? W : this.x(b.x2),
          y1 = this.y(b.y1),
          y2 = this.y(b.y2);
        if (y1 == null || y2 == null) continue;
        if (b.bg) {
          g.fillStyle = b.bg;
          g.fillRect(x1, y1, x2 - x1, y2 - y1);
        }
        if (b.c && b.w) {
          g.strokeStyle = b.c;
          g.lineWidth = b.w;
          dash(g, b.s);
          g.strokeRect(x1, y1, x2 - x1, y2 - y1);
          g.setLineDash([]);
        }
        if (b.t) {
          g.fillStyle = b.tc || '#888';
          g.font = '12px Geist,sans-serif';
          g.textAlign = 'center';
          g.fillText(b.t, (x1 + x2) / 2, (y1 + y2) / 2 + 4);
        }
      }
    }
    front(g, { width: W, height: H }) {
      const d = this.get(),
        r = ts.getVisibleLogicalRange();
      if (!d || !r) return;
      const a = r.from - 2,
        z = r.to + 2;
      for (const l of d.lines || []) {
        if ((Math.max(l.x1, l.x2) < a && l.ext !== 'r' && l.ext !== 'b') || Math.min(l.x1, l.x2) > z)
          continue;
        let x1 = this.x(l.x1),
          x2 = this.x(l.x2),
          y1 = this.y(l.y1),
          y2 = this.y(l.y2);
        if (y1 == null || y2 == null) continue;
        const m = (y2 - y1) / (x2 - x1 || 1);
        if (/^(r|b)/.test(l.ext)) {
          y2 = y1 + m * (W - x1);
          x2 = W;
        }
        if (/^(l|b)/.test(l.ext)) {
          y1 = y1 - m * x1;
          x1 = 0;
        }
        g.strokeStyle = l.c || '#2962ff';
        g.lineWidth = l.w || 1;
        dash(g, l.s);
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
        g.setLineDash([]);
      }
      g.font = '500 12px Geist,sans-serif';
      g.textAlign = 'center';
      const tri = (x, y, s, c) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 5, y + 8 * s);
        g.lineTo(x + 5, y + 8 * s);
        g.fill();
      };
      for (const s of d.shapes || []) {
        if (s.i < a || s.i > z || !bars[s.i]) continue;
        const b = bars[s.i],
          x = this.x(s.i);
        const below = /Below|Bottom/.test(s.loc),
          dir = below ? 1 : -1;
        const y = /Top/.test(s.loc)
          ? 14
          : /Bottom/.test(s.loc)
            ? H - 14
            : /Abs/.test(s.loc)
              ? this.y(s.v)
              : below
                ? this.y(b.low) + 5
                : this.y(b.high) - 5;
        if (y == null) continue;
        g.fillStyle = s.c;
        if (s.ch) g.fillText(s.ch, x, y + (below ? 10 : 0));
        else if (/up/.test(s.s)) tri(x, below ? y : y - 8, 1, s.c);
        else if (/down/.test(s.s)) tri(x, below ? y + 8 : y, -1, s.c);
        else if (/circle/.test(s.s)) {
          g.beginPath();
          g.arc(x, y + 4 * dir, 4, 0, 7);
          g.fill();
        } else if (/square|diamond|flag/.test(s.s)) g.fillRect(x - 4, below ? y : y - 8, 8, 8);
        else {
          g.strokeStyle = s.c;
          g.lineWidth = 2;
          const q = y + 4 * dir,
            p = /cross/.test(s.s) && !/x/.test(s.s);
          g.beginPath();
          if (p) {
            g.moveTo(x - 4, q);
            g.lineTo(x + 4, q);
            g.moveTo(x, q - 4);
            g.lineTo(x, q + 4);
          } else {
            g.moveTo(x - 4, q - 4);
            g.lineTo(x + 4, q + 4);
            g.moveTo(x + 4, q - 4);
            g.lineTo(x - 4, q + 4);
          }
          g.stroke();
        }
        if (s.t) {
          g.fillStyle = s.tc || s.c;
          g.fillText(s.t, x, below ? y + 21 : y - 13);
        }
      }
      for (const l of d.labels || []) {
        if (l.x < a || l.x > z) continue;
        const b = bars[Math.round(l.x)],
          x = this.x(l.x),
          up = /label_up/.test(l.s) || l.yl === 'bl';
        let y = l.yl === 'ab' && b ? this.y(b.high) : l.yl === 'bl' && b ? this.y(b.low) : this.y(l.y);
        if (y == null) continue;
        const tx = String(l.t || '').split('\n'),
          w = Math.max(...tx.map((t) => g.measureText(t).width), 6) + 12,
          h = tx.length * 15 + 5,
          mid = /center|left|right/.test(l.s);
        const bx = /label_left/.test(l.s) ? x + 6 : /label_right/.test(l.s) ? x - w - 6 : x - w / 2,
          by = mid ? y - h / 2 : up ? y + 6 : y - h - 6;
        if (!/none|text_outline/.test(l.s)) {
          g.fillStyle = l.c || '#2962ff';
          g.beginPath();
          g.roundRect(bx, by, w, h, 3);
          g.fill();
          if (!mid) {
            g.beginPath();
            g.moveTo(x, up ? y + 1 : y - 1);
            g.lineTo(x - 4, up ? by + 1 : by + h - 1);
            g.lineTo(x + 4, up ? by + 1 : by + h - 1);
            g.fill();
          }
        }
        g.fillStyle = l.tc || (/none/.test(l.s) ? l.c || '#888' : '#fff');
        tx.forEach((t, k) => g.fillText(t, bx + w / 2, by + 14 + k * 15));
      }
    }
  }
  cs.attachPrimitive(new Painter(cs, () => (focus && tf === '1' && SYM.y === NIFTY.y ? focus : null)));

  /* ---------- drawing script results ---------- */
  let drawn = [];
  function redraw() {
    for (const s of drawn) {
      if (s.prim) s.on.detachPrimitive(s.prim);
      else chart.removeSeries(s);
    }
    drawn = [];
    for (let i = chart.panes().length - 1; i > 0; i--)
      try {
        chart.removePane(i);
      } catch {}
    $('tables').replaceChildren();
    const tint = new Map();
    let pane = 1;
    for (const s of scripts) {
      const r = s.out;
      if (!r || s.off) continue;
      let used = false;
      const look = {};
      const own = {}; // first series in the script's own pane
      const add = (kind, opt, over, data) => {
        const p = over ? 0 : pane;
        if (!over) used = true;
        const x = chart.addSeries(
          kind,
          { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...opt },
          p,
        );
        x.setData(data);
        drawn.push(x);
        if (!over) own.h ??= x;
        return x;
      };
      for (const p of r.series) {
        look[p.key] = (i) => p.v[i];
        const pts = new Array(bars.length),
          br = /linebr/.test(p.st),
          bar = /histogram|columns|circles|cross/.test(p.st);
        // A line segment takes the colour of its left point, Pine colours it by its right one, hence i + 1.
        for (let i = 0; i < bars.length; i++) {
          const v = p.v[i];
          if (isNaN(v)) {
            pts[i] = { time: T(i) };
            continue;
          }
          const q = { time: T(i), value: v },
            k = bar ? i : Math.min(i + 1, bars.length - 1);
          if (br && isNaN(p.v[k])) q.color = 'transparent';
          else if (p.cs) q.color = p.cs[k] || (isNaN(p.v[k]) ? p.c : 'transparent');
          pts[i] = q;
        }
        const w = Math.min(4, Math.max(1, Math.round(p.w)));
        if (/histogram|columns/.test(p.st)) add(LC.HistogramSeries, { color: p.c }, p.over, pts);
        else if (/area/.test(p.st))
          add(
            LC.AreaSeries,
            {
              lineColor: p.c,
              topColor: p.c.slice(0, 7) + '55',
              bottomColor: p.c.slice(0, 7) + '11',
              lineWidth: w,
            },
            p.over,
            pts.map(({ color, ...q }) => q),
          );
        else if (/circles|cross/.test(p.st))
          add(
            LC.LineSeries,
            { color: p.c, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: w + 1 },
            p.over,
            pts,
          );
        else
          add(LC.LineSeries, { color: p.c, lineWidth: w, lineType: /step/.test(p.st) ? 1 : 0 }, p.over, pts);
      }
      for (const c of r.candles)
        add(
          LC.CandlestickSeries,
          { borderVisible: false },
          c.over,
          c.v.map(([i, o, h, l, q, k]) => ({
            time: T(i),
            open: o,
            high: h,
            low: l,
            close: q,
            ...(k && { color: k, wickColor: k }),
          })),
        );
      for (const h of r.hlines) look[h.key] = () => h.y;
      const sub =
        r.hlines.some((h) => !h.over) ||
        [r.shapes, r.boxes, r.lines, r.labels].some((a) => a.some((x) => !x.over)) ||
        r.bg.some((b) => !b[2]);
      if (!own.h && sub) {
        const y = (r.hlines[0] || {}).y;
        add(
          LC.LineSeries,
          { color: 'transparent' },
          false,
          bars.map((b, i) => ({ time: T(i), value: y ?? b.close })),
        );
      }
      for (const h of r.hlines)
        (h.over ? cs : own.h).createPriceLine &&
          !h.over &&
          own.h.createPriceLine({
            price: h.y,
            color: h.c || '#787b86',
            lineWidth: h.w || 1,
            lineStyle: /dash/.test(h.s) ? 2 : /dot/.test(h.s) ? 1 : 0,
            axisLabelVisible: false,
          });
      const overH = r.hlines
        .filter((h) => h.over)
        .map((h) => ({ x1: 0, x2: 1, y1: h.y, y2: h.y, c: h.c || '#787b86', w: h.w, s: h.s, ext: 'b' }));
      const part = (o) => ({
        bg: r.bg.filter((b) => !!b[2] === o),
        fills: r.fills
          .filter((f) => f.over === o && look[f.a] && look[f.b])
          .map((f) => ({ c: f.c, A: look[f.a], B: look[f.b] })),
        boxes: r.boxes.filter((b) => !!b.over === o),
        lines: r.lines.filter((b) => !!b.over === o).concat(o ? overH : []),
        labels: r.labels.filter((b) => !!b.over === o),
        shapes: r.shapes.filter((b) => !!b.over === o),
      });
      const top = part(true);
      if (r.strat)
        for (const t of r.strat.trades)
          top.shapes.push(
            {
              i: t.a,
              loc: t.long ? 'BelowBar' : 'AboveBar',
              s: t.long ? 'up' : 'down',
              c: t.long ? css('--up') : css('--dn'),
              t: t.long ? 'Long' : 'Short',
            },
            { i: t.b, loc: t.long ? 'AboveBar' : 'BelowBar', s: 'xcross', c: css('--dim') },
          );
      const att = (on, d) => {
        const prim = new Painter(on, () => d);
        on.attachPrimitive(prim);
        drawn.unshift({ on, prim });
      };
      att(cs, top);
      if (own.h) att(own.h, part(false));
      r.bars.forEach(([i, c]) => tint.set(i, c));
      for (const t of r.tables) table(t);
      if (used) pane++;
    }
    chart.panes().forEach((p, i) => p.setStretchFactor(i ? 1 : 3));
    if (tint.size || tints) price(tint.size ? tint : null);
    legend(null);
  }
  function table(t) {
    const [v, h] = String(t.pos || 'top_right')
        .replace('position.', '')
        .split('_'),
      e = el('table');
    e.style.cssText = `${v === 'bottom' ? 'bottom:0' : v === 'middle' ? 'top:45%' : 'top:0'};${h === 'left' ? 'left:0' : h === 'center' ? 'left:40%' : 'right:0'}`;
    e.style.background = t.bg || '';
    const R = t.cells.map((r) =>
      el(
        'tr',
        {},
        ...r.map((c) => {
          const d = el('td', { textContent: c ? c.t : '' });
          if (c) {
            d.style.color = c.c;
            d.style.background = c.bg;
          }
          return d;
        }),
      ),
    );
    e.append(...R);
    $('tables').append(e);
  }
  const candle = (i, c) => {
    const b = bars[i];
    return {
      time: T(i),
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      ...(c && { color: c, wickColor: c }),
    };
  };
  const volume = (i) => ({
    time: T(i),
    value: bars[i].volume,
    color: bars[i].close < bars[i].open ? '#d32f3f44' : '#0f8a5f44',
  });
  let tints = null;
  function price(tint) {
    tints = tint || null;
    cs.setData(bars.map((b, i) => candle(i, tint && tint.get(i))));
    vol.setData(bars.map((b, i) => volume(i)));
  }
  function legend(i) {
    i = i == null ? bars.length - 1 : i;
    const b = bars[i];
    if (!b) return;
    const p = bars[i - 1],
      ch = p ? b.close - p.close : 0;
    $('ohlc').replaceChildren(
      el('span', {
        className: 'dim',
        textContent: new Date(b.openTime + IST * 1e3).toLocaleString('en-GB', {
          timeZone: 'UTC',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
      }),
      ...[
        ['O', b.open],
        ['H', b.high],
        ['L', b.low],
        ['C', b.close],
      ].map(([k, v]) => el('span', { textContent: `${k} ${f2(v)}`, className: ch < 0 ? 'dn' : 'up' })),
    );
    $('vals').replaceChildren(
      ...scripts
        .filter((s) => s.out && !s.off)
        .flatMap((s) =>
          s.out.series
            .slice(0, 6)
            .filter((p) => !isNaN(p.v[i]))
            .map((p) => {
              const e = el('span', { textContent: `${p.title} ${f2(p.v[i])}` });
              e.style.color = (p.cs && p.cs[i]) || p.c;
              return e;
            }),
        ),
    );
  }
  chart.subscribeCrosshairMove((e) => legend(e.logical == null || !bars[e.logical] ? null : e.logical));

  /* ---------- Pine runs ---------- */
  let W = null,
    job = 0,
    wait = new Map(),
    plain = false;
  async function worker() {
    const lib = await (await fetch(PINETS)).text();
    const src = `${lib};\n${aggregate};${nearest};${runPine};let B=[];const L=self.PineTSLib||self.PineTS||self;postMessage({ok:1});onmessage=async e=>{const m=e.data;if(m.base){B=m.base;return}try{postMessage({id:m.id,out:await runPine(L.Indicator?L:self,B,aggregate(B,m.tf),m.tf,m.code,m.inputs,m.name)})}catch(x){postMessage({id:m.id,err:String(x&&x.message||x)})}}`;
    return new Promise((ok, no) => {
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      const t = setTimeout(() => no(Error('slow')), 20000);
      w.onerror = (e) => {
        clearTimeout(t);
        no(e);
      };
      w.onmessage = (e) => {
        if (e.data.ok) {
          clearTimeout(t);
          w.onmessage = (r) => {
            const q = wait.get(r.data.id);
            wait.delete(r.data.id);
            if (q) r.data.err ? q[1](Error(r.data.err)) : q[0](r.data.out);
          };
          w.postMessage({ base });
          ok(w);
        }
      };
    });
  }
  async function exec(s) {
    if (!plain && !W)
      W = worker().catch(() => {
        plain = true;
        return null;
      });
    const w = await W;
    if (w)
      return new Promise((a, b) => {
        const id = ++job;
        wait.set(id, [a, b]);
        w.postMessage({ id, tf, code: s.code, inputs: s.inputs, name: SYM.s });
      });
    if (!window.__pine)
      window.__pine = new Promise((a, b) =>
        document.head.append(
          el('script', {
            src: PINETS,
            onload: a,
            onerror: () => b(Error('The Pine engine could not load. Check your connection and reload.')),
          }),
        ),
      );
    await window.__pine;
    const L = window.PineTSLib || (window.PineTS && window.PineTS.Indicator ? window.PineTS : window);
    return runPine(L, base, bars, tf, s.code, s.inputs, SYM.s);
  }
  function say(t, bad) {
    $('msg').textContent = t;
    $('msg').className = bad ? 'bad' : 'dim';
  }
  async function run(s, quiet) {
    const tag = (s.tag = {});
    if (!quiet) {
      $('stop').hidden = false;
      say(`Running on ${bars.length.toLocaleString('en-IN')} bars`);
    }
    const t0 = performance.now();
    try {
      const out = await exec(s);
      if (s.tag !== tag || !scripts.includes(s)) return true;
      out.tf = tf;
      s.out = out;
      s.name = out.title;
      s.err = null;
      redraw();
      if (!quiet)
        say(
          `${out.title} ran in ${((performance.now() - t0) / 1000).toFixed(1)} s.` +
            (out.skipped.length ? ` Not drawn: ${out.skipped.join(', ')}.` : ''),
        );
      return true;
    } catch (e) {
      if (s.tag !== tag) return true;
      s.err = e.message;
      say(e.message, true);
      return false;
    } finally {
      if (!wait.size) $('stop').hidden = true;
      if (!quiet) {
        panel();
        keep();
      }
    }
  }
  async function runAll() {
    scripts.forEach((s) => (s.out = null));
    redraw();
    for (const s of [...scripts]) await run(s);
  }
  let live = false; // a background re-run after a new candle is in progress
  async function rerun() {
    if (live || wait.size) return;
    live = true;
    try {
      for (const s of [...scripts]) if (!s.off && s.out) await run(s, true);
    } finally {
      live = false;
    }
  }
  const keep = () =>
    save(
      'pine-scripts',
      scripts.filter((s) => !s.err).map(({ code, name, inputs, off }) => ({ code, name, inputs, off })),
    );
  function panel() {
    $('upd').hidden = !sel;
    $('run').textContent = sel ? 'Add as new' : 'Add to chart';
    $('on').replaceChildren(
      ...scripts.map((s) => {
        const n = el('span', { textContent: s.name });
        if (s === sel) n.style.fontWeight = 600;
        return el(
          'li',
          {},
          n,
          el('button', {
            textContent: 'Edit',
            onclick: () => {
              sel = s;
              $('code').value = s.code;
              panel();
            },
          }),
          el('button', {
            textContent: s.off ? 'Show' : 'Hide',
            onclick: () => {
              s.off = !s.off;
              redraw();
              panel();
              keep();
            },
          }),
          el('button', {
            textContent: 'Remove',
            onclick: () => {
              scripts = scripts.filter((x) => x !== s);
              if (sel === s) sel = null;
              redraw();
              panel();
              keep();
            },
          }),
        );
      }),
    );
    const r = sel && sel.out;
    $('strat').hidden = !(r && r.strat);
    if (r && r.strat) {
      const q = r.strat,
        n = q.trades.length;
      $('strat').replaceChildren(
        ...[
          ['Net points', f2(q.net)],
          ['Trades', n],
          ['Won', n ? Math.round((q.wins / n) * 100) + '%' : '0%'],
          ['Max drawdown', f2(q.dd)],
        ].map(([k, v]) => el('div', {}, el('b', { textContent: v }), k)),
        el('span', {
          className: 'dim',
          style: 'grid-column:1/-1',
          textContent: 'Before brokerage, taxes and slippage.',
        }),
      );
    }
    $('inputs').replaceChildren(
      ...(r ? r.meta : []).flatMap((m, k) => {
        const v = sel.inputs[m.title] ?? m.defval,
          id = 'in' + k,
          opts =
            m.options ||
            (m.type === 'source' ? ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'] : null);
        let c;
        if (opts) {
          c = el('select', { id }, ...opts.map((o) => el('option', { value: o, textContent: o })));
          c.value = v;
        } else if (m.type === 'bool') c = el('input', { id, type: 'checkbox', checked: !!v });
        else if (m.type === 'color') c = el('input', { id, type: 'color', value: String(v).slice(0, 7) });
        else
          c = el('input', {
            id,
            type: /int|float|price/.test(m.type) ? 'number' : 'text',
            value: v,
            step: m.step ?? (m.type === 'int' ? 1 : 'any'),
            min: m.minval ?? '',
            max: m.maxval ?? '',
          });
        c.onchange = () => {
          const s = sel;
          s.inputs[m.title] =
            m.type === 'bool' ? c.checked : typeof m.defval === 'number' ? +c.value : c.value;
          run(s);
        };
        return [el('label', { htmlFor: id, textContent: m.title || m.name }), c];
      }),
    );
  }
  async function addScript(code, inputs = {}, off) {
    const s = {
      code,
      inputs,
      off,
      name: (code.match(/(?:indicator|strategy)\s*\(\s*(?:title\s*=\s*)?["']([^"']+)/) || [])[1] || 'Script',
    };
    scripts.push(s);
    sel = s;
    panel();
    if (!(await run(s))) {
      scripts = scripts.filter((x) => x !== s);
      sel = null;
      panel();
    }
    return s;
  }
  $('run').onclick = () => $('code').value.trim() && addScript($('code').value);
  $('upd').onclick = () => {
    if (sel) {
      sel.code = $('code').value;
      run(sel);
    }
  };
  $('stop').onclick = async () => {
    const w = await W;
    if (w) w.terminate();
    W = null;
    wait.clear();
    scripts.forEach((s) => (s.tag = null));
    scripts = scripts.filter((s) => s.out);
    if (!scripts.includes(sel)) sel = null;
    $('stop').hidden = true;
    say('Stopped.');
    panel();
  };
  $('new').onclick = () => {
    sel = null;
    $('code').value =
      '//@version=6\nindicator("My script", overlay=true)\nplot(ta.sma(close, 20), "SMA", color.orange)';
    panel();
    $('code').focus();
  };
  $('preset').append(
    el('option', { value: '', textContent: 'Open an example' }),
    ...Object.keys(PRE).map((k) => el('option', { textContent: k })),
  );
  $('preset').onchange = (e) => {
    const k = e.target.value;
    if (!k) return;
    sel = null;
    $('code').value = PRE[k] || '';
    e.target.value = '';
    panel();
    say(`${k} is in the editor. Press Add to chart.`);
  };
  $('code').onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      (sel ? $('upd') : $('run')).click();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      e.target.setRangeText('    ', e.target.selectionStart, e.target.selectionEnd, 'end');
    } else if (e.key === 'Escape') $('run').focus();
  };
  $('code').oninput = () => save('pine-draft', $('code').value);

  /* ---------- view ---------- */
  const show = (a, b) => ts.setVisibleLogicalRange({ from: a, to: b });
  const press = (t) =>
    document.querySelectorAll('#tf button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === t));
  const toBars = (r) =>
    r.map(([t, o, h, l, c, v]) => ({
      openTime: t * 1e3,
      closeTime: t * 1e3 + 59999,
      open: o,
      high: h,
      low: l,
      close: c,
      volume: v,
    }));
  async function api(u) {
    let r;
    try {
      r = await fetch('api/' + u);
    } catch {
      throw Error('The local server is not running. Start run.bat again, then refresh.');
    }
    const j = await r.json();
    if (!r.ok) throw Error(j.error);
    return j;
  }
  let turn = 0;
  // Show a symbol and timeframe. With the local server each timeframe has its own candles.
  async function go(sym, t, keepView) {
    const me = ++turn,
      r = ts.getVisibleLogicalRange(),
      mid = keepView && r && bars[Math.min(bars.length - 1, Math.max(0, Math.round(r.to) - 6))];
    if (sym.y !== SYM.y) custom = !LIVE;
    if (!custom) {
      state(`Loading ${sym.s}`);
      try {
        const j = await api(`bars?symbol=${encodeURIComponent(sym.y)}&tf=${t}`);
        if (me !== turn) return false;
        put(toBars(j.bars));
        note = j.warning;
      } catch (e) {
        if (me === turn) state(e.message, true);
        return false;
      }
    }
    const same = sym.y === SYM.y;
    SYM = sym;
    tf = t;
    bars = aggregate(base, t);
    checked = new Date();
    if (!same) {
      focus = null;
      loadDraws();
    }
    $('symn').textContent = sym.s;
    document.title = sym.s + ' · Nifty Pine charts';
    press(t);
    price();
    header();
    paint();
    state();
    if (mid) {
      const i = nearest(bars, mid.openTime);
      show(i - 150, i + 6);
    } else home();
    save('pine-view', { sym, t });
    return true;
  }
  const home = () => {
    cs.priceScale().applyOptions({ autoScale: true });
    show(bars.length - 160, bars.length + 6);
  };
  async function change(sym, t, keepView) {
    if (await go(sym, t, keepView)) {
      await runAll();
      return true;
    }
  }

  /* ---------- live updates ---------- */
  let note = null,
    checked = null,
    busy = false;
  const clock = (d) => d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' });
  function open915(pad = 0) {
    const d = new Date(Date.now() + IST * 1e3),
      m = d.getUTCHours() * 60 + d.getUTCMinutes(),
      w = d.getUTCDay();
    return w > 0 && w < 6 && m >= 555 && m < 930 + pad;
  }
  function state(t, bad) {
    const e = $('state'),
      b = base.at(-1);
    e.className = bad || note ? 'dn' : 'dim';
    if (t) return void (e.textContent = t);
    if (!b) return;
    const d = new Date(b.openTime),
      day = d.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
    if (custom) return void (e.textContent = `Saved data to ${day}`);
    e.textContent =
      note ||
      `Delayed data. Last candle ${/[DW]/.test(tf) ? day : day + ', ' + clock(d).slice(0, 5)}. Updated ${clock(checked).slice(0, 5)}`;
  }
  async function poll() {
    if (busy || custom) return;
    busy = true;
    const me = turn;
    try {
      const j = await api(`bars?symbol=${encodeURIComponent(SYM.y)}&tf=${tf}&recent=1`),
        add = toBars(j.bars);
      if (me !== turn || !add.length) return;
      if (base.length && add[0].openTime > base.at(-1).openTime) {
        const r = ts.getVisibleLogicalRange();
        if ((await go(SYM, tf)) && r) rerun();
        return;
      }
      const i = nearest(base, add[0].openTime),
        n = bars.length;
      base = base.slice(0, i).concat(add);
      bars = aggregate(base, tf);
      note = null;
      checked = new Date();
      if (bars.length === n) {
        cs.update(candle(n - 1));
        vol.update(volume(n - 1));
      } else {
        const r = ts.getVisibleLogicalRange(),
          d = bars.length - n;
        price(tints);
        if (r) r.to >= n - 1 ? show(r.from + d, r.to + d) : show(r.from, r.to);
        sendBase();
        rerun();
      }
      header();
      legend(null);
      paint();
      state();
    } catch (e) {
      if (me === turn) state(e.message, true);
    } finally {
      busy = false;
    }
  }
  async function refresh() {
    $('refresh').disabled = true;
    try {
      await change(SYM, tf, (ts.getVisibleLogicalRange() || {}).to < bars.length - 1);
    } finally {
      $('refresh').disabled = false;
    }
  }
  function header() {
    const b = base.at(-1),
      day = (t) => Math.floor((t + IST * 1e3) / 864e5),
      p = base.findLast((x) => day(x.openTime) < day(b.openTime)),
      c = p ? b.close - p.close : 0;
    $('px').className = '';
    $('px').replaceChildren(
      el('b', { textContent: f2(b.close) + ' ' }),
      el('span', {
        className: c < 0 ? 'dn' : 'up',
        textContent: p
          ? `${c < 0 ? '−' : '+'}${f2(Math.abs(c))} (${((Math.abs(c) / p.close) * 100).toFixed(2)}%) `
          : '',
      }),
      el('span', {
        className: 'dim',
        textContent:
          (custom ? 'close ' : '') +
          new Date(b.openTime + IST * 1e3).toLocaleDateString('en-GB', {
            timeZone: 'UTC',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
      }),
    );
    const iso = (x) => new Date(x.openTime + IST * 1e3).toISOString().slice(0, 10);
    $('day').min = iso(base[0]);
    $('day').max = iso(b);
  }
  [
    ['1', '1m'],
    ['3', '3m'],
    ['5', '5m'],
    ['15', '15m'],
    ['30', '30m'],
    ['60', '1h'],
    ['D', '1D'],
    ['W', '1W'],
  ].forEach(([t, n]) => {
    const b = el('button', { textContent: n, onclick: () => change(SYM, t, true) });
    b.dataset.t = t;
    $('tf').append(b);
  });
  $('reset').onclick = home;
  [
    ['1D', '1', 0],
    ['5D', '5', 6],
    ['1M', '30', 30],
    ['6M', 'D', 182],
    ['1Y', 'D', 365],
    ['All', 'W', 1e5],
  ].forEach(([n, t, days]) =>
    $('spans').append(
      el('button', {
        textContent: n,
        onclick: async () => {
          if (tf !== t && !(await go(SYM, t))) return;
          const z = bars.at(-1).openTime,
            from = days ? z - days * 864e5 : Math.floor((z + IST * 1e3) / 864e5) * 864e5 - IST * 1e3;
          show(nearest(bars, from) - 1, bars.length + 3);
          if (scripts.some((s) => s.out && s.out.tf !== t)) runAll();
        },
      }),
    ),
  );
  $('refresh').onclick = refresh;
  // In market hours, look for new candles every 15 seconds.
  if (LIVE) {
    $('refresh').hidden = false;
    setInterval(() => !document.hidden && open915(25) && poll(), 15000);
  }
  $('day').onchange = (e) => {
    if (!e.target.value) return;
    const i = nearest(bars, Date.parse(e.target.value + 'T09:15:00+05:30'));
    show(i - 5, i + (tf === '1' ? 375 : 100));
    if (bars[0].openTime > Date.parse(e.target.value + 'T23:59:00+05:30'))
      state('That date is before the data for this timeframe. Try a larger timeframe.', true);
  };
  // The side panel: 'P' is the Pine Script editor, 'M' the list of matches. Pressing the open one closes it.
  let side = null;
  function panelOpen(which) {
    side = side === which ? null : which;
    $('side').hidden = !side;
    $('main').classList.toggle('side', !!side);
    $('paneP').hidden = side !== 'P';
    $('paneM').hidden = side !== 'M';
    $('tabP').setAttribute('aria-pressed', side === 'P');
    $('tabM').setAttribute('aria-pressed', side === 'M');
  }
  $('tabP').onclick = () => panelOpen('P');
  $('tabM').onclick = () => panelOpen('M');

  /* ---------- matches ---------- */
  async function open(h, btn) {
    if (tf !== '1' || SYM.y !== NIFTY.y) {
      if (!(await go(NIFTY, '1'))) return;
      runAll();
    }
    const i = (s) => nearest(bars, s * 1e3),
      a = i(h.eb),
      z = i(h.ez),
      q = i(h.e0);
    if (bars[i(h.ep)].openTime !== h.ep * 1e3) return say('That date is not in the loaded data.', true);
    focus = {
      boxes: [{ x1: a, x2: z + 6, y1: h.top, y2: h.base, c: '#9c27b0', w: 2, bg: '#9c27b033' }],
      lines: [{ x1: q, x2: z + 6, y1: h.prior, y2: h.prior, c: '#9c27b0', w: 1, s: 'dash' }],
      shapes: [{ i: z, loc: 'BelowBar', s: 'up', c: css('--hot'), t: 'Breakdown' }],
    };
    document.querySelectorAll('#list button').forEach((b) => b.setAttribute('aria-pressed', b === btn));
    show(q - 12, z + 45);
  }
  function spark(h) {
    const a = nearest(nifty, h.e0 * 1e3),
      z = Math.min(nifty.length, nearest(nifty, h.ez * 1e3) + 22),
      c = nifty.slice(a, z).map((b) => b.close),
      lo = Math.min(...c),
      hi = Math.max(...c, h.top),
      X = (i) => ((i / (c.length - 1)) * 118 + 1).toFixed(1),
      Y = (v) => (57 - ((v - lo) / (hi - lo)) * 54).toFixed(1);
    const p = nearest(nifty, h.eb * 1e3) - a,
      q = nearest(nifty, h.ez * 1e3) - a;
    return `<svg viewBox="0 0 120 60" aria-hidden="true"><rect x="${X(p)}" y="${Y(h.top)}" width="${X(q) - X(p)}" height="${Y(h.base) - Y(h.top)}" fill="#9c27b0" opacity=".28"/><polyline points="${c.map((v, i) => X(i) + ',' + Y(v)).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
  }
  function list() {
    const k = $('sort').value,
      r = [...hits].sort((a, b) => (k === 'date' ? b.ez - a.ez : (b[k] ?? -9) - (a[k] ?? -9)));
    $('list').replaceChildren(
      ...r.map((h) => {
        const b = el('button', { innerHTML: spark(h) }),
          s = (v) =>
            v == null ? 'session ended' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
        b.append(
          el(
            'span',
            {},
            el('b', {
              textContent: new Date(h.ez * 1e3 + IST * 1e3).toLocaleDateString('en-GB', {
                timeZone: 'UTC',
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              }),
            }),
            el('small', { textContent: `Peak ${h.peak}, broke ${h.brk}` }),
            el('small', { textContent: `Top to break ${h.drop.toFixed(1)} pts` }),
            el('small', { textContent: `Next 30 min ${s(h.f30)}` }),
            el('small', {
              textContent: h.sim == null ? 'Shape not scored' : `Shape score ${h.sim.toFixed(2)}`,
            }),
          ),
        );
        b.onclick = () => open(h, b);
        b.h = h;
        return b;
      }),
    );
  }
  $('sort').onchange = list;

  /* ---------- symbol search ---------- */
  const IDX = [
    NIFTY,
    ...[
      ['BANKNIFTY', 'Nifty Bank', '^NSEBANK'],
      ['SENSEX', 'BSE Sensex', '^BSESN'],
      ['INDIAVIX', 'India VIX', '^INDIAVIX'],
      ['CNXIT', 'Nifty IT', '^CNXIT'],
      ['CNXAUTO', 'Nifty Auto', '^CNXAUTO'],
      ['CNXPHARMA', 'Nifty Pharma', '^CNXPHARMA'],
      ['CNXFMCG', 'Nifty FMCG', '^CNXFMCG'],
      ['CNXMETAL', 'Nifty Metal', '^CNXMETAL'],
      ['CNXREALTY', 'Nifty Realty', '^CNXREALTY'],
      ['CNXENERGY', 'Nifty Energy', '^CNXENERGY'],
    ].map(([s, n, y]) => ({ s, n, y, t: 'index' })),
  ];
  let all = IDX,
    kind = '',
    recent = load('pine-recent') || [];
  async function names() {
    if (all.length > IDX.length) return;
    let r;
    if (LIVE) r = await api('symbols');
    else
      r = (await (await fetch('symbols.csv')).text())
        .trim()
        .split(/\r?\n/)
        .slice(1)
        .map((l) => {
          const m = l.match(/^([^,]*),(?:"(.*)"|(.*)),(\w+)$/);
          return [m[1], m[2] ?? m[3], m[4]];
        });
    all = IDX.concat(r.map(([s, n, t]) => ({ s, n, t, y: s + '.NS' })));
  }
  function seek() {
    const q = $('q').value.trim().toUpperCase();
    let r;
    if (!q) {
      const top = [...recent, ...all.filter((x) => !recent.some((p) => p.y === x.y))];
      r = top.filter((x) => !kind || x.t === kind);
    } else {
      const rank = (x) =>
        x.s === q
          ? 0
          : x.s.startsWith(q)
            ? 1
            : x.n.toUpperCase().startsWith(q)
              ? 2
              : x.n.toUpperCase().includes(' ' + q)
                ? 3
                : x.s.includes(q) || x.n.toUpperCase().includes(q)
                  ? 4
                  : 9;
      r = all
        .filter((x) => !kind || x.t === kind)
        .map((x) => [rank(x), x])
        .filter((x) => x[0] < 9)
        .sort((a, b) => a[0] - b[0] || a[1].s.length - b[1].s.length)
        .map((x) => x[1]);
    }
    const rows = r
      .slice(0, 80)
      .map((x) =>
        el(
          'button',
          { onclick: () => pick(x) },
          el('b', { textContent: x.s }),
          el('span', { textContent: x.n }),
          el('span', { className: 'dim', textContent: { stock: 'Stock', etf: 'ETF', index: 'Index' }[x.t] }),
        ),
      );
    if (!LIVE)
      rows.unshift(
        el('p', {
          textContent:
            'This online copy holds Nifty 50 only, because a web page here cannot fetch market data. The copy on your computer, started with run.bat, opens every symbol below.',
        }),
      );
    if (!r.length)
      rows.push(el('p', { textContent: 'No symbol matches. Try the NSE code or part of the company name.' }));
    else if (r.length > 80)
      rows.push(
        el('p', {
          className: 'dim',
          textContent: `${(r.length - 80).toLocaleString('en-IN')} more. Keep typing to narrow it down.`,
        }),
      );
    $('found').replaceChildren(...rows);
    $('found').scrollTop = 0;
  }
  async function pick(x) {
    if (!LIVE && x.y !== NIFTY.y) {
      $('found').scrollTop = 0;
      return;
    }
    $('find').close();
    recent = [x, ...recent.filter((r) => r.y !== x.y)].slice(0, 8);
    save('pine-recent', recent);
    if (x.y !== SYM.y || custom) change(x, tf);
  }
  async function search(c = '') {
    $('q').value = c;
    if (!$('find').open) $('find').showModal();
    $('q').focus();
    seek();
    try {
      await names();
    } catch (e) {
      $('found').prepend(el('p', { textContent: e.message }));
      return;
    }
    seek();
  }
  $('sym').onclick = () => search();
  $('shut').onclick = () => $('find').close();
  $('q').oninput = seek;
  $('find').onclick = (e) => e.target === $('find') && $('find').close();
  $('find').onkeydown = (e) => {
    const b = [...$('found').querySelectorAll('button')],
      i = b.indexOf(document.activeElement);
    if (e.key === 'Enter' && e.target === $('q') && b[0]) {
      e.preventDefault();
      b[0].click();
    } else if (e.key === 'ArrowDown' && b.length) {
      e.preventDefault();
      b[Math.min(i + 1, b.length - 1)].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      i > 0 ? b[i - 1].focus() : $('q').focus();
    }
  };
  [
    ['', 'All'],
    ['stock', 'Stocks'],
    ['etf', 'ETFs'],
    ['index', 'Indices'],
  ].forEach(([k, n]) => {
    const b = el('button', {
      textContent: n,
      onclick: () => {
        kind = k;
        [...$('kinds').children].forEach((x) => x.setAttribute('aria-pressed', x === b));
        seek();
      },
    });
    b.setAttribute('aria-pressed', !k);
    $('kinds').append(b);
  });

  /* ---------- drawing tools ---------- */
  const ICON = {
    cursor: '<path d="M5 3l12 9-6 1-3 6z"/>',
    trend: '<path d="M4 18L18 4"/><circle cx="4" cy="18" r="1.8"/><circle cx="18" cy="4" r="1.8"/>',
    hline: '<path d="M2 11h18"/><circle cx="11" cy="11" r="1.8"/>',
    rect: '<rect x="3" y="5" width="16" height="12"/>',
    fib: '<path d="M3 4h16M3 9h16M3 13h16M3 18h16"/>',
    measure: '<path d="M4 18V4h14M4 18l14-14M12 4h6v6"/>',
    text: '<path d="M4 5h14M11 5v13"/>',
    undo: '<path d="M8 4L4 8l4 4M4 8h9a5 5 0 010 10H8"/>',
    del: '<path d="M4 6h14M8 6V4h6v2M6 6l1 13h8l1-13"/>',
  };
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  let draws = [],
    past = [],
    tool = 'cursor',
    picked = null,
    temp = null,
    drag = null,
    ink = '#2962ff';
  const step = () => (/^\d+$/.test(tf) ? tf * 6e4 : tf === 'W' ? 6048e5 : 864e5);
  const t2i = (t) => {
    const n = bars.length - 1;
    if (!bars.length) return 0;
    if (t > bars[n].openTime) return n + (t - bars[n].openTime) / step();
    const k = nearest(bars, t);
    return k && bars[k].openTime > t ? k - 1 : k;
  };
  const i2t = (i) => {
    const n = bars.length - 1;
    i = Math.round(i);
    return i > n ? bars[n].openTime + (i - n) * step() : bars[Math.max(0, i)].openTime;
  };
  const key = () => 'pine-draw-' + SYM.y;
  function loadDraws() {
    draws = load(key()) || [];
    past = [];
    picked = temp = null;
    setTool('cursor');
  }
  const snap = () => {
    past.push(JSON.stringify(draws));
    if (past.length > 50) past.shift();
  };
  const stored = () => {
    save(key(), draws);
    ui();
    paint();
  };
  const XY = (p) => [ts.logicalToCoordinate(t2i(p.t)), cs.priceToCoordinate(p.v)];
  const art = new (class {
    attached(p) {
      this.up = p.requestUpdate;
    }
    detached() {}
    updateAllViews() {}
    paneViews() {
      return (this.v ??= [
        {
          zOrder: () => 'top',
          renderer: () => ({
            draw: (t) =>
              t.useMediaCoordinateSpace((s) => {
                const g = s.context;
                g.save();
                for (const d of temp ? [...draws, temp] : draws) this.one(g, d, s.mediaSize.width);
                g.restore();
              }),
          }),
        },
      ]);
    }
    one(g, d, W) {
      const [a, b = a] = d.p.map(XY);
      if (a.includes(null) || b.includes(null)) return;
      const [x1, y1] = a,
        [x2, y2] = b,
        l = Math.min(x1, x2),
        r = Math.max(x1, x2),
        t = Math.min(y1, y2),
        m = Math.max(y1, y2);
      g.strokeStyle = g.fillStyle = d.c;
      g.lineWidth = d === picked ? 2.5 : 1.8;
      g.font = '500 12px Geist,sans-serif';
      g.textAlign = 'left';
      const line = (p, q, u, v) => {
        g.beginPath();
        g.moveTo(p, q);
        g.lineTo(u, v);
        g.stroke();
      };
      if (d.k === 'trend') line(x1, y1, x2, y2);
      else if (d.k === 'hline') {
        line(0, y1, W, y1);
        g.textAlign = 'right';
        g.fillText(f2(d.p[0].v), W - 6, y1 - 5);
      } else if (d.k === 'rect') {
        g.globalAlpha = 0.18;
        g.fillRect(l, t, r - l, m - t);
        g.globalAlpha = 1;
        g.strokeRect(l, t, r - l, m - t);
      } else if (d.k === 'fib') {
        g.globalAlpha = 0.5;
        g.setLineDash([4, 4]);
        line(x1, y1, x2, y2);
        g.setLineDash([]);
        g.globalAlpha = 1;
        for (const f of FIB) {
          const v = d.p[1].v + (d.p[0].v - d.p[1].v) * f,
            y = cs.priceToCoordinate(v);
          line(l, y, r, y);
          g.fillText(`${f}  ${f2(v)}`, r + 6, y + 4);
        }
      } else if (d.k === 'measure') {
        const dv = d.p[1].v - d.p[0].v,
          c = dv < 0 ? '#d32f3f' : '#2962ff',
          n = Math.round(t2i(d.p[1].t) - t2i(d.p[0].t)),
          tx = `${dv < 0 ? '−' : '+'}${f2(Math.abs(dv))} (${((dv / d.p[0].v) * 100).toFixed(2).replace('-', '−')}%), ${n} bars`;
        g.fillStyle = c;
        g.globalAlpha = 0.16;
        g.fillRect(l, t, r - l, m - t);
        g.globalAlpha = 1;
        g.strokeStyle = c;
        line((l + r) / 2, y1, (l + r) / 2, y2);
        line(l, y2, r, y2);
        const w = g.measureText(tx).width + 14,
          by = dv < 0 ? y2 + 6 : y2 - 28,
          bx = (l + r) / 2 - w / 2;
        g.beginPath();
        g.roundRect(bx, by, w, 22, 4);
        g.fill();
        g.fillStyle = '#fff';
        g.fillText(tx, bx + 7, by + 15);
      } else if (d.k === 'text') {
        g.font = '500 15px Geist,sans-serif';
        g.fillText(d.s, x1, y1);
        d.w = g.measureText(d.s).width;
      }
      if (d === picked)
        for (const [x, y] of d.p.map(XY)) {
          g.beginPath();
          g.arc(d.k === 'hline' ? W / 2 : x, y, 5, 0, 7);
          g.fillStyle = '#fff';
          g.fill();
          g.strokeStyle = d.c;
          g.lineWidth = 2;
          g.stroke();
        }
    }
  })();
  cs.attachPrimitive(art);
  const paint = () => art.up && art.up();
  function hit(x, y, near) {
    const off = (px, py, [a, b], [c, d]) => {
      const L = (c - a) ** 2 + (d - b) ** 2,
        t = L ? Math.max(0, Math.min(1, ((px - a) * (c - a) + (py - b) * (d - b)) / L)) : 0;
      return Math.hypot(px - a - t * (c - a), py - b - t * (d - b));
    };
    for (const d of [...draws].reverse()) {
      const P = d.p.map(XY);
      if (P.some((q) => q.includes(null))) continue;
      const [a, b = a] = P,
        l = Math.min(a[0], b[0]),
        r = Math.max(a[0], b[0]),
        t = Math.min(a[1], b[1]),
        m = Math.max(a[1], b[1]),
        inX = x > l - near && x < r + near;
      if (d === picked && d.k !== 'hline' && d.k !== 'text') {
        const h = P.findIndex((q) => Math.hypot(q[0] - x, q[1] - y) < near + 4);
        if (h >= 0) return { d, h };
      }
      const on =
        d.k === 'hline'
          ? Math.abs(y - a[1]) < near
          : d.k === 'text'
            ? x > a[0] - 4 && x < a[0] + (d.w || 60) + 4 && y > a[1] - 18 && y < a[1] + 6
            : d.k === 'trend'
              ? off(x, y, a, b) < near
              : d.k === 'fib'
                ? inX && FIB.some((f) => Math.abs(y - (b[1] + (a[1] - b[1]) * f)) < near)
                : d.k === 'measure'
                  ? inX && y > t && y < m
                  : inX &&
                    y > t - near &&
                    y < m + near &&
                    (Math.min(Math.abs(x - l), Math.abs(x - r), Math.abs(y - t), Math.abs(y - m)) < near ||
                      d === picked);
      if (on) return { d, h: -1 };
    }
  }
  const at = (e) => {
    const r = $('plot').getBoundingClientRect(),
      x = e.clientX - r.left,
      y = Math.min(e.clientY - r.top, chart.panes()[0].getHeight() - 2);
    return { x, y, t: i2t(ts.coordinateToLogical(x) ?? 0), v: cs.coordinateToPrice(y) };
  };
  const pt = (q) => ({ t: q.t, v: Math.round(q.v * 20) / 20 });
  function ui() {
    document
      .querySelectorAll('#tools [data-k]')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === tool));
    $('pad').hidden = tool === 'cursor';
    $('undo').disabled = !past.length;
    $('del').disabled = !picked;
    if (picked) $('ink').value = picked.c;
  }
  function setTool(k) {
    tool = k;
    temp = null;
    if (k !== 'cursor') picked = null;
    const n = $('note');
    if (n) n.remove();
    ui();
    paint();
  }
  function done(d) {
    snap();
    draws.push(d);
    temp = null;
    tool = 'cursor';
    picked = d;
    stored();
  }
  let down = null;
  $('pad').onpointerdown = (e) => {
    e.preventDefault();
    const q = at(e);
    if (q.v == null) return;
    $('pad').setPointerCapture(e.pointerId);
    if (tool === 'hline') return done({ k: tool, c: ink, p: [pt(q)] });
    if (tool === 'text') {
      const old = $('note');
      if (old) return;
      const n = el('input', { id: 'note', placeholder: 'Type, then press Enter' });
      n.setAttribute('aria-label', 'Note text');
      n.style.left = Math.min(q.x, $('plot').clientWidth - 200) + 'px';
      n.style.top = q.y - 20 + 'px';
      $('plot').append(n);
      setTimeout(() => n.focus());
      n.onkeydown = (k) => {
        if (k.key === 'Enter' && n.value.trim()) {
          const s = n.value.trim();
          n.remove();
          done({ k: 'text', c: ink, s, p: [pt(q)] });
        } else if (k.key === 'Escape') setTool('cursor');
        k.stopPropagation();
      };
      return;
    }
    if (temp) {
      temp.p[1] = pt(q);
      return done(temp);
    }
    temp = { k: tool, c: ink, p: [pt(q), pt(q)] };
    down = q;
    paint();
  };
  $('pad').onpointermove = (e) => {
    if (temp) {
      const q = at(e);
      if (q.v != null) {
        temp.p[1] = pt(q);
        paint();
      }
    }
  };
  $('pad').onpointerup = (e) => {
    const q = at(e);
    if (temp && down && Math.hypot(q.x - down.x, q.y - down.y) > 8) done(temp);
    down = null;
  };
  $('plot').addEventListener(
    'pointerdown',
    (e) => {
      if (tool !== 'cursor' || e.button || e.target.closest('a,input')) return;
      const q = at(e),
        r = $('plot').getBoundingClientRect();
      if (e.clientY - r.top > q.y + 2 || e.clientX - r.left > ts.width()) return;
      const h = hit(q.x, q.y, e.pointerType === 'touch' ? 14 : 7);
      if (!h) {
        if (picked) {
          picked = null;
          ui();
          paint();
        }
        return;
      }
      picked = h.d;
      drag = {
        ...h,
        q,
        was: JSON.stringify(draws),
        p: h.d.p.map((p) => ({ i: t2i(p.t), v: p.v })),
        moved: false,
      };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      $('plot').setPointerCapture(e.pointerId);
      ui();
      paint();
    },
    true,
  );
  $('plot').addEventListener('pointermove', (e) => {
    if (!drag) return;
    const q = at(e);
    if (q.v == null || (!drag.moved && Math.hypot(q.x - drag.q.x, q.y - drag.q.y) < 3)) return;
    drag.moved = true;
    const di = ts.coordinateToLogical(q.x) - ts.coordinateToLogical(drag.q.x),
      dv = q.v - drag.q.v;
    drag.d.p.forEach((p, k) => {
      if (drag.h >= 0 && drag.h !== k) return;
      p.t = i2t(drag.p[k].i + di);
      p.v = Math.round((drag.p[k].v + dv) * 20) / 20;
    });
    paint();
  });
  const drop = () => {
    if (!drag) return;
    if (drag.moved) {
      past.push(drag.was);
      stored();
    }
    drag = null;
    chart.applyOptions({ handleScroll: true, handleScale: true });
  };
  $('plot').addEventListener('pointerup', drop);
  $('plot').addEventListener('pointercancel', drop);
  const undo = () => {
      if (past.length) {
        draws = JSON.parse(past.pop());
        picked = null;
        stored();
      }
    },
    del = () => {
      if (picked) {
        snap();
        draws = draws.filter((d) => d !== picked);
        picked = null;
        stored();
      }
    };
  {
    const b = (k, n, f) => {
      const x = el('button', {
        innerHTML: `<svg viewBox="0 0 22 22" aria-hidden="true">${ICON[k]}</svg><span>${n}</span>`,
        title: n,
        onclick: f,
      });
      x.setAttribute('aria-label', n);
      $('tools').append(x);
      return x;
    };
    for (const [k, n] of [
      ['cursor', 'Select'],
      ['trend', 'Trend line'],
      ['hline', 'Level'],
      ['rect', 'Box'],
      ['fib', 'Fibonacci'],
      ['measure', 'Measure'],
      ['text', 'Text'],
    ])
      b(k, n, () => setTool(tool === k ? 'cursor' : k)).dataset.k = k;
    const c = el('input', { id: 'ink', type: 'color', value: ink, title: 'Color' });
    c.setAttribute('aria-label', 'Drawing color');
    c.onchange = () => {
      ink = c.value;
      if (picked) {
        snap();
        picked.c = ink;
        stored();
      }
    };
    $('tools').append(c);
    b('undo', 'Undo', undo).id = 'undo';
    b('del', 'Delete', del).id = 'del';
    ui();
  }
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea,select,dialog')) return;
    if (e.key === 'Escape') {
      picked = null;
      setTool('cursor');
    } else if (e.key === 'Delete' || e.key === 'Backspace') del();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    } else if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      search(e.key);
    }
  });

  /* ---------- data ---------- */
  function parse(t) {
    const L = t.trim().split(/\r?\n/),
      H = L[0]
        .toLowerCase()
        .split(',')
        .map((s) => s.trim().replace(/"/g, '')),
      c = (...n) => H.findIndex((h) => n.includes(h)),
      e = c('epoch'),
      d = c('timestamp', 'datetime', 'date', 'time'),
      q = [c('open', 'o'), c('high', 'h'), c('low', 'l'), c('close', 'c')],
      v = c('volume', 'vol', 'v');
    let tm = c('time');
    if (tm === d) tm = -1;
    if (q.includes(-1) || (e < 0 && d < 0))
      throw Error('This CSV needs a header row with Timestamp (or Epoch), Open, High, Low and Close.');
    const out = [];
    for (let i = 1; i < L.length; i++) {
      const r = L[i].split(',');
      let t;
      if (e >= 0) t = r[e] * 1e3;
      else {
        let s = r[d].replace(/"/g, '').trim() + (tm >= 0 ? ' ' + r[tm].trim() : '');
        t = /^\d{10}$/.test(s)
          ? s * 1e3
          : /^\d{13}$/.test(s)
            ? +s
            : Date.parse(
                s.replace(' ', 'T').replace(/^(\d{4}-\d\d-\d\d)$/, '$1T09:15') +
                  (/(Z|[+-]\d\d:?\d\d)$/.test(s) ? '' : '+05:30'),
              );
      }
      const [o, h, l, k] = q.map((j) => +r[j]);
      if (!isFinite(t) || ![o, h, l, k].every((x) => isFinite(x) && x > 0)) continue;
      out.push({
        openTime: t,
        closeTime: t + 59999,
        open: o,
        high: h,
        low: l,
        close: k,
        volume: v < 0 ? 0 : +r[v] || 0,
      });
    }
    if (!out.length) throw Error('No usable rows were found in this CSV.');
    return out;
  }
  function put(b) {
    const m = new Map(b.map((x) => [x.openTime, x]));
    base = [...m.values()].sort((a, c) => a.openTime - c.openTime);
    sendBase();
  }
  function sendBase() {
    if (W) W.then((w) => w && w.postMessage({ base }));
  }
  let pending;
  $('csv').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      pending = parse(await f.text());
      $('dropt').textContent = `${f.name}: ${pending.length.toLocaleString('en-IN')} bars`;
    } catch (x) {
      pending = null;
      $('dropt').textContent = x.message;
    }
    $('merge').hidden = $('replace').hidden = !pending;
    $('drop').hidden = false;
  };
  const take = (b) => {
    $('drop').hidden = true;
    put(b);
    custom = true;
    focus = null;
    if (b === pending) {
      SYM = { s: 'MYDATA', n: 'Your CSV', t: 'stock', y: 'custom' };
      loadDraws();
      hits = [];
      list();
      $('sum').textContent =
        'These matches were for the built-in data. Run the example “Failed breakout, then breakdown” to scan your own bars.';
    }
    change(SYM, tf);
  };
  $('merge').onclick = () => take(base.concat(pending));
  $('replace').onclick = () => take(pending);
  $('cancel').onclick = () => ($('drop').hidden = true);

  (async () => {
    try {
      const get = async (u) => {
        const r = await fetch(u);
        if (!r.ok) throw Error(u);
        return r;
      };
      const P = get('failed-breakout.pine.txt').then((r) => r.text()),
        M = get('matches.json').then((r) => r.json());
      const rd = (await get('nifty50-1m.csv')).body.getReader(),
        dec = new TextDecoder();
      let t = '',
        n = 0;
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        n += value.length;
        t += dec.decode(value, { stream: true });
        $('wait').textContent = `Loading one-minute bars, ${(n / 1e6).toFixed(1)} MB`;
      }
      put(parse(t));
      PRE['Failed breakout, then breakdown'] = await P;
      hits = await M;
    } catch (e) {
      $('wait').textContent = 'The price data could not load. Reload the page to try again.';
      return;
    }
    nifty = base;
    list();
    const v = hits.map((h) => h.f30).filter((x) => x != null);
    $('sum').textContent =
      `${hits.length} matches in ${new Set(base.map((b) => Math.floor((b.openTime + IST * 1e3) / 864e5))).size} Nifty 50 sessions, 19 June to 18 December 2026. Price was lower 30 minutes after the break in ${v.filter((x) => x < 0).length} of the ${v.length} that had 30 minutes left.`;
    const was = LIVE && load('pine-view');
    loadDraws();
    $('wait').textContent = 'Loading candles';
    if (!LIVE) await go(NIFTY, '1');
    else if (!(await go(was ? was.sym : NIFTY, was ? was.t : '1'))) {
      const why = $('state').textContent;
      bars = base;
      price();
      header();
      home();
      state(why, true);
    }
    $('wait').hidden = true;
    const last = [...$('list').children].find((b) => b.h === hits.at(-1));
    if (last && !LIVE) {
      panelOpen('M');
      open(last.h, last);
    }
    const old = load('pine-scripts'),
      d = load('pine-draft');
    if (old && old.length) for (const s of old) await addScript(s.code, s.inputs || {}, s.off);
    else await addScript(PRE['EMA 9 / 21 with VWAP']);
    $('code').value = d || (sel || scripts[0] || {}).code || PRE['EMA 9 / 21 with VWAP'];
  })();
}
