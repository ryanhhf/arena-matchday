/**
 * Central YouTube Shorts / video playlist configuration for the 14 live stadium screens:
 * - 2 giant hanging screens above the pitch (each displays 3 portrait videos side by side = 6 slots)
 * - 8 portrait screens mounted along the hospitality ring (2 per stand)
 *
 * Replace or reorder any YouTube video IDs here. Broken or unembeddable IDs are
 * automatically skipped by the screen controller.
 */
export const VIDEO_PLAYLISTS = {
  shorts: [
    'M7lc1UVf-VE',
    'aqz-KE-bpKQ',
    'LXb3EKWsInQ',
    'YE7VzlLtp-4',
    'ScMzIvxBSi4',
    'jNQXAC9IVRw',
    'kJQP7kiw5Fk',
    'CevxZvSJLk8',
    'JGwWNGJdvx8',
    'RgKAFK5djSk',
    'OPf0YbXqDm0',
    '09R8_2nJtjg',
    'fRh_vgS2dFE',
    'tgbNymZ7vqY',
  ],
};

export const SCREEN_CONFIG = {
  totalScreens: 14,
  giantHangingCount: 2,
  panelsPerGiant: 3,
  ringScreensPerStand: 2,
};
