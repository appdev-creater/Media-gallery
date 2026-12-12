import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Github,
  KeyRound,
  Loader2,
  LogOut,
  Package,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  StopCircle,
  Trash2,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { isAndroidNativeApp } from "../lib/androidBridge";

export interface GitHubAuthState {
  sessionToken: string;
  user: {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  };
  scopes: string[];
}

interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
  updatedAt: string;
}

interface WorkflowFileItem {
  name: string;
  path: string;
  sha: string;
  htmlUrl: string;
}

interface ActionsWorkflowItem {
  id: number;
  name: string;
  path: string;
  state: string;
  htmlUrl: string;
}

interface WorkflowRunItem {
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
}

interface RunArtifactItem {
  id: number;
  name: string;
  sizeInBytes: number;
  expired: boolean;
  createdAt: string;
}

interface RunJobStep {
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
}

interface RunJobItem {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  steps: RunJobStep[];
}

interface RunJobsData {
  jobs: RunJobItem[];
  errorLogTail: string | null;
}

interface GitHubSyncViewProps {
  auth: GitHubAuthState | null;
  onChangeAuth: (next: GitHubAuthState | null) => void;
  onNotify: (type: "info" | "error", text: string) => void;
}

function isSafeGitHubHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "github.com";
  } catch {
    return false;
  }
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const GitHubSyncView: React.FC<GitHubSyncViewProps> = ({
  auth,
  onChangeAuth,
  onNotify,
}) => {
  const [config, setConfig] = useState<{
    oauthConfigured: boolean;
    appUrl: string;
    callbackUrl: string;
    workspaceFileCount: number;
  } | null>(null);

  const [tokenInput, setTokenInput] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [pendingOAuth, setPendingOAuth] = useState<{
    state: string;
    url: string;
  } | null>(null);
  const redeemedCodesRef = useRef<Set<string>>(new Set());

  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState("");
  const [branch, setBranch] = useState("main");
  const [commitMessage, setCommitMessage] = useState(
    "Sync Kroma Vault files from AI Studio"
  );
  const [preserveWorkflows, setPreserveWorkflows] = useState(true);
  const [deleteOldOnPush, setDeleteOldOnPush] = useState(true);
  const activeAbortRef = useRef<AbortController | null>(null);

  const [showNewRepoForm, setShowNewRepoForm] = useState(false);
  const [newRepoName, setNewRepoName] = useState("kroma-vault-studio");
  const [newRepoPrivate, setNewRepoPrivate] = useState(false);
  const [creatingRepo, setCreatingRepo] = useState(false);

  const [workflowFiles, setWorkflowFiles] = useState<WorkflowFileItem[]>([]);
  const [actionsWorkflows, setActionsWorkflows] = useState<ActionsWorkflowItem[]>([]);
  const [runs, setRuns] = useState<WorkflowRunItem[]>([]);
  const [loadingWorkflows, setLoadingWorkflows] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [progressStep, setProgressStep] = useState<string | null>(null);
  const [lastPushSummary, setLastPushSummary] = useState<{
    commitSha: string;
    commitUrl: string;
    filesPushed: number;
    deletedWorkflows: string[];
    deletedRunsCount?: number;
    deletedArtifactsCount?: number;
  } | null>(null);

  const [showFilesList, setShowFilesList] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<
    Array<{ path: string; sizeBytes: number }>
  >([]);
  const [runArtifacts, setRunArtifacts] = useState<Record<number, RunArtifactItem[]>>({});
  const [expandedArtifactsRunId, setExpandedArtifactsRunId] = useState<number | null>(null);
  const [runJobs, setRunJobs] = useState<Record<number, RunJobsData>>({});
  const [expandedJobsRunId, setExpandedJobsRunId] = useState<number | null>(null);

  const selectedRepo =
    repos.find((r) => r.fullName === selectedRepoFullName) ?? null;

  const authedFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      if (!auth) throw new Error("Not connected to GitHub.");
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${auth.sessionToken}`);
      if (init.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      const resp = await fetch(url, { ...init, headers });
      if (resp.status === 401) {
        onChangeAuth(null);
      }
      return resp;
    },
    [auth, onChangeAuth]
  );

  // Load server GitHub OAuth configuration & workspace file count
  useEffect(() => {
    if (isAndroidNativeApp()) return;
    fetch("/api/github/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setConfig(data);
      })
      .catch(() => {});
  }, []);

  const redeemExchangeCode = useCallback(
    async (exchangeCode: string) => {
      if (!exchangeCode || redeemedCodesRef.current.has(exchangeCode)) {
        return;
      }
      redeemedCodesRef.current.add(exchangeCode);
      try {
        const resp = await fetch("/api/github/auth/exchange", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ exchangeCode }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || "Failed to finish GitHub login.");
        }
        onChangeAuth({
          sessionToken: data.sessionToken,
          user: data.user,
          scopes: data.scopes || [],
        });
        setPendingOAuth(null);
        onNotify("info", `Connected to GitHub as @${data.user.login}`);
      } catch (err) {
        redeemedCodesRef.current.delete(exchangeCode);
        onNotify(
          "error",
          err instanceof Error ? err.message : "OAuth sign-in failed."
        );
      } finally {
        setConnecting(false);
      }
    },
    [onChangeAuth, onNotify]
  );

  // Listen for OAuth popup completion via postMessage AND BroadcastChannel
  useEffect(() => {
    const handlePayload = (payload: {
      type?: string;
      exchangeCode?: string;
      error?: string;
    }) => {
      if (!payload) return;
      if (payload.type === "GITHUB_OAUTH_ERROR") {
        setConnecting(false);
        setPendingOAuth(null);
        onNotify("error", payload.error || "GitHub OAuth failed.");
        return;
      }
      if (payload.type === "GITHUB_OAUTH_SUCCESS" && payload.exchangeCode) {
        redeemExchangeCode(payload.exchangeCode);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith(".run.app") &&
        !origin.includes("localhost")
      ) {
        return;
      }
      handlePayload(event.data);
    };

    window.addEventListener("message", handleMessage);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("kroma_github_oauth");
        bc.onmessage = (e) => handlePayload(e.data);
      } catch {
        bc = null;
      }
    }

    return () => {
      window.removeEventListener("message", handleMessage);
      bc?.close();
    };
  }, [onNotify, redeemExchangeCode]);

  // Poll server OAuth state as a bulletproof fallback when mobile browsers drop window.opener
  useEffect(() => {
    if (!pendingOAuth) return;
    let cancelled = false;

    const pollOnce = async () => {
      if (cancelled) return;
      try {
        const resp = await fetch(
          `/api/github/auth/poll?state=${encodeURIComponent(pendingOAuth.state)}`
        );
        if (cancelled) return;
        const data = await resp.json();
        if (data.status === "complete" && data.exchangeCode) {
          await redeemExchangeCode(data.exchangeCode);
        } else if (data.status === "error") {
          setPendingOAuth(null);
          setConnecting(false);
          onNotify("error", data.error || "GitHub OAuth failed.");
        } else if (data.status === "expired") {
          setPendingOAuth(null);
          setConnecting(false);
          onNotify("error", "GitHub OAuth session expired. Please try again.");
        }
      } catch {
        // retry on next interval
      }
    };

    const intervalId = window.setInterval(pollOnce, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [onNotify, pendingOAuth, redeemExchangeCode]);

  const loadRepos = useCallback(async () => {
    if (!auth) return;
    setLoadingRepos(true);
    try {
      const resp = await authedFetch("/api/github/repos");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed loading repositories.");
      const list = (data.repos || []) as GitHubRepoItem[];
      setRepos(list);
      if (list.length > 0 && !list.some((r) => r.fullName === selectedRepoFullName)) {
        setSelectedRepoFullName(list[0].fullName);
        setBranch(list[0].defaultBranch || "main");
      }
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not fetch repos.");
    } finally {
      setLoadingRepos(false);
    }
  }, [auth, authedFetch, onNotify, selectedRepoFullName]);

  const loadWorkflows = useCallback(async () => {
    if (!auth || !selectedRepo) return;
    setLoadingWorkflows(true);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/workflows?branch=${encodeURIComponent(
          branch
        )}`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed loading workflows.");
      setWorkflowFiles(data.workflowFiles || []);
      setActionsWorkflows(data.actionsWorkflows || []);
      setRuns(data.runs || []);
      setRunArtifacts({});
      setRunJobs({});
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not load workflows.");
    } finally {
      setLoadingWorkflows(false);
    }
  }, [auth, authedFetch, branch, onNotify, selectedRepo]);

  useEffect(() => {
    if (auth) {
      loadRepos();
    } else {
      setRepos([]);
      setWorkflowFiles([]);
      setActionsWorkflows([]);
      setRuns([]);
      setLastPushSummary(null);
    }
  }, [auth, loadRepos]);

  useEffect(() => {
    if (auth && selectedRepo) {
      loadWorkflows();
    }
  }, [auth, selectedRepo, branch, loadWorkflows]);

  // Keep polling live while any workflow run is queued or in_progress
  useEffect(() => {
    if (!auth || !selectedRepo) return;
    const hasActiveRun = runs.some((r) => r.status !== "completed");
    if (!hasActiveRun) return;
    const id = window.setInterval(() => {
      loadWorkflows();
    }, 5000);
    return () => window.clearInterval(id);
  }, [auth, selectedRepo, runs, loadWorkflows]);

  const handleStartOAuth = async () => {
    setConnecting(true);
    try {
      const resp = await fetch("/api/github/auth/url");
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "OAuth is not configured.");
      }
      setPendingOAuth({ state: data.state, url: data.url });
      const popup = window.open(
        data.url,
        "github_oauth_popup",
        "width=600,height=720"
      );
      if (!popup) {
        onNotify(
          "info",
          "Popup was blocked. Tap 'Open GitHub Authorization' below to authorize in a new tab."
        );
      }
    } catch (err) {
      setConnecting(false);
      setPendingOAuth(null);
      onNotify("error", err instanceof Error ? err.message : "Could not start OAuth.");
    }
  };

  const handleConnectWithToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setConnecting(true);
    try {
      const resp = await fetch("/api/github/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenInput.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Failed to verify GitHub token.");
      }
      onChangeAuth({
        sessionToken: data.sessionToken,
        user: data.user,
        scopes: data.scopes || [],
      });
      setTokenInput("");
      onNotify("info", `Connected to GitHub as @${data.user.login}`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Token login failed.");
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await authedFetch("/api/github/logout", { method: "POST" });
    } catch {
      // ignore
    }
    onChangeAuth(null);
    onNotify("info", "Disconnected GitHub session.");
  };

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    setCreatingRepo(true);
    try {
      const resp = await authedFetch("/api/github/repos", {
        method: "POST",
        body: JSON.stringify({
          name: newRepoName.trim(),
          isPrivate: newRepoPrivate,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed creating repository.");
      const created = data.repo as GitHubRepoItem;
      setRepos((prev) => [created, ...prev]);
      setSelectedRepoFullName(created.fullName);
      setBranch(created.defaultBranch || "main");
      setShowNewRepoForm(false);
      onNotify("info", `Created repository ${created.fullName}`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not create repo.");
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleCancelActiveRequest = () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
      setBusyAction(null);
      setProgressStep(null);
      onNotify("info", "Cancelled dashboard request.");
    }
  };

  const handlePushAll = async (runAfterPush: boolean) => {
    if (!selectedRepo) {
      onNotify("error", "Select or create a GitHub repository first.");
      return;
    }
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    setBusyAction(runAfterPush ? "all-in-one" : "push");
    setProgressStep(null);
    try {
      const shouldCleanOld = runAfterPush || deleteOldOnPush;
      let preDeleted: string[] = [];
      let deletedArtifactsCount = 0;
      let deletedRunsCount = 0;

      // Step 1: First delete old remote workflows, old artifacts, and completed runs while keeping active runs
      if (shouldCleanOld) {
        setProgressStep("Step 1/2: Deleting old workflows & artifacts...");
        const keepPaths = preserveWorkflows
          ? [".github/workflows/ci.yml", ".github/workflows/android-debug.yml"]
          : [".github/workflows/android-debug.yml"];
        const cleanResp = await authedFetch(
          `/api/github/repos/${encodeURIComponent(
            selectedRepo.owner
          )}/${encodeURIComponent(selectedRepo.name)}/delete-old-workflows`,
          {
            method: "POST",
            signal: controller.signal,
            body: JSON.stringify({
              branch,
              keepPaths,
              deleteOldArtifacts: true,
              deleteOldRuns: true,
            }),
          }
        );
        const cleanData = await cleanResp.json();
        if (!cleanResp.ok) {
          throw new Error(
            cleanData.error || "Failed deleting old workflows and artifacts before push."
          );
        }
        preDeleted = cleanData.deletedPaths || [];
        deletedArtifactsCount = Number(cleanData.deletedArtifactsCount || 0);
        deletedRunsCount = Number(cleanData.deletedRunsCount || 0);
        setExpandedArtifactsRunId(null);
        setExpandedJobsRunId(null);
        setRunArtifacts({});
        setRunJobs({});
      }

      // Step 2: Push all workspace files & updated android-debug.yml
      setProgressStep(
        runAfterPush
          ? "Step 2/2: Pushing files & running Android APK workflow..."
          : "Pushing workspace files..."
      );
      const pushResp = await authedFetch("/api/github/push", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          owner: selectedRepo.owner,
          repo: selectedRepo.name,
          branch,
          commitMessage,
          preserveWorkflows,
          deleteOldWorkflows: shouldCleanOld,
        }),
      });
      const pushData = await pushResp.json();
      if (!pushResp.ok) {
        throw new Error(pushData.error || "Failed pushing files to GitHub.");
      }

      const allDeleted = Array.from(
        new Set([...preDeleted, ...(pushData.deletedWorkflows || [])])
      );

      setLastPushSummary({
        commitSha: pushData.commitSha,
        commitUrl: pushData.commitUrl,
        filesPushed: pushData.filesPushed,
        deletedWorkflows: allDeleted,
        deletedRunsCount,
        deletedArtifactsCount,
      });

      const cleanupSummary = [
        allDeleted.length > 0 ? `${allDeleted.length} workflow(s)` : null,
        deletedRunsCount > 0 ? `${deletedRunsCount} old run(s)` : null,
        deletedArtifactsCount > 0 ? `${deletedArtifactsCount} artifact(s)` : null,
      ]
        .filter(Boolean)
        .join(", ");

      // Step 3: Trigger Android Debug APK & Bundle workflow (skipping duplicate if push already started it)
      if (runAfterPush) {
        let alreadyTriggeredByPush = false;
        if (branch === "main" || branch === "master") {
          await new Promise((r) => setTimeout(r, 2000));
          try {
            const checkResp = await authedFetch(
              `/api/github/repos/${encodeURIComponent(
                selectedRepo.owner
              )}/${encodeURIComponent(
                selectedRepo.name
              )}/workflows?branch=${encodeURIComponent(branch)}`,
              { signal: controller.signal }
            );
            if (checkResp.ok) {
              const checkData = (await checkResp.json()) as {
                runs?: WorkflowRunItem[];
              };
              alreadyTriggeredByPush = Boolean(
                checkData.runs?.some(
                  (r) =>
                    r.status !== "completed" &&
                    /android debug/i.test(r.name) &&
                    r.headBranch === branch
                )
              );
            }
          } catch {
            // fall through to dispatch
          }
        }

        if (alreadyTriggeredByPush) {
          onNotify(
            "info",
            `${cleanupSummary ? `Cleaned ${cleanupSummary}, pushed` : "Pushed"} ${
              pushData.filesPushed
            } files, and Android Debug build is running on ${branch}!`
          );
        } else {
          const dispatchResp = await authedFetch(
            `/api/github/repos/${encodeURIComponent(
              selectedRepo.owner
            )}/${encodeURIComponent(
              selectedRepo.name
            )}/workflows/${encodeURIComponent("android-debug.yml")}/dispatch`,
            {
              method: "POST",
              signal: controller.signal,
              body: JSON.stringify({ branch }),
            }
          );
          const dispatchData = await dispatchResp.json();
          if (!dispatchResp.ok) {
            onNotify(
              "error",
              `Pushed ${pushData.filesPushed} files, but workflow run failed: ${dispatchData.error}`
            );
          } else {
            onNotify(
              "info",
              `${cleanupSummary ? `Cleaned ${cleanupSummary}, pushed` : "Pushed"} ${
                pushData.filesPushed
              } files, and started Android Debug build on ${branch}!`
            );
          }
        }
      } else {
        onNotify(
          "info",
          `Pushed ${pushData.filesPushed} files to ${selectedRepo.fullName} (${branch})${
            cleanupSummary ? ` · Cleaned ${cleanupSummary}` : ""
          }.`
        );
      }

      await loadWorkflows();
      if (runAfterPush) {
        setTimeout(() => {
          loadWorkflows();
        }, 2500);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      onNotify("error", err instanceof Error ? err.message : "Push failed.");
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      setBusyAction(null);
      setProgressStep(null);
    }
  };

  const handleDeleteWorkflowFile = async (wf: WorkflowFileItem) => {
    if (!selectedRepo) return;
    setBusyAction(`del-wf:${wf.path}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/workflow-file`,
        {
          method: "DELETE",
          body: JSON.stringify({
            path: wf.path,
            sha: wf.sha,
            branch,
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed deleting workflow.");
      onNotify("info", `Deleted workflow ${wf.name}`);
      await loadWorkflows();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteOldWorkflowsOnly = async () => {
    if (!selectedRepo) return;
    setBusyAction("del-old");
    try {
      const keepPaths = preserveWorkflows
        ? [".github/workflows/ci.yml", ".github/workflows/android-debug.yml"]
        : [".github/workflows/android-debug.yml"];
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/delete-old-workflows`,
        {
          method: "POST",
          body: JSON.stringify({
            branch,
            keepPaths,
            deleteOldArtifacts: true,
            deleteOldRuns: true,
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed cleaning workflows and artifacts.");
      const wfCount = (data.deletedPaths || []).length;
      const runCount = Number(data.deletedRunsCount || 0);
      const artCount = Number(data.deletedArtifactsCount || 0);
      setExpandedArtifactsRunId(null);
      setExpandedJobsRunId(null);
      setRunArtifacts({});
      setRunJobs({});
      const parts = [
        wfCount > 0 ? `${wfCount} old workflow file(s)` : null,
        runCount > 0 ? `${runCount} completed run(s)` : null,
        artCount > 0 ? `${artCount} old artifact(s)` : null,
      ].filter(Boolean);
      onNotify(
        "info",
        parts.length > 0
          ? `Deleted ${parts.join(", ")}.`
          : "No old workflows, completed runs, or artifacts found."
      );
      await loadWorkflows();
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Cleanup failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunWorkflow = async (workflowIdOrFile: string | number, label: string) => {
    if (!selectedRepo) return;
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    setBusyAction(`run:${workflowIdOrFile}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(
          selectedRepo.name
        )}/workflows/${encodeURIComponent(String(workflowIdOrFile))}/dispatch`,
        {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({ branch }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not dispatch workflow.");
      onNotify("info", `Triggered "${label}" on branch ${branch}.`);
      setTimeout(() => {
        loadWorkflows();
      }, 1500);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      onNotify("error", err instanceof Error ? err.message : "Run failed.");
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      setBusyAction(null);
    }
  };

  const handleCancelRun = async (runId: number, runNumber: number) => {
    if (!selectedRepo) return;
    setBusyAction(`cancel-run:${runId}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/runs/${runId}/cancel`,
        { method: "POST" }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed cancelling workflow run.");
      onNotify("info", `Requested cancellation for run #${runNumber}.`);
      setTimeout(() => {
        loadWorkflows();
      }, 1200);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRerunRun = async (runId: number, runNumber: number) => {
    if (!selectedRepo) return;
    setBusyAction(`rerun:${runId}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/runs/${runId}/rerun`,
        { method: "POST" }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed re-running workflow.");
      onNotify("info", `Re-running workflow #${runNumber}.`);
      setTimeout(() => {
        loadWorkflows();
      }, 1200);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Re-run failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteRun = async (runId: number) => {
    if (!selectedRepo) return;
    setBusyAction(`del-run:${runId}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/runs/${runId}`,
        { method: "DELETE" }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed deleting run.");
      setRuns((prev) => prev.filter((r) => r.id !== runId));
      onNotify("info", `Removed workflow run #${runId}`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not delete run.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleArtifacts = async (runId: number) => {
    if (!selectedRepo) return;
    if (expandedArtifactsRunId === runId) {
      setExpandedArtifactsRunId(null);
      return;
    }
    setExpandedArtifactsRunId(runId);
    if (runArtifacts[runId]) return;

    setBusyAction(`artifacts:${runId}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/runs/${runId}/artifacts`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not load artifacts.");
      setRunArtifacts((prev) => ({ ...prev, [runId]: data.artifacts || [] }));
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed loading artifacts.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadArtifact = async (artifact: RunArtifactItem) => {
    if (!selectedRepo) return;
    setBusyAction(`dl-art:${artifact.id}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(
          selectedRepo.name
        )}/artifacts/${artifact.id}/download?name=${encodeURIComponent(artifact.name)}`
      );
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || "Artifact download failed.");
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${artifact.name}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify("info", `Downloaded ${artifact.name}.zip`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Download failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleJobs = async (runId: number) => {
    if (!selectedRepo) return;
    if (expandedJobsRunId === runId) {
      setExpandedJobsRunId(null);
      return;
    }
    setExpandedJobsRunId(runId);

    setBusyAction(`jobs:${runId}`);
    try {
      const resp = await authedFetch(
        `/api/github/repos/${encodeURIComponent(
          selectedRepo.owner
        )}/${encodeURIComponent(selectedRepo.name)}/runs/${runId}/jobs`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not load step details.");
      setRunJobs((prev) => ({
        ...prev,
        [runId]: {
          jobs: data.jobs || [],
          errorLogTail: data.errorLogTail || null,
        },
      }));
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed loading run steps.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleFilesPreview = async () => {
    if (showFilesList) {
      setShowFilesList(false);
      return;
    }
    setShowFilesList(true);
    if (workspaceFiles.length === 0 && auth) {
      try {
        const resp = await authedFetch("/api/github/workspace-files");
        const data = await resp.json();
        if (resp.ok) setWorkspaceFiles(data.files || []);
      } catch {
        // ignore
      }
    }
  };

  // Disconnected State: Connect GitHub Account
  if (!auth) {
    if (isAndroidNativeApp()) {
      return (
        <div className="mx-auto max-w-xl rounded-2xl border border-black/10 bg-white p-6 text-center dark:border-white/10 dark:bg-[#111216]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]">
            <Github className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
            GitHub Sync & CI Runs on Web Studio
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            This installed Android app runs 100% offline with local storage, device gallery albums, and on-device face mask detection. Use the web workspace to push source code and run GitHub Actions APK builds.
          </p>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="border-b border-black/10 pb-4 dark:border-white/10">
          <div className="flex items-center gap-2 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
            <Github className="h-4 w-4" />
            <span>Direct AI Studio · GitHub Sync & Actions</span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-zinc-900 dark:text-white md:text-2xl">
            Connect GitHub Account
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Push all {config?.workspaceFileCount ?? "workspace"} project files, delete old workflows, and run GitHub Actions workflows in one click right here.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Card 1: Instant Personal Access Token (Works immediately) */}
          <div className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111216]">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                <KeyRound className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Connect with GitHub Token (Instant)</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Works immediately without creating a GitHub OAuth App. Token stays only in server memory for your active session.
              </p>

              <a
                href="https://github.com/settings/tokens/new?scopes=repo,workflow&description=KromaVault-AIStudio"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
              >
                <span>Generate token on GitHub (repo + workflow)</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <form onSubmit={handleConnectWithToken} className="mt-4 space-y-3">
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="ghp_... or github_pat_..."
                autoComplete="off"
                className="h-11 w-full rounded-xl border border-black/10 bg-zinc-50 px-3 font-mono-tabular text-xs text-zinc-900 outline-none focus:border-[#2563EB] dark:border-white/10 dark:bg-[#0B0C0F] dark:text-white"
              />
              <button
                type="submit"
                disabled={connecting || !tokenInput.trim()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {connecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Github className="h-4 w-4" />
                )}
                <span>Connect GitHub Account</span>
              </button>
            </form>
          </div>

          {/* Card 2: GitHub OAuth App Popup */}
          <div className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111216]">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                  <Github className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>GitHub OAuth Popup</span>
                </div>
                <span
                  className={`text-[11px] font-medium ${
                    config?.oauthConfigured ? "text-emerald-500" : "text-amber-500"
                  }`}
                >
                  {config?.oauthConfigured ? "OAuth Ready" : "Needs Secrets"}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Sign in via GitHub OAuth popup. Requires <span className="font-mono-tabular">GITHUB_CLIENT_ID</span> &amp; <span className="font-mono-tabular">GITHUB_CLIENT_SECRET</span> in AI Studio Secrets.
              </p>

              {config?.callbackUrl && (
                <div className="mt-3 rounded-xl border border-black/10 bg-zinc-50 p-2.5 dark:border-white/10 dark:bg-[#0B0C0F]">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    OAuth Callback URL
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="truncate font-mono-tabular text-[11px] text-zinc-800 dark:text-zinc-200">
                      {config.callbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(config.callbackUrl);
                        onNotify("info", "Copied OAuth callback URL.");
                      }}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
                      aria-label="Copy callback URL"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {pendingOAuth ? (
              <div className="mt-4 space-y-2">
                <a
                  href={pendingOAuth.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Waiting for GitHub · Open Authorization</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPendingOAuth(null);
                    setConnecting(false);
                  }}
                  className="flex h-9 w-full items-center justify-center rounded-xl border border-black/10 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={connecting || !config?.oauthConfigured}
                className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-black/10 bg-zinc-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-45 dark:border-white/10 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Github className="h-4 w-4" />
                <span>Continue with GitHub OAuth</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const missingWorkflowScope =
    auth.scopes.length > 0 && !auth.scopes.includes("workflow");

  // Connected State: Repo selector + One-Click Push / Clean Workflows / Run Workflow
  return (
    <div className="space-y-6">
      {/* Header Bar with Account Info */}
      <div className="flex flex-col gap-4 border-b border-black/10 pb-4 dark:border-white/10 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <img
            src={auth.user.avatar_url}
            alt={auth.user.login}
            className="h-11 w-11 rounded-full border border-black/10 dark:border-white/15"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white md:text-xl">
                @{auth.user.login}
              </h1>
              <span className="text-xs font-medium text-emerald-500">Connected</span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {auth.user.name ? `${auth.user.name} · ` : ""}
              One-click push, delete old workflows & run GitHub Actions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadRepos}
            disabled={loadingRepos}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/10 bg-white px-3.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200 dark:hover:bg-white/10"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingRepos ? "animate-spin" : ""}`}
            />
            <span>Refresh Repos</span>
          </button>

          <button
            type="button"
            onClick={handleDisconnect}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/10 bg-white px-3.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:border-white/10 dark:bg-[#111216] dark:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {missingWorkflowScope && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Your token does not list the <span className="font-mono-tabular">workflow</span> scope. Pushing or deleting files inside <span className="font-mono-tabular">.github/workflows/</span> requires a token with both <span className="font-mono-tabular">repo</span> and <span className="font-mono-tabular">workflow</span> scopes.
          </span>
        </div>
      )}

      {/* Repository + Branch Picker */}
      <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111216] md:p-5">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Target Repository
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <FolderGit2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <select
                  value={selectedRepoFullName}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedRepoFullName(next);
                    setExpandedArtifactsRunId(null);
                    setExpandedJobsRunId(null);
                    setRunArtifacts({});
                    setRunJobs({});
                    const found = repos.find((r) => r.fullName === next);
                    if (found) setBranch(found.defaultBranch || "main");
                  }}
                  className="h-11 w-full rounded-xl border border-black/10 bg-zinc-50 pl-9 pr-3 text-xs font-medium text-zinc-900 outline-none focus:border-[#2563EB] dark:border-white/10 dark:bg-[#0B0C0F] dark:text-white"
                >
                  {repos.length === 0 && (
                    <option value="">No repositories found</option>
                  )}
                  {repos.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {r.fullName} {r.isPrivate ? "(Private)" : "(Public)"}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowNewRepoForm((v) => !v)}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-black/10 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#0B0C0F] dark:text-white dark:hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Repo</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Branch
            </label>
            <div className="relative">
              <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="h-11 w-full rounded-xl border border-black/10 bg-zinc-50 pl-8 pr-3 font-mono-tabular text-xs text-zinc-900 outline-none focus:border-[#2563EB] dark:border-white/10 dark:bg-[#0B0C0F] dark:text-white"
              />
            </div>
          </div>

          <div className="md:col-span-4">
            <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Commit Message
            </label>
            <div className="relative">
              <GitCommitHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="h-11 w-full rounded-xl border border-black/10 bg-zinc-50 pl-8 pr-3 text-xs text-zinc-900 outline-none focus:border-[#2563EB] dark:border-white/10 dark:bg-[#0B0C0F] dark:text-white"
              />
            </div>
          </div>
        </div>

        {showNewRepoForm && (
          <form
            onSubmit={handleCreateRepo}
            className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/5 p-3"
          >
            <input
              type="text"
              value={newRepoName}
              onChange={(e) => setNewRepoName(e.target.value)}
              placeholder="repository-name"
              className="h-10 min-w-[200px] flex-1 rounded-xl border border-black/10 bg-white px-3 font-mono-tabular text-xs text-zinc-900 dark:border-white/10 dark:bg-[#0B0C0F] dark:text-white"
            />
            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={newRepoPrivate}
                onChange={(e) => setNewRepoPrivate(e.target.checked)}
                className="h-4 w-4 rounded accent-[#2563EB]"
              />
              <span>Private repo</span>
            </label>
            <button
              type="submit"
              disabled={creatingRepo || !newRepoName.trim()}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {creatingRepo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Create Repo</span>
            </button>
          </form>
        )}

        {/* Primary One-Click Actions */}
        <div className="mt-5 flex flex-col gap-3 border-t border-black/10 pt-4 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={Boolean(busyAction) || !selectedRepo}
              onClick={() => handlePushAll(true)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {busyAction === "all-in-one" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Rocket className="h-4 w-4" />
              )}
              <span>
                {preserveWorkflows
                  ? "One-Click: Delete Old & Artifacts, Push & Run"
                  : "One-Click: Clean All & Artifacts, Push & Run"}
              </span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction) || !selectedRepo}
              onClick={() => handlePushAll(false)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-zinc-50 px-4 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 dark:border-white/10 dark:bg-[#1A1D24] dark:text-white dark:hover:bg-[#232733]"
            >
              {busyAction === "push" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UploadCloud className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
              )}
              <span>Push All ({config?.workspaceFileCount ?? "…"} Files)</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction) || !selectedRepo}
              onClick={handleDeleteOldWorkflowsOnly}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-400"
            >
              {busyAction === "del-old" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              <span>1. Delete Old &amp; Artifacts</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction) || !selectedRepo}
              onClick={() =>
                handleRunWorkflow("android-debug.yml", "Android Debug APK & Bundle")
              }
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-400"
            >
              {busyAction === "run:android-debug.yml" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              <span>2. Run Workflow</span>
            </button>

            {busyAction && activeAbortRef.current && (
              <button
                type="button"
                onClick={handleCancelActiveRequest}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-600 hover:bg-amber-500/20 dark:text-amber-300"
              >
                <StopCircle className="h-4 w-4" />
                <span>Cancel Request</span>
              </button>
            )}
          </div>

          {progressStep && (
            <div className="flex items-center gap-2 rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/10 px-3.5 py-2 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>{progressStep}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={preserveWorkflows}
                  onChange={(e) => setPreserveWorkflows(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#2563EB]"
                />
                <span>Keep repo&apos;s ci.yml untouched (still pushes android-debug.yml)</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={deleteOldOnPush}
                  onChange={(e) => setDeleteOldOnPush(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#2563EB]"
                />
                <span>Delete old workflows, runs &amp; artifacts first when pushing</span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleFilesPreview}
                className="font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
              >
                {showFilesList ? "Hide workspace files" : "Preview files to push"}
              </button>
              {selectedRepo && isSafeGitHubHttpsUrl(selectedRepo.htmlUrl) && (
                <a
                  href={selectedRepo.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:underline dark:text-zinc-300"
                >
                  <span>Open Repo</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {lastPushSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              <span>
                Pushed{" "}
                <strong className="font-mono-tabular">
                  {lastPushSummary.filesPushed}
                </strong>{" "}
                files · Commit{" "}
                <code className="font-mono-tabular">
                  {lastPushSummary.commitSha.slice(0, 7)}
                </code>
                {lastPushSummary.deletedWorkflows.length > 0 &&
                  ` · Deleted ${lastPushSummary.deletedWorkflows.length} workflow(s)`}
                {Boolean(lastPushSummary.deletedRunsCount) &&
                  ` · Deleted ${lastPushSummary.deletedRunsCount} old run(s)`}
                {Boolean(lastPushSummary.deletedArtifactsCount) &&
                  ` · Deleted ${lastPushSummary.deletedArtifactsCount} artifact(s)`}
              </span>
              {isSafeGitHubHttpsUrl(lastPushSummary.commitUrl) && (
                <a
                  href={lastPushSummary.commitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  <span>View Commit</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {showFilesList && (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-black/10 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#0B0C0F]">
              <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {workspaceFiles.map((f) => (
                  <div
                    key={f.path}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] text-zinc-700 dark:text-zinc-300"
                  >
                    <span className="truncate font-mono-tabular">{f.path}</span>
                    <span className="shrink-0 font-mono-tabular text-zinc-400">
                      {formatBytes(f.sizeBytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Workflows & Actions Runs Grid */}
      {selectedRepo && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left: .github/workflows Files + 1-Click Run */}
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111216]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Repository Workflows
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Run any workflow in 1 click or delete old `.github/workflows` files.
                </p>
              </div>
              <button
                type="button"
                onClick={loadWorkflows}
                disabled={loadingWorkflows}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                aria-label="Refresh workflows"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loadingWorkflows ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {workflowFiles.length === 0 && actionsWorkflows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-black/15 p-6 text-center text-xs text-zinc-500 dark:border-white/15 dark:text-zinc-400">
                  No workflow files in <span className="font-mono-tabular">{selectedRepo.fullName}</span> yet. Click{" "}
                  <strong>Push All Files</strong> above to push{" "}
                  <span className="font-mono-tabular">.github/workflows/ci.yml</span>.
                </div>
              ) : (
                workflowFiles.map((wf) => {
                  const matchedAction = actionsWorkflows.find(
                    (a) => a.path === wf.path
                  );
                  return (
                    <div
                      key={wf.path}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#0B0C0F]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileCode2 className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                            {matchedAction?.name || wf.name}
                          </div>
                          <div className="truncate font-mono-tabular text-[11px] text-zinc-500">
                            {wf.path}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            handleRunWorkflow(
                              wf.name,
                              matchedAction?.name || wf.name
                            )
                          }
                          className="flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                        >
                          {busyAction === `run:${wf.name}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>Run</span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => handleDeleteWorkflowFile(wf)}
                          className="flex h-9 items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-400"
                          title="Delete this workflow file"
                        >
                          {busyAction === `del-wf:${wf.path}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Workflow Runs */}
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111216]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Recent Workflow Runs
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  The single native <span className="font-mono-tabular">app-debug.apk</span>{" "}
                  artifact appears under{" "}
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    Android Debug APK &amp; Bundle
                  </strong>{" "}
                  runs.
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-zinc-500">
                {runs.length} runs
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {runs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-black/15 p-6 text-center text-xs text-zinc-500 dark:border-white/15 dark:text-zinc-400">
                  No workflow runs yet. Trigger a run with one click.
                </div>
              ) : (
                runs.map((run) => {
                  const isSuccess = run.conclusion === "success";
                  const isFail =
                    run.conclusion === "failure" || run.conclusion === "cancelled";
                  const artifactsOpen = expandedArtifactsRunId === run.id;
                  const artifactsList = runArtifacts[run.id];
                  const jobsOpen = expandedJobsRunId === run.id;
                  const jobsData = runJobs[run.id];
                  return (
                    <div
                      key={run.id}
                      className="rounded-xl border border-black/10 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#0B0C0F]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {run.status !== "completed" ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2563EB]" />
                          ) : isSuccess ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                          ) : isFail ? (
                            <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                          ) : (
                            <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                              {run.name} #{run.runNumber}
                            </div>
                            <div className="truncate font-mono-tabular text-[11px] text-zinc-500">
                              {run.headBranch} · {run.event} ·{" "}
                              {run.conclusion || run.status}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isSuccess && (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => handleToggleArtifacts(run.id)}
                              className="flex h-8 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-400"
                              title="Show downloadable debug APK / bundle artifacts"
                            >
                              {busyAction === `artifacts:${run.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Package className="h-3 w-3" />
                              )}
                              <span>Bundles</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleToggleJobs(run.id)}
                            className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium disabled:opacity-50 ${
                              isFail
                                ? "border-rose-500/40 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                                : "border-black/10 text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                            }`}
                            title="Inspect workflow steps and error logs"
                          >
                            {busyAction === `jobs:${run.id}` ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <FileCode2 className="h-3 w-3" />
                            )}
                            <span>{isFail ? "Error" : "Steps"}</span>
                          </button>
                          {run.status !== "completed" ? (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => handleCancelRun(run.id, run.runNumber)}
                              className="flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-600 hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-300"
                              title="Cancel running workflow"
                            >
                              {busyAction === `cancel-run:${run.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <StopCircle className="h-3 w-3" />
                              )}
                              <span>Cancel</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => handleRerunRun(run.id, run.runNumber)}
                              className="flex h-8 items-center gap-1 rounded-lg border border-black/10 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                              title="Re-run workflow"
                            >
                              {busyAction === `rerun:${run.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3 w-3" />
                              )}
                              <span>Re-run</span>
                            </button>
                          )}
                          {isSafeGitHubHttpsUrl(run.htmlUrl) && (
                            <a
                              href={run.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex h-8 items-center gap-1 rounded-lg border border-black/10 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                            >
                              <span>Logs</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleDeleteRun(run.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                            aria-label={`Delete run ${run.runNumber}`}
                            title="Delete workflow run"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {jobsOpen && (
                        <div className="mt-2.5 space-y-2 border-t border-black/10 pt-2.5 dark:border-white/10">
                          {!jobsData ? (
                            <div className="text-[11px] text-zinc-500">Loading step details…</div>
                          ) : (
                            <>
                              {jobsData.jobs.map((job) => (
                                <div key={job.id} className="space-y-1">
                                  <div className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                                    Job: {job.name} ({job.conclusion || job.status})
                                  </div>
                                  <div className="space-y-0.5 pl-2">
                                    {job.steps.map((st) => (
                                      <div
                                        key={st.number}
                                        className={`flex items-center gap-1.5 font-mono-tabular text-[11px] ${
                                          st.conclusion === "failure"
                                            ? "font-semibold text-rose-500"
                                            : st.conclusion === "success"
                                              ? "text-emerald-600 dark:text-emerald-400"
                                              : st.status === "in_progress"
                                                ? "text-[#2563EB]"
                                                : "text-zinc-500"
                                        }`}
                                      >
                                        <span>
                                          {st.conclusion === "success"
                                            ? "✓"
                                            : st.conclusion === "failure"
                                              ? "✕"
                                              : st.status === "in_progress"
                                                ? "●"
                                                : "○"}
                                        </span>
                                        <span className="truncate">{st.name}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                              {jobsData.errorLogTail && (
                                <pre className="max-h-56 overflow-auto rounded-lg border border-rose-500/30 bg-[#08090C] p-2.5 font-mono-tabular text-[10px] leading-relaxed text-rose-200">
                                  {jobsData.errorLogTail}
                                </pre>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {artifactsOpen && (
                        <div className="mt-2.5 space-y-1.5 border-t border-black/10 pt-2.5 dark:border-white/10">
                          {!artifactsList ? (
                            <div className="text-[11px] text-zinc-500">Loading build bundles…</div>
                          ) : artifactsList.length === 0 ? (
                            <div className="text-[11px] text-zinc-500">
                              No build artifacts uploaded by this workflow run.
                            </div>
                          ) : (
                            artifactsList.map((art) => (
                              <div
                                key={art.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-black/10 bg-white px-2.5 py-2 dark:border-white/10 dark:bg-[#111216]"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-mono-tabular text-[11px] font-semibold text-zinc-900 dark:text-white">
                                    {art.name}.zip
                                  </div>
                                  <div className="font-mono-tabular text-[10px] text-zinc-500">
                                    {formatBytes(art.sizeInBytes)}
                                    {art.expired ? " · Expired" : ""}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={art.expired || Boolean(busyAction)}
                                  onClick={() => handleDownloadArtifact(art)}
                                  className="flex h-8 items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                                >
                                  {busyAction === `dl-art:${art.id}` ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Download className="h-3 w-3" />
                                  )}
                                  <span>Download</span>
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
