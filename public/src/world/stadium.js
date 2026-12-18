import * as THREE from 'three';
import {
  BOWL_INNER_A,
  BOWL_INNER_B,
  LOWER_TIER,
  PITCH_LENGTH,
  PITCH_WIDTH,
  UPPER_TIER,
  bowlOutwardNormal,
  bowlPoint,
} from './stadiumMath.js';

function createPitchTexture() {
  const w = 1024;
  const h = 1536;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Pitch dimensions inside texture with a small grass margin
  const padX = 56;
  const padY = 64;
  const fw = w - padX * 2;
  const fh = h - padY * 2;

  ctx.fillStyle = '#1d6926';
  ctx.fillRect(0, 0, w, h);

  // 18 alternating mowed grass bands along pitch length
  const bands = 18;
  const bandH = fh / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1b6424' : '#267c30';
    ctx.fillRect(0, padY + i * bandH, w, bandH + 1);
  }
  // Subtle cross-cut mow pattern
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let i = 0; i < 12; i += 2) {
    ctx.fillRect(padX + (i * fw) / 12, 0, fw / 12, h);
  }

  // Crisp FIFA pitch markings (105m x 68m)
  const m2px = fw / PITCH_WIDTH;
  const m2py = fh / PITCH_LENGTH;

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = 4.2;
  ctx.lineJoin = 'miter';

  // Touchlines & goal lines
  ctx.strokeRect(padX, padY, fw, fh);

  // Halfway line
  const midX = w / 2;
  const midY = h / 2;
  ctx.beginPath();
  ctx.moveTo(padX, midY);
  ctx.lineTo(padX + fw, midY);
  ctx.stroke();

  // Center circle (9.15m radius)
  ctx.beginPath();
  ctx.ellipse(midX, midY, 9.15 * m2px, 9.15 * m2py, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Center spot
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(midX, midY, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas & 6-yard boxes at North (top) and South (bottom)
  const penW = 40.32 * m2px;
  const penH = 16.5 * m2py;
  const sixW = 18.32 * m2px;
  const sixH = 5.5 * m2py;
  const penSpotDist = 11.0 * m2py;
  const arcR = 9.15 * m2py;

  for (const isTop of [true, false]) {
    const goalY = isTop ? padY : padY + fh;
    const dir = isTop ? 1 : -1;

    ctx.strokeRect(midX - penW / 2, isTop ? goalY : goalY - penH, penW, penH);
    ctx.strokeRect(midX - sixW / 2, isTop ? goalY : goalY - sixH, sixW, sixH);

    // Penalty spot
    const spotY = goalY + dir * penSpotDist;
    ctx.beginPath();
    ctx.arc(midX, spotY, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Penalty arc outside the box
    const dy = (penH - penSpotDist) / arcR;
    const angle = Math.acos(Math.min(1, dy));
    ctx.beginPath();
    if (isTop) {
      ctx.arc(midX, spotY, arcR, Math.PI / 2 - angle, Math.PI / 2 + angle);
    } else {
      ctx.arc(midX, spotY, arcR, -Math.PI / 2 - angle, -Math.PI / 2 + angle);
    }
    ctx.stroke();

    // Corner arcs
    const cr = 1.1 * m2px;
    ctx.beginPath();
    ctx.arc(padX, goalY, cr, isTop ? 0 : -Math.PI / 2, isTop ? Math.PI / 2 : 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(padX + fw, goalY, cr, isTop ? Math.PI / 2 : Math.PI, isTop ? Math.PI : Math.PI * 1.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildGoal(zPos, facingSign) {
  const goal = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.4,
  });

  const width = 7.32;
  const height = 2.44;
  const depth = 2.2;
  const r = 0.065;

  const postGeo = new THREE.CylinderGeometry(r, r, height, 10);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-width / 2, height / 2, 0);
  leftPost.castShadow = true;

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(width / 2, height / 2, 0);
  rightPost.castShadow = true;

  const crossGeo = new THREE.CylinderGeometry(r, r, width + r * 2, 10);
  crossGeo.rotateZ(Math.PI / 2);
  const crossbar = new THREE.Mesh(crossGeo, postMat);
  crossbar.position.set(0, height, 0);
  crossbar.castShadow = true;

  // Back frame support bars
  const backBarGeo = new THREE.CylinderGeometry(r * 0.65, r * 0.65, width, 8);
  backBarGeo.rotateZ(Math.PI / 2);
  const backGround = new THREE.Mesh(backBarGeo, postMat);
  backGround.position.set(0, 0.05, facingSign * depth);

  const backTop = new THREE.Mesh(backBarGeo, postMat);
  backTop.position.set(0, height * 0.96, facingSign * depth * 0.85);

  // Subtle net mesh
  const netCanvas = document.createElement('canvas');
  netCanvas.width = 64;
  netCanvas.height = 64;
  const nctx = netCanvas.getContext('2d');
  nctx.clearRect(0, 0, 64, 64);
  nctx.strokeStyle = 'rgba(245, 248, 252, 0.72)';
  nctx.lineWidth = 3;
  nctx.strokeRect(1.5, 1.5, 61, 61);
  const netTex = new THREE.CanvasTexture(netCanvas);
  netTex.wrapS = THREE.RepeatWrapping;
  netTex.wrapT = THREE.RepeatWrapping;
  netTex.repeat.set(22, 8);

  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const backNet = new THREE.Mesh(new THREE.PlaneGeometry(width, height), netMat);
  backNet.position.set(0, height / 2, facingSign * depth * 0.9);
  const topNet = new THREE.Mesh(new THREE.PlaneGeometry(width, depth * 0.9), netMat);
  topNet.rotation.x = Math.PI / 2;
  topNet.position.set(0, height * 0.98, facingSign * depth * 0.45);
  const sideNetGeo = new THREE.PlaneGeometry(depth * 0.9, height);
  const leftNet = new THREE.Mesh(sideNetGeo, netMat);
  leftNet.rotation.y = Math.PI / 2;
  leftNet.position.set(-width / 2, height / 2, facingSign * depth * 0.45);
  const rightNet = new THREE.Mesh(sideNetGeo, netMat);
  rightNet.rotation.y = Math.PI / 2;
  rightNet.position.set(width / 2, height / 2, facingSign * depth * 0.45);

  goal.add(leftPost, rightPost, crossbar, backGround, backTop, backNet, topNet, leftNet, rightNet);
  goal.position.set(0, 0, zPos);
  return goal;
}

/**
 * Sweeps a closed radial profile [ { d, y }, ... ] around all 360 degrees of the super-ellipse.
 */
function buildSweptRingGeometry(profilePoints, segments = 128, uvScale = 0.12) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();

  const stride = profilePoints.length;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const u = (i / segments) * 440 * uvScale;
    let vAccum = 0;
    for (let j = 0; j < stride; j++) {
      const pt = profilePoints[j];
      bowlPoint(theta, pt.d, pt.y, p);
      positions.push(p.x, p.y, p.z);
      if (j > 0) {
        const prev = profilePoints[j - 1];
        vAccum += Math.hypot(pt.d - prev.d, pt.y - prev.y) * uvScale;
      }
      uvs.push(u, vAccum);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildStadium(scene, preset) {
  const group = new THREE.Group();
  group.name = 'stadium';

  const texSuffix = preset.textureQuality === 'low' ? '_low.webp' : '.webp';
  const loader = new THREE.TextureLoader();

  const concreteDiff = loader.load(`assets/textures/concrete_diffuse${texSuffix}`);
  concreteDiff.wrapS = THREE.RepeatWrapping;
  concreteDiff.wrapT = THREE.RepeatWrapping;
  concreteDiff.colorSpace = THREE.SRGBColorSpace;
  concreteDiff.anisotropy = preset.isPhone ? 4 : 8;

  const concreteNorm = loader.load(`assets/textures/concrete_normal${texSuffix}`);
  concreteNorm.wrapS = THREE.RepeatWrapping;
  concreteNorm.wrapT = THREE.RepeatWrapping;
  concreteNorm.anisotropy = preset.isPhone ? 4 : 8;

  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteDiff,
    normalMap: concreteNorm,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: new THREE.Color(0xc2beb6),
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const darkConcreteMat = new THREE.MeshStandardMaterial({
    map: concreteDiff,
    color: new THREE.Color(0x525760),
    roughness: 0.86,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });

  // 1. Pitch & Apron
  const pitchTex = createPitchTexture();
  const pitchGeo = new THREE.PlaneGeometry(PITCH_WIDTH + 9, PITCH_LENGTH + 11);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.86,
    metalness: 0.0,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.y = 0.04;
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);

  // Dark tarmac/track apron inside the bowl
  const apronProfile = [
    { d: -8, y: 0.02 },
    { d: 0.4, y: 0.02 },
    { d: 0.4, y: 1.55 },
    { d: 1.5, y: 1.55 },
  ];
  const apronGeo = buildSweptRingGeometry(apronProfile, 128, 0.08);
  const apronMesh = new THREE.Mesh(apronGeo, darkConcreteMat);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Pitch inner fill outside grass rectangle
  const innerFloorGeo = new THREE.PlaneGeometry(BOWL_INNER_A * 2.1, BOWL_INNER_B * 2.1);
  innerFloorGeo.rotateX(-Math.PI / 2);
  const innerFloor = new THREE.Mesh(innerFloorGeo, darkConcreteMat);
  innerFloor.position.y = 0.015;
  innerFloor.receiveShadow = true;
  group.add(innerFloor);

  // Goals at North (-52.5) and South (+52.5)
  group.add(buildGoal(-PITCH_LENGTH / 2, -1));
  group.add(buildGoal(PITCH_LENGTH / 2, 1));

  // Red perimeter LED ad boards around pitch
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xb91c22,
    roughness: 0.45,
    metalness: 0.15,
  });
  const ledNorth = new THREE.Mesh(new THREE.BoxGeometry(74, 1.05, 0.35), ledMat);
  ledNorth.position.set(0, 0.55, -56.5);
  ledNorth.castShadow = true;
  ledNorth.receiveShadow = true;
  const ledSouth = ledNorth.clone();
  ledSouth.position.z = 56.5;
  const ledWest = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, 111), ledMat);
  ledWest.position.set(-38.5, 0.55, 0);
  ledWest.castShadow = true;
  ledWest.receiveShadow = true;
  const ledEast = ledWest.clone();
  ledEast.position.x = 38.5;
  group.add(ledNorth, ledSouth, ledWest, ledEast);

  // Dugouts on West sideline
  const dugoutMat = new THREE.MeshStandardMaterial({ color: 0x1f5f4d, roughness: 0.5, metalness: 0.25 });
  for (const dz of [-16, 16]) {
    const dg = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 11), dugoutMat);
    dg.position.set(-40.5, 1.1, dz);
    dg.castShadow = true;
    dg.receiveShadow = true;
    group.add(dg);
  }

  // 2. Concrete Bowl Tiers (Stepped Risers & Treads matching seat coordinates)
  const lowerProfile = [{ d: 1.3, y: 1.55 }];
  for (let r = 0; r < LOWER_TIER.rows; r++) {
    const d = LOWER_TIER.dStart + r * LOWER_TIER.dStep;
    const y = LOWER_TIER.yStart + r * LOWER_TIER.yStep;
    lowerProfile.push({ d: d - 0.36, y: y - 0.15 });
    lowerProfile.push({ d: d + 0.49, y: y - 0.15 });
  }
  lowerProfile.push({ d: 21.0, y: 11.4 });
  const lowerBowlGeo = buildSweptRingGeometry(lowerProfile, 128, 0.14);
  const lowerBowlMesh = new THREE.Mesh(lowerBowlGeo, concreteMat);
  lowerBowlMesh.receiveShadow = true;
  lowerBowlMesh.castShadow = true;
  group.add(lowerBowlMesh);

  // Hospitality & Skybox Concourse Ring between Lower & Upper Tiers (open panoramic glass band y=12.1..14.9)
  const ringLowerProfile = [
    { d: 20.9, y: 11.4 },
    { d: 20.9, y: 12.1 },
    { d: 26.6, y: 12.1 },
    { d: 26.6, y: 15.0 },
    { d: 20.9, y: 15.0 },
    { d: 20.9, y: 15.6 },
    { d: 26.6, y: 15.6 },
  ];
  const ringWallGeo = buildSweptRingGeometry(ringLowerProfile, 128, 0.12);
  const ringWallMesh = new THREE.Mesh(ringWallGeo, darkConcreteMat);
  ringWallMesh.receiveShadow = true;
  ringWallMesh.castShadow = true;
  group.add(ringWallMesh);

  // Glass Skybox Ribbon on the Hospitality Ring
  const skyboxGlassProfile = [
    { d: 20.85, y: 12.1 },
    { d: 20.85, y: 15.0 },
  ];
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9ec5e6,
    roughness: 0.1,
    metalness: 0.25,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const skyboxRibbon = new THREE.Mesh(buildSweptRingGeometry(skyboxGlassProfile, 128, 0.2), glassMat);
  group.add(skyboxRibbon);

  // Upper Tier Concrete Steps
  const upperProfile = [{ d: 26.4, y: 15.6 }];
  for (let r = 0; r < UPPER_TIER.rows; r++) {
    const d = UPPER_TIER.dStart + r * UPPER_TIER.dStep;
    const y = UPPER_TIER.yStart + r * UPPER_TIER.yStep;
    upperProfile.push({ d: d - 0.36, y: y - 0.15 });
    upperProfile.push({ d: d + 0.49, y: y - 0.15 });
  }
  upperProfile.push({ d: 50.2, y: 31.8 });
  const upperBowlGeo = buildSweptRingGeometry(upperProfile, 128, 0.14);
  const upperBowlMesh = new THREE.Mesh(upperBowlGeo, concreteMat);
  upperBowlMesh.receiveShadow = true;
  upperBowlMesh.castShadow = true;
  group.add(upperBowlMesh);

  // Exterior Concrete & Cladding Shell (bottom-to-top profile so normals face OUTWARD!)
  const extProfile = [
    { d: 53.6, y: 0.0 },
    { d: 53.6, y: 12.0 },
    { d: 52.4, y: 12.6 },
    { d: 52.4, y: 16.2 },
    { d: 53.6, y: 16.8 },
    { d: 53.6, y: 34.5 },
    { d: 52.8, y: 34.5 },
    { d: 50.2, y: 31.8 },
  ];
  const extMat = new THREE.MeshStandardMaterial({
    map: concreteDiff,
    normalMap: concreteNorm,
    color: new THREE.Color(0xa6adb6),
    roughness: 0.68,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  const extMesh = new THREE.Mesh(buildSweptRingGeometry(extProfile, 96, 0.08), extMat);
  extMesh.castShadow = true;
  extMesh.receiveShadow = true;
  group.add(extMesh);

  // Exterior glazed concourse band & vertical structural ribs around the stadium
  const extGlassProfile = [
    { d: 52.55, y: 12.4 },
    { d: 52.55, y: 16.4 },
  ];
  const extGlass = new THREE.Mesh(buildSweptRingGeometry(extGlassProfile, 96, 0.12), glassMat);
  group.add(extGlass);

  const ribGeo = new THREE.BoxGeometry(0.9, 34.5, 1.4);
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.35 });
  const ribMesh = new THREE.InstancedMesh(ribGeo, ribMat, 64);
  ribMesh.castShadow = true;
  ribMesh.receiveShadow = true;
  const rp = new THREE.Vector3();
  const rn = new THREE.Vector3();
  const rDummy = new THREE.Object3D();
  for (let i = 0; i < 64; i++) {
    const theta = (i / 64) * Math.PI * 2;
    bowlPoint(theta, 53.8, 17.25, rp);
    bowlOutwardNormal(theta, rn);
    rDummy.position.copy(rp);
    rDummy.lookAt(rp.x + rn.x, 17.25, rp.z + rn.z);
    rDummy.updateMatrix();
    ribMesh.setMatrixAt(i, rDummy.matrix);
  }
  ribMesh.instanceMatrix.needsUpdate = true;
  group.add(ribMesh);

  // 4 Corner Stair / Floodlight Towers (like Amsterdam Arena!)
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xbfc5cc, roughness: 0.55, metalness: 0.25 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.1 });
  const towerAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25];
  const tp = new THREE.Vector3();
  const tn = new THREE.Vector3();

  for (const ang of towerAngles) {
    bowlPoint(ang, 65.5, 0, tp);
    bowlOutwardNormal(ang, tn);

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 42, 20), towerMat);
    tower.position.set(tp.x, 21, tp.z);
    tower.castShadow = true;
    tower.receiveShadow = true;
    group.add(tower);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(6.4, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
    cap.position.set(tp.x, 42, tp.z);
    cap.castShadow = true;
    group.add(cap);

    // Skybridge connecting tower to stadium upper ring
    bowlPoint(ang, 53.0, 26, tp);
    const bridgePos = tp.clone().addScaledVector(tn, 6.2);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(5.0, 4.2, 13.5), towerMat);
    bridge.position.copy(bridgePos);
    bridge.lookAt(tp.x, 26, tp.z);
    bridge.castShadow = true;
    group.add(bridge);
  }

  // South Main Entrance Pavilion (visible in Aerial view 01-aerial.jpg)
  const southPavilion = new THREE.Mesh(new THREE.BoxGeometry(24, 24, 16), darkConcreteMat);
  southPavilion.position.set(0, 12, BOWL_INNER_B + 59);
  southPavilion.castShadow = true;
  southPavilion.receiveShadow = true;
  group.add(southPavilion);

  // 3. Roof Canopy & Steel Trusses (cast crisp striped shadows across seats & pitch!)
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x3f4650,
    roughness: 0.42,
    metalness: 0.68,
  });

  // Outer solid roof rim (narrow metallic-slate fascia so upper tier seats stay visible from above)
  const outerRoofProfile = [
    { d: 54.0, y: 34.5 },
    { d: 47.5, y: 36.4 },
    { d: 47.5, y: 35.9 },
    { d: 54.0, y: 34.0 },
  ];
  const outerRoofGeo = buildSweptRingGeometry(outerRoofProfile, 96, 0.08);
  const outerRoofMat = new THREE.MeshStandardMaterial({
    color: 0x949ba4,
    roughness: 0.55,
    metalness: 0.38,
    side: THREE.DoubleSide,
  });
  const outerRoofMesh = new THREE.Mesh(outerRoofGeo, outerRoofMat);
  outerRoofMesh.castShadow = true;
  outerRoofMesh.receiveShadow = true;
  group.add(outerRoofMesh);

  // Translucent polycarbonate inner canopy (d = 7..47.5) - lets sunlight through for truss shadows!
  const innerCanopyProfile = [
    { d: 47.5, y: 36.2 },
    { d: 7.0, y: 38.2 },
  ];
  const innerCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe6f0,
    roughness: 0.25,
    metalness: 0.08,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerCanopyMesh = new THREE.Mesh(buildSweptRingGeometry(innerCanopyProfile, 96, 0.1), innerCanopyMat);
  group.add(innerCanopyMesh);

  // 64 Radial Roof Truss Beams + 5 Concentric Purlin Rings (casting striped shadows!)
  const radialCount = 64;
  const trussBarGeo = new THREE.BoxGeometry(0.42, 0.72, 1.0);
  const radialMesh = new THREE.InstancedMesh(trussBarGeo, trussMat, radialCount * 2);
  radialMesh.castShadow = true;

  const pOut = new THREE.Vector3();
  const pIn = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  let rIdx = 0;

  for (let i = 0; i < radialCount; i++) {
    const theta = (i / radialCount) * Math.PI * 2;
    bowlPoint(theta, 52.0, 34.8, pOut);
    bowlPoint(theta, 3.5, 38.2, pIn);
    const len = pOut.distanceTo(pIn);

    // Top chord
    mid.addVectors(pOut, pIn).multiplyScalar(0.5);
    dummy.position.copy(mid);
    dummy.lookAt(pIn);
    dummy.scale.set(1, 1, len);
    dummy.updateMatrix();
    radialMesh.setMatrixAt(rIdx++, dummy.matrix);

    // Bottom chord (creates rich double-line lattice shadows!)
    dummy.position.set(mid.x, mid.y - 1.5, mid.z);
    dummy.lookAt(pIn.x, pIn.y - 1.5, pIn.z);
    dummy.scale.set(0.75, 0.75, len);
    dummy.updateMatrix();
    radialMesh.setMatrixAt(rIdx++, dummy.matrix);
  }
  radialMesh.instanceMatrix.needsUpdate = true;
  group.add(radialMesh);

  // Concentric purlin rings across the open truss canopy
  const purlinOffsets = [4.0, 10.5, 17.5, 24.5, 31.5];
  const purlinGeo = new THREE.BoxGeometry(0.32, 0.48, 1.0);
  const purlinMesh = new THREE.InstancedMesh(purlinGeo, trussMat, radialCount * purlinOffsets.length);
  purlinMesh.castShadow = true;

  let pIdx = 0;
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  for (const dOff of purlinOffsets) {
    const yH = 38.1 + (dOff / 34) * 0.9;
    for (let i = 0; i < radialCount; i++) {
      const t0 = (i / radialCount) * Math.PI * 2;
      const t1 = ((i + 1) / radialCount) * Math.PI * 2;
      bowlPoint(t0, dOff, yH, pA);
      bowlPoint(t1, dOff, yH, pB);
      mid.addVectors(pA, pB).multiplyScalar(0.5);
      dummy.position.copy(mid);
      dummy.lookAt(pB);
      dummy.scale.set(1, 1, pA.distanceTo(pB) + 0.15);
      dummy.updateMatrix();
      purlinMesh.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  purlinMesh.instanceMatrix.needsUpdate = true;
  group.add(purlinMesh);

  // 2 Cross-Stadium Roof Truss Bridges over pitch (for giant screens & dramatic center shadows!)
  for (const zBridge of [-42, 42]) {
    const span = 96;
    const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(span, 0.85, 0.85), trussMat);
    bridgeTop.position.set(0, 38.0, zBridge);
    bridgeTop.castShadow = true;
    const bridgeBot = new THREE.Mesh(new THREE.BoxGeometry(span, 0.65, 0.65), trussMat);
    bridgeBot.position.set(0, 36.2, zBridge);
    bridgeBot.castShadow = true;
    group.add(bridgeTop, bridgeBot);

    // Lattice verticals along the bridge
    for (let bx = -44; bx <= 44; bx += 4) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.8, 0.24), trussMat);
      strut.position.set(bx, 37.1, zBridge);
      strut.castShadow = true;
      group.add(strut);
    }
  }

  // Red roof-edge spire finials around the outer perimeter (visible in 02-stand.jpg)
  const spireGeo = new THREE.CylinderGeometry(0.45, 0.55, 4.2, 8);
  const spireMat = new THREE.MeshStandardMaterial({ color: 0xc81e24, roughness: 0.45 });
  const spireMesh = new THREE.InstancedMesh(spireGeo, spireMat, 32);
  spireMesh.castShadow = true;
  for (let i = 0; i < 32; i++) {
    const theta = (i / 32) * Math.PI * 2;
    bowlPoint(theta, 53.2, 36.6, pA);
    dummy.position.copy(pA);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    spireMesh.setMatrixAt(i, dummy.matrix);
  }
  spireMesh.instanceMatrix.needsUpdate = true;
  group.add(spireMesh);

  scene.add(group);
  return { group };
}
