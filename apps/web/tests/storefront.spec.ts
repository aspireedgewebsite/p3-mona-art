import { expect, test } from "@playwright/test";

test("the homepage and gallery are usable at the project viewport", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Art That Speaks.*Beyond Words/,
  );
  const hero = page.getByRole("img", {
    name: "Framed oil painting of a woman among roses",
  });
  await expect(hero).toBeVisible();
  await expect
    .poll(() =>
      hero.evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
  if (isMobile) {
    const menu = page.getByRole("button", { name: "Open menu" });
    await menu.click();
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Gallery" })
      .click();
  } else {
    await page.getByRole("link", { name: "Explore Artwork" }).click();
  }
  await expect(
    page.getByRole("heading", { name: "The Gallery" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filter artwork" }),
  ).toBeVisible();
});

test("commission form retains details when navigating between steps", async ({
  page,
}) => {
  await page.goto("/commission?reference=Sample%20Art");
  await expect(
    page.getByRole("heading", { name: "Artwork type" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Request title")).toHaveValue(
    "Inspired by Sample Art",
  );
  await page
    .getByLabel("Detailed description")
    .fill("A landscape with a quiet river at dusk.");
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Detailed description")).toHaveValue(
    "A landscape with a quiet river at dusk.",
  );
});
