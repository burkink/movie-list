import { getWatchedPage } from "@/lib/watched";
import { parseWatchedQuery } from "@/lib/watched-params";

// Further pages of /watched for infinite scroll, within the current sort and filters.
// Public data only (no comments).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return Response.json(await getWatchedPage(parseWatchedQuery(params), params.get("cursor")));
}
