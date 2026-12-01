/*
 * The eight engine shots.
 *
 * Each shot joins one row of the public board by `n`. The page reads the board
 * sentence and the still link from that row. This file holds only the engine
 * data: the set, the camera gate, and the marks for each actor.
 *
 * Units are metres. Rustboy is 1.2 units tall. Angles are degrees. A yaw of 0
 * faces +Z. A yaw of 90 faces +X.
 */

import type { BoardRow } from "../../pages/_storyboard-board";

export type SetId =
  | "keep-exterior"
  | "hall"
  | "lever-room"
  | "stair-well"
  | "threshold"
  | "rain-coast"
  | "fox-rocks"
  | "morning-coast";

export type Vec3 = readonly [number, number, number];

/** One camera key. `t` is a fraction of the shot, from 0 to 1. */
export interface CameraKey {
  t: number;
  pos: Vec3;
  look: Vec3;
}

export interface ShotCamera {
  /** Focal length in millimetres, for a 36 mm gate cropped to 16:9. */
  lens: number;
  keys: readonly CameraKey[];
}

/** One gaze key. He turns his head to `at`. */
export interface GazeKey {
  t: number;
  at: Vec3;
}

export type RustboyBlock =
  | {
      action: "lie";
      /** Position of his feet on the slab top. */
      feet: Vec3;
      /** Fractions of the shot. The optic is dark before the first value. */
      wake: readonly [number, number];
    }
  | {
      action: "stand";
      at: Vec3;
      yaw: number;
      gaze?: readonly GazeKey[];
    }
  | {
      action: "walk";
      from: Vec3;
      to: Vec3;
    }
  | {
      action: "climb";
      /** Stair steps, counted from the floor of the well. */
      fromStep: number;
      toStep: number;
    };

export interface FoxBlock {
  at: Vec3;
  yaw: number;
}

export interface PetrelBlock {
  from: Vec3;
  to: Vec3;
}

export interface Shot {
  n: string;
  plate: string;
  set: SetId;
  /** Seconds. */
  duration: number;
  camera: ShotCamera;
  rustboy: RustboyBlock | null;
  fox: FoxBlock | null;
  petrel: PetrelBlock | null;
  /** 0 is dry. 1 is heavy rain. */
  rain: number;
  /** Seconds from the start of the shot. */
  lightning: readonly number[];
}

/** Spiral stair of the well. The world and the climb use the same numbers. */
export const STAIR = {
  /** Radius of the line that he walks. */
  walkRadius: 1.95,
  innerRadius: 1.3,
  outerRadius: 2.75,
  rise: 0.15,
  stepAngle: 8,
  steps: 96,
  startAngle: 150,
} as const;

/** Tread centre of one step. A fraction gives a point between two steps. */
export function stairPoint(step: number): { pos: Vec3; yaw: number } {
  const angle = ((STAIR.startAngle + step * STAIR.stepAngle) * Math.PI) / 180;
  return {
    pos: [
      Math.cos(angle) * STAIR.walkRadius,
      (step + 1) * STAIR.rise,
      Math.sin(angle) * STAIR.walkRadius,
    ],
    yaw: (Math.atan2(-Math.sin(angle), Math.cos(angle)) * 180) / Math.PI,
  };
}

