import { useEffect, useRef, useState } from "react";
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector2,
  WebGLRenderer,
} from "three";
import { ArmorRig } from "../lib/armor.js";
import { prefersReducedMotion } from "../lib/animation.js";

// The armor stand of the Verzauberungen section: the game's wooden stand on its
// stone base plate, in the full enchanted netherite set (lib/armor.js, the same
// armor as the hero's wardrobe) and with the netherite sword in its hand.
// Clicking a piece picks that item, clicking the stand itself picks "all".
//
// It is the delight, not the access: every piece is also a real button next to
// it. Its own small WebGL canvas exists only while the section is near the
// screen and only draws while it is on it. Without WebGL, or for anyone who asked
// for less motion, a still picture of the stand takes its place, with the same
// spots to click.

const ASSETS = "assets/mc/";
const STAND_TEXTURE = ASSETS + "misc/armorstand.png";
const SWORD_ICON = ASSETS + "items/netherite_sword.png";
const ARMOR_TEXTURE = ASSETS + "armor/humanoid/netherite.png";
const LEGGINGS_TEXTURE = ASSETS + "armor/humanoid_leggings/netherite.png";

// item id <-> armor slot of lib/armor.js
const SLOT_OF = { helmet: "head", chestplate: "chest", leggings: "legs", boots: "feet" };

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/* --- 3D -------------------------------------------------------------------- */

// The game's box unwrap (the same as skinview3d's and lib/armor.js's) on the
// 64×64 armor-stand texture.
function standBox(u, v, w, h, d) {
  const box = new BoxGeometry(w, h, d);
  const S = 64;
  const face = (x1, y1, x2, y2) => [
    [x1 / S, 1 - y2 / S],
    [x2 / S, 1 - y2 / S],
    [x2 / S, 1 - y1 / S],
    [x1 / S, 1 - y1 / S],
  ];
  const top = face(u + d, v, u + w + d, v + d);
  const bottom = face(u + w + d, v, u + w * 2 + d, v + d);
  const left = face(u, v + d, u + d, v + d + h);
  const front = face(u + d, v + d, u + w + d, v + d + h);
  const right = face(u + w + d, v + d, u + w + d * 2, v + h + d);
  const back = face(u + w + d * 2, v + d, u + w * 2 + d * 2, v + h + d);
  const order = [
    [right[3], right[2], right[0], right[1]],
    [left[3], left[2], left[0], left[1]],
    [top[3], top[2], top[0], top[1]],
    [bottom[0], bottom[1], bottom[3], bottom[2]],
    [front[3], front[2], front[0], front[1]],
    [back[3], back[2], back[0], back[1]],
  ];
  box.attributes.uv.set(new Float32Array(order.flat(2)));
  return box;
}

// The wooden parts as the game models them (ArmorStandModel), moved into the
// skinview3d layout lib/armor.js hangs its boxes on: [part, texture offset,
// size, centre in the part, mirrored]. One unit is one texture pixel.
const WOOD = [
  ["head", [0, 0], [2, 7, 2], [0, 2.5, 0]],
  ["skin", [0, 26], [12, 3, 3], [0, -1.5, 0]], // shoulders
  ["skin", [16, 0], [2, 7, 2], [-2, -6.5, 0]], // body sticks
  ["skin", [48, 16], [2, 7, 2], [2, -6.5, 0]],
  ["skin", [0, 48], [8, 2, 2], [0, -11, 0]], // hips
  ["rightArm", [24, 0], [2, 12, 2], [-1, -4, 0]],
  ["leftArm", [32, 16], [2, 12, 2], [1, -4, 0], true],
  ["rightLeg", [8, 0], [2, 11, 2], [0, -5.5, 0]],
  ["leftLeg", [40, 16], [2, 11, 2], [0, -5.5, 0], true],
  ["skin", [0, 32], [12, 1, 12], [0, -23.5, 0]], // stone base plate
];

