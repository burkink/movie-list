import { expect, type Page, test } from "@playwright/test";

async function logIn(page: Page) {
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "owner@e2e.test", password: process.env.E2E_PASSWORD },
  });
  expect(login.status()).toBe(200);
}

async function searchPlots(page: Page) {
  await page.getByRole("textbox", { name: "Describe the plot" }).fill("a day that repeats");
  await page.getByRole("button", { name: "Search", exact: true }).click();
}

/** What Vercel's daily schedule does. The second time there is nothing left to prepare. */
async function prepareExamples(page: Page) {
  const run = await page.request.get("/api/cron/prepare-plot-examples", {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  expect(run.status()).toBe(200);
}

test("the Owner logs in, adds a film from search and refreshes the recommendations", async ({ page }) => {
  await test.step("log in", async () => {
    await logIn(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  });

  const watched = page.locator("#watched");
  await test.step("search TMDB and mark a film watched", async () => {
    await expect(watched).toContainText("6 films so far");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search TMDB by title" }).fill("The Matrix");
    await page.getByRole("row", { name: /^The Matrix\s*1999/ }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Liked it").check();
    await form.getByRole("button", { name: "Add to Watched" }).click();
    await expect(page.getByText("Added The Matrix to Watched.")).toBeVisible();
  });

  await test.step("see it first in Watched", async () => {
    await expect(watched).toContainText("7 films so far");
    await expect(watched.getByRole("listitem").first().getByRole("link")).toHaveAttribute("href", "/film/603");
  });

  await test.step("closing a film gives the keyboard focus back to its card", async () => {
    const card = watched.getByRole("link", { name: /The Matrix/ });
    await card.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog").getByRole("heading", { name: "The Matrix" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card).toBeFocused();
  });

  await test.step("refresh both rows", async () => {
    const forYou = page.getByRole("region", { name: "For you" }).getByRole("link");
    const newReleases = page.getByRole("region", { name: "New releases" }).getByRole("link");
    await expect(page.getByText("No picks yet.")).toHaveCount(2);

    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(newReleases).not.toHaveCount(0, { timeout: 40_000 });
    await expect(forYou).toHaveCount(12, { timeout: 40_000 });
    await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();

    const picks = await newReleases.count();
    await page.reload(); // stored, not just shown
    await expect(newReleases).toHaveCount(picks);
    await expect(forYou).toHaveCount(12);
  });
});

test("the Owner saves and dismisses films from a plot search", async ({ page }) => {
  // Vercel says where a request comes from. Gemini explains searches from the US.
  await page.route("http://localhost:3100/**", async (route) =>
    route.continue({ headers: { ...(await route.request().allHeaders()), "x-vercel-ip-country": "US" } }),
  );
  await logIn(page);
  await page.goto("/search");
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await searchPlots(page);
  const results = page.getByRole("region", { name: /films? for/ }).getByRole("listitem");
  const groundhogDay = results.filter({ hasText: "Groundhog Day" });
  const backToTheFuture = results.filter({ hasText: "Back to the Future" });
  await expect(results).toHaveCount(3);
  await expect(page.getByText("Your search goes to Google’s Gemini")).toBeVisible();
  await expect(results.first()).toContainText("Gemini's reason for Film 693134.");
  await expect(results.last()).toContainText("The part of plot 137 that fits best."); // Gemini left it out

  await page.getByRole("button", { name: "Save Groundhog Day to the Watchlist" }).click();
  await expect(groundhogDay.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved Groundhog Day to the Watchlist.")).toBeVisible();

  const dismiss = page.getByRole("button", { name: "Not interested in Back to the Future" });
  await dismiss.click();
  await expect(backToTheFuture).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click(); // the new Undo, not the one for Save
  await expect(backToTheFuture).toHaveCount(1);
  await expect(groundhogDay.getByText("Saved", { exact: true })).toBeVisible();
  await dismiss.click();
  await expect(page.getByText("Back to the Future won't be recommended again.")).toBeVisible(); // stored

  await page.getByRole("checkbox", { name: "Hide watched" }).check();
  await expect(results).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Hide watched" }).uncheck();

  await page.reload();
  await searchPlots(page); // no wait for the Owner
  await expect(results).toHaveCount(2);
  await expect(groundhogDay.getByText("Saved", { exact: true })).toBeVisible();
  await expect(backToTheFuture).toHaveCount(0);

  await expect(page.getByRole("group", { name: /example/ })).toHaveCount(0); // none are prepared yet
  await prepareExamples(page);
  await page.reload();
  await page.getByRole("button", { name: "Heist with a twist ending" }).click();
  await expect(page.getByRole("heading", { name: "2 films for “Heist with a twist ending”" })).toBeVisible();
  await expect(results.first()).toContainText("Gemini's reason for Film 693134.");
  await expect(groundhogDay.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Not now: snooze Groundhog Day for 90 days" }).click();
  await expect(groundhogDay).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(groundhogDay.getByText("Saved", { exact: true })).toBeVisible();
});

test("a Visitor finds films by plot, and then has to wait a minute", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("link", { name: "Plot search" }).click();
  await searchPlots(page);
  await expect(page.getByText("Gemini")).toHaveCount(0); // no country, so no Gemini

  // The Owner saved the first film and dismissed the second, and none of that shows here.
  const results = page.getByRole("region", { name: /^3 films for/ }).getByRole("listitem");
  await expect(results).toHaveCount(3);
  await expect(results.first()).toContainText("Groundhog Day");
  await expect(results.first()).not.toContainText("Saved");
  await expect(results.nth(1)).toContainText("Back to the Future");
  await expect(page.getByRole("button", { name: /^(Save|Mark|Not now|Not interested)/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Hide watched" })).toHaveCount(0);
  await expect(results.first()).toContainText("The part of plot 137 that fits best.");
  await expect(results.first()).not.toContainText("Watched");
  await expect(results.last()).toContainText("Watched");
  await expect(page).toHaveURL(/\/search$/); // the description never gets into the address

  await results.first().getByRole("link", { name: "Groundhog Day", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Groundhog Day" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(page.getByRole("button", { name: /^Search again in \d+ s$/ })).toBeDisabled();
  await page.reload(); // the server holds the limit, not the page
  await searchPlots(page);
  await expect(page.getByRole("status")).toContainText("one search a minute");

  await prepareExamples(page);
  await page.reload();
  await page.getByRole("button", { name: "Heist with a twist ending" }).click(); // no wait for examples
  await expect(page.getByRole("heading", { name: "3 films for “Heist with a twist ending”" })).toBeVisible();
  await expect(results.first()).toContainText("The part of plot 137 that fits best.");
  await expect(page.getByText("Gemini")).toHaveCount(0);
});
