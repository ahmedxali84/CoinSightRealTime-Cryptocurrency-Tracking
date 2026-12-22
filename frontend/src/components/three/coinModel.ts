import * as THREE from "three";

/**
 * Procedural coin model - nothing is downloaded.
 * Body: a lathe (turned) profile with a raised rim, a chamfered edge and a slightly recessed face.
 * Edge: instanced ridges ("reeding") like a real minted coin.
 * Face: an embossed emblem drawn on a canvas, used as colour map and bump map.
 * Axis: the coin's thickness runs along +Y (rotate the group to face the camera).
 */

export const COIN_RADIUS = 1;
export const COIN_THICKNESS = 0.17;
const RIM = 0.11; // width of the raised rim
const RECESS = 0.014; // how far the face sits below the rim

export function createCoinBodyGeometry(segments = 96) {
  const r = COIN_RADIUS;
  const h = COIN_THICKNESS / 2;
  const profile = [
    [0, -h + RECESS],
    [r - RIM, -h + RECESS],
    [r - RIM + 0.012, -h],
    [r - 0.018, -h],
    [r, -h + 0.018],
    [r, h - 0.018],
    [r - 0.018, h],
    [r - RIM + 0.012, h],
    [r - RIM, h - RECESS],
    [0, h - RECESS],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, segments);
  geometry.computeVertexNormals();
  return geometry;
}

/** Matrices for the edge ridges, around the rim */
export function createReedingMatrices(count = 140) {
  const matrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * (COIN_RADIUS + 0.003), 0, Math.sin(a) * (COIN_RADIUS + 0.003));
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  }
  return matrices;
}

export const REED_SIZE: [number, number, number] = [0.012, COIN_THICKNESS * 0.62, 0.016];
export const FACE_RADIUS = COIN_RADIUS - RIM;
export const FACE_OFFSET = COIN_THICKNESS / 2 - RECESS + 0.0015;

/** Emblem for a coin face: light background (shows the metal), darker raised glyph, fine ring of dots */
export function createFaceTexture(symbol: string, size = 512) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;

  // Brushed-metal radial background
  const bg = ctx.createRadialGradient(c * 0.7, c * 0.6, size * 0.05, c, c, size * 0.55);
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(1, "#d9d9d9");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 0.06;
  for (let r = 8; r < c; r += 3) {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 2 ? "#000" : "#fff";
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Ring of dots near the edge (lime: multiplied with the white metal it shows as lime)
  ctx.fillStyle = "#b5dc3c";
  const dots = 64;
  for (let i = 0; i < dots; i++) {
    const a = (i / dots) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * c * 0.86, c + Math.sin(a) * c * 0.86, size * 0.008, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = size * 0.012;
  ctx.strokeStyle = "#a9cf2e";
  ctx.beginPath();
  ctx.arc(c, c, c * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // Glyph, lime and a little darker than the metal so the bump map raises it
  ctx.fillStyle = "#9cc41f";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const sym = symbol.toUpperCase();
  if (sym === "BTC") {
    drawBitcoinMark(ctx, c, size);
  } else {
    const glyph = GLYPHS[sym] ?? sym.slice(0, 4);
    const fontSize = glyph.length <= 1 ? size * 0.52 : glyph.length === 2 ? size * 0.34 : glyph.length === 3 ? size * 0.26 : size * 0.2;
    ctx.font = `800 ${fontSize}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(glyph, c, c + fontSize * 0.04);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The Bitcoin "B" with its two strokes, drawn by hand (the ₿ glyph is missing from many system fonts) */
function drawBitcoinMark(ctx: CanvasRenderingContext2D, c: number, size: number) {
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(0.24);
  const fs = size * 0.5;
  ctx.font = `900 ${fs}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  const bar = size * 0.035;
  const barH = size * 0.08;
  for (const x of [-size * 0.06, size * 0.035]) {
    ctx.fillRect(x - bar / 2, -fs * 0.5 - barH * 0.6, bar, barH);
    ctx.fillRect(x - bar / 2, fs * 0.5 - barH * 0.45, bar, barH);
  }
  ctx.fillText("B", size * 0.01, fs * 0.04);
  ctx.restore();
}

const GLYPHS: Record<string, string> = { ETH: "Ξ", XRP: "✕", DOGE: "Ð", LTC: "Ł", USDT: "₮", ADA: "₳" };

/** Metal colour per coin (brand-ish), or a stable colour from the symbol */
export function coinColor(symbol: string) {
  const known: Record<string, string> = {
    BTC: "#f5b73b", ETH: "#9aa3ff", SOL: "#a970ff", BNB: "#f0b90b", XRP: "#c8cfdc", DOGE: "#d9b44a",
    ADA: "#4f7bff", USDT: "#2bbf8e", USDC: "#3b8fe0", TRX: "#ff4a5a", TON: "#38a8ff", AVAX: "#ff5864",
    LINK: "#3f6bff", DOT: "#ff4fa3", LTC: "#b8c2d6", SHIB: "#ffa23a", XLM: "#c9d1e0", SUI: "#5fb6ff",
  };
  const sym = symbol.toUpperCase();
  if (known[sym]) return known[sym];
  let hash = 0;
  for (const ch of sym) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360}, 70%, 64%)`;
}

/** Soft radial glow sprite */
export function createGlowTexture(inner: string, size = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, "0.25)"));
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
