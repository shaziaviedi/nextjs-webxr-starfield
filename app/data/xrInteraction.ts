export const XR_INTERACTION = {
  torsoDrop: 0.55,
  minimumTorsoHeight: 0.25,
  maximumFrameGap: 0.2,
  trackingJumpDistance: 0.65,
  body: { radius: 2.2, strength: 0.65, smoothing: 12, responseSpeed: 12, velocityInfluence: 0.06, maximumSpeed: 2, maximumStrength: 0.85 },
  controller: { radius: 0.85, strength: 0.9, smoothing: 30, responseSpeed: 30, velocityInfluence: 0.3, maximumSpeed: 3, maximumStrength: 1.8 },
  hand: { radius: 0.65, strength: 0.75, smoothing: 32, responseSpeed: 32, velocityInfluence: 0.35, maximumSpeed: 3, maximumStrength: 1.65 },
} as const;

export type XRInteractionSettings = {
  torsoDrop: number;
  minimumTorsoHeight: number;
  maximumFrameGap: number;
  trackingJumpDistance: number;
  body: XRSourceSettings;
  controller: XRSourceSettings;
  hand: XRSourceSettings;
};
type XRSourceSettings = {
  radius: number;
  strength: number;
  smoothing: number;
  responseSpeed: number;
  velocityInfluence: number;
  maximumSpeed: number;
  maximumStrength: number;
};
