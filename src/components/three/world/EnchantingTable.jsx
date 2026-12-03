import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LANTERNS, groundHeightAt } from "./Sando.jsx";
import { compileScene } from "./Walker.jsx";
import { WORLD } from "./WorldEnvironment.jsx";
import { coverWithSnow } from "./snow.js";
import { mulberry32 } from "./rng.js";

// An enchanting table, Minecraft style, on the verge to the right of the path:
// an obsidian table under a red cloth with a gem in each corner, an open book
// floating above it that turns to the walker as it passes and leafs through its
// pages, and bookshelves round it at a block's distance, the way the game
// wants them — a U open towards the camera. Glyphs drift from the shelves into
// the book.
//
// It belongs to the Verzauberungen section. WorldScene works out from the page
// layout where it has to stand for the camera to see it in the margin beside
// that section's content sheet (spotRef.current.z); this file only knows how
// to stand there.
//
// Blocks at the walker's pixel scale (its 16 px = 0.9375 m), and every texture
// a small pixel image painted below in code. Six draw calls while it is in
// view (shelves, table, the book's two halves, glyphs, shadow; seven while a
// page turns) and none otherwise.

const PX = 0.9375 / 16; // one texel at the walker's scale
const B = 16 * PX; // one block
const TABLE_H = 12 * PX; // the table is three quarters of a block tall
const BOOK_Y = TABLE_H + 0.46; // the book's middle, above the ground
const WATCH = 18; // metres: closer than this the book turns to the walker

export const ENCHANT = {
  x: 7, // metres right of the centreline: beyond the lanterns, in the tree rank
  half: 2.5 * B, // half the ring's footprint
};

// The ring keeps clear of the stone lanterns on its side of the path and of
// the garden stones round them: a spot too close slides along the path to the
// nearer end of the gap (the lanterns on one side stand 32 m apart).
const LANTERN_GAP = ENCHANT.half + 2.3;
export function enchantingZ(z) {
  for (const L of LANTERNS) {
    if (L.x < 0) continue;
    const d = z - L.z;
    if (Math.abs(d) < LANTERN_GAP) return L.z + (d >= 0 ? LANTERN_GAP : -LANTERN_GAP);
  }
  return z;
}

// Trees standing in the ring, or just in front of it where they would hide it
// from the camera, are left out of the forest (see WorldScene's Forest).
export function inEnchantClearing(spotZ, x, z) {
  return Math.abs(x - ENCHANT.x) < ENCHANT.half + 1.3 && z > spotZ - ENCHANT.half - 1.3 && z < spotZ + ENCHANT.half + 3.2;
}

// [x, z, stacked] in blocks from the table. The camera comes from +z, so the
// ring is open there; the side towards the path stays low.
const SHELVES = [
  [-2, -2, 2],
  [-1, -2, 2],
  [0, -2, 2],
  [1, -2, 2],
  [2, -2, 2],
  [-2, -1, 2],
  [-2, 0, 1],
  [2, -1, 2],
  [2, 0, 2],
  [2, 1, 1],
];

const smoothstep = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const wrapAngle = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

// ---------------------------------------------------------------- textures
const ATLAS = 64; // texels, four 16 px tiles a side
// where things are in the atlas, in texels [x0, y0, x1, y1] from its top left
const RECT = {
  books: [
    [0, 0, 16, 16],
    [16, 0, 32, 16],
    [32, 0, 48, 16],
  ],
  planks: [48, 0, 64, 16],
  tableSide: [0, 16, 16, 28], // 12 rows: the table is 12 px tall
  tableTop: [16, 16, 32, 32],
  obsidian: [32, 16, 48, 32],
  cover: [48, 16, 54, 26], // 6 × 10
  coverEdgeV: [48, 16, 49, 26],
  coverEdgeH: [48, 16, 54, 17],
  page: [0, 32, 5, 40], // 5 × 8
  pageEdgeV: [16, 32, 17, 40],
  pageEdgeH: [16, 32, 21, 33],
};

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const shade = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

