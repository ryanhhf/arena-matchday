import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function createCameraRig({ engine, isPhone }) {
  const { camera, renderer, markDirty, updateShadowCoverage } = engine;
  const domEl = renderer.domElement;

  const orbit = new OrbitControls(camera, domEl);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.enablePan = false;
  orbit.rotateSpeed = isPhone ? 0.68 : 0.72;
  orbit.zoomSpeed = 0.85;
  orbit.addEventListener('change', () => markDirty());

  // First-person look-around state for VIEW / SKYBOX_VIEW
  let lookMode = false;
  let lookOrigin = new THREE.Vector3();
  let lookYaw = 0;
  let lookPitch = 0;
  let lookFov = isPhone ? 56 : 48;
  let baseFov = isPhone ? 54 : 45;

  let activeFlight = null;
  let activePointers = new Map();
  let lastPinchDist = 0;
  let isDraggingLook = false;
  let lastDragX = 0;
  let lastDragY = 0;

  function applyLookCamera() {
    camera.position.copy(lookOrigin);
    const dir = new THREE.Vector3(
      Math.cos(lookPitch) * Math.sin(lookYaw),
      Math.sin(lookPitch),
      Math.cos(lookPitch) * Math.cos(lookYaw)
    );
    camera.lookAt(lookOrigin.x + dir.x * 20, lookOrigin.y + dir.y * 20, lookOrigin.z + dir.z * 20);
    if (Math.abs(camera.fov - lookFov) > 0.05) {
      camera.fov = lookFov;
      camera.updateProjectionMatrix();
    }
  }

  function onPointerDown(e) {
    if (!lookMode || activeFlight) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      isDraggingLook = true;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
    } else if (activePointers.size === 2) {
      isDraggingLook = false;
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  }

  function onPointerMove(e) {
    if (!lookMode || activeFlight) return;
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1 && isDraggingLook) {
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      const sens = 0.0028 * (lookFov / 50);
      lookYaw += dx * sens;
      lookPitch = Math.max(-0.55, Math.min(0.45, lookPitch + dy * sens));
      applyLookCamera();
      markDirty();
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 0) {
        const delta = lastPinchDist - dist;
        lookFov = Math.max(22, Math.min(72, lookFov + delta * 0.14));
        applyLookCamera();
        markDirty();
      }
      lastPinchDist = dist;
    }
  }

  function onPointerUp(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    if (activePointers.size === 0) isDraggingLook = false;
  }

  function onWheel(e) {
    if (!lookMode || activeFlight) return;
    e.preventDefault();
    lookFov = Math.max(22, Math.min(72, lookFov + e.deltaY * 0.035));
    applyLookCamera();
    markDirty();
  }

  domEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domEl.addEventListener('wheel', onWheel, { passive: false });

  function configureControlsForMode(mode) {
    lookMode = false;
    orbit.enabled = true;

    if (Math.abs(camera.fov - baseFov) > 0.1) {
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
    }

    if (mode === 'AERIAL') {
      orbit.minDistance = 135;
      orbit.maxDistance = 390;
      orbit.minPolarAngle = 0.18;
      orbit.maxPolarAngle = 1.22;
      orbit.enableRotate = true;
      orbit.enableZoom = true;
    } else if (mode === 'STAND') {
      orbit.minDistance = 55;
      orbit.maxDistance = 210;
      orbit.minPolarAngle = 0.25;
      orbit.maxPolarAngle = 1.52;
      orbit.enableRotate = true;
      orbit.enableZoom = true;
    } else if (mode === 'BLOCK') {
      orbit.minDistance = 12;
      orbit.maxDistance = 75;
      orbit.minPolarAngle = 0.3;
      orbit.maxPolarAngle = 1.5;
      orbit.enableRotate = true;
      orbit.enableZoom = true;
    } else if (mode === 'SEAT' || mode === 'SKYBOX') {
      orbit.minDistance = 2.2;
      orbit.maxDistance = 16;
      orbit.minPolarAngle = 0.3;
      orbit.maxPolarAngle = 1.48;
      orbit.enableRotate = true;
      orbit.enableZoom = true;
    } else if (mode === 'VIEW' || mode === 'SKYBOX_VIEW') {
      orbit.enabled = false;
      lookMode = true;
    }
  }

  function flyTo({ position, target, duration = 950, mode = 'AERIAL', arcLift = 0, shadowExtent = 165, onComplete }) {
    const fromPos = camera.position.clone();
    const fromTarget = lookMode
      ? new THREE.Vector3(
          lookOrigin.x + Math.cos(lookPitch) * Math.sin(lookYaw) * 20,
          lookOrigin.y + Math.sin(lookPitch) * 20,
          lookOrigin.z + Math.cos(lookPitch) * Math.cos(lookYaw) * 20
        )
      : orbit.target.clone();

    const toPos = position.clone();
    const toTarget = target.clone();
    const fromFov = camera.fov;
    const toFov = mode === 'VIEW' || mode === 'SKYBOX_VIEW' ? (isPhone ? 56 : 48) : baseFov;

    // One cached shadow map covering the entire flight route
    const midX = (fromTarget.x + toTarget.x) * 0.5;
    const midZ = (fromTarget.z + toTarget.z) * 0.5;
    const span = Math.max(shadowExtent, fromTarget.distanceTo(toTarget) * 0.65 + 75);
    updateShadowCoverage(midX, midZ, span);

    orbit.enabled = false;
    lookMode = false;

    activeFlight = {
      startTime: performance.now(),
      duration,
      fromPos,
      toPos,
      fromTarget,
      toTarget,
      fromFov,
      toFov,
      arcLift,
      mode,
      onComplete,
    };
    markDirty();
  }

  function snapTo({ position, target, mode = 'AERIAL' }) {
    activeFlight = null;
    camera.position.copy(position);
    orbit.target.copy(target);
    camera.lookAt(target);
    configureControlsForMode(mode);
    if (mode === 'VIEW' || mode === 'SKYBOX_VIEW') {
      lookOrigin.copy(position);
      const dir = new THREE.Vector3().subVectors(target, position).normalize();
      lookYaw = Math.atan2(dir.x, dir.z);
      lookPitch = Math.asin(Math.max(-0.9, Math.min(0.9, dir.y)));
      lookFov = isPhone ? 56 : 48;
      applyLookCamera();
    } else {
      orbit.update();
    }
    updateShadowCoverage(0, 0, 170);
    markDirty();
  }

  function update(now) {
    if (activeFlight) {
      const elapsed = now - activeFlight.startTime;
      const rawT = Math.min(1, elapsed / activeFlight.duration);
      const t = easeInOutCubic(rawT);

      camera.position.lerpVectors(activeFlight.fromPos, activeFlight.toPos, t);
      if (activeFlight.arcLift > 0) {
        camera.position.y += Math.sin(t * Math.PI) * activeFlight.arcLift;
      }

      const curTarget = new THREE.Vector3().lerpVectors(activeFlight.fromTarget, activeFlight.toTarget, t);
      orbit.target.copy(curTarget);
      camera.lookAt(curTarget);

      const curFov = activeFlight.fromFov + (activeFlight.toFov - activeFlight.fromFov) * t;
      if (Math.abs(camera.fov - curFov) > 0.05) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }

      if (rawT >= 1) {
        const finished = activeFlight;
        activeFlight = null;
        configureControlsForMode(finished.mode);
        if (finished.mode === 'VIEW' || finished.mode === 'SKYBOX_VIEW') {
          lookOrigin.copy(finished.toPos);
          const dir = new THREE.Vector3().subVectors(finished.toTarget, finished.toPos).normalize();
          lookYaw = Math.atan2(dir.x, dir.z);
          lookPitch = Math.asin(Math.max(-0.9, Math.min(0.9, dir.y)));
          lookFov = finished.toFov;
          applyLookCamera();
        } else {
          orbit.update();
        }
        // Settle shadow coverage tightly around destination
        const ext =
          finished.mode === 'AERIAL'
            ? 175
            : finished.mode === 'STAND'
            ? 145
            : 85;
        updateShadowCoverage(finished.toTarget.x * 0.4, finished.toTarget.z * 0.4, ext);
        if (finished.onComplete) finished.onComplete();
      }
      return true;
    }

    if (orbit.enabled) {
      return orbit.update();
    }
    return false;
  }

  function getAerialPose() {
    return {
      position: isPhone ? new THREE.Vector3(0, 268, 195) : new THREE.Vector3(0, 208, 168),
      target: new THREE.Vector3(0, 8, 4),
    };
  }

  function getStandPose(standId) {
    const distScale = isPhone ? 1.12 : 1.0;
    if (standId === 'north') {
      return {
        position: new THREE.Vector3(0, 32 * distScale, 34 * distScale),
        target: new THREE.Vector3(0, 14, -72),
      };
    }
    if (standId === 'south') {
      return {
        position: new THREE.Vector3(0, 32 * distScale, -34 * distScale),
        target: new THREE.Vector3(0, 14, 72),
      };
    }
    if (standId === 'east') {
      return {
        position: new THREE.Vector3(-28 * distScale, 31 * distScale, 0),
        target: new THREE.Vector3(64, 14, 0),
      };
    }
    return {
      position: new THREE.Vector3(28 * distScale, 31 * distScale, 0),
      target: new THREE.Vector3(-64, 14, 0),
    };
  }

  function getBlockPose(block) {
    const dist = isPhone ? 25 : 21;
    const pos = block.centerPos
      .clone()
      .addScaledVector(block.inwardNormal, dist)
      .add(new THREE.Vector3(0, isPhone ? 9.5 : 8.5, 0));
    const target = block.centerPos.clone().add(new THREE.Vector3(0, -0.5, 0));
    return { position: pos, target };
  }

  function getSeatPose(seat, block) {
    const inward = block.inwardNormal;
    const dist = isPhone ? 3.5 : 3.2;
    const pos = seat.position
      .clone()
      .addScaledVector(inward, dist)
      .add(new THREE.Vector3(0, isPhone ? 1.35 : 1.15, 0));
    // Target slightly lower so the orange seat sits in the upper half above the ticket card
    const target = seat.position.clone().add(new THREE.Vector3(0, isPhone ? -0.35 : -0.15, 0));
    return { position: pos, target };
  }

  function getSeatViewPose(seat) {
    return {
      position: seat.eyePos.clone(),
      target: seat.lookAtPos.clone(),
    };
  }

  return {
    orbit,
    flyTo,
    snapTo,
    update,
    isFlying: () => Boolean(activeFlight),
    getAerialPose,
    getStandPose,
    getBlockPose,
    getSeatPose,
    getSeatViewPose,
  };
}
