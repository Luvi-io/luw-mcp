import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, parseToolsets } from "../src/config.js";
import { videoEditCredits } from "../src/tools/generate.js";
import { connect, fakeLuw, processing, textOf } from "./helpers.js";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("tool registry", () => {
  it("exposes everything except team by default", async () => {
    const { client } = await connect(fakeLuw().fetch);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toHaveLength(32);
    expect(names).toContain("luw_interior_design");
    expect(names).not.toContain("luw_team");
    expect(names.every((n) => /^luw_[a-z0-9_]+$/.test(n))).toBe(true);
  });

  it("names each Luw.ai app in a tool description, so models map what users say to the right tool", async () => {
    // Models see descriptions, not titles: "use Magic Prompt" must land on luw_edit_image.
    const { client } = await connect(fakeLuw().fetch);
    const tools = (await client.listTools()).tools;
    const toolFor = (app: string) => tools.filter((t) => t.description?.includes(app)).map((t) => t.name);
    expect(toolFor("Interior AI")).toEqual(["luw_interior_design"]);
    expect(toolFor("Exterior AI")).toEqual(["luw_exterior_design"]);
    expect(toolFor("Mood Board AI")).toEqual(["luw_mood_board"]);
    expect(toolFor("Sketch AI")).toEqual(["luw_sketch_to_render"]);
    expect(toolFor("Render AI")).toEqual(["luw_render"]);
    expect(toolFor("Magic Prompt AI")).toEqual(["luw_edit_image"]);
    expect(toolFor("Magic Wand AI")).toEqual(["luw_magic_wand"]);
    expect(toolFor("Landscape AI")).toEqual(["luw_landscape_design"]);
    expect(toolFor("Photo Enhance AI")).toEqual(["luw_upscale_image"]);
    expect(toolFor("Expand AI")).toEqual(["luw_expand_image"]);
    expect(toolFor("Remove Furniture AI")).toEqual(["luw_remove_furniture"]);
    expect(toolFor("Change Background")).toEqual(["luw_background"]);
    expect(toolFor("Fluw AI")).toEqual(["luw_generate_image"]);
    expect(toolFor("Pattern AI")).toEqual(["luw_generate_pattern"]);
    expect(toolFor("Video AI")).toEqual(["luw_generate_video"]);
    expect(toolFor("Video Edit AI")).toEqual(["luw_edit_video"]);
    expect(toolFor("Video Enhance AI")).toEqual(["luw_enhance_video"]);
    expect(toolFor("3DGen AI")).toEqual(["luw_image_to_3d"]);
    expect(toolFor("ArchiGPT")).toEqual(["luw_archigpt"]);
  });

  it("filters by LUW_TOOLSETS", async () => {
    const { client } = await connect(fakeLuw().fetch, {}, { LUW_TOOLSETS: "archigpt,team" });
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names.sort()).toEqual(["luw_archigpt", "luw_team"]);
  });

  it("rejects unknown toolsets", () => {
    expect(() => parseToolsets("generate,nope")).toThrow(/nope/);
    expect(parseToolsets("all").size).toBe(6);
  });

  it("marks read-only tools", async () => {
    const { client } = await connect(fakeLuw().fetch);
    const tools = (await client.listTools()).tools;
    expect(tools.find((t) => t.name === "luw_list_options")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "luw_interior_design")?.annotations?.readOnlyHint).toBe(false);
  });
});

