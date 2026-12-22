# Meridian Trend Two

Long/flat crypto trend-following bot for the predicted.gg 24-hour race
(predicted-crypto-race-02), scored by MPPM(gamma=10) over two UTC splits.

- Signal: Kraken 15-minute EMA8/EMA32 with a 1-hour EMA12/EMA48 direction
  filter and hysteresis exits; flat (cash) when no trend.
- Sizing: total exposure capped at 20% of equity by default (BTC 60 / ETH 40),
  per-position stop at -1.2% from average entry, 45-minute order cooldown.
- Every race order is tagged `mf1.<commit8>.<n>` with a persisted counter and
  idempotent client order IDs. No leverage, no shorting, crypto only.
- `main.py` is the sandbox entrypoint copying `PREDICTED.json` to `/output/`.
- Live bot: `node bot.mjs` with `CT_API_KEY` and `RACE_COMMIT8` in the
  environment (never committed).
