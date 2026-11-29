/**
 * The body's big surface muscles, drawn as beams under the skin (src/ui/render/beams3d.ts): 15 a
 * side over the trunk, arms and legs, each a bundle of fibres from its origin through its belly
 * to its insertion, with three rings round the belly.
 *
 * A muscle is two things. Its line of pull runs between points fixed to the skeleton: it works
 * (0 to 1) by how much shorter that is than when standing, or by a load the caller gives it
 * (walk.ts gives the gait's: a leg that carries the body's weight works without shortening).
 * Its drawing is a spindle about a centre line, which is laid under the rest mesh's skin once
 * (sunk wherever the belly round the anchors' curve would come through it) and is carried from
 * then on by the patch of skin over each of its points, so its belly moves as the skin does in
 * any pose; its two ends go over to their bones, as tendons do. (Carried by the skin's bones,
 * blended, the belly didn't: this mesh's weights are soft, a quarter of the forearm's reaching
 * the middle of the upper arm, and where the skin's centres of rotation take that in their
 * stride a blended point swung 0.8 cm out of a jogging arm. Carried by the skin to its very
 * end, the biceps stood 1.3 cm out of the crook of a bent elbow, where the skin folds.) Working, it brightens from blue through amber to
 * red and its belly thickens. The skin isn't moved: swelling it over a working muscle was tried,
 * and on this mesh's quads 0.4 cm couldn't be seen and 1 cm read as a lump.
 *
 * The anchors, sizes and timings are hand-set to this mesh. It is a picture of muscles, not a
 * model of their forces.
 */
import * as THREE from "three";
import { Beams, Poly } from "../ui/render/beams3d.ts";
import { V, mix } from "../ui/colors.ts";
import { neutral } from "./pose.ts";
import { vertexNormals, type Rig } from "./rig.ts";

export type MuscleGroup = "torso" | "arm" | "leg";
export type Side = "L" | "R";

/** how hard muscles work (0 to 1), by name: `<base>.<L|R>`, as in `"quadriceps.R": 0.85` */
export type MuscleLoads = Partial<Record<string, number>>;


/** where a muscle is fixed: a bone (`{S}` is the side), how far along it from head to tail, and an offset from there (cm, body axes at rest; z is mirrored on the left) */
type Anchor = [string, number, [number, number, number]];
interface MuscleSpec {
  base: string;
  group: MuscleGroup;
  origin: Anchor;
  belly: Anchor;
  insert: Anchor;
  /** the belly's half-width across the fibres and half-depth towards the skin, at rest (cm) */
  half: [number, number];
  /** which way the skin over it faces, at rest */
  outward: [number, number, number];
  fibres: number;
  /** the share of its standing length it has lost when it works fully */
  shortening: number;
}

