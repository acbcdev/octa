#!/usr/bin/env bash
# Ticket 01: probe Alpaca's free plan. Run: bash .scratch/inversiones/probe-alpaca.sh SYM1 SYM2 SYM3
# Keys come from APCA_API_KEY_ID/APCA_API_SECRET_KEY or are asked for; never stored.
set -euo pipefail

[ $# -ge 1 ] || { echo "Uso: $0 SYM1 SYM2 SYM3" >&2; exit 1; }
key=${APCA_API_KEY_ID:-} secret=${APCA_API_SECRET_KEY:-}
[ -n "$key" ] || { read -rsp "API Key ID: " key; echo; }
[ -n "$secret" ] || { read -rsp "API Secret: " secret; echo; }

get() {
  local body
  # Headers go through a file descriptor so the secret does not show up in `ps`.
  body=$(curl -sS --fail-with-body \
    -H @<(printf 'APCA-API-KEY-ID: %s\nAPCA-API-SECRET-KEY: %s\n' "$key" "$secret") \
    "https://data.alpaca.markets$1") || { echo "Error en $1: $body" >&2; return 1; }
  printf '%s' "$body"
}

echo "== Último precio (IEX). Compara con XTB AHORA: $(date '+%F %T %Z')"
for symbol in "$@"; do
  get "/v2/stocks/$symbol/trades/latest?feed=iex" | jq -r --arg s "$symbol" '"\($s)\t\(.trade.p)\t\(.trade.t)"'
done

echo "== AAPL, cierres mensuales desde 2016 (sin ajustar vs ajustado por split)"
for adjustment in raw split; do
  get "/v2/stocks/bars?symbols=AAPL&timeframe=1Month&start=2016-01-01&limit=10000&adjustment=$adjustment" |
    jq -r --arg a "$adjustment" '.bars.AAPL |
      "\($a): \(length) meses, desde \(first.t[0:7]) hasta \(last.t[0:7])",
      (.[] | select(.t[0:7] == "2020-07" or .t[0:7] == "2020-09") | "  \(.t[0:7]) cierre \(.c)")'
done

echo "== Splits de AAPL en 2020"
get "/v1/corporate-actions?symbols=AAPL&types=forward_split&start=2020-01-01&end=2020-12-31" | jq .corporate_actions