// skinview3d's PlayerObject layout: the groups lib/armor.js expects
const PARTS = [
  ["head", 0, 0, 0],
  ["body", 0, -6, 0],
  ["rightArm", -5, -2, 0],
  ["leftArm", 5, -2, 0],
  ["rightLeg", -1.9, -12, -0.1],
  ["leftLeg", 1.9, -12, -0.1],
];

// where the hand holds the sword icon (pixel coordinates, y down)
const GRIP = [3.5, 12.5];
const TURN = -0.5; // three-quarter view: the sword points out to the side
const SWAY = 0.35; // radians either way, slow
const PURPLE = new Color(0x8a4dff);
const HOVER_TINT = new Color(0.1, 0.1, 0.1);
// a faint red: with the glint on top, more of it turns the piece pink
const SELECTED_TINT = new Color(0.045, 0.005, 0.005);
const NO_TINT = new Color(0, 0, 0);

function createStand(host, latest, onFail) {
  const canvas = document.createElement("canvas");
  canvas.className = "ench-stand__canvas";
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  } catch {
    onFail();
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.appendChild(canvas);

  let disposed = false;
  canvas.addEventListener("webglcontextlost", () => !disposed && onFail());

  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.3));
  const sun = new DirectionalLight(0xffffff, 1.8);
  sun.position.set(-0.6, 1, 0.9);
  const fill = new DirectionalLight(0xffffff, 0.5);
  fill.position.set(0.8, 0.3, 0.5);
  scene.add(sun, fill);

  // a little from above, the base plate low in the picture so it stands on the
  // dais under the canvas
  const camera = new PerspectiveCamera(30, 1, 1, 400);
  camera.position.set(0, 9, 80);
  camera.lookAt(0, 1, 0);

  // the stand: player-like groups, the wood, the armor, the sword
  const stand = new Group();
  const skin = new Group();
  skin.position.y = 8;
  stand.add(skin);
  const parts = { skin };
  for (const [name, x, y, z] of PARTS) {
    const group = new Group();
    group.position.set(x, y, z);
    skin.add(group);
    parts[name] = group;
  }
  // the game's default pose, the right arm up a little more for the sword
  parts.rightArm.rotation.set(-0.3, 0, -0.17);
  parts.leftArm.rotation.set(-0.17, 0, 0.17);
  scene.add(stand);

  const woodMap = new Texture();
  woodMap.magFilter = NearestFilter;
  woodMap.minFilter = NearestFilter;
  woodMap.colorSpace = SRGBColorSpace;
  const woodMaterial = new MeshStandardMaterial({ map: woodMap });
  const wood = WOOD.map(([part, [u, v], [w, h, d], at, mirror]) => {
    const mesh = new Mesh(standBox(u, v, w, h, d), woodMaterial);
    mesh.position.set(...at);
    if (mirror) mesh.scale.x = -1;
    mesh.userData.pick = "all";
    parts[part].add(mesh);
    return mesh;
  });

  const rig = new ArmorRig({ skin: parts, cape: new Object3D() }, { colorSpace: SRGBColorSpace });
  // this close up and this big, the full shimmer drowns the netherite: half of
  // it here (only this stand's materials, the rig itself is unchanged)
  for (const s of Object.values(rig.slots)) s.glintMaterial.opacity = 0.45;
  const armorMeshes = [];
  for (const [item, slot] of Object.entries(SLOT_OF)) {
    for (const mesh of rig.slots[slot].meshes) {
      mesh.userData.pick = item;
      mesh.userData.slot = slot;
      armorMeshes.push(mesh);
    }
  }
  // which pixels of each armor texture are solid: a click on a see-through
  // pixel (the boots' empty upper half) goes on to whatever is behind it
  const solid = {};

  // the sword, one little box per pixel of its icon, like the game's held items
  const sword = { mesh: null, base: [], cells: [], material: new MeshStandardMaterial() };
  const hold = new Group(); // at the hand
  hold.position.set(-1, -10.5, 0.5);
  hold.rotation.y = -Math.PI / 2; // the icon's plane faces sideways, the blade forward and up
  hold.scale.setScalar(0.8);
  parts.rightArm.add(hold);

  const pickables = [...wood, ...armorMeshes];
  const tint = { all: woodMaterial, sword: sword.material };
  for (const [item, slot] of Object.entries(SLOT_OF)) tint[item] = rig.slots[slot].material;

  let enchantKey = "";
  let swordGlint = false;
  let hover = null;

  function paintTints() {
    const { selected } = latest.current;
    for (const [id, material] of Object.entries(tint)) {
      // "all" is the overview, the starting view: the wood isn't tinted for it
      const picked = id === selected && id !== "all";
      material.emissive.copy(picked ? SELECTED_TINT : id === hover ? HOVER_TINT : NO_TINT);
      if (picked && id === hover) material.emissive.add(HOVER_TINT);
    }
  }

  function sync() {
    const { enchanted } = latest.current;
    const key = JSON.stringify(enchanted);
    if (key !== enchantKey) {
      enchantKey = key;
      const outfit = Object.fromEntries(
        Object.entries(SLOT_OF).map(([item, slot]) => [slot, { material: "netherite", enchanted: Boolean(enchanted[item]) }])
      );
      rig.update(outfit).then(() => {
        if (disposed) return;
        for (const [slot, s] of Object.entries(rig.slots)) solid[slot] = s.ctx.getImageData(0, 0, s.canvas.width, s.canvas.height).data;
      });
      swordGlint = Boolean(enchanted.sword);
    }
    paintTints();
  }

  Promise.all([loadImage(STAND_TEXTURE), loadImage(SWORD_ICON)])
    .then(([standImage, swordImage]) => {
      if (disposed) return;
      woodMap.image = standImage;
      woodMap.needsUpdate = true;

      const c = document.createElement("canvas");
      c.width = c.height = 16;
      const ctx = c.getContext("2d");
      ctx.drawImage(swordImage, 0, 0);
      const px = ctx.getImageData(0, 0, 16, 16).data;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const i = (y * 16 + x) * 4;
          if (px[i + 3] > 20) sword.cells.push([x, y, px[i], px[i + 1], px[i + 2]]);
        }
      }
      const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), sword.material, sword.cells.length);
      const m = new Matrix4();
      sword.cells.forEach(([x, y, r, g, b], i) => {
        mesh.setMatrixAt(i, m.makeTranslation(x + 0.5 - GRIP[0], GRIP[1] - y - 0.5, 0));
        const color = new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
        sword.base.push(color);
        mesh.setColorAt(i, color);
      });
      mesh.userData.pick = "sword";
      hold.add(mesh);
      sword.mesh = mesh;
      pickables.push(mesh);
    })
    .catch(() => {});

  // the glint on the sword: purple over every pixel, and a lighter streak
  // drifting diagonally across the blade
  const tmp = new Color();
  function glintSword(t) {
    if (!sword.mesh) return;
    sword.cells.forEach(([x, y], i) => {
      tmp.copy(sword.base[i]);
      if (swordGlint) {
        const along = (((x - y + t * 7) % 34) + 34) % 34;
        const streak = Math.max(0, 1 - Math.abs(along - 17) / 3);
        tmp.add(PURPLE.clone().multiplyScalar(0.16 + 0.5 * streak));
      }
      sword.mesh.setColorAt(i, tmp);
    });
    sword.mesh.instanceColor.needsUpdate = true;
  }

  // --- picking, hover, turning
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(
      pickables.filter((o) => o.visible),
      false
    );
    for (const hit of hits) {
      const { slot, pick } = hit.object.userData;
      if (slot) {
        const data = solid[slot];
        if (!data || !hit.uv) continue;
        const x = Math.min(63, Math.floor(hit.uv.x * 64));
        const y = Math.min(31, Math.floor((1 - hit.uv.y) * 32));
        if (data[(y * 64 + x) * 4 + 3] < 26) continue;
      }
      return pick;
    }
    return null;
  }

  function setHover(id) {
    if (id === hover) return;
    hover = id;
    canvas.style.cursor = id ? "pointer" : "grab";
    paintTints();
  }

  let turn = TURN; // the user's own turn, by dragging
  let swayTime = 0;
  let drag = null;
  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, turn, moved: false, id: e.pointerId };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) {
        drag.moved = true;
        canvas.setPointerCapture?.(drag.id);
        setHover(null);
      }
      if (drag.moved) turn = drag.turn + dx * 0.012;
      return;
    }
    if (e.pointerType === "mouse") setHover(pickAt(e.clientX, e.clientY));
  });
  canvas.addEventListener("pointerup", (e) => {
    if (drag && !drag.moved) {
      const id = pickAt(e.clientX, e.clientY);
      if (id) latest.current.onPick(id);
    }
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => (drag = null));
  canvas.addEventListener("pointerleave", () => setHover(null));

  // --- size, drawing
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  resize.observe(host);

  let raf = 0;
  let last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 32) return; // about 30 frames a second is plenty here
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!drag) swayTime += dt;
    stand.rotation.y = turn + Math.sin(swayTime * 0.45) * SWAY;
    glintSword(now / 1000);
    renderer.render(scene, camera);
  }

  sync();
  return {
    sync,
    setRunning(on) {
      if (on && !raf && !disposed) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      resize.disconnect();
      rig.dispose();
      for (const mesh of wood) mesh.geometry.dispose();
      sword.mesh?.geometry.dispose();
      sword.material.dispose();
      woodMaterial.dispose();
      woodMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/* --- 2D: the still picture ------------------------------------------------- */

// The stand seen from the front, drawn from the same game textures: a rect of
// a texture [x, y, w, h] onto the picture at [x, y, w, h], in texture pixels.
const S = 8; // screen pixels per texture pixel
const W = 38;
const H = 37;
const FACE = { head: [8, 8, 8, 8], body: [20, 20, 8, 12], arm: [44, 20, 4, 12], leg: [4, 20, 4, 12] };
// the clickable spots of the picture: [item, x, y, w, h], later ones on top
const SPOTS = [
  ["all", 17, 31.5, 14, 5],
  ["boots", 19, 27, 10, 6],
  ["leggings", 19.5, 20, 9, 7],
  ["chestplate", 15, 8, 18, 12],
  ["helmet", 19, 0, 10, 9],
  ["sword", 5.5, 8.5, 9, 10],
];

async function drawStand(canvas, enchanted) {
  const [armor, leggings, standImage, swordImage] = await Promise.all(
    [ARMOR_TEXTURE, LEGGINGS_TEXTURE, STAND_TEXTURE, SWORD_ICON].map(loadImage)
  );
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const face = (c, img, [sx, sy, sw, sh], [dx, dy, dw, dh], mirror = false) => {
    c.save();
    if (mirror) {
      c.translate((dx + dw) * S, dy * S);
      c.scale(-1, 1);
      c.drawImage(img, sx, sy, sw, sh, 0, 0, dw * S, dh * S);
    } else {
      c.drawImage(img, sx, sy, sw, sh, dx * S, dy * S, dw * S, dh * S);
    }
    c.restore();
  };
  // each piece on its own layer, so its glint stays on its own pixels
  const piece = (draw, glint) => {
    const layer = document.createElement("canvas");
    layer.width = canvas.width;
    layer.height = canvas.height;
    const l = layer.getContext("2d");
    l.imageSmoothingEnabled = false;
    draw(l);
    if (glint) {
      l.globalCompositeOperation = "source-atop";
      l.fillStyle = "rgba(150, 90, 255, 0.34)";
      l.fillRect(0, 0, layer.width, layer.height);
    }
    ctx.drawImage(layer, 0, 0);
  };

  // the base plate: its top seen a little from above, then its front edge
  face(ctx, standImage, [12, 32, 12, 12], [18, 32, 12, 3]);
  face(ctx, standImage, [12, 44, 12, 1], [18, 35, 12, 1]);
  // the neck stick, seen through the helmet's face opening
  face(ctx, standImage, [2, 2, 2, 7], [23, 2, 2, 7]);
  piece((l) => {
    face(l, leggings, FACE.leg, [19.7, 19.6, 4.8, 12.8]);
    face(l, leggings, FACE.leg, [23.5, 19.6, 4.8, 12.8], true);
  }, enchanted.leggings);
  piece((l) => {
    face(l, armor, FACE.leg, [19.2, 19.1, 5.8, 13.8]);
    face(l, armor, FACE.leg, [23, 19.1, 5.8, 13.8], true);
  }, enchanted.boots);
  piece((l) => {
    face(l, armor, FACE.arm, [15, 8, 6, 14]);
    face(l, armor, FACE.arm, [27, 8, 6, 14], true);
    face(l, armor, FACE.body, [19, 8, 10, 14]);
  }, enchanted.chestplate);
  piece((l) => face(l, armor, FACE.head, [19, 0, 10, 10]), enchanted.helmet);
  // in the right hand (on the left from here), the blade up and away
  piece((l) => face(l, swordImage, [0, 0, 16, 16], [5.5, 8.5, 16, 16], true), enchanted.sword);
}

function StandPicture({ enchanted, selected, onPick }) {
  const ref = useRef(null);
  const key = JSON.stringify(enchanted);
  useEffect(() => {
    drawStand(ref.current, JSON.parse(key)).catch(() => {});
  }, [key]);
  const pct = (v, of) => `${(v / of) * 100}%`;
  return (
    <div className="ench-stand__picture">
      <canvas ref={ref} className="pixelated" width={W * S} height={H * S} />
      {/* the same spots as the 3D stand's, for the pointer; the buttons next to
          the stand are the ones for the keyboard */}
      {SPOTS.map(([id, x, y, w, h]) => (
        <button
          key={id}
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className="ench-stand__spot"
          data-selected={(selected === id && id !== "all") || undefined}
          style={{ left: pct(x, W), top: pct(y, H), width: pct(w, W), height: pct(h, H) }}
          onClick={() => onPick(id)}
        />
      ))}
    </div>
  );
}

/* --- the component ---------------------------------------------------------- */

export default function EnchantStand({ enchanted, selected, onPick }) {
  const hostRef = useRef(null);
  const liveRef = useRef(null);
  const [flat, setFlat] = useState(prefersReducedMotion);
  const latest = useRef({ enchanted, selected, onPick });
  latest.current = { enchanted, selected, onPick };

  // built while the section is within a screen of the viewport, thrown away
  // beyond that; drawing only while it is actually on screen
  useEffect(() => {
    if (flat) return;
    const host = hostRef.current;
    let onScreen = false;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !liveRef.current) {
          liveRef.current = createStand(host, latest, () => setFlat(true));
          liveRef.current?.setRunning(onScreen);
        } else if (!entry.isIntersecting && liveRef.current) {
          liveRef.current.dispose();
          liveRef.current = null;
        }
      },
      { rootMargin: "100% 0px" }
    );
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      liveRef.current?.setRunning(onScreen);
    });
    near.observe(host);
    seen.observe(host);
    return () => {
      near.disconnect();
      seen.disconnect();
      liveRef.current?.dispose();
      liveRef.current = null;
    };
  }, [flat]);

  const enchantKey = JSON.stringify(enchanted);
  useEffect(() => {
    liveRef.current?.sync();
  }, [enchantKey, selected]);

  return (
    <div className="ench-stand" aria-hidden="true">
      {flat ? (
        <StandPicture enchanted={enchanted} selected={selected} onPick={onPick} />
      ) : (
        <div className="ench-stand__host" ref={hostRef} />
      )}
    </div>
  );
}
