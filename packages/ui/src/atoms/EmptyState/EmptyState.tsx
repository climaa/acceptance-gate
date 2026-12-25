import { clsx } from 'clsx';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon?: ReactNode;
  /** A line above the message, in the text colour and bold: what the reader
   *  meets, the message under it saying what to do. */
  title?: ReactNode;
  message: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * Empty result: the message is what the reader always gets, the icon and action
 * are slots the caller fills — this atom composes them and owns no content of
 * its own.
 */
export function EmptyState({ icon, title, message, action, className }: EmptyStateProps) {
  return (
    <div className={clsx('ds-empty', className)}>
      {icon && <div className="ds-empty__icon">{icon}</div>}
      {title && <p className="ds-empty__title">{title}</p>}
      <p className="ds-empty__message">{message}</p>
      {action && <div className="ds-empty__action">{action}</div>}
    </div>
  );
}
