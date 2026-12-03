import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { PlayerObject } from "skinview3d";
import { inferModelType, loadCapeToCanvas, loadSkinToCanvas } from "skinview-utils";
import { ArmorRig } from "../../../lib/armor.js";
import { capeTextureUrl } from "../../../lib/capes.js";
import { CHRISTMAS } from "../../../lib/season.js";
import { skinUrlFor } from "../../../lib/skin.js";
import { getWalker, onWalkerChange, walkerLook } from "../../../lib/walker.js";
import { groundHeightAt } from "./Sando.jsx";
import { WORLD } from "./WorldEnvironment.jsx";

// The walker — a Minecraft player (the owner, or a visitor who looked up their
// own profile; see lib/walker.js) who walks down the path a few steps ahead of
// the camera as the page scrolls. At the end of the page it walks on alone to
// the shrine and pays its respects the way one does there: two bows, two
// claps, one bow (二礼二拍手一礼).
//
// The model is skinview3d's PlayerObject — plain three.js meshes added to this
// scene, no second WebGL context. The legs swing with the distance walked, not
// with time: the walker never skates, and stands still when the page does.
//
// It keeps its distance to the camera both ways, however fast the page
// scrolls: the camera carries it along, and the only walking it does on its
// own is on to the shrine at the end and back again.

const SCALE = 0.9375 / 16; // the game draws the 32 px tall model 1.875 m tall
const HALF_HEIGHT = 16 * SCALE; // the model's origin is at its middle
const X = 0.6; // a little right of the centreline
const START_Z = -1.6; // just through the gate
const LEAD = 9; // metres ahead of the camera
const SHRINE_Z = -156; // where it stops: through the second torii, before the hall
const WALK_SPEED = 4.3; // m/s, the game's walking speed
const RETURN_SPEED = 10; // hurrying back from the shrine when the page scrolls up again
const STRIDE = 1.5; // metres per full leg cycle
const MAX_CADENCE = Math.PI * 2 * 3.2; // rad/s: on a fast scroll the legs keep a brisk walk's pace
// on a fast scroll it sprints, like holding the sprint key, and keeps jumping
// as it goes, like a player sprint-jumping down a path
const SPRINT_ON = 11; // m/s (smoothed): faster than this and it breaks into a sprint
const SPRINT_OFF = 7; // m/s: slower than this and it walks again
const SPRINT_CADENCE = Math.PI * 2 * 4.4; // rad/s: legs while sprinting
const JUMP_TIME = 0.6; // s in the air, as in the game
const JUMP_HEIGHT = 1.0; // metres at the top of a jump
const JUMP_GAP = 0.12; // s on the ground between jumps
// turning round takes a steady walk that way, not every little scroll up
const TURN_BACK = 3; // metres going back before it turns to face the camera
const TURN_AHEAD = 0.5; // metres going on before it faces down the path again
const BOW = 0.85; // rad
const DEFAULT_SKIN_URL = skinUrlFor("MHF_Steve");
const MODEL_TYPES = { slim: "slim", classic: "default" };

const smoothstep = THREE.MathUtils.smoothstep;
const damp = THREE.MathUtils.damp;

// 二礼二拍手一礼, t = seconds since arriving
function ritualPose(t) {
  const bow = (start) => smoothstep(t, start, start + 0.45) * (1 - smoothstep(t, start + 0.85, start + 1.3));
  const clap = (at) => Math.exp(-(((t - at) / 0.07) ** 2));
  return {
    bow: Math.max(bow(0.6), bow(2.1), bow(5.5)),
    raise: smoothstep(t, 3.5, 3.85) * (1 - smoothstep(t, 4.9, 5.25)),
    clap: clap(4.15) + clap(4.55),
  };
}
const AT_REST = { bow: 0, raise: 0, clap: 0 };

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

