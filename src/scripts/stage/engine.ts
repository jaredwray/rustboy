/*
 * The stage engine: the renderer, the camera gate, the playback and the
 * capture.
 *
 * The engine measures the rig against the body lock before it makes the
 * renderer. A rig that fails the lock does not go on the stage.
 *
 * The frame is 16:9. The world time is the shot time, so one time gives one
 * frame.
 */

import {
  ACESFilmicToneMapping,
  HalfFloatType,
  PerspectiveCamera,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

import { assertLock, lockSummary } from "./lock";
import {
  CLIMB_STYLE,
  GAIT_LAG,
  RUSTBOY,
  WALK_STYLE,
  aimHead,
  buildFox,
  buildPetrel,
  buildRustboy,
  countFoxParts,
  countLockParts,
  poseFox,
  poseGait,
  poseLie,
  posePetrel,
  poseStand,
  type GaitPath,
} from "./rig";
import { SHOTS, fovOfLens, stairPoint, type Shot, type Vec3 } from "./shots";
import { createWorld } from "./world";

const ASPECT = 16 / 9;
const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);

/** The render is not wider than this value, in pixels. */
const MAX_RENDER_WIDTH = 1920;
/** The bloom starts above this brightness, so only light sources glow. */
const BLOOM_THRESHOLD = 1;
const BLOOM_RADIUS = 0.55;
/** The petrel is far away. This scale keeps it a short hyphen. */
const PETREL_SCALE = 2.4;
const TAKE_FRAME_RATE = 30;
/**
 * The longest step of the shot time for one frame, in seconds. A slow frame
 * keeps the shot at its true speed. A hidden tab does not make the shot jump.
 */
const MAX_STEP = 0.25;
/** The free camera stays above this height. */
const CAMERA_FLOOR = 0.08;

export interface StageState {
  n: string;
  plate: string;
  /** Seconds from the start of the shot. */
  time: number;
  duration: number;
  playing: boolean;
  /** True when the camera is off the gate. */
  free: boolean;
  recording: boolean;
}

export interface StageOptions {
  canvas: HTMLCanvasElement;
  /** The engine calls this function after each frame. */
  onState(state: StageState): void;
}

