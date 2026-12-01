/*
 * The stage rig: Rustboy, the fox, and the petrel.
 *
 * One function builds each character. Each shot uses the same objects, so the
 * body lock holds on each plate. The poses are code. There are no clips and no
 * morph targets.
 *
 * Each character faces +Z. Its left is +X. Units are metres.
 */

import {
  BackSide,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  Vector4,
  type ColorRepresentation,
  type Material,
  type Object3D,
  type Side,
} from "three";

import {
  BODY_LOCK,
  LOCK_PART,
  readBody,
  readFox,
  type BodyReading,
  type FoxReading,
  type LockPart,
} from "./lock";

/* ---- procedural surface ------------------------------------------------ */

/** Value noise for each stage shader. */
export const NOISE_GLSL = /* glsl */ `
float stHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float stNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(stHash(i), stHash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(stHash(i + vec3(0.0, 1.0, 0.0)), stHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(stHash(i + vec3(0.0, 0.0, 1.0)), stHash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(stHash(i + vec3(0.0, 1.0, 1.0)), stHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
// The turn between two octaves hides the grid of the noise.
const mat3 stTurn = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float stFbm(vec3 p) {
  float amp = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    sum += amp * stNoise(p);
    p = stTurn * p * 2.03 + vec3(17.1, 3.7, 9.2);
    amp *= 0.5;
  }
  return sum;
}
`;

export interface SurfaceOptions {
  base: ColorRepresentation;
  /** Colour of the low areas. */
  dark: ColorRepresentation;
  /** Colour of the patches: orange rust, moss, verdigris. */
  tint: ColorRepresentation;
  /** Noise cells for each unit. */
  scale: number;
  roughness: number;
  metalness: number;
  /** Height of the relief, in units. */
  bump?: number;
  /** Amount of small dark pits, from 0 to 1. The default is 1. */
  pits?: number;
  /** 0 is dry. 1 is wet. */
  wet?: number;
  /** Amount of flat water on level ground, from 0 to 1. World space only. */
  puddles?: number;
  /** "local" keeps the pattern on the part. "world" keeps it on the set. */
  space?: "local" | "world";
  side?: Side;
  /** Round holes in a sphere. Each value is a direction and a cosine. */
  holes?: readonly [Vector4, Vector4];
}

/**
 * A physically based material with procedural colour, roughness and relief.
 * The noise comes from the position, so the parts need no texture files and
 * no texture coordinates.
 */
export function surfaceMaterial(options: SurfaceOptions): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: options.roughness,
    metalness: options.metalness,
    side: options.side ?? FrontSide,
  });

  const puddles = options.puddles ?? 0;
  const uniforms = {
    stBase: { value: new Color(options.base) },
    stDark: { value: new Color(options.dark) },
    stTint: { value: new Color(options.tint) },
    stParams: {
      value: new Vector4(
        options.scale,
        options.bump ?? 0,
        options.wet ?? 0,
        0.28 + 0.3 * puddles,
      ),
    },
    stPits: { value: options.pits ?? 1 },
    stHoleA: { value: options.holes?.[0] ?? new Vector4(0, 1, 0, 2) },
    stHoleB: { value: options.holes?.[1] ?? new Vector4(0, 1, 0, 2) },
  };

  const defines: Record<string, string> = {};
  if (options.space === "world") defines.ST_WORLD = "";
  if (puddles > 0) defines.ST_PUDDLES = "";
  if (options.holes) defines.ST_HOLES = "";
  material.defines = { ...material.defines, ...defines };
  material.userData.surface = uniforms;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vSurfPos;
varying float vSurfUp;`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
vec4 stWorld = vec4(transformed, 1.0);
vec3 stNormal = objectNormal;
#ifdef USE_INSTANCING
  stWorld = instanceMatrix * stWorld;
  stNormal = mat3(instanceMatrix) * stNormal;
#endif
#ifdef ST_WORLD
  vSurfPos = (modelMatrix * stWorld).xyz;
#else
  vSurfPos = transformed;
#endif
vSurfUp = normalize(mat3(modelMatrix) * stNormal).y;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vSurfPos;
varying float vSurfUp;
uniform vec3 stBase;
uniform vec3 stDark;
uniform vec3 stTint;
uniform vec4 stParams;
uniform float stPits;
uniform vec4 stHoleA;
uniform vec4 stHoleB;
${NOISE_GLSL}
vec3 stPerturb(vec3 surfPos, vec3 surfNormal, float height) {
  vec3 sigmaX = dFdx(surfPos);
  vec3 sigmaY = dFdy(surfPos);
  vec3 r1 = cross(sigmaY, surfNormal);
  vec3 r2 = cross(surfNormal, sigmaX);
  float det = dot(sigmaX, r1);
  vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * surfNormal - grad);
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
#ifdef ST_HOLES
  vec3 stDir = normalize(vSurfPos);
  if (dot(stDir, stHoleA.xyz) > stHoleA.w || dot(stDir, stHoleB.xyz) > stHoleB.w) discard;
#endif
vec3 stP = vSurfPos * stParams.x;
// The fine detail fades when one noise cell is smaller than one pixel.
float stFine = clamp(1.5 - length(fwidth(stP)) * 2.5, 0.0, 1.0);
vec3 stWarp = vec3(
  stNoise(stP * 1.3 + 5.0),
  stNoise(stP * 1.3 + 19.0),
  stNoise(stP * 1.3 + 37.0));
vec3 stQ = stP + 0.7 * (stWarp - 0.5);
float stA = stFbm(stQ);
float stB = mix(0.47, stFbm(stQ * 3.3 + 11.0), stFine);
float stPit = smoothstep(0.6, 0.86, stNoise(stTurn * stQ * 6.0 + 3.0)) * stFine * stPits;
float stPatch = smoothstep(0.42, 0.72, stB);
vec3 stCol = mix(stBase, stDark, smoothstep(0.3, 0.7, stA));
stCol = mix(stCol, stTint, stPatch * 0.65);
stCol *= 1.0 - 0.4 * stPit;
float stWetness = stParams.z;
float stPool = 0.0;
#ifdef ST_PUDDLES
  stPool = smoothstep(stParams.w, stParams.w - 0.1, stFbm(vSurfPos * 0.45 + 31.0))
    * smoothstep(0.8, 0.97, vSurfUp);
  stWetness = max(stWetness, stPool);
#endif
stCol *= mix(1.0, 0.45, stWetness);
diffuseColor.rgb *= stCol;
float stHeight = (stA * 0.7 + stB * 0.3 - stPit * 0.6) * stParams.y;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * (0.8 + 0.45 * stB) + 0.12 * stPatch, 0.05, 1.0);
roughnessFactor = mix(roughnessFactor, 0.08, stWetness * 0.85);
roughnessFactor = mix(roughnessFactor, 0.03, stPool);`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        /* glsl */ `#include <metalnessmap_fragment>
metalnessFactor *= (1.0 - 0.7 * stPatch) * (1.0 - stPool);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
// Flat water has no relief.
normal = normalize(mix(stPerturb(-vViewPosition, normal, stHeight), normal, stPool));`,
      );
  };

  return material;
}

