import * as THREE from "three";
import { attributes } from "../game";
import { drawGlyph } from "../glyphs";
import { CRYSTAL_COLOURS } from "./palette";

export const SCALE = [0.5, 0.8, 1.14] as const;

const bevel = { depth: 0.34, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 1 };

function star() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.42 : 0.94;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, bevel).center();
}

function spire() {
  const profile = [[0, -0.95], [0.4, -0.72], [0.5, 0.25], [0, 1.15]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(profile, 6);
}

/** One geometry per shape, in the order of SHAPES. All flat-shaded and about two units tall. */
const GEOMETRY = [
  spire(),
  new THREE.IcosahedronGeometry(0.82, 1),
  new THREE.BoxGeometry(1.25, 1.25, 1.25),
  star(),
  new THREE.TorusGeometry(0.66, 0.24, 7, 14),
];

let haloTexture: THREE.Texture | undefined;
export function halo(colour: string, size: number, opacity = 0.5): THREE.Sprite {
  if (!haloTexture) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    haloTexture = new THREE.CanvasTexture(c);
  }
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: haloTexture, color: colour, transparent: true, opacity, depthWrite: false }),
  );
  sprite.scale.setScalar(size);
  return sprite;
}

export interface Crystal {
  id: number;
  root: THREE.Group;
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  glow: THREE.Sprite;
  size: number;
}

export function makeCrystal(id: number, hologram = false): Crystal {
  const [colour, shape, size] = attributes(id);
  const scale = SCALE[size]!;
  const hex = CRYSTAL_COLOURS[colour]!;
  const body = new THREE.Mesh(
    GEOMETRY[shape]!,
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: hologram ? 0.75 : 0.32,
      flatShading: true,
      roughness: 0.22,
      metalness: 0.1,
      transparent: true,
      opacity: hologram ? 0.72 : 0.96,
      depthWrite: !hologram,
    }),
  );
  body.scale.setScalar(scale);
  if (shape === 2) body.rotation.set(0.35, 0.6, 0.18);
  const root = new THREE.Group();
  body.position.y = scale * 1.05 + 0.12;
  const glow = halo(hex, scale * 3.6, 0.34);
  glow.position.y = body.position.y;
  // Painted straight after the ground and before everything else, so the ground does not slice it.
  Object.assign(glow.material, { depthTest: false, transparent: false, blending: THREE.CustomBlending });
  glow.renderOrder = -1;
  root.add(glow, body);
  return { id, root, body, glow, size: scale };
}

export function disposeCrystal(crystal: Crystal) {
  crystal.root.removeFromParent();
  crystal.body.material.dispose();
  crystal.glow.material.dispose();
}

