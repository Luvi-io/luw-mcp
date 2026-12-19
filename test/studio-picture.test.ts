import { describe, expect, it } from "vitest";
import { connect, fakeLuw, textOf, type Recorded } from "./helpers.js";

// luw_studio_picture: a picture of a project through Luw Studio's API (POST /api/v1/scenes/{id}/image), with the
// caller's own key; the picture comes back as its link and, when small enough, as the image itself.

const STUDIO = { LUW_TOOLSETS: "studio", LUW_STUDIO_CATALOG_URL: "" };
const IMAGE = "https://studio.luw.ai/api/v1/scenes/7/image";
const PICTURE = "https://i.luvicdn.com/luwai/7/studio-picture-1.jpg";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe("luw_studio_picture", () => {
  it("asks Luw Studio with the caller's key and returns the link, its cost and the picture", async () => {
    const luw = fakeLuw()
      .on("POST", IMAGE, () => ({ object: "scene.image", url: PICTURE, quality: "ultra", width: 3840, height: 2400, cached: false, credits_used: 1, pictures_left: 4 }))
      .on("GET", PICTURE, () => new Response(JPEG, { headers: { "Content-Type": "image/jpeg" } }));
    const { call, client } = await connect(luw.fetch, {}, STUDIO);
    const tool = (await client.listTools()).tools.find((t) => t.name === "luw_studio_picture")!;
    expect(tool.description).toContain("1 credit makes 5 new pictures");
    const result = await call("luw_studio_picture", { project_id: "luw-7", quality: "ultra", from: "back", lighting: "dusk" });
    expect(result.isError).toBeFalsy();
    const asked = luw.calls.find((c: Recorded) => c.method === "POST")!;
    expect(asked.headers.get("authorization")).toBe("Bearer test-key");
    expect(asked.json).toEqual({ quality: "ultra", from: "back", lighting: "dusk" });
    expect(JSON.parse(textOf(result))).toMatchObject({ project_id: 7, url: PICTURE, size: "3840 × 2400", credits_used: 1 });
    expect(result.content.find((c) => c.type === "image")).toEqual({ type: "image", mimeType: "image/jpeg", data: Buffer.from(JPEG).toString("base64") });
  });

  it("says Luw Studio's own refusal: no credits, an empty project", async () => {
    const luw = fakeLuw()
      .on("POST", IMAGE, () => Response.json({ error: { code: "insufficient_quota", message: "Not enough credits for a picture." } }, { status: 402 }), 1)
      .on("POST", IMAGE, () => Response.json({ error: { code: "scene_empty", message: "This project is empty: there is nothing to take a picture of yet." } }, { status: 409 }));
    const { call } = await connect(luw.fetch, {}, STUDIO);
    const poor = await call("luw_studio_picture", { project_id: 7 });
    expect(poor.isError).toBe(true);
    expect(textOf(poor)).toContain("Not enough credits");
    const empty = await call("luw_studio_picture", { project_id: 7 });
    expect(textOf(empty)).toContain("nothing to take a picture of");
  });

  it("refuses an unknown size before asking", async () => {
    const luw = fakeLuw();
    const { call } = await connect(luw.fetch, {}, STUDIO);
    const result = await call("luw_studio_picture", { project_id: 7, quality: "8k" });
    expect(result.isError).toBe(true);
    expect(luw.calls).toHaveLength(0);
  });
});