/* ---- small builders ---------------------------------------------------- */

function part(
  geometry: BufferGeometry,
  material: Material,
  name = "",
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A sphere with the scale in the geometry, so the noise does not stretch. */
function blob(x: number, y: number, z: number, detail = 20): BufferGeometry {
  return new SphereGeometry(1, detail, Math.round(detail * 0.7)).scale(x, y, z);
}

/** A rod that hangs from its origin. */
function rod(top: number, bottom: number, length: number): BufferGeometry {
  return new CylinderGeometry(top, bottom, length, 16).translate(
    0,
    -length / 2,
    0,
  );
}

function joint(parent: Object3D, x: number, y: number, z: number, name = ""): Group {
  const group = new Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);

/* ---- Rustboy ------------------------------------------------------------ */

/** Proportions from the locked hero still. Total height is 1.2 units. */
export const RUSTBOY = {
  height: 1.2,
  headRadius: 0.18,
  hipHeight: 0.47,
  hipX: 0.082,
  thigh: 0.18,
  shin: 0.185,
  ankle: 0.105,
  spineY: 0.045,
  neckY: 0.318,
  headY: 0.187,
  shoulderX: 0.168,
  shoulderY: 0.255,
  upperArm: 0.15,
  foreArm: 0.15,
  eyeRadius: 0.047,
  /** Height of the middle of the chest above the feet. */
  chestHeight: 0.7,
  /** Length of one walk step. */
  step: 0.26,
} as const;

const TORSO_DEPTH = 0.72;
const TORSO_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0],
  [0.094, 0.002],
  [0.116, 0.03],
  [0.133, 0.12],
  [0.14, 0.2],
  [0.133, 0.262],
  [0.106, 0.298],
  [0.052, 0.314],
  [0.001, 0.318],
];

function torsoRadius(y: number): number {
  for (let i = 1; i < TORSO_PROFILE.length; i += 1) {
    const [r0, y0] = TORSO_PROFILE[i - 1];
    const [r1, y1] = TORSO_PROFILE[i];
    if (y <= y1) {
      const k = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
      return r0 + (r1 - r0) * Math.min(1, Math.max(0, k));
    }
  }
  return 0.001;
}

/** A point on the chest. Angle 0 is the sternum. A positive angle is his left. */
function torsoPoint(angle: number, y: number, lift: number): Vector3 {
  const r = torsoRadius(y) + lift;
  return new Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r * TORSO_DEPTH);
}

function torsoNormal(angle: number): Vector3 {
  return new Vector3(
    Math.sin(angle),
    0,
    Math.cos(angle) / TORSO_DEPTH,
  ).normalize();
}

/** The copper plate sits crooked on his left chest. */
const PLATE = {
  angle: (41 * Math.PI) / 180,
  y: 0.196,
  width: 0.1,
  height: 0.132,
  tilt: (-9 * Math.PI) / 180,
  lift: 0.0065,
  arcRadius: 0.135,
} as const;

function plateToChest(u: number, v: number, lift: number): Vector3 {
  const cos = Math.cos(PLATE.tilt);
  const sin = Math.sin(PLATE.tilt);
  const ru = u * cos - v * sin;
  const rv = u * sin + v * cos;
  return torsoPoint(PLATE.angle + ru / PLATE.arcRadius, PLATE.y + rv, lift);
}

