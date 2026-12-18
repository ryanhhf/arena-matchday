import * as THREE from 'three';

export function createViewThumbnailRenderer(engine, cullForCamera = null) {
  const { renderer, scene } = engine;
  const width = 320;
  const height = 192;

  const rtLinear = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    samples: 0,
  });

  const rtDisplay = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    colorSpace: THREE.SRGBColorSpace,
    depthBuffer: false,
    samples: 0,
  });

  const blitScene = new THREE.Scene();
  const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blitMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: rtLinear.texture },
    },
    toneMapped: true,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        gl_FragColor = vec4(texel.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));
  renderer.compile(blitScene, blitCam);

  const thumbCam = new THREE.PerspectiveCamera(52, width / height, 0.35, 1600);
  const buffer = new Uint8Array(width * height * 4);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  const imgData = ctx.createImageData(width, height);
  const prevClearColor = new THREE.Color();

  let requestSeq = 0;

  async function captureView(eyePos, lookTarget) {
    const seq = ++requestSeq;
    thumbCam.position.copy(eyePos);
    thumbCam.lookAt(lookTarget);
    thumbCam.updateMatrixWorld();

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(prevClearColor);

    // Render scene into offscreen linear target
    if (cullForCamera) cullForCamera(thumbCam);
    renderer.autoClear = true;
    renderer.setRenderTarget(rtLinear);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, thumbCam);
    if (cullForCamera) cullForCamera(engine.camera);

    // Blit with the exact tone-mapping & color-grade shader into readable sRGB target
    renderer.setRenderTarget(rtDisplay);
    renderer.clear(true, false, false);
    renderer.render(blitScene, blitCam);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(prevClearColor, prevClearAlpha);

    try {
      await renderer.readRenderTargetPixelsAsync(rtDisplay, 0, 0, width, height, buffer);
    } catch {
      const gl = renderer.getContext();
      if (gl && gl.PIXEL_PACK_BUFFER) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      renderer.readRenderTargetPixels(rtDisplay, 0, 0, width, height, buffer);
    }

    if (seq !== requestSeq) return null;

    // Flip vertically from WebGL bottom-up into 2D canvas top-down
    const dst = imgData.data;
    const rowBytes = width * 4;
    for (let y = 0; y < height; y++) {
      const srcRow = (height - 1 - y) * rowBytes;
      const dstRow = y * rowBytes;
      dst.set(buffer.subarray(srcRow, srcRow + rowBytes), dstRow);
    }
    ctx.putImageData(imgData, 0, 0);
    return outCanvas.toDataURL('image/jpeg', 0.88);
  }

  return {
    captureView,
    dispose() {
      rtLinear.dispose();
      rtDisplay.dispose();
      blitMat.dispose();
    },
  };
}
