// Keyboard commands and their bindings. A binding is a chord written "Ctrl+Shift+F": modifiers in
// that order (Ctrl, Alt, Shift), then the key. "Ctrl" also matches the Command key on macOS.
// The defaults live here; what the user changed is stored in AppState.keyBindings (command id ->
// chords, replacing that command's defaults; an empty list unbinds it).

export type CommandId =
  | "newTab"
  | "closeTab"
  | "nextTab"
  | "prevTab"
  | "importSql"
  | "exportSql"
  | "execute"
  | "cancel"
  | "explain"
  | "format"
  | "toggleComment"
  | "find"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "wordWrap"
  | "focusTreeFilter"
  | "resultsFilter"
  | "connectionPanel"
  | "historyPanel"
  | "cycleTheme"
  | "options"
  | "shortcuts";

export interface CommandDef {
  id: CommandId;
  section: "File" | "Query" | "Editor" | "View" | "Help";
  label: string;
  defaults: string[];
}

/** Every bindable command, in the order the options page lists them. */
export const COMMANDS: CommandDef[] = [
  { id: "newTab", section: "File", label: "New query tab", defaults: ["Ctrl+N"] },
  { id: "closeTab", section: "File", label: "Close query tab", defaults: ["Ctrl+W"] },
  { id: "nextTab", section: "File", label: "Next query tab", defaults: ["Ctrl+Tab"] },
  { id: "prevTab", section: "File", label: "Previous query tab", defaults: ["Ctrl+Shift+Tab"] },
  { id: "importSql", section: "File", label: "Import .sql file into a query tab", defaults: ["Ctrl+O"] },
  { id: "exportSql", section: "File", label: "Export current tab to a .sql file", defaults: ["Ctrl+S"] },
  { id: "options", section: "File", label: "Options", defaults: ["Ctrl+,"] },
  { id: "execute", section: "Query", label: "Execute query (selection or whole editor)", defaults: ["F5", "Ctrl+Enter"] },
  { id: "cancel", section: "Query", label: "Cancel running query", defaults: ["Esc"] },
  { id: "explain", section: "Query", label: "Explain query plan", defaults: ["Ctrl+E"] },
  { id: "format", section: "Query", label: "Format SQL", defaults: ["Ctrl+Shift+F"] },
  { id: "toggleComment", section: "Editor", label: "Toggle line comment (-- )", defaults: ["Ctrl+/"] },
  { id: "find", section: "Editor", label: "Find in the focused pane (editor, results or schema tree)", defaults: ["Ctrl+F"] },
  { id: "zoomIn", section: "Editor", label: "Zoom editor font in", defaults: ["Ctrl+=", "Ctrl+Shift+="] },
  { id: "zoomOut", section: "Editor", label: "Zoom editor font out", defaults: ["Ctrl+-"] },
  { id: "zoomReset", section: "Editor", label: "Reset editor font size", defaults: ["Ctrl+0"] },
  { id: "wordWrap", section: "Editor", label: "Toggle word wrap", defaults: ["Alt+Z"] },
  { id: "focusTreeFilter", section: "View", label: "Focus schema tree filter (Explore)", defaults: ["Ctrl+Shift+E"] },
  { id: "resultsFilter", section: "View", label: "Toggle results filter", defaults: ["Ctrl+Shift+R"] },
  { id: "connectionPanel", section: "View", label: "Toggle connection panel", defaults: ["Ctrl+L"] },
  { id: "historyPanel", section: "View", label: "Toggle history panel", defaults: ["Ctrl+H"] },
  { id: "cycleTheme", section: "View", label: "Cycle theme (Dark / Dracula / Light)", defaults: ["Ctrl+T"] },
  { id: "shortcuts", section: "Help", label: "Keyboard shortcuts", defaults: ["F1"] },
];

export type KeyBindings = Record<string, string[]>;

const CODE_KEYS: Record<string, string> = {
  Equal: "=",
  Minus: "-",
  Slash: "/",
  Comma: ",",
  Period: ".",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Backquote: "`",
  Space: "Space",
  NumpadAdd: "=",
  NumpadSubtract: "-",
  NumpadEnter: "Enter",
};

const NAMED_KEYS: Record<string, string> = {
  Escape: "Esc",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  " ": "Space",
};

type KeyLike = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** The key part of a chord, or null for a modifier on its own. */
function keyName(e: KeyLike): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Dead", "Unidentified", "Process"].includes(e.key)) return null;
  // Digits and punctuation by position, so Shift (and Option on macOS) doesn't change the name.
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  if (/^Numpad\d$/.test(e.code)) return e.code.slice(6);
  if (CODE_KEYS[e.code]) return CODE_KEYS[e.code];
  // Option on macOS turns letters into symbols (Alt+Z types Ω): go by position there too.
  if (e.altKey && /^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
  if (NAMED_KEYS[e.key]) return NAMED_KEYS[e.key];
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}

/** The chord a key event stands for ("Ctrl+Shift+F"), or null while only modifiers are down. */
export function chordOf(e: KeyLike): string | null {
  const key = keyName(e);
  if (!key) return null;
  return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey ? "Shift+" : ""}${key}`;
}

/** Why a chord can't be a shortcut, or null if it can. Plain typing keys would break text entry. */
export function chordProblem(chord: string): string | null {
  const key = chord.split("+").pop() ?? "";
  const modified = chord.startsWith("Ctrl+") || chord.startsWith("Alt+");
  if (modified || /^F\d{1,2}$/.test(key)) return null;
  return "Use Ctrl or Alt with the key, or a function key.";
}

/** Each command's chords: the user's where set, else the defaults. */
export function effectiveBindings(overrides: KeyBindings | null | undefined): Record<CommandId, string[]> {
  const out = {} as Record<CommandId, string[]>;
  for (const c of COMMANDS) out[c.id] = overrides?.[c.id] ?? c.defaults;
  return out;
}

let lookupFor: KeyBindings | null | undefined;
let lookup = new Map<string, CommandId>();
let lookupBuilt = false;

/** The command a chord is bound to. */
export function commandFor(chord: string, overrides: KeyBindings | null | undefined): CommandId | undefined {
  if (!lookupBuilt || lookupFor !== overrides) {
    lookup = new Map();
    const bindings = effectiveBindings(overrides);
    for (const c of COMMANDS) for (const chord of bindings[c.id]) if (!lookup.has(chord)) lookup.set(chord, c.id);
    lookupFor = overrides;
    lookupBuilt = true;
  }
  return lookup.get(chord);
}

/** Overrides with `chords` for one command; a command back on its defaults is dropped. */
export function withBinding(overrides: KeyBindings | null | undefined, id: CommandId, chords: string[]): KeyBindings {
  const next: KeyBindings = { ...(overrides ?? {}) };
  const defaults = COMMANDS.find((c) => c.id === id)?.defaults ?? [];
  if (chords.length === defaults.length && chords.every((c, i) => c === defaults[i])) delete next[id];
  else next[id] = chords;
  return next;
}

// While the options page is recording a chord, the global shortcuts stand down.
let recording = false;
export const isRecordingShortcut = () => recording;
export const setRecordingShortcut = (on: boolean) => void (recording = on);