/** A curved sheet on the chest. The outer ring of vertices makes the bevel. */
function sheetOnChest(
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  lift: number,
  cells: number,
): BufferGeometry {
  const rim = 0.004;
  const count = cells + 3;
  const positions: number[] = [];
  const indices: number[] = [];

  const axis = (index: number, from: number, to: number): number => {
    const k = Math.min(1, Math.max(0, (index - 1) / cells));
    const edge = index === 0 ? -rim : index === count - 1 ? rim : 0;
    return from + (to - from) * k + edge;
  };

  for (let j = 0; j < count; j += 1) {
    for (let i = 0; i < count; i += 1) {
      const border = i === 0 || j === 0 || i === count - 1 || j === count - 1;
      const point = plateToChest(
        axis(i, u0, u1),
        axis(j, v0, v1),
        border ? 0.0006 : lift,
      );
      positions.push(point.x, point.y, point.z);
    }
  }

  for (let j = 0; j < count - 1; j += 1) {
    for (let i = 0; i < count - 1; i += 1) {
      const a = j * count + i;
      const b = a + 1;
      const c = a + count;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function radialGlowTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const half = size / 2;
    const gradient = context.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.2, "#e0e0e0");
    gradient.addColorStop(0.5, "#6a6a6a");
    gradient.addColorStop(0.85, "#202020");
    gradient.addColorStop(1, "#0a0a0a");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
}

interface Arm {
  shoulder: Group;
  elbow: Group;
  hand: Group;
}

interface Leg {
  hip: Group;
  knee: Group;
  foot: Group;
}

export interface RustboyRig {
  root: Group;
  hips: Group;
  spine: Group;
  neck: Group;
  head: Group;
  armL: Arm;
  armR: Arm;
  legL: Leg;
  legR: Leg;
  /** 0 is a dark optic. 1 is a lit optic. */
  setOptic(power: number): void;
}

const OPTIC_INTENSITY = 3.1;
const OPTIC_LIGHT = 0.22;

interface RustboyMaterials {
  rust: MeshStandardMaterial;
  iron: MeshStandardMaterial;
  copper: MeshStandardMaterial;
  socket: MeshStandardMaterial;
}

function rustboyMaterials(): RustboyMaterials {
  return {
    rust: surfaceMaterial({
      base: "#62483a",
      dark: "#30251e",
      tint: "#84502e",
      scale: 13,
      roughness: 0.82,
      metalness: 0.42,
      bump: 0.0022,
    }),
    iron: surfaceMaterial({
      base: "#3b3029",
      dark: "#1b1512",
      tint: "#5f3a22",
      scale: 18,
      roughness: 0.7,
      metalness: 0.7,
      bump: 0.002,
    }),
    copper: surfaceMaterial({
      base: "#c67842",
      dark: "#8a4a28",
      tint: "#5f9a84",
      scale: 26,
      roughness: 0.38,
      metalness: 0.72,
      bump: 0.0012,
      pits: 0.4,
    }),
    socket: new MeshStandardMaterial({
      color: "#070605",
      roughness: 0.85,
      metalness: 0.1,
      side: BackSide,
    }),
  };
}

/** Direction of one eye from the centre of the head. */
function eyeDirection(sign: -1 | 1): Vector3 {
  return new Vector3(sign * 0.47, -0.07, 0.88).normalize();
}

function buildEye(
  head: Group,
  direction: Vector3,
  materials: RustboyMaterials,
): Group {
  const radius = RUSTBOY.eyeRadius;
  const rimDistance = Math.sqrt(RUSTBOY.headRadius ** 2 - radius ** 2);

  const eye = new Group();
  eye.position.copy(direction).multiplyScalar(rimDistance);
  eye.quaternion.setFromUnitVectors(FORWARD, direction);
  head.add(eye);

  const rim = part(new TorusGeometry(radius + 0.002, 0.0075, 10, 36), materials.iron);
  rim.position.z = 0.003;
  eye.add(rim);

  return eye;
}

function buildHead(head: Group, materials: RustboyMaterials): {
  lens: MeshStandardMaterial;
  light: PointLight;
} {
  const radius = RUSTBOY.eyeRadius;
  const holeCos = Math.cos(Math.asin(radius / RUSTBOY.headRadius));

  // His left is +X. A front view shows +X on the right of the frame.
  const opticDirection = eyeDirection(-1);
  const socketDirection = eyeDirection(1);

  const skin = surfaceMaterial({
    base: "#62483a",
    dark: "#30251e",
    tint: "#84502e",
    scale: 13,
    roughness: 0.82,
    metalness: 0.42,
    bump: 0.0022,
    holes: [
      new Vector4(opticDirection.x, opticDirection.y, opticDirection.z, holeCos),
      new Vector4(socketDirection.x, socketDirection.y, socketDirection.z, holeCos),
    ],
  });
  head.add(part(new SphereGeometry(RUSTBOY.headRadius, 56, 40), skin, "head-shell"));

  const bowl = (): BufferGeometry =>
    new SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)
      .rotateX(-Math.PI / 2)
      .scale(1, 1, 1.15);

  // The optic. It is the only eye that emits light.
  const optic = buildEye(head, opticDirection, materials);
  optic.add(part(bowl(), materials.socket));
  const lens = new MeshStandardMaterial({
    color: "#0c1005",
    emissive: new Color(BODY_LOCK.opticColor),
    emissiveMap: radialGlowTexture(),
    emissiveIntensity: OPTIC_INTENSITY,
    roughness: 0.25,
    metalness: 0,
  });
  const lensMesh = part(new CircleGeometry(radius * 0.84, 36), lens, LOCK_PART.optic);
  lensMesh.position.z = -0.016;
  lensMesh.castShadow = false;
  optic.add(lensMesh);
  const iris = part(new TorusGeometry(radius * 0.5, 0.0035, 8, 28), materials.iron);
  iris.position.z = -0.013;
  optic.add(iris);
  const light = new PointLight(BODY_LOCK.opticColor, OPTIC_LIGHT, 1.4, 2);
  light.position.z = 0.05;
  optic.add(light);

  // The empty socket. A dark recess with no light.
  const socket = buildEye(head, socketDirection, materials);
  socket.add(part(bowl(), materials.socket, LOCK_PART.socket));
  const mount = part(
    new CircleGeometry(radius * 0.42, 20),
    new MeshStandardMaterial({ color: "#15110e", roughness: 0.6, metalness: 0.6 }),
  );
  mount.position.z = -radius * 0.95;
  socket.add(mount);

  return { lens, light };
}