export function glyphTexture(token: number, colour: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const ctx = c.getContext("2d")!;
  ctx.translate(24, 24);
  ctx.shadowColor = colour;
  ctx.shadowBlur = 16;
  drawGlyph(ctx, token, 112, colour);
  ctx.shadowBlur = 0;
  drawGlyph(ctx, token, 112, colour);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export type Mood = "calm" | "listening" | "happy" | "lost";

/** The Explorer: a small round robot with a face on its visor. */
export class Robot {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private readonly face = document.createElement("canvas");
  private readonly faceTexture: THREE.CanvasTexture;
  private readonly legs: THREE.Mesh[] = [];
  private readonly arms: THREE.Mesh[] = [];
  readonly tip: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private mood: Mood | "" = "";

  constructor() {
    const shell = new THREE.MeshStandardMaterial({ color: "#f3f1ff", roughness: 0.45 });
    const dark = new THREE.MeshStandardMaterial({ color: "#5b5490", roughness: 0.6 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.22, 6, 18), shell);
    torso.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), shell);
    head.scale.set(1.12, 0.88, 1);
    head.position.y = 1.4;
    this.face.width = 256;
    this.face.height = 160;
    this.faceTexture = new THREE.CanvasTexture(this.face);
    this.faceTexture.colorSpace = THREE.SRGBColorSpace;
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.515, 24, 14, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.32, Math.PI * 0.36),
      new THREE.MeshBasicMaterial({ map: this.faceTexture }),
    );
    visor.scale.copy(head.scale);
    visor.position.copy(head.position);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.36, 6), dark);
    stalk.position.y = 1.98;
    this.tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 10),
      new THREE.MeshStandardMaterial({ color: "#39d6e0", emissive: "#39d6e0", emissiveIntensity: 1 }),
    );
    this.tip.position.y = 2.2;
    this.body.add(torso, head, visor, stalk, this.tip);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.2, 4, 8).translate(0, -0.16, 0), dark);
      leg.position.set(side * 0.18, 0.42, 0);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.24, 4, 8).translate(0, -0.18, 0), shell);
      arm.position.set(side * 0.4, 0.94, 0);
      arm.rotation.z = side * 0.35;
      this.legs.push(leg);
      this.arms.push(arm);
      this.body.add(leg, arm);
    }
    const shadow = halo("#000000", 1.5, 0.45);
    shadow.position.y = 0.02;
    const flat = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: shadow.material.map, color: "#000", transparent: true, opacity: 0.45, depthWrite: false }),
    );
    flat.position.y = 0.03;
    this.root.add(flat, this.body);
    this.feel("calm");
  }

  feel(mood: Mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    const ctx = this.face.getContext("2d")!;
    const colour = mood === "happy" ? "#7dffb0" : mood === "lost" ? "#ffb15c" : "#6ff0f8";
    ctx.fillStyle = "#12102a";
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.lineWidth = 13;
    ctx.lineCap = "round";
    for (const x of [84, 172]) {
      ctx.beginPath();
      if (mood === "happy") {
        ctx.arc(x, 92, 21, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      } else if (mood === "lost") {
        ctx.ellipse(x, 84, x < 128 ? 11 : 17, x < 128 ? 11 : 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - 20, x < 128 ? 52 : 40);
        ctx.lineTo(x + 18, x < 128 ? 44 : 52);
        ctx.stroke();
      } else {
        const tall = mood === "listening" ? 27 : 20;
        ctx.ellipse(x, 80, 14, tall, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.faceTexture.needsUpdate = true;
  }

  /** stride: 0 standing, 1 walking. */
  animate(time: number, stride: number, cheer: number) {
    const swing = Math.sin(time * 13) * 0.75 * stride;
    this.legs[0]!.rotation.x = swing;
    this.legs[1]!.rotation.x = -swing;
    this.arms.forEach((arm, i) => {
      const side = i ? 1 : -1;
      arm.rotation.x = (i ? swing : -swing) * 0.8;
      arm.rotation.z = side * (0.35 + cheer * 2.2 + Math.sin(time * 16 + i) * 0.25 * cheer);
    });
    this.body.position.y = Math.sin(time * 2.2) * 0.02 + Math.abs(Math.sin(time * 13)) * 0.07 * stride;
  }
}

/** The Scout's ship: a disc, a glass dome with someone in it, and a dish pointing down. */
export function makeShip() {
  const root = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: "#d9d5f5", roughness: 0.35, metalness: 0.35, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: "#8b7ff5", emissive: "#8b7ff5", emissiveIntensity: 0.9 });
  const profile = [[0, -0.42], [0.62, -0.36], [1.65, 0], [1.72, 0.08], [1.0, 0.3], [0.66, 0.36], [0, 0.36]];
  root.add(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 28), hull));
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.055, 8, 48).rotateX(Math.PI / 2), trim);
  band.position.y = 0.04;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.66, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#bfeaff", transparent: true, opacity: 0.32, roughness: 0.1, depthWrite: false }),
  );
  dome.position.y = 0.34;
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 14), new THREE.MeshStandardMaterial({ color: "#8b7ff5", roughness: 0.5 }));
  pilot.position.y = 0.56;
  for (const x of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    eye.position.set(x, 0.04, 0.24);
    pilot.add(eye);
  }
  const lamps: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    lamp.position.set(Math.cos(a) * 1.28, -0.16, Math.sin(a) * 1.28);
    lamps.push(lamp);
    root.add(lamp);
  }
  root.add(band, dome, pilot);
  return { root, trim, lamps };
}
