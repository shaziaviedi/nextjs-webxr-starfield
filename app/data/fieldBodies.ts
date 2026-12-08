// visitor at origin, eyes ~1.6m. -z is in front. metres + radians
// period = secs per loop so bigger is slower

import { createBinaryOrbits } from '../simulation/bodies/kinematicModel';
import type { CelestialBodyConfig, MotionNode } from '../types/field';
import { PALETTE } from './palette';

const QUARTER_TURN = Math.PI / 2;

// invisible centres for the binary pairs, they drift so the pair wanders together
const ANCHORS: MotionNode[] = [
  {
    id: 'lantern-pair-centre',
    mass: 0,
    motion: { type: 'drift', home: [-4.8, 2.0, -3.5], amplitude: [0.15, 0.1, 0.15], period: 50 },
  },
  {
    id: 'cage-pair-centre',
    mass: 0,
    motion: { type: 'drift', home: [-3.5, 3.0, 6.5], amplitude: [0.2, 0.12, 0.2], period: 65 },
  },
  {
    id: 'echo-pair-centre',
    mass: 0,
    motion: { type: 'drift', home: [1, 5, 18.5], amplitude: [0.15, 0.12, 0.15], period: 130 },
  },
];

// masses up here so orbit + body use the same number
const LANTERN_MASS = 3;
const EMBER_MASS = 1.5;
const [LANTERN_ORBIT, EMBER_ORBIT] = createBinaryOrbits({
  anchorId: 'lantern-pair-centre',
  massA: LANTERN_MASS,
  massB: EMBER_MASS,
  separation: 3.4,
  period: 95,
  tilt: [0.35, 0, 0.15],
});

const CAGE_MASS = 2;
const SHARD_MASS = 2;
const [CAGE_ORBIT, SHARD_ORBIT] = createBinaryOrbits({
  anchorId: 'cage-pair-centre',
  massA: CAGE_MASS,
  massB: SHARD_MASS,
  separation: 3.2,
  period: -140, // opposite way to lantern pair
  tilt: [0.2, 0, -0.35],
  phase: 1,
});

const [ECHO_ORBIT, UMBRA_ORBIT] = createBinaryOrbits({
  anchorId: 'echo-pair-centre',
  massA: 3,
  massB: 2,
  separation: 10,
  period: 210,
  tilt: [0.35, 0.2, -0.25],
  phase: 0.6,
});

