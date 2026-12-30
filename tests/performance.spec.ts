import { test, expect, type Page } from "@playwright/test";
import { currentDump, demoPatches, libraryFile } from "../src/lib/tr-rack";

async function connect(page: Page) {
  const patch = { ...demoPatches()[0], source: "device" as const };
  await page.addInitScript(
    ({ raw, library }) => {
      localStorage.setItem("trinity-studio-library-v1", library);
      const sent: number[][] = [];
      (window as unknown as { sent: number[][] }).sent = sent;
      let buffer = raw;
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
        send(data: number[]) {
          sent.push([...data]);
          if (data[0] !== 0xf0) return;
          if (data[4] === 0x40) buffer = [...data];
          const reply =
            data[1] === 0x7e
              ? [0xf0, 0x7e, 0, 6, 2, 0x42, 0x3b, 0, 0x20, 0, 0, 0, 0, 0, 0xf7]
              : data[4] === 0x10
                ? buffer
                : [0xf0, 0x42, 0x30, 0x3b, 0x23, 0xf7];
          setTimeout(
            () => input.onmidimessage?.({ data: Uint8Array.from(reply) }),
            data[4] === 0x41 ? 600 : 10,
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
    { raw: currentDump(1, patch.data), library: libraryFile([patch]) },
  );
  await page.goto("/?demo");
  await page
    .getByRole("button", { name: "Connect TR-Rack", exact: true })
    .click();
  await page.getByRole("button", { name: "Enable MIDI access" }).click();
  await page
    .getByRole("button", { name: "Connect & identify TR-Rack" })
    .click();
  await expect(
    page.getByRole("button", { name: "TR-Rack connected" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await page.evaluate(() => {
    (window as unknown as { sent: number[][] }).sent.length = 0;
  });
}
async function notes(page: Page, status: number) {
  return page.evaluate(
    (status) =>
      (window as unknown as { sent: number[][] }).sent.filter(
        (m) => m[0] === status,
      ),
    status,
  );
}

test("chords survive velocity and octave changes, and each physical key releases its original note", async ({
  page,
}) => {
  await connect(page);
  await page.keyboard.down("KeyA");
  await page.keyboard.down("KeyD");
  await page.keyboard.down("KeyG");
  expect((await notes(page, 0x90)).map((m) => m[1])).toEqual([48, 52, 55]);
  await expect(page.locator(".piano-key.pressed")).toHaveCount(3);
  await page.getByLabel("Keyboard velocity").focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Octave up" }).click();
  expect(await notes(page, 0x80)).toHaveLength(0);
  await page.keyboard.up("KeyD");
  await page.keyboard.up("KeyA");
  await page.keyboard.up("KeyG");
  expect((await notes(page, 0x80)).map((m) => m[1])).toEqual([52, 48, 55]);
  expect((await notes(page, 0xb0)).some((m) => m[1] === 120)).toBe(false);
});

test("sustain, physical AZERTY positions and blur cleanup work without cutting normal release tails", async ({
  page,
}) => {
  await connect(page);
  await page.getByLabel("Computer keyboard layout").selectOption("azerty");
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await page.evaluate(() => {
    const repeats: boolean[] = [];
    (window as unknown as { repeats: boolean[] }).repeats = repeats;
    window.addEventListener("keydown", (event) => {
      if (event.repeat) repeats.push(event.defaultPrevented);
    });
  });
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.down("KeyA");
  await page.keyboard.down("KeyA");
  expect(
    await page.evaluate(
      () => (window as unknown as { repeats: boolean[] }).repeats,
    ),
  ).toEqual([true, true]);
  await page.keyboard.up("KeyA");
  await expect(page.locator(".piano-key.sustained")).toHaveCount(1);
  expect((await notes(page, 0x80)).map((m) => m[1])).toEqual([48]);
  await page.keyboard.up("Space");
  await expect(page.locator(".piano-key.sustained")).toHaveCount(0);
  expect(
    (await notes(page, 0xb0)).filter((m) => m[1] === 64).map((m) => m[2]),
  ).toEqual([127, 0]);
  await page.keyboard.down("KeyD");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.locator(".piano-key.pressed")).toHaveCount(0);
  expect((await notes(page, 0x80)).at(-1)?.[1]).toBe(52);
  await page.keyboard.up("KeyD");
  await page.getByRole("textbox", { name: "Program name" }).fill("Typing keys");
  expect(await notes(page, 0x90)).toHaveLength(2);
});

test("live MIDI parameter transfers do not swallow note-on or note-off events", async ({
  page,
}) => {
  await connect(page);
  const live = page.getByRole("switch", { name: "Live edit" });
  await live.click();
  await expect(live).toHaveAttribute("aria-checked", "true");
  await page.getByLabel("Cutoff value", { exact: true }).fill("51");
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { sent: number[][] }).sent.some(
          (m) => m[4] === 0x41,
        ),
      ),
    )
    .toBe(true);
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await page.keyboard.down("KeyA");
  await page.keyboard.up("KeyA");
  expect(await notes(page, 0x90)).toContainEqual([0x90, 48, 90]);
  expect(await notes(page, 0x80)).toContainEqual([0x80, 48, 0]);
});

test("pointer glide releases each previous note and cannot release a keyboard-owned note", async ({
  page,
}) => {
  await connect(page);
  await page.keyboard.down("KeyA");
  const c = await page
    .getByRole("button", { name: "Note C3", exact: true })
    .boundingBox();
  const d = await page
    .getByRole("button", { name: "Note D3", exact: true })
    .boundingBox();
  await page.mouse.move(c!.x + c!.width / 2, c!.y + c!.height - 5);
  await page.mouse.down();
  await page.mouse.move(d!.x + d!.width / 2, d!.y + d!.height - 5);
  await page.mouse.up();
  expect((await notes(page, 0x90)).map((m) => m[1])).toEqual([48, 50]);
  expect((await notes(page, 0x80)).map((m) => m[1])).toEqual([50]);
  await page.keyboard.up("KeyA");
  expect((await notes(page, 0x80)).map((m) => m[1])).toEqual([50, 48]);
});

test("release timing is editable by graph handle, keyboard and drag", async ({
  page,
}) => {
  await page.goto("/?demo");
  await page.getByRole("tab", { name: "Amplifier", exact: true }).click();
  const handle = page.getByRole("slider", {
    name: "amp Release envelope time",
    exact: true,
  });
  await handle.focus();
  const initial = Number(await handle.getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", String(initial + 1));
  const box = await handle.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + 35, box!.y + box!.height / 2);
  await page.mouse.up();
  expect(Number(await handle.getAttribute("aria-valuenow"))).toBeGreaterThan(
    initial + 1,
  );
  await expect(page.getByLabel("Release value", { exact: true })).toHaveValue(
    (await handle.getAttribute("aria-valuenow")) as string,
  );
});
