import { clsx } from 'clsx';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon?: ReactNode;
  message: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * Empty result: the message is what the reader always gets, the icon and action
 * are slots the caller fills — this atom composes them and owns no content of
 * its own.
 */
export function EmptyState({ icon, message, action, className }: EmptyStateProps) {
  return (
    <div className={clsx('ds-empty', className)}>
      {icon && <div className="ds-empty__icon">{icon}</div>}
      <p className="ds-empty__message">{message}</p>
      {action && <div className="ds-empty__action">{action}</div>}
    </div>
  );
}