// set up like skinview3d's own textures, but in the world's sRGB pipeline
// At Christmas (see Christmas.jsx) the walker wears a Santa hat. Built in the
// head's own units (pixels: the head is 8 wide, 0 to 8 up, the face at +z),
// a pixel texture on each part like the skin's, the tip flopping over to one
// side (so it reads as a Santa hat from behind too, where the walker is seen).
function createSantaHat() {
  const paint = (colors) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d");
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const n = (x * 37 + y * 91 + x * y * 13) % 11;
        ctx.fillStyle = colors[n < 2 ? 1 : n === 5 ? 2 : 0];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return pixelTexture(canvas);
  };
  const red = new THREE.MeshStandardMaterial({ map: paint(["#c42026", "#a3171d", "#d8433b"]), roughness: 0.95 });
  const fur = new THREE.MeshStandardMaterial({ map: paint(["#f3f0e8", "#d9d4ca", "#ffffff"]), roughness: 1 });
  const part = (material, [w, h, d], [x, y, z], lean = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.rotation.z = lean;
    return mesh;
  };
  const group = new THREE.Group();
  group.add(
    part(fur, [10.2, 2.4, 10.2], [0, 8.1, 0]), // the white brim, round the hair layer
    part(red, [9, 2.4, 9], [0, 10.3, -0.2]),
    part(red, [7, 2.2, 7], [0.8, 12.3, -0.4], -0.12),
    part(red, [5, 2, 5], [2.3, 13.8, -0.5], -0.4),
    part(red, [3.4, 2, 3.4], [4.3, 14.1, -0.6], -0.95),
    part(fur, [3, 3, 3], [6.1, 12.7, -0.6]) // the bobble
  );
  return {
    group,
    dispose() {
      for (const m of [red, fur]) {
        m.map.dispose();
        m.dispose();
      }
    },
  };
}

function pixelTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A soft contact shadow, a little towards where the sun throws shadows.
export function makeShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(52, 40, 30, 0.55)");
  grad.addColorStop(0.55, "rgba(52, 40, 30, 0.3)");
  grad.addColorStop(1, "rgba(52, 40, 30, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  mesh.scale.set(0.95, 1, 0.75);
  return mesh;
}
const sun = new THREE.Vector3(...WORLD.sunDir).normalize();
const SHADOW_OFFSET = new THREE.Vector2(-sun.x, -sun.z).normalize().multiplyScalar(0.25);

// A pivot at the hips (local y = hipY) whose children keep their own coordinates.
function hipPivot(hipY, children) {
  const pivot = new THREE.Group();
  pivot.position.y = hipY;
  const inner = new THREE.Group();
  inner.position.y = -hipY;
  pivot.add(inner);
  children.forEach((child) => inner.add(child));
  return pivot;
}

function createRig() {
  const player = new PlayerObject();
  player.scale.setScalar(SCALE);
  player.cape.visible = false;
  // head, body and arms (and the cape on the back) bow from the hips
  const skin = player.skin;
  const waist = hipPivot(-12, [skin.head, skin.body, skin.leftArm, skin.rightArm]);
  skin.add(waist);
  const capeWaist = hipPivot(skin.position.y - 12, [player.cape]);
  player.add(capeWaist);

  const body = new THREE.Group();
  body.visible = false; // until the skin is there
  body.add(player);
  const shadow = makeShadow();
  shadow.visible = false;
  const group = new THREE.Group();
  group.add(body, shadow);

  const armor = new ArmorRig(player, { colorSpace: THREE.SRGBColorSpace });
  const hat = CHRISTMAS ? createSantaHat() : null;
  if (hat) skin.head.add(hat.group); // before the materials are gathered: it fades with the walker
  // every material, with how it is set up when fully there (see setFade)
  const materials = new Map();
  group.traverse((o) => {
    if (o.material && !materials.has(o.material)) {
      materials.set(o.material, { opacity: o.material.opacity, transparent: o.material.transparent });
    }
  });

  return { group, body, player, waist, capeWaist, shadow, armor, hat, materials, fade: 1, skinTexture: null, capeTexture: null };
}

