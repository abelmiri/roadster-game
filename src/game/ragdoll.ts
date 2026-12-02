import RAPIER from '@dimforge/rapier2d-compat';
import type { Collider, ImpulseJoint, RigidBody, World } from '@dimforge/rapier2d-compat';
import type { BodyPose } from './physics';
import { RAGDOLL_PARTS, RAGDOLL_PART_SHAPES, type RagdollPartName } from './ragdollParts';
import type { RagdollSpec } from './track';

export { RAGDOLL_PARTS, type RagdollPartName } from './ragdollParts';
export interface RagdollSnapshot {
  id: number;
  outfit: number;
  hit: boolean;
  hitAge: number;
  opacity?: number;
  parts: Record<RagdollPartName, BodyPose>;
  burstParts: readonly RagdollPartName[];
  partImpacts: readonly RagdollPartImpact[];
}
export interface RagdollImpact { x: number; y: number; vx: number; vy: number; angle: number }
export interface RagdollGroundEvent { serial: number; x: number; y: number; speed: number; hard: boolean; age: number }
export interface RagdollPartImpact extends RagdollImpact {
  serial: number;
  part: RagdollPartName;
  kind: 'shot' | 'shot-burst' | 'crush' | 'rocket' | 'laser';
  time: number;
}

const SHOTS_TO_BURST = 3;
const SHOULDER_OFFSET = .19;
const HIP_OFFSET = .12;
const TOSS_LIFETIME = .65;

interface Bounds { left: number; right: number; bottom: number; top: number }

const at = (pose: BodyPose, x: number, y: number): { x: number; y: number } => ({
  x: pose.x + x * Math.cos(pose.angle) - y * Math.sin(pose.angle),
  y: pose.y + x * Math.sin(pose.angle) + y * Math.cos(pose.angle),
});
const below = (point: { x: number; y: number }, angle: number, length: number): BodyPose => ({
  x: point.x + Math.sin(angle) * length,
  y: point.y - Math.cos(angle) * length,
  angle,
});

/** A standing mannequin becomes ten jointed, solid rigid bodies on impact. */
export class Ragdoll {
  readonly bodies: Record<RagdollPartName, RigidBody>;
  readonly colliders: Collider[] = [];
  private readonly colliderParts = new Map<number, RagdollPartName>();
  private readonly joints: { parent: RagdollPartName; child: RagdollPartName; joint: ImpulseJoint }[] = [];
  private readonly shotCounts: Partial<Record<RagdollPartName, number>> = {};
  private readonly burstParts = new Set<RagdollPartName>();
  private readonly partImpacts: RagdollPartImpact[] = [];
  private partImpactSerial = 0;
  hit = false;
  hitAge = 0;
  private readonly previous: Record<RagdollPartName, BodyPose>;
  private readonly debrisBounds: Bounds = { left: 0, right: 0, bottom: 0, top: 0 };
  private debrisBoundsDirty = true;
  private readonly downwardSpeed = {} as Record<RagdollPartName, number>;
  private groundImpactCooldown = 0;
  private idleTime: number;
  private tossVelocity?: { x: number; y: number };
  private previousTossAge = 0;

  get expired(): boolean { return this.hitAge >= (this.tossVelocity ? TOSS_LIFETIME : 8); }

