import * as THREE from 'three';
import { detectDeviceAndPreset } from './engine/device.js';
import { buildSkyEnvironment, loadSkyHDR } from './engine/hdrSun.js';
import { createEngine } from './engine/renderer.js';
import { createCameraRig } from './flow/cameraRig.js';
import { createStateMachine } from './flow/stateMachine.js';
import { createViewThumbnailRenderer } from './flow/viewThumbnail.js';
import { createHud } from './ui/hud.js';
import { buildParkWorld } from './world/park.js';
import { buildScreens } from './world/screens.js';
import { buildSeats } from './world/seats.js';
import { buildSkyboxRoom } from './world/skyboxRoom.js';
import { buildStadium } from './world/stadium.js';

async function bootstrap() {
  const deviceInfo = detectDeviceAndPreset();
  const { preset, isPhone } = deviceInfo;

  document.body.classList.toggle('is-phone', isPhone);
  document.body.classList.toggle('is-laptop', !isPhone);
  document.body.classList.toggle('is-hq', preset.hq);

  let stateMachine = null;
  let screensCtrl = null;
  let engine = null;

  const hud = createHud({
    isPhone,
    onBack: () => stateMachine && stateMachine.goBack(),
    onBreadcrumb: (step) => stateMachine && stateMachine.navigateBreadcrumb(step),
    onUpgrade: () => stateMachine && stateMachine.goSkybox(),
    onKeepSeat: () => stateMachine && stateMachine.goView(),
    onSkyboxView: () => stateMachine && stateMachine.goSkyboxView(),
    onConfirmTicket: () => stateMachine && stateMachine.confirmTicket(),
    onChooseAnother: () => {
      if (!stateMachine) return;
      const snap = stateMachine.getStateSnapshot();
      if (snap.mode === 'SKYBOX_VIEW') {
        stateMachine.goSkybox();
      } else if (snap.currentBlockId) {
        const block = seats.blocksById.get(snap.currentBlockId);
        if (block) stateMachine.goBlock(block);
        else stateMachine.goBack();
      } else {
        stateMachine.goBack();
      }
    },
    onCloseConfirm: () => stateMachine && stateMachine.closeConfirmModal(),
    onToggleSound: (enabled) => {
      if (screensCtrl && engine) screensCtrl.setSoundEnabled(enabled, engine.camera);
    },
    onRefresh: () => {
      window.location.reload();
    },
  });

  hud.setPreloadProgress(0.12);

  const canvas = document.getElementById('webgl-canvas');
  const css3dContainer = document.getElementById('css3d-layer');

  let cachedHdrTex = null;
  let currentEnvRT = null;

  engine = createEngine({
    canvas,
    css3dContainer,
    preset,
    onContextRestored: () => {
      if (cachedHdrTex) {
        if (currentEnvRT) currentEnvRT.dispose();
        currentEnvRT = buildSkyEnvironment(engine.renderer, engine.scene, cachedHdrTex);
      }
    },
  });

  hud.setPreloadProgress(0.24);

  const skyPath = `assets/sky/sky_${preset.skyQuality}.hdr`;
  const defaultSunDir = new THREE.Vector3(0.45, 0.72, -0.52).normalize();

  // Download HDRI sky and park textures + tree impostors in parallel
  const [skyRes, park] = await Promise.all([
    loadSkyHDR(skyPath).then((res) => {
      hud.setPreloadProgress(0.55);
      return res;
    }),
    buildParkWorld(engine.scene, preset, defaultSunDir).then((res) => {
      hud.setPreloadProgress(0.72);
      return res;
    }),
  ]);

  cachedHdrTex = skyRes.hdrTex;
  currentEnvRT = buildSkyEnvironment(engine.renderer, engine.scene, cachedHdrTex);
  engine.setSunDirection(skyRes.sun.direction);
  park.updateSun(skyRes.sun.direction);

  hud.setPreloadProgress(0.8);

  // Build stadium, 50k instanced seats, skybox room, and 14 live screens
  buildStadium(engine.scene, preset);
  const seats = buildSeats(engine.scene, preset);
  const skyboxRoom = buildSkyboxRoom(engine.scene);
  screensCtrl = buildScreens({
    scene: engine.scene,
    cssScene: engine.cssScene,
    preset,
    markDirty: engine.markDirty,
  });

  hud.setPreloadProgress(0.9);

  // Per-block frustum culling
  engine.setPerBlockCuller((cam) => seats.cullBlocks(cam));

  const cameraRig = createCameraRig({ engine, isPhone });
  const viewThumbnail = createViewThumbnailRenderer(engine, (cam) => seats.cullBlocks(cam));

  stateMachine = createStateMachine({
    engine,
    cameraRig,
    seats,
    skyboxRoom,
    viewThumbnail,
    hud,
    isPhone,
  });

  // Start camera slightly elevated for preloader -> stadium fly-in
  const aerialPose = cameraRig.getAerialPose();
  const introStartPos = aerialPose.position.clone().add(new THREE.Vector3(24, 95, 70));
  cameraRig.snapTo({
    position: introStartPos,
    target: aerialPose.target,
    mode: 'AERIAL',
  });

  // Pre-compile all shaders & upload all textures (including hidden high-detail seats)
  engine.precompileScene();

  engine.onTick((now) => {
    const camDirty = cameraRig.update(now);
    const scrDirty = screensCtrl.update(now, engine.camera, cameraRig.isFlying());
    return camDirty || scrDirty;
  });

  engine.start();
  hud.setState({ mode: 'AERIAL', standName: null, block: null, seat: null, skybox: null });

  // Fade out preloader and execute smooth stadium fly-in
  hud.hidePreloader();
  cameraRig.flyTo({
    position: aerialPose.position,
    target: aerialPose.target,
    mode: 'AERIAL',
    duration: 1200,
    shadowExtent: 190,
  });

  // Debug / inspection API (useful for testing & verification)
  window.__matchdayApp = {
    deviceInfo,
    engine,
    seats,
    cameraRig,
    stateMachine,
    screensCtrl,
    getTotalSeats: () => seats.totalSeats,
    getState: () => stateMachine.getStateSnapshot(),
    getPerf: () => engine.getStats(),
  };
}

bootstrap().catch((err) => {
  console.error('Matchday Arena startup failed:', err);
});
