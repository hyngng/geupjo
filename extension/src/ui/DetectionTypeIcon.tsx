import type { StatType } from '../shared/stats';
import { APP_ICON, FontAwesomeIcon, PII_ICON } from './icons';

export function DetectionTypeIcon({ type, className = '' }: { type: StatType; className?: string }) {
  const icon = type === 'custom' ? APP_ICON.list : PII_ICON[type];
  return <FontAwesomeIcon icon={icon} className={`detection-type-icon ${className}`} aria-hidden="true" />;
}
