<p align="center">
  <a href="https://luw.ai">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/logo-white.svg">
      <img alt="Luw.ai" src="assets/logo-black.svg" height="56">
    </picture>
  </a>
</p>

<h3 align="center">Official Luw.ai MCP server</h3>

<p align="center">
  AI interior, exterior and landscape design, photoreal rendering, image editing, video and 3D,<br>
  inside ChatGPT, Claude, Cursor, VS Code, Windsurf, Codex and any other MCP client.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@luw-ai/mcp"><img alt="npm" src="https://img.shields.io/npm/v/@luw-ai/mcp?style=flat-square&color=6b46c1"></a>
  <a href="https://github.com/Luvi-io/luw-mcp/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Luvi-io/luw-mcp/ci.yml?style=flat-square&label=CI"></a>
</p>

<p align="center">
  <a href="https://chatgpt.com/plugins/plugin_asdk_app_6ac8d1bd0f908191a97db90c129430f6"><img alt="Add to ChatGPT" src="https://img.shields.io/badge/ChatGPT-Add_Luw.ai-10A37F?style=for-the-badge" height="32"></a>
  &nbsp;
  <a href="https://cursor.com/en-US/install-mcp?name=luw&config=eyJ1cmwiOiJodHRwczovL21jcC5sdXcuYWkvbWNwIn0%3D"><img alt="Add to Cursor" src="https://cursor.com/deeplink/mcp-install-dark.svg" height="32"></a>
  &nbsp;
  <a href="https://vscode.dev/redirect/mcp/install?name=luw&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fmcp.luw.ai%2Fmcp%22%7D"><img alt="Install in VS Code" src="https://img.shields.io/badge/VS_Code-Install_Luw.ai-0098FF?style=for-the-badge" height="32"></a>
  &nbsp;
  <a href="https://github.com/Luvi-io/luw-mcp/releases/latest/download/luw.mcpb"><img alt="Add to Claude Desktop" src="https://img.shields.io/badge/Claude_Desktop-Install_Luw.ai-D97757?style=for-the-badge&logo=claude&logoColor=white" height="32"></a>
  &nbsp;
  <a href="https://kiro.dev/launch/mcp/add?name=luw&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40luw-ai%2Fmcp%22%5D%2C%22env%22%3A%7B%22LUW_API_KEY%22%3A%22YOUR_LUW_API_KEY%22%7D%7D"><img alt="Add to Kiro" src="https://kiro.dev/images/add-to-kiro.svg" height="32"></a>
</p>

---

```text
You:     Redesign ~/Desktop/living-room.jpg in Japandi style, give me 2 options.
Claude:  ⟶ luw_interior_design  ✓ 2 designs in 21s   [shows both images]
You:     Love the first one. Make the sofa green velvet, then turn it into a fly-through video.
Claude:  ⟶ luw_edit_image ⟶ luw_generate_video   ✓
```

## Quick start

**Add `https://mcp.luw.ai/mcp` to your client and sign in to Luw.ai.** Nothing to install, no key to copy: signing in creates one for you. New accounts get free credits. To disconnect, delete that key on the [API page](https://app.luw.ai/dashboard/api).

<details open>
<summary><b>Claude (claude.ai, Claude Desktop, mobile)</b></summary>

*Settings → Connectors → Add custom connector*, paste `https://mcp.luw.ai/mcp`, then **Connect** and sign in to Luw.ai.
</details>

<details open>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add --transport http luw https://mcp.luw.ai/mcp --scope user
```

Then type `/mcp`, pick **luw** and sign in.
</details>

<details open>
<summary><b>ChatGPT</b></summary>

Open [Luw.ai in ChatGPT](https://chatgpt.com/plugins/plugin_asdk_app_6ac8d1bd0f908191a97db90c129430f6), add it and sign in to Luw.ai.

The [Luw Studio tools](#luw-studio-edit-your-3d-projects) aren't in ChatGPT's directory yet; add them yourself: *Settings → Apps & Connectors → Advanced settings*, turn on **Developer mode**, then **Create**: URL `https://mcp.luw.ai/studio`, authentication **OAuth**, and sign in.
</details>

<details>
<summary><b>Cursor</b></summary>

Click **Add to Cursor** above, or add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "luw": { "url": "https://mcp.luw.ai/mcp" }
  }
}
```

Cursor shows **Needs login** next to luw; click it to sign in.
</details>

<details>
<summary><b>VS Code (Copilot)</b></summary>

Click **Install in VS Code** above, or add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "luw": { "type": "http", "url": "https://mcp.luw.ai/mcp" }
  }
}
```

