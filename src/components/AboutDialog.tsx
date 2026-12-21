import { useEffect, useState } from "react";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { copyText } from "../lib/clipboard";
import * as ipc from "../lib/ipc";
import type { AppInfo } from "../lib/types";
import { toast } from "../stores/toast";
import { useUiStore } from "../stores/ui";
import { REPO_URL } from "../hooks/useAppMenus";
import { Modal } from "./ui";

export default function AboutDialog() {
  const shown = useUiStore((s) => s.about);
  const close = useUiStore((s) => s.closeAbout);
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    if (shown) void ipc.appInfo().then(setInfo).catch(() => setInfo(null));
  }, [shown]);
  if (!shown) return null;

  const copyInfo = async () => {
    if (!info) return;
    const ok = await copyText(`dbclient ${info.version}\n${info.os}\nTauri 2 / React\nLog: ${info.logFile}`);
    if (ok) toast.success("Copied");
  };

  return (
    <Modal title="About dbclient" onClose={close} wide>
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex items-center gap-3">
          <img src="/icon.png" alt="" className="h-12 w-12" />
          <div>
            <div className="text-base font-semibold text-content">dbclient</div>
            <div className="text-xs text-content-muted">Version {info?.version ?? "…"}</div>
          </div>
        </div>
        <p className="text-content-secondary">A SQL client for SQL Server (including Azure SQL), MySQL / MariaDB and SQLite, over a direct connection or an SSH tunnel.</p>
        <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
          <dt className="text-content-muted">Runtime</dt>
          <dd className="text-content-secondary">Tauri 2 (Rust) + React</dd>
          <dt className="text-content-muted">OS</dt>
          <dd className="text-content-secondary">{info?.os}</dd>
          <dt className="text-content-muted">Data folder</dt>
          <dd className="mono break-all text-content-secondary">{info?.dataDir}</dd>
          <dt className="text-content-muted">Log file</dt>
          <dd className="mono break-all text-content-secondary">{info?.logFile}</dd>
          <dt className="text-content-muted">SqlPackage</dt>
          <dd className="mono break-all text-content-secondary">{info?.sqlpackagePath ?? "not found"}</dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => void openUrl(REPO_URL)}>
            GitHub
          </button>
          <button className="btn-ghost" onClick={() => void openUrl(`${REPO_URL}/issues`)}>
            Report an issue
          </button>
          <button className="btn-ghost" onClick={() => info && void openPath(info.dataDir)}>
            Open log folder
          </button>
          <button className="btn-ghost" onClick={() => void copyInfo()}>
            Copy info
          </button>
        </div>
        <p className="text-xs text-content-muted">MIT License. Copyright (c) 2026 Tim Dodd. Third-party components are listed in THIRD_PARTY_NOTICES.md.</p>
      </div>
    </Modal>
  );
}