const WOOD = rgb("#9b7346");
const CASE_BACK = rgb("#2b1d13");
const GILT = rgb("#dcb455");
const BOOK_COLOURS = ["#8e2b2b", "#2f4c86", "#2f6a40", "#76482a", "#5a397a", "#2b6a6a", "#a8842e", "#6b2438", "#4b5566", "#9a5a2a"].map(rgb);
const CLOTH = rgb("#a8222e");
const CLOTH_DARK = rgb("#681420");
const GEM = rgb("#43cfc4");
const GEM_LIGHT = rgb("#c8fff7");
const GEM_DARK = rgb("#1f8781");
const OBSIDIAN = [rgb("#1b1225"), rgb("#22172f"), rgb("#2d1f3f"), rgb("#47325f")];
const LEATHER = rgb("#6d2f1c");
const PAPER = rgb("#efe4c6");
const INK = rgb("#7d6b52");

function paintAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(ATLAS, ATLAS);
  const put = (x, y, c) => {
    const i = (y * ATLAS + x) * 4;
    img.data[i] = c[0];
    img.data[i + 1] = c[1];
    img.data[i + 2] = c[2];
    img.data[i + 3] = 255;
  };
  const rnd = mulberry32(1909);
  const jitter = (c, k = 1, amt = 0.12) => shade(c, k * (1 - amt / 2 + rnd() * amt));
  const obsidian = () => {
    const r = rnd();
    return OBSIDIAN[r < 0.06 ? 3 : r < 0.3 ? 2 : r < 0.62 ? 1 : 0];
  };

  // --- bookshelves, three arrangements: a case of planks (top, middle and
  // bottom boards, a post each side) holding two rows of books
  RECT.books.forEach(([ox, oy]) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const board = y <= 1 || y === 7 || y === 8 || y >= 14;
        if (!board && x !== 0 && x !== 15) continue;
        const k = !board ? (x === 0 ? 0.9 : 0.72) : y === 0 || y === 7 || y === 14 ? 1.08 : y === 15 ? 0.66 : 0.82;
        put(ox + x, oy + y, jitter(WOOD, k));
      }
    }
    for (const bottom of [6, 13]) {
      let x = 1;
      while (x < 15) {
        if (rnd() < 0.08) {
          for (let j = 0; j < 5; j++) put(ox + x, oy + bottom - j, CASE_BACK);
          x++;
          continue;
        }
        const w = Math.min(15 - x, rnd() < 0.55 ? 2 : rnd() < 0.6 ? 1 : 3);
        const h = 5 - (rnd() < 0.35 ? 1 : 0) - (rnd() < 0.12 ? 1 : 0);
        const c = BOOK_COLOURS[Math.floor(rnd() * BOOK_COLOURS.length)];
        const band = rnd() < 0.45 ? 1 + Math.floor(rnd() * (h - 2)) : -1; // a gilt band across the spine
        for (let i = 0; i < w; i++) {
          for (let j = 0; j < 5; j++) {
            if (j >= h) {
              put(ox + x + i, oy + bottom - j, CASE_BACK);
              continue;
            }
            const k = j === h - 1 ? 1.25 : w > 1 && i === 0 ? 1.12 : w > 1 && i === w - 1 ? 0.8 : 1;
            put(ox + x + i, oy + bottom - j, j === band ? shade(GILT, k * 0.9) : jitter(c, k, 0.1));
          }
        }
        x += w;
      }
    }
  });

  // --- planks: the shelves' tops and bottoms
  {
    const [ox, oy] = RECT.planks;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(ox + x, oy + y, jitter(WOOD, y % 4 === 3 ? 0.68 : 1, 0.16));
    for (let p = 0; p < 4; p++) {
      const x = Math.floor(rnd() * 16);
      for (let y = p * 4; y < p * 4 + 3; y++) put(ox + x, oy + y, shade(WOOD, 0.7));
    }
  }

  // --- table sides: the cloth folds over the edge, an embroidered hem with a
  // short fringe, obsidian below
  {
    const [ox, oy] = RECT.tableSide;
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 16; x++) {
        let c;
        if (y === 0) c = jitter(CLOTH, 1.15, 0.06);
        else if (y < 3) c = jitter(CLOTH, 0.95, 0.1);
        else if (y === 3) c = x % 4 === 1 ? GILT : CLOTH_DARK;
        else if (y === 4) c = x % 2 === 0 ? CLOTH_DARK : obsidian();
        else c = obsidian();
        put(ox + x, oy + y, c);
      }
    }
  }

  // --- table top: red cloth with a darker border and a diamond worked into
  // the middle, a gem set in each corner
  {
    const [ox, oy] = RECT.tableTop;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const edge = x === 0 || y === 0 || x === 15 || y === 15;
        const d = Math.round(Math.abs(x - 7.5) + Math.abs(y - 7.5));
        let c = edge ? CLOTH_DARK : jitter(CLOTH, 1, 0.12);
        if (!edge && d === 5) c = shade(CLOTH, 0.7);
        if (!edge && d === 1) c = GILT;
        put(ox + x, oy + y, c);
      }
    }
    for (const [gx, gy] of [
      [1, 1],
      [13, 1],
      [1, 13],
      [13, 13],
    ]) {
      put(ox + gx, oy + gy, GEM_LIGHT);
      put(ox + gx + 1, oy + gy, GEM);
      put(ox + gx, oy + gy + 1, GEM);
      put(ox + gx + 1, oy + gy + 1, GEM_DARK);
    }
  }

  // --- the table's underside
  {
    const [ox, oy] = RECT.obsidian;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(ox + x, oy + y, obsidian());
  }

  // --- the book: leather cover with gilt corners, pages with lines of writing
  {
    const [ox, oy] = RECT.cover;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 6; x++) {
        const edge = x === 0 || y === 0 || x === 5 || y === 9;
        const corner = (x === 1 || x === 4) && (y === 1 || y === 8);
        put(ox + x, oy + y, corner ? GILT : jitter(LEATHER, edge ? 0.72 : 1, 0.14));
      }
    }
    put(ox + 2, oy + 4, GILT);
    put(ox + 3, oy + 5, GILT);
  }
  {
    const [ox, oy] = RECT.page;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) put(ox + x, oy + y, jitter(PAPER, 1, 0.05));
    for (const y of [1, 3, 5, 6]) {
      const from = rnd() < 0.5 ? 0 : 1;
      const to = Math.min(5, from + 2 + Math.floor(rnd() * 3));
      for (let x = from; x < to; x++) put(ox + x, oy + y, jitter(INK, 1, 0.2));
    }
  }
  {
    const [ox, oy] = RECT.pageEdgeH;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) put(ox + x, oy + y, shade(PAPER, (x + y) % 2 ? 0.86 : 0.94));
  }

  ctx.putImageData(img, 0, 0);
  return pixelTexture(canvas);
}

function pixelTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Runes of our own for the drifting glyphs (5 × 7, loosely after old runic
// letters), pale with a dark violet rim so they read on snow as on blossom.
const RUNES = [
  ["#.#.#", ".###.", "..#..", "..#..", "..#..", "..#..", "..#.."],
  ["..#..", ".#.#.", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  ["#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#", "#####"],
  ["..#..", "..#..", "#.#.#", ".###.", "..#..", ".#.#.", "#...#"],
  ["..#..", ".###.", "#.#.#", "..#..", "..#..", "..#..", "..#.."],
  ["...#.", "..#..", ".#...", "#####", "...#.", "..#..", ".#..."],
  [".###.", "#...#", "#.#.#", "#...#", ".###.", "..#..", "#####"],
  ["#.#.#", "#.#.#", ".###.", "..#..", "..#..", ".###.", "#.#.#"],
];
const GLYPH_COLS = 4;
const GLYPH_ROWS = 2;
const CELL = 9; // texels: a rune with its rim

function paintGlyphs() {
  const canvas = document.createElement("canvas");
  canvas.width = GLYPH_COLS * CELL;
  canvas.height = GLYPH_ROWS * CELL;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(canvas.width, canvas.height);
  const set = (x, y, c) => {
    const i = (y * canvas.width + x) * 4;
    img.data.set(c, i);
  };
  RUNES.forEach((rune, n) => {
    const ox = (n % GLYPH_COLS) * CELL + 2;
    const oy = Math.floor(n / GLYPH_COLS) * CELL + 1;
    const on = (x, y) => rune[y]?.[x] === "#";
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 5; x++) {
        if (on(x, y)) set(ox + x, oy + y, [246, 238, 255, 255]);
        else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) set(ox + x, oy + y, [64, 34, 112, 225]);
      }
    }
  });
  ctx.putImageData(img, 0, 0);
  return pixelTexture(canvas);
}