function buildChest(spine: Group, materials: RustboyMaterials): void {
  const points = TORSO_PROFILE.map(([r, y]) => new Vector2(r, y));
  // The turn puts the lathe seam on his back.
  const shell = new LatheGeometry(points, 40)
    .rotateY(Math.PI)
    .scale(1, 1, TORSO_DEPTH);
  spine.add(part(shell, materials.rust, "chest"));

  const collar = part(new TorusGeometry(0.052, 0.012, 8, 24), materials.iron);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.314;
  spine.add(collar);

  // Round port at the sternum.
  const port = new Group();
  const portY = 0.168;
  port.position.copy(torsoPoint(0, portY, 0.001));
  port.quaternion.setFromUnitVectors(FORWARD, torsoNormal(0));
  spine.add(port);
  port.add(part(new TorusGeometry(0.034, 0.0075, 10, 32), materials.iron, LOCK_PART.chestPort));
  port.add(part(new CircleGeometry(0.031, 28), materials.iron).translateZ(0.001));
  port.add(part(new TorusGeometry(0.017, 0.004, 8, 24), materials.rust).translateZ(0.003));
  port.add(part(new CylinderGeometry(0.008, 0.009, 0.008, 12).rotateX(Math.PI / 2), materials.rust).translateZ(0.004));

  // One crooked copper plate on his left chest, with a seam and three bolts.
  const halfW = PLATE.width / 2;
  const halfH = PLATE.height / 2;
  // The origin of the mesh is the middle of the plate. The checker reads it.
  const centre = plateToChest(0, 0, 0);
  const plate = part(
    sheetOnChest(-halfW, halfW, -halfH, halfH, PLATE.lift, 8).translate(
      -centre.x,
      -centre.y,
      -centre.z,
    ),
    materials.copper,
    LOCK_PART.copperPlate,
  );
  plate.position.copy(centre);
  spine.add(plate);

  const seamU = -halfW + 0.012;
  spine.add(
    part(
      sheetOnChest(seamU - 0.0025, seamU + 0.0025, -halfH + 0.004, halfH - 0.004, PLATE.lift + 0.003, 6),
      materials.iron,
      LOCK_PART.plateSeam,
    ),
  );

  const boltGeometry = new CylinderGeometry(0.0068, 0.0082, 0.006, 8);
  for (const v of [-0.042, 0.002, 0.044]) {
    const u = -halfW + 0.03;
    const bolt = part(boltGeometry, materials.iron, LOCK_PART.plateBolt);
    const cos = Math.cos(PLATE.tilt);
    const sin = Math.sin(PLATE.tilt);
    const angle = PLATE.angle + (u * cos - v * sin) / PLATE.arcRadius;
    bolt.position.copy(plateToChest(u, v, PLATE.lift + 0.003));
    bolt.quaternion.setFromUnitVectors(UP, torsoNormal(angle));
    spine.add(bolt);
  }
}

function buildArm(
  spine: Group,
  side: -1 | 1,
  materials: RustboyMaterials,
): Arm {
  const shoulder = joint(spine, side * RUSTBOY.shoulderX, RUSTBOY.shoulderY, 0);
  // A half turn on one side stops a mirror copy of the rust pattern.
  const turn = side === 1 ? Math.PI : 0;

  shoulder.add(part(blob(0.043, 0.043, 0.043), materials.rust).rotateY(turn));
  shoulder.add(part(rod(0.02, 0.018, RUSTBOY.upperArm), materials.rust).rotateY(turn));

  const elbow = joint(shoulder, 0, -RUSTBOY.upperArm, 0);
  elbow.add(part(blob(0.025, 0.025, 0.025, 14), materials.iron));
  elbow.add(part(rod(0.019, 0.026, RUSTBOY.foreArm), materials.rust).rotateY(turn));
  const cuff = part(new CylinderGeometry(0.029, 0.029, 0.022, 16), materials.iron);
  cuff.position.y = -RUSTBOY.foreArm + 0.03;
  elbow.add(cuff);

  const hand = joint(elbow, 0, -RUSTBOY.foreArm, 0);
  hand.add(part(blob(0.02, 0.02, 0.02, 12), materials.iron));
  hand.add(part(blob(0.014, 0.034, 0.027, 14).translate(0, -0.036, 0), materials.rust).rotateY(turn));

  // Three fingers and one thumb. The palm faces his body.
  const curl = -side * 0.3;
  for (const z of [-0.017, 0, 0.017]) {
    const finger = joint(hand, 0, -0.064, z);
    finger.rotation.z = curl;
    finger.add(part(new CapsuleGeometry(0.0068, 0.028, 4, 8).translate(0, -0.016, 0), materials.rust));
    const tip = joint(finger, 0, -0.034, 0);
    tip.rotation.z = curl * 1.3;
    tip.add(part(new CapsuleGeometry(0.006, 0.022, 4, 8).translate(0, -0.013, 0), materials.rust));
  }
  const thumb = joint(hand, -side * 0.006, -0.03, 0.024);
  thumb.rotation.set(-0.75, 0, curl);
  thumb.add(part(new CapsuleGeometry(0.0072, 0.03, 4, 8).translate(0, -0.017, 0), materials.rust));

  return { shoulder, elbow, hand };
}

function buildLeg(
  hips: Group,
  side: -1 | 1,
  materials: RustboyMaterials,
): Leg {
  const hip = joint(hips, side * RUSTBOY.hipX, 0, 0);
  const turn = side === 1 ? Math.PI : 0;

  hip.add(part(blob(0.035, 0.035, 0.035, 14), materials.iron));
  hip.add(part(rod(0.025, 0.023, RUSTBOY.thigh), materials.rust).rotateY(turn));

  const knee = joint(hip, 0, -RUSTBOY.thigh, 0);
  knee.add(part(blob(0.031, 0.031, 0.031, 14), materials.iron));
  knee.add(part(rod(0.022, 0.029, RUSTBOY.shin), materials.rust).rotateY(turn));

  const foot = joint(knee, 0, -RUSTBOY.shin, 0);
  foot.add(part(blob(0.027, 0.027, 0.027, 14), materials.iron));
  const cuff = part(new CylinderGeometry(0.036, 0.04, 0.03, 16), materials.iron);
  cuff.position.y = -0.022;
  foot.add(cuff);

  // Blunt, round boot. The sole is 0.105 below the ankle.
  const sole = RUSTBOY.ankle;
  const toe = new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(0.066, 0.074, 0.098)
    .translate(0, -sole + 0.012, 0.03);
  foot.add(part(toe, materials.rust).rotateY(0));
  const tread = new CylinderGeometry(1, 1, 0.014, 24)
    .scale(0.068, 1, 0.1)
    .translate(0, -sole + 0.007, 0.03);
  foot.add(part(tread, materials.iron));

  return { hip, knee, foot };
}

