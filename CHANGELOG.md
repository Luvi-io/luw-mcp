# Changelog

## 0.3.52

- The scene engine is Luw Studio's of 2026-12-31. Scenes keep their format. Checking a very large floor goes in short steps.
- `duplicate_zone` (Studio): a room with doors or windows copied beside or over a wall is placed. It was refused, because its doors kept the name of the wall that was merged away.

## 0.3.51

- `set_floor_foundation` (Studio): a new thickness for a basement floor dug into a slope thickens it where it stands. It put the floor up at the ground around it, and lifted the roof with it.

## 0.3.50

- iPhone photos (HEIC, HEIF) are accepted from a file or a `data:` URI. Luw.ai turns them into JPEG as they arrive.
- Luw.ai now takes the location and the camera's notes out of an uploaded photo, and stands a phone's JPEG upright, before any tool uses it. This is on its side, so earlier versions of this server get it too.

## 0.3.49

- The scene engine is Luw Studio's of 2026-12-28 (the editor's general core, chunks 1 and 2). It reads every earlier project and saves in the new form, which an earlier engine refuses ("saved by a newer version"): walls, roofs, doors, windows, stairs, ducts and pipes have new versions.
- `apply_patch` still takes a kind and its own fields (a duct's `path`, a wall's `start` and `end`): the new engine's own marks are filled in.
- The guide gives duct and pipe sizes in metres, as the engine reads them (a 6 in duct is 0.1524).

## 0.3.48

- `luw_mood_board` (Mood Board AI), in the three modes of the luw.ai form: `render` makes a finished room from a mood board, `in_my_space` puts a board's furniture, materials and colors into the user's own room, `create_board` lays out a board from pictures. 1 credit, 2 at 4K, 6 at 8K.
- `luw_landscape_design` takes `styles`: the luw.ai form's 22 garden styles, listed in the schema.
- `luw_background` takes `style_reference`: a photo whose place, colors and light the new background follows, with a prompt or in its place. Without either it cuts the background out, as before.
- `luw_studio_export_glb` (Studio): a project as a 3D file (GLB), as Studio's own Export makes it. Free. It waits while the file is made; a large project answers `making`, and calling it again carries on.

## 0.3.47

- `luw_edit_video` has three models, as Luw.ai does since 2026-12-25. `orpheus` is what `symphony` was, at the same price. `symphony` is a new model between it and `aria`: 38, 50 and 75 credits for 10 seconds at 720p, 1080p and 4K, where it was 78, 191 and 315. It always has sound, so Luw.ai refuses `sound: false` on it before any credit is taken. `aria` stays the default and costs what it did.
- `luw_generate_video` no longer says Orpheus costs several times Symphony's credits: Luw.ai made it cheaper the same day (`luw_list_options` `video_models` lists it).

## 0.3.46

- Two tools say what they do in their safety hints, which some clients read to decide whether to ask the user first. `luw_studio_rename_project` is `destructiveHint: true`: it replaces the project's name. `luw_studio_picture` is `readOnlyHint: false`: a new picture uses credits. What the tools do is the same.

## 0.3.45

- `kitchen_add_run` stands every leg of an L or U kitchen against its wall. The legs past a corner stood 5 cm off when the walls had no thickness of their own, as `create_room` leaves them without `wallThickness`. In a room out of square a leg also ran into the wall, or through it, where that wall leans in; it now stands clear, touching the wall where it comes nearest. A room far out of square may now answer `no_space` where it got a kitchen in the wall before. Square rooms whose walls have their thickness come out as before, and a kitchen laid before stays as it is.
- The vendored editor is Luw Studio's of 2026-12-24 (emiralp/luwstudio2 66bcf8eff). The tools, their inputs and the scene versions are the same.

## 0.3.44

- `kitchen_add_run` lays a kitchen under a mezzanine on the floor its walls stand on. It named no floor, and Luw Studio then stood the kitchen on the highest one over the spot, on top of the mezzanine. A kitchen laid before stays as it is.
- The vendored editor is Luw Studio's of 2026-12-23 (emiralp/luwstudio2 8d979a3eb). The tools, their inputs and the scene versions are the same.

## 0.3.43

- `duplicate_level` copies every floor. It refused a floor as soon as a lamp hung from one of its automatic ceilings ("create parentId ceiling… not found"), or a bathroom piece of the Bath Space plugin hung on one of its walls: at least one floor in 142 of the 200 public Explore projects tried. Three of them still have a floor it refuses, each with its reason (a floor too thin, a window that does not fit its wall). No floor that copied before is refused now.
- The same goes for every tool that writes a node together with what it stands in, and for a node of an `apply_patch` that holds a plugin's pieces.
- The vendored editor is Luw Studio's of 2026-12-23 (emiralp/luwstudio2 60f39449c). The tools, their inputs and the scene versions are the same.

## 0.3.42

- Automatic sliding doors, as Luw Studio draws them since 2026-12-23. `add_door` and the doors of `create_room` take four more `slidingStyle`s with `doorType: "sliding"`: `single`, `bi-parting`, `telescopic` and `telescopic-bi-parting`. Their leaves park behind the fixed side panels (`sidelightLeft`, `sidelightRight`), a `transomHeight` goes above, and `operator` (exposed, flush or hidden), `operatorHeight`, `mounting` (in the opening or on the wall face), `mountingOverlap`, `mountingOffset` and `floorGuide` set the rest; `style: "all-glass"` is their usual look. `add_door` answers with the door's `clearWidth` fully open and where it lies (`clearSpan`), and `apply_patch` gives both for each such door it writes (`doorFacts`). A leaf count the style doesn't have is refused (`leaf_count_mismatch`), and so is a door whose operator box or rail would pass the top of its wall (`wall_too_low`), from `apply_patch` too.
- `review_openings`: the sizes 1 to 50 windows or doors of a level would have with a new width, height or sill, before and after, and what is in the way of each (past the wall, over another opening, locked). It only reads: nothing in the project changes. The same check as Studio's Data view, where the user reviews and applies it.
- Roofs follow the storey they cover. Raising or thickening a floor (`set_floor_foundation`, `set_room_floor_construction`) moves the roofs over that floor by as much, also those on the roof level. Some stayed behind before, and a porch roof of the storey below went up with the floor above it. An edit that would raise the floors under one roof by different heights changes nothing and says so (`floor-foundation-shared-storey`).
- `duplicate_node` and `create_shot`'s room camera stop at a piece that is inside itself on their own as well; since 0.3.29 a project was mended when it was opened.
- `animate_actor` names Studio's Make a character, which took the place of Add a skeleton.
- A catalog ceiling fan saved again carries the hum it makes in Studio's walkthrough.
- The vendored editor is Luw Studio's of 2026-12-23 (emiralp/luwstudio2 abe934a3e). The scene versions it reads are the same. 126 tools on `/studio`, 29 on `/mcp`; the other tools keep their inputs, and all 201 public Explore scenes read, edit and save as on 0.3.41, apart from the fans' sound and the roofs above.

