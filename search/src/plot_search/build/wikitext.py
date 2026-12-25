"""Getting a film's plot and categories out of its Wikipedia article's source."""

from __future__ import annotations

import re

import mwparserfromhell
from mwparserfromhell.nodes import Tag, Template, Wikilink

HEADING = re.compile(r"^(={2,6})\s*(.+?)\s*\1\s*$", re.MULTILINE)
CATEGORY = re.compile(r"\[\[\s*category\s*:\s*([^\]|]+?)\s*(?:\|[^\]]*)?\]\]", re.IGNORECASE)
COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
PLOT_HEADINGS = (
    "plot",
    "plot summary",
    "plot synopsis",
    "plot outline",
    "synopsis",
    "story",
    "storyline",
    "premise",
    "summary",
)
# Parts of a plot section that aren't the plot.
SIDE_HEADINGS = re.compile(r"\b(cast|characters?|alternat\w*|notes?|production|analysis)\b", re.IGNORECASE)
# Italics followed by a typed apostrophe, as in ''Heat'''s ending. The parser would read it as bold.
ITALIC_POSSESSIVE = re.compile(r"(?<!')''(?!')([^'\n]+)'''(?!')")
DROPPED_TAGS = {"ref", "gallery", "table", "math", "timeline", "imagemap"}
# Templates whose text belongs in the sentence: name → position of the text. All others are left out.
TEXT_TEMPLATES = {
    "lang": 2,
    "langx": 2,
    "transliteration": 2,
    "transl": 2,
    "nihongo": 1,
    "nowrap": 1,
    "nobr": 1,
    "em": 1,
    "strong": 1,
    "visible anchor": 1,
    "ill": 1,
    "interlanguage link": 1,
}
# Stands in for an apostrophe until the markup is gone: ''Heat''{{'s}} would otherwise turn into bold text.
APOSTROPHE = "\ue000"
SYMBOL_TEMPLATES = {
    "'": APOSTROPHE,
    "'s": f"{APOSTROPHE}s",
    "-": "",
    "nbsp": " ",
    "spaces": " ",
    "snd": " – ",
    "spnd": " – ",
    "ndash": "–",
    "mdash": "—",
    "em dash": "—",
    "en dash": "–",
    "spaced ndash": " – ",
}


def _sections(source: str) -> list[tuple[str, str]]:
    """(heading, text) of each top-level section, with the side parts of the section left out."""
    marks = list(HEADING.finditer(source))
    sections: list[tuple[str, str]] = []
    skipping = 0  # level of the side heading being skipped, or 0
    for i, mark in enumerate(marks):
        level = len(mark[1])
        text = source[mark.end() : marks[i + 1].start() if i + 1 < len(marks) else len(source)]
        if level == 2:
            skipping = 0
            sections.append((mark[2], text))
            continue
        if skipping and level > skipping:
            continue
        skipping = level if SIDE_HEADINGS.search(mark[2]) else 0
        if not skipping and sections:
            heading, body = sections[-1]
            sections[-1] = (heading, f"{body}\n{text}")
    return sections


def _plain_heading(heading: str) -> str:
    """The heading without bold marks or the invisible templates some carry: "Plot {{anchor|Synopsis}}" → "plot"."""
    return re.sub(r"\{\{.*?\}\}", "", heading).strip("' ").lower()


def _template_text(template: Template) -> str:
    name = str(template.name).strip().lower()
    if name in SYMBOL_TEMPLATES:
        return SYMBOL_TEMPLATES[name]
    if name in ("convert", "cvt") and template.has(1) and template.has(2):
        return f"{template.get(1).value} {template.get(2).value}"
    position = TEXT_TEMPLATES.get(name)
    return str(template.get(position).value) if position and template.has(position) else ""


def plain_text(source: str) -> str:
    """Wiki source as plain sentences: no markup, references, tables or images."""
    code = mwparserfromhell.parse(ITALIC_POSSESSIVE.sub(rf"''\1''{APOSTROPHE}", source))
    for node in code.filter(recursive=True, matches=lambda n: isinstance(n, Tag | Template | Wikilink)):
        try:
            if isinstance(node, Tag) and str(node.tag).strip().lower() in DROPPED_TAGS:
                code.remove(node)
            elif isinstance(node, Tag) and str(node.tag).strip().lower() == "br":
                code.replace(node, " ")
            elif isinstance(node, Wikilink) and re.match(r"\s*(file|image|category)\s*:", str(node.title), re.I):
                code.remove(node)
            elif isinstance(node, Template):
                code.replace(node, _template_text(node))
        except ValueError:
            continue  # it was inside a node that is already gone
    text = code.strip_code(normalize=True, collapse=True)
    return re.sub(r"\s+", " ", text.replace(APOSTROPHE, "'").replace("'''", "'")).strip()


def extract_plot(source: str) -> str:
    """The article's plot as plain text, or "" if it has no plot section."""
    sections = {_plain_heading(heading): text for heading, text in reversed(_sections(COMMENT.sub("", source)))}
    for heading in PLOT_HEADINGS:
        if heading in sections and (plot := plain_text(sections[heading])):
            return plot
    return ""


def extract_categories(source: str) -> list[str]:
    """The categories written in the article, without those its templates add."""
    return list(dict.fromkeys(name.replace("_", " ") for name in CATEGORY.findall(COMMENT.sub("", source))))
