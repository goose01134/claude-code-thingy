import { Quaternion, Vector3 } from 'three';
import { J, type Jolt } from './jolt.ts';
import { PhysBody } from './PhysBody.ts';
import { SURFACES, type Surface } from './surfaces.ts';

/** Object layers. Query* layers are never assigned to bodies; they only describe what a ray sees. */
export const Layer = {
  Static: 0,
  Prop: 1,
  Ragdoll: 2,
  Debris: 3,
  Player: 4,
  Held: 5,
  Ghost: 6,
  QueryAim: 7,
  QueryStatic: 8,
  QuerySolid: 9,
  Character: 10,
  /** Invisible lines only the player respects. */
  Fence: 11,
} as const;
const NUM_LAYERS = 12;

const COLLIDES: [number, number][] = [
  [Layer.Static, Layer.Prop],
  [Layer.Static, Layer.Ragdoll],
  [Layer.Static, Layer.Debris],
  [Layer.Static, Layer.Held],
  [Layer.Prop, Layer.Prop],
  [Layer.Prop, Layer.Ragdoll],
  [Layer.Prop, Layer.Debris],
  [Layer.Prop, Layer.Player],
  [Layer.Prop, Layer.Held],
  [Layer.Ragdoll, Layer.Ragdoll],
  [Layer.Ragdoll, Layer.Debris],
  [Layer.Ragdoll, Layer.Player],
  [Layer.Ragdoll, Layer.Held],
  // What the crosshair can touch.
  [Layer.QueryAim, Layer.Static],
  [Layer.QueryAim, Layer.Prop],
  [Layer.QueryAim, Layer.Ragdoll],
  [Layer.QueryStatic, Layer.Static],
  // Things that can hold weight.
  [Layer.QuerySolid, Layer.Static],
  [Layer.QuerySolid, Layer.Prop],
  // The player's virtual character.
  [Layer.Character, Layer.Static],
  [Layer.Character, Layer.Prop],
  [Layer.Character, Layer.Ragdoll],
  [Layer.Character, Layer.Fence],
];

export interface BodyOptions {
  shape: Jolt.Shape;
  position: Vector3;
  rotation?: Quaternion;
  layer: number;
  surface: Surface;
  mass?: number;
  motion?: 'static' | 'dynamic' | 'kinematic';
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  inertiaScale?: number;
  /** Continuous collision, for anything small and fast. */
  ccd?: boolean;
  gravityFactor?: number;
  sensor?: boolean;
  asleep?: boolean;
  group?: { filter: Jolt.GroupFilterTable; id: number; sub: number };
  maxAngularVelocity?: number;
  velocitySteps?: number;
  positionSteps?: number;
  allowSleep?: boolean;
}

export interface RayHit {
  body: PhysBody;
  point: Vector3;
  normal: Vector3;
  distance: number;
}

/** One new contact, captured during the step and handled after it. */
export interface Contact {
  a: PhysBody;
  b: PhysBody;
  point: Vector3;
  /** World-space normal, pointing from a to b. */
  normal: Vector3;
  /** Closing speed along the normal, m/s. */
  speed: number;
  /** Relative speed along the surface, m/s. */
  slide: number;
  /** Estimated impulse, N*s. */
  impulse: number;
}

const MAX_CONTACTS = 384;
const MIN_CONTACT_SPEED = 0.45;

export class PhysicsWorld {
  readonly jolt: Jolt.JoltInterface;
  readonly system: Jolt.PhysicsSystem;
  readonly bodies: Jolt.BodyInterface;
  readonly fixed: Jolt.Body;

  /** All live bodies by uid. Freed slots are recycled. */
  private readonly slots: (PhysBody | null)[] = [null];
  private readonly free: number[] = [];
  readonly movers = new Set<PhysBody>();
  private readonly movedLastStep = new Set<PhysBody>();

  readonly contacts: Contact[] = [];
  contactCount = 0;
  droppedContacts = 0;

  readonly dt: number;
  readonly substeps: number;
  readonly gravity = new Vector3(0, -12.5, 0);
  activeCount = 0;
  stepMs = 0;
  time = 0;

