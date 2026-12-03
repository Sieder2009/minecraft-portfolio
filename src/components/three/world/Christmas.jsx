import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CHRISTMAS } from "../../../lib/season.js";
import { mulberry32 } from "./rng.js";
import { groundHeightAt } from "./Sando.jsx";
import { compileScene, makeShadow } from "./Walker.jsx";
import { WINTER, coverWithSnow } from "./snow.js";

// Christmas in the winter world, from 1 December to Epiphany (CHRISTMAS, see
// lib/season.js). A spruce stands beside the first torii, built the Minecraft
// way: tiers of leaf blocks with snow on top, coloured lights that glow and
// fade slowly, baubles, a star and presents underneath. And now and then
// Santa's sleigh crosses the sky behind the page.
//
// Plain boxes and small pixel textures drawn in code, nothing loaded. The
// tree is six draw calls (none once the camera is past it); the sleigh four
// while it flies, none in between.

const smoothstep = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

// ?santa=now sends the sleigh off as soon as the intro is over
const SANTA_NOW = (() => {
  try {
    return new URLSearchParams(window.location.search).get("santa") === "now";
  } catch {
    return false;
  }
})();

function canvasTexture(width, height, paint, pixel = true) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = texture.minFilter = pixel ? THREE.NearestFilter : THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// a soft round glow, white: tinted by whatever uses it
function glowTexture() {
  return canvasTexture(
    32,
    32,
    (ctx) => {
      const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.35, "rgba(255,255,255,0.6)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 32);
    },
    false
  );
}

const shade = (hex, k) => "#" + new THREE.Color(hex).multiplyScalar(k).getHexString();
const tint = (hex, toward, k) => "#" + new THREE.Color(hex).lerp(new THREE.Color(toward), k).getHexString();

// ===========================================================================
// The tree
// ===========================================================================

const B = 0.45; // one leaf block, in metres: the tree is ten blocks (4.5 m) tall
// radius of each layer of leaves, bottom up, in blocks: four tiers that each
// narrow upwards, the jagged outline of a spruce
const LAYERS = [3.2, 2.3, 1.5, 2.3, 1.2, 1.5, 0.5, 1.2, 0.5];
// On the verge right of the path, a few steps past the gate, in the gap
// between the first cherry trees of the inner and outer rows. In the hero it
// stands right of the copy on the right (its narrow top beside the copy, its
// wide skirt below it); walking through the gate, the camera passes it.
const TREE_X = 9.4;
const TREE_Z = -10;
const STAR_YAW = Math.atan2(-TREE_X, 14.5 - TREE_Z); // the star turns to the hero camera

const LIGHT = 0.1; // size of a light
const LIGHT_COLORS = ["#ff4a3a", "#ffc640", "#4f9dff", "#fff0c8"];
const STAR_CELL = 0.055;

// The decorations share one small texture: spruce bark, wrapping paper with
// ribbon (a side and a top for each), baubles with a glint.
const TILE = 8;
const PRESENTS = [
  ["#b3232b", "#f2c64e"], // red paper, gold ribbon
  ["#2f5fb8", "#f4f2ec"],
  ["#2f7a45", "#d8342c"],
  ["#e3ad3c", "#b3232b"],
  ["#efeee9", "#c8282a"],
  ["#6d42a3", "#efe6cf"],
];
const BAUBLES = ["#c81d2b", "#eab23a", "#2d63cc", "#d6dbe3"];
const BARK_TILE = 0;
const presentTile = (style, top) => 1 + style * 2 + (top ? 1 : 0);
const baubleTile = (i) => 1 + PRESENTS.length * 2 + i;
const ATLAS_TILES = 1 + PRESENTS.length * 2 + BAUBLES.length;

function atlasTexture(rnd) {
  return canvasTexture(TILE * ATLAS_TILES, TILE, (ctx) => {
    const px = (tile, x, y, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(tile * TILE + x, y, 1, 1);
    };
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        // bark: dark furrows running up the log
        const r = rnd();
        const furrow = x === 1 || x === 4 || x === 6;
        px(BARK_TILE, x, y, furrow ? (r < 0.7 ? "#2e2016" : "#3a291c") : r < 0.15 ? "#5e4431" : r < 0.6 ? "#4b3525" : "#432f21");
        // paper with a little printed pattern, a ribbon round each way
        PRESENTS.forEach(([paper, ribbon], s) => {
          const dot = (x + y * 3 + s) % 5 === 0 ? shade(paper, s === 4 ? 0.9 : 1.18) : paper;
          px(presentTile(s, false), x, y, x === 3 || x === 4 ? ribbon : dot);
          px(presentTile(s, true), x, y, x === 3 || x === 4 || y === 3 || y === 4 ? ribbon : dot);
        });
        // baubles: a glint top left, darker towards the bottom right
        BAUBLES.forEach((c, i) => {
          const glint = (x === 2 && (y === 2 || y === 3)) || (x === 3 && y === 2);
          px(baubleTile(i), x, y, glint ? tint(c, "#ffffff", 0.6) : x + y > 10 ? shade(c, 0.72) : c);
        });
      }
    }
  });
}

