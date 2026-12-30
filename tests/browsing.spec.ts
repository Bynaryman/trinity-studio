import { test, expect } from "@playwright/test";
import { demoPatches, libraryFile, renameData } from "../src/lib/tr-rack";

test("bank and program browsing loads temporary buffers and releases preview notes without writes", async ({
  page,
}) => {
  const programs = demoPatches()
    .slice(0, 3)
    .map((p, i) => ({
      ...p,
      id: `captured-${i}`,
      name: `Captured ${i}`,
      data: renameData(p.data, `Captured ${i}`),
      source: "device" as const,
      bank: i === 0 ? ("A" as const) : ("B" as const),
      slot: i === 2 ? 1 : 0,
    }));
  await page.addInitScript(
    ({ library }) => {
      localStorage.setItem("trinity-studio-library-v1", library);
      let current: number[] = [];
      const sent: number[][] = [];
      (window as unknown as { sent: number[][] }).sent = sent;
      const input = {
        id: "in",
        name: "UMC404HD test IN",
        state: "connected",
        onmidimessage: null as null | ((e: { data: Uint8Array }) => void),
        open: async () => {},
        close: async () => {},
      };
      const output = {
        id: "out",
        name: "UMC404HD test OUT",
        state: "connected",
        open: async () => {},
        close: async () => {},
        send: (data: number[]) => {
          sent.push([...data]);
          if (data[0] !== 0xf0) return;
          if (data[4] === 0x40) current = [...data];
          const reply =
            data[1] === 0x7e
              ? [0xf0, 0x7e, 0, 6, 2, 0x42, 0x3b, 0, 0x20, 0, 0, 0, 0, 0, 0xf7]
              : data[4] === 0x10
                ? current
                : [0xf0, 0x42, 0x30, 0x3b, 0x23, 0xf7];
          setTimeout(
            () => input.onmidimessage?.({ data: Uint8Array.from(reply) }),
            20,
          );
        },
      };
      Object.defineProperty(navigator, "requestMIDIAccess", {
        value: async () => ({
          sysexEnabled: true,
          inputs: new Map([["in", input]]),
          outputs: new Map([["out", output]]),
        }),
      });
    },
    { library: libraryFile(programs) },
  );
  await page.goto("/?demo");
  await page
    .getByRole("button", { name: "Connect TR-Rack", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Enable MIDI access", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Connect & identify TR-Rack", exact: true })
    .click();
  await page.getByRole("button", { name: "BANK B", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Program name" })).toHaveValue(
    "Captured 1",
  );
  await expect(page.locator(".program-meta")).toContainText(
    "Loaded in edit buffer",
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { sent: number[][] }).sent.some(
          (m) => m[0] === 0x90,
        ),
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: /B001 Captured 2/ }).click();
  await expect(page.locator(".program-meta")).toContainText(
    "Loaded in edit buffer",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { sent: number[][] }).sent.filter(
            (m) => m[0] === 0x80,
          ).length,
      ),
    )
    .toBe(2);
  const messages = await page.evaluate(
    () => (window as unknown as { sent: number[][] }).sent,
  );
  expect(messages.filter((m) => m[0] === 0xf0 && m[4] === 0x40)).toHaveLength(
    2,
  );
  expect(messages.filter((m) => m[0] === 0xf0 && m[4] === 0x11)).toHaveLength(
    0,
  );
  expect(messages.filter((m) => m[0] === 0x90)).toHaveLength(2);
  await page.getByLabel("Preview on select", { exact: true }).uncheck();
  await page.getByRole("button", { name: "BANK A", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Program name" })).toHaveValue(
    "Captured 0",
  );
  await page.waitForTimeout(350);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { sent: number[][] }).sent.filter(
          (m) => m[0] === 0xf0 && m[4] === 0x40,
        ).length,
    ),
  ).toBe(2);
});