describe("generation", () => {
  it("maps friendly params to the API and polls until done", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => processing("job_1", 5))
      .on("POST", "/results", () => processing("job_1", 60), 1)
      .on("POST", "/results", () => ({ status: true, output: "https://cdn.test/out.png" }));
    const { call } = await connect(luw.fetch);

    const result = await call("luw_interior_design", {
      image: "https://example.com/room.jpg",
      prompt: "warm and calm",
      styles: ["Japandi", "Minimalism"],
      room_type: "Living Room",
      empty_room: true,
      style_reference: "persona",
      persona_id: 42,
      reference_images: ["https://example.com/sofa.jpg"],
      engine: "symphony",
      enhance_prompt: true,
      precision: 75,
    });

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("https://cdn.test/out.png");
    expect(result.structuredContent).toMatchObject({ status: "completed", outputs: ["https://cdn.test/out.png"] });

    const [gen] = luw.generates();
    expect(gen!.headers.get("authorization")).toBe("Bearer test-key");
    expect(gen!.json).toEqual({
      model: "interior",
      image: "https://example.com/room.jpg",
      prompt: "warm and calm",
      styles: "Japandi,Minimalism",
      knows: "Living Room",
      fill_room: "true",
      style_transfer: "persona",
      pid: 42,
      extra_image_1: "https://example.com/sofa.jpg",
      luwmodel: "symphony-3",
      enhance_prompt: "true",
      precise: 75,
    });
    const polls = luw.calls.filter((c) => c.url.pathname.endsWith("/results"));
    expect(polls).toHaveLength(2);
    expect(polls[0]!.json).toEqual({ processing_url: "job_1" });
  });

  it("runs variations in parallel with consecutive seeds", async () => {
    let n = 0;
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: `https://cdn.test/${++n}.png` }));
    const { call } = await connect(luw.fetch);
    const result = await call("luw_generate_image", { prompt: "a chair", variations: 3, seed: 10 });
    expect(luw.generates().map((g) => g.json.seed)).toEqual([10, 11, 12]);
    expect((result.structuredContent as any).outputs).toHaveLength(3);
  });

  it("offers seed only where Luw.ai uses one, and drops it quietly elsewhere", async () => {
    // The backend reads a seed only for text-to-image; older clients may still send one to other tools.
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { client, call } = await connect(luw.fetch);
    const withSeed = (await client.listTools()).tools.filter((t) => "seed" in (t.inputSchema.properties ?? {})).map((t) => t.name);
    expect(withSeed).toEqual(["luw_generate_image"]);
    const result = await call("luw_exterior_design", { image: "https://example.com/h.jpg", seed: 10 });
    expect(result.isError).toBeFalsy();
    expect(luw.generates()[0]!.json).not.toHaveProperty("seed");
  });

  it("hands back a processing_url when the wait runs out, and luw_get_result collects it", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => processing("vid_9", 3)).on("POST", "/results", () => processing("vid_9", 30), 1);
    const { call } = await connect(luw.fetch, { waitTimeoutSeconds: 0 });

    const pending = await call("luw_generate_video", { image: "https://example.com/r.jpg", camera_motion: "Flythrough Cinematic" });
    expect(pending.isError).toBeFalsy();
    expect(pending.structuredContent).toMatchObject({ status: "processing", processing_urls: ["vid_9"] });
    expect(textOf(pending)).toMatch(/luw_get_result/);
    expect(luw.generates()[0]!.json).toMatchObject({ model: "video", styles: "Flythrough Cinematic" });

    luw.on("POST", "/results", () => ({ status: true, output: "https://cdn.test/v.mp4" }));
    const done = await call("luw_get_result", { processing_url: "vid_9", wait: false });
    expect(done.structuredContent).toMatchObject({ status: "completed", outputs: ["https://cdn.test/v.mp4"] });
    expect(luw.generates()).toHaveLength(1);
  });

  it("sends Video Edit AI's video, size and sound as Luw.ai reads them, on Aria unless Symphony is picked", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => processing("file-7-1-1766000000-123", 0));
    const { call } = await connect(luw.fetch, { waitTimeoutSeconds: 0 });
    const video = "https://example.com/walk.mp4";

    const pending = await call("luw_edit_video", { video, prompt: "Make Video 1 real" });
    expect(pending.isError).toBeFalsy();
    expect(pending.structuredContent).toMatchObject({ status: "processing", processing_urls: ["file-7-1-1766000000-123"] });
    expect(textOf(pending)).toMatch(/luw_get_result/);
    await call("luw_edit_video", {
      video,
      prompt: "Make Video 1 real",
      engine: "symphony",
      resolution: "4k",
      sound: false,
      // An old client's aspect_ratio is dropped: an edit keeps the film's own shape.
      aspect_ratio: "9:16",
      reference_images: ["https://example.com/sofa.jpg", "https://example.com/oak.jpg"],
      thumbnail: "https://example.com/first-frame.jpg",
    });
    await call("luw_edit_video", { video, prompt: "Make Video 1 real", sound: true, resolution: "480p" });

    expect(luw.generates()[0]!.json).toEqual({ model: "videoedit", video_url: video, prompt: "Make Video 1 real" });
    expect(luw.generates()[1]!.json).toEqual({
      model: "videoedit",
      video_url: video,
      prompt: "Make Video 1 real",
      luwmodel: "symphony-3",
      resolution: "4k",
      audio: "0",
      extra_image_1: "https://example.com/sofa.jpg",
      extra_image_2: "https://example.com/oak.jpg",
      thumbnail: "https://example.com/first-frame.jpg",
    });
    expect(luw.generates()[2]!.json).toEqual({ model: "videoedit", video_url: video, prompt: "Make Video 1 real", resolution: "480p" });
  });

  it("sends Video Edit AI's Orpheus by the name Luw.ai reads", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => processing("file-7-1-1766000000-124", 0));
    const { call } = await connect(luw.fetch, { waitTimeoutSeconds: 0 });
    await call("luw_edit_video", { video: "https://example.com/walk.mp4", prompt: "Make Video 1 real", engine: "orpheus" });
    expect(luw.generates()[0]!.json).toEqual({ model: "videoedit", video_url: "https://example.com/walk.mp4", prompt: "Make Video 1 real", luwmodel: "orpheus-1" });
  });

  it("refuses Video Edit AI without a video or a prompt before anything is sent", async () => {
    const luw = fakeLuw();
    const { call } = await connect(luw.fetch);
    expect((await call("luw_edit_video", { prompt: "Make Video 1 real" })).isError).toBe(true);
    expect((await call("luw_edit_video", { video: "https://example.com/walk.mp4" })).isError).toBe(true);
    expect((await call("luw_edit_video", { video: "https://example.com/walk.mp4", prompt: "x", resolution: "8k" })).isError).toBe(true);
    expect(luw.calls).toHaveLength(0);
  });

  it("prices Video Edit AI as Luw.ai charges it, and says the price in the tool's description", async () => {
    // The owner's table of 2026-12-19 for 4, 6, 10, 15 and 30 seconds (longcake's fal_file_models_e2e.rb holds the same).
    const lengths = [4, 6, 10, 15, 30];
    const promo = Date.UTC(2027, 0, 13, 23, 59);
    const table = (engine: "aria" | "symphony" | "orpheus", at: number) => {
      const rows: Record<string, number[]> = {};
      for (const seconds of lengths) for (const [size, credits] of Object.entries(videoEditCredits(engine, seconds, at))) (rows[size] ??= []).push(credits);
      return rows;
    };
    expect(table("aria", promo)).toEqual({ "480p": [3, 4, 7, 10, 20], "720p": [6, 8, 13, 20, 39], "1080p": [11, 16, 26, 39, 78] });
    expect(table("aria", Date.UTC(2027, 0, 14))).toEqual({ "480p": [6, 8, 13, 20, 39], "720p": [11, 16, 26, 39, 78], "1080p": [21, 32, 52, 78, 156] });
    // Symphony's from 2026-12-25: 30, 40 and 60 for 8 seconds, no 480p. Orpheus's are what Symphony's were.
    expect(videoEditCredits("symphony", 8, promo)).toEqual({ "720p": 30, "1080p": 40, "4k": 60 });
    expect(table("symphony", promo)).toEqual({ "720p": [15, 23, 38, 57, 113], "1080p": [20, 30, 50, 75, 150], "4k": [30, 45, 75, 113, 225] });
    expect(table("orpheus", promo)).toEqual({
      "720p": [32, 47, 78, 117, 234],
      "1080p": [77, 115, 191, 287, 573],
      "4k": [126, 189, 315, 472, 943],
    });

    const { client } = await connect(fakeLuw().fetch);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_edit_video")!;
    expect(tool.description).toContain("symphony 38 at 720p, 50 at 1080p, 75 at 4k; orpheus 78 at 720p, 191 at 1080p, 315 at 4k");
    expect(tool.description).toContain("Say what Video 1 is now"); // then what it becomes: a grey previs is not "a real match"
    expect((tool.inputSchema.properties as any).resolution.description).toContain("480p is aria only");
    expect(tool.description).toMatch(/aria \d+ at 480p, \d+ at 720p, \d+ at 1080p;/);
    expect((tool.inputSchema.properties as any).engine.default).toBe("aria");
  });

  it("sends Video AI's end_image only when one is given", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/v.mp4" }));
    const { call } = await connect(luw.fetch);

    await call("luw_generate_video", { image: "https://example.com/before.jpg", end_image: "https://example.com/after.jpg" });
    await call("luw_generate_video", { image: "https://example.com/before.jpg" });
    expect(luw.generates()[0]!.json).toMatchObject({ model: "video", image: "https://example.com/before.jpg", end_image: "https://example.com/after.jpg" });
    expect(luw.generates()[1]!.json).not.toHaveProperty("end_image");
  });

  it("sends Video AI's usual request byte for byte as before Orpheus, a length and a size", async () => {
    // What 0.3.34 sent. Luw.ai makes 8 seconds at 1080p from it, as it always did.
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/v.mp4" }));
    const { call } = await connect(luw.fetch);
    const image = "https://example.com/r.jpg";
    await call("luw_generate_video", { image });
    await call("luw_generate_video", { image, engine: "symphony", prompt: "slow push in", camera_motion: "Flythrough Cinematic", end_image: "https://example.com/after.jpg" });
    await call("luw_generate_video", { image, engine: "aria" });
    expect(luw.generates().map((g) => JSON.stringify(g.json))).toEqual([
      '{"model":"video","image":"https://example.com/r.jpg","luwmodel":"symphony-3"}',
      '{"model":"video","image":"https://example.com/r.jpg","end_image":"https://example.com/after.jpg","prompt":"slow push in","styles":"Flythrough Cinematic","luwmodel":"symphony-3"}',
      '{"model":"video","image":"https://example.com/r.jpg"}',
    ]);
  });

  it("sends Video AI's orpheus as orpheus-1, and a duration and a resolution only when given", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/v.mp4" }));
    const { call } = await connect(luw.fetch);
    const image = "https://example.com/r.jpg";
    await call("luw_generate_video", { image, engine: "orpheus" });
    await call("luw_generate_video", { image, engine: "orpheus", duration: 30, resolution: "4k" });
    await call("luw_generate_video", { image, engine: "aria", duration: 4, resolution: "480p" });
    await call("luw_generate_video", { image, duration: 12 });
    await call("luw_generate_video", { image, resolution: "720p" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "video", image, luwmodel: "orpheus-1" },
      // A video's 4k is its resolution, never the image tools' uhd switch.
      { model: "video", image, luwmodel: "orpheus-1", duration: 30, resolution: "4k" },
      { model: "video", image, duration: 4, resolution: "480p" },
      { model: "video", image, luwmodel: "symphony-3", duration: 12 },
      { model: "video", image, luwmodel: "symphony-3", resolution: "720p" },
    ]);
  });

  it("offers Video AI's three models, a length and a size, and points to Luw.ai's table for their prices", async () => {
    const luw = fakeLuw();
    const { client, call } = await connect(luw.fetch);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_generate_video")!;
    const props = tool.inputSchema.properties as any;
    expect(props.engine.enum).toEqual(["aria", "symphony", "orpheus"]);
    expect(props.engine.default).toBe("symphony");
    expect(props.engine.description).toContain("Use orpheus only when the user chose it in this conversation");
    expect(props.duration.type).toBe("integer");
    expect(props.duration.description).toContain("default 8");
    expect(props.duration.description).toContain("aria makes 4 to 12, symphony 4 to 15, orpheus 4 to 30");
    expect(props.resolution.enum).toEqual(["480p", "720p", "1080p", "4k"]);
    expect(props.resolution.description).toContain("default 1080p");
    expect(props.resolution.description).toContain("orpheus 720p, 1080p and 4k");
    // Left out, they are Luw.ai's defaults: a schema default would be sent with every call.
    expect(props.duration).not.toHaveProperty("default");
    expect(props.resolution).not.toHaveProperty("default");
    expect(tool.inputSchema.required).toEqual(["image"]);
    // The usual video's two figures, as before; every other price is read from Luw.ai.
    expect(tool.description).toContain("Costs 20 credits (symphony, the default) or 10 (aria) for the usual video of 8 seconds at 1080p");
    expect(tool.description).toContain('luw_list_options kind="video_models"');
    // Orpheus is this tool's alone, and a size or a length no model makes is refused before anything is sent.
    expect((await call("luw_interior_design", { image: "https://e.com/r.jpg", engine: "orpheus" })).isError).toBe(true);
    expect((await call("luw_generate_video", { image: "https://e.com/r.jpg", resolution: "2k" })).isError).toBe(true);
    expect((await call("luw_generate_video", { image: "https://e.com/r.jpg", duration: 7.5 })).isError).toBe(true);
    expect(luw.calls).toHaveLength(0);
  });

  it("sends Video AI's references, pictures and .mp4 videos, as extra_image_1..9 in their order, and no more than nine", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/v.mp4" }));
    const { call, client } = await connect(luw.fetch);
    const image = "https://example.com/r.jpg";
    const refs = ["https://example.com/sofa.jpg", "https://example.com/walk.mp4"];
    await call("luw_generate_video", { image, engine: "orpheus", prompt: "Move like Video 1 past the sofa in Image 1", references: refs });
    expect(luw.generates()[0]!.json).toEqual({
      model: "video",
      image,
      prompt: "Move like Video 1 past the sofa in Image 1",
      luwmodel: "orpheus-1",
      extra_image_1: refs[0],
      extra_image_2: refs[1],
    });
    const nine = Array.from({ length: 9 }, (_, i) => `https://example.com/${i + 1}.jpg`);
    await call("luw_generate_video", { image, references: nine });
    expect(luw.generates()[1]!.json).toMatchObject({ extra_image_9: nine[8] });
    expect(luw.generates()[1]!.json).not.toHaveProperty("extra_image_10");
    expect((await call("luw_generate_video", { image, references: [...nine, "https://example.com/10.jpg"] })).isError).toBe(true);
    expect(luw.generates()).toHaveLength(2);
    const props = (await client.listTools()).tools.find((t) => t.name === "luw_generate_video")!.inputSchema.properties as any;
    expect(props.references.maxItems).toBe(9);
    expect(props.references.description).toContain("three at most, 15 seconds in all");
  });

  it("takes nine reference pictures wherever it took six", async () => {
    const { client } = await connect(fakeLuw().fetch);
    const tools = (await client.listTools()).tools;
    for (const name of ["luw_interior_design", "luw_exterior_design", "luw_render", "luw_edit_image", "luw_edit_video"]) {
      const props = tools.find((t) => t.name === name)!.inputSchema.properties as any;
      expect(`${name} ${props.reference_images.maxItems}`).toBe(`${name} 9`);
      expect(props.reference_images.description).toContain("Up to 9");
    }
  });

  it("says in Luw.ai's words why a video's length or size was refused, and asks once", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: false, errors: { resolution: ["resolution must be one of 720p, 1080p, 4k"] } }));
    const result = await (await connect(luw.fetch)).call("luw_generate_video", { image: "https://e.com/r.jpg", engine: "orpheus", resolution: "480p" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("resolution must be one of 720p, 1080p, 4k");
    expect(luw.generates()).toHaveLength(1);
  });

  it("sends Video Enhance AI's video, model, size, fps and sharpness as Luw.ai reads them, each only when given", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => processing("file-7-1-1766000000-456", 0))
      .on("POST", "/results", () => processing("file-7-1-1766000000-456", 0));
    const { call } = await connect(luw.fetch, { waitTimeoutSeconds: 0 });
    const video_url = "https://example.com/phone.mp4";

    const pending = await call("luw_enhance_video", { video_url });
    expect(pending.isError).toBeFalsy();
    expect(pending.structuredContent).toMatchObject({ status: "processing", processing_urls: ["file-7-1-1766000000-456"] });
    expect(textOf(pending)).toMatch(/luw_get_result/);
    await call("luw_enhance_video", { video_url, engine: "aria", resolution: "1080p", fps: 60 });
    await call("luw_enhance_video", { video_url, engine: "orpheus", resolution: "4k", fps: 60, sharpness: 2 });
    await call("luw_enhance_video", { video_url, engine: "symphony", resolution: "4k" });

    expect(luw.generates().map((g) => g.json)).toEqual([
      // Symphony by default, as Video Enhance AI's own symphony-1; left out, Luw.ai makes 4k at the video's frame rate.
      { model: "videoenhance", video_url, luwmodel: "symphony-1" },
      // Aria is no luwmodel.
      { model: "videoenhance", video_url, resolution: "1080p", fps: 60 },
      { model: "videoenhance", video_url, luwmodel: "orpheus-1", resolution: "4k", fps: 60, sharpness: 2 },
      // A video's 4k is its size, never the image tools' uhd switch.
      { model: "videoenhance", video_url, luwmodel: "symphony-1", resolution: "4k" },
    ]);
  });

  it("offers Video Enhance AI's three models, two sizes, 60 fps and a sharpness, and points to Luw.ai's table for the price", async () => {
    const luw = fakeLuw();
    const { client, call } = await connect(luw.fetch);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_enhance_video")!;
    const props = tool.inputSchema.properties as any;
    expect(tool.inputSchema.required).toEqual(["video_url"]);
    expect(props.engine.enum).toEqual(["aria", "symphony", "orpheus"]);
    expect(props.engine.default).toBe("symphony");
    expect(props.engine.description).toContain("aria (faithful: adds nothing that isn't there; the fewest credits)");
    expect(props.engine.description).toContain("Use orpheus only when the user chose it in this conversation");
    expect(props.resolution.enum).toEqual(["1080p", "4k"]);
    expect(props.resolution.description).toContain("4k (the default)");
    expect(props.fps.const).toBe(60);
    expect(props.fps.description).toContain("aria and orpheus only (symphony refuses it)");
    expect(props.sharpness).toMatchObject({ type: "integer", minimum: 1, maximum: 5 });
    expect(props.sharpness.description).toContain("orpheus only");
    // Left out, they are Luw.ai's defaults: a schema default would be sent with every call.
    for (const name of ["resolution", "fps", "sharpness"]) expect(props[name]).not.toHaveProperty("default");
    expect(tool.description).toContain('luw_list_options kind="video_enhance_models"');
    expect(tool.description).toContain("Videos of 1 to 60 seconds");
    // Only Luw.ai's own names for its models.
    expect(JSON.stringify(tool)).not.toMatch(/topaz|starlight|proteus|seedvr|bytedance|\bfal\b/i);

    const video_url = "https://example.com/phone.mp4";
    for (const bad of [{}, { video_url, fps: 30 }, { video_url, sharpness: 6 }, { video_url, sharpness: 2.5 }, { video_url, resolution: "720p" }, { video_url, engine: "nope" }]) {
      expect((await call("luw_enhance_video", bad)).isError, JSON.stringify(bad)).toBe(true);
    }
    expect(luw.calls).toHaveLength(0);
  });

  it("says in Luw.ai's words why a video enhance was refused, and asks once", async () => {
    // Luw.ai refuses 60 fps on symphony, a sharpness off orpheus or an unusable video before any credit is taken.
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: false, errors: { fps: ["symphony keeps the video's frame rate; 60 fps is aria or orpheus"] } }));
    const result = await (await connect(luw.fetch)).call("luw_enhance_video", { video_url: "https://e.com/v.mp4", fps: 60 });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("fps: symphony keeps the video's frame rate; 60 fps is aria or orpheus");
    expect(luw.generates()).toHaveLength(1);
  });

  it("explains credit and auth errors", async () => {
    const credits = fakeLuw().on("POST", "/generate", () => ({ status: false, insert_coin: true }));
    const r1 = await (await connect(credits.fetch)).call("luw_generate_image", { prompt: "a chair" });
    expect(r1.isError).toBe(true);
    expect(textOf(r1)).toMatch(/out of credits.*app\.luw\.ai\/pricing/);

    const auth = fakeLuw().on("POST", "/generate", () => ({ status: false, errors: { auth: ["Wrong credentials or expired token"] } }));
    const r2 = await (await connect(auth.fetch)).call("luw_generate_image", { prompt: "a chair" });
    expect(textOf(r2)).toMatch(/rejected the API key.*Wrong credentials/);
  });

  it("explains how to add a key when none is configured", async () => {
    const luw = fakeLuw();
    const { call } = await connect(luw.fetch, { apiKey: "" });
    const result = await call("luw_render", { image: "https://example.com/a.jpg" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/LUW_API_KEY/);
    expect(luw.calls).toHaveLength(0);
  });

  it("retries /generate on server errors with the same Idempotency-Key, so credits are never spent twice", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => new Response("boom", { status: 502 }), 1)
      .on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/ok.png" }));
    const result = await (await connect(luw.fetch)).call("luw_render", { image: "https://example.com/a.jpg" });
    expect(result.structuredContent).toMatchObject({ status: "completed" });
    const keys = luw.generates().map((g) => g.headers.get("idempotency-key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^luw-mcp-[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  it("explains persistent server errors", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => new Response("boom", { status: 500 }));
    const result = await (await connect(luw.fetch)).call("luw_render", { image: "https://example.com/a.jpg" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/HTTP 500.*API key is invalid/);
    expect(luw.generates()).toHaveLength(3);
  });

  it("uses a fresh Idempotency-Key per variation", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    await (await connect(luw.fetch)).call("luw_interior_design", { image: "https://e.com/r.jpg", variations: 2 });
    const keys = luw.generates().map((g) => g.headers.get("idempotency-key"));
    expect(new Set(keys).size).toBe(2);
  });

  it("retries /generate on 429", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => new Response("slow down", { status: 429 }), 1)
      .on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/ok.png" }));
    const result = await (await connect(luw.fetch)).call("luw_render", { image: "https://example.com/a.jpg" });
    expect(result.structuredContent).toMatchObject({ status: "completed" });
    expect(luw.generates()).toHaveLength(2);
  });

  it("sends Mood Board AI its mode under the name Luw.ai reads it by, and only the user's room as a before", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    const [room, board, chair] = ["https://e.com/room.jpg", "https://e.com/board.jpg", "https://e.com/chair.jpg"];
    await call("luw_mood_board", { mode: "in_my_space", image: room, reference_images: [board, chair], prompt: "keep the floor", resolution: "8k" });
    await call("luw_mood_board", { mode: "render", image: board, engine: "aria", variations: 2 });
    await call("luw_mood_board", { mode: "create_board", reference_images: [chair] });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "moodboard", image: room, prompt: "keep the floor", styles: "See moodboard in Your Space", luwmodel: "symphony-3", resolution: "8K", extra_image_1: board, extra_image_2: chair },
      { model: "moodboard", image: board, styles: "Moodboard to Render" },
      { model: "moodboard", image: board, styles: "Moodboard to Render" },
      { model: "moodboard", styles: "Generate Moodboard with AI", luwmodel: "symphony-3", extra_image_1: chair },
    ]);
    expect((await call("luw_mood_board", { image: board })).isError).toBe(true);
    expect((await call("luw_mood_board", { mode: "collage", image: board })).isError).toBe(true);
    expect(luw.generates()).toHaveLength(4);
  });

  it("changes a background after a style photo, with or without words", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    const [image, style_reference] = ["https://e.com/chair.jpg", "https://e.com/loft.jpg"];
    await call("luw_background", { image, style_reference });
    await call("luw_background", { image, style_reference, prompt: "at dusk", engine: "aria" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "changebg", image, luwmodel: "symphony-3", style_transfer: style_reference },
      { model: "changebg", image, prompt: "at dusk", style_transfer: style_reference },
    ]);
  });

  it("routes luw_background and luw_generate_image to the right model", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    await call("luw_background", { image: "https://example.com/p.jpg" });
    await call("luw_background", { image: "https://example.com/p.jpg", prompt: "on a marble counter" });
    await call("luw_generate_image", { prompt: "logo", format: "svg", aspect_ratio: "1:1" });
    await call("luw_upscale_image", { image: "https://example.com/p.jpg", scale: 4 });
    await call("luw_remove_furniture", { image: "https://example.com/p.jpg" });
    await call("luw_vectorize_image", { image: "https://example.com/p.jpg" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "removebg", image: "https://example.com/p.jpg", luwmodel: "symphony-3" },
      { model: "changebg", image: "https://example.com/p.jpg", prompt: "on a marble counter", luwmodel: "symphony-3" },
      // Fluw Vector AI has no shape or seed setting, so neither is sent.
      { model: "fluwvector", prompt: "logo" },
      { model: "enhance", image: "https://example.com/p.jpg", hd: "4" },
      { model: "removefurniture", image: "https://example.com/p.jpg" },
      { model: "vector", image: "https://example.com/p.jpg" },
    ]);
  });

  it("asks Magic Prompt for its size as resolution, the field luw.ai's forms send", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    await call("luw_edit_image", { image: "https://example.com/p.jpg", prompt: "night scene", resolution: "4k" });
    await call("luw_edit_image", { image: "https://example.com/p.jpg", prompt: "night scene", resolution: "2k" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "magicprompt", image: "https://example.com/p.jpg", prompt: "night scene", luwmodel: "symphony-3", resolution: "4K" },
      { model: "magicprompt", image: "https://example.com/p.jpg", prompt: "night scene", luwmodel: "symphony-3" },
    ]);
  });

  it("sends Magic Edit's drawn-on copy, its shape, and the design an edit of a Luw.ai result is made of", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    const made = "https://i.luvicdn.com/luwai/abc/result.png";
    await call("luw_edit_image", { image: made, prompt: "a lamp here", marked_image: "https://example.com/marked.png", aspect_ratio: "9:16" });
    await call("luw_edit_image", { image: "https://example.com/p.jpg", prompt: "night", aspect_ratio: "auto" });
    await call("luw_magic_wand", { image: made, mask_image: "https://example.com/m.png", remove: true });
    await call("luw_upscale_image", { image: made, resolution: "4k" });
    const sent = luw.generates().map((g) => g.json as Record<string, unknown>);
    expect(sent[0]).toEqual({
      model: "magicprompt",
      image: made,
      marked_image: "https://example.com/marked.png",
      prompt: "a lamp here",
      luwmodel: "symphony-3",
      aspect_ratio: "9:16",
      edit_of: made,
    });
    // A picture that is not on Luw.ai's CDN names no design; auto is the image's own shape, sent as nothing.
    expect(sent[1]).toEqual({ model: "magicprompt", image: "https://example.com/p.jpg", prompt: "night", luwmodel: "symphony-3" });
    expect(sent[2]).toMatchObject({ model: "magicwand", edit_of: made });
    expect(sent[3]).toMatchObject({ model: "enhance", hd: "4", edit_of: made });
  });

  it("gives Render AI its time of day and light, and Expand AI its three sizes", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    const image = "https://example.com/p.jpg";
    await call("luw_render", { image, time_of_day: "Evening", lighting: "Warm" });
    await call("luw_expand_image", { image, size: "large" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "render", image, big_data: { time_of_day: "Evening", lighting: "Warm" } },
      { model: "expand", image, expand_level: "max" },
    ]);
  });

  it("asks Render, Interior and Exterior AI for 4K as resolution, as the luw.ai form does, and 2K with nothing", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { client, call } = await connect(luw.fetch);
    const image = "https://example.com/p.jpg";
    const tools = (await client.listTools()).tools;
    for (const name of ["luw_render", "luw_interior_design", "luw_exterior_design"]) {
      const tool = tools.find((t) => t.name === name)!;
      expect((tool.inputSchema.properties as any).resolution.enum).toEqual(["1k", "2k", "4k", "8k"]);
      expect(tool.description).toContain("Costs 1 credit per variation (2 at 4k, 6 at 8k).");
      await call(name, { image, resolution: "4k" });
      await call(name, { image, resolution: "2k" });
      await call(name, { image });
    }
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "render", image, resolution: "4K" },
      { model: "render", image },
      { model: "render", image },
      { model: "interior", image, luwmodel: "symphony-3", resolution: "4K" },
      { model: "interior", image, luwmodel: "symphony-3" },
      { model: "interior", image, luwmodel: "symphony-3" },
      { model: "exterior", image, luwmodel: "symphony-3", resolution: "4K" },
      { model: "exterior", image, luwmodel: "symphony-3" },
      { model: "exterior", image, luwmodel: "symphony-3" },
    ]);
  });

  it("offers a size only where the luw.ai form has the row", async () => {
    // The picture tools' size row (luwi2 lib/tools/size.ts) and Photo Enhance's own; Magic Wand's result is pasted back
    // at the photo's own size and Landscape has no row, so neither takes one.
    // Video AI's and Video Edit AI's resolution is a video's (480p to 4k), its own list; Video Enhance AI's is 1080p or 4k.
    const { client } = await connect(fakeLuw().fetch);
    const tools = (await client.listTools()).tools;
    const with4k = tools.filter((t) => (t.inputSchema.properties as any)?.resolution).map((t) => t.name);
    expect(with4k.sort()).toEqual([
      "luw_background",
      "luw_edit_image",
      "luw_edit_video",
      "luw_enhance_video",
      "luw_exterior_design",
      "luw_generate_image",
      "luw_generate_video",
      "luw_interior_design",
      "luw_mood_board",
      "luw_remove_furniture",
      "luw_render",
      "luw_sketch_to_render",
      "luw_upscale_image",
    ]);
    for (const name of ["luw_edit_video", "luw_generate_video"]) {
      expect((tools.find((t) => t.name === name)!.inputSchema.properties as any).resolution.enum).toEqual(["480p", "720p", "1080p", "4k"]);
    }
    expect((tools.find((t) => t.name === "luw_enhance_video")!.inputSchema.properties as any).resolution.enum).toEqual(["1080p", "4k"]);
  });

  it("sends 1k, 4k and 8k as resolution and 2k as nothing; Sketch and Fluw stop at 4k; a cut-out and an svg take no size", async () => {
    // 2k is the default: sent as nothing, a free account gets its own size instead of a refusal. Luw.ai caps a size to
    // what the engine makes and refuses a free account more than its own size (longcake Generation.image_size).
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { client, call } = await connect(luw.fetch);
    const tools = (await client.listTools()).tools;
    const sizes = (name: string) => (tools.find((t) => t.name === name)!.inputSchema.properties as any).resolution.enum;
    // An older client's 2k and 4k stay: ChatGPT keeps a tool's old definition until its daily scan.
    for (const name of ["luw_interior_design", "luw_exterior_design", "luw_render", "luw_edit_image", "luw_remove_furniture", "luw_background", "luw_mood_board"]) {
      expect(sizes(name)).toEqual(["1k", "2k", "4k", "8k"]);
    }
    expect(sizes("luw_sketch_to_render")).toEqual(["1k", "2k", "4k"]);
    expect(sizes("luw_generate_image")).toEqual(["1k", "2k", "4k"]);
    expect(tools.find((t) => t.name === "luw_remove_furniture")!.description).toContain("Costs 1 credit (2 at 4k, 6 at 8k).");
    expect(tools.find((t) => t.name === "luw_generate_image")!.description).toContain("Costs 2 credits per image (3 at 4k).");
    expect(tools.find((t) => t.name === "luw_sketch_to_render")!.description).toContain("Costs 1 credit per variation (2 at 4k).");

    const image = "https://example.com/p.jpg";
    await call("luw_interior_design", { image, resolution: "8k" });
    await call("luw_interior_design", { image, resolution: "1k", engine: "aria" });
    await call("luw_sketch_to_render", { image, resolution: "4k" });
    await call("luw_remove_furniture", { image, resolution: "8k", precision: 80 });
    await call("luw_remove_furniture", { image, resolution: "2k" });
    await call("luw_background", { image, prompt: "on a marble counter", resolution: "4k" });
    await call("luw_background", { image, resolution: "4k" });
    await call("luw_generate_image", { prompt: "a villa", resolution: "4k" });
    await call("luw_generate_image", { prompt: "a villa", resolution: "4k", format: "svg" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "interior", image, luwmodel: "symphony-3", resolution: "8K" },
      { model: "interior", image, resolution: "1K" },
      { model: "sketch", image, luwmodel: "symphony-3", resolution: "4K" },
      { model: "removefurniture", image, precise: 80, resolution: "8K" },
      { model: "removefurniture", image },
      { model: "changebg", image, prompt: "on a marble counter", luwmodel: "symphony-3", resolution: "4K" },
      { model: "removebg", image, luwmodel: "symphony-3" },
      { model: "fluw", prompt: "a villa", resolution: "4K" },
      { model: "fluwvector", prompt: "a villa" },
    ]);
    // A size the tool does not list is refused before anything is spent.
    const tooBig = await call("luw_sketch_to_render", { image, resolution: "8k" });
    expect(tooBig.isError).toBe(true);
    expect(luw.generates()).toHaveLength(9);
  });

  it("runs on Symphony unless Aria is picked, 3DGen on Aria, and sends no model to tools that have none", async () => {
    // As the Luw.ai apps open their tools. 3DGen's Symphony costs 8 credits instead of 3 and on a free account
    // makes Aria's model, so it stays on Aria. Render and Fluw run one model, so luwmodel would mean nothing there.
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { call } = await connect(luw.fetch);
    await call("luw_interior_design", { image: "https://e.com/r.jpg" });
    await call("luw_interior_design", { image: "https://e.com/r.jpg", engine: "aria" });
    await call("luw_generate_video", { image: "https://e.com/r.jpg" });
    await call("luw_image_to_3d", { image: "https://e.com/c.jpg" });
    await call("luw_render", { image: "https://e.com/r.jpg" });
    await call("luw_generate_image", { prompt: "a chair" });
    expect(luw.generates().map((g) => g.json.luwmodel)).toEqual(["symphony-3", undefined, "symphony-3", undefined, undefined, undefined]);
  });

  it("lists each tool's default model in its schema, as an optional setting", async () => {
    const { client } = await connect(fakeLuw().fetch);
    const tools = (await client.listTools()).tools;
    const withEngine = tools.filter((t) => (t.inputSchema.properties as any)?.engine);
    expect(withEngine.map((t) => t.name).sort()).toEqual([
      "luw_background",
      "luw_edit_image",
      "luw_edit_video",
      "luw_enhance_video",
      "luw_exterior_design",
      "luw_generate_pattern",
      "luw_generate_video",
      "luw_image_to_3d",
      "luw_interior_design",
      "luw_magic_wand",
      "luw_mood_board",
      "luw_sketch_to_render",
      "luw_upscale_image",
      "luw_vectorize_image",
    ]);
    for (const t of withEngine) {
      const engine = (t.inputSchema.properties as any).engine;
      // Orpheus is the video tools' alone.
      const withOrpheus = ["luw_generate_video", "luw_edit_video", "luw_enhance_video"].includes(t.name);
      expect(engine.enum).toEqual(withOrpheus ? ["aria", "symphony", "orpheus"] : ["aria", "symphony"]);
      // Aria where the luw.ai form opens on Aria.
      expect(engine.default).toBe(["luw_edit_video", "luw_image_to_3d", "luw_upscale_image", "luw_vectorize_image"].includes(t.name) ? "aria" : "symphony");
      expect(t.inputSchema.required ?? []).not.toContain("engine");
    }
  });

  it("offers a model prompt that keeps the pick for the rest of the chat", async () => {
    const { client } = await connect(fakeLuw().fetch);
    const prompt = await client.getPrompt({ name: "model", arguments: { engine: " Aria " } });
    const text = (prompt.messages[0]!.content as { text: string }).text;
    expect(text).toContain('use engine "aria" on every Luw.ai tool');
    expect(text).toContain("rest of this conversation");
  });

  it("validates inputs before spending credits", async () => {
    const luw = fakeLuw();
    const { call } = await connect(luw.fetch);
    const wand = await call("luw_magic_wand", { image: "https://e.com/a.jpg", mask_image: "https://e.com/m.png" });
    expect(textOf(wand)).toMatch(/prompt, remove=true, or a material_image/);
    expect(luw.calls).toHaveLength(0);
  });

  it("sends 4x when 8x is asked (the largest the upscaler makes)", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/u.png" }));
    const { call } = await connect(luw.fetch);
    await call("luw_upscale_image", { image: "https://e.com/a.jpg", scale: 8 });
    expect(luw.generates()[0]!.json.hd).toBe("4");
  });

  it("upscales to 2K, 4K or 8K on Symphony, and by scale on Aria", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/u.jpg" }));
    const { client, call } = await connect(luw.fetch);
    const image = "https://e.com/a.jpg";
    const props = (await client.listTools()).tools.find((t) => t.name === "luw_upscale_image")!.inputSchema.properties as any;
    expect(props.resolution.enum).toEqual(["2k", "4k", "8k"]);
    for (const args of [
      { resolution: "2k" },
      { resolution: "4k", precision: 90 },
      { resolution: "8k" },
      // Clients that fill in defaults send aria with it; only Symphony makes 8K.
      { resolution: "8k", engine: "aria", scale: 2 },
      { engine: "symphony" },
      // 8 is 8K at 6 credits on Symphony, so a scale stays off it.
      { engine: "symphony", scale: 8 },
      { engine: "aria", scale: 3 },
      {},
    ]) {
      await call("luw_upscale_image", { image, ...args });
    }
    const symphony = { model: "enhance", image, luwmodel: "symphony-3" };
    expect(luw.generates().map((g) => g.json)).toEqual([
      { ...symphony, hd: "2" },
      { ...symphony, hd: "4", precise: 90 },
      { ...symphony, hd: "8" },
      { ...symphony, hd: "8" },
      { ...symphony, hd: "2" },
      { ...symphony, hd: "2" },
      { model: "enhance", image, hd: "3" },
      { model: "enhance", image, hd: "2" },
    ]);
  });

  it("says why when a free account asks for 8K", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: false, upgrade: true, errors: { hd: ["8K is on paid plans"] } }));
    const result = await (await connect(luw.fetch)).call("luw_upscale_image", { image: "https://e.com/a.jpg", resolution: "8k" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("8K is on paid plans");
  });

  it("asks Pattern AI for the small tile only at size 512, on either engine", async () => {
    // The backend's one size switch is texture -1 (small); older clients' 768 and 1024 mean the full size.
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/t.png" }));
    const { call } = await connect(luw.fetch);
    await call("luw_generate_pattern", { prompt: "tiles", size: 512 });
    await call("luw_generate_pattern", { prompt: "tiles", size: 1024 });
    await call("luw_generate_pattern", { prompt: "tiles", size: 768, engine: "symphony" });
    expect(luw.generates().map((g) => g.json.texture)).toEqual([-1, undefined, undefined]);
  });

  it("keeps accepting the retired Magic Prompt engine name, as Symphony, without listing it", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.png" }));
    const { client, call } = await connect(luw.fetch);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_edit_image")!;
    expect((tool.inputSchema.properties as any).engine.enum).toEqual(["aria", "symphony"]);
    expect(JSON.stringify(tool)).not.toMatch(/banana/);
    await call("luw_edit_image", { image: "https://e.com/a.jpg", prompt: "x", engine: "nano-banana-2" });
    expect(luw.generates()[0]!.json.luwmodel).toBe("symphony-3");
  });

  it("runs Vector AI on Aria unless Symphony is asked for", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/x.svg" }));
    const { call } = await connect(luw.fetch);
    await call("luw_vectorize_image", { image: "https://e.com/c.jpg" });
    await call("luw_vectorize_image", { image: "https://e.com/c.jpg", engine: "aria" });
    await call("luw_vectorize_image", { image: "https://e.com/c.jpg", engine: "symphony" });
    expect(luw.generates().map((g) => g.json)).toEqual([
      { model: "vector", image: "https://e.com/c.jpg" },
      { model: "vector", image: "https://e.com/c.jpg" },
      { model: "vector", image: "https://e.com/c.jpg", luwmodel: "symphony-3" },
    ]);
  });

  it("sends 3DGen reflections on either engine", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/m.glb" }));
    const result = await (await connect(luw.fetch)).call("luw_image_to_3d", { image: "https://e.com/c.jpg", reflections: true });
    expect(result.isError).toBeFalsy();
    expect(luw.generates()[0]!.json).toEqual({ model: "3dgen", image: "https://e.com/c.jpg", reflect: 1 });
  });

  it("offers no texture setting on 3DGen: Symphony always carries the texture pack", async () => {
    // longcake adds the pack to every Symphony request and no longer reads texture (Generation.gen3d_symphony?).
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/m.glb" }));
    const { client, call } = await connect(luw.fetch);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_image_to_3d")!;
    expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain("texture");
    await call("luw_image_to_3d", { image: "https://e.com/c.jpg", engine: "symphony" });
    expect(luw.generates()[0]!.json).toEqual({ model: "3dgen", image: "https://e.com/c.jpg", luwmodel: "symphony-3" });
  });

  it("offers no setting the backend ignores", async () => {
    // One model behind Render and Fluw, a fixed output format for these tools, no enhancer for video and patterns.
    const { client } = await connect(fakeLuw().fetch);
    const props = Object.fromEntries((await client.listTools()).tools.map((t) => [t.name, Object.keys(t.inputSchema.properties ?? {})]));
    for (const name of ["luw_render", "luw_generate_image"]) expect(props[name]).not.toContain("engine");
    for (const name of ["luw_generate_video", "luw_generate_pattern"]) expect(props[name]).not.toContain("enhance_prompt");
    for (const name of ["luw_magic_wand", "luw_landscape_design", "luw_background", "luw_upscale_image", "luw_vectorize_image"]) {
      expect(props[name]).not.toContain("format");
    }
  });

  it("keeps a paid job collectable when polling loses contact with Luw.ai", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => processing("job_7", 5))
      .on("POST", "/results", () => new Response("boom", { status: 502 }));
    const result = await (await connect(luw.fetch)).call("luw_render", { image: "https://example.com/a.jpg" });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "processing", processing_urls: ["job_7"] });
    expect(luw.generates()).toHaveLength(1);
  });

  it("doesn't blame the key when a poll gets a server error", async () => {
    const luw = fakeLuw().on("POST", "/results", () => new Response("boom", { status: 502 }));
    const collect = await (await connect(luw.fetch)).call("luw_get_result", { processing_url: "job_7", wait: false });
    expect(collect.isError).toBe(true);
    expect(textOf(collect)).toMatch(/HTTP 502.*the job keeps running/);
    expect(textOf(collect)).not.toMatch(/API key|reconnect/i);
  });

  it("still reports a generation that failed on Luw.ai as failed", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => processing("job_8", 5))
      .on("POST", "/results", () => ({ status: true, processing: true, processing_url: "job_8", progress: { state: "failed" }, error: "bad input" }));
    const result = await (await connect(luw.fetch)).call("luw_render", { image: "https://example.com/a.jpg" });
    expect(result.structuredContent).toMatchObject({ status: "failed" });
    expect(textOf(result)).toMatch(/Generation failed: bad input/);
  });

  it("always sends landscape big_data as an object (the backend reads big_data[\"city\"])", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/g.png" }));
    await (await connect(luw.fetch)).call("luw_landscape_design", {
      image: "https://e.com/y.jpg",
      mask_image: "https://e.com/m.png",
      city: "Antalya",
      sun_exposure: "Partial sun (4 - 6 hours)",
    });
    expect(luw.generates()[0]!.json.big_data).toEqual({ city: "Antalya", sun: "Partial sun (4 - 6 hours)" });
    await (await connect(luw.fetch)).call("luw_landscape_design", { image: "https://e.com/y.jpg", mask_image: "https://e.com/m.png" });
    await (await connect(luw.fetch)).call("luw_landscape_design", { image: "https://e.com/y.jpg", mask_image: "https://e.com/m.png", styles: ["Zen", "Rock Garden"] });
    expect(luw.generates()[1]!.json.big_data).toEqual({});
    expect(luw.generates()[2]!.json.styles).toBe("Zen,Rock Garden");
    // A name Luw.ai would not read is refused here instead of being dropped after the charge.
    const wrong = await (await connect(luw.fetch)).call("luw_landscape_design", { image: "https://e.com/y.jpg", mask_image: "https://e.com/m.png", styles: ["Cyberpunk"] });
    expect(wrong.isError).toBe(true);
    expect(luw.generates()).toHaveLength(3);
  });

  it("reports progress to clients that ask for it", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => processing("p", 0))
      .on("POST", "/results", () => processing("p", 50), 2)
      .on("POST", "/results", () => ({ status: true, output: "https://cdn.test/p.png" }));
    const { client } = await connect(luw.fetch);
    const seen: number[] = [];
    await client.callTool({ name: "luw_sketch_to_render", arguments: { image: "https://e.com/s.jpg" } }, undefined, {
      onprogress: (p) => seen.push(p.progress),
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe("file inputs", () => {
  function uploadRoutes(luw: ReturnType<typeof fakeLuw>) {
    let n = 0;
    return luw
      .on("POST", "/upload", () => {
        n++;
        return { status: true, signed_url: `https://storage.test/put/${n}`, final_url: `https://cdn.test/up/${n}.png` };
      })
      .on("PUT", /^https:\/\/storage\.test\/put\/\d+$/, () => new Response(null, { status: 200 }))
      .on("GET", "/finalize_upload", () => ({ status: true }));
  }

  it("uploads local files (once) and passes the CDN URL", async () => {
    const dir = await mkdtemp(join(tmpdir(), "luw-test-"));
    const file = join(dir, "my room.png");
    await writeFile(file, PNG);
    const luw = uploadRoutes(fakeLuw()).on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/edit.png" }));
    const { call } = await connect(luw.fetch);

    await call("luw_edit_image", { image: file, prompt: "add plants" });
    await call("luw_edit_image", { image: file, prompt: "add a rug" });

    const upload = luw.calls.find((c) => c.url.pathname.endsWith("/upload"))!;
    expect(String(upload.form!.get("filename"))).toMatch(/^x12tmp-[a-z0-9]+-my-room\.png$/);
    const put = luw.calls.find((c) => c.method === "PUT")!;
    expect(put.headers.get("content-type")).toBe("image/png");
    expect(put.headers.get("cache-control")).toBe("max-age=315360000");
    expect(Array.from(put.bytes!)).toEqual(Array.from(PNG));
    const finalize = luw.calls.find((c) => c.url.pathname.endsWith("/finalize_upload"))!;
    expect(finalize.url.searchParams.get("url")).toBe("https://cdn.test/up/1.png");

    expect(luw.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(luw.generates().map((g) => g.json.image)).toEqual(["https://cdn.test/up/1.png", "https://cdn.test/up/1.png"]);
  });

  it("uploads data: URIs", async () => {
    const luw = uploadRoutes(fakeLuw()).on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/o.png" }));
    const { call } = await connect(luw.fetch);
    await call("luw_expand_image", { image: `data:image/png;base64,${Buffer.from(PNG).toString("base64")}` });
    expect(luw.generates()[0]!.json).toEqual({ model: "expand", image: "https://cdn.test/up/1.png" });
  });

  it("gives a clear error for missing files", async () => {
    const { call } = await connect(fakeLuw().fetch);
    const result = await call("luw_edit_image", { image: "/no/such/file.jpg", prompt: "x" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/Can't find/);
  });

  it("refuses local paths on the hosted server", async () => {
    const { call } = await connect(fakeLuw().fetch, { mode: "remote" });
    const result = await call("luw_edit_image", { image: "./room.jpg", prompt: "x" });
    expect(textOf(result)).toMatch(/hosted Luw\.ai MCP server can't read files/);
  });

  it("never fetches arbitrary URLs on the hosted server", async () => {
    const luw = fakeLuw();
    const { call } = await connect(luw.fetch, { mode: "remote" });
    const result = await call("luw_upload_file", { source: "http://169.254.169.254/latest/meta-data" });
    expect(result.isError).toBe(true);
    expect(luw.calls).toHaveLength(0);
  });

  it("lets ChatGPT pass a photo the user attached, in the file shape its fileParams require", async () => {
    const { client } = await connect(fakeLuw().fetch, { mode: "remote" });
    const tools = (await client.listTools()).tools;
    const interior = tools.find((t) => t.name === "luw_interior_design")!;
    expect(interior._meta?.["openai/fileParams"]).toEqual(["image_file"]);
    const file = interior.inputSchema.properties!.image_file as { properties: object; required: string[] };
    expect(Object.keys(file.properties).sort()).toEqual(["download_url", "file_id", "file_name", "mime_type"]);
    expect(file.required.sort()).toEqual(["download_url", "file_id"]);
    expect(interior.inputSchema.required ?? []).not.toContain("image");

    const local = (await (await connect(fakeLuw().fetch)).client.listTools()).tools.find((t) => t.name === "luw_interior_design")!;
    expect(local.inputSchema.properties).not.toHaveProperty("image_file");
    expect(local.inputSchema.required).toContain("image");
  });

  it("generates from an attached photo's download link, and asks for a photo when there is none", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/out.png" }));
    const { call } = await connect(luw.fetch, { mode: "remote" });
    const attached = { download_url: "https://files.oaiusercontent.test/room.jpg?sig=1", file_id: "file_123", mime_type: "image/jpeg" };

    const result = await call("luw_interior_design", { image_file: attached, styles: ["Scandinavian"] });
    expect(result.isError).toBeFalsy();
    expect(luw.generates()[0]!.json.image).toBe(attached.download_url);

    const missing = await call("luw_interior_design", { styles: ["Scandinavian"] });
    expect(missing.isError).toBe(true);
    expect(textOf(missing)).toMatch(/No photo given/);
    expect(luw.generates()).toHaveLength(1);
  });

  it("takes an iPhone's HEIC, from a file or a data: URI, and names it the JPEG Luw.ai makes of it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "luw-test-"));
    const file = join(dir, "IMG_3985 2.HEIC");
    await writeFile(file, "heic bytes");
    const luw = uploadRoutes(fakeLuw());
    const { call } = await connect(luw.fetch);
    for (const source of [file, `data:image/heic;base64,${Buffer.from("heic bytes").toString("base64")}`]) {
      expect(textOf(await call("luw_upload_file", { source }))).toMatch(/^Uploaded/);
    }
    const names = luw.calls.filter((c) => c.url.pathname.endsWith("/upload")).map((c) => String(c.form!.get("filename")));
    expect(names).toEqual([expect.stringMatching(/IMG_3985-2\.jpg$/), expect.stringMatching(/upload\.jpg$/)]);
  });

  it("rejects non-media local files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "luw-test-"));
    const file = join(dir, "id_rsa");
    await writeFile(file, "secret");
    const luw = fakeLuw();
    const result = await (await connect(luw.fetch)).call("luw_upload_file", { source: file });
    expect(textOf(result)).toMatch(/Unsupported file type/);
    expect(luw.calls).toHaveLength(0);
  });

  it("treats README and installer placeholder keys as missing", () => {
    expect(loadConfig({ LUW_API_KEY: "YOUR_LUW_API_KEY" }).apiKey).toBe("");
    expect(loadConfig({ LUW_API_KEY: "${user_config.api_key}" }).apiKey).toBe("");
    expect(loadConfig({ LUW_OUTPUT_DIR: "${user_config.output_dir}" }).outputDir).toBeUndefined();
    expect(loadConfig({ LUW_API_TOKEN: " real-key " }).apiKey).toBe("real-key");
  });

  it("stores persona training images permanently", async () => {
    const dir = await mkdtemp(join(tmpdir(), "luw-test-"));
    const file = join(dir, "style.jpg");
    await writeFile(file, PNG);
    const luw = uploadRoutes(fakeLuw()).on("POST", "/personas/7/trainings", () => ({ status: true, training_id: 1 }));
    await (await connect(luw.fetch)).call("luw_personas", { action: "add_training", persona_id: 7, image: file, slot: 1 });
    const upload = luw.calls.find((c) => c.url.pathname.endsWith("/upload"))!;
    expect(String(upload.form!.get("filename"))).not.toMatch(/^x12tmp-/);
    expect(upload.form!.get("pid")).toBe("7");
    expect(luw.calls.at(-1)!.json).toEqual({ image: "https://cdn.test/up/1.png", slot: 1 });
  });
});

describe("outputs", () => {
  it("turns segmentation masks into URLs, filtered by label", async () => {
    let n = 0;
    const luw = fakeLuw()
      .on("POST", "/generate", () => ({
        status: true,
        output: [
          { label: "wall", mask: Buffer.from(PNG).toString("base64"), score: null },
          { label: "floor", mask: Buffer.from(PNG).toString("base64"), score: null },
          { label: "bed", mask: Buffer.from(PNG).toString("base64"), score: null },
        ],
      }))
      .on("POST", "/upload", () => ({ status: true, signed_url: `https://storage.test/put/${++n}`, final_url: `https://cdn.test/mask/${n}.png` }))
      .on("PUT", /storage\.test/, () => new Response(null))
      .on("GET", "/finalize_upload", () => ({ status: true }));
    const result = await (await connect(luw.fetch)).call("luw_segment", { image: "https://e.com/r.jpg", labels: ["floor", "WALL"] });
    const masks = (result.structuredContent as any).masks;
    expect(masks.map((m: any) => m.label)).toEqual(["wall", "floor"]);
    expect(masks.every((m: any) => /^https:\/\/cdn\.test\/mask\/\d\.png$/.test(m.url))).toBe(true);
    expect(textOf(result)).toMatch(/- wall: https/);
  });

  it("says so when a job finishes with no output, and what to try for a segment prompt", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: [] }));
    const result = await (await connect(luw.fetch)).call("luw_segment", { image: "https://e.com/r.jpg", prompt: "floor" });
    expect(result.isError).toBe(true);
    expect((result.structuredContent as any).status).toBe("empty");
    expect(textOf(result)).toMatch(/Segment AI finished in .* but returned no output\. Nothing matching "floor" was found/);
  });

  it("describes luw_upload_file for what each mode can do", async () => {
    const describe = async (mode: "local" | "remote") =>
      (await (await connect(fakeLuw().fetch, { mode })).client.listTools()).tools.find((t) => t.name === "luw_upload_file")!;
    const hosted = await describe("remote");
    expect(hosted.description).toMatch(/data: URI/);
    expect(JSON.stringify(hosted.inputSchema)).not.toMatch(/https:\/\/ URL|Local file path/);
    expect(JSON.stringify((await describe("local")).inputSchema)).toMatch(/Local file path/);
  });

  it("embeds result images and saves them to LUW_OUTPUT_DIR", async () => {
    const dir = await mkdtemp(join(tmpdir(), "luw-out-"));
    const luw = fakeLuw()
      .on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/final.png" }))
      .on("GET", "https://cdn.test/final.png", () => new Response(PNG, { headers: { "content-type": "image/png" } }));
    const result = await (await connect(luw.fetch, { inlineImages: true, outputDir: dir })).call("luw_render", { image: "https://e.com/a.jpg" });
    const image = result.content.find((c) => c.type === "image") as any;
    expect(image).toMatchObject({ mimeType: "image/png", data: Buffer.from(PNG).toString("base64") });
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^luw-.*-1\.png$/);
    expect(Array.from(await readFile(join(dir, files[0]!)))).toEqual(Array.from(PNG));
    expect(textOf(result)).toContain(`Saved to: ${join(dir, files[0]!)}`);
  });

  it("previews Luw.ai CDN outputs through the resizing CDN but saves the full-size original", async () => {
    const dir = await mkdtemp(join(tmpdir(), "luw-out-"));
    const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 9, 9]);
    const luw = fakeLuw()
      .on("POST", "/generate", () => ({ status: true, output: "https://i.luvicdn.com/luwai/42/luwai-1.png" }))
      .on("GET", "https://luvicdn.net/img/luwai/42/luwai-1.png", (req) => {
        expect(req.url.search).toBe("?w=1568&fm=jpg&q=85");
        return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
      })
      .on("GET", "https://i.luvicdn.com/luwai/42/luwai-1.png", () => new Response(PNG, { headers: { "content-type": "image/png" } }));
    const result = await (await connect(luw.fetch, { inlineImages: true, outputDir: dir })).call("luw_render", { image: "https://e.com/a.jpg" });
    expect(result.content.find((c) => c.type === "image")).toMatchObject({ mimeType: "image/jpeg", data: Buffer.from(JPEG).toString("base64") });
    const files = await readdir(dir);
    expect(Array.from(await readFile(join(dir, files[0]!)))).toEqual(Array.from(PNG));
  });

  it("skips inline previews that are too large", async () => {
    const luw = fakeLuw()
      .on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/huge.png" }))
      .on("GET", "https://cdn.test/huge.png", () => new Response(PNG, { headers: { "content-type": "image/png", "content-length": "99999999" } }));
    const result = await (await connect(luw.fetch, { inlineImages: true })).call("luw_render", { image: "https://e.com/a.jpg" });
    expect(result.content.some((c) => c.type === "image")).toBe(false);
  });
});

