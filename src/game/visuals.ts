import * as THREE from 'three';
import type { BodyPose, GamePhysics, GameSnapshot } from './physics';
import type { RoomPlayer } from '../lan/protocol';
import { getDistrict, hash, roadHeight, loopsBetween, loopGeometry, rampsBetween, type LoopSpec, type HazardKind, type TrackChunk } from './track';
import { sprungBodyPose } from './vehicle';
import { createRoadsterWheel } from './roadsterModel';
import { createVehicleBody } from './vehicleModels';
import { carModel, type CarModelId } from './carModels';
import { WEAPON_MOUNT } from './weapons';
import { CarSmoke } from './smoke';
import { CarBodyDamage } from './carBodyDamage';
import { CarArmorVisual } from './carArmor';
import { CityBuildings } from './cityBuildings';
import { ObstacleDebris } from './obstacleDebris';
import { ImpactSparks } from './impactSparks';
import { ImpactCamera, VIEW_HALF_HEIGHT, CAMERA_LOOK_AHEAD } from './impactCamera';
import { DrivingCamera } from './drivingCamera';
import { createRampBooster } from './rampBooster';
import { createTerrainMaterial, createMoonTerrainMaterial, createTerrainGeometry, createRoadCapGeometry, createRoadCapMaterial, createRoadGlowGeometry } from './terrain';
import { StartDepot } from './startDepot';
import { BackdropBlur } from './backdropBlur';
import { SlowMotionEffect } from './slowMotionEffect';
import { PoliceVisual } from './policeVisual';
import { carVisibleDuringProtection } from './damage';
import { CombatVisual, WeaponVisual } from './weaponVisual';
import { MagneticShield, RandomBoxVisuals } from './powerVisuals';
import { RagdollVisuals } from './ragdollVisuals';
import { RagdollGroundEffects } from './ragdollGroundEffects';
import { HealthHitPopups } from './healthHitPopups';
import { HazardHalos } from './hazardHalos';

interface Theme {
  sky: string; haze: string; far: string; middle: string; near: string;
  road: string; roadSide: string; stripe: string; light: string;
}

const THEMES: Theme[] = [
  { sky: '#f8d5bc', haze: '#f7bda9', far: '#bdafba', middle: '#798ba1', near: '#465a76', road: '#263447', roadSide: '#192637', stripe: '#f8c7a0', light: '#fff0c4' },
  { sky: '#a8d7cf', haze: '#80c8bf', far: '#80b5ba', middle: '#4f8499', near: '#2d5c74', road: '#203749', roadSide: '#122b3b', stripe: '#c8eee0', light: '#e1fff7' },
  { sky: '#18233f', haze: '#34416b', far: '#374368', middle: '#253755', near: '#172841', road: '#172338', roadSide: '#101a2b', stripe: '#65ddda', light: '#ffb790' },
];

const MOON_THEME: Theme = {
  sky: '#02040c', haze: '#0c1120', far: '#232833', middle: '#1a1e27', near: '#11141c',
  road: '#9a978f', roadSide: '#55524c', stripe: '#dfe6ee', light: '#dfe6ee',
};

const ease = (t: number): number => t * t * (3 - 2 * t);
const THEME_COLORS = THEMES.map(theme => Object.fromEntries(Object.entries(theme).map(([key, value]) =>
  [key, new THREE.Color(value)])) as Record<keyof Theme, THREE.Color>);
const MOON_THEME_COLORS = Object.fromEntries(Object.entries(MOON_THEME).map(([key, value]) =>
  [key, new THREE.Color(value)])) as Record<keyof Theme, THREE.Color>;

export type GameMap = 'earth' | 'moon';

interface ChunkView { group: THREE.Group; hazards: Map<string, THREE.Group> }
interface CityMotion { mesh: THREE.Group; baseX: number; altitude: number; speed: number; phase: number }

function wrapCityMotion(x: number, cameraX: number, margin: number): number {
  const offset = x - cameraX;
  const span = 150;
  if (offset < -margin) return x + Math.ceil((-margin - offset) / span) * span;
  if (offset > margin) return x - Math.ceil((offset - margin) / span) * span;
  return x;
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
}

function disposeGroup(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  group.traverse((child) => {
    if (child instanceof THREE.InstancedMesh) child.dispose();
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) geometries.add(child.geometry);
  });
  for (const geometry of geometries) geometry.dispose();
  group.removeFromParent();
}

function disposeCarBody(group: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  group.traverse(child => {
    if (!(child instanceof THREE.Mesh || child instanceof THREE.Line)) return;
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) materials.add(material);
  });
  disposeGroup(group);
  for (const material of materials) material.dispose();
}

interface RivalCar {
  body: THREE.Group;
  wheels: [THREE.Group, THREE.Group];
  z: number;
  laneHeight: number;
}

function moveRival(view: THREE.Group, pose: BodyPose, z: number, laneHeight: number, fraction: number): void {
  view.position.x = THREE.MathUtils.lerp(view.position.x, pose.x, fraction);
  view.position.y = THREE.MathUtils.lerp(view.position.y, pose.y + laneHeight, fraction);
  view.position.z = z;
  const angle = pose.angle - view.rotation.z;
  view.rotation.z += Math.atan2(Math.sin(angle), Math.cos(angle)) * fraction;
}

