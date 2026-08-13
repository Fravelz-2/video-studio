#!/usr/bin/env node
/**
 * Process every video in an inbox folder → Maestros projects (1 clip each).
 *
 * Env:
 *   STUDIO_BASE_URL / BASE — Studio API base (default http://127.0.0.1:3010)
 *   INBOX  — Folder of videos (default /data/maestros/videos)
 *   TOKEN  — Bearer token (or read STUDIO_API_TOKEN from REPO/.env)
 *   REPO   — Video Studio repo root (default /data/video-studio)
 *
 * Usage:
 *   node scripts/n8n-maestros-folder.mjs
 *   INBOX=/path/to/videos BASE=http://127.0.0.1:3000 node scripts/n8n-maestros-folder.mjs
 */
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VIDEO_EXT = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = process.env.REPO || path.resolve(__dirname, "..");
const INBOX = process.env.INBOX || "/data/maestros/videos";
const BASE = (
  process.env.STUDIO_BASE_URL ||
  process.env.BASE ||
  "http://127.0.0.1:3010"
).replace(/\/$/, "");

function humanizeFilename(filename) {
  const base = path.basename(filename, path.extname(filename));
  const spaced = base.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!spaced) return filename;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

async function loadToken() {
  if (process.env.TOKEN || process.env.STUDIO_API_TOKEN) {
    return process.env.TOKEN || process.env.STUDIO_API_TOKEN;
  }
  try {
    const raw = await readFile(path.join(REPO, ".env"), "utf8");
    const line = raw
      .split("\n")
      .find((l) => l.startsWith("STUDIO_API_TOKEN="));
    if (!line) return "";
    return line.slice("STUDIO_API_TOKEN=".length).replace(/^["']|["']$/g, "");
  } catch {
    return "";
  }
}

async function listVideos(dir) {
  const names = await readdir(dir);
  const out = [];
  for (const name of names) {
    const ext = path.extname(name).toLowerCase();
    if (!VIDEO_EXT.has(ext)) continue;
    const abs = path.join(dir, name);
    const st = await stat(abs);
    if (!st.isFile()) continue;
    out.push(abs);
  }
  out.sort((a, b) => a.localeCompare(b));
  return out;
}

async function processOne(token, videoPath) {
  const texto = humanizeFilename(videoPath);
  const bytes = await readFile(videoPath);
  const blob = new Blob([bytes], { type: "video/mp4" });
  const form = new FormData();
  form.append("file", blob, path.basename(videoPath));

  const uploadRes = await fetch(`${BASE}/api/assets`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const uploadJson = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok) {
    return {
      ok: false,
      file: path.basename(videoPath),
      error: `upload ${uploadRes.status}`,
      detail: uploadJson,
    };
  }
  const assetId = uploadJson?.asset?.id;
  if (!assetId) {
    return {
      ok: false,
      file: path.basename(videoPath),
      error: "no assetId",
      detail: uploadJson,
    };
  }

  const projectRes = await fetch(`${BASE}/api/projects/from-template`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      templateId: "tpl_user_maestros_day4",
      name: `Maestros — ${texto}`,
      values: { texto, video: assetId },
    }),
  });
  const projectJson = await projectRes.json().catch(() => ({}));
  if (!projectRes.ok) {
    return {
      ok: false,
      file: path.basename(videoPath),
      assetId,
      error: `from-template ${projectRes.status}`,
      detail: projectJson,
    };
  }
  const projectId = projectJson?.project?.id;
  return {
    ok: true,
    file: path.basename(videoPath),
    texto,
    assetId,
    projectId,
    editUrl: projectId ? `${BASE}/edit/${projectId}` : null,
    warnings: projectJson?.warnings ?? [],
  };
}

async function main() {
  const token = await loadToken();
  if (!token) {
    console.error(JSON.stringify({ ok: false, error: "missing STUDIO_API_TOKEN" }));
    process.exit(1);
  }

  let videos;
  try {
    videos = await listVideos(INBOX);
  } catch (err) {
    console.error(
      JSON.stringify({
        ok: false,
        error: `cannot read INBOX ${INBOX}`,
        detail: String(err),
      }),
    );
    process.exit(1);
  }

  if (!videos.length) {
    console.log(
      JSON.stringify({
        ok: true,
        inbox: INBOX,
        base: BASE,
        count: 0,
        results: [],
        message: "No videos in inbox",
      }),
    );
    return;
  }

  const results = [];
  for (const video of videos) {
    try {
      results.push(await processOne(token, video));
    } catch (err) {
      results.push({
        ok: false,
        file: path.basename(video),
        error: String(err),
      });
    }
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(
    JSON.stringify({
      ok: failed === 0,
      inbox: INBOX,
      base: BASE,
      count: results.length,
      failed,
      results,
    }),
  );
  if (failed) process.exitCode = 1;
}

main();
