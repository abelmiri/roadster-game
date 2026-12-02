import * as THREE from 'three';
import type { RagdollPartImpact, RagdollSnapshot } from './ragdoll';
import { RAGDOLL_PARTS, RAGDOLL_PART_SHAPES, type RagdollPartName } from './ragdollParts';
import { RAGDOLL_OUTFIT_COUNT } from './track';
import { uploadActiveInstances } from './activeInstances';

interface RagdollView {
  group: THREE.Group;
  parts: Record<RagdollPartName, THREE.Mesh>;
  flash: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  partImpactSerial: number;
  outfit: number;
  alienFeatures: THREE.Object3D[];
}

interface BloodParticle {
  age: number; lifetime: number; x: number; y: number; vx: number; vy: number;
  size: number; angle: number; fragment: boolean; color: THREE.Color;
}

const BLOOD_CAPACITY = 384;
const bloodColor = new THREE.Color('#c51e35');

function capsuleGeometry(name: RagdollPartName, segments: number): THREE.CapsuleGeometry {
  const { radius, halfHeight } = RAGDOLL_PART_SHAPES[name];
  return new THREE.CapsuleGeometry(radius, 2 * halfHeight, 5, segments);
}

/** Simple readable mannequin pieces follow the articulated Rapier bodies. */
export class RagdollVisuals {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, RagdollView>();
  private readonly visibleIds = new Set<number>();
  private readonly torso = capsuleGeometry('torso', 10);
  private readonly head = new THREE.SphereGeometry(RAGDOLL_PART_SHAPES.head.radius, 12, 8);
  private readonly upperArm = capsuleGeometry('leftUpperArm', 8);
  private readonly forearm = capsuleGeometry('leftForearm', 8);
  private readonly thigh = capsuleGeometry('leftThigh', 8);
  private readonly shin = capsuleGeometry('leftShin', 8);
  private readonly shirts = ['#e1aa62', '#4f9fc1', '#b45c76', '#8fb65a']
    .map(color => new THREE.MeshStandardMaterial({ color, roughness: .86 }));
  private readonly skin = new THREE.MeshStandardMaterial({ color: '#f3c9a8', roughness: .9 });
  private readonly pants = new THREE.MeshStandardMaterial({ color: '#526a85', roughness: .93 });
  private readonly lowerPants = new THREE.MeshStandardMaterial({ color: '#40566f', roughness: .93 });
  /** Spacesuits: one solid colour per outfit, no separate skin tone or clothing split. */
  private readonly suits = ['#e7e6e2', '#d9512c', '#2f6fb0', '#c7c4bb']
    .map(color => new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .1 }));
  private isMoon = false;
  /** Little horns and eyes that mark the moon map's figures as aliens, not plain astronauts. */
  private readonly hornGeometry = new THREE.ConeGeometry(.028, .22, 8);
  private readonly hornMaterial = new THREE.MeshStandardMaterial({ color: '#f5f3f0', roughness: .7 });
  private readonly eyeGeometry = new THREE.SphereGeometry(.045, 10, 8);
  private readonly eyeMaterial = new THREE.MeshBasicMaterial({ color: '#0d1013' });
  private readonly flashGeometry = new THREE.RingGeometry(.37, .46, 24);
  private readonly bloodGeometry = new THREE.SphereGeometry(1, 5, 4);
  private readonly bloodMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: .95,
    depthWrite: false });
  private readonly blood = new THREE.InstancedMesh(this.bloodGeometry, this.bloodMaterial, BLOOD_CAPACITY);
  private readonly bloodParticles: BloodParticle[] = Array.from({ length: BLOOD_CAPACITY }, () =>
    ({ age: 1, lifetime: 0, x: 0, y: 0, vx: 0, vy: 0, size: 0, angle: 0, fragment: false, color: bloodColor }));
  private bloodCursor = 0;
  private readonly transform = new THREE.Object3D();

  constructor() {
    this.blood.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blood.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BLOOD_CAPACITY * 3), 3)
      .setUsage(THREE.DynamicDrawUsage);
    this.blood.name = 'ragdoll-blood';
    this.blood.frustumCulled = false;
    this.blood.renderOrder = 4;
    this.blood.count = 0;
  }

  private materialFor(name: RagdollPartName, outfit: number): THREE.MeshStandardMaterial {
    if (this.isMoon) return this.suits[outfit % RAGDOLL_OUTFIT_COUNT];
    return name === 'torso' || name.endsWith('UpperArm') ? this.shirts[outfit % RAGDOLL_OUTFIT_COUNT]
      : name.endsWith('Thigh') ? this.pants : name.endsWith('Shin') ? this.lowerPants : this.skin;
  }

  private create(id: number, outfit: number): RagdollView {
    const group = new THREE.Group();
    group.name = `ragdoll-${id}`;
    const parts = {} as Record<RagdollPartName, THREE.Mesh>;
    for (const name of RAGDOLL_PARTS) {
      const geometry = name === 'torso' ? this.torso : name === 'head' ? this.head
        : name.endsWith('UpperArm') ? this.upperArm : name.endsWith('Forearm') ? this.forearm
          : name.endsWith('Thigh') ? this.thigh : this.shin;
      const mesh = new THREE.Mesh(geometry, this.materialFor(name, outfit));
      mesh.name = name;
      mesh.position.z = 1.22;
      group.add(mesh);
      parts[name] = mesh;
    }
    const alienFeatures: THREE.Object3D[] = [];
    const leftHorn = new THREE.Mesh(this.hornGeometry, this.hornMaterial);
    leftHorn.position.set(-.08, .22, .03);
    const rightHorn = new THREE.Mesh(this.hornGeometry, this.hornMaterial);
    rightHorn.position.set(.08, .22, .03);
    const leftEye = new THREE.Mesh(this.eyeGeometry, this.eyeMaterial);
    leftEye.position.set(-.08, .02, .17);
    const rightEye = new THREE.Mesh(this.eyeGeometry, this.eyeMaterial);
    rightEye.position.set(.08, .02, .17);
    alienFeatures.push(leftHorn, rightHorn, leftEye, rightEye);
    for (const feature of alienFeatures) { feature.visible = this.isMoon; parts.head.add(feature); }
    const flash = new THREE.Mesh(this.flashGeometry,
      new THREE.MeshBasicMaterial({ color: '#fff0a7', transparent: true, depthWrite: false }));
    flash.visible = false;
    flash.position.z = 1.5;
    group.add(flash);
    this.group.add(group);
    const view = { group, parts, flash, partImpactSerial: 0, outfit, alienFeatures };
    this.views.set(id, view);
    return view;
  }

  /** Switches new and currently visible figures between civilians and spacesuited astronauts. */
  setMoon(isMoon: boolean): void {
    if (isMoon === this.isMoon) return;
    this.isMoon = isMoon;
    for (const view of this.views.values()) {
      for (const name of RAGDOLL_PARTS) view.parts[name].material = this.materialFor(name, view.outfit);
      for (const feature of view.alienFeatures) feature.visible = isMoon;
    }
  }

  private emitImpact(impact: RagdollPartImpact, outfit: number): void {
    const burst = impact.kind !== 'shot';
    const crush = impact.kind === 'crush';
    const direction = crush ? Math.PI / 2 : impact.angle + Math.PI;
    const count = burst ? 38 : 14;
    const spread = crush ? Math.PI : burst ? Math.PI * 2 : 1.75;
    const fragmentColor = this.materialFor(impact.part, outfit).color;
    for (let index = 0; index < count; index++) {
      const particle = this.bloodParticles[this.bloodCursor];
      this.bloodCursor = (this.bloodCursor + 1) % this.bloodParticles.length;
      const angle = direction + ((index + .5) / count - .5) * spread;
      const variation = ((index * 37 + impact.serial * 19) % 17) / 17;
      const speed = burst ? 3.7 + variation * 5 : 2.8 + variation * 3.7;
      const fragment = burst && index % 6 === 0;
      particle.age = 0;
      particle.lifetime = burst ? .74 : .58;
      particle.x = impact.x;
      particle.y = impact.y;
      particle.vx = Math.cos(angle) * speed + THREE.MathUtils.clamp(impact.vx * (crush ? .07 : -.035), -3, 3);
      particle.vy = Math.sin(angle) * speed + (burst ? 1.3 : -impact.vy * .025);
      particle.size = (fragment ? .095 : burst ? .048 : .035) + (index % 4) * .009;
      particle.angle = angle;
      particle.fragment = fragment;
      particle.color = fragment ? fragmentColor : bloodColor;
    }
  }

  update(states: readonly RagdollSnapshot[], delta = 1 / 60): void {
    this.visibleIds.clear();
    let newBlood = false;
    for (const state of states) {
      this.visibleIds.add(state.id);
      const view = this.views.get(state.id) ?? this.create(state.id, state.outfit);
      for (const name of RAGDOLL_PARTS) {
        const pose = state.parts[name];
        const mesh = view.parts[name];
        mesh.visible = !state.burstParts?.includes(name);
        mesh.position.set(pose.x, pose.y, 1.22);
        mesh.rotation.z = pose.angle;
      }
      const flashAge = state.hit ? state.hitAge : Infinity;
      for (const impact of state.partImpacts ?? []) {
        if (impact.serial <= view.partImpactSerial) continue;
        view.partImpactSerial = impact.serial;
        this.emitImpact(impact, view.outfit);
        newBlood = true;
      }
      view.flash.visible = flashAge < .35;
      if (view.flash.visible) {
        const torso = state.parts.torso;
        view.flash.position.set(torso.x, torso.y, 1.5);
        view.flash.scale.setScalar(1 + flashAge * 3);
        view.flash.material.opacity = 1 - flashAge / .35;
      }
    }
    for (const [id, view] of this.views) {
      if (this.visibleIds.has(id)) continue;
      view.flash.material.dispose();
      view.group.removeFromParent();
      this.views.delete(id);
    }
    const dt = Math.min(Math.max(delta, 0), .06);
    if (!newBlood && (!dt || !this.blood.count)) return;
    const drag = Math.exp(-2 * dt);
    let bloodCount = 0;
    for (const particle of this.bloodParticles) {
      if (particle.age >= particle.lifetime) continue;
      particle.age += dt;
      if (particle.age >= particle.lifetime) continue;
      particle.vy -= 9 * dt;
      particle.x += particle.vx * dt; particle.y += particle.vy * dt;
      particle.vx *= drag;
      const size = particle.size * (1 - particle.age / particle.lifetime);
      this.transform.position.set(particle.x, particle.y, 1.68);
      this.transform.rotation.z = particle.angle + particle.age * 8;
      this.transform.scale.set(size, particle.fragment ? size * .6 : size, size);
      this.transform.updateMatrix();
      this.blood.setColorAt(bloodCount, particle.color);
      this.blood.setMatrixAt(bloodCount++, this.transform.matrix);
    }
    this.blood.count = bloodCount;
    if (bloodCount) {
      if (!this.blood.parent) this.group.add(this.blood);
      uploadActiveInstances(this.blood.instanceMatrix, bloodCount);
      uploadActiveInstances(this.blood.instanceColor!, bloodCount);
    } else this.blood.removeFromParent();
  }

  dispose(): void {
    this.update([]);
    for (const geometry of [this.torso, this.head, this.upperArm, this.forearm, this.thigh, this.shin,
      this.hornGeometry, this.eyeGeometry, this.flashGeometry]) geometry.dispose();
    for (const material of [...this.shirts, ...this.suits, this.skin, this.pants, this.lowerPants,
      this.hornMaterial, this.eyeMaterial]) material.dispose();
    this.blood.dispose(); this.bloodGeometry.dispose(); this.bloodMaterial.dispose();
    this.group.removeFromParent();
  }
}
