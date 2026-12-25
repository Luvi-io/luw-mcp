import { z } from "zod";
import type { Params } from "../client.js";
import { handler, type Deps, type Server, type ToolContext } from "../context.js";
import { InputError } from "../files.js";
import { GARDEN_STYLES, MOOD_BOARD_MODES } from "../catalog.js";
import { formatOutcome, runJobs, type FormatOptions } from "../jobs.js";

// ---------------------------------------------------------------------------
// Shared parameter schemas. Names are snake_case and friendlier than the raw API
// (`room_type` → `knows`, `engine` → `luwmodel`, …); the mapping lives in each tool.
// ---------------------------------------------------------------------------

const IMAGE_HINT = "public https:// link or data: URI; the local npx server also accepts a file path";
const imageInput = (what: string) => z.string().min(1).describe(`${what} (${IMAGE_HINT}).`);

const ENGINES = ["aria", "symphony"] as const;
/** The video tools' engines. */
const VIDEO_ENGINES = [...ENGINES, "orpheus"] as const;

// Video Edit AI's price, as Luw.ai charges it (longcake Generation::VIDEOEDIT_ENGINES, luwi2's video-edit.ts and
// Studio's shots/ai-price.ts: change all). Dollars for a second of the video at each size, over a credit of the MAX plan
// less 1%; Luw.ai reads the length from the file and rounds the total up. Aria is at half price until 2027-01-14.
// Since 2026-12-25 Orpheus is what Symphony was, and Symphony a new engine whose price is set in credits: 30, 40 and 60
// for 8 seconds.
const VIDEO_EDIT_CREDIT_USD = (39 / 500) * 0.99;
const VIDEO_EDIT_USD = {
  aria: { "480p": 0.1, "720p": 0.2, "1080p": 0.4 },
  symphony: { "720p": (30 / 8) * VIDEO_EDIT_CREDIT_USD, "1080p": (40 / 8) * VIDEO_EDIT_CREDIT_USD, "4k": (60 / 8) * VIDEO_EDIT_CREDIT_USD },
  orpheus: { "720p": 0.6012, "1080p": 1.47241, "4k": 2.42723 },
} as const;
const VIDEO_EDIT_ARIA_HALF_UNTIL = Date.UTC(2027, 0, 14);

/** Video Edit AI's credits for a video of `seconds` at each size the model makes. */
export function videoEditCredits(engine: (typeof VIDEO_ENGINES)[number], seconds: number, now = Date.now()): Record<string, number> {
  const half = engine === "aria" && now < VIDEO_EDIT_ARIA_HALF_UNTIL ? 2 : 1;
  return Object.fromEntries(
    Object.entries(VIDEO_EDIT_USD[engine]).map(([size, usd]) => [size, Math.ceil(Number(((usd / half) * seconds / VIDEO_EDIT_CREDIT_USD).toFixed(4)))]),
  );
}

const videoEditPrices = (seconds: number) =>
  VIDEO_ENGINES.map((engine) => `${engine} ${Object.entries(videoEditCredits(engine, seconds)).map(([size, credits]) => `${credits} at ${size}`).join(", ")}`).join("; ");

/**
 * A tool's model setting. Left out, it is `fallback`, which the schema lists as the default; common() sends symphony
 * as luwmodel symphony-3 and aria as no luwmodel (Luw.ai's Aria). "nano-banana-2" was once listed on Magic Prompt;
 * the backend runs it as Symphony, so older clients sending it still work. `engines` is the tool's own list where
 * Luw.ai has another model for it: the video tools' orpheus.
 */
const engineField = (fallback: (typeof ENGINES)[number], text: string, engines: readonly [string, ...string[]] = ENGINES) =>
  // The default sits inside the preprocess: outside it, the JSON schema clients read loses "default".
  z.preprocess((v) => (v === "nano-banana-2" ? "symphony" : v), z.enum(engines).default(fallback)).describe(text);

/**
 * The picture's size, as the luw.ai forms offer it (luwi2 lib/tools/size.ts). Luw.ai holds the rules: it caps a size to
 * what the engine makes (aria 4K, symphony 8K; Sketch and Fluw 4K on both) and refuses a free account more than its own
 * size before charging (longcake Generation.image_size / size_refusal). `upTo8k` lists 8k; `aria` says the tool's aria
 * stops at 4k; `free` is what a free account gets.
 */
const sizeField = (o: { upTo8k: boolean; aria?: boolean; free?: "1k" | "2k" }) =>
  z
    .enum(o.upTo8k ? ["1k", "2k", "4k", "8k"] : ["1k", "2k", "4k"])
    .optional()
    .describe(
      "Picture size: 1k, 2k (the default)" +
        (o.upTo8k ? `, 4k (+1 credit) or 8k${o.aria ? " with symphony (+5 credits; aria stops at 4k)" : " (+5 credits)"}` : " or 4k (+1 credit)") +
        `. Free accounts get ${o.free ?? "1k"}; larger sizes are on paid plans.` +
        (o.upTo8k ? " 8k comes as a JPEG and can take a few minutes." : ""),
    );

/** The credits a size adds, for a tool's description: "2 at 4k, 6 at 8k". */
const sizeCredits = (base: number, upTo8k: boolean) => `${base + 1} at 4k${upTo8k ? `, ${base + 5} at 8k` : ""}`;

