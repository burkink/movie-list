import pytest
from plot_search.build.labels import genres, languages, themes


@pytest.mark.parametrize(
    "labels, expected",
    [
        (["romantic comedy film"], ["Comedy", "Romance"]),
        (["animated film", "fantasy film"], ["Animation", "Fantasy"]),
        (["Western film"], ["Western"]),
        (["neo-noir", "heist film"], ["Crime"]),
        (["post-apocalyptic film"], ["Science fiction"]),
        (["television film"], []),
        ([], []),
    ],
)
def test_genres(labels, expected):
    assert genres(labels) == expected


def test_languages():
    assert languages(["en", "American English", "Cantonese", "Mandarin", "Klingon"]) == ["en", "zh"]


@pytest.mark.parametrize(
    "category, theme",
    [
        ("Films about time loops", "about time loops"),
        ("American films about revenge", "about revenge"),
        ("Films about adultery in the United States", "about adultery"),
        ("Films with unreliable narrators", "with unreliable narrators"),
        ("Films set around New Year", "set around New Year"),
        ("English-language romantic comedy films", "romantic comedy"),
        ("American Christmas comedy-drama films", "Christmas comedy-drama"),
        ("American Western (genre) films", "Western"),
        ("American nonlinear narrative films", "nonlinear narrative"),
        ("Films based on actual events", "based on a true story"),
    ],
)
def test_themes(category, theme):
    assert themes([category]) == [theme]


@pytest.mark.parametrize(
    "category",
    [
        "1995 films",
        "2009 English-language films",
        "Warner Bros. films",
        "Films shot in Los Angeles",
        "American black-and-white films",
        "Saturn Award–winning films",
        "Films with screenplays by Billy Wilder",
        "Films directed by Michael Mann",
        "Obscenity controversies in film",
        "Films based on American novels",
    ],
)
def test_categories_that_say_nothing(category):
    assert themes([category]) == []


def test_each_theme_once():
    assert themes(["American heist films", "British heist films"]) == ["heist"]
