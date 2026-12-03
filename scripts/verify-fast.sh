#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

CHECK_FORMAT=false
if [[ "${1:-}" == "--format" ]]; then
  CHECK_FORMAT=true
fi

echo "==> 1/4 文档一致性检查"
node scripts/check-docs.js

echo "==> 2/4 架构边界与加载顺序检查"
node scripts/check-architecture.js

echo "==> 3/4 运行全部独立 Node 单元测试"
for f in tests/*-tests.js; do
  case "$f" in
    tests/parser-tests.js|tests/service-worker-cache-tests.js) continue ;;
  esac
  echo "  - $f"
  node "$f"
done

echo "==> 4/4 检查 Git 空白与冲突标记"
if [[ "$(git rev-parse --show-toplevel 2>/dev/null)" == "$(pwd -P)" ]]; then
  git diff --check
  git diff --cached --check
else
  echo "当前目录没有独立 Git 元数据，Git 差异检查需在独立检出后执行。"
fi

if [[ "$CHECK_FORMAT" == "true" ]]; then
  echo "==> [附加] Prettier 格式检查"
  npx --yes prettier@3.9.10 --check \
    "src/**/*.{js,css,html}" "tests/**/*.{js,mjs,css,html}" "icons/**/*.svg" \
    manifest.json .prettierrc.json
fi

echo "verify-fast: ALL PASSED"
