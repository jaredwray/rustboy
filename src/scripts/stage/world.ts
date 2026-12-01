/*
 * The stage world: eight sets, the sky, the sea, the rain, the lightning and
 * the lights.
 *
 * One set shows at a time. The world builds a set the first time a shot needs it.
 * All surfaces are procedural. The world loads no texture file and no media.
 *
 * Units are metres. The camera of each shot is in shots.ts.
 */

import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  Vector4,
  type Material,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

import { NOISE_GLSL, surfaceMaterial, type SurfaceOptions } from "./rig";
import { STAIR, type SetId, type Vec3 } from "./shots";

const DEG = Math.PI / 180;

/* ---- looks -------------------------------------------------------------- */

interface SkyLook {
  top: string;
  horizon: string;
  ground: string;
  cloudDark: string;
  cloudLight: string;
  /** 0 is a full cloud deck. 1 is a clear sky. */
  clear: number;
  /** Size of the hole in the cloud around the disc, from 0 to 1. */
  gap: number;
  /** Cloud cells across the sky. */
  scale: number;
  /** A value above 1 makes long cloud bands. */
  stretch: number;
  drift: number;
  /** Direction to the sun or the moon. */
  sun: Vec3;
  sunColor: string;
  /** Brightness of the disc. 0 hides the disc. */
  disc: number;
  /** Half angle of the disc, in degrees. */
  discSize: number;
  glow: number;
  glowTight: number;
  /** One long cloud low in the sky: height, half thickness, strength. */
  band?: Vec3;
}

interface SeaLook {
  level: number;
  deep: string;
  /** Wave cells for each unit. */
  chop: number;
  slope: number;
  shine: number;
  glint: number;
}

export interface Look {
  /** False for a set with a roof. */
  skyVisible: boolean;
  sky: SkyLook;
  fog: { color: string; density: number };
  hemi: { sky: string; ground: string; intensity: number };
  key: {
    color: string;
    intensity: number;
    /** Direction to the light. */
    from: Vec3;
    target: Vec3;
    /** Half size of the shadow box. */
    extent: number;
  };
  sea: SeaLook | null;
  env: number;
  exposure: number;
  bloom: number;
  near: number;
  far: number;
}

const INTERIOR_SKY: SkyLook = {
  top: "#1b232d",
  horizon: "#0b0d10",
  ground: "#040405",
  cloudDark: "#0b0d10",
  cloudLight: "#1b232d",
  clear: 1,
  gap: 0,
  scale: 1,
  stretch: 1,
  drift: 0,
  sun: [0, 0.4, -0.92],
  sunColor: "#9fb4cc",
  disc: 0,
  discSize: 1,
  glow: 0.7,
  glowTight: 3,
};

export const LOOKS: Record<SetId, Look> = {
  "keep-exterior": {
    skyVisible: true,
    sky: {
      top: "#05080e",
      horizon: "#0e1520",
      ground: "#020304",
      cloudDark: "#05070c",
      cloudLight: "#33445e",
      clear: 0.34,
      gap: 0.92,
      scale: 1.3,
      stretch: 1,
      drift: 0.012,
      sun: [-0.076, 0.48, -0.873],
      sunColor: "#cfe0ff",
      disc: 1.5,
      discSize: 1.9,
      glow: 0.26,
      glowTight: 60,
    },
    fog: { color: "#0a1019", density: 0.0026 },
    hemi: { sky: "#34465f", ground: "#0c0e12", intensity: 0.8 },
    key: {
      color: "#a3badf",
      intensity: 2.6,
      from: [0.62, 0.52, 0.58],
      target: [0, 55, 0],
      extent: 75,
    },
    sea: {
      level: 0,
      deep: "#02050a",
      chop: 0.07,
      slope: 2.4,
      shine: 160,
      glint: 2.2,
    },
    env: 0.55,
    exposure: 1.05,
    bloom: 0.55,
    near: 1,
    far: 3000,
  },
  hall: {
    skyVisible: false,
    sky: INTERIOR_SKY,
    fog: { color: "#121920", density: 0.042 },
    hemi: { sky: "#465466", ground: "#14120f", intensity: 1.1 },
    key: {
      color: "#a9bdd6",
      intensity: 1.7,
      from: [-0.3, 0.55, -0.78],
      target: [0, 0.9, 0],
      extent: 7,
    },
    sea: null,
    env: 0.7,
    exposure: 1.05,
    bloom: 0.45,
    near: 0.08,
    far: 400,
  },
  "lever-room": {
    skyVisible: false,
    sky: { ...INTERIOR_SKY, sun: [-0.6, 0.6, 0.5], glow: 0.4 },
    fog: { color: "#0d0f11", density: 0.05 },
    hemi: { sky: "#39434f", ground: "#100d0b", intensity: 0.6 },
    key: {
      color: "#8fa3ba",
      intensity: 2.2,
      from: [-0.6, 0.7, 0.4],
      target: [0, 0.6, 0],
      extent: 4,
    },
    sea: null,
    env: 0.5,
    exposure: 1.1,
    bloom: 0.42,
    near: 0.08,
    far: 400,
  },
  "stair-well": {
    skyVisible: false,
    sky: { ...INTERIOR_SKY, sun: [0, 1, 0], glow: 1.1, glowTight: 5 },
    fog: { color: "#0f141a", density: 0.036 },
    hemi: { sky: "#2c3743", ground: "#070707", intensity: 0.3 },
    key: {
      color: "#b4c8e0",
      intensity: 2.4,
      from: [0.1, 1, -0.08],
      target: [0, 2, 0],
      extent: 5,
    },
    sea: null,
    env: 0.6,
    exposure: 1.1,
    bloom: 0.45,
    near: 0.08,
    far: 400,
  },
  threshold: {
    skyVisible: true,
    sky: {
      top: "#87968b",
      horizon: "#b4c0b2",
      ground: "#2a2d26",
      cloudDark: "#7c8a80",
      cloudLight: "#c6d1c4",
      clear: 0,
      gap: 0,
      scale: 0.8,
      stretch: 1,
      drift: 0.004,
      sun: [0.42, 0.5, -0.76],
      sunColor: "#f4f1dc",
      disc: 0,
      discSize: 1,
      glow: 0.5,
      glowTight: 4,
    },
    fog: { color: "#a0ac9d", density: 0.048 },
    hemi: { sky: "#b9c6b6", ground: "#2c2f25", intensity: 0.5 },
    key: {
      color: "#eef0dc",
      intensity: 2.3,
      from: [0.32, 0.62, -0.72],
      target: [0, 0.6, -1],
      extent: 9,
    },
    sea: null,
    env: 0.8,
    exposure: 1,
    bloom: 0.32,
    near: 0.08,
    far: 600,
  },
  "rain-coast": {
    skyVisible: true,
    sky: {
      top: "#2a3036",
      horizon: "#6b747c",
      ground: "#1a1c1a",
      cloudDark: "#22272c",
      cloudLight: "#808b93",
      clear: 0.16,
      gap: 0,
      scale: 1.1,
      stretch: 1.4,
      drift: 0.02,
      sun: [-0.3, 0.6, -0.5],
      sunColor: "#c9d2da",
      disc: 0,
      discSize: 1,
      glow: 0.12,
      glowTight: 3,
    },
    fog: { color: "#5d666d", density: 0.011 },
    hemi: { sky: "#aab6c2", ground: "#3a3d33", intensity: 1.1 },
    key: {
      color: "#cdd6e0",
      intensity: 1.0,
      from: [-0.4, 0.8, 0.45],
      target: [0, 0.5, 0],
      extent: 5,
    },
    sea: null,
    env: 0.9,
    exposure: 0.92,
    bloom: 0.3,
    near: 0.08,
    far: 1500,
  },
  "fox-rocks": {
    skyVisible: true,
    sky: {
      top: "#161a1e",
      horizon: "#4f585f",
      ground: "#131514",
      cloudDark: "#121518",
      cloudLight: "#5d676f",
      clear: 0.2,
      gap: 0,
      scale: 1.2,
      stretch: 1.3,
      drift: 0.015,
      sun: [0.3, 0.5, -0.8],
      sunColor: "#b8c2ca",
      disc: 0,
      discSize: 1,
      glow: 0.15,
      glowTight: 3,
    },
    fog: { color: "#414a50", density: 0.006 },
    hemi: { sky: "#93a0ac", ground: "#2e302b", intensity: 1.3 },
    key: {
      color: "#c3ccd6",
      intensity: 1.9,
      from: [0.5, 0.6, 0.62],
      target: [0, 0.5, 6],
      extent: 9,
    },
    sea: {
      level: -0.5,
      deep: "#0c1114",
      chop: 0.5,
      slope: 1.2,
      shine: 60,
      glint: 0.3,
    },
    env: 0.9,
    exposure: 0.95,
    bloom: 0.3,
    near: 0.3,
    far: 2000,
  },
  "morning-coast": {
    skyVisible: true,
    sky: {
      top: "#77838c",
      horizon: "#c5c9c8",
      ground: "#3b3f40",
      cloudDark: "#67737d",
      cloudLight: "#e2e1da",
      clear: 0.3,
      gap: 0.35,
      scale: 0.8,
      stretch: 3.2,
      drift: 0.006,
      sun: [0.338, 0.156, -0.928],
      sunColor: "#fff0d6",
      disc: 3,
      discSize: 1.1,
      glow: 0.6,
      glowTight: 9,
      band: [0.118, 0.034, 0.85],
    },
    fog: { color: "#b5bcbd", density: 0.0042 },
    hemi: { sky: "#c9d2d9", ground: "#4a4b45", intensity: 1.0 },
    key: {
      color: "#ffe9cc",
      intensity: 1.4,
      from: [0.36, 0.42, -0.83],
      target: [0.5, 0.5, 0],
      extent: 7,
    },
    sea: {
      level: -0.35,
      deep: "#1e292f",
      chop: 0.45,
      slope: 1.1,
      shine: 48,
      glint: 1.6,
    },
    env: 1,
    exposure: 0.95,
    bloom: 0.3,
    near: 0.08,
    far: 2000,
  },
};

/* ---- small helpers ------------------------------------------------------ */

/** Random numbers that are the same on each run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm2(x: number, y: number, octaves = 4): number {
  let amp = 0.5;
  let sum = 0;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * noise2(px, py);
    px = px * 2.03 + 17.1;
    py = py * 2.03 + 9.2;
    amp *= 0.5;
  }
  return sum;
}

function smooth(edge0: number, edge1: number, value: number): number {
  const k = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return k * k * (3 - 2 * k);
}

function solid(geometry: BufferGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function box(
  material: Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): Mesh {
  const mesh = solid(new BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

type Axis = "x" | "y" | "z";

/** A wall hides while the camera is in this range on one axis of the set. */
interface Cut {
  axis: Axis;
  from: number;
  to: number;
}

/** The camera is this near to a wall face when the wall hides. */
const CUT_GAP = 0.12;

/** Makes a wall hide while the camera is in a range. The free camera then sees past it. */
function cut(mesh: Mesh, axis: Axis, from: number, to: number): Mesh {
  const range: Cut = { axis, from, to };
  mesh.userData.cut = range;
  return mesh;
}

/**
 * A room wall or a room roof. The room is on the side of the set origin.
 * The wall shows only to a camera in the room.
 */
