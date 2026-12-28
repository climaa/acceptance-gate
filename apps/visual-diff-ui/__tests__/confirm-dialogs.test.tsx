// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DELETE_REPORT_LABEL,
  DeleteReportButton,
  DeleteReportFromPage,
  DeleteSetButton,
  PruneButton,
} from '../components/ConfirmDialogs';
import { refreshCalls, replaceCalls } from './stubs/next-navigation';

/**
 * D2 as a screen: nothing is deleted implicitly, and every refusal comes back in
 * the words the server refused with.
 *
 * The two dialogs carry the whole of that decision. A delete names the one set it
 * is about to remove; a prune names both halves — what goes and what stays —
 * because "prune the rest" is the only bulk path in this console and the rest is
 * exactly what a reviewer cannot see from the button. What comes back from a
 * refused mutation is prose: `a job is already running`, or the path of the
 * worktree still holding the set. A screen showing `409` instead is a review
 * failure, so these cases assert the sentence.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refreshCalls.length = 0;
  replaceCalls.length = 0;
});

const SET = 'main-2026-08-17';

const REPORT = 'main-2026-08-17__main-2026-08-13';

const HELD =
  'main-2026-08-17 is checked out in the worktree at /repo/../wt-a — retire that worktree before deleting the set';

const JOB_RUNNING = 'a job is already running';

const SETS = ['main-2026-08-17', 'main-2026-08-16', 'main-2026-08-15', 'wip-2026-08-14'];

/** The mutating endpoints, answered with whatever the case is about. */
function stubFetch(response: { ok?: boolean; status?: number; body?: unknown }) {
  const fetchMock = vi.fn(
    () =>
      Promise.resolve({
        ok: response.ok ?? true,
        status: response.status ?? 200,
        json: () => Promise.resolve(response.body ?? {}),
      }) as never,
  );
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

const openDelete = () => fireEvent.click(screen.getByRole('button', { name: 'delete' }));

const openPrune = () =>
  fireEvent.click(screen.getByRole('button', { name: 'prune the rest' }));

const dialog = (name: string) => screen.getByRole('dialog', { name });

describe('the delete confirmation', () => {
  it('does not delete on the button alone', () => {
    // Arrange
    const fetchMock = stubFetch({});
    render(<DeleteSetButton label={SET} />);

    // Act
    openDelete();

    // Assert
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('names the set it is about to remove', () => {
    // Arrange
    stubFetch({});
    render(<DeleteSetButton label={SET} />);

    // Act
    openDelete();

    // Assert
    expect(within(dialog('Confirm deletion')).getAllByText(SET).length).toBeGreaterThan(
      0,
    );
  });

  it('deletes the one set the dialog named', async () => {
    // Arrange
    const fetchMock = stubFetch({ body: { removed: SET } });
    render(<DeleteSetButton label={SET} />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${SET}` }));

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/sets/${SET}`,
      expect.objectContaining({
        method: 'DELETE',
        cache: 'no-store',
      }),
    );
    // The sets table beside this is server-rendered, so the row only goes once
    // the page is re-read.
    await vi.waitFor(() => expect(refreshCalls).toEqual(['refresh']));
  });

  it('closes without a request when the reviewer backs out', () => {
    // Arrange
    const fetchMock = stubFetch({});
    render(<DeleteSetButton label={SET} />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));

    // Assert
    expect(screen.queryByRole('dialog', { name: 'Confirm deletion' })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // The acceptance scenario: "the deletion is refused naming what holds it".
  it('surfaces a held set as the sentence the server refused with', async () => {
    // Arrange
    stubFetch({ ok: false, status: 409, body: { error: HELD } });
    render(<DeleteSetButton label={SET} />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${SET}` }));

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(HELD);
  });

  it('keeps the dialog open on a refusal, so the reason sits beside the action', async () => {
    // Arrange
    stubFetch({ ok: false, status: 409, body: { error: JOB_RUNNING } });
    render(<DeleteSetButton label={SET} />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${SET}` }));

    // Assert
    expect(await screen.findByText(JOB_RUNNING)).toBeDefined();
    expect(dialog('Confirm deletion')).toBeDefined();
  });

  /**
   * The cross-component half of a rule `RunPanel` already keeps inside itself.
   *
   * Both alerts are drawn by ONE condition — a job is running — so a refused
   * delete and the run panel's own announcement are on screen together by the
   * ordinary path rather than a contrived one. `apps/e2e/pages/console.ts` reads
   * every console refusal with `getByRole('main').getByRole('alert')`, which is
   * strict, so a dialog announcing from inside `main` failed each of those
   * scenarios on ambiguity. `Dialog` portals to `document.body` (#319); this is
   * that portal asserted where the pair actually meets.
   */
  it('announces its refusal from outside the landmark it was opened inside', async () => {
    // Arrange
    stubFetch({ ok: false, status: 409, body: { error: JOB_RUNNING } });
    render(
      <main>
        <DeleteSetButton label={SET} />
      </main>,
    );
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${SET}` }));

    // Assert
    // Found first, so the empty list below cannot pass by the refusal simply
    // not having arrived yet.
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(within(screen.getByRole('main')).queryAllByRole('alert')).toHaveLength(0);
  });

  // A refusal a JSON body never explained is still a refusal, and the screen has
  // to say something a reviewer can act on rather than nothing at all.
  it('says something a reviewer can read when the API answers no prose', async () => {
    // Arrange
    stubFetch({ ok: false, status: 500, body: {} });
    render(<DeleteSetButton label={SET} />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${SET}` }));

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/could not delete/i);
  });

  /**
   * The encode, pinned by the only input that can show it.
   *
   * `SetLabelSchema` allows `[A-Za-z0-9][A-Za-z0-9.-]*`, and every character in
   * that class is unreserved — so `encodeURIComponent` is a no-op for every
   * legal label, and the assertion above (`/api/sets/main-2026-08-17`) passes
   * whether the encode is there or not. What the encode is FOR is a registry
   * entry whose label is not a label: it has to reach the route as ONE segment,
   * or `sets/../…` names a directory outside `sets/`. That is the case this
   * asserts, and it is the only one that can fail.
   */
  it('sends a label that is not a label as one segment', () => {
    // Arrange
    const fetchMock = stubFetch({});
    render(<DeleteSetButton label="../etc" />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'delete ../etc' }));

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sets/..%2Fetc',
      expect.objectContaining({
        method: 'DELETE',
        cache: 'no-store',
      }),
    );
  });

  /**
   * The report twin, which had no test of its own until this one.
   *
   * Every case above renders `DeleteSetButton`; both now share one
   * implementation, so those seven are true of this one too. What they cannot
   * cover is the four values that ARE the difference, and this is the only
   * automated reader of them — the report delete's own e2e lives in the local
   * lane, which is not run casually.
   */
  it('names the report it is about to remove, and what survives it', () => {
    // Arrange
    stubFetch({});
    render(<DeleteReportButton id={REPORT} />);

    // Act
    openDelete();

    // Assert
    const box = dialog('Confirm deletion');
    const detail = box.querySelector('.vd-confirm__detail')?.textContent;

    expect(box.querySelector('.vd-confirm__question')?.textContent).toBe(
      `Delete the report ${REPORT}?`,
    );
    // Both halves. The twins say opposite things about what survives, so
    // asserting only that one clause is present would pass on a swapped detail
    // — and a report dialog promising "the reports that compared it stay" is
    // not vague, it is false.
    expect(detail).toMatch(/two capture sets it compared stay/i);
    expect(detail).not.toMatch(/reports that compared it stay/i);
  });

  it('deletes the one report the dialog named', () => {
    // Arrange
    const fetchMock = stubFetch({ body: { removed: REPORT } });
    render(<DeleteReportButton id={REPORT} />);
    openDelete();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${REPORT}` }));

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/reports/${REPORT}`,
      expect.objectContaining({
        method: 'DELETE',
        cache: 'no-store',
      }),
    );
  });
});

