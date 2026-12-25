import pytest
from plot_search.build.passages import split


def count(texts):
    return [len(text.split()) for text in texts]


def cut(plot, size, overlap):
    return [plot[start:stop] for start, stop in split(plot, count, size, overlap)]


def test_a_short_plot_is_one_passage():
    assert cut("He leaves. She stays.", 10, 2) == ["He leaves. She stays."]


def test_passages_hold_whole_sentences_and_overlap():
    assert cut("One two three. Four five. Six seven. Eight nine ten.", 5, 2) == [
        "One two three. Four five.",
        "Four five. Six seven.",
        "Six seven. Eight nine ten.",
    ]


def test_a_long_sentence_is_cut_between_words():
    assert cut("a b c d e f g", 3, 0) == ["a b c", "d e f", "g"]


@pytest.mark.parametrize("size, overlap", [(5, 0), (5, 4), (12, 3), (40, 39), (1, 0)])
def test_every_word_is_covered_and_no_passage_is_too_long(size, overlap):
    plot = (
        "He runs. "
        + "Why? " * 7
        + 'She says "Stop!" Then a very long sentence goes on and on without any end. ' * 5
        + "End."
    )
    spans = split(plot, count, size, overlap)
    covered = {i for start, stop in spans for i in range(start, stop)}
    assert all(plot[i].isspace() for i in range(len(plot)) if i not in covered)
    assert spans[-1][1] == len(plot)
    assert all(count([plot[start:stop]])[0] <= size for start, stop in spans)
    assert all(a[0] < b[0] and a[1] < b[1] for a, b in zip(spans, spans[1:], strict=False))


def test_initials_and_quotes_dont_break_the_split():
    assert cut('He asks "Who?" She says nothing.', 4, 0) == ['He asks "Who?"', "She says nothing."]