export const SHOTS: readonly Shot[] = [
  {
    n: "01",
    plate: "kf01-storm-c",
    set: "keep-exterior",
    duration: 8,
    camera: {
      lens: 28,
      keys: [
        { t: 0, pos: [81.5, 6, 120], look: [37.7, 32.8, 30.1] },
        { t: 1, pos: [69, 6.5, 101.8], look: [24.4, 34.2, 12.3] },
      ],
    },
    rustboy: null,
    fox: null,
    petrel: null,
    rain: 1,
    lightning: [1.5, 5.6],
  },
  {
    n: "02",
    plate: "kf02-awaken-j",
    set: "hall",
    duration: 7,
    camera: {
      lens: 40,
      keys: [
        { t: 0, pos: [-1.58, 1.2, 1.95], look: [-0.1, 1.09, 0] },
        { t: 1, pos: [-1.4, 1.18, 1.72], look: [-0.12, 1.09, 0] },
      ],
    },
    rustboy: { action: "lie", feet: [0.58, 0.92, 0], wake: [0.22, 0.72] },
    fox: null,
    petrel: null,
    rain: 0,
    lightning: [0.5],
  },
  {
    n: "06",
    plate: "kf07e-lever",
    set: "lever-room",
    duration: 6,
    camera: {
      lens: 40,
      keys: [
        { t: 0, pos: [-0.3, 0.9, 3.6], look: [0.28, 0.74, 0] },
        { t: 1, pos: [-0.08, 0.9, 3.25], look: [0.32, 0.75, 0] },
      ],
    },
    rustboy: {
      action: "stand",
      at: [-0.42, 0, 0],
      yaw: 78,
      gaze: [
        { t: 0, at: [1.05, 0.95, 0.05] },
        { t: 0.55, at: [1.05, 1.02, 0.05] },
        { t: 1, at: [1.05, 0.9, 0.05] },
      ],
    },
    fox: null,
    petrel: null,
    rain: 0,
    lightning: [],
  },
  {
    n: "08",
    plate: "kf09f-well",
    set: "stair-well",
    duration: 8,
    camera: {
      lens: 24,
      keys: [
        { t: 0, pos: [-0.53, 0.9, 1.98], look: [-1.6, 1.5, -0.6] },
        { t: 1, pos: [-0.6, 0.98, 1.9], look: [-1.5, 2.0, -0.8] },
      ],
    },
    rustboy: { action: "climb", fromStep: 3, toStep: 8 },
    fox: null,
    petrel: null,
    rain: 0,
    lightning: [3.4],
  },
  {
    n: "10",
    plate: "kf11l-threshold",
    set: "threshold",
    duration: 7,
    camera: {
      lens: 40,
      keys: [
        { t: 0, pos: [0, 0.78, 3.5], look: [0, 0.7, -4] },
        { t: 1, pos: [0, 0.78, 2.9], look: [0, 0.7, -4] },
      ],
    },
    rustboy: { action: "walk", from: [0, 0, 0.2], to: [0, 0, -2.1] },
    fox: null,
    petrel: null,
    rain: 0,
    lightning: [],
  },
  {
    n: "12",
    plate: "kf15g-rain",
    set: "rain-coast",
    duration: 6,
    camera: {
      lens: 35,
      keys: [
        { t: 0, pos: [0.06, 0.44, 2.9], look: [0, 0.65, 0] },
        { t: 1, pos: [0, 0.44, 2.62], look: [0, 0.645, 0] },
      ],
    },
    rustboy: {
      action: "stand",
      at: [0, 0, 0],
      yaw: 0,
      gaze: [
        { t: 0, at: [0.1, 1.0, 4] },
        { t: 0.5, at: [0.3, 2.3, 4] },
        { t: 1, at: [0.1, 1.15, 4] },
      ],
    },
    fox: null,
    petrel: null,
    rain: 1,
    lightning: [],
  },
  {
    n: "18",
    plate: "kf21q2b-fox",
    set: "fox-rocks",
    duration: 6,
    camera: {
      lens: 170,
      keys: [
        { t: 0, pos: [-0.3, 1.05, 30], look: [-0.2, 0.62, 2] },
        { t: 1, pos: [0.2, 1.05, 30], look: [-0.12, 0.62, 2] },
      ],
    },
    // The fox is 8.7 units from him. That is about ten yards.
    rustboy: {
      action: "stand",
      at: [-1.7, 0, 2.2],
      yaw: 12,
      gaze: [
        { t: 0, at: [-1.3, 1.0, 9] },
        { t: 0.3, at: [1.0, 0.45, 10.5] },
        { t: 1, at: [1.0, 0.45, 10.5] },
      ],
    },
    fox: { at: [1.0, 0, 10.5], yaw: -112 },
    petrel: null,
    rain: 0,
    lightning: [],
  },
  {
    n: "29",
    plate: "kf25j-horizon",
    set: "morning-coast",
    duration: 8,
    camera: {
      lens: 35,
      keys: [
        { t: 0, pos: [-0.5, 0.8, 3.35], look: [-0.3, 0.62, 0] },
        { t: 1, pos: [1.7, 0.8, 3.35], look: [2.0, 0.62, 0] },
      ],
    },
    rustboy: { action: "walk", from: [-1.25, 0, 0], to: [1.35, 0, 0] },
    fox: { at: [2.0, 0, -8.5], yaw: -70 },
    petrel: { from: [26, 3.6, -58], to: [12, 3.2, -62] },
    rain: 0,
    lightning: [],
  },
];

/** Vertical field of view, in degrees, for a 36 mm gate cropped to 16:9. */
export function fovOfLens(lens: number): number {
  const gateHeight = 36 / (16 / 9);
  return (2 * Math.atan(gateHeight / 2 / lens) * 180) / Math.PI;
}

/**
 * The build calls this function. It throws if a shot is not on the board, or
 * if the plate id of a shot does not agree with the board.
 */
export function assertShotsOnBoard(
  rows: readonly Pick<BoardRow, "n" | "plate">[],
): void {
  const byNumber = new Map(rows.map((row) => [row.n, row]));
  const seen = new Set<string>();

  for (const shot of SHOTS) {
    if (seen.has(shot.n)) {
      throw new Error(`Engine shot ${shot.n} is in the shot list two times.`);
    }
    seen.add(shot.n);

    const row = byNumber.get(shot.n);
    if (!row) {
      throw new Error(`Engine shot ${shot.n} is not on the board.`);
    }
    if (row.plate !== shot.plate) {
      throw new Error(
        `Engine shot ${shot.n} has plate "${shot.plate}". The board has "${row.plate}".`,
      );
    }
  }
}