export const FIELD_BODIES: CelestialBodyConfig[] = [
  // mass + 2 moons, far ahead
  {
    id: 'mass',
    mass: 50,
    motion: { type: 'drift', home: [0, 3, -13], amplitude: [0.1, 0.15, 0.1], period: 80 },
    tilt: [0.25, 0, -0.18],
    rotationSpeed: 0.015, // slow = feels heavy
    shells: [
      {
        geometry: 'icosahedron',
        radius: 2.4,
        detail: 1,
        color: PALETTE.dark,
        flatShading: true,
        roughness: 0.45,
        metalness: 0.6,
        emissiveIntensity: 0.05,
      },
      {
        geometry: 'icosahedron',
        radius: 3.2,
        detail: 1,
        color: PALETTE.coolBlue,
        wireframe: true,
        opacity: 0.1,
      },
    ],
    rings: [
      { innerRadius: 4.3, outerRadius: 4.34, color: PALETTE.white, opacity: 0.25, tilt: [-QUARTER_TURN, 0, 0] },
    ],
  },
  {
    // same plane as the mass ring
    id: 'mass-moon-inner',
    mass: 0.5,
    motion: { type: 'orbit', parentId: 'mass', radius: 5.4, period: 150, tilt: [0.25, 0, -0.18] },
    rotationSpeed: 0.12,
    shells: [
      {
        geometry: 'icosahedron',
        radius: 0.22,
        detail: 0,
        color: PALETTE.white,
        flatShading: true,
        roughness: 0.8,
        emissiveIntensity: 0.1,
      },
    ],
  },
  {
    id: 'mass-moon-outer',
    mass: 0.3,
    motion: {
      type: 'orbit',
      parentId: 'mass',
      radius: 9.2,
      period: 220,
      tilt: [0.6, 0, 0.3],
      phase: 2.5,
      eccentricity: 0.15,
    },
    core: { radius: 0.04, color: PALETTE.coolBlue, haloScale: 4, haloOpacity: 0.15 },
    shells: [
      { geometry: 'sphere', radius: 0.3, color: PALETTE.coolBlue, opacity: 0.12, emissiveIntensity: 0.2 },
    ],
  },

  // lantern binary, front left
  {
    id: 'lantern',
    mass: LANTERN_MASS,
    motion: LANTERN_ORBIT,
    rotationSpeed: 0.08,
    core: { radius: 0.16, color: PALETTE.warm, haloScale: 3, haloOpacity: 0.18, pulseSpeed: 0.5 },
    shells: [
      { geometry: 'sphere', radius: 0.85, color: PALETTE.coolBlue, opacity: 0.1, emissiveIntensity: 0.15, roughness: 0.2 },
      { geometry: 'icosahedron', radius: 0.95, detail: 2, color: PALETTE.white, wireframe: true, opacity: 0.07 },
    ],
    light: { color: PALETTE.warm, intensity: 3, distance: 9 },
  },
  {
    id: 'ember',
    mass: EMBER_MASS,
    motion: EMBER_ORBIT,
    rotationSpeed: 0.15,
    shells: [
      { geometry: 'sphere', radius: 0.22, color: PALETTE.dark, roughness: 0.4, metalness: 0.5 },
      { geometry: 'sphere', radius: 0.26, color: PALETTE.warm, opacity: 0.08, emissiveIntensity: 0.6 },
    ],
    rings: [
      { innerRadius: 0.42, outerRadius: 0.43, color: PALETTE.warm, opacity: 0.3, tilt: [-1.1, 0.2, 0] },
    ],
  },

  // violet cloud + companion, front right
  {
    id: 'violet-cloud',
    mass: 6,
    motion: { type: 'drift', home: [8, 6, -3], amplitude: [0.12, 0.2, 0.12], period: 45 },
    rotationSpeed: 0.04,
    core: { radius: 0.08, color: PALETTE.paleViolet, haloScale: 4, haloOpacity: 0.1 },
    shells: [
      { geometry: 'icosahedron', radius: 0.55, detail: 0, color: PALETTE.paleViolet, wireframe: true, opacity: 0.3 },
    ],
    particles: {
      count: 280,
      radius: 1.7,
      innerRadius: 0.3,
      color: PALETTE.paleViolet,
      size: 0.045,
      spinSpeed: -0.03,
      opacity: 0.7,
      seed: 23,
    },
    light: { color: PALETTE.paleViolet, intensity: 2, distance: 7 },
  },
  {
    id: 'companion',
    mass: 1,
    motion: {
      type: 'orbit',
      parentId: 'violet-cloud',
      radius: 3.5,
      period: 75,
      tilt: [-0.4, 0, 0.5],
      eccentricity: 0.2,
    },
    rotationSpeed: 0.1,
    shells: [
      { geometry: 'sphere', radius: 0.3, color: PALETTE.white, roughness: 0.95, emissiveIntensity: 0.04 },
    ],
    rings: [
      { innerRadius: 0.55, outerRadius: 0.565, color: PALETTE.coolBlue, opacity: 0.35, tilt: [-1.2, 0.3, 0] },
    ],
  },

  // cage binary, behind
  {
    id: 'cage',
    mass: CAGE_MASS,
    motion: CAGE_ORBIT,
    tilt: [0.5, 0.3, 0],
    rotationSpeed: -0.05,
    core: { radius: 0.05, color: PALETTE.warm, haloScale: 4, haloOpacity: 0.2, pulseSpeed: 0.9 },
    shells: [
      { geometry: 'icosahedron', radius: 1.0, detail: 0, color: PALETTE.paleViolet, wireframe: true, opacity: 0.35 },
      { geometry: 'icosahedron', radius: 0.6, detail: 0, color: PALETTE.white, wireframe: true, opacity: 0.15 },
    ],
  },
  {
    id: 'shard',
    mass: SHARD_MASS,
    motion: SHARD_ORBIT,
    tilt: [0.3, 0, 0.6],
    rotationSpeed: 0.07,
    shells: [
      {
        geometry: 'icosahedron',
        radius: 0.4,
        detail: 0,
        color: PALETTE.deepViolet,
        flatShading: true,
        roughness: 0.5,
        metalness: 0.3,
        emissiveIntensity: 0.08,
      },
      { geometry: 'icosahedron', radius: 0.58, detail: 0, color: PALETTE.white, wireframe: true, opacity: 0.12 },
    ],
  },

  // below eye level so theres a reason to look down
  {
    id: 'low-body',
    mass: 8,
    motion: { type: 'drift', home: [6.5, -0.6, 3], amplitude: [0.1, 0.08, 0.1], period: 60 },
    rotationSpeed: 0.03,
    shells: [
      { geometry: 'sphere', radius: 0.9, color: PALETTE.dark, roughness: 0.35, metalness: 0.7, emissiveIntensity: 0.02 },
      { geometry: 'sphere', radius: 1.0, color: PALETTE.warm, opacity: 0.05, emissiveIntensity: 0.4 },
    ],
    rings: [
      { innerRadius: 1.5, outerRadius: 1.52, color: PALETTE.warm, opacity: 0.3, tilt: [-1.3, 0, 0.2] },
      { innerRadius: 1.8, outerRadius: 1.81, color: PALETTE.white, opacity: 0.18, tilt: [-0.4, 0.9, 0] },
    ],
  },
  {
    // fastest orbit, contrast w/ the slow body
    id: 'mote',
    mass: 0.1,
    motion: { type: 'orbit', parentId: 'low-body', radius: 3.6, period: 40, tilt: [0.25, 0, 0.2], phase: 3 },
    core: { radius: 0.03, color: PALETTE.coolBlue, haloScale: 4, haloOpacity: 0.2, pulseSpeed: 1.4 },
  },

  // drifters
  {
    id: 'distant-veil',
    mass: 20,
    motion: { type: 'drift', home: [-11, 8, -18], amplitude: [0.3, 0.4, 0.3], period: 120 },
    rotationSpeed: 0.01,
    core: { radius: 0.25, color: PALETTE.white, haloScale: 5, haloOpacity: 0.08 },
    shells: [
      { geometry: 'sphere', radius: 3.8, color: PALETTE.deepBlue, opacity: 0.06, emissiveIntensity: 0.3, roughness: 0.3 },
    ],
    rings: [
      { innerRadius: 5.2, outerRadius: 5.26, color: PALETTE.coolBlue, opacity: 0.12, tilt: [-1.0, 0.4, 0.2] },
    ],
  },
  {
    // almost within reach
    id: 'seed',
    mass: 0.05,
    motion: { type: 'drift', home: [1.1, 1.9, -1.8], amplitude: [0.05, 0.04, 0.05], period: 30 },
    rotationSpeed: 0.2,
    core: { radius: 0.025, color: PALETTE.coolBlue, haloScale: 5, haloOpacity: 0.15, pulseSpeed: 1.2 },
    particles: {
      count: 50,
      radius: 0.35,
      innerRadius: 0.08,
      color: PALETTE.white,
      size: 0.012,
      spinSpeed: 0.15,
      opacity: 0.8,
      seed: 7,
    },
  },

  {
    id: 'prism-rise',
    mass: 10,
    motion: { type: 'drift', home: [0, 14, -5], amplitude: [0.2, 0.18, 0.15], period: 110 },
    tilt: [0.3, 0, -0.2],
    rotationSpeed: 0.025,
    shells: [
      { geometry: 'icosahedron', radius: 1.8, detail: 1, color: PALETTE.deepViolet, flatShading: true, roughness: 0.6, metalness: 0.25, emissiveIntensity: 0.09 },
      { geometry: 'icosahedron', radius: 2.1, detail: 1, color: PALETTE.paleViolet, wireframe: true, opacity: 0.12 },
    ],
  },
  {
    id: 'blue-lantern',
    mass: 7,
    motion: { type: 'drift', home: [-14, 3, 1], amplitude: [0.18, 0.15, 0.2], period: 140 },
    core: { radius: 1.6, color: PALETTE.dustyLavender, haloScale: 1.35, haloOpacity: 0.035, pulseSpeed: 0.25 },
  },
  {
    id: 'quiet-tide',
    mass: 14,
    motion: { type: 'drift', home: [14, -10, -10], amplitude: [0.2, 0.15, 0.18], period: 150 },
    rotationSpeed: 0.02,
    shells: [
      { geometry: 'sphere', radius: 2.1, color: PALETTE.dark, roughness: 0.4, metalness: 0.55, emissiveIntensity: 0.04 },
    ],
    rings: [
      { innerRadius: 2.65, outerRadius: 2.69, color: PALETTE.warm, opacity: 0.22, tilt: [-1.1, 0.2, 0.4] },
    ],
  },
  {
    id: 'low-prism',
    mass: 9,
    motion: { type: 'drift', home: [-10, -10, -5], amplitude: [0.2, 0.15, 0.18], period: 125 },
    tilt: [0.2, 0.3, -0.4],
    rotationSpeed: -0.03,
    shells: [
      { geometry: 'icosahedron', radius: 1.6, detail: 0, color: PALETTE.mutedViolet, flatShading: true, roughness: 0.7, emissiveIntensity: 0.12 },
      { geometry: 'sphere', radius: 1.85, color: PALETTE.dustyLavender, opacity: 0.04, emissiveIntensity: 0.12 },
    ],
  },
  {
    id: 'echo',
    mass: 3,
    motion: ECHO_ORBIT,
    rotationSpeed: 0.035,
    shells: [
      { geometry: 'icosahedron', radius: 1.5, detail: 1, color: PALETTE.paleViolet, flatShading: true, roughness: 0.85, emissiveIntensity: 0.05 },
      { geometry: 'icosahedron', radius: 1.75, detail: 0, color: PALETTE.white, wireframe: true, opacity: 0.09 },
    ],
  },
  {
    id: 'umbra',
    mass: 2,
    motion: UMBRA_ORBIT,
    rotationSpeed: -0.04,
    shells: [
      { geometry: 'sphere', radius: 1.35, color: PALETTE.deepViolet, roughness: 0.5, metalness: 0.35, emissiveIntensity: 0.08 },
    ],
    particles: { count: 32, radius: 1.7, innerRadius: 1.45, color: PALETTE.warm, size: 0.025, spinSpeed: 0.025, opacity: 0.35, seed: 41 },
  },
];

export const MOTION_NODES: MotionNode[] = [...ANCHORS, ...FIELD_BODIES];