// In the hero the big model already stands over the gate: the walker only
// fades in as the hero copy fades out. Opaque parts turn transparent just
// for the fade.
function setFade(rig, fade) {
  if (fade === rig.fade) return;
  rig.fade = fade;
  rig.group.visible = fade > 0;
  for (const [material, full] of rig.materials) {
    material.opacity = full.opacity * fade;
    const transparent = full.transparent || fade < 1;
    if (material.transparent !== transparent) {
      material.transparent = transparent;
      material.needsUpdate = true;
    }
  }
}

// The first time the walker is drawn, and again the first time it is drawn
// fully opaque, three.js compiles its shaders: the page froze for a few
// hundred milliseconds, right while scrolling through the gate. That happens
// here instead, as soon as its look is in place and long before it shows —
// for both material states (see setFade) — and its textures go up too.
export function compileScene(gl, scene, camera) {
  // gl.compile() walks the whole scene and trips over objects that hold a
  // material without being drawn themselves (skinview3d's cape, elytra and
  // ears groups): they step aside for the moment
  const stray = [];
  scene.traverse((o) => {
    if (o.material && !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) stray.push([o, o.material]);
  });
  try {
    stray.forEach(([o]) => (o.material = undefined));
    gl.compile(scene, camera);
  } finally {
    stray.forEach(([o, material]) => (o.material = material));
  }
}

function warmUp(rig, gl, scene, camera) {
  const was = rig.fade;
  try {
    for (const fade of [0.5, 1]) {
      setFade(rig, fade);
      compileScene(gl, scene, camera);
    }
    rig.group.traverse((o) => {
      for (const texture of [o.material?.map, o.material?.alphaMap]) if (texture?.image) gl.initTexture(texture);
    });
  } catch {
    // only a head start: the walker still works without it
  } finally {
    setFade(rig, was);
  }
}

function disposeRig(rig) {
  rig.armor.dispose();
  rig.hat?.dispose();
  rig.skinTexture?.dispose();
  rig.capeTexture?.dispose();
  const { skin, cape, elytra, ears } = rig.player;
  [skin.layer1Material, skin.layer1MaterialBiased, skin.layer2Material, skin.layer2MaterialBiased, cape.material, elytra.material, ears.material].forEach(
    (m) => m.dispose()
  );
  rig.group.traverse((o) => o.geometry?.dispose());
  rig.shadow.material.map.dispose();
  rig.shadow.material.dispose();
}

