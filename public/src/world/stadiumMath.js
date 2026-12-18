import * as THREE from 'three';

export const PITCH_WIDTH = 68;
export const PITCH_LENGTH = 105;

export const BOWL_INNER_A = 44.5; // half-width (+X/-X)
export const BOWL_INNER_B = 62.5; // half-length (+Z/-Z)
export const BOWL_EXP = 3.2;

export const LOWER_TIER = {
  tier: 1,
  name: 'Lower tier',
  rows: 23,
  seatsPerRow: 29,
  dStart: 1.8,
  dStep: 0.85,
  yStart: 1.8,
  yStep: 0.42,
};

export const UPPER_TIER = {
  tier: 2,
  name: 'Upper tier',
  rows: 27,
  seatsPerRow: 34,
  dStart: 27.0,
  dStep: 0.85,
  yStart: 16.0,
  yStep: 0.58,
};

function rawSuperEllipsePoint(theta, d, y, out) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const p = 2 / BOWL_EXP;
  const rx = Math.sign(c) * Math.pow(Math.abs(c), p);
  const rz = Math.sign(s) * Math.pow(Math.abs(s), p);
  out.set(rx * (BOWL_INNER_A + d), y, rz * (BOWL_INNER_B + d));
  return out;
}

// Precompute arc-length table at mid-bowl (d = 24) starting at North-East corner (-PI/4) going counter-clockwise
// (-PI/4 -> North -> West -> South -> East -> -PI/4) so all 32 sectors have equal physical width!
const LUT_N = 1024;
const LUT_S = new Float64Array(LUT_N + 1);
const LUT_THETA = new Float64Array(LUT_N + 1);
(() => {
  const startTheta = -Math.PI * 0.25;
  const prev = new THREE.Vector3();
  const curr = new THREE.Vector3();
  rawSuperEllipsePoint(startTheta, 24, 0, prev);
  LUT_S[0] = 0;
  LUT_THETA[0] = startTheta;
  for (let i = 1; i <= LUT_N; i++) {
    const theta = startTheta - (i / LUT_N) * Math.PI * 2;
    rawSuperEllipsePoint(theta, 24, 0, curr);
    LUT_S[i] = LUT_S[i - 1] + prev.distanceTo(curr);
    LUT_THETA[i] = theta;
    prev.copy(curr);
  }
  const total = LUT_S[LUT_N];
  for (let i = 0; i <= LUT_N; i++) {
    LUT_S[i] /= total;
  }
})();

/**
 * Maps normalized perimeter coordinate u in [0, 1] (0 = NE corner, sweeping N -> W -> S -> E)
 * to super-ellipse parameter theta with uniform arc length.
 */
export function arcUtoTheta(u) {
  let wrapped = u % 1;
  if (wrapped < 0) wrapped += 1;
  let lo = 0;
  let hi = LUT_N;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (LUT_S[mid] <= wrapped) lo = mid;
    else hi = mid;
  }
  const s0 = LUT_S[lo];
  const s1 = LUT_S[hi];
  const f = s1 > s0 ? (wrapped - s0) / (s1 - s0) : 0;
  return LUT_THETA[lo] + (LUT_THETA[hi] - LUT_THETA[lo]) * f;
}

/**
 * Super-ellipse point at angle theta (0 = East +X, -PI/2 = North -Z, PI = West -X, PI/2 = South +Z)
 * and radial offset d outward from the pitch inner wall.
 */
export function bowlPoint(theta, d, y = 0, out = new THREE.Vector3()) {
  return rawSuperEllipsePoint(theta, d, y, out);
}

/**
 * Outward normal in XZ plane at angle theta along the super-ellipse.
 */
export function bowlOutwardNormal(theta, out = new THREE.Vector3()) {
  const eps = 0.004;
  const p1 = rawSuperEllipsePoint(theta - eps, 24, 0, new THREE.Vector3());
  const p2 = rawSuperEllipsePoint(theta + eps, 24, 0, new THREE.Vector3());
  // Tangent along decreasing theta (CCW in XZ: North -> West -> South -> East)
  // Decreasing theta moves from p1 (higher theta) to p2 (lower theta)
  const tx = p2.x - p1.x;
  const tz = p2.z - p1.z;
  // Outward normal for CCW sweep in XZ (x right, z down): right-hand perpendicular is (tz, -tx)
  out.set(tz, 0, -tx);
  if (out.lengthSq() < 1e-10) {
    out.set(Math.cos(theta), 0, Math.sin(theta));
  }
  return out.normalize();
}

/**
 * Uniform arc-length sector bounds for sectorIndex 0..31:
 *   0..7   -> North Stand (-Z)
 *   8..15  -> West Stand  (-X)
 *   16..23 -> South Stand (+Z)
 *   24..31 -> East Stand  (+X)
 */
export function getSectorThetaRange(sectorIndex) {
  // Note: arcU=0 is NE corner (-PI/4). North spans u in [0, 0.25], West [0.25, 0.50], South [0.50, 0.75], East [0.75, 1.0].
  // Because super-ellipse perimeter is slightly longer along East/West than North/South,
  // we assign exact quarter-perimeter u ranges per stand (8 equal sectors per stand)!
  const standIdx = Math.floor(sectorIndex / 8);
  const inStand = sectorIndex % 8;
  // Find exact u values for corners (-PI/4, -3PI/4, -5PI/4, -7PI/4, -9PI/4)
  // Since the superellipse is symmetric in X and Z, corners are at exact u = 0, 0.25, 0.50, 0.75, 1.0!
  const uStart = standIdx * 0.25 + (inStand / 8) * 0.25;
  const uEnd = standIdx * 0.25 + ((inStand + 1) / 8) * 0.25;
  const t0 = arcUtoTheta(uStart);
  const t1 = arcUtoTheta(uEnd);
  return {
    uStart,
    uEnd,
    thetaStart: t0,
    thetaEnd: t1,
    thetaMid: arcUtoTheta((uStart + uEnd) * 0.5),
    span: Math.abs(t1 - t0),
  };
}

export function getStandForSector(sectorIndex) {
  if (sectorIndex < 8) return 'north';
  if (sectorIndex < 16) return 'west';
  if (sectorIndex < 24) return 'south';
  return 'east';
}

export function getBlockPrice(standId, tier, sectorInStand) {
  const distFromCenter = Math.abs(sectorInStand - 3.5);
  if (standId === 'east' || standId === 'west') {
    if (tier === 2) {
      return distFromCenter > 2.0 ? 45 : distFromCenter > 1.0 ? 55 : 65;
    }
    return distFromCenter > 2.0 ? 75 : distFromCenter > 1.0 ? 85 : 95;
  }
  return tier === 2 ? 45 : 55;
}
