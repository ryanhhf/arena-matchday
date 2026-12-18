import * as THREE from 'three';
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { VIDEO_PLAYLISTS } from '../config/videos.js';
import { bowlOutwardNormal, bowlPoint } from './stadiumMath.js';

function createPlaceholderTexture(label, sublabel) {
  const w = 360;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#111827');
  grad.addColorStop(0.55, '#1f2937');
  grad.addColorStop(1, '#450a0a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle diagonal stadium graphic stripes
  ctx.fillStyle = 'rgba(220, 38, 38, 0.14)';
  for (let i = -h; i < w + h; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 20, 0);
    ctx.lineTo(i - 180, h);
    ctx.lineTo(i - 200, h);
    ctx.closePath();
    ctx.fill();
  }

  // Center emblem
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.42, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 12, h * 0.42 - 18);
  ctx.lineTo(w / 2 + 20, h * 0.42);
  ctx.lineTo(w / 2 - 12, h * 0.42 + 18);
  ctx.closePath();
  ctx.fill();

  // Brand text
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MATCHDAY TV', w / 2, h * 0.56);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(sublabel || 'FOOTBALL SHORTS', w / 2, h * 0.61);

  // Bottom live bar
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, h - 54, w, 54);
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(42, h - 27, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LIVE · ${label}`, 56, h - 21);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let ytApiPromise = null;
function loadYouTubeIframeAPI() {
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    if (window.YT && window.YT.Player) {
      resolve(window.YT);
      return;
    }
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeout = setTimeout(() => resolve(null), 6000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      if (prevReady) prevReady();
      resolve(window.YT || null);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

export function buildScreens({ scene, cssScene, preset, markDirty }) {
  const group = new THREE.Group();
  group.name = 'live-screens';

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.45,
    metalness: 0.65,
  });

  // Transparent hole material punches alpha=0 into WebGL canvas while obeying depth buffer occlusion
  const holeMat = new THREE.ShaderMaterial({
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      void main() {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
      }
    `,
    blending: THREE.NoBlending,
    depthTest: true,
    depthWrite: true,
  });

  const screens = [];
  const playlist = VIDEO_PLAYLISTS.shorts;

  function addScreen({ id, label, position, quaternion, width, height, sublabel }) {
    const screenGroup = new THREE.Group();
    screenGroup.position.copy(position);
    screenGroup.quaternion.copy(quaternion);

    // Backing bezel box
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, height + 0.3, 0.25), frameMat);
    bezel.position.z = -0.14;
    bezel.castShadow = true;
    screenGroup.add(bezel);

    // Branded placeholder face (shown until live YouTube player is genuinely playing)
    const phTex = createPlaceholderTexture(label, sublabel);
    const phMat = new THREE.MeshBasicMaterial({ map: phTex });
    const placeholderMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), phMat);
    placeholderMesh.position.z = 0.005;
    screenGroup.add(placeholderMesh);

    // Transparent WebGL cutout plane (hidden until playing)
    const holeMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), holeMat);
    holeMesh.position.z = 0.01;
    holeMesh.renderOrder = 100;
    holeMesh.visible = false;
    screenGroup.add(holeMesh);

    group.add(screenGroup);

    // CSS3D element in cssScene at the exact same 3D transform
    const el = document.createElement('div');
    el.className = 'yt-screen-frame';
    el.style.width = '360px';
    el.style.height = '640px';
    el.style.background = '#090d16';
    el.style.overflow = 'hidden';
    el.style.pointerEvents = 'none';

    const playerHost = document.createElement('div');
    playerHost.id = `yt-host-${id}`;
    playerHost.style.width = '100%';
    playerHost.style.height = '100%';
    el.appendChild(playerHost);

    const cssObj = new CSS3DObject(el);
    cssObj.position.copy(position);
    cssObj.quaternion.copy(quaternion);
    cssObj.scale.set(width / 360, height / 640, 1);
    cssObj.visible = false;
    cssScene.add(cssObj);

    const worldForward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();

    screens.push({
      id,
      label,
      position: position.clone(),
      forward: worldForward,
      placeholderMesh,
      holeMesh,
      cssObj,
      el,
      playerHost,
      player: null,
      isLive: false,
      isPlaying: false,
      playlistIdx: screens.length % playlist.length,
      brokenIds: new Set(),
      score: -Infinity,
    });
  }

  // 1. Two giant hanging screens above pitch (North & South, each with 3 portrait panels side by side = 6)
  const giantSpecs = [
    { z: -41.5, rotY: 0, prefix: 'N-SKY' },        // Faces South (+Z)
    { z: 41.5, rotY: Math.PI, prefix: 'S-SKY' },   // Faces North (-Z)
  ];
  const panelW = 4.6;
  const panelH = 8.1;
  const panelGap = 0.45;
  const qTemp = new THREE.Quaternion();
  const eulerTemp = new THREE.Euler();

  for (const g of giantSpecs) {
    // Support truss frame bar connecting the 3 panels to the roof bridge
    const bar = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.55, 0.55), frameMat);
    bar.position.set(0, 35.6, g.z);
    group.add(bar);

    for (let p = 0; p < 3; p++) {
      const offsetX = (p - 1) * (panelW + panelGap);
      eulerTemp.set(0.08 * (g.rotY === 0 ? 1 : -1), g.rotY, 0);
      qTemp.setFromEuler(eulerTemp);
      // Adjust slight downward tilt properly in local space
      const baseQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.rotY);
      const tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.08);
      baseQ.multiply(tiltQ);

      addScreen({
        id: `${g.prefix}-${p + 1}`,
        label: `PITCH ${g.prefix}-${p + 1}`,
        sublabel: 'MATCHDAY SHORTS',
        position: new THREE.Vector3(offsetX, 30.8, g.z),
        quaternion: baseQ,
        width: panelW,
        height: panelH,
      });
    }
  }

  // 2. Eight portrait screens on the hospitality ring (2 per stand)
  const ringSectors = [
    { sector: 2, label: 'NORTH L' },
    { sector: 5, label: 'NORTH R' },
    { sector: 10, label: 'WEST L' },
    { sector: 13, label: 'WEST R' },
    { sector: 18, label: 'SOUTH L' },
    { sector: 21, label: 'SOUTH R' },
    { sector: 26, label: 'EAST L' },
    { sector: 29, label: 'EAST R' },
  ];

  const posTemp = new THREE.Vector3();
  const normTemp = new THREE.Vector3();
  const matTemp = new THREE.Matrix4();
  const lookTarget = new THREE.Vector3();

  for (const rs of ringSectors) {
    const theta = -Math.PI * 0.25 - ((rs.sector + 0.5) * Math.PI * 2) / 32;
    bowlPoint(theta, 20.15, 13.5, posTemp);
    bowlOutwardNormal(theta, normTemp);
    lookTarget.copy(posTemp).addScaledVector(normTemp, -10);
    lookTarget.y -= 0.4;

    matTemp.lookAt(lookTarget, posTemp, new THREE.Vector3(0, 1, 0));
    qTemp.setFromRotationMatrix(matTemp);

    addScreen({
      id: `ring-${rs.sector}`,
      label: rs.label,
      sublabel: 'HIGHLIGHTS',
      position: posTemp.clone(),
      quaternion: qTemp.clone(),
      width: 2.5,
      height: 4.4,
    });
  }

  scene.add(group);

  let soundEnabled = false;
  let activeUnmutedScreen = null;
  let lastCameraMoveTime = performance.now();
  let lastCamPos = new THREE.Vector3();
  let lastCamQuat = new THREE.Quaternion();
  let pointerDown = false;
  let lastSwapCheck = 0;
  let mountQueue = [];
  let lastMountTime = 0;
  let ytApi = null;
  let ytRequested = false;

  const onPointerDown = () => {
    pointerDown = true;
  };
  const onPointerUp = () => {
    pointerDown = false;
    lastCameraMoveTime = performance.now();
  };
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });

  function getNextVideoId(scr) {
    for (let tries = 0; tries < playlist.length; tries++) {
      const idx = (scr.playlistIdx + tries) % playlist.length;
      const vid = playlist[idx];
      if (!scr.brokenIds.has(vid)) {
        scr.playlistIdx = (idx + 1) % playlist.length;
        return vid;
      }
    }
    return null;
  }

  function activateScreenPlayer(scr) {
    if (!ytApi || scr.player || scr.isLive) return;
    const videoId = getNextVideoId(scr);
    if (!videoId) return;

    scr.isLive = true;
    scr.cssObj.visible = true;

    try {
      scr.player = new ytApi.Player(scr.playerHost, {
        width: '360',
        height: '640',
        videoId,
        playerVars: {
          autoplay: 1,
          mute: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady(ev) {
            try {
              ev.target.mute();
              ev.target.playVideo();
              updateSoundRouting();
            } catch {}
          },
          onStateChange(ev) {
            const state = ev.data;
            if (state === ytApi.PlayerState.PLAYING) {
              scr.isPlaying = true;
              scr.holeMesh.visible = true;
              scr.placeholderMesh.visible = false;
              markDirty();
            } else if (state === ytApi.PlayerState.ENDED) {
              const nextId = getNextVideoId(scr);
              if (nextId) ev.target.loadVideoById(nextId);
            } else if (state === ytApi.PlayerState.PAUSED) {
              // Never stay paused
              try {
                ev.target.playVideo();
              } catch {}
            }
          },
          onError() {
            scr.brokenIds.add(videoId);
            const nextId = getNextVideoId(scr);
            if (nextId && scr.player && scr.player.loadVideoById) {
              try {
                scr.player.loadVideoById(nextId);
              } catch {}
            } else {
              deactivateScreenPlayer(scr);
            }
          },
        },
      });
    } catch {
      deactivateScreenPlayer(scr);
    }
  }

  function deactivateScreenPlayer(scr) {
    scr.isLive = false;
    scr.isPlaying = false;
    scr.holeMesh.visible = false;
    scr.placeholderMesh.visible = true;
    scr.cssObj.visible = false;
    if (scr.player && scr.player.destroy) {
      try {
        scr.player.destroy();
      } catch {}
    }
    scr.player = null;
    scr.playerHost.innerHTML = '';
    if (activeUnmutedScreen === scr) activeUnmutedScreen = null;
    markDirty();
  }

  function updateSoundRouting(camera) {
    if (!soundEnabled) {
      for (const s of screens) {
        if (s.player && s.player.mute) {
          try {
            s.player.mute();
          } catch {}
        }
      }
      activeUnmutedScreen = null;
      return;
    }

    const livePlaying = screens.filter((s) => s.isLive && s.player);
    if (livePlaying.length === 0) return;

    let nearest = livePlaying[0];
    if (camera) {
      let bestDist = Infinity;
      for (const s of livePlaying) {
        const d = s.position.distanceToSquared(camera.position);
        if (d < bestDist) {
          bestDist = d;
          nearest = s;
        }
      }
    }

    for (const s of livePlaying) {
      try {
        if (s === nearest) {
          s.player.unMute();
          s.player.setVolume(85);
          activeUnmutedScreen = s;
        } else {
          s.player.mute();
        }
      } catch {}
    }
  }

  function rankScreens(camera) {
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const toScr = new THREE.Vector3();

    for (const s of screens) {
      toScr.subVectors(s.position, camera.position);
      const dist = Math.max(1, toScr.length());
      toScr.divideScalar(dist);
      const inViewDot = camDir.dot(toScr);
      const facingDot = -toScr.dot(s.forward);

      if (inViewDot < 0.15 || facingDot < -0.1) {
        s.score = -1000 + inViewDot;
      } else {
        // Hysteresis bonus for already-live screens to prevent flicker
        const hysteresis = s.isLive ? 25 : 0;
        s.score = 180 / dist + inViewDot * 45 + Math.max(0, facingDot) * 30 + hysteresis;
      }
    }

    return [...screens].sort((a, b) => b.score - a.score);
  }

  function update(now, camera, isFlying) {
    const moved =
      lastCamPos.distanceToSquared(camera.position) > 0.002 ||
      Math.abs(lastCamQuat.dot(camera.quaternion)) < 0.99999;

    if (moved || isFlying) {
      lastCamPos.copy(camera.position);
      lastCamQuat.copy(camera.quaternion);
      lastCameraMoveTime = now;
      return false;
    }

    if (pointerDown) return false;

    const stillMs = now - lastCameraMoveTime;
    if (stillMs < preset.screenSwapDelayMs) return false;

    if (!ytRequested) {
      ytRequested = true;
      loadYouTubeIframeAPI().then((api) => {
        ytApi = api;
      });
    }
    if (!ytApi) return false;

    // Stagger new mounts ~950ms apart
    if (mountQueue.length > 0 && now - lastMountTime >= 950) {
      const nextScr = mountQueue.shift();
      if (nextScr && !nextScr.isLive) {
        lastMountTime = now;
        activateScreenPlayer(nextScr);
      }
    }

    // Re-evaluate top N screens every 1.5s while still
    if (now - lastSwapCheck < 1500) return false;
    lastSwapCheck = now;

    const ranked = rankScreens(camera);
    const desired = new Set(ranked.slice(0, preset.maxLiveScreens).filter((s) => s.score > -500));

    for (const s of screens) {
      if (s.isLive && !desired.has(s)) {
        deactivateScreenPlayer(s);
      }
    }

    mountQueue = [...desired].filter((s) => !s.isLive);
    if (soundEnabled) updateSoundRouting(camera);
    return false;
  }

  function setSoundEnabled(enabled, camera) {
    soundEnabled = enabled;
    updateSoundRouting(camera);
  }

  function dispose() {
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    for (const s of screens) deactivateScreenPlayer(s);
  }

  return {
    group,
    screens,
    update,
    setSoundEnabled,
    isSoundEnabled: () => soundEnabled,
    dispose,
  };
}
