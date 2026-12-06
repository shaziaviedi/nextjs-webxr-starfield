import { PLAYER_SETTINGS } from './player';

export const XR_LOCOMOTION = {
  deadZone: 0.18,
  walkingSpeed: PLAYER_SETTINGS.speed,
  floatingSpeed: PLAYER_SETTINGS.floatSpeed,
  surfaceSpeed: PLAYER_SETTINGS.planetSpeed,
  verticalSpeed: PLAYER_SETTINGS.floatSpeed,
  movementSmoothing: 12,
  snapAngle: Math.PI / 6,
  snapCooldown: 0.35,
  snapThreshold: 0.7,
  snapRelease: 0.3,
  maximumPhysicalStep: 0.35,
  maximumFrameGap: 0.2,
  // Upright keeps the visual horizon level; surface mode opts into gravity-aligned roll.
  comfortMode: 'upright' as 'upright' | 'surface',
};
