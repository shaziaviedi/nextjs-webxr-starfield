import { DIALOGUE_TIMING } from '../../experience/movementDialogue';
import { useExperience } from './ExperienceProvider';
import styles from './experience.module.css';

export function ContextualMovementHint() {
  const { movementHint, instructionsOpen, error } = useExperience();
  return (
    <div className={styles.movementHint} role="status" aria-live="polite" aria-atomic="true">
      {movementHint && !instructionsOpen && !error && <div key={movementHint.id}
        className={`${styles.hintMessage} ${movementHint.phase === 'leaving' ? styles.dialogueLeaving : styles.dialogueEntering}`}
        style={{ animationDuration: `${movementHint.phase === 'leaving' ? DIALOGUE_TIMING.fadeOut : DIALOGUE_TIMING.fadeIn}ms` }}>
        {movementHint.text}
      </div>}
    </div>
  );
}