  constructor(private readonly world: World, readonly spec: RagdollSpec) {
    this.idleTime = spec.siteId * .83 + spec.memberIndex * 1.17;
    const bodies = {} as Record<RagdollPartName, RigidBody>;
    const standing = this.standingPose();
    for (const name of RAGDOLL_PARTS) {
      const part = RAGDOLL_PART_SHAPES[name];
      const pose = standing[name];
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.x, pose.y).setRotation(pose.angle).setCcdEnabled(true));
      const shape = part.halfHeight
        ? RAPIER.ColliderDesc.capsule(part.halfHeight, part.radius)
        : RAPIER.ColliderDesc.ball(part.radius);
      const collider = world.createCollider(shape.setDensity(name === 'torso' ? 2 : 1)
        .setFriction(.55).setRestitution(.06).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
      this.colliders.push(collider);
      this.colliderParts.set(collider.handle, name);
      bodies[name] = body;
    }
    this.bodies = bodies;
    const join = (parent: RagdollPartName, child: RagdollPartName,
      parentAnchor: { x: number; y: number }, childAnchor: { x: number; y: number }): void => {
      const joint = world.createImpulseJoint(RAPIER.JointData.revolute(parentAnchor, childAnchor), bodies[parent], bodies[child], true);
      joint.setContactsEnabled(false);
      this.joints.push({ parent, child, joint });
    };
    join('torso', 'head', { x: 0, y: .53 }, { x: 0, y: -.21 });
    for (const side of ['left', 'right'] as const) {
      const direction = side === 'left' ? -1 : 1;
      const upper = `${side}UpperArm` as RagdollPartName;
      const forearm = `${side}Forearm` as RagdollPartName;
      const thigh = `${side}Thigh` as RagdollPartName;
      const shin = `${side}Shin` as RagdollPartName;
      join('torso', upper, { x: direction * SHOULDER_OFFSET, y: .30 }, { x: 0, y: .17 });
      join(upper, forearm, { x: 0, y: -.17 }, { x: 0, y: .16 });
      join('torso', thigh, { x: direction * HIP_OFFSET, y: -.34 }, { x: 0, y: .17 });
      join(thigh, shin, { x: 0, y: -.17 }, { x: 0, y: .17 });
    }
    this.previous = standing;
    this.capturePoses();
  }

  private standingPose(): Record<RagdollPartName, BodyPose> {
    const { x, y, id, siteId, memberIndex, groupSize } = this.spec;
    const middle = (groupSize - 1) / 2;
    const lookDirection = this.spec.lookDirection ?? 1;
    const toward = groupSize === 1 ? (id % 2 ? 1 : -1)
      : memberIndex < middle ? 1 : memberIndex > middle ? -1 : siteId % 2 ? 1 : -1;
    const sway = Math.sin(this.idleTime * .85 + memberIndex * .37);
    const angle = toward * .045 + sway * .025 + (id % 3 - 1) * .012;
    const sitting = this.spec.pose === 'sitting';
    const hanging = this.spec.pose === 'hanging';
    const looking = this.spec.pose === 'looking';
    const torsoAngle = looking ? -lookDirection * .24 : sitting ? lookDirection * -.08
      : hanging ? toward * .14 : angle;
    const torso: BodyPose = { x: x + toward * .02 + sway * .016,
      y: y + (sitting ? .76 : 1.12) + Math.sin(this.idleTime * 1.1) * .006,
      angle: torsoAngle };
    const neck = at(torso, 0, .53);
    const headAngle = looking ? torsoAngle - lookDirection * .35
      : torsoAngle + toward * .06 + Math.sin(this.idleTime * .68) * .025;
    const result = { torso, head: { x: neck.x - Math.sin(headAngle) * .21,
      y: neck.y + Math.cos(headAngle) * .21, angle: headAngle } } as Record<RagdollPartName, BodyPose>;
    const gesturing = groupSize > 1 && (siteId + memberIndex) % 2 === 0;
    for (const side of ['left', 'right'] as const) {
      const direction = side === 'left' ? -1 : 1;
      const towardNeighbor = gesturing && direction === toward;
      const upperAngle = looking && direction === lookDirection ? direction * 1.05
        : hanging && direction === toward ? direction * -1.15
        : towardNeighbor ? direction * (.72 + .05 * sway)
        : angle + direction * (.18 + .025 * sway);
      const forearmAngle = looking && direction === lookDirection ? direction * 1.28
        : hanging && direction === toward ? direction * -1.35
        : towardNeighbor ? direction * (1.55 + .10 * sway)
        : angle + direction * (.26 + .07 * Math.sin(this.idleTime + direction));
      const upper = below(at(torso, direction * SHOULDER_OFFSET, .30), upperAngle, .17);
      const forearm = below(at(upper, 0, -.17), forearmAngle, .16);
      const thighAngle = sitting ? Math.PI / 2 + direction * .10
        : angle + direction * (.095 + memberIndex * .012);
      const shinAngle = sitting ? Math.PI / 2 - direction * .18
        : angle + direction * .045 - thighAngle * .22;
      const thigh = below(at(torso, direction * HIP_OFFSET, -.34), thighAngle, .17);
      const shin = below(at(thigh, 0, -.17), shinAngle, .17);
      result[`${side}UpperArm`] = upper;
      result[`${side}Forearm`] = forearm;
      result[`${side}Thigh`] = thigh;
      result[`${side}Shin`] = shin;
    }
    return result;
  }

  private capturePoses(): void {
    for (const name of RAGDOLL_PARTS) {
      const body = this.bodies[name];
      const position = body.translation();
      const pose = this.previous[name];
      pose.x = position.x;
      pose.y = position.y;
      pose.angle = body.rotation();
    }
  }

  beforeStep(dt: number): void {
    if (this.tossVelocity) {
      this.previousTossAge = this.hitAge;
      this.hitAge += dt;
      return;
    }
    this.capturePoses();
    this.debrisBoundsDirty = true;
    if (this.hit) {
      this.hitAge += dt;
      while (this.partImpacts.length && this.hitAge - this.partImpacts[0].time > .6) this.partImpacts.shift();
      this.groundImpactCooldown = Math.max(0, this.groundImpactCooldown - dt);
      for (const name of RAGDOLL_PARTS) this.downwardSpeed[name] = -this.bodies[name].linvel().y;
    } else {
      this.idleTime += dt;
      const standing = this.standingPose();
      for (const name of RAGDOLL_PARTS) {
        this.bodies[name].setNextKinematicTranslation(standing[name]);
        this.bodies[name].setNextKinematicRotation(standing[name].angle);
      }
    }
  }

  partForCollider(handle: number): RagdollPartName | undefined {
    const part = this.colliderParts.get(handle);
    return part && this.hasPart(part) ? part : undefined;
  }

  hasPart(part: RagdollPartName): boolean { return !this.tossVelocity && !this.burstParts.has(part); }

  toss(velocity: { vx: number; vy: number }): boolean {
    if (this.tossVelocity) return false;
    this.capturePoses();
    this.hit = true;
    this.hitAge = this.previousTossAge = 0;
    this.tossVelocity = {
      x: Math.sign(velocity.vx) * Math.min(7, Math.abs(velocity.vx) * .28),
      y: Math.min(4.5, Math.max(2.8, 3.4 + velocity.vy * .12)),
    };
    this.partImpacts.length = 0;
    for (const body of Object.values(this.bodies)) body.setEnabled(false);
    return true;
  }

  wake(): void { this.activateDynamics(); }

  private activateDynamics(): void {
    if (this.hit) return;
    this.hit = true;
    this.hitAge = 0;
    for (const name of RAGDOLL_PARTS) {
      const body = this.bodies[name];
      body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      body.setLinearDamping(.48);
      body.setAngularDamping(.85);
      body.setLinvel({ x: 0, y: 0 }, true);
      body.setAngvel(0, true);
      this.downwardSpeed[name] = 0;
    }
  }

  launch(impact: RagdollImpact, part: RagdollPartName = 'torso'): boolean {
    if (!this.hasPart(part)) return false;
    this.activateDynamics();
    const body = this.bodies[part];
    const speed = Math.hypot(impact.vx, impact.vy);
    if (speed < 1.2) return false;
    // Car colliders are sensors during driving, so Rapier reports overlap but
    // cannot transfer momentum. Apply a local impact on every newly touched
    // body part, including contacts after the ragdoll is already moving.
    const transfer = Math.min(.92, .50 + speed * .014);
    body.applyImpulseAtPoint({ x: body.mass() * impact.vx * transfer,
      y: body.mass() * (impact.vy * transfer + Math.min(3.2, speed * .065)) },
    { x: impact.x, y: impact.y }, true);
    return true;
  }

  shoot(impact: RagdollImpact, part: RagdollPartName = 'torso', direct = true): void {
    if (!this.hasPart(part)) return;
    this.activateDynamics();
    if (direct) {
      const hits = (this.shotCounts[part] ?? 0) + 1;
      this.shotCounts[part] = hits;
      if (hits >= SHOTS_TO_BURST) {
        this.burstPart(part, impact, 'shot-burst');
        return;
      }
    }
    this.recordPartImpact(part, impact, 'shot');
    // Transfer five percent of the projectile's kinetic energy.
    const speed = Math.hypot(impact.vx, impact.vy);
    if (speed < 1e-6) return;
    const struck = this.bodies[part];
    const transferredSpeed = speed * Math.sqrt(.05);
    struck.applyImpulseAtPoint({ x: struck.mass() * impact.vx / speed * transferredSpeed,
      y: struck.mass() * impact.vy / speed * transferredSpeed }, { x: impact.x, y: impact.y }, true);
  }

  hitByDebris(impact: RagdollImpact, part: RagdollPartName): void {
    if (!this.hasPart(part)) return;
    this.activateDynamics();
    const speed = Math.hypot(impact.vx, impact.vy);
    if (speed < 1e-6) return;
    const struck = this.bodies[part];
    const transfer = Math.min(.72, .30 + speed * .02);
    struck.applyImpulseAtPoint({ x: struck.mass() * impact.vx * transfer,
      y: struck.mass() * (impact.vy * transfer + .3) }, { x: impact.x, y: impact.y }, true);
  }

  crush(part: RagdollPartName, impact: RagdollImpact): void {
    if (!this.hasPart(part)) return;
    this.activateDynamics();
    this.burstPart(part, impact, 'crush');
  }

  laser(part: RagdollPartName, impact: RagdollImpact): void {
    if (!this.hasPart(part)) return;
    this.activateDynamics();
    this.burstPart(part, impact, 'laser');
  }

  blast(impact: RagdollImpact): void {
    this.activateDynamics();
    const forward = Math.cos(impact.angle);
    for (const [index, part] of RAGDOLL_PARTS.entries()) {
      if (!this.hasPart(part)) continue;
      const { x, y } = this.bodies[part].translation();
      const dx = x - impact.x, dy = y - impact.y;
      const angle = Math.hypot(dx, dy) > .05 ? Math.atan2(dy, dx) : index * 2.4;
      this.burstPart(part, { x, y, angle,
        vx: forward * 5 + Math.cos(angle) * 7, vy: 5 + Math.sin(angle) * 6 }, 'rocket');
    }
  }

  private burstPart(part: RagdollPartName, impact: RagdollImpact,
    kind: Exclude<RagdollPartImpact['kind'], 'shot'>): void {
    this.burstParts.add(part);
    this.debrisBoundsDirty = true;
    for (let index = this.joints.length - 1; index >= 0; index--) {
      const { parent, child, joint } = this.joints[index];
      if (parent !== part && child !== part) continue;
      this.world.removeImpulseJoint(joint, true);
      this.joints.splice(index, 1);
    }
    this.bodies[part].setEnabled(false);
    this.recordPartImpact(part, impact, kind);
  }

  private recordPartImpact(part: RagdollPartName, impact: RagdollImpact, kind: RagdollPartImpact['kind']): void {
    this.partImpacts.push({ ...impact, part, kind, serial: ++this.partImpactSerial, time: this.hitAge });
    if (this.partImpacts.length > 32) this.partImpacts.shift();
  }

  private updateDebrisBounds(): void {
    const bounds = this.debrisBounds;
    bounds.left = bounds.bottom = Infinity;
    bounds.right = bounds.top = -Infinity;
    for (const name of RAGDOLL_PARTS) {
      if (!this.hasPart(name)) continue;
      const { x, y } = this.previous[name];
      const { halfHeight, radius } = RAGDOLL_PART_SHAPES[name];
      const extent = halfHeight + radius;
      bounds.left = Math.min(bounds.left, x - extent);
      bounds.right = Math.max(bounds.right, x + extent);
      bounds.bottom = Math.min(bounds.bottom, y - extent);
      bounds.top = Math.max(bounds.top, y + extent);
    }
    this.debrisBoundsDirty = false;
  }

  /** Checks the poses captured by beforeStep, before Rapier moves the bodies. */
  debrisContact(fromX: number, fromY: number, toX: number, toY: number, radius: number): RagdollPartName | null {
    if (this.tossVelocity) return null;
    if (this.debrisBoundsDirty) this.updateDebrisBounds();
    const { left, right, bottom, top } = this.debrisBounds;
    if (Math.max(fromX, toX) + radius < left || Math.min(fromX, toX) - radius > right ||
        Math.max(fromY, toY) + radius < bottom || Math.min(fromY, toY) - radius > top) return null;

    const stepX = toX - fromX, stepY = toY - fromY;
    const distance = Math.hypot(stepX, stepY);
    const samples = Math.max(1, Math.min(5, Math.ceil(distance / .06)));
    for (let sample = 1; sample <= samples; sample++) {
      const alpha = sample / samples;
      const x = fromX + stepX * alpha;
      const y = fromY + stepY * alpha;
      for (const name of RAGDOLL_PARTS) {
        if (!this.hasPart(name)) continue;
        const pose = this.previous[name];
        const dx = x - pose.x, dy = y - pose.y;
        const shape = RAGDOLL_PART_SHAPES[name];
        const reach = shape.radius + radius;
        const extent = shape.halfHeight + reach;
        if (Math.abs(dx) > extent || Math.abs(dy) > extent) continue;
        const cos = Math.cos(pose.angle), sin = Math.sin(pose.angle);
        const localX = dx * cos + dy * sin;
        const localY = -dx * sin + dy * cos;
        const nearestY = Math.max(-shape.halfHeight, Math.min(shape.halfHeight, localY));
        if (localX * localX + (localY - nearestY) ** 2 <= reach * reach) return name;
      }
    }
    return null;
  }

  /** Detect the strongest downward part contact, including the first slam. */
  groundImpact(surface: { hasRoad(x: number): boolean; height(x: number): number }):
    Omit<RagdollGroundEvent, 'serial' | 'age'> | null {
    if (!this.hit || this.tossVelocity || this.groundImpactCooldown > 0) return null;
    let strongest: { x: number; y: number; speed: number } | null = null;
    for (const name of RAGDOLL_PARTS) {
      if (!this.hasPart(name)) continue;
      const speed = this.downwardSpeed[name];
      if (speed < 3.2) continue;
      const body = this.bodies[name];
      const position = body.translation();
      if (!surface.hasRoad(position.x)) continue;
      const shape = RAGDOLL_PART_SHAPES[name];
      const floor = surface.height(position.x);
      const bottom = position.y - Math.abs(Math.cos(body.rotation())) * shape.halfHeight - shape.radius;
      if (bottom > floor + .16) continue;
      // A part that has already passed through the surface (for example when
      // falling into or below a gap) is not a landing and must not emit dust.
      if (bottom < floor - .24) continue;
      if (!strongest || speed > strongest.speed) strongest = { x: position.x, y: floor, speed };
    }
    if (!strongest) return null;
    this.groundImpactCooldown = .2;
    return { ...strongest, hard: strongest.speed >= 9 };
  }

  snapshot(alpha: number): RagdollSnapshot {
    const parts = {} as Record<RagdollPartName, BodyPose>;
    if (this.tossVelocity) {
      const age = Math.min(TOSS_LIFETIME, this.previousTossAge + (this.hitAge - this.previousTossAge) * alpha);
      const dx = this.tossVelocity.x * age;
      const dy = this.tossVelocity.y * age - 6 * age ** 2;
      for (const name of RAGDOLL_PARTS) {
        const pose = this.previous[name];
        parts[name] = { x: pose.x + dx, y: pose.y + dy, angle: pose.angle };
      }
      return { id: this.spec.id, outfit: this.spec.outfit, hit: true, hitAge: age,
        opacity: Math.min(1, (TOSS_LIFETIME - age) / .4), parts, burstParts: [...this.burstParts], partImpacts: [] };
    }
    for (const name of RAGDOLL_PARTS) {
      const before = this.previous[name];
      const body = this.bodies[name];
      const now = body.translation();
      const angle = body.rotation();
      parts[name] = { x: before.x + (now.x - before.x) * alpha,
        y: before.y + (now.y - before.y) * alpha,
        angle: before.angle + Math.atan2(Math.sin(angle - before.angle), Math.cos(angle - before.angle)) * alpha };
    }
    return { id: this.spec.id, outfit: this.spec.outfit, hit: this.hit, hitAge: this.hitAge,
      parts, burstParts: [...this.burstParts], partImpacts: this.partImpacts.slice() };
  }

  dispose(): void { for (const name of RAGDOLL_PARTS) this.world.removeRigidBody(this.bodies[name]); }
}
