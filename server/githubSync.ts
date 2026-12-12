import crypto from "crypto";
import express, { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, "..");

const GITHUB_API_BASE = "https://api.github.com";
const USER_AGENT = "Kroma-Vault-AIStudio-GitHub-Sync";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;
const EXCHANGE_CODE_TTL_MS = 2 * 60 * 1000;

export interface GitHubUserSummary {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

interface GitHubSession {
  accessToken: string;
  user: GitHubUserSummary;
  scopes: string[];
  authMethod: "oauth" | "token";
  createdAt: number;
}

interface OneTimeExchange {
  sessionToken: string;
  user: GitHubUserSummary;
  scopes: string[];
  expiresAt: number;
}

interface OAuthStateEntry {
  createdAt: number;
  status: "pending" | "complete" | "error";
  exchangeCode?: string;
  error?: string;
}

const sessions = new Map<string, GitHubSession>();
const oauthStates = new Map<string, OAuthStateEntry>();
const oneTimeCodes = new Map<string, OneTimeExchange>();

const SLUG_RE = /^[A-Za-z0-9_.-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9._/-]{1,100}$/;
const WORKFLOW_ID_RE = /^[A-Za-z0-9._-]{1,120}$/;

const EXCLUDED_DIRS = new Set([
  ".git",
  ".gradle",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".aistudio",
  "dev-dist",
]);

function pruneExpiredMaps(): void {
  const now = Date.now();
  for (const [k, s] of sessions.entries()) {
    if (now - s.createdAt > SESSION_TTL_MS) {
      sessions.delete(k);
    }
  }
  for (const [k, entry] of oauthStates.entries()) {
    if (now - entry.createdAt > STATE_TTL_MS) {
      oauthStates.delete(k);
    }
  }
  for (const [k, ex] of oneTimeCodes.entries()) {
    if (now > ex.expiresAt) {
      oneTimeCodes.delete(k);
    }
  }
}

function getAppBaseUrl(req: Request): string {
  const envAppUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envAppUrl && /^https?:\/\//i.test(envAppUrl)) {
    return envAppUrl;
  }
  const forwardedProto = (req.get("x-forwarded-proto") || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = (req.get("x-forwarded-host") || req.get("host") || "localhost:3000")
    .split(",")[0]
    .trim();
  return `${forwardedProto}://${host}`;
}

function isOAuthConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() &&
      process.env.GITHUB_CLIENT_SECRET?.trim()
  );
}

function validateSlug(value: unknown, label: string): string {
  if (typeof value !== "string" || !SLUG_RE.test(value) || value === "." || value === "..") {
    throw new Error(`Invalid ${label}.`);
  }
  return value;
}

function validateBranch(value: unknown): string {
  if (
    typeof value !== "string" ||
    !BRANCH_RE.test(value) ||
    value.includes("..") ||
    value.startsWith("/") ||
    value.endsWith("/")
  ) {
    throw new Error("Invalid branch name.");
  }
  return value;
}

function validateWorkflowFilePath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith(".github/workflows/") ||
    value.includes("..") ||
    value.includes("\\") ||
    !/^\.github\/workflows\/[A-Za-z0-9._-]+\.(ya?ml)$/i.test(value)
  ) {
    throw new Error("Invalid workflow file path.");
  }
  return value;
}

function extractBearerToken(req: Request): string | null {
  const header = req.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}

interface AuthedRequest extends Request {
  ghSession?: GitHubSession;
  ghSessionToken?: string;
}

function requireGitHubAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  pruneExpiredMaps();
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Connect your GitHub account first." });
    return;
  }
  const session = sessions.get(token);
  if (!session) {
    res.status(401).json({ error: "GitHub session expired. Please reconnect." });
    return;
  }
  req.ghSession = session;
  req.ghSessionToken = token;
  next();
}

async function ghFetch(
  accessToken: string,
  apiPath: string,
  init: RequestInit = {}
): Promise<globalThis.Response> {
  const url = apiPath.startsWith("https://")
    ? apiPath
    : `${GITHUB_API_BASE}${apiPath}`;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("Accept", "application/vnd.github+json");
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  headers.set("User-Agent", USER_AGENT);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(url, { ...init, headers });
}

async function readGitHubError(resp: globalThis.Response): Promise<string> {
  try {
    const data = (await resp.json()) as { message?: string };
    return data.message || `GitHub API returned status ${resp.status}`;
  } catch {
    return `GitHub API returned status ${resp.status}`;
  }
}

interface WorkspaceFileEntry {
  path: string;
  sizeBytes: number;
  absolutePath: string;
}

function collectWorkspaceFiles(): WorkspaceFileEntry[] {
  const results: WorkspaceFileEntry[] = [];

  function walk(currentDir: string, relPrefix: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;

      const resolved = path.resolve(currentDir, entry.name);
      if (!resolved.startsWith(APP_ROOT + path.sep)) {
        continue;
      }

      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        if (relPath === "android/app/src/main/assets") continue;
        if (relPath === "public/assets/aistudio") continue;
        walk(resolved, relPath);
      } else if (entry.isFile()) {
        if (entry.name === ".DS_Store" || entry.name.endsWith(".log")) continue;
        if (entry.name.startsWith(".env") && entry.name !== ".env.example") continue;
        const stat = fs.statSync(resolved);
        // Skip unexpectedly huge single files (>15MB) for GitHub blob safety
        if (stat.size > 15 * 1024 * 1024) continue;
        results.push({
          path: relPath,
          sizeBytes: stat.size,
          absolutePath: resolved,
        });
      }
    }
  }

  walk(APP_ROOT, "");
  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}