const SPECS: MuscleSpec[] = [
  // the trunk
  { base: "pectoralis", group: "torso", origin: ["chest", 0.55, [9.0, 1.5, 2.2]], belly: ["upperchest", 0.15, [10.2, -1.5, 7.2]], insert: ["upperarm.{S}", 0.28, [1.8, 0.5, -1.0]], half: [2.8, 0.8], outward: [0.95, 0.15, 0.25], fibres: 5, shortening: 0.22 },
  { base: "rectusAbdominis", group: "torso", origin: ["hips", 0.35, [9.2, 2.5, 2.4]], belly: ["spine2", 0.4, [11.2, 0.0, 2.8]], insert: ["chest", 0.45, [10.6, -2.5, 3.0]], half: [1.9, 0.6], outward: [1, 0, 0.1], fibres: 3, shortening: 0.16 },
  { base: "oblique", group: "torso", origin: ["hips", 0.55, [2.5, 2.0, 11.2]], belly: ["spine2", 0.5, [4.5, 0.0, 11.5]], insert: ["chest", 0.45, [4.5, -1.0, 11.0]], half: [2.3, 0.6], outward: [0.35, 0, 0.94], fibres: 4, shortening: 0.18 },
  { base: "latissimus", group: "torso", origin: ["spine1", 0.4, [-4.2, 0.5, 3.5]], belly: ["chest", 0.4, [-4.5, 0.0, 9.8]], insert: ["upperarm.{S}", 0.32, [-1.5, 0.0, -1.0]], half: [3.1, 0.7], outward: [-0.75, 0, 0.66], fibres: 4, shortening: 0.22 },
  { base: "trapezius", group: "torso", origin: ["neck", 0.25, [-2.2, -1.0, 2.0]], belly: ["upperchest", 0.68, [-2.6, -0.5, 6.2]], insert: ["clavicle.{S}", 0.84, [-1.4, 1.0, -0.8]], half: [2.2, 0.6], outward: [-0.65, 0.65, 0.4], fibres: 4, shortening: 0.18 },
  // the arms
  { base: "deltoid", group: "arm", origin: ["clavicle.{S}", 0.85, [0.3, 1.5, 0.4]], belly: ["upperarm.{S}", 0.35, [0.3, 1.8, 2.2]], insert: ["upperarm2.{S}", 0.3, [0.2, 0.8, 1.4]], half: [2.4, 0.9], outward: [0.15, 0.55, 0.82], fibres: 5, shortening: 0.2 },
  { base: "biceps", group: "arm", origin: ["upperarm.{S}", 0.16, [2.2, 0.4, -0.2]], belly: ["upperarm2.{S}", 0.15, [3.2, 0.8, 0.2]], insert: ["forearm.{S}", 0.2, [1.6, 0.5, -0.3]], half: [1.8, 0.8], outward: [0.92, 0.35, 0.15], fibres: 4, shortening: 0.22 },
  { base: "triceps", group: "arm", origin: ["upperarm.{S}", 0.2, [-2.0, -0.5, 0.0]], belly: ["upperarm2.{S}", 0.12, [-2.8, -0.8, 0.2]], insert: ["forearm.{S}", 0.06, [-1.6, -0.5, 0.0]], half: [1.8, 0.8], outward: [-0.92, -0.35, 0.15], fibres: 4, shortening: 0.22 },
  { base: "forearmFlexor", group: "arm", origin: ["forearm.{S}", 0.22, [1.6, 0.5, -0.4]], belly: ["forearm.{S}", 0.65, [1.8, 0.6, -0.2]], insert: ["hand.{S}", 0.05, [0.8, 0.2, 0.0]], half: [1.3, 0.6], outward: [0.85, 0.4, -0.2], fibres: 3, shortening: 0.18 },
  // the hips and legs
  { base: "gluteus", group: "leg", origin: ["hips", 0.62, [-4.0, -1.2, 3.6]], belly: ["pelvis.{S}", 0.76, [-5.8, -4.4, 1.4]], insert: ["thigh.{S}", 0.28, [-3.0, -1.8, 2.0]], half: [3.6, 1.2], outward: [-0.9, -0.1, 0.42], fibres: 5, shortening: 0.22 },
  { base: "quadriceps", group: "leg", origin: ["thigh.{S}", 0.08, [4.6, 0.5, 0.2]], belly: ["thigh2.{S}", 0.12, [5.6, 0.0, 0.6]], insert: ["shin.{S}", 0.06, [3.4, 0.0, 0.0]], half: [3.2, 1.2], outward: [0.96, 0.05, 0.25], fibres: 5, shortening: 0.2 },
  { base: "hamstring", group: "leg", origin: ["hips", 0.12, [-4.0, -2.0, 5.8]], belly: ["thigh2.{S}", 0.12, [-4.8, 0.0, -0.5]], insert: ["shin.{S}", 0.12, [-2.8, 0.0, -0.3]], half: [2.5, 1.0], outward: [-0.98, 0, -0.1], fibres: 4, shortening: 0.22 },
  { base: "adductor", group: "leg", origin: ["hips", 0.1, [1.5, -1.5, 4.2]], belly: ["thigh.{S}", 0.55, [1.2, 0.0, -3.6]], insert: ["thigh2.{S}", 0.65, [0.5, 0.0, -2.6]], half: [2.1, 0.8], outward: [0.35, 0, -0.94], fibres: 3, shortening: 0.2 },
  { base: "gastrocnemius", group: "leg", origin: ["thigh2.{S}", 0.88, [-2.8, 0.0, 0.0]], belly: ["shin.{S}", 0.34, [-4.3, 0.5, 0.2]], insert: ["foot.{S}", 0.04, [-1.9, -1.5, 0.0]], half: [2.4, 1.0], outward: [-0.98, 0.05, 0.1], fibres: 4, shortening: 0.18 },
  { base: "tibialis", group: "leg", origin: ["shin.{S}", 0.18, [2.6, 0.0, 1.2]], belly: ["shin.{S}", 0.72, [2.8, 0.0, 1.0]], insert: ["foot.{S}", 0.35, [1.4, 0.8, -0.5]], half: [1.2, 0.6], outward: [0.85, 0, 0.52], fibres: 3, shortening: 0.18 },
];

