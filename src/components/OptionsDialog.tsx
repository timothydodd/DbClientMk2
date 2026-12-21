import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, X } from "lucide-react";
import { COMMANDS, chordOf, chordProblem, effectiveBindings, setRecordingShortcut, withBinding, type CommandDef, type CommandId, type KeyBindings } from "../lib/shortcuts";
import type { ThemeName } from "../lib/types";
import { THEMES, useThemeStore } from "../stores/theme";
import { ui, useUiStore } from "../stores/ui";
import { MAX_FONT, MIN_FONT, useWorkspace } from "../stores/workspace";
import { Checkbox, Field, Kbd, Modal } from "./ui";
import { isMac } from "./WindowControls";

const ROW_LIMITS = [1_000, 10_000, 100_000, 0];

/** File > Options: general settings and the keyboard shortcuts. Changes apply and save as made. */
export default function OptionsDialog() {
  const page = useUiStore((s) => s.options);
  const open = useUiStore((s) => s.openOptions);
  const close = useUiStore((s) => s.closeOptions);
  // The key being recorded takes Esc, so the dialog must not close on it.
  const [recording, setRecording] = useState(false);
  if (!page) return null;

  return (
    <Modal title="Options" onClose={close} wide explicitClose={recording}>
      <div className="mb-3 flex gap-1 border-b border-border-light">
        <button className={`navtab ${page === "general" ? "navtab-active" : ""}`} onClick={() => open("general")}>
          General
        </button>
        <button className={`navtab ${page === "keyboard" ? "navtab-active" : ""}`} onClick={() => open("keyboard")}>
          Keyboard
        </button>
      </div>
      {page === "general" ? <GeneralPage /> : <KeyboardPage onRecording={setRecording} />}
    </Modal>
  );
}

function GeneralPage() {
  const app = useWorkspace((s) => s.appState);
  const theme = useThemeStore((s) => s.theme);
  if (!app) return null;
  const ws = useWorkspace.getState();
  const limits = ROW_LIMITS.includes(app.maxRows) ? ROW_LIMITS : [app.maxRows, ...ROW_LIMITS];

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <Field label="Theme">
        <select className="field w-full" value={theme} onChange={(e) => ws.setTheme(e.target.value as ThemeName)}>
          {THEMES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </Field>
      <Field label="Row limit" hint="The most rows fetched for each result set.">
        <select className="field w-full" value={app.maxRows} onChange={(e) => ws.setMaxRows(Number(e.target.value))}>
          {limits.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? "Unlimited" : `${n.toLocaleString()} rows`}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Editor font size">
        <input className="field w-full" type="number" min={MIN_FONT} max={MAX_FONT} value={app.editorFontSize} onChange={(e) => ws.setFontSize(e.target.valueAsNumber)} />
      </Field>
      <div className="flex items-end pb-1.5">
        <Checkbox checked={app.editorWordWrap} onChange={() => ws.toggleWordWrap()} label="Wrap long lines in the editor" />
      </div>
    </div>
  );
}

