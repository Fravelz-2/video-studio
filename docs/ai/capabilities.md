# AI capabilities (ideal)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

| Capability | Inputs | Outputs | Primary phase |
| --- | --- | --- | --- |
| Scene detect | video | markers / cut points | P7 |
| Silence detect | audio | keep ranges → clip list | P2 |
| ASR / captions | audio | `Transcript`, caption clips, SRT | P3 |
| Highlight detect | transcript + audio energy | markers + ranges | P7 |
| Auto-zoom | speech activity + face boxes | zoom keyframes on clip | P6 |
| Auto color | frames | grade effect params | P8 |
| Noise reduce | audio | cleaned wav/aac | P6 |
| Thumbnail | video frames | JPG + optional title card | P4 |
| Copywriting | transcript | title, description, hashtags JSON | P7 |
| B-roll suggest | transcript topics | overlay clip suggestions | P8 |
| Reframe / vertical | video + face | crop rect | P4 |
| Music bed | speech timeline | ducked mix | P6 |

## Design rules

1. Every capability is a **pipeline step** with structured JSON result (see [prompts-and-schemas](prompts-and-schemas.md)).
2. Prefer **local** models for privacy; cloud is opt-in.
3. AI never writes FFmpeg strings in the browser — only project mutations + step options.
4. Show confidence / allow user override (edit captions, move crop).

## Quality bar

- Captions: usable without editing for clear Spanish/English speech.
- Silence: no more than rare mid-word chops (mitigated by padding).
- Highlights: precision over recall — fewer strong clips beat many mediocre ones.