## 0.3.41

- `luw_get_project` says what each thing in a project is: its kind (`image`, `video`, `glb`, and now `file` for a PDF, a drawing or an office file, which was called an image), its name, its folder, the tool and the prompt it was made with, the photo it was made from and the day. `picture` links the file itself.
- `luw_add_to_project` takes a `name` and a `folder` (by its name; made when the project has none by it) for each design. The local server also takes a file's path: a picture, an MP4, a GLB, a PDF, a drawing (DXF, DWG, IFC, SKP…) or an office file, kept in the project under its own name. The hosted server reads links only, as before. What could not be added now says why.
- The photo a design was made from is kept with it and read back: `before` was sent, and looked for, under a name Luw.ai doesn't have, so a page never got its before and after.
- `luw_set_project_page` puts only pictures, films and 3D models on a page: a file named in `pictures` is told back in `not_done`, and a first page leaves files out.

## 0.3.40

- A project's page has one language now, chosen in Luw.ai or read from its own words: its buttons, dates and prices are in it for everyone who opens it. `luw_get_project` says it (`page.language`), and `luw_set_project_page` writes the title, the intro and the notes in it, whatever language the chat is in.
- `luw_set_project_page` keeps the page's language and time zone when it lays the page out again.

## 0.3.39

- Nine reference pictures where there were six, as Luw.ai takes since 2026-12-21 (`extra_image_1..9`): `reference_images` on `luw_interior_design`, `luw_exterior_design`, `luw_render`, `luw_edit_image` and `luw_edit_video`. `luw_image_to_3d`'s `extra_angles` stays at three.
- `luw_generate_video` takes `references`: up to 9 pictures or MP4 videos to use in the video (a sofa, a material, a person, a camera move), "Image 1" and "Video 1" onward in the prompt, sent as `extra_image_1..9`. With any, the model's reference version makes the video and `image` stays its first frame. A video is 2 to 15 seconds at 24 to 60 fps, three at most and 15 seconds in all; Luw.ai refuses more before any credit is taken. Pictures add nothing on symphony and orpheus (aria's reference model has its own prices); a video's seconds add what `luw_list_options` `video_models` now lists as "reference videos, added".

## 0.3.38

- The picture's size, as Luw.ai's own forms have it since 2026-12-21: `resolution` is `1k`, `2k` (the default), `4k` or `8k`, sent as `resolution` (`1K`, `4K`, `8K`; `2k` sends nothing, as before). Aria makes up to 4K, Symphony up to 8K; 4K adds 1 credit and 8K adds 5. Free accounts get 1K (2K on `luw_background` with a prompt, `luw_remove_furniture` and `luw_generate_image`), and Luw.ai refuses them 4K and 8K before any credit is taken. 8K comes as a JPEG and can take a few minutes. Aria's 4K is now made at 4K by the engine itself, not enlarged from 2K.
- `luw_interior_design`, `luw_exterior_design`, `luw_edit_image`, `luw_render`: 1k to 8k (8k with Symphony; on Aria it comes as 4K). Before, they offered 2k and 4k, and 4k was sent as `uhd=1`, which Luw.ai still reads as 4K. Nothing an older client sends changes.
- New on `luw_sketch_to_render` (up to 4k), `luw_remove_furniture` (up to 8k), `luw_background` with a prompt (up to 8k; a cut-out keeps the photo's size) and `luw_generate_image` (up to 4k; not with `format: "svg"`). `luw_magic_wand` takes no size: its result is the photo's own size.
- Luw.ai holds the rules (which engine makes which size, what a free account gets): the tools pass the size on and Luw.ai caps or refuses it, so the apps, the API and this server always agree.

## 0.3.37

- A project's page from the chat, as luw.ai's own assistant makes it inside a project (the owner, 2026-12-20: "tüm exterior projelerimden en minimal olanları seçelim… portfolyo sitesine dönüştür"). Five tools, one action each: `luw_find_designs` (the user's own designs by tool, `API` among them, or their favorites, newest first: numbered, each with its picture's link, the photo it was made from; a design is shown at its newest edit), and one picture for the model to look at: a sheet of them, each tile marked with its number, as the app's assistant looks at designs, `luw_list_projects`, `luw_get_project` (its designs as `p<id>` and one sheet of them, each marked with its id, and its page as it is now: a phone or an email is said as given, never repeated), `luw_add_to_project` (by picture link, into a project or a new one; one already there is not added twice) and `luw_set_project_page` (title, intro, the designs in order, wide ones, the cover, one of the seven looks, a note under each picture, titles and texts between them, the name, phone and email at the end, the page's own ground colour and title type). The page is the app's own document, saved with its revision: a save that lost to another (the editor open in a tab, a client's notes) is made again on that one, a design clients commented on is never taken off, and words stay with the picture they followed. A new page measures each picture's shape from a small copy on Luw.ai's CDN, so its rows are laid out right before anything loads. Nothing is published by a tool: the answer gives `publish_url`, the page's Publish window in luw.ai, where the user picks the address and presses Publish, as they do with the app's assistant. One picture a call however many designs it shows: clients take few pictures in a message and in a conversation (claude.ai 20 a message), and a sheet of 24 is smaller than one result's preview. On the hosted server too; the local server's `luw_projects` stays.
- `luw_edit_image` has the app's Magic Edit settings: `marked_image`, a copy of the picture the user drew on (circles, arrows, numbers, a boxed note), sent second as Luw.ai's "Draw to explain" reads it; `aspect_ratio` (auto, 16:9, 9:16, 1:1, 3:2, 2:3, 4:5, 5:4, 21:9); and the rules the app's assistant edits by (changes asked together in one call, a move is two, no mirroring or measured drawings). An edit of a Luw.ai result (`luw_edit_image`, `luw_magic_wand`, `luw_upscale_image`) names it as `edit_of`, so on luw.ai the design shows its newest version and keeps its edits, as an edit made in the app's viewer does.
- `luw_edit_video` takes `reference_images` (up to 6, "Image 1" onward in the prompt, sent as `extra_image_1..6`; not billed). Its `aspect_ratio` is gone: since Luw.ai's change of 2026-12-19 an edit keeps the film's own shape and the setting was read by nothing; an older client that still sends it is not refused.
- `luw_render` has the form's `time_of_day` (Morning, Afternoon, Evening, Night) and `lighting` (Natural, Warm, Cool, Dramatic); `luw_expand_image` has `size` (small, medium, large: about 17%, 35% and 60% on each side).
- 29 tools on the hosted `/mcp`.

