import * as THREE from 'three';
import { bowlPoint } from './stadiumMath.js';

function loadTex(loader, path, { repeatX = 1, repeatY = 1, srgb = false, anisotropy = 4 } = {}) {
  const tex = loader.load(path);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates radial & curved park paths around the stadium plaza.
 */
function buildParkPaths(group, asphaltMat, pavingMat) {
  // Stadium perimeter concrete paving plaza (super-elliptical ring)
  const segs = 96;
  const innerD = 50;
  const outerD = 76;
  const p = new THREE.Vector3();
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const theta = (i / segs) * Math.PI * 2;
    bowlPoint(theta, innerD, 0.04, p);
    positions.push(p.x, p.y, p.z);
    uvs.push(p.x * 0.08, p.z * 0.08);

    bowlPoint(theta, outerD, 0.04, p);
    positions.push(p.x, p.y, p.z);
    uvs.push(p.x * 0.08, p.z * 0.08);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const plazaGeo = new THREE.BufferGeometry();
  plazaGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  plazaGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  plazaGeo.setIndex(indices);
  plazaGeo.computeVertexNormals();
  const plazaMesh = new THREE.Mesh(plazaGeo, pavingMat);
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);

  // Outer park circular rings & sweeping curved footpaths (asphalt)
  const ringRadii = [
    { rx: 132, rz: 148, width: 9.0 },
    { rx: 215, rz: 235, width: 7.5 },
    { rx: 340, rz: 360, width: 8.5 },
  ];

  const pathSamples = [];

  for (const ring of ringRadii) {
    const rPos = [];
    const rUv = [];
    const rIdx = [];
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * Math.PI * 2;
      const wobble = 1 + 0.03 * Math.sin(t * 3 + ring.rx);
      const cx = Math.cos(t) * ring.rx * wobble;
      const cz = Math.sin(t) * ring.rz * wobble;
      const nx = Math.cos(t);
      const nz = Math.sin(t);
      const hw = ring.width * 0.5;
      rPos.push(cx - nx * hw, 0.05, cz - nz * hw);
      rUv.push(i * 0.5, 0);
      rPos.push(cx + nx * hw, 0.05, cz + nz * hw);
      rUv.push(i * 0.5, 1);
      if (i % 2 === 0) pathSamples.push({ x: cx, z: cz, r: hw + 4 });
      if (i < segs) {
        const a = i * 2;
        rIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    geo.setIndex(rIdx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, asphaltMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // Sweeping radial park paths connecting inner plaza out to the park edge
  const spokeCount = 10;
  for (let s = 0; s < spokeCount; s++) {
    const baseAngle = (s / spokeCount) * Math.PI * 2 + 0.18;
    const curvePts = [];
    const steps = 28;
    for (let j = 0; j <= steps; j++) {
      const f = j / steps;
      const r = 72 + f * 480;
      const bend = Math.sin(f * Math.PI * 1.4 + s) * 0.22;
      const a = baseAngle + bend;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r * 1.06;
      curvePts.push(new THREE.Vector3(x, 0.055, z));
      if (j % 2 === 0) pathSamples.push({ x, z, r: 7 });
    }

    const hw = 3.6;
    const sPos = [];
    const sUv = [];
    const sIdx = [];
    const dir = new THREE.Vector3();
    const perp = new THREE.Vector3();
    for (let j = 0; j < curvePts.length; j++) {
      const curr = curvePts[j];
      const next = curvePts[Math.min(curvePts.length - 1, j + 1)];
      const prev = curvePts[Math.max(0, j - 1)];
      dir.subVectors(next, prev).normalize();
      perp.set(-dir.z, 0, dir.x);
      sPos.push(curr.x - perp.x * hw, 0.055, curr.z - perp.z * hw);
      sUv.push(j * 0.8, 0);
      sPos.push(curr.x + perp.x * hw, 0.055, curr.z + perp.z * hw);
      sUv.push(j * 0.8, 1);
      if (j < curvePts.length - 1) {
        const a = j * 2;
        sIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    geo.setIndex(sIdx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, asphaltMat);
    m.receiveShadow = true;
    group.add(m);
  }

  return pathSamples;
}

/**
 * Creates an InstancedMesh of multi-angle billboard impostor trees for one species atlas.
 */
function createImpostorTreeMesh(atlasTex, speciesInfo, positions, sunDir) {
  const count = positions.length;
  const quadGeo = new THREE.PlaneGeometry(1, 1);
  // Shift quad so bottom edge is at y = 0
  quadGeo.translate(0, 0.5, 0);

  const yawAttr = new Float32Array(count);
  const tintAttr = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    yawAttr[i] = positions[i].yaw;
    tintAttr[i] = positions[i].tint;
  }
  quadGeo.setAttribute('aTreeYaw', new THREE.InstancedBufferAttribute(yawAttr, 1));
  quadGeo.setAttribute('aTreeTint', new THREE.InstancedBufferAttribute(tintAttr, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: atlasTex },
      uCols: { value: speciesInfo.cols },
      uRows: { value: speciesInfo.rows },
      uSunDir: { value: sunDir.clone() },
      uFogColor: { value: new THREE.Color(0xb8cbe0) },
      uFogNear: { value: 360 },
      uFogFar: { value: 1150 },
    },
    vertexShader: /* glsl */ `
      attribute float aTreeYaw;
      attribute float aTreeTint;
      varying vec2 vAtlasUv;
      varying float vHeightNorm;
      varying float vTint;
      varying float vFogDepth;
      varying float vSunDot;
      uniform float uCols;
      uniform float uRows;
      uniform vec3 uSunDir;

      void main() {
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float scaleX = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
        float scaleY = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));

        vec2 toCam = cameraPosition.xz - instPos.xz;
        float distXZ = length(toCam);
        vec2 dirXZ = distXZ > 0.001 ? toCam / distXZ : vec2(0.0, 1.0);
        vec3 right = vec3(dirXZ.y, 0.0, -dirXZ.x);
        vec3 up = vec3(0.0, 1.0, 0.0);

        vec3 worldPos = instPos + right * (position.x * scaleX) + up * (position.y * scaleY);

        // Select closest baked azimuth cell from 8-angle atlas
        float viewAngle = atan(dirXZ.x, dirXZ.y) - aTreeYaw;
        float normAngle = fract(viewAngle / 6.28318530718);
        float totalAngles = uCols * uRows;
        float angleIdx = mod(floor(normAngle * totalAngles + 0.5), totalAngles);
        float col = mod(angleIdx, uCols);
        float row = floor(angleIdx / uCols);

        // Canvas drawImage placed angle 0 at top row -> OpenGL UV v=1 is top
        float cellU = 1.0 / uCols;
        float cellV = 1.0 / uRows;
        vAtlasUv = vec2(
          (col + uv.x) * cellU,
          1.0 - (row + 1.0 - uv.y) * cellV
        );
        vHeightNorm = uv.y;
        vTint = aTreeTint;
        vSunDot = clamp(dot(normalize(vec3(dirXZ.x, 0.45, dirXZ.y)), uSunDir) * 0.5 + 0.5, 0.0, 1.0);

        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec2 vAtlasUv;
      varying float vHeightNorm;
      varying float vTint;
      varying float vFogDepth;
      varying float vSunDot;

      void main() {
        vec4 texel = texture2D(uMap, vAtlasUv);
        if (texel.a < 0.34) discard;

        // Baked sprite is sRGB; convert approximately to linear for lighting + tone mapping
        vec3 col = pow(max(texel.rgb, vec3(1e-5)), vec3(2.2));
        float ao = mix(0.66, 1.05, smoothstep(0.0, 0.38, vHeightNorm));
        float sunShade = mix(0.84, 1.18, vSunDot);
        col *= ao * sunShade * mix(0.86, 1.12, vTint);

        float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
        vec3 fogLin = pow(max(uFogColor, vec3(1e-5)), vec3(2.2));
        col = mix(col, fogLin, fogFactor * 0.68);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
  });

  const mesh = new THREE.InstancedMesh(quadGeo, mat, count);
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const p = positions[i];
    const h = speciesInfo.worldHeight * p.scale;
    const w = h * 0.92;
    dummy.position.set(p.x, 0, p.z);
    dummy.scale.set(w, h, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return { mesh, material: mat };
}

export async function buildParkWorld(scene, preset, sunDir) {
  const group = new THREE.Group();
  group.name = 'park-world';

  const texSuffix = preset.textureQuality === 'low' ? '_low.webp' : '.webp';
  const aniso = preset.isPhone ? 4 : 8;
  const loader = new THREE.TextureLoader();

  const grassDiff = loadTex(loader, `assets/textures/grass_diffuse${texSuffix}`, {
    repeatX: 165,
    repeatY: 165,
    srgb: true,
    anisotropy: aniso,
  });
  const grassNorm = loadTex(loader, `assets/textures/grass_normal${texSuffix}`, {
    repeatX: 165,
    repeatY: 165,
    anisotropy: aniso,
  });

  const asphaltDiff = loadTex(loader, `assets/textures/asphalt_diffuse${texSuffix}`, {
    repeatX: 2,
    repeatY: 2,
    srgb: true,
    anisotropy: aniso,
  });
  const asphaltNorm = loadTex(loader, `assets/textures/asphalt_normal${texSuffix}`, {
    repeatX: 2,
    repeatY: 2,
    anisotropy: aniso,
  });

  const pavingDiff = loadTex(loader, `assets/textures/paving_diffuse${texSuffix}`, {
    repeatX: 1,
    repeatY: 1,
    srgb: true,
    anisotropy: aniso,
  });
  const pavingNorm = loadTex(loader, `assets/textures/paving_normal${texSuffix}`, {
    repeatX: 1,
    repeatY: 1,
    anisotropy: aniso,
  });

  const grassMat = new THREE.MeshStandardMaterial({
    map: grassDiff,
    normalMap: grassNorm,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: new THREE.Color(0x5a9c46),
    roughness: 0.95,
    metalness: 0.0,
  });

  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltDiff,
    normalMap: asphaltNorm,
    normalScale: new THREE.Vector2(0.8, 0.8),
    color: new THREE.Color(0x9a9894),
    roughness: 0.88,
    metalness: 0.04,
  });

  const pavingMat = new THREE.MeshStandardMaterial({
    map: pavingDiff,
    normalMap: pavingNorm,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: new THREE.Color(0xc4b8a6),
    roughness: 0.86,
    metalness: 0.03,
  });

  // Main park terrain plane
  const groundGeo = new THREE.CircleGeometry(980, 96);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeo, grassMat);
  groundMesh.position.y = -0.02;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  const pathSamples = buildParkPaths(group, asphaltMat, pavingMat);

  // Load tree impostor manifest & atlases in parallel
  const manifestRes = await fetch('assets/trees/manifest.json');
  const manifest = await manifestRes.json();

  const atlasTextures = await Promise.all(
    manifest.map(
      (item) =>
        new Promise((resolve, reject) => {
          const url = `assets/trees/${preset.textureQuality === 'low' ? item.atlasLow : item.atlas}`;
          loader.load(
            url,
            (tex) => {
              tex.colorSpace = THREE.NoColorSpace;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              tex.generateMipmaps = true;
              resolve(tex);
            },
            undefined,
            reject
          );
        })
    )
  );

  // Generate clustered + scattered tree placements across the park
  const rng = createMulberry32(42069);
  const speciesBuckets = manifest.map(() => []);

  // Create ~65 organic grove centers around the park
  const groves = [];
  for (let g = 0; g < 65; g++) {
    const angle = rng() * Math.PI * 2;
    const radius = 128 + Math.pow(rng(), 0.72) * 440;
    groves.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius * 1.06,
      spread: 14 + rng() * 28,
    });
  }

  const targetCount = preset.treeCount || 2400;
  let attempts = 0;
  let placed = 0;

  while (placed < targetCount && attempts < targetCount * 6) {
    attempts++;
    let x, z;
    if (rng() < 0.72) {
      const grove = groves[Math.floor(rng() * groves.length)];
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 0.6) * grove.spread;
      x = grove.x + Math.cos(a) * r;
      z = grove.z + Math.sin(a) * r;
    } else {
      const a = rng() * Math.PI * 2;
      const r = 115 + Math.pow(rng(), 0.65) * 520;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r * 1.06;
    }

    // Keep clear of the stadium & outer plaza
    const normStadium = Math.pow(Math.abs(x / 122), 3.0) + Math.pow(Math.abs(z / 140), 3.0);
    if (normStadium < 1.08) continue;

    // Keep clear of curved park paths
    let onPath = false;
    for (let k = 0; k < pathSamples.length; k += 2) {
      const ps = pathSamples[k];
      const dx = x - ps.x;
      const dz = z - ps.z;
      if (dx * dx + dz * dz < ps.r * ps.r) {
        onPath = true;
        break;
      }
    }
    if (onPath) continue;

    const speciesIdx = Math.floor(rng() * manifest.length);
    speciesBuckets[speciesIdx].push({
      x,
      z,
      scale: 0.75 + rng() * 0.65,
      yaw: rng() * Math.PI * 2,
      tint: rng(),
    });
    placed++;
  }

  const treeMaterials = [];
  for (let i = 0; i < manifest.length; i++) {
    if (speciesBuckets[i].length === 0) continue;
    const { mesh, material } = createImpostorTreeMesh(atlasTextures[i], manifest[i], speciesBuckets[i], sunDir);
    group.add(mesh);
    treeMaterials.push(material);
  }

  // Subtle soft contact shadow blobs under trees (1 instanced draw call)
  const blobGeo = new THREE.CircleGeometry(4.4, 10);
  blobGeo.rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({
    color: 0x0b1a09,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const allTrees = speciesBuckets.flat();
  const blobMesh = new THREE.InstancedMesh(blobGeo, blobMat, allTrees.length);
  blobMesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < allTrees.length; i++) {
    const t = allTrees[i];
    dummy.position.set(t.x - sunDir.x * 1.8, 0.03, t.z - sunDir.z * 1.8);
    dummy.scale.set(t.scale, 1, t.scale);
    dummy.updateMatrix();
    blobMesh.setMatrixAt(i, dummy.matrix);
  }
  blobMesh.instanceMatrix.needsUpdate = true;
  group.add(blobMesh);

  scene.add(group);

  return {
    group,
    updateSun(dir) {
      for (const m of treeMaterials) {
        m.uniforms.uSunDir.value.copy(dir);
      }
    },
  };
}
