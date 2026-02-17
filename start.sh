#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
RUN_DIR="$ROOT_DIR/.run"
LOG_DIR="$ROOT_DIR/logs"

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
AUTO_INSTALL=0
FORCE_KILL=0

for arg in "$@"; do
  case "$arg" in
    --install) AUTO_INSTALL=1 ;;
    --force-kill) FORCE_KILL=1 ;;
    -h|--help)
      cat <<EOF
用法: ./start.sh [--install] [--force-kill]

参数:
  --install      检测到缺失依赖时自动安装
  --force-kill   端口被占用时自动结束占用进程

环境变量:
  BACKEND_PORT   后端端口 (默认 8000)
  FRONTEND_PORT  前端端口 (默认 5173)
EOF
      exit 0
      ;;
    *)
      echo "未知参数: $arg"
      echo "可用参数: --install --force-kill"
      exit 1
      ;;
  esac
done

say() { echo "[INFO] $*"; }
warn() { echo "[WARN] $*"; }
fail() { echo "[ERROR] $*" >&2; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "缺少命令: $1"
}

port_pid() {
  lsof -tiTCP:"$1" -sTCP:LISTEN 2>/dev/null || true
}

mkdir -p "$RUN_DIR" "$LOG_DIR" "$ROOT_DIR/storage/datasets" "$ROOT_DIR/storage/experiments"

say "开始环境检测..."
require_cmd python3
require_cmd node
require_cmd npm
require_cmd curl
require_cmd lsof

PY_VERSION="$(python3 - <<'PY'
import sys
print(".".join(map(str, sys.version_info[:3])))
PY
)"
say "Python 版本: $PY_VERSION"

NODE_VERSION="$(node -v)"
NPM_VERSION="$(npm -v)"
say "Node 版本: $NODE_VERSION, npm 版本: $NPM_VERSION"

if [[ ! -d "$BACKEND_DIR/.venv" ]]; then
  fail "未找到 backend/.venv。请先执行: cd backend && python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt"
fi

if [[ ! -f "$FRONTEND_DIR/package.json" ]]; then
  fail "未找到 frontend/package.json"
fi

say "检测后端 Python 依赖..."
BACKEND_MISSING="$(
cd "$BACKEND_DIR" && source .venv/bin/activate && python - <<'PY'
mods = ["fastapi","uvicorn","networkx","numpy","pandas","sklearn","xgboost","torch","torch_geometric","lightgbm"]
missing = []
for m in mods:
    try:
        __import__(m)
    except Exception:
        missing.append(m)
print(",".join(missing))
PY
)"
if [[ -n "$BACKEND_MISSING" ]]; then
  warn "后端缺少依赖: $BACKEND_MISSING"
  if [[ "$AUTO_INSTALL" -eq 1 ]]; then
    say "自动安装后端依赖..."
    (cd "$BACKEND_DIR" && source .venv/bin/activate && pip install -r requirements.txt)
  else
    fail "请先安装后端依赖，或使用 ./start.sh --install"
  fi
fi

if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  warn "前端 node_modules 不存在"
  if [[ "$AUTO_INSTALL" -eq 1 ]]; then
    say "自动安装前端依赖..."
    (cd "$FRONTEND_DIR" && npm install)
  else
    fail "请先安装前端依赖: cd frontend && npm install，或使用 ./start.sh --install"
  fi
fi

BACKEND_PID="$(port_pid "$BACKEND_PORT")"
if [[ -n "$BACKEND_PID" ]]; then
  if [[ "$FORCE_KILL" -eq 1 ]]; then
    warn "端口 $BACKEND_PORT 已占用，自动结束进程: $BACKEND_PID"
    kill $BACKEND_PID || true
    sleep 1
  else
    fail "端口 $BACKEND_PORT 已占用 (PID: $BACKEND_PID)。可用 --force-kill 自动处理。"
  fi
fi

