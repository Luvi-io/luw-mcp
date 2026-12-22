import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { TILE } from "../src/sheet.js";
import { ordered, placeWords, small } from "../src/tools/projects.js";
import { connect, fakeLuw, textOf } from "./helpers.js";

const pic = (n: number) => `https://i.luvicdn.com/luwai/x/${n}.png`;
/** A 4:3 PNG's first bytes, as the resizer's small copy starts. */
const png = (w: number, h: number) => {
  const b = Buffer.alloc(24);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(13, 8);
  b.writeUInt32BE(0x49484452, 12);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return new Response(b, { headers: { "content-type": "image/png" } });
};
const board = (media: number[]) => ({ status: true, board: { id: 7, name: "Villa", level: 2, media: media.map((id) => ({ id, url: pic(id), extras: "{}" })) } });

describe("project tools", () => {
  it("are listed with one action each, reads marked read-only", async () => {
    const { client } = await connect(fakeLuw().fetch);
    const tools = (await client.listTools()).tools;
    const names = ["luw_find_designs", "luw_list_projects", "luw_get_project", "luw_add_to_project", "luw_set_project_page"];
    for (const name of names) expect(tools.map((t) => t.name)).toContain(name);
    expect(tools.find((t) => t.name === "luw_find_designs")!.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(tools.find((t) => t.name === "luw_set_project_page")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, openWorldHint: false });
    // It never publishes: the user presses Publish in Luw.ai.
    expect(tools.find((t) => t.name === "luw_set_project_page")!.description).toContain("Never say it is published");
  });

  it("finds designs at their newest edit, numbered, with the photo they were made from", async () => {
    const luw = fakeLuw().on("GET", "/generations/Exterior", () => ({
      status: true,
      generations: [
        { output: pic(1), data: JSON.stringify({ prompt: "a stone house", image: "https://i.luvicdn.com/luwai/x/photo.jpg" }), created_at: "2026-12-19T10:00:00Z", section: "exterior" },
        { output: pic(2), edited: pic(3), data: "{}", created_at: "2026-12-18T10:00:00Z", section: "exterior" },
        { output: "https://i.luvicdn.com/luwai/x/v.mp4", data: "{}", created_at: "2026-12-17T10:00:00Z" },
      ],
    }));
    const { call } = await connect(luw.fetch);
    const r = await call("luw_find_designs", { tool: "Exterior" });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as any).designs).toEqual([
      { n: 1, picture: pic(1), before: "https://i.luvicdn.com/luwai/x/photo.jpg", tool: "exterior", made: "2026-12-19", prompt: "a stone house" },
      { n: 2, picture: pic(3), before: pic(2), tool: "exterior", made: "2026-12-18" },
    ]);
    expect(luw.calls[0]!.url.search).toBe("?limit=24&page=1");
  });

  it("shows the designs as one picture, a sheet of tiles, however many there are", async () => {
    // A client takes few pictures in a message and in a conversation (claude.ai 20 a message): one a call.
    const grey = jpeg.encode({ data: new Uint8Array(252 * 188 * 4).fill(128), width: 252, height: 188 }, 80).data;
    const luw = fakeLuw()
      .on("GET", "/generations/Exterior", () => ({ status: true, generations: [1, 2, 3].map((n) => ({ output: pic(n), data: "{}", created_at: "2026-12-19T10:00:00Z" })) }))
      .on("GET", /^https:\/\/luvicdn\.net\/img\//, () => new Response(new Uint8Array(grey), { headers: { "content-type": "image/jpeg" } }));
    const { call } = await connect(luw.fetch, { inlineImages: true });
    const r = await call("luw_find_designs", { tool: "Exterior" });
    const images = r.content.filter((c) => c.type === "image") as { data: string; mimeType: string }[];
    expect(images).toHaveLength(1);
    expect(images[0]!.mimeType).toBe("image/jpeg");
    const sheet = jpeg.decode(Buffer.from(images[0]!.data, "base64"), { useTArray: true });
    expect([sheet.width, sheet.height]).toEqual([3 * TILE.w, TILE.h]);
    expect(luw.calls.filter((c) => c.url.hostname === "luvicdn.net").map((c) => c.url.search)).toEqual(Array(3).fill("?w=252&h=188&fit=crop&fm=jpg&q=75"));
  });

  it("adds designs to a new project once each and answers with their project ids", async () => {
    let media = [{ id: 40, url: pic(1), extras: JSON.stringify({ added_from: pic(1) }) }];
    const luw = fakeLuw()
      .on("POST", "/boards", () => ({ status: true, board: { id: 9, name: "Portfolio" } }))
      .on("GET", "/boards/9", () => ({ status: true, board: { id: 9, name: "Portfolio", media } }))
      .on("POST", "/boards/9/media", (req) => {
        media = [...media, { id: 41, url: "https://i.luvicdn.com/luwai/copy/2.png", extras: req.json.extras }];
        return { status: true };
      });
    const { call } = await connect(luw.fetch);
    const r = await call("luw_add_to_project", { new_project: "Portfolio", designs: [{ picture: pic(1) }, { picture: pic(2), before: "https://x.test/b.jpg", prompt: "night" }] });
    expect(r.isError).toBeFalsy();
    const posts = luw.calls.filter((c) => c.method === "POST" && c.url.pathname.endsWith("/media"));
    expect(posts).toHaveLength(1);
    expect(posts[0]!.json).toEqual({ url: pic(2), control_image: "https://x.test/b.jpg", folder_id: null, board_id: 9, extras: JSON.stringify({ prompt: "night", added_from: pic(2) }) });
    expect((r.structuredContent as any).in_project).toEqual([
      { picture: pic(1), id: "p40" },
      { picture: pic(2), id: "p41" },
    ]);
    expect((r.structuredContent as any).publish_url).toBe("https://app.luw.ai/projects?board=9&present=1&share=publish");
  });

  it("puts files of this computer in a project, named and in a folder, papers too", async () => {
    const dir = mkdtempSync(join(tmpdir(), "luw-"));
    const film = join(dir, "walk.mp4");
    const plan = join(dir, "Kat Planı.dxf");
    const page = join(dir, "site.html");
    for (const f of [film, plan, page]) writeFileSync(f, "x");
    const media: any[] = [];
    const sent: string[] = [];
    const luw = fakeLuw()
      .on("GET", "/boards/7", () => ({ status: true, board: { id: 7, name: "Villa", folders: [{ id: 3, name: "Film" }], media } }))
      .on("POST", "/upload", (req) => {
        const name = String(req.form!.get("filename"));
        return { status: true, signed_url: `https://put.test/${name}`, final_url: `https://i.luvicdn.com/luwai/x/${name}` };
      })
      .on("PUT", /^https:\/\/put\.test\//, (req) => (sent.push(req.headers.get("content-type")!), new Response("")))
      .on("GET", "/finalize_upload", () => ({ status: true }))
      .on("POST", "/boards/7/folders", (req) => ({ status: true, folder: { id: 4, name: req.json.name } }))
      .on("POST", "/boards/7/media", (req) => (media.push({ id: 50 + media.length, url: req.json.url, extras: req.json.extras, folder_id: req.json.folder_id }), { status: true }));
    const { call } = await connect(luw.fetch);
    const designs = [
      { picture: film, name: "Yürüyüş filmi", folder: "film" },
      { picture: plan, folder: "Çizimler" },
      { picture: page },
      { picture: "http://x.test/a.png" },
    ];
    const r = await call("luw_add_to_project", { project_id: 7, designs });
    expect(r.isError).toBeFalsy();
    expect(sent).toEqual(["video/mp4", "application/octet-stream"]);
    expect(media.map((m) => [JSON.parse(m.extras).file_name, m.folder_id])).toEqual([["Yürüyüş filmi.mp4", 3], ["Kat Planı.dxf", 4]]);
    // Kept for good: a paper stays in the project under the address it went up to.
    expect(media.every((m) => !m.url.includes("x12tmp-"))).toBe(true);
    const out = r.structuredContent as any;
    expect(out.in_project).toEqual([{ picture: film, id: "p50" }, { picture: plan, id: "p51" }]);
    expect(out.not_added.map((x: any) => x.picture)).toEqual([page, "http://x.test/a.png"]);
    // The same files again: nothing is added twice.
    await call("luw_add_to_project", { project_id: 7, designs: designs.slice(0, 2) });
    expect(media).toHaveLength(2);
  });

  it("reads no file of the server's own when it is hosted", async () => {
    const luw = fakeLuw().on("GET", "/boards/7", () => board([]));
    const { call } = await connect(luw.fetch, { mode: "remote" });
    const r = await call("luw_add_to_project", { project_id: 7, designs: [{ picture: "/etc/passwd" }] });
    expect(r.isError).toBe(true);
    expect((r.structuredContent as any).not_added[0].picture).toBe("/etc/passwd");
    expect(luw.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("says what everything in a project is, and keeps papers off its page", async () => {
    let saved: any = null;
    const media = [
      { id: 11, url: pic(11), control_image: "https://i.luvicdn.com/luwai/x/photo.jpg", folder_id: 3, extras: JSON.stringify({ prompt: "stone facade", model: "Exterior" }) },
      { id: 12, url: "https://i.luvicdn.com/luwai/x/ab12-plan.pdf", extras: JSON.stringify({ file_name: "Kat Planı.pdf", "Uploaded by user": true }) },
      { id: 13, url: "https://i.luvicdn.com/luwai/x/walk.mp4", extras: "{}" },
    ];
    const luw = fakeLuw()
      .on("GET", "/boards/7", () => ({ status: true, board: { id: 7, name: "Villa", media, folders: [{ id: 3, name: "Cephe" }] } }))
      .on("GET", "/board_pages/7", () => ({ status: true, page: saved }))
      .on("GET", "/puw_profile", () => ({ status: true, account: {} }))
      .on("GET", /^https:\/\/luvicdn\.net\/img\//, () => png(400, 300))
      .on("PUT", "/board_pages/7", (req) => ({ status: true, page: (saved = { rev: 1, doc: req.json.doc, public: false, token: null }) }));
    const { call } = await connect(luw.fetch);
    const seen = (await call("luw_get_project", { project_id: 7 })).structuredContent as any;
    expect(seen.designs).toEqual([
      { id: "p13", kind: "video", picture: "https://i.luvicdn.com/luwai/x/walk.mp4" },
      { id: "p12", kind: "file", picture: "https://i.luvicdn.com/luwai/x/ab12-plan.pdf", name: "Kat Planı.pdf" },
      { id: "p11", kind: "image", picture: pic(11), folder: "Cephe", tool: "Exterior", prompt: "stone facade", before: "https://i.luvicdn.com/luwai/x/photo.jpg" },
    ]);
    const first = (await call("luw_set_project_page", { project_id: 7, title: "Villa" })).structuredContent as any;
    expect(first.page.pictures).toEqual(["p13", "p11"]);
    const asked = (await call("luw_set_project_page", { project_id: 7, pictures: ["p12", "p11"] })).structuredContent as any;
    expect(asked.page.pictures).toEqual(["p11"]);
    expect(asked.not_done).toEqual(["p12 is a file: a page shows pictures, films and 3D models"]);
  });

  it("makes the first page with the pictures' shapes, then lays it out as asked and never repeats a phone", async () => {
    let saved: any = null;
    const luw = fakeLuw()
      .on("GET", "/boards/7", () => board([11, 12, 13]))
      .on("GET", "/board_pages/7", () => ({ status: true, page: null }))
      .on("GET", "/puw_profile", () => ({ status: true, account: { name: "Ada Mimarlık" } }))
      .on("GET", /^https:\/\/luvicdn\.net\/img\//, () => png(400, 300))
      .on("PUT", "/board_pages/7", (req) => {
        saved = { rev: 1, doc: req.json.doc, public: false, token: null, links: [], reactions: [] };
        return { status: true, page: saved };
      });
    const { call } = await connect(luw.fetch);
    const r = await call("luw_set_project_page", {
      project_id: 7,
      title: "Taş Ev",
      pictures: ["p12", "p11", "p99"],
      wide: ["p12"],
      cover: "p12",
      notes: [{ id: "p11", note: "Kireçtaşı cephe, öğle ışığı." }],
      words: [{ after: "start", title: "Bodrum", meta: "2026" }],
      phone: "+90 555 000 00 00",
      ground: "#1f3a32",
      font: "serif",
    });
    expect(r.isError).toBeFalsy();
    const req = luw.calls.find((c) => c.method === "PUT")!;
    expect(req.json.rev).toBe(0);
    const doc = req.json.doc;
    expect(doc).toMatchObject({ title: "Taş Ev", by: "Ada Mimarlık", theme: "light", cover: pic(12), phone: "+90 555 000 00 00", paint: { bg: "#1f3a32", font: "serif" } });
    expect(doc.blocks.map((b: any) => b.k === "pic" ? b.media : b.title)).toEqual(["Bodrum", 12, 11]);
    expect(doc.blocks[1]).toMatchObject({ media: 12, url: pic(12), kind: "image", r: 1.333, wide: true });
    expect(doc.blocks[2]).toMatchObject({ media: 11, note: "Kireçtaşı cephe, öğle ışığı.", wide: false });
    const out = r.structuredContent as any;
    expect(out.not_done).toEqual(["p99 is not a design of this project"]);
    expect(out.page.end).toEqual({ name: "Ada Mimarlık", phone: "given", email: "none" });
    expect(textOf(r)).not.toContain("555");
  });

  it("makes a save that lost to another again on that one", async () => {
    const theirs = { rev: 5, doc: { title: "Theirs", intro: "", by: "", cover: null, theme: "dark", blocks: [{ id: "b1", k: "pic", media: 11, url: pic(11) }] }, public: false, token: null, links: [], reactions: [] };
    const luw = fakeLuw()
      .on("GET", "/boards/7", () => board([11]))
      .on("GET", "/board_pages/7", () => ({ status: true, page: { ...theirs, rev: 4, doc: { ...theirs.doc, title: "Old" } } }))
      .on("PUT", "/board_pages/7", () => new Response(JSON.stringify({ status: false, error: "stale", page: theirs }), { status: 409 }), 1)
      .on("PUT", "/board_pages/7", (req) => ({ status: true, page: { ...theirs, rev: 6, doc: req.json.doc } }));
    const { call } = await connect(luw.fetch);
    const r = await call("luw_set_project_page", { project_id: 7, intro: "Two lines." });
    expect(r.isError).toBeFalsy();
    const puts = luw.calls.filter((c) => c.method === "PUT");
    expect(puts.map((p) => p.json.rev)).toEqual([4, 5]);
    expect(puts[1]!.json.doc).toMatchObject({ title: "Theirs", theme: "dark", intro: "Two lines." });
  });

  it("keeps words with the picture they followed and a commented picture on the page", () => {
    const p = (id: string, media: number) => ({ id, k: "pic" as const, media, url: pic(media) });
    const blocks = [p("a", 1), { id: "t", k: "text" as const, text: "after a" }, p("b", 2), p("c", 3)];
    const r = ordered(blocks, [p("c", 3), p("a", 1)], new Set(["b"]));
    expect(r.blocks.map((b) => b.id)).toEqual(["c", "a", "t", "b"]);
    const w = placeWords(r.blocks, [{ after: "start", title: "Hi" }, { after: "p3", text: "after a" }], (ref) => (ref === "p3" ? "c" : undefined), new Set());
    expect(w.blocks.map((b) => (b.k === "head" ? "Hi" : b.id))).toEqual(["Hi", "c", "t", "a", "b"]);
  });

  it("keeps an offer and the brief where they were when the words are laid out again", () => {
    const pic = (id: string) => ({ id, k: "pic" as const, media: 1, url: `https://i.luvicdn.com/${id}.png` });
    const blocks = [{ id: "br", k: "brief" as const, rooms: "3" }, pic("a"), { id: "t", k: "text" as const, text: "old" }, { id: "of", k: "offer" as const, title: "Fee", lines: [] }, pic("b"), { id: "ma", k: "mat" as const, title: "", items: [] }];
    const w = placeWords(blocks as never, [{ after: "start", title: "Hi" }], () => undefined, new Set());
    expect(w.blocks.map((b) => b.id)).toEqual([expect.any(String), "br", "a", "of", "b", "ma"]);
  });

  it("asks the resizer only for Luw.ai's own pictures", () => {
    expect(small(pic(1), 384)).toBe("https://luvicdn.net/img/luwai/x/1.png?w=384&fm=jpg&q=75");
    expect(small("https://luvicdn.net/img/luwai/x/1.png?w=10", 200, "png")).toBe("https://luvicdn.net/img/luwai/x/1.png?w=200&fm=png&q=75");
    expect(small("https://evil.test/a.png", 384)).toBeUndefined();
    expect(small("https://i.luvicdn.com/luwai/x/v.mp4", 384)).toBeUndefined();
  });
});