function KeyboardPage({ onRecording }: { onRecording: (on: boolean) => void }) {
  const overrides = useWorkspace((s) => s.appState?.keyBindings);
  const bindings = useMemo(() => effectiveBindings(overrides), [overrides]);
  const [filter, setFilter] = useState("");
  /** The command a new chord is being recorded for. */
  const [recordingFor, setRecordingFor] = useState<CommandId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const save = (next: KeyBindings) => useWorkspace.getState().setKeyBindings(next);

  useEffect(() => {
    onRecording(recordingFor !== null);
    setRecordingShortcut(recordingFor !== null);
    if (!recordingFor) return;
    const id = recordingFor;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        setRecordingFor(null);
        return;
      }
      const chord = chordOf(e);
      if (!chord) return;
      const why = chordProblem(chord);
      if (why) {
        setProblem(`${chord}: ${why}`);
        return;
      }
      setRecordingFor(null);
      void assign(id, chord);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setRecordingShortcut(false);
      onRecording(false);
    };
    // `assign` reads the store itself, so the listener never goes stale.
  }, [recordingFor]);

  /** Binds `chord` to `id`, taking it from whichever command had it (after asking). */
  const assign = async (id: CommandId, chord: string) => {
    let next = useWorkspace.getState().appState?.keyBindings ?? {};
    const current = effectiveBindings(next);
    if (current[id].includes(chord)) return;
    const owner = COMMANDS.find((c) => c.id !== id && current[c.id].includes(chord));
    if (owner) {
      const ok = await ui.confirm("Shortcut in use", `${chord} is the shortcut for "${owner.label}". Use it for "${labelOf(id)}" instead?`, { okText: "Reassign" });
      if (!ok) return;
      next = withBinding(next, owner.id, current[owner.id].filter((c) => c !== chord));
    }
    save(withBinding(next, id, [...current[id], chord]));
  };

  const remove = (id: CommandId, chord: string) => save(withBinding(overrides, id, bindings[id].filter((c) => c !== chord)));
  const reset = (c: CommandDef) => {
    // Hand the defaults back from any command that took one of them.
    let next: KeyBindings = { ...(overrides ?? {}) };
    delete next[c.id];
    for (const other of COMMANDS) {
      if (other.id === c.id) continue;
      const kept = bindings[other.id].filter((chord) => !c.defaults.includes(chord));
      if (kept.length !== bindings[other.id].length) next = withBinding(next, other.id, kept);
    }
    save(next);
  };
  const resetAll = async () => {
    if (await ui.confirm("Reset shortcuts", "Put every keyboard shortcut back to its default?", { okText: "Reset" })) save({});
  };

  const needle = filter.trim().toLowerCase();
  const shown = COMMANDS.filter((c) => !needle || c.label.toLowerCase().includes(needle) || bindings[c.id].some((k) => k.toLowerCase().includes(needle)));
  const changed = !!overrides && Object.keys(overrides).length > 0;
  let section: string | null = null;

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-2">
        <input className="field flex-1 text-xs" placeholder="Search commands or keys..." value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="btn-ghost !text-xs" disabled={!changed} onClick={() => void resetAll()}>
          Reset all
        </button>
      </div>
      <p className="text-[11px] text-content-muted">
        Click + and press the keys to add a shortcut; Esc cancels.{isMac && " Ctrl also stands for the Command key."}
      </p>
      {problem && recordingFor && <p className="text-[11px] text-critical">{problem}</p>}
      <div>
        {shown.length === 0 && <div className="py-4 text-center text-xs text-content-muted">No commands match.</div>}
        {shown.map((c) => {
          const header = c.section !== section ? c.section : null;
          section = c.section;
          const isRecording = recordingFor === c.id;
          return (
            <div key={c.id}>
              {header && <div className="card-title mt-3 mb-1 text-accent">{header}</div>}
              <div className="grid grid-cols-[1fr_auto] items-center gap-2 py-0.5">
                <span className="text-content-secondary">{c.label}</span>
                <span className="flex items-center gap-1">
                  {bindings[c.id].map((chord) => (
                    <span key={chord} className="inline-flex items-center gap-0.5">
                      <Kbd>{chord}</Kbd>
                      <button className="btn-icon !h-4 !w-4" title={`Remove ${chord}`} aria-label={`Remove ${chord} from ${c.label}`} onClick={() => remove(c.id, chord)}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  {isRecording ? (
                    <span className="tint-info rounded px-1.5 py-0.5 text-[11px]">Press keys...</span>
                  ) : (
                    <button
                      className="btn-icon"
                      title="Add a shortcut"
                      aria-label={`Add a shortcut for ${c.label}`}
                      onClick={() => {
                        setProblem(null);
                        setRecordingFor(c.id);
                      }}
                    >
                      <Plus size={13} />
                    </button>
                  )}
                  <button className="btn-icon" title="Reset to default" aria-label={`Reset ${c.label} to default`} disabled={!overrides?.[c.id]} onClick={() => reset(c)}>
                    <RotateCcw size={12} />
                  </button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const labelOf = (id: CommandId) => COMMANDS.find((c) => c.id === id)?.label ?? id;
