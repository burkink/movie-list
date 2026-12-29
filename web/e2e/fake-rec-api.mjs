// Stands in for the API on Cloud Run, so the test never touches the live service: the same requests
// and answers (api/src/rec_api), with a fixed list of well-known films. It stands in for Gemini too.
import { createServer } from "node:http";
import { setTimeout } from "node:timers/promises";

const FILMS = [278, 238, 240, 424, 389, 155, 13, 680, 550, 27205, 769, 120];
// Groundhog Day, Back to the Future, and Dune: Part Two, which the seed marks watched.
const PLOT_MATCHES = [137, 105, 693134];

/** Streams a pick at a time, the last film first. In the tests' own search it leaves the first film out, as if it stopped early. */
async function gemini(req, res) {
  let text = "";
  for await (const chunk of req) text += chunk;
  const { films, search } = JSON.parse(JSON.parse(text).input.split("\n\n")[0]);
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (part) =>
    res.write(`data: ${JSON.stringify({ event_type: "step.delta", delta: { type: "text", text: part } })}\n\n`);
  send('{"picks":[');
  for (const { number, title } of films.slice(search === "a day that repeats" ? 1 : 0).reverse().slice(0, 14)) {
    await setTimeout(150);
    send(`${JSON.stringify({ number, reason: `Gemini's reason for ${title}.` })},`);
  }
  res.end();
}

createServer(async (req, res) => {
  if (req.url === "/gemini") return gemini(req, res);
  const answer = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.url === "/health") return answer(200, { status: "ok", plot_index_version: "e2e" });
  if (!["/v1/recommendations", "/v1/plot-search"].includes(req.url) || req.method !== "POST") return answer(404, {});
  if (req.headers.authorization !== `Bearer ${process.env.REC_API_SECRET}`) return answer(401, {});

  let text = "";
  for await (const chunk of req) text += chunk;
  const body = JSON.parse(text);
  if (req.url === "/v1/plot-search") {
    if (!body.description) return answer(422, {});
    const candidates = PLOT_MATCHES.filter((id) => !body.exclude_tmdb_ids.includes(id)).map((tmdb_id, i) => ({
      tmdb_id,
      title: `Film ${tmdb_id}`,
      year: null,
      plot: `The whole plot of ${tmdb_id}.`,
      passage: `The part of plot ${tmdb_id} that fits best.`,
      article_url: `https://en.wikipedia.org/wiki/Film_${tmdb_id}`,
      score: 1 - i / 100,
    }));
    return answer(200, { plot_index_version: "e2e", candidates });
  }
  const { watched, exclude_tmdb_ids: exclude } = body;
  if (!watched.length) return answer(422, {});
  const items = FILMS.filter((id) => !exclude.includes(id)).map((tmdb_id, i) => ({ tmdb_id, score: 1 - i / 100 }));
  return answer(200, { model_version: "e2e", items });
}).listen(3101);
