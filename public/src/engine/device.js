export function detectDeviceAndPreset(search = window.location.search) {
  const params = new URLSearchParams(search);
  const forceMobile = params.has('mobile');
  const forceDesktop = params.has('desktop');
  const forceHq = params.has('hq');
  const forceLow = params.has('low');

  const ua = navigator.userAgent || '';
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const coarsePointer = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
  const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 768;

  let isPhone = false;
  if (forceMobile) {
    isPhone = true;
  } else if (forceDesktop) {
    isPhone = false;
  } else {
    isPhone = isIPhone || (isAndroid && !/Tablet/i.test(ua)) || (coarsePointer && smallViewport && !isIPad);
  }

  const deviceMemory = navigator.deviceMemory; // undefined on iOS Safari
  const hardwareConcurrency = navigator.hardwareConcurrency;

  // iPhones hide their RAM, so NEVER mark them low-end.
  const isWeakAndroid =
    !isIPhone &&
    !isIPad &&
    isAndroid &&
    ((typeof deviceMemory === 'number' && deviceMemory <= 3) ||
      (typeof hardwareConcurrency === 'number' && hardwareConcurrency <= 4));

  const isLowEndPhone = isPhone && (forceLow || isWeakAndroid);
  const dpr = window.devicePixelRatio || 1;

  let presetName = 'laptop';
  let preset;

  if (isPhone) {
    if (isLowEndPhone) {
      presetName = 'phone-low';
      preset = {
        name: presetName,
        isPhone: true,
        isLowEnd: true,
        hq: false,
        pixelRatio: 1.5,
        minPixelRatio: 1.5,
        maxPixelRatio: 1.5,
        antialias: true,
        shadowMapSize: 1024,
        shadowSoft: false,
        aoEnabled: false,
        clearcoatSeats: false,
        skyQuality: '1k',
        textureQuality: 'low',
        maxLiveScreens: 3,
        screenSwapDelayMs: 2000,
        glassBlur: false,
        treeCount: 1600,
      };
    } else {
      presetName = 'phone';
      preset = {
        name: presetName,
        isPhone: true,
        isLowEnd: false,
        hq: false,
        pixelRatio: 2.0,
        minPixelRatio: 1.5,
        maxPixelRatio: 2.0,
        antialias: true,
        shadowMapSize: 2048,
        shadowSoft: false,
        aoEnabled: false,
        clearcoatSeats: false,
        skyQuality: '2k',
        textureQuality: 'std',
        maxLiveScreens: 3,
        screenSwapDelayMs: 2000,
        glassBlur: false,
        treeCount: 2400,
      };
    }
  } else if (forceHq) {
    presetName = 'laptop-hq';
    preset = {
      name: presetName,
      isPhone: false,
      isLowEnd: false,
      hq: true,
      pixelRatio: Math.min(Math.max(dpr, 1.5), 2.0),
      minPixelRatio: 1.25,
      maxPixelRatio: 2.0,
      antialias: true,
      shadowMapSize: 4096,
      shadowSoft: true,
      aoEnabled: true,
      clearcoatSeats: true,
      skyQuality: '2k',
      textureQuality: 'std',
      maxLiveScreens: 14,
      screenSwapDelayMs: 1000,
      glassBlur: true,
      treeCount: 3600,
    };
  } else {
    presetName = 'laptop';
    preset = {
      name: presetName,
      isPhone: false,
      isLowEnd: false,
      hq: false,
      pixelRatio: Math.min(Math.max(dpr, 1.0), 1.5),
      minPixelRatio: 1.0,
      maxPixelRatio: 1.5,
      antialias: true,
      shadowMapSize: 2048,
      shadowSoft: false,
      aoEnabled: false,
      clearcoatSeats: false,
      skyQuality: '2k',
      textureQuality: 'std',
      maxLiveScreens: 6,
      screenSwapDelayMs: 1000,
      glassBlur: true,
      treeCount: 2800,
    };
  }

  return {
    isPhone,
    isIPhone,
    isAndroid,
    isWeakAndroid,
    deviceMemory: deviceMemory ?? null,
    hardwareConcurrency: hardwareConcurrency ?? null,
    dpr,
    preset,
  };
}
