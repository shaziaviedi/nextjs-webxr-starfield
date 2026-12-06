'use client';

import { INSTRUCTIONS } from '../../experience/instructions';
import { ContextualMovementHint } from './ContextualMovementHint';

import { useEffect, useRef } from 'react';
import { VR_SUPPORT_MESSAGE } from '../../experience/entry';
import { ModeSwitcher } from '../player/ModeSwitcher';
import { useExperience } from './ExperienceProvider';
import styles from './experience.module.css';

export function ExperienceEntry() {
  const { started, session, support, pending, error, start, enterVR, instructionsOpen, setInstructionsOpen } = useExperience();
  const dialog = useRef<HTMLDialogElement>(null);
  const instructionsButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (instructionsOpen && !session) dialog.current?.showModal();
    else dialog.current?.close();
  }, [instructionsOpen, session]);
  useEffect(() => {
    if (started && !session) instructionsButton.current?.focus();
  }, [started, session]);
  if (session) return null;

  return (
    <>
      {!started ? (
        <main className={styles.landing} aria-labelledby="starfield-title">
          <div className={styles.introduction}>
            <h1 id="starfield-title">StarField</h1>
            <p className={styles.subtitle}>An Embodied Gravitational World</p>
            <p className={styles.description}>Enter a world where your movement influences the gravitational field around you.</p>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} onClick={start}>Start Experience</button>
              {support === 'supported' && <button type="button" className={styles.secondary} disabled={pending} onClick={enterVR}>{pending ? 'Entering VR…' : 'Enter VR'}</button>}
            </div>
            {support !== 'supported' && <p className={styles.availability} role="status">{VR_SUPPORT_MESSAGE[support]}</p>}
            {error && <p role="alert" className={styles.error}>{error}</p>}
          </div>
        </main>
      ) : (
        <>
          <nav className={styles.tools} aria-label="Experience help">
            <button type="button" ref={instructionsButton} onClick={() => setInstructionsOpen(true)}>Instructions</button>
            {support === 'supported' && <button type="button" disabled={pending} onClick={enterVR}>{pending ? 'Entering VR…' : 'Enter VR'}</button>}
          </nav>
          <ModeSwitcher />
          <ContextualMovementHint />
          {error && <p role="alert" className={styles.notice}>{error}</p>}
        </>
      )}
      <dialog ref={dialog} className={styles.instructions} onCancel={() => setInstructionsOpen(false)} onClose={() => { setInstructionsOpen(false); instructionsButton.current?.focus(); }} aria-labelledby="instructions-title">
        <header className={styles.instructionsHeader}>
          <h2 id="instructions-title">Explore StarField</h2>
          <button type="button" autoFocus aria-label="Close instructions" onClick={() => setInstructionsOpen(false)}>Close</button>
        </header>
        {Object.entries(INSTRUCTIONS).map(([key, section]) => <section key={key} aria-label={section.title}>
          <h3>{section.title}</h3>
          <dl className={styles.controlList}>{section.controls.map(([control, action]) => <div key={control}><dt>{control}</dt><dd>{action}</dd></div>)}</dl>
          {'availability' in section && <p>{section.availability}</p>}
        </section>)}
        <p>Sound begins only after entry. You can mute it in the experience controls.</p>
        <button type="button" className={styles.primary} onClick={() => setInstructionsOpen(false)}>Continue exploring</button>
      </dialog>
    </>
  );
}
