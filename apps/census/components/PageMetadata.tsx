import { Badge, Text } from '@gate/ui';
import { Pie, PieSwatch, type PieTone } from '@gate/ui-extend';
import { clsx } from 'clsx';
import { type ReactNode, useId } from 'react';

import type {
  MetadataGroup,
  MetadataSource,
  PageMetadataView,
} from '@/lib/page-metadata-view.ts';
import { WORKSPACE_SECTION } from '@/lib/workspace-sections.ts';
import { Breakable } from './Breakable';
import { CopyPrompt } from './CopyPrompt';
import { Folded } from './Folded';
import { SectionCard } from './SectionCard';

/** Inherited is a warning here, unlike in Screen states: the route is a gap. */
const TONE: Record<MetadataSource, PieTone> = {
  own: 'chart-2',
  inherited: 'warning',
  none: 'danger',
};

function Badges({ data }: { data: PageMetadataView['badges'] }) {
  return (
    <ul role="list" className="census-metadata__badges" aria-label="Metadata">
      {data.map(({ label, tone }) => (
        <li key={label}>
          <Badge {...(tone === undefined ? {} : { tone })}>{label}</Badge>
        </li>
      ))}
    </ul>
  );
}

function Sources({ counts }: { counts: PageMetadataView['counts'] }) {
  const id = useId();
  return (
    <div className="census-metadata__sources">
      <Pie
        size="sm"
        slices={counts.map(({ source, count }) => ({
          key: source,
          value: count,
          tone: TONE[source],
        }))}
      />
      <div className="census-metadata__key">
        <p id={id} className="census-metadata__name">
          metadata
        </p>
        <ul role="list" aria-labelledby={id}>
          {counts.map(({ source, count }) => (
            <li
              key={source}
              className={clsx(
                'census-metadata__count',
                count > 0 && `census-metadata__count--${source}`,
              )}
            >
              <PieSwatch tone={TONE[source]} />
              {count} {source}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Routes({ routes, label }: { routes: readonly string[]; label: string }) {
  return (
    <ul role="list" className="census-metadata__routes" aria-label={label}>
      {routes.map((route) => (
        <Text key={route} as="li" variant="label">
          <Breakable text={route} />
        </Text>
      ))}
    </ul>
  );
}

/** A copy button, and what its prompt fixes beside it. */
function Fix({
  prompt,
  copy,
  children,
}: {
  prompt: string;
  copy: string;
  children: ReactNode;
}) {
  return (
    <div className="census-metadata__fix">
      <CopyPrompt prompt={prompt} label={copy} statusClassName="ds-visually-hidden" />
      <div className="census-metadata__what">{children}</div>
    </div>
  );
}

function Group({ group }: { group: MetadataGroup }) {
  return (
    <Fix prompt={group.prompt} copy={group.copy}>
      <Text as="p" variant="label" className="census-metadata__from">
        <Breakable text={group.label} />
      </Text>
      {group.rows.length > 0 && <Routes routes={group.rows} label={group.label} />}
      <Folded fold={group.folded}>
        {(routes) => <Routes routes={routes} label={`More routes: ${group.label}`} />}
      </Folded>
    </Fix>
  );
}

function Missing({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="census-metadata__missing">
      <h3 className="census-subtitle-caps">{heading}</h3>
      {children}
    </div>
  );
}

/**
 * Where each of an app's routes takes its metadata from, then the routes with none
 * of their own and the setting no layout has. A Server Component: only its copy
 * buttons run in the browser.
 */
export function PageMetadata({ view }: { view: PageMetadataView }) {
  const { missing, base } = view;
  return (
    <SectionCard
      title={view.title}
      titleId={WORKSPACE_SECTION.metadata.id}
      description={view.caption}
      mark="next"
      className="census-metadata"
    >
      <Badges data={view.badges} />
      <Sources counts={view.counts} />
      {missing && (
        <Missing heading={missing.heading}>
          {missing.groups.map((group) => (
            <Group key={group.label} group={group} />
          ))}
        </Missing>
      )}
      {base && (
        <Missing heading={base.heading}>
          <Fix prompt={base.prompt} copy={base.copy}>
            <Text as="p" variant="label">
              <Breakable text={base.text} />
            </Text>
          </Fix>
        </Missing>
      )}
    </SectionCard>
  );
}
