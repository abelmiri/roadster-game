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
  alienFeatures: THREE.Mesh[];
  fadeMaterials?: Map<THREE.Material, THREE.Material>;
}

interface BloodParticle {
  age: number; lifetime: number; x: number; y: number; vx: number; vy: number;
  size: number; angle: number; stretch: number; smoke: boolean; color: THREE.Color;
  bleedAt: number;
}

const BLOOD_CAPACITY = 384;
const bloodColor = new THREE.Color('#c51e35');
const smokeColor = new THREE.Color('#19171b');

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
    ({ age: 1, lifetime: 0, x: 0, y: 0, vx: 0, vy: 0, size: 0, angle: 0,
      stretch: 1, smoke: false, color: bloodColor, bleedAt: Infinity }));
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
    const alienFeatures: THREE.Mesh[] = [];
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
    const view: RagdollView = { group, parts, flash, partImpactSerial: 0, outfit, alienFeatures };
    this.views.set(id, view);
    return view;
  }

  /** Switches new and currently visible figures between civilians and spacesuited astronauts. */
  setMoon(isMoon: boolean): void {
    if (isMoon === this.isMoon) return;
    this.isMoon = isMoon;
    for (const view of this.views.values()) {
      for (const name of RAGDOLL_PARTS) {
        const material = this.materialFor(name, view.outfit);
        view.parts[name].material = view.fadeMaterials ? this.fadeMaterial(view.fadeMaterials, material) : material;
      }
      for (const feature of view.alienFeatures) feature.visible = isMoon;
    }
  }

  private fadeMaterial(materials: Map<THREE.Material, THREE.Material>, source: THREE.Material): THREE.Material {
    let material = materials.get(source);
    if (!material) {
      material = source.clone();
      material.transparent = true;
      material.depthWrite = false;
      materials.set(source, material);
    }
    return material;
  }

  private fade(view: RagdollView, opacity: number): void {
    if (!view.fadeMaterials) {
      const materials = view.fadeMaterials = new Map();
      for (const name of RAGDOLL_PARTS) {
        view.parts[name].material = this.fadeMaterial(materials, this.materialFor(name, view.outfit));
      }
      for (const feature of view.alienFeatures) {
        feature.material = this.fadeMaterial(materials, feature.material as THREE.Material);
      }
    }
    for (const material of view.fadeMaterials.values()) material.opacity = opacity;
  }

  private clearFade(view: RagdollView): void {
    if (!view.fadeMaterials) return;
    for (const material of view.fadeMaterials.values()) material.dispose();
    view.fadeMaterials = undefined;
  }

  private takeParticle(x: number, y: number): BloodParticle {
    const particle = this.bloodParticles[this.bloodCursor];
    this.bloodCursor = (this.bloodCursor + 1) % BLOOD_CAPACITY;
    particle.age = 0;
    particle.x = x;
    particle.y = y;
    particle.stretch = 1;
    particle.smoke = false;
    particle.bleedAt = Infinity;
    particle.color = bloodColor;
    return particle;
  }

  private emitImpact(impact: RagdollPartImpact, outfit: number): void {
    const burst = impact.kind !== 'shot';
    const crush = impact.kind === 'crush';
    const rocket = impact.kind === 'rocket';
    const direction = crush ? Math.PI / 2 : impact.angle + Math.PI;
    const count = rocket ? 12 : burst ? 32 : 12;
    const spread = crush ? Math.PI : burst ? Math.PI * 2 : 1.75;
    const fragmentColor = this.materialFor(impact.part, outfit).color;
    for (let index = 0; index < count; index++) {
      const particle = this.takeParticle(impact.x, impact.y);
      const angle = direction + ((index + .5) / count - .5) * spread;
      const variation = ((index * 37 + impact.serial * 19) % 17) / 17;
      const speed = burst ? 3.7 + variation * 5 : 2.8 + variation * 3.7;
      const fragment = burst && (rocket ? index === 0 : index % 6 === 0);
      particle.lifetime = burst ? .74 : .58;
      particle.vx = Math.cos(angle) * speed + THREE.MathUtils.clamp(impact.vx * (crush ? .07 : -.035), -3, 3);
      particle.vy = Math.sin(angle) * speed + (burst ? 1.3 : -impact.vy * .025);
      particle.size = (fragment ? .095 : burst ? .048 : .035) + (index % 4) * .009;
      particle.angle = angle;
      if (fragment) {
        particle.stretch = .6;
        particle.color = fragmentColor;
        if (index === 0) particle.bleedAt = .07;
        if (rocket) {
          const { radius, halfHeight } = RAGDOLL_PART_SHAPES[impact.part];
          particle.vx = impact.vx;
          particle.vy = impact.vy;
          particle.size = radius;
          particle.stretch = (halfHeight + radius) / radius;
        }
      }
    }

    if (impact.kind !== 'laser') return;
    for (let index = 0; index < 9; index++) {
      const particle = this.takeParticle(impact.x, impact.y);
      particle.lifetime = .65 + index * .035;
      particle.vx = (index - 4) * .24;
      particle.vy = .9 + index * .18;
      particle.size = .12 + (index % 3) * .04;
      particle.angle = index;
      particle.smoke = true;
      particle.color = smokeColor;
    }
  }

  private emitBloodTrails(dt: number): void {
    if (!dt) return;
    for (const fragment of this.bloodParticles) {
      if (fragment.age + dt < fragment.bleedAt || fragment.age >= fragment.lifetime) continue;
      fragment.bleedAt = fragment.bleedAt < .32 ? fragment.bleedAt + .09 : Infinity;
      const { x, y, vx, vy } = fragment;
      for (let index = -1; index <= 1; index++) {
        const drop = this.takeParticle(x, y);
        drop.lifetime = .30;
        drop.vx = vx * .35 + index * 1.6;
        drop.vy = vy * .35 + 1.2 - Math.abs(index) * .8;
        drop.angle = 0;
        drop.size = .045;
      }
    }
  }

  update(states: readonly RagdollSnapshot[], delta = 1 / 60): void {
    this.visibleIds.clear();
    let newBlood = false;
    for (const state of states) {
      this.visibleIds.add(state.id);
      const view = this.views.get(state.id) ?? this.create(state.id, state.outfit);
      view.group.visible = state.opacity !== 0;
      if (!view.group.visible) continue;
      if (state.opacity !== undefined && state.opacity < 1) this.fade(view, state.opacity);
      if (state.opacity === undefined && view.fadeMaterials) {
        this.clearFade(view);
        view.partImpactSerial = 0;
        for (const name of RAGDOLL_PARTS) view.parts[name].material = this.materialFor(name, view.outfit);
        for (const [index, feature] of view.alienFeatures.entries()) {
          feature.material = index < 2 ? this.hornMaterial : this.eyeMaterial;
        }
      }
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
      view.flash.visible = state.opacity === undefined && flashAge < .35;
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
      this.clearFade(view);
      view.group.removeFromParent();
      this.views.delete(id);
    }
    const dt = Math.min(Math.max(delta, 0), .06);
    if (!newBlood && (!dt || !this.blood.count)) return;
    this.emitBloodTrails(dt);
    const drag = Math.exp(-2 * dt);
    let bloodCount = 0;
    for (const particle of this.bloodParticles) {
      if (particle.age >= particle.lifetime) continue;
      particle.age += dt;
      if (particle.age >= particle.lifetime) continue;
      particle.vy += (particle.smoke ? .7 : -9) * dt;
      particle.x += particle.vx * dt; particle.y += particle.vy * dt;
      particle.vx *= drag;
      const progress = particle.age / particle.lifetime;
      const size = particle.size * (particle.smoke ? (1 + 3 * progress) * (1 - progress ** 4) : 1 - progress);
      this.transform.position.set(particle.x, particle.y, 1.68);
      this.transform.rotation.z = particle.angle + particle.age * 8;
      this.transform.scale.set(size, size * particle.stretch, size);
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