export interface Stage {
  /** The counts that the lock check found on the rig. */
  readonly lock: string;
  readonly canRecord: boolean;
  /** Puts one shot on the stage at its first frame. */
  select(n: string, play: boolean): void;
  play(): void;
  pause(): void;
  backToGate(): void;
  saveStill(): void;
  /** Starts a take, or stops the take that runs. */
  toggleTake(): void;
  dispose(): void;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smooth01(value: number): number {
  const k = clamp01(value);
  return k * k * (3 - 2 * k);
}

/**
 * Reads a point from a list of keys. `ease` is 0 for a constant speed and 1
 * for a soft start and a soft stop.
 */
function sampleKeys<Key extends { t: number }>(
  keys: readonly Key[],
  u: number,
  ease: number,
  read: (key: Key) => Vec3,
  out: Vector3,
): Vector3 {
  let index = 0;
  while (index < keys.length - 2 && u > keys[index + 1].t) index += 1;
  const from = keys[index];
  const to = keys[Math.min(index + 1, keys.length - 1)];
  const span = to.t - from.t;
  const linear = span > 0 ? clamp01((u - from.t) / span) : 0;
  const k = linear + (smooth01(linear) - linear) * ease;
  const [ax, ay, az] = read(from);
  const [bx, by, bz] = read(to);
  return out.set(ax + (bx - ax) * k, ay + (by - ay) * k, az + (bz - az) * k);
}

/** The optic comes on with two weak pulses, then it holds. */
function opticWake(u: number, from: number, to: number): number {
  const k = clamp01((u - from) / (to - from));
  if (k <= 0) return 0;
  const hold = smooth01((k - 0.45) / 0.55);
  const pulse = Math.max(0, Math.sin(k * Math.PI * 7)) ** 3 * 0.55 * (1 - hold);
  return clamp01(hold + pulse);
}

/**
 * Picks a color target the context can draw.
 * Half float keeps the optic bright for the bloom.
 * A byte target is the fallback, and that path has no bloom.
 * The function throws when no target is complete.
 */
function colorTarget(renderer: WebGLRenderer): WebGLRenderTarget {
  const gl = renderer.getContext();
  const options = [
    { type: HalfFloatType, samples: 4 },
    { type: HalfFloatType, samples: 0 },
    { type: UnsignedByteType, samples: 0 },
  ];

  for (const option of options) {
    const target = new WebGLRenderTarget(4, 4, option);
    renderer.setRenderTarget(target);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    renderer.setRenderTarget(null);
    if (complete) return target;
    target.dispose();
  }

  throw new Error("This browser cannot draw the stage.");
}

function takeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function createStage(options: StageOptions): Stage {
  const { canvas } = options;

  // The lock check comes first. It throws if the rig is wrong.
  const rustboy = buildRustboy();
  const fox = buildFox();
  const petrel = buildPetrel();
  const bodyReading = countLockParts(rustboy.root);
  const foxReading = countFoxParts(fox.root);
  assertLock(bodyReading, foxReading);
  const lock = lockSummary(bodyReading, foxReading);

  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = ACESFilmicToneMapping;

  let target: WebGLRenderTarget;
  try {
    target = colorTarget(renderer);
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }

  const world = createWorld(renderer);
  petrel.root.scale.setScalar(PETREL_SCALE);
  world.scene.add(rustboy.root, fox.root, petrel.root);

  const camera = new PerspectiveCamera(40, ASPECT, 0.1, 1000);

  const composer = new EffectComposer(renderer, target);
  // UnrealBloomPass builds half-float targets. Skip it on a byte target.
  const bloom =
    target.texture.type === HalfFloatType
      ? new UnrealBloomPass(new Vector2(1, 1), 0.4, BLOOM_RADIUS, BLOOM_THRESHOLD)
      : null;
  composer.addPass(new RenderPass(world.scene, camera));
  if (bloom) composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let shot: Shot = SHOTS[0];
  let time = 0;
  let playing = false;
  let free = false;
  let disposed = false;
  let frame = 0;
  let lastTick = 0;
  let recorder: MediaRecorder | null = null;

  /* ---- actors ---------------------------------------------------------- */

  const lineFrom = new Vector3();
  const lineStep = new Vector3();
  let lineYaw = 0;
  const linePath: GaitPath = {
    point(u, out) {
      out.copy(lineFrom).addScaledVector(lineStep, u);
      return lineYaw;
    },
  };
  const stairPath: GaitPath = {
    point(u, out) {
      const tread = stairPoint(u);
      out.set(tread.pos[0], tread.pos[1], tread.pos[2]);
      return tread.yaw * DEG;
    },
  };

  const gaze = new Vector3();
  const headPoint = new Vector3();
  const foxAhead = new Vector3();
  const petrelFrom = new Vector3();
  const petrelTo = new Vector3();

  const poseActors = (): void => {
    const u = shot.duration > 0 ? time / shot.duration : 0;
    const block = shot.rustboy;

    rustboy.root.visible = block !== null;
    if (block) {
      rustboy.setOptic(1);
      if (block.action === "lie") {
        const power = opticWake(u, block.wake[0], block.wake[1]);
        poseLie(rustboy, time, block.feet[0], block.feet[1], block.feet[2], power);
        rustboy.setOptic(power);
      } else if (block.action === "stand") {
        poseStand(rustboy, time, block.at[0], block.at[1], block.at[2], block.yaw * DEG);
        if (block.gaze) {
          aimHead(rustboy, sampleKeys(block.gaze, u, 1, (key) => key.at, gaze));
        }
      } else if (block.action === "walk") {
        lineFrom.set(block.from[0], block.from[1], block.from[2]);
        lineStep.set(block.to[0], block.to[1], block.to[2]).sub(lineFrom);
        const steps = lineStep.length() / RUSTBOY.step;
        lineYaw = Math.atan2(lineStep.x, lineStep.z);
        lineStep.setLength(RUSTBOY.step);
        poseGait(rustboy, linePath, GAIT_LAG + steps * u, WALK_STYLE);
      } else {
        const step = block.fromStep + (block.toStep - block.fromStep) * u;
        poseGait(rustboy, stairPath, GAIT_LAG + step, CLIMB_STYLE);
      }
      rustboy.root.updateMatrixWorld(true);
    }

    fox.root.visible = shot.fox !== null;
    if (shot.fox) {
      const yaw = shot.fox.yaw * DEG;
      fox.root.position.set(shot.fox.at[0], shot.fox.at[1], shot.fox.at[2]);
      fox.root.rotation.y = yaw;
      if (block) {
        // The fox looks along its body first. Then it sees him.
        rustboy.head.getWorldPosition(headPoint);
        foxAhead
          .set(Math.sin(yaw), 0, Math.cos(yaw))
          .multiplyScalar(4)
          .add(fox.root.position);
        foxAhead.y += 0.4;
        poseFox(fox, time, foxAhead.lerp(headPoint, smooth01((u - 0.12) / 0.3)));
      } else {
        poseFox(fox, time, null);
      }
    }

    petrel.root.visible = shot.petrel !== null;
    if (shot.petrel) {
      petrelFrom.set(shot.petrel.from[0], shot.petrel.from[1], shot.petrel.from[2]);
      petrelTo.set(shot.petrel.to[0], shot.petrel.to[1], shot.petrel.to[2]);
      petrel.root.rotation.y = Math.atan2(petrelTo.x - petrelFrom.x, petrelTo.z - petrelFrom.z);
      petrel.root.position.copy(petrelFrom).lerp(petrelTo, u);
      petrel.root.position.y += 0.25 * Math.sin(time * 0.9);
      posePetrel(petrel, time);
    }
  };

  /* ---- camera ---------------------------------------------------------- */

  const gatePosition = new Vector3();
  const gateLook = new Vector3();
  const freePosition = new Vector3();
  const freeLook = new Vector3();
  const pivot = new Vector3();
  let pivotStart = 1;

  const readGate = (): void => {
    const u = shot.duration > 0 ? time / shot.duration : 0;
    sampleKeys(shot.camera.keys, u, 0.5, (key) => key.pos, gatePosition);
    sampleKeys(shot.camera.keys, u, 0.5, (key) => key.look, gateLook);
  };

  const placeCamera = (): void => {
    if (free) {
      camera.position.copy(freePosition);
      camera.lookAt(freeLook);
    } else {
      readGate();
      camera.position.copy(gatePosition);
      camera.lookAt(gateLook);
    }
    camera.updateMatrixWorld();
  };

  /** The free camera turns around his chest. With no actor it uses the look point. */
  const leaveGate = (): void => {
    readGate();
    freePosition.copy(gatePosition);
    freeLook.copy(gateLook);
    if (shot.rustboy) {
      rustboy.spine.getWorldPosition(pivot);
      pivot.y += shot.rustboy.action === "lie" ? 0 : 0.14;
    } else {
      pivot.copy(gateLook);
    }
    pivotStart = Math.max(0.01, freePosition.distanceTo(pivot));
    free = true;
  };

  const turnPosition = new Vector3();
  const turnLook = new Vector3();
  const turnAxis = new Vector3();

  const orbit = (yaw: number, pitch: number): void => {
    turnPosition.copy(freePosition).sub(pivot).applyAxisAngle(UP, yaw);
    turnLook.copy(freeLook).sub(pivot).applyAxisAngle(UP, yaw);

    turnAxis.copy(turnLook).sub(turnPosition).cross(UP);
    if (turnAxis.lengthSq() > 1e-8) {
      turnAxis.normalize();
      const reach = Math.max(1e-6, turnPosition.length());
      const height = Math.asin(Math.min(1, Math.max(-1, turnPosition.y / reach)));
      // The camera does not go under the ground or over the top. A gate that
      // is below the low limit keeps its height, so the first drag has no jump.
      const floor = Math.asin(Math.min(1, Math.max(-1, (CAMERA_FLOOR - pivot.y) / reach)));
      const low = Math.max(floor, Math.min(height, -0.12));
      const next = Math.min(1.35, Math.max(low, height - pitch));
      turnPosition.applyAxisAngle(turnAxis, height - next);
      turnLook.applyAxisAngle(turnAxis, height - next);
    }

    freePosition.copy(turnPosition).add(pivot);
    freeLook.copy(turnLook).add(pivot);
  };

  const dolly = (factor: number): void => {
    const distance = Math.max(1e-6, freePosition.distanceTo(pivot));
    let far = pivotStart * 3;
    const drop = (pivot.y - freePosition.y) / distance;
    if (drop > 1e-4) far = Math.min(far, Math.max(distance, (pivot.y - CAMERA_FLOOR) / drop));
    const next = Math.min(far, Math.max(pivotStart * 0.3, distance * factor));
    const scale = next / distance;
    freePosition.sub(pivot).multiplyScalar(scale).add(pivot);
    freeLook.sub(pivot).multiplyScalar(scale).add(pivot);
  };

  /* ---- frame ----------------------------------------------------------- */

  const emit = (): void => {
    options.onState({
      n: shot.n,
      plate: shot.plate,
      time,
      duration: shot.duration,
      playing,
      free,
      recording: recorder !== null,
    });
  };

  const draw = (): void => {
    poseActors();
    placeCamera();
    world.update(time, camera, shot.rain, shot.lightning);
    composer.render();
  };

  const stopTake = (): void => {
    const active = recorder;
    recorder = null;
    if (active && active.state !== "inactive") active.stop();
  };

  const tick = (now: number): void => {
    frame = 0;
    if (disposed) return;
    if (playing) {
      time += Math.min(MAX_STEP, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;
      if (time >= shot.duration) {
        time = shot.duration;
        playing = false;
      }
    }
    draw();
    if (!playing) stopTake();
    emit();
    if (playing) frame = requestAnimationFrame(tick);
  };

  const requestFrame = (): void => {
    if (!disposed && frame === 0) frame = requestAnimationFrame(tick);
  };

  const resize = (): void => {
    const width = canvas.clientWidth;
    if (width < 2) return;
    const height = Math.round(width / ASPECT);
    const ratio = Math.min(window.devicePixelRatio || 1, 2, MAX_RENDER_WIDTH / width);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    requestFrame();
  };

  /* ---- input ----------------------------------------------------------- */

  let drag: { id: number; x: number; y: number } | null = null;

  const onPointerDown = (event: PointerEvent): void => {
    if (playing || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!drag || drag.id !== event.pointerId || playing) return;
    const scale = Math.PI / Math.max(1, canvas.clientWidth);
    const yaw = -(event.clientX - drag.x) * scale;
    const pitch = -(event.clientY - drag.y) * scale;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!free) leaveGate();
    orbit(yaw, pitch);
    requestFrame();
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (drag?.id === event.pointerId) drag = null;
  };

  const onWheel = (event: WheelEvent): void => {
    if (playing) return;
    event.preventDefault();
    if (!free) leaveGate();
    dolly(Math.exp(Math.min(120, Math.max(-120, event.deltaY)) * 0.0015));
    requestFrame();
  };

  const onContextLost = (event: Event): void => {
    event.preventDefault();
    playing = false;
    stopTake();
    emit();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", requestFrame);

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  /* ---- controls -------------------------------------------------------- */

  const play = (): void => {
    if (disposed) return;
    if (time >= shot.duration) time = 0;
    free = false;
    drag = null;
    playing = true;
    lastTick = performance.now();
    requestFrame();
  };

  const pause = (): void => {
    playing = false;
    requestFrame();
  };

  const select = (n: string, start: boolean): void => {
    const next = SHOTS.find((candidate) => candidate.n === n);
    if (!next || disposed) return;
    stopTake();
    shot = next;
    time = 0;
    free = false;
    playing = false;

    const look = world.show(shot.set);
    camera.fov = fovOfLens(shot.camera.lens);
    camera.near = look.near;
    camera.far = look.far;
    camera.updateProjectionMatrix();
    renderer.toneMappingExposure = look.exposure;
    if (bloom) bloom.strength = look.bloom;

    if (start) play();
    else requestFrame();
  };

  const backToGate = (): void => {
    free = false;
    requestFrame();
  };

  const saveStill = (): void => {
    if (disposed) return;
    // The draw and the read are in one task, so the canvas holds the frame.
    draw();
    const stamp = String(Math.round(time * 100)).padStart(4, "0");
    const name = `rustboy-stage-${shot.plate}-${stamp}.png`;
    canvas.toBlob((blob) => {
      if (blob) download(blob, name);
    }, "image/png");
  };

  const mimeType = typeof canvas.captureStream === "function" ? takeType() : null;

  const toggleTake = (): void => {
    if (disposed || !mimeType) return;
    if (recorder) {
      pause();
      return;
    }
    const stream = canvas.captureStream(TAKE_FRAME_RATE);
    const chunks: Blob[] = [];
    const name = `rustboy-stage-${shot.plate}.webm`;
    const take = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
    take.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    take.addEventListener("stop", () => {
      for (const track of stream.getTracks()) track.stop();
      if (!disposed && chunks.length > 0) {
        download(new Blob(chunks, { type: "video/webm" }), name);
      }
    });
    recorder = take;
    // A take starts at the first frame, on the gate.
    time = 0;
    take.start();
    play();
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    playing = false;
    if (frame !== 0) cancelAnimationFrame(frame);
    frame = 0;
    stopTake();
    observer.disconnect();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerEnd);
    canvas.removeEventListener("pointercancel", onPointerEnd);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", requestFrame);
    world.dispose();
    bloom?.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };

  resize();
  select(SHOTS[0].n, false);

  return {
    lock,
    canRecord: mimeType !== null,
    select,
    play,
    pause,
    backToGate,
    saveStill,
    toggleTake,
    dispose,
  };
}
