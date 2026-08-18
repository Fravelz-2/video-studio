# Prompts and structured schemas

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

All LLM/tool outputs must validate against JSON schemas before mutating a `Project`.

## Copywriting

**Input:** `{ language, fullText, platform: "youtube_shorts" | "tiktok" | "reels", tone }`

**Output schema:**

```json
{
  "type": "object",
  "required": ["title", "description", "hashtags"],
  "properties": {
    "title": { "type": "string", "maxLength": 100 },
    "description": { "type": "string", "maxLength": 2000 },
    "hashtags": {
      "type": "array",
      "items": { "type": "string" },
      "maxItems": 15
    },
    "chapters": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["startSec", "label"],
        "properties": {
          "startSec": { "type": "number" },
          "label": { "type": "string" }
        }
      }
    }
  }
}
```

**Prompt sketch:** You are an editor assistant. Given a transcript, propose a scroll-stopping short-form title, a short description, and hashtags. Return JSON only matching the schema. Language must match `language`.

## Highlight detect

**Output:**

```json
{
  "type": "object",
  "required": ["highlights"],
  "properties": {
    "highlights": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["start", "end", "score", "reason"],
        "properties": {
          "start": { "type": "number" },
          "end": { "type": "number" },
          "score": { "type": "number", "minimum": 0, "maximum": 1 },
          "reason": { "type": "string" }
        }
      }
    }
  }
}
```

## B-roll suggest

**Output:** `{ "cues": [ { "start", "end", "query", "rationale" } ] }`

## Caption style pack (non-LLM)

Stored as config JSON, not free-form model output:

```json
{
  "fontFamily": "Montserrat",
  "fontSize": 64,
  "position": "bottom",
  "highlightWord": true,
  "strokePx": 4
}
```

## Validation

- Use Zod schemas in `packages/core` mirroring these docs.
- On validation failure: step fails with `error: schema_validation`; do not partial-apply.
