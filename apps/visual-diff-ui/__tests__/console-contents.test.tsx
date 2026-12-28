// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsoleContents } from '../components/ConsoleContents';
import {
  DashboardTemplate,
  type DashboardTemplateProps,
} from '../components/DashboardTemplate';
import type { CanonicalSet } from '../lib/baselines';
import type { ReportListEntry } from '../lib/data';
import type { HistoryRecord } from '../lib/job-contract';
import { servedRepo } from '../lib/served-repo';
import type { CaptureSet } from '../lib/summary';
import { resetRequestHeaders, setRequestHost } from './stubs/next-headers';

/**
 * What the console page draws: everything the instance holds, handed to the
 * dashboard.
 *
 * The readers are mocked, as set-contents does, so each case says what they
 * answer and reads the props the template is given. The host comes from the
 * `next/headers` stub, whose default is the loopback a browser on the console
 * sends.
 */

const readers = vi.hoisted(() => ({
  resolveDataDir: vi.fn(),
  readSets: vi.fn(),
  readSetSizes: vi.fn(),
  readReports: vi.fn(),
  readCanonicalSet: vi.fn(),
  readHistory: vi.fn(),
  currentJob: vi.fn(),
}));

vi.mock('../lib/data', () => ({
  resolveDataDir: readers.resolveDataDir,
  readSets: readers.readSets,
  readSetSizes: readers.readSetSizes,
  readReports: readers.readReports,
}));
vi.mock('../lib/baselines', async (original) => ({
  ...(await original<typeof import('../lib/baselines')>()),
  readCanonicalSet: readers.readCanonicalSet,
}));
vi.mock('../lib/jobs', () => ({
  readHistory: readers.readHistory,
  currentJob: readers.currentJob,
}));

const SET: CaptureSet = {
  label: 'main-2026-08-17',
  sha: 'abc1234',
  branch: 'main',
  capturedAt: '2026-08-17T10:00:00Z',
  stories: 3,
};

const REPORT = {
  id: 'main-2026-08-17__main-2026-08-13',
} as ReportListEntry;

const CORPUS: CanonicalSet = {
  label: 'baselines',
  sha: 'def5678',
  acceptedAt: '2026-08-01',
  stories: 3,
  bytes: 2048,
};

const JOB = { id: 'job-1', mode: 'capture' } as HistoryRecord;

const propsOf = async () =>
  ((await ConsoleContents()) as ReactElement<DashboardTemplateProps>).props;

beforeEach(() => {
  readers.resolveDataDir.mockResolvedValue({ dir: '/data', isSample: false });
  readers.readSets.mockResolvedValue({ sets: [SET] });
  readers.readSetSizes.mockResolvedValue({ [SET.label]: 4096 });
  readers.readReports.mockResolvedValue([REPORT]);
  readers.readCanonicalSet.mockResolvedValue(CORPUS);
  readers.readHistory.mockReturnValue([JOB]);
  readers.currentJob.mockReturnValue(null);
});

afterEach(() => {
  resetRequestHeaders();
  vi.clearAllMocks();
});

describe('ConsoleContents', () => {
  it('hands the dashboard the sets, sizes, reports, history and corpus the data directory holds', async () => {
    // Act
    const element = (await ConsoleContents()) as ReactElement<DashboardTemplateProps>;

    // Assert
    expect(element.type).toBe(DashboardTemplate);
    expect(element.props).toEqual({
      sets: [SET],
      sizes: { [SET.label]: 4096 },
      reports: [REPORT],
      history: [JOB],
      isSample: false,
      isLocal: true,
      corpus: CORPUS,
      runningId: null,
    });
  });

  it('reads every list from the resolved data directory, and the corpus from the served repository', async () => {
    // Act
    await ConsoleContents();

    // Assert
    expect({
      sets: readers.readSets.mock.calls,
      sizes: readers.readSetSizes.mock.calls,
      reports: readers.readReports.mock.calls,
      history: readers.readHistory.mock.calls,
      job: readers.currentJob.mock.calls,
      corpus: readers.readCanonicalSet.mock.calls,
    }).toEqual({
      sets: [['/data']],
      sizes: [['/data']],
      reports: [['/data']],
      history: [['/data']],
      job: [['/data']],
      corpus: [[servedRepo().root]],
    });
  });

  it('tells the dashboard it is drawing the sample', async () => {
    // Arrange
    readers.resolveDataDir.mockResolvedValue({ dir: '/fixtures', isSample: true });

    // Act
    const props = await propsOf();

    // Assert
    expect(props.isSample).toBe(true);
  });

  it('tells the dashboard a request from another host is not local', async () => {
    // Arrange
    setRequestHost('visual-diff.example.com');

    // Act
    const props = await propsOf();

    // Assert
    expect(props.isLocal).toBe(false);
  });

  it('tells the dashboard a request with no host is not local', async () => {
    // Arrange
    setRequestHost(null);

    // Act
    const props = await propsOf();

    // Assert
    expect(props.isLocal).toBe(false);
  });

  it('names the job that is running', async () => {
    // Arrange
    readers.currentJob.mockReturnValue(JOB);

    // Act
    const props = await propsOf();

    // Assert
    expect(props.runningId).toBe('job-1');
  });
});
