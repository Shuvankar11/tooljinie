#!/bin/sh
set -u

export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=96}"
export GOMEMLIMIT="${GOMEMLIMIT:-40MiB}"

# 1. Start bgutil PO Token HTTP provider immediately (heap-capped for 512MB Render free tier)
if [ -f /opt/bgutil/build/main.js ]; then
  node --max-old-space-size=96 /opt/bgutil/build/main.js --port 4416 >/tmp/bgutil.log 2>&1 &
fi

# 2. Register & start Cloudflare WARP userspace wireproxy in background (never blocks uvicorn port bind)
start_warp_proxy() {
  if ! command -v wgcf >/dev/null 2>&1 || ! command -v wireproxy >/dev/null 2>&1; then
    echo "wgcf or wireproxy binary not found" >/tmp/wireproxy.log
    return 0
  fi

  cd /tmp || return 0
  if [ ! -f /tmp/wgcf-account.toml ]; then
    wgcf register --accept-tos >/tmp/wgcf-reg.log 2>&1 || true
  fi
  if [ -f /tmp/wgcf-account.toml ] && [ ! -f /tmp/wgcf-profile.conf ]; then
    wgcf generate >/tmp/wgcf-gen.log 2>&1 || true
  fi

  if [ -f /tmp/wgcf-profile.conf ]; then
    if ! grep -q "PersistentKeepalive" /tmp/wgcf-profile.conf; then
      printf "\nPersistentKeepalive = 25\n" >> /tmp/wgcf-profile.conf
    fi
    cat > /tmp/wireproxy.conf <<'EOF'
WGConfig = /tmp/wgcf-profile.conf

[http]
BindAddress = 127.0.0.1:40001

[Socks5]
BindAddress = 127.0.0.1:40000
EOF
    wireproxy -c /tmp/wireproxy.conf >/tmp/wireproxy.log 2>&1 &
  else
    echo "wgcf profile generation failed" >>/tmp/wireproxy.log
  fi
}

start_warp_proxy &

# 3. Start FastAPI server cleanly on Render PORT
cd /app || exit 1
exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
