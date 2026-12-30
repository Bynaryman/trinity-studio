# Contributing to Trinity Studio

Hardware reports, documentation fixes and pull requests are welcome. You can help without owning a rack or writing code.

## Reporting a problem

Search [existing issues](https://github.com/Bynaryman/trinity-studio/issues), then open a bug report with the smallest sequence that reproduces the problem. Include your OS, browser or MIDI host, interface, MIDI channel and rack firmware if known. On an iPad, the exact app that opens the editor matters.

For **Live edit**, the following checks help narrow down the cause. Skip any step that might replace work you want to keep.

1. Select a single or double PCM program on the rack. Connect both MIDI directions and try **Receive**. Does the program name appear?
2. With the received program selected, enable **Live edit**. Does it stay off, stop during synchronization, or reach **ON**? What does the message say?
3. If it reaches **ON**, change oscillator 1's high level on a program that uses it. Play another note at the same velocity. Does the sound change? If you also tried **Send to buffer**, did that work?
4. The MIDI monitor shows the last operation. Report the operation name, any error and whether a reply arrived. A summary is enough.

**No permanent write is needed.** Keep raw MIDI dumps, program names, library exports, device identifiers, private correspondence and credentials out of public issues and pull requests.

## Development

Install dependencies with `npm ci`. Start the local editor with `npm run dev`. For a clean demo session use [the demo URL](http://127.0.0.1:5173/?demo) in a fresh browser profile.

Run the relevant checks before submitting a change.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

The browser suite uses Playwright Chromium by default. To use an installed Edge browser, set `PLAYWRIGHT_CHANNEL=msedge` in your environment. The tests simulate MIDI and audio devices. Optional fixture tests skip when local hardware captures are absent.

Both npm builds copy only the favicon, bundled fonts and their licenses from the public directory. `npm run build` targets the web root in `dist/`. `npm run build:public` targets `/apps/tr-rack/` in `dist-public/`. The development server can load local fixtures from `public/captures/`. Keep that directory private and serve development builds on localhost.

## Where to start

| Area                                          | Source                                   | Useful tests                            |
| --------------------------------------------- | ---------------------------------------- | --------------------------------------- |
| Live edit synchronization and pending changes | [App.tsx](src/App.tsx)                   | [Live edit](tests/live-edit.spec.ts)    |
| MIDI replies, transport, write safeguards     | [midi.ts](src/lib/midi.ts)               | [Simulated rack](src/lib/midi.test.ts)  |
| Packing, program layouts and parameter ranges | [tr-rack.ts](src/lib/tr-rack.ts)         | [Program data](src/lib/tr-rack.test.ts) |
| Chords, releases and sustain                  | [performance.ts](src/lib/performance.ts) | [Playing](tests/performance.spec.ts)    |
| Monitoring and capture                        | [audio.ts](src/lib/audio.ts)             | [Stereo audio](tests/audio.spec.ts)     |
| Effect algorithms                             | [effects.ts](src/lib/effects.ts)         | [Bitfields](src/lib/effects.test.ts)    |

The [protocol notes](docs/PROTOCOL.md) document message formats and hardware observations. The optional Python utilities are independent of the app build. `scripts/midi-probe.py` is a Windows read-only diagnostic for a Behringer interface. `scripts/extract-fx.py` uses PyMuPDF and a separately obtained Korg reference to regenerate the effect metadata.

## Pull requests

Fork the project, create a branch and keep each change focused. Describe the user-visible problem, what you changed and how you checked it. For MIDI changes, prefer a simulated regression test. Preserve unknown program bytes, identity checks, acknowledgment handling, readback verification and backup before writes. Do not commit hardware dumps, third-party manuals or generated builds.

AI-assisted contributions are welcome. Review the diff, explain the change in your own words and flag anything that still needs testing on hardware. By submitting original code you agree to contribute it under the project's MIT license.
