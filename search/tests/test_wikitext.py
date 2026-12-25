import pytest
from plot_search.build.wikitext import extract_categories, extract_plot, plain_text

ARTICLE = """{{Infobox film|name=Heat}}
'''''Heat''''' is a film.<ref>{{cite web|title=== Plot ==}}</ref>

== Plot ==
<!-- Keep it under 700 words. -->
[[File:Heat.jpg|thumb|A still]]
[[Neil McCauley|Neil]] is a ''professional'' thief.<ref name="a">A source</ref> He meets Eady{{efn|A note}}.

=== Act two ===
Hanna hunts Neil.{{'}}

=== Alternate ending ===
Neil escapes.

==== Details ====
On a boat.

=== Finale ===
Neil dies at the airport.

== Cast ==
* [[Al Pacino]] as Hanna
"""


def test_extracts_the_whole_plot_without_markup():
    assert extract_plot(ARTICLE) == (
        "Neil is a professional thief. He meets Eady. Hanna hunts Neil.' Neil dies at the airport."
    )


@pytest.mark.parametrize(
    "heading", ["Plot", "plot summary", "Synopsis", "Premise", "Story", "'''Plot'''", "Plot {{anchor|Synopsis|Plot}}"]
)
def test_plot_section_names(heading):
    assert extract_plot(f"Intro\n=={heading}==\nA man walks.\n==Cast==\nNobody") == "A man walks."


def test_plot_wins_over_premise():
    assert extract_plot("==Premise==\nShort.\n==Plot==\nLong.") == "Long."


def test_an_empty_plot_section_falls_back_to_the_next_name():
    assert extract_plot("==Plot==\n{{Expand section}}\n==Synopsis==\nA man walks.") == "A man walks."


@pytest.mark.parametrize("source", ["", "Intro only", "#REDIRECT [[Heat (novel)]]", "== Cast ==\nSomeone"])
def test_no_plot_section(source):
    assert extract_plot(source) == ""


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("He says {{lang|fr|bonjour}} to {{nowrap|Mr. Smith}}.", "He says bonjour to Mr. Smith."),
        (
            "Thelma{{'s}} car{{snd}}a Ford{{spaced ndash}}drives {{convert|5|mi|km}}.",
            "Thelma's car – a Ford – drives 5 mi.",
        ),
        ("A{{nbsp}}man &amp; a dog<br />run.", "A man & a dog run."),
        ("Before\n{| class=wikitable\n| cell\n|}\nafter.", "Before after."),
        ("In ''Heat''{{'s}} end and ''Up''{{'s}} start.", "In Heat's end and Up's start."),
        ("In ''Heat'''s end and ''Up'''s start.", "In Heat's end and Up's start."),
        ("A '''bold''' and ''plain'' word.", "A bold and plain word."),
        ("See [[Paris|the city]] and [https://example.com a link].", "See the city and a link."),
    ],
)
def test_plain_text(source, expected):
    assert plain_text(source) == expected


def test_categories():
    source = "Text [[:Category:Linked]] <!-- [[Category:Old]] -->\n[[Category:Films about time_loops]]\n[[category: 1995 films |Heat]]"
    source += "[[Category:1995 films]]"
    assert extract_categories(source) == ["Films about time loops", "1995 films"]