// a box whose faces each show one tile of the atlas (+x, -x, +y, -y, +z, -z)
function atlasBox([w, h, d], tiles) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let face = 0; face < 6; face++) {
    const tile = typeof tiles === "number" ? tiles : tiles[face];
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setX(i, (tile + 0.01 + uv.getX(i) * 0.98) / ATLAS_TILES);
  }
  return g;
}

// a box in one colour: every corner reads the same texel of the atlas
function texelBox([w, h, d], tile, x, y) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (tile + (x + 0.5) / TILE) / ATLAS_TILES, 1 - (y + 0.5) / TILE);
  return g;
}

// The star: a five-pointed star rasterised onto a grid of little cubes.
function starCells(n = 11) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 1.06 : 0.45;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const h = (n - 1) / 2;
  const filled = new Set();
  const cells = [];
  for (let gy = -h; gy <= h; gy++) {
    for (let gx = -h; gx <= h; gx++) {
      // the star is centred on its body, not on its outline
      if (inside(gx / h, gy / h + 0.1)) {
        filled.add(`${gx},${gy}`);
        cells.push([gx, gy]);
      }
    }
  }
  return cells.map(([gx, gy]) => {
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !filled.has(`${gx + dx},${gy + dy}`));
    const heart = Math.abs(gx) <= 1 && Math.abs(gy) <= 1;
    return { gx, gy, color: heart ? "#fff6c4" : edge ? "#eb9d1e" : "#ffd23f" };
  });
}

