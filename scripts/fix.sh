#!/bin/bash
# Auto-fix code quality issues

set -e

cd "$(dirname "$0")/.."

echo "════════════════════════════════════════════"
echo "🔧 Auto-Fixing Code Quality Issues"
echo "════════════════════════════════════════════"

echo ""
echo "🧹 Applying ruff lint fixes (including import sorting)..."
uv run ruff check . --fix

echo ""
echo "🎨 Formatting with ruff..."
uv run ruff format .

echo ""
echo "════════════════════════════════════════════"
echo "✅ Auto-fixes applied!"
echo "════════════════════════════════════════════"
echo ""
echo "Next: run './scripts/lint.sh' to check for anything ruff couldn't fix"
