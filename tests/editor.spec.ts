import { test, expect } from "@playwright/test";
import {
  currentDump,
  demoPatches,
  parsePrograms,
  parameters,
  readParameter,
} from "../src/lib/tr-rack";
test("edits parameters, undoes, saves a renamed program and restores it", async ({
  page,
}) => {
  await page.goto("/?demo");
  const cutoff = page.getByRole("slider", { name: "Cutoff", exact: true });
  await expect(cutoff).toHaveAttribute("aria-valuenow", "48");
  await cutoff.focus();
  await cutoff.press("ArrowRight");
  await expect(cutoff).toHaveAttribute("aria-valuenow", "49");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(cutoff).toHaveAttribute("aria-valuenow", "48");
  await page
    .getByRole("textbox", { name: "Program name" })
    .fill("My blue sound");
  await page.getByRole("button", { name: "Save locally", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Program name" })).toHaveValue(
    "My blue sound",
  );
});
test("all instrument pages and library navigation work without a device", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?demo");
  for (const tab of [
    "Oscillators",
    "Filters",
    "Amplifier",
    "Modulation",
    "Effects",
    "Overview",
  ]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await expect(
      page.getByRole("tab", { name: tab, exact: true }),
    ).toHaveAttribute("aria-selected", "true");
  }
  await page.getByRole("button", { name: "Sound library" }).click();
  await expect(
    page.getByRole("heading", { name: "Sound library" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Glass Meridian PCM program" })
    .click();
  await expect(page.getByRole("textbox", { name: "Program name" })).toHaveValue(
    "Glass Meridian",
  );
  await expect(
    page.getByRole("button", { name: "Send to buffer", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Connection settings" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  expect(errors).toEqual([]);
});
test("rejects malformed SysEx without changing the library", async ({
  page,
}) => {
  await page.goto("/?demo");
  await page.locator("input[type=file]").setInputFiles({
    name: "broken.syx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from([0xf0, 0x42, 0x30, 0x3b, 0x40, 0]),
  });
  await expect(page.getByRole("alert")).toContainText("incomplete");
  await expect(page.getByRole("textbox", { name: "Program name" })).toHaveValue(
    "Afterglow",
  );
});
test("desktop and mobile fit their viewport and show editable envelopes", async ({
  page,
}) => {
  for (const size of [
    { width: 1440, height: 1050 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/?demo");
    await page.getByRole("tab", { name: "Amplifier", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Amplitude envelope", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/editor-${size.width}.png`,
      fullPage: true,
    });
  }
});
test("effect algorithms edit locally and enforce DSP capacity", async ({
  page,
}) => {
  await page.goto("/?demo");
  await page.getByRole("tab", { name: "Effects", exact: true }).click();
  await page
    .getByLabel("Effect algorithm", { exact: true })
    .selectOption("4:0");
  await expect(
    page.getByRole("heading", { name: "Piano Body/Damper", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /INSERT 2/ }).click();
  await page
    .getByLabel("Effect algorithm", { exact: true })
    .selectOption("1:0");
  await expect(page.getByRole("alert")).toContainText("four units");
  await expect(
    page.getByLabel("Effect algorithm", { exact: true }),
  ).toHaveValue("off");
});
test("connects, receives, auditions and sends a live change with simulated MIDI", async ({
  page,
}) => {
  const raw = currentDump(1, demoPatches()[0].data);
  await page.addInitScript(
    ({ raw }) => {
      let current = [...raw];
      const sent: number[][] = [];
      (window as unknown as { sent: number[][] }).sent = sent;
      const input = {
        id: "in",
        name: "Simulated Behringer IN",
        state: "connected",
        onmidimessage: null as null | ((e: { data: Uint8Array }) => void),
        open: async () => {},
        close: async () => {},
      };
      const output = {
        id: "out",
        name: "Simulated Behringer OUT",
        state: "connected",
        open: async () => {},
        close: async () => {},
        send: (data: number[]) => {
          sent.push([...data]);
          if (data[0] !== 0xf0) return;
          if (
            data[4] === 0x40 &&
            !(window as unknown as { ignoreBuffer?: boolean }).ignoreBuffer
          )
            current = [...data];
          const reply =
            data[1] === 0x7e
              ? [0xf0, 0x7e, 0, 6, 2, 0x42, 0x3b, 0, 0x20, 0, 0, 0, 0, 0, 0xf7]
              : data[4] === 0x10
                ? current
                : [
                    0xf0,
                    0x42,
                    0x30,
                    0x3b,
                    data[4] === 0x11 ? 0x21 : 0x23,
                    0xf7,
                  ];
          setTimeout(
            () => input.onmidimessage?.({ data: Uint8Array.from(reply) }),
            10,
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
    { raw },
  );
  await page.goto("/?demo");
  await page
    .getByRole("button", { name: "Connect TR-Rack", exact: true })
    .click();
  await page.getByRole("button", { name: "Enable MIDI access" }).click();
  await page.getByLabel("MIDI input", { exact: false }).selectOption("in");
  await page.getByLabel("MIDI output", { exact: false }).selectOption("out");
  await page
    .getByRole("button", { name: "Connect & identify TR-Rack" })
    .click();
  await expect(
    page.getByRole("button", { name: "TR-Rack connected" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Receive", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Send to buffer", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("Cutoff value", { exact: true }).fill("31");
  await page.getByRole("switch", { name: "Live edit" }).click();
  await expect(page.getByRole("switch", { name: "Live edit" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const cutoff = page.getByRole("slider", { name: "Cutoff", exact: true });
  await cutoff.focus();
  await cutoff.press("ArrowRight");
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { sent: number[][] }).sent.some(
          (m) => m[4] === 0x41,
        ),
      ),
    )
    .toBe(true);
  const sentBuffer = await page.evaluate(
    () =>
      (window as unknown as { sent: number[][] }).sent.find(
        (m) => m[0] === 0xf0 && m[4] === 0x40,
      )!,
  );
  expect(
    readParameter(
      parsePrograms(sentBuffer)[0].data,
      parameters(0).find((p) => p.key === "cutoff")!,
    ),
  ).toBe(31);
  await expect(
    page.getByRole("button", { name: "Send to buffer", exact: true }),
  ).toBeEnabled();
  await page.getByRole("switch", { name: "Live edit" }).click();
  await page.evaluate(() => {
    (window as unknown as { ignoreBuffer: boolean }).ignoreBuffer = true;
  });
  await page.getByLabel("Cutoff value", { exact: true }).fill("42");
  await page
    .getByRole("button", { name: "Send to buffer", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("buffer differs");
  await expect(page.getByRole("switch", { name: "Live edit" })).toBeEnabled();
  await expect(page.getByRole("switch", { name: "Live edit" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await page.getByRole("switch", { name: "Live edit" }).click();
  await expect(page.getByRole("alert")).toContainText("buffer differs");
  await expect(page.getByRole("switch", { name: "Live edit" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(page.getByLabel("Cutoff value", { exact: true })).toHaveValue(
    "42",
  );
  expect(
    await page.evaluate(() =>
      (window as unknown as { sent: number[][] }).sent.some(
        (m) => m[4] === 0x11,
      ),
    ),
  ).toBe(false);
});
