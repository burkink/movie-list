"""Turn Wikidata's and Wikipedia's many labels into something to search.

Genres and languages become the short lists the page's filters offer. Categories become themes: what a film is about,
where it is set and what kind of film it is, which its plot rarely says.
"""

from __future__ import annotations

import re
from collections.abc import Iterable

# A film gets every genre whose pattern is found in one of its labels.
GENRES = {
    "Action": r"action|martial arts|superhero|swashbuckler|wuxia|kung fu|ninja|samurai",
    "Adventure": r"adventure|swashbuckler|treasure|pirate|survival film",
    "Animation": r"animat|anime",
    "Biography": r"biograph|biopic",
    "Comedy": r"comed|parody|satir|farce|slapstick|mockumentary",
    "Crime": r"crime|heist|gangster|noir|detective|prison|police|cop film|mafia|yakuza|giallo|hood film",
    "Documentary": r"documentary",
    "Drama": r"drama|tragedy|coming-of-age",
    "Family": r"children|family film|christmas",
    "Fantasy": r"fantas|fairy tale|sword and sorcery",
    "History": r"histor|period|peplum|medieval",
    "Horror": r"horror|slasher|zombie|vampire|ghost|splatter|monster|werewol|giallo|satanic|cannibal",
    "Musical": r"musical",
    "Mystery": r"mystery|detective|whodunit|giallo",
    "Romance": r"romance|romantic",
    "Science fiction": r"science fiction|dystopia|apocalyp|cyberpunk|biopunk|kaiju|mecha",
    "Sport": r"sport|boxing|basketball|football",
    "Thriller": r"thriller|suspense|spy film|giallo",
    "War": r"\bwar\b|partisan|submarine",
    "Western": r"western",
}
# Languages that Wikidata names but gives no two-letter code, and the code they belong under.
LANGUAGE_CODES = {
    "zh": r"chinese|cantonese|mandarin|hokkien|putonghua",
    "en": r"(american|australian|british) english",
    "ar": r"arabic",
    "el": r"greek",
    "es": r"mexican spanish",
    "fr": r"quebec french",
    "de": r"swiss german",
    "nl": r"flemish|belgian dutch",
    "pt": r"brazilian portuguese",
    "tl": r"filipino",
    "it": r"neapolitan|sicilian|lombard",
}

# "American films about revenge" → "about revenge", "Films set in New York City" → "set in New York City".
SUBJECT = re.compile(r"\b(?:films?|works|fiction) ((?:about|set|with|featuring|depicting) .+)$", re.IGNORECASE)
NOT_A_SUBJECT = re.compile(r"screenplay|performance|live action|\bscores?\b|soundtrack", re.IGNORECASE)
# "American romantic comedy films" → "romantic comedy". Names are dropped: countries, languages, studios and people.
KIND = re.compile(r"^(.+?) (?:films?|movies)$")
KEPT_NAMES = {"Christmas", "Halloween", "Western", "Gothic", "LGBTQ-related"}
# Kinds of film that say how it was made or sold, not what it is like.
NOT_A_KIND = re.compile(
    r"\d|winning|shot|award|original|black-and-white|independent|sequel|silent|multilingual|television|short"
    r"|feature|animation studio|direct-to|unfinished|lost|rediscovered|upcoming|debut|censored|banned|remake|reboot|color"
    r"|based on|\b(in|of|and|by|the|from|at|to|for|on)\b"
)
TRUE_STORY = re.compile(r"based on (actual|true) (events|stories)", re.IGNORECASE)


def genres(labels: Iterable[str]) -> list[str]:
    return _matching(GENRES, labels)


def languages(names: Iterable[str]) -> list[str]:
    """Two-letter codes only. A language with neither a code nor a known name can't be filtered on."""
    names = list(names)
    return sorted({name for name in names if re.fullmatch(r"[a-z]{2}", name)} | set(_matching(LANGUAGE_CODES, names)))


def themes(categories: Iterable[str]) -> list[str]:
    """What the categories say about the film, each thing once. Most categories say nothing: "1995 films"."""
    found = (_theme(category) for category in categories)
    return list(dict.fromkeys(theme for theme in found if theme))


def _theme(category: str) -> str:
    if TRUE_STORY.search(category):
        return "based on a true story"
    if subject := SUBJECT.search(category):
        return "" if NOT_A_SUBJECT.search(subject[1]) else subject[1].removesuffix(" in the United States")
    kind = KIND.match(re.sub(r" \([a-z]+\)", "", category))  # "Western (genre) films"
    if not kind or NOT_A_KIND.search(kind[1]):
        return ""
    return " ".join(word for word in kind[1].split() if word.islower() or word in KEPT_NAMES)


def _matching(patterns: dict[str, str], labels: Iterable[str]) -> list[str]:
    labels = [label.lower() for label in labels]
    return [name for name, pattern in patterns.items() if any(re.search(pattern, label) for label in labels)]
