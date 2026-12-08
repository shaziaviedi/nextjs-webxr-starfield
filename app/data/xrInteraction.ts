export const XR_INTERACTION = {
  torsoDrop: 0.55,
  minimumTorsoHeight: 0.25,
  maximumFrameGap: 0.2,
  trackingJumpDistance: 0.65,
  body: { radius: 0.85, strength: 0.12, smoothing: 16, responseSpeed: 16, velocityInfluence: 0.02, maximumSpeed: 2, maximumStrength: 0.2, falloff: 2, maximumPositionLag: 0.08 },
  controller: { radius: 0.3, strength: 0.14, smoothing: 60, responseSpeed: 60, velocityInfluence: 0.12, maximumSpeed: 3, maximumStrength: 0.38, falloff: 2, maximumPositionLag: 0.025 },
  hand: { radius: 0.25, strength: 0.12, smoothing: 64, responseSpeed: 64, velocityInfluence: 0.13, maximumSpeed: 3, maximumStrength: 0.34, falloff: 2, maximumPositionLag: 0.025 },
  sides: { left: { radiusMultiplier: 1, strengthMultiplier: 1 }, right: { radiusMultiplier: 1, strengthMultiplier: 1 } },
} as const;

export type XRInteractionSettings = {
  torsoDrop: number;
  minimumTorsoHeight: number;
  maximumFrameGap: number;
  trackingJumpDistance: number;
  body: XRSourceSettings;
  controller: XRSourceSettings;
  hand: XRSourceSettings;
  sides: Record<'left' | 'right', { radiusMultiplier: number; strengthMultiplier: number }>;
};
type XRSourceSettings = {
  radius: number;
  strength: number;
  smoothing: number;
  responseSpeed: number;
  velocityInfluence: number;
  maximumSpeed: number;
  maximumStrength: number;
  falloff: number;
  maximumPositionLag: number;
};
