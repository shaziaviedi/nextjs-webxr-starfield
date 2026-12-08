'use client';

import type { XRStore } from '@react-three/xr';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createVREntry, detectVRSupport } from '../../experience/entry';
import type { VRSupport } from '../../experience/entry';
import type { MovementHint } from '../../experience/movementHints';
import { usePlayers } from '../player/PlayerProvider';
import { EmulatorSessionTools } from './EmulatorSessionTools';
import { renderDiagnostics } from '../../simulation/renderDiagnostics';

type ExperienceContextValue = {
  started: boolean;
  movementHint: MovementHint | null;
  publishMovementHint: (hint: MovementHint | null) => void;
  instructionsOpen: boolean;
  setInstructionsOpen: (open: boolean) => void;
  support: VRSupport;
  pending: boolean;
  error: string;
  session: XRSession | undefined;
  start: () => void;
  enterVR: () => void;
  exitVR: () => void;
  registerAudio: (unlock: () => void) => () => void;
};
const Context = createContext<ExperienceContextValue | null>(null);

export function ExperienceProvider({ store, children }: { store: XRStore; children: ReactNode }) {
  const session = useSyncExternalStore(store.subscribe, () => store.getState().session, () => undefined);
  const emulator = useSyncExternalStore(store.subscribe, () => store.getState().emulator, () => undefined);
  const { setMode } = usePlayers();
  const [movementHint, publishMovementHint] = useState<MovementHint | null>(null);
  const [started, setStarted] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [support, setSupport] = useState<VRSupport>('checking');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const audio = useRef<(() => void) | null>(null);
  const previousSession = useRef<XRSession | undefined>(undefined);
  const hasEnteredVR = useRef(false);
  const entry = useMemo(() => createVREntry(() => store.enterVR()), [store]);
  const registerAudio = useCallback((unlock: () => void) => {
    audio.current = unlock;
    return () => { if (audio.current === unlock) audio.current = null; };
  }, []);

  useEffect(() => {
    let disposed = false;
    let revision = 0;
    const check = () => {
      const current = ++revision;
      void detectVRSupport(navigator.xr, window.isSecureContext).then((value) => { if (!disposed && current === revision) setSupport(value); });
    };
    check();
    navigator.xr?.addEventListener('devicechange', check);
    const xr = navigator.xr;
    return () => { disposed = true; xr?.removeEventListener('devicechange', check); };
  }, [emulator]);

  useEffect(() => {
    if (session && session !== previousSession.current) {
      setStarted(true);
      setInstructionsOpen(!hasEnteredVR.current);
      hasEnteredVR.current = true;
      setError('');
    } else if (!session && previousSession.current) {
      setMode('overview');
      setInstructionsOpen(false);
      setPending(false);
    }
    previousSession.current = session;
  }, [session, setMode]);

  const start = useCallback(() => {
    audio.current?.();
    setStarted(true);
    setError('');
  }, []);
  const enterVR = useCallback(() => {
    if (support !== 'supported' || store.getState().session) return;
    setPending(true);
    setError('');
    if (process.env.NODE_ENV === 'development') renderDiagnostics.entryError = '';
    void entry.request(true, start).then((result) => {
      if (!result) setError('VR could not start. Continue on desktop or try again.');
    }).catch((error: unknown) => {
      if (process.env.NODE_ENV === 'development') renderDiagnostics.entryError = error instanceof Error ? error.message : String(error);
      setError('VR could not start. Check headset access, then try again or continue on desktop.');
    }).finally(() => setPending(false));
  }, [support, store, entry, start]);
  const exitVR = useCallback(() => {
    void store.getState().session?.end().catch(() => setError('Use your headset’s system menu to exit VR.'));
  }, [store]);
  const value = useMemo(() => ({ started, movementHint, publishMovementHint, instructionsOpen, setInstructionsOpen, support, pending, error, session, start, enterVR, exitVR, registerAudio }), [started, movementHint, instructionsOpen, support, pending, error, session, start, enterVR, exitVR, registerAudio]);
  return <Context.Provider value={value}>{children}{process.env.NODE_ENV === 'development' && emulator && session && <EmulatorSessionTools />}</Context.Provider>;
}

export function useExperience() {
  const value = useContext(Context);
  if (!value) throw new Error('useExperience requires ExperienceProvider');
  return value;
}