async function fetchGitHubUser(accessToken: string): Promise<{
  user: GitHubUserSummary;
  scopes: string[];
}> {
  const resp = await ghFetch(accessToken, "/user");
  if (!resp.ok) {
    const msg = await readGitHubError(resp);
    throw new Error(msg);
  }
  const scopesHeader = resp.headers.get("x-oauth-scopes") || "";
  const scopes = scopesHeader
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const raw = (await resp.json()) as {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  };
  return {
    user: {
      login: raw.login,
      name: raw.name,
      avatar_url: raw.avatar_url,
      html_url: raw.html_url,
    },
    scopes,
  };
}

async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const res = await Promise.all(chunk.map(fn));
    out.push(...res);
  }
  return out;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function mountGitHubRoutes(app: express.Application): void {
  // Callback route registered at top level for OAuth popup (supports trailing slash variation)
  app.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
    pruneExpiredMaps();
    const { code, state, error, error_description } = req.query as Record<
      string,
      string | undefined
    >;

    if (error) {
      const errMsg = error_description || error;
      if (state && oauthStates.has(state)) {
        oauthStates.set(state, {
          createdAt: oauthStates.get(state)!.createdAt,
          status: "error",
          error: errMsg,
        });
      }
      res.status(400).send(`
        <!doctype html>
        <html><body style="font-family:sans-serif;background:#0b0c0f;color:#f3f4f6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
          <div style="max-width:420px;text-align:center;">
            <h3>GitHub Authorization Cancelled</h3>
            <p style="color:#9ca3af;">${escapeHtml(errMsg)}</p>
            <p style="color:#9ca3af;font-size:13px;">You can close this window and return to Kroma Vault.</p>
          </div>
          <script>
            (function() {
              var msg = { type: 'GITHUB_OAUTH_ERROR', error: ${JSON.stringify(errMsg)} };
              try {
                var bc = new BroadcastChannel('kroma_github_oauth');
                bc.postMessage(msg);
                bc.close();
              } catch (e) {}
              if (window.opener) {
                try { window.opener.postMessage(msg, '*'); } catch (e) {}
                window.close();
              }
            })();
          </script>
        </body></html>
      `);
      return;
    }

    const stateEntry = state ? oauthStates.get(state) : undefined;
    if (!code || !state || !stateEntry || stateEntry.status !== "pending") {
      res.status(400).send(`
        <!doctype html>
        <html><body style="font-family:sans-serif;background:#0b0c0f;color:#f3f4f6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
          <div style="max-width:420px;text-align:center;">
            <h3>Invalid or expired OAuth state</h3>
            <p style="color:#9ca3af;">Please close this window and click Continue with GitHub OAuth again.</p>
          </div>
        </body></html>
      `);
      return;
    }

    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      res.status(500).send("GitHub OAuth credentials are not configured on the server.");
      return;
    }

    try {
      const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
      const tokenResp = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });

      const tokenJson = (await tokenResp.json()) as {
        access_token?: string;
        scope?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenJson.access_token) {
        throw new Error(
          tokenJson.error_description || tokenJson.error || "OAuth token exchange failed"
        );
      }

      const { user, scopes } = await fetchGitHubUser(tokenJson.access_token);
      const effectiveScopes =
        scopes.length > 0
          ? scopes
          : (tokenJson.scope || "")
              .split(/[,\s]+/)
              .map((s) => s.trim())
              .filter(Boolean);

      const sessionToken = crypto.randomBytes(32).toString("hex");
      sessions.set(sessionToken, {
        accessToken: tokenJson.access_token,
        user,
        scopes: effectiveScopes,
        authMethod: "oauth",
        createdAt: Date.now(),
      });

      const exchangeCode = crypto.randomBytes(24).toString("hex");
      oneTimeCodes.set(exchangeCode, {
        sessionToken,
        user,
        scopes: effectiveScopes,
        expiresAt: Date.now() + EXCHANGE_CODE_TTL_MS,
      });

      oauthStates.set(state, {
        createdAt: stateEntry.createdAt,
        status: "complete",
        exchangeCode,
      });

      res.send(`
        <!doctype html>
        <html>
          <body style="font-family:sans-serif;background:#0b0c0f;color:#f3f4f6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
            <div style="max-width:420px;text-align:center;border:1px solid rgba(255,255,255,0.12);background:#111216;border-radius:16px;padding:28px;">
              <h2 style="margin:0 0 8px;">Connected as @${escapeHtml(user.login)}</h2>
              <p style="margin:0 0 18px;color:#9ca3af;font-size:14px;">GitHub authorization succeeded. Return to your Kroma Vault tab in AI Studio — you can safely close this window.</p>
              <button onclick="window.close()" style="background:#2563EB;color:#fff;border:none;border-radius:10px;padding:10px 18px;font-size:13px;font-weight:600;cursor:pointer;">Close Window</button>
            </div>
            <script>
              (function() {
                var msg = { type: 'GITHUB_OAUTH_SUCCESS', exchangeCode: ${JSON.stringify(exchangeCode)} };
                try {
                  var bc = new BroadcastChannel('kroma_github_oauth');
                  bc.postMessage(msg);
                  bc.close();
                } catch (e) {}
                if (window.opener) {
                  try { window.opener.postMessage(msg, '*'); } catch (e) {}
                  setTimeout(function() { try { window.close(); } catch (e) {} }, 150);
                }
              })();
            </script>
          </body>
        </html>
      `);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "OAuth error";
      oauthStates.set(state, {
        createdAt: stateEntry.createdAt,
        status: "error",
        error: msg,
      });
      res.status(500).send(`
        <!doctype html>
        <html><body style="font-family:sans-serif;background:#0b0c0f;color:#f3f4f6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
          <div style="max-width:420px;text-align:center;">
            <h3>GitHub Connection Failed</h3>
            <p style="color:#f87171;">${escapeHtml(msg)}</p>
            <p style="color:#9ca3af;font-size:13px;">Close this window and try again in Kroma Vault.</p>
          </div>
          <script>
            (function() {
              var msg = { type: 'GITHUB_OAUTH_ERROR', error: ${JSON.stringify(msg)} };
              try {
                var bc = new BroadcastChannel('kroma_github_oauth');
                bc.postMessage(msg);
                bc.close();
              } catch (e) {}
              if (window.opener) {
                try { window.opener.postMessage(msg, '*'); } catch (e) {}
              }
            })();
          </script>
        </body></html>
      `);
    }
  });

  // Public GitHub config metadata (no secrets)
  app.get("/api/github/config", (req, res) => {
    const appUrl = getAppBaseUrl(req);
    const files = collectWorkspaceFiles();
    res.json({
      oauthConfigured: isOAuthConfigured(),
      appUrl,
      callbackUrl: `${appUrl}/auth/callback`,
      workspaceFileCount: files.length,
    });
  });

  // Construct GitHub OAuth authorize URL for popup
  app.get("/api/github/auth/url", (req, res) => {
    pruneExpiredMaps();
    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    if (!clientId || !process.env.GITHUB_CLIENT_SECRET?.trim()) {
      res.status(400).json({
        error:
          "GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are not configured yet. Set them in AI Studio Secrets or connect instantly with a GitHub Personal Access Token.",
      });
      return;
    }

    const state = crypto.randomBytes(20).toString("hex");
    oauthStates.set(state, { createdAt: Date.now(), status: "pending" });
    const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "repo workflow read:user",
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
      state,
    });
  });

  // Poll OAuth completion status by state (fallback when window.opener/postMessage is blocked on mobile)
  app.get("/api/github/auth/poll", (req, res) => {
    pruneExpiredMaps();
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!state) {
      res.status(400).json({ status: "error", error: "Missing state." });
      return;
    }
    const entry = oauthStates.get(state);
    if (!entry) {
      res.status(404).json({ status: "expired" });
      return;
    }
    if (entry.status === "complete" && entry.exchangeCode) {
      res.json({ status: "complete", exchangeCode: entry.exchangeCode });
      return;
    }
    if (entry.status === "error") {
      oauthStates.delete(state);
      res.json({ status: "error", error: entry.error || "GitHub OAuth failed." });
      return;
    }
    res.json({ status: "pending" });
  });

  // Exchange one-time popup code for Bearer session token held in memory
  app.post("/api/github/auth/exchange", (req, res) => {
    pruneExpiredMaps();
    const { exchangeCode } = req.body as { exchangeCode?: string };
    if (!exchangeCode || typeof exchangeCode !== "string") {
      res.status(400).json({ error: "Missing exchange code." });
      return;
    }
    const entry = oneTimeCodes.get(exchangeCode);
    if (!entry || Date.now() > entry.expiresAt) {
      res.status(401).json({ error: "Exchange code expired." });
      return;
    }
    oneTimeCodes.delete(exchangeCode);
    res.json({
      sessionToken: entry.sessionToken,
      user: entry.user,
      scopes: entry.scopes,
    });
  });

  // Direct Personal Access Token connect (held strictly in server RAM for the session)
  app.post("/api/github/auth/token", async (req, res) => {
    pruneExpiredMaps();
    const { token } = req.body as { token?: string };
    const cleanToken = typeof token === "string" ? token.trim() : "";
    if (!cleanToken || cleanToken.length < 10 || cleanToken.length > 300) {
      res.status(400).json({ error: "Please enter a valid GitHub Personal Access Token." });
      return;
    }

    try {
      const { user, scopes } = await fetchGitHubUser(cleanToken);
      const sessionToken = crypto.randomBytes(32).toString("hex");
      sessions.set(sessionToken, {
        accessToken: cleanToken,
        user,
        scopes,
        authMethod: "token",
        createdAt: Date.now(),
      });
      res.json({
        sessionToken,
        user,
        scopes,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Invalid GitHub token";
      res.status(401).json({ error: `GitHub rejected the token: ${msg}` });
    }
  });

  // Check active session
  app.get("/api/github/session", requireGitHubAuth, (req: AuthedRequest, res) => {
    res.json({
      connected: true,
      user: req.ghSession!.user,
      scopes: req.ghSession!.scopes,
      authMethod: req.ghSession!.authMethod,
    });
  });

  // Disconnect session
  app.post("/api/github/logout", requireGitHubAuth, (req: AuthedRequest, res) => {
    if (req.ghSessionToken) {
      sessions.delete(req.ghSessionToken);
    }
    res.json({ ok: true });
  });

  // List workspace files that will be pushed
  app.get("/api/github/workspace-files", requireGitHubAuth, (_req, res) => {
    const files = collectWorkspaceFiles();
    res.json({
      totalFiles: files.length,
      totalBytes: files.reduce((sum, f) => sum + f.sizeBytes, 0),
      files: files.map((f) => ({ path: f.path, sizeBytes: f.sizeBytes })),
    });
  });

  // List user repositories
  app.get("/api/github/repos", requireGitHubAuth, async (req: AuthedRequest, res) => {
    try {
      const resp = await ghFetch(
        req.ghSession!.accessToken,
        "/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member"
      );
      if (!resp.ok) {
        res.status(resp.status).json({ error: await readGitHubError(resp) });
        return;
      }
      const raw = (await resp.json()) as Array<{
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        html_url: string;
        updated_at: string;
        owner: { login: string };
      }>;
      res.json({
        repos: raw.map((r) => ({
          id: r.id,
          name: r.name,
          fullName: r.full_name,
          owner: r.owner.login,
          isPrivate: r.private,
          defaultBranch: r.default_branch || "main",
          htmlUrl: r.html_url,
          updatedAt: r.updated_at,
        })),
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to list repositories",
      });
    }
  });

  // Create a new GitHub repository
  app.post("/api/github/repos", requireGitHubAuth, async (req: AuthedRequest, res) => {
    try {
      const { name, description, isPrivate } = req.body as {
        name?: string;
        description?: string;
        isPrivate?: boolean;
      };
      const cleanName = validateSlug(name?.trim(), "repository name");
      const resp = await ghFetch(req.ghSession!.accessToken, "/user/repos", {
        method: "POST",
        body: JSON.stringify({
          name: cleanName,
          description:
            typeof description === "string"
              ? description.slice(0, 200)
              : "Kroma Vault — Gallery & Face Studio",
          private: Boolean(isPrivate),
          auto_init: true,
        }),
      });
      if (!resp.ok) {
        res.status(resp.status).json({ error: await readGitHubError(resp) });
        return;
      }
      const r = (await resp.json()) as {
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        html_url: string;
        updated_at: string;
        owner: { login: string };
      };
      res.json({
        repo: {
          id: r.id,
          name: r.name,
          fullName: r.full_name,
          owner: r.owner.login,
          isPrivate: r.private,
          defaultBranch: r.default_branch || "main",
          htmlUrl: r.html_url,
          updatedAt: r.updated_at,
        },
      });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to create repository",
      });
    }
  });

  // Push all workspace files in one atomic commit (optionally removing old remote workflows)
  app.post("/api/github/push", requireGitHubAuth, async (req: AuthedRequest, res) => {
    try {
      const { owner, repo, branch, commitMessage, deleteOldWorkflows, preserveWorkflows } =
        req.body as {
          owner?: string;
          repo?: string;
          branch?: string;
          commitMessage?: string;
          deleteOldWorkflows?: boolean;
          preserveWorkflows?: boolean;
        };

      const safeOwner = validateSlug(owner, "owner");
      const safeRepo = validateSlug(repo, "repo");
      const safeBranch = validateBranch(branch || "main");
      const accessToken = req.ghSession!.accessToken;

      const allWorkspaceFiles = collectWorkspaceFiles();
      const workspaceFiles = preserveWorkflows
        ? allWorkspaceFiles.filter((f) => f.path !== ".github/workflows/ci.yml")
        : allWorkspaceFiles;
      const localPathSet = new Set(workspaceFiles.map((f) => f.path));

      // 1. Check current branch ref (initialize if repo is completely empty)
      let refResp = await ghFetch(
        accessToken,
        `/repos/${safeOwner}/${safeRepo}/git/ref/heads/${encodeURIComponent(safeBranch)}`
      );

      let parentCommitSha: string | null = null;
      let baseTreeSha: string | null = null;

      if (refResp.status === 404 || refResp.status === 409) {
        // Check repo metadata to see if completely empty or branch simply doesn't exist yet
        const repoInfoResp = await ghFetch(accessToken, `/repos/${safeOwner}/${safeRepo}`);
        if (!repoInfoResp.ok) {
          res.status(repoInfoResp.status).json({ error: await readGitHubError(repoInfoResp) });
          return;
        }
        const repoInfo = (await repoInfoResp.json()) as {
          default_branch?: string;
          size?: number;
        };
        const defaultBranch = repoInfo.default_branch || "main";

        // Try fetching default branch ref
        const defaultRefResp = await ghFetch(
          accessToken,
          `/repos/${safeOwner}/${safeRepo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`
        );

        if (defaultRefResp.status === 404 || defaultRefResp.status === 409) {
          // Empty repo: seed initial README.md via Contents API so Git tree API works
          const readmeFile = workspaceFiles.find((f) => f.path === "README.md");
          const initContent = readmeFile
            ? fs.readFileSync(readmeFile.absolutePath).toString("base64")
            : Buffer.from("# Kroma Vault\n", "utf8").toString("base64");

          const initResp = await ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/contents/README.md`,
            {
              method: "PUT",
              body: JSON.stringify({
                message: "Initialize repository from AI Studio",
                content: initContent,
                branch: safeBranch,
              }),
            }
          );
          if (!initResp.ok) {
            res.status(initResp.status).json({ error: await readGitHubError(initResp) });
            return;
          }
          refResp = await ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/git/ref/heads/${encodeURIComponent(safeBranch)}`
          );
        } else if (defaultRefResp.ok && safeBranch !== defaultBranch) {
          // Create new branch from default branch head
          const defaultRefData = (await defaultRefResp.json()) as {
            object: { sha: string };
          };
          const createRefResp = await ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/git/refs`,
            {
              method: "POST",
              body: JSON.stringify({
                ref: `refs/heads/${safeBranch}`,
                sha: defaultRefData.object.sha,
              }),
            }
          );
          if (!createRefResp.ok) {
            res.status(createRefResp.status).json({ error: await readGitHubError(createRefResp) });
            return;
          }
          refResp = createRefResp;
        } else {
          refResp = defaultRefResp;
        }
      }

      if (!refResp.ok) {
        res.status(refResp.status).json({ error: await readGitHubError(refResp) });
        return;
      }

      const refData = (await refResp.json()) as { object: { sha: string } };
      parentCommitSha = refData.object.sha;

      const commitResp = await ghFetch(
        accessToken,
        `/repos/${safeOwner}/${safeRepo}/git/commits/${parentCommitSha}`
      );
      if (!commitResp.ok) {
        res.status(commitResp.status).json({ error: await readGitHubError(commitResp) });
        return;
      }
      const commitData = (await commitResp.json()) as { tree: { sha: string } };
      baseTreeSha = commitData.tree.sha;

      // 2. Identify old remote workflow files to delete if requested (keeps ci.yml when preserveWorkflows is true)
      const deletedWorkflows: string[] = [];
      if (deleteOldWorkflows && baseTreeSha) {
        const treeResp = await ghFetch(
          accessToken,
          `/repos/${safeOwner}/${safeRepo}/git/trees/${baseTreeSha}?recursive=1`
        );
        if (treeResp.ok) {
          const treeJson = (await treeResp.json()) as {
            tree: Array<{ path: string; type: string }>;
          };
          for (const item of treeJson.tree) {
            if (
              item.type === "blob" &&
              /^\.github\/workflows\/.+\.(ya?ml)$/i.test(item.path) &&
              !localPathSet.has(item.path) &&
              !(preserveWorkflows && item.path === ".github/workflows/ci.yml")
            ) {
              deletedWorkflows.push(item.path);
            }
          }
        }
      }

      // 3. Upload workspace file blobs in batches of 6
      const blobTreeEntries = await runInBatches(workspaceFiles, 6, async (file) => {
        const contentBase64 = fs.readFileSync(file.absolutePath).toString("base64");
        const blobResp = await ghFetch(
          accessToken,
          `/repos/${safeOwner}/${safeRepo}/git/blobs`,
          {
            method: "POST",
            body: JSON.stringify({
              content: contentBase64,
              encoding: "base64",
            }),
          }
        );
        if (!blobResp.ok) {
          throw new Error(`Failed uploading ${file.path}: ${await readGitHubError(blobResp)}`);
        }
        const blobData = (await blobResp.json()) as { sha: string };
        return {
          path: file.path,
          mode: "100644" as const,
          type: "blob" as const,
          sha: blobData.sha as string | null,
        };
      });

      for (const oldPath of deletedWorkflows) {
        blobTreeEntries.push({
          path: oldPath,
          mode: "100644",
          type: "blob",
          sha: null,
        });
      }

      // 4. Create Git tree
      const newTreeResp = await ghFetch(
        accessToken,
        `/repos/${safeOwner}/${safeRepo}/git/trees`,
        {
          method: "POST",
          body: JSON.stringify({
            base_tree: baseTreeSha,
            tree: blobTreeEntries,
          }),
        }
      );
      if (!newTreeResp.ok) {
        res.status(newTreeResp.status).json({ error: await readGitHubError(newTreeResp) });
        return;
      }
      const newTreeData = (await newTreeResp.json()) as { sha: string };

      // 5. Create commit
      const message =
        typeof commitMessage === "string" && commitMessage.trim()
          ? commitMessage.trim().slice(0, 200)
          : `Sync ${workspaceFiles.length} files from AI Studio`;

      const newCommitResp = await ghFetch(
        accessToken,
        `/repos/${safeOwner}/${safeRepo}/git/commits`,
        {
          method: "POST",
          body: JSON.stringify({
            message,
            tree: newTreeData.sha,
            parents: parentCommitSha ? [parentCommitSha] : [],
          }),
        }
      );
      if (!newCommitResp.ok) {
        res.status(newCommitResp.status).json({ error: await readGitHubError(newCommitResp) });
        return;
      }
      const newCommitData = (await newCommitResp.json()) as {
        sha: string;
        html_url: string;
      };

      // 6. Update branch ref
      const updateRefResp = await ghFetch(
        accessToken,
        `/repos/${safeOwner}/${safeRepo}/git/refs/heads/${encodeURIComponent(safeBranch)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            sha: newCommitData.sha,
            force: false,
          }),
        }
      );
      if (!updateRefResp.ok) {
        res.status(updateRefResp.status).json({ error: await readGitHubError(updateRefResp) });
        return;
      }

      res.json({
        ok: true,
        commitSha: newCommitData.sha,
        commitUrl: newCommitData.html_url,
        filesPushed: workspaceFiles.length,
        deletedWorkflows,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to push workspace files",
      });
    }
  });

  // List workflow files in .github/workflows, Actions workflows, and recent workflow runs
  app.get(
    "/api/github/repos/:owner/:repo/workflows",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const branch =
          typeof req.query.branch === "string" && req.query.branch
            ? validateBranch(req.query.branch)
            : "main";
        const accessToken = req.ghSession!.accessToken;

        const [contentsResp, workflowsResp, runsResp] = await Promise.all([
          ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/contents/.github/workflows?ref=${encodeURIComponent(
              branch
            )}`
          ),
          ghFetch(accessToken, `/repos/${safeOwner}/${safeRepo}/actions/workflows`),
          ghFetch(accessToken, `/repos/${safeOwner}/${safeRepo}/actions/runs?per_page=15`),
        ]);

        let workflowFiles: Array<{
          name: string;
          path: string;
          sha: string;
          htmlUrl: string;
        }> = [];
        if (contentsResp.ok) {
          const items = (await contentsResp.json()) as Array<{
            name: string;
            path: string;
            sha: string;
            type: string;
            html_url: string;
          }>;
          if (Array.isArray(items)) {
            workflowFiles = items
              .filter((i) => i.type === "file")
              .map((i) => ({
                name: i.name,
                path: i.path,
                sha: i.sha,
                htmlUrl: i.html_url,
              }));
          }
        }

        let actionsWorkflows: Array<{
          id: number;
          name: string;
          path: string;
          state: string;
          htmlUrl: string;
        }> = [];
        if (workflowsResp.ok) {
          const data = (await workflowsResp.json()) as {
            workflows?: Array<{
              id: number;
              name: string;
              path: string;
              state: string;
              html_url: string;
            }>;
          };
          actionsWorkflows = (data.workflows || []).map((w) => ({
            id: w.id,
            name: w.name,
            path: w.path,
            state: w.state,
            htmlUrl: w.html_url,
          }));
        }

        let runs: Array<{
          id: number;
          name: string;
          workflowId: number;
          status: string;
          conclusion: string | null;
          event: string;
          headBranch: string;
          runNumber: number;
          createdAt: string;
          htmlUrl: string;
        }> = [];
        if (runsResp.ok) {
          const data = (await runsResp.json()) as {
            workflow_runs?: Array<{
              id: number;
              name: string;
              workflow_id: number;
              status: string;
              conclusion: string | null;
              event: string;
              head_branch: string;
              run_number: number;
              created_at: string;
              html_url: string;
            }>;
          };
          runs = (data.workflow_runs || []).map((r) => ({
            id: r.id,
            name: r.name,
            workflowId: r.workflow_id,
            status: r.status,
            conclusion: r.conclusion,
            event: r.event,
            headBranch: r.head_branch,
            runNumber: r.run_number,
            createdAt: r.created_at,
            htmlUrl: r.html_url,
          }));
        }

        res.json({ workflowFiles, actionsWorkflows, runs });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed to load workflows",
        });
      }
    }
  );

  // Delete a specific workflow YAML file from .github/workflows
  app.delete(
    "/api/github/repos/:owner/:repo/workflow-file",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const { path: wfPath, sha, branch } = req.body as {
          path?: string;
          sha?: string;
          branch?: string;
        };
        const safePath = validateWorkflowFilePath(wfPath);
        const safeBranch = validateBranch(branch || "main");
        if (!sha || typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha)) {
          res.status(400).json({ error: "Invalid file SHA." });
          return;
        }

        const resp = await ghFetch(
          req.ghSession!.accessToken,
          `/repos/${safeOwner}/${safeRepo}/contents/${safePath}`,
          {
            method: "DELETE",
            body: JSON.stringify({
              message: `Delete workflow ${safePath} from AI Studio`,
              sha,
              branch: safeBranch,
            }),
          }
        );

        if (!resp.ok) {
          res.status(resp.status).json({ error: await readGitHubError(resp) });
          return;
        }

        res.json({ ok: true, deletedPath: safePath });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed to delete workflow file",
        });
      }
    }
  );

  // One-click delete ALL old workflow files, old Actions artifacts, and old completed runs (keeps active/running runs)
  app.post(
    "/api/github/repos/:owner/:repo/delete-old-workflows",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const {
          branch,
          keepPaths,
          deleteOldArtifacts = true,
          deleteOldRuns = true,
        } = req.body as {
          branch?: string;
          keepPaths?: string[];
          deleteOldArtifacts?: boolean;
          deleteOldRuns?: boolean;
        };
        const safeBranch = validateBranch(branch || "main");
        const keepSet = new Set(Array.isArray(keepPaths) ? keepPaths : []);
        const accessToken = req.ghSession!.accessToken;
        const warnings: string[] = [];

        // 1. Delete unmatched workflow files from .github/workflows
        const deletedPaths: string[] = [];
        const contentsResp = await ghFetch(
          accessToken,
          `/repos/${safeOwner}/${safeRepo}/contents/.github/workflows?ref=${encodeURIComponent(
            safeBranch
          )}`
        );

        if (contentsResp.status !== 404) {
          if (!contentsResp.ok) {
            res.status(contentsResp.status).json({ error: await readGitHubError(contentsResp) });
            return;
          }

          const items = (await contentsResp.json()) as Array<{
            path: string;
            sha: string;
            type: string;
          }>;

          const toDelete = Array.isArray(items)
            ? items.filter((i) => i.type === "file" && !keepSet.has(i.path))
            : [];

          for (const item of toDelete) {
            const delResp = await ghFetch(
              accessToken,
              `/repos/${safeOwner}/${safeRepo}/contents/${item.path}`,
              {
                method: "DELETE",
                body: JSON.stringify({
                  message: `Delete old workflow ${item.path} from AI Studio`,
                  sha: item.sha,
                  branch: safeBranch,
                }),
              }
            );
            if (!delResp.ok && delResp.status !== 404) {
              throw new Error(
                `Failed deleting ${item.path}: ${await readGitHubError(delResp)}`
              );
            }
            deletedPaths.push(item.path);
          }
        }

        // 2. Delete all old Actions artifacts (APK / Bundle / Web dist zips)
        let deletedArtifactsCount = 0;
        if (deleteOldArtifacts) {
          for (let round = 0; round < 5; round++) {
            const artResp = await ghFetch(
              accessToken,
              `/repos/${safeOwner}/${safeRepo}/actions/artifacts?per_page=100`
            );
            if (!artResp.ok) {
              if (artResp.status !== 404) {
                warnings.push(`Could not list artifacts: ${await readGitHubError(artResp)}`);
              }
              break;
            }
            const artData = (await artResp.json()) as {
              artifacts?: Array<{ id: number }>;
            };
            const artifacts = artData.artifacts || [];
            if (artifacts.length === 0) break;

            const results = await runInBatches(artifacts, 6, async (art) => {
              const delArtResp = await ghFetch(
                accessToken,
                `/repos/${safeOwner}/${safeRepo}/actions/artifacts/${art.id}`,
                { method: "DELETE" }
              );
              return delArtResp.ok || delArtResp.status === 204 || delArtResp.status === 404;
            });
            const removedInRound = results.filter(Boolean).length;
            deletedArtifactsCount += removedInRound;
            if (removedInRound === 0 || artifacts.length < 100) break;
          }
        }

        // 3. Delete old completed workflow runs (always keep currently running / queued runs)
        let deletedRunsCount = 0;
        if (deleteOldRuns) {
          const seenRunIds = new Set<number>();
          for (let round = 0; round < 5; round++) {
            const runsResp = await ghFetch(
              accessToken,
              `/repos/${safeOwner}/${safeRepo}/actions/runs?per_page=100`
            );
            if (!runsResp.ok) {
              if (runsResp.status !== 404) {
                warnings.push(`Could not list workflow runs: ${await readGitHubError(runsResp)}`);
              }
              break;
            }
            const runsData = (await runsResp.json()) as {
              workflow_runs?: Array<{ id: number; status: string }>;
            };
            const allRuns = runsData.workflow_runs || [];
            const completedRuns = allRuns.filter(
              (r) => r.status === "completed" && !seenRunIds.has(r.id)
            );
            if (completedRuns.length === 0) break;

            for (const r of completedRuns) seenRunIds.add(r.id);

            const results = await runInBatches(completedRuns, 6, async (r) => {
              const delRunResp = await ghFetch(
                accessToken,
                `/repos/${safeOwner}/${safeRepo}/actions/runs/${r.id}`,
                { method: "DELETE" }
              );
              return delRunResp.ok || delRunResp.status === 204 || delRunResp.status === 404;
            });
            const removedInRound = results.filter(Boolean).length;
            deletedRunsCount += removedInRound;
            if (removedInRound === 0 || allRuns.length < 100) break;
          }
        }

        res.json({
          ok: true,
          deletedPaths,
          deletedArtifactsCount,
          deletedRunsCount,
          warnings,
        });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed deleting old workflows and artifacts",
        });
      }
    }
  );

  // One-click run workflow (workflow_dispatch) with auto-enable & indexing retry right after push
  app.post(
    "/api/github/repos/:owner/:repo/workflows/:workflowId/dispatch",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const rawWfId = req.params.workflowId;
        if (!rawWfId || !WORKFLOW_ID_RE.test(rawWfId)) {
          res.status(400).json({ error: "Invalid workflow identifier." });
          return;
        }
        const safeBranch = validateBranch((req.body as { branch?: string })?.branch || "main");
        const accessToken = req.ghSession!.accessToken;
        const wfPathParam = encodeURIComponent(rawWfId);

        // If workflow exists and is currently disabled on GitHub, re-enable it automatically
        try {
          const wfMetaResp = await ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/actions/workflows/${wfPathParam}`
          );
          if (wfMetaResp.ok) {
            const wfMeta = (await wfMetaResp.json()) as { state?: string };
            if (wfMeta.state && wfMeta.state.startsWith("disabled")) {
              await ghFetch(
                accessToken,
                `/repos/${safeOwner}/${safeRepo}/actions/workflows/${wfPathParam}/enable`,
                { method: "PUT" }
              );
            }
          }
        } catch {
          // Proceed to dispatch
        }

        let lastStatus = 500;
        let lastError = "Failed to trigger workflow";

        for (let attempt = 0; attempt < 8; attempt++) {
          const resp = await ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/actions/workflows/${wfPathParam}/dispatches`,
            {
              method: "POST",
              body: JSON.stringify({ ref: safeBranch }),
            }
          );
          if (resp.status === 204 || resp.ok) {
            res.json({ ok: true, workflowId: rawWfId, branch: safeBranch });
            return;
          }
          lastStatus = resp.status;
          lastError = await readGitHubError(resp);

          if (resp.status === 422) {
            // Try enabling in case GitHub flagged it disabled or still indexing new trigger
            await ghFetch(
              accessToken,
              `/repos/${safeOwner}/${safeRepo}/actions/workflows/${wfPathParam}/enable`,
              { method: "PUT" }
            ).catch(() => {});
          }

          if ((resp.status === 404 || resp.status === 422) && attempt < 7) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          break;
        }

        // If dispatch still rejected (e.g. indexing delay), check if push already started an active run
        try {
          const runsResp = await ghFetch(
            accessToken,
            `/repos/${safeOwner}/${safeRepo}/actions/runs?branch=${encodeURIComponent(
              safeBranch
            )}&per_page=10`
          );
          if (runsResp.ok) {
            const runsData = (await runsResp.json()) as {
              workflow_runs?: Array<{
                id: number;
                path?: string;
                status: string;
              }>;
            };
            const matchingActive = (runsData.workflow_runs || []).find(
              (r) =>
                r.status !== "completed" &&
                (r.path?.endsWith(`/${rawWfId}`) || rawWfId === "android-debug.yml")
            );
            if (matchingActive) {
              res.json({
                ok: true,
                workflowId: rawWfId,
                branch: safeBranch,
                alreadyRunning: true,
              });
              return;
            }
          }
        } catch {
          // Return original dispatch error below
        }

        res.status(lastStatus).json({ error: lastError });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed to run workflow",
        });
      }
    }
  );

  // Cancel an active/queued workflow run
  app.post(
    "/api/github/repos/:owner/:repo/runs/:runId/cancel",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const runId = req.params.runId;
        if (!/^\d+$/.test(runId)) {
          res.status(400).json({ error: "Invalid run ID." });
          return;
        }
        const resp = await ghFetch(
          req.ghSession!.accessToken,
          `/repos/${safeOwner}/${safeRepo}/actions/runs/${runId}/cancel`,
          { method: "POST" }
        );
        if (!resp.ok && resp.status !== 202) {
          res.status(resp.status).json({ error: await readGitHubError(resp) });
          return;
        }
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed to cancel workflow run",
        });
      }
    }
  );

  // Re-run a workflow run
  app.post(
    "/api/github/repos/:owner/:repo/runs/:runId/rerun",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const runId = req.params.runId;
        if (!/^\d+$/.test(runId)) {
          res.status(400).json({ error: "Invalid run ID." });
          return;
        }
        const resp = await ghFetch(
          req.ghSession!.accessToken,
          `/repos/${safeOwner}/${safeRepo}/actions/runs/${runId}/rerun`,
          { method: "POST" }
        );
        if (!resp.ok && resp.status !== 201) {
          res.status(resp.status).json({ error: await readGitHubError(resp) });
          return;
        }
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed to re-run workflow",
        });
      }
    }
  );

  // Delete an old workflow run from Actions history
  app.delete(
    "/api/github/repos/:owner/:repo/runs/:runId",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const runId = req.params.runId;
        if (!/^\d+$/.test(runId)) {
          res.status(400).json({ error: "Invalid run ID." });
          return;
        }
        const resp = await ghFetch(
          req.ghSession!.accessToken,
          `/repos/${safeOwner}/${safeRepo}/actions/runs/${runId}`,
          { method: "DELETE" }
        );
        if (!resp.ok && resp.status !== 204) {
          res.status(resp.status).json({ error: await readGitHubError(resp) });
          return;
        }
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed to delete workflow run",
        });
      }
    }
  );

  // List downloadable artifacts produced by a workflow run
  app.get(
    "/api/github/repos/:owner/:repo/runs/:runId/artifacts",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const runId = req.params.runId;
        if (!/^\d+$/.test(runId)) {
          res.status(400).json({ error: "Invalid run ID." });
          return;
        }
        const resp = await ghFetch(
          req.ghSession!.accessToken,
          `/repos/${safeOwner}/${safeRepo}/actions/runs/${runId}/artifacts`
        );
        if (!resp.ok) {
          res.status(resp.status).json({ error: await readGitHubError(resp) });
          return;
        }
        const data = (await resp.json()) as {
          artifacts?: Array<{
            id: number;
            name: string;
            size_in_bytes: number;
            expired: boolean;
            created_at: string;
          }>;
        };
        const artifacts = (data.artifacts || []).map((a) => ({
          id: a.id,
          name: a.name,
          sizeInBytes: a.size_in_bytes,
          expired: a.expired,
          createdAt: a.created_at,
        }));
        res.json({ artifacts });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed loading artifacts",
        });
      }
    }
  );

  // Download a workflow artifact zip via authenticated server proxy
  app.get(
    "/api/github/repos/:owner/:repo/artifacts/:artifactId/download",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const artifactId = req.params.artifactId;
        if (!/^\d+$/.test(artifactId)) {
          res.status(400).json({ error: "Invalid artifact ID." });
          return;
        }

        const rawName =
          typeof req.query.name === "string" ? req.query.name : `artifact-${artifactId}`;
        const safeFilename =
          rawName.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || `artifact-${artifactId}`;

        const metaResp = await ghFetch(
          req.ghSession!.accessToken,
          `/repos/${safeOwner}/${safeRepo}/actions/artifacts/${artifactId}/zip`,
          { redirect: "manual" }
        );

        let zipResp: globalThis.Response;
        if (metaResp.status >= 300 && metaResp.status < 400) {
          const location = metaResp.headers.get("location");
          if (!location || !location.startsWith("https://")) {
            res.status(502).json({ error: "Invalid artifact download redirect." });
            return;
          }
          zipResp = await fetch(location);
        } else {
          zipResp = metaResp;
        }

        if (!zipResp.ok) {
          res.status(zipResp.status).json({ error: await readGitHubError(zipResp) });
          return;
        }

        const buffer = Buffer.from(await zipResp.arrayBuffer());
        res.setHeader("Content-Type", "application/zip");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${safeFilename}.zip"`
        );
        res.setHeader("Content-Length", String(buffer.length));
        res.send(buffer);
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Artifact download failed",
        });
      }
    }
  );

  // Inspect jobs, step statuses, and failure log tail for a workflow run
  app.get(
    "/api/github/repos/:owner/:repo/runs/:runId/jobs",
    requireGitHubAuth,
    async (req: AuthedRequest, res) => {
      try {
        const safeOwner = validateSlug(req.params.owner, "owner");
        const safeRepo = validateSlug(req.params.repo, "repo");
        const runId = req.params.runId;
        if (!/^\d+$/.test(runId)) {
          res.status(400).json({ error: "Invalid run ID." });
          return;
        }
        const accessToken = req.ghSession!.accessToken;
        const resp = await ghFetch(
          accessToken,
          `/repos/${safeOwner}/${safeRepo}/actions/runs/${runId}/jobs`
        );
        if (!resp.ok) {
          res.status(resp.status).json({ error: await readGitHubError(resp) });
          return;
        }
        const data = (await resp.json()) as {
          jobs?: Array<{
            id: number;
            name: string;
            status: string;
            conclusion: string | null;
            steps?: Array<{
              name: string;
              status: string;
              conclusion: string | null;
              number: number;
            }>;
          }>;
        };

        const jobs = (data.jobs || []).map((j) => ({
          id: j.id,
          name: j.name,
          status: j.status,
          conclusion: j.conclusion,
          steps: (j.steps || []).map((s) => ({
            number: s.number,
            name: s.name,
            status: s.status,
            conclusion: s.conclusion,
          })),
        }));

        let errorLogTail: string | null = null;
        const failedJob = jobs.find((j) => j.conclusion === "failure");
        if (failedJob) {
          try {
            const logMetaResp = await ghFetch(
              accessToken,
              `/repos/${safeOwner}/${safeRepo}/actions/jobs/${failedJob.id}/logs`,
              { redirect: "manual" }
            );
            let logTextResp = logMetaResp;
            if (logMetaResp.status >= 300 && logMetaResp.status < 400) {
              const location = logMetaResp.headers.get("location");
              if (location && location.startsWith("https://")) {
                logTextResp = await fetch(location);
              }
            }
            if (logTextResp.ok) {
              const fullText = await logTextResp.text();
              const lines = fullText.split(/\r?\n/);
              errorLogTail = lines.slice(-60).join("\n");
            }
          } catch {
            // Optional log snippet; ignore log fetch failures
          }
        }

        res.json({ jobs, errorLogTail });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Failed loading run jobs",
        });
      }
    }
  );
}
