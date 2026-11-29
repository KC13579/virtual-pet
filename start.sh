#!/usr/bin/env bash
# 呆呆桌宠 · macOS 一键启动脚本
#   ./start.sh            第一次运行会自动安装依赖并编译（几分钟），之后秒开
#   ./start.sh --rebuild  强制重新编译（更新代码后使用）
#   ./start.sh --stop     让呆呆退出
set -e
cd "$(dirname "$0")"

APP="src-tauri/target/release/bundle/macos/DaidaiPet.app"
pink()  { printf "\033[38;5;211m%s\033[0m\n" "$*"; }
oops()  { printf "\033[31m%s\033[0m\n" "$*"; }

if [ "$1" = "--stop" ]; then
  pkill -x daidai-pet && pink "呆呆已经去睡觉啦 👋" || echo "呆呆没有在运行"
  exit 0
fi

# Rust 装好后，新开的终端才会自动带上它；这里手动加载一下
[ -f "$HOME/.cargo/env" ] && source "$HOME/.cargo/env"

need_build=false
if [ ! -d "$APP" ] || [ "$1" = "--rebuild" ]; then
  need_build=true
elif [ -n "$(find src src-tauri/src src-tauri/tauri.conf.json index.html scripts skins/private/pangpang -newer "$APP" -type f 2>/dev/null | head -1)" ]; then
  pink "发现代码有更新，重新编译一下…"
  need_build=true
fi

if $need_build; then
  missing=false
  if ! xcode-select -p >/dev/null 2>&1; then
    oops "✗ 缺少 Xcode 命令行工具。请运行：xcode-select --install"; missing=true
  fi
  if ! command -v node >/dev/null 2>&1; then
    oops "✗ 缺少 Node.js。请到 https://nodejs.org 下载安装 LTS 版本"; missing=true
  fi
  if ! command -v cargo >/dev/null 2>&1; then
    oops "✗ 缺少 Rust。请运行：curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"; missing=true
  fi
  if $missing; then
    echo "装好上面缺少的工具后，重新打开终端，再运行一次 ./start.sh 就可以啦"
    exit 1
  fi

  if [ ! -d node_modules ]; then
    pink "📦 第一次运行，正在安装依赖…"
    npm install --no-fund --no-audit
  fi
  pink "🔨 正在编译呆呆（第一次大约需要 3~5 分钟，之后就很快了）…"
  if [ -f skins/private/pangpang-art-review/ART_INVENTORY.json ] || [ -f skins/private/pangpang/skin.json ]; then
    node scripts/prepare-pangpang.mjs --bundle
  else
    npx tauri build --bundles app
  fi
fi

pkill -x daidai-pet >/dev/null 2>&1 || true
open "$APP"
pink "🐱 呆呆已经出现在桌面右下角啦！把鼠标放到它身上试试～"
pink "   菜单栏里的小猫图标可以随时找回它或退出"
