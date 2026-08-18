# Pipeline engine

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Model

A **pipeline job** is an ordered list of steps. Each step:

1. Reads current `Project` + prior step artifacts.
2. Optionally mutates `Project` via `@video-studio/core` mutators.
3. Optionally writes files under `storage/tmp/{jobId}/` or `exports/`.
4. Updates `JobStep` status/progress/log.
5. Is **idempotent** given the same inputs: re-running a completed step with same options reuses artifact paths when checksums match.

## State machine

```text
queued → running → completed
                 → failed
                 → cancelled
```

Job status is `running` while any step runs; `failed` if a step fails (unless step marked `continueOnError`, rare).

## Progress

```text
overall = sum(weight[step] * step.progress) / sum(weights)
```

Default weights (talking-head-short):

| Step | Weight |
| --- | --- |
| probe | 1 |
| silence-cut | 3 |
| noise-reduce | 2 |
| transcribe | 8 |
| auto-zoom | 2 |
| fit-vertical | 2 |
| burn-captions | 3 |
| bed-music | 2 |
| thumbnail | 1 |
| copywriting | 1 |
| export | 4 |

## Concurrency

- Process slots: `WORKER_SLOTS` (default 3). Per-owner cap from plan (`concurrentRenders`: Gratis 1, Pro 3). Enqueue cap (`maxQueuedJobs`: Gratis 3, Pro 20 queued+running).
- Queue is FIFO by `createdAt`.
- Cancel sets `Job.status=cancelled`; runner aborts FFmpeg (`runCommand` signal/timeout) and must not write `completed`.

## Step handler interface

```ts
export interface StepContext {
  job: Job;
  project: Project;
  step: JobStep;
  paths: { storageRoot: string; tmp: string; exports: string };
  updateProgress: (n: number) => Promise<void>;
  log: (line: string) => Promise<void>;
}

export interface StepHandler {
  key: PipelineStepKey;
  run: (ctx: StepContext) => Promise<{ project: Project; result?: Record<string, unknown> }>;
}
```

## Retries

- Automatic retry: once for transient spawn failures.
- User **Retry step** from UI creates a new job starting at that step with cached prior artifacts (P4+).

## Observability

Append JSON lines to `storage/logs/jobs.jsonl` for each transition.
