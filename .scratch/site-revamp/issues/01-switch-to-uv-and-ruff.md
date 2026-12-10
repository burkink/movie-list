# 01: Switch Python tooling to uv and ruff

**What to build:** The current repo builds, lints and tests with uv instead of poetry, and with ruff instead of flake8 + isort. The root project becomes a uv workspace root that `api` and `ml` can join later. The live Streamlit app keeps working throughout. This ships as its own PR before any rewrite work (spec §14, P0).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Poetry is gone: `pyproject.toml` has no poetry-core build backend and `poetry.lock` is deleted. `uv.lock` is committed, and `uv sync --locked` works on a clean checkout.
- [ ] Every directly imported package is declared, including the ones that today only arrive through other packages or aren't declared at all: `streamlit`, `pandas`, `scipy`, `openpyxl`.
- [ ] ruff (lint + format) replaces flake8 and isort, with settings equivalent to today's (line length, ignores, import sorting). The flake8 and isort config is removed, and the codebase passes `ruff check` and `ruff format --check`.
- [ ] Duplicate pytest config is merged into one place, and the 65% coverage gate is kept.
- [ ] The PR checks workflow runs on uv (with dependency caching) and ruff. The lint and fix helper scripts use the same commands.
- [ ] Streamlit Cloud still deploys from `main` after the merge. Check its dependency detection: it needs either a `uv.lock` it understands or an exported requirements file.
- [ ] The README's setup instructions say uv.
