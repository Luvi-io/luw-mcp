import { basename } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { errorMessage, LuwApiError, type Params } from "../client.js";
import { handler, type Deps, type Server, type ToolContext } from "../context.js";
import { InputError, isDocument } from "../files.js";
import { assetUrl, parseData } from "../resources.js";
import { readTile, sheetOf, TILE } from "../sheet.js";

// A Luw.ai project (a "board" in the API) and its page: the pictures laid out as one page the user shows clients with a
// link or publishes as a website. These are the tools luw.ai's own assistant has inside a project (luwi2
// lib/agent/project/pack.ts: find_designs, add_to_project, set_page, open_publish), one action each as the app
// directories want them. The page is luwi2's document (lib/present/types Doc), saved whole with its rev (longcake
// V2::BoardPagesController); a save that lost to another is made again on that one, so nothing anyone else saved
// (the editor open in a tab, a client's notes) is written over. Publishing is the user's own press in luw.ai, as it is
// for luw.ai's assistant (the owner, 2026-12-20): they pick the address there.

const APP = "https://app.luw.ai";
const SHOWN = 24;

/* ── The page document, as luwi2 lib/present/types keeps it ── */

type PicBlock = {
  id: string;
  k: "pic";
  media: number | string;
  url: string;
  kind?: "image" | "video" | "glb";
  poster?: string;
  r?: number;
  light?: number;
  before?: string;
  compare?: boolean;
  wide?: boolean;
  note?: string;
};
type TextBlock = { id: string; k: "text"; text: string };
type HeadBlock = { id: string; k: "head"; title: string; meta: string; text: string };
/** What else a page holds (luwi2 lib/present/types: an offer, the brief, the materials, whatever comes next): kept where it is, never rewritten here. */
type OtherBlock = { id: string; k: "offer" | "brief" | "mat"; title?: string; [more: string]: unknown };
type Block = PicBlock | TextBlock | HeadBlock | OtherBlock;
type Paint = { bg?: string; font?: string };
type Doc = {
  /** The page's language when the designer chose one (luwi2 lib/present/lang). */
  lang?: string;
  title: string;
  intro: string;
  by: string;
  phone?: string;
  email?: string;
  cover: string | null;
  theme: string;
  paint?: Paint;
  blocks: Block[];
  [more: string]: unknown;
};
type Page = {
  rev: number;
  doc: Doc;
  /** The language the page is in, as the app last saved it. */
  lang?: string | null;
  public: boolean;
  token: string | null;
  site_url?: string | null;
  links?: unknown[];
  reactions?: { block?: string; kind?: string; to?: string; done?: boolean; designer?: boolean }[];
};

// luwi2 lib/present/themes.ts: the looks, the title faces and the colour rule.
const LOOKS = [
  ["light", "Light: white, calm, large titles"],
  ["dark", "Dark: like a cinema, only the pictures are lit"],
  ["editorial", "Magazine: a large serif and sharp edges, like print"],
  ["wall", "Gallery: plenty of space around every picture"],
  ["office", "Office: the words stay on the left while the pictures go by, as on an architect's site"],
  ["sheet", "Blueprint: blue drawing paper, thin white lines, a title block"],
  ["poster", "Poster: bright colours and giant letters"],
] as const;
const LOOK_IDS = LOOKS.map(([id]) => id) as [string, ...string[]];
const FONT_IDS = ["sans", "serif", "grotesk", "mono", "display"] as const;
const isColour = (s: string) => /^#[0-9a-f]{6}$/i.test(s);

const newId = () => Math.random().toString(36).slice(2, 10);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/* ── Pictures ── */

