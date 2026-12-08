import { PALETTE } from './palette';
import type { FieldQuality } from './fieldQuality';
import type { Vec3 } from '../types/field';

export const DISTANT_STARS = {
  seed: 9061,
  capacity: 4800,
  counts: { low: 1600, quest: 3200, balanced: 4000, high: 4800 } satisfies Record<FieldQuality, number>,
  layers: [[150, 240], [340, 490], [650, 850]] as const,
  colors: [PALETTE.white, PALETTE.dustyLavender, PALETTE.coolBlue, PALETTE.warm],
  clusterFraction: 0.38,
  angularSize: [0.0011, 0.0032] as const,
  brightness: [0.1, 0.32] as const,
  maximumPointSize: 3,
  nearFade: [60, 120] as const,
  farFade: [900, 980] as const,
};

export type DistantBody = {
  id: string;
  kind: 'solid' | 'wire' | 'glow';
  position: Vec3;
  radius: number;
  color: string;
  rotation: Vec3;
};

export const DISTANT_BODIES: readonly DistantBody[] = [
  { id: 'remote-violet', kind: 'solid', position: [-105, 52, -220], radius: 8, color: PALETTE.mutedViolet, rotation: [0.3, 0.2, 0.4] },
  { id: 'remote-plum', kind: 'solid', position: [210, -95, -370], radius: 11, color: PALETTE.dustyLavender, rotation: [0.6, -0.2, 0.3] },
  { id: 'remote-cage', kind: 'wire', position: [160, 110, -270], radius: 9, color: PALETTE.dustyLavender, rotation: [0.2, 0.5, 0.1] },
  { id: 'remote-lattice', kind: 'wire', position: [-290, -130, 360], radius: 12, color: PALETTE.mutedViolet, rotation: [-0.4, 0.3, 0.5] },
  { id: 'remote-ember', kind: 'glow', position: [-95, -70, -145], radius: 2.3, color: PALETTE.warm, rotation: [0, 0, 0] },
  { id: 'remote-pearl', kind: 'glow', position: [115, 85, 240], radius: 3, color: PALETTE.dustyLavender, rotation: [0, 0, 0] },
];

export const DISTANT_BODY_LOOK = {
  solid: { opacity: 0.2, brightness: 0.22 },
  wire: { opacity: 0.12, brightness: 0.65 },
  glow: { opacity: 0.25, brightness: 0.65 },
  nearFade: [70, 140] as const,
};
