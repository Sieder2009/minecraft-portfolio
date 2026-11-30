import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { groundHeightAt, LANTERNS } from "./Sando.jsx";
import { compileScene, makeShadow } from "./Walker.jsx";
import { WORLD } from "./WorldEnvironment.jsx";

// A small ender dragon that keeps the walker company. It flies alongside, a
// little above and to the left of the path, while the page scrolls. When the
// page has stood still for a moment it lands on the gravel beside the path,
// folds its wings, curls up and falls asleep (Zzz). The next scroll wakes it
// and it takes off again. Before it lands it flies a couple of rounds out
// through the gaps between the trees on the left and back in again. On the way it swerves round the cherry trees'
// crowns instead of flying through them.
//
// Built from plain boxes, Minecraft style, in model units (about metres)
// and drawn at SCALE.

const SCALE = 0.35; // on the ground
const FLY_SCALE = 0.17; // in the air it looks much smaller, and grows as it lands
const FLY_X = -2.3; // left of the path
const FLY_Y = 3.0; // cruising height
const HALF_SPAN = 3 * FLY_SCALE; // half its wingspan, in metres
const CLEARANCE = 0.35; // air it keeps between wing tip and blossoms
const MAX_X = 0.4; // how far over the path it swerves at most (the walker walks at 0.6)
const LOOK_AHEAD = 3.5; // metres: it starts swerving this far before a crown
const LAND_X = -2.45; // on the gravel between the paving and the kerb
const STILL_TIME = 1.5; // seconds of a still page before it lands
const MOVING = 0.25; // m/s: anything faster counts as moving on
const BODY_Y = 0.8; // torso centre above the ground when standing (model units)
const LIE_DOWN = 0.45; // how far the torso sinks when it lies down to sleep
const ROAM_SPEED = 3.6; // m/s along its round between the trees
const ROAM_LOOPS = 2; // rounds before it lands
const TORII_Z = -150; // the second torii: it hops over it

const smoothstep = THREE.MathUtils.smoothstep;
const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;

const BOX = new THREE.BoxGeometry(1, 1, 1);

function box(material, [w, h, d], [x = 0, y = 0, z = 0] = []) {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  return mesh;
}

function pivot([x = 0, y = 0, z = 0], ...children) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  children.forEach((c) => g.add(c));
  return g;
}

function zTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.font = "bold 54px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(40, 16, 60, 0.85)";
  ctx.strokeText("Z", 32, 34);
  ctx.fillStyle = "#e9c8ff";
  ctx.fillText("Z", 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createDragon() {
  const mats = {
    body: new THREE.MeshStandardMaterial({ color: "#1d1b24", roughness: 0.85 }),
    plate: new THREE.MeshStandardMaterial({ color: "#3a3644", roughness: 0.8 }),
    wing: new THREE.MeshStandardMaterial({ color: "#2b2733", roughness: 0.9, side: THREE.DoubleSide }),
    eye: new THREE.MeshBasicMaterial({ color: "#e88cff", toneMapped: false }),
    eyeShut: new THREE.MeshStandardMaterial({ color: "#14121a", roughness: 0.9 }),
  };
  const { body, plate, wing, eye } = mats;

  // --- torso, centred on the origin of `torso`; the model faces +z
  const torso = pivot([], box(body, [0.8, 0.6, 1.4]), box(plate, [0.6, 0.06, 1.2], [0, -0.31, 0]));
  for (const z of [0.45, 0, -0.45]) torso.add(box(plate, [0.08, 0.16, 0.14], [0, 0.37, z]));

  // --- neck (three links) and head
  const neck = [];
  let parent = torso;
  let at = [0, 0.12, 0.66];
  for (let i = 0; i < 3; i++) {
    const link = pivot(at, box(body, [0.3, 0.3, 0.36], [0, 0, 0.16]), box(plate, [0.06, 0.1, 0.1], [0, 0.19, 0.16]));
    parent.add(link);
    neck.push(link);
    parent = link;
    at = [0, 0, 0.32];
  }
  const eyes = [-1, 1].map((s) => box(eye, [0.04, 0.07, 0.11], [s * 0.225, 0.05, 0.3]));
  const jaw = pivot([0, -0.1, 0.42], box(body, [0.27, 0.07, 0.34], [0, -0.03, 0.17]));
  const head = pivot(
    [0, 0, 0.3],
    box(body, [0.44, 0.36, 0.44], [0, 0, 0.2]),
    box(body, [0.3, 0.15, 0.36], [0, -0.03, 0.6]),
    jaw,
    ...eyes,
    ...[-1, 1].map((s) => box(plate, [0.05, 0.03, 0.05], [s * 0.08, 0.055, 0.74])) // nostrils
  );
  for (const s of [-1, 1]) {
    const horn = box(plate, [0.07, 0.07, 0.24], [s * 0.13, 0.22, 0.02]);
    horn.rotation.x = -0.5;
    head.add(horn);
  }
  parent.add(head);

  // --- tail (seven links, getting thinner)
  const tail = [];
  parent = torso;
  at = [0, 0.05, -0.68];
  for (let i = 0; i < 7; i++) {
    const s = 0.28 - i * 0.026;
    const link = pivot(at, box(body, [s, s, 0.34], [0, 0, -0.15]), box(plate, [0.05, 0.09, 0.09], [0, s / 2 + 0.03, -0.15]));
    parent.add(link);
    tail.push(link);
    parent = link;
    at = [0, 0, -0.3];
  }

  // --- wings: built for the side at +x, mirrored for the other one. The
  // membrane hangs off the bone towards the back in a "sail" that shrinks
  // when the wing folds.
  const wings = [-1, 1].map((side) => {
    const innerSail = pivot([], box(wing, [1.3, 0.02, 0.95], [0.65, 0, -0.47]), box(plate, [0.05, 0.03, 0.9], [0.45, 0.01, -0.45]));
    const outerSail = pivot([], box(wing, [1.2, 0.02, 0.75], [0.6, 0, -0.37]), box(plate, [0.05, 0.03, 0.7], [0.7, 0.01, -0.35]));
    const elbow = pivot([1.3, 0.025, 0], box(plate, [1.2, 0.07, 0.07], [0.6, 0, 0]), box(plate, [0.12, 0.05, 0.05], [1.24, 0, 0.02]), outerSail);
    const mirror = pivot([], box(plate, [1.3, 0.09, 0.09], [0.65, 0, 0]), innerSail, elbow);
    mirror.scale.x = side;
    const shoulder = pivot([side * 0.36, 0.22, 0.25], mirror);
    shoulder.rotation.order = "YXZ";
    torso.add(shoulder);
    return { side, shoulder, elbow, sails: [innerSail, outerSail] };
  });

  // --- legs
  const legs = [];
  for (const [x, z, front] of [
    [0.3, 0.45, true],
    [-0.3, 0.45, true],
    [0.3, -0.45, false],
    [-0.3, -0.45, false],
  ]) {
    const leg = pivot([x, -0.28, z], box(body, [0.17, 0.5, 0.2], [0, -0.25, 0]), box(plate, [0.22, 0.08, 0.3], [0, -0.48, 0.05]));
    torso.add(leg);
    legs.push({ leg, front });
  }

  const model = pivot([], torso);
  model.scale.setScalar(SCALE);

  // --- Zzz
  const zMaterialTexture = zTexture();
  const zzz = [0, 1, 2].map(() => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: zMaterialTexture, transparent: true, depthWrite: false, opacity: 0 })
    );
    sprite.visible = false;
    return sprite;
  });

  const shadow = makeShadow();
  const group = new THREE.Group();
  group.visible = false;
  group.add(model, shadow, ...zzz);

  return { group, model, torso, neck, head, jaw, eyes, tail, wings, legs, zzz, shadow, mats, zTexture: zMaterialTexture };
}

