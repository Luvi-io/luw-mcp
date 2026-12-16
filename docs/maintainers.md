# Maintainer guide

How the Luw.ai MCP server is shipped. Users can reach it six ways, and each one is set up once here:

| Channel | What users do | Source |
|---|---|---|
| npm `@luw-ai/mcp` | `npx -y @luw-ai/mcp` in any client | `release.yml` publishes on tag |
| Claude Desktop extension | Double-click `luw.mcpb` | `release.yml` attaches it to the GitHub release |
| Hosted endpoint `https://mcp.luw.ai/mcp` | Paste the URL and sign in to Luw.ai (or send a key header) | Deploy this repo (Docker or Heroku) |
| MCP Registry `ai.luw/mcp` | Found in registry-backed clients and directories | `release.yml` (optional step) |
| Gemini CLI extension | `gemini extensions install https://github.com/Luvi-io/luw-mcp` | `gemini-extension.json` at the repo root; the gallery at geminicli.com crawls tagged repos with the `gemini-cli-extension` topic daily |
| Claude Code plugin | `claude plugin marketplace add Luvi-io/luw-mcp`, then `claude plugin install luw@luw-ai` | `.claude-plugin/marketplace.json` lists `plugins/luw/`, read straight from `main` |

## One-time setup

1. **GitHub**: push this repo to `github.com/Luvi-io/luw-mcp`. README badges and links assume that path. If you use another path, search and replace `Luvi-io/luw-mcp`.
2. **npm**: the `luw-ai` org exists. Releases use [Trusted Publishing](https://docs.npmjs.com/trusted-publishers), so there is no npm token. On npmjs.com → `@luw-ai/mcp` → **Settings → Trusted Publisher → GitHub Actions**, the publisher is organization `Luvi-io`, repository `luw-mcp`, workflow `release.yml`. Under **Publishing access**, set "Require two-factor authentication and disallow tokens".
3. **MCP Registry** (optional): uses DNS auth for the `ai.luw/*` namespace.
   ```bash
   # macOS: use Homebrew OpenSSL 3; the system LibreSSL lacks Ed25519.
   openssl genpkey -algorithm Ed25519 -out mcp-registry.pem
   echo "luw.ai. IN TXT \"v=MCPv1; k=ed25519; p=$(openssl pkey -in mcp-registry.pem -pubout -outform DER | tail -c 32 | base64)\""
   openssl pkey -in mcp-registry.pem -noout -text | grep -A3 "priv:" | tail -n +2 | tr -d ' :\n'   # → MCP_REGISTRY_PRIVATE_KEY secret
   ```
   Add the TXT record to the apex of `luw.ai`, then save the hex private key as the `MCP_REGISTRY_PRIVATE_KEY` secret. The release workflow skips this step while the secret is missing.
4. **Gemini CLI gallery**: add the `gemini-cli-extension` topic to the GitHub repo (*About → Topics*). The crawler only lists tagged repos that have it.

## Deploying the hosted endpoint

The server is stateless. Every request carries the user's own key, so any host works. Point `mcp.luw.ai` at it.

**Sign in with Luw.ai (OAuth).** Set `LUW_MCP_OAUTH_SECRET` to a random string of 32+ characters (`openssl rand -base64 48`). Clients that connect without a key then get a 401 that starts the standard MCP sign-in: they register (`/register`), send the user to `/authorize`, which forwards to the consent page at `app.luw.ai/mcp/connect`. There the logged-in user presses Allow, the page creates (or reuses) their "MCP key N" through the normal API-token call and posts it to `/oauth/approve`, and the client exchanges the code at `/token` for that key. Nothing is stored: registrations and pending requests are signed, codes are encrypted and expire in two minutes. Rotating the secret only breaks sign-ins in progress and makes clients register again; keys already handed out keep working. `LUW_MCP_CONNECT_URL` overrides the consent page (e.g. a local luwi at `http://localhost:3000/mcp/connect`). Without the secret the server behaves exactly as before.

**App directories.** The [ChatGPT listing](https://chatgpt.com/plugins/plugin_asdk_app_6ac8d1bd0f908191a97db90c129430f6) (approved 2026-10-27, package in `plugins/chatgpt/`) connects to `https://mcp.luw.ai/mcp`. For ChatGPT's domain verification, set `OPENAI_APPS_CHALLENGE` to the token OpenAI shows; it is served as plain text at `/.well-known/openai-apps-challenge`. Sign-in must be on for both the ChatGPT and Claude directories: tools then declare `securitySchemes`, and a key Luw.ai rejects (deleted on the API page) makes the tool result ask the client to sign in again.

**Luw Studio's view.** Luw Studio inside the conversation (`src/studio/view.ts`) is on `/studio`. `LUW_STUDIO_VIEW=0` turns it off; `preview` keeps `https://mcp.luw.ai/studio-preview` serving it too, the second Studio endpoint (same sign-in) it was first tried from, so developer-mode connections made to it go on working. The editor needs Luw.ai's `studio_frame_session` endpoint open for the account (its `STUDIO_FRAME_SESSION` setting) and Studio's frame mode to accept the host's view as a parent (`luw/frame/parents.ts` in the Studio repo).

**Vercel** (recommended; `vercel.json` and `api/mcp.ts` are included):

1. Go to [vercel.com/new](https://vercel.com/new) → **Import** `Luvi-io/luw-mcp` → **Deploy**. Every setting comes from `vercel.json`, and pushes to `main` redeploy automatically. For sign-in, add `LUW_MCP_OAUTH_SECRET` under **Settings → Environment Variables** (Production) and redeploy.
2. Project → **Settings → Domains** → add `mcp.luw.ai`, then create the DNS record Vercel shows (`CNAME mcp → cname.vercel-dns.com`).
3. Use a Pro team for the company project. Vercel's Hobby plan is for non-commercial use.

Vercel limits to know about: request bodies up to 4.5 MB (so `data:` URI images must be smaller; URLs are unaffected) and 300 s per call (tool calls wait at most 50 s).

**Heroku** (the `Procfile` is included; Heroku runs `npm run build` automatically):

```bash
heroku create luw-mcp
git push heroku main
heroku domains:add mcp.luw.ai
```

**Docker** (Fly.io, Cloud Run, ECS, Kubernetes):

```bash
docker build -t luw-mcp .
docker run -p 8080:8080 luw-mcp          # PORT and HOST env vars are honored
```

Check it:

```bash
curl https://mcp.luw.ai/health
npx @modelcontextprotocol/inspector     # Transport: Streamable HTTP, URL: https://mcp.luw.ai/mcp, header Authorization: Bearer <key>
```

Notes:
- Tool calls stream Server-Sent Events with a keep-alive comment every 15 s, so long generations get through router idle timeouts such as Heroku's 55 s window.
- Don't log full request URLs. Clients that can't send headers put the key in `?api_key=`.
- `server.json` advertises the hosted endpoint under `remotes`. Deploy `mcp.luw.ai` before the first registry publish, or remove that block until then.

## Releasing

1. Bump `version` in `package.json`, `server.json` (both `version` fields), `server.studio.json` (the registry entry of the hosted `/studio` endpoint, `ai.luw/studio`), `manifest.json`, `gemini-extension.json`, `plugins/luw/.claude-plugin/plugin.json` and `src/version.ts`. `npm test` fails if they disagree. Claude Code users get the plugin update only when its `version` changes.
2. Update `CHANGELOG.md`.
3. `git tag v0.2.0 && git push --tags`

The release workflow checks that the tag matches `package.json`, runs typecheck, tests and build, publishes to npm through Trusted Publishing (with provenance), builds `luw.mcpb` and attaches it to a GitHub release, and publishes `server.json` to the MCP Registry when the secret is set.

## Luw Studio tools and the editor packages

The `studio` toolset (hosted at `/studio`) runs the open-source editor's MCP scene tools on Luw Studio projects. Its core and MCP are bundled as Luw Studio builds them, from `vendor/pascal-app-{core,mcp}-<version>-luw.tgz`, so the tools carry Studio's patches (LUW.md in the luwstudio2 repo). After Luw Studio merges the upstream editor or changes a core patch, rebuild them and release:

```bash
node scripts/vendor-editor.mjs ../luwstudio2   # builds and packs both packages into vendor/
node scripts/vendor-shots.mjs ../luwstudio2    # Studio's camera shots and actors (src/studio/shots/vendor): schemas, moves, keyframe rules
node scripts/vendor-plugins.mjs ../luwstudio2  # the kinds Studio's plugins add (src/studio/plugins/vendor), also when Studio pins a newer plugin
npm install && npm test
```

The checkout needs its packages installed (`bun install`) and `bun run build` run in `packages/geometry-script` and `packages/ifc-converter`. The plugins' kinds (2 MB of the bundle) load on the first scene or call that names one, not at start (`src/studio/plugins/register.ts`).

Do this after **every** Studio release that changes `packages/core/src/ingress/family-versions.ts`: Studio stamps those versions into each scene it saves, and an older build here refuses the scene, reads included (2026-12-12 to 12-17 every newly saved project was refused). `/health` shows what is live (`scene_versions`); Studio's workflow "Assistants follow the Studio" compares it. luw-api takes the same engine (archiagent `vendor/luw-engine`).

Studio picks up an assistant's edit from the persona title stamp (`assistant-edit:<ms>`) the tools write after each save; deploy a Studio that understands it before a server that writes it.

## Adding a new Luw.ai model

1. Add a tool in `src/tools/generate.ts` that maps friendly snake_case arguments to API parameters. Resolve every image argument through `ctx.files.resolve`.
2. Add the model id to `MODEL_IDS` in `src/catalog.ts` so `luw_run_model` lists it.
3. Add it to `manifest.json` → `tools` (the packaging test enforces this) and to the README tools table.
4. Add a test in `test/tools.test.ts` that asserts the exact request body.
