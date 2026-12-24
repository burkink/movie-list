// Fills the empty throwaway database: the Owner's test account and six Liked Watched films from
// 2024, which TMDB has plenty of newer films like.
import { neon } from "@neondatabase/serverless";
import { hashPassword } from "better-auth/crypto";

const { DATABASE_URL, E2E_PASSWORD, OWNER_GITHUB_ID } = process.env;
const sql = neon(DATABASE_URL);

const [{ n }] = await sql`select (select count(*) from "user")::int + (select count(*) from films)::int as n`;
if (n > 0) {
  console.error("This database already has data. Use an empty Neon branch made for this run.");
  process.exit(1);
}

await sql`insert into "user" (id, name, email, github_id) values ('e2e', 'Owner', 'owner@e2e.test', ${OWNER_GITHUB_ID})`;
await sql`insert into account (id, account_id, provider_id, user_id, password)
  values ('e2e', 'e2e', 'credential', 'e2e', ${await hashPassword(E2E_PASSWORD)})`;

const films = [
  [693134, "tt15239678", "Dune: Part Two"],
  [1022789, "tt22022452", "Inside Out 2"],
  [533535, "tt6263850", "Deadpool & Wolverine"],
  [1184918, "tt29623480", "The Wild Robot"],
  [558449, "tt9218128", "Gladiator II"],
  [402431, "tt1262426", "Wicked"],
];
for (const [i, [tmdbId, imdbId, title]] of films.entries()) {
  await sql`insert into films (tmdb_id, imdb_id, title, year) values (${tmdbId}, ${imdbId}, ${title}, 2024)`;
  await sql`insert into user_films (user_id, tmdb_id, status, liked, watched_on)
    values (${OWNER_GITHUB_ID}, ${tmdbId}, 'watched', true, ${`2025-01-0${i + 1}`})`;
}
console.log(`Seeded the Owner and ${films.length} Watched films.`);