function disposeDragon(d) {
  Object.values(d.mats).forEach((m) => m.dispose());
  d.zzz.forEach((s) => s.material.dispose());
  d.zTexture.dispose();
  d.shadow.material.map.dispose();
  d.shadow.material.dispose();
  d.shadow.geometry.dispose();
}

const sun = new THREE.Vector3(...WORLD.sunDir).normalize();
const SHADOW_DIR = new THREE.Vector2(-sun.x, -sun.z).normalize();
const _head = new THREE.Vector3();
const _avoid = { x: 0, y: 0 };
const _p = new THREE.Vector3();
const _tan = new THREE.Vector3();

// Where it can fly at height y near z without its wings touching a crown: as
// far left as FLY_X allows, or out over the path past the crowns on the left,
// and below the crown if even that is not enough.
function avoidCrowns(crowns, z, y, out) {
  out.x = 0;
  out.y = Infinity;
  if (!crowns) return out;
  for (const c of crowns) {
    if (c.min.x > 0) continue; // the crowns on the right side stay clear of it
    const dz = Math.max(c.min.z - z, z - c.max.z, 0);
    if (dz > LOOK_AHEAD) continue;
    if (y + 0.4 < c.min.y - CLEARANCE || y - 0.3 > c.max.y + CLEARANCE) continue;
    const w = 1 - smoothstep(dz, 0, LOOK_AHEAD);
    const need = c.max.x + CLEARANCE + HALF_SPAN;
    out.x = Math.max(out.x, (need - FLY_X) * w);
    if (need > MAX_X) out.y = Math.min(out.y, lerp(FLY_Y, c.min.y - CLEARANCE - 0.4, w));
  }
  return out;
}

const wrapAngle = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

// Below any crown at (x, z), and clear of the ground.
function safeY(crowns, x, z, y) {
  for (const c of crowns ?? []) {
    if (x < c.min.x - 0.5 || x > c.max.x + 0.5 || z < c.min.z - 0.5 || z > c.max.z + 0.5) continue;
    if (y + 0.3 > c.min.y - 0.4) y = Math.min(y, c.min.y - 0.7);
  }
  return Math.max(y, groundHeightAt(x, z) + 1.3);
}

// Its round while the page stands still: out through one gap between the
// trees on the left (A, nearer the camera), a turn in the wood behind them,
// back in through the next gap (B), and back along the side of the path.
function roamPath(crowns, wz) {
  const left = (crowns ?? [])
    .filter((c) => {
      const cx = (c.min.x + c.max.x) / 2;
      return cx > -9 && cx < -3;
    })
    .sort((a, b) => b.max.z - a.max.z);
  const gaps = [];
  for (let i = 0; i + 1 < left.length; i++) {
    const [a, b] = [left[i], left[i + 1]];
    const open = a.min.z - b.max.z;
    gaps.push(open > 0 ? (a.min.z + b.max.z) / 2 : (a.min.z + a.max.z + b.min.z + b.max.z) / 4);
  }
  // two neighbouring gaps in view ahead of the walker
  let zA = wz - 3;
  let zB = wz - 10;
  let best = Infinity;
  for (let i = 0; i + 1 < gaps.length; i++) {
    const [ga, gb] = [gaps[i], gaps[i + 1]];
    if (ga > wz + 2 || gb < wz - 17) continue;
    const score = Math.abs((ga + gb) / 2 - (wz - 6));
    if (score < best) [best, zA, zB] = [score, ga, gb];
  }
  // not straight over a stone lantern
  const clearOfLanterns = (z) => {
    for (const L of LANTERNS) if (L.x < 0 && Math.abs(L.z - z) < 1.6) return L.z + (z >= L.z ? 1.6 : -1.6);
    return z;
  };
  zA = clearOfLanterns(zA);
  zB = clearOfLanterns(zB);
  const mid = (zA + zB) / 2;
  const pts = [
    [-2.0, 3.0, zA + 1.5],
    [-4.0, 2.9, zA],
    [-7.6, 2.9, zA],
    [-9.5, 2.9, mid],
    [-7.6, 2.9, zB],
    [-4.0, 2.9, zB],
    [-2.0, 3.0, zB - 1.5],
    [-1.4, 3.2, mid],
  ].map(([x, y, z]) => new THREE.Vector3(x, safeY(crowns, x, z, y), z));
  return new THREE.CatmullRomCurve3(pts, true, "centripetal");
}