function roomSide(mesh: Mesh, w: number, h: number, d: number): Mesh {
  const axis: Axis = w <= h && w <= d ? "x" : h <= d ? "y" : "z";
  const half = (axis === "x" ? w : axis === "y" ? h : d) / 2 + CUT_GAP;
  const centre = mesh.position[axis];
  return centre > 0
    ? cut(mesh, axis, centre - half, Infinity)
    : cut(mesh, axis, -Infinity, centre + half);
}

/** A wall or a roof of a room. The key light goes through it. */
function shell(
  material: Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): Mesh {
  const mesh = roomSide(box(material, w, h, d, x, y, z), w, h, d);
  mesh.castShadow = false;
  return mesh;
}

function cylinder(
  material: Material,
  top: number,
  bottom: number,
  h: number,
  x: number,
  y: number,
  z: number,
  segments = 20,
): Mesh {
  const mesh = solid(new CylinderGeometry(top, bottom, h, segments), material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A list of transforms for one instanced mesh. */
class Batch {
  private readonly matrices: Matrix4[] = [];
  private readonly colors: Color[] = [];
  private readonly scratch = new Object3D();

  add(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw = 0,
    color?: Color,
  ): void {
    this.scratch.position.set(x, y, z);
    this.scratch.rotation.set(0, yaw, 0);
    this.scratch.scale.set(sx, sy, sz);
    this.scratch.updateMatrix();
    this.matrices.push(this.scratch.matrix.clone());
    if (color) this.colors.push(color);
  }

  addTilted(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx: number,
    ry: number,
    rz: number,
  ): void {
    this.scratch.position.set(x, y, z);
    this.scratch.rotation.set(rx, ry, rz);
    this.scratch.scale.set(sx, sy, sz);
    this.scratch.updateMatrix();
    this.matrices.push(this.scratch.matrix.clone());
  }

  build(geometry: BufferGeometry, material: Material, shadows = true): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, this.matrices.length);
    this.matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    if (this.colors.length === this.matrices.length) {
      this.colors.forEach((color, index) => mesh.setColorAt(index, color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.frustumCulled = false;
    return mesh;
  }
}

/** A ground sheet with a height for each point. */
function groundSheet(
  size: number,
  cells: number,
  height: (x: number, z: number) => number,
  material: Material,
): Mesh {
  const geometry = new PlaneGeometry(size, size, cells, cells).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, height(position.getX(i), position.getZ(i)));
  }
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** A rough rock: a ball that the noise pushes in and out. */
function rockGeometry(seed: number, detail = 2): BufferGeometry {
  const ball = new IcosahedronGeometry(1, detail);
  // Faces that share a vertex give a smooth normal.
  ball.deleteAttribute("normal");
  ball.deleteAttribute("uv");
  const geometry = mergeVertices(ball);
  const position = geometry.getAttribute("position");
  const v = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    v.fromBufferAttribute(position, i);
    const k = 0.72 + 0.5 * fbm2(v.x * 1.7 + seed + v.z, v.y * 1.7 + seed * 1.3 - v.z, 3);
    v.multiplyScalar(k);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

interface SetHandle {
  group: Group;
  /** The world calls this function each frame while the set shows. */
  update?(time: number, flash: number): void;
}

/* ---- sky ---------------------------------------------------------------- */

function createSky() {
  const uniforms = {
    uTop: { value: new Color() },
    uHorizon: { value: new Color() },
    uGround: { value: new Color() },
    uCloudDark: { value: new Color() },
    uCloudLight: { value: new Color() },
    uSunColor: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
    /** clear, scale, stretch, drift */
    uCloud: { value: new Vector4() },
    /** disc, cosine of the disc, glow, glow power */
    uSun: { value: new Vector4() },
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uFlashDir: { value: new Vector3(0, 0.6, -0.8) },
    uGap: { value: 0 },
    uBand: { value: new Vector3(0, 1, 0) },
  };

  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // The sky stays on the far plane.
  gl_Position = p.xyww;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uCloudDark;
uniform vec3 uCloudLight;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec4 uCloud;
uniform vec4 uSun;
uniform float uTime;
uniform float uFlash;
uniform vec3 uFlashDir;
uniform float uGap;
uniform vec3 uBand;
varying vec3 vDir;
${NOISE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uTop, pow(up, 0.5));

  float toSun = max(dot(d, uSunDir), 0.0);
  col += uSunColor * uSun.z * pow(toSun, uSun.w);
  float disc = smoothstep(uSun.y, uSun.y + 0.00012, toSun);
  // Dark patches on the disc, as on the moon.
  float face = 0.62 + 0.55 * stFbm(d * 46.0 + 3.0);
  col += uSunColor * uSun.x * disc * face;

  vec2 uv = d.xz / (abs(d.y) + 0.16);
  uv.x /= uCloud.z;
  vec3 q = vec3(uv * uCloud.y + vec2(uTime * uCloud.w, 0.0), uTime * uCloud.w * 0.6);
  float n = (stFbm(q) + 0.5 * stFbm(q * 2.6 + 4.0)) / 1.4;
  float edge = 0.08 + 0.72 * uCloud.x;
  float cover = smoothstep(edge, edge + 0.28, n);
  cover *= 1.0 - uGap * smoothstep(0.9965, 0.9996, toSun);
  float shade = stFbm(q * 1.9 + 9.0);
  vec3 cloud = mix(uCloudDark, uCloudLight, shade * shade * 1.6 + 0.5 * pow(toSun, 8.0));
  cloud += uSunColor * uSun.z * 0.35 * pow(toSun, uSun.w * 0.5);
  cloud += uFlash * vec3(0.5, 0.62, 1.0) * (0.04 + 0.9 * pow(max(dot(d, uFlashDir), 0.0), 14.0));
  col = mix(col, cloud, cover);
  // A thin cloud lets a part of the disc through.
  col += uSunColor * uSun.x * disc * 0.12 * cover;

  // One long cloud, low over the horizon. Its top edge has the light.
  float around = atan(d.x, -d.z);
  float drift = uTime * uCloud.w;
  float lift = uBand.x + 0.03 * (stFbm(vec3(around * 2.4 + drift, 1.0, 0.0)) - 0.5);
  float thick = uBand.y * (0.45 + 1.1 * stFbm(vec3(around * 3.1 + 7.0 + drift, 4.0, 0.0)));
  float torn = 0.35 * (stFbm(vec3(around * 14.0 + drift * 2.0, d.y * 60.0, 2.0)) - 0.5);
  float inBand = 1.0 - smoothstep(0.35, 1.0, abs(d.y - lift) / thick + torn);
  vec3 bandCol = mix(uCloudDark, uCloudLight, smoothstep(-0.6, 1.0, (d.y - lift) / thick));
  bandCol += uSunColor * uSun.z * 0.25 * pow(toSun, uSun.w * 0.5);
  col = mix(col, bandCol, inBand * uBand.z);

  // Haze at the horizon. The fog of the scene has the same colour.
  col = mix(col, uHorizon * (1.0 + uFlash * 0.5), exp(-abs(d.y) * 9.0));
  col = mix(col, uGround, smoothstep(-0.02, -0.25, d.y));
  gl_FragColor = vec4(col, 1.0);
}`,
  });

  const mesh = new Mesh(new SphereGeometry(900, 48, 24), material);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  const apply = (look: SkyLook): void => {
    uniforms.uTop.value.set(look.top);
    uniforms.uHorizon.value.set(look.horizon);
    uniforms.uGround.value.set(look.ground);
    uniforms.uCloudDark.value.set(look.cloudDark);
    uniforms.uCloudLight.value.set(look.cloudLight);
    uniforms.uSunColor.value.set(look.sunColor);
    uniforms.uSunDir.value.set(...look.sun).normalize();
    uniforms.uCloud.value.set(look.clear, look.scale, look.stretch, look.drift);
    uniforms.uGap.value = look.gap;
    uniforms.uBand.value.set(...(look.band ?? [0, 1, 0]));
    uniforms.uSun.value.set(
      look.disc,
      Math.cos(look.discSize * DEG),
      look.glow,
      look.glowTight,
    );
  };

  return { mesh, material, uniforms, apply };
}

/* ---- sea ---------------------------------------------------------------- */

function createSea() {
  const uniforms = {
    uDeep: { value: new Color() },
    uSkyLow: { value: new Color() },
    uSkyHigh: { value: new Color() },
    uSunColor: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uFogColor: { value: new Color() },
    uFogDensity: { value: 0 },
    /** chop, slope, shine, glint */
    uWave: { value: new Vector4() },
    uTime: { value: 0 },
    uFlash: { value: 0 },
  };

  const material = new ShaderMaterial({
    uniforms,
    fog: false,
    vertexShader: /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uSkyLow;
uniform vec3 uSkyHigh;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec4 uWave;
uniform float uTime;
uniform float uFlash;
varying vec3 vWorld;
${NOISE_GLSL}
float swell(vec2 p) {
  float t = uTime * 0.22;
  return stFbm(vec3(p * 0.4 + vec2(t, t * 0.6), t * 0.5))
    + 0.45 * stFbm(vec3(p * 1.5 - vec2(t * 1.3, 0.0), 3.0 + t));
}
void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;

  vec2 p = vWorld.xz * uWave.x;
  float e = 0.12;
  float h = swell(p);
  vec3 n = normalize(vec3(
    (h - swell(p + vec2(e, 0.0))) * uWave.y / e,
    1.0,
    (h - swell(p + vec2(0.0, e))) * uWave.y / e));
  // Far waves are smaller than one pixel. A flat normal stops the noise.
  n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.8 * smoothstep(0.0, 1.0, dist * uWave.x * 0.012)));

  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 sky = mix(uSkyLow, uSkyHigh, pow(clamp(r.y, 0.0, 1.0), 0.6));
  vec3 col = mix(uDeep, sky, fresnel);
  col += uSunColor * uWave.w * pow(max(dot(r, uSunDir), 0.0), uWave.z);
  col += uFlash * vec3(0.3, 0.4, 0.65) * (0.08 + fresnel);

  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor * (1.0 + uFlash * 0.8), fog);
  gl_FragColor = vec4(col, 1.0);
}`,
  });

  const mesh = new Mesh(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), material);
  mesh.name = "sea";
  mesh.frustumCulled = false;

  const apply = (look: Look): void => {
    const sea = look.sea;
    mesh.visible = sea !== null;
    if (!sea) return;
    mesh.position.y = sea.level;
    uniforms.uDeep.value.set(sea.deep);
    uniforms.uSkyLow.value.set(look.sky.horizon);
    uniforms.uSkyHigh.value.set(look.sky.cloudDark).lerp(new Color(look.sky.top), 0.5);
    uniforms.uSunColor.value.set(look.sky.sunColor);
    uniforms.uSunDir.value.set(...look.sky.sun).normalize();
    uniforms.uFogColor.value.set(look.fog.color);
    uniforms.uFogDensity.value = look.fog.density;
    uniforms.uWave.value.set(sea.chop, sea.slope, sea.shine, sea.glint);
  };

  return { mesh, material, uniforms, apply };
}

/* ---- rain --------------------------------------------------------------- */