const f = {
  prompt: z.string().max(4000).optional().describe("What you want, in plain language."),
  styles: z
    .array(z.string())
    .max(5)
    .optional()
    .describe('Design style names, e.g. ["Scandinavian"]; for Japandi use ["Japanese Design", "Scandinavian"]. Case-sensitive; see luw_list_options.'),
  // Nine since 2026-12-21 (the owner: "9 ref'e kadar"), Luw.ai's extra_image_1..9.
  referenceImages: z
    .array(imageInput("Reference image"))
    .max(9)
    .optional()
    .describe("Up to 9 reference images (furniture, materials, products, mood boards) to draw from."),
  styleReference: z
    .string()
    .optional()
    .describe(`Style-transfer source: an image whose look to copy (${IMAGE_HINT}), or "persona" to use slot 1 of persona_id.`),
  personaId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Persona whose saved images to use. Its saved styles and room or building type apply unless you send styles or a type."),
  // Luw.ai uses a seed only for text-to-image (luw_generate_image without a guide image), so only that tool takes one.
  seed: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Same seed and prompt give the same image. Text-to-image only: ignored with a guide image or svg."),
  precision: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("How strictly to keep the input's structure: 90 = precise, 75 = balanced, 40 = creative."),
  enhancePrompt: z.boolean().optional().describe("Let Luw.ai's prompt enhancer expand a short prompt."),
  // Interior and Exterior AI: a written prompt is used as written; the strength and the enhancer shape the design
  // only when it has no written prompt, or follows a style_reference or furnishes an empty room.
  designPrecision: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "How much to change: 80+ subtly, 50-79 moderately (default 50), under 50 dramatically. Applies when prompt is empty, with style_reference, or when furnishing an empty room.",
    ),
  designEnhancePrompt: z
    .boolean()
    .optional()
    .describe("Let Luw.ai write the design brief when prompt is empty and there is no style_reference. A written prompt is used as written."),
  // Symphony, as the Luw.ai apps open their tools. Luw.ai charges both models the same on the tools that take this field.
  engine: engineField(
    "symphony",
    "Luw.ai model: symphony (Symphony-3, the default: the higher quality) or aria (quicker, for everyday work). " +
      "If the user picked a model earlier in this conversation, use that one.",
  ),
  format: z.enum(["jpg", "png", "webp"]).optional().describe("Output image format."),
  variations: z
    .number()
    .int()
    .min(1)
    .max(4)
    .optional()
    .describe("Number of alternative designs (1-4, default 1); each is billed as a generation."),
};

type CommonArgs = {
  prompt?: string;
  styles?: string[];
  persona_id?: number;
  seed?: number;
  precision?: number;
  enhance_prompt?: boolean;
  engine?: string;
  format?: string;
  resolution?: string;
};

function common(a: CommonArgs): Params {
  return {
    prompt: a.prompt,
    styles: a.styles?.length ? a.styles.join(",") : undefined,
    pid: a.persona_id,
    seed: a.seed,
    precise: a.precision,
    enhance_prompt: a.enhance_prompt ? "true" : undefined,
    // Aria is no luwmodel. Only luw_generate_video's and luw_edit_video's engines list orpheus (Luw.ai reads exactly orpheus-1 as Orpheus).
    luwmodel: a.engine === "symphony" ? "symphony-3" : a.engine === "orpheus" ? "orpheus-1" : undefined,
    format: a.format,
    // The picture's size, as luw.ai's forms send it (longcake Generation.resolution_param; uhd=1, sent before 0.3.38, still
    // means 4K there). 2k is the default, so it sends nothing: a free account then gets its own size, never a refusal.
    resolution: a.resolution && a.resolution !== "2k" ? a.resolution.toUpperCase() : undefined,
  };
}

async function referenceParams(ctx: ToolContext, images: string[] | undefined, max = 9): Promise<Params> {
  const urls = await Promise.all((images ?? []).slice(0, max).map((img) => ctx.files.resolve(img, { signal: ctx.signal })));
  return Object.fromEntries(urls.map((url, i) => [`extra_image_${i + 1}`, url]));
}

async function styleTransfer(ctx: ToolContext, value: string | undefined): Promise<string | undefined> {
  if (value === undefined) return undefined;
  return value.trim().toLowerCase() === "persona" ? "persona" : ctx.files.resolve(value, { signal: ctx.signal });
}

/** Drops undefined values so optional API params are omitted rather than sent empty. */
function compact(params: Params): Params {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""));
}

/**
 * The design an edit is made of, as Luw.ai's viewer names it (longcake Generation#link_edit, 2026-12-19): a picture on
 * Luw.ai's CDN. Luw.ai looks it up among the account's own results by its file, so the edit becomes that design's
 * newest version on luw.ai; a picture that is no result of theirs (an upload, someone else's) links to nothing.
 */
export function editOf(url: string): string | undefined {
  try {
    const host = new URL(url).hostname;
    return host.endsWith("luvicdn.com") || host.endsWith("luvicdn.net") ? url : undefined;
  } catch {
    return undefined;
  }
}

/** One param set per variation; with an explicit seed, variations use seed, seed+1, … */
function expand(params: Params, variations = 1): Params[] {
  return Array.from({ length: variations }, (_, i) =>
    compact(typeof params.seed === "number" && i > 0 ? { ...params, seed: params.seed + i } : params),
  );
}

async function generate(ctx: ToolContext, label: string, params: Params, variations?: number, format?: FormatOptions) {
  const outcome = await runJobs(ctx, label, expand(params, variations));
  const source = typeof params.image === "string" ? params.image : undefined;
  return formatOutcome(ctx, outcome, { source, ...format });
}

type MoodBoardMode = keyof typeof MOOD_BOARD_MODES;

const GENERATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } as const;

