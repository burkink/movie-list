// Stands in for the recommendations API on Cloud Run, so the test never touches the live service:
// the same request and answer (api/src/rec_api), with a fixed list of well-known films.
import { createServer } from "node:http";

const FILMS = [278, 238, 240, 424, 389, 155, 13, 680, 550, 27205, 769, 120];

createServer(async (req, res) => {
  const answer = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.url === "/health") return answer(200, { status: "ok" });
  if (req.url !== "/v1/recommendations" || req.method !== "POST") return answer(404, {});
  if (req.headers.authorization !== `Bearer ${process.env.REC_API_SECRET}`) return answer(401, {});

  let text = "";
  for await (const chunk of req) text += chunk;
  const { watched, exclude_tmdb_ids: exclude } = JSON.parse(text);
  if (!watched.length) return answer(422, {});
  const items = FILMS.filter((id) => !exclude.includes(id)).map((tmdb_id, i) => ({ tmdb_id, score: 1 - i / 100 }));
  return answer(200, { model_version: "e2e", items });
}).listen(3101);