function createRain(count: number) {
  const seeds: number[] = [];
  const corners: number[] = [];
  const speeds: number[] = [];
  const indices: number[] = [];
  const random = seeded(7);

  for (let i = 0; i < count; i += 1) {
    const sx = random();
    const sy = random();
    const sz = random();
    const speed = 0.75 + random() * 0.5;
    for (const [side, end] of [
      [-1, 0],
      [1, 0],
      [-1, 1],
      [1, 1],
    ]) {
      seeds.push(sx, sy, sz);
      corners.push(side, end);
      speeds.push(speed);
    }
    const base = i * 4;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(seeds, 3));
  geometry.setAttribute("aCorner", new Float32BufferAttribute(corners, 2));
  geometry.setAttribute("aSpeed", new Float32BufferAttribute(speeds, 1));
  geometry.setIndex(indices);

  const uniforms = {
    uTime: { value: 0 },
    uBox: { value: new Vector3(14, 10, 14) },
    uFall: { value: new Vector3(-2.2, -11, 0.8) },
    uLength: { value: 0.42 },
    /** Height of the render, in pixels. */
    uViewport: { value: 720 },
    uColor: { value: new Color(0.7, 0.76, 0.82) },
    uOpacity: { value: 0.3 },
  };

  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
uniform float uTime;
uniform vec3 uBox;
uniform vec3 uFall;
uniform float uLength;
uniform float uViewport;
attribute vec2 aCorner;
attribute float aSpeed;
varying float vAlpha;
void main() {
  // The streaks stay in a box that moves with the camera.
  vec3 p = position * uBox + uFall * (uTime * aSpeed);
  p = mod(p - cameraPosition, uBox) - 0.5 * uBox + cameraPosition;
  vec3 dir = normalize(uFall);
  vec4 head = viewMatrix * vec4(p, 1.0);
  vec4 tail = viewMatrix * vec4(p - dir * uLength * aSpeed, 1.0);
  vec2 along = head.xy - tail.xy;
  vec2 across = normalize(vec2(-along.y, along.x) + vec2(1e-5, 0.0));
  vec4 v = mix(head, tail, aCorner.y);
  float depth = max(0.05, -v.z);
  // A streak is a thin line on the screen at each distance.
  float pixel = depth * 2.0 / (projectionMatrix[1][1] * uViewport);
  float widthPx = mix(2.0, 1.0, smoothstep(1.0, 9.0, depth));
  v.xy += across * aCorner.x * 0.5 * widthPx * pixel;
  vAlpha = smoothstep(0.5, 1.8, depth)
    * (1.0 - smoothstep(uBox.z * 0.32, uBox.z * 0.5, depth))
    * (1.0 - 0.75 * aCorner.y)
    * mix(1.0, 0.5, smoothstep(2.0, 14.0, depth));
  gl_Position = projectionMatrix * v;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(uColor, vAlpha * uOpacity);
}`,
  });

  const mesh = new Mesh(geometry, material);
  mesh.name = "rain";
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return { mesh, material, uniforms };
}

/* ---- lightning ---------------------------------------------------------- */

/**
 * Brightness of one strike. `dt` is the time after the strike, in seconds.
 * One hard pulse, one soft second pulse, then a short tail. It is not a strobe.
 */
export function flashPower(dt: number): number {
  if (dt < 0 || dt > 1) return 0;
  const first = Math.exp(-dt / 0.07);
  const second = 0.5 * Math.exp(-(((dt - 0.21) / 0.05) ** 2));
  const tail = 0.18 * Math.exp(-dt / 0.28);
  return Math.min(1, first + second + tail);
}

/** A jagged ribbon in the XY plane, from `from` down to `to`. */
function boltGeometry(
  from: Vector3,
  to: Vector3,
  width: number,
  seed: number,
  branches: number,
): BufferGeometry {
  const random = seeded(seed);
  const positions: number[] = [];
  const indices: number[] = [];

  const ribbon = (a: Vector3, b: Vector3, w: number, depth: number): Vector3[] => {
    let points = [a, b];
    for (let pass = 0; pass < depth; pass += 1) {
      const next: Vector3[] = [points[0]];
      for (let i = 1; i < points.length; i += 1) {
        const p0 = points[i - 1];
        const p1 = points[i];
        const mid = p0.clone().lerp(p1, 0.4 + random() * 0.2);
        const length = p0.distanceTo(p1);
        mid.x += (random() - 0.5) * length * 0.42;
        mid.y += (random() - 0.5) * length * 0.12;
        next.push(mid, p1);
      }
      points = next;
    }

    const start = positions.length / 3;
    points.forEach((point, i) => {
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(points.length - 1, i + 1)];
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const half = (w * (1 - 0.6 * (i / (points.length - 1)))) / 2;
      const nx = (-dy / length) * half;
      const ny = (dx / length) * half;
      positions.push(point.x + nx, point.y + ny, point.z, point.x - nx, point.y - ny, point.z);
      if (i > 0) {
        const k = start + (i - 1) * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    });
    return points;
  };

  const trunk = ribbon(from, to, width, 5);
  for (let i = 0; i < branches; i += 1) {
    const origin = trunk[Math.floor(trunk.length * (0.15 + random() * 0.5))];
    const reach = from.distanceTo(to) * (0.2 + random() * 0.25);
    const side = random() < 0.5 ? -1 : 1;
    const end = origin
      .clone()
      .add(new Vector3(side * reach * (0.5 + random() * 0.5), -reach * (0.4 + random() * 0.5), 0));
    ribbon(origin.clone(), end, width * 0.45, 4);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/* ---- grass -------------------------------------------------------------- */

/** One tuft: a few thin blades that bend out from one root. */
function tuftGeometry(seed: number): BufferGeometry {
  const random = seeded(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const bends: number[] = [];
  const indices: number[] = [];
  const base = new Color("#1c2110");
  const tipA = new Color("#5d6636");
  const tipB = new Color("#8a8258");
  const colour = new Color();
  const rows = 4;

  for (let blade = 0; blade < 7; blade += 1) {
    const angle = random() * Math.PI * 2;
    const lean = 0.12 + random() * 0.5;
    const height = 0.55 + random() * 0.45;
    const width = 0.035 + random() * 0.025;
    const rootX = Math.cos(angle) * random() * 0.06;
    const rootZ = Math.sin(angle) * random() * 0.06;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const tip = tipA.clone().lerp(tipB, random());
    const start = positions.length / 3;

    for (let row = 0; row < rows; row += 1) {
      const t = row / (rows - 1);
      const cx = rootX + dirX * lean * t * t;
      const cz = rootZ + dirZ * lean * t * t;
      const half = (width * (1 - t * 0.92)) / 2;
      positions.push(cx - dirZ * half, height * t, cz + dirX * half);
      positions.push(cx + dirZ * half, height * t, cz - dirX * half);
      colour.copy(base).lerp(tip, t * t * 0.6 + t * 0.4);
      for (let k = 0; k < 2; k += 1) {
        normals.push(dirX * 0.25, 1, dirZ * 0.25);
        colors.push(colour.r, colour.g, colour.b);
        bends.push(t);
      }
      if (row > 0) {
        const k = start + (row - 1) * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aBend", new Float32BufferAttribute(bends, 1));
  geometry.setIndex(indices);
  return geometry;
}

/** Grass cards. The wind moves the tip of each blade. */
function grassMaterial(time: { value: number }, wind: number): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
    side: DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uWind = { value: wind };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform float uTime;
uniform float uWind;
attribute float aBend;`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 gRoot = instanceMatrix[3].xyz;
  float gPhase = gRoot.x * 0.33 + gRoot.z * 0.27;
  float gGust = 0.55 + 0.6 * sin(uTime * 1.25 + gPhase) + 0.25 * sin(uTime * 3.1 + gPhase * 2.3);
  mat3 gBasis = mat3(instanceMatrix);
  // The wind has one direction in the world. Each tuft has its own turn.
  vec3 gWind = transpose(gBasis) * vec3(0.92, 0.0, 0.38) / dot(gBasis[0], gBasis[0]);
  transformed += gWind * (aBend * aBend * uWind * gGust * length(gBasis[1]));
  transformed.y -= aBend * aBend * uWind * gGust * 0.25;
#endif`,
      );
  };
  return material;
}

/* ---- set 1: keep exterior ----------------------------------------------- */

/** Height of the cliff top above the sea. */
const KEEP_BASE = 30;
/** The keep model is in its own units. This scale makes it fill the frame. */
const KEEP_SCALE = 1.5;

/** A point of the keep model, in the world. */
function keepPoint(x: number, y: number, z: number): Vector3 {
  return new Vector3(x * KEEP_SCALE, KEEP_BASE + y * KEEP_SCALE, z * KEEP_SCALE);
}

/** The first strike lands here, on the front wall. */
const STRIKE = keepPoint(2, 9.6, 13);

function ridge2(x: number, y: number): number {
  return 1 - Math.abs(2 * noise2(x, y) - 1);
}

/** A sea cliff: a tall mass with gullies, ledges and a flat top. */
function cliffMass(
  material: Material,
  x: number,
  z: number,
  top: number,
  radiusTop: number,
  radiusBottom: number,
  seed: number,
  /** A value below 1 makes the mass thin from front to back. */
  squash = 1,
): Mesh {
  const depth = 14;
  const geometry = new CylinderGeometry(radiusTop, radiusBottom, top + depth, 72, 30);
  const position = geometry.getAttribute("position");
  const half = (top + depth) / 2;
  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i);
    const py = position.getY(i);
    const pz = position.getZ(i);
    const radius = Math.hypot(px, pz);
    if (radius < 0.001) continue;
    const angle = Math.atan2(pz, px);
    // The noise uses a circle, so the seam of the cylinder does not show.
    const cx = Math.cos(angle) * 2.1 + seed;
    const cz = Math.sin(angle) * 2.1 + seed * 1.7;
    const height = (py + half) / (top + depth);
    const broad = fbm2(cx, cz + py * 0.035, 4);
    const gully = ridge2(cx * 3.1 + 5, cz * 3.1 + py * 0.02);
    const ledge = noise2(cx * 1.3 + 9, py * 0.16 + seed);
    const k =
      0.7 +
      0.46 * broad +
      0.16 * gully * gully +
      0.1 * (ledge - 0.5) * (1 - height * 0.5);
    position.setX(i, px * k);
    position.setZ(i, pz * k * squash);
  }
  geometry.translate(0, half - depth, 0);
  geometry.computeVertexNormals();
  const mesh = solid(geometry, material);
  mesh.position.set(x, 0, z);
  return mesh;
}

function addMerlonsOnBox(
  batch: Batch,
  cx: number,
  cz: number,
  w: number,
  d: number,
  top: number,
  size: number,
): void {
  const y = top + size * 0.6;
  const along = (length: number): number[] => {
    const count = Math.max(2, Math.round(length / (size * 2)));
    return Array.from({ length: count + 1 }, (_, i) => -length / 2 + (length * i) / count);
  };
  for (const x of along(w - size)) {
    batch.add(cx + x, y, cz - d / 2 + size / 2, size, size * 1.2, size);
    batch.add(cx + x, y, cz + d / 2 - size / 2, size, size * 1.2, size);
  }
  for (const z of along(d - size)) {
    batch.add(cx - w / 2 + size / 2, y, cz + z, size, size * 1.2, size);
    batch.add(cx + w / 2 - size / 2, y, cz + z, size, size * 1.2, size);
  }
}

function addMerlonsOnRing(
  batch: Batch,
  cx: number,
  cz: number,
  radius: number,
  top: number,
  size: number,
): void {
  const count = Math.max(6, Math.round((Math.PI * radius) / size));
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    batch.add(
      cx + Math.cos(angle) * (radius - size / 2),
      top + size * 0.6,
      cz + Math.sin(angle) * (radius - size / 2),
      size,
      size * 1.2,
      size,
      -angle,
    );
  }
}

