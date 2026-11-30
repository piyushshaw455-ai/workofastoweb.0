import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { STEPS } from "@/data/workspace";
import { EFFECT_LABEL, createEffectSystem } from "./effects";
import {
  makeBadgeTexture,
  makeBrushTextures,
  makeDialTexture,
  makeMonolithTexture,
  makePlaqueTexture,
  makeSoftTexture,
  repeatTexture,
} from "./textures";

export type SceneHooks = {
  onHover: (index: number | null) => void;
  onSelect: (index: number) => void;
  onReady: () => void;
  onError: () => void;
  onBurst: (label: string) => void;
};

export type CommandApi = {
  dispose: () => void;
  select: (index: number) => void;
  clearSelection: () => void;
  resetView: () => void;
};

const TARGET = new THREE.Vector3(0, 1.42, 0.2);
const SLAB_W = 1.24;
const SLAB_H = 2.32;
const SLAB_D = 0.16;
const PORTAL = new THREE.Vector3(0, 1.88, -1.15);

type Monolith = {
  index: number;
  body: THREE.Group;
  baseY: number;
  phase: number;
  frameMat: THREE.MeshPhysicalMaterial;
  screenMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.LineBasicMaterial;
  light: THREE.PointLight;
  poolMat: THREE.MeshBasicMaterial;
  hover: number;
  selected: number;
};

function waitFonts() {
  if (!document.fonts?.load) return Promise.resolve();
  const ready =
    document.fonts.check("600 64px 'Cormorant Garamond'") && document.fonts.check("500 28px Outfit");
  if (ready) return Promise.resolve();
  return Promise.race([
    Promise.all([
      document.fonts.load("600 64px 'Cormorant Garamond'"),
      document.fonts.load("500 28px Outfit"),
    ]).catch(() => undefined),
    new Promise((resolve) => window.setTimeout(resolve, 500)),
  ]);
}

function buildFrame(w: number, h: number, d: number, thickness: number) {
  const parts: THREE.BufferGeometry[] = [];
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const corners = [
    new THREE.Vector3(-hw, -hh, -hd),
    new THREE.Vector3(hw, -hh, -hd),
    new THREE.Vector3(hw, hh, -hd),
    new THREE.Vector3(-hw, hh, -hd),
    new THREE.Vector3(-hw, -hh, hd),
    new THREE.Vector3(hw, -hh, hd),
    new THREE.Vector3(hw, hh, hd),
    new THREE.Vector3(-hw, hh, hd),
  ];
  const edges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const zAxis = new THREE.Vector3(0, 0, 1);
  edges.forEach(([a, b]) => {
    const start = corners[a];
    const end = corners[b];
    const length = start.distanceTo(end);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dir = end.clone().sub(start).normalize();
    const box = new THREE.BoxGeometry(thickness, thickness, length + thickness * 0.2);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(zAxis, dir);
    box.applyMatrix4(new THREE.Matrix4().compose(mid, quaternion, new THREE.Vector3(1, 1, 1)));
    parts.push(box);
  });
  const cap = new THREE.BoxGeometry(w + thickness, thickness * 0.72, d + thickness);
  cap.translate(0, hh + thickness * 0.12, 0);
  parts.push(cap);
  const foot = new THREE.BoxGeometry(w * 0.58, thickness * 0.55, d + thickness);
  foot.translate(0, -hh - thickness * 0.08, 0);
  parts.push(foot);
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  return merged;
}

function makeEnvironment(renderer: THREE.WebGLRenderer) {
  const env = new THREE.Scene();
  env.add(new THREE.HemisphereLight(0xffe7c4, 0x101014, 1.4));
  const addPanel = (color: number, x: number, y: number, z: number, ry: number, w: number, h: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    env.add(mesh);
  };
  addPanel(0xffe6b0, 0, 4.2, -8, 0, 12, 4);
  addPanel(0xfff8ea, 8, 2.2, 1, -Math.PI / 2, 5, 3.2);
  addPanel(0xc4893a, -7.5, 1, 2, Math.PI / 2, 3.4, 6);
  addPanel(0x22232c, 0, -5, 2, 0, 16, 8);
  addPanel(0x1a140c, 0, 2.4, 8, Math.PI, 8, 4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(env, 0.14).texture;
  pmrem.dispose();
  env.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const material = obj.material;
      if (!Array.isArray(material)) material.dispose();
    }
  });
  return map;
}

