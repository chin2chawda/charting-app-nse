"""Nifty Pine charts: local server with delayed NSE candles.

Candles come from Yahoo Finance (through yfinance). The stock list comes from
NSE (through nsetools), with the bundled list in app/symbols.csv as a fallback.
It listens on this computer only. For personal use.
"""
import csv, json, re, sys, threading, time, webbrowser
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
APP, DATA = HERE / "app", HERE / "data"
PORT = 8765
IST = timezone(timedelta(hours=5, minutes=30))
OFF = 19800  # IST offset in seconds
# timeframe -> (Yahoo interval, minutes per candle, days Yahoo keeps; None = all)
TF = {"1": ("1m", 1, 29), "3": ("1m", 1, 29), "5": ("5m", 5, 59), "15": ("15m", 15, 59),
      "30": ("30m", 30, 59), "60": ("60m", 60, 725), "D": ("1d", 0, None), "W": ("1wk", 0, None)}
SYMBOL = re.compile(r"^[A-Z0-9^][A-Z0-9&._=^-]{0,30}$")


def bucket(t, interval):
    """Start of the candle that epoch second t belongs to, aligned to 09:15 IST."""
    ist = int(t) + OFF
    day = ist // 86400
    if interval == "1wk":
        day -= (day + 3) % 7
    if interval in ("1d", "1wk"):
        return day * 86400 + 33300 - OFF
    size = TF_MIN[interval] * 60
    return day * 86400 + 33300 + (ist % 86400 - 33300) // size * size - OFF


TF_MIN = {v[0]: v[1] for v in TF.values()}


def combine(rows, interval):
    """Merge rows [t,o,h,l,c,v] that fall in the same candle."""
    out = {}
    for t, o, h, l, c, v in sorted(rows):
        k = bucket(t, interval)
        b = out.get(k)
        if b is None:
            out[k] = [k, o, h, l, c, v]
        else:
            b[2], b[3], b[4], b[5] = max(b[2], h), min(b[3], l), c, b[5] + v
    return out


def yahoo(symbol, interval, **when):
    import yfinance as yf
    df = yf.Ticker(symbol).history(interval=interval, auto_adjust=False, actions=False, raise_errors=True, **when)
    rows = []
    for ts, o, h, l, c, v in zip(df.index, df["Open"], df["High"], df["Low"], df["Close"], df["Volume"]):
        if not all(x == x and x > 0 for x in (o, h, l, c)):
            continue
        t = int(ts.timestamp())
        if interval not in ("1d", "1wk") and (t + OFF) % 86400 // 60 == 930:
            continue  # Yahoo sometimes adds an empty 15:30 row after the close
        rows.append([t] + [round(float(x), 2) for x in (o, h, l, c)] + [int(v) if v == v else 0])
    return combine(rows, interval)


