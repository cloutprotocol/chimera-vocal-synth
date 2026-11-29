/**
 * A walk and a jog for the body rig, made from curves: a pose for any moment of a cycle that
 * repeats, with no clip to load. Each leg follows hand-set curves of hip, knee, ankle and toe
 * angle through the cycle (heel strike, the knee giving as the weight comes on, push-off, the
 * knee lifting the foot through the swing), the other leg half a cycle behind; the pelvis lists,
 * turns and sways over the standing foot, the chest turns against it, the arms swing against the
 * legs and the neck takes back most of the trunk's lean and turn, so the head faces ahead.
 *
 * The curves are hand-set, not fitted to measured data. The figure walks on the spot: move it
 * by `speedCmPerSec` yourself. Nothing plants the feet.
 */
import { pose, type Arm, type Leg, type Pose } from "./pose.ts";
import type { MuscleLoads } from "./muscles.ts";

export type GaitStyle = "walk" | "jog";
export const GAIT_STYLES: readonly GaitStyle[] = ["walk", "jog"];

export interface WalkFrame {
  pose: Pose;
  /** how hard the gait works each muscle now (muscles.ts, `update`) */
  loads: MuscleLoads;
  /** where in the cycle, 0 to 1 (0: the right heel strikes, 0.5: the left) */
  phase: number;
  /** the ground speed this gait covers (body cm/s), for moving the figure or a floor under it */
  speedCmPerSec: number;
}

type Key = readonly [number, number];

