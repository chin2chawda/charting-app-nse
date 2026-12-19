# Nifty Pine charts

A simple charting app for NSE stocks that runs on your own computer, with delayed data, drawing tools and a Pine Script editor.

## Features

- Candles for about 2,660 NSE stocks, 370 ETFs and the main indices, from 1 minute to 1 week
- New candles every 15 seconds in market hours, plus a Refresh button
- Drawing tools: trend line, level, box, Fibonacci, measure and text
- Pine Script v5 and v6 indicators and strategies, run by PineTS
- A list of "failed breakout, then breakdown" patterns found in six months of Nifty 50 one-minute candles

## Run it on Windows

1. Install [Python 3](https://www.python.org/downloads/) and tick "Add python.exe to PATH".
2. Download this repository (Code, then Download ZIP) and extract it.
3. Double-click `run.bat`. The first run installs two Python packages.

Keep the window open while you use the charts.

## Run it on Mac or Linux

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python server.py
```

The charts open at http://localhost:8765. The server accepts connections from your own computer only.

## Data

| Candle size | How far back |
| --- | --- |
| 1 and 3 minutes | 30 days |
| 5, 15 and 30 minutes | 60 days |
| 1 hour | About 2 years |
| Daily and weekly | All that Yahoo Finance has |

Candles come from Yahoo Finance through `yfinance`, an unofficial route that can be delayed, limited or stop working. They are for personal use, so check Yahoo's terms. The app saves one-minute candles in `data/`, so that history grows as you use it. `nsetools` updates the stock list from NSE.

## Limits

- Some TradingView scripts may fail or draw differently. Polylines and line fills are not drawn.
- Scripts can read only the symbol on the chart.
- The app has been tested with simulated prices, not yet through a full live market session.
- This is not investment advice. Do not rely on it to place trades.

## Files

| File | What it does |
| --- | --- |
| `run.bat` | Sets up Python and starts the app on Windows |
| `server.py` | Serves the app and fetches candles |
| `app/app.js` | Chart, search, drawing tools and live updates |
| `app/engine.js` | Runs Pine scripts |
| `app/failed-breakout.pine.txt` | The pattern finder, as a Pine script |

## Licence and credits

This project is under the [AGPL-3.0](LICENSE), because it includes PineTS. Other licences are in `licenses/`.

- [PineTS](https://github.com/LuxAlgo/PineTS) 0.13.1 by LuxAlgo, AGPL-3.0
- [Lightweight Charts™](https://github.com/tradingview/lightweight-charts) 5.3.0, Copyright (c) TradingView, Inc. https://www.tradingview.com/, Apache-2.0
- Nifty 50 one-minute history from [technovusin/nifty50-historical-data](https://github.com/technovusin/nifty50-historical-data), MIT
- Stock names from NSE's public lists, through [hstsethi/in-isin-db](https://github.com/hstsethi/in-isin-db)

Not affiliated with TradingView, NSE or Yahoo. Pine Script® and TradingView® are trademarks of TradingView, Inc.
