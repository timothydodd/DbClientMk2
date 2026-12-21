import { getCurrentWindow } from "@tauri-apps/api/window";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { Braces, FileDown, FileUp, Info, Keyboard, Play, Plug, Plus, Settings, Square, Table2, Trash2, X } from "lucide-react";
import * as ipc from "../lib/ipc";
import { pickSqlToExport, pickSqlToImport } from "../lib/files";
import { effectiveBindings, type CommandId } from "../lib/shortcuts";
import { defaultConnection } from "../lib/types";
import { useThemeStore } from "../stores/theme";
import { useUiStore, type MenuItemSpec } from "../stores/ui";
import { activeQueryTab, selectedConnection, useWorkspace } from "../stores/workspace";

export const REPO_URL = "https://github.com/timothydodd/dbclient";

export type MenuName = "File" | "Query" | "View" | "Help";
export const MENU_NAMES: MenuName[] = ["File", "Query", "View", "Help"];

/** The File / Query / View / Help menus, shared by the in-window menu bar (Windows/Linux) and the
 *  native macOS menu bar. */
export function useAppMenus(): Record<MenuName, MenuItemSpec[]> {
  const ws = useWorkspace();
  const conn = useWorkspace(selectedConnection);
  const tab = activeQueryTab(conn);
  const theme = useThemeStore((s) => s.theme);
  const uiStore = useUiStore();
  const app = ws.appState;
  // The first chord bound to a command, shown beside its menu item.
  const bindings = effectiveBindings(app?.keyBindings);
  const key = (id: CommandId) => bindings[id][0];

  const importSql = async () => {
    const p = await pickSqlToImport();
    if (p) await ws.importFile(p);
  };
  const exportSql = async () => {
    if (!tab) return;
    const p = await pickSqlToExport(`${tab.title}.sql`);
    if (p) await ws.exportFile(p);
  };

  const rowLimit = (n: number): MenuItemSpec => ({
    label: n === 0 ? "Unlimited" : `${n.toLocaleString()} rows`,
    checked: (app?.maxRows ?? 0) === n,
    onSelect: () => ws.setMaxRows(n),
  });

  return {
    File: [
      { label: "New Connection...", icon: <Plug size={14} />, onSelect: () => uiStore.openConnectionDialog(defaultConnection()) },
      { separator: true, label: "" },
      { label: "New Tab", icon: <Plus size={14} />, shortcut: key("newTab"), disabled: !conn, onSelect: () => ws.newQueryTab() },
      { label: "Close Tab", icon: <X size={14} />, shortcut: key("closeTab"), disabled: !tab, onSelect: () => conn && tab && void ws.closeQueryTab(conn.config.id, tab.id) },
      { separator: true, label: "" },
      { label: "Import SQL...", icon: <FileDown size={14} />, shortcut: key("importSql"), title: "Copy a .sql file into a new query tab", disabled: !conn, onSelect: () => void importSql() },
      { label: "Export SQL...", icon: <FileUp size={14} />, shortcut: key("exportSql"), title: "Write the current tab to a .sql file", disabled: !tab, onSelect: () => void exportSql() },
      { label: "Save Workspace", title: "Workspace state autosaves; this forces a save now", onSelect: () => void ws.saveState() },
      { separator: true, label: "" },
      { label: "Options...", icon: <Settings size={14} />, shortcut: key("options"), title: "Settings and keyboard shortcuts", onSelect: () => uiStore.openOptions() },
      { separator: true, label: "" },
      { label: "Exit", shortcut: "Alt+F4", onSelect: () => void getCurrentWindow().close() },
    ],
    Query: [
      { label: "Execute", icon: <Play size={14} />, shortcut: key("execute"), disabled: !tab, onSelect: () => void ws.execute() },
      { label: "Cancel", icon: <Square size={14} className="text-critical" />, shortcut: key("cancel"), disabled: !tab?.executing, onSelect: () => ws.cancel() },
      { label: "Explain", icon: <Info size={14} />, shortcut: key("explain"), disabled: !tab, onSelect: () => void ws.explain() },
      { separator: true, label: "" },
      { label: "Format SQL", icon: <Braces size={14} />, shortcut: key("format"), disabled: !tab, onSelect: () => void ws.formatCurrent() },
      { separator: true, label: "" },
      { label: app?.maxRows ? `Row limit: ${app.maxRows.toLocaleString()}` : "Row limit: Unlimited", icon: <Table2 size={14} />, disabled: true },
      rowLimit(1_000),
      rowLimit(10_000),
      rowLimit(100_000),
      rowLimit(0),
      { separator: true, label: "" },
      { label: "Clear All History...", icon: <Trash2 size={14} />, danger: true, title: "Delete the saved query history of every connection", onSelect: () => void ws.clearHistory(null) },
    ],
    View: [
      { label: "Connection Panel", shortcut: key("connectionPanel"), checked: !!app?.isConnectionPanelOpen, onSelect: () => ws.toggleConnectionPanel() },
      { label: "History Panel", shortcut: key("historyPanel"), checked: !!app?.isHistoryPanelOpen, onSelect: () => ws.toggleHistoryPanel() },
      { label: "Focus Schema Filter", shortcut: key("focusTreeFilter"), onSelect: () => uiStore.focusTreeFilter() },
      { label: "Toggle Results Filter", shortcut: key("resultsFilter"), onSelect: () => uiStore.toggleResultsFilter() },
      { separator: true, label: "" },
      { label: "Word Wrap", shortcut: key("wordWrap"), checked: !!app?.editorWordWrap, onSelect: () => ws.toggleWordWrap() },
      { label: "Zoom In", shortcut: key("zoomIn"), onSelect: () => ws.zoom(1) },
      { label: "Zoom Out", shortcut: key("zoomOut"), onSelect: () => ws.zoom(-1) },
      { label: "Reset Zoom", shortcut: key("zoomReset"), onSelect: () => ws.zoom(null) },
      { separator: true, label: "" },
      { label: `Theme: ${theme}`, shortcut: key("cycleTheme"), onSelect: () => ws.cycleTheme() },
    ],
    Help: [
      { label: "Keyboard Shortcuts", icon: <Keyboard size={14} />, shortcut: key("shortcuts"), onSelect: () => uiStore.openOptions("keyboard") },
      { label: "Open Log Folder", onSelect: () => void ipc.appInfo().then((i) => openPath(i.dataDir)) },
      { label: "GitHub Repository", onSelect: () => void openUrl(REPO_URL) },
      { separator: true, label: "" },
      { label: "About dbclient", icon: <Info size={14} />, onSelect: () => uiStore.openAbout() },
    ],
  };
}