  private readonly tv: Jolt.Vec3;
  private readonly tv2: Jolt.Vec3;
  private readonly tr: Jolt.RVec3;
  private readonly tq: Jolt.Quat;
  private readonly ray: Jolt.RRayCast;
  private readonly raySettings: Jolt.RayCastSettings;
  private readonly rayCollector: Jolt.CastRayClosestHitCollisionCollector;
  private readonly castSettings: Jolt.ShapeCastSettings;
  private readonly castCollector: Jolt.CastShapeAllHitCollisionCollector;
  private readonly castScale: Jolt.Vec3;
  private readonly bpFilters: Jolt.DefaultBroadPhaseLayerFilter[] = [];
  private readonly objFilters: Jolt.DefaultObjectLayerFilter[] = [];
  private readonly anyShape: Jolt.ShapeFilter;
  private readonly anyBody: Jolt.BodyFilter;
  private readonly ignore: Jolt.IgnoreMultipleBodiesFilter;
  private readonly sphereCache = new Map<number, Jolt.Shape>();
  private readonly owned: unknown[] = [];

  constructor(opts: { hz?: number; substeps?: number } = {}) {
    this.dt = 1 / (opts.hz ?? 60);
    this.substeps = opts.substeps ?? 2;

    const settings = new J.JoltSettings();
    settings.mMaxBodies = 4096;
    settings.mMaxBodyPairs = 16384;
    settings.mMaxContactConstraints = 8192;
    settings.mMaxWorkerThreads = 0;

    const pairs = new J.ObjectLayerPairFilterTable(NUM_LAYERS);
    for (const [a, b] of COLLIDES) pairs.EnableCollision(a, b);

    const BP_STATIC = new J.BroadPhaseLayer(0);
    const BP_MOVING = new J.BroadPhaseLayer(1);
    const BP_DEBRIS = new J.BroadPhaseLayer(2);
    const bp = new J.BroadPhaseLayerInterfaceTable(NUM_LAYERS, 3);
    for (let i = 0; i < NUM_LAYERS; i++) bp.MapObjectToBroadPhaseLayer(i, BP_MOVING);
    bp.MapObjectToBroadPhaseLayer(Layer.Static, BP_STATIC);
    bp.MapObjectToBroadPhaseLayer(Layer.Fence, BP_STATIC);
    bp.MapObjectToBroadPhaseLayer(Layer.Debris, BP_DEBRIS);
    J.destroy(BP_STATIC);
    J.destroy(BP_MOVING);
    J.destroy(BP_DEBRIS);

    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bp;
    const ovb = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 3, pairs, NUM_LAYERS);
    settings.mObjectVsBroadPhaseLayerFilter = ovb;

    this.jolt = new J.JoltInterface(settings);
    J.destroy(settings);
    this.system = this.jolt.GetPhysicsSystem();
    this.bodies = this.system.GetBodyInterface();
    this.fixed = this.jolt.sGetFixedToWorldBody();

    this.tv = new J.Vec3();
    this.tv2 = new J.Vec3();
    this.tr = new J.RVec3();
    this.tq = new J.Quat();
    this.ray = new J.RRayCast();
    this.raySettings = new J.RayCastSettings();
    this.rayCollector = new J.CastRayClosestHitCollisionCollector();
    this.castSettings = new J.ShapeCastSettings();
    this.castCollector = new J.CastShapeAllHitCollisionCollector();
    this.castScale = new J.Vec3(1, 1, 1);
    this.anyShape = new J.ShapeFilter();
    this.anyBody = new J.BodyFilter();
    this.ignore = new J.IgnoreMultipleBodiesFilter();
    for (let i = 0; i < NUM_LAYERS; i++) {
      this.bpFilters.push(new J.DefaultBroadPhaseLayerFilter(ovb, i));
      this.objFilters.push(new J.DefaultObjectLayerFilter(pairs, i));
    }

    for (let i = 0; i < MAX_CONTACTS; i++) {
      this.contacts.push({
        a: null as never,
        b: null as never,
        point: new Vector3(),
        normal: new Vector3(),
        speed: 0,
        slide: 0,
        impulse: 0,
      });
    }

