import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/**
 * Extracts the sun direction from an equirectangular HDR texture by locating
 * the luminance-weighted centroid of the brightest upper-hemisphere pixels.
 */
export function extractSunFromEquirectangularHDR(hdrTexture) {
  const { width, height, data } = hdrTexture.image;
  if (!width || !height || !data) {
    return {
      direction: new THREE.Vector3(0.45, 0.72, -0.52).normalize(),
      color: new THREE.Color(0xfff5e4),
    };
  }

  const isFloat = data instanceof Float32Array;
  const step = Math.max(1, Math.floor(width / 512));

  let maxLum = 0;
  for (let y = 0; y < Math.floor(height * 0.55); y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      let r, g, b;
      if (isFloat) {
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
      } else {
        r = THREE.DataUtils.fromHalfFloat(data[idx]);
        g = THREE.DataUtils.fromHalfFloat(data[idx + 1]);
        b = THREE.DataUtils.fromHalfFloat(data[idx + 2]);
      }
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum > maxLum) maxLum = lum;
    }
  }

  const threshold = maxLum * 0.65;
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let sumW = 0;

  for (let y = 0; y < Math.floor(height * 0.55); y += step) {
    // Equirectangular v: top row (y=0 in flipped or unflipped) -> check flipY
    const vNorm = hdrTexture.flipY ? 1 - y / height : y / height;
    const phi = vNorm * Math.PI; // 0 = zenith (+Y), pi = nadir (-Y)
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      let r, g, b;
      if (isFloat) {
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
      } else {
        r = THREE.DataUtils.fromHalfFloat(data[idx]);
        g = THREE.DataUtils.fromHalfFloat(data[idx + 1]);
        b = THREE.DataUtils.fromHalfFloat(data[idx + 2]);
      }
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum >= threshold) {
        const uNorm = x / width;
        const theta = (uNorm - 0.5) * Math.PI * 2;
        const dx = -sinPhi * Math.sin(theta);
        const dy = cosPhi;
        const dz = -sinPhi * Math.cos(theta);
        const w = lum * sinPhi;
        sumX += dx * w;
        sumY += dy * w;
        sumZ += dz * w;
        sumW += w;
      }
    }
  }

  const direction =
    sumW > 0
      ? new THREE.Vector3(sumX, Math.max(sumY, sumW * 0.35), sumZ).normalize()
      : new THREE.Vector3(0.45, 0.72, -0.52).normalize();

  return {
    direction,
    color: new THREE.Color(0xfff4e2),
  };
}

export async function loadSkyHDR(url) {
  const loader = new RGBELoader();
  loader.setDataType(THREE.HalfFloatType);
  const hdrTex = await loader.loadAsync(url);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.needsUpdate = true;
  const sun = extractSunFromEquirectangularHDR(hdrTex);
  return { hdrTex, sun };
}

export function buildSkyEnvironment(renderer, scene, hdrTex) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(hdrTex);
  pmrem.dispose();

  scene.environment = envRT.texture;
  scene.background = hdrTex;
  scene.backgroundBlurriness = 0.02;
  scene.environmentIntensity = 0.92;
  return envRT;
}
