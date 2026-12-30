# 11: Retire the draft app

**What to build:** The movie site is the only place to search by plot, and the draft app costs nothing (spec §10 step 6).

**Blocked by:** 06: Owner actions on Plot matches; 08: Gemini picks the 15 and explains them; 09: Example searches that cost nothing; 10: Monthly index updates

**Status:** ready-for-human

**Owner steps (manual):** forward kburkin-movie-search.app to `/search`, delete its server and turn off the domain's automatic renewal. **Don't delete its Gemini and TMDB keys: this site uses the same ones.** The steps are in the comments.

- [x] The Owner has used `/search` for a while and agrees the draft can go.
- [x] The draft's README links to the new page and says it is retired. Then the repo is archived, not deleted.
- [x] The address no longer serves the draft, and no hosting or domain charge is left.
- [x] This repo's README describes Plot search: how it works, how to run it locally, its limits, and the Wikipedia and Gemini setup.
- [ ] After a month live, Neon's compute hours, Cloud Run's cost and Gemini's usage in AI Studio are checked against the free limits and recorded here.

## Comments

**Prepared on 2026-12-29.**

**On 2026-12-30:**

- **Step 5 is done:** the draft's repo has the notice and the new link, and is archived.
- **Steps 1 and 2:** the address and `www` forward over HTTPS, but to the site's main page, not to `/search`.
- **Steps 3 and 4 are done,** as the Owner confirmed: the server is destroyed and automatic renewal is off. The address forwards until 2027-07-21.
- **Left:** the cost check after a month live, around the end of January 2027.

What the draft consists of:

| Part | Where | Cost |
| --- | --- | --- |
| App (Streamlit behind Caddy, in Docker) | A DigitalOcean server | Until the server is destroyed; a server that is only switched off is still billed |
| Domain | Porkbun, registered until 2027-07-21 | Yearly, if automatic renewal is on |
| Code | [rag-movie-search](https://github.com/burkink/rag-movie-search), public | None |

- **The keys are shared.** The draft's local `.env` has the same Gemini and TMDB keys as this site's `web/.env.local`. Deleting them could stop reasons in Plot search, film search, posters and the daily refresh.
- **Until it is shut down, the draft can use up this site's free Gemini requests.** Its code has no limit on searches.
- **Nothing gets lost:** all branches of the draft are merged, its local copy has nothing unpushed except its log of recent searches, and no keys were found in its history.

Steps, in this order, so that the address always answers:

1. **Porkbun, forward the address.** Domain Management → Details → DNS records: delete the `A` records of the root and `www` that point to the server. Then URL Forwarding → edit: Hostname empty, Forward Traffic To `https://movie-list-tawny-alpha.vercel.app/search`, tick Wildcard Forwarding (this covers `www`), leave "Include the requested URI path" off → Submit. It takes 10 to 15 minutes ([guide](https://kb.porkbun.com/article/39-how-to-set-up-url-forwarding)).
2. **Check that `https://kburkin-movie-search.app` opens `/search`.** `.app` addresses only work over HTTPS, and Porkbun's guide doesn't say whether forwarding supports it. If it doesn't, delete the forward: the address then simply stops working.
3. **DigitalOcean, destroy the server.** First make sure nothing else runs on it. Droplet → Settings → Destroy, and tick its snapshots and volumes too. If it has a reserved IP, release it, because an unused one costs $5 a month ([guide](https://docs.digitalocean.com/products/droplets/how-to/destroy/)). This can't be undone.
4. **Porkbun, turn off automatic renewal:** the icon under Renew → Disable Auto Renew ([guide](https://kb.porkbun.com/article/70-how-to-turn-off-auto-renew)). The forward works until 2027-07-21. After that, anyone can register the address.
5. **GitHub (done):** put this at the top of the draft's README, set the repo's website to the new page, then archive it. Its five open issues stay readable.

> **Retired.** This was the first version of my plot search. It now lives in my movie site: **[movie-list-tawny-alpha.vercel.app/search](https://movie-list-tawny-alpha.vercel.app/search)**, with better-known films, monthly updates and tested results. The code is in [movie-list](https://github.com/burkink/movie-list). This repo is kept for reference.
