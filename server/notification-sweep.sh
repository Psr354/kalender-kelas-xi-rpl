#!/bin/sh
# Memanggil sweep notifikasi rundown tiap menit, di luar worker Gunicorn.
: "${NOTIFICATION_SWEEP_SECRET:?NOTIFICATION_SWEEP_SECRET wajib diisi}"
URL="${SWEEP_URL:-http://kalender_psr354:5050/api/internal/notification-sweep}"
while true; do
  curl -fsS -m 30 -X POST -H "X-Sweep-Secret: ${NOTIFICATION_SWEEP_SECRET}" "$URL" || echo "sweep gagal"
  echo
  sleep 60
done
