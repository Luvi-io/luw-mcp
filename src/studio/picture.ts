import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { LuwApiError } from "../client.js";
import { STUDIO_URL } from "../config.js";
import { handler, type Deps, type Server } from "../context.js";
import { projectNumber } from "./tools.js";
import { projectId } from "./catalog-of-tools.js";

// X12luw 2026-12-19: a picture of a Luw Studio project, drawn as Studio draws it, on a server with a
// graphics card (Luw Studio API: POST /api/v1/scenes/{id}/image). This server has no renderer, so
// Pascal's view_scene is left out; this is the picture the user can keep and send, in four sizes, and
// it costs credits: 1 credit makes 5 new pictures, the same view of the same scene again is free.

const IMAGE_URL = (id: number) => `${STUDIO_URL}/api/v1/scenes/${id}/image`;
/** The answer waits while the picture is drawn: seconds, up to a minute when none was drawn for a while. */
const PICTURE_TIMEOUT_MS = 170_000;
/** Pictures larger than this go as their link only (a client may refuse a larger image). */
const MAX_INLINE_BYTES = 4_000_000;

const SIDES = ["corner", "front", "left", "right", "back", "above", "north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;
const QUALITIES = ["draft", "medium", "high", "ultra"] as const;
const SIZES: Record<(typeof QUALITIES)[number], string> = { draft: "960 × 600", medium: "1920 × 1200", high: "2880 × 1800", ultra: "3840 × 2400" };

type Answer = { url: string; quality: string; width: number; height: number; cached: boolean; credits_used: number; pictures_left: number | null };

export function registerStudioPicture(server: Server, deps: Deps) {
  server.registerTool(
    "luw_studio_picture",
    {
      title: "Take a picture of a Luw Studio project",
      description:
        "A picture of a Luw Studio project as Studio draws it, to show or send the user: a JPEG link on Luw.ai's CDN, and the picture itself. " +
        "Uses the user's credits: 1 credit makes 5 new pictures, all sizes alike; the same view of the same scene asked again is free, and after an edit it is a new picture. " +
        "Take one when the user asks for a picture, or to show finished work; not after every edit. " +
        `quality: ${QUALITIES.map((q) => `${q} ${SIZES[q]}`).join(", ")}. From outside by default, from the front corner; room or level looks inside.`,
      inputSchema: {
        project_id: projectId.describe("The project (luw_studio_list_projects)."),
        quality: z.enum(QUALITIES).optional().describe("The picture's size (default medium)."),
        from: z.enum(SIDES).optional().describe("The side it is seen from: the front corner by default; above is a plan from overhead."),
        room: z.string().optional().describe("A zone id (get_zones): the room seen from inside."),
        level: z.string().optional().describe("A level id (list_levels): that floor seen from above, its walls cut."),
        target: z.string().optional().describe("A node id to look at."),
        elevation: z.number().min(-10).max(89).optional().describe("Degrees above the horizon."),
        lighting: z.enum(["day", "overcast", "sunset", "dusk", "night"]).optional().describe("The light (default the project's own)."),
      },
      annotations: { title: "Take a picture", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    handler(deps, async (a, ctx): Promise<CallToolResult> => {
      const id = projectNumber(a.project_id);
      const { project_id: _, ...view } = a as Record<string, unknown>;
      await ctx.progress(5, "Drawing the picture");
      const res = await ctx.fetch(IMAGE_URL(id), {
        method: "POST",
        headers: { ...ctx.client.authorization(), "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(view),
        signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(PICTURE_TIMEOUT_MS)]),
      });
      const body = (await res.json().catch(() => ({}))) as Partial<Answer> & { error?: { code?: string; message?: string } };
      if (!res.ok || !body.url) {
        const message = body.error?.message ?? `Luw Studio answered ${res.status}.`;
        throw new LuwApiError(message, body.error ?? body, res.status);
      }
      const facts = {
        project_id: id,
        url: body.url,
        size: `${body.width} × ${body.height}`,
        credits_used: body.credits_used ?? 0,
        ...(body.cached ? { note: "Drawn before: free." } : {}),
        ...(body.pictures_left ? { pictures_left: `${body.pictures_left} more new pictures with the credit already used` } : {}),
      };
      const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify(facts, null, 1) }];
      // The picture itself, for the assistant to see and the client to show.
      const file = await ctx.fetch(body.url, { signal: ctx.signal }).catch(() => null);
      const bytes = file?.ok ? new Uint8Array(await file.arrayBuffer()) : null;
      if (bytes && bytes.byteLength <= MAX_INLINE_BYTES) content.push({ type: "image", data: Buffer.from(bytes).toString("base64"), mimeType: "image/jpeg" });
      return { content };
    }),
  );
}
