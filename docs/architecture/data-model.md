# Data model

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Logical entities. Physical tables mirror these via Prisma; JSON columns hold nested timeline structures when convenient in early phases.

## Entity relationship

```text
User 1──* Asset / Project / Job / Template / Transcript   (ownerId, plan: free|pro)
Asset 1──* Clip
Project 1──* Track 1──* Clip
Project 1──* Marker
Project 1──0..1 Transcript
Project 1──* Job
Job 1──* JobStep
PipelineDefinition (code/config) ── instantiated as Job.payload.steps
```

## Asset

Source media on disk.

| Field | Type | Notes |
| --- | --- | --- |
| id | string (ulid/cuid) | |
| kind | `video` \| `audio` \| `image` | |
| originalName | string | |
| storagePath | string | relative to `storage/` |
| mimeType | string | |
| bytes | number | |
| durationSec | number \| null | from ffprobe |
| width / height | number \| null | |
| fps | number \| null | |
| checksum | string \| null | optional sha256 |
| createdAt | datetime | |

## Project

Editable composition.

| Field | Type | Notes |
| --- | --- | --- |
| id | string | |
| name | string | |
| fps | number | default 30 |
| width / height | number | composition size |
| tracks | Track[] | ordered |
| assets | Record<id, AssetRef> | denormalized refs |
| markers | Marker[] | |
| transcriptId | string \| null | |
| createdAt / updatedAt | datetime | |

## Track

| Field | Type |
| --- | --- |
| id | string |
| type | `video` \| `audio` \| `caption` \| `overlay` |
| name | string |
| muted / locked / hidden | boolean |
| clips | Clip[] |

## Clip

| Field | Type | Notes |
| --- | --- | --- |
| id | string | |
| assetId | string | |
| start | number | timeline seconds |
| duration | number | timeline seconds |
| in | number | source in |
| out | number | source out |
| transform | Transform | base position, scale, crop (overridden by animation tracks) |
| effects | Effect[] | speed, opacity, audio gain; legacy `zoom` migrated on load |
| animation | KeyframeTrack[]? | per-property keyframes (local clip time) |
| label | string \| null | |

## Marker

| Field | Type |
| --- | --- |
| id | string |
| time | number |
| label | string |
| color | string |
| kind | `manual` \| `highlight` \| `scene` |

## Transcript

| Field | Type |
| --- | --- |
| id | string |
| ownerId | string |
| projectId | string |
| language | string |
| words | TranscriptWord[] |
| fullText | string |

`TranscriptWord`: `{ id, start, end, text, confidence? }`

## Job

| Field | Type |
| --- | --- |
| id | string |
| projectId | string |
| type | `pipeline` \| `export` \| `probe` \| `transcribe` |
| status | `queued` \| `running` \| `completed` \| `failed` \| `cancelled` |
| progress | number 0–100 |
| payload | JSON | preset id, steps, options |
| result | JSON \| null | artifact paths, stats |
| error | string \| null | |
| createdAt / startedAt / finishedAt | datetime |

## JobStep

| Field | Type |
| --- | --- |
| id | string |
| jobId | string |
| key | PipelineStepKey |
| status | same as job |
| progress | number |
| log | string | truncated |
| result | JSON \| null |

## Storage layout

```text
storage/
  uploads/{assetId}/source.ext
  exports/{jobId}/output.mp4
  exports/{jobId}/captions.srt
  thumbs/{jobId}/cover.jpg
  tmp/{jobId}/...
  logs/jobs.jsonl
```

Media binaries are gitignored; empty `.gitkeep` files keep folders in git.