/** A roof dish. It opens to +Y before the tilt. */
function dish(radius: number, shell: Material, steel: Material): Group {
  const group = new Group();
  const points: Vector2[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const r = (radius * i) / 10;
    points.push(new Vector2(r, (r * r) / (radius * 2.4)));
  }
  const bowl = new Group();
  bowl.add(solid(new LatheGeometry(points, 28), shell));
  bowl.add(cylinder(steel, radius * 0.02, radius * 0.02, radius * 0.8, 0, radius * 0.4, 0, 6));
  bowl.add(box(steel, radius * 0.14, radius * 0.1, radius * 0.14, 0, radius * 0.8, 0));
  bowl.position.y = radius * 0.7;
  group.add(bowl);
  group.add(cylinder(steel, radius * 0.1, radius * 0.14, radius * 0.7, 0, radius * 0.35, 0, 8));
  group.userData.bowl = bowl;
  return group;
}

function mast(steel: Material, height: number): Group {
  const group = new Group();
  group.add(box(steel, 0.5, height, 0.5, 0, height / 2, 0));
  for (const k of [0.45, 0.68, 0.86]) {
    group.add(box(steel, height * 0.16, 0.2, 0.2, 0, height * k, 0));
  }
  group.add(box(steel, 0.9, 1.8, 0.3, height * 0.08, height * 0.6, 0));
  group.add(cylinder(steel, 0.08, 0.12, height * 0.22, 0, height * 1.1, 0, 6));
  return group;
}

function buildKeepExterior(): SetHandle {
  const group = new Group();
  const rock = surfaceMaterial({
    base: "#3b4047",
    dark: "#121416",
    tint: "#262d28",
    scale: 0.16,
    roughness: 0.9,
    metalness: 0,
    bump: 1.1,
    pits: 0,
    wet: 0.35,
    space: "world",
  });
  const stone = surfaceMaterial({
    base: "#565c66",
    dark: "#23272d",
    tint: "#343d3a",
    scale: 0.42,
    roughness: 0.82,
    metalness: 0,
    bump: 0.12,
    pits: 0.25,
    wet: 0.4,
    space: "world",
  });
  const steel = new MeshStandardMaterial({ color: "#252a31", roughness: 0.45, metalness: 0.85 });
  const dishShell = new MeshStandardMaterial({
    color: "#6f7985",
    roughness: 0.5,
    metalness: 0.6,
    side: DoubleSide,
  });

  // The headland. It falls to the sea on the right of the frame.
  group.add(cliffMass(rock, -4.5, -3, KEEP_BASE, 50, 58, 1.3, 0.62));
  group.add(cliffMass(rock, -70, -26, KEEP_BASE - 4, 40, 54, 4.1, 0.8));
  group.add(cliffMass(rock, -24, -58, KEEP_BASE - 2, 50, 62, 7.7, 0.7));
  group.add(cliffMass(rock, 56, -10, 16, 14, 24, 2.9));
  group.add(cliffMass(rock, 78, -4, 9, 10, 17, 5.2));
  group.add(cliffMass(rock, 97, 4, 4.4, 7, 12, 8.4));
  group.add(cliffMass(rock, 114, 14, 2.2, 4, 8, 3.3));
  group.add(cliffMass(rock, 22, 44, 3, 4, 8, 6.1));
  // A spur of rock holds the low corner tower, so its base does not show.
  group.add(cliffMass(rock, 33, 18, 15, 9, 17, 9.3));

  const keep = new Group();
  keep.position.y = KEEP_BASE;
  keep.scale.setScalar(KEEP_SCALE);
  group.add(keep);
  const merlons = new Batch();

  const hallTop = 20;
  const tallTop = 30;
  const roundTop = 26;
  const sideTop = 21;

  // The wall goes down into the rock, so no gap shows under it.
  keep.add(box(stone, 49, 9, 29, -3, -4.5, -2));
  // Curtain wall, great hall, and towers.
  keep.add(box(stone, 50, 9, 30, -3, 4.5, -2));
  addMerlonsOnBox(merlons, -3, -2, 50, 30, 9, 1.5);
  keep.add(box(stone, 30, hallTop, 20, -3, hallTop / 2, -5));
  addMerlonsOnBox(merlons, -3, -5, 30, 20, hallTop, 1.6);
  keep.add(box(stone, 12, tallTop, 12, 3, tallTop / 2, -8));
  addMerlonsOnBox(merlons, 3, -8, 12, 12, tallTop, 1.4);
  keep.add(box(stone, 13.4, 1.2, 13.4, 3, tallTop - 3, -8));
  keep.add(cylinder(stone, 6.2, 6.6, roundTop + 12, -23, roundTop / 2 - 6, 4, 24));
  addMerlonsOnRing(merlons, -23, 4, 6.4, roundTop, 1.4);
  keep.add(cylinder(stone, 7, 7, 1.2, -23, roundTop - 2.6, 4, 24));
  keep.add(box(stone, 9, sideTop, 9, 17, sideTop / 2, 3));
  addMerlonsOnBox(merlons, 17, 3, 9, 9, sideTop, 1.3);
  keep.add(cylinder(stone, 4.2, 4.6, 26, 22, 1, 12.5, 18));
  addMerlonsOnRing(merlons, 22, 12.5, 4.3, 14, 1.1);
  keep.add(cylinder(stone, 3.2, 3.5, 15, -12, 7.5, 10.5, 16));
  addMerlonsOnRing(merlons, -12, 10.5, 3.3, 15, 1);
  // Buttresses on the hall front.
  for (const x of [-15, -7.5, 0, 7.5]) {
    keep.add(box(stone, 1.6, hallTop - 4, 1.6, x, (hallTop - 4) / 2, 5.6));
  }
  keep.add(merlons.build(new BoxGeometry(1, 1, 1), stone));

  // Roof dishes and masts.
  const bigDish = dish(5.6, dishShell, steel);
  bigDish.position.set(-11, hallTop, -6);
  (bigDish.userData.bowl as Group).rotation.set(0.25, 0, 0.75);
  keep.add(bigDish);
  const midDish = dish(3.2, dishShell, steel);
  midDish.position.set(17, sideTop, 3);
  (midDish.userData.bowl as Group).rotation.set(0.35, 0, -0.6);
  keep.add(midDish);
  const smallDish = dish(2.3, dishShell, steel);
  smallDish.position.set(-23, roundTop, 4);
  (smallDish.userData.bowl as Group).rotation.set(0.5, 0, 0.35);
  keep.add(smallDish);
  const lowDish = dish(1.8, dishShell, steel);
  lowDish.position.set(8.5, hallTop, -1);
  (lowDish.userData.bowl as Group).rotation.set(0.6, 0, -0.2);
  keep.add(lowDish);

  const tallMast = mast(steel, 7.5);
  tallMast.position.set(3, tallTop, -8);
  keep.add(tallMast);
  const hallMast = mast(steel, 8);
  hallMast.position.set(-3, hallTop, -9);
  keep.add(hallMast);
  const towerMast = mast(steel, 6);
  towerMast.position.set(19.5, sideTop, 1);
  keep.add(towerMast);
  const leftMast = mast(steel, 5);
  leftMast.position.set(-25.5, roundTop, 2.5);
  keep.add(leftMast);

  // Server glass. Each pane is a plain quad with its own brightness.
  const panes = new Batch();
  const random = seeded(21);
  const glass = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    yaw: number,
    lit: number,
  ): void => {
    const power = random() < lit ? 0.35 + random() * 0.9 : 0.03;
    panes.add(x, y, z, w, h, 1, yaw, new Color(0.2, 0.48, 1).multiplyScalar(power));
  };
  for (let col = 0; col < 8; col += 1) {
    const x = -15.9 + col * 3.75 + (col > 3 ? -0.6 : 0.6);
    glass(x, 13.9, 5.06, 1.5, 7.4, 0, 0.85);
  }
  for (let row = 0; row < 3; row += 1) {
    for (const x of [0.2, 3, 5.8]) {
      glass(x, 21.4 + row * 2.6, -1.94, 1.1, 1.9, 0, 0.8);
    }
    for (const z of [-10.8, -8, -5.2]) {
      glass(9.06, 21.4 + row * 2.6, z, 1.1, 1.9, Math.PI / 2, 0.7);
    }
    glass(15.4, 10.6 + row * 3.4, 7.56, 1, 2.3, 0, 0.75);
    glass(18.6, 10.6 + row * 3.4, 7.56, 1, 2.3, 0, 0.75);
    glass(21.56, 10.6 + row * 3.4, 3, 1, 2.3, Math.PI / 2, 0.6);
  }
  keep.add(
    panes.build(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0xffffff }), false),
  );

  // One warm window, low in the front wall.
  const warm = new Mesh(
    new PlaneGeometry(1, 1.7),
    new MeshBasicMaterial({ color: new Color(2.8, 1.3, 0.4) }),
  );
  warm.position.set(-15, 4.6, 13.06);
  keep.add(warm);
  const warmLight = new PointLight("#ff9c4a", 260, 34, 2);
  warmLight.position.set(-15, 4.4, 15.4);
  keep.add(warmLight);

  // Two bolts. The first one hits the front wall of the keep.
  const boltMaterial = new MeshBasicMaterial({
    color: new Color(5.5, 6.5, 9.5),
    side: DoubleSide,
    fog: false,
    transparent: true,
  });
  const bolts = [
    new Mesh(
      boltGeometry(new Vector3(STRIKE.x - 34, 250, STRIKE.z), STRIKE, 1.9, 5, 5),
      boltMaterial,
    ),
    new Mesh(
      boltGeometry(new Vector3(104, 240, -230), new Vector3(86, 1, -226), 2.6, 11, 3),
      boltMaterial.clone(),
    ),
  ];
  for (const bolt of bolts) {
    bolt.visible = false;
    bolt.frustumCulled = false;
    group.add(bolt);
  }
  const strikeLight = new PointLight("#bcd0ff", 0, 260, 1.6);
  strikeLight.position.copy(STRIKE).add(new Vector3(5, 10, 14));
  group.add(strikeLight);
  group.userData.bolts = bolts;
  group.userData.strikeLight = strikeLight;

  return { group };
}

/* ---- set 2: hall -------------------------------------------------------- */

function lancetShape(width: number, straight: number): Shape {
  const half = width / 2;
  const shape = new Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, straight);
  shape.absarc(-half, straight, width, 0, Math.PI / 3, false);
  shape.absarc(half, straight, width, (2 * Math.PI) / 3, Math.PI, false);
  shape.closePath();
  return shape;
}

/** A soft beam from a window down to the floor. It fades on its way. */
function shaftGeometry(
  x: number,
  bottom: number,
  top: number,
  z: number,
  width: number,
  reach: number,
  drift: number,
): BufferGeometry {
  const half = width / 2;
  const floorHalf = half * 1.5;
  const positions = [
    x - half, bottom, z,
    x + half, bottom, z,
    x + half, top, z,
    x - half, top, z,
    x + drift - floorHalf, 0, z + reach * 0.55,
    x + drift + floorHalf, 0, z + reach * 0.55,
    x + drift + floorHalf, 0, z + reach,
    x + drift - floorHalf, 0, z + reach,
  ];
  const colors = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex([
    0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6,
    3, 0, 4, 3, 4, 7,
  ]);
  return geometry;
}