/** A file's key, the same on the raw bucket and on the resizer. */
export function fileOf(url: unknown): string | undefined {
  if (typeof url !== "string" || !url) return undefined;
  try {
    return new URL(url).pathname.replace(/^\/img\//, "/");
  } catch {
    return undefined;
  }
}

const RASTER = /\.(jpe?g|png|webp|avif)$/i;

/** A small copy of a Luw.ai picture from its resizer (luwi2 lib/media/cdn.ts), or nothing for another file. */
export function small(url: string, w: number, format = "jpg", h?: number): string | undefined {
  try {
    const u = new URL(url);
    if (!RASTER.test(u.pathname)) return undefined;
    const key = u.hostname === "i.luvicdn.com" ? u.pathname : u.hostname === "luvicdn.net" && u.pathname.startsWith("/img/") ? u.pathname.slice(4) : null;
    return key ? `https://luvicdn.net/img${key}?w=${w}${h ? `&h=${h}&fit=crop` : ""}&fm=${format}&q=75` : undefined;
  } catch {
    return undefined;
  }
}

/** "file": a drawing or a paper, which a page doesn't show. */
const kindOf = (url: string): "image" | "video" | "glb" | "file" => (/\.(mp4|mov|webm)(\?|$)/i.test(url) ? "video" : /\.(glb|gltf)(\?|$)/i.test(url) ? "glb" : isDocument(url) ? "file" : "image");

/** Width over height, read from a small PNG copy's header (the page lays its rows out by it before anything loads). */
async function ratioOf(ctx: ToolContext, url: string): Promise<number | undefined> {
  const copy = small(url, 200, "png");
  if (!copy) return undefined;
  try {
    const response = await ctx.fetch(copy, { signal: ctx.signal });
    if (!response.ok) return undefined;
    const head = Buffer.from(await response.arrayBuffer());
    if (head.length < 24 || head.readUInt32BE(12) !== 0x49484452) return undefined;
    const w = head.readUInt32BE(16);
    const h = head.readUInt32BE(20);
    return w && h ? Math.round((w / h) * 1000) / 1000 : undefined;
  } catch {
    return undefined;
  }
}

/** The pictures for the model to look at as one sheet, each tile marked with its label (src/sheet.ts); nothing when
 *  none of them can be fetched (a sheet of grey tiles is nothing to choose by). */
async function pictures(ctx: ToolContext, items: { label: string; url: string }[]): Promise<CallToolResult["content"]> {
  if (!ctx.config.inlineImages || !items.length) return [];
  const list = items.slice(0, SHOWN);
  const tiles = await Promise.all(
    list.map(async ({ url }) => {
      const copy = small(url, TILE.w - 4, "jpg", TILE.h - 4);
      if (!copy) return null;
      try {
        const response = await ctx.fetch(copy, { signal: ctx.signal });
        if (!response.ok) return null;
        const data = new Uint8Array(await response.arrayBuffer());
        return data.length > 400_000 ? null : readTile(data);
      } catch {
        return null;
      }
    }),
  );
  if (!tiles.some(Boolean)) return [];
  return [{ type: "image", data: sheetOf(tiles, list.map((x) => x.label)).toString("base64"), mimeType: "image/jpeg" }];
}

/* ── Designs: what the user made ── */

// The tools people show their results of, in the order an architect looks for them (luwi2 lib/api/mine.ts), and
// API: what they made through the API and this server.
const FROM = ["Exterior", "Interior", "Render", "Sketch", "Landscape", "MagicPrompt", "MagicWand", "Fluw", "Enhance", "API"] as const;

type Design = { picture: string; before?: string; tool?: string; made?: string; prompt?: string };

/** A finished picture from a generations list row or a favorite, at its newest edit (luwi2 asEdited). */
function designOf(row: Params, tool: string): Design | null {
  const data = parseData(row.data ?? row.modal_data);
  const output = assetUrl({ ...row, data: JSON.stringify(data), output: row.output ?? row.image });
  if (!output || kindOf(output) !== "image" || /\.svg(\?|$)/i.test(output) || row.temp || data.error || data.errors) return null;
  const edited = typeof row.edited === "string" && /^https:\/\//.test(row.edited) ? row.edited : undefined;
  const source = [data.image, data.control_image, row.control_image].find((u): u is string => typeof u === "string" && /^https:\/\//.test(u));
  const before = edited ? output : source && source !== output ? source : undefined;
  const prompt = typeof data.prompt === "string" ? data.prompt.trim() : "";
  const made = typeof row.created_at === "string" ? row.created_at.slice(0, 10) : undefined;
  return { picture: edited ?? output, ...(before ? { before } : {}), tool: String(row.section ?? tool), ...(made ? { made } : {}), ...(prompt ? { prompt: clip(prompt, 90) } : {}) };
}

async function made(ctx: ToolContext, tool: string, page: number, limit: number): Promise<Design[]> {
  const body = await ctx.client.request<{ generations?: Params[] }>("GET", `/generations/${encodeURIComponent(tool)}`, { query: { limit, page }, signal: ctx.signal });
  return (body.generations ?? []).flatMap((row) => designOf(row, tool) ?? []);
}

async function liked(ctx: ToolContext, tool: string): Promise<Design[]> {
  const body = await ctx.client.request<{ personas?: { likes?: Params[] }[] }>("GET", `/favorites/${encodeURIComponent(tool)}`, { signal: ctx.signal });
  return (body.personas ?? []).flatMap((p) => (p.likes ?? []).flatMap((row) => designOf(row, tool) ?? []));
}

const newest = (a: Design, b: Design) => String(b.made ?? "").localeCompare(String(a.made ?? ""));

/* ── A project ── */

type Media = { id: number; url: string; control_image?: string; extras?: string; created_at?: string; folder_id?: number | null };
type Folder = { id: number; name: string; parent_id?: number | null };
type Board = { id: number; name: string; level?: number; media?: Media[]; folders?: Folder[] };
type Item = Pick<PicBlock, "media" | "url" | "poster" | "before" | "light"> & { kind: ReturnType<typeof kindOf> };
type Shown = Item & { kind: NonNullable<PicBlock["kind"]> };

const getBoard = async (ctx: ToolContext, id: number) => {
  const board = (await ctx.client.request<{ board?: Board }>("GET", `/boards/${id}`, { signal: ctx.signal })).board;
  if (!board) throw new InputError(`There is no project ${id} in this account. luw_list_projects lists them.`);
  return board;
};

/** The file a project's picture was added from (luwi2 lib/gen/to-project addedFrom). */
const addedFrom = (m: Media) => {
  const d = parseData(m.extras);
  return typeof d.added_from === "string" ? d.added_from : undefined;
};

/** A project's design as its page shows it (luwi2 components/present/item itemOf): the real file, its still, its photo. */
function itemOf(m: Media): Item {
  const data = parseData(m.extras);
  const url = assetUrl({ output: m.url, data: JSON.stringify(data) }) ?? m.url;
  const kind = kindOf(url);
  // The photo it was made from: kept beside it, or in the design's own data (luwi2 normalizeGen).
  const photo = m.control_image || (typeof data.control_image === "string" ? data.control_image : "");
  const still = kind === "image" ? undefined : [m.url, photo].find((u) => u && u !== url && RASTER.test(fileOf(u) ?? ""));
  const before = kind === "image" && /^https:/.test(photo) && photo !== url ? photo : undefined;
  return { media: m.id, url, kind, ...(still ? { poster: still } : {}), ...(before ? { before } : {}), ...(kind === "glb" ? { light: data.luwmodel ? 0.5 : 2.2 } : {}) };
}

const designsOf = (b: Board) => [...(b.media ?? [])].sort((x, y) => y.id - x.id);
/** What a page can show of it: everything but the papers and drawings (luwi2 itemOf). */
const shownOf = (m: Media): Shown | null => {
  const item = itemOf(m);
  return item.kind === "file" ? null : (item as Shown);
};

/** One thing of a project as the model reads it: what it is, its name, how it was made and where it lies. */
function described(m: Media, folders: Map<number, string>) {
  const data = parseData(m.extras);
  const item = itemOf(m);
  const said = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? clip(v.trim(), n) : undefined);
  const fields = {
    name: said(data.file_name, 120),
    folder: m.folder_id ? folders.get(m.folder_id) : undefined,
    tool: said(data.model, 40),
    prompt: said(data.prompt, 200),
    before: item.before,
    made: m.created_at?.slice(0, 10),
  };
  return { id: `p${m.id}`, kind: item.kind, picture: item.url, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v)) };
}
const idOf = (b: PicBlock) => (typeof b.media === "number" ? `p${b.media}` : undefined);
const refOf = (ref: unknown) => (typeof ref === "string" && /^p?\d+$/i.test(ref.trim()) ? Number(ref.trim().replace(/^p/i, "")) : null);

