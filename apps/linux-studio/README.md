# Video Studio (Linux native)

App de escritorio para Linux: shell Qt 6 y engine Rust. El corte se automatiza en local y se pule en la línea de tiempo.

Build, datos y SLA: [docs/stack/linux-native.md](../../docs/stack/linux-native.md).

```bash
./scripts/build-release.sh
./build-release/video-studio
```

## MCP local

`video-studio-mcp` habla con el engine por stdin/stdout. No abre puerto y no llama a un servidor. El daemon HTTP de `127.0.0.1:9473` sigue siendo solo para n8n.

```bash
./scripts/video-studio-mcp.sh
```

Cursor lo arranca con `.cursor/mcp.json`. Briefs y notas de canal están en `agent/`. `deliver_to_channel` copia el export a `~/Videos/canales/<canal>/projects/<slug>/exports/`.

Presets: `silence-only`, `captions-only`, `talking-head-short-mvp`, `talking-head-short`, `podcast-clips`, `long-highlights`.

Si la app está abierta, ella corre FFmpeg. Si no, este proceso toma `worker.lock`.
