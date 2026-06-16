import { spawn } from "child_process";
import path from "path";

export type LogLine = { type: "log" | "error" | "done" | "url"; text: string };

const WS_PROJECT_DIR = process.env.WS_PROJECT_DIR!;
const CF_PROJECT_NAME = process.env.CF_PROJECT_NAME!;
const CF_API_TOKEN = process.env.CF_API_TOKEN!;
const CF_ACCOUNT_ID = process.env.CF_ACCOUNT_ID!;

async function runCommand(
  cmd: string,
  args: string[],
  cwd: string,
  env: Record<string, string>,
  onLine: (line: LogLine) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, {
      cwd,
      env: { ...process.env, ...env },
      shell: false,
    });

    const handleOutput = (data: Buffer, type: "log" | "error") => {
      data
        .toString()
        .split("\n")
        .filter(Boolean)
        .forEach((line) => onLine({ type, text: line }));
    };

    proc.stdout.on("data", (d) => handleOutput(d, "log"));
    proc.stderr.on("data", (d) => handleOutput(d, "log")); // CLIs often use stderr for progress

    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with code ${code}`));
    });

    proc.on("error", reject);
  });
}

export async function* runPipeline(): AsyncGenerator<LogLine> {
  const buildDir = path.join(WS_PROJECT_DIR, "build");
  const cfEnv = { CLOUDFLARE_API_TOKEN: CF_API_TOKEN, CLOUDFLARE_ACCOUNT_ID: CF_ACCOUNT_ID };

  const lines: LogLine[] = [];
  let resolveNext: (() => void) | null = null;

  const push = (line: LogLine) => {
    lines.push(line);
    resolveNext?.();
    resolveNext = null;
  };

  const wait = () =>
    new Promise<void>((r) => {
      if (lines.length > 0) r();
      else resolveNext = r;
    });

  let pipelineError: Error | null = null;

  (async () => {
    try {
      push({ type: "log", text: "▶ Step 1/3 — Syncing from Webstudio..." });
      await runCommand("webstudio", ["sync"], WS_PROJECT_DIR, {}, push);

      push({ type: "log", text: "▶ Step 2/3 — Building static site..." });
      await runCommand("webstudio", ["build", "--template", "ssg"], WS_PROJECT_DIR, {}, push);

      push({ type: "log", text: "▶ Step 3/3 — Deploying to Cloudflare Pages..." });

      let deployUrl = "";
      const captureUrl = (line: LogLine) => {
        // wrangler prints the URL like: "✨ Deployment complete! Take a peek over at https://..."
        const match = line.text.match(/https:\/\/[^\s]+\.pages\.dev/);
        if (match) deployUrl = match[0];
        push(line);
      };

      await runCommand(
        "wrangler",
        ["pages", "deploy", buildDir, "--project-name", CF_PROJECT_NAME, "--branch", "main"],
        WS_PROJECT_DIR,
        cfEnv,
        captureUrl
      );

      if (deployUrl) {
        push({ type: "url", text: deployUrl });
      }
      push({ type: "done", text: "Deployment complete." });
    } catch (err) {
      pipelineError = err instanceof Error ? err : new Error(String(err));
      push({ type: "error", text: pipelineError.message });
      push({ type: "done", text: "Pipeline failed." });
    }
  })();

  let idx = 0;
  while (true) {
    await wait();
    while (idx < lines.length) {
      yield lines[idx++];
    }
    if (lines.some((l) => l.type === "done")) break;
  }
}
