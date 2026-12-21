import jpeg from "jpeg-js";

// Many pictures as one picture the model looks at: a grid of tiles, each marked with its label in its corner, as
// luw.ai's own assistant looks at designs (luwi2 lib/agent/project/pack.ts sheetOf, the same tiles and grid). One
// picture a call however many it holds: clients take few pictures in a message and in a conversation (claude.ai 20 a
// message, the Claude API 100 or 600 a conversation, every tool result's among them), and a sheet of 24 is about as
// dear as one photo.

export const TILE = { w: 256, h: 192, cols: 6 } as const;

export type Tile = { width: number; height: number; data: Uint8Array } | null;

/** A small JPEG copy read into pixels; null for one that can't be read (its tile is left grey). */
export function readTile(data: Uint8Array): Tile {
  try {
    const t = jpeg.decode(data, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 4, maxMemoryUsageInMB: 64 });
    return t.width && t.height ? t : null;
  } catch {
    return null;
  }
}

/** The sheet as a JPEG: tiles left to right, top to bottom, six to a row. */
export function sheetOf(tiles: Tile[], labels: string[]): Buffer {
  const { w, h } = TILE;
  const cols = Math.max(1, Math.min(TILE.cols, tiles.length));
  const W = cols * w;
  const H = Math.max(1, Math.ceil(tiles.length / cols)) * h;
  const px = new Uint8Array(W * H * 4).fill(255);
  tiles.forEach((t, i) => {
    const x0 = (i % cols) * w;
    const y0 = Math.floor(i / cols) * h;
    paste(px, W, t, x0 + 2, y0 + 2, w - 4, h - 4);
    label(px, W, x0 + 6, y0 + 6, labels[i] ?? "");
  });
  return Buffer.from(jpeg.encode({ data: px, width: W, height: H }, 85).data);
}

/** A tile filling its place, cut to it from the middle as a cover photo is. */
function paste(px: Uint8Array, W: number, t: Tile, x0: number, y0: number, aw: number, ah: number) {
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const di = ((y0 + y) * W + x0 + x) * 4;
      if (!t) {
        px[di] = px[di + 1] = px[di + 2] = 0xe5;
        continue;
      }
      const s = Math.max(aw / t.width, ah / t.height);
      const sx = Math.min(t.width - 1, Math.floor((x + 0.5) / s + (t.width - aw / s) / 2));
      const sy = Math.min(t.height - 1, Math.floor((y + 0.5) / s + (t.height - ah / s) / 2));
      const si = (sy * t.width + sx) * 4;
      px[di] = t.data[si]!;
      px[di + 1] = t.data[si + 1]!;
      px[di + 2] = t.data[si + 2]!;
    }
  }
}

// 5×7 letters for what a label holds: a design's number, or a project picture's id (p123).
const GLYPHS: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  p: ["00000", "00000", "11110", "10001", "11110", "10000", "10000"],
};
const S = 3; // a glyph's dot, in pixels
const PAD = 5;

/** White letters on a dark box in a tile's corner. */
function label(px: Uint8Array, W: number, x0: number, y0: number, text: string) {
  const chars = [...text].filter((c) => GLYPHS[c]).slice(0, 8);
  if (!chars.length) return;
  const bw = chars.length * 6 * S - S + 2 * PAD;
  const bh = 7 * S + 2 * PAD;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const di = ((y0 + y) * W + x0 + x) * 4;
      px[di] = Math.round(px[di]! * 0.22);
      px[di + 1] = Math.round(px[di + 1]! * 0.22);
      px[di + 2] = Math.round(px[di + 2]! * 0.22);
    }
  }
  chars.forEach((c, k) =>
    GLYPHS[c]!.forEach((row, gy) =>
      [...row].forEach((bit, gx) => {
        if (bit !== "1") return;
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const di = ((y0 + PAD + gy * S + y) * W + x0 + PAD + k * 6 * S + gx * S + x) * 4;
            px[di] = px[di + 1] = px[di + 2] = 255;
          }
        }
      }),
    ),
  );
}
