import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const execFileAsync = promisify(execFile);

const SessionEntrySchema = z.object({
  sessionId: z.string().min(1),
  key: z.string().min(1),
  agentId: z.string().min(1),
  model: z.string().min(1),
  modelProvider: z.string().optional(),
  providerOverride: z.string().optional(),
  modelOverride: z.string().optional(),
});

const SessionsPayloadSchema = z.object({
  sessions: z.array(SessionEntrySchema),
});

const AgentEntrySchema = z.object({
  id: z.string().min(1),
  agentDir: z.string().min(1).optional(),
});

const AgentsPayloadSchema = z.array(AgentEntrySchema);

export type OpenClawSessionState = {
  agentId: string;
  sessionId: string;
  sessionKey: string;
  model: string;
  modelProvider?: string;
};

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function resolveOpenClawCliPath(explicitPath?: string): Promise<string | null> {
  const candidates = new Set<string>();
  if (explicitPath?.trim()) {
    candidates.add(explicitPath.trim());
  }

  const pathEntries = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  for (const entry of pathEntries) {
    candidates.add(join(entry, "openclaw"));
  }

  candidates.add(join(homedir(), ".local", "bin", "openclaw"));
  candidates.add("/usr/local/bin/openclaw");
  candidates.add("/opt/homebrew/bin/openclaw");

  for (const candidate of candidates) {
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function loadOpenClawSessions(params?: {
  cliPath?: string;
}): Promise<OpenClawSessionState[]> {
  const cliPath = await resolveOpenClawCliPath(params?.cliPath);
  if (!cliPath) {
    return [];
  }
  const { stdout } = await execFileAsync(cliPath, ["sessions", "--all-agents", "--json"]);
  const parsed = SessionsPayloadSchema.parse(JSON.parse(stdout));
  return parsed.sessions.map((session) => {
    const resolvedProvider = session.providerOverride?.trim() || session.modelProvider?.trim();
    const resolvedModel = session.modelOverride?.trim()
      ? resolvedProvider
        ? `${resolvedProvider}/${session.modelOverride.trim()}`
        : session.modelOverride.trim()
      : session.model;
    return {
      agentId: session.agentId,
      sessionId: session.sessionId,
      sessionKey: session.key,
      model: resolvedModel,
      modelProvider: resolvedProvider,
    };
  });
}

export async function loadOpenClawAgents(params?: {
  cliPath?: string;
}): Promise<Array<{ agentId: string; agentDir?: string }>> {
  const cliPath = await resolveOpenClawCliPath(params?.cliPath);
  if (!cliPath) {
    return [];
  }
  const { stdout } = await execFileAsync(cliPath, ["agents", "list", "--json"]);
  const parsed = AgentsPayloadSchema.parse(JSON.parse(stdout));
  return parsed.map((entry) => ({
    agentId: entry.id,
    agentDir: entry.agentDir,
  }));
}

function isHistoricalRunSession(sessionKey: string): boolean {
  return sessionKey.includes(":run:");
}

export function filterSwitchableSessions(
  sessions: OpenClawSessionState[],
): OpenClawSessionState[] {
  return sessions.filter((session) => !isHistoricalRunSession(session.sessionKey));
}
