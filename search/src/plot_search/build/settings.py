"""What gets into the catalogue (spec §5.1). Changing a value here changes the next build."""

MIN_WIKIPEDIA_LANGUAGES = 10
MIN_PLOT_WORDS = 100
# A film without a long enough plot is asked for again by later updates while it is at most this many years old. New
# releases often get their plot late; for older films it hardly ever happens.
ASK_AGAIN_YEARS = 3

# Countries are listed by ISO code, not looked up by continent: Wikidata also places France in Africa and South
# America, because of its overseas regions.
AFRICA = frozenset(
    "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE "
    "NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split()
)
SOUTH_AMERICA = frozenset("AR BO BR CL CO EC GY PY PE SR UY VE".split())
EXCLUDED_COUNTRIES = AFRICA | SOUTH_AMERICA | {"IN", "CN"}

# Former countries have no ISO code on Wikidata. Only those that belong to an excluded country matter.
FORMER_COUNTRIES = {
    "Q129286": "IN",  # British Raj
    "Q1775277": "IN",  # Dominion of India
    "Q13426199": "CN",  # Republic of China (1912–1949), the mainland
    "Q124943": "EG",  # Kingdom of Egypt
    "Q170468": "EG",  # United Arab Republic
    "Q6500954": "CD",  # Zaire
}

# Single films to keep or leave out whatever the language and country rules say, by TMDB ID. A film still needs a plot.
ALWAYS_IN: frozenset[int] = frozenset()
ALWAYS_OUT: frozenset[int] = frozenset()
