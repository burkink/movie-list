"""Plot search: finding Films by describing their plot (.scratch/plot-search/spec.md)."""

import os

# ONNX Runtime's official builds send usage data to Microsoft unless this is set before the library is loaded. Python
# runs this file before any module of the package, so the API, the index build and the tests are all covered.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"
