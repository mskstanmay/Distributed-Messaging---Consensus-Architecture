"use client";

import { useEffect, useState } from "react";

type AuthTokenResponse = {
  accessToken: string;
};

type AdminSnapshotDto = {
  generatedAt: string;
  topics: Array<{
    id: string;
    name: string;
    memo: string;
    partitions: number;
    retentionHours: number;
    status: "ACTIVE" | "PAUSED";
  }>;
  latestMessage: {
    totalMessages: number;
    latestSequence: number;
  };
  mirror: {
    mode: "mock" | "testnet" | "mainnet";
    lastMirroredSequence: number;
    lag: number;
    mirroredEvents: number;
    lastPollAt: string | null;
  };
  health: Array<{
    name: string;
    ok: boolean;
    detail: string;
  }>;
};

const fallbackSnapshot: AdminSnapshotDto = {
  generatedAt: new Date().toISOString(),
  topics: [],
  latestMessage: {
    totalMessages: 0,
    latestSequence: 0,
  },
  mirror: {
    mode: "mock",
    lastMirroredSequence: 0,
    lag: 0,
    mirroredEvents: 0,
    lastPollAt: null,
  },
  health: [],
};

const dashboardScopes = ["admin:read", "topics:read", "messages:read"];

async function issueBootstrapToken(): Promise<string> {
  const response = await fetch("/api/v1/auth/token", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      subject: "dashboard-demo",
      scopes: dashboardScopes,
      roles: ["demo-admin"],
      ttlSeconds: 3600,
    }),
  });

  if (!response.ok) {
    throw new Error(`Token bootstrap failed with ${response.status}`);
  }

  const payload = (await response.json()) as AuthTokenResponse;
  return payload.accessToken;
}

