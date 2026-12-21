import { useEffect } from "react";
import { pickSqlToExport, pickSqlToImport } from "../lib/files";
import { chordOf, commandFor, isRecordingShortcut, type CommandId } from "../lib/shortcuts";
import { useUiStore } from "../stores/ui";
import { activeQueryTab, getEditor, selectedConnection, useWorkspace } from "../stores/workspace";
import { overlaysOpen } from "../components/ui";

/** Runs a keyboard command. False means it doesn't apply right now, and the key is left alone. */
export function runCommand(id: CommandId): boolean {
  const ws = useWorkspace.getState();
  const uiState = useUiStore.getState();
  const conn = selectedConnection(ws);
  const tab = activeQueryTab(conn);
  switch (id) {
    case "newTab":
      ws.newQueryTab();
      return true;
    case "closeTab":
      if (conn && tab) void ws.closeQueryTab(conn.config.id, tab.id);
      return true;
    case "nextTab":
      ws.nextQueryTab(1);
      return true;
    case "prevTab":
      ws.nextQueryTab(-1);
      return true;
    case "importSql":
      void pickSqlToImport().then((p) => {
        if (p) void ws.importFile(p);
      });
      return true;
    case "exportSql":
      if (tab)
        void pickSqlToExport(`${tab.title}.sql`).then((p) => {
          if (p) void ws.exportFile(p);
        });
      return true;
    case "execute":
      void ws.execute();
      return true;
    case "cancel":
      // Only while a query runs and nothing else (a dialog, a menu) wants the key.
      if (overlaysOpen() || uiState.contextMenu || !tab?.executing) return false;
      ws.cancel();
      return true;
    case "explain":
      void ws.explain();
      return true;
    case "format":
      void ws.formatCurrent();
      return true;
    case "toggleComment":
      ws.toggleComment();
      return true;
    case "find":
      if (uiState.focusedPane === "results") uiState.toggleResultsFilter();
      else if (uiState.focusedPane === "tree") uiState.focusTreeFilter();
      else if (tab) getEditor(tab.id)?.openSearch();
      else return false;
      return true;
    case "zoomIn":
      ws.zoom(1);
      return true;
    case "zoomOut":
      ws.zoom(-1);
      return true;
    case "zoomReset":
      ws.zoom(null);
      return true;
    case "wordWrap":
      ws.toggleWordWrap();
      return true;
    case "focusTreeFilter":
      uiState.focusTreeFilter();
      return true;
    case "resultsFilter":
      uiState.toggleResultsFilter();
      return true;
    case "connectionPanel":
      ws.toggleConnectionPanel();
      return true;
    case "historyPanel":
      ws.toggleHistoryPanel();
      return true;
    case "cycleTheme":
      ws.cycleTheme();
      return true;
    case "options":
      uiState.openOptions();
      return true;
    case "shortcuts":
      uiState.openOptions("keyboard");
      return true;
  }
}

/**
 * Window-level shortcuts, looked up in the user's key bindings (lib/shortcuts.ts). Listens in the
 * capture phase so a bound chord wins over whatever the focused editor would do with it.
 */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isRecordingShortcut()) return;
      const chord = chordOf(e);
      if (!chord) return;
      const id = commandFor(chord, useWorkspace.getState().appState?.keyBindings);
      if (id && runCommand(id)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
