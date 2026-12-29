import hashlib
from dataclasses import replace

import httpx
import pytest
from plot_search.build import models


@pytest.fixture
def web(monkeypatch):
    files = {"onnx/model_uint8.onnx": b"model", "tokenizer.json": b"tokenizer"}
    monkeypatch.setattr(models, "TOKENIZER_SHA256", hashlib.sha256(b"tokenizer").hexdigest())
    asked = []

    def answer(request):
        asked.append(request.url.path)
        return httpx.Response(200, content=files[request.url.path.split(f"/{models.SMALL.commit}/")[1]])

    return httpx.Client(transport=httpx.MockTransport(answer)), asked


def test_downloads_the_pinned_files_once(web, tmp_path):
    client, asked = web
    model = replace(models.SMALL, sha256=hashlib.sha256(b"model").hexdigest())
    folder = models.download(client, model, tmp_path)
    assert (folder / "model.onnx").read_bytes() == b"model"
    assert (folder / "tokenizer.json").read_bytes() == b"tokenizer"
    models.download(client, model, tmp_path)
    assert len(asked) == 2


def test_refuses_another_file(web, tmp_path):
    client, _ = web
    with pytest.raises(ValueError, match="expected"):
        models.download(client, models.SMALL, tmp_path)
    assert not (tmp_path / models.SMALL.name / "model.onnx").exists()


def test_finds_the_model_an_index_was_built_with():
    settings = {"model": models.SMALL.name, "model_sha256": models.SMALL.sha256}
    assert models.of_index({"version": "v", "settings": settings}) is models.SMALL


@pytest.mark.parametrize("change", [{"model": "another"}, {"model_sha256": "0" * 64}])
def test_refuses_an_index_built_with_another_model(change):
    settings = {"model": models.SMALL.name, "model_sha256": models.SMALL.sha256} | change
    with pytest.raises(ValueError, match="isn't pinned"):
        models.of_index({"version": "v", "settings": settings})
