import * as THREE from 'three';
import { STANDS } from '../config/match.js';
import {
  LOWER_TIER,
  UPPER_TIER,
  arcUtoTheta,
  bowlOutwardNormal,
  bowlPoint,
  getBlockPrice,
  getSectorThetaRange,
  getStandForSector,
} from './stadiumMath.js';

const COLOR_RED = new THREE.Color(0xd8282f);
const COLOR_RED_LIT = new THREE.Color(0xf95b3d);
const COLOR_BLUE = new THREE.Color(0x1e50cc);
const COLOR_ORANGE = new THREE.Color(0xf97316);
const COLOR_GREY = new THREE.Color(0xe5e7eb);
const COLOR_GREY_TAKEN = new THREE.Color(0xcbd5e1);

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
 * Ultra-low-poly distant seat geometry: 10 triangles total.
 * Seat cushion (2 tris top + 2 tris front lip) + Backrest (2 tris front + 2 tris back) + 2 tris top edge = 10 triangles.
 */
function buildLowPolySeatGeometry() {
  // Coordinates in local seat space: +Z faces toward pitch, Y=0 is step riser top
  const w = 0.17;
  const positions = new Float32Array([
    // Cushion top (y=0.22, z=-0.12..+0.18) - 4 verts
    -w, 0.22, -0.10,
     w, 0.22, -0.10,
     w, 0.22,  0.18,
    -w, 0.22,  0.18,
    // Cushion front lip bottom (y=0.10, z=+0.18) - 2 verts
    -w, 0.10,  0.18,
     w, 0.10,  0.18,
    // Backrest top (y=0.68, z=-0.16) - 2 verts
    -w, 0.68, -0.16,
     w, 0.68, -0.16,
  ]);
  // 10 triangles:
  // 2 cushion top, 2 cushion front, 2 backrest front, 2 backrest back (reverse), 2 side/tie = 10 tris
  const indices = [
    // Cushion top (2)
    0, 2, 1,
    0, 3, 2,
    // Cushion front (2)
    3, 4, 5,
    3, 5, 2,
    // Backrest front (2)
    6, 0, 1,
    6, 1, 7,
    // Backrest back (2)
    7, 1, 0,
    7, 0, 6,
    // Under-seat pedestal face (2)
    4, 0, 5,
    5, 0, 1,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded high-detail close-up stadium seat shell (cushion + backrest) + separate pedestal post geometry.
 */
function buildHighDetailSeatGeometries() {
  const makeRoundedRectShape = (w, h, r) => {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };

  // Cushion
  const cushShape = makeRoundedRectShape(0.33, 0.32, 0.042);
  const cushGeo = new THREE.ExtrudeGeometry(cushShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.024,
    bevelThickness: 0.024,
  });
  cushGeo.rotateX(Math.PI / 2);
  cushGeo.translate(0, 0.27, 0.03);

  // Backrest
  const backShape = makeRoundedRectShape(0.33, 0.42, 0.042);
  const backGeo = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.024,
    bevelThickness: 0.024,
  });
  backGeo.rotateX(-0.11);
  backGeo.translate(0, 0.56, -0.155);

  const shellGeo = mergeBufferGeometries([cushGeo, backGeo]);
  cushGeo.dispose();
  backGeo.dispose();

  // Dark pedestal post
  const postGeo = new THREE.BoxGeometry(0.085, 0.25, 0.09);
  postGeo.translate(0, 0.11, 0.0);

  return { shellGeo, postGeo };
}