describe("other tools", () => {
  it("ArchiGPT sends one standalone question and returns the answer", async () => {
    // App directories forbid asking for prior conversation turns, so ArchiGPT takes no history.
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, message: "Put the bed on the solid wall.", usage: 120, left: 880 }));
    const { client, call } = await connect(luw.fetch);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_archigpt")!;
    expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain("history");

    const result = await call("luw_archigpt", { message: "Where should the bed go?", language: "en" });
    expect(textOf(result)).toContain("Put the bed on the solid wall.");
    expect(luw.generates()[0]!.json).toEqual({ model: "archigpt", prompt: "Where should the bed go?", lang: "en" });
  });

  it("ArchiGPT's image tag for the Luw.ai apps stays out of the reply", async () => {
    const message = 'A warm Japandi bedroom suits this room.\n\n[generateinteriorwithluwai="Japandi bedroom, light oak, linen"]';
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, message, usage: 10, left: 990 }));
    const result = await (await connect(luw.fetch)).call("luw_archigpt", { message: "Ideas for my bedroom?" });
    expect(textOf(result)).not.toMatch(/withluwai/);
    expect(textOf(result)).toContain("A warm Japandi bedroom suits this room.");
    expect(result.structuredContent).toMatchObject({
      message: "A warm Japandi bedroom suits this room.",
      image_prompt: "Japandi bedroom, light oak, linen",
    });
  });

  it("lists design styles from the public endpoint without auth", async () => {
    const luw = fakeLuw().on("GET", "/styles", () => [
      { name: "Japandi", description: "Japanese meets Scandinavian" },
      { name: "Baroque", description: "Ornate" },
    ]);
    const result = await (await connect(luw.fetch)).call("luw_list_options", { kind: "design_styles", search: "scandi" });
    expect(textOf(result)).toContain("Japandi: Japanese meets Scandinavian");
    expect(textOf(result)).not.toContain("Baroque");
    expect(luw.calls[0]!.headers.has("authorization")).toBe(false);
    expect(luw.calls[0]!.url.searchParams.get("version")).toBe("2");
  });

  it("lists what reference videos add to a video, where Luw.ai's table gives it", async () => {
    const table = {
      defaults: { duration: 8, resolution: "1080p" },
      engines: [{ name: "symphony", luwmodel: "symphony-3", seconds: [4, 15], credits: { "1080p": { "8": 20 } }, film_credits: { "1080p": { "1": 3, "15": 33 } } }],
    };
    const { call } = await connect(fakeLuw().on("GET", "/video_models", () => table).fetch);
    expect(textOf(await call("luw_list_options", { kind: "video_models" }))).toContain(
      ["symphony, 4 to 15 seconds:", "  1080p: 8 s = 20", "  reference videos, added (seconds of them in all = credits):", "    1080p: 1 s = 3, 15 s = 33"].join("\n"),
    );
  });

  it("lists Video AI's models with the credits Luw.ai's table gives, read without auth", async () => {
    // The shape of Luw.ai's GET /v2/video_models, cut short. The table is read, never kept here, so orpheus's numbers are made up.
    const table = {
      defaults: { duration: 8, resolution: "1080p" },
      engines: [
        { name: "aria", luwmodel: null, seconds: [4, 12], credits: { "480p": { "4": 1, "8": 2 }, "1080p": { "4": 5, "8": 10 } } },
        { name: "symphony", luwmodel: "symphony-3", seconds: [4, 15], credits: { "1080p": { "8": 20, "15": 38 } } },
        { name: "orpheus", luwmodel: "orpheus-1", seconds: [4, 30], credits: { "720p": { "4": 901, "30": 902 }, "4k": { "30": 903 } } },
      ],
    };
    const luw = fakeLuw().on("GET", "/video_models", () => table);
    const { call } = await connect(luw.fetch);

    const all = await call("luw_list_options", { kind: "video_models" });
    expect(textOf(all)).toBe(
      [
        "Credits for one video (seconds = credits), by engine and resolution. Left out, duration is 8 seconds and resolution 1080p.",
        "aria, 4 to 12 seconds:",
        "  480p: 4 s = 1, 8 s = 2",
        "  1080p: 4 s = 5, 8 s = 10",
        "symphony, 4 to 15 seconds:",
        "  1080p: 8 s = 20, 15 s = 38",
        "orpheus, 4 to 30 seconds:",
        "  720p: 4 s = 901, 30 s = 902",
        "  4k: 30 s = 903",
      ].join("\n"),
    );
    // The names are what `engine` takes; the API's own word for a model (luwmodel) stays out.
    expect(all.structuredContent).toEqual({
      defaults: table.defaults,
      items: table.engines.map(({ name, seconds, credits }) => ({ name, seconds, credits })),
    });
    expect(luw.calls[0]!.url.pathname).toBe("/v2/video_models");
    expect(luw.calls[0]!.headers.has("authorization")).toBe(false);

    const one = await call("luw_list_options", { kind: "video_models", search: "Orpheus" });
    expect(textOf(one)).toContain("orpheus, 4 to 30 seconds:");
    expect(textOf(one)).not.toMatch(/aria|symphony/);
    expect((one.structuredContent as any).items.map((e: any) => e.name)).toEqual(["orpheus"]);
    expect(textOf(await call("luw_list_options", { kind: "video_models", search: "nope" }))).toBe("No matches.");
  });

  // The shape of Luw.ai's GET /v2/video_enhance_models (the backend's contract of 2026-12-20). The table is read, never kept here.
  const enhanceTable = {
    defaults: { resolution: "4k" },
    seconds: [1, 60],
    video: { seconds: 10, width: 1280, height: 720, fps: 30.0, example: true },
    engines: [
      { name: "aria", luwmodel: null, fps: [60], sharpness: null, credits: { "1080p": 3, "4k": 7 }, credits_60fps: { "1080p": 6, "4k": 13 }, refused: {} },
      { name: "symphony", luwmodel: "symphony-1", fps: [], sharpness: null, credits: { "1080p": 9, "4k": 33 }, refused: {} },
      { name: "orpheus", luwmodel: "orpheus-1", fps: [60], sharpness: [1, 5], credits: { "1080p": 16, "4k": 34 }, credits_60fps: { "1080p": 32, "4k": 68 }, refused: {} },
    ],
  };

  it("lists Video Enhance AI's models with an example video's credits from Luw.ai's table, read without auth", async () => {
    const luw = fakeLuw().on("GET", "/video_enhance_models", () => enhanceTable);
    const { call } = await connect(luw.fetch);

    const all = await call("luw_list_options", { kind: "video_enhance_models" });
    expect(textOf(all)).toBe(
      [
        "Credits to enhance an example video (10 seconds, 1280×720 at 30 fps), by engine and resolution. They go by the video's length, frame rate and the size asked: " +
          "give video_url for a video's own. Videos of 1 to 60 seconds. Left out, resolution is 4k.",
        "aria: 1080p = 3, 4k = 7; at 60 fps 1080p = 6, 4k = 13",
        "symphony: 1080p = 9, 4k = 33",
        "orpheus: 1080p = 16, 4k = 34; at 60 fps 1080p = 32, 4k = 68; sharpness 1 to 5",
      ].join("\n"),
    );
    // The names are what `engine` takes; the API's own word for a model (luwmodel) stays out.
    expect(all.structuredContent).toEqual({
      defaults: enhanceTable.defaults,
      seconds: enhanceTable.seconds,
      video: enhanceTable.video,
      items: enhanceTable.engines.map(({ luwmodel, ...engine }) => engine),
    });
    expect(luw.calls[0]!.url.pathname).toBe("/v2/video_enhance_models");
    expect(luw.calls[0]!.url.search).toBe("");
    expect(luw.calls[0]!.headers.has("authorization")).toBe(false);

    const one = await call("luw_list_options", { kind: "video_enhance_models", search: "aria" });
    expect(textOf(one)).toContain("aria: 1080p = 3, 4k = 7");
    expect(textOf(one)).not.toMatch(/symphony|orpheus/);
  });

  it("gives one video's own Video Enhance credits with video_url, asked as the user, and Luw.ai's reason for a size it can't make", async () => {
    const video_url = "https://example.com/phone.mp4";
    const luw = fakeLuw().on("GET", "/video_enhance_models", () => ({
      ...enhanceTable,
      video: { seconds: 12, width: 3840, height: 2160, fps: 24 },
      engines: [{ ...enhanceTable.engines[2], credits: { "1080p": 19 }, credits_60fps: { "1080p": 38 }, refused: { "4k": "the video is 4k already" } }],
    }));
    const { call } = await connect(luw.fetch);
    const result = await call("luw_list_options", { kind: "video_enhance_models", video_url });
    expect(textOf(result)).toBe(
      [
        "Credits to enhance this video (12 seconds, 3840×2160 at 24 fps), by engine and resolution. Videos of 1 to 60 seconds. Left out, resolution is 4k.",
        "orpheus: 1080p = 19; at 60 fps 1080p = 38; sharpness 1 to 5; no 4k: the video is 4k already",
      ].join("\n"),
    );
    expect(luw.calls[0]!.url.searchParams.get("video_url")).toBe(video_url);
    expect(luw.calls[0]!.headers.get("authorization")).toBe("Bearer test-key");
  });

  it("says in Luw.ai's words why a video can't be priced, and asks for a link and a key before asking at all", async () => {
    const refused = fakeLuw().on("GET", "/video_enhance_models", () => ({ status: false, errors: { video_url: ["the video is longer than 60 seconds"] } }));
    const result = await (await connect(refused.fetch)).call("luw_list_options", { kind: "video_enhance_models", video_url: "https://e.com/long.mp4" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("video_url: the video is longer than 60 seconds");

    const luw = fakeLuw();
    const { call } = await connect(luw.fetch, { apiKey: "" });
    expect((await call("luw_list_options", { kind: "video_enhance_models", video_url: "/Users/me/clip.mp4" })).isError).toBe(true);
    const noKey = await call("luw_list_options", { kind: "video_enhance_models", video_url: "https://e.com/v.mp4" });
    expect(noKey.isError).toBe(true);
    expect(textOf(noKey)).toMatch(/LUW_API_KEY/);
    expect(luw.calls).toHaveLength(0);
  });

  it("lists personas with server-side paging when a profession is given", async () => {
    const luw = fakeLuw().on("GET", "/personas/ft-Interior", (req) => {
      expect(Object.fromEntries(req.url.searchParams)).toEqual({ page: "2", limit: "3", slim: "1" });
      return { status: true, personas: [1, 2, 3].map((id) => ({ id, name: `P${id}`, profession: "Interior", trainings: [{ id: 9 }], access_token: null })) };
    });
    const result = await (await connect(luw.fetch)).call("luw_personas", { action: "list", profession: "Interior", page: 2, limit: 2 });
    expect(result.structuredContent).toEqual({
      page: 2,
      has_more: true,
      personas: [
        { id: 1, name: "P1", profession: "Interior", trainings: 1 },
        { id: 2, name: "P2", profession: "Interior", trainings: 1 },
      ],
    });
  });

  it("trims the unpaginated persona list to a small, newest-first page", async () => {
    const personas = Array.from({ length: 1500 }, (_, i) => ({
      id: i,
      name: i === 7 ? "Villa Bodrum" : `Untitled ${i}`,
      updated_at: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}Z`,
      trainings: Array.from({ length: 5 }, (_, t) => ({ id: t, extras: "x".repeat(2000) })),
    }));
    const luw = fakeLuw().on("GET", "/personas", () => ({ status: true, personas }));
    const { call } = await connect(luw.fetch);
    const page = await call("luw_personas", { action: "list" });
    expect(textOf(page).length).toBeLessThan(5000);
    expect(page.structuredContent).toMatchObject({ total: 1500, page: 1, has_more: true });
    expect((page.structuredContent as any).personas).toHaveLength(20);
    const found = await call("luw_personas", { action: "list", search: "bodrum" });
    expect((found.structuredContent as any).personas.map((p: any) => p.id)).toEqual([7]);
  });

  it("caps oversized JSON results", async () => {
    const luw = fakeLuw().on("GET", "/boards/1", () => ({ status: true, board: { media: Array.from({ length: 5000 }, (_, i) => ({ id: i, url: `https://cdn.test/${i}.png` })) } }));
    const result = await (await connect(luw.fetch)).call("luw_projects", { action: "get", project_id: 1 });
    expect(textOf(result).length).toBeLessThan(41_000);
    expect(textOf(result)).toMatch(/truncated/);
  });

  it("luw_projects hits the board endpoints", async () => {
    const luw = fakeLuw()
      .on("POST", "/boards", () => ({ status: true, board: { id: 5, name: "Villa" } }))
      .on("PUT", "/boards/5/media/9/move", () => ({ status: true }));
    const { call } = await connect(luw.fetch);
    const created = await call("luw_projects", { action: "create", name: "Villa" });
    expect(created.structuredContent).toMatchObject({ board: { id: 5 } });
    await call("luw_projects", { action: "move_media", project_id: 5, media_id: 9 });
    expect(luw.calls.at(-1)!.json).toEqual({ folder_id: null });
    const missing = await call("luw_projects", { action: "get" });
    expect(textOf(missing)).toMatch(/"project_id" is required/);
  });

  it("luw_run_model resolves image params and runs any model", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/r.png" }));
    const result = await (await connect(luw.fetch)).call("luw_run_model", {
      model: "interior",
      params: { image: "https://e.com/a.jpg", style_transfer: "persona", pid: 3, precise: 90 },
    });
    expect(result.structuredContent).toMatchObject({ status: "completed" });
    expect(luw.generates()[0]!.json).toEqual({ model: "interior", image: "https://e.com/a.jpg", style_transfer: "persona", pid: 3, precise: 90 });
  });

  it("keeps the generic executor and multi-action tools off the hosted server", async () => {
    // App directories list the hosted server and reject generic executors and tools that pick an operation from an argument.
    const { client } = await connect(fakeLuw().fetch, { mode: "remote" });
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const name of ["luw_run_model", "luw_personas", "luw_projects"]) expect(names).not.toContain(name);
    expect(names).toHaveLength(30);
  });
});

