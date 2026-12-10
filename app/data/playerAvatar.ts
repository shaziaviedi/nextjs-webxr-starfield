import { PALETTE } from './palette';

export const PLAYER_AVATAR = {
  bodyColor: PALETTE.paleViolet,
  handColor: PALETTE.white,
  glowColor: PALETTE.dustyLavender,
  glowScale: 1.14,
  glowOpacity: 0.09,
  palmSize: [0.033, 0.018, 0.046] as const,
  fingertipRadius: 0.012,
  maximumFingerReach: 0.3,
  nearEyeDistance: 0.14,
  remoteSmoothing: 14,
  teleportDistance: 3,
  poseTimeout: 1.5,
};

export const AVATAR_FINGERTIPS: readonly XRHandJoint[] = [
  'thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip',
];
