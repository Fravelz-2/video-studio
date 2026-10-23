import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  StudioHttpClient,
  StudioHttpError,
  type ResumeHighlight,
} from "./client";
import { runLongClips, runMaestrosClip, runTalkingHead } from "./composites";

const SERVER_NAME = "video-studio";
const SERVER_VERSION = "0.0.1";

const highlightSchema = z.object({
  start: z.number(),
  end: z.number(),
  score: z.number().optional(),
  reason: z.string().optional(),
});

function jsonText(data: unknown): string {
  return JSON.stringify(data, null, 2);
}

async function toolResult(fn: () => Promise<unknown>): Promise<{
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}> {
  try {
    return { content: [{ type: "text", text: jsonText(await fn()) }] };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const extra =
      err instanceof StudioHttpError
        ? { status: err.status, body: err.body }
        : {};
    return {
      content: [{ type: "text", text: jsonText({ error: message, ...extra }) }],
      isError: true,
    };
  }
}

async function resourceText(
  uri: URL,
  fn: () => Promise<unknown>,
): Promise<{
  contents: Array<{ uri: string; mimeType: string; text: string }>;
}> {
  return {
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: jsonText(await fn()),
      },
    ],
  };
}

export function createVideoStudioMcpServer(client: StudioHttpClient): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  server.registerResource(
    "me",
    "studio://me",
    {
      description: "Current machine principal and plan",
      mimeType: "application/json",
    },
    async (uri) => resourceText(uri, () => client.getMe()),
  );
  server.registerResource(
    "presets",
    "studio://presets",
    {
      description: "Product automation presets",
      mimeType: "application/json",
    },
    async (uri) => resourceText(uri, () => client.listPresets()),
  );
  server.registerResource(
    "projects",
    "studio://projects",
    {
      description: "Recent projects for this principal",
      mimeType: "application/json",
    },
    async (uri) => resourceText(uri, () => client.listProjects()),
  );
  server.registerResource(
    "templates",
    "studio://templates",
    {
      description: "System and user templates",
      mimeType: "application/json",
    },
    async (uri) => resourceText(uri, () => client.listTemplates()),
  );
  server.registerResource(
    "project",
    new ResourceTemplate("studio://project/{id}", { list: undefined }),
    {
      description: "Project detail, assets, and recent jobs",
      mimeType: "application/json",
    },
    async (uri, variables) =>
      resourceText(uri, () => client.getProject(String(variables.id))),
  );
  server.registerResource(
    "job",
    new ResourceTemplate("studio://job/{id}", { list: undefined }),
    {
      description: "Job status, steps, and result",
      mimeType: "application/json",
    },
    async (uri, variables) =>
      resourceText(uri, () => client.getJob(String(variables.id))),
  );

  server.registerTool(
    "studio_me",
    {
      description: "Current studio principal (plan, quotas, kind).",
      inputSchema: z.object({}),
    },
    async () => toolResult(() => client.getMe()),
  );
  server.registerTool(
    "list_presets",
    {
      description: "List automation presets (prompt-to-video stays frozen).",
      inputSchema: z.object({}),
    },
    async () => toolResult(() => client.listPresets()),
  );
  server.registerTool(
    "list_projects",
    {
      description: "List recent projects.",
      inputSchema: z.object({}),
    },
    async () => toolResult(() => client.listProjects()),
  );
  server.registerTool(
    "get_project",
    {
      description: "Get a project with assets and recent jobs.",
      inputSchema: z.object({ id: z.string().describe("Project id") }),
    },
    async ({ id }) => toolResult(() => client.getProject(id)),
  );
  server.registerTool(
    "create_project",
    {
      description: "Create an empty project.",
      inputSchema: z.object({
        name: z.string().optional().describe("Project name"),
      }),
    },
    async ({ name }) => toolResult(() => client.createProject(name)),
  );
  server.registerTool(
    "list_templates",
    {
      description: "List system and user templates.",
      inputSchema: z.object({}),
    },
    async () => toolResult(() => client.listTemplates()),
  );
  server.registerTool(
    "upload_asset",
    {
      description:
        "Upload a local media file via multipart. Without projectId, creates a project.",
      inputSchema: z.object({
        filePath: z.string().describe("Absolute path to a local media file"),
        projectId: z.string().optional().describe("Existing project to attach to"),
      }),
    },
    async ({ filePath, projectId }) =>
      toolResult(() => client.uploadAsset(filePath, projectId)),
  );
  server.registerTool(
    "create_project_from_template",
    {
      description: "Instantiate a template (e.g. Maestros) with variable values.",
      inputSchema: z.object({
        templateId: z.string(),
        name: z.string().optional(),
        values: z
          .object({
            url: z.string().optional(),
            texto: z.string().optional(),
            logo: z.string().optional(),
            video: z.string().optional().describe("Asset id for video slot 0"),
            color: z.string().optional(),
          })
          .optional(),
      }),
    },
    async (args) => toolResult(() => client.createProjectFromTemplate(args)),
  );
  server.registerTool(
    "apply_project_variables",
    {
      description: "Re-apply template variables on a project.",
      inputSchema: z.object({
        projectId: z.string(),
        values: z.object({
          url: z.string().optional(),
          texto: z.string().optional(),
          logo: z.string().optional(),
          video: z.string().optional(),
          color: z.string().optional(),
        }),
      }),
    },
    async ({ projectId, values }) =>
      toolResult(() => client.applyProjectVariables(projectId, values)),
  );
  server.registerTool(
    "create_job",
    {
      description:
        "Enqueue a job (pipeline/export/probe/transcribe/preview). Requires pnpm worker.",
      inputSchema: z.object({
        projectId: z.string(),
        presetId: z.string().optional(),
        type: z
          .enum(["pipeline", "export", "probe", "transcribe", "preview"])
          .optional(),
        exportProfile: z.string().optional(),
        bedMusicEnabled: z.boolean().optional(),
        transcribeLanguage: z.enum(["es", "en", "auto"]).optional(),
        assetId: z.string().optional(),
      }),
    },
    async (args) => toolResult(() => client.createJob(args)),
  );
  server.registerTool(
    "get_job",
    {
      description: "Get job status, steps, and result.",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => toolResult(() => client.getJob(id)),
  );
  server.registerTool(
    "wait_for_job",
    {
      description:
        "Poll a job until completed, failed, cancelled, or awaiting_review. Prefer this over looping get_job.",
      inputSchema: z.object({
        jobId: z.string(),
        timeoutMs: z.number().optional().describe("Default 600000"),
        intervalMs: z.number().optional().describe("Default 2000"),
      }),
    },
    async ({ jobId, timeoutMs, intervalMs }) =>
      toolResult(() => client.waitForJob(jobId, { timeoutMs, intervalMs })),
  );
  server.registerTool(
    "cancel_job",
    {
      description: "Cancel a queued or running job.",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => toolResult(() => client.cancelJob(id)),
  );
  server.registerTool(
    "retry_job",
    {
      description: "Retry a failed or cancelled job (full pipeline or from a step).",
      inputSchema: z.object({
        id: z.string(),
        mode: z.enum(["step", "pipeline"]).optional(),
        stepId: z.string().optional(),
      }),
    },
    async ({ id, mode, stepId }) =>
      toolResult(() => client.retryJob(id, { mode, stepId })),
  );
  server.registerTool(
    "resume_job",
    {
      description: "Resume a job paused at awaiting_review with selected highlights.",
      inputSchema: z.object({
        id: z.string(),
        selectedHighlights: z.array(highlightSchema).min(1),
      }),
    },
    async ({ id, selectedHighlights }) =>
      toolResult(() =>
        client.resumeJob(id, selectedHighlights as ResumeHighlight[]),
      ),
  );
  server.registerTool(
    "download_export",
    {
      description:
        "Download an allowlisted export artifact (output.mp4, captions.srt, …) to a local path.",
      inputSchema: z.object({
        jobId: z.string(),
        file: z.string().describe("Allowlisted filename, e.g. output.mp4"),
        destPath: z.string().describe("Local destination path"),
      }),
    },
    async ({ jobId, file, destPath }) =>
      toolResult(() => client.downloadExport(jobId, file, destPath)),
  );
  server.registerTool(
    "run_talking_head",
    {
      description:
        "Playbook: upload a talking-head video, run talking-head-short, wait, return artifact names.",
      inputSchema: z.object({
        filePath: z.string().describe("Absolute path to the source video"),
        presetId: z
          .string()
          .optional()
          .describe("Default talking-head-short"),
        bedMusicEnabled: z.boolean().optional(),
        transcribeLanguage: z.enum(["es", "en", "auto"]).optional(),
        timeoutMs: z.number().optional(),
        intervalMs: z.number().optional(),
      }),
    },
    async (args) => toolResult(() => runTalkingHead(client, args)),
  );
  server.registerTool(
    "run_long_clips",
    {
      description:
        "Playbook Automate C: upload → long-highlights/podcast-clips → awaiting_review → auto-select highlights → resume → clip packs (clip-N.* / clips.zip).",
      inputSchema: z.object({
        filePath: z.string().describe("Absolute path to the long-form video"),
        presetId: z
          .enum(["long-highlights", "podcast-clips"])
          .optional()
          .describe("Default long-highlights"),
        maxClips: z
          .number()
          .int()
          .min(1)
          .max(8)
          .optional()
          .describe("Auto-select top N highlights (default 2)"),
        selectedHighlights: z.array(highlightSchema).optional(),
        transcribeLanguage: z.enum(["es", "en", "auto"]).optional(),
        timeoutMs: z.number().optional(),
        intervalMs: z.number().optional(),
      }),
    },
    async (args) =>
      toolResult(() =>
        runLongClips(client, {
          ...args,
          selectedHighlights: args.selectedHighlights as
            | ResumeHighlight[]
            | undefined,
        }),
      ),
  );
  server.registerTool(
    "run_maestros_clip",
    {
      description:
        "Playbook: upload a football clip, instantiate Maestros template (texto + video slot 0), optional export.",
      inputSchema: z.object({
        filePath: z.string(),
        texto: z.string().describe("Title / on-screen text"),
        templateId: z
          .string()
          .optional()
          .describe("Default tpl_user_maestros_day4"),
        name: z.string().optional(),
        export: z
          .boolean()
          .optional()
          .describe("If true, enqueue type=export and wait"),
        timeoutMs: z.number().optional(),
        intervalMs: z.number().optional(),
      }),
    },
    async (args) => toolResult(() => runMaestrosClip(client, args)),
  );

  server.registerPrompt(
    "talking-head-short",
    {
      description: "Talking Head → Short via MCP tools (not curl).",
      argsSchema: {
        filePath: z.string().describe("Absolute path to the talking-head video"),
      },
    },
    async ({ filePath }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Operate Video Studio via MCP tools only. Do not invent FFmpeg or click the UI.",
              `Call run_talking_head with filePath=${filePath}.`,
              "Requires pnpm dev + pnpm worker and STUDIO_API_TOKEN.",
              "If the job fails, inspect steps with get_job and retry_job.",
              "Download output.mp4 (and captions.srt / cover.jpg if present) with download_export.",
            ].join("\n"),
          },
        },
      ],
    }),
  );
  server.registerPrompt(
    "long-clips",
    {
      description: "Long / podcast → clips via run_long_clips (review gate auto-selected).",
      argsSchema: {
        filePath: z.string().describe("Absolute path to long-form video"),
      },
    },
    async ({ filePath }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Operate Video Studio via MCP tools only.",
              `Call run_long_clips with filePath=${filePath} (default preset long-highlights, maxClips=2).`,
              "The playbook waits for awaiting_review, auto-selects highlights, resumes, then waits for completion.",
              "Download clip-1.mp4 / clips.zip with download_export when done.",
              "Requires pnpm worker and ASR deps for real transcripts (`pnpm doctor:env`).",
            ].join("\n"),
          },
        },
      ],
    }),
  );
  server.registerPrompt(
    "maestros-clip",
    {
      description: "Maestros del Fútbol: one clip → branded project.",
      argsSchema: {
        filePath: z.string().describe("Absolute path to the MP4 clip"),
        texto: z.string().describe("On-screen title"),
      },
    },
    async ({ filePath, texto }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Operate Video Studio via MCP tools only.",
              `Call run_maestros_clip with filePath=${filePath}, texto=${JSON.stringify(texto)}, export=false unless the user asked to render.`,
              "Template default is tpl_user_maestros_day4 (video slot 0 + texto).",
              "n8n remains on HTTP; you are the MCP consumer.",
            ].join("\n"),
          },
        },
      ],
    }),
  );
  server.registerPrompt(
    "maestros-batch",
    {
      description: "Maestros batch: N clips → N run_maestros_clip calls.",
      argsSchema: {
        folder: z.string().describe("Folder of MP4 clips"),
      },
    },
    async ({ folder }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Process each MP4 in ${folder} with run_maestros_clip (one call per file).`,
              "texto = filename without extension unless the user provided titles.",
              "Do not invent a batch tool. Sequential calls are expected.",
              "Requires studio + worker. Prefer MCP; HTTP playbooks are for n8n/curl.",
            ].join("\n"),
          },
        },
      ],
    }),
  );

  return server;
}
