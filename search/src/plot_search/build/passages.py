"""Split a plot into overlapping passages that fit the embedding model (spec §5.2)."""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from typing import NamedTuple

# A full stop, question or exclamation mark, any closing quotes or brackets, then a space and a capital or a quote.
SENTENCE_END = re.compile(r"[.!?][\"'”’)\]]*\s+(?=[\"'“‘(\[]?[A-Z0-9])")
CountTokens = Callable[[Sequence[str]], list[int]]


class Piece(NamedTuple):
    start: int
    end: int
    tokens: int


def split(plot: str, count_tokens: CountTokens, size: int, overlap: int) -> list[tuple[int, int]]:
    """Where each passage starts and ends in the plot.

    A passage holds whole sentences, up to `size` tokens, and repeats up to `overlap` tokens of the one before. A
    sentence longer than `size` is cut between words. Together the passages cover every word.
    """
    pieces = _pieces(plot, count_tokens, size)
    passages = []
    first = 0
    while first < len(pieces):
        last, tokens = first, pieces[first].tokens
        while last + 1 < len(pieces) and tokens + pieces[last + 1].tokens <= size:
            last += 1
            tokens += pieces[last].tokens
        passages.append((pieces[first].start, pieces[last].end))
        if last == len(pieces) - 1:
            break
        first = _next_start(pieces, first, last, size, overlap)
    return passages


def _next_start(pieces: list[Piece], first: int, last: int, size: int, overlap: int) -> int:
    """The first piece of the next passage: it repeats as much as the overlap allows, but always has room for a new one."""
    room = min(overlap, size - pieces[last + 1].tokens)
    start = last + 1
    while start - 1 > first and pieces[start - 1].tokens <= room:
        start -= 1
        room -= pieces[start].tokens
    return start


def _pieces(plot: str, count_tokens: CountTokens, size: int) -> list[Piece]:
    """The plot's sentences, with those over `size` tokens cut into parts."""
    bounds = [0, *(match.end() for match in SENTENCE_END.finditer(plot)), len(plot)]
    sentences = [(start, end) for start, end in zip(bounds, bounds[1:], strict=False) if plot[start:end].strip()]
    pieces = []
    for (start, end), tokens in zip(sentences, count_tokens([plot[a:b] for a, b in sentences]), strict=True):
        if tokens <= size:
            pieces.append(Piece(start, start + len(plot[start:end].rstrip()), tokens))
        else:
            pieces += _cut(plot, start, end, count_tokens, size)
    return pieces


def _cut(plot: str, start: int, end: int, count_tokens: CountTokens, size: int) -> list[Piece]:
    words = [(start + m.start(), start + m.end()) for m in re.finditer(r"\S+", plot[start:end])]
    parts: list[Piece] = []
    for (a, b), tokens in zip(words, count_tokens([plot[a:b] for a, b in words]), strict=True):
        if parts and parts[-1].tokens + tokens <= size:
            parts[-1] = Piece(parts[-1].start, b, parts[-1].tokens + tokens)
        else:
            parts.append(Piece(a, b, tokens))
    return parts
