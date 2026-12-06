export type VRSupport = 'checking' | 'supported' | 'unavailable' | 'insecure' | 'error';

export async function detectVRSupport(xr: Pick<XRSystem, 'isSessionSupported'> | undefined, secure: boolean): Promise<VRSupport> {
  if (!secure) return 'insecure';
  if (!xr) return 'unavailable';
  try { return await xr.isSessionSupported('immersive-vr') ? 'supported' : 'unavailable'; }
  catch { return 'error'; }
}

export const VR_SUPPORT_MESSAGE: Record<VRSupport, string> = {
  checking: 'Checking immersive VR availability…',
  supported: 'VR is available on this device.',
  unavailable: 'Immersive VR isn’t available in this browser. You can explore on desktop.',
  insecure: 'VR requires a secure HTTPS connection. Desktop exploration is available.',
  error: 'VR availability couldn’t be checked. You can still explore on desktop.',
};

export function createVREntry(enter: () => Promise<XRSession | undefined>) {
  let pending: Promise<XRSession | undefined> | undefined;
  return {
    request(supported: boolean, onStart: () => void) {
      if (!supported) return Promise.reject(new Error('Immersive VR is unavailable'));
      if (pending) return pending;
      try {
        onStart();
        // Keep the store call in the button's user-activation stack.
        pending = enter().finally(() => { pending = undefined; });
        return pending;
      } catch (error) { return Promise.reject(error); }
    },
  };
}
