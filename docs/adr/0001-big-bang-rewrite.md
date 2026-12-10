# Big-bang rewrite, not a gradual migration

We are replacing the Streamlit app, the parquet file and the "Add movie" pull-request flow in one cutover, rather than moving the data to a database first and keeping Streamlit alive during the build. The new site shares almost nothing with Streamlit (different language for the UI, a database instead of a committed file, a login instead of a shared password), so keeping both working would mean building throw-away glue for a site with one user.

## Consequences

- The old app keeps running unchanged until cutover, so a half-built new site never affects it.
- Cutover is one checklist: final data load from `movies_df.parquet`, shut down the Streamlit Cloud app, delete Streamlit, `github_sync.py`, poetry and `scheduled_retrain.sh`. The last parquet and recommendation JSON files are kept under a `legacy/` git tag.
