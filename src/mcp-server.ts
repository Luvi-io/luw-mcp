import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ZodType } from "zod";
import { acceptAttachedPhoto } from "./attachments.js";
import { API_KEY_URL, SERVER_NAME, VERSION, type LuwConfig } from "./config.js";
import { createDeps } from "./context.js";
import { answerInLuwName } from "./luw-name.js";
import { registerPrompts } from "./prompts.js";
import { registerResources, type ToolDoc } from "./resources.js";
import { registerArchiGptTool } from "./tools/archigpt.js";
import { registerCoreTools } from "./tools/core.js";
import { registerGenerateTools } from "./tools/generate.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerPersonaTool, registerProjectTool, registerTeamTool } from "./tools/workspace.js";
import { listToolsForChatGpt } from "./schema-compat.js";
import { registerStudioTools, STUDIO_GUIDE_URI } from "./studio/tools.js";
import { registerStudioView } from "./studio/view.js";
import { registerResultViewer, withResultViewer } from "./widget.js";

function instructions(config: LuwConfig): string {
  const local = config.mode === "local";
  return [
    "Luw.ai: AI tools for interior, exterior and landscape design, architectural rendering, image editing, video and 3D.",
    local
      ? "Image inputs accept https:// URLs, local file paths or data: URIs; local files are uploaded to Luw.ai automatically."
      : "Image inputs are public https:// links or data: URIs; a photo attached in the chat goes in image_file. This hosted server can't read files on the user's computer; luw_create_upload gives a link to send one to (a view captured in Rhino or another app).",
    `Generations wait up to ${config.waitTimeoutSeconds}s. A tool that returns a processing_url is still running; luw_get_result collects it and can be called again while it runs. Running the generation again would use credits twice.`,
    "Each generation uses credits from the user's Luw.ai account; variations multiply the cost.",
    "luw_list_options lists valid style, room type, camera motion and material names, and what making or enhancing a video costs for each model, length and size.",
    "To change one exact area, luw_segment returns a mask for luw_magic_wand or luw_landscape_design.",
    ...(config.toolsets.has("projects")
      ? ["Portfolio pages: luw_find_designs, luw_add_to_project, luw_set_project_page; the user publishes in Luw.ai."]
      : []),
    // Luw.ai Terms of Use, Section 6.2; the same rule the Luw.ai apps' own assistant follows.
    "Everything these tools make is an AI-generated concept, not for construction or renovation. When the user means to build or renovate from it, tell them once, in their language, that a licensed architect or engineer must turn it into a real project and the local authority must approve it and issue permits; never say whether a real wall, column or beam can be removed, and never call a design structurally sound, code-compliant or permit-ready.",
    ...(config.toolsets.has("studio")
      ? [
          `Luw Studio (3D building design): luw_studio_list_projects finds the user's projects; every scene tool takes a project_id and saves its change to that project, which an open Studio tab shows. Read ${STUDIO_GUIDE_URI} before building.`,
          "luw_studio_picture takes a picture of a project, draft to 4K, to show or send: 1 credit makes 5 new pictures. luw_studio_export_glb gives the project as a 3D file (GLB), free.",
          ...(studioView(config)
            ? ["luw_studio_open shows a project as the live editor inside the conversation, where the user watches the scene tools' changes arrive and edits by hand. Open the project being worked on once, a new one right after creating it."]
            : []),
        ]
      : []),
    // Hosted clients sign in to Luw.ai instead of handling keys.
    ...(local ? [`Without an API key, calls fail with setup steps; keys are created at ${API_KEY_URL}.`] : []),
  ].join("\n");
}

/** Luw Studio as a view inside the conversation: the hosted server's, once LUW_STUDIO_VIEW turns it on. */
const studioView = (config: LuwConfig) => config.mode === "remote" && config.studioView && config.toolsets.has("studio");

/** Builds a fully configured Luw.ai MCP server (one per stdio process, or one per hosted HTTP request). */
export function createLuwServer(config: LuwConfig, fetchImpl?: typeof fetch): McpServer {
  const server = new McpServer(
    {
      name: SERVER_NAME,
      title: "Luw.ai",
      version: VERSION,
      websiteUrl: "https://luw.ai",
      icons: [{ src: "https://luvicdn.net/img/luwai-10db78ea2bd139927f8b4f6c2ad1620c/lw-favicon.png?w=256&fm=png", mimeType: "image/png", sizes: ["256x256"] }],
    },
    { instructions: instructions(config), capabilities: { logging: {} } },
  );
  const deps = createDeps(config, fetchImpl);
  const sets = config.toolsets;

  // Records each tool for the luw://guide resource. On the hosted server, photo tools also accept a file the
  // user attached in ChatGPT, and generation results open in the result viewer. With sign-in on, every tool
  // runs as the signed-in user: ChatGPT reads that from each tool's securitySchemes; the SDK only passes _meta through.
  type ToolConfig = { title?: string; description?: string; inputSchema?: Record<string, ZodType>; _meta?: Record<string, unknown> };
  type Callback = Parameters<typeof acceptAttachedPhoto>[2];
  const tools: ToolDoc[] = [];
  const signIn = config.mode === "remote" && Boolean(config.oauthSecret);
  const register = server.registerTool.bind(server) as (name: string, tool: ToolConfig, cb: Callback) => unknown;
  server.registerTool = ((name: string, tool: ToolConfig, cb: Callback) => {
    tools.push({ name, title: tool.title, description: tool.description });
    const remote = config.mode === "remote";
    const [attachable, attachCall] = remote ? acceptAttachedPhoto(name, tool, cb) : [tool, cb];
    const [spec, call] = remote ? withResultViewer(name, attachable, attachCall) : [attachable, attachCall];
    return register(name, signIn ? { ...spec, _meta: { ...spec._meta, securitySchemes: [{ type: "oauth2" }] } } : spec, call);
  }) as typeof server.registerTool;

  if (sets.has("generate")) {
    registerGenerateTools(server, deps);
    registerCoreTools(server, deps);
  }
  if (sets.has("archigpt")) registerArchiGptTool(server, deps);
  // The multi-action management tools are local-only: app directories (ChatGPT, Claude) list the hosted
  // server and reject a tool that picks its operation from an argument. Projects stay readable there as resources.
  const local = config.mode === "local";
  if (local && sets.has("personas")) registerPersonaTool(server, deps);
  if (local && sets.has("projects")) registerProjectTool(server, deps);
  // One action each, so the directories take them: find designs, put them in a project, lay out its page.
  if (sets.has("projects")) registerProjectTools(server, deps);
  if (sets.has("team")) registerTeamTool(server, deps);
  if (sets.has("studio")) registerStudioTools(server, deps);
  if (sets.has("generate")) registerPrompts(server);
  if (!local && sets.has("generate")) registerResultViewer(server);
  if (studioView(config)) registerStudioView(server, deps);
  registerResources(server, deps, { instructions: instructions(config), tools });
  listToolsForChatGpt(server);
  answerInLuwName(server);
  return server;
}
