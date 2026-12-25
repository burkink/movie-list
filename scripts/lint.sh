#!/bin/bash
# Check code quality (like CI does)

set -e

echo "════════════════════════════════════════════"
echo "🔍 Running Code Quality Checks"
echo "════════════════════════════════════════════"

cd "$(dirname "$0")/.."

echo ""
echo "1️⃣  Linting with ruff..."
uv run ruff check .

echo ""
echo "2️⃣  Checking formatting with ruff..."
uv run ruff format --check .

echo ""
echo "3️⃣  Running tests..."
uv run --all-packages --all-extras pytest --cov --cov-report=term-missing

echo ""
echo "════════════════════════════════════════════"
echo "✅ All checks passed!"
echo "════════════════════════════════════════════"
