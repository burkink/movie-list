# The Plot index is a public GitHub Release, copied into the API's container image

The **Build plot index** workflow builds the **Plot index**, runs the test searches and publishes the index as a versioned GitHub Release. **Deploy API** then copies one release into the API image, with the embedding model it was built with. Nothing is downloaded when the API starts, as with the trained model ([0004](./0004-model-baked-into-api-image.md)).

Unlike the trained model, the index may be public. Its text comes from Wikipedia, which allows sharing under CC BY-SA 4.0 with attribution, and it holds no MovieLens or TMDB data. A public release costs nothing, needs no credential to read, and gives each index a version, a checksum and a place for the attribution.

## Considered Options

- **A private data image, like the trained model's**: it would take space in Artifact Registry twice, there and in the API image, and only 0.5 GB is free.
- **A vector database, or Postgres with pgvector**: one more service, or most of Neon's free storage, for data that changes once a month. Searching all vectors in memory takes about 30 ms.
- **Downloading the index when the API starts**: a slower cold start on a service that sleeps most of the day.
- **The embedding model in the release too**: we would be handing on a converted copy that states no licence of its own. The deploy downloads it from Hugging Face instead, pinned to one commit and checked against a SHA-256.

## Consequences

- The live index is the one `/health` reports. A deploy without an index version keeps it, so a code change or a new trained model never undoes a rollback. If the live API doesn't answer, the deploy stops and asks for a version instead of guessing.
- Going back to an earlier index is one manual run of **Deploy API** with its version. Its release must still exist (the latest three are kept), and `plot_search.build.models` must still list its embedding model.
- The live release is also the starting point of the next one: a monthly build downloads it and adds new films. Only a rebuild by hand starts from nothing.
- A new index is compared with the live one before it is published: the same test searches run on both. A worse one stops the build, unless the Owner turns the comparison off for that run.
- An index can be public before it is live, or without ever being live, when the deploy after it fails.
- The index and the embedding model add about 100 MB to a compressed API image, now about 230 MB. Two images with the same index store that part once.
