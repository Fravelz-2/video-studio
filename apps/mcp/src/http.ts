import { createServer } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { StudioHttpClient } from "./client";
import { loadStudioConfig, loadStudioEnv } from "./config";
import { createVideoStudioMcpServer } from "./server";

loadStudioEnv();
const { baseUrl, token } = loadStudioConfig();
const client = new StudioHttpClient({ baseUrl, token });

const host = "127.0.0.1";
const port = Number(process.env.MCP_HTTP_PORT?.trim() || "8788");

function readBody(req: import("node:http").IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw) as unknown);
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${host}:${port}`);
  if (url.pathname !== "/mcp") {
    res.writeHead(404).end("not found");
    return;
  }

  const server = createVideoStudioMcpServer(client);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await server.connect(transport);
  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    const parsedBody =
      req.method === "POST" || req.method === "PUT"
        ? await readBody(req)
        : undefined;
    await transport.handleRequest(req, res, parsedBody);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      res.writeHead(500, { "content-type": "application/json" }).end(
        JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        }),
      );
    }
  }
});

httpServer.listen(port, host, () => {
  console.error(`video-studio MCP HTTP on http://${host}:${port}/mcp`);
});