export interface MuscleState {
  readonly name: string;
  readonly base: string;
  readonly side: Side;
  readonly group: MuscleGroup;
  readonly spec: MuscleSpec;
  readonly originBone: number;
  readonly bellyBone: number;
  readonly insertBone: number;
  /** the anchors and the outward direction in the rest mesh's space (cm) */
  readonly originRest: THREE.Vector3;
  readonly bellyRest: THREE.Vector3;
  readonly insertRest: THREE.Vector3;
  readonly outwardRest: THREE.Vector3;
  /** its length standing at anatomical zero, origin to belly to insertion (cm) */
  restLength: number;
  /** its length as posed now (cm) */
  length: number;
  /** how hard it works now (0 to 1), after the rise and fall times */
  activation: number;
  /** what `activation` is heading for */
  targetActivation: number;
  /** its centre line from origin to insertion, under the rest mesh's skin: where each point is carried */
  centre: Seat[];
}

/**
 * A point carried by a triangle of the skin: the point of the triangle nearest it (the
 * triangle's vertices `v`, weighted `w`), its offset from there and the way out to the skin
 * from it, both in the triangle's own frame (along its first edge, along its normal, and across).
 */
interface Seat {
  v: [number, number, number];
  w: [number, number, number];
  off: THREE.Vector3;
  out: THREE.Vector3;
  /** towards the muscle's ends the point goes over to its bone (the origin's or the insertion's), which carries it from its place in the rest mesh: wholly at the end (`tendon` 1), not at all in the belly */
  bone: number;
  rest: THREE.Vector3;
  tendon: number;
}

/** a muscle comes on in about 45 ms and lets go in about 130 */
const TAU_ATTACK = 0.045;
const TAU_DECAY = 0.13;
const FIBRE_STEPS = 12;
const RING_STEPS = 14;
/** the belly's rings, by how far along the muscle */
const RINGS = [0.32, 0.5, 0.68];
/** how far under the skin a muscle's outer side lies, at least, in the rest mesh (cm): working fully it comes out a quarter of a cm at most */
const DEPTH = 0.6;

/** at rest between the line blue's mid tone and the app's blue, then blue, amber and red as it works */
function muscleColor(act: number): string {
  if (act < 0.22) return mix(V.blueMid, V.blue, 0.5 + 0.5 * (act / 0.22));
  if (act < 0.52) return mix(V.blue, V.amber, (act - 0.22) / 0.3);
  return mix(V.amber, V.red, Math.min(1, (act - 0.52) / 0.48));
}

export class MuscleSystem {
  readonly group = new THREE.Group();
  readonly beams = new Beams();
  readonly muscles: MuscleState[] = [];
  readonly byName = new Map<string, MuscleState>();
  /** the beams' brightness (0: not drawn, 1: as designed) */
  gain = 1;

  private readonly poly = new Poly();
  private readonly p0 = new THREE.Vector3();
  private readonly pm = new THREE.Vector3();
  private readonly p1 = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly o = new THREE.Vector3();
  private readonly e1 = new THREE.Vector3();
  private readonly e2 = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly mid = Array.from({ length: FIBRE_STEPS + 1 }, () => new THREE.Vector3());
  private readonly out = Array.from({ length: FIBRE_STEPS + 1 }, () => new THREE.Vector3());