export function mountCommandCenter(canvas: HTMLCanvasElement, hooks: SceneHooks): CommandApi {
  let disposed = false;
  let stop = () => {};
  const live: {
    select?: (index: number) => void;
    clear?: () => void;
    reset?: () => void;
  } = {};
  let queuedSelect: number | null = null;
  let queuedClear = false;
  let queuedReset = false;

  void (async () => {
    await waitFonts();
    if (disposed) return;
    try {
      stop = start();
      if (disposed) {
        stop();
        return;
      }
      if (queuedSelect !== null) live.select?.(queuedSelect);
      if (queuedClear) live.clear?.();
      if (queuedReset) live.reset?.();
    } catch (error) {
      console.error(error);
      if (!disposed) hooks.onError();
    }
  })();

  return {
    dispose() {
      disposed = true;
      stop();
      stop = () => {};
    },
    select(index) {
      if (live.select) live.select(index);
      else queuedSelect = index;
    },
    clearSelection() {
      if (live.clear) live.clear();
      else queuedClear = true;
    },
    resetView() {
      if (live.reset) live.reset();
      else queuedReset = true;
    },
  };

  function start() {
    const mobile = window.matchMedia("(max-width: 800px)").matches;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.6));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x07060b, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07060b);
    scene.environment = makeEnvironment(renderer);
    scene.environmentIntensity = 1.22;

    const camera = new THREE.PerspectiveCamera(36, 1, 0.08, 220);
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.rotateSpeed = mobile ? 0.58 : 0.72;
    controls.zoomSpeed = 0.72;
    controls.autoRotateSpeed = 0.28;
    controls.minDistance = 5.1;
    controls.maxDistance = 18;
    controls.minPolarAngle = 0.28;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.zoomToCursor = true;
    controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    controls.enabled = false;

    const finalPos = new THREE.Vector3(0.06, 2.5, 8.9);
    const introFrom = new THREE.Vector3();
    const resetFrom = new THREE.Vector3();
    const resetTargetFrom = new THREE.Vector3();
    let introT = 0;
    let introDone = false;
    let resetting = false;
    let resetT = 0;
    let idle = 0;
    let selected = -1;
    let hovered = -1;
    let lightKick = 0;
    let announced = false;
    let degraded = false;
    let warmed = false;
    let fpsAccum = 0;
    let fpsFrames = 0;

    const frame = (moveCamera: boolean) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width < 2 || height < 2) return;
      const aspect = width / height;
      const portrait = aspect < 0.86;
      camera.aspect = aspect;
      camera.fov = portrait ? 52 : aspect < 1.2 ? 44 : 38;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      finalPos.set(portrait ? 0.15 : 0.08, portrait ? 2.85 : 2.15, portrait ? 12.4 : 9.85);
      if (moveCamera) {
        introFrom.copy(finalPos).add(new THREE.Vector3(0.5, 1.65, 3.6));
        camera.position.copy(introFrom);
        controls.target.copy(TARGET);
      }
    };
    frame(true);

    const hemi = new THREE.HemisphereLight(0xffe6c4, 0x0b0b10, 0.42);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff2d4, Math.PI * 1.45);
    key.position.set(5.4, 8.6, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 24;
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.028;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8d93ad, 0.55);
    fill.position.set(-6.5, 3.2, -3.5);
    scene.add(fill);
    const rimLight = new THREE.DirectionalLight(0xe8c27a, 1.15);
    rimLight.position.set(0.4, 3.4, -7.5);
    scene.add(rimLight);
    const portalLight = new THREE.PointLight(0xffc86a, 16, 14, 2);
    portalLight.position.copy(PORTAL);
    scene.add(portalLight);
    const follow = new THREE.PointLight(0xffe1a8, 0, 6.5, 2);
    scene.add(follow);
    const followTarget = new THREE.Vector3();
    let followWant = 0;

    const soft = makeSoftTexture();
    const brush = makeBrushTextures();
    const bodyNormal = repeatTexture(brush.normalMap, 1.2, 2.4);
    const bodyRough = repeatTexture(brush.roughnessMap, 1.2, 2.4);
    const goldNormal = repeatTexture(brush.normalMap, 2, 1);
    const goldRough = repeatTexture(brush.roughnessMap, 2, 1);

    const blackMat = new THREE.MeshPhysicalMaterial({
      color: 0x2b2926,
      metalness: 1,
      roughness: 0.34,
      normalMap: bodyNormal,
      roughnessMap: bodyRough,
      normalScale: new THREE.Vector2(0.32, 0.32),
      clearcoat: 0.38,
      clearcoatRoughness: 0.36,
      envMapIntensity: 1.25,
    });
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4a64a,
      metalness: 1,
      roughness: 0.3,
      emissive: 0x5a3e12,
      emissiveIntensity: 0.16,
      normalMap: goldNormal,
      roughnessMap: goldRough,
      normalScale: new THREE.Vector2(0.22, 0.22),
      clearcoat: 0.08,
      envMapIntensity: 1.3,
    });

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(96, 32, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `
          varying vec3 vPos;
          void main() {
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vPos;
          void main() {
            vec3 dir = normalize(vPos);
            float h = dir.y * 0.5 + 0.5;
            vec3 col = mix(vec3(0.012, 0.01, 0.014), vec3(0.07, 0.045, 0.03), smoothstep(0.0, 0.45, h));
            col = mix(col, vec3(0.02, 0.015, 0.04), smoothstep(0.45, 1.0, h));
            float glow = pow(max(dot(dir, normalize(vec3(0.04, 0.18, -0.55))), 0.0), 9.0);
            col += vec3(0.32, 0.18, 0.05) * glow * 0.5;
            col += vec3(0.1, 0.06, 0.02) * pow(1.0 - abs(dir.y), 8.0) * 0.22;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    sky.frustumCulled = false;
    scene.add(sky);

    const starCount = mobile ? 380 : 820;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const starSizes = new Float32Array(starCount);
    const starPhases = new Float32Array(starCount);
    const starColor = new THREE.Color();
    for (let i = 0; i < starCount; i += 1) {
      const radius = 26 + Math.random() * 52;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi) * 0.72;
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      const roll = Math.random();
      if (roll > 0.9) starColor.set("#f0d090");
      else if (roll > 0.78) starColor.set("#d5defc");
      else starColor.set("#ffffff");
      starColor.multiplyScalar(0.55 + Math.random() * 0.55);
      starColors[i * 3] = starColor.r;
      starColors[i * 3 + 1] = starColor.g;
      starColors[i * 3 + 2] = starColor.b;
      starSizes[i] = Math.random() > 0.94 ? 2.6 + Math.random() : 0.7 + Math.random() * 1.1;
      starPhases[i] = Math.random() * Math.PI * 2;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute("aColor", new THREE.BufferAttribute(starColors, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(starSizes, 1));
    starGeo.setAttribute("aPhase", new THREE.BufferAttribute(starPhases, 1));
    const stars = new THREE.Points(
      starGeo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: { uTime: { value: 0 }, uMap: { value: soft } },
        vertexShader: `
          attribute float aSize;
          attribute float aPhase;
          attribute vec3 aColor;
          varying vec3 vColor;
          varying float vPhase;
          void main() {
            vColor = aColor;
            vPhase = aPhase;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * (300.0 / max(8.0, -mv.z));
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform sampler2D uMap;
          varying vec3 vColor;
          varying float vPhase;
          void main() {
            float tw = 0.62 + 0.38 * sin(uTime * (1.05 + vPhase * 0.12) + vPhase);
            float a = texture2D(uMap, gl_PointCoord).a;
            if (a < 0.05) discard;
            gl_FragColor = vec4(vColor * tw, a);
          }
        `,
      }),
    );
    scene.add(stars);

    const nebulaMat = new THREE.SpriteMaterial({
      map: soft,
      color: 0xc48a3a,
      transparent: true,
      opacity: 0.07,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    [
      [10, 7, -20],
      [-16, 4, -14],
      [2, -1, -24],
    ].forEach(([x, y, z], i) => {
      const sprite = new THREE.Sprite(nebulaMat);
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(14 + i * 4);
      scene.add(sprite);
    });

    const dustCount = mobile ? 180 : 380;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustColors = new Float32Array(dustCount * 3);
    const dustVel = new Float32Array(dustCount * 3);
    const dustPhase = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
      const radius = Math.random() * 6.4;
      const angle = Math.random() * Math.PI * 2;
      dustPositions[i * 3] = Math.cos(angle) * radius;
      dustPositions[i * 3 + 1] = -0.2 + Math.random() * 4.8;
      dustPositions[i * 3 + 2] = Math.sin(angle) * radius * 0.82 - 0.2;
      dustPhase[i] = Math.random() * Math.PI * 2;
      starColor.setHSL(0.12, 0.62, 0.48 + Math.random() * 0.38);
      dustColors[i * 3] = starColor.r;
      dustColors[i * 3 + 1] = starColor.g;
      dustColors[i * 3 + 2] = starColor.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    dustGeo.setAttribute("color", new THREE.BufferAttribute(dustColors, 3));
    const dust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        size: mobile ? 0.055 : 0.045,
        map: soft,
        vertexColors: true,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    scene.add(dust);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6.35, 80),
      new THREE.MeshPhysicalMaterial({
        color: 0x14131a,
        metalness: 0.82,
        roughness: 0.4,
        clearcoat: 0.62,
        clearcoatRoughness: 0.32,
        envMapIntensity: 1.1,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const deck = new THREE.Group();
    scene.add(deck);
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(5.55, 80),
      new THREE.MeshBasicMaterial({
        map: makeDialTexture(),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    dial.rotation.x = -Math.PI / 2;
    dial.position.y = 0.018;
    deck.add(dial);
    const grid = new THREE.Mesh(
      new THREE.CircleGeometry(6.2, 72),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec3 vWorld;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: `
          varying vec3 vWorld;
          uniform float uTime;
          void main() {
            vec2 p = vWorld.xz;
            float r = length(p);
            float fade = smoothstep(6.2, 2.2, r);
            float rings = 0.0;
            for (int i = 1; i <= 7; i++) {
              rings += smoothstep(0.018, 0.0, abs(r - float(i) * 0.8));
            }
            float ang = atan(p.y, p.x);
            float spokes = smoothstep(0.02, 0.0, abs(fract(ang * 1.909859) - 0.5) - 0.47);
            spokes *= smoothstep(6.0, 0.3, r) * 0.32;
            float crosshair = (smoothstep(0.012, 0.0, abs(p.x)) + smoothstep(0.012, 0.0, abs(p.z))) * smoothstep(2.4, 0.15, r);
            float sweep = smoothstep(0.07, 0.0, abs(fract(ang / 6.283185 - uTime * 0.035) - 0.015));
            sweep *= smoothstep(5.6, 0.4, r) * 0.5;
            float pulse = 0.74 + 0.26 * sin(uTime * 0.8 - r * 0.4);
            float alpha = (rings * 0.55 + spokes + crosshair * 0.35 + sweep) * fade * pulse;
            vec3 col = mix(vec3(0.62, 0.42, 0.12), vec3(1.0, 0.88, 0.55), clamp(rings, 0.0, 1.0));
            gl_FragColor = vec4(col, alpha * 0.7);
          }
        `,
      }),
    );
    grid.rotation.x = -Math.PI / 2;
    grid.position.y = 0.02;
    deck.add(grid);
    [2.15, 3.55, 5.15].forEach((radius, i) => {
      const inlay = new THREE.Mesh(new THREE.TorusGeometry(radius, i === 1 ? 0.014 : 0.01, 10, 140), goldMat);
      inlay.rotation.x = Math.PI / 2;
      inlay.position.y = 0.012;
      deck.add(inlay);
    });
    const floorRim = new THREE.Mesh(new THREE.TorusGeometry(6.28, 0.02, 12, 140), goldMat);
    floorRim.rotation.x = Math.PI / 2;
    floorRim.position.y = 0.02;
    deck.add(floorRim);

    const tickGeo = new THREE.BoxGeometry(0.018, 0.045, 0.09);
    const ticks = new THREE.InstancedMesh(tickGeo, goldMat, 72);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 72; i += 1) {
      const angle = (i / 72) * Math.PI * 2;
      const major = i % 6 === 0;
      dummy.position.set(Math.cos(angle) * 6.05, 0.04, Math.sin(angle) * 6.05);
      dummy.scale.set(1, major ? 1.7 : 1, major ? 1.45 : 1);
      dummy.lookAt(0, 0.04, 0);
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
    }
    ticks.instanceMatrix.needsUpdate = true;
    scene.add(ticks);

    const underglow = new THREE.Mesh(
      new THREE.CircleGeometry(4.8, 48),
      new THREE.MeshBasicMaterial({
        map: soft,
        color: 0xc4923c,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = -0.45;
    scene.add(underglow);

    const portal = new THREE.Group();
    portal.position.copy(PORTAL);
    scene.add(portal);
    const mainRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.048, 24, 160), goldMat);
    mainRing.castShadow = true;
    portal.add(mainRing);
    const tiltRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.9, 0.016, 12, 140),
      goldMat,
    );
    tiltRing.rotation.x = 1.02;
    tiltRing.rotation.z = 0.35;
    portal.add(tiltRing);
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.36, 0.014, 12, 120),
      new THREE.MeshBasicMaterial({ color: 0xffe7b0, toneMapped: false }),
    );
    portal.add(innerRing);
    const outerGlow = new THREE.Mesh(
      new THREE.TorusGeometry(2.08, 0.009, 8, 100),
      new THREE.MeshBasicMaterial({
        color: 0xf0d078,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    portal.add(outerGlow);
    const energy = new THREE.Mesh(
      new THREE.CircleGeometry(1.26, 64),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            if (r > 1.0) discard;
            float a = atan(p.y, p.x);
            float spiral = 0.5 + 0.5 * sin(a * 6.0 - uTime * 1.5 + r * 12.0);
            float spiral2 = 0.5 + 0.5 * sin(-a * 3.0 + uTime * 0.7 - r * 8.0);
            float bands = smoothstep(0.04, 0.0, abs(fract(r * 5.0 - uTime * 0.28) - 0.5) - 0.42);
            float core = smoothstep(0.4, 0.0, r);
            float rimFade = smoothstep(1.0, 0.62, r);
            float alpha = rimFade * (0.15 + spiral * 0.36 + bands * 0.42) + core * 0.65;
            vec3 col = mix(vec3(0.42, 0.22, 0.05), vec3(0.95, 0.72, 0.28), spiral2);
            col = mix(col, vec3(1.0, 0.96, 0.82), core * 0.8 + bands * 0.35);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
    energy.position.z = 0.01;
    portal.add(energy);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const beams = new THREE.Group();
    for (let i = 0; i < 4; i += 1) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 2.45), beamMat);
      beam.rotation.y = (i / 4) * Math.PI;
      beams.add(beam);
    }
    portal.add(beams);
    const plaqueTex = makePlaqueTexture();
    const plaqueMat = new THREE.MeshBasicMaterial({
      map: plaqueTex,
      transparent: true,
      toneMapped: false,
      depthWrite: false,
    });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.42), plaqueMat);
    plaque.position.set(0, 0.78, 0.08);
    portal.add(plaque);
    const plaqueBack = plaque.clone();
    plaqueBack.position.z = -0.08;
    plaqueBack.rotation.y = Math.PI;
    portal.add(plaqueBack);

    const shardGeo = new THREE.OctahedronGeometry(0.055, 0);
    const shards = Array.from({ length: mobile ? 6 : 10 }, (_, i) => {
      const mesh = new THREE.Mesh(shardGeo, i % 2 ? goldMat : goldMat);
      portal.add(mesh);
      return {
        mesh,
        radius: 1.7 + (i % 3) * 0.14,
        speed: 0.22 + (i % 5) * 0.06,
        phase: (i / 10) * Math.PI * 2,
        yAmp: 0.28 + (i % 4) * 0.1,
      };
    });

    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 48),
      new THREE.MeshBasicMaterial({
        map: soft,
        color: 0xffc86a,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(PORTAL.x, 0.025, PORTAL.z);
    scene.add(pool);
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.72, 2.15, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd78a,
        transparent: true,
        opacity: 0.07,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    column.position.set(PORTAL.x, 1.05, PORTAL.z);
    scene.add(column);

    const frameGeo = buildFrame(SLAB_W + 0.05, SLAB_H + 0.05, SLAB_D + 0.05, 0.03);
    const screenGeo = new THREE.PlaneGeometry(SLAB_W * 0.86, SLAB_H * 0.9);
    const hitGeo = new THREE.BoxGeometry(SLAB_W + 0.5, SLAB_H + 0.42, SLAB_D + 0.7);
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    const poolGeo = new THREE.CircleGeometry(0.72, 32);
    const placements = [
      { x: -3.05, z: 1.35, rot: 0.42, phase: 0.4 },
      { x: 0, z: 2.35, rot: 0, phase: 1.8 },
      { x: 3.05, z: 1.35, rot: -0.42, phase: 3.1 },
    ];
    const monoliths: Monolith[] = [];
    const hitMeshes: THREE.Object3D[] = [];
    const surfaceMeshes: THREE.Object3D[] = [floor, mainRing];
    const links: Array<{ anchor: THREE.Object3D; rod: THREE.Mesh; orb: THREE.Mesh; phase: number }> = [];
    const rodGeo = new THREE.CylinderGeometry(0.007, 0.007, 1, 6);
    const filamentMat = new THREE.MeshBasicMaterial({
      color: 0xe7c56b,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xf0d48a,
      emissive: 0xffe1a0,
      emissiveIntensity: 1.15,
      metalness: 1,
      roughness: 0.22,
    });

    if (!frameGeo) throw new Error("Unable to build monolith frame");

    placements.forEach((place, index) => {
      const step = STEPS[index];
      const rig = new THREE.Group();
      rig.position.set(place.x, 0, place.z);
      rig.rotation.y = place.rot;
      scene.add(rig);

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.6, 0.1, 32), blackMat);
      plinth.position.y = 0.05;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      rig.add(plinth);
      const plinthRing = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.014, 8, 40), goldMat);
      plinthRing.rotation.x = Math.PI / 2;
      plinthRing.position.y = 0.1;
      rig.add(plinthRing);

      const body = new THREE.Group();
      body.position.y = 1.34;
      rig.add(body);
      const slab = new THREE.Mesh(new RoundedBoxGeometry(SLAB_W, SLAB_H, SLAB_D, 4, 0.035), blackMat);
      slab.castShadow = true;
      slab.receiveShadow = true;
      body.add(slab);
      surfaceMeshes.push(slab);

      const frameMat = goldMat.clone();
      frameMat.emissive = new THREE.Color(0xd4af37);
      frameMat.emissiveIntensity = 0.22;
      const frame = new THREE.Mesh(frameGeo, frameMat);
      body.add(frame);

      const tex = makeMonolithTexture(step);
      const screenMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(0xffe6b0),
        emissiveIntensity: 0.62,
        roughness: 0.58,
        metalness: 0.08,
        envMapIntensity: 0.35,
      });
      const screen = new THREE.Mesh(screenGeo, screenMat);
      screen.position.z = SLAB_D / 2 + 0.012;
      body.add(screen);
      const back = new THREE.Mesh(screenGeo, screenMat);
      back.position.z = -SLAB_D / 2 - 0.012;
      back.rotation.y = Math.PI;
      body.add(back);

      const edgeMat = new THREE.LineBasicMaterial({
        color: 0xfff1c4,
        transparent: true,
        opacity: 0,
        toneMapped: false,
      });
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(SLAB_W + 0.08, SLAB_H + 0.08, SLAB_D + 0.08)),
        edgeMat,
      );
      body.add(edges);

      const scanMat = new THREE.MeshBasicMaterial({
        color: 0xfff1c4,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const scan = new THREE.Mesh(new THREE.PlaneGeometry(SLAB_W * 0.78, 0.035), scanMat);
      scan.position.z = SLAB_D / 2 + 0.02;
      body.add(scan);

      const badge = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeBadgeTexture(step.id),
          transparent: true,
          depthWrite: false,
        }),
      );
      badge.position.set(0, SLAB_H / 2 + 0.36, 0);
      badge.scale.set(0.46, 0.46, 1);
      body.add(badge);

      const light = new THREE.PointLight(0xffe1a3, 0, 2.6, 2);
      light.position.set(0, 0.2, 0.72);
      body.add(light);

      const poolMat = new THREE.MeshBasicMaterial({
        map: soft,
        color: 0xffd78a,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const glowPool = new THREE.Mesh(poolGeo, poolMat);
      glowPool.rotation.x = -Math.PI / 2;
      glowPool.position.y = 0.03;
      rig.add(glowPool);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.position.y = 1.34;
      hit.userData.index = index;
      rig.add(hit);
      hitMeshes.push(hit);

      const anchor = new THREE.Object3D();
      anchor.position.set(0, SLAB_H / 2 + 0.08, 0);
      body.add(anchor);
      const rod = new THREE.Mesh(rodGeo, filamentMat);
      scene.add(rod);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), orbMat);
      scene.add(orb);
      links.push({ anchor, rod, orb, phase: place.phase });

      monoliths.push({
        index,
        body,
        baseY: 1.34,
        phase: place.phase,
        frameMat,
        screenMat,
        edgeMat,
        light,
        poolMat,
        hover: 0,
        selected: 0,
      });
      monoliths[index].body.userData.scan = scan;
      monoliths[index].body.userData.scanMat = scanMat;
    });

    const effects = createEffectSystem(scene, mobile);
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vDelta = new THREE.Vector3();
    const vDir = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);
    let pointerInside = false;
    let downId = -1;
    let downX = 0;
    let downY = 0;
    let moved = false;
    const clock = new THREE.Clock();
    let raf = 0;
    let running = true;

    const setMouse = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const setHover = (index: number) => {
      if (hovered === index) return;
      hovered = index;
      hooks.onHover(index >= 0 ? index : null);
    };

    const cancelIntro = () => {
      if (introDone) return;
      introDone = true;
      controls.enabled = true;
    };

    const impulseDust = (origin: THREE.Vector3) => {
      for (let i = 0; i < dustCount; i += 1) {
        const dx = dustPositions[i * 3] - origin.x;
        const dy = dustPositions[i * 3 + 1] - origin.y;
        const dz = dustPositions[i * 3 + 2] - origin.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > 9 || distSq < 0.0001) continue;
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / 3) * 3.1;
        if (force <= 0) continue;
        dustVel[i * 3] += (dx / dist) * force;
        dustVel[i * 3 + 1] += (dy / dist) * force * 0.7 + 0.35;
        dustVel[i * 3 + 2] += (dz / dist) * force;
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary) return;
      downId = event.pointerId;
      downX = event.clientX;
      downY = event.clientY;
      moved = false;
      idle = 0;
      controls.autoRotate = false;
      cancelIntro();
      if (resetting) {
        resetting = false;
        controls.enabled = true;
      }
      setMouse(event);
    };
    const onPointerMove = (event: PointerEvent) => {
      pointerInside = true;
      setMouse(event);
      if (event.pointerId === downId) {
        const dx = event.clientX - downX;
        const dy = event.clientY - downY;
        if (dx * dx + dy * dy > 64) moved = true;
      }
      idle = 0;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!event.isPrimary || event.pointerId !== downId) return;
      downId = -1;
      if (moved) return;
      setMouse(event);
      raycaster.setFromCamera(mouse, camera);
      const monoHits = raycaster.intersectObjects(hitMeshes, false);
      const surfaceHits = raycaster.intersectObjects(surfaceMeshes, false);
      const origin = new THREE.Vector3();
      const normal = new THREE.Vector3(0, 1, 0);
      if (surfaceHits.length > 0) {
        const hit = surfaceHits[0];
        origin.copy(hit.point);
        if (hit.face) normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      } else {
        origin.copy(camera.position).addScaledVector(raycaster.ray.direction, 6.5);
        normal.copy(raycaster.ray.direction).multiplyScalar(-1);
      }
      const kind = effects.spawn(origin, normal);
      impulseDust(origin);
      lightKick = 1;
      hooks.onBurst(EFFECT_LABEL[kind]);
      if (monoHits.length > 0) {
        selected = monoHits[0].object.userData.index as number;
        hooks.onSelect(selected);
        if (navigator.vibrate) navigator.vibrate(8);
      }
    };
    const onPointerLeave = () => {
      pointerInside = false;
      setHover(-1);
      followWant = 0;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") clock.getDelta();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibility);
    const resizeObserver = new ResizeObserver(() => frame(false));
    resizeObserver.observe(canvas);

    live.select = (index) => {
      selected = index;
    };
    live.clear = () => {
      selected = -1;
    };
    live.reset = () => {
      resetFrom.copy(camera.position);
      resetTargetFrom.copy(controls.target);
      resetT = 0;
      resetting = true;
      introDone = true;
      controls.enabled = false;
    };

    const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

    const loop = () => {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      if (document.visibilityState === "hidden") return;

      if (resetting) {
        resetT += dt / 0.9;
        const k = ease(resetT);
        camera.position.lerpVectors(resetFrom, finalPos, k);
        controls.target.lerpVectors(resetTargetFrom, TARGET, k);
        camera.lookAt(controls.target);
        if (resetT >= 1) {
          resetting = false;
          controls.enabled = true;
          controls.update();
        }
      } else if (!introDone) {
        introT += dt / 2.15;
        const k = ease(introT);
        camera.position.lerpVectors(introFrom, finalPos, k);
        camera.lookAt(TARGET);
        if (introT >= 1) {
          introDone = true;
          camera.position.copy(finalPos);
          controls.target.copy(TARGET);
          controls.enabled = true;
          controls.update();
        }
      } else {
        idle += dt;
        controls.autoRotate = idle > 7.5;
        controls.update();
      }

      if (pointerInside && downId === -1) {
        canvas.style.cursor = hovered >= 0 ? "pointer" : "grab";
      }

      if (pointerInside) {
        raycaster.setFromCamera(mouse, camera);
        const monoHits = raycaster.intersectObjects(hitMeshes, false);
        setHover(monoHits.length ? (monoHits[0].object.userData.index as number) : -1);
        const surfaceHits = raycaster.intersectObjects(surfaceMeshes, false);
        if (surfaceHits.length) {
          followTarget.copy(surfaceHits[0].point).addScaledVector(yAxis, 0.7);
          followWant = 1.7;
        } else followWant = 0;
      }
      follow.position.lerp(followTarget, 1 - Math.exp(-8 * dt));
      follow.intensity += (followWant - follow.intensity) * (1 - Math.exp(-6 * dt));

      lightKick = Math.max(0, lightKick - dt * 1.35);
      portalLight.intensity = 14 + Math.sin(elapsed * 1.35) * 2.2 + lightKick * 12;
      rimLight.intensity = 0.9 + Math.sin(elapsed * 0.7) * 0.18;
      portal.rotation.y = Math.sin(elapsed * 0.18) * 0.06;
      portal.position.y = PORTAL.y + Math.sin(elapsed * 0.5) * 0.04;
      mainRing.rotation.z = elapsed * 0.08;
      innerRing.rotation.z = -elapsed * 0.32;
      tiltRing.rotation.y = elapsed * 0.16;
      outerGlow.rotation.z = -elapsed * 0.12;
      beams.rotation.y = elapsed * 0.2;
      (energy.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
      (grid.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
      (stars.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
      stars.rotation.y = elapsed * 0.008;
      dial.rotation.z = elapsed * 0.05;
      deck.position.y = Math.sin(elapsed * 0.4) * 0.02;
      (pool.material as THREE.MeshBasicMaterial).opacity = 0.24 + Math.sin(elapsed * 1.4) * 0.08;
      filamentMat.opacity = 0.14 + Math.sin(elapsed * 1.6) * 0.06;

      shards.forEach((shard) => {
        const angle = elapsed * shard.speed + shard.phase;
        shard.mesh.position.set(
          Math.cos(angle) * shard.radius,
          Math.sin(angle * 1.3) * shard.yAmp,
          Math.sin(angle) * shard.radius * 0.32,
        );
        shard.mesh.rotation.x = elapsed * 0.8 + shard.phase;
        shard.mesh.rotation.y = elapsed * 0.45;
      });

      const beaconWindow = Math.max(0, 1 - elapsed / 6);
      monoliths.forEach((mono) => {
        const hoverTarget = mono.index === hovered ? 1 : 0;
        const selectTarget = mono.index === selected ? 1 : 0;
        mono.hover += (hoverTarget - mono.hover) * (1 - Math.exp(-10 * dt));
        mono.selected += (selectTarget - mono.selected) * (1 - Math.exp(-6 * dt));
        const beacon = beaconWindow * (0.5 + 0.5 * Math.sin(elapsed * 3.1 + mono.phase));
        const bob = Math.sin(elapsed * 0.72 + mono.phase) * 0.055;
        mono.body.position.y = mono.baseY + bob + mono.hover * 0.46 + mono.selected * 0.1;
        const scale = 1 + mono.hover * 0.03;
        mono.body.scale.setScalar(scale);
        mono.frameMat.emissiveIntensity = 0.2 + mono.hover * 1.85 + mono.selected * 0.65 + beacon * 0.55;
        mono.screenMat.emissiveIntensity = 0.38 + mono.hover * 0.55 + mono.selected * 0.28 + beacon * 0.15;
        mono.edgeMat.opacity = mono.hover * 0.95 + mono.selected * 0.28 + beacon * 0.2;
        mono.light.intensity = mono.hover * 3.4 + mono.selected * 1.15 + beacon * 0.25;
        mono.poolMat.opacity = 0.1 + mono.hover * 0.42 + mono.selected * 0.18;
        const scan = mono.body.userData.scan as THREE.Mesh;
        const scanMat = mono.body.userData.scanMat as THREE.MeshBasicMaterial;
        const scanT = (Math.sin(elapsed * 1.05 + mono.phase) * 0.5 + 0.5);
        scan.position.y = -0.95 + scanT * 1.9;
        scanMat.opacity = 0.08 + mono.hover * 0.55 + mono.selected * 0.22;
      });

      links.forEach((link) => {
        link.anchor.getWorldPosition(vA);
        portal.getWorldPosition(vB);
        const u = Math.sin(elapsed * 0.55 + link.phase) * 0.5 + 0.5;
        const s = u * u * (3 - 2 * u);
        link.orb.position.lerpVectors(vA, vB, s);
        vDelta.subVectors(vB, vA);
        const length = vDelta.length();
        if (length > 0.001) {
          link.rod.position.copy(vA).add(vB).multiplyScalar(0.5);
          link.rod.scale.set(1, length, 1);
          link.rod.quaternion.setFromUnitVectors(yAxis, vDir.copy(vDelta).multiplyScalar(1 / length));
        }
      });

      const damp = Math.exp(-1.7 * dt);
      for (let i = 0; i < dustCount; i += 1) {
        const ix = i * 3;
        dustPositions[ix] += Math.sin(elapsed * 0.35 + dustPhase[i]) * dt * 0.08 + dustVel[ix] * dt;
        dustPositions[ix + 1] += Math.cos(elapsed * 0.28 + dustPhase[i]) * dt * 0.05 + dustVel[ix + 1] * dt;
        dustPositions[ix + 2] += Math.cos(elapsed * 0.32 + dustPhase[i]) * dt * 0.06 + dustVel[ix + 2] * dt;
        if (dustPositions[ix + 1] > 5.3) dustPositions[ix + 1] = -0.25;
        if (dustPositions[ix + 1] < -0.45) dustPositions[ix + 1] = 4.8;
        dustVel[ix] *= damp;
        dustVel[ix + 1] *= damp;
        dustVel[ix + 2] *= damp;
      }
      dustGeo.attributes.position.needsUpdate = true;
      effects.update(dt);

      fpsAccum += dt;
      fpsFrames += 1;
      if (!warmed && elapsed > 2.4) {
        warmed = true;
        fpsAccum = 0;
        fpsFrames = 0;
      }
      if (warmed && !degraded && fpsAccum > 1.8) {
        const fps = fpsFrames / fpsAccum;
        if (fps < 48) {
          degraded = true;
          renderer.setPixelRatio(1);
          if (fps < 38) {
            renderer.shadowMap.enabled = false;
            key.castShadow = false;
          }
        }
        fpsAccum = 0;
        fpsFrames = 0;
      }

      renderer.render(scene, camera);
      if (!announced) {
        announced = true;
        hooks.onReady();
      }
    };
    loop();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      controls.dispose();
      effects.dispose();
      const disposedSet = new Set<object>();
      const disposeResource = (resource: { dispose: () => void } | null | undefined) => {
        if (!resource || disposedSet.has(resource)) return;
        disposedSet.add(resource);
        resource.dispose();
      };
      scene.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh ||
          obj instanceof THREE.Points ||
          obj instanceof THREE.Line ||
          obj instanceof THREE.Sprite
        ) {
          disposeResource(obj.geometry);
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
          materials.forEach((material) => {
            if (!material) return;
            Object.values(material).forEach((value) => {
              if (value instanceof THREE.Texture) disposeResource(value);
            });
            disposeResource(material);
          });
        }
      });
      scene.environment?.dispose();
      soft.dispose();
      brush.normalMap.dispose();
      brush.roughnessMap.dispose();
      renderer.dispose();
    };
  }
}
