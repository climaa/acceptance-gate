import { clsx } from 'clsx';
import type { ButtonHTMLAttributes } from 'react';

import { Spinner } from '../Spinner/Spinner';
import { GoogleMark } from './GoogleMark';

/** The calls to action Google's branding guidelines recommend, and no others. */
export type GoogleSignInLabel =
  'Continue with Google' | 'Sign in with Google' | 'Sign up with Google';

export interface GoogleSignInButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> {
  /** The call to action. Defaults to «Continue with Google». */
  label?: GoogleSignInLabel;
  /**
   * The sign-in has started: the button says it is busy, takes no second press
   * and turns a ring after its label. It is never dimmed, because dimming would
   * change the colour of the «G».
   */
  loading?: boolean;
}

/**
 * A Sign in with Google button in Google's Neutral theme. Props in, `onClick`
 * out: what a press starts is the caller's.
 */
export function GoogleSignInButton({
  label = 'Continue with Google',
  loading = false,
  disabled,
  type = 'button',
  className,
  ...rest
}: GoogleSignInButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={clsx('ds-google-sign-in', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      <GoogleMark className="ds-google-sign-in__mark" />
      <span>{label}</span>
      {loading && <Spinner className="ds-google-sign-in__spinner" />}
    </button>
  );
}
