import * as THREE from "three";

const SERIF = "'Cormorant Garamond', Palatino, 'Palatino Linotype', Georgia, serif";
const SANS = "Outfit, 'Segoe UI', 'Helvetica Neue', sans-serif";

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function fillTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
) {
  const chars = Array.from(text);
  if (!chars.length) return;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + tracking * (chars.length - 1);
  let cursor = x - total / 2;
  const previous = ctx.textAlign;
  ctx.textAlign = "left";
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cursor, y);
    cursor += widths[i] + tracking;
  });
  ctx.textAlign = previous;
}

function fitSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  start: number,
  weight: string,
  family: string,
) {
  let size = start;
  while (size > 34) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return size;
}

export function makeSoftTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create particle texture");
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.22, "rgba(255,255,255,0.82)");
  glow.addColorStop(0.5, "rgba(255,255,255,0.22)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function makeBrushTextures(size = 256) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const streak =
        Math.sin(y * 0.9 + Math.sin(x * 0.04) * 2) * 0.34 +
        Math.sin(y * 7.2 + x * 0.02) * 0.12 +
        Math.sin(y * 21.0) * 0.045;
      const scratch = Math.abs(Math.sin(x * 0.17 + y * 0.8)) > 0.986 ? 0.75 : 0;
      height[y * size + x] = streak + scratch;
    }
  }

  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = size;
  normalCanvas.height = size;
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const nctx = normalCanvas.getContext("2d");
  const rctx = roughCanvas.getContext("2d");
  if (!nctx || !rctx) throw new Error("Unable to create brush maps");
  const nimg = nctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);

  const sample = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (sample(x - 1, y) - sample(x + 1, y)) * 2.1;
      const dy = (sample(x, y - 1) - sample(x, y + 1)) * 2.1;
      const len = Math.hypot(dx, dy, 1) || 1;
      const i = (y * size + x) * 4;
      nimg.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = (1 / len) * 0.5 * 255 + 127.5;
      nimg.data[i + 3] = 255;
      const rough = Math.max(0, Math.min(255, 168 + sample(x, y) * 62));
      rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = rough;
      rimg.data[i + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  return { normalMap, roughnessMap };
}

export function repeatTexture(texture: THREE.Texture, x: number, y: number) {
  const clone = texture.clone();
  clone.wrapS = clone.wrapT = THREE.RepeatWrapping;
  clone.repeat.set(x, y);
  clone.needsUpdate = true;
  return clone;
}

