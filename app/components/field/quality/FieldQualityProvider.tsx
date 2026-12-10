'use client';

import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { createContext, useContext, useMemo, useState } from 'react';
import type { StreamMotionPreset } from '../../../data/streamMotion';
import type { GlowSelection } from '../../../data/bioluminescence';
import type { FieldQuality, QualitySelection } from '../../../data/fieldQuality';

export type FieldPerformance = {
  fps: number;
  meanMs: number;
  p95Ms: number;
  samples: number;
  quality: FieldQuality;
  particles: number;
  targetHz: number | null;
  calls: number;
  geometries: number;
  textures: number;
};
type QualityContext = {
  motion: StreamMotionPreset;
  setMotion: Dispatch<SetStateAction<StreamMotionPreset>>;
  selection: QualitySelection;
  glow: GlowSelection;
  setGlow: Dispatch<SetStateAction<GlowSelection>>;
  setSelection: Dispatch<SetStateAction<QualitySelection>>;
  quality: FieldQuality;
  autoQuality: FieldQuality;
  setAutoQuality: Dispatch<SetStateAction<FieldQuality>>;
  xrActive: boolean;
  setXRActive: Dispatch<SetStateAction<boolean>>;
  xrQuality: 'quest' | 'low';
  setXRQuality: Dispatch<SetStateAction<'quest' | 'low'>>;
  performance: FieldPerformance | null;
  setPerformance: Dispatch<SetStateAction<FieldPerformance | null>>;
};
const Context = createContext<QualityContext | null>(null);

export function FieldQualityProvider({ children }: { children: ReactNode }) {
  const [motion, setMotion] = useState<StreamMotionPreset>('dynamic');
  const [glow, setGlow] = useState<GlowSelection>('rich');
  const [selection, setSelection] = useState<QualitySelection>('auto');
  const [autoQuality, setAutoQuality] = useState<FieldQuality>('balanced');
  const [xrActive, setXRActive] = useState(false);
  const [xrQuality, setXRQuality] = useState<'quest' | 'low'>('quest');
  const [performance, setPerformance] = useState<FieldPerformance | null>(null);
  const quality = xrActive ? selection === 'low' ? 'low' : xrQuality : selection === 'auto' ? autoQuality : selection;
  const value = useMemo(() => ({ motion, setMotion, selection, setSelection, glow, setGlow, quality, autoQuality, setAutoQuality, xrActive, setXRActive, xrQuality, setXRQuality, performance, setPerformance }), [motion, selection, glow, quality, autoQuality, xrActive, xrQuality, performance]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useFieldQuality() {
  const context = useContext(Context);
  if (!context) throw new Error('useFieldQuality requires FieldQualityProvider');
  return context;
}
