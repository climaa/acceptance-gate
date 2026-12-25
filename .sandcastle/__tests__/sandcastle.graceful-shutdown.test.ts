import { installGracefulShutdown } from '../sandcastle-lifecycle.mts';

// The signal is delivered by calling the listener the module registered, never by
// emitting on `process`: an emit would also reach the test runner's own handlers.

const SIGNALS = ['SIGINT', 'SIGTERM'] as const;

type SignalListener = (signal: NodeJS.Signals) => void;

let before: Map<NodeJS.Signals, Set<unknown>>;

/** The listeners added for a signal since the test began, `once` wrappers included. */
function addedListeners(signal: NodeJS.Signals): SignalListener[] {
  return process
    .rawListeners(signal)
    .filter((listener) => !before.get(signal)?.has(listener)) as SignalListener[];
}

function deliver(signal: NodeJS.Signals): void {
  for (const listener of addedListeners(signal)) listener.call(process, signal);
}

beforeEach(() => {
  before = new Map(
    SIGNALS.map((signal) => [signal, new Set(process.rawListeners(signal))]),
  );
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  for (const signal of SIGNALS) {
    for (const listener of addedListeners(signal)) process.off(signal, listener);
  }
  vi.restoreAllMocks();
});

describe('installGracefulShutdown', () => {
  it('leaves the run going until a signal arrives', () => {
    // Arrange & Act
    const controller = installGracefulShutdown();

    // Assert
    expect(controller.signal.aborted).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each(SIGNALS)('aborts on %s, with the signal as the reason', (signal) => {
    // Arrange
    const controller = installGracefulShutdown();

    // Act
    deliver(signal);

    // Assert
    expect(controller.signal.aborted).toBe(true);
    expect(controller.signal.reason).toEqual(new Error(`Aborted by ${signal}`));
  });

  it('tells the operator what was received and how to force-quit', () => {
    // Arrange
    installGracefulShutdown();

    // Act
    deliver('SIGINT');

    // Assert
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/received SIGINT.*Ctrl-C again to force-quit/s),
    );
  });

  it.each(SIGNALS)(
    'stops listening for %s after the first, so a second one force-quits',
    (signal) => {
      // Arrange
      installGracefulShutdown();
      const listening = addedListeners(signal).length;

      // Act
      deliver(signal);

      // Assert: with no listener left, Node's default terminate action is back.
      expect(listening).toBe(1);
      expect(addedListeners(signal)).toEqual([]);
    },
  );
});