export default function Dragon({ camZRef, walkerRef, crownsRef }) {
  const { gl, scene, camera } = useThree();
  const dragon = useMemo(createDragon, []);
  const state = useRef(null);

  useEffect(() => () => disposeDragon(dragon), [dragon]);

  // compile its shaders now, not the moment it first flies into view
  useEffect(() => {
    const { group, zzz } = dragon;
    const was = group.visible;
    group.visible = true;
    zzz.forEach((s) => (s.visible = true));
    try {
      compileScene(gl, scene, camera);
    } catch {
      // only a head start
    } finally {
      group.visible = was;
      zzz.forEach((s) => (s.visible = false));
    }
  }, [dragon, gl, scene, camera]);

  useFrame((frame, rawDelta) => {
    const w = walkerRef.current;
    if (!w) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = frame.clock.elapsedTime;
    const camZ = camZRef.current;
    const d = dragon;

    let s = state.current;
    if (!s) {
      // first frame: if the walker is already out on the path, the dragon is
      // already there too, asleep beside it until the page moves
      const here = w.fade > 0 ? 1 : 0;
      s = state.current = {
        arrive: here,
        z: w.z - 0.8,
        x: FLY_X,
        camZ,
        still: here ? 1e4 : 0, // already past its round: straight to sleep
        land: here,
        sleep: here,
        landZ: w.z,
        yaw: w.yaw,
        flap: 0,
        lastY: null,
        lastX: null,
        dodgeX: 0,
        dodgeY: 0,
        turn: 0,
        bank: 0,
        path: null,
        pathLen: 1,
        u: 0,
        roamW: 0,
      };
    }

    // --- is the page standing still?
    const camSpeed = Math.abs(camZ - s.camZ) / Math.max(dt, 1e-4);
    s.camZ = camZ;
    const moving = w.speed > MOVING || camSpeed > MOVING;
    s.still = moving ? 0 : s.still + dt;

    // --- it only comes along once the walker is out on the path
    s.arrive = damp(s.arrive, w.fade > 0 ? 1 : 0, 1.4, dt);
    if (s.arrive < 0.01 && w.fade === 0) {
      d.group.visible = false;
      s.land = s.sleep = 0;
      return;
    }
    d.group.visible = true;

    // --- standing still: first a round between the trees, then landing
    if (moving) s.path = null;
    if (!s.path && s.still > STILL_TIME && s.still < STILL_TIME + 1 && s.arrive > 0.95) {
      s.path = roamPath(crownsRef?.current, w.z);
      s.pathLen = s.path.getLength();
      s.u = 0;
    }
    const roamEnd = STILL_TIME + (ROAM_LOOPS * s.pathLen) / ROAM_SPEED;
    const roaming = s.path && s.still < roamEnd;
    s.roamW = damp(s.roamW, roaming ? 1 : 0, 2.2, dt);
    if (s.roamW < 0.002 && !roaming) s.roamW = 0;

    // --- landing, sleeping, waking, taking off
    const wantRest = s.still > STILL_TIME && !roaming && s.roamW < 0.05 && s.arrive > 0.95;
    if (wantRest) {
      if (s.land === 0) s.landZ = s.z;
      s.land = Math.min(1, s.land + dt * 0.55);
      if (s.land === 1) s.sleep = Math.min(1, s.sleep + dt * 0.6);
    } else {
      s.sleep = Math.max(0, s.sleep - dt * 3);
      if (s.sleep < 0.3) s.land = Math.max(0, s.land - dt * 0.9);
    }
    const g = smoothstep(s.land, 0, 1); // 0 flying … 1 on the ground
    const fold = smoothstep(s.land, 0.85, 1); // wings folded
    const sl = smoothstep(s.sleep, 0, 1);

    // --- where it flies: beside the walker, a little ahead, gently weaving
    const target = w.z - 0.8 + Math.sin(t * 0.37) * 0.6;
    s.z = damp(s.z, target, 8, dt);
    s.z = THREE.MathUtils.clamp(s.z, target - 3, target + 3);
    const hop = smoothstep(-s.z, -TORII_Z - 9, -TORII_Z - 4) * (1 - smoothstep(-s.z, -TORII_Z + 2, -TORII_Z + 5.5));
    // swerve round the tree crowns, smoothly
    avoidCrowns(crownsRef?.current, s.z, FLY_Y, _avoid);
    s.dodgeX = damp(s.dodgeX, _avoid.x, 3.5, dt);
    s.dodgeY = damp(s.dodgeY, Number.isFinite(_avoid.y) ? Math.min(0, Math.max(2.1, _avoid.y) - FLY_Y) : 0, 3.5, dt);
    let flyX = Math.min(MAX_X, FLY_X + Math.sin(t * 0.5) * 0.25 + s.dodgeX);
    let flyY = FLY_Y + Math.sin(t * 1.3) * 0.18 + s.dodgeY + hop * 4.2 + (1 - s.arrive) ** 2 * 22;
    let flyZ = s.z - (1 - s.arrive) * 18;
    let pathYaw = 0;
    if (s.path && s.roamW > 0) {
      s.u = (s.u + (ROAM_SPEED * dt) / s.pathLen) % 1;
      const p = s.path.getPointAt(s.u, _p);
      const tan = s.path.getTangentAt(s.u, _tan);
      pathYaw = Math.atan2(tan.x, tan.z);
      flyX = lerp(flyX, p.x, s.roamW);
      flyY = lerp(flyY, p.y + Math.sin(t * 1.3) * 0.12, s.roamW);
      flyZ = lerp(flyZ, p.z, s.roamW);
    }

    const groundZ = s.landZ;
    const groundY = groundHeightAt(LAND_X, groundZ) + SCALE * (BODY_Y - LIE_DOWN * sl);

    const x = lerp(flyX, LAND_X, g);
    const y = lerp(flyY, groundY, g);
    const z = lerp(flyZ, groundZ, g);
    const vy = s.lastY === null ? 0 : (y - s.lastY) / Math.max(dt, 1e-4);
    const vx = s.lastX === null ? 0 : (x - s.lastX) / Math.max(dt, 1e-4);
    s.lastY = y;
    s.lastX = x;

    // faces the way the walker faces, turning into its swerves and banking
    // with them; lies a little askew when asleep
    // (on its round between the trees: along the way it flies, leaning into the bends)
    const yawTarget = w.yaw + 0.45 * sl + wrapAngle(pathYaw - w.yaw) * (s.path ? s.roamW : 0);
    const lastYaw = s.yaw;
    s.yaw += wrapAngle(yawTarget - s.yaw) * (1 - Math.exp(-4 * dt));
    const yawRate = wrapAngle(s.yaw - lastYaw) / Math.max(dt, 1e-4);
    s.bank = damp(s.bank, THREE.MathUtils.clamp(yawRate * 0.35, -0.7, 0.7) * (1 - g), 6, dt);
    s.turn = damp(s.turn, THREE.MathUtils.clamp(vx * 0.35, -0.6, 0.6) * Math.cos(s.yaw) * (1 - g) * (1 - s.roamW), 5, dt);

    d.model.position.set(x, y, z);
    d.model.scale.setScalar(lerp(FLY_SCALE, SCALE, g));
    d.model.rotation.set(
      THREE.MathUtils.clamp(-vy * 0.04, -0.3, 0.3) * (1 - g),
      s.yaw + s.turn,
      Math.sin(t * 0.5) * 0.06 * (1 - g) - s.turn * 1.1 - s.bank
    );

    // --- wings: steady beats in the air, big ones while setting down, folded on the ground
    const descending = g > 0 && g < 1 && wantRest;
    const beat = 4.6 + (descending ? 2.2 : 0);
    s.flap += beat * dt;
    const amp = (0.55 + (descending ? 0.2 : 0)) * (1 - fold);
    const flap = Math.sin(s.flap) * amp + 0.12 * (1 - fold);
    for (const wing of d.wings) {
      const { side, shoulder, elbow, sails } = wing;
      shoulder.rotation.set(-1.4 * fold, side * 1.25 * fold, side * (flap + 0.15 * fold));
      elbow.rotation.set(0, 2.75 * fold, Math.sin(s.flap - 0.6) * amp * 0.45);
      const sail = lerp(1, 0.42, fold);
      sails.forEach((sg) => (sg.scale.z = sail));
    }

    // --- legs tucked back in flight, standing, then folded under to lie down
    const tuck = 1 - smoothstep(s.land, 0.45, 0.9);
    for (const { leg, front } of d.legs) leg.rotation.x = 1.0 * tuck + (front ? -1.35 : 1.35) * sl;

    // --- breathing
    const breathe = Math.sin(t * (sl > 0.5 ? 1.5 : 2.4));
    d.torso.scale.y = 1 + breathe * (0.015 + 0.03 * sl);

    // --- neck and head: forward in flight, up when standing, curled down asleep
    const stand = g * (1 - sl);
    for (const [i, link] of d.neck.entries()) {
      link.rotation.x = -0.12 * (1 - g) - 0.25 * stand + 0.2 * sl;
      link.rotation.y = -0.42 * sl + Math.sin(t * 0.8 + i) * 0.05 * (1 - sl);
    }
    d.head.rotation.x = 0.3 * (1 - g) + 0.65 * stand - 0.6 * sl;
    d.head.rotation.z = 0.2 * sl;
    d.jaw.rotation.x = (0.08 + 0.06 * Math.max(0, breathe)) * (1 - sl) + 0.02;
    for (const eye of d.eyes) {
      eye.scale.y = lerp(0.07, 0.012, sl);
      eye.material = sl > 0.7 ? d.mats.eyeShut : d.mats.eye;
    }

    // --- tail: a slow wave in the air, curled round the body asleep
    for (const [i, link] of d.tail.entries()) {
      const wave = Math.sin(t * 2.2 - i * 0.7);
      link.rotation.y = wave * 0.1 * (1 - sl) + 0.38 * sl;
      link.rotation.x = (i === 0 ? 0.05 : 0) * (1 - g) + wave * 0.04 * (1 - g) + (i === 0 ? -0.3 : 0.04) * g;
    }

    // --- shadow: on the ground below, softer and wider the higher it flies
    const ground = groundHeightAt(x, z);
    const h = Math.max(0, y - ground);
    const spread = (1 + h * 0.14) * lerp(FLY_SCALE / SCALE, 1, g);
    d.shadow.position.set(x + SHADOW_DIR.x * h * 0.3, ground + 0.012, z + SHADOW_DIR.y * h * 0.3);
    d.shadow.scale.set(0.6 * spread, 1, 1.1 * spread);
    d.shadow.rotation.y = s.yaw + s.turn;
    d.shadow.material.opacity = 0.85 / (1 + h * 0.45);

    // --- Zzz, rising from its head
    d.head.getWorldPosition(_head);
    for (const [i, sprite] of d.zzz.entries()) {
      const u = (t * 0.42 + i / 3) % 1;
      const o = Math.sin(u * Math.PI) * smoothstep(s.sleep, 0.6, 1);
      sprite.visible = o > 0.01;
      if (!sprite.visible) continue;
      sprite.material.opacity = o;
      sprite.position.set(_head.x + 0.1 + u * 0.25 + Math.sin(u * 6 + i) * 0.05, _head.y + 0.15 + u * 0.65, _head.z);
      sprite.scale.setScalar(0.1 + u * 0.15);
    }
  });

  return <primitive object={dragon.group} />;
}