export function registerGenerateTools(server: Server, deps: Deps) {
  server.registerTool(
    "luw_interior_design",
    {
      title: "Interior design (Interior AI)",
      description:
        "Luw.ai Interior AI: redesign an interior photo — home, office, shop, hotel — in any style while keeping the room's architecture. " +
        "Restyles furniture, materials, colors and lighting. Set empty_room=true to furnish an empty room or turn it into another room type (virtual staging). " +
        `Costs 1 credit per variation (${sizeCredits(1, true)}).`,
      inputSchema: {
        image: imageInput("Photo of the room"),
        prompt: f.prompt,
        styles: f.styles,
        room_type: z.string().optional().describe('Room type, e.g. "Living Room", "Kitchen", "Bedroom", "Home Office" (see luw_list_options kind="interior_types").'),
        empty_room: z.boolean().optional().describe("Furnish from scratch / convert the room to room_type (Fill Empty Room mode)."),
        style_reference: f.styleReference,
        reference_images: f.referenceImages,
        precision: f.designPrecision,
        engine: f.engine,
        resolution: sizeField({ upTo8k: true, aria: true }),
        enhance_prompt: f.designEnhancePrompt,
        format: f.format,
        variations: f.variations,
        persona_id: f.personaId,
      },
      annotations: { title: "Interior design", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, style_transfer, refs] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        styleTransfer(ctx, a.style_reference),
        referenceParams(ctx, a.reference_images),
      ]);
      return generate(
        ctx,
        "Interior AI",
        {
          model: "interior",
          image,
          ...common(a),
          knows: a.room_type,
          fill_room: a.empty_room ? "true" : undefined,
          style_transfer,
          ...refs,
        },
        a.variations,
      );
    }),
  );

  server.registerTool(
    "luw_exterior_design",
    {
      title: "Exterior design (Exterior AI)",
      description:
        "Luw.ai Exterior AI: redesign a building exterior or facade photo — houses, villas, apartments, commercial buildings — in a new architectural style, " +
        "with new materials, colors and landscaping, keeping the structure. " +
        `Costs 1 credit per variation (${sizeCredits(1, true)}).`,
      inputSchema: {
        image: imageInput("Photo of the building"),
        prompt: f.prompt,
        styles: f.styles,
        building_type: z
          .string()
          .optional()
          .describe('Building/space type, e.g. "Modern House Exterior", "Luxury Villa Exterior", "Outdoor Patio" (see luw_list_options kind="exterior_types").'),
        style_reference: f.styleReference,
        reference_images: f.referenceImages,
        precision: f.designPrecision,
        engine: f.engine,
        resolution: sizeField({ upTo8k: true, aria: true }),
        enhance_prompt: f.designEnhancePrompt,
        format: f.format,
        variations: f.variations,
        persona_id: f.personaId,
      },
      annotations: { title: "Exterior design", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, style_transfer, refs] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        styleTransfer(ctx, a.style_reference),
        referenceParams(ctx, a.reference_images),
      ]);
      return generate(
        ctx,
        "Exterior AI",
        { model: "exterior", image, ...common(a), knows: a.building_type, style_transfer, ...refs },
        a.variations,
      );
    }),
  );

  server.registerTool(
    "luw_mood_board",
    {
      title: "Mood board (Mood Board AI)",
      description:
        "Luw.ai Mood Board AI, three ways by mode: render makes a finished, furnished room from a mood board; in_my_space puts a mood board's furniture, materials and colors " +
        "into the user's own room; create_board lays out a mood board with a color palette from pictures of furniture and materials. " +
        `Costs 1 credit per variation (${sizeCredits(1, true)}).`,
      inputSchema: {
        mode: z.enum(Object.keys(MOOD_BOARD_MODES) as [MoodBoardMode, ...MoodBoardMode[]]).describe("What to make (see above)."),
        image: imageInput("render: the mood board. in_my_space: the photo of the user's room. create_board: one of the pieces").optional(),
        reference_images: f.referenceImages.describe(
          "Up to 9 pictures. in_my_space: the mood board, or its pieces one by one. render and create_board: furniture, materials and products to use; image can be left out then.",
        ),
        prompt: f.prompt,
        engine: f.engine,
        resolution: sizeField({ upTo8k: true, aria: true }),
        // No enhance_prompt: the enhancer rewrites the words the mode is read from.
        format: f.format,
        variations: f.variations,
        persona_id: f.personaId,
      },
      annotations: { title: "Mood board", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, refs] = await Promise.all([
        ctx.files.resolveOptional(a.image, { signal: ctx.signal }),
        referenceParams(ctx, a.reference_images),
      ]);
      return generate(
        ctx,
        "Mood Board AI",
        { model: "moodboard", image, ...common({ ...a, styles: [MOOD_BOARD_MODES[a.mode]] }), ...refs },
        a.variations,
        // Only the user's own room is a "before"; a board or a piece is not.
        { source: a.mode === "in_my_space" ? image : undefined },
      );
    }),
  );

  server.registerTool(
    "luw_sketch_to_render",
    {
      title: "Sketch to render (Sketch AI)",
      description:
        "Luw.ai Sketch AI: turn a hand sketch, line drawing, floor-plan perspective or rough draft into a photorealistic render. " +
        `Costs 1 credit per variation (${sizeCredits(1, false)}).`,
      inputSchema: {
        image: imageInput("The sketch or drawing"),
        prompt: f.prompt,
        styles: f.styles,
        space_type: z.string().optional().describe('What the sketch shows, e.g. "Living Room" or "Modern House Exterior".'),
        style_reference: f.styleReference,
        precision: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("How freely the prompt enhancer writes: 90 = precise, 75 = balanced, 40 = creative. Only used with enhance_prompt."),
        engine: f.engine,
        resolution: sizeField({ upTo8k: false }),
        enhance_prompt: f.enhancePrompt,
        format: f.format,
        variations: f.variations,
        persona_id: f.personaId,
      },
      annotations: { title: "Sketch to render", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, style_transfer] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        styleTransfer(ctx, a.style_reference),
      ]);
      return generate(ctx, "Sketch AI", { model: "sketch", image, ...common(a), knows: a.space_type, style_transfer }, a.variations);
    }),
  );

  server.registerTool(
    "luw_render",
    {
      title: "Photorealistic render (Render AI)",
      description:
        "Luw.ai Render AI: turn a 3D model view, CAD/BIM screenshot, clay render or basic visualization into a photorealistic architectural render. " +
        `Costs 1 credit per variation (${sizeCredits(1, true)}).`,
      inputSchema: {
        image: imageInput("The 3D view or base render"),
        prompt: f.prompt,
        reference_images: f.referenceImages,
        // Render AI's own light settings (longcake big_data time_of_day / lighting), as the luw.ai form has them.
        time_of_day: z.enum(["Morning", "Afternoon", "Evening", "Night"]).optional().describe("When the photo is taken: Evening is golden hour. Left out, as the view shows it."),
        lighting: z.enum(["Natural", "Warm", "Cool", "Dramatic"]).optional().describe("The light's character. Left out, as the view shows it."),
        precision: f.precision,
        resolution: sizeField({ upTo8k: true }),
        format: f.format,
        variations: f.variations,
      },
      annotations: { title: "Photorealistic render", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, refs] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        referenceParams(ctx, a.reference_images),
      ]);
      const light = compact({ time_of_day: a.time_of_day, lighting: a.lighting });
      return generate(ctx, "Render AI", { model: "render", image, ...common(a), ...refs, big_data: Object.keys(light).length ? light : undefined }, a.variations);
    }),
  );

  server.registerTool(
    "luw_edit_image",
    {
      title: "Edit image with a prompt (Magic Prompt AI)",
      description:
        "Luw.ai Magic Prompt AI: edit any image with a plain-language instruction: \"make the sofa green velvet\", \"add a pendant lamp over the table\", \"turn it into a night scene\". " +
        "Pass products, materials or a mood board as reference_images to place or apply them. For edits restricted to an exact area, use luw_magic_wand. " +
        // What an edit can't do is from a month of the Luw.ai apps' chats (2026-12-15); changes asked together go in one
        // edit (the owner, 2026-12-18). The same words as the apps' own assistant (luwi2 lib/agent/tools.ts).
        "Changes that belong together go in one call: name them all, then look at the result and fix only what is missing. Moving a piece across the room is two calls: remove it, then add it in its new place. " +
        "When the user drew on the picture (circles, arrows, numbers, a note in red), pass the clean picture as image and their drawn-on copy as marked_image. " +
        "An edit can't reliably mirror or flip a layout, match exact measurements or make a measured drawing: say so before spending. " +
        `Costs 1 credit per variation (${sizeCredits(1, true)}).`,
      inputSchema: {
        image: imageInput("Image to edit"),
        prompt: z.string().min(1).max(4000).describe("The edit to make."),
        marked_image: imageInput(
          "A copy of image with the user's red marks on it (circles, arrows, numbers, a rough sketch, a boxed note) showing where and what to change; no mark stays in the result",
        ).optional(),
        reference_images: f.referenceImages,
        // longcake luw_aspect_ratio: the shapes both of Magic Prompt's engines make.
        aspect_ratio: z
          .enum(["auto", "16:9", "9:16", "1:1", "3:2", "2:3", "4:5", "5:4", "21:9"])
          .optional()
          .describe("The result's shape. Left out (auto), the image's own."),
        engine: f.engine,
        resolution: sizeField({ upTo8k: true, aria: true }),
        enhance_prompt: f.enhancePrompt,
        format: f.format,
        variations: f.variations,
      },
      annotations: { title: "Edit image", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, marked_image, refs] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        ctx.files.resolveOptional(a.marked_image, { signal: ctx.signal }),
        referenceParams(ctx, a.reference_images),
      ]);
      const shape = a.aspect_ratio && a.aspect_ratio !== "auto" ? a.aspect_ratio : undefined;
      return generate(
        ctx,
        "Magic Prompt AI",
        { model: "magicprompt", image, marked_image, ...common(a), ...refs, aspect_ratio: shape, edit_of: editOf(image) },
        a.variations,
      );
    }),
  );

  server.registerTool(
    "luw_magic_wand",
    {
      title: "Masked edit: replace, remove, change material (Magic Wand AI)",
      description:
        "Luw.ai Magic Wand AI: change only a masked area of an image. Give a prompt to add/replace what's there, remove=true to erase it, or material_image to re-surface it " +
        "(e.g. new flooring or wall tiles). The mask is a black-and-white image the same size as the input; white marks the area to change. " +
        "Get masks from luw_segment. Costs 1 credit.",
      inputSchema: {
        image: imageInput("Image to edit"),
        mask_image: imageInput("Black/white mask, white = area to change"),
        prompt: z.string().max(4000).optional().describe("What to put in the masked area."),
        remove: z.boolean().optional().describe("Remove whatever is in the masked area."),
        material_image: z
          .string()
          .optional()
          .describe(`Material/texture to apply to the masked area (${IMAGE_HINT}); luw_list_options kind="materials" has a ready-made catalog.`),
        keep_structure: z.boolean().optional().describe("Preserve the masked area's geometry/lines while changing its look (structure-guided fill)."),
        engine: f.engine,
        enhance_prompt: f.enhancePrompt,
      },
      annotations: { title: "Masked edit", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      if (!a.prompt && !a.remove && !a.material_image) {
        throw new InputError("Tell Magic Wand what to do: pass a prompt, remove=true, or a material_image.");
      }
      const [image, mask_image, material_image] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        ctx.files.resolve(a.mask_image, { signal: ctx.signal }),
        ctx.files.resolveOptional(a.material_image, { signal: ctx.signal }),
      ]);
      return generate(ctx, "Magic Wand AI", {
        model: "magicwand",
        image,
        mask_image,
        material_image,
        ...common(a),
        remove: a.remove ? "true" : undefined,
        controlnet: a.keep_structure ? "true" : undefined,
        edit_of: editOf(image),
      });
    }),
  );

  server.registerTool(
    "luw_landscape_design",
    {
      title: "Landscape & garden design (Landscape AI)",
      description:
        "Luw.ai Landscape AI: design a garden, yard or outdoor area inside a masked region of a photo, with plants chosen for the location's climate and sun exposure. Costs 1 credit.",
      inputSchema: {
        image: imageInput("Photo of the outdoor area"),
        mask_image: imageInput("Black/white mask, white = area to landscape"),
        prompt: f.prompt,
        styles: z.array(z.enum(GARDEN_STYLES)).max(5).optional().describe("Garden styles. With a prompt, they fill in what it leaves open."),
        city: z.string().optional().describe('Location, for climate-appropriate planting, e.g. "Antalya".'),
        sun_exposure: z.string().optional().describe('e.g. "Full sun (6+ hours)", "Partial sun (4 - 6 hours)", "Shade (less than 4 hours)".'),
        enhance_prompt: f.enhancePrompt,
      },
      annotations: { title: "Landscape design", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, mask_image] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        ctx.files.resolve(a.mask_image, { signal: ctx.signal }),
      ]);
      return generate(ctx, "Landscape AI", {
        model: "landscape",
        image,
        mask_image,
        ...common(a),
        // Must be an object (the backend reads big_data["city"]) and must always be present.
        big_data: compact({ city: a.city, sun: a.sun_exposure }),
      });
    }),
  );

  // One tool per image utility: app directories reject a tool that picks its operation from an argument.
  server.registerTool(
    "luw_upscale_image",
    {
      title: "Upscale an image",
      description:
        "Luw.ai Photo Enhance AI: enhance the quality of an image and enlarge it 2x, 3x or 4x (aria, the default, 1 credit), " +
        "or bring it to 2K (1 credit), 4K (2 credits) or 8K (6 credits, paid plans) with resolution (symphony).",
      inputSchema: {
        image: imageInput("Image to upscale"),
        scale: z
          .union([z.literal(2), z.literal(3), z.literal(4), z.literal(8)])
          .optional()
          .describe("Aria's size: 2, 3 or 4 (default 2). 8 is accepted and gives 4x, aria's largest. Symphony is sized by resolution instead."),
        resolution: z
          .enum(["2k", "4k", "8k"])
          .optional()
          .describe(
            "Symphony's size; setting it runs symphony: 2k (1 credit), 4k (2 credits) or 8k (6 credits, on paid plans, always a JPEG). " +
              "Use 8k only when the user asks for 8K.",
          ),
        precision: f.precision,
        // Aria here, as the luw.ai form opens.
        engine: engineField(
          "aria",
          "Luw.ai model: aria (the default, enlarges by scale) or symphony (higher quality, sized by resolution, 2k when left out). " +
            "Use symphony when the user chose it in this conversation.",
        ),
      },
      annotations: { title: "Upscale image", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      // Only Symphony has the resolutions, so asking for one picks it. There hd is the size, not the scale
      // (longcake Generation.enhance_size: 8 = 8K for 6 credits, 4 = 4K for 2), so a scale never reaches Symphony.
      const symphony = a.engine === "symphony" || a.resolution !== undefined;
      const image = await ctx.files.resolve(a.image, { signal: ctx.signal });
      return generate(ctx, "Photo Enhance AI", {
        model: "enhance",
        image,
        edit_of: editOf(image),
        hd: symphony ? { "2k": "2", "4k": "4", "8k": "8" }[a.resolution ?? "2k"] : String(a.scale === 8 ? 4 : (a.scale ?? 2)),
        ...common({ precision: a.precision, engine: symphony ? "symphony" : "aria" }),
      });
    }),
  );

  server.registerTool(
    "luw_expand_image",
    {
      title: "Expand a cropped photo",
      description: "Luw.ai Expand AI: outpaint a tightly cropped architectural or interior photo to a wider view. Costs 1 credit.",
      inputSchema: {
        image: imageInput("Photo to expand"),
        precision: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("How far to extend each side, as a share of the photo's size: 90+ about 10%, 61-89 about 17%, 60 or less about 25% (default)."),
        // longcake EXPAND_LEVELS, the luw.ai form's three sizes; it takes the place of precision.
        size: z
          .enum(["small", "medium", "large"])
          .optional()
          .describe("A wider view than precision gives: small adds about 17% on each side, medium 35%, large 60%. Takes the place of precision."),
        format: f.format,
      },
      annotations: { title: "Expand image", ...GENERATE },
    },
    handler(deps, async (a, ctx) =>
      generate(ctx, "Expand AI", {
        model: "expand",
        image: await ctx.files.resolve(a.image, { signal: ctx.signal }),
        precise: a.precision,
        expand_level: a.size && { small: "min", medium: "normal", large: "max" }[a.size],
        format: a.format,
      }),
    ),
  );

  server.registerTool(
    "luw_remove_furniture",
    {
      title: "Empty a room",
      description: `Luw.ai Remove Furniture AI: remove the furniture from a room photo, keeping walls, floor and windows. Costs 1 credit (${sizeCredits(1, true)}).`,
      inputSchema: {
        image: imageInput("Photo of the furnished room"),
        precision: f.precision,
        resolution: sizeField({ upTo8k: true, free: "2k" }),
        format: f.format,
      },
      annotations: { title: "Remove furniture", ...GENERATE },
    },
    handler(deps, async (a, ctx) =>
      generate(ctx, "Remove Furniture AI", {
        model: "removefurniture",
        image: await ctx.files.resolve(a.image, { signal: ctx.signal }),
        ...common({ precision: a.precision, resolution: a.resolution }),
        format: a.format,
      }),
    ),
  );

  server.registerTool(
    "luw_vectorize_image",
    {
      title: "Convert an image to SVG",
      description:
        "Luw.ai Vector AI: convert a photo or drawing into a clean SVG vector. Costs 1 credit (aria, the default) or 2 (symphony, which keeps finer lines and small details).",
      inputSchema: {
        image: imageInput("Photo or drawing to vectorize"),
        // Aria here, as the luw.ai form opens: Symphony costs 2 credits instead of 1 (longcake COST_EXTRAS["vector"]).
        engine: engineField(
          "aria",
          "Luw.ai model: aria (the default, 1 credit) or symphony (2 credits; a larger line drawing and a finer vectorizer, for facades and other detailed subjects). " +
            "Use symphony when the user chose it in this conversation or asks for more detail.",
        ),
      },
      annotations: { title: "Vectorize image", ...GENERATE },
    },
    handler(deps, async (a, ctx) =>
      generate(ctx, "Vector AI", { model: "vector", image: await ctx.files.resolve(a.image, { signal: ctx.signal }), ...common({ engine: a.engine }) }),
    ),
  );

  server.registerTool(
    "luw_background",
    {
      title: "Remove or replace background",
      description:
        "Luw.ai Change Background: cut out a product/object from its background (transparent PNG) — or, with a prompt, place it in a new generated scene for marketing shots " +
        '("on a marble kitchen counter, morning light"); style_reference is a photo whose place, colors and light the new scene follows, with a prompt or in its place. ' +
        "Omit both to just remove the background. " +
        `Costs 1 credit (with a new background, ${sizeCredits(1, true)}).`,
      inputSchema: {
        image: imageInput("Product or object photo"),
        prompt: z.string().max(4000).optional().describe("New background to generate. Leave empty, with no style_reference, to remove the background."),
        style_reference: imageInput("Photo to take the new background's kind of place, colors and light from").optional(),
        engine: f.engine,
        resolution: sizeField({ upTo8k: true, aria: true, free: "2k" }).describe(
          "With a new background: picture size 1k, 2k (the default), 4k (+1 credit) or 8k with symphony (+5 credits; aria stops at 4k). " +
            "Free accounts get 2k; larger sizes are on paid plans. A cut-out keeps the photo's size.",
        ),
        enhance_prompt: f.enhancePrompt,
      },
      annotations: { title: "Background", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, style_transfer] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        ctx.files.resolveOptional(a.style_reference, { signal: ctx.signal }),
      ]);
      if (!a.prompt?.trim() && !style_transfer) {
        return generate(ctx, "Remove Background AI", { model: "removebg", image, ...common({ engine: a.engine }) });
      }
      return generate(ctx, "Change Background AI", { model: "changebg", image, ...common(a), style_transfer });
    }),
  );

  server.registerTool(
    "luw_segment",
    {
      title: "Segment objects into masks (Segment AI)",
      description:
        "Luw.ai Segment AI: detect objects in a photo and return black-and-white masks as image URLs — every object (wall, floor, sofa, …) or only what you describe in prompt. " +
        "Feed a mask URL into luw_magic_wand or luw_landscape_design to edit exactly that area. Costs 1 credit.",
      inputSchema: {
        image: imageInput("Photo to segment"),
        prompt: z.string().max(500).optional().describe('What to segment, e.g. "walls", "the sofa", "lawn". Omit to segment everything.'),
        labels: z
          .array(z.string())
          .max(20)
          .optional()
          .describe('Keep only masks whose label contains one of these words (e.g. ["floor", "wall"]).'),
      },
      annotations: { title: "Segment", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const image = await ctx.files.resolve(a.image, { signal: ctx.signal });
      const params = a.prompt?.trim() ? { model: "segmentprompt", image, prompt: a.prompt } : { model: "segment", image };
      const emptyHint = a.prompt?.trim()
        ? `Nothing matching "${a.prompt.trim()}" was found. Try another word (e.g. "carpet" for a floor), or omit prompt to get every object's mask and pick with labels.`
        : "No objects were detected in this image.";
      return generate(ctx, "Segment AI", params, 1, { maskLabels: a.labels, emptyHint });
    }),
  );

  server.registerTool(
    "luw_generate_image",
    {
      title: "Text to image (Fluw AI)",
      description:
        "Luw.ai Fluw AI: generate a photorealistic image or illustration from a text prompt (optionally guided by an input image) — concept art, interiors, products, marketing visuals. " +
        'Set format="svg" for a vector illustration (Fluw Vector AI). ' +
        `Costs 2 credits per image (${sizeCredits(2, false)}).`,
      inputSchema: {
        prompt: z.string().min(1).max(4000).describe("What to generate."),
        aspect_ratio: z
          .enum(["16:9", "3:2", "4:3", "1:1", "3:4", "2:3", "9:16"])
          .optional()
          .describe("Picture shape; 3:2 and 2:3 come out as 4:3 and 3:4."),
        styles: f.styles,
        image: imageInput("Optional guide image").optional(),
        resolution: sizeField({ upTo8k: false, free: "2k" }).describe(
          "Picture size: 1k, 2k (the default) or 4k (+1 credit). Free accounts get 2k; 4k is on paid plans. svg ignores it.",
        ),
        enhance_prompt: f.enhancePrompt,
        seed: f.seed,
        format: z
          .enum(["jpg", "png", "webp", "svg"])
          .optional()
          .describe("Output format; svg switches to Fluw Vector AI, which ignores aspect_ratio and seed."),
        variations: f.variations,
      },
      annotations: { title: "Text to image", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const image = await ctx.files.resolveOptional(a.image, { signal: ctx.signal });
      // Fluw makes a new picture: a guide image isn't a "before", so the viewer shows the result alone.
      const newPicture = { source: undefined };
      if (a.format === "svg") {
        return generate(
          ctx,
          "Fluw Vector AI",
          { model: "fluwvector", image, prompt: a.prompt, enhance_prompt: a.enhance_prompt ? "true" : undefined },
          a.variations,
          newPicture,
        );
      }
      return generate(ctx, "Fluw AI", { model: "fluw", image, ...common(a), aspect_ratio: a.aspect_ratio }, a.variations, newPicture);
    }),
  );

  server.registerTool(
    "luw_generate_pattern",
    {
      title: "Seamless pattern / texture (Pattern AI)",
      description:
        "Luw.ai Pattern AI: generate a seamless, tileable pattern or texture — tiles, wallpaper, fabric, terrazzo, wood, stone — ready to repeat across a surface. Costs 1 credit.",
      inputSchema: {
        prompt: z.string().min(1).max(4000).describe('The pattern, e.g. "blue and white Moroccan zellige tiles".'),
        image: imageInput("Optional reference image").optional(),
        // Any other number (older clients sent 768 or 1024) means the full size.
        size: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("512 for a small tile; leave it out for the full size. aria: 1024 px small, 2048 px full; symphony: 512 px small, 1024 px full."),
        engine: f.engine,
        format: f.format,
      },
      annotations: { title: "Pattern", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      // The backend's only size switch: texture -1 is the small tile, anything else the full size.
      const texture = a.size === 512 ? -1 : undefined;
      const image = await ctx.files.resolveOptional(a.image, { signal: ctx.signal });
      return generate(ctx, "Pattern AI", { model: "pattern", image, ...common(a), texture }, undefined, { tile: true });
    }),
  );

  server.registerTool(
    "luw_generate_video",
    {
      title: "Image to cinematic video (Video AI)",
      description:
        "Luw.ai Video AI (Motion): animate a design image into a short cinematic video — fly-throughs, dolly moves, drone shots, reveals. " +
        "Camera motions: A Forward Dolly, Flythrough Cinematic, Return to Empty Room, Lighting and Color Details, Drone flying to center, Dramatic Zoom Out, " +
        "Reverse Zoom In, Slow Pull Back, Reveal Zoom, Ground to Sky Tilt, Side Tracking Zoom, Aerial Descent. " +
        "Pass end_image to make the video end on that frame, e.g. the original photo as image and its redesign as end_image for a before → after transition. " +
        // Luw.ai 2026-12-21 (longcake a72e6a41): with references the engine's reference model makes the video, image still its start.
        'Pass references (pictures, or .mp4 videos for a camera move, an action or a look) for what goes in it; in the prompt the first picture is "Image 1" and the first video "Video 1". ' +
        "A video in references is 2 to 15 seconds, three at most and 15 seconds in all; its seconds add to the price " +
        '(film_credits in luw_list_options kind="video_models"). Pictures add nothing on symphony and orpheus. ' +
        "Takes a few minutes — expect a processing_url to collect with luw_get_result. " +
        // The two figures this description always gave. Every other price is Luw.ai's own table, read when asked
        // (luw_list_options kind="video_models"): no price and no price rule is kept in this repo.
        "Costs 20 credits (symphony, the default) or 10 (aria) for the usual video of 8 seconds at 1080p, with or without end_image. " +
        'Another duration or resolution, and orpheus, cost what luw_list_options kind="video_models" lists.',
      inputSchema: {
        image: imageInput("Start frame (a render or photo)"),
        end_image: imageInput("Optional end frame the video moves to; use the start frame's aspect ratio").optional(),
        prompt: z.string().max(4000).optional().describe("What should happen in the video."),
        references: z
          .array(imageInput("Reference picture or .mp4 video"))
          .max(9)
          .optional()
          .describe(
            'Up to 9 pictures or videos to use in it (a sofa, a material, a person, a camera move), "Image 1" and "Video 1" onward in the prompt. ' +
              "A video: an MP4 of 2 to 15 seconds at 24 to 60 fps (public https:// link ending in .mp4; the local npx server also accepts a file path); " +
              "three at most, 15 seconds in all. Luw.ai refuses more before any credit is taken.",
          ),
        camera_motion: z.string().optional().describe('One of the camera motions listed above, e.g. "Flythrough Cinematic".'),
        // Orpheus is Video AI's third model (the owner, 2026-12-20). Symphony stays the default, as the luw.ai form opens.
        engine: engineField(
          "symphony",
          "Luw.ai model: symphony (Symphony-3, the default: the higher quality), aria (quicker, for everyday work) or " +
            "orpheus (the strongest model, for the most credits). " +
            "If the user picked a model earlier in this conversation, use that one. " +
            'Use orpheus only when the user chose it in this conversation; otherwise ask them first, with its price from luw_list_options kind="video_models".',
          VIDEO_ENGINES,
        ),
        duration: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Length in whole seconds (default 8): aria makes 4 to 12, symphony 4 to 15, orpheus 4 to 30. " +
              "Luw.ai refuses a length the model doesn't make, before any credit is taken.",
          ),
        resolution: z
          .enum(["480p", "720p", "1080p", "4k"])
          .optional()
          .describe(
            "Output size (default 1080p): aria and symphony make 480p, 720p and 1080p; orpheus 720p, 1080p and 4k. " +
              "Luw.ai refuses a size the model doesn't make, before any credit is taken.",
          ),
      },
      annotations: { title: "Video", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, end_image, refs] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        ctx.files.resolveOptional(a.end_image, { signal: ctx.signal }),
        referenceParams(ctx, a.references),
      ]);
      return generate(ctx, "Video AI", {
        model: "video",
        image,
        end_image,
        ...refs,
        // Not common(a): it reads a resolution as the image tools' 4K switch (uhd).
        ...common({ prompt: a.prompt, engine: a.engine, styles: a.camera_motion ? [a.camera_motion] : undefined }),
        // Sent only when given: without them the request is the one it always was, and Luw.ai makes 8 seconds at 1080p.
        duration: a.duration,
        resolution: a.resolution,
      });
    }),
  );

  server.registerTool(
    "luw_edit_video",
    {
      title: "Video edit (Video Edit AI)",
      description:
        "Luw.ai Video Edit AI: change a video and keep its camera movement, framing, timing and motion. Any change: a 3D walkthrough or previs " +
        "(a Luw Studio shot, SketchUp, Blender, Revit) made into real footage, other materials, light, season or style, things added or removed. " +
        "The result runs as long as the video, 4 to 30 seconds. " +
        // Emir 2026-12-19: an agent wrote "Video 1 is a real football match" for a grey previs. The model is told what it
        // is looking at first, then what it becomes.
        'In the prompt call the video "Video 1". Say what Video 1 is now (a grey 3D previs, a phone video of a room, a render), then what it ' +
        "becomes or what changes, with materials and light, naming what each shape or colour really is when that isn't clear (the red figures " +
        "are players in red kits), then that the camera movement, framing, positions and timing of Video 1 stay. Keep it short and plain. " +
        'Pictures of what to put in it (a sofa, a material, a person, a look) go in reference_images; the prompt calls the first "Image 1". ' +
        `Credits go by the video's length, the resolution and the model, rounded up; for 10 seconds: ${videoEditPrices(10)}. ` +
        "Tell the user the price and let them choose the model and resolution before running it. " +
        "Takes several minutes — expect a processing_url to collect with luw_get_result.",
      inputSchema: {
        video: z
          .string()
          .min(1)
          .describe("The video: an MP4 of 4 to 30 seconds (public https:// link ending in .mp4; the local npx server also accepts a file path)."),
        prompt: z.string().min(1).max(4000).describe("What Video 1 is now, what it becomes or what changes, and what stays (see above)."),
        resolution: z.enum(["480p", "720p", "1080p", "4k"]).optional().describe("Output size (default 720p); 480p is aria only, 4k is symphony and orpheus only."),
        // Aria here, the fewest credits. The words name no figure: the prices in the description are the live ones.
        engine: engineField(
          "aria",
          "Luw.ai model: aria (the default, for the fewest credits), symphony (for more) or orpheus (for the most). " +
            "Use symphony or orpheus only when the user chose it in this conversation; otherwise ask them first, with the prices.",
          VIDEO_ENGINES,
        ),
        // Symphony has no silent film: Luw.ai refuses audio=0 there before any credit is taken.
        sound: z.boolean().optional().describe("false for a silent film, on aria and orpheus only (symphony refuses it). Default: with sound, at no extra cost."),
        // longcake 21d187ce (2026-12-19): extra_image_1..9 (nine since 2026-12-21), "Image 1" to the engine; no engine bills them. An edit keeps
        // the film's own shape (57a04623), so there is no aspect_ratio: it was read only for task=reference.
        reference_images: z
          .array(imageInput("Reference picture"))
          .max(9)
          .optional()
          .describe('Up to 9 pictures to use in the change (a sofa, a material, a person, a style), "Image 1" onward in the prompt.'),
        thumbnail: imageInput("Optional picture for the film's card in the user's Luw.ai library").optional(),
      },
      annotations: { title: "Video edit", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [video_url, thumbnail, refs] = await Promise.all([
        ctx.files.resolve(a.video, { signal: ctx.signal }),
        ctx.files.resolveOptional(a.thumbnail, { signal: ctx.signal }),
        referenceParams(ctx, a.reference_images),
      ]);
      return generate(ctx, "Video Edit AI", {
        model: "videoedit",
        video_url,
        ...common({ prompt: a.prompt, engine: a.engine }),
        resolution: a.resolution,
        // Luw.ai's switch: audio "0" is silent, anything else has sound.
        audio: a.sound === false ? "0" : undefined,
        ...refs,
        thumbnail,
      });
    }),
  );

  // Video Enhance AI, Luw.ai's videoenhance (the owner, 2026-12-20). Its prices are Luw.ai's own table, read when
  // asked (luw_list_options kind="video_enhance_models"): no price and no price rule is kept in this repo. Which
  // engine takes 60 fps or a sharpness is Luw.ai's rule too: it refuses the rest before any credit is taken.
  server.registerTool(
    "luw_enhance_video",
    {
      title: "Enhance a video (Video Enhance AI)",
      description:
        "Luw.ai Video Enhance AI: make a video sharper and larger, at 1080p or 4K, keeping what it shows, its motion and its length: " +
        "a phone video of a room, a soft or old clip, a render or a video another tool made. 60 fps adds frames for smoother motion. " +
        "Videos of 1 to 60 seconds; the result runs as long. " +
        "Credits go by the video's length, its frame rate, the size asked and the engine: " +
        'luw_list_options kind="video_enhance_models" lists them for an example video, and with video_url for this video exactly. ' +
        "Tell the user the price before running it. " +
        "Takes several minutes — expect a processing_url to collect with luw_get_result.",
      inputSchema: {
        video_url: z
          .string()
          .min(1)
          .describe("The video: an MP4 of 1 to 60 seconds (public https:// link ending in .mp4; the local npx server also accepts a file path)."),
        engine: engineField(
          "symphony",
          "Luw.ai model: symphony (the default: rebuilds fine detail so it looks natural), aria (faithful: adds nothing that isn't there; the fewest credits) or " +
            "orpheus (the strongest detail rebuild, for the most credits). " +
            "If the user picked a model earlier in this conversation, use that one. " +
            'Use orpheus only when the user chose it in this conversation; otherwise ask them first, with its price from luw_list_options kind="video_enhance_models".',
          VIDEO_ENGINES,
        ),
        resolution: z.enum(["1080p", "4k"]).optional().describe("Output size: 1080p or 4k (the default)."),
        fps: z
          .literal(60)
          .optional()
          .describe(
            "60 for smoother motion: frames are added between the video's own. aria and orpheus only (symphony refuses it), for more credits. " +
              "Left out, the video keeps its frame rate.",
          ),
        sharpness: z
          .number()
          .int()
          .min(1)
          .max(5)
          .optional()
          .describe("orpheus only: 1 (softest, most natural) to 5 (sharpest). Left out, the engine's own."),
      },
      annotations: { title: "Enhance video", ...GENERATE },
    },
    handler(deps, async (a, ctx) =>
      generate(ctx, "Video Enhance AI", {
        model: "videoenhance",
        video_url: await ctx.files.resolve(a.video_url, { signal: ctx.signal }),
        // Aria is no luwmodel. Video Enhance AI's models are symphony-1 and orpheus-1, not the image tools' symphony-3.
        luwmodel: a.engine === "symphony" ? "symphony-1" : a.engine === "orpheus" ? "orpheus-1" : undefined,
        // Each sent only when given: left out, Luw.ai makes 4k at the video's own frame rate.
        resolution: a.resolution,
        fps: a.fps,
        sharpness: a.sharpness,
      }),
    ),
  );

  server.registerTool(
    "luw_image_to_3d",
    {
      title: "Image to 3D model (3DGen AI)",
      description:
        "Luw.ai 3DGen AI: generate a textured 3D model (GLB) from a photo of an object — furniture, decor, products. Add up to 3 photos from other angles for better accuracy. " +
        "For text-to-3D, first make an image with luw_generate_image. Costs 3 credits (aria, the default) or 8 (symphony, which adds a high-detail texture pack).",
      inputSchema: {
        image: imageInput("Photo of the object"),
        extra_angles: z.array(imageInput("Another angle of the same object")).max(3).optional(),
        // Aria here: Symphony costs 8 credits instead of 3. Its one difference is the texture pack, which longcake adds
        // to every Symphony request (Generation.gen3d_symphony?, 2026-12-05); texture is no longer read.
        engine: engineField(
          "aria",
          "Luw.ai model: aria (the default, 3 credits) or symphony (8 credits; adds the high-detail texture pack). " +
            "Use symphony only when the user chose it in this conversation; otherwise ask them first, with both prices.",
        ),
        reflections: z.boolean().optional().describe("Reflective (PBR) materials. Paid accounts only."),
        simplify: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("1 = lighter mesh (150K triangles instead of 500K). Free accounts always get the lighter mesh."),
      },
      annotations: { title: "Image to 3D", ...GENERATE },
    },
    handler(deps, async (a, ctx) => {
      const [image, refs] = await Promise.all([
        ctx.files.resolve(a.image, { signal: ctx.signal }),
        referenceParams(ctx, a.extra_angles, 3),
      ]);
      return generate(ctx, "3DGen AI", {
        model: "3dgen",
        image,
        ...refs,
        ...common({ engine: a.engine }),
        reflect: a.reflections ? 1 : undefined,
        simplify: a.simplify || undefined,
      });
    }),
  );
}

export const GENERATE_TOOL_NAMES = [
  "luw_interior_design",
  "luw_exterior_design",
  "luw_mood_board",
  "luw_sketch_to_render",
  "luw_render",
  "luw_edit_image",
  "luw_magic_wand",
  "luw_landscape_design",
  "luw_upscale_image",
  "luw_expand_image",
  "luw_remove_furniture",
  "luw_vectorize_image",
  "luw_background",
  "luw_segment",
  "luw_generate_image",
  "luw_generate_pattern",
  "luw_generate_video",
  "luw_edit_video",
  "luw_enhance_video",
  "luw_image_to_3d",
];