export function makeDialTexture() {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create dial texture");
  const c = size / 2;
  ctx.translate(c, c);
  ctx.strokeStyle = "rgba(243, 214, 140, 0.9)";
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 12]);
  ctx.beginPath();
  ctx.arc(0, 0, 470, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([2, 9]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 424, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 96; i += 1) {
    const angle = (i / 96) * Math.PI * 2;
    const major = i % 8 === 0;
    const inner = major ? 386 : 408;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * 456, Math.sin(angle) * 456);
    ctx.strokeStyle = major ? "rgba(255, 236, 190, 0.95)" : "rgba(212, 175, 55, 0.45)";
    ctx.lineWidth = major ? 3 : 1.2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 236, 190, 0.8)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makeMonolithTexture(step: {
  id: string;
  face: readonly string[];
  rows: readonly (readonly [string, string])[];
}) {
  const w = 1024;
  const h = 2048;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create monolith texture");

  const background = ctx.createLinearGradient(0, 0, 0, h);
  background.addColorStop(0, "#1b1915");
  background.addColorStop(0.42, "#0d0e12");
  background.addColorStop(1, "#1a140e");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(255, 220, 150, 0.028)";
  for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1);

  const glow = ctx.createRadialGradient(w / 2, 540, 30, w / 2, 540, 460);
  glow.addColorStop(0, "rgba(212, 168, 64, 0.3)");
  glow.addColorStop(1, "rgba(212, 168, 64, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(231, 197, 107, 0.92)";
  ctx.lineWidth = 8;
  roundRect(ctx, 44, 44, w - 88, h - 88, 36);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 236, 190, 0.28)";
  ctx.lineWidth = 2;
  roundRect(ctx, 68, 68, w - 136, h - 136, 24);
  ctx.stroke();

  ctx.strokeStyle = "#f3ddaa";
  ctx.lineWidth = 4;
  const corners: Array<[number, number, number, number]> = [
    [44, 44, 1, 1],
    [w - 44, 44, -1, 1],
    [44, h - 44, 1, -1],
    [w - 44, h - 44, -1, -1],
  ];
  corners.forEach(([x, y, sx, sy]) => {
    ctx.beginPath();
    ctx.moveTo(x, y + sy * 54);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * 54, y);
    ctx.stroke();
  });

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(240, 214, 150, 0.7)";
  ctx.font = `500 36px ${SANS}`;
  fillTracked(ctx, "WORKFLOW", w / 2, 200, 14);

  ctx.textAlign = "right";
  ctx.font = `500 26px ${SANS}`;
  ctx.fillStyle = "rgba(231, 197, 107, 0.5)";
  ctx.fillText("ASTO", w - 100, 198);
  ctx.textAlign = "center";

  ctx.fillStyle = "#f8e7b6";
  ctx.font = `600 292px ${SERIF}`;
  ctx.fillText(step.id, w / 2, 548);

  ctx.strokeStyle = "rgba(231, 197, 107, 0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(168, 640);
  ctx.lineTo(w - 168, 640);
  ctx.stroke();
  ctx.save();
  ctx.translate(w / 2, 640);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#f0d48a";
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();

  let y = 790;
  step.face.forEach((line) => {
    const size = fitSize(ctx, line, 780, 92, "600", SANS);
    ctx.font = `600 ${size}px ${SANS}`;
    ctx.fillStyle = "#f6e6bf";
    fillTracked(ctx, line, w / 2, y, 3);
    y += size + 26;
  });

  y += 36;
  step.rows.forEach((row) => {
    ctx.fillStyle = "rgba(231, 197, 107, 0.07)";
    roundRect(ctx, 120, y, w - 240, 108, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(231, 197, 107, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.font = `500 26px ${SANS}`;
    ctx.fillStyle = "rgba(231, 197, 107, 0.72)";
    ctx.fillText(row[0], 156, y + 64);
    ctx.textAlign = "right";
    ctx.font = `600 36px ${SANS}`;
    ctx.fillStyle = "#fff3cf";
    ctx.fillText(row[1], w - 156, y + 66);
    ctx.textAlign = "center";
    y += 128;
  });

  ctx.fillStyle = "rgba(240, 214, 150, 0.58)";
  ctx.font = `500 30px ${SANS}`;
  fillTracked(ctx, "TAP TO OPEN", w / 2, h - 132, 8);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makePlaqueTexture() {
  const w = 2048;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create plaque texture");
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(8, 7, 10, 0.46)";
  roundRect(ctx, 20, 28, w - 40, h - 56, 32);
  ctx.fill();
  ctx.strokeStyle = "rgba(240, 208, 120, 0.85)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 244, 214, 0.28)";
  ctx.lineWidth = 1.5;
  roundRect(ctx, 40, 48, w - 80, h - 96, 22);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#f8e7b6";
  ctx.font = `600 168px ${SERIF}`;
  ctx.fillText("ASTO WEB", w / 2, 230);
  ctx.strokeStyle = "rgba(231, 197, 107, 0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 280, 268);
  ctx.lineTo(w / 2 + 280, 268);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 236, 190, 0.82)";
  ctx.font = `500 42px ${SANS}`;
  fillTracked(ctx, "CALLER WORKSPACE", w / 2, 340, 12);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makeBadgeTexture(id: string) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create badge texture");
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(12, 10, 8, 0.88)";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#e7c56b";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 86, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 236, 190, 0.45)";
  ctx.stroke();
  ctx.fillStyle = "#f8e7b6";
  ctx.font = `600 92px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(id, size / 2, size / 2 + 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