    this.owned.push(
      this.tv,
      this.tv2,
      this.tr,
      this.tq,
      this.ray,
      this.raySettings,
      this.rayCollector,
      this.castSettings,
      this.castCollector,
      this.castScale,
      this.anyShape,
      this.anyBody,
      this.ignore,
      ...this.bpFilters,
      ...this.objFilters,
    );
    this.setGravity(this.gravity.y);
    this.installContactListener();
  }

  /** Frees everything in WASM memory. The world must not be used afterwards. */
  destroy(): void {
    for (const b of this.slots) if (b) this.removeBody(b);
    for (const s of this.sphereCache.values()) s.Release();
    this.sphereCache.clear();
    J.destroy(this.jolt);
    for (const o of this.owned) J.destroy(o);
    if (this.listener) J.destroy(this.listener);
  }

  // ---------------------------------------------------------------- conversions

  /** Reusable Vec3. Only valid until the next call. */
  v(a: Vector3): Jolt.Vec3 {
    this.tv.Set(a.x, a.y, a.z);
    return this.tv;
  }
  v2(a: Vector3): Jolt.Vec3 {
    this.tv2.Set(a.x, a.y, a.z);
    return this.tv2;
  }
  r(a: Vector3): Jolt.RVec3 {
    this.tr.Set(a.x, a.y, a.z);
    return this.tr;
  }
  q(a: Quaternion): Jolt.Quat {
    this.tq.Set(a.x, a.y, a.z, a.w);
    return this.tq;
  }

  setGravity(y: number): void {
    this.gravity.set(0, y, 0);
    this.system.SetGravity(this.v(this.gravity));
    for (const b of this.movers) b.wake();
  }

  // --------------------------------------------------------------------- bodies

  addBody(o: BodyOptions): PhysBody {
    const def = SURFACES[o.surface];
    const motion = o.motion ?? 'dynamic';
    const motionType =
      motion === 'static'
        ? J.EMotionType_Static
        : motion === 'kinematic'
          ? J.EMotionType_Kinematic
          : J.EMotionType_Dynamic;
    const rot = o.rotation ?? _identity;
    const s = new J.BodyCreationSettings(
      o.shape,
      this.r(o.position),
      this.q(rot),
      motionType,
      o.layer,
    );
    s.mFriction = o.friction ?? def.friction;
    s.mRestitution = o.restitution ?? def.restitution;
    if (motion === 'dynamic') {
      s.mAllowDynamicOrKinematic = true;
      s.mLinearDamping = o.linearDamping ?? 0.04;
      s.mAngularDamping = o.angularDamping ?? 0.12;
      s.mMaxLinearVelocity = 70;
      s.mMaxAngularVelocity = o.maxAngularVelocity ?? 30;
      s.mGravityFactor = o.gravityFactor ?? 1;
      s.mInertiaMultiplier = o.inertiaScale ?? 1;
      if (o.allowSleep === false) s.mAllowSleeping = false;
      if (o.velocitySteps) s.mNumVelocityStepsOverride = o.velocitySteps;
      if (o.positionSteps) s.mNumPositionStepsOverride = o.positionSteps;
      if (o.mass !== undefined) {
        s.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
        s.mMassPropertiesOverride.mMass = o.mass;
      }
      if (o.ccd) s.mMotionQuality = J.EMotionQuality_LinearCast;
    }
    if (o.sensor) s.mIsSensor = true;
    if (o.group) {
      s.mCollisionGroup.SetGroupFilter(o.group.filter);
      s.mCollisionGroup.SetGroupID(o.group.id);
      s.mCollisionGroup.SetSubGroupID(o.group.sub);
    }
    const uid = this.free.pop() ?? this.slots.length;
    s.mUserData = uid;
    const body = this.bodies.CreateBody(s);
    J.destroy(s);

    let mass = o.mass ?? 0;
    if (motion === 'dynamic' && !mass) mass = 1 / body.GetMotionProperties().GetInverseMass();

    this.bodies.AddBody(
      body.GetID(),
      motion === 'static' || o.asleep ? J.EActivation_DontActivate : J.EActivation_Activate,
    );
    const pb = new PhysBody(this, uid, body, o.surface, mass, motion === 'dynamic');
    this.slots[uid] = pb;
    if (motion !== 'static') this.movers.add(pb);
    return pb;
  }

  removeBody(b: PhysBody): void {
    if (b.removed) return;
    b.removed = true;
    for (const l of [...b.links]) l.destroy();
    this.movers.delete(b);
    this.movedLastStep.delete(b);
    this.bodies.RemoveBody(b.id);
    this.bodies.DestroyBody(b.id);
    this.slots[b.uid] = null;
    this.free.push(b.uid);
  }

  bodyByUid(uid: number): PhysBody | null {
    return this.slots[uid] ?? null;
  }

  bodyById(id: Jolt.BodyID): PhysBody | null {
    const b = this.system.GetBodyLockInterfaceNoLock().TryGetBody(id);
    return this.slots[b.GetUserData()] ?? null;
  }

  // ----------------------------------------------------------------------- step

  step(): void {
    const t0 = now();
    for (const b of this.movedLastStep) {
      b.prevPos.copy(b.pos);
      b.prevQuat.copy(b.quat);
      b.active = false;
    }
    this.movedLastStep.clear();
    this.contactCount = 0;

    this.jolt.Step(this.dt, this.substeps);
    this.time += this.dt;

    let active = 0;
    for (const b of this.movers) {
      if (!b.body.IsActive()) {
        if (b.active) b.active = false;
        continue;
      }
      b.pull();
      b.active = true;
      this.movedLastStep.add(b);
      active++;
    }
    this.activeCount = active;
    this.stepMs = now() - t0;
  }

  private listener: Jolt.ContactListenerJS | null = null;

  private installContactListener(): void {
    const l = new J.ContactListenerJS();
    const bodyA = new Vector3();
    const n = new Vector3();
    l.OnContactValidate = () => J.ValidateResult_AcceptAllContactsForThisBodyPair;
    l.OnContactPersisted = () => {};
    l.OnContactRemoved = () => {};
    l.OnContactAdded = (p1: number, p2: number, pm: number) => {
      const b1 = J.wrapPointer(p1, J.Body);
      const b2 = J.wrapPointer(p2, J.Body);
      const a = this.slots[b1.GetUserData()];
      const b = this.slots[b2.GetUserData()];
      if (!a || !b) return;
      const m = J.wrapPointer(pm, J.ContactManifold);
      const nn = m.mWorldSpaceNormal;
      n.set(nn.GetX(), nn.GetY(), nn.GetZ());
      const pt = m.GetWorldSpaceContactPointOn1(0);
      const px = pt.GetX();
      const py = pt.GetY();
      const pz = pt.GetZ();

      // Relative velocity at the contact, read before the solver changes it.
      bodyA.set(0, 0, 0);
      if (!b1.IsStatic()) addPointVelocity(bodyA, b1, px, py, pz, 1);
      if (!b2.IsStatic()) addPointVelocity(bodyA, b2, px, py, pz, -1);
      const speed = bodyA.dot(n);
      if (speed < MIN_CONTACT_SPEED) return;
      if (this.contactCount >= MAX_CONTACTS) {
        this.droppedContacts++;
        return;
      }
      const im = (a.dynamic ? 1 / a.mass : 0) + (b.dynamic ? 1 / b.mass : 0);
      const c = this.contacts[this.contactCount++]!;
      c.a = a;
      c.b = b;
      c.point.set(px, py, pz);
      c.normal.copy(n);
      c.speed = speed;
      c.slide = Math.sqrt(Math.max(0, bodyA.lengthSq() - speed * speed));
      c.impulse = im > 0 ? speed / im : 0;
    };
    this.system.SetContactListener(l);
    this.listener = l;
  }

  // -------------------------------------------------------------------- queries

  /** Closest hit along a ray. `dir` must be normalised. The result object is caller-owned. */
  raycast(
    origin: Vector3,
    dir: Vector3,
    maxDist: number,
    layer: number,
    out: RayHit,
    ignore?: readonly PhysBody[] | null,
  ): boolean {
    this.ray.mOrigin = this.r(origin);
    this.tv.Set(dir.x * maxDist, dir.y * maxDist, dir.z * maxDist);
    this.ray.mDirection = this.tv;
    this.rayCollector.Reset();
    let bf: Jolt.BodyFilter = this.anyBody;
    if (ignore && ignore.length) {
      this.ignore.Clear();
      for (const b of ignore) if (!b.removed) this.ignore.IgnoreBody(b.id);
      bf = this.ignore;
    }
    this.system
      .GetNarrowPhaseQueryNoLock()
      .CastRay(
        this.ray,
        this.raySettings,
        this.rayCollector,
        this.bpFilters[layer]!,
        this.objFilters[layer]!,
        bf,
        this.anyShape,
      );
    if (!this.rayCollector.HadHit()) return false;
    const hit = this.rayCollector.mHit;
    const jb = this.system.GetBodyLockInterfaceNoLock().TryGetBody(hit.mBodyID);
    const pb = this.slots[jb.GetUserData()];
    if (!pb) return false;
    out.body = pb;
    out.distance = hit.mFraction * maxDist;
    out.point.copy(origin).addScaledVector(dir, out.distance);
    const nrm = jb.GetWorldSpaceSurfaceNormal(hit.mSubShapeID2, this.r(out.point));
    out.normal.set(nrm.GetX(), nrm.GetY(), nrm.GetZ());
    return true;
  }

  /** Sweeps a sphere and reports every body touched, nearest first. */
  sphereCast(
    origin: Vector3,
    dir: Vector3,
    maxDist: number,
    radius: number,
    layer: number,
    ignore: readonly PhysBody[] | null,
    onHit: (body: PhysBody, point: Vector3, normal: Vector3, distance: number) => boolean | void,
  ): void {
    const key = Math.round(radius * 1000);
    let shape = this.sphereCache.get(key);
    if (!shape) {
      shape = new J.SphereShape(radius);
      shape.AddRef();
      this.sphereCache.set(key, shape);
    }
    const start = J.RMat44.prototype.sTranslation(this.r(origin));
    this.tv.Set(dir.x * maxDist, dir.y * maxDist, dir.z * maxDist);
    const cast = new J.RShapeCast(shape, this.castScale, start, this.tv);
    let bf: Jolt.BodyFilter = this.anyBody;
    if (ignore && ignore.length) {
      this.ignore.Clear();
      for (const b of ignore) if (!b.removed) this.ignore.IgnoreBody(b.id);
      bf = this.ignore;
    }
    this.castCollector.Reset();
    this.tr.Set(0, 0, 0);
    this.system
      .GetNarrowPhaseQueryNoLock()
      .CastShape(
        cast,
        this.castSettings,
        this.tr,
        this.castCollector,
        this.bpFilters[layer]!,
        this.objFilters[layer]!,
        bf,
        this.anyShape,
      );
    J.destroy(cast);
    if (!this.castCollector.HadHit()) return;
    this.castCollector.Sort();
    const hits = this.castCollector.mHits;
    const lock = this.system.GetBodyLockInterfaceNoLock();
    const n = hits.size();
    const found: { b: PhysBody; p: Vector3; n: Vector3; d: number }[] = [];
    for (let i = 0; i < n; i++) {
      const h = hits.at(i);
      const pb = this.slots[lock.TryGetBody(h.mBodyID2).GetUserData()];
      if (!pb || found.some((f) => f.b === pb)) continue;
      const cp = h.mContactPointOn2;
      const ax = h.mPenetrationAxis;
      found.push({
        b: pb,
        p: new Vector3(cp.GetX(), cp.GetY(), cp.GetZ()),
        n: new Vector3(-ax.GetX(), -ax.GetY(), -ax.GetZ()).normalize(),
        d: h.mFraction * maxDist,
      });
    }
    for (const f of found) if (onHit(f.b, f.p, f.n, f.d) === false) return;
  }

  /** Object-layer filters for the player's virtual character. */
  characterFilters(): {
    bp: Jolt.BroadPhaseLayerFilter;
    obj: Jolt.ObjectLayerFilter;
    body: Jolt.BodyFilter;
    shape: Jolt.ShapeFilter;
  } {
    return {
      bp: this.bpFilters[Layer.Character]!,
      obj: this.objFilters[Layer.Character]!,
      body: this.anyBody,
      shape: this.anyShape,
    };
  }

  /** Shortens or lengthens an existing rope. */
  setRopeLength(j: { c: Jolt.TwoBodyConstraint; alive: boolean }, max: number): void {
    if (j.alive) J.castObject(j.c, J.DistanceConstraint).SetDistance(0, max);
  }

  optimize(): void {
    this.system.OptimizeBroadPhase();
  }
}

const _identity = new Quaternion();
const now = (): number => performance.now();

function addPointVelocity(
  out: Vector3,
  b: Jolt.Body,
  px: number,
  py: number,
  pz: number,
  sign: number,
): void {
  const c = b.GetCenterOfMassPosition();
  const rx = px - c.GetX();
  const ry = py - c.GetY();
  const rz = pz - c.GetZ();
  const w = b.GetAngularVelocity();
  const wx = w.GetX();
  const wy = w.GetY();
  const wz = w.GetZ();
  const v = b.GetLinearVelocity();
  out.x += sign * (v.GetX() + wy * rz - wz * ry);
  out.y += sign * (v.GetY() + wz * rx - wx * rz);
  out.z += sign * (v.GetZ() + wx * ry - wy * rx);
}

export const makeHit = (): RayHit => ({
  body: null as never,
  point: new Vector3(),
  normal: new Vector3(),
  distance: 0,
});
