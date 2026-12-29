// The monthly job that starts the Plot index build on GitHub (plot-search ticket 10). GitHub's own
// schedules stop after 60 quiet days in a public repository. Vercel calls it like refresh-films.
import { isCron } from "@/lib/cron";
import { startPlotIndexBuild } from "@/lib/plot-index";

export async function GET(request: Request) {
  if (!isCron(request)) return new Response(null, { status: 401 });

  const problem = await startPlotIndexBuild();
  if (problem) {
    console.error(`Plot index: the build didn't start: ${problem}.`);
    return Response.json({ started: false, problem }, { status: 500 });
  }
  console.log("Plot index: the build has started.");
  return Response.json({ started: true });
}
