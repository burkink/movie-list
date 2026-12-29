# Movie List

A personal site where one **Owner** logs the films they have watched and gets **Recommendations** for what to watch next. **Visitors** can browse it.

## People

**Owner**:
The one person whose films, taste and recommendations the site is about, and the only one who can change anything.
_Avoid_: Admin, user, me

**Visitor**:
Anyone browsing the site without being logged in as the **Owner**.
_Avoid_: Guest, public user

## Films and lists

**Film**:
A movie as identified by TMDB, with its catalogue details (title, year, genres, people, poster).
_Avoid_: Movie, title, item

**Watched film**:
A **Film** the **Owner** has seen, with whether they **Liked** it, when they watched it (if known) and an optional comment.
_Avoid_: Viewed, seen, entry, row

**Liked**:
The **Owner**'s yes/no verdict on a **Watched film**. It is the only rating the site has.
_Avoid_: Rating, score, thumbs up

**Watchlist**:
The **Films** the **Owner** has saved to watch later, usually from a **Recommendation**. Only the **Owner** can see it.
_Avoid_: Want to watch, queue, saved

## Recommendations

**Recommendation**:
A **Film** suggested to the **Owner** that they have not watched, saved or **Dismissed**.
_Avoid_: Suggestion, rec, pick

**Taste profile**:
What the site infers about the **Owner**'s taste from their **Watched films** and **Liked** verdicts. **Recommendations** are ranked against it.
_Avoid_: User vector, embedding

**For-you row**:
The **Recommendations** ranked against the **Taste profile** using the MovieLens catalogue, which ends in 2023.
_Avoid_: ALS row, main recs

**New-releases row**:
**Recommendations** of films released in 2024 or later, drawn from films similar to the **Owner**'s recent **Liked** films.
_Avoid_: Fresh row, latest

**Refresh**:
The **Owner**'s request for a new set of **Recommendations** in both rows. Each one produces a new **Batch** per row.
_Avoid_: Regenerate, retrain, reload

**Batch**:
The set of **Recommendations** one row showed after one **Refresh**.
_Avoid_: Run, snapshot

**Recently shown**:
The **Films** in a row's last three **Batches**. A **Refresh** avoids them so each one feels new.
_Avoid_: History, already recommended

## Dismissals

**Dismissal**:
The **Owner**'s decision to stop seeing a **Film** as a **Recommendation**, either a **Snooze** or **Not interested**. It does not change the **Taste profile**.
_Avoid_: Flag, hide, reject

**Snooze**:
A **Dismissal** that lasts 90 days, labelled "Not now" in the UI.
_Avoid_: Skip, later

**Not interested**:
A permanent **Dismissal**.
_Avoid_: Never, block, ban

## Plot search

**Plot search**:
Finding **Films** by describing their plot in plain English. Open to **Visitors** too. ⌘K stays "search": it finds titles and is for the **Owner** only.
_Avoid_: RAG, semantic search

**Plot match**:
A **Film** returned by a **Plot search**. Unlike a **Recommendation**, it can be a **Watched film**.
_Avoid_: Recommendation, hit

**Reason**:
One or two sentences by Gemini on why a **Plot match** fits. Without one, the match shows a passage of its plot.
_Avoid_: Explanation, summary

**Plot index**:
The **Films**, plots, themes and vectors a **Plot search** runs against. Each monthly build makes a new version.
_Avoid_: Vector store, database