describe("luw_create_upload", () => {
  const SLOT = /^x12tmp-[a-z0-9]+-put-(.+)$/;
  // Luw.ai storage keeps the file name it was given (as in the app: i.luvicdn.com/luwai/<user>/x12tmp-….png).
  function uploadSlots(luw: ReturnType<typeof fakeLuw>) {
    return luw.on("POST", "/upload", (req) => {
      const name = String(req.form!.get("filename"));
      return { status: true, signed_url: `https://storage.test/put/${name}?sig=1`, final_url: `https://cdn.test/luwai/7/${name}` };
    });
  }

  it("is on the hosted server only, where files can't be read from the user's computer", async () => {
    const list = async (mode: "local" | "remote") => (await (await connect(fakeLuw().fetch, { mode })).client.listTools()).tools;
    const tool = (await list("remote")).find((t) => t.name === "luw_create_upload")!;
    expect(tool.description).toMatch(/PUT/);
    expect(tool.description).toMatch(/Never put image bytes or base64/);
    expect((await list("local")).map((t) => t.name)).not.toContain("luw_create_upload");
  });

  it("returns the signed PUT URL, the headers it needs and the final URL, uploading nothing itself", async () => {
    const luw = uploadSlots(fakeLuw());
    const { call } = await connect(luw.fetch, { mode: "remote", apiKey: "oauth-key" });
    const result = await call("luw_create_upload", {});
    expect(result.isError).toBeFalsy();
    const data = result.structuredContent as { method: string; put_url: string; image_url: string; headers: Record<string, string> };
    expect(data.method).toBe("PUT");
    expect(data.put_url).toMatch(/^https:\/\/storage\.test\/put\/x12tmp-/);
    expect(data.image_url).toMatch(/^https:\/\/cdn\.test\/luwai\/7\/x12tmp-/);
    expect(data.headers["Content-Type"]).toBe("image/jpeg");
    expect(data.headers["Cache-Control"]).toBe("max-age=315360000");
    expect(textOf(result)).toContain(data.put_url);
    expect(textOf(result)).toContain(data.image_url);

    // The signed-in user's own key asks for the link, and the server sends no bytes and checks nothing yet.
    expect(luw.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["POST /v2/upload"]);
    expect(luw.calls[0]!.headers.get("authorization")).toBe("Bearer oauth-key");
    expect(String(luw.calls[0]!.form!.get("filename"))).toMatch(SLOT);
  });

  it("sets the Content-Type from the file name and refuses anything that isn't a picture", async () => {
    const luw = uploadSlots(fakeLuw());
    const { call } = await connect(luw.fetch, { mode: "remote" });
    const png = await call("luw_create_upload", { filename: "North facade 1.PNG" });
    expect((png.structuredContent as any).headers["Content-Type"]).toBe("image/png");
    expect(SLOT.exec(String(luw.calls[0]!.form!.get("filename")))![1]).toMatch(/^North-facade-1\.PNG$/);

    for (const filename of ["notes.txt", "model.glb", "view", "../view.png", "a/b.jpg", "x".repeat(80) + ".png"]) {
      const result = await call("luw_create_upload", { filename }).catch((error: Error) => error);
      expect(result instanceof Error || (result as { isError?: boolean }).isError, filename).toBe(true);
    }
    expect(luw.calls).toHaveLength(1);
  });

  it("has Luw.ai check the uploaded picture before a tool uses it, then generates from it", async () => {
    const luw = uploadSlots(fakeLuw())
      .on("GET", "/finalize_upload", () => ({ status: true }))
      .on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/render.png" }));
    const { call } = await connect(luw.fetch, { mode: "remote" });
    const slot = (await call("luw_create_upload", { filename: "view.jpg" })).structuredContent as { image_url: string };
    const result = await call("luw_render", { image: slot.image_url, prompt: "golden hour" });
    expect(result.isError).toBeFalsy();
    const order = luw.calls.map((c) => `${c.method} ${c.url.pathname}`).filter((c) => !c.endsWith("/upload"));
    expect(order.slice(0, 2)).toEqual(["GET /v2/finalize_upload", "POST /v2/generate"]);
    expect(luw.calls.find((c) => c.url.pathname.endsWith("/finalize_upload"))!.url.searchParams.get("url")).toBe(slot.image_url);
    expect(luw.generates()[0]!.json.image).toBe(slot.image_url);
  });

  it("spends nothing when the picture was never sent or Luw.ai refuses it", async () => {
    const luw = uploadSlots(fakeLuw()).on("GET", "/finalize_upload", () => ({ status: false, error: "file not found" }));
    const { call } = await connect(luw.fetch, { mode: "remote" });
    const slot = (await call("luw_create_upload", {})).structuredContent as { image_url: string };
    const result = await call("luw_render", { image: slot.image_url });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/send the file to its put_url first, or Luw\.ai refused it\. No credits were used\. \(.*file not found/);
    expect(luw.generates()).toHaveLength(0);
  });

  it("doesn't check links it didn't hand out, and keeps a rejected key's reconnect error", async () => {
    const luw = fakeLuw().on("POST", "/generate", () => ({ status: true, output: "https://cdn.test/out.png" }));
    const { call } = await connect(luw.fetch, { mode: "remote" });
    await call("luw_render", { image: "https://i.luvicdn.com/luwai/1/x12tmp-5484-1787332371.png" });
    await call("luw_render", { image: "https://e.com/put-view.png" });
    expect(luw.calls.some((c) => c.url.pathname.endsWith("/finalize_upload"))).toBe(false);

    const rejected = fakeLuw().on("GET", "/finalize_upload", () => new Response(JSON.stringify({ status: false, errors: { auth: ["bad"] } }), { status: 401 }));
    const { call: hosted } = await connect(rejected.fetch, { mode: "remote" });
    const result = await hosted("luw_render", { image: "https://cdn.test/luwai/7/x12tmp-ab12cd-put-view.jpg" });
    expect(textOf(result)).toMatch(/Luw\.ai rejected this connection's key/);
    expect(textOf(result)).not.toMatch(/put_url/);
  });

  it("hands out no link it couldn't follow up on", async () => {
    const luw = fakeLuw().on("POST", "/upload", () => ({ status: true, signed_url: "https://storage.test/put/1", final_url: "https://cdn.test/renamed/1.jpg" }));
    const result = await (await connect(luw.fetch, { mode: "remote" })).call("luw_create_upload", {});
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/can't check/);
  });

  it("points an assistant that passes a local path to the upload link", async () => {
    const result = await (await connect(fakeLuw().fetch, { mode: "remote" })).call("luw_render", { image: "C:\\Temp\\view.png" });
    expect(textOf(result)).toMatch(/luw_create_upload/);
  });
});
