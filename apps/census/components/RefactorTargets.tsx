import { Badge } from '@gate/ui';
import type { TargetView } from '@/lib/targets.ts';

import { CopyPrompt } from './CopyPrompt';

/**
 * The list both pages draw: path, what fallow recommends, effort, priority, and
 * a button that copies the SuperClaude command for the target.
 */
export function RefactorTargets({
  targets,
  count,
}: {
  targets: readonly TargetView[];
  count: number;
}) {
  return (
    <>
      <div className="census-targets__head">
        <h3 className="census-subtitle-caps">Refactor targets · {count}</h3>
        <span className="census-caption">priority</span>
      </div>
      <ul className="census-targets">
        {targets.map((t) => (
          <li key={t.path} className="census-target">
            <a href={t.href}>{t.path}</a>
            <span className="census-target__action">{t.action}</span>
            <Badge tone="dashed">{t.effort}</Badge>
            <span className="census-target__priority">{t.priority}</span>
            <CopyPrompt
              app={t.path}
              prompt={t.prompt}
              label={`Copy SuperClaude prompt for ${t.path}`}
              statusClassName="ds-visually-hidden"
            />
          </li>
        ))}
      </ul>
    </>
  );
}
