# 01: Switch Python tooling to uv and ruff

**What to build:** The current repo builds, lints and tests with uv instead of poetry, and with ruff instead of flake8 + isort. The root project becomes a uv workspace root that `api` and `ml` can join later. The live Streamlit app keeps working throughout. This ships as its own PR before any rewrite work (spec §14, P0).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Poetry is gone: `pyproject.toml` has no poetry-core build backend and `poetry.lock` is deleted. `uv.lock` is committed, and `uv sync --locked` works on a clean checkout.
- [x] Every directly imported package is declared, including the ones that today only arrive through other packages or aren't declared at all: `streamlit`, `pandas`, `scipy`, `openpyxl`.
- [x] ruff (lint + format) replaces flake8 and isort, with settings equivalent to today's (line length, ignores, import sorting). The flake8 and isort config is removed, and the codebase passes `ruff check` and `ruff format --check`.
- [x] Duplicate pytest config is merged into one place, and the 65% coverage gate is kept.
- [x] The PR checks workflow runs on uv (with dependency caching) and ruff. The lint and fix helper scripts use the same commands.
- [x] Streamlit Cloud still deploys from `main` after the merge. Check its dependency detection: it needs either a `uv.lock` it understands or an exported requirements file.
- [x] The README's setup instructions say uv.

## Comments

**2026-12-10, branch `ticket-01-uv-ruff`:**
- `openpyxl` was not added. Nothing in the tracked code imports it or calls `pd.read_excel`, and the notebook uses polars' Excel I/O (`fastexcel`, `xlsxwriter`, both already declared). `numpy` was added because it is imported directly.
- `ipykernel` lives in an opt-in `notebooks` dependency group, so a plain `uv sync` doesn't strip Jupyter support from a local venv for good.
- The dependency check now runs `pip-audit` (via `uvx`) instead of `safety check`, which needs an account in current versions. It is non-blocking, as before.
- Streamlit Community Cloud picks `uv.lock` first among dependency files, according to its docs. This can only be confirmed by the first deploy after merging, so that box stays open until then.
- Verified locally: `ruff check` and `ruff format --check` are clean, 37 tests pass at 81.9% coverage, `verify_imports.py` passes, and the Streamlit app runs one full script pass with no exceptions (AppTest) and serves its health endpoint.

**2026-12-10, after merging PR #71:** Streamlit Community Cloud redeployed from `uv.lock` and the app works, confirmed by the Owner. All acceptance criteria are met.
