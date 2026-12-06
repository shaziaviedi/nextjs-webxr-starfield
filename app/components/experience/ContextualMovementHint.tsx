import { MOVEMENT_HINT_DURATION } from '../../experience/instructions';
import { useExperience } from './ExperienceProvider';
import styles from './experience.module.css';

export function ContextualMovementHint() {
  const { movementHint, instructionsOpen, error } = useExperience();
  return (
    <div className={styles.movementHint} role="status" aria-live="polite" aria-atomic="true">
      {movementHint && !instructionsOpen && !error && <div key={movementHint.id} className={styles.hintMessage} style={{ animationDuration: `${MOVEMENT_HINT_DURATION}ms` }}>
        <span>{movementHint.label}</span>
        {movementHint.detail && <small>{movementHint.detail}</small>}
      </div>}
    </div>
  );
}