function createTree() {
  const rnd = mulberry32(1225);
  const ground = groundHeightAt(TREE_X, TREE_Z);
  const group = new THREE.Group();
  group.position.set(TREE_X, ground - 0.02, TREE_Z);
  const disposables = [];
  const track = (x) => (disposables.push(x), x);

  // --- leaf blocks
  const key = (i, y, k) => `${i},${y},${k}`;
  const cells = new Set();
  const leaves = [];
  LAYERS.forEach((r, j) => {
    const n = Math.floor(r);
    for (let i = -n; i <= n; i++) {
      for (let k = -n; k <= n; k++) {
        if (i * i + k * k > r * r) continue;
        leaves.push([i, j + 1, k]);
        cells.add(key(i, j + 1, k));
      }
    }
  });
  const leafTexture = track(
    canvasTexture(TILE, TILE, (ctx) => {
      const greens = ["#18341f", "#21452a", "#2b5635", "#386a40", "#4f8650"];
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const r = rnd();
          ctx.fillStyle = greens[r < 0.16 ? 0 : r < 0.42 ? 1 : r < 0.72 ? 2 : r < 0.92 ? 3 : 4];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    })
  );
  // snow lies on every block's top; the sides stay green
  const leafMaterial = track(coverWithSnow(new THREE.MeshLambertMaterial({ map: leafTexture }), 0.92));
  const leafMesh = new THREE.InstancedMesh(track(new THREE.BoxGeometry(B, B, B)), leafMaterial, leaves.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  leaves.forEach(([i, y, k], n) => {
    leafMesh.setMatrixAt(n, m.makeTranslation(i * B, (y + 0.5) * B, k * B));
    const v = 0.88 + rnd() * 0.2;
    leafMesh.setColorAt(n, c.setRGB(v, v * (0.96 + rnd() * 0.08), v));
  });

  // --- snow on the tiers: a layer on every block with open sky above it,
  // reaching a little past its open sides. (The snow shader whitens the
  // blocks' tops too, but from eye height they are edge-on and never show.)
  if (WINTER) {
    const caps = [];
    for (const [i, y, k] of leaves) {
      if (cells.has(key(i, y + 1, k)) || rnd() < 0.12) continue;
      const lip = (di, dk) => (cells.has(key(i + di, y, k + dk)) ? 0 : 0.03);
      const x0 = i * B - B / 2 - lip(-1, 0);
      const x1 = i * B + B / 2 + lip(1, 0);
      const z0 = k * B - B / 2 - lip(0, -1);
      const z1 = k * B + B / 2 + lip(0, 1);
      const h = 0.05 + rnd() * 0.04;
      caps.push(new THREE.BoxGeometry(x1 - x0, h, z1 - z0).translate((x0 + x1) / 2, (y + 1) * B + h / 2 - 0.01, (z0 + z1) / 2));
    }
    const snowGeometry = track(mergeGeometries(caps));
    caps.forEach((g) => g.dispose());
    // snow on every face, the world's own snow colour and glow (see snow.js)
    group.add(new THREE.Mesh(snowGeometry, track(coverWithSnow(new THREE.MeshLambertMaterial(), 1, -2))));
  }

  // --- where the decorations go: on the leaf blocks' open sides, and under
  // the rims of the tiers
  const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const lights = [];
  const parts = [];
  const atlas = track(atlasTexture(rnd));
  for (const [i, y, k] of leaves) {
    const open = SIDES.filter(([di, dk]) => !cells.has(key(i + di, y, k + dk)));
    for (const [di, dk] of open) {
      if (rnd() > 0.5) continue;
      const along = (rnd() - 0.5) * 0.56 * B;
      const out = B / 2 + LIGHT / 2 - 0.015;
      lights.push({
        position: [i * B + di * out + (di === 0 ? along : 0), (y + 0.5 + (rnd() - 0.6) * 0.5) * B, k * B + dk * out + (dk === 0 ? along : 0)],
        color: new THREE.Color(LIGHT_COLORS[Math.floor(rnd() * LIGHT_COLORS.length)]),
        speed: 0.8 + rnd() * 0.7, // rad/s: each light takes 4–8 s to fade down and up again
        phase: rnd() * Math.PI * 2,
      });
    }
    // a bauble hangs from the rim wherever the tier overhangs open air
    const below = y > 1 ? cells.has(key(i, y - 1, k)) : i === 0 && k === 0;
    if (!below && open.length && rnd() < 0.34) {
      const [di, dk] = open[Math.floor(rnd() * open.length)];
      const size = 0.13 + rnd() * 0.04;
      const x = i * B + di * B * 0.3 + (rnd() - 0.5) * 0.1;
      const z = k * B + dk * B * 0.3 + (rnd() - 0.5) * 0.1;
      const bauble = Math.floor(rnd() * BAUBLES.length);
      parts.push(texelBox([0.05, 0.05, 0.05], baubleTile(1), 4, 4).translate(x, y * B - 0.025, z));
      parts.push(atlasBox([size, size, size], baubleTile(bauble)).translate(x, y * B - 0.05 - size / 2, z));
    }
  }

  // --- trunk and presents
  parts.push(atlasBox([B, B + 0.1, B], BARK_TILE).translate(0, B / 2 - 0.05, 0));
  const GIFTS = [
    // x, z (tree-local, +z faces the gate), width, height, depth, paper, turn
    [-0.55, 1.2, 0.44, 0.34, 0.4, 0, 0.25],
    [0.32, 1.42, 0.32, 0.26, 0.32, 1, -0.35],
    [-1.25, 0.6, 0.34, 0.3, 0.34, 2, 0.6],
    [0.95, 0.85, 0.28, 0.42, 0.28, 4, 0.15],
    [-0.15, 1.8, 0.24, 0.2, 0.24, 3, 0.8],
    [-1.1, 1.45, 0.3, 0.22, 0.38, 5, -0.2],
  ];
  for (const [x, z, w, h, d, style, turn] of GIFTS) {
    const y = groundHeightAt(TREE_X + x, TREE_Z + z) - ground + 0.02;
    const side = presentTile(style, false);
    const top = presentTile(style, true);
    parts.push(atlasBox([w, h, d], [side, side, top, top, side, side]).rotateY(turn).translate(x, y + h / 2, z));
    // the bow: two loops of ribbon
    for (const s of [-1, 1]) {
      parts.push(texelBox([w * 0.3, 0.07, 0.05], top, 3, 3).rotateZ(s * 0.55).translate(s * w * 0.1, h + 0.025, 0).rotateY(turn).translate(x, y, z));
    }
  }
  const decorGeometry = track(mergeGeometries(parts));
  parts.forEach((g) => g.dispose());
  const decor = new THREE.Mesh(decorGeometry, track(new THREE.MeshLambertMaterial({ map: atlas })));

  // --- lights and the star: unlit, so they shine against the dark needles
  const star = starCells();
  const glowMesh = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)), track(new THREE.MeshBasicMaterial()), lights.length + star.length + 1);
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  lights.forEach((l, n) => {
    glowMesh.setMatrixAt(n, m.compose(p.set(...l.position), q.identity(), sc.setScalar(LIGHT)));
    glowMesh.setColorAt(n, l.color);
  });
  const starY = (LAYERS.length + 1) * B + 0.36;
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), STAR_YAW);
  star.forEach(({ gx, gy, color }, n) => {
    p.set(gx * STAR_CELL, starY + gy * STAR_CELL, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), STAR_YAW);
    glowMesh.setMatrixAt(lights.length + n, m.compose(p, q, sc.set(STAR_CELL, STAR_CELL, STAR_CELL * 1.6)));
    glowMesh.setColorAt(lights.length + n, c.set(color));
  });
  // the star's stem, down into the top block
  const stem = lights.length + star.length;
  glowMesh.setMatrixAt(stem, m.compose(p.set(0, starY - 0.3, 0), q.identity(), sc.set(0.06, 0.16, 0.06)));
  glowMesh.setColorAt(stem, c.set("#eb9d1e"));

  // a soft glow round each light (adds light over the dark green; over snow it simply vanishes)
  const haloColors = new Float32Array(lights.length * 4);
  const haloGeometry = track(new THREE.BufferGeometry());
  haloGeometry.setAttribute("position", new THREE.Float32BufferAttribute(lights.flatMap((l) => l.position), 3));
  haloGeometry.setAttribute("color", new THREE.BufferAttribute(haloColors, 4).setUsage(THREE.DynamicDrawUsage));
  const halos = new THREE.Points(
    haloGeometry,
    track(
      new THREE.PointsMaterial({
        size: 1.1,
        map: track(glowTexture()),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );

  // --- a soft shadow on the snow
  const shadow = makeShadow();
  shadow.scale.set(3.4, 1, 3.2);
  shadow.position.set(0.1, 0.035, 0.1);
  disposables.push(shadow.geometry, shadow.material, shadow.material.map);

  track(leafMesh);
  track(glowMesh);
  group.add(leafMesh, decor, glowMesh, halos, shadow);
  return {
    group,
    lights,
    glowMesh,
    haloColors,
    halos,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

const _light = new THREE.Color();

function ChristmasTree() {
  const tree = useMemo(createTree, []);
  useEffect(() => () => tree.dispose(), [tree]);

  useFrame(({ clock, camera }) => {
    // past the gate the tree is behind the camera for the rest of the page
    if (camera.position.z < TREE_Z - 1) return;
    const t = clock.elapsedTime;
    const { lights, glowMesh, haloColors, halos } = tree;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      // each light fades slowly down and up again in its own time: a glow, never a blink
      const k = 0.5 + 0.5 * Math.sin(t * l.speed + l.phase);
      glowMesh.setColorAt(i, _light.copy(l.color).multiplyScalar(0.6 + 0.4 * k));
      haloColors[i * 4] = l.color.r;
      haloColors[i * 4 + 1] = l.color.g;
      haloColors[i * 4 + 2] = l.color.b;
      haloColors[i * 4 + 3] = 0.45 + 0.55 * k;
    }
    glowMesh.instanceColor.needsUpdate = true;
    halos.geometry.attributes.color.needsUpdate = true;
  });

  return <primitive object={tree.group} />;
}

// ===========================================================================
// Santa's sleigh
// ===========================================================================

// It flies a fixed distance ahead of the camera, across the screen from one
// side to the other — far behind the trees by the path, well in front of the
// hills — and keeps its place on screen however the camera moves: the page
// scrolls, the sleigh sails on. Its size is set as a share of the screen,
// whatever the field of view.
const SKY = {
  depth: 60, // metres ahead of the camera
  walkY: 0.5, // NDC height of its flight line while walking down the path
  walkSize: 0.2, // length of the whole team as a share of the screen height
  heroSize: 0.15, // smaller in the hero, where it keeps above the title
  duration: 12.5, // seconds to cross the screen
  first: 7, // seconds after the intro before it first comes by
  every: [32, 44], // seconds from one flight to the next
};
const TEAM_LENGTH = 5.4; // model metres from the back of the sleigh to Rudolph's nose
const GALLOP = Math.PI * 2 * 1.5; // rad/s
const NECK = 0.55; // how far the reindeer's necks lean forward
const SANTA_Y = 0.7; // Santa's seat

const COLORS = {
  red: "#b51d27",
  dark: "#5e0f15",
  gold: "#dcae3e",
  coat: "#c42026",
  fur: "#f3f0e8",
  belt: "#201a18",
  skin: "#e8b08a",
  cheek: "#d9826c",
  eye: "#231c1c",
  mitten: "#2a2420",
  sack: "#8a5a34",
  deer: "#7a5131",
  belly: "#c9a77c",
  muzzle: "#a67a52",
  nose: "#1d1512",
  antler: "#dcc79e",
  hoof: "#2d231b",
  tail: "#efe9de",
  harness: "#a3161e",
  rope: "#5a1a16",
};

// In the hero the sleigh keeps to the strip of sky above the page title (the
// eyebrow badge is the highest piece of copy): the NDC height of its middle.
function heroSkyNdc() {
  const badge = document.querySelector(".hero__eyebrow");
  const height = window.innerHeight;
  if (!badge || !height) return 0.9;
  let top = 0;
  for (let el = badge; el; el = el.offsetParent) top += el.offsetTop;
  return 1 - (2 * Math.max(28, top * 0.5)) / height;
}

// The whole team is one InstancedMesh: a hierarchy of pivots that is never
// added to the scene (so its world matrices are model space), whose leaves
// stand for boxes. Each frame the pivots move and every leaf's matrix is
// copied to its instance.
function createSleigh() {
  const C = COLORS;
  const slots = [];
  const tints = [];
  const box = (parent, color, [w, h, d], [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.set(w, h, d);
    parent.add(o);
    slots.push(o);
    tints.push(color);
    return o;
  };
  const pivot = (parent, [x = 0, y = 0, z = 0] = []) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const rope = (parent, color, from, to, thick = 0.03) => {
    const a = new THREE.Vector3(...from);
    const dir = new THREE.Vector3(...to).sub(a);
    const o = box(parent, color, [thick, thick, dir.length()], a.addScaledVector(dir, 0.5).toArray());
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  };

  // model space: facing +z, the middle of the team at the origin
  const root = new THREE.Object3D();
  const team = pivot(root, [0, -0.85, -1.55]);

  // --- the sleigh: a red tub on golden runners that curl up at the front
  for (const s of [-1, 1]) {
    box(team, C.gold, [0.06, 0.05, 1.9], [s * 0.36, 0.03, -0.12]);
    box(team, C.gold, [0.06, 0.05, 0.34], [s * 0.36, 0.17, 0.93], [-0.95, 0, 0]);
    box(team, C.gold, [0.06, 0.05, 0.14], [s * 0.36, 0.34, 0.97], [-2.62, 0, 0]);
    for (const z of [-0.7, 0.4]) box(team, C.gold, [0.05, 0.3, 0.05], [s * 0.36, 0.2, z]);
    box(team, C.gold, [0.04, 0.05, 1.6], [s * 0.475, 0.66, -0.22]);
    box(team, C.gold, [0.04, 0.05, 1.5], [s * 0.475, 0.36, -0.22]);
  }
  box(team, C.red, [0.92, 0.36, 1.65], [0, 0.5, -0.22]);
  box(team, C.dark, [0.84, 0.03, 1.5], [0, 0.69, -0.22]);
  box(team, C.red, [0.92, 0.55, 0.14], [0, 0.88, -0.98]); // the back rest
  box(team, C.gold, [0.96, 0.06, 0.2], [0, 1.16, -0.98]);
  box(team, C.red, [0.92, 0.5, 0.16], [0, 0.68, 0.66], [0.35, 0, 0]); // the front sweeps up ...
  box(team, C.red, [0.92, 0.13, 0.3], [0, 0.94, 0.82]); // ... and rolls over
  box(team, C.gold, [0.96, 0.05, 0.06], [0, 1.0, 0.97]);

  // --- the sack behind Santa, presents peeking out
  box(team, C.sack, [0.5, 0.5, 0.36], [0, 0.92, -0.74]);
  box(team, C.sack, [0.34, 0.12, 0.26], [0, 1.2, -0.74]);
  box(team, C.gold, [0.36, 0.04, 0.28], [0, 1.15, -0.74]);
  box(team, "#2f7a45", [0.16, 0.15, 0.16], [0.09, 1.3, -0.7], [0, 0.4, 0]);
  box(team, "#2f5fb8", [0.12, 0.13, 0.12], [-0.1, 1.28, -0.8], [0, -0.3, 0]);

  // --- Santa
  const santa = pivot(team, [0, SANTA_Y, -0.32]);
  box(santa, C.coat, [0.4, 0.46, 0.3], [0, 0.23, 0]);
  box(santa, C.belt, [0.42, 0.07, 0.32], [0, 0.1, 0]);
  box(santa, C.gold, [0.1, 0.08, 0.02], [0, 0.1, 0.165]);
  box(santa, C.fur, [0.08, 0.3, 0.02], [0, 0.3, 0.155]);
  box(santa, C.skin, [0.28, 0.27, 0.27], [0, 0.6, 0]);
  box(santa, C.fur, [0.3, 0.2, 0.08], [0, 0.5, 0.15]); // beard
  box(santa, C.fur, [0.2, 0.05, 0.04], [0, 0.585, 0.19]); // moustache
  box(santa, C.cheek, [0.06, 0.05, 0.03], [0, 0.63, 0.15]);
  for (const s of [-1, 1]) box(santa, C.eye, [0.04, 0.045, 0.02], [s * 0.07, 0.67, 0.14]);
  box(santa, C.fur, [0.32, 0.07, 0.32], [0, 0.76, 0]); // the hat
  box(santa, C.coat, [0.25, 0.12, 0.25], [0, 0.85, -0.01]);
  box(santa, C.coat, [0.17, 0.1, 0.17], [0, 0.94, -0.05], [-0.35, 0, 0]);
  box(santa, C.coat, [0.11, 0.09, 0.11], [0, 0.99, -0.14], [-0.8, 0, 0]);
  box(santa, C.fur, [0.1, 0.1, 0.1], [0, 0.97, -0.22]);
  const arms = [-1, 1].map((side) => {
    const shoulder = pivot(santa, [side * 0.255, 0.41, 0]);
    box(shoulder, C.coat, [0.12, 0.3, 0.12], [0, -0.13, 0]);
    box(shoulder, C.fur, [0.14, 0.05, 0.14], [0, -0.28, 0]);
    box(shoulder, C.mitten, [0.12, 0.1, 0.12], [0, -0.34, 0]);
    return { side, shoulder };
  });

  // --- the reindeer: two pairs, Rudolph leading
  let noseAnchor = null;
  const deer = [
    [0.3, 1.65],
    [-0.3, 1.65],
    [0.3, 2.7],
    [-0.3, 2.7],
    [0, 3.75, true],
  ].map(([x, z, rudolph], n) => {
    const y = 0.95;
    const body = pivot(team, [x, y, z]);
    box(body, C.deer, [0.32, 0.32, 0.78]);
    box(body, C.belly, [0.26, 0.06, 0.62], [0, -0.17, 0.02]);
    box(body, C.harness, [0.36, 0.36, 0.07], [0, 0, 0.16]);
    box(body, C.gold, [0.07, 0.07, 0.07], [0, -0.21, 0.16]); // a bell
    box(body, C.tail, [0.1, 0.1, 0.06], [0, 0.1, -0.41]);
    const neck = pivot(body, [0, 0.1, 0.33]);
    box(neck, C.deer, [0.18, 0.36, 0.2], [0, 0.16, 0]);
    const head = pivot(neck, [0, 0.33, 0]);
    box(head, C.deer, [0.22, 0.2, 0.26], [0, 0.05, 0.06]);
    box(head, C.muzzle, [0.15, 0.12, 0.16], [0, 0, 0.25]);
    for (const s of [-1, 1]) {
      box(head, C.eye, [0.03, 0.04, 0.04], [s * 0.112, 0.09, 0.1]);
      box(head, C.deer, [0.1, 0.04, 0.05], [s * 0.15, 0.13, -0.02]);
      const antler = pivot(head, [s * 0.07, 0.15, -0.03]);
      antler.rotation.set(-0.35, 0, -s * 0.45);
      box(antler, C.antler, [0.035, 0.26, 0.035], [0, 0.13, 0]);
      box(antler, C.antler, [0.035, 0.12, 0.035], [0, 0.1, 0.06], [0.9, 0, 0]);
      box(antler, C.antler, [0.035, 0.1, 0.035], [0, 0.22, 0.05], [0.7, 0, 0]);
    }
    if (rudolph) {
      noseAnchor = pivot(head, [0, 0.03, 0.345]);
      noseAnchor.scale.set(0.09, 0.08, 0.05);
    } else {
      box(head, C.nose, [0.07, 0.06, 0.04], [0, 0.03, 0.335]);
    }
    const legs = [
      [0.1, 0.27, true],
      [-0.1, 0.27, true],
      [0.1, -0.29, false],
      [-0.1, -0.29, false],
    ].map(([lx, lz, front]) => {
      const hip = pivot(body, [lx, -0.1, lz]);
      box(hip, C.deer, [0.075, 0.36, 0.075], [0, -0.18, 0]);
      box(hip, C.hoof, [0.085, 0.06, 0.085], [0, -0.37, 0]);
      return { hip, front, side: Math.sign(lx) };
    });
    if (!rudolph) rope(team, C.rope, [x, y - 0.03, z + 0.3], [0, y - 0.1, z + 0.45]);
    return { body, neck, head, legs, y, offset: n * 0.9 };
  });
  rope(team, C.rope, [0, 0.72, 0.95], [0, 0.85, 3.4]); // the trace from the sleigh to Rudolph

  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ fog: false }), slots.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const c = new THREE.Color();
  tints.forEach((hex, i) => mesh.setColorAt(i, c.set(hex)));

  // Rudolph's nose glows
  const glow = glowTexture();
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: "#ff3a26", fog: false }));
  nose.matrixAutoUpdate = false;
  const noseGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glow, color: "#ff4530", transparent: true, depthWrite: false, fog: false })
  );
  noseGlow.scale.setScalar(0.6);

  // --- a trail of little pixel sparkles from the runners. It lives in camera
  // space like the sleigh, so scrolling never smears it.
  const SPARKS = 72;
  const sparkTexture = canvasTexture(7, 7, (ctx) => {
    const dot = (x, y, a) => {
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(x, y, 1, 1);
    };
    dot(3, 3, 1);
    for (const d of [1, 2]) [[3, 3 - d], [3, 3 + d], [3 - d, 3], [3 + d, 3]].forEach(([x, y]) => dot(x, y, 0.85));
    [[3, 0], [3, 6], [0, 3], [6, 3]].forEach(([x, y]) => dot(x, y, 0.35));
    [[2, 2], [4, 2], [2, 4], [4, 4]].forEach(([x, y]) => dot(x, y, 0.45));
  });
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(THREE.DynamicDrawUsage));
  sparkGeometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(SPARKS * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const trail = new THREE.Points(
    sparkGeometry,
    new THREE.PointsMaterial({ size: 1, map: sparkTexture, vertexColors: true, transparent: true, depthWrite: false, fog: false })
  );
  trail.frustumCulled = false;
  const sparks = Array.from({ length: SPARKS }, () => ({ age: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, seed: 0, color: null }));
  const SPARK_COLORS = [new THREE.Color("#ffd86a"), new THREE.Color("#fff6dc"), new THREE.Color("#d2e7ff")];

  const sleigh = new THREE.Group();
  sleigh.add(mesh, nose, noseGlow);
  const follow = new THREE.Group(); // moves with the camera
  follow.add(sleigh, trail);
  follow.visible = false;

  return {
    follow,
    sleigh,
    root,
    slots,
    mesh,
    deer,
    arms,
    santa,
    noseAnchor,
    nose,
    noseGlow,
    trail,
    sparks,
    sparkColors: SPARK_COLORS,
    dispose() {
      mesh.dispose();
      [mesh, nose].forEach((o) => {
        o.geometry.dispose();
        o.material.dispose();
      });
      noseGlow.material.dispose();
      glow.dispose();
      sparkGeometry.dispose();
      trail.material.dispose();
      sparkTexture.dispose();
    },
  };
}

