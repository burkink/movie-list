// CI only: `create` makes a throwaway Neon branch for one run and hands its address to the next
// steps; `delete` removes it. Used instead of Neon's GitHub actions, which don't mask the database
// password in the (public) logs and install an unpinned CLI that would hold the API key.
import { appendFileSync } from "node:fs";

const { NEON_API_KEY, NEON_PROJECT_ID, NEON_BRANCH_ID, NEON_BRANCH_NAME, GITHUB_ENV } = process.env;
const API = process.env.NEON_API_HOST ?? "https://console.neon.tech/api/v2";
if (!NEON_API_KEY || !NEON_PROJECT_ID) {
  console.error("The secret NEON_E2E_API_KEY or the variable NEON_E2E_PROJECT_ID is missing on GitHub.");
  process.exit(1);
}

async function neon(method, path, body) {
  const res = await fetch(`${API}/projects/${NEON_PROJECT_ID}${path}`, {
    method,
    headers: { authorization: `Bearer ${NEON_API_KEY}`, "content-type": "application/json", accept: "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (method === "DELETE" && res.status === 404) return null; // already gone
  if (!res.ok) throw new Error(`Neon answered ${res.status} to ${method} ${path.split("?")[0]}: ${await res.text()}`);
  return res.json();
}

async function create() {
  // If the delete step never runs, Neon deletes the branch itself after an hour.
  const expires_at = new Date(Date.now() + 3_600_000).toISOString().replace(/\.\d+Z$/, "Z");
  const { branch, operations } = await neon("POST", "/branches", {
    branch: { name: NEON_BRANCH_NAME, expires_at },
    endpoints: [{ type: "read_write" }],
  });
  appendFileSync(GITHUB_ENV, `NEON_BRANCH_ID=${branch.id}\n`); // first, so it is deleted whatever happens next

  const deadline = Date.now() + 60_000;
  for (const { id } of operations) {
    for (;;) {
      const { operation } = await neon("GET", `/operations/${id}`);
      if (operation.status === "finished" || operation.status === "skipped") break;
      if (["failed", "error", "cancelled"].includes(operation.status) || Date.now() > deadline) {
        throw new Error(`Neon's ${operation.action} is ${operation.status}.`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  const query = new URLSearchParams({ branch_id: branch.id, database_name: "neondb", role_name: "neondb_owner" });
  const { uri } = await neon("GET", `/connection_uri?${query}`);
  console.log(`::add-mask::${uri}`);
  console.log(`::add-mask::${new URL(uri).password}`);
  appendFileSync(GITHUB_ENV, `E2E_DATABASE_URL=${uri}\n`);
  console.log(`Created Neon branch ${branch.id}.`);
}

async function remove() {
  await neon("DELETE", `/branches/${NEON_BRANCH_ID}`);
  console.log(`Deleted Neon branch ${NEON_BRANCH_ID}.`);
}

await (process.argv[2] === "delete" ? remove() : create());
