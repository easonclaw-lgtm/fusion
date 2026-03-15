import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { access, readFile } from "node:fs/promises";
import { dirname, extname, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getBootstrapState,
  getSelectedProjectRoot,
  runBootstrapAction,
  setBootstrapProjectRoot,
} from "./bootstrap.js";
import {
  readAdvisoryResponse,
  readArtifactDetail,
  readArtifactsResponse,
  readAuditResponse,
  readOverviewResponse,
  readStatusResponse,
} from "./shared/server-data.js";

const host = process.env.FUSION_INTERFACE_HOST ?? "127.0.0.1";
const port = Number(process.env.FUSION_INTERFACE_PORT ?? "4174");
const currentFilePath = fileURLToPath(import.meta.url);
const currentDirPath = dirname(currentFilePath);
const staticRoot = resolve(currentDirPath, "..", "..", "dist", "local-interface");

const mimeTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response: ServerResponse, statusCode: number, payload: unknown): void {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function sendText(response: ServerResponse, statusCode: number, message: string): void {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end(`${message}\n`);
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (raw.length === 0) {
    return {};
  }
  return JSON.parse(raw) as unknown;
}

async function serveStaticAsset(pathname: string, response: ServerResponse): Promise<boolean> {
  const requestedPath = pathname === "/" ? "/index.html" : pathname;
  const normalizedPath = normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const resolvedPath = resolve(staticRoot, `.${normalizedPath}`);
  if (!resolvedPath.startsWith(staticRoot)) {
    sendText(response, 403, "Forbidden");
    return true;
  }

  try {
    await access(resolvedPath);
    const content = await readFile(resolvedPath);
    response.statusCode = 200;
    response.setHeader("Content-Type", mimeTypes[extname(resolvedPath)] ?? "application/octet-stream");
    response.end(content);
    return true;
  } catch {
    if (pathname !== "/" && !pathname.startsWith("/assets/")) {
      return false;
    }
    if (pathname.startsWith("/assets/")) {
      sendText(response, 404, "Asset not found");
      return true;
    }
    sendText(
      response,
      503,
      "Local interface assets are missing. Run `npm run build:interface` before `npm run interface`.",
    );
    return true;
  }
}

async function handleGetApiRoute(pathname: string, response: ServerResponse): Promise<boolean> {
  const projectRoot = getSelectedProjectRoot();
  if (pathname === "/api/overview") {
    sendJson(response, 200, await readOverviewResponse(projectRoot));
    return true;
  }
  if (pathname === "/api/artifacts") {
    sendJson(response, 200, await readArtifactsResponse(projectRoot));
    return true;
  }
  if (pathname === "/api/status") {
    sendJson(response, 200, await readStatusResponse(projectRoot));
    return true;
  }
  if (pathname === "/api/audit/integration") {
    sendJson(response, 200, await readAuditResponse("integration", projectRoot));
    return true;
  }
  if (pathname === "/api/audit/switch") {
    sendJson(response, 200, await readAuditResponse("switch", projectRoot));
    return true;
  }
  if (pathname === "/api/advisory") {
    sendJson(response, 200, await readAdvisoryResponse(projectRoot));
    return true;
  }
  if (pathname === "/api/bootstrap") {
    sendJson(response, 200, await getBootstrapState());
    return true;
  }

  const artifactMatch = pathname.match(/^\/api\/artifacts\/([^/]+)$/);
  if (artifactMatch) {
    sendJson(response, 200, await readArtifactDetail(decodeURIComponent(artifactMatch[1] ?? ""), projectRoot));
    return true;
  }

  return false;
}

async function handlePostApiRoute(pathname: string, request: IncomingMessage, response: ServerResponse): Promise<boolean> {
  if (pathname === "/api/bootstrap/root") {
    try {
      const body = (await readJsonBody(request)) as { projectRoot?: unknown };
      if (typeof body.projectRoot !== "string" || body.projectRoot.trim().length === 0) {
        sendJson(response, 400, { error: "projectRoot is required." });
        return true;
      }
      sendJson(response, 200, await setBootstrapProjectRoot(body.projectRoot));
    } catch (error) {
      sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  const actionMatch = pathname.match(/^\/api\/bootstrap\/actions\/([^/]+)$/);
  if (actionMatch) {
    try {
      const body = (await readJsonBody(request)) as { inputs?: Record<string, string | undefined> };
      sendJson(response, 200, await runBootstrapAction(decodeURIComponent(actionMatch[1] ?? ""), {
        inputs: body.inputs,
      }));
    } catch (error) {
      sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  return false;
}

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "GET") {
        const handled = await handleGetApiRoute(url.pathname, response);
        if (!handled) {
          sendText(response, 404, "Unknown local interface endpoint");
        }
        return;
      }
      if (request.method === "POST") {
        const handled = await handlePostApiRoute(url.pathname, request, response);
        if (!handled) {
          sendText(response, 404, "Unknown local interface endpoint");
        }
        return;
      }
      sendText(response, 405, "Method Not Allowed");
      return;
    }

    if (request.method !== "GET") {
      sendText(response, 405, "Method Not Allowed");
      return;
    }

    const served = await serveStaticAsset(url.pathname, response);
    if (!served) {
      await serveStaticAsset("/", response);
    }
  } catch (error) {
    sendJson(response, 500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

createServer((request, response) => {
  void handleRequest(request, response);
}).listen(port, host, () => {
  process.stdout.write(`Fusion local interface listening on http://${host}:${port}\n`);
});
