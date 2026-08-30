#!/usr/bin/env bash
# THROWAWAY — serves the spike on the LAN so it can be opened ON A PHONE, which
# is the device the ticket's question is actually about.
#
#   ! bash .scratch/andor-simulator/prototype/perf-budget/serve.sh
#
# Then open the printed http://<ip>:8017/ on the phone, tap "Run the suite",
# wait, tap "Select all", and paste the block back into the session.
# Ctrl-C to stop.
set -u
cd "$(dirname "$0")" || exit 1
PORT=${1:-8017}

echo "Serving $PWD on port $PORT"
echo
echo "Open one of these on the phone (same wifi):"
ip -4 -o addr show scope global 2>/dev/null \
  | awk '{split($4,a,"/"); print "    http://" a[1] ":'"$PORT"'/"}' \
  || hostname -I | tr ' ' '\n' | grep . | sed "s|^|    http://|; s|$|:$PORT/|"
echo
echo "Ctrl-C to stop."
echo
exec python3 -m http.server "$PORT" --bind 0.0.0.0