// ---------------------------------------------------------------- geometry
// A box w × h × d (metres) centred on `at`, each face showing a rectangle of
// the atlas (RECT); the image stands upright on the four sides.
const FACES = ["px", "nx", "py", "ny", "pz", "nz"];
function texturedBox([w, h, d], at, faces) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const e = 0.02; // keep off the neighbouring texels
  FACES.forEach((name, f) => {
    const r = faces[name] ?? faces.side;
    for (let i = f * 4; i < f * 4 + 4; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, (r[0] + e + u * (r[2] - r[0] - 2 * e)) / ATLAS, 1 - (r[1] + e + (1 - v) * (r[3] - r[1] - 2 * e)) / ATLAS);
    }
  });
  geo.translate(...at);
  return geo;
}

// Soft shadows on the ground, painted once into a texture laid over the terrain:
// dark at the foot of every block, and the shape each stack throws away from
// the sun, the way the lanterns' shadows fall.
const sun = new THREE.Vector3(...WORLD.sunDir).normalize();
const SUN_FLAT = Math.hypot(sun.x, sun.z);
const SHADOW_DIR = [-sun.x / SUN_FLAT, -sun.z / SUN_FLAT];
const SHADOW_STRETCH = SUN_FLAT / sun.y; // metres of shadow per metre of height
const DECAL = { size: 8, cx: 0.9, cz: -0.9, res: 128 };

// does the ray from ground point (x, z) towards the sun pass through the column?
function inCastShadow(x, z, c) {
  let t0 = 0;
  let t1 = c.h * SHADOW_STRETCH;
  for (let axis = 0; axis < 2; axis++) {
    const p = axis ? z : x;
    const d = -SHADOW_DIR[axis];
    const lo = (axis ? c.z : c.x) - c.r;
    const hi = (axis ? c.z : c.x) + c.r;
    if (Math.abs(d) < 1e-6) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const ta = (lo - p) / d;
    const tb = (hi - p) / d;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
    if (t0 > t1) return false;
  }
  return true;
}

function blur(mask, res) {
  const tmp = new Float32Array(mask.length);
  const R = 2;
  for (let pass = 0; pass < 2; pass++) {
    for (const [src, dst, horizontal] of [
      [mask, tmp, true],
      [tmp, mask, false],
    ]) {
      for (let j = 0; j < res; j++) {
        for (let i = 0; i < res; i++) {
          let sum = 0;
          for (let k = -R; k <= R; k++) {
            const ii = horizontal ? Math.min(res - 1, Math.max(0, i + k)) : i;
            const jj = horizontal ? j : Math.min(res - 1, Math.max(0, j + k));
            sum += src[jj * res + ii];
          }
          dst[j * res + i] = sum / (2 * R + 1);
        }
      }
    }
  }
}

