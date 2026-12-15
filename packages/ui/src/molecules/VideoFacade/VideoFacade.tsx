'use client';

import { clsx } from 'clsx';
import { type MouseEvent, useEffect, useRef, useState } from 'react';

import { Text } from '../../atoms/Text/Text';

export interface VideoFacadePoster {
  src: string;
  /** The image's own pixel size, so the frame holds its place before it loads. */
  width: number;
  height: number;
}

export interface VideoFacadeProps {
  /** Where the video lives: the link a reader without JavaScript follows. */
  href: string;
  /** The player swapped in on a press, an embed URL that starts playing. */
  embedSrc: string;
  /** The player's title, for the iframe a screen reader lands in. */
  title: string;
  /** The link's accessible name: what the video is and how long it runs. */
  label: string;
  /** A line under the frame, in the muted small type. */
  caption?: string;
  /** A frame of the video. Decorative: `label` names the link. */
  poster: VideoFacadePoster;
  className?: string;
}

/** lucide `play`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function PlayGlyph() {
  return (
    <svg
      aria-hidden="true"
      className="ds-video-facade__glyph"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
    </svg>
  );
}

/** A click the browser should keep: a new tab, a new window, a download. */
const keepsDefault = (event: MouseEvent) =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/**
 * A video offered by its poster, played where it sits only when asked.
 *
 * Until a press it is a link to the video, holding a frame of it and a play
 * button: nothing is fetched from the video's host, no cookie is set, and a
 * capture photographs the same committed image every time. A plain press swaps
 * the player in and moves focus into it; a press meant for a new tab, and a
 * reader without JavaScript, follow the link. Nothing changes on mount.
 */
export function VideoFacade({
  href,
  embedSrc,
  title,
  label,
  caption,
  poster,
  className,
}: VideoFacadeProps) {
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);

  const play = (event: MouseEvent<HTMLAnchorElement>) => {
    if (keepsDefault(event)) return;

    event.preventDefault();
    setPlaying(true);
  };

  return (
    <figure className={clsx('ds-video-facade', className)}>
      <div className="ds-video-facade__frame">
        {playing ? (
          <iframe
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="ds-video-facade__player"
            ref={player}
            src={embedSrc}
            title={title}
          />
        ) : (
          <a
            aria-label={label}
            className="ds-video-facade__link"
            href={href}
            onClick={play}
          >
            <img
              alt=""
              className="ds-video-facade__poster"
              height={poster.height}
              src={poster.src}
              width={poster.width}
            />
            <span className="ds-video-facade__button">
              <PlayGlyph />
            </span>
          </a>
        )}
      </div>
      {caption && (
        <Text as="figcaption" className="ds-video-facade__caption" variant="body-sm">
          {caption}
        </Text>
      )}
    </figure>
  );
}
