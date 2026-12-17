import { getWatchedPage } from "@/lib/watched";

// Further pages of 02 Watched for infinite scroll. Public data only (no comments).
export async function GET(request: Request) {
  const cursor = new URL(request.url).searchParams.get("cursor");
  return Response.json(await getWatchedPage(cursor));
}
