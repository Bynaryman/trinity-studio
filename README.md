# Trinity Studio

**A free browser editor and librarian for the Korg TR-Rack.** Built by [Louis Ledoux / Binaryman](https://bynaryman.github.io/) to make it easier to program my own rack.

[Open the editor](https://bynaryman.github.io/apps/tr-rack/) · [Quick start](https://bynaryman.github.io/apps/) · [Report a bug](https://github.com/Bynaryman/trinity-studio/issues/new/choose) · [Contribute](CONTRIBUTING.md)

[![Trinity Studio showing oscillators, filters, an amplitude envelope and a playable keyboard](https://bynaryman.github.io/assets/img/apps/tr-rack.png)](https://bynaryman.github.io/apps/tr-rack/)

## What you can do

- Edit PCM oscillators, pitch, filters, envelopes, LFOs, modulation and effects.
- Play chords from a QWERTY or AZERTY keyboard, or use the on-screen piano. Hold **Space** for sustain and press **Esc** for panic.
- Receive programs and banks, organize a local library, and import or export SysEx files.
- Audition sounds in the temporary edit buffer. Monitor stereo audio through your interface or in the browser.

This public beta supports **TR-Rack single and double PCM programs**. Combinations, Multi setups, drum-kit key editing, PCG files and other Trinity models are outside the current scope. The rack generates the sound. Without hardware, the demo programs and test tone let you explore the controls.

## Connect your rack

1. Use a browser with **Web MIDI and SysEx** support. Connect the interface's MIDI OUT to the TR-Rack's IN and the rack's OUT to the interface's IN. Enable System Exclusive on the rack.
2. Choose **Connect TR-Rack**, allow MIDI access, select both ports and match the Global MIDI channel. Identify the rack.
3. Choose a PCM program on the rack and click **Receive**. The built-in examples are for offline exploration only.
4. Save any unsaved rack edits before previewing sounds. **Send to buffer**, **Preview on select** and **Live edit** can replace the temporary edit buffer. Only **Write to rack** targets a stored program. Back up your work before using it.
5. For browser monitoring, connect the rack's L/R outputs to a stereo input pair, choose **Enable audio**, allow audio access and select the input and listening output. Direct monitoring works independently.

**Live edit** sends the selected program and reads it back before enabling parameter changes. Wait for the switch to show **ON**, then change a control such as cutoff and play another note. Selecting another program, renaming or editing effects turns Live edit off. Use **Send to buffer** or enable Live edit again to apply those changes.

**Save locally** stores the library in this browser on this site. Use **Export library** to move between browsers or between localhost and the hosted version. The editor does not upload your programs or record your audio.

## Run locally

Use Node.js 22.12+ or 24 and npm. No MIDI device is required to develop or run the tests.

```sh
git clone https://github.com/Bynaryman/trinity-studio.git
cd trinity-studio
npm ci
npm run dev
```

Open [localhost](http://127.0.0.1:5173/). See [Contributing](CONTRIBUTING.md) for running browser tests, building the app and working on Live edit.

## How this project is built

I built Trinity Studio with extensive AI coding assistance and tested it on my TR-Rack. Hardware reports, focused code reviews and small fixes are especially welcome. Please say which behavior you observed on a real rack and which you tested with simulated MIDI.

See the [protocol notes](docs/PROTOCOL.md) for message layouts, references, and the limits of hardware testing. This is an independent project with no affiliation with Korg or Sound Quest.

## License

The project's original code and documentation are available under the [MIT License](LICENSE). The bundled [Sora](public/fonts/Sora-OFL.txt) and [VT323](public/fonts/VT323-OFL.txt) fonts retain their SIL Open Font licenses. Third-party dependencies retain their own licenses. Korg manuals, sound libraries and hardware captures are not distributed here.
