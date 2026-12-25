"""Turn text into vectors with a small BGE model on the CPU. The build and the search must use the same model file."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

import numpy as np
import onnxruntime
from tokenizers import Padding, Tokenizer, Truncation

MODEL_FILE = "model.onnx"
TOKENIZER_FILE = "tokenizer.json"
# The model's own limit, in tokens, including the two markers it adds around the text.
MAX_TOKENS = 512
# BGE was trained with this in front of searches, and nothing in front of the texts being searched.
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


class Embedder:
    def __init__(self, directory: str | Path, threads: int = 0) -> None:
        """`threads` 0 means one per core."""
        directory = Path(directory)
        tokenizer = Tokenizer.from_file(directory / TOKENIZER_FILE)
        tokenizer.truncation = Truncation(MAX_TOKENS)
        tokenizer.padding = Padding()
        self._tokenizer = tokenizer.compile()
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = threads
        self._session = onnxruntime.InferenceSession(
            str(directory / MODEL_FILE), options, providers=["CPUExecutionProvider"]
        )

    def passages(self, texts: Sequence[str]) -> np.ndarray:
        """One vector of length 1 for each text."""
        encoded = self._tokenizer.encode_batch(list(texts))
        ids = np.array([e.ids for e in encoded], dtype=np.int64)
        mask = np.array([e.attention_mask for e in encoded], dtype=np.int64)
        inputs = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
        # BGE's vector for a text is the output at its first token.
        vectors = self._session.run(["last_hidden_state"], inputs)[0][:, 0]
        return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)

    def count_tokens(self, texts: Sequence[str]) -> list[int]:
        """How many tokens each text has, without the two markers and however long it is."""
        encoded = self._tokenizer.encode_batch(list(texts), add_special_tokens=False, padding=None, truncation=None)
        return [len(e) for e in encoded]

    def query(self, text: str) -> np.ndarray:
        return self.passages([QUERY_PREFIX + text])[0]
