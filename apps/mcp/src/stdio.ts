import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StudioHttpClient } from "./client";
import { loadStudioConfig, loadStudioEnv } from "./config";
import { createVideoStudioMcpServer } from "./server";

loadStudioEnv();
const { baseUrl, token } = loadStudioConfig();
const client = new StudioHttpClient({ baseUrl, token });
const server = createVideoStudioMcpServer(client);
const transport = new StdioServerTransport();
await server.connect(transport);
