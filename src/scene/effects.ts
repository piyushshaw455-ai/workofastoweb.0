import * as THREE from "three";
import { makeSoftTexture } from "./textures";

export type EffectKind = "rings" | "sparks" | "triangles" | "flares" | "laser";

export const EFFECT_LABEL: Record<EffectKind, string> = {
  rings: "Expanding gold rings",
  sparks: "Gold spark burst",
  triangles: "Spinning gold triangles",
  flares: "Rising gold flares",
  laser: "Gold laser scan",
};

type Fx = {
  group: THREE.Group;
  life: number;
  age: number;
  update: (dt: number, age: number, t: number) => void;
  kill: () => void;
};

const GOLD = [0xfff6d8, 0xf0d078, 0xe0b44a, 0xffe1a0, 0xd4a24a];

function pickGold() {
  return GOLD[Math.floor(Math.random() * GOLD.length)];
}

function fadeOut(t: number, start = 0.62) {
  if (t <= start) return 1;
  return Math.max(0, 1 - (t - start) / (1 - start));
}

function additiveMat(color: number, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function makeTriangle() {
  const geometry = new THREE.BufferGeometry();
  const vertices = new Float32Array([0, 0.28, 0, -0.22, -0.16, 0, 0.22, -0.16, 0]);
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.computeBoundingSphere();
  return geometry;
}

export function createEffectSystem(scene: THREE.Scene, mobile: boolean) {
  const soft = makeSoftTexture();
  const ringGeo = new THREE.RingGeometry(0.84, 0.96, 80);
  const triGeo = makeTriangle();
  const flareGeo = new THREE.PlaneGeometry(0.05, 0.78);
  const flashGeo = new THREE.SphereGeometry(0.16, 16, 12);
  const headGeo = new THREE.SphereGeometry(0.045, 10, 8);
  const octaGeo = new THREE.OctahedronGeometry(0.07, 0);
  const beamGeo = new THREE.PlaneGeometry(3.2, 1.85);
  beamGeo.translate(1.6, 0.92, 0);
  const sheetGeo = new THREE.BoxGeometry(3.1, 0.025, 3.1);
  const boltGeo = new THREE.PlaneGeometry(0.028, 1.55);
  boltGeo.translate(0, 0.78, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const effects: Fx[] = [];
  let last = -1;
  const kinds: EffectKind[] = ["rings", "sparks", "triangles", "flares", "laser"];

  function alignRing(mesh: THREE.Object3D, normal: THREE.Vector3, tilt: number) {
    mesh.quaternion.setFromUnitVectors(zAxis, normal);
    if (tilt) mesh.rotateX(tilt);
  }

  function addFlash(group: THREE.Group, color: number) {
    const material = additiveMat(color, 1);
    const mesh = new THREE.Mesh(flashGeo, material);
    mesh.scale.setScalar(0.35);
    group.add(mesh);
    return { mesh, material };
  }

  function addLight(group: THREE.Group, color: number) {
    if (mobile) return null;
    const light = new THREE.PointLight(color, 8, 6.5, 2);
    group.add(light);
    return light;
  }

  function baseGroup(origin: THREE.Vector3, scale: number) {
    const group = new THREE.Group();
    group.position.copy(origin);
    group.scale.setScalar(scale);
    return group;
  }

  function spawnRings(origin: THREE.Vector3, normal: THREE.Vector3): Fx {
    const group = baseGroup(origin, 0.85 + Math.random() * 0.45);
    const color = pickGold();
    const tilts = [0, 0.72, 1.2, -0.48];
    const rings = tilts.map((tilt, i) => {
      const material = additiveMat(i === 0 ? 0xfff6d8 : color, 0);
      const mesh = new THREE.Mesh(ringGeo, material);
      alignRing(mesh, normal, tilt);
      group.add(mesh);
      return { mesh, material, tilt, delay: i * 0.07 };
    });
    const riderMat = additiveMat(0xfff1c4, 1);
    const riders: THREE.Mesh[] = [];
    for (let i = 0; i < (mobile ? 8 : 12); i += 1) {
      const rider = new THREE.Mesh(octaGeo, riderMat);
      const angle = (i / 12) * Math.PI * 2;
      rider.position.set(Math.cos(angle) * 0.9, Math.sin(angle) * 0.9, 0);
      rings[0].mesh.add(rider);
      riders.push(rider);
    }
    const flash = addFlash(group, 0xfff6d8);
    const light = addLight(group, color);
    return {
      group,
      life: 1.35,
      age: 0,
      update(_dt, age) {
        rings.forEach((ring, i) => {
          const local = Math.min(1, Math.max(0, (age - ring.delay) / (1.2 - ring.delay)));
          ring.mesh.scale.setScalar(0.18 + local * (2.5 + i * 0.38));
          ring.material.opacity = (local < 0.08 ? local / 0.08 : fadeOut(local, 0.42)) * 0.95;
          ring.mesh.rotateOnAxis(zAxis, _dt * (0.55 + i * 0.28));
        });
        const inv = 1 / Math.max(0.2, rings[0].mesh.scale.x);
        riders.forEach((rider) => rider.scale.setScalar(inv * 1.15));
        riderMat.opacity = rings[0].material.opacity;
        const flashT = Math.min(1, age / 0.28);
        flash.mesh.scale.setScalar(0.2 + flashT * 1.4);
        flash.material.opacity = 1 - flashT;
        if (light) light.intensity = (1 - age / 1.35) * 9;
      },
      kill() {
        scene.remove(group);
        rings.forEach((ring) => ring.material.dispose());
        riderMat.dispose();
        flash.material.dispose();
      },
    };
  }

  function spawnSparks(origin: THREE.Vector3, normal: THREE.Vector3): Fx {
    const count = mobile ? 40 : 76;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities: THREE.Vector3[] = [];
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5);
      if (dir.lengthSq() < 0.001) dir.set(0, 1, 0);
      dir.normalize();
      if (Math.random() > 0.45) dir.y = Math.abs(dir.y);
      dir.addScaledVector(normal, 0.35).normalize();
      const speed = 1.6 + Math.random() * 4.6;
      velocities.push(dir.multiplyScalar(speed));
      color.set(Math.random() > 0.35 ? 0xfff4cf : pickGold());
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: mobile ? 0.16 : 0.13,
      map: soft,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    const points = new THREE.Points(geometry, material);
    const group = baseGroup(origin, 0.9 + Math.random() * 0.35);
    group.add(points);
    const flash = addFlash(group, 0xfff6d8);
    const light = addLight(group, 0xffd78a);
    const ringMat = additiveMat(0xf0d078, 0.8);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    alignRing(ring, normal, 0);
    group.add(ring);
    return {
      group,
      life: 1.15,
      age: 0,
      update(dt, age, t) {
        for (let i = 0; i < count; i += 1) {
          const vel = velocities[i];
          vel.y -= dt * 1.35;
          vel.multiplyScalar(Math.exp(-0.65 * dt));
          positions[i * 3] += vel.x * dt;
          positions[i * 3 + 1] += vel.y * dt;
          positions[i * 3 + 2] += vel.z * dt;
        }
        geometry.attributes.position.needsUpdate = true;
        material.opacity = fadeOut(t, 0.45);
        ring.scale.setScalar(0.2 + t * 2.4);
        ringMat.opacity = fadeOut(t, 0.3) * 0.7;
        ring.rotateOnAxis(zAxis, dt * 0.8);
        const flashT = Math.min(1, age / 0.22);
        flash.mesh.scale.setScalar(0.25 + flashT * 1.1);
        flash.material.opacity = 1 - flashT;
        if (light) light.intensity = (1 - t) * 11;
      },
      kill() {
        scene.remove(group);
        geometry.dispose();
        material.dispose();
        ringMat.dispose();
        flash.material.dispose();
      },
    };
  }

  function spawnTriangles(origin: THREE.Vector3, _normal: THREE.Vector3): Fx {
    const group = baseGroup(origin, 0.9 + Math.random() * 0.4);
    const material = new THREE.MeshPhysicalMaterial({
      color: pickGold(),
      metalness: 1,
      roughness: 0.26,
      emissive: 0xffe1a8,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
    });
    const count = mobile ? 7 : 10;
    const tris = Array.from({ length: count }, (_, i) => {
      const mesh = new THREE.Mesh(triGeo, material);
      mesh.userData.angle = (i / count) * Math.PI * 2;
      mesh.userData.spin = i % 2 === 0 ? 1 : -1;
      mesh.userData.band = i < count / 2 ? 0 : 1;
      group.add(mesh);
      return mesh;
    });
    const flash = addFlash(group, 0xffe7b0);
    const light = addLight(group, 0xe0b44a);
    group.rotation.y = Math.random() * Math.PI * 2;
    return {
      group,
      life: 1.5,
      age: 0,
      update(dt, age, t) {
        group.rotation.y += dt * 1.35;
        group.rotation.x = Math.sin(age * 1.4) * 0.35;
        const radius = 0.22 + t * 1.85;
        tris.forEach((mesh) => {
          const spin = mesh.userData.spin as number;
          const angle = (mesh.userData.angle as number) + age * spin * 2.1;
          const band = mesh.userData.band as number;
          mesh.position.set(
            Math.cos(angle) * radius * (band ? 0.62 : 1),
            age * 0.72 + Math.sin(age * 3 + angle) * 0.16 + band * 0.28,
            Math.sin(angle) * radius * (band ? 0.62 : 1),
          );
          mesh.rotation.z += dt * 4.2 * spin;
          mesh.rotation.x += dt * 1.6 * spin;
        });
        material.opacity = fadeOut(t, 0.68);
        const flashT = Math.min(1, age / 0.24);
        flash.mesh.scale.setScalar(0.2 + flashT * 0.9);
        flash.material.opacity = 1 - flashT;
        if (light) light.intensity = fadeOut(t, 0.4) * 7;
      },
      kill() {
        scene.remove(group);
        material.dispose();
        flash.material.dispose();
      },
    };
  }

  function spawnFlares(origin: THREE.Vector3, _normal: THREE.Vector3): Fx {
    const group = baseGroup(origin, 0.85 + Math.random() * 0.4);
    const material = additiveMat(pickGold(), 1);
    const count = mobile ? 10 : 16;
    const flares = Array.from({ length: count }, () => {
      const rig = new THREE.Group();
      const a = new THREE.Mesh(flareGeo, material);
      const b = new THREE.Mesh(flareGeo, material);
      b.rotation.y = Math.PI / 2;
      const head = new THREE.Mesh(headGeo, material);
      head.position.y = 0.42;
      rig.add(a, b, head);
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * 0.38;
      rig.position.set(Math.cos(angle) * radius, Math.random() * 0.08, Math.sin(angle) * radius);
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 0.45,
        1.35 + Math.random() * 2.5,
        (Math.random() - 0.5) * 0.45,
      );
      group.add(rig);
      return { rig, a, b, head, velocity, twist: Math.random() * 2 };
    });
    const ringMat = additiveMat(0xfff1c4, 0.75);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    const flash = addFlash(group, 0xfff3c8);
    const light = addLight(group, 0xffd98a);
    return {
      group,
      life: 1.32,
      age: 0,
      update(dt, age, t) {
        flares.forEach((flare) => {
          flare.velocity.y += dt * 0.55;
          flare.rig.position.addScaledVector(flare.velocity, dt);
          flare.rig.rotation.y += dt * (1.4 + flare.twist);
          const stretch = 1 + age * 2.8;
          flare.a.scale.y = stretch;
          flare.b.scale.y = stretch;
          flare.head.position.y = 0.38 * stretch;
        });
        material.opacity = fadeOut(t, 0.5);
        ring.scale.setScalar(0.25 + t * 2.1);
        ringMat.opacity = fadeOut(t, 0.25) * 0.65;
        const flashT = Math.min(1, age / 0.22);
        flash.mesh.scale.setScalar(0.18 + flashT * 0.8);
        flash.material.opacity = 1 - flashT;
        if (light) light.intensity = fadeOut(t, 0.35) * 8;
      },
      kill() {
        scene.remove(group);
        material.dispose();
        ringMat.dispose();
        flash.material.dispose();
      },
    };
  }

  function spawnLaser(origin: THREE.Vector3, _normal: THREE.Vector3): Fx {
    const group = baseGroup(origin, 0.82 + Math.random() * 0.4);
    const beamMat = additiveMat(0xfff6d8, 0.95);
    const beamMatB = additiveMat(0xe0b44a, 0.45);
    const spinner = new THREE.Group();
    spinner.rotation.y = Math.random() * Math.PI * 2;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    const beamB = new THREE.Mesh(beamGeo, beamMatB);
    beamB.rotation.y = Math.PI;
    const beamC = new THREE.Mesh(beamGeo, beamMatB);
    beamC.rotation.y = Math.PI / 2;
    spinner.add(beam, beamB, beamC);
    group.add(spinner);
    const sheetMat = additiveMat(0xffe7b0, 0.55);
    const sheet = new THREE.Mesh(sheetGeo, sheetMat);
    group.add(sheet);
    const ringMat = additiveMat(0xfff1c4, 0.8);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    const boltMat = additiveMat(0xfff8e4, 0.8);
    const bolts = Array.from({ length: mobile ? 5 : 8 }, (_, i) => {
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      const angle = (i / 8) * Math.PI * 2;
      bolt.position.set(Math.cos(angle) * 0.72, 0, Math.sin(angle) * 0.72);
      bolt.lookAt(bolt.position.x * 2, 0.8, bolt.position.z * 2);
      group.add(bolt);
      return bolt;
    });
    const flash = addFlash(group, 0xffffff);
    const light = addLight(group, 0xffe1a0);
    return {
      group,
      life: 1.28,
      age: 0,
      update(dt, _age, t) {
        spinner.rotation.y += dt * 4.4;
        sheet.position.y = t * 2.35;
        sheetMat.opacity = Math.sin(Math.min(1, t) * Math.PI) * 0.72;
        ring.scale.setScalar(0.3 + t * 2.6);
        ring.position.y = t * 0.35;
        ringMat.opacity = fadeOut(t, 0.4) * 0.8;
        beamMat.opacity = fadeOut(t, 0.55) * 0.95;
        beamMatB.opacity = fadeOut(t, 0.5) * 0.5;
        boltMat.opacity = 0.35 + Math.sin(t * 28) * 0.25;
        bolts.forEach((bolt, i) => {
          bolt.scale.y = 0.7 + Math.sin(t * 18 + i) * 0.35;
        });
        const flashT = Math.min(1, _age / 0.18);
        flash.mesh.scale.setScalar(0.15 + flashT * 0.7);
        flash.material.opacity = 1 - flashT;
        if (light) light.intensity = (0.45 + Math.sin(t * 24) * 0.2) * fadeOut(t, 0.5) * 12;
      },
      kill() {
        scene.remove(group);
        beamMat.dispose();
        beamMatB.dispose();
        sheetMat.dispose();
        ringMat.dispose();
        boltMat.dispose();
        flash.material.dispose();
      },
    };
  }

  const builders: Record<EffectKind, (origin: THREE.Vector3, normal: THREE.Vector3) => Fx> = {
    rings: spawnRings,
    sparks: spawnSparks,
    triangles: spawnTriangles,
    flares: spawnFlares,
    laser: spawnLaser,
  };

  return {
    spawn(origin: THREE.Vector3, normal: THREE.Vector3) {
      let index = Math.floor(Math.random() * kinds.length);
      if (index === last) {
        index = (index + 1 + Math.floor(Math.random() * (kinds.length - 1))) % kinds.length;
      }
      last = index;
      const kind = kinds[index];
      if (effects.length >= 5) effects.shift()?.kill();
      const safeNormal = normal.clone();
      if (safeNormal.lengthSq() < 1e-6) safeNormal.set(0, 1, 0);
      safeNormal.normalize();
      const placed = origin.clone().addScaledVector(safeNormal, 0.16);
      const fx = builders[kind](placed, safeNormal);
      scene.add(fx.group);
      effects.push(fx);
      return kind;
    },
    update(dt: number) {
      for (let i = effects.length - 1; i >= 0; i -= 1) {
        const fx = effects[i];
        fx.age += dt;
        fx.update(dt, fx.age, Math.min(1, fx.age / fx.life));
        if (fx.age >= fx.life) {
          fx.kill();
          effects.splice(i, 1);
        }
      }
    },
    dispose() {
      while (effects.length) effects.pop()?.kill();
      ringGeo.dispose();
      triGeo.dispose();
      flareGeo.dispose();
      flashGeo.dispose();
      headGeo.dispose();
      octaGeo.dispose();
      beamGeo.dispose();
      sheetGeo.dispose();
      boltGeo.dispose();
      soft.dispose();
    },
  };
}