export default function Walker({ camZRef, progressRef, walkerRef }) {
  const { gl, scene, camera } = useThree();
  const [rig, setRig] = useState(null);
  const [look, setLook] = useState(() => walkerLook(getWalker()));
  const [outfit, setOutfit] = useState(() => getWalker().outfit);

  useEffect(() => {
    const r = createRig();
    setRig(r);
    return () => {
      setRig(null);
      disposeRig(r);
    };
  }, []);

  useEffect(
    () =>
      onWalkerChange((s) => {
        setLook(walkerLook(s));
        setOutfit(s.outfit);
      }),
    []
  );

  const skinUrl = look?.skinUrl;
  const model = look?.model;
  const capeHash = look?.capeHash;

  // the newest skin wins, however long an older one takes to load
  useEffect(() => {
    if (!rig || !skinUrl) return;
    let cancelled = false;
    loadImage(skinUrl)
      .catch(() => loadImage(DEFAULT_SKIN_URL))
      .then(
        (img) => {
          if (cancelled) return;
          const canvas = document.createElement("canvas");
          loadSkinToCanvas(canvas, img); // also turns old 64×32 skins into 64×64
          rig.skinTexture?.dispose();
          rig.skinTexture = pixelTexture(canvas);
          rig.player.skin.map = rig.skinTexture;
          rig.player.skin.modelType = MODEL_TYPES[model] ?? inferModelType(canvas);
          rig.body.visible = rig.shadow.visible = true;
          warmUp(rig, gl, scene, camera);
        },
        () => {}
      );
    return () => {
      cancelled = true;
    };
  }, [rig, skinUrl, model, gl, scene, camera]);

  useEffect(() => {
    if (!rig) return;
    if (!capeHash) {
      rig.player.cape.visible = false;
      return;
    }
    let cancelled = false;
    loadImage(capeTextureUrl(capeHash)).then(
      (img) => {
        if (cancelled) return;
        const canvas = document.createElement("canvas");
        loadCapeToCanvas(canvas, img);
        rig.capeTexture?.dispose();
        rig.capeTexture = pixelTexture(canvas);
        rig.player.cape.map = rig.capeTexture;
        rig.player.cape.visible = true;
        warmUp(rig, gl, scene, camera);
      },
      () => {
        if (!cancelled) rig.player.cape.visible = false;
      }
    );
    return () => {
      cancelled = true;
    };
  }, [rig, capeHash, gl, scene, camera]);

  useEffect(() => {
    if (!rig) return;
    let cancelled = false;
    rig.armor.update(outfit).then(() => {
      if (cancelled) return;
      // the Santa hat makes way for a helmet (one that failed to load leaves it on)
      if (rig.hat) rig.hat.group.visible = !rig.armor.slots.head?.meshes.some((mesh) => mesh.visible);
      warmUp(rig, gl, scene, camera);
    });
    return () => {
      cancelled = true;
    };
  }, [rig, outfit, gl, scene, camera]);

  const motion = useRef(null);

  useFrame((state, rawDelta) => {
    if (!rig) return;
    const dt = Math.min(rawDelta, 0.1);
    const camZ = camZRef.current;
    const { gate, atEnd } = progressRef.current;
    setFade(rig, smoothstep(gate, 0.12, 0.4)); // exactly 0 / 1 outside that range
    // its place: a few steps ahead of the camera, once the camera has come up to the gate
    const follow = Math.min(START_Z, camZ - LEAD);

    let m = motion.current;
    if (!m) {
      // first frame: wherever the page already is (reloaded halfway down) —
      // facing the visitor while still waiting at the gate
      const yaw = follow < START_Z ? Math.PI : 0;
      m = motion.current = {
        z: follow,
        ahead: 0,
        camZ,
        drift: 0,
        phase: 0,
        amp: 0,
        yaw,
        facing: yaw,
        since: 0,
        bow: 0,
        raise: 0,
        v: 0, // smoothed speed
        sprinting: false,
        sprint: 0, // 0 walking … 1 sprinting, eased
        jump: -1, // seconds into the current jump, -1 on the ground
        ground: 0, // seconds on the ground since the last jump
      };
    }

    // how far it has walked ahead of its place on its own: on to the shrine at
    // the end of the page, back again as soon as the page scrolls up
    const room = Math.max(0, follow - SHRINE_Z);
    m.ahead = atEnd ? m.ahead + WALK_SPEED * dt : m.ahead - RETURN_SPEED * dt;
    m.ahead = THREE.MathUtils.clamp(m.ahead, 0, room);
    const lastZ = m.z;
    m.z = follow - m.ahead;

    const dz = m.z - lastZ;
    const speed = Math.abs(dz) / Math.max(dt, 1e-4);
    // which way it is heading — while it waits at the gate, the way the camera
    // comes, so it has turned to lead the way before it sets off
    const heading = dz !== 0 ? dz : camZ - m.camZ;
    m.camZ = camZ;
    if (heading !== 0) m.drift = Math.sign(heading) === Math.sign(m.drift) ? m.drift + heading : heading;
    if (m.drift > TURN_BACK) m.facing = 0;
    else if (m.drift < -TURN_AHEAD) m.facing = Math.PI;
    m.yaw = damp(m.yaw, m.facing, 6, dt);
    const arrived = atEnd && m.z <= SHRINE_Z + 0.01;

    // --- sprinting on a fast scroll (scroll speed jitters frame to frame, so
    // it goes by the smoothed speed, with a gap between on and off)
    m.v = damp(m.v, speed, 4, dt);
    if (m.v > SPRINT_ON && !arrived) m.sprinting = true;
    else if (m.v < SPRINT_OFF || arrived) m.sprinting = false;
    m.sprint = damp(m.sprint, m.sprinting ? 1 : 0, 6, dt);

    // ... and jumping while it sprints: it always finishes a jump it started
    if (m.jump >= 0) {
      m.jump += dt;
      if (m.jump >= JUMP_TIME) {
        m.jump = -1;
        m.ground = 0;
      }
    } else {
      m.ground += dt;
      if (m.sprinting && m.sprint > 0.6 && m.ground >= JUMP_GAP) m.jump = 0;
    }
    const u = m.jump >= 0 ? m.jump / JUMP_TIME : 0;
    const lift = 4 * JUMP_HEIGHT * u * (1 - u);

    // a fast scroll covers metres per frame: past a brisk walk the legs keep
    // that pace instead of strobing (a sprint's pace when sprinting)
    const cadence = THREE.MathUtils.lerp(MAX_CADENCE, SPRINT_CADENCE, m.sprint);
    m.phase += Math.min((Math.abs(dz) / STRIDE) * Math.PI * 2, cadence * dt);
    m.amp = damp(m.amp, Math.min(1, speed / 2.2), 9, dt);

    m.since = arrived ? m.since + dt : 0;
    const pose = arrived ? ritualPose(m.since) : AT_REST;
    m.bow = damp(m.bow, pose.bow, 14, dt);
    m.raise = damp(m.raise, pose.raise, 14, dt);

    const ground = groundHeightAt(X, m.z);
    rig.body.position.set(X, ground + HALF_HEIGHT + lift, m.z);
    rig.body.rotation.y = m.yaw;
    rig.shadow.position.set(X + SHADOW_OFFSET.x, ground + 0.01, m.z + SHADOW_OFFSET.y);
    rig.shadow.rotation.y = m.yaw;
    // smaller and fainter while it is up in the air
    const up = lift / JUMP_HEIGHT;
    rig.shadow.scale.set(0.95 * (1 - 0.3 * up), 1, 0.75 * (1 - 0.3 * up));
    // for the dragon flying alongside (see Dragon.jsx)
    if (walkerRef) walkerRef.current = { x: X, z: m.z, yaw: m.yaw, speed, fade: rig.fade };

    // --- pose (angles as in skinview3d's walking / idle animations)
    const skin = rig.player.skin;
    const t = state.clock.elapsedTime;
    const swing = Math.sin(m.phase) * m.amp;
    const legSwing = THREE.MathUtils.lerp(0.62, 0.95, m.sprint);
    skin.leftLeg.rotation.x = legSwing * swing;
    skin.rightLeg.rotation.x = -legSwing * swing;

    const rest = (Math.PI * 0.02 + Math.cos(t * 2) * 0.03) * (1 - m.raise);
    const inward = m.raise * (0.22 + 0.18 * pose.clap); // hands meet on a clap
    const armSwing = THREE.MathUtils.lerp(0.55, 1.0, m.sprint);
    skin.leftArm.rotation.x = THREE.MathUtils.lerp(-armSwing * swing, -1.3, m.raise);
    skin.rightArm.rotation.x = THREE.MathUtils.lerp(armSwing * swing, -1.3, m.raise);
    skin.leftArm.rotation.z = rest - inward;
    skin.rightArm.rotation.z = -rest + inward;

    skin.head.rotation.y = Math.sin(m.phase / 4) * 0.15 * m.amp;
    skin.head.rotation.x = 0.12 * m.raise; // eyes on the hands while clapping

    const lean = BOW * m.bow + 0.05 * m.amp + 0.22 * m.sprint; // leans into a sprint
    rig.waist.rotation.x = lean;
    rig.capeWaist.rotation.x = lean;
    // the cape lifts as the walker gets going
    rig.player.cape.rotation.x = Math.PI * 0.06 + 0.3 * m.amp + 0.35 * m.sprint + Math.sin(t * 1.7) * 0.02;
  });

  return rig ? <primitive object={rig.group} /> : null;
}