async function getPage(ctx: ToolContext, id: number): Promise<Page | null> {
  return (await ctx.client.request<{ page?: Page | null }>("GET", `/board_pages/${id}`, { signal: ctx.signal })).page ?? null;
}

/** The page as the model reads it (luwi2 pageWords): what is on it and what can change. A phone or an email is never repeated. */
function pageWords(page: Page) {
  const d = page.doc;
  const pics = d.blocks.filter((b): b is PicBlock => b.k === "pic");
  const coverPic = d.cover ? pics.find((b) => b.url === d.cover || fileOf(b.url) === fileOf(d.cover)) : undefined;
  let after = "start";
  const words = d.blocks.flatMap((b): { after: string; title?: string; meta?: string; text?: string }[] => {
    if (b.k === "pic") return (after = idOf(b) ?? after), [];
    if (b.k === "head") return [{ after, title: clip(b.title, 120), ...(b.meta ? { meta: clip(b.meta, 80) } : {}), ...(b.text ? { text: clip(b.text, 400) } : {}) }];
    return b.k === "text" ? [{ after, text: clip(b.text, 400) }] : [];
  });
  const notes = (page.reactions ?? []).filter((r) => r.kind === "note");
  return {
    title: d.title,
    intro: clip(d.intro ?? "", 400),
    look: d.theme,
    pictures: pics.map((b) => idOf(b) ?? "from the archive"),
    wide: pics.filter((b) => b.wide).flatMap((b) => idOf(b) ?? []),
    ...(coverPic && idOf(coverPic) ? { cover: idOf(coverPic) } : {}),
    notes: pics.filter((b) => b.note).map((b) => ({ id: idOf(b), note: clip(b.note!, 200) })),
    words,
    end: { name: d.by, phone: d.phone ? "given" : "none", email: d.email ? "given" : "none" },
    ...(d.paint?.bg ? { ground: d.paint.bg } : {}),
    ...(d.paint?.font ? { font: d.paint.font } : {}),
    published: page.public ? (page.site_url ?? (page.token ? `${APP}/p/${page.token}` : true)) : false,
    client_links: page.links?.length ?? 0,
    comments_waiting: notes.filter((r) => !r.to && !r.done && !r.designer).length,
    // Its words are written in it, whatever language the chat is in (luwi2 lib/present/lang).
    ...(d.lang || page.lang ? { language: d.lang || page.lang } : {}),
  };
}

const linksOf = (id: number) => ({ edit_url: `${APP}/projects?board=${id}&present=1`, publish_url: `${APP}/projects?board=${id}&present=1&share=publish` });