/**
 * The same confirmation, opened from the report's own header. What is new is
 * the control in front of it and where the reviewer ends up: the page they
 * pressed it on is gone, so a landed delete leaves for the console.
 */
describe('the report page delete', () => {
  const openTrash = () =>
    fireEvent.click(screen.getByRole('button', { name: DELETE_REPORT_LABEL }));

  it('opens the confirmation naming the report rather than deleting on the press', () => {
    // Arrange
    const fetchMock = stubFetch({});
    render(<DeleteReportFromPage id={REPORT} />);

    // Act
    openTrash();

    // Assert
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      dialog('Confirm deletion').querySelector('.vd-confirm__question')?.textContent,
    ).toBe(`Delete the report ${REPORT}?`);
  });

  it('deletes the report and leaves for the console, without re-reading the page', async () => {
    // Arrange
    const fetchMock = stubFetch({ body: { removed: REPORT } });
    render(<DeleteReportFromPage id={REPORT} />);
    openTrash();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${REPORT}` }));

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/reports/${REPORT}`,
      expect.objectContaining({ method: 'DELETE' }),
    );
    await vi.waitFor(() =>
      expect(replaceCalls).toEqual([{ url: '/', options: undefined }]),
    );
    expect(refreshCalls).toHaveLength(0);
  });

  it('stays on the report with the dialog open when the server refuses', async () => {
    // Arrange
    stubFetch({ ok: false, status: 409, body: { error: JOB_RUNNING } });
    render(<DeleteReportFromPage id={REPORT} />);
    openTrash();

    // Act
    fireEvent.click(screen.getByRole('button', { name: `delete ${REPORT}` }));

    // Assert
    expect(await within(dialog('Confirm deletion')).findByRole('alert')).toHaveProperty(
      'textContent',
      JOB_RUNNING,
    );
    expect(replaceCalls).toHaveLength(0);
  });
});

