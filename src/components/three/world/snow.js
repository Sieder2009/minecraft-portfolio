import * as THREE from "three";
import { SEASON } from "../../../lib/season.js";

// Snow for the winter world (see lib/season.js).
//
// Every surface that faces the sky turns white: the ground, the tops of the
// kerbs and lantern roofs, the upper side of every branch, the torii's beams.
// It is one small step added to three.js's own Lambert / Standard shaders,
// after the material has its colour and normal and before it is lit, so the
// snow is lit, shaded and fogged like everything else. Only materials that
// ask for it get it (coverWithSnow): the walker and the dragon stay clean.

export const WINTER = SEASON === "winter";

// Fresh snow: an albedo a touch blue like snow in the shade, plus a little
// light of its own — the world is lit for soft spring colours, and snow only
// reads as snow when it is clearly the brightest thing around.
export const SNOW_GLSL = /* glsl */ `
const vec3 SNOW_ALBEDO = vec3(0.95, 0.97, 1.0);
const vec3 SNOW_GLOW = vec3(0.07, 0.075, 0.085);
`;

const CHUNK = "emissivemap_fragment";
if (!THREE.ShaderChunk[CHUNK].includes("SNOW_COVER")) {
  THREE.ShaderChunk[CHUNK] =
    /* glsl */ `
#ifdef SNOW_COVER
{
  ${SNOW_GLSL}
  // how much the surface faces up, in world space
  float snowUp = inverseTransformDirection(normal, viewMatrix).y;
  float snowAmt = smoothstep(SNOW_FROM, SNOW_FROM + 0.3, snowUp) * SNOW_COVER;
  diffuseColor.rgb = mix(diffuseColor.rgb, SNOW_ALBEDO, snowAmt);
  totalEmissiveRadiance += SNOW_GLOW * snowAmt;
}
#endif
` + THREE.ShaderChunk[CHUNK];
}

// amount: 0 … 1, how white a flat, upward surface gets
// from: how steep a surface may be and still hold snow (world normal.y where it starts)
export function coverWithSnow(material, amount = 1, from = 0.35) {
  if (!WINTER || !material) return material;
  material.defines = { ...(material.defines ?? {}), SNOW_COVER: amount.toFixed(3), SNOW_FROM: from.toFixed(3) };
  material.needsUpdate = true;
  return material;
}