VS Code asks you to sign in the first time a tool runs.
</details>

<details>
<summary><b>Any other client with remote MCP support</b></summary>

| | |
|---|---|
| URL | `https://mcp.luw.ai/mcp` |
| Transport | Streamable HTTP |
| Auth | Sign in (MCP OAuth), or header `Authorization: Bearer YOUR_LUW_API_KEY` |

For a client that can't sign in, create a key at [app.luw.ai/dashboard/api](https://app.luw.ai/dashboard/api) and send it as a header:

```json
{
  "mcpServers": {
    "luw": {
      "url": "https://mcp.luw.ai/mcp",
      "headers": { "Authorization": "Bearer YOUR_LUW_API_KEY" }
    }
  }
}
```

If it can neither sign in nor send headers, use `https://mcp.luw.ai/mcp?api_key=YOUR_LUW_API_KEY`. Anyone who has that URL can spend your credits, so keep it private.
</details>

The hosted server is stateless and stores nothing; your key goes straight to the Luw.ai API on each request. It can't read files from your computer, so give it image URLs, or use the local setup below.

### Local: work with files on your computer

The local server runs on your machine with `npx`, so it can read paths like `~/Desktop/room.jpg`. It needs [Node.js](https://nodejs.org) 20+ and an API key from [app.luw.ai/dashboard/api](https://app.luw.ai/dashboard/api).

<details>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add luw --scope user --env LUW_API_KEY=YOUR_LUW_API_KEY -- npx -y @luw-ai/mcp
```

Or install it as a plugin. Claude Code asks for your key and keeps it in secure storage:

```bash
claude plugin marketplace add Luvi-io/luw-mcp
claude plugin install luw@luw-ai
```
</details>

<details>
<summary><b>Claude Desktop</b></summary>

**One click:** download [**luw.mcpb**](https://github.com/Luvi-io/luw-mcp/releases/latest/download/luw.mcpb), double-click it, paste your API key. No Node.js needed.

Or add this to `claude_desktop_config.json` (*Settings → Developer → Edit Config*):

```json
{
  "mcpServers": {
    "luw": {
      "command": "npx",
      "args": ["-y", "@luw-ai/mcp"],
      "env": { "LUW_API_KEY": "YOUR_LUW_API_KEY" }
    }
  }
}
```
</details>

<details>
<summary><b>Cursor</b></summary>

Add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "luw": {
      "command": "npx",
      "args": ["-y", "@luw-ai/mcp"],
      "env": { "LUW_API_KEY": "YOUR_LUW_API_KEY" }
    }
  }
}
```
</details>

<details>
<summary><b>VS Code (Copilot)</b></summary>

Add to `.vscode/mcp.json`. VS Code asks for your key and keeps it in its secret storage:

```json
{
  "inputs": [{ "type": "promptString", "id": "luw_api_key", "description": "Luw.ai API key", "password": true }],
  "servers": {
    "luw": {
      "command": "npx",
      "args": ["-y", "@luw-ai/mcp"],
      "env": { "LUW_API_KEY": "${input:luw_api_key}" }
    }
  }
}
```
</details>

<details>
<summary><b>Windsurf (Devin Desktop)</b></summary>

Add to `~/.config/devin/mcp_config.json` (Windows: `%APPDATA%\devin\mcp_config.json`). Older Windsurf versions use `~/.codeium/windsurf/mcp_config.json`.

```json
{
  "mcpServers": {
    "luw": {
      "command": "npx",
      "args": ["-y", "@luw-ai/mcp"],
      "env": { "LUW_API_KEY": "YOUR_LUW_API_KEY" }
    }
  }
}
```
</details>

<details>
<summary><b>OpenAI Codex CLI</b></summary>

```bash
codex mcp add luw --env LUW_API_KEY=YOUR_LUW_API_KEY -- npx -y @luw-ai/mcp
```

Or in `~/.codex/config.toml`:

```toml
[mcp_servers.luw]
command = "npx"
args = ["-y", "@luw-ai/mcp"]
env = { LUW_API_KEY = "YOUR_LUW_API_KEY" }
```
</details>

<details>
<summary><b>Gemini CLI</b></summary>

```bash
gemini extensions install https://github.com/Luvi-io/luw-mcp
```

Gemini CLI asks for your key and keeps it in the system keychain. Or add to `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "luw": {
      "command": "npx",
      "args": ["-y", "@luw-ai/mcp"],
      "env": { "LUW_API_KEY": "YOUR_LUW_API_KEY" }
    }
  }
}
```
</details>

<details>
<summary><b>Kiro</b></summary>

Click **Add to Kiro** above, confirm, then replace `YOUR_LUW_API_KEY` in Kiro's MCP config.
</details>

Windows: if `npx` isn't found, use `"command": "cmd", "args": ["/c", "npx", "-y", "@luw-ai/mcp"]`.

### Rhino 9: the AI panel

Rhino 9's built-in AI panel (command `AI`) runs your own Claude Code or Codex. In its settings, **AI Settings → MCP Servers**, add the server by the name `luw` (the name of the sign-in you made in Claude Code):

```json
{
  "mcpServers": {
    "luw": { "type": "http", "url": "https://mcp.luw.ai/mcp" }
  }
}
```

Then ask: *"Render this viewport with Luw, golden hour. Capture the view, upload it with luw_create_upload and pass it to luw_render."* Rhino's panel approves every tool of a server you add, so a tool that uses credits runs without asking: say how many variations you want.

## What you can ask

- *"Redesign this bedroom (`~/Downloads/bedroom.jpg`) as Mid-Century Modern, 3 variations."*
- *"This listing photo is an empty room. Stage it as a cozy Scandinavian living room."*
- *"Render my sketch `plan-sketch.png` as a photoreal modern villa at golden hour."*
- *"Change the floor in this kitchen to herringbone oak."* (segments the floor, then swaps the material)
- *"Remove all the furniture from this room."*
- *"Put this chair photo on a terrazzo floor in a sunlit gallery for an ad."*
- *"Turn this render into a drone fly-through video."*
- *"Make a 3D model of this armchair from these 3 photos."*
- *"Seamless blue zellige tile texture, 1024px."*
- *"Ask ArchiGPT how to improve the feng shui of this floor plan."*

Built-in prompts show up as slash commands or prompt templates in your client: `model`, `redesign_room`, `stage_empty_room`, `sketch_to_render`, `product_shot`.

Tools with an `engine` setting run on Symphony, Luw.ai's higher-quality model, as the Luw.ai apps do; `luw_image_to_3d` and `luw_edit_video` run on Aria and ask before using another, `luw_generate_video`, `luw_edit_video` and `luw_enhance_video` also have Orpheus, for the most credits, and ask before using it, `luw_vectorize_image` runs on Aria unless you ask for Symphony (2 credits instead of 1), and `luw_upscale_image` on Aria unless you ask for Symphony or for 2K, 4K or 8K. Say "use Aria" (or run the `model` prompt, `/mcp__luw__model` in Claude Code) and the assistant keeps that model for the rest of the chat.

## Tools

| Tool | What it does | Credits |
|---|---|---|
| `luw_interior_design` | Redesign a room in any style; `empty_room` for virtual staging; 1K to 8K | 1 (2 at 4K, 6 at 8K) |
| `luw_exterior_design` | Redesign a facade or building exterior; 1K to 8K | 1 (2 at 4K, 6 at 8K) |
| `luw_mood_board` | A mood board made into a finished room, its pieces put into your own room, or a new board from pictures of furniture and materials; 1K to 8K | 1 (2 at 4K, 6 at 8K) |
| `luw_sketch_to_render` | Sketch or drawing to photoreal render; 1K to 4K | 1 (2 at 4K) |
| `luw_render` | 3D, CAD or clay view to photoreal render, with a time of day and a light; 1K to 8K | 1 (2 at 4K, 6 at 8K) |
| `luw_edit_image` | Edit any image with a sentence (Magic Prompt), with the user's drawn-on copy (`marked_image`) and a shape (`aspect_ratio`); 1K to 8K | 1 (2 at 4K, 6 at 8K) |
| `luw_magic_wand` | Masked edit: replace, remove, or apply a material | 1 |
| `luw_landscape_design` | Gardens and outdoor areas in 22 garden styles, matched to climate and sun | 1 |
| `luw_upscale_image` | Enhance and enlarge 2/3/4×, or to 2K/4K/8K with Symphony | 1 (2 at 4K, 6 at 8K) |
| `luw_expand_image` | Outpaint a cropped photo to a wider view, up to about 60% on each side | 1 |
| `luw_remove_furniture` | Empty a furnished room; 1K to 8K | 1 (2 at 4K, 6 at 8K) |
| `luw_vectorize_image` | Photo or drawing to SVG | 1 (2 with Symphony) |
| `luw_background` | Remove a background, or replace it with a generated scene, in words or after a style photo (1K to 8K) | 1 (2 at 4K, 6 at 8K) |
| `luw_segment` | Object masks (all objects, or by prompt) as image URLs | 1 |
| `luw_generate_image` | Text to image (Fluw), or `format: "svg"` for vectors; 1K to 4K | 2 (3 at 4K) |
| `luw_generate_pattern` | Seamless, tileable textures and patterns | 1 |
| `luw_generate_video` | Image to cinematic video with 12 camera motions, optionally ending on an `end_image`, with up to 9 reference pictures or videos (`references`: up to 3 MP4s, 15 s in all); Aria 4 to 12 s and Symphony 4 to 15 s at 480p to 1080p, Orpheus 4 to 30 s at 720p to 4K | 20 (10 with Aria) for 8 s at 1080p; other lengths, sizes, Orpheus and reference videos as `luw_list_options` `video_models` lists |
| `luw_edit_video` | Any change to a video (4 to 30 s) with the same camera and motion: a 3D walkthrough or previs made into real footage, other materials, light or style, things added or removed, with up to 9 reference pictures; 480p to 1080p with Aria, 720p to 4K with Symphony and Orpheus | by length: 10 s at 720p is 13 with Aria (26 from 2027-01-14), 38 with Symphony, 78 with Orpheus |
| `luw_enhance_video` | Make a video (1 to 60 s) sharper and larger, at 1080p or 4K: Aria adds nothing, Symphony rebuilds fine detail, Orpheus the most; 60 fps for smoother motion (Aria, Orpheus); a sharpness of 1 to 5 (Orpheus) | by the video's length, frame rate and the size asked, as `luw_list_options` `video_enhance_models` lists (with `video_url`, that video's own) |
| `luw_image_to_3d` | Photos to a textured 3D model (GLB) | 3 (8 with Symphony) |
| `luw_archigpt` | Ask ArchiGPT, an AI architect, a standalone question (accepts images) | 1 per ~3k words |
| `luw_get_result` | Collect a long-running job (free) | 0 |
| `luw_list_options` | Valid styles, room and building types, camera motions, materials, a video's credits for each model, size and length, and what enhancing a video costs (free) | 0 |
| `luw_upload_file` | Upload a file to Luw.ai storage and get a URL (free) | 0 |
| `luw_create_upload` | A link to send a picture that is only on the user's computer, e.g. a Rhino view (free, hosted server only) | 0 |
| `luw_run_model` | Call any Luw.ai model with raw [API parameters](https://luw-ai.gitbook.io/api) (local server only) | varies |
| `luw_personas` | Personas: reusable style identity, training images and slots (local server only) | 0 |
| `luw_find_designs` | The user's own designs (by tool, or favorites), newest first, with small pictures to choose from (free) | 0 |
| `luw_list_projects` | Projects, how many designs each holds, and whether its page is published (free) | 0 |
| `luw_get_project` | What a project holds, designs and files, with small pictures, and its page as it is now (free) | 0 |
| `luw_add_to_project` | Put designs and files into a project, or a new one, named and in a folder (free) | 0 |
| `luw_set_project_page` | Lay out a project's page, the one shown to clients or published as a website: order, wide pictures, cover, look, notes, titles between pictures, name and contact, own colour and title type. The user presses Publish in Luw.ai (free) | 0 |
| `luw_projects` | Projects (boards), folders and media (local server only; hosted: `luw://projects` resources) | 0 |
| `luw_team` | Enterprise: credits, usage, members, invitations (opt-in) | 0 |

Every generation uses your [Luw.ai credits](https://app.luw.ai/pricing). Variations are billed one generation each.

## Luw Studio: edit your 3D projects

[Luw Studio](https://studio.luw.ai) designs buildings in 3D. With the studio tools, your assistant edits your Studio projects directly: rooms, walls, doors and windows, stairs, roofs, furniture and finishes. Each edit is saved to the project as it is made, and a Studio tab that has the project open shows it within seconds.

- **Hosted:** add `https://mcp.luw.ai/studio` instead of `/mcp` (same sign-in). It has every hosted tool plus the studio tools.
- **Local:** add `studio` to `LUW_TOOLSETS`, e.g. `LUW_TOOLSETS=generate,archigpt,personas,projects,studio`.

*"In my Luw Studio project Beach House, add a 3×4 m bedroom east of the living room with a window, and furnish it."*

| Tool | What it does |
|---|---|
| `luw_studio_list_projects` | Your Studio projects, newest first, with each `project_id` and Studio link |
| `luw_studio_create_project` | A new project: an empty site, or a starter house (`list_templates`) |
| `luw_studio_rename_project` | Rename a project |
| `luw_studio_undo` | Put back the scene from before the last assistant edit (again: redo) |
| `luw_studio_picture` | A picture of a project as Studio draws it, from any side, a room or from above, in four sizes (draft 960 × 600 to ultra 3840 × 2400): a JPEG link to show or send. 1 credit makes 5 new pictures; the same view asked again is free |
| `luw_studio_export_glb` | The project as a 3D file (GLB), as Studio's own Export makes it: a link to the file. Free |
| Scene tools | Luw Studio's editor tools, each taking a `project_id`: read (`get_level_summary`, `get_zones`, `get_walls`, `find_by_type`, `measure`, `verify_scene`, …) and build (`create_story_shell`, `create_room`, `add_wall`, `add_door`, `add_window`, `create_stair`, `create_roof`, `furnish_room`, `place_items`, `paint`, `apply_patch`, …) |
| Plugin pieces | `list_plugins` and `place_plugin_nodes`: the pieces Studio's plugins add (pools, pergolas, decks and other landscape pieces, street lamps, signs and roads, bathroom fixtures, film actors). Placing one turns its plugin on in the project |
| Camera shots | `create_shot` (a ready-made move fitted to the design: an orbit, a drone descent, a flyover, a walk into a room; or a path of its own), `list_shots`, `update_shot`, `delete_shots`: the shots of the project's video, which you play and make into an MP4 in Studio's Shots panel (free). `animate_actor` moves the film's actors over it: a mannequin walks, sits, dances or carries a piece, and any piece can move |

The scene tools run on the same core as Luw Studio, with its catalog (Luw's own pieces included) and its defaults. They don't use credits (`luw_studio_picture` does). A project last saved by the previous Luw Studio is readable; open it once in Studio to edit it here. `luw://studio/guide` is the building guide the assistant reads first.

## Resources

Read-only context you can attach to a conversation. In Claude Code, type `@luw:` to pick one; other clients that support resources offer them as attachments.

| Resource | What it holds |
|---|---|
| `luw://account` | Your credit balance |
| `luw://history/{app}` | Your latest results in one Luw.ai app (Interior, Exterior, Video, …): the 10 newest made through the API and MCP, then your 10 most recently updated projects there with their latest results: file links, prompts and source images |
| `luw://projects/{id}` | One project: its folders and the file link of every item in it |
| `luw://catalog/{kind}` | Design styles, room and building types, video camera motions, materials and persona professions, with previews, and the video and Video Enhance models with their credits |
| `luw://guide` | Every tool and what it costs |

## How it works

- **Local files just work.** Any image argument accepts an `https://` URL, a local path (`~/Desktop/room.jpg`), or a `data:` URI. Local files are uploaded to Luw.ai storage as temporary files (not added to your library) and cached for the session, so repeated edits don't upload the same file again.
- **You see the results.** Finished images are embedded in the tool result, so Claude and other clients show them inline. Set `LUW_OUTPUT_DIR` to also save every result to disk.
- **Long jobs don't time out.** A call waits up to 50 seconds and streams progress to clients that show it. If a job like a video takes longer, the tool returns a `processing_url` and the assistant collects it with `luw_get_result`, without generating (or paying) twice.
- **Never billed twice.** Every generation request carries an `Idempotency-Key`, so if a network error forces a retry, Luw.ai returns the original job instead of charging again.
- **Masks are handled for you.** `luw_segment` returns masks as URLs, so *"change the floor"* becomes segment ⟶ magic wand with no manual masking.
- **Fast startup.** The package is bundled with zero runtime dependencies, so `npx` downloads a single ~2 MB package and starts right away.

## Configuration

| Variable | Default | |
|---|---|---|
| `LUW_API_KEY` | (required) | Your API key ([get one](https://app.luw.ai/dashboard/api)). `LUW_API_TOKEN` also works. |
| `LUW_OUTPUT_DIR` | (off) | Also download results (images, videos, GLB, SVG) into this folder |
| `LUW_TOOLSETS` | all except `team` and `studio` | Comma-separated list from `generate`, `archigpt`, `personas`, `projects`, `team`, `studio`, or `all` |
| `LUW_STUDIO_CATALOG_URL` | `https://studio.luw.ai/api/catalog` | Where the studio tools read Luw Studio's item catalog; empty uses the built-in list |
| `LUW_WAIT_TIMEOUT_SECONDS` | `50` | How long a call waits before returning a `processing_url`. Raise it for clients with long tool timeouts, such as Claude Code. |
| `LUW_INLINE_IMAGES` | `true` | Embed result images in tool output |
| `LUW_API_BASE_URL` | `https://api.luw.ai/v2` | API endpoint override |

## Self-hosting the remote server

The same package serves the hosted Streamable HTTP endpoint:

```bash
npx -y @luw-ai/mcp --http --port 8080 --host 0.0.0.0   # MCP at /mcp, health at /health
```

```bash
docker build -t luw-mcp . && docker run -p 8080:8080 luw-mcp
```

It's stateless. Each request brings its own key in `Authorization: Bearer …`, `X-Luw-Api-Key`, or `?api_key=`. Set `LUW_MCP_OAUTH_SECRET` to also let clients sign in to Luw.ai instead (OAuth); the sign-in hands the client an ordinary API key. It deploys to Vercel as-is (`vercel.json` is included), and a `Procfile` is included for Heroku. See [docs/maintainers.md](docs/maintainers.md) for deployment and release steps.

## Development

```bash
npm ci
npm test               # unit and protocol tests (no network)
npm run build          # bundles dist/cli.js
npm run inspector      # try every tool in the MCP Inspector
LUW_API_KEY=... npm run smoke            # live checks against the real API (free)
LUW_API_KEY=... npm run smoke -- --paid  # plus one real generation (1 credit)
npm run mcpb           # build/luw.mcpb, the Claude Desktop extension
node scripts/vendor-editor.mjs ../luwstudio2  # rebuild vendor/: the editor core + MCP as Luw Studio runs them
node scripts/vendor-shots.mjs ../luwstudio2   # Studio's camera shots and actors: their schemas, ready-made moves and keyframe rules
node scripts/vendor-plugins.mjs ../luwstudio2 # the kinds Studio's plugins add, bundled, with their licenses
```

## Support

- API reference: [luw-ai.gitbook.io/api](https://luw-ai.gitbook.io/api)
- Issues: [GitHub Issues](https://github.com/Luvi-io/luw-mcp/issues)
- Email: [support@luvi.io](mailto:support@luvi.io)

© [Luvi Technologies, Inc.](https://www.luvi.io), all rights reserved. Free to install and run with your Luw.ai account; copying, changing or redistributing it is not allowed (see [LICENSE](LICENSE)). Bundled open-source components and their licenses: `dist/THIRD_PARTY_NOTICES.md`.
