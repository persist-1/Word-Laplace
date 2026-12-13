import type { State } from "./state/snapshot";
type DesktopCommand =
  | "mini"
  | "minimize"
  | "report"
  | "pin"
  | "shortcuts"
  | "pause-shortcuts"
  | `mini-resize-${"start" | "move" | "end" | "cancel" | "step"}`;

declare global {
  interface Window {
    desktop?: {
      load: () => Promise<State | null>;
      startupNotice: () => Promise<string | null>;
      chooseWordbook: () => Promise<
        | { status: "chosen"; fileName: string; content: string }
        | { status: "canceled" }
        | { status: "error"; reason: string }
      >;
      save: (s: State, previous?: State) => Promise<State>;
      onState: (f: (s: State) => void) => () => void;
      command: (name: DesktopCommand, value?: unknown) => Promise<unknown>;
      onAction: (f: (a: string) => void) => () => void;
      isDesktop: boolean;
    };
  }
}
