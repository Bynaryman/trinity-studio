import { test, expect } from "@playwright/test";

test("routes a stereo stream, meters both channels before volume, mutes and releases input", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      constraints: null as MediaStreamConstraints | null,
      output: "",
      stops: 0,
    };
    (window as unknown as { audioTest: typeof state }).audioTest = state;
    const devices = [
      {
        kind: "audioinput",
        deviceId: "in12",
        label: "IN 1-2 (BEHRINGER UMC 404HD)",
      },
      {
        kind: "audioinput",
        deviceId: "in34",
        label: "IN 3-4 (BEHRINGER UMC 404HD)",
      },
      {
        kind: "audiooutput",
        deviceId: "out12",
        label: "OUT 1-2 (BEHRINGER UMC 404HD)",
      },
    ];
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => devices,
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async (constraints: MediaStreamConstraints) => {
        state.constraints = constraints;
        const ctx = new AudioContext();
        await ctx.resume();
        const destination = ctx.createMediaStreamDestination(),
          merger = ctx.createChannelMerger(2);
        [0, 1].forEach((channel) => {
          const osc = ctx.createOscillator(),
            gain = ctx.createGain();
          osc.frequency.value = channel ? 440 : 220;
          gain.gain.value = channel ? 0.08 : 0.18;
          osc.connect(gain);
          gain.connect(merger, 0, channel);
          osc.start();
        });
        merger.connect(destination);
        const track = destination.stream.getAudioTracks()[0],
          stop = track.stop.bind(track);
        track.stop = () => {
          state.stops++;
          stop();
          void ctx.close();
        };
        return destination.stream;
      },
    });
    Object.defineProperty(AudioContext.prototype, "setSinkId", {
      value: async (id: string) => {
        state.output = id;
      },
    });
  });
  await page.goto("/?demo");
  // Test the real audio graph without playing generated test tones through the user's speakers.
  await page
    .getByRole("slider", { name: "Audio monitor volume", exact: true })
    .fill("0");
  await page
    .getByRole("button", { name: "Audio settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Enable audio access", exact: true })
    .click();
  await expect(page.getByLabel("Audio input", { exact: true })).toHaveValue(
    "in34",
  );
  await expect(
    page.getByLabel("Listening output", { exact: true }),
  ).toHaveValue("out12");
  await page
    .getByRole("button", { name: "Start monitoring", exact: true })
    .click();
  await expect(page.locator(".audio-status.active")).toContainText("IN 3–4");
  await expect
    .poll(async () =>
      Number(
        await page
          .getByRole("meter", { name: "Left input level" })
          .getAttribute("aria-valuenow"),
      ),
    )
    .toBeGreaterThan(-20);
  await expect
    .poll(async () =>
      Number(
        await page
          .getByRole("meter", { name: "Right input level" })
          .getAttribute("aria-valuenow"),
      ),
    )
    .toBeGreaterThan(-28);
  const levels = await page
    .getByRole("meter")
    .evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute("aria-valuenow"))),
    );
  expect(levels[0] - levels[1]).toBeGreaterThan(4);
  await page
    .getByRole("button", { name: "Mute audio monitor", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Unmute audio monitor" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("meter", { name: "Left input level" }),
  ).not.toHaveAttribute("aria-valuenow", "-60");
  await page
    .getByRole("button", { name: "Audio settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Stop monitoring", exact: true })
    .click();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await expect(page.locator(".audio-status")).toContainText("ENABLE AUDIO");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { audioTest: { stops: number } }).audioTest
            .stops,
      ),
    )
    .toBe(1);
  const state = await page.evaluate(
    () =>
      (
        window as unknown as {
          audioTest: {
            constraints: { audio: MediaTrackConstraints };
            output: string;
          };
        }
      ).audioTest,
  );
  expect(state.output).toBe("out12");
  expect(state.constraints.audio.deviceId).toEqual({ exact: "in34" });
  expect(state.constraints.audio).toMatchObject({
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { exact: 2 },
  });
});

test("permission failure keeps monitoring off and explains how to recover", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [],
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        throw new DOMException("Denied", "NotAllowedError");
      },
    });
  });
  await page.goto("/?demo");
  await page
    .getByRole("button", { name: "Audio settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Enable audio access", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Allow microphone / audio access",
  );
  await expect(
    page.getByRole("button", { name: "Start monitoring", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".audio-status.active")).toHaveCount(0);
});