export function buildRustboy(): RustboyRig {
  const materials = rustboyMaterials();

  const root = new Group();
  root.name = "rustboy";

  const hips = joint(root, 0, RUSTBOY.hipHeight, 0, "hips");
  hips.add(
    part(
      new SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2.4, Math.PI)
        .scale(0.106, 0.075, 0.084)
        .translate(0, 0.03, 0),
      materials.rust,
      "pelvis",
    ),
  );
  const belt = part(
    new CylinderGeometry(1, 1, 0.028, 28).scale(0.1, 1, 0.074),
    materials.iron,
  );
  belt.position.y = 0.038;
  hips.add(belt);

  const spine = joint(hips, 0, RUSTBOY.spineY, 0, "spine");
  buildChest(spine, materials);

  const neck = joint(spine, 0, RUSTBOY.neckY, 0, "neck");
  neck.add(part(rod(0.03, 0.034, 0.03).translate(0, 0.02, 0), materials.iron));
  const head = joint(neck, 0, RUSTBOY.headY, 0, "head");
  const { lens, light } = buildHead(head, materials);

  const rig: RustboyRig = {
    root,
    hips,
    spine,
    neck,
    head,
    armL: buildArm(spine, 1, materials),
    armR: buildArm(spine, -1, materials),
    legL: buildLeg(hips, 1, materials),
    legR: buildLeg(hips, -1, materials),
    setOptic(power: number): void {
      const k = Math.min(1, Math.max(0, power));
      lens.emissiveIntensity = OPTIC_INTENSITY * k;
      light.intensity = OPTIC_LIGHT * k;
    },
  };

  resetPose(rig);
  return rig;
}

/* ---- Rustboy poses ------------------------------------------------------ */

const scratchA = new Vector3();
const scratchB = new Vector3();
const scratchC = new Vector3();

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function smooth(edge0: number, edge1: number, value: number): number {
  const k = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return k * k * (3 - 2 * k);
}

function eachJoint(rig: RustboyRig, visit: (group: Group) => void): void {
  visit(rig.hips);
  visit(rig.spine);
  visit(rig.neck);
  visit(rig.head);
  for (const arm of [rig.armL, rig.armR]) {
    visit(arm.shoulder);
    visit(arm.elbow);
    visit(arm.hand);
  }
  for (const leg of [rig.legL, rig.legR]) {
    visit(leg.hip);
    visit(leg.knee);
    visit(leg.foot);
  }
}

export function resetPose(rig: RustboyRig): void {
  eachJoint(rig, (group) => group.rotation.set(0, 0, 0));
  rig.hips.position.set(0, RUSTBOY.hipHeight, 0);
  rig.root.rotation.set(0, 0, 0);
}

const LEG_REACH = RUSTBOY.thigh + RUSTBOY.shin - 0.002;

/**
 * Two-bone solve in the plane of the leg.
 * `dz` and `dy` give the ankle from the hip. `pitch` points the toe down.
 */
function solveLeg(leg: Leg, dz: number, dy: number, pitch: number): void {
  const distance = clamp(Math.hypot(dz, dy), 0.1, LEG_REACH);
  const line = Math.atan2(dz, -dy);
  const { thigh, shin } = RUSTBOY;
  const atHip = Math.acos(
    clamp((thigh * thigh + distance * distance - shin * shin) / (2 * thigh * distance), -1, 1),
  );
  const atKnee = Math.acos(
    clamp((thigh * thigh + shin * shin - distance * distance) / (2 * thigh * shin), -1, 1),
  );
  const forward = line + atHip;
  const bend = Math.PI - atKnee;
  leg.hip.rotation.x = -forward;
  leg.knee.rotation.x = bend;
  leg.foot.rotation.x = forward - bend + pitch;
}

/** Turns the head, and a part of the chest, to a point in the world. */
export function aimHead(rig: RustboyRig, target: Vector3, weight = 1): void {
  rig.root.updateMatrixWorld(true);
  const local = rig.neck.worldToLocal(scratchA.copy(target));
  local.y -= RUSTBOY.headY;
  const yaw = clamp(Math.atan2(local.x, local.z), -1.25, 1.25) * weight;
  const pitch =
    clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.7, 0.5) * weight;
  rig.spine.rotation.y += yaw * 0.25;
  rig.head.rotation.y += yaw * 0.72;
  rig.head.rotation.x += pitch * 0.85;
}