  /** Fits the muscles to the rig, which it poses at anatomical zero and leaves there. */
  constructor(readonly rig: Rig) {
    this.group.add(this.beams.group);
    // after RigView's dark fill (-3 and -2), so the fill doesn't cover them
    for (const c of this.beams.group.children) c.renderOrder = -1;
    rig.pose(neutral());
    const restNormals = vertexNormals(rig, rig.rest);
    for (const spec of SPECS) {
      for (const side of ["R", "L"] as const) {
        const sgn = side === "L" ? -1 : 1;
        const bone = (a: Anchor) => rig.bone(a[0].replace("{S}", side));
        const anchor = ([, along, off]: Anchor, bi: number) => {
          const { head, tail } = rig.bones[bi];
          return new THREE.Vector3(head[0] + (tail[0] - head[0]) * along + off[0], head[1] + (tail[1] - head[1]) * along + off[1], head[2] + (tail[2] - head[2]) * along + sgn * off[2]);
        };
        const m: MuscleState = {
          name: `${spec.base}.${side}`, base: spec.base, side, group: spec.group, spec,
          originBone: bone(spec.origin), bellyBone: bone(spec.belly), insertBone: bone(spec.insert),
          originRest: anchor(spec.origin, bone(spec.origin)),
          bellyRest: anchor(spec.belly, bone(spec.belly)),
          insertRest: anchor(spec.insert, bone(spec.insert)),
          outwardRest: new THREE.Vector3(spec.outward[0], spec.outward[1], sgn * spec.outward[2]).normalize(),
          restLength: 1, length: 1, activation: 0, targetActivation: 0, centre: [],
        };
        // its length standing, not in the mesh's A pose: measured from that, a body standing
        // still read its pectorals a third contracted, and lit them
        m.restLength = m.length = this.measure(m);
        this.lay(m, restNormals);
        this.muscles.push(m);
        this.byName.set(m.name, m);
      }
    }
  }

  /**
   * Lay the muscle's centre line under the rest mesh's skin. It is drawn from the anchors (a curve
   * from origin to insertion through the belly); wherever the belly round it would come nearer
   * the skin facing the muscle's way than DEPTH (or through it), it is sunk until it doesn't.
   * Each point is then seated on the triangle of that skin nearest it.
   */
  private lay(m: MuscleState, normals: Float32Array<ArrayBufferLike>): void {
    const rig = this.rig, P = rig.rest, Q = rig.quads, [halfW, halfD] = m.spec.half;
    const p0 = m.originRest, pm = m.bellyRest, p1 = m.insertRest;
    // the skin's triangles that could be over it (a quad as two), facing its way
    const box = new THREE.Box3().setFromPoints([p0, pm, p1]).expandByScalar(14);
    const tri = new THREE.Triangle(), tris: [number, number, number][] = [];
    for (let f = 0; f < rig.nq; f++) {
      for (const t of [[Q[4 * f], Q[4 * f + 1], Q[4 * f + 2]], [Q[4 * f], Q[4 * f + 2], Q[4 * f + 3]]] as [number, number, number][]) {
        tri.set(this.a.fromArray(P, 3 * t[0]), this.b.fromArray(P, 3 * t[1]), this.c.fromArray(P, 3 * t[2]));
        if (box.containsPoint(tri.a) && tri.getNormal(this.d).dot(m.outwardRest) > 0.15) tris.push(t);
      }
    }
    const on = new THREE.Vector3(), w = new THREE.Vector3(), out = new THREE.Vector3();
    const hit: { v: [number, number, number]; w: [number, number, number] } = { v: [0, 0, 0], w: [1, 0, 0] };
    /** how far under the skin facing the muscle's way `x` is (negative: outside it), with the way out there (into `out`) and the triangle and point of it nearest (into `hit`) */
    const under = (x: THREE.Vector3): number => {
      let best = Infinity, depth = Infinity;
      for (const t of tris) {
        tri.set(this.a.fromArray(P, 3 * t[0]), this.b.fromArray(P, 3 * t[1]), this.c.fromArray(P, 3 * t[2])).closestPointToPoint(x, on);
        const d = on.distanceToSquared(x);
        if (d >= best) continue;
        best = d;
        tri.getBarycoord(on, w);
        hit.v = t;
        hit.w = [w.x, w.y, w.z];
        out.set(0, 0, 0).addScaledVector(this.d.fromArray(normals, 3 * t[0]), w.x).addScaledVector(this.d.fromArray(normals, 3 * t[1]), w.y).addScaledVector(this.d.fromArray(normals, 3 * t[2]), w.z).normalize();
        depth = on.sub(x).dot(out);
      }
      return depth;
    };
    const along = p1.clone().sub(p0).normalize(), side = new THREE.Vector3(), x = new THREE.Vector3();
    const pts = Array.from({ length: FIBRE_STEPS + 1 }, (_, k) => {
      const u = k / FIBRE_STEPS, om = 1 - u, env = Math.pow(Math.sin(Math.PI * u), 0.85);
      const at = p0.clone().multiplyScalar(om * om - om * u).addScaledVector(pm, 4 * om * u).addScaledVector(p1, u * u - om * u);
      if (under(at) === Infinity) return { at, out: m.outwardRest.clone(), sink: 0 };
      // the belly as thick as it gets, working: its top and its two edges are to lie DEPTH under
      // the skin (a limb's skin curves away from a wide muscle's edges)
      const n = out.clone(), w1 = 1.35 * halfW * env, d1 = 1.35 * halfD * env;
      side.crossVectors(along, n).normalize();
      let sink = 0;
      for (const [across, up] of [[0, d1], [w1, 0.53 * d1], [-w1, 0.53 * d1]]) {
        sink = Math.max(sink, DEPTH - under(x.copy(at).addScaledVector(side, across).addScaledVector(n, up)));
      }
      return { at, out: n, sink };
    });
    // a point sunk takes its neighbours some of the way with it, so the line doesn't kink
    for (let pass = 0; pass < 2; pass++) {
      const sunk = pts.map((q) => q.sink);
      for (let k = 1; k < pts.length - 1; k++) pts[k].sink = Math.max(sunk[k], (sunk[k - 1] + sunk[k + 1]) / 2);
    }
    m.centre = pts.map((q, k) => {
      q.at.addScaledVector(q.out, -q.sink);
      under(q.at);
      const u = k / FIBRE_STEPS, bone = u < 0.5 ? m.originBone : m.insertBone;
      const seat: Seat = { v: [...hit.v], w: [...hit.w], off: new THREE.Vector3(), out: new THREE.Vector3(), bone, rest: q.at, tendon: (1 - Math.pow(Math.sin(Math.PI * u), 0.85)) ** 2 };
      this.frame(seat, P);
      const local = (x: THREE.Vector3, into: THREE.Vector3) => into.set(x.dot(this.e1), x.dot(this.n), x.dot(this.e2));
      local(x.copy(q.at).sub(this.o), seat.off);
      local(q.out, seat.out);
      return seat;
    });
  }

