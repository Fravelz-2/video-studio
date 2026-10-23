# Firebase Auth for Video Studio (cloud login)

## Status

Accepted — implemented 2026-08-15.

## Context

Vercel production had no Supabase env; Google login failed. Prefer Firebase Auth over creating a Supabase Auth project.

## Decision

- **Auth:** Firebase Auth (Google) via popup + httpOnly cookie with Firebase ID token.
- **Verify:** `jose` + Google JWKS (no Admin SDK / service account).
- **Data:** Unchanged Prisma/`User` (Firebase UID as `User.id`).
- **Machine:** `STUDIO_API_TOKEN` unchanged for n8n/MCP.
- **Project:** Firebase `video-studio-ria`.

## Consequences

- Supabase SSR clients unused for auth paths.
- ID tokens expire ~1h; `FirebaseSessionRefresh` re-POSTs on token refresh.
- Authorized domains include `video-studio-nu.vercel.app` and localhost.
