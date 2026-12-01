/*
 * Body lock for the stage rig.
 *
 * The posts "Keeping one face" and "He stopped looking like himself" give the
 * law. This file holds that law as data. The rig builds from it. The engine
 * measures the rig against it and stops if the rig is wrong.
 *
 * This file does not import three. The page frontmatter can read it.
 */

export const BODY_LOCK = {
  optics: 1,
  sockets: 1,
  mouths: 0,
  copperPlates: 1,
  plateSeams: 1,
  plateBolts: 3,
  chestPorts: 1,
  opticSide: "viewer-left",
  socketSide: "viewer-right",
  plateSide: "his-left",
  /** The optic is warm phosphor green. It is not cyan. It is not amber. */
  opticColor: "#9bb84a",
  foxLegs: 3,
  foxStump: "left-hind",
} as const;

/** The HUD shows this line beside each shot. */
export const CONTINUITY_LINE =
  "One optic, viewer-left. Empty socket. No mouth. Copper plate on his left. Fox left hind is a stump.";

/** Mesh names that the checker counts. */
export const LOCK_PART = {
  optic: "lock:optic",
  socket: "lock:socket",
  copperPlate: "lock:copper-plate",
  plateSeam: "lock:plate-seam",
  plateBolt: "lock:plate-bolt",
  chestPort: "lock:chest-port",
  foxLeg: "lock:fox-leg",
  foxStump: "lock:fox-stump",
} as const;

/**
 * A node with one of these words in its name is a kill.
 * The rig has no code that makes such a node.
 */
const KILL_WORDS = ["mouth", "smile", "grin", "teeth", "visor", "ear-lamp"] as const;

export type ViewerSide = "viewer-left" | "viewer-right" | "centre";
export type BodySide = "his-left" | "his-right" | "centre";
export type FoxCorner = "left-fore" | "right-fore" | "left-hind" | "right-hind";

/**
 * One named part, in the space of its character.
 * The character faces +Z. Its left is +X.
 */
export interface LockPart {
  name: string;
  x: number;
  z: number;
  /** True when the material of the part emits light. */
  glows: boolean;
}

export interface BodyReading {
  optics: number;
  sockets: number;
  mouths: number;
  copperPlates: number;
  plateSeams: number;
  plateBolts: number;
  chestPorts: number;
  /** Sockets that emit light. The lock permits zero. */
  litSockets: number;
  /** Optics that can emit light. The lock permits one. */
  litOptics: number;
  opticSide: ViewerSide | null;
  socketSide: ViewerSide | null;
  plateSide: BodySide | null;
}

export interface FoxReading {
  legs: number;
  stumps: number;
  stumpCorner: FoxCorner | null;
  legCorners: FoxCorner[];
}

const SIDE_DEADBAND = 0.01;

/** A front view puts his left (+X) on the right of the frame. */
export function viewerSideOf(x: number): ViewerSide {
  if (x > SIDE_DEADBAND) return "viewer-right";
  if (x < -SIDE_DEADBAND) return "viewer-left";
  return "centre";
}

export function bodySideOf(x: number): BodySide {
  if (x > SIDE_DEADBAND) return "his-left";
  if (x < -SIDE_DEADBAND) return "his-right";
  return "centre";
}

export function foxCornerOf(x: number, z: number): FoxCorner {
  const side = x >= 0 ? "left" : "right";
  const end = z >= 0 ? "fore" : "hind";
  return `${side}-${end}`;
}

function named(parts: readonly LockPart[], name: string): LockPart[] {
  return parts.filter((part) => part.name === name);
}

function isKill(name: string): boolean {
  const lower = name.toLowerCase();
  return KILL_WORDS.some((word) => lower.includes(word));
}

