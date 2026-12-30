import { test, expect } from "@playwright/test";

test("workspace grips resize panels, sidebar and piano, persist and reset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto("/?demo");
  await expect(page.locator(".breadcrumb")).toContainText(
    "Korg Trinity / TR-Rack",
  );
  await expect(page.locator(".creator-credit")).toContainText(
    "Binaryman · Louis Ledoux",
  );
  const drag = async (label: string, dx: number, dy: number) => {
    const grip = page.getByRole("button", { name: label, exact: true });
    await grip.scrollIntoViewIfNeeded();
    const box = (await grip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width / 2 + dx,
      box.y + box.height / 2 + dy,
      { steps: 8 },
    );
    await page.mouse.up();
  };
  await drag("Resize program sidebar", 65, 0);
  expect((await page.locator(".sidebar").boundingBox())!.width).toBeCloseTo(
    293,
    0,
  );
  await drag("Resize piano height", 0, -45);
  expect((await page.locator(".piano").boundingBox())!.height).toBeCloseTo(
    111,
    0,
  );
  const panel = page.locator(".panel").filter({
    has: page.getByRole("heading", { name: "Oscillator 1", exact: true }),
  });
  const before = (await panel.boundingBox())!;
  await drag("Resize Oscillator 1 panel", -45, 35);
  const after = (await panel.boundingBox())!;
  expect(after.width).toBeLessThan(before.width - 30);
  expect(after.height).toBeGreaterThanOrEqual(before.height + 30);
  await page.reload();
  expect((await page.locator(".sidebar").boundingBox())!.width).toBeCloseTo(
    293,
    0,
  );
  expect((await page.locator(".piano").boundingBox())!.height).toBeCloseTo(
    111,
    0,
  );
  await expect(panel).toHaveClass(/panel-resized/);
  await page.getByRole("button", { name: "Reset workspace layout" }).click();
  expect((await page.locator(".sidebar").boundingBox())!.width).toBeCloseTo(
    228,
    0,
  );
  expect((await page.locator(".piano").boundingBox())!.height).toBeCloseTo(
    66,
    0,
  );
  await expect(panel).not.toHaveClass(/panel-resized/);
  await page.getByRole("button", { name: "Resize piano height" }).focus();
  await page.keyboard.press("ArrowUp");
  expect((await page.locator(".piano").boundingBox())!.height).toBeCloseTo(
    76,
    0,
  );
  await page.keyboard.press("Home");
  expect((await page.locator(".piano").boundingBox())!.height).toBeCloseTo(
    66,
    0,
  );
});

test("saved desktop sizes adapt to mobile without hiding the creator credit", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "trinity-workspace-layout-v1",
      JSON.stringify({
        sidebar: 400,
        keyboard: 200,
        panels: { "Amplitude envelope": { width: 95, height: 900 } },
      }),
    ),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo");
  await expect(page.locator(".breadcrumb")).toBeVisible();
  await expect(page.locator(".creator-credit")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  expect((await page.locator(".piano").boundingBox())!.height).toBe(66);
});