// the team at time t, u of the way across, flying towards dir (+1 = to the right)
function poseTeam(rig, t, u, dir) {
  for (const d of rig.deer) {
    const phase = t * GALLOP + d.offset;
    // a canter in the air: legs reach out front and back, then gather in
    d.body.position.y = d.y + 0.035 * Math.sin(phase - 0.6) + 0.045 * Math.sin(t * 2.1 - d.offset);
    d.body.rotation.x = 0.06 * Math.cos(phase);
    const nod = 0.07 * Math.sin(phase + 1.1);
    d.neck.rotation.x = NECK + nod;
    d.head.rotation.x = 0.1 - NECK - nod;
    for (const leg of d.legs) {
      const reach = 0.42 + 0.5 * Math.sin(phase + leg.side * 0.35);
      leg.hip.rotation.x = leg.front ? -reach : reach;
    }
  }
  rig.santa.position.y = SANTA_Y + 0.012 * Math.sin(t * 3.1);
  // halfway across Santa lets go of the reins with the hand on the camera's
  // side and waves (model +x faces away from the camera when flying right)
  const wave = smoothstep(u, 0.38, 0.45) * (1 - smoothstep(u, 0.58, 0.65));
  for (const { side, shoulder } of rig.arms) {
    const w = side === -dir ? wave : 0;
    shoulder.rotation.x = lerp(-1.05 + 0.04 * Math.sin(t * 3.1 + side), -2.75 + 0.3 * Math.sin(t * 7), w);
    shoulder.rotation.z = side * 0.15 * w;
  }
  rig.root.updateMatrixWorld(true);
  const { mesh, slots } = rig;
  for (let i = 0; i < slots.length; i++) mesh.setMatrixAt(i, slots[i].matrixWorld);
  mesh.instanceMatrix.needsUpdate = true;
  rig.nose.matrix.copy(rig.noseAnchor.matrixWorld);
  rig.noseGlow.position.setFromMatrixPosition(rig.noseAnchor.matrixWorld);
  // the nose glows brighter and softer in a slow breath
  const breath = 0.5 + 0.5 * Math.sin(t * 2.2);
  rig.noseGlow.material.opacity = 0.45 + 0.3 * breath;
  rig.noseGlow.scale.setScalar(0.5 + 0.12 * breath);
}

