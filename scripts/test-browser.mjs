import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from '../server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOT_DIR = process.env.SHOT_DIR || path.join(ROOT, '.test-shots');

async function takeShot(page, filename) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
  fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
  await cdp.detach();
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function waitForReady(page) {
  await page.waitForFunction(() => Boolean(window.__matchdayApp), null, { timeout: 60000 });
  await page.waitForFunction(
    () => {
      const pre = document.getElementById('preloader');
      return pre && pre.classList.contains('hidden');
    },
    null,
    { timeout: 60000 }
  );
  // Wait for intro aerial fly-in to settle
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying(), null, { timeout: 15000 });
}

async function checkNonBlackCanvas(page, label) {
  const stats = await page.evaluate(() => {
    const canvas = document.getElementById('webgl-canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { ok: false, reason: 'no gl context' };
    window.__matchdayApp.engine.renderNow('test-probe');
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(4 * 16);
    let nonZero = 0;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const px = Math.floor(((i + 0.5) / 4) * w);
        const py = Math.floor(((j + 0.5) / 4) * h);
        gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels.subarray((i * 4 + j) * 4));
      }
    }
    let lumSum = 0;
    for (let k = 0; k < 16; k++) {
      const r = pixels[k * 4];
      const g = pixels[k * 4 + 1];
      const b = pixels[k * 4 + 2];
      const lum = r + g + b;
      lumSum += lum;
      if (lum > 15) nonZero++;
    }
    return { ok: nonZero >= 10, nonZero, avgLum: Math.round(lumSum / 16), w, h };
  });
  assert(stats.ok, `Black frame detected at ${label}: ${JSON.stringify(stats)}`);
  return stats;
}