/** He stands. The idle is a small weight shift. */
export function poseStand(
  rig: RustboyRig,
  time: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
): void {
  resetPose(rig);
  rig.root.position.set(x, y, z);
  rig.root.rotation.y = yaw;

  const sway = Math.sin(time * 0.9);
  const breath = Math.sin(time * 1.7 + 0.6);
  const shift = 0.009 * sway;
  const hipY = RUSTBOY.hipHeight - 0.003 - 0.002 * Math.abs(sway);
  rig.hips.position.set(shift, hipY, 0);
  rig.hips.rotation.z = 0.012 * sway;

  const legLength = RUSTBOY.thigh + RUSTBOY.shin;
  for (const leg of [rig.legL, rig.legR]) {
    solveLeg(leg, 0, RUSTBOY.ankle - hipY, 0);
    // The feet do not slide when the hips move to one side.
    leg.hip.rotation.z = -shift / legLength - rig.hips.rotation.z;
  }
  rig.legL.hip.rotation.y = 0.12;
  rig.legR.hip.rotation.y = -0.12;

  rig.spine.rotation.z = -0.02 * sway;
  rig.spine.rotation.x = 0.02 + 0.006 * breath;
  rig.head.rotation.z = 0.012 * sway;
  rig.head.rotation.x = -0.01;

  rig.armL.shoulder.rotation.set(0.03 * Math.sin(time * 0.9 + 1.1), 0, 0.075);
  rig.armR.shoulder.rotation.set(0.03 * Math.sin(time * 0.9 + 2.4), 0, -0.075);
  rig.armL.elbow.rotation.x = -0.16 - 0.02 * breath;
  rig.armR.elbow.rotation.x = -0.13 + 0.02 * breath;
}

/** His head points to -X. His front points up. His left points to -Z. */
const LIE_QUATERNION = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(
    new Vector3(0, 0, -1),
    new Vector3(-1, 0, 0),
    new Vector3(0, 1, 0),
  ),
);

/**
 * He lies on his back on the slab. He does not sit up.
 * `wake` goes from 0 to 1 as the optic comes on.
 */
export function poseLie(
  rig: RustboyRig,
  time: number,
  x: number,
  y: number,
  z: number,
  wake: number,
): void {
  resetPose(rig);
  const backDepth = 0.1;
  rig.root.quaternion.copy(LIE_QUATERNION);
  rig.root.position.set(x, y + backDepth, z);

  // The head is larger than the chest is deep, so the neck bends.
  rig.neck.rotation.x = 0.44;
  rig.head.rotation.y = -0.52 - 0.1 * wake;
  rig.head.rotation.z = -0.1 + 0.04 * wake * Math.sin(time * 0.8);

  rig.legL.hip.rotation.set(0.1, 0.3, 0.03);
  rig.legR.hip.rotation.set(0.1, -0.3, -0.03);
  rig.legL.foot.rotation.x = 0.1;
  rig.legR.foot.rotation.x = 0.16;

  rig.armL.shoulder.rotation.set(0.2, 0, 0.14);
  rig.armR.shoulder.rotation.set(0.2, 0, -0.14);
  rig.armL.elbow.rotation.x = -0.08;
  rig.armR.elbow.rotation.x = -0.08 - 0.05 * wake;
}

/** A line or a curve that he walks. */
export interface GaitPath {
  /**
   * Writes the ground point for a step coordinate into `out`.
   * Returns the heading in radians. A whole number is a foot position.
   */
  point(u: number, out: Vector3): number;
}

export interface GaitStyle {
  /** Height of the foot arc. */
  lift: number;
  /** Forward lean of the chest, in radians. */
  lean: number;
  /** Arm swing, in radians. */
  arm: number;
  /** Amount that the hips sit below the stand height. */
  drop: number;
}

export const WALK_STYLE: GaitStyle = { lift: 0.05, lean: 0.07, arm: 0.42, drop: 0.022 };
export const CLIMB_STYLE: GaitStyle = { lift: 0.06, lean: 0.2, arm: 0.3, drop: 0.03 };

/** The body is this many steps behind the newest foot position. */
export const GAIT_LAG = 0.6;
const GAIT_DUTY = 0.6;

interface FootTarget {
  z: number;
  y: number;
  pitch: number;
  planted: boolean;
}

const footTargets: [FootTarget, FootTarget] = [
  { z: 0, y: 0, pitch: 0, planted: true },
  { z: 0, y: 0, pitch: 0, planted: true },
];

/**
 * Walk or climb. `s` is the step coordinate. The left foot lands on each even
 * step and the right foot lands on each odd step. A foot that is down stays
 * on its point, so the feet do not slide.
 */
export function poseGait(
  rig: RustboyRig,
  path: GaitPath,
  s: number,
  style: GaitStyle,
): void {
  resetPose(rig);
  const ground = scratchA;
  const yaw = path.point(s - GAIT_LAG, ground);
  rig.root.position.copy(ground);
  rig.root.rotation.y = yaw;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);

  let hipY = RUSTBOY.hipHeight - style.drop - 0.009 * Math.cos(Math.PI * 2 * s);

  for (let side = 0; side < 2; side += 1) {
    const q = (s - side) / 2;
    const base = Math.floor(q);
    const phase = q - base;
    const from = 2 * base + side;
    const start = scratchB;
    path.point(from, start);

    const target = footTargets[side];
    let lift = 0;
    if (phase < GAIT_DUTY) {
      const g = phase / GAIT_DUTY;
      const off = smooth(0.7, 1, g);
      lift = 0.045 * off;
      target.pitch = 0.55 * off - 0.22 * (1 - smooth(0, 0.14, g));
      target.planted = true;
    } else {
      const w = (phase - GAIT_DUTY) / (1 - GAIT_DUTY);
      const end = scratchC;
      path.point(from + 2, end);
      const rise = Math.max(0, end.y - start.y);
      start.lerp(end, smooth(0, 1, w));
      lift = 0.045 * (1 - w) + (style.lift + 0.5 * rise) * Math.sin(Math.PI * w);
      target.pitch = 0.55 + (-0.22 - 0.55) * smooth(0, 0.75, w);
      target.planted = false;
    }

    const dx = start.x - ground.x;
    const dz = start.z - ground.z;
    target.z = dx * sin + dz * cos;
    target.y = start.y - ground.y + RUSTBOY.ankle + lift;
    if (target.planted) {
      const reach = Math.sqrt(Math.max(0.01, LEG_REACH * LEG_REACH - target.z * target.z));
      hipY = Math.min(hipY, target.y + reach - 0.004);
    }
  }

  const stride = Math.cos(Math.PI * s);
  const sway = 0.012 * Math.sin(Math.PI * (s - 0.1));
  rig.hips.position.set(sway, hipY, 0);
  rig.hips.rotation.y = -0.08 * stride;

  const legLength = RUSTBOY.thigh + RUSTBOY.shin;
  solveLeg(rig.legL, footTargets[0].z, footTargets[0].y - hipY, footTargets[0].pitch);
  solveLeg(rig.legR, footTargets[1].z, footTargets[1].y - hipY, footTargets[1].pitch);
  rig.legL.hip.rotation.z = -sway / legLength;
  rig.legR.hip.rotation.z = -sway / legLength;

  rig.spine.rotation.set(style.lean, 0.15 * stride, -0.02 * Math.sin(Math.PI * (s - 0.1)));
  rig.head.rotation.set(-style.lean * 0.7, -0.07 * stride, 0);

  rig.armL.shoulder.rotation.set(style.arm * stride, 0, 0.07);
  rig.armR.shoulder.rotation.set(-style.arm * stride, 0, -0.07);
  rig.armL.elbow.rotation.x = -0.34 + 0.14 * stride;
  rig.armR.elbow.rotation.x = -0.34 - 0.14 * stride;
}

