import { useExperience } from './ExperienceProvider';

export function EmulatorSessionTools() {
  const { instructionsOpen, setInstructionsOpen, exitVR } = useExperience();
  return <nav aria-label="Emulation tools" style={{ position: 'fixed', right: 16, top: 96, zIndex: 10000, display: 'flex', gap: 12 }}>
    <button type="button" onClick={() => setInstructionsOpen(!instructionsOpen)}>{instructionsOpen ? 'Hide emulated instructions' : 'Show emulated instructions'}</button>
    <button type="button" onClick={exitVR}>End emulated session</button>
  </nav>;
}
