import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from '../server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const STAGING_TREES = path.join(ROOT, '.staging', 'trees');
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'trees');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const TREE_SLUGS = ['tree_small_02', 'island_tree_01', 'fir_tree_01'];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const srv = createServer({ port: 0, serveStaging: true });
  const { url } = await srv.start();

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const manifest = [];

  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 512 } });
    page.on('pageerror', (e) => console.error('Baker pageerror:', e));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('Baker console error:', msg.text());
    });
    await page.setContent(`<!DOCTYPE html>
<html>
<head>
<script type="importmap">
{
  "imports": {
    "three": "${url}/vendor/three/build/three.module.js",
    "three/addons/": "${url}/vendor/three/examples/jsm/"
  }
}
</script>
</head>
<body style="margin:0;background:transparent;">
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

window.bakeTree = async function(gltfUrl, cols = 4, rows = 2, cellSize = 256) {
  const width = cols * cellSize;
  const height = rows * cellSize;

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3b4d2b, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
  sun.position.set(6, 12, 5);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x93c5fd, 0.7);
  fill.position.set(-5, 4, -6);
  scene.add(fill);

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(gltfUrl);
  const root = gltf.scene;
  root.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.alphaTest === 0 && m.transparent) {
          m.alphaTest = 0.35;
        }
        m.side = THREE.DoubleSide;
      }
    }
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Place base at y = 0, centered on XZ
  root.position.set(-center.x, -box.min.y, -center.z);
  scene.add(root);

  const maxHoriz = Math.max(size.x, size.z);
  const aspectHeight = size.y;
  const halfH = Math.max(aspectHeight * 0.56, maxHoriz * 0.56);
  const cam = new THREE.OrthographicCamera(-halfH, halfH, halfH, -halfH, 0.1, 200);

  const totalAngles = cols * rows;
  const dist = Math.max(size.x, size.y, size.z) * 3.0;
  const midY = aspectHeight * 0.5;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  const cellRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  cellRenderer.setSize(cellSize, cellSize, false);
  cellRenderer.outputColorSpace = THREE.SRGBColorSpace;
  cellRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  cellRenderer.toneMappingExposure = 1.05;

  for (let i = 0; i < totalAngles; i++) {
    const angle = (i / totalAngles) * Math.PI * 2;
    const elev = 0.22; // slight downward look matching aerial & stand views
    cam.position.set(Math.sin(angle) * dist, midY + Math.sin(elev) * dist * 0.5, Math.cos(angle) * dist);
    cam.lookAt(0, midY, 0);
    cam.updateProjectionMatrix();

    cellRenderer.setClearColor(0x000000, 0);
    cellRenderer.clear();
    cellRenderer.render(scene, cam);

    const col = i % cols;
    const row = Math.floor(i / cols);
    ctx.drawImage(cellRenderer.domElement, col * cellSize, row * cellSize);
  }

  // Create low-res copy (half size)
  const lowCanvas = document.createElement('canvas');
  lowCanvas.width = width / 2;
  lowCanvas.height = height / 2;
  const lowCtx = lowCanvas.getContext('2d');
  lowCtx.drawImage(outCanvas, 0, 0, lowCanvas.width, lowCanvas.height);

  const stdDataUrl = outCanvas.toDataURL('image/webp', 0.82);
  const lowDataUrl = lowCanvas.toDataURL('image/webp', 0.75);

  cellRenderer.dispose();

  return {
    stdDataUrl,
    lowDataUrl,
    cols,
    rows,
    aspectRatio: (halfH * 2) / (halfH * 2),
    heightRatio: size.y / (halfH * 2),
    worldHeight: size.y,
  };
};
</script>
</body>
</html>`);
    await page.waitForFunction(() => typeof window.bakeTree === 'function', null, { timeout: 20000 });

    for (const slug of TREE_SLUGS) {
      const gltfPath = path.join(STAGING_TREES, slug, `${slug}.gltf`);
      if (!fs.existsSync(gltfPath)) {
        console.warn(`Skipping ${slug}: missing ${gltfPath}`);
        continue;
      }
      console.log(`Baking multi-angle impostor atlas for ${slug}...`);
      const res = await page.evaluate(
        (treeUrl) => window.bakeTree(treeUrl, 4, 2, 256),
        `${url}/_staging/trees/${slug}/${slug}.gltf`
      );

      const stdBuf = Buffer.from(res.stdDataUrl.split(',')[1], 'base64');
      const lowBuf = Buffer.from(res.lowDataUrl.split(',')[1], 'base64');
      const stdFile = `${slug}.webp`;
      const lowFile = `${slug}_low.webp`;
      fs.writeFileSync(path.join(OUT_DIR, stdFile), stdBuf);
      fs.writeFileSync(path.join(OUT_DIR, lowFile), lowBuf);

      manifest.push({
        id: slug,
        atlas: stdFile,
        atlasLow: lowFile,
        cols: res.cols,
        rows: res.rows,
        worldHeight: Number(res.worldHeight.toFixed(2)),
      });
      console.log(`Saved ${stdFile} (${Math.round(stdBuf.length / 1024)} KB) & ${lowFile} (${Math.round(lowBuf.length / 1024)} KB)`);
    }

    fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log('Tree impostor manifest written.');
  } finally {
    await browser.close();
    await srv.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