function shadowTexture(columns) {
  const { size, cx, cz, res } = DECAL;
  const mask = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const x = cx + ((i + 0.5) / res - 0.5) * size;
      const z = cz + ((j + 0.5) / res - 0.5) * size;
      let a = 0;
      for (const c of columns) {
        const d = Math.hypot(Math.max(Math.abs(x - c.x) - c.r, 0), Math.max(Math.abs(z - c.z) - c.r, 0));
        a = Math.max(a, 0.5 * (1 - smoothstep(d, 0, 0.32)));
        if (a < 0.3 && inCastShadow(x, z, c)) a = 0.3;
      }
      mask[j * res + i] = a;
    }
  }
  blur(mask, res);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = res;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(res, res);
  for (let i = 0; i < mask.length; i++) img.data.set([26, 30, 36, Math.round(mask[i] * 255)], i * 4);
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ---------------------------------------------------------------- glyphs
// One Points draw: each glyph flies from a point on a shelf to the book on a
// little arc, again and again, all worked out in the vertex shader from its
// start, its own rhythm and the time — nothing to update but three uniforms.
const glyphVertex = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTarget;
  uniform float uScale;
  uniform float uSize;
  attribute vec4 aSeed; // phase, rate, glyph, swirl
  varying float vAlpha;
  varying float vGlyph;
  #include <fog_pars_vertex>
  void main() {
    float life = fract(uTime * aSeed.y + aSeed.x);
    float k = 1.0 - pow(1.0 - life, 2.2); // quick off the shelf, slowing into the book
    float arc = sin(life * 3.14159);
    vec3 p = mix(position, uTarget, k);
    p.y += arc * 0.35;
    float a = aSeed.w + life * 5.0;
    p.xz += vec2(cos(a), sin(a)) * 0.1 * arc;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = uSize * (1.0 - 0.5 * k) * uScale / max(0.1, -mvPosition.z);
    vAlpha = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.75, 1.0, life));
    vGlyph = aSeed.z;
    #include <fog_vertex>
  }
