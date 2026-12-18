import * as THREE from 'three';
import { bowlOutwardNormal, bowlPoint } from './stadiumMath.js';

export function buildSkyboxRoom(scene) {
  const group = new THREE.Group();
  group.name = 'skybox-18';

  // Position Skybox 18 on the East Stand hospitality ring near the halfway line
  const theta = 0.03;
  const center = bowlPoint(theta, 23.6, 11.7);
  const outNorm = bowlOutwardNormal(theta);
  const yaw = Math.atan2(-outNorm.x, -outNorm.z); // +Z of local group faces pitch (-X)

  group.position.copy(center);
  group.rotation.y = yaw;

  const floorMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.45, metalness: 0.06 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.15 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b2d18, roughness: 0.36, metalness: 0.08 });
  const highlightLeatherMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.32, metalness: 0.08 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.2, metalness: 0.85 });
  const glassPaneMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  // Floor & ceiling
  const floor = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.18, 5.2), floorMat);
  floor.position.set(0, 0.09, 0);
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.2, 5.2), ceilingMat);
  ceiling.position.set(0, 3.6, 0);
  group.add(ceiling);

  // Back & side walls
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.5, 0.2), wallMat);
  backWall.position.set(0, 1.85, -2.5);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.5, 5.2), glassPaneMat);
  leftWall.position.set(-5.15, 1.85, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.5, 5.2), glassPaneMat);
  rightWall.position.set(5.15, 1.85, 0);
  group.add(backWall, leftWall, rightWall);

  // Panoramic front glass & dark mullions facing the pitch (+Z local)
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(10.2, 3.2), glassPaneMat);
  frontGlass.position.set(0, 1.8, 2.48);
  group.add(frontGlass);

  for (const mx of [-5.0, -1.7, 1.7, 5.0]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.4, 0.12), wallMat);
    mullion.position.set(mx, 1.8, 2.48);
    group.add(mullion);
  }
  const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 10.2, 10), chromeMat);
  handrail.rotation.z = Math.PI / 2;
  handrail.position.set(0, 1.02, 2.38);
  group.add(handrail);

  // Warm recessed ceiling light strip + hospitality bar counter
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.05, 0.85), wallMat);
  bar.position.set(0, 0.6, -1.85);
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.08, 0.98), ceilingMat);
  barTop.position.set(0, 1.15, -1.82);
  group.add(bar, barTop);

  const warmStrip = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 0.06, 0.25),
    new THREE.MeshBasicMaterial({ color: 0xffedd5 })
  );
  warmStrip.position.set(0, 3.47, -0.6);
  group.add(warmStrip);

  // 8 Leather Armchairs (2 rows of 4; Seat 6 is Front row, 2nd from right -> x = +1.05, z = +1.25)
  function createArmchair(isSeat6) {
    const chair = new THREE.Group();
    const mat = isSeat6 ? highlightLeatherMat : leatherMat;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.08, 12), chromeMat);
    base.position.y = 0.04;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.36, 10), chromeMat);
    stem.position.y = 0.22;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.2, 0.72), mat);
    seat.position.set(0, 0.44, 0);
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.18), mat);
    back.position.set(0, 0.82, -0.28);
    back.rotation.x = -0.14;
    back.castShadow = true;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.68), mat);
    armL.position.set(-0.37, 0.62, -0.02);
    const armR = armL.clone();
    armR.position.x = 0.37;

    chair.add(base, stem, seat, back, armL, armR);
    return chair;
  }

  let seat6Local = new THREE.Vector3(1.05, 0.18, 1.28);
  const xs = [-3.15, -1.05, 1.05, 3.15];
  const zs = [1.28, -0.22]; // front row, second row
  let idx = 1;
  for (let r = 0; r < zs.length; r++) {
    for (let c = 0; c < xs.length; c++) {
      const seatNum = idx++;
      const isSeat6 = seatNum === 3; // Front row Seat 6 label
      const chair = createArmchair(isSeat6);
      chair.position.set(xs[c], 0.18, zs[r]);
      if (isSeat6) seat6Local.set(xs[c], 0.18, zs[r]);
      group.add(chair);
    }
  }

  scene.add(group);
  group.updateMatrixWorld(true);

  const localToWorld = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(group.matrixWorld);

  return {
    group,
    // Camera pose when flying into Skybox 18 (shows leather armchairs + panoramic pitch view)
    skyboxViewPose: {
      position: localToWorld(-1.6, 2.25, -1.1),
      target: localToWorld(1.2, 1.05, 4.5),
    },
    // Eye-height pose sitting in Seat 6 looking straight out over the pitch
    skyboxEyePose: {
      position: localToWorld(seat6Local.x, 1.48, seat6Local.z + 0.15),
      target: new THREE.Vector3(0, 1.0, 0),
    },
  };
}
