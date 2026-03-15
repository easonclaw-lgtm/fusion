#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

PROJECT_ROOT="${NVMOD_PROJECT_ROOT:-${REPO_ROOT}}"
DISCOVERY_INPUT_FILE=""
CONFIG_PATH=""
POLICY_FILE=""
PROFILES_FILE=""
CLI_PATH=""

usage() {
  cat <<'EOF'
Bootstrap the minimum useful artifact set for the Fusion local interface.

Required arguments:
  --discovery-input-file <path>   NVIDIA discovery snapshot/input file for registry build
  --config-path <path>            OpenClaw config path for runtime-context snapshot
  --policy-file <path>            Agent policy input JSON/JSON5 file
  --profiles-file <path>          Capability profiles JSON/JSON5 file

Optional arguments:
  --project-root <path>           Project root where outputs/ and audit/ live
  --cli-path <path>               Explicit OpenClaw CLI path for runtime-context snapshot
  --help                          Show this help

Notes:
  - This script uses the real Thin CLI entrypoint:
      npm exec tsx src/cli/index.ts ...
  - It does not run integration apply.
  - It does not execute arbitrary shell commands.
  - It can build:
      outputs/models.registry.latest.json
      outputs/runtime_context.latest.json
      outputs/agent_policies.latest.json
      outputs/openclaw.model_definitions.latest.json
  - To produce outputs/status.latest.json, the selected project root must
    already contain:
      outputs/promotion.latest.json
      outputs/routing.latest.json
EOF
}

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

log() {
  printf '\n[%s] %s\n' "bootstrap-interface" "$*"
}

print_artifact_summary() {
  local artifacts=(
    "outputs/models.registry.latest.json"
    "outputs/runtime_context.latest.json"
    "outputs/agent_policies.latest.json"
    "outputs/openclaw.model_definitions.latest.json"
    "outputs/status.latest.json"
    "outputs/promotion.latest.json"
    "outputs/routing.latest.json"
  )

  printf '\nArtifact summary for %s:\n' "${PROJECT_ROOT}"

  local artifact_path
  for artifact_path in "${artifacts[@]}"; do
    if [[ -f "${PROJECT_ROOT}/${artifact_path}" ]]; then
      printf '  [present] %s\n' "${artifact_path}"
    else
      printf '  [missing] %s\n' "${artifact_path}"
    fi
  done
}

require_file() {
  local label="$1"
  local path="$2"
  [[ -n "${path}" ]] || fail "${label} is required."
  [[ -f "${path}" ]] || fail "${label} not found: ${path}"
}

require_dir() {
  local label="$1"
  local path="$2"
  [[ -d "${path}" ]] || fail "${label} directory not found: ${path}"
}

run_cli() {
  local -a args=("$@")
  log "Running: npm exec tsx src/cli/index.ts ${args[*]}"
  (
    cd "${REPO_ROOT}"
    NVMOD_PROJECT_ROOT="${PROJECT_ROOT}" npm exec tsx src/cli/index.ts "${args[@]}"
  )
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project-root)
      [[ $# -ge 2 ]] || fail "--project-root requires a value."
      PROJECT_ROOT="$2"
      shift 2
      ;;
    --discovery-input-file)
      [[ $# -ge 2 ]] || fail "--discovery-input-file requires a value."
      DISCOVERY_INPUT_FILE="$2"
      shift 2
      ;;
    --config-path)
      [[ $# -ge 2 ]] || fail "--config-path requires a value."
      CONFIG_PATH="$2"
      shift 2
      ;;
    --policy-file)
      [[ $# -ge 2 ]] || fail "--policy-file requires a value."
      POLICY_FILE="$2"
      shift 2
      ;;
    --profiles-file)
      [[ $# -ge 2 ]] || fail "--profiles-file requires a value."
      PROFILES_FILE="$2"
      shift 2
      ;;
    --cli-path)
      [[ $# -ge 2 ]] || fail "--cli-path requires a value."
      CLI_PATH="$2"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      fail "Unknown argument: $1"
      ;;
  esac
done

require_dir "Project root" "${PROJECT_ROOT}"
PROJECT_ROOT="$(cd "${PROJECT_ROOT}" && pwd)"
require_file "Discovery input file" "${DISCOVERY_INPUT_FILE}"
require_file "Config path" "${CONFIG_PATH}"
require_file "Policy file" "${POLICY_FILE}"
require_file "Profiles file" "${PROFILES_FILE}"

if [[ -n "${CLI_PATH}" ]]; then
  require_file "CLI path" "${CLI_PATH}"
fi

log "Using project root: ${PROJECT_ROOT}"
log "Thin CLI entrypoint: ${REPO_ROOT}/src/cli/index.ts"

run_cli discovery-nvidia build --input-file "${DISCOVERY_INPUT_FILE}"

if [[ -n "${CLI_PATH}" ]]; then
  run_cli runtime-context snapshot --config-path "${CONFIG_PATH}" --cli-path "${CLI_PATH}"
else
  run_cli runtime-context snapshot --config-path "${CONFIG_PATH}"
fi

run_cli agent-policy build --policy-file "${POLICY_FILE}"
run_cli model-definitions build --profiles-file "${PROFILES_FILE}"

PROMOTION_ARTIFACT="${PROJECT_ROOT}/outputs/promotion.latest.json"
ROUTING_ARTIFACT="${PROJECT_ROOT}/outputs/routing.latest.json"

if [[ ! -f "${PROMOTION_ARTIFACT}" || ! -f "${ROUTING_ARTIFACT}" ]]; then
  printf '\n' >&2
  printf 'Bootstrap halted before integration plan.\n' >&2
  printf 'Produced artifacts:\n' >&2
  printf '  - outputs/models.registry.latest.json\n' >&2
  printf '  - outputs/runtime_context.latest.json\n' >&2
  printf '  - outputs/agent_policies.latest.json\n' >&2
  printf '  - outputs/openclaw.model_definitions.latest.json\n' >&2
  printf 'Missing prerequisite artifacts for outputs/status.latest.json:\n' >&2
  [[ -f "${PROMOTION_ARTIFACT}" ]] || printf '  - outputs/promotion.latest.json\n' >&2
  [[ -f "${ROUTING_ARTIFACT}" ]] || printf '  - outputs/routing.latest.json\n' >&2
  printf 'This script does not generate Promotion or Routing artifacts.\n' >&2
  print_artifact_summary >&2
  exit 2
fi

run_cli integration plan

log "Bootstrap complete."
print_artifact_summary
