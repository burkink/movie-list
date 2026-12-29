"""The embedding models the index can be built with, each pinned to one exact file (spec §5.2).

    uv run --all-packages --all-extras python -m plot_search.build.models --index <folder> --out <folder>

Downloads the model an index was built with. Deploy API runs this to put it in the image next to the index.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import httpx

from plot_search.build.fetch import new_client
from plot_search.embedding import MODEL_FILE, TOKENIZER_FILE
from plot_search.index import META_FILE

TOKENIZER_SHA256 = "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66"


@dataclass(frozen=True)
class EmbeddingModel:
    name: str
    repo: str
    commit: str
    sha256: str
    # Quantized with unsigned weights. Signed ones can overflow on x86 processors without VNNI, so an index built on
    # one machine and searched on another might not match.
    file: str = "onnx/model_uint8.onnx"


SMALL = EmbeddingModel(
    name="bge-small-en-v1.5",
    repo="Xenova/bge-small-en-v1.5",
    commit="ea104dacec62c0de699686887e3f920caeb4f3e3",
    sha256="6ec7329d42bc829e909a02d02b044da5271a70af8245417dc31f7ad07a56799c",
)
BASE = EmbeddingModel(
    name="bge-base-en-v1.5",
    repo="Xenova/bge-base-en-v1.5",
    commit="4d6cd88e18e51a5e020c2c305726d76ada9c03cf",
    sha256="def0f5c7871a1eec11ae636ba68818ab0af589770ca569ecfffce7c6e97c773d",
)
MODELS = {model.name: model for model in (SMALL, BASE)}


def of_index(meta: dict) -> EmbeddingModel:
    """The model an index was built with. Searching it with any other file would quietly give bad results."""
    settings = meta["settings"]
    model = MODELS.get(settings["model"])
    if model is None or model.sha256 != settings["model_sha256"]:
        raise ValueError(f"Index {meta['version']} was built with a {settings['model']} that isn't pinned here")
    return model


def download(client: httpx.Client, model: EmbeddingModel, directory: Path) -> Path:
    """The model's folder in `directory`, fetched the first time. Fails if a file isn't the pinned one."""
    folder = directory / model.name
    folder.mkdir(parents=True, exist_ok=True)
    for source, name, sha256 in (
        (model.file, MODEL_FILE, model.sha256),
        ("tokenizer.json", TOKENIZER_FILE, TOKENIZER_SHA256),
    ):
        target = folder / name
        if target.exists() and _sha256(target) == sha256:
            continue
        partial = folder / f"{name}.part"
        url = f"https://huggingface.co/{model.repo}/resolve/{model.commit}/{source}"
        with client.stream("GET", url, follow_redirects=True) as response, partial.open("wb") as f:
            response.raise_for_status()
            for chunk in response.iter_bytes():
                f.write(chunk)
        if (found := _sha256(partial)) != sha256:
            raise ValueError(f"{model.repo} {source} has SHA-256 {found}, expected {sha256}")
        partial.replace(target)
    return folder


def _sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description="Download the embedding model an index was built with.")
    parser.add_argument("--index", type=Path, required=True, help="folder with the index")
    parser.add_argument("--out", type=Path, required=True, help="the model goes into a folder with its name in here")
    args = parser.parse_args()
    model = of_index(json.loads((args.index / META_FILE).read_text(encoding="utf-8")))
    with new_client() as client:
        print(download(client, model, args.out))


if __name__ == "__main__":
    main()