describe('the prune confirmation', () => {
  /**
   * The confirm button says the word the control it stands behind says.
   *
   * "remove" would name the effect and lose the act: the reviewer opened this
   * from `prune the rest`, and the acceptance scenario reaches into the dialog
   * for the button that finishes what it started. It still carries the count,
   * which is the half `prune the rest` cannot show.
   */
  it('confirms with the word the control it stands behind uses', () => {
    // Arrange
    stubFetch({});
    render(<PruneButton keep={3} labels={SETS} />);

    // Act
    openPrune();

    // Assert
    expect(
      within(dialog('Confirm prune')).getByRole('button', { name: 'prune 1 set' }),
    ).toBeDefined();
  });

  it('names what it will remove and what it will keep', () => {
    // Arrange
    stubFetch({});
    render(<PruneButton keep={3} labels={SETS} />);

    // Act
    openPrune();

    // Assert
    const confirm = within(dialog('Confirm prune'));
    expect(confirm.getByText('main-2026-08-15')).toBeDefined();
    expect(confirm.getByText('wip-2026-08-14')).toBeDefined();
  });

  it('prunes to the count the control was set to', async () => {
    // Arrange
    const fetchMock = stubFetch({
      body: { kept: SETS.slice(0, 3), removed: [], refused: [] },
    });
    render(<PruneButton keep={3} labels={SETS} />);
    openPrune();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'prune 1 set' }));

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/prune',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ keep: 3 }),
      }),
    );
    await vi.waitFor(() => expect(refreshCalls).toEqual(['refresh']));
  });

  // Prune is a bulk action: one held set must not strand the other nine, so the
  // server skips it and says so per set. The dialog stays open on those words.
  it('lists every set the prune skipped, in the server’s words', async () => {
    // Arrange
    stubFetch({ body: { kept: SETS.slice(0, 3), removed: [], refused: [HELD] } });
    render(<PruneButton keep={3} labels={SETS} />);
    openPrune();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'prune 1 set' }));

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(HELD);
  });

  it('lists two skipped sets as two items of one alert', async () => {
    // Arrange
    const alsoHeld =
      'wip-2026-08-14 is checked out in the worktree at /repo/../wt-b — retire that worktree before deleting the set';
    stubFetch({ body: { kept: [], removed: [], refused: [HELD, alsoHeld] } });
    render(<PruneButton keep={0} labels={SETS} />);
    openPrune();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'prune 4 sets' }));

    // Assert
    const alert = await within(dialog('Confirm prune')).findByRole('alert');
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([HELD, alsoHeld]);
  });

  it('surfaces a prune refused outright as its sentence', async () => {
    // Arrange
    stubFetch({ ok: false, status: 409, body: { error: JOB_RUNNING } });
    render(<PruneButton keep={3} labels={SETS} />);
    openPrune();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'prune 1 set' }));

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(JOB_RUNNING);
  });

  /**
   * The prune's own answer, parsed rather than duck-typed — `PruneResponseSchema`
   * in lib/api-contract.ts, which the route annotates its payload with.
   *
   * A body this dialog cannot read carries no skip to report, and the mutation
   * itself has already been confirmed by the 200. Closing is therefore the
   * honest outcome: staying open would put the dialog on a refusal nobody wrote.
   */
  it('closes on a success whose body it cannot read', async () => {
    // Arrange
    // A list of things that are not sentences, which the old duck-typed read
    // would have rendered as the reason a set was skipped.
    stubFetch({ body: { kept: SETS.slice(0, 3), removed: [], refused: [42] } });
    render(<PruneButton keep={3} labels={SETS} />);
    openPrune();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'prune 1 set' }));

    // Assert
    await vi.waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Confirm prune' })).toBeNull(),
    );
  });

  it('has nothing to confirm when the instance holds fewer sets than it keeps', () => {
    // Arrange
    stubFetch({});
    render(<PruneButton keep={5} labels={SETS} />);

    // Act
    openPrune();

    // Assert
    expect(
      within(dialog('Confirm prune')).getByRole('button', { name: 'prune 0 sets' }),
    ).toHaveProperty('disabled', true);
  });
});
