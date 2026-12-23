// The place where games happen. The stage never decides anything: callers tell it what the
// networks said and picked, and it acts that out.

import * as THREE from "three";
import { crystalName } from "../game";
import { Clock, ease } from "./clock";
import { disposeCrystal, glyphTexture, halo, makeCrystal, makeShip, Robot, type Crystal } from "./models";
import { spread, type Tag } from "./tags";
import { PALETTES, type Palette, type Theme } from "./palette";

export type Fate = "open" | "cut" | "shuffled";

const HOME = new THREE.Vector3(0, 0, 4.3);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Rolling ground. Flat where the game is played. */
function height(x: number, z: number) {
  const far = Math.min(1, Math.max(0, (Math.hypot(x * 0.8, z - 0.5) - 5) / 7));
  const bumps = Math.sin(x * 0.55 + z * 0.3) * 0.5 + Math.sin(x * 0.21 - z * 0.47 + 2) * 0.9 + 0.4;
  return bumps * far * 1.25 - Math.max(0, Math.hypot(x, z) - 14) * 0.09;
}

export class Stage {
  readonly clock = new Clock();
  readonly robot = new Robot();
  onPick: ((index: number) => void) | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly world = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly rock = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
  private readonly plant = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.6, emissiveIntensity: 0.6 });
  private readonly moonMaterial = new THREE.MeshStandardMaterial({ roughness: 1, fog: false, emissiveIntensity: 0.22 });
  private readonly sun = new THREE.DirectionalLight("#fff", 2);
  private readonly fill = new THREE.HemisphereLight("#fff", "#000", 1);
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly ship = makeShip();
  private readonly beam: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private readonly labels: HTMLElement;
  private crystals: Crystal[] = [];
  private buttons: HTMLButtonElement[] = [];
  private hologram: Crystal | null = null;
  private bubble: THREE.Sprite[] = [];
  private bits: { sprite: THREE.Sprite; velocity: THREE.Vector3; life: number }[] = [];
  private notes: HTMLElement;
  private stride = 0;
  private cheer = 0;
  private spots: THREE.Vector3[] = [];
  private inset = { top: 0, bottom: 0, left: 0 };
  private portrait = false;
  private signal = "#6ff0f8";
  private theme: Theme = "dark";
  private planets: [scout: string, explorer: string] = ["a", "a"];
  private frame = 0;
  private last = 0;
  private inView = true;
  manual = false;

  constructor(private readonly host: HTMLElement, readonly still: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.labels = document.createElement("div");
    this.labels.className = "crystal-labels";
    this.labels.setAttribute("role", "group");
    this.labels.setAttribute("aria-label", "Crystals on the ground");
    this.notes = document.createElement("div");
    this.notes.className = "holo-note";
    this.notes.textContent = "For the Scout only";
    host.append(this.renderer.domElement, this.labels, this.notes);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(120, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
        vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader:
          "uniform vec3 top; uniform vec3 low; varying vec3 p; void main(){ float h = clamp(normalize(p).y * 2.1 + .12, 0., 1.); gl_FragColor = vec4(mix(low, top, pow(h, .7)), 1.);\n#include <colorspace_fragment>\n}",
      }),
    );
    const plane = new THREE.PlaneGeometry(70, 50, 56, 40).rotateX(-Math.PI / 2).translate(0, 0, -8);
    const at = plane.attributes.position!;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i) + Math.sin(i * 12.9898) * 0.35;
      const z = at.getZ(i) + Math.sin(i * 78.233) * 0.35;
      at.setXYZ(i, x, height(x, z), z);
    }
    plane.computeVertexNormals();
    this.ground = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 }));

    const points = new Float32Array(900);
    for (let i = 0; i < 300; i++) {
      const a = Math.sin(i * 91.7) * Math.PI;
      const h = 0.06 + ((i * 0.618034) % 1) * 0.9;
      const r = 100;
      points.set([Math.sin(a) * Math.cos(h) * r, Math.sin(h) * r, -Math.abs(Math.cos(a) * Math.cos(h)) * r], i * 3);
    }
    this.stars = new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(points, 3)),
      new THREE.PointsMaterial({ color: "#fff", size: 2, sizeAttenuation: false, transparent: true, fog: false }),
    );

    this.beam = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.sky.renderOrder = -3;
    this.ground.renderOrder = -2;
    this.sun.position.set(-5, 9, 7);
    this.world.add(this.sky, this.stars, this.ground, this.sun, this.fill, this.ship.root, this.beam, this.robot.root);
    this.decorate();
    this.robot.root.position.copy(HOME);

    const ray = new THREE.Raycaster();
    this.renderer.domElement.addEventListener("click", (event) => {
      const box = this.renderer.domElement.getBoundingClientRect();
      const point = new THREE.Vector2(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        1 - ((event.clientY - box.top) / box.height) * 2,
      );
      ray.setFromCamera(point, this.camera);
      const hit = ray.intersectObjects(this.crystals.map((c) => c.body), false)[0];
      if (hit) this.onPick?.(this.crystals.findIndex((c) => c.body === hit.object));
    });
    new ResizeObserver(() => this.resize()).observe(host);
    // Nobody is watching once the page has scrolled past, so spare the battery.
    new IntersectionObserver(([entry]) => (this.inView = entry!.isIntersecting)).observe(host);
    document.addEventListener("visibilitychange", () => (this.last = 0));
    this.paint();
    this.resize();
    this.loop = this.loop.bind(this);
    this.frame = requestAnimationFrame(this.loop);
  }

  // --- the world -----------------------------------------------------------------------------

  private decorate() {
    const stone = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996;
      const r = 6.4 + (i % 7) * 1.55;
      const x = Math.cos(a) * r * 1.25;
      const z = Math.sin(a) * r * 0.75 - 4;
      if (z > -3.4 && Math.abs(x) < 7.6) continue;
      const mesh = new THREE.Mesh(stone, this.rock);
      const s = 0.3 + ((i * 0.618) % 1) * 0.95;
      mesh.scale.set(s, s * (0.8 + (i % 3) * 0.5), s);
      mesh.position.set(x, height(x, z) + s * 0.15, z);
      mesh.rotation.set(i, i * 2, 0);
      this.world.add(mesh);
    }
    const stem = new THREE.CylinderGeometry(0.03, 0.07, 1, 5).translate(0, 0.5, 0);
    const bulb = new THREE.SphereGeometry(0.17, 8, 6).translate(0, 1.08, 0);
    for (let i = 0; i < 20; i++) {
      const a = i * 2.39996 + 1;
      const x = Math.cos(a) * (5.6 + (i % 5) * 1.3) * 1.15;
      const z = Math.sin(a) * (4.4 + (i % 4)) - 3.2;
      if (z > 1 || (z > -4 && Math.abs(x) < 6.4)) continue;
      const plant = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const stalk = new THREE.Group();
        stalk.add(new THREE.Mesh(stem, this.rock), new THREE.Mesh(bulb, this.plant));
        stalk.rotation.set(Math.sin(k * 2.1) * 0.35, 0, Math.cos(k * 2.1) * 0.35);
        stalk.scale.setScalar(0.55 + k * 0.28);
        plant.add(stalk);
      }
      plant.position.set(x, height(x, z), z);
      this.world.add(plant);
    }
    const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 32, 24), this.moonMaterial);
    moon.position.set(-27, 6, -72);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(9, 12.4, 64),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.4, fog: false }),
    );
    ring.rotation.set(1.25, 0.32, 0);
    ring.name = "ring";
    moon.add(ring);
    const small = new THREE.Mesh(new THREE.SphereGeometry(2, 24, 16), this.moonMaterial);
    small.position.set(25, 12, -75);
    this.world.add(moon, small);
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.paint();
  }

  /** Which planet the Scout and the Explorer come from. The ground belongs to the Explorer. */
  setPlanets(scout: string, explorer: string) {
    this.planets = [scout, explorer];
    this.paint();
  }

  private paint() {
    const here: Palette = PALETTES[this.planets[1]]![this.theme];
    const ship: Palette = PALETTES[this.planets[0]]!.dark;
    const night = this.theme === "dark";
    this.sky.material.uniforms.top!.value.set(here.skyTop);
    this.sky.material.uniforms.low!.value.set(here.skyLow);
    this.world.fog = new THREE.Fog(here.skyLow, 17, 46);
    this.ground.material.color.set(here.ground);
    this.rock.color.set(here.rock);
    this.plant.color.set(here.plant);
    this.plant.emissive.set(here.plant);
    this.moonMaterial.color.set(here.moon);
    this.moonMaterial.emissive.set(here.moon);
    const ring = this.world.getObjectByName("ring") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    ring.material.color.set(here.moon);
    this.stars.visible = night;
    this.sun.color.set(here.light);
    this.sun.intensity = night ? 2.1 : 2.6;
    this.fill.color.set(here.light);
    this.fill.groundColor.set(here.ground);
    this.fill.intensity = night ? 1.5 : 2;
    this.ship.trim.color.set(ship.moon);
    this.ship.trim.emissive.set(ship.moon);
    this.signal = PALETTES[this.planets[0]]![this.theme].signal;
    this.beam.material.color.set(this.signal);
    this.robot.tip.material.color.set(here.plant);
    this.robot.tip.material.emissive.set(here.plant);
  }

  /** Pixels covered by panels, so the action stays in the visible part. */
  setInset(top: number, bottom: number, left = 0) {
    this.inset = { top, bottom, left };
    this.resize();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    const free = Math.max(160, h - this.inset.top - this.inset.bottom);
    const wide = w - this.inset.left;
    const aspect = wide / free;
    this.portrait = aspect < 1.05;
    this.spots = (
      this.portrait
        ? [[-2.3, 1.5], [-2.15, -1.7], [0.05, -3.4], [2.2, -1.7], [2.35, 1.5]]
        : [[-5.7, 0.5], [-3, -1.3], [0, -2], [3, -1.3], [5.7, 0.5]]
    ).map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.crystals.forEach((c, i) => c.root.position.copy(this.spots[i]!));
    this.camera.aspect = aspect;
    this.camera.setViewOffset(wide, free, -this.inset.left, -this.inset.top, w, h);
    this.fit(aspect, free, wide);
    if (this.manual) this.render();
  }

  /** Move the camera back and up or down until the ship, every label and the robot are in view. */
  private fit(aspect: number, free: number, wide: number) {
    const probe = new THREE.PerspectiveCamera(this.camera.fov, aspect, 0.1, 200);
    const side = this.spots[4]!.x;
    const labels = 1 - (2 * 46) / free; // the front row's name tags hang below the crystals
    let focus = 3;
    let distance = 9;
    for (let i = 0; i < 60; i++) {
      this.place(probe, 0, distance, focus);
      probe.updateMatrixWorld();
      const y = (at: THREE.Vector3) => at.project(probe).y;
      const top = y(new THREE.Vector3(0, 7.95, -0.9));
      const low = Math.min(y(new THREE.Vector3(0, 0, HOME.z + 0.5)) - 1 + 0.98, y(new THREE.Vector3(side, 0, this.spots[4]!.z + 0.6)) - 1 + labels);
      const edge = new THREE.Vector3(side, 0.5, this.spots[4]!.z).project(probe).x;
      focus += (top + low) * 1.6;
      const spill = Math.max((top - low) / 1.94, edge / (1 - (2 * 64) / wide));
      distance *= 1 + (spill - 1) * 0.5;
    }
    this.camera.userData = { distance, focus };
    this.aim(0);
  }

  private place(camera: THREE.PerspectiveCamera, sway: number, distance: number, focus: number) {
    const pitch = this.portrait ? 0.4 : 0.3;
    const back = Math.cos(pitch) * distance;
    camera.position.set(Math.sin(sway) * back, focus + Math.sin(pitch) * distance, Math.cos(sway) * back);
    camera.lookAt(0, focus, 0);
  }

  private aim(sway: number) {
    this.place(this.camera, sway, this.camera.userData.distance as number, this.camera.userData.focus as number);
    this.camera.updateProjectionMatrix();
  }
  // --- what happens in a game ----------------------------------------------------------------

  /** Stop whatever is going on and clear the ground. */
  reset() {
    this.clock.drop();
    this.onPick = null;
    this.crystals.forEach(disposeCrystal);
    this.crystals = [];
    this.labels.replaceChildren();
    this.buttons = [];
    this.show(null);
    this.clearBubble();
    this.bits.forEach((b) => b.sprite.removeFromParent());
    this.bits = [];
    this.stride = this.cheer = 0;
    this.beam.material.opacity = 0;
    this.robot.feel("calm");
    this.robot.root.position.copy(HOME);
    this.robot.root.rotation.set(0, 0, 0);
    this.robot.body.rotation.set(0, 0, 0);
  }

  private pace(seconds: number) {
    return this.still ? Math.min(seconds, 0.15) : seconds;
  }

  async deal(scene: readonly number[], clickable = false) {
    this.reset();
    this.crystals = scene.map((id, i) => {
      const crystal = makeCrystal(id);
      crystal.root.position.copy(this.spots[i]!);
      this.world.add(crystal.root);
      return crystal;
    });
    this.buttons = scene.map((id, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = `<span class="name"></span><span class="note"></span>`;
      button.querySelector(".name")!.textContent = crystalName(id);
      button.disabled = !clickable;
      button.addEventListener("click", () => this.onPick?.(i));
      return button;
    });
    this.labels.replaceChildren(...this.buttons);
    this.labels.classList.toggle("clickable", clickable);
    this.renderer.domElement.style.cursor = clickable ? "pointer" : "";
    await this.clock.tween(this.pace(0.7), (t) => {
      this.crystals.forEach((c, i) => c.root.scale.setScalar(Math.max(0.001, ease.back(Math.min(1, Math.max(0, t * 1.6 - i * 0.12))))));
    }, ease.linear);
  }

  enable(on: boolean) {
    this.buttons.forEach((b) => (b.disabled = !on));
    this.labels.classList.toggle("clickable", on);
    this.renderer.domElement.style.cursor = on ? "pointer" : "";
  }

  /** A line under each crystal's name, such as the Explorer's confidence. */
  annotate(notes: readonly string[]) {
    this.buttons.forEach((b, i) => (b.querySelector(".note")!.textContent = notes[i] ?? ""));
  }

  mark(index: number, state: "target" | "wrong" | "picked") {
    this.buttons[index]?.classList.add(state);
  }

  /** Float a picture of a crystal under the ship. */
  show(id: number | null, note = "For the Scout only") {
    if (this.hologram) disposeCrystal(this.hologram);
    this.hologram = null;
    this.notes.hidden = id === null;
    if (id === null) return;
    this.notes.textContent = note;
    this.hologram = makeCrystal(id, true);
    this.world.add(this.hologram.root);
  }

  private clearBubble() {
    this.bubble.forEach((s) => {
      s.removeFromParent();
      s.material.map?.dispose();
      s.material.dispose();
    });
    this.bubble = [];
  }

  private head() {
    return this.robot.root.position.clone().add(new THREE.Vector3(0, 3.0, 0.2));
  }

  /** Send glyphs down as light. `arrives` is what reaches the Explorer. */
  async send(message: readonly number[], fate: Fate = "open", arrives: readonly number[] = message) {
    this.clearBubble();
    this.robot.feel("listening");
    const glyphs = message.filter((t) => t > 0);
    const from = this.ship.root.position.clone().add(new THREE.Vector3(0, -0.5, 0.3));
    void this.clock.tween(this.pace(0.35), (t) => (this.beam.material.opacity = 0.13 * t));
    if (!glyphs.length) await this.clock.wait(this.pace(0.7));
    const flights = glyphs.map(async (token, i) => {
      const material = new THREE.SpriteMaterial({ map: glyphTexture(token, this.signal), transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(material);
      sprite.scale.setScalar(0.001);
      sprite.position.copy(from);
      sprite.renderOrder = 5;
      this.world.add(sprite);
      this.bubble.push(sprite);
      await this.clock.wait(this.pace(i * 0.26));
      const end = this.head().add(new THREE.Vector3((i - (glyphs.length - 1) / 2) * 0.95, 0, 0));
      const fall = fate === "cut" ? 0.55 : 1;
      let swapped = false;
      await this.clock.tween(this.pace(0.85), (t) => {
        const k = t * fall;
        sprite.position.lerpVectors(from, end, k);
        sprite.position.x += Math.sin(k * Math.PI) * (i - 1) * 0.5;
        sprite.scale.setScalar(mix(0.45, 1.05, Math.min(1, k * 1.4)));
        if (fate === "shuffled" && !swapped && t > 0.5) {
          swapped = true;
          this.burst(sprite.position, "#ff6d6d", 6);
          const other = arrives.filter((x) => x > 0)[i];
          if (other) material.map = glyphTexture(other, "#ff8f7a");
          else material.opacity = 0;
        }
      });
      if (fate === "cut") {
        this.burst(sprite.position, "#ff6d6d", 9);
        material.opacity = 0;
      }
    });
    await Promise.all(flights);
    void this.clock.tween(this.pace(0.4), (t) => (this.beam.material.opacity = 0.13 * (1 - t)));
  }

  async think(seconds = 0.5) {
    await this.clock.tween(this.pace(seconds), (t) => {
      this.robot.body.rotation.z = Math.sin(t * Math.PI * 2) * 0.1;
    }, ease.linear);
  }

  async walk(index: number) {
    const crystal = this.crystals[index]!;
    const from = this.robot.root.position.clone();
    const spot = this.spots[index]!;
    const side = new THREE.Vector3().subVectors(from, spot).normalize().multiplyScalar(0.75 + crystal.size * 0.8);
    const to = spot.clone().add(side);
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    if (this.still) {
      this.robot.root.position.copy(to);
      return;
    }
    const turn = Math.abs(heading) > Math.PI ? 0 : heading;
    this.stride = 1;
    await this.clock.tween(Math.min(1.25, 0.35 + from.distanceTo(to) * 0.2), (t) => {
      this.robot.root.position.lerpVectors(from, to, t);
      this.robot.root.rotation.y = turn * Math.min(1, t * 4);
    });
    this.stride = 0;
    await this.clock.tween(0.22, (t) => (this.robot.root.rotation.y = turn * (1 - t)));
  }

  /** Joy or confusion. The right crystal is always revealed. */
  async react(won: boolean, picked: number, target: number) {
    this.robot.feel(won ? "happy" : "lost");
    this.mark(target, "target");
    if (!won) this.mark(picked, "wrong");
    const crystal = this.crystals[target]!;
    if (won) {
      this.burst(crystal.root.position.clone().add(new THREE.Vector3(0, 1.4, 0.4)), "#ffe08a", 26);
      this.burst(this.head(), "#7dffb0", 14);
      await this.clock.tween(this.pace(1.15), (t) => {
        this.cheer = Math.sin(Math.min(1, t * 1.3) * Math.PI);
        if (!this.still) {
          this.robot.root.position.y = Math.abs(Math.sin(t * Math.PI * 2)) * 0.75 * (1 - t * 0.5);
          crystal.root.position.y = ease.inOut(t) * 0.9;
          this.ship.root.rotation.z = Math.sin(t * Math.PI * 4) * 0.12 * (1 - t);
        }
      }, ease.linear);
      this.cheer = 0;
    } else {
      this.question();
      await this.clock.tween(this.pace(1.25), (t) => {
        this.robot.body.rotation.z = Math.sin(t * Math.PI * 3) * 0.2 * (1 - t);
        crystal.glow.material.opacity = 0.34 + Math.abs(Math.sin(t * Math.PI * 3)) * 0.6;
        if (!this.still) this.ship.root.rotation.z = Math.sin(t * Math.PI) * -0.16;
      }, ease.linear);
    }
  }

  private question() {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.font = "700 84px 'Space Grotesk', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = this.theme === "dark" ? "#ffb15c" : "#a34a06";
    ctx.fillText("?", 48, 78);
    this.clearBubble();
    for (const [x, s] of [[-0.5, 0.6], [0.05, 0.95], [0.6, 0.7]] as const) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
      sprite.position.copy(this.head()).add(new THREE.Vector3(x, s * 0.3 - 0.3, 0));
      sprite.scale.setScalar(s);
      this.world.add(sprite);
      this.bubble.push(sprite);
    }
  }

  private burst(at: THREE.Vector3, colour: string, count: number) {
    if (this.still) return;
    for (let i = 0; i < count; i++) {
      const sprite = halo(colour, 0.2 + Math.random() * 0.25, 1);
      sprite.position.copy(at);
      this.world.add(sprite);
      const a = Math.random() * Math.PI * 2;
      const v = 1.2 + Math.random() * 2.6;
      this.bits.push({ sprite, velocity: new THREE.Vector3(Math.cos(a) * v, 1 + Math.random() * 3, Math.sin(a) * v * 0.5), life: 1 });
    }
  }

  // --- drawing -------------------------------------------------------------------------------

  private loop(time: number) {
    this.frame = requestAnimationFrame(this.loop);
    if (this.manual) return;
    if (document.hidden || !this.inView) {
      this.last = 0;
      return;
    }
    const dt = this.last ? Math.min(0.1, (time - this.last) / 1000) : 0.016;
    this.last = time;
    this.tick(dt);
  }

  /** Move scene time on by `dt` seconds and draw one frame. */
  tick(dt: number) {
    this.clock.advance(dt);
    const t = this.clock.now;
    const calm = this.still ? 0 : 1;
    this.aim(Math.sin(t * 0.13) * 0.035 * calm);
    this.ship.root.position.set(Math.sin(t * 0.5) * 0.18 * calm, 6.75 + Math.sin(t * 0.9) * 0.1 * calm, -0.9);
    this.ship.root.rotation.y += dt * 0.25 * calm * this.clock.speed;
    this.robot.animate(this.still ? 0 : t, this.stride, this.cheer);
    this.crystals.forEach((c, i) => {
      if (!this.still) c.body.rotation.y = 0.35 + Math.sin(t * 0.5 + i * 1.7) * 0.5;
    });
    const tip = this.robot.root.position.clone().add(new THREE.Vector3(0, 2.3, 0));
    const bottom = this.ship.root.position.clone().add(new THREE.Vector3(0, -0.4, 0));
    this.beam.position.copy(bottom);
    this.beam.scale.set(1.1, bottom.distanceTo(tip), 1.1);
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tip.sub(bottom).normalize());
    if (this.hologram) {
      const h = this.hologram;
      h.root.scale.setScalar(0.92);
      h.root.position.set(this.ship.root.position.x + (this.portrait ? 2.3 : 2.9), 5.75 - h.size * 0.95, -0.5);
      h.body.rotation.y = this.still ? 0.4 : 0.2 + Math.sin(t * 0.9) * 0.6;
    }
    for (const bit of this.bits) {
      bit.life -= dt * 1.1 * this.clock.speed;
      bit.velocity.y -= dt * 5 * this.clock.speed;
      bit.sprite.position.addScaledVector(bit.velocity, dt * this.clock.speed);
      bit.sprite.material.opacity = Math.max(0, bit.life);
      if (bit.life <= 0) {
        bit.sprite.removeFromParent();
        bit.sprite.material.dispose();
      }
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    this.render();
  }

  private render() {
    this.renderer.render(this.world, this.camera);
    const { clientWidth: w, clientHeight: h } = this.host;
    this.camera.updateMatrixWorld();
    // The middle tag sits above its crystal, clear of the robot. On a phone the whole back row
    // does, or it would cover the front row.
    const above = (i: number) => i === 2 || ((this.portrait || w <= 720) && (i === 1 || i === 3));
    const tags = this.crystals.map((c, i): Tag => {
      const at = this.spots[i]!.clone();
      at.y = above(i) ? c.size * 2.3 + 0.25 : -0.12;
      at.z += above(i) ? 0 : 0.55;
      at.project(this.camera);
      const { offsetWidth: width, offsetHeight: height } = this.buttons[i]!;
      const y = ((1 - at.y) / 2) * h;
      return { x: ((at.x + 1) / 2) * w, y: above(i) ? y - height : y, width, height, up: above(i) };
    });
    spread(tags, [1, 3, 0, 4, 2]);
    tags.forEach((t, i) => (this.buttons[i]!.style.transform = `translate(-50%, 0) translate(${t.x}px, ${t.y}px)`));
    if (this.hologram) {
      const at = this.hologram.root.position.clone();
      at.y = 5.95 + this.hologram.size * 0.95; // above the hologram, clear of the names on the ground
      at.project(this.camera);
      const half = this.notes.offsetWidth / 2 + 8;
      const x = Math.min(((at.x + 1) / 2) * w + half - 40, w - half); // and of the ship
      this.notes.style.transform = `translate(-50%, -100%) translate(${x}px, ${((1 - at.y) / 2) * h}px)`;
    }
  }

  screenshot(type = "image/jpeg", quality = 0.92) {
    this.render();
    return this.renderer.domElement.toDataURL(type, quality);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
  }
}