/* ── Laying out the page (luwi2 lib/agent/project/pack.ts ordered, placeWords) ── */

/**
 * The page's blocks with its designs in this order. A design's block keeps its id (the notes on it, its caption, its
 * before and after); words stay after the design they followed (or the last one kept before it); a design clients
 * commented on is never taken off, only put after the rest.
 */
export function ordered(old: Block[], chosen: PicBlock[], noted: ReadonlySet<string>): { blocks: Block[]; kept: PicBlock[] } {
  const ids = new Set(chosen.map((b) => b.id));
  const kept = old.filter((b): b is PicBlock => b.k === "pic" && !ids.has(b.id) && noted.has(b.id));
  const stays = new Set([...ids, ...kept.map((b) => b.id)]);
  const words = new Map<string | null, Block[]>();
  let owner: string | null = null;
  for (const b of old) {
    if (b.k === "pic") owner = stays.has(b.id) ? b.id : owner;
    else words.set(owner, [...(words.get(owner) ?? []), b]);
  }
  return { blocks: [...(words.get(null) ?? []), ...[...chosen, ...kept].flatMap((b) => [b, ...(words.get(b.id) ?? [])])], kept };
}

type Words = { after?: string; title?: string; meta?: string; text?: string }[];

/**
 * The page's words as given, each after the picture it names (`at`: that picture's block, null for the start), in place
 * of the words it had. Words written again as they were keep their block (and what clients wrote on them); words clients
 * commented on that were left out stay where they were.
 */
export function placeWords(blocks: Block[], given: Words, at: (ref: string) => string | null | undefined, noted: ReadonlySet<string>): { blocks: Block[]; lost: string[] } {
  const words = blocks.filter((b): b is HeadBlock | TextBlock => b.k === "head" || b.k === "text");
  const same = (b: HeadBlock | TextBlock, title: string, text: string) => (b.k === "head" ? b.title === title && b.text === text : !title && b.text === text);
  const lost: string[] = [];
  const after = new Map<string | null, Block[]>();
  const put = (owner: string | null, b: Block) => after.set(owner, [...(after.get(owner) ?? []), b]);
  const used = new Set<string>();
  const pics = blocks.filter((b) => b.k === "pic");
  for (const w of given.slice(0, 40)) {
    const title = (w.title ?? "").trim().slice(0, 120);
    const text = (w.text ?? "").trim().slice(0, 1200);
    if (!title && !text) continue;
    const ref = (w.after ?? "start").trim();
    let owner = ref === "start" ? null : at(ref);
    if (owner === undefined) {
      lost.push(ref);
      owner = pics.at(-1)?.id ?? null;
    }
    const had = words.find((b) => !used.has(b.id) && same(b, title, text));
    if (had) used.add(had.id);
    const meta = (w.meta ?? "").trim().slice(0, 80);
    put(owner, had && (had.k !== "head" || had.meta === meta || !meta) ? had : title ? { id: had?.id ?? newId(), k: "head", title, meta, text } : { id: had?.id ?? newId(), k: "text", text });
  }
  let owner: string | null = null;
  for (const b of blocks) {
    if (b.k === "pic") owner = b.id;
    // Words clients commented on that were left out, and every block that is not words (an offer, the brief, materials) stay after the picture they followed.
    else if ((b.k !== "head" && b.k !== "text") || (!used.has(b.id) && noted.has(b.id))) put(owner, b);
  }
  return { blocks: [...(after.get(null) ?? []), ...pics.flatMap((b) => [b, ...(after.get(b.id) ?? [])])], lost };
}

type PageArgs = {
  project_id: number;
  title?: string;
  intro?: string;
  pictures?: string[];
  wide?: string[];
  cover?: string;
  look?: string;
  notes?: { id: string; note: string }[];
  words?: Words;
  by?: string;
  phone?: string;
  email?: string;
  ground?: string;
  font?: string;
};

/** The person's name, for a new page's end ("Prepared by"); nothing when it can't be read. */
async function nameOf(ctx: ToolContext): Promise<string> {
  try {
    const body = await ctx.client.request<{ profile?: Params; account?: Params }>("GET", "/puw_profile", { signal: ctx.signal });
    const name = body.account?.name ?? body.profile?.display_name;
    return typeof name === "string" ? name.trim().slice(0, 60) : "";
  } catch {
    return "";
  }
}