async function fetchSnapshot(accessToken: string): Promise<AdminSnapshotDto> {
  const response = await fetch("/api/v1/admin/snapshot", {
    cache: "no-store",
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Dashboard snapshot failed with ${response.status}`);
  }

  return (await response.json()) as AdminSnapshotDto;
}

export default function DashboardPage() {
  const [snapshot, setSnapshot] = useState<AdminSnapshotDto>(fallbackSnapshot);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let accessToken = "";

    async function refresh() {
      try {
        if (!accessToken) {
          accessToken = await issueBootstrapToken();
        }

        const payload = await fetchSnapshot(accessToken);
        if (active) {
          setSnapshot(payload);
          setError(null);
        }
      } catch (nextError) {
        if (active) {
          setError((nextError as Error).message);
        }
      }
    }

    void refresh();
    const interval = window.setInterval(() => {
      void refresh();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return (
    <main className="min-h-screen px-6 py-8 text-ink md:px-10">
      <section className="mx-auto max-w-7xl">
        <div className="rounded-[2rem] border border-white/60 bg-[var(--panel)] p-8 shadow-panel backdrop-blur">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.3em] text-ember">
                HCS Mesh V1 Control Plane
              </p>
              <h1 className="mt-2 text-4xl font-semibold tracking-tight md:text-6xl">
                Honest Platform Snapshot
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 md:text-lg">
                Example dashboard for the stable v1 platform API. It bootstraps a local demo token,
                reads only documented endpoints, and reflects the durable platform state instead of
                hard-coded topology claims.
              </p>
            </div>
            <div className="rounded-3xl border border-[var(--line)] bg-[var(--panel-strong)] px-5 py-4">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Snapshot
              </p>
              <p className="mt-2 text-sm text-slate-700">{snapshot.generatedAt}</p>
              {error ? <p className="mt-2 text-sm text-ember">{error}</p> : null}
            </div>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-[1.6rem] border border-[var(--line)] bg-white/70 p-5 shadow-sm">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Topics
              </p>
              <p className="mt-3 text-3xl font-semibold">{snapshot.topics.length}</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">Durably stored topic definitions.</p>
            </article>
            <article className="rounded-[1.6rem] border border-[var(--line)] bg-white/70 p-5 shadow-sm">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Messages
              </p>
              <p className="mt-3 text-3xl font-semibold">{snapshot.latestMessage.totalMessages}</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">Canonical messages persisted in PostgreSQL.</p>
            </article>
            <article className="rounded-[1.6rem] border border-[var(--line)] bg-white/70 p-5 shadow-sm">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Latest Sequence
              </p>
              <p className="mt-3 text-3xl font-semibold">{snapshot.latestMessage.latestSequence}</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">Monotonic mock-Hedera sequence assignment.</p>
            </article>
            <article className="rounded-[1.6rem] border border-[var(--line)] bg-white/70 p-5 shadow-sm">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Mirror Lag
              </p>
              <p className="mt-3 text-3xl font-semibold">{snapshot.mirror.lag}</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">At-least-once mirror worker backlog.</p>
            </article>
          </div>
        </div>

        <div className="mt-8 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-[2rem] border border-[var(--line)] bg-[var(--panel-strong)] p-6 shadow-panel">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                  Topics
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Stable stream catalog</h2>
              </div>
              <div className="rounded-full bg-[var(--accent-soft)] px-4 py-2 text-sm font-medium text-ember">
                {snapshot.topics.length} known
              </div>
            </div>

            <div className="mt-5 grid gap-4">
              {snapshot.topics.length === 0 ? (
                <article className="rounded-[1.4rem] border border-dashed border-[var(--line)] bg-white/70 p-5 text-sm text-slate-600">
                  No topics exist yet. Create one through `POST /v1/topics`, then publish to `POST /v1/topics/:topicId/messages`.
                </article>
              ) : (
                snapshot.topics.map((topic) => (
                  <article
                    key={topic.id}
                    className="grid gap-3 rounded-[1.4rem] border border-[var(--line)] bg-white/80 p-5 md:grid-cols-[1fr_auto_auto]"
                  >
                    <div>
                      <h3 className="text-lg font-semibold">{topic.id}</h3>
                      <p className="text-sm text-slate-600">{topic.memo}</p>
                    </div>
                    <div className="text-sm text-slate-600">
                      <p className="font-[var(--font-ibm-plex-mono)] uppercase tracking-[0.2em] text-slate-500">
                        Partitions
                      </p>
                      <p className="mt-1 text-base font-semibold text-ink">{topic.partitions}</p>
                    </div>
                    <div className="text-sm text-slate-600">
                      <p className="font-[var(--font-ibm-plex-mono)] uppercase tracking-[0.2em] text-slate-500">
                        Retention
                      </p>
                      <p className="mt-1 text-base font-semibold text-ink">{topic.retentionHours}h</p>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>

          <section className="space-y-6">
            <article className="rounded-[2rem] border border-[var(--line)] bg-[var(--panel-strong)] p-6 shadow-panel">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Runtime Health
              </p>
              <div className="mt-4 space-y-3">
                {snapshot.health.map((dependency) => (
                  <div
                    key={dependency.name}
                    className="flex items-center justify-between rounded-2xl border border-[var(--line)] bg-white/75 px-4 py-3"
                  >
                    <div>
                      <p className="font-medium">{dependency.name}</p>
                      <p className="text-sm text-slate-500">{dependency.detail}</p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        dependency.ok ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {dependency.ok ? "Healthy" : "Degraded"}
                    </span>
                  </div>
                ))}
              </div>
            </article>

            <article className="rounded-[2rem] border border-[var(--line)] bg-[var(--panel-strong)] p-6 shadow-panel">
              <p className="font-[var(--font-ibm-plex-mono)] text-xs uppercase tracking-[0.24em] text-slate-500">
                Design Notes
              </p>
              <div className="mt-4 rounded-[1.4rem] bg-slate-950 p-5 text-sm leading-7 text-slate-100">
                <p>1. PostgreSQL is the system of record for topics, messages, checkpoints, and mirror state.</p>
                <p>2. The mock Hedera provider assigns consensus metadata behind a provider interface.</p>
                <p>3. SSE is the only stable live streaming surface in v1, and it remains at-least-once.</p>
                <p>4. The dashboard intentionally uses public APIs only: token bootstrap and admin snapshot.</p>
              </div>
            </article>
          </section>
        </div>
      </section>
    </main>
  );
}