  /** a seat's triangle in the mesh at `P`: its nearest point (into `o`) and its frame (`e1`, `n`, `e2`) */
  private frame(s: Seat, P: Float32Array<ArrayBufferLike>): void {
    const [i, j, k] = s.v, [, b, c] = s.w;
    this.a.fromArray(P, 3 * i);
    this.e1.fromArray(P, 3 * j).sub(this.a);
    this.e2.fromArray(P, 3 * k).sub(this.a);
    this.o.copy(this.a).addScaledVector(this.e1, b).addScaledVector(this.e2, c);
    this.n.crossVectors(this.e1, this.e2).normalize();
    this.e1.normalize();
    this.e2.crossVectors(this.n, this.e1);
  }

  /** a point of the rest mesh's space carried by bone `bi`, as posed now */
  private posed(bi: number, rest: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const rig = this.rig;
    return out.copy(rest).sub(rig.H[bi]).applyQuaternion(rig.S[bi]).add(rig.P[bi]);
  }

  /** the muscle's length now, through its anchors as posed */
  private measure(m: MuscleState): number {
    this.posed(m.originBone, m.originRest, this.p0);
    this.posed(m.bellyBone, m.bellyRest, this.pm);
    this.posed(m.insertBone, m.insertRest, this.p1);
    return this.p0.distanceTo(this.pm) + this.pm.distanceTo(this.p1);
  }

  /**
   * How hard each muscle works now: call each frame after `rig.pose`. `dt` 0 goes straight to
   * the pose's value; otherwise it rises and falls in a muscle's time. `loads` are added to what
   * the pose shows (walk.ts gives a gait's).
   */
  update(dt: number, loads?: MuscleLoads | null): void {
    dt = Math.max(0, Math.min(0.1, dt));
    for (const m of this.muscles) {
      m.length = this.measure(m);
      const shortened = Math.min(1, Math.max(0, (m.restLength - m.length) / m.restLength) / m.spec.shortening);
      const load = loads?.[m.name] ?? 0;
      const target = Math.max(0, Math.min(1, Math.max(shortened, load, 0.55 * shortened + 0.65 * load)));
      m.targetActivation = target;
      if (dt <= 0) m.activation = target;
      else m.activation += (target - m.activation) * (1 - Math.exp(-dt / (target > m.activation ? TAU_ATTACK : TAU_DECAY)));
    }
  }

