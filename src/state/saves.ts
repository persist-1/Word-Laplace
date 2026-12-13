import type { State } from "./snapshot.ts";

// One writer per renderer. Keep the comparison point until the main process
// acknowledges the edit. A failed save must not turn retry into an empty diff.
export function createSaveQueue(
  write: (next: State, previous: State) => Promise<State>,
  accepted: (state: State) => void,
  failed: () => void,
) {
  let base: State | undefined;
  let latest: State | undefined;
  let writing = false;

  async function flush() {
    if (writing) return;
    writing = true;
    try {
      while (base && latest) {
        const sent = latest;
        let result: State;
        try {
          result = await write(sent, base);
        } catch {
          // A later edit can retry the whole unsaved change in one write.
          if (sent !== latest) continue;
          failed();
          return;
        }
        if (sent !== latest) {
          // Diff subsequent edits against what this renderer submitted.
          // The server's response may also contain edits from the other window.
          base = sent;
          continue;
        }
        base = latest = undefined;
        accepted(result);
      }
    } finally {
      writing = false;
    }
  }
  return {
    get dirty() {
      return base !== undefined;
    },
    save(next: State, previous: State) {
      base ??= previous;
      latest = next;
      return flush();
    },
    retry: flush,
  };
}
