import { clsx } from 'clsx';
import type { ElementType, ReactNode } from 'react';

import { Stack } from '../../atoms/Stack/Stack';
import { Text } from '../../atoms/Text/Text';

export type AuthFrameNoticeTone = 'danger' | 'info';

export interface AuthFrameNotice {
  /** `danger` is announced at once (`role="alert"`); `info` politely (`role="status"`). */
  tone: AuthFrameNoticeTone;
  title: ReactNode;
  body: ReactNode;
}

export interface AuthFrameProps {
  /** The product's name, said small above the title. */
  kicker?: string;
  title: ReactNode;
  lede: ReactNode;
  /** What happened last, between the lede and the actions. */
  notice?: AuthFrameNotice;
  /** The buttons. `null` when there is nothing left to press. */
  actions: ReactNode;
  /** Small print under the actions. The caller decides when the notice already says it. */
  note?: ReactNode;
  /** The landmark the frame is. A screen is its page's `main`; a story may want a `section`. */
  as?: ElementType;
  className?: string;
}

const NOTICE_ROLE: Record<AuthFrameNoticeTone, 'alert' | 'status'> = {
  danger: 'alert',
  info: 'status',
};

/** A sign-in or consent screen's one column: who is asking, what happened, what to press. */
export function AuthFrame({
  kicker,
  title,
  lede,
  notice,
  actions,
  note,
  as: Tag = 'main',
  className,
}: AuthFrameProps) {
  return (
    <Tag className={clsx('ds-auth-frame', className)}>
      <Stack gap={6}>
        <Stack gap={3}>
          {kicker && (
            <Text variant="label" as="p" className="ds-auth-frame__muted">
              {kicker}
            </Text>
          )}
          <Text variant="heading-1">{title}</Text>
          <Text variant="body">{lede}</Text>
        </Stack>
        {notice && (
          <div
            role={NOTICE_ROLE[notice.tone]}
            className={clsx(
              'ds-auth-frame__notice',
              `ds-auth-frame__notice--${notice.tone}`,
            )}
          >
            <Text variant="title" as="p">
              {notice.title}
            </Text>
            <Text variant="body">{notice.body}</Text>
          </div>
        )}
        {actions && (
          <Stack gap={3} align="flex-start">
            {actions}
          </Stack>
        )}
        {note && (
          <Text variant="caption" as="p" className="ds-auth-frame__muted">
            {note}
          </Text>
        )}
      </Stack>
    </Tag>
  );
}