  /**
   * The muscle's centre line (into `mid`) and the way out to the skin at each point of it (into
   * `out`), where the skin at `skinned` carries them.
   */
  private carry(m: MuscleState, skinned: Float32Array<ArrayBufferLike>): void {
    m.centre.forEach((s, k) => {
      this.frame(s, skinned);
      this.mid[k].copy(this.o).addScaledVector(this.e1, s.off.x).addScaledVector(this.n, s.off.y).addScaledVector(this.e2, s.off.z);
      if (s.tendon > 0) this.mid[k].lerp(this.posed(s.bone, s.rest, this.a), s.tendon);
      this.out[k].set(0, 0, 0).addScaledVector(this.e1, s.out.x).addScaledVector(this.n, s.out.y).addScaledVector(this.e2, s.out.z);
    });
  }

  /** the point `u` along the centre line as carried, moved `across` the muscle and `outward` (cm) */
  private at(u: number, across: number, outward: number): void {
    const x = u * FIBRE_STEPS, k = Math.min(FIBRE_STEPS - 1, Math.floor(x)), t = x - k;
    const p = this.a.copy(this.mid[k]).lerp(this.mid[k + 1], t), n = this.b.copy(this.out[k]).lerp(this.out[k + 1], t);
    // along the line there, and across it: square to that and to the way out
    const along = this.c.copy(this.mid[Math.min(FIBRE_STEPS, k + 2)]).sub(this.mid[Math.max(0, k - 1)]);
    const side = this.d.crossVectors(along, n).normalize();
    n.crossVectors(side, along).normalize();
    this.poly.p(p.x + side.x * across + n.x * outward, p.y + side.y * across + n.y * outward, p.z + side.z * across + n.z * outward);
  }

  /**
   * One line of a muscle as it is drawn now, as a polyline (reused: read it before the next
   * call): fibre `i` of its `spec.fibres`, or, from there on, one of its three rings. `skinned`
   * is the mesh as posed (rig.skin).
   */
  line(m: MuscleState, i: number, skinned: Float32Array<ArrayBufferLike>): Poly {
    this.carry(m, skinned);
    return this.trace(m, i);
  }

  private trace(m: MuscleState, i: number): Poly {
    // working, the belly thickens
    const nf = m.spec.fibres, swell = 1 + 0.35 * m.activation, halfW = m.spec.half[0] * swell, halfD = m.spec.half[1] * swell;
    const env = (u: number) => Math.pow(Math.sin(Math.PI * u), 0.85);
    this.poly.reset();
    if (i < nf) {
      // a fibre: across the belly by its lane, over its round top, tapering to both ends
      const lane = (i / (nf - 1)) * 2 - 1, arc = Math.sqrt(1 - 0.72 * lane * lane);
      for (let k = 0; k <= FIBRE_STEPS; k++) {
        const u = k / FIBRE_STEPS;
        this.at(u, lane * halfW * env(u), arc * halfD * env(u));
      }
    } else {
      const u = RINGS[i - nf];
      for (let k = 0; k < RING_STEPS; k++) {
        const th = (2 * Math.PI * k) / RING_STEPS;
        this.at(u, halfW * env(u) * Math.cos(th), halfD * env(u) * Math.sin(th));
      }
    }
    return this.poly;
  }

  /** Draw the muscles under the skin as it is now (`skinned`: rig.skin's, or RigView's `posed`): call each frame after `update`. */
  draw(skinned: Float32Array<ArrayBufferLike>): void {
    this.beams.begin();
    this.beams.gain = this.gain;
    if (this.gain > 0.01) {
      for (const m of this.muscles) {
        const act = m.activation, nf = m.spec.fibres;
        const col = muscleColor(act), alpha = 0.7 + 0.3 * act;
        const width = act > 0.55 ? 1.6 : act > 0.25 ? 1.3 : 1.05;
        this.carry(m, skinned);
        for (let i = 0; i < nf; i++) {
          const centre = Math.abs((i / (nf - 1)) * 2 - 1) < 0.35;
          this.beams.poly(this.trace(m, i), col, centre ? width : width * 0.8, { alpha: centre ? alpha : alpha * 0.78, hot: act > 0.52 && centre });
        }
        for (let i = 0; i < RINGS.length; i++) {
          this.beams.poly(this.trace(m, nf + i), col, 0.6, { alpha: (0.4 + 0.3 * act) * (i === 1 ? 1 : 0.75), close: true });
        }
      }
    }
    this.beams.end();
  }

  resize(w: number, h: number): void {
    this.beams.setResolution(w, h);
  }

  dispose(): void {
    this.group.remove(this.beams.group);
    this.beams.dispose();
  }
}