/** The change set_page asks for, made on the page as it is (`was`); what could not be done is said in `not`. */
async function changed(ctx: ToolContext, a: PageArgs, board: Board, was: Doc, had: Page | null, not: Set<string>, kept: string[]): Promise<Doc> {
  const byId = new Map((board.media ?? []).map((m) => [m.id, m]));
  const design = (ref: string) => {
    const m = byId.get(refOf(ref) ?? -1);
    if (!m) not.add(`${ref} is not a design of this project`);
    else if (!shownOf(m)) not.add(`${ref} is a file: a page shows pictures, films and 3D models`);
    return m && shownOf(m) ? m : null;
  };
  const onPage = (doc: Doc, m: Media) => doc.blocks.find((b): b is PicBlock => b.k === "pic" && (b.media === m.id || fileOf(b.url) === fileOf(itemOf(m).url)));
  const blockOf = async (m: Media): Promise<PicBlock> => {
    const item = shownOf(m)!;
    const r = item.kind === "image" ? await ratioOf(ctx, item.url) : undefined;
    return { id: newId(), k: "pic", ...item, ...(r ? { r } : {}) };
  };
  let doc = was;
  const noted = new Set((had?.reactions ?? []).flatMap((r) => (r.block ? [r.block] : [])));
  if (typeof a.title === "string" && a.title.trim()) doc = { ...doc, title: a.title.trim().slice(0, 120) };
  if (typeof a.intro === "string") doc = { ...doc, intro: a.intro.trim().slice(0, 1200) };
  if (a.look && LOOK_IDS.includes(a.look)) doc = { ...doc, theme: a.look };
  if (Array.isArray(a.pictures) && a.pictures.length) {
    const blocks = (await Promise.all(a.pictures.map(async (ref) => { const m = design(ref); return m ? (onPage(doc, m) ?? (await blockOf(m))) : null; }))).filter((b): b is PicBlock => !!b?.url);
    const r = ordered(doc.blocks, blocks.filter((b, i) => blocks.findIndex((x) => x.id === b.id) === i), noted);
    kept.push(...r.kept.map((b) => idOf(b) ?? b.id));
    doc = { ...doc, blocks: r.blocks };
  }
  if (Array.isArray(a.wide)) {
    const wide = new Set(a.wide.flatMap((ref) => design(ref)?.id ?? []));
    doc = { ...doc, blocks: doc.blocks.map((b) => (b.k === "pic" ? { ...b, wide: typeof b.media === "number" && wide.has(b.media) } : b)) };
  }
  const cover = a.cover ? design(a.cover) : null;
  if (cover) doc = { ...doc, cover: itemOf(cover).url };
  for (const n of Array.isArray(a.notes) ? a.notes.slice(0, 80) : []) {
    const m = design(n.id);
    const b = m && onPage(doc, m);
    if (m && !b) not.add(`${n.id} is not on the page, so it has no note`);
    if (b) doc = { ...doc, blocks: doc.blocks.map((x) => (x.id === b.id ? { ...b, note: (n.note ?? "").trim().slice(0, 400) || undefined } : x)) };
  }
  if (Array.isArray(a.words)) {
    const page = doc;
    const r = placeWords(page.blocks, a.words, (ref) => {
      const m = design(ref);
      return m ? (onPage(page, m)?.id ?? undefined) : undefined;
    }, noted);
    r.lost.forEach((ref) => not.add(`${ref} is not on the page, so the words after it went to the end`));
    doc = { ...doc, blocks: r.blocks };
  }
  if (typeof a.by === "string" && a.by.trim()) doc = { ...doc, by: a.by.trim().slice(0, 60) };
  if (typeof a.phone === "string") doc = { ...doc, phone: a.phone.trim().slice(0, 40) || undefined };
  if (typeof a.email === "string") doc = { ...doc, email: a.email.trim().slice(0, 90) || undefined };
  if (typeof a.ground === "string" || typeof a.font === "string") {
    const paint: Paint = { ...doc.paint };
    if (typeof a.ground === "string") {
      const g = a.ground.trim();
      if (isColour(g)) paint.bg = g.toLowerCase();
      else if (!g) delete paint.bg;
      else not.add(`${a.ground} is not a colour written as #rrggbb`);
    }
    if (typeof a.font === "string") {
      if ((FONT_IDS as readonly string[]).includes(a.font)) paint.font = a.font;
      else delete paint.font;
    }
    doc = { ...doc, paint: Object.keys(paint).length ? paint : undefined };
  }
  return doc;
}

/** A page saved on the page as the server has it; a save that lost to another is made again on that one. */
async function savePage(ctx: ToolContext, id: number, change: (was: Doc, had: Page | null) => Promise<Doc>, first: () => Promise<Doc>): Promise<Page> {
  let had = await getPage(ctx, id);
  for (let tries = 0; ; tries++) {
    const doc = await change(had?.doc ?? (await first()), had);
    try {
      const body = await ctx.client.request<{ page: Page }>("PUT", `/board_pages/${id}`, { json: { doc, rev: had?.rev ?? 0, by: "ai" }, signal: ctx.signal });
      return body.page;
    } catch (error) {
      const page = error instanceof LuwApiError && (error.details as { error?: string; page?: Page } | undefined)?.error === "stale" ? (error.details as { page: Page }).page : null;
      if (!page || tries >= 2) throw error;
      had = page;
    }
  }
}

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const projectId = z.number().int().positive().describe("The project's id, from luw_list_projects or luw_add_to_project.");