class Store:
    """One-minute candles kept on disk, so history grows past Yahoo's 30 days."""

    def __init__(self):
        self.locks, self.guard, self.memo = {}, threading.Lock(), {}

    def lock(self, key):
        with self.guard:
            return self.locks.setdefault(key, threading.Lock())

    def path(self, symbol):
        return DATA / (re.sub(r"[^A-Z0-9.-]", "_", symbol) + "_1m.csv")

    def read(self, symbol):
        src = self.path(symbol)
        if not src.exists() and symbol == "^NSEI":
            src = APP / "nifty50-1m.csv"
        if not src.exists():
            return {}
        out = {}
        with open(src, newline="") as f:
            r = csv.reader(f)
            next(r, None)
            for x in r:
                try:
                    out[int(x[0])] = [int(x[0])] + [float(q) for q in x[1:5]] + [int(float(x[5]))]
                except (ValueError, IndexError):
                    pass
        return out

    def write(self, symbol, rows):
        DATA.mkdir(exist_ok=True)
        p = self.path(symbol)
        tmp = p.with_suffix(".tmp")
        with open(tmp, "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["Epoch", "Open", "High", "Low", "Close", "Volume"])
            w.writerows(rows[k] for k in sorted(rows))
        tmp.replace(p)

    def bars(self, symbol, tf, recent):
        interval, _, keep = TF[tf]
        key = (symbol, interval, recent)
        with self.lock((symbol, interval)):
            hit = self.memo.get(key)
            if hit and time.time() - hit[0] < (8 if recent else 20):
                return hit[1]
            res = self.load(symbol, interval, keep, recent)
            if len(self.memo) > 60:
                self.memo.clear()
            self.memo[key] = (time.time(), res)
            return res

    def load(self, symbol, interval, keep, recent):
        warning = None
        if recent:
            rows = yahoo(symbol, interval, period="1d" if keep else "1mo")
        elif interval == "1m":
            rows = self.read(symbol)
            now = datetime.now(IST)
            start = now - timedelta(days=keep)
            if rows:
                last = datetime.fromtimestamp(max(rows), IST).replace(hour=0, minute=0, second=0, microsecond=0)
                start = max(start, last)
            got, error = {}, None
            while start < now:
                end = min(start + timedelta(days=7), now + timedelta(minutes=1))
                try:
                    got.update(yahoo(symbol, "1m", start=start, end=end))
                except Exception as e:  # a window with no trading also lands here
                    error = e
                start = end
            if got:
                rows.update(got)
                self.write(symbol, rows)
            elif error and not rows:
                raise error
            elif error and not quiet_day(error):
                warning = "Could not reach the data source. Showing saved candles."
        else:
            # saved one-minute candles extend the 60 days Yahoo keeps
            with self.lock((symbol, "1m")):
                rows = combine(self.read(symbol).values(), interval) if keep == 59 else {}
            when = {"period": "max"} if keep is None else {"start": datetime.now(IST) - timedelta(days=keep), "end": datetime.now(IST) + timedelta(minutes=1)}
            try:
                rows.update(yahoo(symbol, interval, **when))
            except Exception:
                if not rows:
                    raise
                warning = "Could not reach the data source. Showing saved candles."
        if not rows:
            raise LookupError("No candles were found for this symbol.")
        return {"bars": [rows[k] for k in sorted(rows)], "warning": warning}


def quiet_day(e):
    return type(e).__name__ in ("YFPricesMissingError", "YFTzMissingError")


def explain(e):
    n = type(e).__name__
    if "RateLimit" in n:
        return "Yahoo is limiting requests from this computer. Wait a few minutes, then refresh."
    if "Missing" in n or isinstance(e, LookupError):
        return "No candles were found for this symbol and timeframe."
    if isinstance(e, ImportError):
        return "A required package is missing. Close the window and start run.bat again."
    return "Could not reach the data source. Check your internet connection, then refresh."


def symbols():
    """The bundled list, updated once a day from NSE when it can be reached."""
    names = {}
    with open(APP / "symbols.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            names[r["symbol"]] = [r["symbol"], r["name"], r["type"]]
    saved = DATA / "nse_stocks.json"
    if saved.exists():
        try:
            for s, n in json.loads(saved.read_text(encoding="utf-8")):
                names[s] = [s, n, "stock"]
        except ValueError:
            pass
    return list(names.values())


def update_symbols():
    saved = DATA / "nse_stocks.json"
    if saved.exists() and time.time() - saved.stat().st_mtime < 86400:
        return
    try:
        from nsetools import Nse, urls
        text = Nse().session.fetch(urls.STOCKS_CSV_URL).text
        rows = [[r["SYMBOL"].strip(), r["NAME OF COMPANY"].strip()] for r in csv.DictReader(text.splitlines())]
        if len(rows) > 1000:
            DATA.mkdir(exist_ok=True)
            saved.write_text(json.dumps(rows), encoding="utf-8")
            print(f"Stock list updated from NSE: {len(rows)} stocks")
    except Exception:
        print("NSE did not send its stock list, so the built-in list is used.")


STORE = Store()


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".csv": "text/csv"}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(APP), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def reply(self, code, obj):
        body = json.dumps(obj, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host", "").split(":")[0] not in ("localhost", "127.0.0.1"):
            return self.reply(403, {"error": "Local use only."})
        u = urlparse(self.path)
        if not u.path.startswith("/api/"):
            return super().do_GET()
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/api/ping":
                return self.reply(200, {"ok": True})
            if u.path == "/api/symbols":
                return self.reply(200, symbols())
            if u.path == "/api/bars":
                s, tf = q.get("symbol", "").upper(), q.get("tf", "1")
                if not SYMBOL.match(s) or tf not in TF:
                    return self.reply(400, {"error": "That symbol or timeframe is not valid."})
                return self.reply(200, STORE.bars(s, tf, q.get("recent") == "1"))
            self.reply(404, {"error": "Not found"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            print(f"{q.get('symbol', '')} {q.get('tf', '')}: {type(e).__name__}: {str(e)[:200]}", file=sys.stderr)
            try:
                self.reply(502, {"error": explain(e)})
            except OSError:
                pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = sys.platform != "win32"


def main():
    url = f"http://localhost:{PORT}/"
    try:
        srv = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        sys.exit(f"Port {PORT} is already in use. Close the other Nifty Pine charts window, then try again.")
    print("Charts are open at", url)
    print("Keep this window open. Closing it stops the charts.")
    threading.Thread(target=update_symbols, daemon=True).start()
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