function mergeBufferGeometries(geos) {
  let totalVerts = 0;
  let totalIndices = 0;
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position.array;
    const norm = g.attributes.normal.array;
    positions.set(pos, offset * 3);
    normals.set(norm, offset * 3);
    offset += g.attributes.position.count;
    totalIndices += g.attributes.position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

export function buildSeats(scene, preset) {
  const seatGroup = new THREE.Group();
  seatGroup.name = 'seats-root';

  const rng = createMulberry32(90210);
  const lowGeo = buildLowPolySeatGeometry();
  const { shellGeo: highShellGeo, postGeo: highPostGeo } = buildHighDetailSeatGeometries();

  const seatMat = preset.clearcoatSeats
    ? new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.34,
        metalness: 0.05,
        clearcoat: 0.68,
        clearcoatRoughness: 0.22,
      })
    : new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.06,
      });

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b18,
    roughness: 0.72,
    metalness: 0.2,
  });

  const blocks = [];
  const blocksById = new Map();
  const standStats = {};
  for (const s of STANDS) {
    standStats[s.id] = {
      id: s.id,
      name: s.name,
      freeCount: 0,
      totalCount: 0,
      minPrice: Infinity,
      blocks: [],
    };
  }

  const pMid = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  const tiers = [LOWER_TIER, UPPER_TIER];

  for (let sector = 0; sector < 32; sector++) {
    const sectorRange = getSectorThetaRange(sector);
    const { thetaMid } = sectorRange;
    const standId = getStandForSector(sector);
    const standDef = STANDS.find((s) => s.id === standId);
    const sectorInStand = sector - standDef.sectorStart;
    const gate = standDef.gates[Math.floor(sectorInStand / 2) % standDef.gates.length];

    // Leave uniform aisle margin at both sides of the sector in normalized arc-length space
    const aisleMarginU = 0.0022;
    const uA = sectorRange.uStart + aisleMarginU;
    const uB = sectorRange.uEnd - aisleMarginU;

    for (const tierCfg of tiers) {
      const blockNumber = tierCfg.tier * 100 + (sector + 1);
      const price = getBlockPrice(standId, tierCfg.tier, sectorInStand);
      const seats = [];
      let freeCount = 0;

      for (let r = 0; r < tierCfg.rows; r++) {
        const d = tierCfg.dStart + r * tierCfg.dStep;
        const y = tierCfg.yStart + r * tierCfg.yStep;

        for (let s = 0; s < tierCfg.seatsPerRow; s++) {
          const frac = (s + 0.5) / tierCfg.seatsPerRow;
          const theta = arcUtoTheta(uA + (uB - uA) * frac);
          bowlPoint(theta, d, y, pMid);
          bowlOutwardNormal(theta, norm);
          const yaw = Math.atan2(-norm.x, -norm.z); // face inward toward pitch

          // ~30% random taken, with occasional realistic small clusters of taken seats
          const clusterBias = Math.sin(r * 0.7 + sector * 1.9) * 0.08 + Math.cos(s * 0.45 + r * 0.3) * 0.06;
          const taken = rng() < 0.30 + clusterBias;
          if (!taken) freeCount++;

          const eyePos = new THREE.Vector3(pMid.x, pMid.y + 1.08, pMid.z).addScaledVector(norm, -0.15);
          const lookAtPos = new THREE.Vector3(0, 1.0, 0);

          seats.push({
            index: seats.length,
            blockId: blockNumber,
            standId,
            standName: standDef.name,
            tier: tierCfg.tier,
            tierName: tierCfg.name,
            row: r + 1,
            seatNumber: s + 1,
            gate,
            price,
            taken,
            position: pMid.clone(),
            yaw,
            eyePos,
            lookAtPos,
          });
        }
      }

      // Build per-block InstancedMesh (low-poly distant seats)
      const count = seats.length;
      const mesh = new THREE.InstancedMesh(lowGeo, seatMat, count);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // managed via per-block frustum culler!

      const color = new THREE.Color();
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

      for (let i = 0; i < count; i++) {
        const seat = seats[i];
        dummy.position.copy(seat.position);
        dummy.rotation.set(0, seat.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        color.copy(seat.taken ? COLOR_BLUE : COLOR_RED);
        mesh.setColorAt(i, color);

        if (seat.position.x < minX) minX = seat.position.x;
        if (seat.position.y < minY) minY = seat.position.y;
        if (seat.position.z < minZ) minZ = seat.position.z;
        if (seat.position.x > maxX) maxX = seat.position.x;
        if (seat.position.y > maxY) maxY = seat.position.y;
        if (seat.position.z > maxZ) maxZ = seat.position.z;
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();

      const bbox = new THREE.Box3(
        new THREE.Vector3(minX - 1, minY - 1, minZ - 1),
        new THREE.Vector3(maxX + 1, maxY + 2, maxZ + 1)
      );
      const boundingSphere = new THREE.Sphere();
      bbox.getBoundingSphere(boundingSphere);

      const centerPos = new THREE.Vector3();
      bbox.getCenter(centerPos);
      bowlOutwardNormal(thetaMid, norm);

      const block = {
        id: blockNumber,
        sector,
        standId,
        standName: standDef.name,
        tier: tierCfg.tier,
        tierName: tierCfg.name,
        price,
        gate,
        seats,
        freeCount,
        totalCount: count,
        mesh,
        bbox,
        boundingSphere,
        centerPos,
        inwardNormal: norm.clone().negate(),
        thetaMid,
      };
      mesh.userData.block = block;

      seatGroup.add(mesh);
      blocks.push(block);
      blocksById.set(blockNumber, block);

      standStats[standId].freeCount += freeCount;
      standStats[standId].totalCount += count;
      if (price < standStats[standId].minPrice) standStats[standId].minPrice = price;
      standStats[standId].blocks.push(block);
    }
  }

  // Shared high-detail rounded InstancedMesh for the active close-up block (max 918 seats)
  const maxBlockSeats = UPPER_TIER.rows * UPPER_TIER.seatsPerRow;
  const highDetailShell = new THREE.InstancedMesh(highShellGeo, seatMat, maxBlockSeats);
  highDetailShell.castShadow = true;
  highDetailShell.receiveShadow = true;
  highDetailShell.visible = false;
  highDetailShell.frustumCulled = false;
  highDetailShell.setColorAt(0, COLOR_RED);
  if (highDetailShell.instanceColor) highDetailShell.instanceColor.needsUpdate = true;

  const highDetailPosts = new THREE.InstancedMesh(highPostGeo, postMat, maxBlockSeats);
  highDetailPosts.castShadow = true;
  highDetailPosts.receiveShadow = true;
  highDetailPosts.visible = false;
  highDetailPosts.frustumCulled = false;

  seatGroup.add(highDetailShell);
  seatGroup.add(highDetailPosts);

  scene.add(seatGroup);

  let hoveredStandId = null;
  let hoveredBlockId = null;
  let activeBlock = null;
  let selectedSeat = null;

  function paintBlockColors(block, mode) {
    // mode: 'default' | 'standLit' | 'blockOrange' | 'seatSelected'
    const c = new THREE.Color();
    const useHigh = activeBlock && activeBlock.id === block.id;
    const targetMesh = useHigh ? highDetailShell : block.mesh;

    for (let i = 0; i < block.seats.length; i++) {
      const seat = block.seats[i];
      if (mode === 'seatSelected' && selectedSeat && selectedSeat.blockId === block.id) {
        if (seat.index === selectedSeat.index) {
          c.copy(COLOR_ORANGE);
        } else {
          c.copy(seat.taken ? COLOR_GREY_TAKEN : COLOR_GREY);
        }
      } else if (mode === 'blockOrange') {
        c.copy(seat.taken ? COLOR_BLUE : COLOR_ORANGE);
      } else if (mode === 'standLit') {
        c.copy(seat.taken ? COLOR_BLUE : COLOR_RED_LIT);
      } else {
        c.copy(seat.taken ? COLOR_BLUE : COLOR_RED);
      }
      targetMesh.setColorAt(i, c);
    }
    if (targetMesh.instanceColor) targetMesh.instanceColor.needsUpdate = true;
  }

  function refreshAllBlockColors() {
    for (const block of blocks) {
      if (selectedSeat && selectedSeat.blockId === block.id) {
        paintBlockColors(block, 'seatSelected');
      } else if (activeBlock && activeBlock.id === block.id) {
        paintBlockColors(block, 'blockOrange');
      } else if (hoveredBlockId === block.id) {
        paintBlockColors(block, 'blockOrange');
      } else if (hoveredStandId === block.standId) {
        paintBlockColors(block, 'standLit');
      } else {
        paintBlockColors(block, 'default');
      }
    }
  }

  function setActiveBlock(blockOrNull) {
    if (activeBlock && (!blockOrNull || activeBlock.id !== blockOrNull.id)) {
      activeBlock.mesh.visible = true;
      paintBlockColors(activeBlock, 'default');
    }
    activeBlock = blockOrNull;
    if (activeBlock) {
      activeBlock.mesh.visible = false;
      highDetailShell.count = activeBlock.seats.length;
      highDetailPosts.count = activeBlock.seats.length;
      for (let i = 0; i < activeBlock.seats.length; i++) {
        const seat = activeBlock.seats[i];
        dummy.position.copy(seat.position);
        dummy.rotation.set(0, seat.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        highDetailShell.setMatrixAt(i, dummy.matrix);
        highDetailPosts.setMatrixAt(i, dummy.matrix);
      }
      highDetailShell.instanceMatrix.needsUpdate = true;
      highDetailPosts.instanceMatrix.needsUpdate = true;
      highDetailShell.computeBoundingBox();
      highDetailShell.computeBoundingSphere();
      highDetailShell.visible = true;
      highDetailPosts.visible = true;
      highDetailShell.userData.block = activeBlock;
    } else {
      highDetailShell.visible = false;
      highDetailPosts.visible = false;
      highDetailShell.userData.block = null;
    }
    refreshAllBlockColors();
  }

  function setHoveredStand(standId) {
    if (hoveredStandId === standId) return false;
    hoveredStandId = standId;
    refreshAllBlockColors();
    return true;
  }

  function setHoveredBlock(blockId) {
    if (hoveredBlockId === blockId) return false;
    hoveredBlockId = blockId;
    refreshAllBlockColors();
    return true;
  }

  function setSelectedSeat(seatOrNull) {
    selectedSeat = seatOrNull;
    refreshAllBlockColors();
  }

  function markSeatTaken(seat) {
    if (!seat || seat.taken) return;
    seat.taken = true;
    const block = blocksById.get(seat.blockId);
    if (block) {
      block.freeCount = Math.max(0, block.freeCount - 1);
      standStats[block.standId].freeCount = Math.max(0, standStats[block.standId].freeCount - 1);
    }
    refreshAllBlockColors();
  }

  // Per-block frustum culler
  const projScreenMatrix = new THREE.Matrix4();
  const frustum = new THREE.Frustum();

  function cullBlocks(camera) {
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (activeBlock && activeBlock.id === b.id) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = frustum.intersectsSphere(b.boundingSphere);
    }
  }

  function getRaycastTargets(mode) {
    if (mode === 'BLOCK' || mode === 'SEAT') {
      const targets = blocks.filter((b) => !activeBlock || b.id !== activeBlock.id).map((b) => b.mesh);
      if (activeBlock) targets.unshift(highDetailShell);
      return targets;
    }
    if (mode === 'STAND') {
      return blocks.map((b) => b.mesh);
    }
    return blocks.map((b) => b.mesh);
  }

  const totalSeats = blocks.reduce((acc, b) => acc + b.totalCount, 0);

  return {
    group: seatGroup,
    blocks,
    blocksById,
    standStats,
    totalSeats,
    highDetailShell,
    getActiveBlock: () => activeBlock,
    setActiveBlock,
    setHoveredStand,
    setHoveredBlock,
    setSelectedSeat,
    markSeatTaken,
    cullBlocks,
    getRaycastTargets,
  };
}