## 0.3.36

- `luw_enhance_video` (Video Enhance AI, Luw.ai's `videoenhance` of 2026-12-20): a video of 1 to 60 seconds made sharper and larger, at 1080p or 4K, with what it shows, its motion and its length kept. `video_url` is an https link to an MP4 (the local server also takes a file path). `engine` is `symphony` (the default, sent as `luwmodel=symphony-1`), which rebuilds fine detail so it looks natural; `aria` (no `luwmodel`), faithful, adding nothing, for the fewest credits; or `orpheus` (`luwmodel=orpheus-1`), the strongest detail rebuild, for the most credits, which the assistant uses only when the user chose it and otherwise asks about first, with the price. `resolution` is `1080p` or `4k`; `fps: 60` adds frames for smoother motion on aria and orpheus, for more credits; `sharpness` 1 to 5 is orpheus's. Each is sent only when given: left out, Luw.ai makes 4K at the video's own frame rate. Luw.ai refuses what an engine doesn't take (60 fps on symphony, a sharpness off orpheus, a video it can't use) before any credit is taken, and its reason is passed on. `luw_run_model` lists `videoenhance`, and `luw://history/Video` shows these jobs.
- `luw_list_options` has a new kind, `video_enhance_models`, read from Luw.ai each time (`GET /v2/video_enhance_models`): without a video, no key needed, the credits of an example video (10 seconds, 1280×720 at 30 fps) for each engine and size, at 60 fps too; with the new `video_url` argument, read as the user, that video's own credits, and why a size can't be made for it. Also as the resource `luw://catalog/video_enhance_models`. No price is written in this repo: the tool's description says the price goes by the video's length, frame rate, the size asked and the engine, and points there.
- 24 tools on the hosted `/mcp`, 120 on `/studio`; the design tools of the engine entry are 21.

## 0.3.35

- `luw_generate_video` (Video AI) has a third model, a length and a size (Luw.ai's change of 2026-12-20). `engine` is `symphony` (still the default), `aria` or `orpheus`, the strongest model, for the most credits, sent as `luwmodel=orpheus-1`. The assistant uses Orpheus only when the user chose it; otherwise it asks first, with the price. `duration` is whole seconds and `resolution` is 480p, 720p, 1080p or 4k: aria makes 4 to 12 seconds and symphony 4 to 15, both at 480p to 1080p; orpheus makes 4 to 30 seconds at 720p to 4k. Luw.ai refuses a length or a size the model doesn't make before any credit is taken. Both are sent only when given: a call without them sends exactly what 0.3.34 sent and makes the same 8 seconds at 1080p, for 20 credits (10 with aria).
- `luw_list_options` has a new kind, `video_models`: the credits of one video for each model, resolution and length, read from Luw.ai each time it is asked (`GET /v2/video_models`, no key needed), also as the resource `luw://catalog/video_models`. The price of another length or size and of Orpheus is written nowhere in this repo: the tool's description points there.
- The other tools are unchanged; their `engine` is still aria or symphony.

## 0.3.34

- `luw_edit_video` is described as the video editor it is, for any change, not only a previs made real (its title is now "Video edit"). The prompt it asks for says first what Video 1 is now (a grey 3D previs, a phone video of a room, a render), then what it becomes or what changes, naming what each shape or colour really is when that isn't clear, then what stays. An assistant had called a grey previs "a real football match", so the model was never told what it was looking at.

## 0.3.33

- `luw_edit_video`: Symphony's prices and sizes follow Luw.ai's of 2026-12-19. Symphony makes 720p, 1080p and 4K, no 480p any more (Luw.ai refuses one there before any credit is taken), and costs about 6% more: 10 seconds is 78 credits at 720p, 191 at 1080p and 315 at 4K. Aria is as it was, 480p to 1080p. Nothing else in what is sent changed.

## 0.3.32

- `luw_studio_picture`: a picture of a Luw Studio project as Studio draws it, to show or send: a JPEG link on Luw.ai's CDN and the picture itself (up to 4 MB). `quality` is draft 960 × 600, medium 1920 × 1200 (the default), high 2880 × 1800 or ultra 3840 × 2400; `from` a side (the front corner by default, `above` overhead), `room` or `level` looks inside, and `target`, `elevation` and `lighting` (day to night). It is drawn on a server with a graphics card through Luw Studio's API (`POST /api/v1/scenes/{id}/image`) with the user's own key: 1 credit makes 5 new pictures, all sizes alike, and the same view of the same scene asked again is free. Pascal's `view_scene` stays left out: it is the assistant's look at its own work, and this server has no renderer.
- 119 tools on `/studio`.

## 0.3.31

- A roof built at 0° stays at 0°. A roof segment that stores a pitch of 0 (a shed used as a level cap, which Luw Studio's assistant makes, or one set to 0 in the inspector) was read with the 40° default: every tool saw a steep roof there, and an edit saved the project that way. The load now fills in the default only where a segment stores no usable pitch (emiralp/luwstudio2#342); a legacy `roofHeight` still becomes its pitch. A project already saved with 40° stays so.
- `luw_edit_video`: two sentences of its inputs say only what holds. `model` says symphony costs several times the credits (it named a figure that holds only while Aria is at half price), and `aspect_ratio` says that, left out, the model decides the film's shape. No change to what is sent.
- The vendored editor is Luw Studio's of 2026-12-19. The same 118 tools with the same inputs, and apart from those two sentences the same descriptions; all 201 public Explore scenes read, edit and save exactly as on 0.3.30.

## 0.3.30

- `luw_edit_video` (Video Edit AI, Luw.ai's `videoedit` of 2026-12-19): a video of 4 to 30 seconds, such as a plain 3D walkthrough, a Luw Studio shot or a previs animation, is made again as realistic footage with the same camera movement, framing, timing and motion, and runs as long. `video` is an https link to an MP4 (the local server also takes a file path) and `prompt` says what the film shows, calling the video "Video 1". `resolution` is 480p, 720p (the default) or 1080p, and 4k with symphony; `sound: false` makes a silent film; `aspect_ratio` sets the shape on symphony; `thumbnail` is the picture of its card in the library. Credits go by the video's own length, which Luw.ai reads from the file: 10 seconds at 720p is 13 credits on aria (26 from 2027-01-14) and 74 on symphony. The tool's description states the prices of the day, the tool runs on aria, and it asks before using symphony. `luw_run_model` lists `videoedit`.
- 23 tools on the hosted `/mcp`, 118 on `/studio`; the design tools of the engine entry are 20.

## 0.3.29

- A project whose saved scene holds a parent loop (one piece inside another that is inside the first, which only a scene written by hand holds) no longer stalls the server. Such a loop survived the load when the site sat in it or the scene listed no top node, and then `duplicate_node` and `create_shot`'s room camera walked it forever, holding up every call behind them. The load now puts a looped site back on top, keeping everything under it, and leaves out what else still loops (Luw Studio's change of 2026-12-18, emiralp/luwstudio2#332, in the vendored core package).
- The vendored editor is Luw Studio's of 2026-12-18; the film's keys keep their moment to the millisecond, as in Studio. The tools, their inputs and their descriptions are the same 117; all 201 public Explore scenes read, edit and save exactly as on 0.3.28.

## 0.3.28

- Pieces of Luw Studio's plugins: `list_plugins` gives the nine plugins (trees, landscape, pool, streetscape, environment, Bath Space, Skeleton X-ray, Shots, sprinklers), whether the project has each on, their 122 kinds and, with a `pluginId`, the fields each kind takes; `place_plugin_nodes` places up to 200 of them in one call, each made from its kind's defaults and checked by its own schema, and turns their plugins on in the project. One piece that can't be made refuses the whole call and says why. Not placed here: the Skeleton X-ray and the sprinklers, which open in Studio behind their one-time notice, and the kinds drawn by hand there (a river, a pathway).
- The film's actors: `animate_actor` gives an actor (`luwai:actor`, a mannequin or a four-legged one, or one with a skeleton) or any piece of the scene its keyframes: where it goes, walking and facing the way it goes, poses, ready moves, and a piece held in an actor's hand. The same inputs, checks and words as Studio's own assistant: both run Studio's `shots-animate.ts` (`scripts/vendor-shots.mjs`). `list_shots` also gives the actors, the ready poses and moves and the seconds of the film each shot films; `create_shot` and `update_shot` take `follow` (the camera stays on an actor) and a key's `rollDeg`, `update_shot` also `startsAt`. Playing it and the MP4 stay in Studio's Shots panel, as do Add a skeleton and Describe a move.
- A scene that holds plugin pieces is read with their kinds known: `apply_patch` checks their fields, and `verify_scene` no longer reports them as an unknown kind. What a newer plugin saved on a piece is kept.
- The plugins' kinds come from Luw Studio by `scripts/vendor-plugins.mjs` and load on the first scene or call that names one. 117 tools.

## 0.3.27

- Opens the projects Luw Studio has saved since 2026-12-12 again. Studio stamps the versions of a scene's kinds into every scene it saves, and Studio's editor of that day raised them; this server still ran the editor of 2026-12-09, so every tool answered such a project with "This project was saved by a newer version of Luw.ai Studio", reads included. The vendored editor (core, mcp and nodes 1.1.6 with Luw's patches) is now Luw Studio's of 2026-12-16. The tools, their inputs and their descriptions are the same 114.
- `/health` names the scene versions the server reads (`scene_versions`), and the engine entry exports them (`SCENE_VERSIONS`), so Luw Studio's CI tells when this server has fallen behind it. `scripts/vendor-editor.mjs` writes them from the vendored core.
- `verify_scene` follows Studio's: overlapping floors are reported (`slab_floor_overlap`).
- The camera shots' files (`scripts/vendor-shots.mjs`) are Studio's of 2026-12-16: a shot keeps its roll and what it follows.

## 0.3.26

- `luw_upscale_image` makes 2K, 4K and 8K: `resolution` runs Photo Enhance on Symphony (`luwmodel=symphony-3` with `hd` 2, 4 or 8) for 1, 2 or 6 credits. 8K is on paid plans and always a JPEG (about 8000 to 10000 px a side, 25 to 30 MB; the preview in the chat stays small). `engine: "symphony"` alone gives 2K. Without either, the request is the same as before: Aria, `scale` 2, 3 or 4, 1 credit; a `scale` is never sent to Symphony, where 8 means 8K.

## 0.3.25

- Camera shots for a video of the design (Luw Studio's Shots plugin, emiralp/luwstudio2#205): `create_shot` adds a camera move to the project's film, a ready-made move fitted to what the scene's data frames (outside: orbit, quarter arc, push in, pull back, reveal, drone descent, crane up, flyover, tracking, plan spin, round a building or any piece; inside: room pan, walk-in, room orbit at a person's eye in a room) or a path of keys of the assistant's own (where the camera stands and looks, a lens in mm, holds); `list_shots`, `update_shot` (name, length, pace, in the film or not, its place, its keys) and `delete_shots` read and change them. The same tools, inputs and answers as Studio's own assistant, less what needs Studio's 3D view: the user plays the shots and makes the MP4 in Studio's Shots panel (free). A move frames from Studio's default side; Studio's own frames from the side the user looks from.
- The shot (`luwai:shot`) is a kind this server knows: its schema and the moves come from Luw Studio by `scripts/vendor-shots.mjs`, run with `scripts/vendor-editor.mjs` at every vendoring. A project's shots were already kept through every other tool's edit; a test now says so.

## 0.3.24

- `search_assets` finds Luw Studio's own pieces first (Luw Studio's change of 2026-12-09, in the vendored core package; mcp and nodes are the same builds as 0.3.23's). Among items a query names alike, Luw's textured pieces come before the editor's plain starter pieces ("books" leads with the Classic Book Set, not four flat boxes; "shelf" with Wall Shelves, not a bare plank; "plant" with the Snake Plant), then those the query's last word names ("Wall-Hung Toilet" before "Toilet Brush"). Plurals and accents no longer matter ("books" finds "Classic Book Set"). A query word under four letters must start a word, so "raf" no longer finds "Drafting Table" and "art" no longer lists every Articraft piece; an id finds its item only whole.
- A word in another language ("kitaplık", "saksı", "halı") finds the pieces named so in it: Studio's catalog now carries each piece's name in Luw's 25 languages. They are looked up only for a word no English name, category or tag holds, so an English search never gains foreign hits, and they are never written into the scene.

## 0.3.23

- The Luw Studio tools follow Luw Studio's editor of 2026-12-09 (core, mcp and nodes 1.1.6 with Luw's patches), three editor updates on from 0.3.21's:
  - Six garden tools: `add_tree` (1 to 40 trees in one call), `add_hedge` (along a line or a side of the lot), `add_planting` (a planting bed with its plants), `add_rock`, `add_site_surface` (a driveway, path or patio slab, or a lawn that clears the buildings, paving and beds) and `add_steps` (a short outside flight up to a porch, deck or sill).
  - `create_roof`: a gable, shed, gambrel or barrel roof over a deep plan ridges along its long side, as in Studio.
  - A finish built from a three.js module (`set_finish_script`: tiles, boards, paving) is not offered: it compiles the module, which needs the same store as a scripted object.
- The guide's rules on building (scene facts and tools, stairs, custom designs) are the editor's own as this release bundles them, written out at each update of the editor packages, and no longer a copy of 1.0.4's: the site, wall types, posts and railings, porches, the ground line, `move_node`, roofs and glazed roofs and the garden tools are new in them. A rule that names a tool this server does not offer is left out.

- `luw_image_to_3d` has no `texture` setting: Luw.ai now adds the high-detail texture pack to every Symphony request (8 credits) and none to Aria (3), on any account. Symphony with the pack turned off used to cost 8 credits for Aria's model. A `texture` an older client still sends is ignored.

- `luw_studio_open` answers with one more line for the assistant: ChatGPT gives an app's tools only to the message that names it, so on a follow-up such as "make the pool bigger" the assistant had no Luw Studio tools and told the user, at length, it had no access. Now it asks in one short line to send it again starting with @Luw.ai Studio. The tool's definition is unchanged.

## 0.3.22

- `luw_vectorize_image` takes `engine`: `aria` (the default, 1 credit, the Vector AI it always was) or `symphony` (2 credits: a larger line drawing and a finer vectorizer, which keeps close lines apart and small text legible). Symphony sends `luwmodel=symphony-3`, as on the other tools; left out, the request is the same as before.

- Luw Studio inside the conversation (hosted server, on `/studio`): `luw_studio_open` shows one of the user's projects as the live editor in the host's view (ChatGPT, Claude), where the scene tools' changes appear within a few seconds and the user edits by hand; `luw_studio_show_shared` shows a shared project's 3D page from its link. The view signs Studio in with an hour's session Luw.ai makes from the user's API key (`luw_studio_session`, a tool for the view alone, hidden from the model). In a host whose view Studio's frame mode doesn't take (today any but ChatGPT), the view shows the project's picture and the Open in Luw Studio button. `LUW_STUDIO_VIEW=0` turns it off; `preview` keeps `/studio-preview`, the endpoint it was first tried from, serving it too.

- `luw_create_upload` (hosted server only): a temporary signed PUT link and the final URL for a picture that is only on the user's computer, such as a view captured in Rhino's AI panel, whose assistant can run code there but can't hand the bytes to a tool. The assistant PUTs the file, then passes the final URL as `image`. Luw.ai checks the picture on its first use (`GET /finalize_upload`, as for every other upload), so one that was never sent or is refused uses no credits. The name in the link carries `x12tmp-…-put-…`, which marks it for that check.

- `luw_render`, `luw_interior_design` and `luw_exterior_design` take `resolution: "4k"`, as `luw_edit_image` does: it sends `uhd=1`, the 4K switch the luw.ai form offers on Render, Interior, Exterior and Magic Prompt. 4K costs one more credit per variation (2 instead of 1).

## 0.3.21

- `bathroom_add` fits a shower or a bath into bathrooms of ordinary size (Luw Studio's change of 2026-11-22): the room kept in front is the way in (0.6 m of a shower's front, 0.7 m of a bath's side), so the toilet may stand beside the bath; showers go down to 0.8 m a side and either way round; a basin wants 0.6 m in front, not 0.7; and every place for the shower or bath is tried, not the 16 roomiest. A 5 ft by 8 ft bathroom gets its bath, and a shower usually fits from about 1.5 m by 2.1 m inside, where before no room under 2 m by 2 m was sure of one. Toilet clearances and the door's swing are unchanged.

## 0.3.20

- Tools with an `engine` setting run on Symphony unless Aria is picked, as the Luw.ai apps open them: interior, exterior, sketch, Magic Prompt, Magic Wand, background, pattern and video (video costs 20 credits on Symphony, 10 on Aria). The schema lists each default. `luw_image_to_3d` stays on Aria (3 credits; Symphony is 8 and adds the texture pack on paid accounts only), and its assistant asks before using Symphony.
- A `model` prompt (`/mcp__luw__model` in Claude Code) picks Symphony or Aria for the rest of the chat, and each engine setting tells the assistant to keep a model the user picked.
- Every tool's engine setting is the same one (the retired `nano-banana-2` name is read as Symphony on all of them).

## 0.3.19

- `luw://history/{app}` also lists the app's 10 newest results made through the API and MCP (they are filed apart from the web app's projects, so they never showed). It reads one page from Luw.ai; if that read fails, the projects still show.

## 0.3.18

- A job Luw.ai accepted is never reported as failed because one poll hit a network error or a 5xx: it comes back as still running, with its `processing_url` for `luw_get_result`. A 5xx on results no longer says the API key may be invalid.
- `luw_upscale_image` offers 2x, 3x or 4x; 8 is accepted and sent as 4x (it used to come back 2x).
- `luw_generate_pattern` asks for the small tile only at size 512 and describes the real sizes (Aria 1024/2048, Symphony 512/1024); 768 and 1024 are no longer refused.
- `seed` is offered only on `luw_generate_image` (text-to-image without a guide image), the one place Luw.ai uses it. Clients that still send it to other tools get no error.
- `luw_image_to_3d`: reflections work on both engines (paid accounts); Symphony adds the high-detail texture pack by default, `texture: 0` turns it off.
- `luw_archigpt` drops the trailing `[generate…withluwai="…"]` tag from the reply and returns its prompt as `image_prompt`; `persona_id` no longer claims to remember the conversation.
- Arguments Luw.ai ignores are gone: `engine` on `luw_generate_image` and `luw_render`, `enhance_prompt` on video and pattern, `format` where the result is always PNG or SVG. Descriptions say what `precision`, `enhance_prompt`, `persona_id`, 3:2 / 2:3 and 4K really do; `luw_edit_image` lists only aria and symphony.
- Image inputs are described as public links or data: URIs (file paths only on the local server); temporary uploads are "not added to your library"; Node.js 20+; the license fields say "SEE LICENSE IN LICENSE"; README lists `find_by_type`, the ~2 MB package and the real `LUW_TOOLSETS` default in `--help`.
- `place_items` says which way a turn faces (at rotation 0 a floor item's front faces +z, its back -z) and points to `place_in_room` for a piece against a wall: an assistant furnishing a bedroom had to guess, and a bed stood with its foot to the wall.
- The Luw.ai Studio ChatGPT app's review test asks for a 4 by 5 m bedroom (was 3 by 4).
- `place_in_room` and `furnish_room` keep a window clear like a door, of the pieces that stand more than 0.3 m above its sill (a wardrobe never stands in front of a window, a bed still stands under one), and a bedside table goes beside the bed already in the room, on a free side of it (the result names the bed in `beside`). From Luw Studio's core (luwstudio2 `place-in-room.ts`).

## 0.3.17

- A project started from a template (`luw_studio_create_project`, `create_from_template`) has its doors and windows spread along their walls, doors in the middle. The editor's starter templates leave every opening at 0 along its wall, so the garden house's garden door and two windows stood piled on one corner.
- `run_batch` runs only the scene tools Luw Studio offers on their own: its description lists them and its `calls[].tool` is an enum of them, so `add_object`, which the Studio tools leave out, is refused before it runs. `create_from_template` is described in Luw Studio's words (a starter template for an empty project) instead of Pascal's bridge and project store. ChatGPT's directory scan of the Studio app flagged both.
- The Studio tools offer no geometry-script inputs, which this server refuses (`scripts_unavailable`): `add_door`, `add_window` and `add_column` lose `code`, `language` and `params`, and `add_door` and `add_window` their `nodeId`, which only rebuilt a script (ChatGPT's scan read it as a non-destructive tool replacing a door). `add_column`'s `nodeId` still resizes a column by its fields. Their descriptions, and `furnish_room`'s, no longer send the assistant to scripts or to tools left out here (`add_object`, `get_source`, `view_scene`).
- ChatGPT app package for Luw.ai Studio in `plugins/chatgpt-studio/` (hosted `/studio`), uploaded to OpenAI's plugin dashboard as a draft.

## 0.3.16

- The scene tools follow Luw Studio's 2026-11-10 editor update: `duct_edit`, `pipe_grade`, `pipe_resize`, `pipe_offset` and `pipe_connect` change duct and pipe runs with their joints kept together, and the guide names them.

## 0.3.15

- The Studio guide (`luw://studio/guide`, and the engine's for luw-api) keeps a finished design's services for when the user asks to finalize: ducts, pipes, registers, the HVAC unit, traps and the lineset as `apply_patch` creates on the level, with their fields; the Skeleton X-ray and streets are added in Studio. A concept sketch, never code-compliant.

## 0.3.14

- The package is Luvi Technologies' own (LICENSE): free to install and run with a Luw.ai account, not to copy, change or redistribute. The bundles are minified, and `dist/THIRD_PARTY_NOTICES.md` lists the bundled open-source software by license: each license's copyright notices, then its text once. The Claude Desktop extension carries the notices too.
- `@luw-ai/mcp/engine` exports the scene tools as `sceneTools` (was `pascalTools`).
- npm gets the package without its build scripts and devDependencies (`build/npm`, written by `npm run build`).
- `luw_edit_image` with `resolution: "4k"` sends `uhd=1`, the 4K switch Luw.ai's Magic Prompt reads; it sent `hd=4`, which Magic Prompt ignores, so 4K came back 2K. 4K costs one more credit, as on luw.ai.
- `@luw-ai/mcp/engine` also holds Luw.ai's generation tools for a host that runs them on its own server with its caller's key: `designToolDefinitions()` lists the `generate` toolset with `luw_get_result` and `luw_list_options` (the MCP server's names, inputs and descriptions), and `runDesignTool(name, args, { apiKey })` runs one as the hosted server does, so an image is an https:// URL or a data: URI and never a file on the host. The MCP server's tools are unchanged.

## 0.3.13

- A scene's ids reach a model as `luw:` (`installedPlugins: ["luw:trees", …]`), as Luw.ai's share pages and API hand them out, from the MCP server and from `@luw-ai/mcp/engine` alike; what a model sends back with `luw:` reads as the scene's own.
- The guide names the bathroom plugin as Studio shows it: Bathrooms.
- The package carries `dist/THIRD_PARTY_NOTICES.md`, every open-source package the bundles hold with its license, written at build time from what the bundles hold.

## 0.3.12

- Studio scenes the tools save or create are stamped `luw-1`, the stamp's new name.

## 0.3.11

- Everything the Studio tools serve names Luw Studio: the tool list, `luw://studio/guide`, `luw://studio/design-schema` and each scene tool's answer, its refusals and input errors included, from the MCP server and from `@luw-ai/mcp/engine` alike. `validate_design` and `place_design` point at `luw://studio/design-schema`. Ids a model sends back keep their spelling, and Luw's own tools answer as before.
- A scene stamped `luw-1`, the new name of Studio's scene stamp, reads as Studio's, as one with the old stamp does. Scenes are still written with the old stamp until Studio writes the new one.

## 0.3.10

- The package has a second entry, `@luw-ai/mcp/engine` (`dist/engine.js`, ESM, with its declarations in `dist/engine.d.ts`): the Studio scene tools without the MCP server, for a host that holds a project's scene itself and runs the tools on it in its own process, as Luw.ai Studio's API does. `apiToolDefinitions()` lists the tools the Studio toolset offers as `{name, description, input_schema}` (the same descriptions and inputs, no `project_id`, no tuples); `runToolOnGraph(graph, session, name, args)` runs one on a scene graph with the checks the MCP server makes (the tool's schema, its units and defaults, no template over a built scene, no edit that empties the project) and says whether it changed the scene; `studioGuide({ forApi: true })` is the guide without the MCP workflow. `defaultScene`, `parseScene`, `serializeScene`, `contentCount` and `loadCatalog` come along. Importing it makes no network call. `npx @luw-ai/mcp` and the hosted server are unchanged.
- Which of the editor's tools Luw offers, their inputs and the guide live in one place (`src/studio/catalog-of-tools.ts`), shared by the MCP server and the engine; the server's tool list and guide are byte for byte what 0.3.9 listed.

## 0.3.9

- Studio tools run the scene tools as Luw Studio runs them after its 2026-11-07 merge. Doors and windows take the editor's new options, in `add_door`, `add_window` and `create_room`'s openings: a tilt-and-turn window (tilted or turned open), which way a sash opens and its hinge side, exterior shutters, a roller shutter, an interior sill, a sash handle and panes per sash; sidelights and a transom beside and over a swing door, folding doors of 2, 4, 6 or 8 leaves, sliding doors of up to 4 and a bypass closet, and a handle style (lever, curved lever, knob, bar or plate). `paint` finishes a window's hardware and shutters. A project Studio saved with any of these loads and edits as it is, where 0.3.8 read those doors and windows as invalid and left them out of the level's counts. Tool descriptions say what each tool returns.
- `search_assets`, `furnish_room` and the other furnishing tools read Studio's catalog as before. The editor's tools now take a catalog they search instead of being handed it whole: Luw's answers from the list Studio serves, read once a call, and `furnish_room` still chooses its rug, plant and bathroom pieces from all of it, Luw's included.

## 0.3.8

- `bathroom_add` lays a bathroom out in a Studio project with Bath Space's fixtures, the bathroom pieces Studio's Build tab places: a wall-hung or floor toilet with its flush plate and paper holder, a wall vanity with a basin, mixer and mirror, a walk-in shower or a bath in a corner, and a towel rail, each against a wall of the room with room to use it, clear of the door's swing and the windows. The guide sends bathrooms to it instead of catalog pieces. The server knows Bath Space's fixtures by their schemas only (`scripts/vendor-bath-space.mjs` copies them from the plugin, MIT); Studio draws them.
- `verify_scene` reads a wall that holds a Bath Space fixture instead of calling it invalid, so a bathroom no longer hides its walls and door from the check.
- Scene tools take a plugin's node (a Bath Space fixture) by the schema its kind registered, where the editor's parser knew only its own kinds.
- zod 4.6, the version the editor's packages use, so the server runs one copy.

## 0.3.7

- `kitchen_add_run` lays a modular kitchen in a Studio project, the kind Studio's Build tab draws: along one wall, or two or three walls that meet at inside corners (a straight run, an L or a U), with a fridge, the sink and a dishwasher, a cooktop with worktop either side, a wall cabinet above each base module and a hood over the cooktop. It stops at doors, at windows whose sill is below the worktop and at other cabinets; a short wall gives up the lesser pieces first, and a cooktop or sink with no room moves to another wall. `modules` lays a wall out by hand. `kitchen_finish_run` aligns a run or closes small gaps at its ends. The guide sends kitchens to it instead of catalog counters.
- `scripts/vendor-editor.mjs` vendors the editor's built-in kinds too, for their agent tools; its tarball leaves out the editor, viewer and React Three Fiber peers the tools never load.

## 0.3.6

- Studio tools run the scene tools as Luw Studio runs them after its 2026-11-05 merge. `move_node` moves one node the way the editor's move tool does (a door, window or wall item slides along its wall and stays on it; a ceiling item keeps its drop) and `duplicate_node` copies one; `verify_scene` catches more of what is wrong in a built house, with fewer false alarms; `search_assets` ranks its matches and caps each query at 24 (a limit up to 60); walls mend T-junction cracks and rise to a raised upper floor; doors draw their hardware.
- `furnish_room` dresses a living room, bedroom or dining room as Luw Studio's assistant does: the largest flat rug that leaves a quarter of the room clear, in its middle, and a floor plant in a free corner, from the catalog.

## 0.3.5

- Studio tools run the scene tools as Luw Studio runs them after its 2026-10-31 merge. `set_wall_type` gives standard walls an assembly (its layers and thickness); a room can be a porch, deck or patio, with its posts and beam; a column can be a framing post. Unpainted walls take the editor's defaults now: a soft grey inside, raw drywall outside until a cladding or paint is chosen.
- Luw.ai is in ChatGPT's app directory ([Luw.ai in ChatGPT](https://chatgpt.com/plugins/plugin_asdk_app_6ac8d1bd0f908191a97db90c129430f6)), on the hosted `/mcp` endpoint. The README's ChatGPT setup and an "Add to ChatGPT" button open it; Developer mode stays for the Studio tools (`/studio`), which aren't listed yet.

## 0.3.4

- Studio tools run the scene tools as Luw Studio runs them after its 2026-10-29 merge. `view_assets` shows catalog pieces (a picture of each, its size and the surfaces `paint` can finish), Luw's own pieces read from Studio; `set_ground_level` makes a level the ground floor, so the ones below are basements. Furnishing is not held behind a design brief: the catalog comes first, `place_design` makes what it lacks. `design_brief` and `author_scene` are left out (the second compiles item modules, as `add_object` does).
- The guide says where furniture comes from: the catalog, `view_assets` when the choice matters, a design for a piece the catalog lacks or one of the user's own size.
- Tool descriptions and their inputs call the library Luw Studio's, as 0.3.3 meant to: its rewrite never matched (the word boundaries had become backspaces), and its test, written the same way, passed regardless.
- The editor's tools are written for the MCP SDK v2 now; this server stays on v1 and takes them over (their object schemas, and the answer to a retired tool).

## 0.3.3

- Studio tools run the scene tools as Luw Studio runs them after its 2026-10-17 merge: `create_stair` builds L and U stairs, railings and steps to no level; `create_roof` builds barrel and glazed roofs, and a gable segment takes its own overhang; `paint` reaches every part with surfaces and keeps a native material in the scene, `search_materials` browses and pages the library; `get_site` reads the lot's frontage, depth, buildable edges and ground; `find_by_type` takes find_nodes' filters and `get_node` what describe_node added; `verify_scene` also lists schema errors and rooms the walls leave open; every length and angle takes text in any unit ("6 ft", "6:12"). `move_roofs_to_roof_level` joins.
- `find_nodes`, `describe_node` and `validate_scene` are retired, as on the editor's server: they are no longer listed, and a call to one answers `tool_retired` with the tool that replaced it and how to use it. The guide names `find_by_type` and `get_node`.
- Tool descriptions call the material library Luw Studio's.
- `scripts/vendor-editor.mjs` says to install the rebuilt tarballs themselves: npm keeps a cached build whose integrity the lockfile holds.

## 0.3.2

- `luw_generate_video` takes an optional `end_image`: the video moves from `image` to that frame (e.g. a photo and its redesign for a before → after). Same cost; both engines support it. `luw_run_model` also resolves `end_image` from local paths and data: URIs.

## 0.3.1

- Studio tools keep the assistant's session as the editor's server does for a connection: its checkpoints (`set_checkpoint`) and what it made, stored with the project (slot 1011) between calls; an hour without a call starts a new one. `verify_scene` takes `since` (a checkpoint's name), the input the editor's operation reads and its hosted app adds, and lists what changed after it.

## 0.3.0

- Luw Studio tools (toolset `studio`; hosted at `https://mcp.luw.ai/studio`, same sign-in): assistants edit the user's Luw Studio 3D projects. `luw_studio_list_projects`, `luw_studio_create_project` (empty site or a starter template), `luw_studio_rename_project`, `luw_studio_undo`, and 63 open-source MCP scene tools (MIT), each taking a `project_id`. The server keeps no scene between calls: a call loads its project from Luw.ai, runs the tool on the editor's headless core and saves a changed scene back in Studio's format, keeping the scene it replaced for `luw_studio_undo` and stamping the project so an open Studio tab loads the edit. A save that finds the project changed since it was read runs the edit again on the newer scene; an edit that would empty the project, a template over an existing design and edits to projects last saved by the previous Luw Studio are refused. Left out: geometry scripts (`add_object`, `get_source`), rendering (`view_scene`, `export_glb`), `export_json`, `clear_scene`, the editor's in-memory `undo`/`redo`, `set_checkpoint` (its checkpoints live in a session that lasts one call here) and `create_house_from_brief`. Resources `luw://studio/guide` and `luw://studio/design-schema`.
- The editor's core and MCP are bundled as Luw Studio builds them (`vendor/`, rebuilt by `scripts/vendor-editor.mjs`), so the tools share Studio's patches: a small bathroom gets Luw's single vanity, not a 1.83 m double. Items come from Studio's catalog (`LUW_STUDIO_CATALOG_URL`), with the editor's starter list and Luw's pieces as the fallback.
- Requires Node.js 20 or newer (was 18). The bundle is ~0.9 MB packed.

## 0.2.0

0.1.1 never reached npm (its release stopped at publishing), so this release also carries its changes.

- Hosted endpoint: "Sign in to Luw.ai" (MCP OAuth). Clients add `https://mcp.luw.ai/mcp` and sign in instead of pasting a key; the sign-in hands them a regular API key created on the Luw.ai consent page. Stateless (signed registrations, encrypted two-minute codes, PKCE S256 required). Enabled by `LUW_MCP_OAUTH_SECRET`; keys in `Authorization`, `X-Luw-Api-Key` or `?api_key=` keep working. `/health` reports `oauth`.
- App directory readiness (ChatGPT, Claude): with sign-in on, every tool declares `securitySchemes` (oauth2, in `_meta`); every tool states `readOnlyHint`, `destructiveHint` and `openWorldHint`; a key Luw.ai rejects mid-session returns a `mcp/www_authenticate` challenge so the client offers to sign in again; hosted error messages say "reconnect" instead of `LUW_API_KEY` and never link to pricing; `OPENAI_APPS_CHALLENGE` is served at `/.well-known/openai-apps-challenge` for ChatGPT domain verification.
- Tool descriptions start with the Luw.ai app name (Interior AI, Magic Prompt AI, Magic Wand AI, Fluw AI, …). Clients show titles but give models only descriptions, so "use Magic Prompt" didn't reach `luw_edit_image`.
- A job that finishes with no output now says so (status `empty`) instead of a bare "finished"; Segment AI adds what to try when a prompt matched nothing.
- Hosted `luw_upload_file` describes what it accepts there (data: URIs), instead of advertising local paths and URLs it refuses. Style examples use valid names ("Japandi" isn't one; use Japanese Design + Scandinavian).
- Resources: `luw://account` (credit balance), `luw://history/{app}` (the 10 most recently updated projects in a Luw.ai app with their latest results, from the web app's paged listing), `luw://projects/{id}` (a project's items, with the real file behind each video, 3D or SVG thumbnail), `luw://catalog/{kind}` (the `luw_list_options` catalogs with previews) and `luw://guide` (every tool and its cost, built from the tool descriptions). Users attach them as context, e.g. `@luw:luw://account` in Claude Code.
- ChatGPT plugin directory: photos a user attaches in ChatGPT reach the generation tools and ArchiGPT through an `image_file` field (`_meta["openai/fileParams"]`, hosted server only); its download link becomes the image. `luw_archigpt` no longer takes `history` (the directories forbid asking for prior turns); each call is a standalone question. `luw_run_model`, `luw_personas` and `luw_projects` are local-only, since the directories reject generic executors and tools that pick an operation from an argument; hosted clients read projects through the `luw://projects` resources. The hosted server lists 21 tools. The plugin package lives in `plugins/chatgpt/`. `luw_image_tools` is split into `luw_upscale_image`, `luw_expand_image`, `luw_remove_furniture` and `luw_vectorize_image`: the ChatGPT scan rejects a tool that picks its operation from an argument.
- Result viewer (MCP Apps, hosted server): ChatGPT shows neither images a tool returns nor image links the model writes, so generation results and `luw_get_result` now open in an in-conversation viewer: a before/after slider when there is an input photo (like the comparison on luw.ai), a tiled preview for textures, a player for videos, a card for 3D models, and an "Open full size" link. Results carry their input as `source` and textures `tile: true`; the viewer may only load Luw.ai CDN media.
- Hosted endpoint accepts clients that announce an MCP protocol version newer than the SDK knows (ChatGPT sends `2026-07-28`) instead of rejecting them with a 400; the server answers with the latest version it supports.
- README: the hosted server with sign-in is now the default setup; the one-click Cursor and VS Code buttons add it without a key (replacing 0.1.1's hosted Cursor link with a key header).

## 0.1.1

Distribution metadata only; the tools are unchanged.

- Gemini CLI extension (`gemini-extension.json`): `gemini extensions install https://github.com/Luvi-io/luw-mcp` prompts for the API key and keeps it in the system keychain.
- Claude Code plugin (`plugins/luw/`) and marketplace (`.claude-plugin/marketplace.json`): `claude plugin marketplace add Luvi-io/luw-mcp`, then `claude plugin install luw@luw-ai`.
- MCP Registry entry now carries an icon. The server's own icon URL now returns a PNG, matching its declared `mimeType`.
- README: Add to Kiro link, hosted-server link for Cursor, Devin Desktop config path for Windsurf.
- `glama.json` so the Glama listing can be claimed.

## 0.1.0

First release of the official Luw.ai MCP server.

- 14 generation tools: interior, exterior, sketch-to-render, render, prompt editing, Magic Wand, landscape, image tools (upscale, expand, remove furniture, vectorize), background, segmentation, text-to-image/SVG, patterns, video, image-to-3D.
- ArchiGPT chat; personas, projects and enterprise team management (team is opt-in via `LUW_TOOLSETS`).
- Image arguments accept URLs, local paths and `data:` URIs, with automatic temporary upload.
- Bounded waits with progress notifications and `luw_get_result` for long jobs; inline result previews (resized through the Luw.ai CDN); optional download via `LUW_OUTPUT_DIR`.
- Every `/generate` call carries an `Idempotency-Key`, so retries after network errors never charge twice.
- Persona listing is paginated and summarized (server-side paging per profession).
- Distribution: zero-dependency npm bundle (`npx -y @luw-ai/mcp`), Claude Desktop extension (`luw.mcpb`), stateless Streamable HTTP mode for hosting (`--http`, Docker, Heroku), MCP Registry metadata.