export function readBody(parts: readonly LockPart[]): BodyReading {
  const optics = named(parts, LOCK_PART.optic);
  const sockets = named(parts, LOCK_PART.socket);
  const plates = named(parts, LOCK_PART.copperPlate);

  return {
    optics: optics.length,
    sockets: sockets.length,
    mouths: parts.filter((part) => isKill(part.name)).length,
    copperPlates: plates.length,
    plateSeams: named(parts, LOCK_PART.plateSeam).length,
    plateBolts: named(parts, LOCK_PART.plateBolt).length,
    chestPorts: named(parts, LOCK_PART.chestPort).length,
    litSockets: sockets.filter((part) => part.glows).length,
    litOptics: optics.filter((part) => part.glows).length,
    opticSide: optics.length === 1 ? viewerSideOf(optics[0].x) : null,
    socketSide: sockets.length === 1 ? viewerSideOf(sockets[0].x) : null,
    plateSide: plates.length === 1 ? bodySideOf(plates[0].x) : null,
  };
}

export function readFox(parts: readonly LockPart[]): FoxReading {
  const legs = named(parts, LOCK_PART.foxLeg);
  const stumps = named(parts, LOCK_PART.foxStump);

  return {
    legs: legs.length,
    stumps: stumps.length,
    stumpCorner:
      stumps.length === 1 ? foxCornerOf(stumps[0].x, stumps[0].z) : null,
    legCorners: legs.map((leg) => foxCornerOf(leg.x, leg.z)),
  };
}

function expect(
  faults: string[],
  label: string,
  found: number | string | null,
  wanted: number | string,
): void {
  if (found !== wanted) {
    faults.push(`${label}: found ${String(found)}, the lock is ${String(wanted)}`);
  }
}

/** Returns one line for each fault. An empty list is a pass. */
export function checkBodyLock(reading: BodyReading): string[] {
  const faults: string[] = [];
  expect(faults, "optics", reading.optics, BODY_LOCK.optics);
  expect(faults, "lit optics", reading.litOptics, BODY_LOCK.optics);
  expect(faults, "sockets", reading.sockets, BODY_LOCK.sockets);
  expect(faults, "lit sockets", reading.litSockets, 0);
  expect(faults, "mouth parts", reading.mouths, BODY_LOCK.mouths);
  expect(faults, "copper plates", reading.copperPlates, BODY_LOCK.copperPlates);
  expect(faults, "plate seams", reading.plateSeams, BODY_LOCK.plateSeams);
  expect(faults, "plate bolts", reading.plateBolts, BODY_LOCK.plateBolts);
  expect(faults, "chest ports", reading.chestPorts, BODY_LOCK.chestPorts);
  expect(faults, "optic side", reading.opticSide, BODY_LOCK.opticSide);
  expect(faults, "socket side", reading.socketSide, BODY_LOCK.socketSide);
  expect(faults, "plate side", reading.plateSide, BODY_LOCK.plateSide);
  return faults;
}

/** Returns one line for each fault. An empty list is a pass. */
export function checkFoxLock(reading: FoxReading): string[] {
  const faults: string[] = [];
  expect(faults, "fox legs", reading.legs, BODY_LOCK.foxLegs);
  expect(faults, "fox stumps", reading.stumps, 1);
  expect(faults, "fox stump", reading.stumpCorner, BODY_LOCK.foxStump);
  if (reading.legCorners.includes(BODY_LOCK.foxStump)) {
    faults.push(`fox legs: a full leg is at ${BODY_LOCK.foxStump}`);
  }
  if (new Set(reading.legCorners).size !== reading.legCorners.length) {
    faults.push("fox legs: two legs are at one corner");
  }
  return faults;
}

export function assertLock(body: BodyReading, fox: FoxReading): void {
  const faults = [...checkBodyLock(body), ...checkFoxLock(fox)];
  if (faults.length > 0) {
    throw new Error(`The rig fails the body lock. ${faults.join(". ")}.`);
  }
}

/** One short sentence for the HUD. */
export function lockSummary(body: BodyReading, fox: FoxReading): string {
  return [
    `${body.optics} optic`,
    `${body.sockets} socket`,
    `${body.mouths} mouths`,
    `${body.copperPlates} copper plate`,
    `${body.plateBolts} bolts`,
    `${fox.legs} fox legs`,
  ].join(", ");
}
