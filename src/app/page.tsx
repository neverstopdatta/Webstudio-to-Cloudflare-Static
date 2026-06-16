"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";

type Status = "idle" | "running" | "success" | "failed";

interface LogLine {
  type: "log" | "error" | "done" | "url";
  text: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [deployUrl, setDeployUrl] = useState<string | null>(null);
  const logBoxRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new log lines
  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  async function handleDeploy() {
    setStatus("running");
    setLogs([]);
    setDeployUrl(null);

    const evtSource = new EventSource("/api/deploy");

    evtSource.onmessage = (event) => {
      const line: LogLine = JSON.parse(event.data);

      if (line.type === "url") {
        setDeployUrl(line.text);
        return;
      }

      if (line.type === "done") {
        evtSource.close();
        setStatus((prev) => (prev === "running" ? "success" : prev));
        return;
      }

      if (line.type === "error") {
        setStatus("failed");
      }

      setLogs((prev) => [...prev, line]);
    };

    evtSource.onerror = () => {
      evtSource.close();
      setStatus("failed");
      setLogs((prev) => [...prev, { type: "error", text: "Connection lost" }]);
    };
  }

  async function handleLogout() {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
  }

  const statusConfig: Record<Status, { label: string; color: string }> = {
    idle: { label: "Idle", color: "bg-gray-700 text-gray-300" },
    running: { label: "Running…", color: "bg-yellow-900 text-yellow-300" },
    success: { label: "Success", color: "bg-green-900 text-green-300" },
    failed: { label: "Failed", color: "bg-red-900 text-red-300" },
  };

  const { label, color } = statusConfig[status];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top bar */}
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-lg">🚀</span>
          <h1 className="font-semibold text-gray-100">Deploy Tool</h1>
          <span className="text-gray-500 text-sm hidden sm:block">Webstudio → Cloudflare Pages</span>
        </div>
        <button
          onClick={handleLogout}
          className="text-sm text-gray-400 hover:text-gray-200 transition-colors"
        >
          Sign out
        </button>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col items-center justify-start px-4 pt-12 pb-8">
        <div className="w-full max-w-2xl">
          {/* Control row */}
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={handleDeploy}
              disabled={status === "running"}
              className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold px-6 py-2.5 rounded-lg transition-colors flex items-center gap-2"
            >
              {status === "running" ? (
                <>
                  <Spinner />
                  Deploying…
                </>
              ) : (
                "Export & Deploy"
              )}
            </button>

            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${color}`}>
              {label}
            </span>
          </div>

          {/* Success URL banner */}
          {deployUrl && (
            <div className="mb-4 bg-green-950 border border-green-700 rounded-lg px-4 py-3 flex items-center gap-3">
              <span className="text-green-400 text-sm font-medium">Deployed:</span>
              <a
                href={deployUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-green-300 hover:text-green-100 text-sm underline underline-offset-2 break-all"
              >
                {deployUrl}
              </a>
            </div>
          )}

          {/* Log terminal */}
          <div
            ref={logBoxRef}
            className="bg-gray-900 border border-gray-800 rounded-xl p-4 h-[28rem] overflow-y-auto font-mono text-xs leading-5"
          >
            {logs.length === 0 && status === "idle" && (
              <p className="text-gray-600">Click &ldquo;Export &amp; Deploy&rdquo; to start.</p>
            )}
            {logs.map((line, i) => (
              <div
                key={i}
                className={line.type === "error" ? "text-red-400" : "text-gray-300"}
              >
                {line.text}
              </div>
            ))}
            {status === "running" && (
              <div className="text-gray-500 mt-1 animate-pulse">▌</div>
            )}
          </div>

          <p className="text-xs text-gray-600 mt-3 text-center">
            Pipeline: webstudio sync → build → wrangler pages deploy
          </p>
        </div>
      </main>
    </div>
  );
}

function Spinner() {
  return (
    <svg
      className="animate-spin h-4 w-4 text-white"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}
