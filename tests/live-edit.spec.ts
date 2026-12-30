import { test, expect, type Page } from "@playwright/test";
import {
  currentDump,
  demoPatches,
  libraryFile,
  parameters,
  parsePrograms,
  readParameter,
} from "../src/lib/tr-rack";

type Simulation = {
  sent: number[][];
  parameterDelay: number;
  bufferDelay: number;
  holdParameters: boolean;
  parameterReplies: Array<() => void>;
};
const cutoff = parameters(0).find((p) => p.key === "cutoff")!;

async function connect(page: Page) {
  const patches = demoPatches()
    .slice(0, 2)
    .map((p) => ({ ...p, source: "device" as const }));
  await page.addInitScript(
    ({ library, raw }) => {
      localStorage.setItem("trinity-studio-library-v1", library);
      const sim = {
        sent: [] as number[][],
        parameterDelay: 20,
        bufferDelay: 20,
        holdParameters: false,
        parameterReplies: [] as Array<() => void>,
      };
      (window as unknown as { simulation: Simulation }).simulation = sim;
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
          sim.sent.push([...data]);
          if (data[0] !== 0xf0) return;
          if (data[4] === 0x40) buffer = [...data];
          const reply =
            data[1] === 0x7e
              ? [0xf0, 0x7e, 0, 6, 2, 0x42, 0x3b, 0, 0x20, 0, 0, 0, 0, 0, 0xf7]
              : data[4] === 0x10
                ? buffer
                : [0xf0, 0x42, 0x30, 0x3b, 0x23, 0xf7];
          if (data[4] === 0x41 && sim.holdParameters) {
            sim.parameterReplies.push(
              () => input.onmidimessage?.({ data: Uint8Array.from(reply) }),
            );
            return;
          }
          setTimeout(
            () => input.onmidimessage?.({ data: Uint8Array.from(reply) }),
            data[4] === 0x41
              ? sim.parameterDelay
              : data[4] === 0x40
                ? sim.bufferDelay
                : 20,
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
    { library: libraryFile(patches), raw: currentDump(1, patches[0].data) },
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
  await page.getByLabel("Preview on select").uncheck();
}

test("live edits retain the latest knob value while a previous value is awaiting acknowledgment", async ({
  page,
}) => {
  await connect(page);
  const live = page.getByRole("switch", { name: "Live edit" });
  await live.click();
  await expect(live).toHaveAttribute("aria-checked", "true");
  await page.evaluate(() => {
    (
      window as unknown as { simulation: Simulation }
    ).simulation.holdParameters = true;
  });
  const value = page.getByLabel("Cutoff value", { exact: true });
  await value.fill("50");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as { simulation: Simulation }
          ).simulation.sent.filter((m) => m[4] === 0x41).length,
      ),
    )
    .toBe(1);
  await value.fill("51");
  await value.fill("63");
  await expect(value).toHaveValue("63");
  await page.evaluate(
    () =>
      (
        window as unknown as { simulation: Simulation }
      ).simulation.parameterReplies.shift()?.(),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { simulation: Simulation }).simulation.sent
            .filter((m) => m[4] === 0x41)
            .at(-1)?.[11],
      ),
    )
    .toBe(63);
  const changes = await page.evaluate(() =>
    (window as unknown as { simulation: Simulation }).simulation.sent.filter(
      (m) => m[4] === 0x41,
    ),
  );
  expect(changes.map((m) => m[11])).toEqual([50, 63]);
  expect(
    changes.every((m) => m[6] === cutoff.group && m[8] === cutoff.sub),
  ).toBe(true);
  // Off remains clickable even with a parameter ACK outstanding; queued edits are discarded.
  await value.fill("64");
  await live.click();
  await expect(live).toHaveAttribute("aria-checked", "false");
  await page.evaluate(
    () =>
      (
        window as unknown as { simulation: Simulation }
      ).simulation.parameterReplies.shift()?.(),
  );
  await expect(
    page.getByRole("button", { name: "Send to buffer", exact: true }),
  ).toBeEnabled();
  await page.waitForTimeout(150);
  expect(
    await page.evaluate(() =>
      (window as unknown as { simulation: Simulation }).simulation.sent
        .filter((m) => m[4] === 0x41)
        .map((m) => m[11]),
    ),
  ).toEqual([50, 63]);
  expect(
    await page.evaluate(() =>
      (window as unknown as { simulation: Simulation }).simulation.sent.some(
        (m) => m[4] === 0x11,
      ),
    ),
  ).toBe(false);
});

test("cancelling a live synchronization or selecting a different program cannot enable it later", async ({
  page,
}) => {
  await connect(page);
  await page.evaluate(() => {
    (window as unknown as { simulation: Simulation }).simulation.bufferDelay =
      600;
  });
  const live = page.getByRole("switch", { name: "Live edit" });
  await live.click();
  await expect(live).toHaveAttribute("aria-busy", "true");
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { simulation: Simulation }).simulation.sent.some(
          (m) => m[4] === 0x40,
        ),
      ),
    )
    .toBe(true);
  await live.click();
  await expect(live).toHaveAttribute("aria-busy", "false");
  await expect(
    page.getByRole("button", { name: "Send to buffer", exact: true }),
  ).toBeEnabled();
  await expect(live).toHaveAttribute("aria-checked", "false");
  await live.click();
  await expect(live).toHaveAttribute("aria-busy", "true");
  await page.locator(".patch-item").nth(1).click();
  await expect(page.getByRole("textbox", { name: "Program name" })).toHaveValue(
    "Glass Meridian",
  );
  await expect(
    page.getByRole("button", { name: "Send to buffer", exact: true }),
  ).toBeEnabled();
  await expect(live).toHaveAttribute("aria-checked", "false");
  await expect(live).toHaveAttribute("aria-busy", "false");
});

test("edits made during synchronization remain local and cannot be falsely marked live", async ({
  page,
}) => {
  await connect(page);
  await page.evaluate(() => {
    (window as unknown as { simulation: Simulation }).simulation.bufferDelay =
      600;
  });
  const live = page.getByRole("switch", { name: "Live edit" });
  await live.click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { simulation: Simulation }).simulation.sent.some(
          (m) => m[4] === 0x40,
        ),
      ),
    )
    .toBe(true);
  await page.getByLabel("Cutoff value", { exact: true }).fill("72");
  await expect(live).toHaveAttribute("aria-busy", "false");
  await expect(live).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".toast")).toContainText(
    "changed during synchronization",
  );
  await expect(page.getByLabel("Cutoff value", { exact: true })).toHaveValue(
    "72",
  );
  await live.click();
  await expect(live).toHaveAttribute("aria-checked", "true");
  const sent = await page.evaluate(
    () =>
      (window as unknown as { simulation: Simulation }).simulation.sent
        .filter((m) => m[4] === 0x40)
        .at(-1)!,
  );
  expect(readParameter(parsePrograms(sent)[0].data, cutoff)).toBe(72);
});

test("offline live edit opens connection settings instead of presenting a disabled control", async ({
  page,
}) => {
  await page.goto("/?demo");
  await page.getByRole("switch", { name: "Live edit" }).click();
  await expect(page.getByRole("dialog")).toContainText("Connect your TR-Rack");
});
