import { APP_ICON, FontAwesomeIcon } from './icons';

/** Standalone switch control shared by compact settings rows and the popup. */
export function SwitchControl({
  label, checked, onChange, disabled = false, className = '',
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button type="button" className={`switch${checked ? ' is-on' : ''}${className ? ` ${className}` : ''}`}
      role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  );
}

export function AddButton({ label, disabled = false, onClick }: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="rule-add" aria-label={label} disabled={disabled} onClick={onClick}>
      <FontAwesomeIcon icon={APP_ICON.plus} aria-hidden="true" />
    </button>
  );
}