/* ---- lock measure ------------------------------------------------------- */

function glows(object: Object3D): boolean {
  if (!(object instanceof Mesh)) return false;
  const materials: Material[] = Array.isArray(object.material)
    ? object.material
    : [object.material];
  return materials.some(
    (material) =>
      material instanceof MeshStandardMaterial &&
      material.emissive.r + material.emissive.g + material.emissive.b > 0,
  );
}

function collectLockParts(root: Object3D): LockPart[] {
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const parts: LockPart[] = [];
  const position = new Vector3();

  root.traverse((object) => {
    if (object === root || object.name === "") return;
    object.getWorldPosition(position).applyMatrix4(toRoot);
    parts.push({
      name: object.name,
      x: position.x,
      z: position.z,
      glows: glows(object),
    });
  });
  return parts;
}

/** Counts the lock parts of Rustboy. The rig must be in its build pose. */
export function countLockParts(root: Object3D): BodyReading {
  return readBody(collectLockParts(root));
}

/** Counts the legs and the stump of the fox. */
export function countFoxParts(root: Object3D): FoxReading {
  return readFox(collectLockParts(root));
}

/* ---- fox ---------------------------------------------------------------- */

export interface FoxRig {
  root: Group;
  chest: Mesh;
  neck: Group;
  head: Group;
  tail: Group;
  earL: Group;
  earR: Group;
}

/**
 * Coastal fox, rust-orange, with three legs. The left hind leg is a short
 * stump. A fox with four legs is a kill.
 */
export function buildFox(): FoxRig {
  const fur = surfaceMaterial({
    base: "#b0582b",
    dark: "#743818",
    tint: "#c97a3e",
    scale: 34,
    roughness: 0.95,
    metalness: 0,
    bump: 0.002,
  });
  const cream = surfaceMaterial({
    base: "#d8ccb6",
    dark: "#a8977c",
    tint: "#e6dcc8",
    scale: 34,
    roughness: 0.95,
    metalness: 0,
    bump: 0.002,
  });
  const sock = surfaceMaterial({
    base: "#2c1e17",
    dark: "#140d0a",
    tint: "#4a2c1b",
    scale: 34,
    roughness: 0.9,
    metalness: 0,
    bump: 0.002,
  });
  const gloss = new MeshStandardMaterial({ color: "#090706", roughness: 0.25, metalness: 0 });

  const root = new Group();
  root.name = "fox";

  const body = joint(root, 0, 0.3, 0, "fox-body");
  const chest = part(blob(0.084, 0.094, 0.16).translate(0, 0, 0.1), fur);
  body.add(chest);
  body.add(part(blob(0.068, 0.078, 0.17).translate(0, 0.004, -0.05), fur));
  body.add(part(blob(0.08, 0.094, 0.12).translate(0, 0, -0.17), fur));
  body.add(part(blob(0.058, 0.074, 0.07).translate(0, -0.032, 0.2), cream));

  const neck = joint(root, 0, 0.345, 0.2, "fox-neck");
  const neckTilt = joint(neck, 0, 0, 0);
  neckTilt.rotation.x = 0.72;
  neckTilt.add(part(rod(0.044, 0.058, 0.15).translate(0, 0.15, 0), fur));
  const headBase = joint(neckTilt, 0, 0.15, 0);
  headBase.rotation.x = -0.72;
  const head = joint(headBase, 0, 0.01, 0.02, "fox-head");

  head.add(part(blob(0.058, 0.052, 0.064), fur));
  head.add(part(new ConeGeometry(0.031, 0.1, 14).rotateX(Math.PI / 2).translate(0, -0.012, 0.085), fur));
  head.add(part(blob(0.026, 0.018, 0.05).translate(0, -0.03, 0.07), cream));
  head.add(part(blob(0.03, 0.03, 0.03).translate(0.04, -0.022, 0.012), cream));
  head.add(part(blob(0.03, 0.03, 0.03).translate(-0.04, -0.022, 0.012), cream));
  head.add(part(blob(0.011, 0.01, 0.011, 10).translate(0, -0.01, 0.136), gloss, "fox-nose"));
  for (const side of [-1, 1]) {
    head.add(
      part(blob(0.0075, 0.0075, 0.0075, 10).translate(side * 0.031, 0.012, 0.045), gloss),
    );
  }

  const ear = (side: -1 | 1): Group => {
    const group = joint(head, side * 0.036, 0.04, -0.012);
    group.rotation.z = -side * 0.22;
    group.add(part(new ConeGeometry(0.027, 0.078, 10).scale(1, 1, 0.55).translate(0, 0.039, 0), fur));
    group.add(part(new ConeGeometry(0.014, 0.036, 10).scale(1, 1, 0.55).translate(0, 0.062, 0), sock));
    return group;
  };
  const earL = ear(1);
  const earR = ear(-1);

  const tail = joint(root, 0, 0.33, -0.27, "fox-tail");
  tail.rotation.x = -0.5;
  tail.add(part(blob(0.056, 0.056, 0.19).translate(0, 0, -0.17), fur));
  tail.add(part(blob(0.04, 0.04, 0.075).translate(0, 0, -0.33), cream));

  const foreLeg = (side: -1 | 1): void => {
    const leg = joint(root, side * 0.05, 0.26, 0.17, LOCK_PART.foxLeg);
    leg.add(part(rod(0.024, 0.017, 0.13), fur));
    leg.add(part(rod(0.016, 0.014, 0.115).translate(0, -0.13, 0), sock));
    leg.add(part(blob(0.02, 0.014, 0.03).translate(0, -0.247, 0.008), sock));
  };
  foreLeg(1);
  foreLeg(-1);

  // Right hind leg. It stands near the middle, because it holds the rear alone.
  const hind = joint(root, -0.04, 0.295, -0.19, LOCK_PART.foxLeg);
  const thigh = joint(hind, 0, 0, 0);
  thigh.rotation.x = -0.35;
  thigh.add(part(blob(0.034, 0.072, 0.05).translate(0, -0.05, 0), fur));
  const shin = joint(thigh, 0, -0.11, 0);
  shin.rotation.x = 0.95;
  shin.add(part(rod(0.022, 0.015, 0.11), fur));
  const shank = joint(shin, 0, -0.11, 0);
  shank.rotation.x = -0.7;
  shank.add(part(rod(0.015, 0.014, 0.09), sock));
  shank.add(part(blob(0.02, 0.014, 0.03).translate(0, -0.09, 0.01), sock));

  // Left hind stump. It stops above the knee.
  const stump = joint(root, 0.058, 0.295, -0.19, LOCK_PART.foxStump);
  stump.rotation.x = -0.3;
  stump.add(part(blob(0.034, 0.058, 0.048).translate(0, -0.04, 0), fur));
  stump.add(part(blob(0.024, 0.02, 0.03).translate(0, -0.09, 0), sock));

  return { root, chest, neck, head, tail, earL, earR };
}

