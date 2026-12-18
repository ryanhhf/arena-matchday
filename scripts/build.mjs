import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const DIST_DIR = path.join(ROOT, 'dist');

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function collectThreeModuleDeps(entryFiles) {
  const visited = new Set();
  const queue = [...entryFiles];
  const importRe = /(?:import|export)\s+(?:[^'"]*from\s+)?['"]([^'"]+)['"]/g;

  while (queue.length > 0) {
    const absPath = queue.shift();
    if (visited.has(absPath) || !fs.existsSync(absPath)) continue;
    visited.add(absPath);

    const code = fs.readFileSync(absPath, 'utf-8');
    let match;
    while ((match = importRe.exec(code)) !== null) {
      const spec = match[1];
      if (spec.startsWith('.')) {
        const nextAbs = path.resolve(path.dirname(absPath), spec);
        if (fs.existsSync(nextAbs)) queue.push(nextAbs);
      } else if (spec === 'three') {
        queue.push(path.join(THREE_DIR, 'build', 'three.module.js'));
      }
    }
  }
  return [...visited];
}

function getAllFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...getAllFiles(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main() {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  copyDirRecursive(PUBLIC_DIR, DIST_DIR);

  const threeEntries = [
    path.join(THREE_DIR, 'build', 'three.module.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'loaders', 'RGBELoader.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'controls', 'OrbitControls.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'renderers', 'CSS3DRenderer.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'postprocessing', 'EffectComposer.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'postprocessing', 'RenderPass.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'postprocessing', 'GTAOPass.js'),
    path.join(THREE_DIR, 'examples', 'jsm', 'postprocessing', 'OutputPass.js'),
  ];

  const neededThreeFiles = collectThreeModuleDeps(threeEntries);
  for (const abs of neededThreeFiles) {
    const rel = path.relative(THREE_DIR, abs);
    const out = path.join(DIST_DIR, 'vendor', 'three', rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(abs, out);
  }

  // Cloudflare Pages / Workers static asset cache headers
  const headersContent = `/assets/*
  Cache-Control: public, max-age=31536000, immutable

/vendor/*
  Cache-Control: public, max-age=31536000, immutable

/*.html
  Cache-Control: public, max-age=0, must-revalidate
`;
  fs.writeFileSync(path.join(DIST_DIR, '_headers'), headersContent);

  const allFiles = getAllFiles(DIST_DIR);
  let totalBytes = 0;
  let laptopLoadBytes = 0;
  let weakPhoneLoadBytes = 0;

  for (const f of allFiles) {
    const rel = path.relative(DIST_DIR, f).replace(/\\/g, '/');
    const size = fs.statSync(f).size;
    totalBytes += size;

    const isLowAsset = rel.includes('sky_1k.hdr') || rel.includes('_low.webp');
    const isStdOnlyAsset =
      rel.includes('sky_2k.hdr') ||
      (rel.startsWith('assets/') && rel.endsWith('.webp') && !rel.includes('_low.webp'));

    if (!isLowAsset) laptopLoadBytes += size;
    if (!isStdOnlyAsset) weakPhoneLoadBytes += size;
  }

  console.log(`Built static dist/ (${allFiles.length} files, ${formatMB(totalBytes)} total)`);
  console.log(`  Laptop first-load payload:     ${formatMB(laptopLoadBytes)}`);
  console.log(`  Weak phone first-load payload: ${formatMB(weakPhoneLoadBytes)}`);
  console.log(`  Vendor Three.js files copied:  ${neededThreeFiles.length}`);
}

main();
