# TR-Rack protocol notes

## Primary sources and reference repositories

- Korg, **TR-Rack MIDI Implementation, 25 December 1997**. A copy distributed with the reference project: https://github.com/dave-billin/Toluene/blob/master/doc/TR-Rack_MIDI-implementation.pdf
- Korg, **TR-Rack Effect Guide**: https://github.com/dave-billin/Toluene/blob/master/doc/TR_RACK_Effect-Guide.pdf
- Korg, **Trinity Effects MIDI System Exclusive**: https://www.korg.com/us/support/download/manual/1/213/3298/
- Korg, **Trinity_FX.pdf** (packed algorithm parameter fields): https://cdn.korg.com/us/support/download/files/f911fe327cfcdd5a1a23e1b5fe92d4c5.pdf
- Korg, **Trinity Parameter Guide**, original MIDI appendix: https://cdn.korg.com/us/support/download/files/9fe6a3a9b96049836a511cc44c1f9077.pdf
- Korg, **Trinity V3 MIDI Implementation**, common effect block structure: https://www.korg.com/us/support/download/manual/1/213/2730/
- Web MIDI specification: https://www.w3.org/TR/webmidi/
- Reference editor: https://github.com/dave-billin/Toluene (inspected commit `dbbb2d0144d7e436349a36b54a6275de32b55446`). No code reused.
- Reference librarian: https://github.com/DaBlick/PCG-Tools. No code reused.
- Visual direction reference: https://www.korg.com/us/products/software/kc_trinity/ — original artwork and GUI code were not copied.

Manuals and research checkouts are kept out of this repository's tracked files. The application does not include MIDI Quest binaries, code, graphics, license mechanisms or device definitions.

## Messages

All values below are hexadecimal. `g` is the zero-based global MIDI channel; the UI presents channels 1–16.

| Operation | Message |
|---|---|
| Device inquiry | `F0 7E g 06 01 F7` |
| Current PCM program request | `F0 42 3g 3B 10 00 F7` |
| One bank request | `F0 42 3g 3B 1C (10 + bank) 00 00 F7` |
| One stored program request | `F0 42 3g 3B 1C (20 + bank) slot 00 F7` |
| Enter Program Edit | `F0 42 3g 3B 4E 03 00 F7` |
| Parameter change | `F0 42 3g 3B 41 03 group 00 sub 00 valueMSB valueLSB F7` |
| Current PCM program dump | `F0 42 3g 3B 40 00 [packed data] F7` |
| Write current buffer to memory | `F0 42 3g 3B 11 bank slot F7` |
| Processing complete | `F0 42 3g 3B 23 F7` |
| Write complete | `F0 42 3g 3B 21 F7` |

The universal identity reply must contain manufacturer `42`, family `3B 00`, and TR-Rack member code `20 00`. Another Trinity-family model is rejected by this hardware-targeted release.

Parameter values use two 7-bit bytes, MSB first. Negative values are 14-bit two's complement. Parameter group and sub-ID each have a following zero byte; they are not a generic 14-bit contiguous address.

Raw PCM programs contain **433 bytes**. Seven source bytes become one high-bit mask followed by seven low-seven-bit bytes. Source byte zero's high bit occupies bit zero of the mask. The final partial group follows the same rule. A current program uses 495 packed data bytes and **502 complete SysEx bytes**. A 128-program bank uses 55,424 decoded bytes and **63,352 complete SysEx bytes**. MIDI real-time bytes are ignored during `.syx` file parsing.

The second oscillator's block starts 137 bytes after the first. Oscillator group `01` uses a sub-ID shift of ten, except the velocity split's shift of one. Other oscillator-specific groups are increased by two. Parameter setters preserve adjacent bitfields and all unmapped data.

## Effects

The program holds four 22-byte insert blocks beginning at offset 305 and a 40-byte master section beginning at 393. Normal single/double programs use the first three insert blocks; the fourth is preserved. Each insert has 16 packed algorithm bytes followed by a type/enable byte, a size byte, and four output-routing bytes. The two master blocks start at 393 and 412, followed by two master EQ bytes. The common structure was cross-checked against the V3 description and the actual `Alto Sax` capture. Slot types and all exposed fields in that capture decode into valid documented ranges. Write behavior still requires hardware validation.

The algorithm metadata generator retains byte/bit fragments in document order, with the first fragment carrying the most significant bits. It rejects inconsistent widths and limits. Source typos and incomplete definitions are left uneditable instead of inventing values. The effect editor uses full-program-buffer transfers, not inferred algorithm-specific live parameter sub-IDs.

## Transaction behavior

Only one SysEx request is active at once. Mode changes and buffer loads wait for `23`; a load then requests `10` and compares all 433 returned bytes against the sent snapshot. A mismatch reports changed parameter values and prevents both a success indication and any subsequent permanent write. Writes wait for `21`. Error replies `22`, `24`, `26` reject the operation. Regular requests time out after four seconds; a full bank allows 45 seconds. Live changes are coalesced and sent sequentially. No automatic retries are made after a failed write.

Before a permanent write: request the destination, validate its entire program, save a backup, enter edit mode, send the full selected program, wait for ACK, verify the current buffer by readback, request the destination write, and wait for write-completed ACK. A failed backup prevents subsequent hardware mutations. A disconnected input/output cancels pending requests.

## Hardware validation

On a TR-Rack connected through a Behringer UMC404HD, the identity reply,
current-program request and four bank reads were verified. Full-buffer sends
and individual oscillator level and amplitude attack changes were checked by
reading the program back. The original edit buffer was restored byte for byte.

During one test, a load received an acknowledgment but the returned program
differed from the requested one. The editor now checks all 433 bytes before
enabling Live edit or proceeding to a permanent write. Please preserve this
check when investigating transport failures.

Stereo line capture and note response were verified on Windows. The driver
exposed inputs 3 and 4 as their own stereo device. Other interfaces can expose
different port layouts. Permanent writes are covered by simulated responses.
They are unnecessary for reproducing Live edit problems.

Audio API references: [MediaStream audio source](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamAudioSourceNode), [capture constraints and settings](https://developer.mozilla.org/en-US/docs/Web/API/Media_Capture_and_Streams_API/Constraints), and [AudioContext output selection](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/setSinkId).
