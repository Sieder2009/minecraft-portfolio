import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PlayerObject } from "skinview3d";
import { inferModelType, loadCapeToCanvas, loadSkinToCanvas } from "skinview-utils";
import { ArmorRig } from "../../../lib/armor.js";
import { capeTextureUrl } from "../../../lib/capes.js";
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

const SCALE = 0.9375 / 16; // the game draws the 32 px tall model 1.875 m tall
const HALF_HEIGHT = 16 * SCALE; // the model's origin is at its middle
const X = 0.6; // a little right of the centreline
const START_Z = -1.6; // just through the gate
const LEAD = 9; // metres ahead of the camera
const SHRINE_Z = -156; // where it stops: through the second torii, before the hall
const WALK_SPEED = 4.3; // m/s, the game's walking speed
const RETURN_SPEED = 10; // hurrying back when the page scrolls up again
const STRIDE = 1.5; // metres per full leg cycle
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
function pixelTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A soft contact shadow, a little towards where the sun throws shadows.
function makeShadow() {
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
  // every material, with how it is set up when fully there (see setFade)
  const materials = new Map();
  group.traverse((o) => {
    if (o.material && !materials.has(o.material)) {
      materials.set(o.material, { opacity: o.material.opacity, transparent: o.material.transparent });
    }
  });

  return { group, body, player, waist, capeWaist, shadow, armor, materials, fade: 1, skinTexture: null, capeTexture: null };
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

function disposeRig(rig) {
  rig.armor.dispose();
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

export default function Walker({ camZRef, progressRef }) {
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
        },
        () => {}
      );
    return () => {
      cancelled = true;
    };
  }, [rig, skinUrl, model]);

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
      },
      () => {
        if (!cancelled) rig.player.cape.visible = false;
      }
    );
    return () => {
      cancelled = true;
    };
  }, [rig, capeHash]);

  useEffect(() => {
    rig?.armor.update(outfit);
  }, [rig, outfit]);

  const motion = useRef(null);

  useFrame((state, rawDelta) => {
    if (!rig) return;
    const dt = Math.min(rawDelta, 0.1);
    const camZ = camZRef.current;
    const { gate, atEnd } = progressRef.current;
    setFade(rig, smoothstep(gate, 0.12, 0.4)); // exactly 0 / 1 outside that range
    // never further back than a few steps ahead of the camera
    const follow = Math.min(START_Z, camZ - LEAD);

    let m = motion.current;
    if (!m) {
      // first frame: wherever the page already is (reloaded halfway down) —
      // facing the visitor while still waiting at the gate
      const yaw = follow < START_Z ? Math.PI : 0;
      m = motion.current = { z: follow, phase: 0, amp: 0, yaw, facing: yaw, since: 0, bow: 0, raise: 0 };
    }

    const lastZ = m.z;
    m.z = Math.min(m.z, follow);
    if (atEnd) m.z = Math.max(SHRINE_Z, m.z - WALK_SPEED * dt);
    else if (m.z < follow) m.z = Math.min(follow, m.z + RETURN_SPEED * dt);

    const dz = m.z - lastZ;
    const speed = Math.abs(dz) / Math.max(dt, 1e-4);
    if (speed > 0.3) m.facing = dz < 0 ? Math.PI : 0;
    m.yaw = damp(m.yaw, m.facing, 6, dt);
    // a very fast scroll covers metres per frame: cap the step so the legs
    // still read as walking instead of strobing
    m.phase += Math.min((Math.abs(dz) / STRIDE) * Math.PI * 2, 0.7);
    m.amp = damp(m.amp, Math.min(1, speed / 2.2), 9, dt);

    const arrived = atEnd && m.z <= SHRINE_Z + 0.01;
    m.since = arrived ? m.since + dt : 0;
    const pose = arrived ? ritualPose(m.since) : AT_REST;
    m.bow = damp(m.bow, pose.bow, 14, dt);
    m.raise = damp(m.raise, pose.raise, 14, dt);

    const ground = groundHeightAt(X, m.z);
    rig.body.position.set(X, ground + HALF_HEIGHT, m.z);
    rig.body.rotation.y = m.yaw;
    rig.shadow.position.set(X + SHADOW_OFFSET.x, ground + 0.01, m.z + SHADOW_OFFSET.y);
    rig.shadow.rotation.y = m.yaw;

    // --- pose (angles as in skinview3d's walking / idle animations)
    const skin = rig.player.skin;
    const t = state.clock.elapsedTime;
    const swing = Math.sin(m.phase) * m.amp;
    skin.leftLeg.rotation.x = 0.62 * swing;
    skin.rightLeg.rotation.x = -0.62 * swing;

    const rest = (Math.PI * 0.02 + Math.cos(t * 2) * 0.03) * (1 - m.raise);
    const inward = m.raise * (0.22 + 0.18 * pose.clap); // hands meet on a clap
    skin.leftArm.rotation.x = THREE.MathUtils.lerp(-0.55 * swing, -1.3, m.raise);
    skin.rightArm.rotation.x = THREE.MathUtils.lerp(0.55 * swing, -1.3, m.raise);
    skin.leftArm.rotation.z = rest - inward;
    skin.rightArm.rotation.z = -rest + inward;

    skin.head.rotation.y = Math.sin(m.phase / 4) * 0.15 * m.amp;
    skin.head.rotation.x = 0.12 * m.raise; // eyes on the hands while clapping

    const lean = BOW * m.bow + 0.05 * m.amp;
    rig.waist.rotation.x = lean;
    rig.capeWaist.rotation.x = lean;
    // the cape lifts as the walker gets going
    rig.player.cape.rotation.x = Math.PI * 0.06 + 0.3 * m.amp + Math.sin(t * 1.7) * 0.02;
  });

  return rig ? <primitive object={rig.group} /> : null;
}
