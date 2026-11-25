// Who walks down the path to the shrine in the 3D world: the owner, or — once a
// visitor has looked up their own profile in the wardrobe — the visitor. A plain
// module store (like the world's pause switch in world.js): the hero viewer and
// the wardrobe write to it, the walker inside the R3F canvas reads it.
//
// look = { skinUrl, model: "slim" | "classic" | null, capeHash | null }
import { skinUrlFor } from "./skin.js";
import { trimmedUuid } from "./profile.js";

const VISITOR_KEY = "walker-visitor";

function loadVisitor() {
  try {
    const stored = JSON.parse(localStorage.getItem(VISITOR_KEY));
    if (stored?.profile?.uuid) return { profile: stored.profile, capeHash: stored.capeHash ?? null };
  } catch {
    // private window / blocked storage / old data: the owner walks
  }
  return null;
}

let state = { owner: null, visitor: loadVisitor(), outfit: null };
const listeners = new Set();

function update(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener(state));
}

export const getWalker = () => state;

export function onWalkerChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The look the walker should wear right now.
export function walkerLook({ owner, visitor }) {
  if (visitor) {
    const { profile, capeHash } = visitor;
    return {
      // same rule as the wardrobe's model
      skinUrl: profile.skinUrl ?? skinUrlFor(trimmedUuid(profile.uuid)),
      model: profile.model ?? null,
      capeHash,
    };
  }
  return owner;
}

export const setWalkerOwner = (owner) => update({ owner });
export const setWalkerOutfit = (outfit) => update({ outfit });

// visitor = { profile (as from lookupProfile), capeHash } or null for the owner.
// Remembered, so the visitor keeps walking on their next visit too.
export function setWalkerVisitor(visitor) {
  update({ visitor });
  try {
    if (visitor) localStorage.setItem(VISITOR_KEY, JSON.stringify(visitor));
    else localStorage.removeItem(VISITOR_KEY);
  } catch {
    // not remembered — still applies for this visit
  }
}
