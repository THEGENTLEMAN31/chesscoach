#!/usr/bin/env bash
# Sonde d'uptime de Cavalel (site + API).
#
# - vérifie la page publique et /api/health toutes les 5 min (cron) ;
# - écrit un journal et un état dans data/uptime/ ;
# - alerte uniquement sur changement d'état (down / recovered) :
#     * ALERT_WEBHOOK (Discord/Slack-compatible, payload {"content": ...}) si défini,
#     * sinon le bot Discord de ~/.hermes/.env (DISCORD_BOT_TOKEN + DISCORD_HOME_CHANNEL),
#     * sinon simple journal.
#
# Usage : scripts/uptime-check.sh [--test]   (--test envoie un message de test)
set -uo pipefail

BASE="${CAVALEL_BASE_URL:-https://cavalel.josebonga.com}"
STATE_DIR="${CAVALEL_UPTIME_DIR:-$HOME/chesscoach/data/uptime}"
LOG="$STATE_DIR/uptime.log"
STATUS_FILE="$STATE_DIR/status"
ENV_FILE="${CAVALEL_ALERT_ENV:-$HOME/.hermes/.env}"

mkdir -p "$STATE_DIR"
now() { date -u '+%Y-%m-%dT%H:%M:%SZ'; }

notify() {
  local msg="$1"
  if [[ -n "${ALERT_WEBHOOK:-}" ]]; then
    python3 - "$msg" <<'PY'
import json, os, sys, urllib.request
msg = sys.argv[1]
req = urllib.request.Request(
    os.environ["ALERT_WEBHOOK"],
    data=json.dumps({"content": msg}).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)
urllib.request.urlopen(req, timeout=10).read()
PY
    return
  fi
  if [[ -f "$ENV_FILE" ]]; then
    # shellcheck disable=SC1090
    set -a; . "$ENV_FILE"; set +a
  fi
  if [[ -n "${DISCORD_BOT_TOKEN:-}" && -n "${DISCORD_HOME_CHANNEL:-}" ]]; then
    python3 - "$msg" <<'PY'
import json, os, sys, urllib.request
msg = sys.argv[1]
url = f"https://discord.com/api/v10/channels/{os.environ['DISCORD_HOME_CHANNEL']}/messages"
req = urllib.request.Request(
    url,
    data=json.dumps({"content": msg}).encode(),
    headers={
        "Content-Type": "application/json",
        "Authorization": f"Bot {os.environ['DISCORD_BOT_TOKEN']}",
        "User-Agent": "CavalelUptime/1.0",
    },
    method="POST",
)
urllib.request.urlopen(req, timeout=10).read()
PY
  fi
}

if [[ "${1:-}" == "--test" ]]; then
  notify "Cavalel monitoring : test d'alerte. Si tu lis ceci, le canal fonctionne."
  echo "message de test envoyé (ou journalisé si aucun canal configuré)"
  exit 0
fi

fail=0
details=()
for url in "$BASE/" "$BASE/api/health"; do
  code=$(curl -fsS -o /dev/null -w '%{http_code}' --max-time 15 "$url" 2>/dev/null) || code=000
  details+=("$url=$code")
  [[ "$code" == "200" ]] || fail=1
done

if [[ "$fail" -eq 1 ]]; then status=down; else status=ok; fi
prev=$(cat "$STATUS_FILE" 2>/dev/null || echo "")
first_run=0
[[ -z "$prev" ]] && { first_run=1; prev=ok; }

echo "$(now) $status ${details[*]}" >> "$LOG"
# Le journal reste borné (5000 lignes ~ 17 jours à 5 min).
if [[ $(wc -l < "$LOG") -gt 5000 ]]; then
  tail -n 5000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

if [[ "$first_run" -eq 1 || "$status" != "$prev" ]]; then
  echo "$status" > "$STATUS_FILE"
fi
if [[ "$first_run" -eq 0 && "$status" != "$prev" ]]; then
  if [[ "$status" == "down" ]]; then
    notify "🔴 Cavalel est DOWN (${details[*]}) — $(now)"
  else
    notify "🟢 Cavalel est de nouveau UP — $(now)"
  fi
fi
exit "$fail"
