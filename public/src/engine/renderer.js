import * as THREE from 'three';
import { CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

let colorGradeInstalled = false;

export function installColorGradeShader() {
  if (colorGradeInstalled) return;
  colorGradeInstalled = true;

  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      vec3 c = clamp( NeutralToneMapping( max( color, vec3( 0.0 ) ) ), 0.0, 1.0 );
      // Contrast S-curve in perceptual space (0 & 1 anchored, whites/greys stay clean)
      vec3 p = pow( max( c, vec3( 1e-5 ) ), vec3( 1.0 / 2.2 ) );
      vec3 scurve = p * p * ( 3.0 - 2.0 * p );
      p = mix( p, scurve, 0.34 );
      c = pow( clamp( p, vec3( 1e-5 ), vec3( 1.0 ) ), vec3( 2.2 ) );
      // ~1.30 saturation in Rec.709 luminance space (leaves neutral greys untouched)
      float luma = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = mix( vec3( luma ), c, 1.30 );
      return clamp( c, 0.0, 1.0 );
    }`
  );
}

export function createEngine({ canvas, css3dContainer, preset, onContextRestored, onAfterResize }) {
  installColorGradeShader();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: preset.antialias,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = preset.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = false;

  const cssRenderer = new CSS3DRenderer();
  cssRenderer.domElement.style.position = 'absolute';
  cssRenderer.domElement.style.inset = '0';
  cssRenderer.domElement.style.pointerEvents = 'none';
  cssRenderer.domElement.style.overflow = 'hidden';
  css3dContainer.appendChild(cssRenderer.domElement);

  const scene = new THREE.Scene();
  const cssScene = new THREE.Scene();
  const holeScene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, 1, 0.35, 2200);
  camera.position.set(0, 160, 260);

  let currentPixelRatio = preset.pixelRatio;
  let currentShadowSize = preset.shadowMapSize;
  let aoActive = Boolean(preset.aoEnabled);

  let lastWidth = 0;
  let lastHeight = 0;
  let lastAppliedDpr = 0;

  let composer = null;
  let gtaoPass = null;
  let renderTarget = null;

  function disposeComposer() {
    if (gtaoPass && typeof gtaoPass.dispose === 'function') gtaoPass.dispose();
    if (composer && typeof composer.dispose === 'function') composer.dispose();
    if (renderTarget) renderTarget.dispose();
    composer = null;
    gtaoPass = null;
    renderTarget = null;
  }

  function setupComposer(w, h, pr) {
    disposeComposer();
    if (!aoActive) return;

    const rtW = Math.max(1, Math.floor(w * pr));
    const rtH = Math.max(1, Math.floor(h * pr));
    renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples: 2,
    });
    composer = new EffectComposer(renderer, renderTarget);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    gtaoPass = new GTAOPass(scene, camera, w, h);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.updateGtaoMaterial({
      radius: 1.8,
      distanceExponent: 1.6,
      thickness: 2.0,
      scale: 1.0,
      samples: 12,
      distanceFallOff: 0.9,
    });
    composer.addPass(gtaoPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);
  }

  function syncSize(force = false) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    if (!force && w === lastWidth && h === lastHeight && Math.abs(currentPixelRatio - lastAppliedDpr) < 0.001) {
      return false;
    }
    lastWidth = w;
    lastHeight = h;
    lastAppliedDpr = currentPixelRatio;

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    renderer.setPixelRatio(currentPixelRatio);
    renderer.setSize(w, h, false);
    cssRenderer.setSize(w, h);

    if (aoActive) {
      setupComposer(w, h, currentPixelRatio);
    } else {
      disposeComposer();
    }

    if (onAfterResize) onAfterResize(w, h, currentPixelRatio);
    return true;
  }

  // Sun light with cached shadow frustum
  const sunLight = new THREE.DirectionalLight(0xfff3de, 3.1);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(currentShadowSize, currentShadowSize);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 750;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.035;
  const d = 175;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.target.position.set(0, 0, 0);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b4d2b, 0.72);
  scene.add(hemiLight);

  let shadowDirection = new THREE.Vector3(0.45, 0.72, -0.52).normalize();
  let lastShadowKey = '';
  let shadowsStale = true;

  function setSunDirection(dir) {
    shadowDirection.copy(dir).normalize();
    sunLight.position.copy(shadowDirection).multiplyScalar(340);
    sunLight.target.position.set(0, 0, 0);
    sunLight.updateMatrixWorld();
    sunLight.target.updateMatrixWorld();
    shadowsStale = true;
  }

  function updateShadowCoverage(centerX, centerZ, halfExtent) {
    const qStep = 8;
    const cx = Math.round(centerX / qStep) * qStep;
    const cz = Math.round(centerZ / qStep) * qStep;
    const ext = Math.max(45, Math.min(240, Math.ceil(halfExtent / qStep) * qStep));
    const key = `${cx},${cz},${ext},${currentShadowSize}`;
    if (key === lastShadowKey && !shadowsStale) return;

    lastShadowKey = key;
    sunLight.target.position.set(cx, 0, cz);
    sunLight.position.set(
      cx + shadowDirection.x * 340,
      shadowDirection.y * 340,
      cz + shadowDirection.z * 340
    );
    sunLight.shadow.camera.left = -ext;
    sunLight.shadow.camera.right = ext;
    sunLight.shadow.camera.top = ext;
    sunLight.shadow.camera.bottom = -ext;
    sunLight.shadow.camera.updateProjectionMatrix();
    sunLight.updateMatrixWorld();
    sunLight.target.updateMatrixWorld();
    shadowsStale = true;
  }

  function invalidateShadows() {
    shadowsStale = true;
  }

  // Render-on-demand state
  let dirty = true;
  let running = false;
  let rafId = 0;
  let lastDrawTimestamp = 0;
  let frameListeners = [];
  let perBlockCuller = null;

  // Cadence-aware adaptive quality
  const rafDeltas = [];
  let lastRafTime = 0;
  let cadenceMs = 16.67;

  const activeFrameCosts = [];
  let windowStart = 0;
  let consecutiveSlowWindows = 0;

  const perfStats = {
    preset: preset.name,
    pixelRatio: currentPixelRatio,
    shadowMapSize: currentShadowSize,
    aoActive,
    cadenceMs,
    drawCount: 0,
    skippedFrames: 0,
    stallsOver50ms: 0,
    maxFrameMs: 0,
    recentFrameTimes: [],
    contextRestores: 0,
    lastStepDown: null,
  };
  window.__matchdayPerf = perfStats;

  function stepDownQuality() {
    if (aoActive) {
      aoActive = false;
      perfStats.aoActive = false;
      perfStats.lastStepDown = 'ao-off';
      setupComposer(lastWidth, lastHeight, currentPixelRatio);
      dirty = true;
      return true;
    }
    if (currentPixelRatio > preset.minPixelRatio + 0.01) {
      currentPixelRatio = Math.max(preset.minPixelRatio, Number((currentPixelRatio - 0.25).toFixed(2)));
      perfStats.pixelRatio = currentPixelRatio;
      perfStats.lastStepDown = `dpr-${currentPixelRatio}`;
      syncSize(true);
      dirty = true;
      return true;
    }
    if (currentShadowSize > 1024) {
      currentShadowSize = Math.max(1024, currentShadowSize >> 1);
      perfStats.shadowMapSize = currentShadowSize;
      perfStats.lastStepDown = `shadow-${currentShadowSize}`;
      sunLight.shadow.mapSize.set(currentShadowSize, currentShadowSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
      shadowsStale = true;
      dirty = true;
      return true;
    }
    return false;
  }

  function recordAdaptiveSample(now, renderCostMs) {
    if (renderCostMs > 50) {
      perfStats.stallsOver50ms++;
    }
    if (renderCostMs > perfStats.maxFrameMs) {
      perfStats.maxFrameMs = Number(renderCostMs.toFixed(2));
    }
    perfStats.recentFrameTimes.push(Number(renderCostMs.toFixed(2)));
    if (perfStats.recentFrameTimes.length > 120) perfStats.recentFrameTimes.shift();

    activeFrameCosts.push(renderCostMs);
    if (!windowStart) windowStart = now;
    if (now - windowStart >= 600 && activeFrameCosts.length >= 4) {
      const sorted = [...activeFrameCosts].sort((a, b) => a - b);
      const p75 = sorted[Math.floor(sorted.length * 0.75)];
      const budget = Math.max(21, cadenceMs * 1.35);

      if (p75 > budget) {
        consecutiveSlowWindows++;
        if (consecutiveSlowWindows >= 2) {
          stepDownQuality();
          consecutiveSlowWindows = 0;
        }
      } else {
        consecutiveSlowWindows = 0;
      }
      activeFrameCosts.length = 0;
      windowStart = now;
    }
  }

  function renderNow(reason = 'manual') {
    if (syncSize(false)) {
      dirty = true;
    }

    const t0 = performance.now();

    if (perBlockCuller) {
      perBlockCuller(camera);
    }

    if (shadowsStale) {
      renderer.shadowMap.needsUpdate = true;
      shadowsStale = false;
    } else {
      renderer.shadowMap.needsUpdate = false;
    }

    renderer.setClearColor(0x000000, 0);

    if (aoActive && composer) {
      composer.render();
      if (holeScene.children.length > 0) {
        const prevAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(holeScene, camera);
        renderer.autoClear = prevAutoClear;
      }
    } else {
      renderer.render(scene, camera);
      if (holeScene.children.length > 0) {
        const prevAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(holeScene, camera);
        renderer.autoClear = prevAutoClear;
      }
    }

    if (cssScene.children.length > 0) {
      cssRenderer.render(cssScene, camera);
    }

    const dt = performance.now() - t0;
    lastDrawTimestamp = performance.now();
    dirty = false;
    perfStats.drawCount++;
    if (reason !== 'init' && reason !== 'precompile') {
      recordAdaptiveSample(lastDrawTimestamp, dt);
    }
  }

  function markDirty() {
    dirty = true;
  }

  function onTick(fn) {
    frameListeners.push(fn);
  }

  function setPerBlockCuller(fn) {
    perBlockCuller = fn;
  }

  function tick(now) {
    if (!running) return;
    rafId = requestAnimationFrame(tick);

    if (lastRafTime > 0) {
      const delta = now - lastRafTime;
      if (delta >= 8 && delta <= 120) {
        rafDeltas.push(delta);
        if (rafDeltas.length > 30) rafDeltas.shift();
        const sorted = [...rafDeltas].sort((a, b) => a - b);
        cadenceMs = sorted[Math.floor(sorted.length * 0.5)];
        perfStats.cadenceMs = Number(cadenceMs.toFixed(2));
      }
    }
    lastRafTime = now;

    for (let i = 0; i < frameListeners.length; i++) {
      if (frameListeners[i](now)) {
        dirty = true;
      }
    }

    if (syncSize(false)) {
      dirty = true;
    }

    // Safety net: redraw at least once per second
    if (!dirty && now - lastDrawTimestamp >= 1000) {
      dirty = true;
    }

    if (dirty) {
      renderNow('raf');
    } else {
      perfStats.skippedFrames++;
    }
  }

  function start() {
    if (running) return;
    running = true;
    syncSize(true);
    renderNow('init');
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
  }

  function precompileScene() {
    // Temporarily reveal hidden meshes so every shader & texture uploads during loading
    const hidden = [];
    scene.traverse((obj) => {
      if (!obj.visible) {
        hidden.push(obj);
        obj.visible = true;
      }
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
            if (m[key]) renderer.initTexture(m[key]);
          }
        }
      }
    });
    syncSize(true);
    renderer.compile(scene, camera);
    invalidateShadows();
    renderNow('precompile');
    for (const obj of hidden) obj.visible = false;
    dirty = true;
  }

  // Robust redraws on resize, visibility, focus, and WebGL context restore
  const handleResize = () => {
    if (syncSize(false)) {
      renderNow('resize');
    }
  };
  const handleVisible = () => {
    if (document.visibilityState === 'visible') {
      dirty = true;
      renderNow('visible');
    }
  };
  const handleFocusOrShow = () => {
    dirty = true;
    renderNow('focus');
  };

  window.addEventListener('resize', handleResize);
  document.addEventListener('visibilitychange', handleVisible);
  window.addEventListener('pageshow', handleFocusOrShow);
  window.addEventListener('focus', handleFocusOrShow);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  canvas.addEventListener('webglcontextrestored', () => {
    perfStats.contextRestores++;
    if (onContextRestored) onContextRestored();
    invalidateShadows();
    syncSize(true);
    renderNow('contextrestored');
  });

  return {
    renderer,
    cssRenderer,
    scene,
    cssScene,
    holeScene,
    camera,
    sunLight,
    hemiLight,
    setSunDirection,
    updateShadowCoverage,
    invalidateShadows,
    markDirty,
    renderNow,
    onTick,
    setPerBlockCuller,
    precompileScene,
    start,
    stop,
    syncSize,
    getPixelRatio: () => currentPixelRatio,
    getStats: () => perfStats,
  };
}