async function runLaptopSuite(browser, baseUrl) {
  console.log('\n--- Running Laptop Suite (1440x900) ---');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  await page.route('https://www.youtube.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('https://*.googlevideo.com/**', (route) => route.abort());

  const errors = [];
  page.on('pageerror', (e) => {
    console.error('PAGEERROR:', e.message);
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      console.error('CONSOLE ERROR:', txt);
      if (!txt.includes('youtube.com') && !txt.includes('compute-pressure')) errors.push(`console.error: ${txt}`);
    }
  });

  await page.goto(`${baseUrl}/?desktop`, { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const initInfo = await page.evaluate(() => ({
    totalSeats: window.__matchdayApp.getTotalSeats(),
    blocks: window.__matchdayApp.seats.blocks.length,
    screens: window.__matchdayApp.screensCtrl.screens.length,
    device: window.__matchdayApp.deviceInfo,
    perf: window.__matchdayApp.getPerf(),
  }));

  console.log(`Total seats: ${initInfo.totalSeats}, Blocks: ${initInfo.blocks}, Screens: ${initInfo.screens}`);
  assert(initInfo.totalSeats >= 49000 && initInfo.totalSeats <= 52500, `Expected ~50k seats, got ${initInfo.totalSeats}`);
  assert(initInfo.blocks === 64, `Expected 64 blocks, got ${initInfo.blocks}`);
  assert(initInfo.screens === 14, `Expected 14 screens, got ${initInfo.screens}`);
  assert(initInfo.device.preset.name === 'laptop', `Expected laptop preset, got ${initInfo.device.preset.name}`);

  await takeShot(page, 'laptop-01-aerial.jpg');
  await checkNonBlackCanvas(page, 'laptop-aerial');

  // Render-on-demand idle test
  const drawBeforeIdle = await page.evaluate(() => window.__matchdayApp.getPerf().drawCount);
  await page.waitForTimeout(1600);
  const idlePerf = await page.evaluate(() => window.__matchdayApp.getPerf());
  console.log(`Idle render-on-demand: draws=${idlePerf.drawCount - drawBeforeIdle} (in 1.6s), skipped=${idlePerf.skippedFrames}`);
  assert(idlePerf.skippedFrames >= 1 && idlePerf.drawCount - drawBeforeIdle <= 3, 'Expected render-on-demand to skip idle frames');

  // Step 2: Stand view via REAL mouse hover & click on North Stand
  const northPt = await page.evaluate(() => {
    const b = window.__matchdayApp.seats.blocksById.get(105);
    const v = b.centerPos.clone().project(window.__matchdayApp.engine.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  });
  await page.mouse.move(northPt.x, northPt.y);
  await page.waitForSelector('#stand-chip:not(.hidden)');
  const standChipText = await page.textContent('#stand-chip');
  assert(standChipText && standChipText.includes('North Stand'), `Expected North Stand chip, got: ${standChipText}`);
  await page.mouse.click(northPt.x, northPt.y);
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying() && window.__matchdayApp.getState().mode === 'STAND');
  await page.waitForTimeout(120);
  await checkNonBlackCanvas(page, 'laptop-stand');

  // Step 3: Hover Block 107 via REAL mouse move -> verify block chip -> click into Block 107
  const b107Pt = await page.evaluate(() => {
    const b107 = window.__matchdayApp.seats.blocksById.get(107);
    const v = b107.centerPos.clone().project(window.__matchdayApp.engine.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  });
  await page.mouse.move(b107Pt.x, b107Pt.y);
  await page.waitForSelector('#block-chip:not(.hidden)');
  await takeShot(page, 'laptop-02-stand.jpg');
  await page.mouse.click(b107Pt.x, b107Pt.y);
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying() && window.__matchdayApp.getState().mode === 'BLOCK');
  await page.waitForTimeout(120);
  await checkNonBlackCanvas(page, 'laptop-block');
  await takeShot(page, 'laptop-03-block.jpg');

  // Step 4: Hover & click a REAL free seat in Block 107 via raycasting!
  const seatScreen = await page.evaluate(() => {
    const b107 = window.__matchdayApp.seats.blocksById.get(107);
    const freeSeat = b107.seats.find((s) => !s.taken && s.row >= 11 && s.row <= 14 && s.seatNumber >= 12 && s.seatNumber <= 18);
    const pt = freeSeat.position.clone();
    pt.y += 0.35;
    pt.project(window.__matchdayApp.engine.camera);
    return {
      x: (pt.x * 0.5 + 0.5) * window.innerWidth,
      y: (-pt.y * 0.5 + 0.5) * window.innerHeight,
      blockId: freeSeat.blockId,
      row: freeSeat.row,
      seatNumber: freeSeat.seatNumber,
    };
  });
  await page.mouse.move(seatScreen.x, seatScreen.y);
  await page.waitForSelector('#seat-tooltip:not(.hidden)');
  const seatTipText = await page.textContent('#seat-tooltip');
  console.log('Real mouse hover on seat tooltip:', seatTipText);
  assert(seatTipText && seatTipText.includes('Row'), `Expected Row tooltip on seat hover, got: ${seatTipText}`);
  await page.mouse.click(seatScreen.x, seatScreen.y);
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying() && window.__matchdayApp.getState().mode === 'SEAT');
  const chosenSeatInfo = await page.evaluate(() => window.__matchdayApp.getState().selectedSeat);
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  await page.waitForFunction(
    () => {
      const img = document.getElementById('ticket-thumb');
      return img && img.src && img.src.startsWith('data:image/jpeg');
    },
    null,
    { timeout: 15000 }
  );
  await checkNonBlackCanvas(page, 'laptop-seat');
  await takeShot(page, 'laptop-04-seat-ticket.jpg');
  const thumbBrightness = await page.evaluate(() => {
    const img = document.getElementById('ticket-thumb');
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 24;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 40, 24);
    const d = ctx.getImageData(0, 0, 40, 24).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return Math.round(sum / (40 * 24));
  });
  console.log('Ticket thumbnail avg brightness:', thumbBrightness);
  assert(thumbBrightness > 15, `Expected non-black ticket thumbnail, got ${thumbBrightness}`);

  // Step 5: Upgrade to Skybox 18
  await page.click('#btn-upgrade');
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  await page.waitForFunction(() => {
    const img = document.getElementById('skybox-thumb');
    return img && img.src && img.src.startsWith('data:image/jpeg');
  });
  await checkNonBlackCanvas(page, 'laptop-skybox');
  await takeShot(page, 'laptop-skybox.jpg');

  // Step back with Escape to Seat, then Keep my seat -> View from seat
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  assert(
    (await page.evaluate(() => window.__matchdayApp.getState().mode)) === 'SEAT',
    'Expected Escape from SKYBOX to return to SEAT'
  );

  await page.click('#btn-keep-seat');
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  await page.waitForTimeout(120);
  await checkNonBlackCanvas(page, 'laptop-view');
  await takeShot(page, 'laptop-05-view-from-seat.jpg');

  // Step 7: Confirm ticket -> QR code + seat marked taken + fly to aerial
  await page.click('#btn-confirm-ticket');
  await page.waitForSelector('#confirm-modal:not(.hidden)');
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  const seatTakenNow = await page.evaluate(({ blockId, row, seatNumber }) => {
    const b = window.__matchdayApp.seats.blocksById.get(blockId);
    const s = b.seats.find((x) => x.row === row && x.seatNumber === seatNumber);
    return s.taken;
  }, chosenSeatInfo);
  assert(seatTakenNow === true, 'Expected confirmed seat to be marked taken');
  await takeShot(page, 'laptop-confirm-qr.jpg');
  await page.click('#btn-cm-done');

  // Resize + WebGL context loss/restore black-screen check
  await page.setViewportSize({ width: 1280, height: 760 });
  await page.waitForTimeout(120);
  await checkNonBlackCanvas(page, 'laptop-after-resize');

  const ctxSupported = await page.evaluate(() => {
    const canvas = document.getElementById('webgl-canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 80);
    return true;
  });
  if (ctxSupported) {
    await page.waitForFunction(() => window.__matchdayApp.getPerf().contextRestores >= 1, null, { timeout: 6000 });
    await page.waitForTimeout(120);
    await checkNonBlackCanvas(page, 'laptop-after-context-restore');
  }

  // Test Refresh button (preloader immediately visible)
  const refreshPreloaderVisible = await page.evaluate(() => {
    document.getElementById('btn-refresh').click();
    return !document.getElementById('preloader').classList.contains('hidden');
  });
  assert(refreshPreloaderVisible, 'Expected Refresh button to reveal preloader immediately');

  const finalPerf = await page.evaluate(() => window.__matchdayApp.getPerf()).catch(() => null);
  console.log('Laptop perf summary:', finalPerf);
  assert(errors.length === 0, `Laptop errors: ${errors.join('; ')}`);

  await context.close();
}

async function runMobileSuite(browser, baseUrl) {
  console.log('\n--- Running Mobile Suite (390x844, DPR=2, touch) ---');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.route('https://www.youtube.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('https://*.googlevideo.com/**', (route) => route.abort());
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

  // Simulate 30fps Low Power Mode cadence in rAF before load to verify adaptive quality does NOT drop below 1.5x
  await page.addInitScript(() => {
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      return origRaf((t) => {
        setTimeout(() => cb(performance.now()), 17);
      });
    };
  });

  await page.goto(`${baseUrl}/?mobile`, { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const info = await page.evaluate(() => ({
    preset: window.__matchdayApp.deviceInfo.preset,
    perf: window.__matchdayApp.getPerf(),
    refreshUnderSound: (() => {
      const s = document.getElementById('btn-sound').getBoundingClientRect();
      const r = document.getElementById('btn-refresh').getBoundingClientRect();
      return r.top > s.bottom - 2 && Math.abs(r.left - s.left) < 12;
    })(),
    noBlur: getComputedStyle(document.querySelector('.brand-card')).backdropFilter === 'none',
  }));

  console.log('Mobile preset:', info.preset.name, 'DPR:', info.perf.pixelRatio, 'Refresh under sound:', info.refreshUnderSound, 'No blur:', info.noBlur);
  assert(info.preset.isPhone === true, 'Expected phone preset');
  assert(info.perf.pixelRatio >= 1.5 && info.perf.pixelRatio <= 2.0, `Expected phone DPR >= 1.5, got ${info.perf.pixelRatio}`);
  assert(info.preset.shadowMapSize === 2048, 'Expected 2048 shadow map on phone');
  assert(info.preset.skyQuality === '2k', 'Expected 2K sky on phone');
  assert(info.refreshUnderSound, 'Expected Refresh button directly under Sound button on phone');
  assert(info.noBlur, 'Expected no backdrop-filter blur on phone panels');

  await checkNonBlackCanvas(page, 'mobile-aerial');
  await takeShot(page, 'mobile-01-aerial.jpg');

  // Flow on mobile
  await page.evaluate(() => window.__matchdayApp.stateMachine.goStand('north'));
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  await page.waitForTimeout(120);
  await takeShot(page, 'mobile-02-stand.jpg');

  await page.evaluate(() => {
    const b107 = window.__matchdayApp.seats.blocksById.get(107);
    window.__matchdayApp.stateMachine.goBlock(b107);
  });
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  await page.waitForTimeout(120);
  await takeShot(page, 'mobile-03-block.jpg');

  const mobileSeatPt = await page.evaluate(() => {
    const b107 = window.__matchdayApp.seats.blocksById.get(107);
    const freeSeat = b107.seats.find((s) => !s.taken && s.row >= 11 && s.row <= 14 && s.seatNumber >= 12 && s.seatNumber <= 18);
    const pt = freeSeat.position.clone();
    pt.y += 0.35;
    pt.project(window.__matchdayApp.engine.camera);
    return { x: (pt.x * 0.5 + 0.5) * window.innerWidth, y: (-pt.y * 0.5 + 0.5) * window.innerHeight };
  });
  await page.touchscreen.tap(mobileSeatPt.x, mobileSeatPt.y);
  await page.waitForSelector('#seat-tooltip:not(.hidden)');
  await page.touchscreen.tap(mobileSeatPt.x, mobileSeatPt.y);
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying() && window.__matchdayApp.getState().mode === 'SEAT');
  await page.waitForFunction(() => {
    const img = document.getElementById('ticket-thumb');
    return img && img.src && img.src.startsWith('data:image/jpeg');
  });
  await takeShot(page, 'mobile-04-seat-ticket.jpg');

  await page.click('#btn-keep-seat');
  await page.waitForFunction(() => !window.__matchdayApp.cameraRig.isFlying());
  await page.waitForTimeout(120);
  await takeShot(page, 'mobile-05-view-from-seat.jpg');

  // Landscape orientation check
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(120);
  await checkNonBlackCanvas(page, 'mobile-landscape');

  const finalMobilePerf = await page.evaluate(() => window.__matchdayApp.getPerf());
  console.log('Mobile 30fps-cadence perf:', finalMobilePerf);
  assert(finalMobilePerf.pixelRatio >= 1.5, 'Phone DPR must never drop below 1.5x under 30fps Low Power Mode');
  assert(errors.length === 0, `Mobile errors: ${errors.join('; ')}`);

  await context.close();
}

async function runHqCheck(browser, baseUrl) {
  console.log('\n--- Running ?hq Preset Check ---');
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.route('https://www.youtube.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('https://*.googlevideo.com/**', (route) => route.abort());
  await page.goto(`${baseUrl}/?desktop&hq`, { waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  const hqInfo = await page.evaluate(() => window.__matchdayApp.deviceInfo.preset);
  console.log('HQ preset:', hqInfo);
  assert(hqInfo.hq === true && hqInfo.shadowMapSize === 4096 && hqInfo.aoEnabled === true && hqInfo.clearcoatSeats === true && hqInfo.maxLiveScreens === 14, 'HQ preset mismatch');
  await checkNonBlackCanvas(page, 'hq-aerial');
  await context.close();
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const srv = createServer({ port: 0 });
  const { url } = await srv.start();

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  try {
    await runLaptopSuite(browser, url);
    await runMobileSuite(browser, url);
    await runHqCheck(browser, url);
    console.log('\nALL BROWSER CHECKS PASSED!');
  } finally {
    await browser.close();
    await srv.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
