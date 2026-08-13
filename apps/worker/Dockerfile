# Video Studio FFmpeg worker — build from monorepo root:
#   docker build -f apps/worker/Dockerfile .
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 python3-pip python3-venv \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
COPY packages ./packages
COPY apps/worker ./apps/worker
COPY apps/web/package.json ./apps/web/package.json

RUN pnpm install --frozen-lockfile --filter @video-studio/worker... \
  && pnpm db:generate \
  && python3 -m pip install --break-system-packages -r apps/worker/python/requirements.txt

ENV NODE_ENV=production \
    STORAGE_ROOT=/data/storage \
    MEDIA_BACKEND=r2 \
    WORKER_SLOTS=3 \
    WHISPER_MODE=local \
    PYTHON_PATH=python3

VOLUME ["/data/storage"]
CMD ["pnpm", "--filter", "@video-studio/worker", "start"]
