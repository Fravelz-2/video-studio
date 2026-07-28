# Vercel Prisma + SQLite (ephemeral) — design

**Status:** approved (approach 1)  
**Date:** 2026-07-27

## Problem

Production `/` returns 500: Prisma cannot find Query Engine `rhel-openssl-3.0.x` in the Vercel serverless bundle. After that, SQLite on the read-only deploy FS would also fail.

## Goal

Home (`/`) loads on Vercel without 500. Persistence is best-effort and ephemeral (per instance / cold start).

## Approach

1. Generate Linux engine: `binaryTargets = ["native", "rhel-openssl-3.0.x"]`.
2. Include engines + empty DB template in the serverless trace via `outputFileTracingRoot` + `outputFileTracingIncludes`.
3. On `VERCEL`, use `file:/tmp/video-studio.db` (copy from `packages/db/sqlite-template.db` if missing) and `STORAGE_ROOT=/tmp/video-studio-storage`.

## Out of scope

Durable multi-instance DB (Turso/Postgres), full media pipelines on Vercel.
