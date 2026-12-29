# Plot index: sources and licence

This Plot index is made from:

- **English Wikipedia**: the plots, article titles and categories, written by [Wikipedia's contributors](https://en.wikipedia.org/wiki/Wikipedia:About) and licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each film's row in `plots.sqlite` (table `films`) names the `article` and the `revision` its plot comes from. `https://en.wikipedia.org/w/index.php?oldid=<revision>` shows that text, and the page's history lists its authors.
- **Wikidata**: film IDs, years, genres, languages and the number of Wikipedia languages, under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

**Changes:** only the plot section of each article is kept, as plain text without links, references or templates. Categories are filtered and reworded into themes. The plots are split into overlapping passages, and a vector is computed for each passage and theme with [bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5).

**Licence:** the Plot index is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) too. If you share it or something made from it, credit Wikipedia's contributors, say what you changed and use the same licence. It comes without any warranty. Neither Wikipedia nor the Wikimedia Foundation endorses it.

It holds no data from TMDB or MovieLens. The TMDB IDs come from Wikidata.
