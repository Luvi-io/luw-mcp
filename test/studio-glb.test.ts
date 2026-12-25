import { describe, expect, it } from "vitest";
import { connect, fakeLuw, textOf } from "./helpers.js";

// luw_studio_export_glb: a project as a GLB through Luw Studio's API (GET /api/v1/scenes/{id}/glb), with the caller's
// own key: 202 while the file is made, then a redirect to it.

const STUDIO = { LUW_TOOLSETS: "studio", LUW_STUDIO_CATALOG_URL: "" };
const GLB = "https://studio.luw.ai/api/v1/scenes/7/glb";
const FILE = "https://i.luvicdn.com/luwai/7/studio-glb-7-abc.glb";
const making = (seconds: number) => () => Response.json({ object: "scene.glb", status: "baking", sha256: "abc" }, { status: 202, headers: { "Retry-After": String(seconds) } });

describe("luw_studio_export_glb", () => {
  it("waits while the file is made and returns its link, without fetching the file", async () => {
    const luw = fakeLuw()
      .on("GET", GLB, making(0), 2)
      .on("GET", GLB, () => new Response(null, { status: 307, headers: { Location: FILE } }));
    const { call } = await connect(luw.fetch, {}, STUDIO);
    const result = await call("luw_studio_export_glb", { project_id: "luw-7" });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).toEqual({ project_id: 7, url: FILE });
    expect(luw.calls.map((c) => c.url.href)).toEqual([GLB, GLB, GLB]);
    expect(luw.calls[0]!.headers.get("authorization")).toBe("Bearer test-key");
  });

  it("answers that it is still being made when the wait is over, and says Luw Studio's own refusal", async () => {
    const slow = await connect(fakeLuw().on("GET", GLB, making(6)).fetch, {}, STUDIO);
    expect(JSON.parse(textOf(await slow.call("luw_studio_export_glb", { project_id: 7 })))).toMatchObject({ project_id: 7, status: "making" });

    const refused = () => Response.json({ error: { code: "scene_empty", message: "This project has no scene yet: there is nothing to export." } }, { status: 409 });
    const empty = await (await connect(fakeLuw().on("GET", GLB, refused).fetch, {}, STUDIO)).call("luw_studio_export_glb", { project_id: 7 });
    expect(empty.isError).toBe(true);
    expect(textOf(empty)).toContain("nothing to export");
  });
});