/** The fox stands. It can turn its head to a point in the world. */
export function poseFox(fox: FoxRig, time: number, target: Vector3 | null): void {
  const breath = Math.sin(time * 2.3);
  fox.chest.scale.set(1 + 0.012 * breath, 1 + 0.018 * breath, 1);
  fox.tail.rotation.y = 0.16 * Math.sin(time * 0.7 + 0.4);
  fox.tail.rotation.x = -0.5 + 0.04 * Math.sin(time * 1.1);

  // One short ear flick in each four seconds.
  const flick = Math.max(0, Math.sin(time * 1.57)) ** 24;
  fox.earL.rotation.x = -0.25 * flick;
  fox.earR.rotation.x = -0.18 * Math.max(0, Math.sin(time * 1.57 + 2.2)) ** 24;

  let yaw = 0;
  let pitch = 0;
  if (target) {
    fox.neck.rotation.set(0, 0, 0);
    fox.head.rotation.set(0, 0, 0);
    fox.root.updateMatrixWorld(true);
    const local = fox.neck.worldToLocal(scratchA.copy(target));
    yaw = clamp(Math.atan2(local.x, local.z), -1.5, 1.5);
    pitch = clamp(-Math.atan2(local.y - 0.15, Math.hypot(local.x, local.z)), -0.5, 0.5);
  }
  fox.neck.rotation.y = yaw * 0.5;
  fox.head.rotation.y = yaw * 0.45;
  fox.head.rotation.x = pitch * 0.8 + 0.02 * Math.sin(time * 0.9);
}

/* ---- petrel ------------------------------------------------------------- */

export interface PetrelRig {
  root: Group;
  wingL: Mesh;
  wingR: Mesh;
}

function wingGeometry(side: -1 | 1): BufferGeometry {
  const span = 0.3;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(
      [
        0, 0, 0.045,
        0, 0, -0.05,
        side * span * 0.55, 0.012, -0.02,
        side * span * 0.55, 0.012, -0.075,
        side * span, 0, -0.11,
      ],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  geometry.computeVertexNormals();
  return geometry;
}

/** One small dark seabird. It has a beak. */
export function buildPetrel(): PetrelRig {
  const feather = new MeshStandardMaterial({
    color: "#17171a",
    roughness: 0.9,
    metalness: 0,
    side: DoubleSide,
  });
  const root = new Group();
  root.name = "petrel";
  root.add(part(blob(0.034, 0.03, 0.095, 12), feather));
  root.add(part(new ConeGeometry(0.03, 0.09, 8).scale(1, 0.3, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.12), feather));
  root.add(
    part(
      new ConeGeometry(0.007, 0.03, 8).rotateX(Math.PI / 2).translate(0, 0, 0.105),
      new MeshStandardMaterial({ color: "#0a0a0b", roughness: 0.5, metalness: 0 }),
      "petrel-beak",
    ),
  );
  const wingL = part(wingGeometry(1), feather);
  const wingR = part(wingGeometry(-1), feather);
  root.add(wingL, wingR);
  root.traverse((object) => {
    object.castShadow = false;
  });
  return { root, wingL, wingR };
}

export function posePetrel(petrel: PetrelRig, time: number): void {
  const beat = 0.12 + 0.3 * Math.sin(time * 6.5);
  petrel.wingL.rotation.z = beat;
  petrel.wingR.rotation.z = -beat;
  petrel.root.rotation.z = 0.12 * Math.sin(time * 0.8);
}
