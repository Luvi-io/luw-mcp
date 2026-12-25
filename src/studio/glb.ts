import { LuwApiError, sleep } from "../client.js";
import { STUDIO_URL } from "../config.js";
import { handler, json, type Deps, type Server } from "../context.js";
import { projectNumber } from "./tools.js";
import { projectId } from "./catalog-of-tools.js";

// X12luw 2026-12-25: a Luw Studio project as a 3D file, Studio's own Export GLB, made on a server (Luw Studio API:
// GET /api/v1/scenes/{id}/glb: 202 while it is made, then a redirect to the file). This server has no renderer, so
// Pascal's export_glb is left out. It is free, and each scene is made once: the same one asked again answers at once.

const GLB_URL = (id: number) => `${STUDIO_URL}/api/v1/scenes/${id}/glb`;

export function registerStudioGlb(server: Server, deps: Deps) {
  server.registerTool(
    "luw_studio_export_glb",
    {
      title: "Export a Luw Studio project as a GLB",
      description:
        "A Luw Studio project as a 3D file (GLB), as Studio's own Export makes it: a link to the file on Luw.ai's CDN, for Blender, SketchUp, a game engine or an AR viewer. Free. " +
        "It is the project as it is now; after an edit, export again. A large project can take a few minutes: while it is made this answers status \"making\", and calling it again carries on.",
      inputSchema: { project_id: projectId.describe("The project (luw_studio_list_projects).") },
      annotations: { title: "Export GLB", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    handler(deps, async (a, ctx) => {
      const id = projectNumber(a.project_id);
      const until = Date.now() + ctx.config.waitTimeoutSeconds * 1000;
      for (;;) {
        await ctx.progress(5, "Making the GLB");
        const res = await ctx.fetch(GLB_URL(id), { headers: ctx.client.authorization(), redirect: "manual", signal: ctx.signal });
        const url = res.headers.get("location");
        if (url) return json({ project_id: id, url });
        if (res.status !== 202) {
          const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
          throw new LuwApiError(body.error?.message ?? `Luw Studio answered ${res.status}.`, body.error ?? body, res.status);
        }
        const wait = Number(res.headers.get("retry-after") ?? 5) * 1000;
        if (Date.now() + wait > until) return json({ project_id: id, status: "making", next: "Call luw_studio_export_glb again in a few seconds." });
        await sleep(wait, ctx.signal);
      }
    }),
  );
}