export class GameVisuals {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.OrthographicCamera;
  private readonly backdrop = new THREE.Scene();
  private readonly chunks = new Map<number, ChunkView>();
  private readonly hazardHalos = new HazardHalos();
  private readonly traffic: CityMotion[] = [];
  private readonly backgroundDrones: CityMotion[] = [];
  private readonly farMat = new THREE.MeshLambertMaterial({ color: THEMES[0].far, flatShading: true });
  private readonly midMat = new THREE.MeshLambertMaterial({ color: THEMES[0].middle, flatShading: true });
  private readonly nearMat = new THREE.MeshLambertMaterial({ color: THEMES[0].near, flatShading: true });
  private readonly roadMat = new THREE.MeshLambertMaterial({ color: THEMES[0].road, flatShading: true });
  private readonly roadCapMat = createRoadCapMaterial(THEMES[0].road);
  private readonly groundMat = createTerrainMaterial(THEMES[0].road);
  private readonly moonGroundMat = createMoonTerrainMaterial(MOON_THEME.road);
  private readonly roadSideMat = new THREE.MeshLambertMaterial({ color: THEMES[0].roadSide, flatShading: true });
  private readonly lowGroundMat = new THREE.MeshLambertMaterial({ color: THEMES[0].road, flatShading: true });
  private readonly lowRoadCapMat = new THREE.MeshLambertMaterial({ color: THEMES[0].road, vertexColors: true, flatShading: true });
  private readonly terrainMaterials = [this.groundMat, this.roadSideMat];
  private readonly roadCapMaterials = [this.roadCapMat];
  private readonly stripeMat = new THREE.MeshBasicMaterial({ color: THEMES[0].stripe });
  private readonly stripeGlowMat = new THREE.MeshBasicMaterial({
    color: THEMES[0].stripe, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  private readonly edgeGlowMat = new THREE.MeshBasicMaterial({
    color: '#79d5c8', vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  private readonly windowMat = new THREE.MeshBasicMaterial({ color: THEMES[0].light });
  private readonly poleMat = new THREE.MeshLambertMaterial({ color: '#334d62' });
  private readonly lampMat = new THREE.MeshBasicMaterial({ color: '#dffaf0' });
  private readonly edgeMat = new THREE.LineBasicMaterial({ color: '#79d5c8', transparent: true, opacity: 0.72 });
  private readonly hazardMat = new THREE.MeshStandardMaterial({ color: '#23364d', roughness: 0.48, metalness: 0.3, flatShading: true });
  private readonly cyanMat = new THREE.MeshBasicMaterial({ color: '#5cebdc' });
  private readonly coralMat = new THREE.MeshBasicMaterial({ color: '#ff806d' });
  private readonly sunMat = new THREE.MeshBasicMaterial({ color: '#fff4d9', transparent: true });
  private readonly moonMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
  private readonly starMat = new THREE.PointsMaterial({ color: '#e5f5ff', size: 0.07, transparent: true, opacity: 0, sizeAttenuation: false });
  private readonly galaxyMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.78 });
  private readonly earthMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  private readonly clouds: THREE.Mesh[] = [];
  private currentMap: GameMap = 'earth';
  private readonly city = new CityBuildings(this.farMat, this.midMat, this.nearMat, this.windowMat);
  private readonly depot = new StartDepot();
  private readonly skyColor = new THREE.Color();
  private readonly hazeColor = new THREE.Color(THEMES[0].haze);
  private aspect = 1;
  private themeDistance = -1;
  private readonly carGroup = new THREE.Group();
  private carGhost = false;
  private readonly ghostBase = new Map<THREE.Material, { opacity: number; transparent: boolean; depthWrite: boolean }>();
  private carBody = createVehicleBody('roadster');
  private bodyDamage = new CarBodyDamage(this.carBody);
  private vehicle: CarModelId = 'roadster';
  private paint = 'white';
  private readonly armor = new CarArmorVisual();
  private readonly wheelGroups: [THREE.Group, THREE.Group];
  private readonly rivals = new Map<number, RivalCar>();
  private readonly fanGlow: THREE.Mesh;
  private readonly smoke = new CarSmoke();
  private readonly debris = new ObstacleDebris();
  private readonly sparks = new ImpactSparks();
  private readonly blur = new BackdropBlur();
  private readonly police = new PoliceVisual();
  private readonly policeWreck = new PoliceVisual(true);
  private readonly policeSmoke = new CarSmoke();
  private readonly impactCamera = new ImpactCamera();
  private readonly drivingCamera = new DrivingCamera();
  private readonly weapon = new WeaponVisual();
  private readonly combat = new CombatVisual();
  private readonly shield = new MagneticShield();
  private readonly randomBoxes = new RandomBoxVisuals();
  private readonly ragdolls = new RagdollVisuals();
  private readonly ragdollGroundEffects = new RagdollGroundEffects();
  private readonly healthHitPopups = new HealthHitPopups();
  private readonly loops = new Map<number, THREE.Group>();
  private viewHeight = VIEW_HALF_HEIGHT;
  private sun!: THREE.Mesh;
  private moon!: THREE.Mesh;
  private stars!: THREE.Points;
  private galaxy!: THREE.Mesh;
  private earth!: THREE.Mesh;
  private cameraX = 4;
  private cameraY = 2.3;
  private cameraResetPending = false;
  private spectatedPlayerId?: number;
  private elapsed = 0;
  private policeTime = 0;
  private lowGraphics = false;
  private readonly normalRenderQuality = { level: 0, dropFps: 45, recoverFps: 48.5 };
  private readonly lowRenderQuality = { level: 0, dropFps: 52, recoverFps: 56 };
  private measuredFrames = 0;
  private measuredTime = 0;
  private fastWindows = 0;
  private resizePending = true;
  private renderWidth = 0;
  private renderHeight = 0;
  private readonly mobileGpu = window.matchMedia('(pointer: coarse)').matches;
  private readonly slowMotion = new SlowMotionEffect(this.mobileGpu ? .7 : .8);

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(THEMES[0].sky);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.host.appendChild(this.renderer.domElement);

    this.camera = new THREE.OrthographicCamera(-16, 16, VIEW_HALF_HEIGHT, -VIEW_HALF_HEIGHT, 0.1, 120);
    this.camera.position.set(this.cameraX, this.cameraY, 36);
    this.camera.lookAt(this.cameraX, this.cameraY, 0);
    const ambient = new THREE.HemisphereLight(0xffffff, 0x536177, 2.3);
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(-8, 14, 22);
    this.scene.add(ambient, light);
    this.backdrop.add(ambient.clone(), light.clone());

    this.createSky();
    this.backdrop.add(this.city.group);
    this.createCityMotion();
    this.carBody.position.z = 0;
    this.carGroup.add(this.carBody, this.weapon.group, this.armor.attached, this.shield.group);
    this.scene.add(this.armor.debris);
    this.wheelGroups = [createRoadsterWheel(), createRoadsterWheel()];
    this.scene.add(this.carGroup, ...this.wheelGroups, this.smoke.mesh, this.debris.mesh, this.sparks.mesh,
      this.police.group, this.policeWreck.group, this.policeSmoke.mesh, this.combat.group, this.depot.group,
      this.randomBoxes.group, this.ragdolls.group, this.ragdollGroundEffects.dust, this.ragdollGroundEffects.drops);
    this.scene.add(this.healthHitPopups.group);
    this.scene.add(this.hazardHalos.group);
    this.fanGlow = box(1.8, 0.07, 0.55, new THREE.MeshBasicMaterial({ color: '#58f4dd', transparent: true, opacity: 0.8 }));
    this.fanGlow.position.set(0, -0.48, 0.08);
    this.fanGlow.visible = false;
    this.carGroup.add(this.fanGlow);
    window.addEventListener('resize', this.requestResize);
  }

  private createSky(): void {
    const disc = new THREE.CircleGeometry(1.45, 48);
    this.sun = new THREE.Mesh(disc, this.sunMat);
    this.sun.position.z = -29;
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(1.15, 64), this.moonMat);
    this.moon.position.z = -28;
    this.moonMat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vMoonUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMoonUv = position.xy / 1.15;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vMoonUv;
        float moonCrater(vec2 p, vec2 center, float radius) {
          float d = length((p - center) / radius);
          float basin = 1.0 - smoothstep(0.36, 0.92, d);
          float rim = smoothstep(0.68, 0.83, d) * (1.0 - smoothstep(0.96, 1.13, d));
          return rim * 0.15 - basin * 0.18;
        }`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = vMoonUv;
          float r2 = dot(p, p);
          vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - r2)));
          float maria = 0.0;
          maria += 0.23 * exp(-dot((p - vec2(-0.33, 0.20)) * vec2(2.1, 3.3),
                                   (p - vec2(-0.33, 0.20)) * vec2(2.1, 3.3)));
          maria += 0.19 * exp(-dot((p - vec2(0.19, 0.32)) * vec2(3.2, 2.5),
                                   (p - vec2(0.19, 0.32)) * vec2(3.2, 2.5)));
          maria += 0.16 * exp(-dot((p - vec2(0.11, -0.25)) * vec2(2.6, 3.5),
                                   (p - vec2(0.11, -0.25)) * vec2(2.6, 3.5)));
          float detail = sin(p.x * 27.0 + sin(p.y * 13.0) * 1.8)
                       * sin(p.y * 23.0 - p.x * 7.0) * 0.025;
          float craters = 0.0;
          for (int i = 0; i < 20; i++) {
            float seed = float(i);
            vec2 center = vec2(sin(seed * 16.7 + 0.4), sin(seed * 39.1 + 2.1)) * 0.78;
            float radius = 0.055 + 0.105 * fract(sin(seed * 71.3 + 4.2) * 43758.5);
            craters += moonCrater(p, center, radius);
          }
          float light = 0.48 + 0.52 * max(0.0, dot(normal, normalize(vec3(-0.45, 0.48, 0.78))));
          float tone = clamp(0.77 - maria + detail + craters, 0.34, 0.96) * light;
          diffuseColor.rgb = vec3(tone * 0.96, tone * 0.98, tone * 1.04);
          diffuseColor.a *= 1.0 - smoothstep(0.975, 1.0, sqrt(r2));
        }`);
    };
    this.moonMat.customProgramCacheKey = () => 'roadster-earth-sky-moon-v1';
    this.backdrop.add(this.sun, this.moon);

    // Keep the sky in camera space so altitude and zoom cannot reveal its edges.
    const positions: number[] = [];
    for (let i = 0; i < 260; i++) {
      positions.push((hash(i + 400) - 0.5) * 2.4, (hash(i + 1000) - 0.5) * 2.4, -27);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.stars = new THREE.Points(geometry, this.starMat);
    this.backdrop.add(this.stars);

    this.galaxy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.galaxyMat);
    this.galaxy.position.z = -32;
    this.galaxy.visible = false;
    this.backdrop.add(this.galaxy);

    const cloudMat = new THREE.MeshBasicMaterial({ color: '#fff4e4', transparent: true, opacity: 0.25, depthWrite: false });
    for (let i = 0; i < 10; i++) {
      const cloud = new THREE.Mesh(new THREE.CircleGeometry(1, 20), cloudMat);
      cloud.scale.set(1.7 + hash(i + 21) * 2.2, 0.23 + hash(i + 35) * 0.14, 1);
      cloud.position.set((hash(i + 18) - 0.5) * 95, 5.4 + hash(i + 37) * 5.8, -25);
      this.backdrop.add(cloud);
      this.clouds.push(cloud);
    }

    this.earth = new THREE.Mesh(new THREE.CircleGeometry(4.6, 64), this.earthMat);
    this.earth.position.set(10, 9, -31);
    this.earth.rotation.z = 0.4;
    this.earthMat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vEarthUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEarthUv = position.xy / 4.6;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vEarthUv;
        float earthPattern(vec2 p) {
          vec2 q = p + 0.18 * vec2(sin(p.y * 2.7 + p.x), cos(p.x * 2.3 - p.y));
          return 0.5 + 0.20 * sin(q.x * 1.9 + sin(q.y * 2.8) * 1.2)
                     + 0.14 * sin(q.y * 2.4 - q.x * 1.1)
                     + 0.08 * sin(dot(q, vec2(3.7, 1.6)) + sin(q.x * 2.1));
        }`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = vEarthUv;
          float r = length(p);
          vec3 ocean = vec3(0.07, 0.22, 0.52);
          vec3 shallow = vec3(0.14, 0.4, 0.6);
          vec3 land = vec3(0.22, 0.42, 0.2);
          vec3 desert = vec3(0.56, 0.47, 0.28);
          vec3 ice = vec3(0.92, 0.95, 0.98);
          float continents = earthPattern(p * 2.4 + vec2(1.3, -0.7));
          vec3 surface = mix(ocean, shallow, smoothstep(0.40, 0.49, continents));
          surface = mix(surface, land, smoothstep(0.51, 0.57, continents));
          surface = mix(surface, desert, smoothstep(0.69, 0.77, continents));
          surface = mix(surface, ice, smoothstep(0.82, 0.9, abs(p.y)));
          float cloudBands = sin(p.y * 18.0 + sin(p.x * 8.0) * 1.2 + p.x * 5.0);
          float clouds = smoothstep(0.44, 0.87, cloudBands) * (0.55 + 0.45 * sin(p.x * 11.0 + p.y * 3.0));
          surface = mix(surface, vec3(0.88, 0.95, 1.0), clouds * 0.38);
          float terminator = smoothstep(-0.68, 0.38, p.x - p.y * 0.24);
          surface *= mix(0.13, 1.16, terminator);
          surface += vec3(0.08, 0.21, 0.36) * smoothstep(0.72, 0.98, r);
          float limb = 1.0 - smoothstep(0.96, 1.0, r);
          diffuseColor.rgb = surface;
          diffuseColor.a = limb;
        }`);
    };
    this.earthMat.customProgramCacheKey = () => 'roadster-earth-globe-v2';
    this.backdrop.add(this.earth);
    this.earth.visible = false;
  }

  private createGalaxyTexture(): THREE.CanvasTexture {
    const galaxyCanvas = document.createElement('canvas');
    galaxyCanvas.width = 2048;
    galaxyCanvas.height = 1024;
    const ctx = galaxyCanvas.getContext('2d');
    if (ctx) {
      const width = galaxyCanvas.width;
      const height = galaxyCanvas.height;
      const bandY = (x: number): number => {
        const t = x / width;
        return height * (0.72 - 0.43 * t + 0.055 * Math.sin(t * Math.PI * 2));
      };
      // A broad diagonal cloud bank with varied color and a dark central dust lane.
      for (let i = 0; i < 380; i++) {
        const x = hash(i + 2100) * width;
        const y = bandY(x) + (hash(i + 2300) - 0.5) * 370;
        const radius = 70 + hash(i + 2500) * 190;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
        const tint = i % 5 < 2 ? '79,154,193' : i % 5 === 2 ? '129,104,169' : '67,91,164';
        glow.addColorStop(0, `rgba(${tint},${(0.025 + hash(i + 2700) * 0.055).toFixed(3)})`);
        glow.addColorStop(1, `rgba(${tint},0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      for (let i = 0; i < 90; i++) {
        const x = hash(i + 6100) * width;
        const y = bandY(x) + (hash(i + 6200) - 0.5) * 105;
        const radius = 30 + hash(i + 6300) * 100;
        const lane = ctx.createRadialGradient(x, y, 0, x, y, radius);
        lane.addColorStop(0, 'rgba(2,5,16,0.12)');
        lane.addColorStop(1, 'rgba(2,5,16,0)');
        ctx.fillStyle = lane;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      for (let i = 0; i < 2100; i++) {
        const x = hash(i + 2900) * width;
        const inBand = hash(i + 3100) < 0.72;
        const y = inBand ? bandY(x) + (hash(i + 3900) - 0.5) * 350 : hash(i + 3900) * height;
        const radius = hash(i + 4900) > 0.97 ? 2.2 : 0.7 + hash(i + 5100) * 0.8;
        ctx.fillStyle = `rgba(220,232,255,${(0.17 + hash(i + 5900) * 0.6).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < 22; i++) {
        const x = hash(i + 7100) * width;
        const y = hash(i + 7200) * height;
        const halo = ctx.createRadialGradient(x, y, 0, x, y, 20);
        halo.addColorStop(0, 'rgba(215,236,255,0.55)');
        halo.addColorStop(0.15, 'rgba(173,209,255,0.22)');
        halo.addColorStop(1, 'rgba(173,209,255,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(x - 20, y - 20, 40, 40);
        ctx.fillStyle = 'rgba(240,248,255,0.85)';
        ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    const galaxyTexture = new THREE.CanvasTexture(galaxyCanvas);
    galaxyTexture.colorSpace = THREE.SRGBColorSpace;
    return galaxyTexture;
  }

  private createCityMotion(): void {
    // Decorative traffic uses muted colors, separate from the cyan/coral hazards.
    const podMat = new THREE.MeshLambertMaterial({ color: '#777f93', flatShading: true });
    const glassMat = new THREE.MeshBasicMaterial({ color: '#adb4c3' });
    const navigationMat = new THREE.MeshBasicMaterial({ color: '#d9c8aa' });
    for (let i = 0; i < 6; i++) {
      const pod = new THREE.Group();
      pod.add(box(1.1, 0.29, 0.55, podMat));
      const canopy = box(0.47, 0.18, 0.48, glassMat);
      canopy.position.set(0.04, 0.22, 0);
      pod.add(canopy);
      const lamp = box(0.10, 0.06, 0.47, navigationMat);
      lamp.position.set(i % 2 ? -0.57 : 0.57, -0.01, 0.02);
      pod.add(lamp);
      const altitude = 6.2 + (i % 3) * 1.05;
      pod.position.set(0, altitude, -7.2);
      this.backdrop.add(pod);
      this.traffic.push({ mesh: pod, baseX: -57 + i * 25, altitude, speed: i % 2 ? -2.4 : 3.5, phase: i * 1.7 });
    }

    const droneMat = new THREE.MeshLambertMaterial({ color: '#8c7d98', flatShading: true });
    const frameMat = new THREE.MeshLambertMaterial({ color: '#5b5a70', flatShading: true });
    const parcelMat = new THREE.MeshLambertMaterial({ color: '#baa78f', flatShading: true });
    const rotorMat = new THREE.MeshBasicMaterial({
      color: '#aba5b7', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const drone = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), droneMat);
      body.scale.set(0.44, 0.18, 0.27);
      drone.add(body);
      const arms = box(1.3, 0.07, 0.12, frameMat);
      arms.position.y = 0.07;
      drone.add(arms);
      for (const side of [-1, 1]) {
        const motor = box(0.13, 0.16, 0.13, frameMat);
        motor.position.set(side * 0.65, 0.16, 0);
        const rotor = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), rotorMat);
        rotor.rotation.x = Math.PI * 0.38;
        rotor.position.set(side * 0.65, 0.25, 0);
        drone.add(motor, rotor);
        const strut = box(0.055, 0.2, 0.055, frameMat);
        strut.position.set(side * 0.2, -0.2, 0);
        drone.add(strut);
      }
      const parcel = box(0.46, 0.28, 0.36, parcelMat);
      parcel.position.y = -0.35;
      drone.add(parcel);
      const lamp = box(0.10, 0.045, 0.025, navigationMat);
      lamp.position.set(0.20, -0.01, 0.26);
      drone.add(lamp);
      const altitude = 8.5 + (i % 3) * 0.9;
      drone.position.set(0, altitude, -8.2);
      this.backdrop.add(drone);
      this.backgroundDrones.push({ mesh: drone, baseX: -54 + i * 26, altitude, speed: i % 2 ? -1.1 : 1.4, phase: i * 2.2 });
    }
  }



  private roadSection(start: number, end: number, group: THREE.Group): void {
    const samples = Math.max(2, Math.ceil((end - start) / 0.35));
    const road = new THREE.Mesh(createTerrainGeometry(start, end), this.terrainMaterials);
    road.position.z = -0.75;
    group.add(road);
    group.add(new THREE.Mesh(createRoadCapGeometry(start, end), this.roadCapMaterials));
    group.add(new THREE.Mesh(createRoadGlowGeometry(start, end), this.edgeGlowMat));

    const linePoints: THREE.Vector3[] = [];
    for (let i = 0; i <= samples; i++) {
      const x = start + (end - start) * i / samples;
      linePoints.push(new THREE.Vector3(x, roadHeight(x) + 0.04, 0.55));
    }
    const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePoints), this.edgeMat);
    group.add(edge);

    const stripes: { x: number; y: number }[] = [];
    for (let x = Math.ceil(start / 3.5) * 3.5; x < end - 0.6; x += 3.5)
      stripes.push({ x, y: roadHeight(x) + 0.16 });
    if (stripes.length) {
      const transform = new THREE.Object3D();
      for (const [width, height, depth, z, material] of [
        [1.5, 0.11, 0.1, 0.72, this.stripeGlowMat],
        [1.0, 0.045, 0.11, 0.74, this.stripeMat],
      ] as const) {
        const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(width, height, depth), material, stripes.length);
        for (let i = 0; i < stripes.length; i++) {
          transform.position.set(stripes[i].x, stripes[i].y, z);
          transform.updateMatrix();
          mesh.setMatrixAt(i, transform.matrix);
        }
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }
  }

  private makeHazard(kind: HazardKind): THREE.Group {
    const group = new THREE.Group();
    const dark = this.hazardMat;
    const cyan = this.cyanMat;
    const coral = this.coralMat;
    if (kind === 'drone') {
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), dark);
      group.add(core);
      for (const direction of [-1, 1]) {
        const arm = box(0.60, 0.07, 0.18, dark);
        arm.position.x = direction * 0.54;
        group.add(arm);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 18), cyan);
        ring.position.x = direction * 0.83;
        group.add(ring);
      }
      const eye = box(0.20, 0.10, 0.06, coral);
      eye.position.set(0, 0, 0.42);
      group.add(eye);
    } else {
      const body = box(1.04, kind === 'pulse' ? 1.26 : 1.03, 0.82, dark);
      group.add(body);
      const stripCount = kind === 'pulse' ? 3 : 2;
      for (let i = 0; i < stripCount; i++) {
        const strip = box(0.85, 0.10, 0.04, kind === 'pulse' ? cyan : coral);
        strip.position.set(0, -0.30 + i * 0.32, 0.44);
        strip.rotation.z = -0.15;
        group.add(strip);
      }
      if (kind === 'pulse') {
        const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.28, 4), coral);
        beacon.position.y = 0.78;
        group.add(beacon);
      }
    }
    group.position.z = 1.1;
    return group;
  }

  private addChunk(spec: TrackChunk): void {
    const group = new THREE.Group();
    if (spec.gap) {
      this.roadSection(spec.start, spec.gap.start, group);
      this.roadSection(spec.gap.end, spec.end, group);
    } else {
      this.roadSection(spec.start, spec.end, group);
    }
    for (const ramp of rampsBetween(spec.start, spec.end)) {
      if (ramp.boosterX >= spec.start && ramp.boosterX < spec.end) {
        group.add(createRampBooster(ramp, this.roadMat, this.cyanMat, this.stripeMat));
      }
    }

    const postGeometry = new THREE.BoxGeometry(1, 1, 1);
    const postParts = new THREE.InstancedMesh(postGeometry, this.poleMat, 6);
    const lamps = new THREE.InstancedMesh(postGeometry, this.lampMat, 3);
    postParts.count = 0;
    lamps.count = 0;
    const postTransform = new THREE.Object3D();
    for (let i = 0; i < 3; i++) {
      const x = spec.start + 5 + i * 9 + hash(spec.index * 31 + i) * 2;
      if (spec.gap && x > spec.gap.start - 1 && x < spec.gap.end + 1) continue;
      const y = roadHeight(x);
      postTransform.position.set(x, y + 1.8, -2.1);
      postTransform.scale.set(0.08, 3.6, 0.08);
      postTransform.updateMatrix();
      postParts.setMatrixAt(postParts.count++, postTransform.matrix);
      postTransform.position.set(x + 0.40, y + 3.55, -2.1);
      postTransform.scale.set(0.86, 0.07, 0.07);
      postTransform.updateMatrix();
      postParts.setMatrixAt(postParts.count++, postTransform.matrix);
      postTransform.position.set(x + 0.78, y + 3.49, -2.0);
      postTransform.scale.set(0.36, 0.08, 0.23);
      postTransform.updateMatrix();
      lamps.setMatrixAt(lamps.count++, postTransform.matrix);
    }
    if (postParts.count) {
      postParts.computeBoundingSphere();
      lamps.computeBoundingSphere();
      group.add(postParts, lamps);
    } else {
      postParts.dispose();
      lamps.dispose();
      postGeometry.dispose();
    }

    const hazards = new Map<string, THREE.Group>();
    for (const specHazard of spec.hazards) {
      const hazard = this.makeHazard(specHazard.kind);
      hazard.position.set(specHazard.x, specHazard.y + (specHazard.kind === 'drone' ? 3.0 : 0.63), 1.1);
      group.add(hazard);
      hazards.set(specHazard.id, hazard);
    }
    this.scene.add(group);
    this.chunks.set(spec.index, { group, hazards });
  }

  private syncChunks(physics: GamePhysics): void {
    for (const [index, active] of physics.chunks) {
      if (!this.chunks.has(index)) this.addChunk(active.spec);
    }
    for (const [index, view] of this.chunks) {
      if (physics.chunks.has(index)) continue;
      disposeGroup(view.group);
      this.chunks.delete(index);
    }
    for (const view of this.chunks.values()) for (const mesh of view.hazards.values()) mesh.visible = false;
    for (const hazard of physics.hazardStates) {
      const index = Math.floor(Number(hazard.id.split('-')[0]));
      const mesh = this.chunks.get(index)?.hazards.get(hazard.id);
      if (!mesh) continue;
      mesh.visible = true;
      mesh.position.x = hazard.x;
      mesh.position.y = hazard.y;
      if (hazard.kind === 'drone') mesh.rotation.z = Math.sin(this.elapsed * 2 + hazard.phase) * 0.13;
      if (hazard.kind === 'pulse') mesh.scale.y = 0.90 + Math.sin(this.elapsed * 2.9 + hazard.phase) * 0.08;
    }
  }

  private makeLoop(spec: LoopSpec): THREE.Group {
    const group = new THREE.Group();
    const center = loopGeometry(spec);
    const shape = new THREE.Shape();
    shape.absarc(0, 0, spec.radius + 0.38, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, spec.radius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const road = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false, curveSegments: 80 }), this.roadMat);
    road.position.z = -0.8; group.add(road);
    for (const radius of [spec.radius + 0.03, spec.radius + 0.34]) {
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.025, 5, 120), this.cyanMat);
      stripe.position.z = 0.14; group.add(stripe);
    }
    const markerGeometry = new THREE.BoxGeometry(0.14, 0.045, 0.025);
    const markers = new THREE.InstancedMesh(markerGeometry, this.stripeMat, 16);
    const markerTransform = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      markerTransform.position.set(Math.cos(a) * (spec.radius + 0.19), Math.sin(a) * (spec.radius + 0.19), 0.16);
      markerTransform.rotation.z = a + Math.PI / 2;
      markerTransform.updateMatrix();
      markers.setMatrixAt(i, markerTransform.matrix);
    }
    markers.computeBoundingSphere();
    group.add(markers);
    group.position.set(center.x, center.y, 0);
    this.scene.add(group);
    return group;
  }

  private syncLoops(x: number, left: number, right: number): void {
    const nearby = loopsBetween(Math.min(x - 35, left - 20), Math.max(x + 90, right + 20));
    for (const spec of nearby) if (!this.loops.has(spec.id)) this.loops.set(spec.id, this.makeLoop(spec));
    for (const [id, group] of this.loops) {
      if (nearby.some((spec) => spec.id === id)) continue;
      disposeGroup(group); this.loops.delete(id);
    }
  }

  private updateTheme(distance: number): void {
    if (this.currentMap === 'moon') {
      if (this.themeDistance === -2) return;
      this.themeDistance = -2;
      const moon = MOON_THEME_COLORS;
      this.renderer.setClearColor(moon.sky);
      this.farMat.color.copy(moon.far);
      this.midMat.color.copy(moon.middle);
      this.nearMat.color.copy(moon.near);
      this.roadMat.color.copy(moon.road);
      this.roadCapMat.color.copy(moon.road);
      this.lowRoadCapMat.color.copy(moon.road);
      this.lowGroundMat.color.copy(moon.road).multiplyScalar(.72);
      this.roadSideMat.color.copy(moon.roadSide);
      this.hazeColor.copy(moon.haze);
      this.stripeMat.color.copy(moon.stripe);
      this.stripeGlowMat.color.copy(moon.stripe);
      this.windowMat.color.copy(moon.light);
      this.starMat.opacity = 0.95;
      this.stars.visible = true;
      this.moon.visible = false;
      this.sun.visible = false;
      return;
    }
    if (distance === this.themeDistance) return;
    this.themeDistance = distance;
    const district = getDistrict(distance);
    const index = Math.min(THEMES.length - 1, Math.floor(district));
    const next = Math.min(THEMES.length - 1, index + 1);
    const t = index === next ? 0 : ease(district - index);
    const a = THEME_COLORS[index];
    const b = THEME_COLORS[next];
    this.renderer.setClearColor(this.skyColor.lerpColors(a.sky, b.sky, t));
    this.farMat.color.lerpColors(a.far, b.far, t);
    this.midMat.color.lerpColors(a.middle, b.middle, t);
    this.nearMat.color.lerpColors(a.near, b.near, t);
    this.roadMat.color.lerpColors(a.road, b.road, t);
    this.roadCapMat.color.lerpColors(a.road, b.road, t);
    this.groundMat.color.lerpColors(a.road, b.road, t);
    this.lowRoadCapMat.color.copy(this.roadCapMat.color);
    this.lowGroundMat.color.copy(this.groundMat.color).multiplyScalar(.85);
    this.roadSideMat.color.lerpColors(a.roadSide, b.roadSide, t);
    this.hazeColor.lerpColors(a.haze, b.haze, t);
    this.stripeMat.color.lerpColors(a.stripe, b.stripe, t);
    this.stripeGlowMat.color.lerpColors(a.stripe, b.stripe, t);
    this.windowMat.color.lerpColors(a.light, b.light, t);
    const night = index === 2 ? 1 : next === 2 ? t : 0;
    this.starMat.opacity = night * 0.9;
    this.moonMat.opacity = night * 0.95;
    this.sunMat.opacity = 1 - night;
    this.stars.visible = night > 0;
    this.moon.visible = night > 0;
    this.sun.visible = night < 1;
  }

  private updateBackdrop(): void {
    if (this.stars.visible) {
      this.stars.position.set(this.cameraX, this.cameraY, 0);
      this.stars.scale.set(this.viewHeight * this.aspect, this.viewHeight, 1);
    }
    if (this.currentMap === 'moon') {
      this.galaxy.position.set(this.cameraX, this.cameraY, -32);
      this.galaxy.scale.set(this.viewHeight * this.aspect * 1.3, this.viewHeight * 1.3, 1);
      this.earth.position.set(this.cameraX + 14, this.cameraY + 10, -31);
      return;
    }
    this.city.update(this.cameraX);
    if (!this.lowGraphics) {
      for (const vehicle of this.traffic) {
        const x = vehicle.baseX + this.cameraX * 0.42 + this.elapsed * vehicle.speed;
        vehicle.mesh.position.x = wrapCityMotion(x, this.cameraX, 82);
        vehicle.mesh.position.y = vehicle.altitude + Math.sin(this.elapsed * 1.8 + vehicle.phase) * 0.10;
      }
      for (const drone of this.backgroundDrones) {
        const x = drone.baseX + this.cameraX * 0.51 + this.elapsed * drone.speed;
        drone.mesh.position.x = wrapCityMotion(x, this.cameraX, 80);
        drone.mesh.position.y = drone.altitude + Math.sin(this.elapsed * 1.3 + drone.phase) * 0.10;
        drone.mesh.rotation.z = Math.sin(this.elapsed * 0.8 + drone.phase) * 0.025;
      }
    }
    this.sun.position.set(this.cameraX + 11, this.cameraY + 5.3, -29);
    this.moon.position.set(this.cameraX + 11, this.cameraY + 5.3, -28);
  }

  private updateBackdropDetails(): void {
    const visible = this.currentMap === 'earth' && !this.lowGraphics;
    for (const vehicle of this.traffic) vehicle.mesh.visible = visible;
    for (const drone of this.backgroundDrones) drone.mesh.visible = visible;
    for (const cloud of this.clouds) cloud.visible = visible;
  }

  private updateTerrainMaterials(): void {
    // Streamed meshes share these arrays, so switching quality keeps their geometry.
    this.terrainMaterials[0] = this.lowGraphics ? this.lowGroundMat
      : this.currentMap === 'moon' ? this.moonGroundMat : this.groundMat;
    this.roadCapMaterials[0] = this.lowGraphics ? this.lowRoadCapMat : this.roadCapMat;
  }

  setLowGraphics(enabled: boolean): void {
    if (enabled === this.lowGraphics) return;
    this.lowGraphics = enabled;
    this.resetRenderQualityMeasurements();
    this.updateBackdropDetails();
    this.updateTerrainMaterials();
    this.edgeGlowMat.visible = this.stripeGlowMat.visible = this.windowMat.visible = !enabled;
    if (enabled) {
      this.blur.releaseTargets();
      this.slowMotion.releaseTarget();
    }
    this.requestResize();
  }

  setMap(map: GameMap): void {
    if (map === this.currentMap) return;
    this.currentMap = map;
    const moon = map === 'moon';
    this.city.group.visible = !moon;
    this.updateBackdropDetails();
    this.updateTerrainMaterials();
    this.earth.visible = moon;
    this.galaxy.visible = moon;
    if (moon && !this.galaxyMat.map) this.galaxyMat.map = this.createGalaxyTexture();
    this.depot.group.visible = !moon;
    this.ragdolls.setMoon(moon);
    this.themeDistance = -1;
    for (const view of this.chunks.values()) disposeGroup(view.group);
    this.chunks.clear();
    for (const group of this.loops.values()) disposeGroup(group);
    this.loops.clear();
    this.updateTheme(this.themeDistance);
  }

  setPaint(id: string): void { this.paint = id; this.bodyDamage.setPaint(id); }

  /** Place the next run directly at its start instead of streaming the return trip. */
  resetCameraForRun(): void { this.cameraResetPending = true; }

  setVehicle(id: CarModelId): void {
    if (id === this.vehicle) return;
    this.bodyDamage.dispose();
    disposeCarBody(this.carBody);
    const model = carModel(id);
    this.vehicle = model.id;
    this.carBody = createVehicleBody(model.id);
    this.carBody.position.z = 0;
    this.bodyDamage = new CarBodyDamage(this.carBody, model.roofLift);
    this.bodyDamage.setPaint(this.paint);
    this.carGroup.add(this.carBody);
    this.weapon.group.position.y = WEAPON_MOUNT.y + model.roofLift;
    this.armor.setRoofLift(model.roofLift);
  }

  updateRivals(players: readonly RoomPlayer[], localId: number, delta: number): void {
    for (const [id, rival] of this.rivals) {
      if (players.some(player => player.id === id && player.connected)) continue;
      disposeCarBody(rival.body);
      rival.wheels.forEach(disposeCarBody);
      this.rivals.delete(id);
    }
    let lane = 0;
    for (const player of players) {
      if (player.id === localId) continue;
      lane++;
      if (!player.connected || !player.drive) continue;
      let rival = this.rivals.get(player.id);
      const fraction = rival ? 1 - Math.exp(-delta * 22) : 1;
      if (!rival) {
        const body = createVehicleBody('roadster');
        const paint = new CarBodyDamage(body);
        paint.setPaint(player.paint);
        paint.dispose();
        const wheels: [THREE.Group, THREE.Group] = [createRoadsterWheel(), createRoadsterWheel()];
        // Offset the rendered lanes so overlapping cars remain distinguishable.
        rival = { body, wheels, z: 0.65 - lane * 0.22, laneHeight: lane * 0.24 };
        this.rivals.set(player.id, rival);
        this.scene.add(body, ...wheels);
      }
      moveRival(rival.body, player.drive.car, rival.z, rival.laneHeight, fraction);
      player.drive.wheels.forEach((pose, i) => moveRival(rival.wheels[i], pose, rival.z + .40, rival.laneHeight, fraction));
    }
  }

  private setCarGhost(ghost: boolean): void {
    if (ghost === this.carGhost) return;
    this.carGhost = ghost;
    const apply = (root: THREE.Object3D): void => root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.material || this.shield.group === object || object.parent === this.shield.group) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        let base = this.ghostBase.get(material);
        if (!base) { base = { opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite }; this.ghostBase.set(material, base); }
        material.opacity = ghost ? base.opacity * 0.25 : base.opacity;
        material.transparent = ghost ? true : base.transparent;
        material.depthWrite = ghost ? false : base.depthWrite;
        material.needsUpdate = true;
      }
    });
    apply(this.carGroup);
    this.wheelGroups.forEach(apply);
  }

  render(snapshot: GameSnapshot, physics: GamePhysics, delta: number, running = true, impactFrozen = false, wallDelta = delta,
    slowMotion = 0, spectatedPlayer?: RoomPlayer): void {
    this.updateRenderQuality(running, wallDelta);
    // Resizing clears the WebGL canvas. Do it only when this frame will redraw it.
    if (this.resizePending) this.resize();
    const sceneDelta = impactFrozen ? 0 : delta;
    this.elapsed += sceneDelta;
    if (running) this.policeTime += delta;
    this.healthHitPopups.update(snapshot.healthHitEvents, snapshot.healthHitSerial);
    this.ragdolls.update(snapshot.ragdolls ?? [], sceneDelta);
    this.ragdollGroundEffects.update(snapshot.ragdollGroundEvents, snapshot.ragdollGroundSerial,
      sceneDelta, running && !impactFrozen, physics.generator);
    this.updateTheme(spectatedPlayer?.drive?.distance ?? snapshot.distance);
    const body = sprungBodyPose(snapshot.car, snapshot.suspensionOffset, snapshot.suspensionPitch);
    this.carGroup.position.set(body.x, body.y, 1.15);
    this.carGroup.rotation.z = body.angle;
    this.bodyDamage.update(snapshot.wrecked ? 0 : snapshot.hullHealth);
    this.armor.update(snapshot, delta, running, physics.generator);
    this.shield.update(snapshot.shieldRemaining, sceneDelta, running && !impactFrozen, snapshot.crashed);
    const carVisible = snapshot.shieldRemaining > 0 || carVisibleDuringProtection(snapshot.invincibilityRemaining, impactFrozen || !running || snapshot.crashed);
    this.setCarGhost(!carVisible);
    snapshot.wheels.forEach((pose, index) => {
      const wheel = this.wheelGroups[index];
      wheel.position.set(pose.x, pose.y, 1.55);
      wheel.rotation.z = pose.angle;
    });
    this.fanGlow.visible = snapshot.suctionActive;
    this.smoke.update(snapshot, delta, running, snapshot.crashed && !this.lowGraphics ? 2 : 1);
    this.debris.update(snapshot.breakEvents, snapshot.breakSerial, delta, running, physics.generator, this.lowGraphics);
    this.sparks.update(snapshot.sparkEvents, snapshot.sparkSerial, delta, running, physics.generator, this.lowGraphics);
    this.police.update(snapshot.police, this.policeTime);
    if (snapshot.policeWreck) {
      this.policeWreck.updateWreck(snapshot.policeWreck);
      this.policeSmoke.updateWreck(snapshot.policeWreck.body, snapshot.policeWreck.speed, snapshot.policeWreck.age, delta, running);
    } else {
      this.policeWreck.group.visible = false;
      if (this.policeSmoke.activeCount) this.policeSmoke.clear();
    }
    this.weapon.update(snapshot.weapon);
    this.combat.update(snapshot.weapon);

    const rivalPosition = spectatedPlayer && this.rivals.get(spectatedPlayer.id)?.body.position;
    const upcoming = snapshot.crashed ? undefined : loopsBetween(snapshot.car.x - 12, snapshot.car.x + 25)[0];
    const center = snapshot.loop ? { x: snapshot.loop.centerX, y: snapshot.loop.centerY } : upcoming ? loopGeometry(upcoming) : null;
    const loopView = snapshot.crashed ? 0 : snapshot.loop ? 1 : upcoming ? Math.max(0, 1 - Math.abs(upcoming.entryX - snapshot.car.x) / 25) : 0;
    const roadY = roadHeight(snapshot.car.x + 8) + 2.0;
    const drivingDelta = running ? sceneDelta : 0;
    this.drivingCamera.update({ speed: snapshot.speed, height: snapshot.car.y - roadY,
      verticalSpeed: physics.car.linvel().y, grounded: snapshot.grounded, loopView, crashed: snapshot.crashed }, drivingDelta);
    this.impactCamera.update(snapshot.sparkEvents, snapshot.sparkSerial, snapshot.crashed, wallDelta,
      running || impactFrozen, snapshot.car, snapshot.ragdollRamSerial);
    const baseViewHeight = rivalPosition ? VIEW_HALF_HEIGHT : this.drivingCamera.halfHeight;
    const cameraEffectScale = this.lowGraphics ? .35 : 1;
    const nextHeight = rivalPosition ? baseViewHeight : baseViewHeight / (1 + (this.impactCamera.zoom - 1) * cameraEffectScale);
    if (Math.abs(nextHeight - this.viewHeight) > 0.00001) {
      this.viewHeight = nextHeight;
      this.camera.left = -this.viewHeight * this.aspect; this.camera.right = this.viewHeight * this.aspect;
      this.camera.top = this.viewHeight; this.camera.bottom = -this.viewHeight;
      this.camera.updateProjectionMatrix();
    }
    const width = baseViewHeight * this.aspect * 2;
    let targetX = snapshot.loop && center ? center.x + width * 0.08 : snapshot.car.x + width * CAMERA_LOOK_AHEAD;
    let targetY = snapshot.crashed ? body.y
      : (center ? roadY + (center.y - roadY) * loopView : roadY) + this.drivingCamera.lift;
    const focus = this.impactCamera.focus(snapshot.crashed ? body : snapshot.car);
    const amount = this.impactCamera.amount * (snapshot.crashed ? 1 : cameraEffectScale);
    if (rivalPosition) {
      targetX = rivalPosition.x + width * CAMERA_LOOK_AHEAD * .5;
      targetY = rivalPosition.y;
    } else {
      targetX += (focus.x - targetX) * amount;
      targetY += (focus.y - targetY) * amount;
    }
    const cameraDelta = rivalPosition ? wallDelta : drivingDelta + Math.max(0, wallDelta - drivingDelta) * amount;
    const tracking = 1 - Math.exp(-cameraDelta * (rivalPosition ? 8 : 4.2 + amount * 10));
    if (this.cameraResetPending || this.spectatedPlayerId !== spectatedPlayer?.id) {
      this.cameraX = targetX;
      this.cameraY = targetY;
      this.cameraResetPending = false;
      this.spectatedPlayerId = spectatedPlayer?.id;
    } else {
      this.cameraX += (targetX - this.cameraX) * tracking;
      this.cameraY += (targetY - this.cameraY) * tracking;
    }
    this.camera.position.set(this.cameraX, this.cameraY, 36);
    const viewLeft = this.cameraX + this.camera.left;
    const viewRight = this.cameraX + this.camera.right;
    // Stream before drawing, using this frame's final zoom and tracking position.
    physics.setViewBounds(viewLeft, viewRight);
    this.syncChunks(physics);
    this.syncLoops(rivalPosition?.x ?? snapshot.car.x, viewLeft, viewRight);
    this.hazardHalos.update(physics.hazardStates, this.viewHeight,
      this.host.clientHeight || window.innerHeight, viewLeft, viewRight);
    this.randomBoxes.update(physics.randomBoxStates, sceneDelta, running && !impactFrozen,
      snapshot.boxRewardEvents, snapshot.boxRewardSerial, this.lowGraphics);
    this.depot.update(this.cameraX, this.viewHeight * this.aspect, this.elapsed);
    this.updateBackdrop();
    if (this.lowGraphics) {
      this.renderer.render(this.backdrop, this.camera);
      this.renderer.clearDepth();
      this.renderer.autoClear = false;
      this.renderer.render(this.scene, this.camera);
      this.renderer.autoClear = true;
      return;
    }
    const slowing = this.slowMotion.update(slowMotion, wallDelta);
    this.blur.render(this.renderer, this.backdrop, this.scene, this.camera, this.hazeColor, this.elapsed,
      slowing ? this.slowMotion.target : null);
    if (slowing) this.slowMotion.render(this.renderer, this.camera, rivalPosition ?? (snapshot.crashed ? body : snapshot.car), this.elapsed);
  }

  private updateRenderQuality(running: boolean, wallDelta: number): void {
    if (running && wallDelta > 0 && wallDelta < 0.25) {
      this.measuredFrames++;
      this.measuredTime += wallDelta;
      if (this.measuredFrames >= 100) {
        const fps = this.measuredFrames / this.measuredTime;
        this.measuredFrames = 0;
        this.measuredTime = 0;
        const quality = this.lowGraphics ? this.lowRenderQuality : this.normalRenderQuality;
        if (fps < quality.dropFps && quality.level < 2) {
          quality.level++;
          this.fastWindows = 0;
          this.requestResize();
        } else if (fps >= quality.recoverFps && quality.level > 0) {
          if (++this.fastWindows >= 5) {
            quality.level--;
            this.fastWindows = 0;
            this.requestResize();
          }
        } else this.fastWindows = 0;
      }
    } else this.resetRenderQualityMeasurements();
  }

  private resetRenderQualityMeasurements(): void {
    this.measuredFrames = 0;
    this.measuredTime = 0;
    this.fastWindows = 0;
  }

  private readonly requestResize = (): void => { this.resizePending = true; };

  private resize(): void {
    this.resizePending = false;
    const width = this.host.clientWidth || window.innerWidth;
    const height = this.host.clientHeight || window.innerHeight;
    const quality = this.lowGraphics ? this.lowRenderQuality : this.normalRenderQuality;
    const pixelBudget = (this.mobileGpu ? [1_200_000, 900_000, 700_000] :
      [2_400_000, 1_600_000, 1_100_000])[quality.level];
    const ratioLimit = this.mobileGpu ? 1.25 : 1.5;
    const pixelRatio = Math.max(.5,
      Math.min(window.devicePixelRatio || 1, ratioLimit, Math.sqrt(pixelBudget / (width * height))));
    if (width !== this.renderWidth || height !== this.renderHeight || pixelRatio !== this.renderer.getPixelRatio()) {
      this.renderWidth = width;
      this.renderHeight = height;
      this.aspect = width / height;
      this.renderer.setDrawingBufferSize(width, height, pixelRatio);
      const halfHeight = this.viewHeight;
      const halfWidth = halfHeight * this.aspect;
      this.camera.left = -halfWidth;
      this.camera.right = halfWidth;
      this.camera.top = halfHeight;
      this.camera.bottom = -halfHeight;
      this.camera.updateProjectionMatrix();
    }
    if (!this.lowGraphics) {
      this.blur.resize(this.renderer);
      this.slowMotion.resize(this.renderer);
    }
  }

  dispose(): void {
    window.removeEventListener('resize', this.requestResize);
    for (const view of this.chunks.values()) disposeGroup(view.group);
    this.bodyDamage.dispose();
    disposeCarBody(this.carBody);
    this.armor.dispose();
    this.smoke.dispose();
    this.debris.dispose();
    this.sparks.dispose();
    this.city.dispose();
    this.depot.dispose();
    for (const group of this.loops.values()) disposeGroup(group);
    this.police.dispose();
    this.policeWreck.dispose();
    this.policeSmoke.dispose();
    this.weapon.dispose();
    this.combat.dispose();
    this.shield.dispose(); this.randomBoxes.dispose(); this.ragdolls.dispose(); this.ragdollGroundEffects.dispose();
    this.healthHitPopups.dispose();
    this.hazardHalos.dispose();
    this.blur.dispose();
    this.slowMotion.dispose();
    this.groundMat.dispose();
    this.moonGroundMat.dispose();
    this.lowGroundMat.dispose();
    this.lowRoadCapMat.dispose();
    this.moon.geometry.dispose();
    this.moonMat.dispose();
    this.earthMat.dispose();
    this.galaxyMat.map?.dispose();
    this.galaxyMat.dispose();
    this.galaxy.geometry.dispose();
    this.stars.geometry.dispose();
    this.roadCapMat.dispose();
    this.stripeGlowMat.dispose();
    this.edgeGlowMat.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