function dustPoints(count: number, size: Vec3, seed: number): Points {
  const random = seeded(seed);
  const positions: number[] = [];
  for (let i = 0; i < count; i += 1) {
    positions.push(
      (random() - 0.5) * size[0],
      random() * size[1],
      (random() - 0.5) * size[2],
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const points = new Points(
    geometry,
    new PointsMaterial({
      color: new Color(0.55, 0.62, 0.7),
      size: 0.008,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  points.frustumCulled = false;
  return points;
}

function interiorStone(scale: number, wet: number, puddles = 0): MeshStandardMaterial {
  return surfaceMaterial({
    base: "#4d4f50",
    dark: "#1a1b1c",
    tint: "#3c4038",
    scale,
    roughness: 0.82,
    metalness: 0,
    bump: 0.018,
    wet,
    puddles,
    space: "world",
  });
}

function scrapMetal(): MeshStandardMaterial {
  return surfaceMaterial({
    base: "#3a2f28",
    dark: "#15110f",
    tint: "#6a3d22",
    scale: 3,
    roughness: 0.7,
    metalness: 0.65,
    bump: 0.006,
    space: "world",
  });
}

const SHAFT_OPACITY = 0.024;
const FILL_LIGHT = 5;

function buildHall(): SetHandle {
  const group = new Group();
  const stone = interiorStone(1.4, 0.15);
  const floor = interiorStone(1.1, 0.35, 0.35);
  const slab = surfaceMaterial({
    base: "#56595b",
    dark: "#202224",
    tint: "#414840",
    scale: 4,
    roughness: 0.5,
    metalness: 0,
    bump: 0.004,
    wet: 0.7,
    puddles: 0.75,
    space: "world",
  });
  const metal = scrapMetal();

  const ground = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), floor);
  ground.receiveShadow = true;
  group.add(ground);

  // Wet slab table. Its top is at 0.92.
  group.add(box(slab, 2.9, 0.16, 1.2, 0, 0.84, 0));
  group.add(box(stone, 0.55, 0.76, 0.95, -0.95, 0.38, 0));
  group.add(box(stone, 0.55, 0.76, 0.95, 0.95, 0.38, 0));
  group.add(box(stone, 2.2, 0.12, 0.3, 0, 0.5, 0));

  // Two rows of columns.
  for (const z of [-3.6, -8.6]) {
    for (const x of [-10.4, -5.2, 0.6, 5.6, 10.6]) {
      const px = x + (z < -5 ? 1.3 : 0);
      group.add(cylinder(stone, 0.44, 0.48, 9, px, 4.5, z, 16));
      group.add(box(stone, 1.25, 0.5, 1.25, px, 0.25, z));
      group.add(box(stone, 1.05, 0.22, 1.05, px, 0.61, z));
      group.add(box(stone, 1.3, 0.4, 1.3, px, 8.6, z));
      for (const [dx, dz] of [
        [0.42, 0.42],
        [-0.42, 0.42],
        [0.42, -0.42],
        [-0.42, -0.42],
      ]) {
        group.add(cylinder(stone, 0.11, 0.11, 7.7, px + dx, 4.55, z + dz, 8));
      }
    }
  }

  // Walls and roof.
  group.add(shell(stone, 34, 12, 1, 0, 6, -14.5));
  group.add(shell(stone, 1, 12, 40, -15.5, 6, 0));
  group.add(shell(stone, 1, 12, 40, 15.5, 6, 0));
  group.add(shell(stone, 34, 1, 40, 0, 10.2, 0));
  group.add(shell(stone, 34, 12, 1, 0, 6, 9));

  // Tall windows with cool light. They are the light of the hall.
  const glassMaterial = new MeshBasicMaterial({ color: new Color(0.42, 0.55, 0.74) });
  const shaftMaterial = new MeshBasicMaterial({
    color: new Color(0.5, 0.62, 0.8),
    vertexColors: true,
    transparent: true,
    opacity: SHAFT_OPACITY,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
  });
  const windowGeometry = new ShapeGeometry(lancetShape(1.7, 4.6), 16);
  const windows: number[] = [-9.2, -4.6, 0, 4.6, 9.2];
  for (const x of windows) {
    const pane = new Mesh(windowGeometry, glassMaterial);
    pane.position.set(x, 2.3, -13.95);
    group.add(pane);
    group.add(box(stone, 0.09, 6, 0.1, x - 0.28, 5.3, -13.9));
    group.add(box(stone, 0.09, 6, 0.1, x + 0.28, 5.3, -13.9));
    group.add(box(stone, 1.7, 0.09, 0.1, x, 6.9, -13.9));
    group.add(box(stone, 1.7, 0.09, 0.1, x, 4.4, -13.9));
    const shaft = new Mesh(shaftGeometry(x, 2.3, 8.2, -13.9, 1.7, 12.5, 2.2), shaftMaterial);
    shaft.frustumCulled = false;
    group.add(shaft);
  }

  // Old machines at the side. They are dark shapes in the dust.
  const machines = new Group();
  machines.position.set(5.4, 0, -5.6);
  machines.add(cylinder(metal, 0.9, 1, 3.8, 0, 1.9, 0, 18));
  machines.add(cylinder(metal, 1.05, 1.05, 0.2, 0, 3.9, 0, 18));
  machines.add(cylinder(metal, 0.12, 0.12, 4.4, 1.5, 2.2, 0.4, 10));
  machines.add(box(metal, 1.6, 1.1, 0.9, -1.9, 0.55, 0.9));
  machines.add(box(metal, 0.5, 2.6, 0.5, -2.6, 1.3, -0.8));
  const wheel = solid(new TorusGeometry(1.15, 0.09, 8, 28), metal);
  wheel.position.set(1.9, 2.3, 1.2);
  wheel.rotation.y = 0.5;
  machines.add(wheel);
  const axle = cylinder(metal, 0.07, 0.07, 2.2, 1.9, 2.3, 1.2, 8);
  axle.rotation.z = Math.PI / 2;
  axle.rotation.y = 0.5;
  machines.add(axle);
  const pipe = cylinder(metal, 0.1, 0.1, 5.2, -0.4, 4.3, 0.2, 10);
  pipe.rotation.z = Math.PI / 2;
  machines.add(pipe);
  group.add(machines);

  const bench = new Group();
  bench.position.set(-6.2, 0, -5.2);
  bench.add(box(metal, 2.6, 0.12, 1, 0, 1, 0));
  bench.add(box(metal, 0.12, 1, 0.9, -1.15, 0.5, 0));
  bench.add(box(metal, 0.12, 1, 0.9, 1.15, 0.5, 0));
  bench.add(cylinder(metal, 0.3, 0.3, 0.9, 0.5, 1.5, 0, 12));
  bench.add(box(metal, 0.7, 0.5, 0.5, -0.6, 1.3, 0.1));
  group.add(bench);

  // Soft fill from the camera side, so the face reads.
  const fill = new PointLight("#9aaec4", FILL_LIGHT, 9, 2);
  fill.position.set(-2.2, 2.2, 2.4);
  group.add(fill);

  // Light that comes back from the floor to the columns.
  const bounce = new PointLight("#8ea3bb", 18, 16, 1.8);
  bounce.position.set(3, 3.2, -1);
  group.add(bounce);

  const dust = dustPoints(420, [9, 4.5, 9], 3);
  group.add(dust);

  const glassBase = glassMaterial.color.clone();
  const update = (time: number, flash: number): void => {
    dust.position.set(Math.sin(time * 0.07) * 0.2, Math.sin(time * 0.11) * 0.06, 0);
    dust.rotation.y = time * 0.006;
    glassMaterial.color.copy(glassBase).multiplyScalar(1 + flash * 3.5);
    shaftMaterial.opacity = SHAFT_OPACITY * (1 + flash * 2.5);
    fill.intensity = FILL_LIGHT + flash * 5;
  };

  return { group, update };
}

/* ---- set 3: lever room -------------------------------------------------- */

/** Centre of the lever grip. The gaze of the shot points here. */
const LEVER = { x: 1.05, y: 0.95, z: 0.05 } as const;

const LAMP_LIGHT = 5;

function buildLeverRoom(): SetHandle {
  const group = new Group();
  const stone = interiorStone(1.6, 0.1);
  const floor = interiorStone(1.3, 0.3, 0.3);
  const metal = scrapMetal();
  const iron = new MeshStandardMaterial({ color: "#1c1b1a", roughness: 0.55, metalness: 0.85 });
  const red = surfaceMaterial({
    base: "#d02a1a",
    dark: "#7a1a10",
    tint: "#8a2a16",
    scale: 30,
    roughness: 0.4,
    metalness: 0.1,
    bump: 0.001,
    pits: 0.3,
  });

  const ground = new Mesh(new PlaneGeometry(30, 30).rotateX(-Math.PI / 2), floor);
  ground.receiveShadow = true;
  group.add(ground);

  group.add(shell(stone, 14, 5, 0.6, 0, 2.5, -2.6));
  group.add(shell(stone, 0.6, 5, 12, -4.3, 2.5, 0));
  group.add(shell(stone, 14, 0.6, 12, 0, 4.4, 0));
  // The pier holds the cage. Its face is at x = 1.3. It hides from a camera
  // behind that face, so the free camera sees his face from the lever side.
  const pierFace = 1.3 - 0.1 - CUT_GAP;
  group.add(cut(box(stone, 0.7, 5, 3.4, 1.65, 2.5, -0.9), "x", pierFace, Infinity));
  group.add(cut(box(stone, 0.9, 0.35, 3.6, 1.65, 0.175, -0.9), "x", pierFace, Infinity));

  // Pipes on the back wall.
  for (const [y, r] of [
    [2.5, 0.07],
    [2.28, 0.045],
    [0.42, 0.06],
  ]) {
    const pipe = cylinder(metal, r, r, 9, -1.5, y, -2.2, 10);
    pipe.rotation.z = Math.PI / 2;
    group.add(pipe);
  }
  group.add(cylinder(metal, 0.06, 0.06, 2.1, -2.2, 1.45, -2.2, 10));
  const valve = solid(new TorusGeometry(0.16, 0.022, 8, 20), metal);
  valve.position.set(-2.2, 1.5, -2.08);
  group.add(valve);
  group.add(box(metal, 0.9, 1.3, 0.3, -3.2, 0.65, -2.1));
  group.add(box(metal, 0.5, 0.5, 0.5, -0.9, 0.25, -2.0));

  // The lever unit on the pier face.
  const unit = new Group();
  unit.position.set(1.3, LEVER.y, LEVER.z);
  group.add(unit);
  unit.add(box(iron, 0.04, 0.9, 0.7, -0.02, 0.02, 0));
  unit.add(box(metal, 0.1, 0.3, 0.16, -0.07, -0.1, 0));
  const arm = new Group();
  arm.position.set(-0.1, -0.1, 0);
  // The arm points out of the pier and up.
  arm.rotation.z = 0.8;
  unit.add(arm);
  arm.add(cylinder(iron, 0.014, 0.018, 0.26, 0, 0.13, 0, 10));
  arm.add(cylinder(red, 0.032, 0.03, 0.15, 0, 0.3, 0, 14));
  const knob = solid(new SphereGeometry(0.04, 16, 12), red);
  knob.position.y = 0.39;
  arm.add(knob);
  unit.add(cylinder(iron, 0.022, 0.022, 0.2, -0.1, -0.1, 0, 10).rotateX(Math.PI / 2));

  // Wire cage around the lever.
  const cage = { depth: 0.46, width: 0.6, height: 0.8 };
  const wires = new Batch();
  const thin = 0.0045;
  const thick = 0.009;
  const y0 = -cage.height / 2 + 0.02;
  const y1 = cage.height / 2 + 0.02;
  const z0 = -cage.width / 2;
  const z1 = cage.width / 2;
  const x1 = -cage.depth;
  const span = (count: number, from: number, to: number): number[] =>
    Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
  // Front face.
  for (const z of span(8, z0, z1)) {
    const r = z === z0 || z === z1 ? thick : thin;
    wires.add(x1, 0.02, z, r, cage.height, r);
  }
  for (const y of span(9, y0, y1)) {
    const r = y === y0 || y === y1 ? thick : thin;
    wires.addTilted(x1, y, 0, r, cage.width, r, Math.PI / 2, 0, 0);
  }
  // Two side faces.
  for (const z of [z0, z1]) {
    for (const x of span(6, x1, 0)) {
      wires.add(x, 0.02, z, thin, cage.height, thin);
    }
    for (const y of span(9, y0, y1)) {
      const r = y === y0 || y === y1 ? thick : thin;
      wires.addTilted(x1 / 2, y, z, r, cage.depth, r, 0, 0, Math.PI / 2);
    }
  }
  // Top and bottom faces.
  for (const y of [y0, y1]) {
    for (const z of span(8, z0, z1)) {
      wires.addTilted(x1 / 2, y, z, thin, cage.depth, thin, 0, 0, Math.PI / 2);
    }
    for (const x of span(6, x1, 0)) {
      wires.addTilted(x, y, 0, thin, cage.width, thin, Math.PI / 2, 0, 0);
    }
  }
  unit.add(wires.build(new CylinderGeometry(1, 1, 1, 6), iron));

  // Conduit from the cage up the pier, and one warm lamp above.
  group.add(cylinder(metal, 0.03, 0.03, 1.5, 1.27, 2.15, LEVER.z, 8));
  const lamp = new Group();
  lamp.position.set(1.12, 1.66, LEVER.z);
  lamp.add(box(iron, 0.22, 0.06, 0.2, 0.03, 0.1, 0));
  const bulb = new Mesh(
    new SphereGeometry(0.05, 14, 10),
    new MeshBasicMaterial({ color: new Color(2.6, 1.7, 0.8) }),
  );
  lamp.add(bulb);
  lamp.add(solid(new TorusGeometry(0.075, 0.006, 6, 16), iron));
  const lampLight = new PointLight("#ffb46a", LAMP_LIGHT, 6, 2);
  lampLight.position.set(-0.16, -0.06, 0);
  lamp.add(lampLight);
  group.add(lamp);

  const dust = dustPoints(160, [5, 3, 5], 9);
  group.add(dust);

  const update = (time: number): void => {
    // The old lamp is not steady.
    const hum = 1 + 0.05 * Math.sin(time * 9) * Math.sin(time * 2.3);
    lampLight.intensity = LAMP_LIGHT * hum;
    dust.position.y = Math.sin(time * 0.1) * 0.05;
    dust.rotation.y = time * 0.008;
  };

  return { group, update };
}

/* ---- set 4: stair well -------------------------------------------------- */

function stepGeometry(): BufferGeometry {
  const sweep = STAIR.stepAngle * DEG * 1.04;
  const shape = new Shape();
  shape.absarc(0, 0, STAIR.outerRadius, -sweep / 2, sweep / 2, false);
  shape.absarc(0, 0, STAIR.innerRadius, sweep / 2, -sweep / 2, true);
  shape.closePath();
  const thickness = 0.2;
  const positions: number[] = [];
  const indices: number[] = [];
  const outline = shape.getPoints(6);
  // The shape is in the XZ plane. The top is at y = 0.
  const flat = new ShapeGeometry(shape, 6);
  const flatPosition = flat.getAttribute("position");
  const flatIndex = flat.getIndex();
  for (let i = 0; i < flatPosition.count; i += 1) {
    positions.push(flatPosition.getX(i), 0, flatPosition.getY(i));
  }
  if (flatIndex) {
    for (let i = 0; i < flatIndex.count; i += 3) {
      indices.push(flatIndex.getX(i), flatIndex.getX(i + 2), flatIndex.getX(i + 1));
    }
  }
  const lower = positions.length / 3;
  for (let i = 0; i < flatPosition.count; i += 1) {
    positions.push(flatPosition.getX(i), -thickness, flatPosition.getY(i));
  }
  if (flatIndex) {
    for (let i = 0; i < flatIndex.count; i += 3) {
      indices.push(
        lower + flatIndex.getX(i),
        lower + flatIndex.getX(i + 1),
        lower + flatIndex.getX(i + 2),
      );
    }
  }
  const side = positions.length / 3;
  outline.forEach((point) => {
    positions.push(point.x, 0, point.y, point.x, -thickness, point.y);
  });
  for (let i = 0; i < outline.length; i += 1) {
    const a = side + i * 2;
    const b = side + ((i + 1) % outline.length) * 2;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  flat.dispose();

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const solidGeometry = geometry.toNonIndexed();
  solidGeometry.computeVertexNormals();
  geometry.dispose();
  return solidGeometry;
}

/** A column of light. It is bright where the view goes through its middle. */
function beamMaterial(color: Color, opacity: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: color }, uOpacity: opacity },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
varying vec3 vBeamNormal;
varying vec3 vBeamView;
varying float vBeamUp;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vBeamNormal = normalMatrix * normal;
  vBeamView = -mv.xyz;
  vBeamUp = uv.y;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vBeamNormal;
varying vec3 vBeamView;
varying float vBeamUp;
void main() {
  float facing = abs(dot(normalize(vBeamNormal), normalize(vBeamView)));
  gl_FragColor = vec4(uColor * (0.5 + 0.5 * vBeamUp), pow(facing, 2.4) * uOpacity);
}`,
  });
}

const BEAM_OPACITY = 0.16;
const LOW_LIGHT = 7;
const HIGH_LIGHT = 9;

function buildStairWell(): SetHandle {
  const group = new Group();
  const stone = interiorStone(1.5, 0.3);
  const floor = interiorStone(1.2, 0.5, 0.5);
  const wall = surfaceMaterial({
    base: "#4a4c4e",
    dark: "#17181a",
    tint: "#343a34",
    scale: 1.2,
    roughness: 0.85,
    metalness: 0,
    bump: 0.03,
    wet: 0.3,
    space: "world",
    side: BackSide,
  });

  const top = (STAIR.steps + 1) * STAIR.rise + 1.4;
  const wellRadius = STAIR.outerRadius + 0.1;
  const shaft = new Mesh(new CylinderGeometry(wellRadius, wellRadius, top + 1, 48, 1, true), wall);
  shaft.position.y = (top - 1) / 2;
  shaft.receiveShadow = true;
  group.add(shaft);

  const base = new Mesh(new PlaneGeometry(8, 8).rotateX(-Math.PI / 2), floor);
  base.receiveShadow = true;
  group.add(base);

  // The roof has one round hole. The storm light comes down through it.
  const holeRadius = STAIR.innerRadius - 0.08;
  const roofMaterial = interiorStone(1.5, 0.1);
  roofMaterial.side = DoubleSide;
  const roof = solid(
    new RingGeometry(holeRadius, wellRadius + 0.4, 48).rotateX(Math.PI / 2),
    roofMaterial,
  );
  roof.position.y = top;
  group.add(roof);

  // The steps. Each one turns by one step angle and rises by one rise.
  const steps = new Batch();
  for (let i = 0; i < STAIR.steps; i += 1) {
    const angle = (STAIR.startAngle + i * STAIR.stepAngle) * DEG;
    steps.add(0, (i + 1) * STAIR.rise, 0, 1, 1, 1, -angle);
  }
  group.add(steps.build(stepGeometry(), stone));

  // A thin rail on the open side of the stair.
  const posts = new Batch();
  const iron = new MeshStandardMaterial({
    color: "#1b1a19",
    roughness: 0.6,
    metalness: 0.8,
    side: DoubleSide,
  });
  const railRadius = STAIR.innerRadius + 0.05;
  for (let i = 0; i < STAIR.steps; i += 2) {
    const angle = (STAIR.startAngle + i * STAIR.stepAngle) * DEG;
    posts.add(
      Math.cos(angle) * railRadius,
      (i + 1) * STAIR.rise + 0.36,
      Math.sin(angle) * railRadius,
      0.011,
      0.72,
      0.011,
    );
  }
  group.add(posts.build(new CylinderGeometry(1, 1, 1, 6), iron));
  const railPoints: number[] = [];
  const railIndex: number[] = [];
  for (let i = 0; i <= STAIR.steps * 2; i += 1) {
    const step = i / 2;
    const angle = (STAIR.startAngle + step * STAIR.stepAngle) * DEG;
    const y = (step + 1) * STAIR.rise + 0.72;
    const x = Math.cos(angle) * railRadius;
    const z = Math.sin(angle) * railRadius;
    railPoints.push(x, y + 0.014, z, x, y - 0.014, z);
    if (i > 0) {
      const k = (i - 1) * 2;
      railIndex.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const railGeometry = new BufferGeometry();
  railGeometry.setAttribute("position", new Float32BufferAttribute(railPoints, 3));
  railGeometry.setIndex(railIndex);
  railGeometry.computeVertexNormals();
  const rail = new Mesh(railGeometry, iron);
  rail.castShadow = true;
  group.add(rail);

  // The column of cool light. It comes from the storm above.
  const beamOpacity = { value: BEAM_OPACITY };
  const beamLook = beamMaterial(new Color(0.5, 0.64, 0.86), beamOpacity);
  for (const [upper, lower] of [
    [holeRadius, holeRadius + 0.1],
    [holeRadius * 0.6, holeRadius * 0.66],
  ]) {
    const beam = new Mesh(new CylinderGeometry(upper, lower, top, 40, 1, true), beamLook);
    beam.position.y = top / 2;
    group.add(beam);
  }
  const sky = new Mesh(
    new CircleGeometry(holeRadius, 40).rotateX(Math.PI / 2),
    new MeshBasicMaterial({ color: new Color(1.4, 1.8, 2.4), fog: false }),
  );
  sky.position.y = top + 0.02;
  group.add(sky);

  // The light of the column reaches the stair from the middle of the well.
  const low = new PointLight("#9fb8d8", LOW_LIGHT, 8, 1.6);
  low.position.set(0, 1.3, 0);
  const high = new PointLight("#9fb8d8", HIGH_LIGHT, 11, 1.6);
  high.position.set(0, 4.6, 0);
  group.add(low, high);

  const dust = dustPoints(300, [2, 7, 2], 13);
  group.add(dust);

  const update = (time: number, flash: number): void => {
    const pulse = 1 + 0.08 * Math.sin(time * 1.3) + flash * 2.2;
    beamOpacity.value = BEAM_OPACITY * pulse;
    low.intensity = LOW_LIGHT * pulse;
    high.intensity = HIGH_LIGHT * pulse;
    dust.position.y = -((time * 0.03) % 0.5);
    dust.rotation.y = time * 0.02;
  };

  return { group, update };
}

/* ---- trees and grass ---------------------------------------------------- */

function addTrees(
  group: Group,
  count: number,
  seed: number,
  place: (random: () => number) => [number, number] | null,
): void {
  const random = seeded(seed);
  const bark = surfaceMaterial({
    base: "#2a251f",
    dark: "#0e0c0a",
    tint: "#2c3524",
    scale: 2.2,
    roughness: 0.95,
    metalness: 0,
    bump: 0.03,
    wet: 0.4,
    space: "world",
  });
  const leaf = surfaceMaterial({
    base: "#27331f",
    dark: "#0c120b",
    tint: "#3d4a27",
    scale: 1.6,
    roughness: 1,
    metalness: 0,
    bump: 0.06,
    space: "world",
  });
  const trunks = new Batch();
  const firs = new Batch();
  const crowns = new Batch();

  for (let i = 0; i < count; i += 1) {
    const spot = place(random);
    if (!spot) continue;
    const [x, z] = spot;
    const height = 8 + random() * 8;
    const lean = (random() - 0.5) * 0.12;
    if (random() < 0.7) {
      // A fir: a thin trunk and tiers of branches that get small to the top.
      const girth = 0.14 + random() * 0.08;
      trunks.addTilted(x, height * 0.45, z, girth, height * 0.9, girth, lean * 0.4, 0, lean * 0.4);
      const tiers = 7;
      const spread = height * (0.1 + random() * 0.035);
      for (let tier = 0; tier < tiers; tier += 1) {
        const k = tier / (tiers - 1);
        const r = spread * (1 - 0.82 * k) * (0.85 + random() * 0.3);
        firs.add(x, height * (0.3 + 0.68 * k), z, r, height * 0.2, r, random() * 6);
      }
    } else {
      trunks.addTilted(x, height * 0.4, z, 0.2 + random() * 0.14, height * 0.8, 0.2, lean, 0, -lean);
      for (let blob = 0; blob < 4; blob += 1) {
        const r = 1.3 + random() * 1.3;
        crowns.add(
          x + (random() - 0.5) * 2.4,
          height * (0.72 + random() * 0.3),
          z + (random() - 0.5) * 2.4,
          r,
          r * 0.8,
          r,
          random() * 6,
        );
      }
    }
  }

  group.add(trunks.build(new CylinderGeometry(0.6, 1, 1, 7), bark));
  group.add(firs.build(new ConeGeometry(1, 1, 9), leaf));
  group.add(crowns.build(rockGeometry(3, 1), leaf));
}

function addGrass(
  group: Group,
  time: { value: number },
  count: number,
  seed: number,
  wind: number,
  /** Gives a position and, as an option, a height factor. */
  place: (random: () => number) => [number, number, number, number?] | null,
): void {
  const random = seeded(seed);
  const tufts = new Batch();
  for (let i = 0; i < count; i += 1) {
    const spot = place(random);
    if (!spot) continue;
    const [x, y, z, tall = 1] = spot;
    const scale = 0.5 + random() * 0.6;
    tufts.add(x, y, z, scale, scale * (0.28 + random() * 0.26) * tall, scale, random() * Math.PI * 2);
  }
  const mesh = tufts.build(tuftGeometry(seed + 1), grassMaterial(time, wind), false);
  mesh.receiveShadow = true;
  group.add(mesh);
}

/* ---- set 5: threshold --------------------------------------------------- */

function buildThreshold(time: { value: number }): SetHandle {
  const group = new Group();
  // The room is almost black, so he reads as a shape against the mist.
  const innerStone: SurfaceOptions = {
    base: "#1d1c1a",
    dark: "#080807",
    tint: "#1c211a",
    scale: 1.5,
    roughness: 0.85,
    metalness: 0,
    bump: 0.03,
    wet: 0.2,
    space: "world",
  };
  const inner = surfaceMaterial(innerStone);
  // The mist stays out of the room, so the doorway is dark from the outside.
  const roomStone = surfaceMaterial(innerStone);
  roomStone.fog = false;
  const innerFloor = surfaceMaterial({
    base: "#2a2a27",
    dark: "#0c0c0b",
    tint: "#262b22",
    scale: 1.6,
    roughness: 0.7,
    metalness: 0,
    bump: 0.015,
    wet: 0.55,
    puddles: 0.55,
    space: "world",
  });
  const path = surfaceMaterial({
    base: "#3d3a32",
    dark: "#16150f",
    tint: "#2f3524",
    scale: 1.3,
    roughness: 0.8,
    metalness: 0,
    bump: 0.03,
    wet: 0.6,
    puddles: 0.8,
    space: "world",
  });
  const moss = surfaceMaterial({
    base: "#2f3a22",
    dark: "#11160c",
    tint: "#4a5530",
    scale: 0.9,
    roughness: 0.95,
    metalness: 0,
    bump: 0.05,
    wet: 0.25,
    space: "world",
  });

  // Door wall. The hole is 1.2 wide and 2.4 high.
  const wallZ = 0;
  const thickness = 1.1;
  // The door wall hides while the camera is in it. It shows from each side.
  const reach = thickness / 2 + 0.1 + CUT_GAP;
  const doorWall = (mesh: Mesh): Mesh => cut(mesh, "z", wallZ - reach, wallZ + reach);
  group.add(doorWall(box(inner, 8, 8, thickness, -4.6, 4, wallZ)));
  group.add(doorWall(box(inner, 8, 8, thickness, 4.6, 4, wallZ)));
  group.add(doorWall(box(inner, 1.6, 5.6, thickness, 0, 5.2, wallZ)));
  group.add(doorWall(box(inner, 2.1, 0.3, thickness + 0.2, 0, 2.55, wallZ)));
  // Jamb stones.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i += 1) {
      group.add(
        doorWall(
          box(inner, 0.26, 0.38, thickness + (i % 2 === 0 ? 0.16 : 0.04), side * 0.73, 0.2 + i * 0.4, wallZ),
        ),
      );
    }
  }
  // Room behind the camera. All of it is in the shadow box of the key light.
  group.add(roomSide(box(roomStone, 0.6, 8, 7, -3.4, 4, 3), 0.6, 8, 7));
  group.add(roomSide(box(roomStone, 0.6, 8, 7, 3.4, 4, 3), 0.6, 8, 7));
  group.add(roomSide(box(roomStone, 8, 0.6, 7, 0, 4.6, 3), 8, 0.6, 7));
  group.add(roomSide(box(roomStone, 8, 8, 0.6, 0, 4, 6.5), 8, 8, 0.6));
  const roomFloor = new Mesh(new PlaneGeometry(8, 7).rotateX(-Math.PI / 2), innerFloor);
  roomFloor.position.set(0, 0, 3);
  roomFloor.receiveShadow = true;
  group.add(roomFloor);
  group.add(box(innerFloor, 1.6, 0.06, thickness + 0.3, 0, 0.0, wallZ));

  // Outside: the wet path, the moss, the trees, the mist.
  const outside = groundSheet(
    160,
    80,
    (x, z) => {
      const verge = smooth(1.0, 3.2, Math.abs(x + Math.sin(z * 0.11) * 1.2));
      return -0.02 + verge * (0.12 + 0.5 * fbm2(x * 0.12 + 3, z * 0.12 + 7, 3));
    },
    moss,
  );
  outside.position.set(0, 0, -80.5);
  group.add(outside);
  const trackGeometry = new PlaneGeometry(2.4, 70, 6, 70).rotateX(-Math.PI / 2);
  const track = trackGeometry.getAttribute("position");
  for (let i = 0; i < track.count; i += 1) {
    const z = track.getZ(i) - 35.5;
    track.setX(i, track.getX(i) - Math.sin(z * 0.11) * 1.2 * smooth(-2, -12, z));
    track.setZ(i, z);
    track.setY(i, 0.012);
  }
  trackGeometry.computeVertexNormals();
  const trackMesh = new Mesh(trackGeometry, path);
  trackMesh.receiveShadow = true;
  group.add(trackMesh);

  addTrees(group, 110, 31, (random) => {
    const z = -8 - random() ** 1.3 * 62;
    const side = random() < 0.5 ? -1 : 1;
    const x = side * (2.4 + random() * 18) - Math.sin(z * 0.11) * 1.2;
    return [x, z];
  });

  addGrass(group, time, 2600, 41, 0.1, (random) => {
    const z = -0.9 - random() ** 1.6 * 22;
    const side = random() < 0.5 ? -1 : 1;
    const x = side * (1.25 + random() ** 1.5 * 6) - Math.sin(z * 0.11) * 1.2 * smooth(-2, -12, z);
    return [x, 0.02, z, 0.7];
  });

  const stones = new Batch();
  const random = seeded(53);
  for (let i = 0; i < 40; i += 1) {
    const z = -1.2 - random() * 26;
    const side = random() < 0.5 ? -1 : 1;
    const r = 0.12 + random() * 0.3;
    stones.add(
      side * (1.3 + random() * 3) - Math.sin(z * 0.11) * 1.2 * smooth(-2, -12, z),
      r * 0.2,
      z,
      r,
      r * 0.6,
      r,
      random() * 6,
    );
  }
  group.add(stones.build(rockGeometry(8, 1), moss));

  return { group };
}

/* ---- sets 6, 7, 8: the coast -------------------------------------------- */

function wetRock(puddles: number, wet: number): MeshStandardMaterial {
  return surfaceMaterial({
    base: "#3a3c3d",
    dark: "#101112",
    tint: "#2f3528",
    scale: 1.1,
    roughness: 0.75,
    metalness: 0,
    bump: 0.03,
    wet,
    puddles,
    space: "world",
  });
}

function buildRainCoast(time: { value: number }): SetHandle {
  const group = new Group();
  const soil = surfaceMaterial({
    base: "#3a3a2c",
    dark: "#1a1b13",
    tint: "#444b26",
    scale: 1.4,
    roughness: 0.9,
    metalness: 0,
    bump: 0.03,
    wet: 0.5,
    puddles: 0.35,
    space: "world",
  });
  const land = (x: number, z: number): number => {
    const radius = Math.hypot(x, z);
    const far = smooth(8, 60, radius);
    return far * (fbm2(x * 0.02 + 5, z * 0.02 + 9, 4) - 0.42) * 9 + smooth(60, 150, -z) * 2.5;
  };
  group.add(groundSheet(420, 140, land, soil));

  // Open grass. Many tufts are near him. Few tufts are far away.
  addGrass(group, time, 15000, 61, 0.2, (random) => {
    const angle = random() * Math.PI * 2;
    const radius = 0.25 + random() ** 1.9 * 34;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // The grass is low at his feet and in front of the lens, so his legs show.
    const lane = Math.abs(x) < 1.3 && z > -0.3 && z < 3.6;
    const lens = lane && Math.abs(x) < 0.45 && z > 1.8;
    const low = lens ? 0.14 : 0.32;
    const tall = lane || radius < 0.7 ? low : 0.55 + 0.75 * smooth(0.9, 3.5, Math.abs(x));
    return [x, land(x, z), z, tall];
  });

  // A dark line of trees, far away on the left.
  const trees = new Group();
  trees.position.y = 1.5;
  group.add(trees);
  addTrees(trees, 26, 67, (random) => {
    const x = -70 - random() * 60;
    const z = -110 - random() * 40;
    return [x, z];
  });

  return { group };
}

/** The two marks of the fox shot: Rustboy, then the fox. */
const FOX_MARKS: readonly (readonly [number, number])[] = [
  [-1.7, 2.2],
  [1.0, 10.5],
];

function buildFoxRocks(): SetHandle {
  const group = new Group();
  const shelf = wetRock(0.7, 0.55);
  const weed = surfaceMaterial({
    base: "#262a1d",
    dark: "#0b0d08",
    tint: "#3a3a20",
    scale: 4,
    roughness: 0.6,
    metalness: 0,
    bump: 0.02,
    wet: 0.7,
    space: "world",
  });
  const markDistance = (x: number, z: number): number =>
    Math.min(...FOX_MARKS.map(([mx, mz]) => Math.hypot(x - mx, z - mz)));
  const sheetZ = -40;
  // The ground is level at the two marks, so the feet touch it.
  const land = (x: number, z: number): number => {
    const edge = smooth(-125, -145, z);
    const calm = 0.1 + 0.9 * smooth(1.5, 7, markDistance(x, z));
    return (fbm2(x * 0.15 + 2, z * 0.15 + 6, 3) - 0.45) * 0.14 * calm - edge * 3;
  };
  const sheet = groundSheet(400, 160, (x, z) => land(x, z + sheetZ), shelf);
  sheet.position.z = sheetZ;
  group.add(sheet);

  // Low weed and stones on the shelf.
  const random = seeded(77);
  const mounds = new Batch();
  const stones = new Batch();
  for (let i = 0; i < 520; i += 1) {
    const x = (random() - 0.5) * 70;
    const z = 26 - random() ** 1.3 * 130;
    if (markDistance(x, z) < 1.1) continue;
    const r = 0.25 + random() * 0.8;
    const y = land(x, z);
    if (random() < 0.7) {
      mounds.add(x, y + 0.01, z, r, 0.05 + random() * 0.09, r * (0.6 + random() * 0.6), random() * 6);
    } else {
      stones.add(x, y + r * 0.1, z, r * 0.6, r * 0.35, r * 0.6, random() * 6);
    }
  }
  group.add(mounds.build(rockGeometry(5, 2), weed));
  group.add(stones.build(rockGeometry(9, 2), shelf));

  return { group };
}

/** The fox mark of the horizon shot. shots.ts has the same point. */
const MORNING_FOX = [2.0, -8.5] as const;

/** Distance from the shore line of the morning coast. The sea is positive. */
function morningShore(x: number, z: number): number {
  return (x - 14) * 0.707 - (z + 6) * 0.707;
}

function buildMorningCoast(time: { value: number }): SetHandle {
  const group = new Group();
  const stone = wetRock(0.85, 0.6);
  const land = (x: number, z: number): number => {
    const shore = morningShore(x, z);
    // The ground is level on his line and at the fox mark.
    const toLine = Math.hypot(Math.max(0, Math.abs(x - 0.2) - 2.6), z);
    const toFox = Math.hypot(x - MORNING_FOX[0], z - MORNING_FOX[1]);
    const calm = 0.1 + 0.9 * smooth(0.8, 4, Math.min(toLine, toFox));
    const bumps = (fbm2(x * 0.18 + 4, z * 0.18 + 1, 3) - 0.45) * 0.1 * calm;
    const headland = smooth(-30, -120, shore) * (4 + 14 * fbm2(x * 0.01, z * 0.01, 3));
    return bumps * (1 - smooth(-2, 3, shore)) - smooth(-2, 7, shore) * 1.8 + headland;
  };
  group.add(groundSheet(520, 200, land, stone));

  const random = seeded(91);
  const stones = new Batch();
  for (let i = 0; i < 260; i += 1) {
    const x = -30 + random() * 70;
    const z = 6 - random() ** 1.2 * 80;
    if (morningShore(x, z) > 0.5) continue;
    // His walk line and the fox mark stay clear.
    if (Math.abs(z) < 0.7 && x > -3 && x < 4) continue;
    if (Math.hypot(x - MORNING_FOX[0], z - MORNING_FOX[1]) < 1.2) continue;
    const r = 0.1 + random() * 0.5;
    stones.add(x, land(x, z) + r * 0.08, z, r, r * 0.4, r, random() * 6);
  }
  group.add(stones.build(rockGeometry(4, 2), wetRock(0, 0.3)));

  // Thin grass on the land side.
  addGrass(group, time, 1400, 97, 0.16, (random2) => {
    const x = -34 + random2() * 44;
    const z = -6 - random2() * 60;
    if (morningShore(x, z) > -9) return null;
    return [x, land(x, z), z];
  });

  return { group };
}

/* ---- world -------------------------------------------------------------- */

export interface World {
  readonly scene: Scene;
  /** Shows one set and hides the others. Returns the look of that set. */
  show(id: SetId): Look;
  /** Moves the rain, the sea, the sky, the grass and the lightning. */
  update(
    time: number,
    camera: PerspectiveCamera,
    rain: number,
    strikes: readonly number[],
  ): void;
  dispose(): void;
}

export function createWorld(renderer: WebGLRenderer): World {
  const scene = new Scene();
  scene.fog = new FogExp2(0x000000, 0.01);
  scene.background = new Color(0x000000);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const time = { value: 0 };
  const sky = createSky();
  const sea = createSea();
  const rain = createRain(5200);
  scene.add(sky.mesh, sea.mesh, rain.mesh);

  const hemi = new HemisphereLight();
  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  const flashLight = new DirectionalLight("#bcd0ff", 0);
  flashLight.position.set(-0.3, 1, 0.6);
  scene.add(hemi, key, key.target, flashLight, flashLight.target);

  // The sky lights the wet ground. One small map for each look.
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new Scene();
  const envSky = new Mesh(sky.mesh.geometry, sky.material);
  envSky.frustumCulled = false;
  envScene.add(envSky);
  const envMaps = new Map<SetId, Texture>();

  const builders: Record<SetId, () => SetHandle> = {
    "keep-exterior": buildKeepExterior,
    hall: buildHall,
    "lever-room": buildLeverRoom,
    "stair-well": buildStairWell,
    threshold: () => buildThreshold(time),
    "rain-coast": () => buildRainCoast(time),
    "fox-rocks": buildFoxRocks,
    "morning-coast": () => buildMorningCoast(time),
  };
  const sets = new Map<SetId, SetHandle>();
  const walls = new Map<SetId, { mesh: Mesh; range: Cut; material: Material | Material[] }[]>();
  // A wall that hides keeps its shadow, so the light of the set does not change.
  const ghost = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  let current: SetId | null = null;
  let look: Look = LOOKS["keep-exterior"];
  const fogBase = new Color();
  const fogFlash = new Color(0.32, 0.4, 0.6);
  const rainBase = new Color();
  const bufferSize = new Vector2();

  const show = (id: SetId): Look => {
    let handle = sets.get(id);
    if (!handle) {
      handle = builders[id]();
      handle.group.name = id;
      sets.set(id, handle);
      scene.add(handle.group);

      const list: { mesh: Mesh; range: Cut; material: Material | Material[] }[] = [];
      handle.group.traverse((object) => {
        if (object instanceof Mesh && object.userData.cut) {
          list.push({ mesh: object, range: object.userData.cut as Cut, material: object.material });
        }
      });
      walls.set(id, list);
    }
    for (const [name, other] of sets) {
      other.group.visible = name === id;
    }
    current = id;
    look = LOOKS[id];

    sky.apply(look.sky);
    sky.mesh.visible = look.skyVisible;
    sea.apply(look);

    fogBase.set(look.fog.color);
    const fog = scene.fog as FogExp2;
    fog.color.copy(fogBase);
    fog.density = look.fog.density;
    (scene.background as Color).copy(fogBase);

    hemi.color.set(look.hemi.sky);
    hemi.groundColor.set(look.hemi.ground);
    hemi.intensity = look.hemi.intensity;

    key.color.set(look.key.color);
    key.intensity = look.key.intensity;
    const [tx, ty, tz] = look.key.target;
    const reach = look.key.extent * 3;
    key.target.position.set(tx, ty, tz);
    key.position
      .set(...look.key.from)
      .normalize()
      .multiplyScalar(reach)
      .add(key.target.position);
    const shadow = key.shadow.camera;
    shadow.left = -look.key.extent;
    shadow.right = look.key.extent;
    shadow.top = look.key.extent;
    shadow.bottom = -look.key.extent;
    shadow.near = 0.1;
    shadow.far = reach * 2;
    shadow.updateProjectionMatrix();
    key.shadow.normalBias = look.key.extent * 0.004;
    flashLight.target.position.copy(key.target.position);
    flashLight.position.set(-0.25, 1, 0.55).multiplyScalar(reach).add(key.target.position);

    let env = envMaps.get(id);
    if (!env) {
      sky.uniforms.uFlash.value = 0;
      env = pmrem.fromScene(envScene, 0, 0.1, 2000).texture;
      envMaps.set(id, env);
    }
    scene.environment = env;
    scene.environmentIntensity = look.env;

    // Night rain is dim. Day rain is pale.
    const night = id === "keep-exterior";
    rainBase.setRGB(night ? 0.34 : 0.62, night ? 0.42 : 0.68, night ? 0.56 : 0.74);
    rain.uniforms.uBox.value.set(night ? 40 : 14, night ? 26 : 10, night ? 40 : 14);
    rain.uniforms.uLength.value = night ? 0.9 : 0.3;
    rain.uniforms.uFall.value.set(night ? -7 : -2.2, night ? -26 : -11, night ? 2 : 0.8);

    return look;
  };

  const update = (
    now: number,
    camera: PerspectiveCamera,
    rainAmount: number,
    strikes: readonly number[],
  ): void => {
    time.value = now;
    let flash = 0;
    strikes.forEach((strike) => {
      flash = Math.max(flash, flashPower(now - strike));
    });

    sky.mesh.position.copy(camera.position);
    sky.uniforms.uTime.value = now;
    sky.uniforms.uFlash.value = flash;
    sea.uniforms.uTime.value = now;
    sea.uniforms.uFlash.value = flash;

    rain.mesh.visible = rainAmount > 0;
    rain.uniforms.uTime.value = now;
    rain.uniforms.uViewport.value = renderer.getDrawingBufferSize(bufferSize).y;
    rain.uniforms.uOpacity.value = 0.22 * rainAmount * (1 + flash);
    rain.uniforms.uColor.value.copy(rainBase).multiplyScalar(1 + flash * 1.4);

    const fog = scene.fog as FogExp2;
    fog.color.copy(fogBase).lerp(fogFlash, flash * 0.12);
    (scene.background as Color).copy(fog.color);
    flashLight.intensity = flash * (current === "keep-exterior" ? 2 : 0);
    hemi.intensity = look.hemi.intensity * (1 + flash * 0.7);

    if (current) {
      for (const wall of walls.get(current) ?? []) {
        const at = camera.position[wall.range.axis];
        wall.mesh.material = at >= wall.range.from && at <= wall.range.to ? ghost : wall.material;
      }

      const handle = sets.get(current);
      handle?.update?.(now, flash);
      if (current === "keep-exterior" && handle) {
        const bolts = handle.group.userData.bolts as Mesh[];
        const strikeLight = handle.group.userData.strikeLight as PointLight;
        let nearest = 0;
        bolts.forEach((bolt, index) => {
          const power = index < strikes.length ? flashPower(now - strikes[index]) : 0;
          bolt.visible = power > 0.1;
          (bolt.material as MeshBasicMaterial).opacity = Math.min(1, power * 1.6);
          if (index === 0) nearest = power;
        });
        strikeLight.intensity = nearest * 900;
        sky.uniforms.uFlashDir.value
          .copy(STRIKE)
          .setY(STRIKE.y + 70)
          .sub(camera.position)
          .normalize();
      }
    }
  };

  const dispose = (): void => {
    for (const list of walls.values()) {
      for (const wall of list) wall.mesh.material = wall.material;
    }
    ghost.dispose();
    scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry.dispose();
        const materials: Material[] = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of materials) {
          for (const value of Object.values(material)) {
            if (value && typeof value === "object" && "isTexture" in value) {
              (value as Texture).dispose();
            }
          }
          material.dispose();
        }
      }
      if (object instanceof InstancedMesh) object.dispose();
    });
    key.shadow.map?.dispose();
    for (const map of envMaps.values()) map.dispose();
    pmrem.dispose();
  };

  return { scene, show, update, dispose };
}

