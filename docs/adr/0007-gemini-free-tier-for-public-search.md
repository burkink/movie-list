# Gemini's free tier explains Plot searches, except where Google requires the paid one

Gemini reads the 30 candidates of a **Plot search**, picks the 15 that fit best and says why. The site calls it, for Visitors as well as the Owner, with a key from a Google project without billing. Three rules keep that free and within [Google's terms](https://aistudio.google.com/docs/terms) (effective 2026-03-23, read on 2026-12-29):

- **One call per search**, never a second one, not even after an error. With the site's own limit of 400 searches a day, that is at most 400 calls.
- **A list of allowed countries.** The terms allow the free tier only in Google's available regions, and not for users in the EEA, Switzerland or the UK. The country comes from Vercel's `x-vercel-ip-country` header. Anyone else, or anyone whose country is unknown, gets the same search without Gemini.
- **Search never depends on Gemini.** Places it leaves empty go to the next best candidates, with a passage of the plot.

## Considered Options

- **The paid tier for everyone**: it would include Europe, for an estimated half a cent to one cent a search. The Owner chose to stay free.
- **Gemini for the Owner only**: no question about countries or age, but Visitors are who the site is for.
- **A list of blocked countries**: shorter, but a missing or new country code would reach Gemini.
- **A second call to interpret the search first**: twice the calls, near what the free tier is said to allow. Filters on the page do that job.
- **Calling Gemini from the API on Cloud Run**: the API would hold a second secret and wait on another service ([0003](./0003-stateless-recommendations-api.md)).

## Consequences

- On the free tier Google may use searches to improve its products, so the page says that before anyone searches. We ask Google not to store the requests (`store: false`).
- The terms also rule out apps that under-18s are likely to use, on both tiers. The site is meant for adults but has no age check. The Owner accepted that risk.
- Google's list of available regions changes. The copy in `web/src/lib/plot-gemini.ts` needs a look when the terms do.
- Moving to the paid tier means turning on billing for the key's project, then adding the EEA, Switzerland and the UK to that list and dropping the sentence about improving Google's products.
- The model can be changed with `GEMINI_MODEL`, without a code change. That will be needed: Google shuts down the current one, Gemini 3.1 Flash-Lite, on 2027-05-07. The newer 3.5 was too often unavailable on the free tier when we compared them.