export function registerProjectTools(server: Server, deps: Deps) {
  const local = deps.config.mode === "local";
  server.registerTool(
    "luw_find_designs",
    {
      title: "Find the user's designs",
      description:
        "Use this to find the user's own designs in Luw.ai (what they made with each tool, or their favorites), newest first, to choose some for a project or its page. " +
        `Free. Answers with up to ${SHOWN} designs, numbered, each with its picture's link, and one picture: a sheet of them, each marked with its number: ` +
        "choose by what you see, not by the prompts. `more` says there is a next page. Not for results made in this conversation: their links are already known.",
      inputSchema: {
        tool: z
          .enum(["all", ...FROM])
          .optional()
          .describe("The tool they were made with: Exterior for buildings from outside, Interior for rooms, API for what was made through this server; all (default) for the main tools."),
        favorites: z.boolean().optional().describe("Only the ones they saved as favorites."),
        page: z.number().int().min(1).optional().describe("The next page, when the last answer said more."),
      },
      annotations: { title: "Find designs", ...READ },
    },
    handler(deps, async (a, ctx) => {
      const n = a.page ?? 1;
      const tools = !a.tool || a.tool === "all" ? [...FROM] : [a.tool];
      let list: Design[];
      let more: boolean;
      if (a.favorites) {
        const all = (await Promise.all(tools.map((t) => liked(ctx, t).catch(() => [])))).flat().sort(newest);
        list = all.slice((n - 1) * SHOWN, n * SHOWN);
        more = all.length > n * SHOWN;
      } else if (tools.length === 1) {
        list = (await made(ctx, tools[0]!, n, SHOWN)).slice(0, SHOWN);
        more = list.length >= SHOWN / 2;
      } else {
        const each = 3;
        const lists = await Promise.all(tools.map((t) => made(ctx, t, n, each).catch(() => [])));
        list = lists.flat().sort(newest).slice(0, SHOWN);
        more = lists.some((l) => l.length >= each);
      }
      if (!list.length) return { content: [{ type: "text", text: n > 1 ? "No more designs." : "None found there. Try another tool, or all." }] };
      const designs = list.map((d, i) => ({ n: i + 1, ...d }));
      const result = { designs, ...(more ? { more: `page ${n + 1}` } : {}) };
      return {
        content: [{ type: "text", text: JSON.stringify(result) }, ...(await pictures(ctx, designs.map((d) => ({ label: `${d.n}`, url: d.picture }))))],
        structuredContent: result,
      };
    }),
  );

  server.registerTool(
    "luw_list_projects",
    {
      title: "List projects",
      description:
        "Use this to see the user's Luw.ai projects: each project's id, name, how many designs it holds, and whether its page is published, shown to clients or waits for answers to their comments. Free.",
      inputSchema: {},
      annotations: { title: "List projects", ...READ },
    },
    handler(deps, async (_a, ctx) => {
      const [boards, standing] = await Promise.all([
        ctx.client.request<{ boards?: (Board & { media_count?: number; by?: string | null })[] }>("GET", "/boards", { signal: ctx.signal }),
        ctx.client.request<{ pages?: Record<string, { public?: boolean; links?: number; waiting?: number }> }>("GET", "/board_pages", { signal: ctx.signal }).catch(() => ({ pages: {} as Record<string, never> })),
      ]);
      const projects = (boards.boards ?? [])
        .filter((b) => !String(b.name).startsWith("LUW_GLOBAL:"))
        .slice(0, 100)
        .map((b) => {
          const p = standing.pages?.[String(b.id)];
          return {
            id: b.id,
            name: b.name,
            designs: b.media_count ?? 0,
            ...(b.by ? { shared_by: b.by } : {}),
            ...(p ? { page: { published: !!p.public, client_links: p.links ?? 0, comments_waiting: p.waiting ?? 0 } } : {}),
          };
        });
      const result = { projects };
      return { content: [{ type: "text", text: projects.length ? JSON.stringify(result) : "No projects yet: luw_add_to_project makes one." }], structuredContent: result };
    }),
  );

  server.registerTool(
    "luw_get_project",
    {
      title: "Open a project",
      description:
        "Use this to see one project: what it holds (an id each, p123; kind image, video, glb or file; its name, folder, the tool and prompt it was made with and the photo it was made from, when known; `picture` links the file itself at full size), one picture of the designs (a sheet, each marked with its id), and its page as it is now (title, intro, look, pictures in order, notes, words between them, the name and contact at the end, its language, published or not). Free. " +
        "Look at the pictures before writing notes or choosing an order.",
      inputSchema: { project_id: projectId },
      annotations: { title: "Open project", ...READ },
    },
    handler(deps, async (a, ctx) => {
      const [board, page] = await Promise.all([getBoard(ctx, a.project_id), getPage(ctx, a.project_id)]);
      const folders = new Map((board.folders ?? []).map((f) => [f.id, f.name]));
      const designs = designsOf(board).map((m) => described(m, folders));
      const result = { id: board.id, name: board.name, designs, page: page ? pageWords(page) : null, ...linksOf(board.id) };
      const stills = designsOf(board).flatMap((m) => {
        const item = itemOf(m);
        const still = item.kind === "image" ? item.url : item.poster;
        return still ? [{ label: `p${m.id}`, url: still }] : [];
      });
      return {
        content: [
          { type: "text", text: JSON.stringify(result) + (page ? "" : "\nIt has no page yet: luw_set_project_page makes one.") },
          ...(await pictures(ctx, stills)),
        ],
        structuredContent: result,
      };
    }),
  );

  server.registerTool(
    "luw_add_to_project",
    {
      title: "Add designs to a project",
      description:
        "Use this to put designs into a project: ones found with luw_find_designs, or results made in this conversation, by their picture links. " +
        (local ? "A file of this computer goes in by its path: a picture, an MP4, a GLB, a PDF, a drawing (DXF, DWG, IFC) or an office file. " : "") +
        "Give project_id, or new_project to make a project with that name. Free. A design already in the project is not added twice. Answers with the id each has in the project (p123).",
      inputSchema: {
        project_id: projectId.optional(),
        new_project: z.string().min(1).max(80).optional().describe("A new project's name, when there is no project_id: the user's words, or what the designs are."),
        designs: z
          .array(
            z.object({
              picture: z.string().min(1).describe(local ? "The design's link (https://), or a file's path." : "The design's picture link (https://)."),
              name: z.string().max(80).optional().describe("A short name in the user's language, for what it is. A file keeps its own without one."),
              folder: z.string().max(80).optional().describe("The project's folder it goes into, by its name; made when there is none."),
              before: z.string().optional().describe("The photo it was made from, when known (a page can show the two as before and after)."),
              prompt: z.string().max(2000).optional().describe("What it was made with, when known."),
            }),
          )
          .min(1)
          .max(40),
      },
      annotations: { title: "Add to project", ...WRITE, idempotentHint: true },
    },
    handler(deps, async (a, ctx) => {
      if (!a.project_id && !a.new_project?.trim()) throw new InputError("Give project_id, or new_project to make one.");
      const id =
        a.project_id ??
        (await ctx.client.request<{ board?: Board; id?: number }>("POST", "/boards", { json: { name: a.new_project!.trim() }, signal: ctx.signal }).then((r) => r.board?.id ?? r.id));
      if (!id) throw new InputError("The project could not be made just now.");
      const before = await getBoard(ctx, id);
      const there = new Set((before.media ?? []).flatMap((m) => [fileOf(m.url), fileOf(addedFrom(m))]).filter(Boolean));
      const folders = new Map((before.folders ?? []).filter((f) => !f.parent_id).map((f) => [f.name.trim().toLowerCase(), f.id]));
      const folderId = async (name = "") => {
        const key = name.trim().toLowerCase();
        if (key && !folders.has(key))
          folders.set(key, (await ctx.client.request<{ folder: Folder }>("POST", `/boards/${id}/folders`, { json: { name: name.trim() }, signal: ctx.signal })).folder.id);
        return folders.get(key) ?? null;
      };
      const failed: { picture: string; why: string }[] = [];
      const urls = new Map<string, string>();
      // One at a time, in the order given; each is skipped when it is there already.
      for (const d of a.designs) {
        const given = d.picture.trim();
        try {
          const own = local && !/^[a-z]+:\/\//i.test(given);
          if (!own && !/^https:\/\//.test(given)) throw new InputError("Not an https:// link.");
          // Kept for good: a paper stays in the project under this address (longcake create_media copies only the rest).
          const url = own ? await ctx.files.resolve(given, { temporary: false, documents: true, signal: ctx.signal }) : given;
          urls.set(d.picture, url);
          if (there.has(fileOf(url))) continue;
          const ext = /\.[a-z0-9]+$/i.exec(own ? given : (fileOf(url) ?? ""))?.[0] ?? "";
          const name = d.name?.trim() || (own ? basename(given, ext) : "");
          const extras = JSON.stringify({
            ...(d.prompt ? { prompt: d.prompt } : {}),
            ...(name ? { file_name: name.toLowerCase().endsWith(ext.toLowerCase()) ? name : name + ext.toLowerCase() } : {}),
            added_from: url,
          });
          await ctx.client.request("POST", `/boards/${id}/media`, {
            json: { url, control_image: d.before ?? "", folder_id: await folderId(d.folder), board_id: id, extras },
            signal: ctx.signal,
          });
          there.add(fileOf(url));
        } catch (error) {
          failed.push({ picture: given, why: errorMessage(error) });
        }
      }
      const board = await getBoard(ctx, id);
      const placed = a.designs.flatMap((d) => {
        const file = fileOf(urls.get(d.picture));
        if (!file) return [];
        const m = (board.media ?? []).find((x) => fileOf(x.url) === file || fileOf(addedFrom(x)) === file);
        return m ? [{ picture: d.picture, id: `p${m.id}` }] : [];
      });
      const result = { project_id: id, name: board.name, in_project: placed, ...(failed.length ? { not_added: failed } : {}), ...linksOf(id) };
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, ...(placed.length ? {} : { isError: true }) };
    }),
  );

  server.registerTool(
    "luw_set_project_page",
    {
      title: "Lay out a project's page",
      description:
        "Use this to lay out a project's page, the one the user shows clients with a link or publishes as their website: its title, a short intro, the designs on it in order, " +
        "which open a row of their own, the cover, the look, a note under each picture, titles and texts between them, the name and contact at its end, and its own colour and title type. " +
        "Free. Give only what changes; it makes the page when there is none. A design clients commented on is never taken off. " +
        "A new page looks finished: a note under each picture of what you see in it, and when it shows several projects a short title before each group. " +
        `Looks: ${LOOKS.map(([id, about]) => `${id} (${about})`).join("; ")}. ` +
        "It does not publish: the user opens publish_url, picks the address (their name at luvi.me, or their own domain) and presses Publish themselves. Never say it is published.",
      inputSchema: {
        project_id: projectId,
        title: z.string().max(120).optional().describe("The page's title, in the page's language (luw_get_project's page.language; a page not made yet: the user's): plain words (the project's name, or what they asked for), never two parts joined by |, - or :."),
        intro: z.string().max(1200).optional().describe("Two or three plain sentences under the title, in the page's language: what the project is. No marketing words."),
        pictures: z.array(z.string()).max(80).optional().describe("The project's designs (p123) on the page, in order: all of them, in place of what it showed. The strongest first; alike ones apart."),
        wide: z.array(z.string()).max(20).optional().describe("Designs (p123) shown as wide as the page, on a row of their own: the strongest one or two. In place of the ones wide before."),
        cover: z.string().optional().describe("The design (p123) at the top of the page."),
        look: z.enum(LOOK_IDS).optional(),
        notes: z
          .array(z.object({ id: z.string().describe("The design (p123)."), note: z.string().max(400) }))
          .max(80)
          .optional()
          .describe("A note under a picture: one plain line in the page's language of what is in it (the building, the material, the light). No marketing words. Only the pictures named change; an empty note takes one off."),
        words: z
          .array(
            z.object({
              after: z.string().describe("The design (p123) the words come after, or start."),
              title: z.string().max(120).optional().describe("A section's title (a project's or a part's name). None for plain words."),
              meta: z.string().max(80).optional().describe("A short line under a title: the place and the year."),
              text: z.string().max(1200).optional().describe("One to three plain sentences."),
            }),
          )
          .max(40)
          .optional()
          .describe("Every title and text between the pictures, each after the design it follows: in place of the words the page has (luw_get_project lists them). Write the ones already there again, word for word, unless asked to change them. [] takes them off."),
        by: z.string().max(60).optional().describe("The name at the end of the page: theirs or their studio's."),
        phone: z.string().max(40).optional().describe("Their phone at the end of the page, only as they wrote it in this conversation; empty takes it off."),
        email: z.string().max(90).optional().describe("Their email at the end of the page, only as they wrote it in this conversation; empty takes it off."),
        ground: z.string().max(7).optional().describe("The page's own ground colour as #rrggbb over the look, only when they ask for one or give their brand's. Text colours follow it by themselves. Empty for the look's own."),
        font: z
          .enum(["", ...FONT_IDS])
          .optional()
          .describe("The titles' typeface over the look, only when they ask: sans modern, serif classic like print, grotesk an office's, mono a drawing's, display tall poster letters. Empty for the look's own."),
      },
      annotations: { title: "Lay out page", ...WRITE, idempotentHint: true },
    },
    handler(deps, async (a, ctx) => {
      const board = await getBoard(ctx, a.project_id);
      const not = new Set<string>();
      let kept: string[] = [];
      const first = async (): Promise<Doc> => {
        const blocks = await Promise.all(
          designsOf(board).flatMap((m) => shownOf(m) ?? []).slice(0, SHOWN).map(async (item) => {
            const r = item.kind === "image" ? await ratioOf(ctx, item.url) : undefined;
            return { id: newId(), k: "pic" as const, ...item, ...(r ? { r } : {}) };
          }),
        );
        return { title: board.name, intro: "", by: await nameOf(ctx), cover: null, theme: "light", blocks };
      };
      const saved = await savePage(
        ctx,
        a.project_id,
        (was, had) => {
          not.clear();
          kept = [];
          return changed(ctx, a, board, was, had, not, kept);
        },
        first,
      );
      const result = {
        ok: true,
        page: pageWords(saved),
        ...(not.size ? { not_done: [...not] } : {}),
        ...(kept.length ? { kept_with_comments: kept, why: "Clients wrote comments on these, so they stay on the page, after the rest. Say so in a few words." } : {}),
        ...linksOf(a.project_id),
      };
      return {
        content: [
          {
            type: "text",
            text: `${JSON.stringify(result)}\nSay in one line what the page is like now. To see it: edit_url. To put it on the web they open publish_url, choose the address and press Publish themselves.`,
          },
        ],
        structuredContent: result,
      };
    }),
  );
}

export const PROJECT_TOOL_NAMES = ["luw_find_designs", "luw_list_projects", "luw_get_project", "luw_add_to_project", "luw_set_project_page"] as const;
