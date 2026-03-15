import { startTransition, useEffect, useState } from "react";
import type {
  AdvisoryResponse,
  BootstrapActionResponse,
  BootstrapStateResponse,
  ArtifactDetailResponse,
  ArtifactInventoryEntry,
  ArtifactsResponse,
  AuditResponse,
  OverviewResponse,
  StatusResponse,
} from "../shared/contracts.js";
import type { EvaluationArtifact, WorkloadId } from "../../evaluation/types.js";
import type { PromotionArtifact } from "../../promotion/types.js";
import type { RoutingArtifact } from "../../routing/types.js";
import type { RuntimeIntegrationAction, RuntimeSwitchAction } from "../../runtime-integration/types.js";

type TabKey = "overview" | "artifacts" | "integration" | "audit" | "advisory";

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "artifacts", label: "Artifacts" },
  { key: "integration", label: "Integration" },
  { key: "audit", label: "Audit" },
  { key: "advisory", label: "Advisory" },
];

type AppData = {
  overview: OverviewResponse;
  artifacts: ArtifactsResponse;
  status: StatusResponse;
  integrationAudit: AuditResponse;
  switchAudit: AuditResponse;
  advisory: AdvisoryResponse;
  bootstrap: BootstrapStateResponse;
};

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) {
    let detail = `${path} failed with ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (typeof payload.error === "string") {
        detail = payload.error;
      }
    } catch {
      // ignore JSON parse fallback
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

async function postJson<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let detail = `${path} failed with ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (typeof body.error === "string") {
        detail = body.error;
      }
    } catch {
      // ignore JSON parse fallback
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

function formatTimestamp(value: string | null): string {
  if (!value) {
    return "n/a";
  }
  return new Date(value).toLocaleString();
}

function formatRelativeAge(value: string | null): string {
  if (!value) {
    return "n/a";
  }
  const deltaMs = Date.now() - Date.parse(value);
  if (!Number.isFinite(deltaMs)) {
    return "unknown age";
  }
  const minutes = Math.round(deltaMs / 60000);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function roleTone(role: ArtifactInventoryEntry["role"]): string {
  switch (role) {
    case "canonical":
      return "role-canonical";
    case "derived/operator-facing":
      return "role-derived";
    case "advisory-only":
      return "role-advisory";
    case "audit/history":
      return "role-audit";
    default:
      return "";
  }
}

function freshnessTone(freshness: ArtifactInventoryEntry["freshness"]): string {
  switch (freshness) {
    case "fresh":
      return "freshness-fresh";
    case "aging":
      return "freshness-aging";
    case "stale":
      return "freshness-stale";
    case "missing":
      return "freshness-missing";
    default:
      return "";
  }
}

function renderJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function formatWorkloadList(workloadIds: WorkloadId[] | undefined): string {
  if (!workloadIds || workloadIds.length === 0) {
    return "none";
  }
  return workloadIds.join(", ");
}

function renderCoverageDetail(selectedArtifactId: string, raw: unknown) {
  if (selectedArtifactId === "evaluation") {
    const artifact = raw as EvaluationArtifact;
    const rows = artifact.evaluations.slice(0, 8);
    return (
      <>
        <h3>Coverage summary</h3>
        <div className="stack-list">
          {rows.length === 0 ? <p className="subtle-note">No evaluation rows are present.</p> : rows.map((row) => (
            <article key={row.offering_id} className="timeline-card">
              <div className="timeline-head">
                <strong>{row.model_id}</strong>
                <span className="mono">{row.offering_id}</span>
              </div>
              <p><strong>Supported workloads</strong>: {formatWorkloadList(row.workload_coverage?.supported_workload_ids)}</p>
              <p><strong>Unknown workloads</strong>: {formatWorkloadList(row.workload_coverage?.unknown_workload_ids)}</p>
            </article>
          ))}
        </div>
      </>
    );
  }

  if (selectedArtifactId === "promotion") {
    const artifact = raw as PromotionArtifact;
    return (
      <>
        <h3>Coverage summary</h3>
        <div className="stack-list">
          {artifact.rows.length === 0 ? <p className="subtle-note">No promotion rows are present.</p> : artifact.rows.slice(0, 8).map((row) => (
            <article key={row.offering_id} className="timeline-card">
              <div className="timeline-head">
                <strong>{row.model_id}</strong>
                <span className={`badge ${row.assigned_pool === "active" ? "freshness-fresh" : row.assigned_pool === "backup" ? "freshness-aging" : "freshness-missing"}`}>
                  {row.assigned_pool}
                </span>
              </div>
              <p><strong>Supported workloads</strong>: {formatWorkloadList(row.workload_coverage?.supported_workload_ids)}</p>
              <p><strong>Unknown workloads</strong>: {formatWorkloadList(row.workload_coverage?.unknown_workload_ids)}</p>
              <p><strong>Score rows</strong>: {row.score_count}</p>
            </article>
          ))}
        </div>
      </>
    );
  }

  if (selectedArtifactId === "routing") {
    const artifact = raw as RoutingArtifact;
    return (
      <>
        <h3>Routing coverage</h3>
        <div className="stack-list">
          {artifact.decisions.length === 0 ? <p className="subtle-note">No routing decisions are present.</p> : artifact.decisions.slice(0, 8).map((decision) => (
            <article key={decision.decision_id} className="timeline-card">
              <div className="timeline-head">
                <strong>{decision.workload_id}</strong>
                <span className={`badge ${decision.selected_offering_id ? "freshness-fresh" : "freshness-missing"}`}>
                  {decision.selected_offering_id ? "selected" : "no selection"}
                </span>
              </div>
              <p><strong>Selected model</strong>: {decision.selected_model_id ?? "none"}</p>
              <p><strong>Reason codes</strong>: {decision.reason_codes.join(", ") || "none"}</p>
              {decision.coverage_summary ? (
                <p>
                  <strong>Coverage</strong>: active scored {decision.coverage_summary.active_scored_offering_count}/
                  {decision.coverage_summary.active_legal_offering_count}, backup scored {decision.coverage_summary.backup_scored_offering_count}/
                  {decision.coverage_summary.backup_legal_offering_count}
                </p>
              ) : null}
              {!decision.selected_offering_id && (decision.coverage_summary?.backup_scored_offering_count ?? 0) > 0 ? (
                <p className="subtle-note">
                  Backup coverage exists, but Routing does not fabricate a primary when active workload coverage is unknown.
                </p>
              ) : null}
            </article>
          ))}
        </div>
      </>
    );
  }

  return null;
}

function summarizeBinding(binding: { primary: string | null; fallbacks: string[] }): string {
  const primary = binding.primary ?? "none";
  const fallbacks = binding.fallbacks.length > 0 ? binding.fallbacks.join(", ") : "none";
  return `${primary} | fallbacks: ${fallbacks}`;
}

function metricCards(overview: OverviewResponse) {
  return [
    {
      label: "Artifacts Present",
      value: `${overview.artifactSummary.present}/${overview.artifactSummary.total}`,
      note: `${overview.artifactSummary.missing} missing`,
    },
    {
      label: "Integration Actions",
      value: overview.latestStatus ? String(overview.latestStatus.integrationActionCount) : "n/a",
      note: overview.latestStatus ? `${overview.latestStatus.switchActionCount} switch actions` : "no status artifact",
    },
    {
      label: "Known Agents",
      value: overview.latestStatus ? String(overview.latestStatus.knownAgentCount) : "n/a",
      note: overview.latestStatus ? `${overview.latestStatus.activeSessionCount} active sessions` : "from latest status",
    },
    {
      label: "Advisory",
      value: overview.advisory.present ? overview.advisory.runStatus ?? "present" : "absent",
      note: overview.advisory.present ? `${overview.advisory.disagreementCount ?? 0} disagreements` : "optional artifact",
    },
  ];
}

function findArtifact(artifacts: ArtifactInventoryEntry[], id: string): ArtifactInventoryEntry | null {
  return artifacts.find((artifact) => artifact.id === id) ?? null;
}

function deriveSuggestedBootstrapInputs(bootstrap: BootstrapStateResponse): Record<string, Record<string, string>> {
  return Object.fromEntries(
    bootstrap.actions.map((action) => [
      action.id,
      Object.fromEntries(
        action.requiredInputs
          .flatMap((input) => input.suggestedValue && input.suggestedValue.trim().length > 0
            ? [[input.id, input.suggestedValue] as const]
            : []),
      ),
    ]),
  );
}

function mergeBootstrapInputs(params: {
  current: Record<string, Record<string, string>>;
  suggested: Record<string, Record<string, string>>;
  replaceAll: boolean;
}): Record<string, Record<string, string>> {
  const next: Record<string, Record<string, string>> = {};
  const actionIds = new Set([...Object.keys(params.current), ...Object.keys(params.suggested)]);
  for (const actionId of actionIds) {
    const existing = params.replaceAll ? {} : (params.current[actionId] ?? {});
    const suggested = params.suggested[actionId] ?? {};
    const merged: Record<string, string> = { ...existing };
    for (const [inputId, suggestedValue] of Object.entries(suggested)) {
      if (params.replaceAll || !(merged[inputId]?.trim())) {
        merged[inputId] = suggestedValue;
      }
    }
    if (Object.keys(merged).length > 0) {
      next[actionId] = merged;
    }
  }
  return next;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>("status");
  const [selectedArtifactDetail, setSelectedArtifactDetail] = useState<ArtifactDetailResponse | null>(null);
  const [artifactDetailLoading, setArtifactDetailLoading] = useState(false);
  const [artifactDetailError, setArtifactDetailError] = useState<string | null>(null);
  const [bootstrapBusy, setBootstrapBusy] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [rootDraft, setRootDraft] = useState("");
  const [bootstrapInputs, setBootstrapInputs] = useState<Record<string, Record<string, string>>>({});
  const [bootstrapInputRoot, setBootstrapInputRoot] = useState<string | null>(null);

  async function loadInterfaceData() {
    setLoading(true);
    setError(null);
    try {
      const [overview, artifacts, status, integrationAudit, switchAudit, advisory, bootstrap] = await Promise.all([
        fetchJson<OverviewResponse>("/api/overview"),
        fetchJson<ArtifactsResponse>("/api/artifacts"),
        fetchJson<StatusResponse>("/api/status"),
        fetchJson<AuditResponse>("/api/audit/integration"),
        fetchJson<AuditResponse>("/api/audit/switch"),
        fetchJson<AdvisoryResponse>("/api/advisory"),
        fetchJson<BootstrapStateResponse>("/api/bootstrap"),
      ]);
      startTransition(() => {
        setData({ overview, artifacts, status, integrationAudit, switchAudit, advisory, bootstrap });
        setRootDraft(bootstrap.projectRoot);
        setSelectedArtifactId(status.artifact.present ? "status" : "runtime-context");
        setBootstrapInputs((current) =>
          mergeBootstrapInputs({
            current,
            suggested: deriveSuggestedBootstrapInputs(bootstrap),
            replaceAll: bootstrapInputRoot !== bootstrap.projectRoot,
          }));
        setBootstrapInputRoot(bootstrap.projectRoot);
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      await loadInterfaceData();
      if (cancelled) {
        return;
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadArtifactDetail() {
      setArtifactDetailLoading(true);
      setArtifactDetailError(null);
      try {
        const detail = await fetchJson<ArtifactDetailResponse>(`/api/artifacts/${encodeURIComponent(selectedArtifactId)}`);
        if (!cancelled) {
          setSelectedArtifactDetail(detail);
        }
      } catch (detailError) {
        if (!cancelled) {
          setArtifactDetailError(detailError instanceof Error ? detailError.message : String(detailError));
        }
      } finally {
        if (!cancelled) {
          setArtifactDetailLoading(false);
        }
      }
    }

    void loadArtifactDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedArtifactId]);

  function openArtifact(id: string) {
    startTransition(() => {
      setSelectedArtifactId(id);
      setActiveTab("artifacts");
    });
  }

  function updateBootstrapInput(actionId: string, inputId: string, value: string) {
    setBootstrapInputs((current) => ({
      ...current,
      [actionId]: {
        ...current[actionId],
        [inputId]: value,
      },
    }));
  }

  async function submitProjectRoot() {
    setBootstrapBusy(true);
    setBootstrapError(null);
    try {
      await postJson("/api/bootstrap/root", {
        projectRoot: rootDraft,
      });
      await loadInterfaceData();
    } catch (submitError) {
      setBootstrapError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setBootstrapBusy(false);
    }
  }

  async function runBootstrapAction(actionId: string) {
    setBootstrapBusy(true);
    setBootstrapError(null);
    try {
      await postJson<BootstrapActionResponse>(`/api/bootstrap/actions/${encodeURIComponent(actionId)}`, {
        inputs: bootstrapInputs[actionId] ?? {},
      });
      await loadInterfaceData();
    } catch (actionError) {
      setBootstrapError(actionError instanceof Error ? actionError.message : String(actionError));
    } finally {
      setBootstrapBusy(false);
    }
  }

  if (loading) {
    return <div className="shell"><div className="hero-card">Loading Fusion local interface...</div></div>;
  }

  if (error || !data) {
    return (
      <div className="shell">
        <div className="hero-card error-card">
          <h1>Fusion local interface failed to load</h1>
          <p>{error ?? "Unknown error"}</p>
          <p>Confirm the local server is running and the read-only artifact paths are available.</p>
        </div>
      </div>
    );
  }

  const integrationEntries = data.integrationAudit.recentEntries as RuntimeIntegrationAction[];
  const switchEntries = data.switchAudit.recentEntries as RuntimeSwitchAction[];
  const highlightedDrilldowns = ["promotion", "routing", "model-definitions"]
    .map((id) => findArtifact(data.artifacts.artifacts, id))
    .filter(Boolean) as ArtifactInventoryEntry[];
  const missingArtifacts = data.artifacts.artifacts.filter((artifact) => !artifact.present);

  return (
    <div className="shell">
      <header className="hero-card">
        <div className="hero-copy">
          <p className="eyebrow">Fusion v0.2 local inspector</p>
          <h1>Read-only interface over the current artifact chain</h1>
          <p className="hero-note">
            Canonical artifacts remain the machine boundary. Status is derived/operator-facing. Advisory output stays advisory-only.
          </p>
        </div>
        <div className="hero-meta">
          <div>
            <span className="meta-label">Project root</span>
            <span className="meta-value mono">{data.bootstrap.projectRoot}</span>
          </div>
          <div>
            <span className="meta-label">Runtime context</span>
            <span className="meta-value mono">{data.overview.currentRuntimeContextId ?? "n/a"}</span>
          </div>
        </div>
      </header>

      <nav className="tab-bar" aria-label="Interface sections">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            className={`tab-button${activeTab === tab.key ? " is-active" : ""}`}
            onClick={() => setActiveTab(tab.key)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" ? (
        <section className="view-grid">
          <div className="card card-span-2">
            <div className="card-header">
              <h2>Workspace bootstrap</h2>
              <span className="subtle-note">Fixed allowlist only. This feature prepares artifacts for inspection; it is not a control plane.</span>
            </div>
            <div className="bootstrap-grid">
              <div className="bootstrap-panel">
                <label className="input-block">
                  <span className="meta-label">Selected existing project root</span>
                  <input
                    className="text-input mono"
                    value={rootDraft}
                    onChange={(event) => setRootDraft(event.target.value)}
                    placeholder="/absolute/path/to/project-root"
                  />
                </label>
                <button className="primary-button" type="button" onClick={() => void submitProjectRoot()} disabled={bootstrapBusy}>
                  {bootstrapBusy ? "Working..." : "Use this root"}
                </button>
                <p className="subtle-note">
                  Current root validity: {data.bootstrap.rootValid ? "valid existing directory" : "invalid"}
                </p>
                {data.bootstrap.rootValidationError ? <p className="error-text">{data.bootstrap.rootValidationError}</p> : null}
                {bootstrapError ? <p className="error-text">{bootstrapError}</p> : null}
                <p className="subtle-note">
                  Missing known artifacts: {data.bootstrap.artifactMissingCount}
                </p>
              </div>

              <div className="bootstrap-panel">
                <h3>Bootstrap actions</h3>
                <div className="stack-list">
                  {data.bootstrap.actions.map((action) => {
                    const localInputs = bootstrapInputs[action.id] ?? {};
                    const missingRequiredInput = action.requiredInputs.some((input) => input.required && !(localInputs[input.id]?.trim()));
                    const canRun = data.bootstrap.rootValid && action.status !== "blocked" && !missingRequiredInput && !bootstrapBusy;
                    return (
                      <article key={action.id} className="action-card">
                        <div className="card-header">
                          <div>
                            <strong>{action.label}</strong>
                            <p className="subtle-note">{action.description}</p>
                          </div>
                          <span className={`badge ${action.status === "blocked" ? "freshness-missing" : action.status === "needs-input" ? "freshness-aging" : "freshness-fresh"}`}>
                            {action.status}
                          </span>
                        </div>
                        <p className="mono">{action.commandSummary}</p>
                        {action.requiredInputs.map((input) => (
                          <label className="input-block" key={input.id}>
                            <span className="meta-label">{input.label}</span>
                            <input
                              className="text-input mono"
                              value={localInputs[input.id] ?? ""}
                              onChange={(event) => updateBootstrapInput(action.id, input.id, event.target.value)}
                              placeholder={input.placeholder}
                            />
                            {input.suggestedValue ? (
                              <span className="subtle-note">Auto-filled from an existing known path for this root.</span>
                            ) : null}
                            <span className="subtle-note">{input.description}</span>
                          </label>
                        ))}
                        {action.prerequisiteArtifacts.length > 0 ? (
                          <p className="subtle-note">Prerequisites: {action.prerequisiteArtifacts.join(", ")}</p>
                        ) : null}
                        {action.blockedReason ? <p className="error-text">{action.blockedReason}</p> : null}
                        {!action.blockedReason && missingRequiredInput ? (
                          <p className="subtle-note">Provide the required explicit inputs to run this action.</p>
                        ) : null}
                        <button className="secondary-button" type="button" onClick={() => void runBootstrapAction(action.id)} disabled={!canRun}>
                          Run action
                        </button>
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bootstrap-log">
              <div className="card-header">
                <h3>Recent execution log</h3>
                <span className="subtle-note">Most recent first. Logs are in-memory for this server process only.</span>
              </div>
              {data.bootstrap.recentExecutions.length === 0 ? (
                <p className="subtle-note">No bootstrap actions have run yet.</p>
              ) : (
                <div className="timeline">
                  {data.bootstrap.recentExecutions.map((entry) => (
                    <article key={`${entry.startedAt}:${entry.actionId}`} className="timeline-card">
                      <div className="timeline-head">
                        <strong>{entry.label}</strong>
                        <span className={`badge ${entry.succeeded ? "freshness-fresh" : "freshness-missing"}`}>
                          {entry.succeeded ? "success" : `exit ${entry.exitCode}`}
                        </span>
                      </div>
                      <p className="mono">{entry.argv.join(" ")}</p>
                      <p className="subtle-note">{formatTimestamp(entry.startedAt)} → {formatTimestamp(entry.finishedAt)}</p>
                      {entry.stdout ? <pre className="json-block compact-block">{entry.stdout}</pre> : null}
                      {entry.stderr ? <pre className="json-block compact-block">{entry.stderr}</pre> : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="card card-span-2">
            <h2>System overview</h2>
            <div className="metric-grid">
              {metricCards(data.overview).map((metric) => (
                <article className="metric-card" key={metric.label}>
                  <span className="metric-label">{metric.label}</span>
                  <strong className="metric-value">{metric.value}</strong>
                  <span className="metric-note">{metric.note}</span>
                </article>
              ))}
            </div>
          </div>

          <div className="card">
            <h2>Artifact roles</h2>
            <ul className="stack-list">
              {data.overview.artifactSummary.byRole.map((roleSummary) => (
                <li key={roleSummary.role} className="summary-row">
                  <span className={`badge ${roleTone(roleSummary.role)}`}>{roleSummary.role}</span>
                  <span>{roleSummary.present}/{roleSummary.total} present</span>
                </li>
              ))}
            </ul>
            <p className="subtle-note">
              Missing now: {missingArtifacts.slice(0, 5).map((artifact) => artifact.label).join(", ") || "none"}
            </p>
          </div>

          <div className="card card-span-2">
            <div className="card-header">
              <h2>Highlighted artifact surfaces</h2>
              <span className="subtle-note">Heuristic freshness is based on generated time when available, otherwise file modification time.</span>
            </div>
            <div className="highlight-grid">
              {data.overview.highlightedArtifacts.map((artifact) => (
                <button key={artifact.id} className="highlight-card" onClick={() => openArtifact(artifact.id)} type="button">
                  <div className="highlight-head">
                    <span className={`badge ${roleTone(artifact.role)}`}>{artifact.role}</span>
                    <span className={`badge ${freshnessTone(artifact.freshness)}`}>{artifact.freshness}</span>
                  </div>
                  <strong>{artifact.label}</strong>
                  <p>{artifact.summary ?? artifact.description}</p>
                  <span className="mono">{artifact.relativePath}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <h2>Recent audit counts</h2>
            <ul className="stack-list">
              <li>
                <strong>Integration audit</strong>
                <span>{data.overview.recentAudits.integrationCount} records</span>
                <span className="subtle-note">{formatTimestamp(data.overview.recentAudits.latestIntegrationAt)}</span>
              </li>
              <li>
                <strong>Switch audit</strong>
                <span>{data.overview.recentAudits.switchCount} records</span>
                <span className="subtle-note">{formatTimestamp(data.overview.recentAudits.latestSwitchAt)}</span>
              </li>
            </ul>
          </div>
        </section>
      ) : null}

      {activeTab === "artifacts" ? (
        <section className="view-grid">
          <div className="card card-span-2">
            <div className="card-header">
              <h2>Artifact inventory</h2>
              <span className="subtle-note">Known files only. This interface does not discover or mutate beyond the fixed allowlist.</span>
            </div>
            <div className="inventory-table">
              {data.artifacts.artifacts.map((artifact) => (
                <button
                  key={artifact.id}
                  className={`inventory-row${selectedArtifactId === artifact.id ? " is-selected" : ""}`}
                  onClick={() => setSelectedArtifactId(artifact.id)}
                  type="button"
                >
                  <div className="inventory-main">
                    <strong>{artifact.label}</strong>
                    <span className="mono">{artifact.relativePath}</span>
                  </div>
                  <div className="inventory-meta">
                    <span className={`badge ${roleTone(artifact.role)}`}>{artifact.role}</span>
                    <span className={`badge ${freshnessTone(artifact.freshness)}`}>{artifact.freshness}</span>
                    <span>{artifact.present ? formatRelativeAge(artifact.generatedAt ?? artifact.modifiedAt) : "missing"}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>Artifact detail</h2>
              {artifactDetailLoading ? <span className="subtle-note">Loading detail...</span> : null}
            </div>
            {artifactDetailError ? <p className="error-text">{artifactDetailError}</p> : null}
            {selectedArtifactDetail ? (
              <>
                <div className="detail-meta">
                  <span className={`badge ${roleTone(selectedArtifactDetail.artifact.role)}`}>{selectedArtifactDetail.artifact.role}</span>
                  <span className={`badge ${freshnessTone(selectedArtifactDetail.artifact.freshness)}`}>{selectedArtifactDetail.artifact.freshness}</span>
                </div>
                <p>{selectedArtifactDetail.artifact.description}</p>
                <dl className="detail-list">
                  <div>
                    <dt>Audience</dt>
                    <dd>{selectedArtifactDetail.artifact.audience}</dd>
                  </div>
                  <div>
                    <dt>Path</dt>
                    <dd className="mono">{selectedArtifactDetail.artifact.absolutePath}</dd>
                  </div>
                  <div>
                    <dt>Summary</dt>
                    <dd>{selectedArtifactDetail.artifact.summary ?? "n/a"}</dd>
                  </div>
                  <div>
                    <dt>Identity</dt>
                    <dd className="mono">{selectedArtifactDetail.artifact.identity ?? "n/a"}</dd>
                  </div>
                </dl>
                <div className="mini-columns">
                  <div>
                    <h3>Intended consumers</h3>
                    <ul className="stack-list compact">
                      {selectedArtifactDetail.artifact.intendedConsumers.map((consumer) => (
                        <li key={consumer}>{consumer}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3>Key non-responsibilities</h3>
                    <ul className="stack-list compact">
                      {selectedArtifactDetail.artifact.nonResponsibilities.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                {selectedArtifactDetail.artifact.error ? <p className="error-text">{selectedArtifactDetail.artifact.error}</p> : null}
                {selectedArtifactDetail.raw ? (
                  <>
                    {renderCoverageDetail(selectedArtifactId, selectedArtifactDetail.raw)}
                    <h3>Raw JSON</h3>
                    <pre className="json-block">{renderJson(selectedArtifactDetail.raw)}</pre>
                  </>
                ) : null}
                {selectedArtifactDetail.recentEntries.length > 0 ? (
                  <>
                    <h3>Recent entries</h3>
                    <pre className="json-block">{renderJson(selectedArtifactDetail.recentEntries)}</pre>
                  </>
                ) : null}
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {activeTab === "integration" ? (
        <section className="view-grid">
          <div className="card card-span-2">
            <div className="card-header">
              <h2>Integration / status</h2>
              <span className="subtle-note">Derived/operator-facing. Do not treat this as canonical machine state.</span>
            </div>
            {data.status.status ? (
              <>
                <div className="metric-grid">
                  <article className="metric-card">
                    <span className="metric-label">Registration</span>
                    <strong className="metric-value">{data.status.status.registration.desired_model_ids.length}</strong>
                    <span className="metric-note">{data.status.status.registration.to_register.length} to register</span>
                  </article>
                  <article className="metric-card">
                    <span className="metric-label">Defaults</span>
                    <strong className="metric-value">{data.status.status.defaults.in_sync ? "In sync" : "Drift"}</strong>
                    <span className="metric-note">{data.status.status.defaults.workload_profile}</span>
                  </article>
                  <article className="metric-card">
                    <span className="metric-label">Agents</span>
                    <strong className="metric-value">{data.status.status.agents.length}</strong>
                    <span className="metric-note">{data.status.status.summary.known_agent_count} known to status</span>
                  </article>
                  <article className="metric-card">
                    <span className="metric-label">Sessions</span>
                    <strong className="metric-value">{data.status.status.sessions.filter((session) => session.requires_switch).length}</strong>
                    <span className="metric-note">require switch</span>
                  </article>
                </div>

                <div className="status-grid">
                  <article className="status-panel">
                    <h3>Registration</h3>
                    <p><strong>Current</strong>: {data.status.status.registration.current_model_ids.join(", ") || "none"}</p>
                    <p><strong>Desired</strong>: {data.status.status.registration.desired_model_ids.join(", ") || "none"}</p>
                    <p><strong>To register</strong>: {data.status.status.registration.to_register.join(", ") || "none"}</p>
                    <p><strong>To unregister</strong>: {data.status.status.registration.to_unregister.join(", ") || "none"}</p>
                  </article>
                  <article className="status-panel">
                    <h3>Default binding</h3>
                    <p><strong>Current</strong>: {summarizeBinding(data.status.status.defaults.current)}</p>
                    <p><strong>Desired</strong>: {summarizeBinding(data.status.status.defaults.desired)}</p>
                    <p><strong>Policy advisories</strong>: {data.status.status.defaults.policy_advisories.join(", ") || "none"}</p>
                  </article>
                </div>

                <div className="card-subsection">
                  <h3>Per-agent summary</h3>
                  <div className="agent-grid">
                    {data.status.status.agents.map((agent) => (
                      <article key={agent.agent_id} className="agent-card">
                        <div className="agent-head">
                          <strong>{agent.agent_id}</strong>
                          <span className={`badge ${agent.in_sync ? "freshness-fresh" : "freshness-aging"}`}>
                            {agent.in_sync ? "in sync" : "drift"}
                          </span>
                        </div>
                        <p><strong>Workload</strong>: {agent.workload_profile}</p>
                        <p><strong>Current</strong>: {summarizeBinding(agent.current)}</p>
                        <p><strong>Desired</strong>: {summarizeBinding(agent.desired)}</p>
                        <p><strong>Allowed providers</strong>: {agent.allowed_providers.join(", ") || "any"}</p>
                        <p><strong>Advisories</strong>: {agent.policy_advisories.join(", ") || "none"}</p>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="card-subsection">
                  <h3>Session switch summary</h3>
                  <div className="session-list">
                    {data.status.status.sessions.length === 0 ? (
                      <p className="subtle-note">No active sessions in the latest status artifact.</p>
                    ) : (
                      data.status.status.sessions.map((session) => (
                        <article key={session.session_id} className="session-card">
                          <strong>{session.agent_id}</strong>
                          <span className="mono">{session.session_key}</span>
                          <span>{session.current_model} → {session.desired_model ?? "none"}</span>
                          <span className={`badge ${session.requires_switch ? "freshness-aging" : "freshness-fresh"}`}>
                            {session.requires_switch ? "switch required" : "in sync"}
                          </span>
                        </article>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <p className="subtle-note">No status artifact is currently available.</p>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h2>Upstream decision drill-down</h2>
              <span className="subtle-note">These are canonical upstream inputs, not alternate status authority.</span>
            </div>
            <div className="stack-list">
              {highlightedDrilldowns.map((artifact) => (
                <button key={artifact.id} className="drilldown-button" onClick={() => openArtifact(artifact.id)} type="button">
                  <span className={`badge ${roleTone(artifact.role)}`}>{artifact.role}</span>
                  <strong>{artifact.label}</strong>
                  <span>{artifact.summary ?? artifact.description}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {activeTab === "audit" ? (
        <section className="view-grid">
          <div className="card">
            <div className="card-header">
              <h2>Integration audit</h2>
              <span className="subtle-note">{data.integrationAudit.totalEntryCount} total records</span>
            </div>
            <div className="timeline">
              {data.integrationAudit.recentEntries.length === 0 ? (
                <p className="subtle-note">No integration audit entries available.</p>
              ) : (
                integrationEntries.map((entry) => (
                  <article key={entry.action_id} className="timeline-card">
                    <div className="timeline-head">
                      <strong>{entry.action_type}</strong>
                      <span className="mono">{entry.target_id}</span>
                    </div>
                    <span className="subtle-note">{formatTimestamp(entry.created_at)}</span>
                    <p><strong>Reasons</strong>: {entry.reason_codes.join(", ")}</p>
                    <pre className="json-block compact-block">{renderJson({ before: entry.before, after: entry.after })}</pre>
                  </article>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>Switch audit</h2>
              <span className="subtle-note">{data.switchAudit.totalEntryCount} total records</span>
            </div>
            <div className="timeline">
              {data.switchAudit.recentEntries.length === 0 ? (
                <p className="subtle-note">No switch audit entries available.</p>
              ) : (
                switchEntries.map((entry) => (
                  <article key={entry.action_id} className="timeline-card">
                    <div className="timeline-head">
                      <strong>{entry.agent_id}</strong>
                      <span className="mono">{entry.session_key}</span>
                    </div>
                    <span className="subtle-note">{formatTimestamp(entry.created_at)}</span>
                    <p>{entry.from_model_id} → {entry.to_model_id}</p>
                    <p><strong>Reasons</strong>: {entry.reason_codes.join(", ")}</p>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      ) : null}

      {activeTab === "advisory" ? (
        <section className="view-grid">
          <div className="card card-span-2 advisory-card">
            <div className="card-header">
              <h2>AI advisory panel</h2>
              <span className="subtle-note">Advisory-only. This is not part of the canonical control-artifact chain.</span>
            </div>
            {data.advisory.advisory ? (
              <>
                <div className="metric-grid">
                  <article className="metric-card">
                    <span className="metric-label">Run status</span>
                    <strong className="metric-value">{data.advisory.advisory.run_status}</strong>
                    <span className="metric-note">{data.advisory.advisory.runtime_mode}</span>
                  </article>
                  <article className="metric-card">
                    <span className="metric-label">Selected rows</span>
                    <strong className="metric-value">{data.advisory.advisory.input_summary.selected_row_count}</strong>
                    <span className="metric-note">{data.advisory.advisory.summary.advised_count} advised</span>
                  </article>
                  <article className="metric-card">
                    <span className="metric-label">Disagreements</span>
                    <strong className="metric-value">{data.advisory.advisory.summary.disagreement_count}</strong>
                    <span className="metric-note">{data.advisory.advisory.summary.high_confidence_disagreement_count} high confidence</span>
                  </article>
                </div>
                <div className="advisory-table">
                  {data.advisory.advisory.rows.slice(0, 12).map((row) => (
                    <article key={row.advisory_id} className="advisory-row">
                      <div className="timeline-head">
                        <strong>{row.model_id}</strong>
                        <span className={`badge ${row.row_status === "advised" ? "freshness-fresh" : "freshness-aging"}`}>
                          {row.row_status}
                        </span>
                      </div>
                      <p><strong>Current deterministic input</strong>: {row.current_state.deterministic_input_type ?? "unknown"}</p>
                      <p><strong>AI recommended input</strong>: {row.ai_assessment.recommended_input_type ?? "unknown"}</p>
                      <p><strong>Recommended action</strong>: {row.recommended_action}</p>
                      <p><strong>Disagreement fields</strong>: {row.disagreement_fields.join(", ") || "none"}</p>
                      <p><strong>Explanation</strong>: {row.ai_assessment.explanation ?? "none"}</p>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <p className="subtle-note">No advisory artifact is currently present. This is a valid system state.</p>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