/** periodic Catmull-Rom interpolation over sorted [u, val] keys with u in [0, 1) */
function samplePeriodic(keys: readonly Key[], uRaw: number): number {
  const u = ((uRaw % 1) + 1) % 1;
  const n = keys.length;
  let i1 = 0;
  for (let i = 0; i < n; i++) {
    if (keys[i][0] <= u) i1 = i;
  }
  const i0 = (i1 + n - 1) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;
  const u1 = keys[i1][0];
  let span = keys[i2][0] - u1;
  if (span <= 0) span += 1;
  let du = u - u1;
  if (du < 0) du += 1;
  const t = du / span;
  const t2 = t * t, t3 = t2 * t;
  const p0 = keys[i0][1], p1 = keys[i1][1], p2 = keys[i2][1], p3 = keys[i3][1];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** smooth periodic pulse peaking at `center` with half-width `width` (in phase 0..1) */
function pulse(uRaw: number, center: number, width: number): number {
  let d = (((uRaw - center) % 1) + 1.5) % 1 - 0.5;
  d = Math.abs(d) / width;
  if (d >= 1) return 0;
  const x = 1 - d;
  return x * x * (3 - 2 * x);
}

// A leg's joint angles through the cycle (degrees), u = 0 at its heel strike, toe-off near 0.55
const WALK_HIP: Key[] = [
  [0.0, 27], [0.12, 22], [0.3, 1], [0.48, -17], [0.6, -7], [0.74, 17], [0.88, 29],
];
const WALK_KNEE: Key[] = [
  [0.0, 5], [0.12, 16], [0.3, 6], [0.46, 11], [0.58, 36], [0.72, 62], [0.88, 22],
];
const WALK_ANKLE: Key[] = [
  [0.0, 4], [0.1, -6], [0.32, 7], [0.48, -14], [0.58, -20], [0.74, 4], [0.9, 6],
];
const WALK_TOES: Key[] = [
  [0.0, 0], [0.34, 0], [0.48, 34], [0.56, 40], [0.66, 8], [0.82, 0],
];

const JOG_HIP: Key[] = [
  [0.0, 38], [0.14, 24], [0.32, -14], [0.44, -26], [0.62, 16], [0.8, 44], [0.92, 42],
];
const JOG_KNEE: Key[] = [
  [0.0, 14], [0.14, 38], [0.32, 20], [0.46, 36], [0.64, 92], [0.8, 55], [0.92, 18],
];
const JOG_ANKLE: Key[] = [
  [0.0, 6], [0.14, 14], [0.34, -22], [0.48, -28], [0.68, 4], [0.86, 8],
];
const JOG_TOES: Key[] = [
  [0.0, 0], [0.22, 6], [0.36, 44], [0.48, 22], [0.64, 0],
];

interface GaitConfig {
  /** cycles a second (a cycle is a step of each foot) */
  hz: number;
  /** ground speed (cm/s) */
  speed: number;
  /** how far the hips rise and fall (cm), and how far they ride below standing height (cm) */
  bob: number;
  drop: number;
  /** the hips' sway to each side (cm) */
  sway: number;
  /** the pelvis's turn and its list, the swinging side dropping (degrees) */
  pelvisYaw: number;
  pelvisList: number;
  /** the trunk's lean forward (degrees) */
  leanFwd: number;
  /** the chest's turn against the pelvis (degrees) */
  chestTwist: number;
  /** the arms' swing forward and back (degrees) */
  armSwing: number;
  /** the elbow's bend, and how much more as the arm comes forward (degrees) */
  elbowBase: number;
  elbowAmp: number;
  /** the legs' lean towards the midline (degrees, negative: in) */
  stepIn: number;
  /** how hard the gait works the muscles, against a jog's 1 */
  effort: number;
  jog: boolean;
}

const CONFIGS: Record<GaitStyle, GaitConfig> = {
  walk: { hz: 0.96, speed: 138, bob: 2.8, drop: -2.4, sway: 1.84, pelvisYaw: 6.4, pelvisList: 3, leanFwd: 4.5, chestTwist: 12.5, armSwing: 26, elbowBase: 16, elbowAmp: 14, stepIn: -1.5, effort: 0.78, jog: false },
  jog: { hz: 1.42, speed: 255, bob: 6.2, drop: -5.8, sway: 1.68, pelvisYaw: 8.1, pelvisList: 3.45, leanFwd: 11.5, chestTwist: 18, armSwing: 46, elbowBase: 76, elbowAmp: 20, stepIn: -2.2, effort: 1, jog: true },
};

/**
 * The pose `seconds` into a walk or a jog. `armOut` is how far out (degrees) a hanging arm clears
 * the body: the rig's own measure (rig.ts, `armClearance`). For a slower or faster gait pass
 * scaled seconds, and scale `speedCmPerSec` the same.
 */
export function walkFrame(seconds: number, style: GaitStyle, armOut: number): WalkFrame {
  const cfg = CONFIGS[style];
  const phase = (((seconds * cfg.hz) % 1) + 1) % 1;
  const uR = phase;
  const uL = (phase + 0.5) % 1;
  const tau = 2 * Math.PI * phase;
  // more than a hanging arm needs: the hips sway and list towards the hand as it passes (without
  // it a walking hand went 0.6 cm into the thigh)
  const armClear = armOut + 4;

  const evalLeg = (u: number): Leg => {
    const flex = samplePeriodic(cfg.jog ? JOG_HIP : WALK_HIP, u);
    const knee = Math.max(0, samplePeriodic(cfg.jog ? JOG_KNEE : WALK_KNEE, u));
    const ankle = samplePeriodic(cfg.jog ? JOG_ANKLE : WALK_ANKLE, u);
    const toes = Math.max(0, samplePeriodic(cfg.jog ? JOG_TOES : WALK_TOES, u));
    // a little out as the foot swings through, in towards the midline as it stands
    const abduct = cfg.stepIn + 2.2 * pulse(u, 0.72, 0.25);
    const rotate = 3.5 + 3.0 * Math.sin(2 * Math.PI * u);
    const invert = 2.0 * pulse(u, 0.06, 0.16) - 2.0 * pulse(u, 0.48, 0.16);
    return { flex, abduct, rotate, knee, ankle, invert, toes };
  };

  /** an arm, by the cycle of the leg on the other side: furthest forward as that heel strikes */
  const evalArm = (u: number): Arm => {
    const swing = cfg.armSwing * Math.cos(2 * Math.PI * u);
    const out = armClear + (cfg.jog ? 5 : 2) * Math.max(0, -Math.cos(2 * Math.PI * u));
    const raise = Math.hypot(swing, out);
    const plane = (Math.atan2(swing, out) * 180) / Math.PI;
    // the elbow bends more as the arm comes forward
    const elbow = Math.max(4, cfg.elbowBase + cfg.elbowAmp * Math.max(0, Math.cos(2 * Math.PI * u - 0.35)));
    const turn = cfg.jog ? 35 : 18 + 8 * Math.cos(2 * Math.PI * u);
    const wrist = -4 + 5 * Math.sin(2 * Math.PI * u);
    // the upper arm isn't turned in (`rotate` 0): with the elbow bent that carried the hand into
    // the thigh at mid swing (4 cm on the walk, 6 on the jog)
    return { shrug: 0, reach: 0, raise, plane, rotate: 0, elbow, turn, wrist, deviate: 0 };
  };

  // the hips rise and fall twice a cycle: lowest just after each heel strike, highest as the
  // body passes over the standing foot
  const bobPhase = 4 * Math.PI * phase;
  const bob = cfg.drop - cfg.bob * Math.cos(bobPhase - 0.55) - 0.28 * cfg.bob * Math.sin(2 * bobPhase);
  // over the standing foot: to the right (+z) while the right foot stands
  const swayZ = cfg.sway * Math.sin(tau);
  // the right hip forward as the right heel strikes
  const pelvisTurn = cfg.pelvisYaw * Math.cos(tau);
  // the swinging side drops
  const pelvisLean = -cfg.pelvisList * Math.sin(tau);
  const spineTwist = -cfg.chestTwist * Math.cos(tau);
  const spineBend = -0.82 * pelvisLean;
  const spineFlex = cfg.leanFwd + (cfg.jog ? 2.5 : 1.0) * Math.cos(bobPhase);

  // each muscle's work through its side's cycle (`u`: its leg's, `opp`: the other leg's, which
  // its arm swings with): the quadriceps and gluteus as the foot takes the weight, the calf at
  // push-off, the hamstring as the leg swings to a stop, the shoulder and arm with the swing
  const e = cfg.effort, loads: MuscleLoads = {};
  for (const [side, u, opp] of [["R", uR, uL], ["L", uL, uR]] as const) {
    const fwd = Math.max(0, Math.cos(2 * Math.PI * opp)), back = Math.max(0, -Math.cos(2 * Math.PI * opp));
    loads[`quadriceps.${side}`] = e * (0.92 * pulse(u, 0.08, 0.2) + 0.35 * pulse(u, 0.78, 0.18));
    loads[`gluteus.${side}`] = e * (0.95 * pulse(u, 0.08, 0.24) + 0.52 * pulse(u, 0.42, 0.2));
    loads[`gastrocnemius.${side}`] = e * pulse(u, 0.44, 0.2);
    loads[`tibialis.${side}`] = e * (0.72 * pulse(u, 0.96, 0.16) + 0.55 * pulse(u, 0.72, 0.18));
    loads[`hamstring.${side}`] = e * (0.85 * pulse(u, 0.88, 0.18) + 0.48 * pulse(u, 0.52, 0.18));
    loads[`adductor.${side}`] = e * (0.58 * pulse(u, 0.22, 0.22) + 0.35 * pulse(u, 0.62, 0.16));
    loads[`deltoid.${side}`] = e * (0.48 * fwd + 0.22 * back);
    loads[`biceps.${side}`] = e * (cfg.jog ? 0.62 * fwd + 0.25 : 0.38 * fwd);
    loads[`triceps.${side}`] = e * 0.44 * back;
    loads[`pectoralis.${side}`] = e * 0.36 * fwd;
    loads[`latissimus.${side}`] = e * (0.42 * back + 0.2 * pulse(u, 0.12, 0.2));
    loads[`oblique.${side}`] = e * (0.62 * pulse(u, 0.25, 0.25) + 0.25);
    loads[`rectusAbdominis.${side}`] = e * (0.34 + 0.26 * Math.abs(Math.sin(bobPhase)));
    loads[`trapezius.${side}`] = e * (0.22 + 0.22 * fwd);
    loads[`forearmFlexor.${side}`] = e * (cfg.jog ? 0.42 : 0.18 * fwd);
  }

  return {
    loads,
    pose: pose({
      body: { tip: cfg.leanFwd * 0.45, lean: pelvisLean, turn: pelvisTurn, y: bob, z: swayZ },
      spine: { flex: spineFlex, bend: spineBend, twist: spineTwist },
      // the neck takes back most of what the trunk does, so the head faces ahead (taking back
      // under half of the lean, a jog's head looked 12 degrees down)
      neck: { flex: -0.8 * (cfg.leanFwd * 0.45 + spineFlex), bend: -0.55 * (pelvisLean + spineBend), twist: -0.65 * (pelvisTurn + spineTwist) },
      arms: { R: evalArm(uL), L: evalArm(uR) },
      legs: { R: evalLeg(uR), L: evalLeg(uL) },
    }),
    phase,
    speedCmPerSec: cfg.speed,
  };
}
