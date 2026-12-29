import { expect, test } from "@playwright/test";

test("the Owner logs in, adds a film from search and refreshes the recommendations", async ({ page }) => {
  await test.step("log in", async () => {
    const login = await page.request.post("/api/auth/sign-in/email", {
      data: { email: "owner@e2e.test", password: process.env.E2E_PASSWORD },
    });
    expect(login.status()).toBe(200);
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

test("a Visitor finds films by plot, and then has to wait a minute", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("link", { name: "Plot search" }).click();
  const field = page.getByRole("textbox", { name: "Describe the plot" });
  await field.fill("someone relives the same day");
  await page.getByRole("button", { name: "Search", exact: true }).click();

  const results = page.getByRole("region", { name: /^2 films for/ }).getByRole("listitem");
  await expect(results).toHaveCount(2);
  await expect(results.first()).toContainText("Groundhog Day"); // fetched from TMDB and stored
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
  await field.fill("someone relives the same day");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("one search a minute");
});
