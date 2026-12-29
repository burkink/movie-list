# 07: Settle Gemini's terms and limits

**What to build:** A recorded decision on using Gemini's free tier on a public site, plus the key and the real limits (spec §12).

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

**Owner steps (manual):**

1. Decide on the age rule. Google's [terms](https://aistudio.google.com/docs/terms) don't allow the API in apps "directed towards or … likely to be accessed by" under-18s. The site is aimed at adults but has no age check. Either accept the risk, or keep Gemini for the Owner's searches only.
2. Read the free limits for the Flash-Lite models in [AI Studio](https://aistudio.google.com/rate-limit): requests a minute, requests a day and tokens a minute.
3. Create a Gemini key for this site and add it to Vercel as `GEMINI_API_KEY` (Production and Preview) and to `web/.env.local`. Don't paste it into a chat, a ticket or a commit.

- [x] The age decision and its reason replace the "open" row in spec §12.
- [x] The limits and the date they were read are in the comments. If a day allows fewer than 400 requests, ticket 08 stops calling Gemini at that number.
- [ ] The key is set in both places.

## Comments

**Owner's decision (2026-12-29):** Gemini explains everyone's searches on the free tier, except in the EEA, the UK and Switzerland. The Owner wanted Europe too, but chose to stay free once it was clear that Europe needs the paid tier.

- **Age rule:** the Owner accepts the risk (spec §12). It applies to the free and the paid tier.
- **Europe needs the paid tier.** Google's [terms](https://aistudio.google.com/docs/terms), effective 23 March 2026 and read on 2026-12-29, allow "only Paid Services" for users in the EEA, Switzerland or the UK.
- **Other countries:** the terms also limit Gemini to Google's [available regions](https://aistudio.google.com/docs/available-regions). Russia, China, Hong Kong and Iran, among others, aren't on the list, so they search without Gemini too.
- **Free limits,** read by the Owner in AI Studio on 2026-12-29 for Gemini 3.1 Flash-Lite: 15 requests a minute, 250,000 tokens a minute, 500 requests a day. A search takes about 27,000 tokens, so the site's 400 a day fit.
- **Later:** one paid key would open it to Europe. Google also doesn't use paid requests to improve its products. Prepaying the minimum, usually $5, with auto-reload off keeps the cost close to that amount.

Estimated cost with 30 candidates and about 1,200 tokens of answer, at the [prices](https://aistudio.google.com/docs/pricing) of 2026-12-29. Ticket 08 measures the real one.

| Model | Gemini reads | One search | $5 lasts for | 20 searches a day | 400 a day, all month |
| --- | --- | --- | --- | --- | --- |
| 3.1 Flash-Lite | best passages (8,000 tokens) | $0.004 | 1,300 searches | $2 a month | $46 |
| 3.5 Flash-Lite | best passages | $0.005 | 900 | $3 | $65 |
| 3.1 Flash-Lite | whole plots (about 22,000 tokens) | $0.007 | 700 | $4 | $88 |
| 3.5 Flash-Lite | whole plots | $0.010 | 500 | $6 | $115 |

Unused credit expires after 12 months and isn't refunded ([billing](https://aistudio.google.com/docs/billing)).