`;

const glyphFragment = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying float vGlyph;
  #include <fog_pars_fragment>
  void main() {
    float g = floor(vGlyph + 0.5);
    vec2 cell = vec2(mod(g, ${GLYPH_COLS}.0), floor(g / ${GLYPH_COLS}.0));
    vec2 uv = vec2((cell.x + gl_PointCoord.x) / ${GLYPH_COLS}.0, 1.0 - (cell.y + gl_PointCoord.y) / ${GLYPH_ROWS}.0);
    vec4 c = texture2D(uMap, uv);
    float alpha = c.a * vAlpha;
    if (alpha < 0.03) discard;
    gl_FragColor = vec4(c.rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

function createGlyphs(count, texture, rnd) {
  const start = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // a point on the face of a shelf that looks at the table
    const [sx, sz, stack] = SHELVES[Math.floor(rnd() * SHELVES.length)];
    const along = (rnd() - 0.5) * 0.8 * B;
    const y = (0.15 + rnd() * (stack - 0.3)) * B;
    if (Math.abs(sx) === 2 && sz !== -2) start.set([sx * B - Math.sign(sx) * 0.55 * B, y, sz * B + along], i * 3);
    else start.set([sx * B + along, y, sz * B + 0.55 * B], i * 3);
    seed.set([rnd(), 1 / (1.8 + rnd() * 1.6), Math.floor(rnd() * RUNES.length), rnd() * Math.PI * 2], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(start, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  // they fly about in the shader: cull by the whole setup, not their start points
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3.6);

  // merge() would clone the texture, so it goes in afterwards
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  Object.assign(uniforms, {
    uTime: { value: 0 },
    uTarget: { value: new THREE.Vector3(0, BOOK_Y, 0) },
    uScale: { value: 500 },
    uSize: { value: 0.15 },
    uMap: { value: texture },
  });
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: glyphVertex,
    fragmentShader: glyphFragment,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  return new THREE.Points(geometry, material);
}

// ---------------------------------------------------------------- the setup
function createSetup(lite) {
  const atlas = paintAtlas();
  const glyphTexture = paintGlyphs();
  const rnd = mulberry32(31);

  const mats = {
    // snow settles on the shelves; only a dusting on the cloth, so it stays red
    shelf: coverWithSnow(new THREE.MeshLambertMaterial({ map: atlas })),
    table: coverWithSnow(new THREE.MeshLambertMaterial({ map: atlas }), 0.35),
    book: new THREE.MeshLambertMaterial({ map: atlas }),
  };

  // --- bookshelves, one mesh
  const boxes = [];
  for (const [x, z, stack] of SHELVES) {
    for (let level = 0; level < stack; level++) {
      const books = () => RECT.books[Math.floor(rnd() * RECT.books.length)];
      boxes.push(
        texturedBox([B, B, B], [x * B, (level + 0.5) * B, z * B], {
          px: books(),
          nx: books(),
          pz: books(),
          nz: books(),
          py: RECT.planks,
          ny: RECT.planks,
        })
      );
    }
  }
  const shelves = new THREE.Mesh(mergeGeometries(boxes, false), mats.shelf);
  boxes.forEach((g) => g.dispose());

  const table = new THREE.Mesh(
    texturedBox([B, TABLE_H, B], [0, TABLE_H / 2, 0], { side: RECT.tableSide, py: RECT.tableTop, ny: RECT.obsidian }),
    mats.table
  );

  // --- the book: two halves (cover and pages) hinged at the spine, which
  // stands upright; the pages face the reader at +z. The right half is the
  // left one turned over, so both share one geometry. And one loose page.
  const cover = texturedBox([6 * PX, 10 * PX, 0.25 * PX], [-3 * PX, 0, -0.125 * PX], {
    side: RECT.coverEdgeV,
    py: RECT.coverEdgeH,
    ny: RECT.coverEdgeH,
    pz: RECT.cover,
    nz: RECT.cover,
  });
  const pages = texturedBox([5 * PX, 8 * PX, PX], [-2.8 * PX, 0, 0.5 * PX], {
    side: RECT.pageEdgeV,
    py: RECT.pageEdgeH,
    ny: RECT.pageEdgeH,
    pz: RECT.page,
    nz: RECT.page,
  });
  const halfGeo = mergeGeometries([cover, pages], false);
  cover.dispose();
  pages.dispose();
  const pageGeo = texturedBox([5 * PX, 8 * PX, 0.12 * PX], [2.8 * PX, 0, 0], {
    side: RECT.pageEdgeV,
    py: RECT.pageEdgeH,
    ny: RECT.pageEdgeH,
    pz: RECT.page,
    nz: RECT.page,
  });

  const leftHalf = new THREE.Mesh(halfGeo, mats.book);
  const rightHalf = new THREE.Mesh(halfGeo, mats.book);
  rightHalf.rotation.z = Math.PI;
  const left = new THREE.Group();
  const right = new THREE.Group();
  left.add(leftHalf);
  right.add(rightHalf);
  const page = new THREE.Mesh(pageGeo, mats.book);
  const flip = new THREE.Group();
  flip.add(page);
  flip.visible = false;
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.42; // leaning back, like a book on a reading stand
  tilt.add(left, right, flip);
  const book = new THREE.Group();
  book.position.y = BOOK_Y;
  book.add(tilt);

  const glyphs = createGlyphs(lite ? 22 : 44, glyphTexture, rnd);

  // --- shadow on the ground
  const columns = SHELVES.map(([x, z, stack]) => ({ x: x * B, z: z * B, r: B / 2, h: stack * B }));
  columns.push({ x: 0, z: 0, r: B / 2, h: TABLE_H });
  const shadowMap = shadowTexture(columns);
  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(DECAL.size, DECAL.size, 16, 16).rotateX(-Math.PI / 2).translate(DECAL.cx, 0, DECAL.cz),
    new THREE.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const group = new THREE.Group();
  group.visible = false;
  group.add(decal, shelves, table, book, glyphs);

  return {
    group,
    shelves,
    table,
    book,
    left,
    right,
    flip,
    page,
    glyphs,
    decal,
    mats,
    geometries: [shelves.geometry, table.geometry, halfGeo, pageGeo, glyphs.geometry, decal.geometry],
    textures: [atlas, glyphTexture, shadowMap],
  };
}

function disposeSetup(s) {
  Object.values(s.mats).forEach((m) => m.dispose());
  s.glyphs.material.dispose();
  s.decal.material.dispose();
  s.geometries.forEach((g) => g.dispose());
  s.textures.forEach((t) => t.dispose());
}

// Stands the setup at z: level with the lowest ground under the ring (the
// blocks sink a hair into the rest), its shadow laid over the terrain.
function place(s, z) {
  const x = ENCHANT.x;
  let base = Infinity;
  for (let i = -5; i <= 5; i++) {
    for (let k = -5; k <= 5; k++) base = Math.min(base, groundHeightAt(x + i * 0.5 * B, z + k * 0.5 * B));
  }
  base -= 0.01;
  s.group.position.set(x, base, z);
  const pos = s.decal.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeightAt(x + pos.getX(i), z + pos.getZ(i)) - base + 0.012);
  pos.needsUpdate = true;
  s.decal.geometry.computeBoundingSphere();
}

const FLIP_EVERY = 2.6; // s between pages
const FLIP_TIME = 0.8; // s a page takes to turn over
const PAGE_Z = 1.06 * PX; // the loose page lies just on the pages

export default function EnchantingTable({ spotRef, camZRef, walkerRef, lite = false }) {
  const { gl, scene, camera } = useThree();
  const setup = useMemo(() => createSetup(lite), [lite]);
  const state = useRef({ placedZ: NaN, yaw: 0 });

  useEffect(() => () => disposeSetup(setup), [setup]);

  // compile its shaders and upload its textures now, not the moment it first
  // comes into view
  useEffect(() => {
    const { group, flip } = setup;
    const was = group.visible;
    group.visible = flip.visible = true;
    try {
      compileScene(gl, scene, camera);
      setup.textures.forEach((t) => gl.initTexture(t));
    } catch {
      // only a head start
    } finally {
      group.visible = was;
      flip.visible = false;
    }
  }, [setup, gl, scene, camera]);

  useFrame((frame, rawDelta) => {
    const s = state.current;
    const { group, book, left, right, flip, page, glyphs } = setup;
    const z = spotRef.current.z;
    const camZ = camZRef.current;
    // only near the camera: in the fog further on it is nothing but draw calls
    const show = Number.isFinite(z) && camZ - z > -8 && camZ - z < 95;
    if (group.visible !== show) group.visible = show;
    if (!show) return;
    if (!(Math.abs(z - s.placedZ) < 0.002)) {
      place(setup, z);
      s.placedZ = z;
    }
    const dt = Math.min(rawDelta, 0.1);
    const t = frame.clock.elapsedTime;

    // --- the book bobs, and turns to the walker while it is near (as the
    // game's book turns to the nearest player); otherwise it slowly spins
    book.position.y = BOOK_Y + Math.sin(t * 1.5) * 0.045;
    const w = walkerRef?.current;
    const dx = w && w.fade > 0 ? w.x - ENCHANT.x : 0;
    const dz = w && w.fade > 0 ? w.z - z : 0;
    const far = dx * dx + dz * dz;
    if (far > 0 && far < WATCH * WATCH) {
      const target = Math.atan2(dx, dz) + Math.sin(t * 0.6) * 0.12;
      s.yaw += wrapAngle(target - s.yaw) * (1 - Math.exp(-1.8 * dt));
    } else {
      s.yaw += 0.3 * dt;
    }
    book.rotation.y = s.yaw;

    // --- the covers breathe open and shut a little, and every few seconds a
    // page turns over from right to left
    const open = 0.36 + Math.sin(t * 1.8) * 0.06;
    left.rotation.y = open;
    right.rotation.y = -open;
    const u = (t % FLIP_EVERY) / FLIP_TIME;
    flip.visible = u < 1;
    if (u < 1) {
      const e = smoothstep(u, 0, 1);
      flip.rotation.y = lerp(-open, -(Math.PI - open), e);
      page.position.z = lerp(PAGE_Z, -PAGE_Z, e);
    }

    // --- glyphs: home in on the book; sized for the camera's current lens
    const uniforms = glyphs.material.uniforms;
    uniforms.uTime.value = t;
    uniforms.uTarget.value.set(0, book.position.y, 0);
    uniforms.uScale.value = gl.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  });

  return <primitive object={setup.group} />;
}
