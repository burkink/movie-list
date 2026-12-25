# 07: Settle Gemini's terms and limits

**What to build:** A recorded decision on using Gemini's free tier on a public site, plus the key and the real limits (spec §12).

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

**Owner steps (manual):**

1. Decide on the age rule. Google's [terms](https://aistudio.google.com/docs/terms) don't allow the API in apps "directed towards or … likely to be accessed by" under-18s. The site is aimed at adults but has no age check. Either accept the risk, or keep Gemini for the Owner's searches only.
2. Read the free limits for the Flash-Lite models in [AI Studio](https://aistudio.google.com/rate-limit): requests a minute, requests a day and tokens a minute.
3. Create a Gemini key for this site and add it to Vercel as `GEMINI_API_KEY` (Production and Preview) and to `web/.env.local`. Don't paste it into a chat, a ticket or a commit.

- [ ] The age decision and its reason replace the "open" row in spec §12.
- [ ] The limits and the date they were read are in the comments. If a day allows fewer than 400 requests, ticket 08 stops calling Gemini at that number.
- [ ] The key is set in both places.