const _right = new THREE.Vector3();
const _euler = new THREE.Euler();
const _qWorld = new THREE.Quaternion();
const _qCamera = new THREE.Quaternion();

function SantaSleigh({ progressRef }) {
  const { gl, scene, camera } = useThree();
  const rig = useMemo(createSleigh, []);
  const state = useRef({ time: 0, ready: false, next: Infinity, flight: null, dir: -1, hold: false, heroY: 0.9, emit: 0, alive: 0 });

  useEffect(() => () => rig.dispose(), [rig]);

  useEffect(() => {
    const measure = () => (state.current.heroY = heroSkyNdc());
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => window.removeEventListener("resize", measure);
  }, []);

  // compile its shaders now, not the moment it first comes into view
  useEffect(() => {
    const { follow } = rig;
    follow.visible = true;
    try {
      compileScene(gl, scene, camera);
    } catch {
      // only a head start
    } finally {
      follow.visible = false;
    }
  }, [rig, gl, scene, camera]);

  const start = (u = 0, dir) => {
    const s = state.current;
    s.dir = dir ?? -s.dir;
    s.flight = { u, duration: SKY.duration };
    s.next = s.time + SKY.every[0] + Math.random() * (SKY.every[1] - SKY.every[0]);
  };

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // dev-only probe for checks: __xmas.fly(0.4), __xmas.hold(), __xmas.camera
    window.__xmas = {
      camera,
      scene,
      fly: (u = 0, dir = 1) => start(u, dir),
      hold: (on = true) => (state.current.hold = on),
    };
    return () => delete window.__xmas;
  });

  useFrame((frame, rawDelta) => {
    const s = state.current;
    const dt = Math.min(rawDelta, 0.1);
    s.time += dt;
    if (!s.ready) {
      if (document.documentElement.dataset.introDone !== "true") return;
      s.ready = true;
      if (s.next === Infinity) s.next = s.time + (SANTA_NOW ? 1 : SKY.first);
    }
    if (!s.flight && s.time >= s.next) start();
    if (!s.flight && s.alive === 0) {
      if (rig.follow.visible) rig.follow.visible = false;
      return;
    }

    const t = frame.clock.elapsedTime;
    const { follow, sleigh, trail, sparks, sparkColors } = rig;
    follow.visible = true;
    follow.position.copy(camera.position);
    follow.quaternion.copy(camera.quaternion);

    // where it flies on screen: above the title in the hero, a little higher
    // than the middle of the sky while walking
    const D = SKY.depth;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const aspect = camera.aspect;
    const hero = 1 - smoothstep(progressRef.current.gate, 0.05, 0.5);
    const share = lerp(SKY.walkSize, SKY.heroSize, hero) * Math.min(1, aspect / 1.4);
    const scale = (2 * share * D * tanHalf) / TEAM_LENGTH;
    const halfW = D * tanHalf * aspect + TEAM_LENGTH * scale * 0.62;

    const f = s.flight;
    let x = 0;
    let y = 0;
    if (f) {
      if (!s.hold) f.u += dt / f.duration;
      const u = Math.min(f.u, 1);
      x = s.dir * lerp(-halfW, halfW, u);
      // it climbs a little and comes down again (hardly at all in the hero's narrow strip)
      const climb = lerp(0.05, 0.012, hero);
      y = (lerp(SKY.walkY, s.heroY, hero) + climb * Math.sin(Math.PI * u) + 0.008 * Math.sin(t * 1.3)) * tanHalf * D;
      const slope = (climb * Math.PI * Math.cos(Math.PI * u) * tanHalf * D) / (2 * halfW);
      sleigh.visible = true;
      sleigh.position.set(x, y, -D);
      sleigh.scale.setScalar(scale);
      // upright in the world, heading along the screen
      _right.set(s.dir, 0, 0).applyQuaternion(camera.quaternion);
      _euler.set(-Math.atan(slope * 2) + 0.025 * Math.sin(t * 1.3 + 1), Math.atan2(_right.x, _right.z), 0.04 * Math.sin(t * 0.8), "YXZ");
      _qWorld.setFromEuler(_euler);
      sleigh.quaternion.copy(_qCamera.copy(camera.quaternion).invert()).multiply(_qWorld);
      poseTeam(rig, t, u, s.dir);
      if (f.u >= 1) s.flight = null;
    } else {
      sleigh.visible = false;
    }

    // --- sparkles: shed from the runners while it flies, drifting down and fading
    const unit = tanHalf * D; // camera-space metres per NDC unit at its depth
    if (f) {
      s.emit += dt * 26;
      for (let i = 0; i < sparks.length && s.emit >= 1; i++) {
        const p = sparks[i];
        if (p.age < p.life) continue;
        s.emit -= 1;
        p.age = 0;
        p.life = 1.3 + Math.random() * 0.8;
        p.x = x - s.dir * 2.5 * scale + (Math.random() - 0.5) * 0.5 * scale;
        p.y = y - 0.75 * scale + (Math.random() - 0.5) * 0.4 * scale;
        p.z = -D + (Math.random() - 0.5);
        p.vx = (Math.random() - 0.5) * 0.02 * unit;
        // (they fall slower in the hero, so they stay in the strip above the copy)
        p.vy = -(0.025 + Math.random() * 0.03) * unit * (1 - 0.65 * hero);
        p.seed = Math.random() * 20;
        p.color = sparkColors[Math.floor(Math.random() * sparkColors.length)];
      }
      s.emit = Math.min(s.emit, 1);
    }
    const position = trail.geometry.attributes.position;
    const color = trail.geometry.attributes.color;
    let alive = 0;
    for (let i = 0; i < sparks.length; i++) {
      const p = sparks[i];
      let a = 0;
      if (p.age < p.life) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        a = smoothstep(p.age, 0, 0.12) * (1 - smoothstep(p.age, p.life * 0.45, p.life)) * (0.8 + 0.2 * Math.sin(t * 2.5 + p.seed));
        if (p.age < p.life) alive++;
      }
      position.setXYZ(i, p.x, p.y, p.z);
      if (p.color) color.setXYZW(i, p.color.r, p.color.g, p.color.b, a);
    }
    s.alive = alive;
    position.needsUpdate = true;
    color.needsUpdate = true;
    // about a hundredth of the screen height, like the sleigh sized by share
    trail.material.size = 0.02 * D * (share / SKY.walkSize);
  });

  return <primitive object={rig.follow} />;
}

export default function Christmas({ progressRef }) {
  if (!CHRISTMAS) return null;
  return (
    <>
      <ChristmasTree />
      <SantaSleigh progressRef={progressRef} />
    </>
  );
}