FRONTEND_PID="$(port_pid "$FRONTEND_PORT")"
if [[ -n "$FRONTEND_PID" ]]; then
  if [[ "$FORCE_KILL" -eq 1 ]]; then
    warn "端口 $FRONTEND_PORT 已占用，自动结束进程: $FRONTEND_PID"
    kill $FRONTEND_PID || true
    sleep 1
  else
    fail "端口 $FRONTEND_PORT 已占用 (PID: $FRONTEND_PID)。可用 --force-kill 自动处理。"
  fi
fi

say "启动后端服务..."
nohup bash -lc "cd '$BACKEND_DIR' && source .venv/bin/activate && uvicorn app.main:app --host 0.0.0.0 --port $BACKEND_PORT" >"$LOG_DIR/backend.log" 2>&1 &
echo $! > "$RUN_DIR/backend.pid"

say "启动前端服务..."
nohup bash -lc "cd '$FRONTEND_DIR' && npm run dev -- --host 0.0.0.0 --port $FRONTEND_PORT --force" >"$LOG_DIR/frontend.log" 2>&1 &
echo $! > "$RUN_DIR/frontend.pid"

say "等待服务就绪..."
BACKEND_OK=0
for _ in $(seq 1 20); do
  if curl -s "http://127.0.0.1:$BACKEND_PORT/api/v1/health" >/dev/null; then
    BACKEND_OK=1
    break
  fi
  sleep 1
done

FRONTEND_OK=0
for _ in $(seq 1 20); do
  if curl -s "http://127.0.0.1:$FRONTEND_PORT" >/dev/null; then
    FRONTEND_OK=1
    break
  fi
  sleep 1
done

echo
if [[ "$BACKEND_OK" -eq 1 ]]; then
  say "后端启动成功: http://127.0.0.1:$BACKEND_PORT/api/v1/health"
else
  warn "后端健康检查未通过，请查看日志: $LOG_DIR/backend.log"
fi

if [[ "$FRONTEND_OK" -eq 1 ]]; then
  say "前端启动成功: http://127.0.0.1:$FRONTEND_PORT"
else
  warn "前端启动检查未通过，请查看日志: $LOG_DIR/frontend.log"
fi

echo
say "日志文件:"
echo "  后端: $LOG_DIR/backend.log"
echo "  前端: $LOG_DIR/frontend.log"
say "停止命令:"
echo "  kill \$(cat '$RUN_DIR/backend.pid' '$RUN_DIR/frontend.pid' 2>/dev/null)"

shutdown_services() {
  say "收到退出信号，正在停止服务..."
  if [[ -f "$RUN_DIR/backend.pid" ]]; then
    kill "$(cat "$RUN_DIR/backend.pid")" 2>/dev/null || true
  fi
  if [[ -f "$RUN_DIR/frontend.pid" ]]; then
    kill "$(cat "$RUN_DIR/frontend.pid")" 2>/dev/null || true
  fi
  say "服务已停止"
  exit 0
}

trap shutdown_services INT TERM

say "服务保持运行中，按 Ctrl+C 可停止服务。"
while true; do
  sleep 5

  backend_pid_file=""
  frontend_pid_file=""
  [[ -f "$RUN_DIR/backend.pid" ]] && backend_pid_file="$(cat "$RUN_DIR/backend.pid")"
  [[ -f "$RUN_DIR/frontend.pid" ]] && frontend_pid_file="$(cat "$RUN_DIR/frontend.pid")"

  if [[ -z "$backend_pid_file" || -z "$frontend_pid_file" ]]; then
    warn "PID 文件缺失，退出守护。"
    exit 1
  fi

  if ! kill -0 "$backend_pid_file" 2>/dev/null; then
    warn "后端进程已退出，请查看日志: $LOG_DIR/backend.log"
    exit 1
  fi

  if ! kill -0 "$frontend_pid_file" 2>/dev/null; then
    warn "前端进程已退出，请查看日志: $LOG_DIR/frontend.log"
    exit 1
  fi
done
