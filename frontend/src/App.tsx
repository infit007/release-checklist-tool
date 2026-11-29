import React, { useCallback, useEffect, useMemo, useState } from 'react';

type ReleaseStatus = 'planned' | 'ongoing' | 'done';

interface Step {
  id: number;
  title: string;
  completed: boolean;
}

interface Release {
  id: string;
  name: string;
  date: string;
  status: ReleaseStatus;
  additionalInfo: string;
  steps: Step[];
  completedCount: number;
  totalSteps: number;
  createdAt: string;
  updatedAt: string;
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/graphql';

async function graphqlRequest<T>(
  query: string,
  variables?: Record<string, unknown>
): Promise<T> {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: Failed to reach GraphQL server`);
  }

  const payload = (await response.json()) as GraphQLResponse<T>;
  if (payload.errors && payload.errors.length > 0) {
    throw new Error(payload.errors.map((e) => e.message).join('; '));
  }
  if (!payload.data) {
    throw new Error('Empty response received from GraphQL server');
  }
  return payload.data;
}

const RELEASE_FIELDS = `
  id
  name
  date
  status
  additionalInfo
  completedCount
  totalSteps
  createdAt
  updatedAt
  steps {
    id
    title
    completed
  }
`;

const RELEASES_QUERY = `
  query GetReleases {
    releases {
      ${RELEASE_FIELDS}
    }
  }
`;

const CREATE_RELEASE_MUTATION = `
  mutation CreateRelease($input: CreateReleaseInput!) {
    createRelease(input: $input) {
      ${RELEASE_FIELDS}
    }
  }
`;

const TOGGLE_STEP_MUTATION = `
  mutation ToggleStep($input: ToggleStepInput!) {
    toggleStep(input: $input) {
      ${RELEASE_FIELDS}
    }
  }
`;

const UPDATE_RELEASE_INFO_MUTATION = `
  mutation UpdateReleaseInfo($input: UpdateReleaseInfoInput!) {
    updateReleaseInfo(input: $input) {
      ${RELEASE_FIELDS}
    }
  }
`;

const DELETE_RELEASE_MUTATION = `
  mutation DeleteRelease($id: ID!) {
    deleteRelease(id: $id)
  }
`;

function computeClientStatus(completedCount: number, totalSteps: number): ReleaseStatus {
  if (completedCount <= 0) return 'planned';
  if (completedCount >= totalSteps) return 'done';
  return 'ongoing';
}

function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getDefaultDateTimeInput(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

const STATUS_BADGE_STYLES: Record<ReleaseStatus, { bg: string; dot: string; label: string }> = {
  planned: {
    bg: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
    label: 'Planned',
  },
  ongoing: {
    bg: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    label: 'Ongoing',
  },
  done: {
    bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    label: 'Done',
  },
};

function StatusPill({ status }: { status: ReleaseStatus }) {
  const style = STATUS_BADGE_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${style.bg}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {style.label}
    </span>
  );
}

export default function App() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Create Release form state
  const [nameInput, setNameInput] = useState<string>('');
  const [dateInput, setDateInput] = useState<string>(getDefaultDateTimeInput);
  const [infoInput, setInfoInput] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Selected Release Additional Info draft & save feedback
  const [draftInfo, setDraftInfo] = useState<string>('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const selectedRelease = useMemo(
    () => releases.find((item) => item.id === selectedId) ?? null,
    [releases, selectedId]
  );

  useEffect(() => {
    setDraftInfo(selectedRelease?.additionalInfo ?? '');
    setSaveState('idle');
  }, [selectedRelease?.id, selectedRelease?.additionalInfo]);

  const fetchReleases = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await graphqlRequest<{ releases: Release[] }>(RELEASES_QUERY);
      setReleases(data.releases);
      setSelectedId((prev) => {
        if (prev && data.releases.some((r) => r.id === prev)) {
          return prev;
        }
        return data.releases[0]?.id ?? null;
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load releases');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReleases();
  }, [fetchReleases]);

  const handleCreateRelease = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName || !dateInput) {
      setErrorMessage('Please provide both a release name and a target date/time.');
      return;
    }

    const parsedDate = new Date(dateInput);
    if (Number.isNaN(parsedDate.getTime())) {
      setErrorMessage('Invalid release date/time.');
      return;
    }

    setIsCreating(true);
    setErrorMessage(null);

    try {
      const data = await graphqlRequest<{ createRelease: Release }>(
        CREATE_RELEASE_MUTATION,
        {
          input: {
            name: trimmedName,
            date: parsedDate.toISOString(),
            additionalInfo: infoInput.trim(),
          },
        }
      );

      const created = data.createRelease;
      setReleases((prev) =>
        [created, ...prev].sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
        )
      );
      setSelectedId(created.id);
      setNameInput('');
      setDateInput(getDefaultDateTimeInput());
      setInfoInput('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create release');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteRelease = async (release: Release, event: React.MouseEvent) => {
    event.stopPropagation();

    const confirmed = window.confirm(
      `Delete release "${release.name}"? This action cannot be undone.`
    );
    if (!confirmed) return;

    setErrorMessage(null);
    const previousReleases = releases;
    const nextReleases = releases.filter((r) => r.id !== release.id);
    setReleases(nextReleases);

    if (selectedId === release.id) {
      setSelectedId(nextReleases[0]?.id ?? null);
    }

    try {
      await graphqlRequest<{ deleteRelease: boolean }>(DELETE_RELEASE_MUTATION, {
        id: release.id,
      });
    } catch (err) {
      setReleases(previousReleases);
      setSelectedId(release.id);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete release');
    }
  };

  const handleToggleStep = async (release: Release, stepId: number) => {
    setErrorMessage(null);
    const previousReleases = releases;

    // Optimistically update the clicked step, completed count, and status
    const optimisticSteps = release.steps.map((step) =>
      step.id === stepId ? { ...step, completed: !step.completed } : step
    );
    const optimisticCount = optimisticSteps.filter((s) => s.completed).length;
    const optimisticStatus = computeClientStatus(optimisticCount, release.totalSteps);

    const optimisticRelease: Release = {
      ...release,
      steps: optimisticSteps,
      completedCount: optimisticCount,
      status: optimisticStatus,
    };

    setReleases((prev) =>
      prev.map((item) => (item.id === release.id ? optimisticRelease : item))
    );

    try {
      const data = await graphqlRequest<{ toggleStep: Release }>(TOGGLE_STEP_MUTATION, {
        input: {
          releaseId: release.id,
          stepId,
        },
      });
      setReleases((prev) =>
        prev.map((item) => (item.id === release.id ? data.toggleStep : item))
      );
    } catch (err) {
      setReleases(previousReleases);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update step');
    }
  };

  const handleInfoBlur = async () => {
    if (!selectedRelease) return;
    if (draftInfo === selectedRelease.additionalInfo) return;

    setSaveState('saving');
    setErrorMessage(null);

    try {
      const data = await graphqlRequest<{ updateReleaseInfo: Release }>(
        UPDATE_RELEASE_INFO_MUTATION,
        {
          input: {
            releaseId: selectedRelease.id,
            additionalInfo: draftInfo,
          },
        }
      );

      setReleases((prev) =>
        prev.map((item) =>
          item.id === selectedRelease.id ? data.updateReleaseInfo : item
        )
      );
      setSaveState('saved');
    } catch (err) {
      setSaveState('idle');
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save additional information'
      );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                Release Checklist Tool
              </h1>
              <p className="text-xs text-slate-500">
                Standardized 8-step production release verification &amp; status tracking
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchReleases()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            Refresh
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="rounded px-2 py-0.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Two-Column Responsive Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Create Form + Releases List */}
          <div className="space-y-6 lg:col-span-5 xl:col-span-4">
            {/* Create Release Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Create Release</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Schedule a new release with all 8 verification steps initialized.
              </p>

              <form onSubmit={handleCreateRelease} className="mt-4 space-y-3.5">
                <div>
                  <label
                    htmlFor="release-name"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Release Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="release-name"
                    type="text"
                    required
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. v2.6.0 - Checkout Service"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="release-date"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Target Date &amp; Time <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="release-date"
                    type="datetime-local"
                    required
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="release-info"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Additional Info <span className="text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="release-info"
                    rows={2}
                    value={infoInput}
                    onChange={(e) => setInfoInput(e.target.value)}
                    placeholder="Deployment notes, feature flags, owner..."
                    className="mt-1 block w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isCreating}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCreating ? 'Creating Release...' : 'Create Release'}
                </button>
              </form>
            </section>

            {/* All Releases Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">All Releases</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {releases.length}
                </span>
              </div>

              {isLoading && releases.length === 0 ? (
                <div className="mt-4 space-y-3">
                  {[1, 2].map((skeleton) => (
                    <div
                      key={skeleton}
                      className="h-20 animate-pulse rounded-lg border border-slate-100 bg-slate-100"
                    />
                  ))}
                </div>
              ) : releases.length === 0 ? (
                <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  No releases yet. Create your first release above.
                </div>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {releases.map((release) => {
                    const isSelected = release.id === selectedId;
                    return (
                      <li key={release.id}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedId(release.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedId(release.id);
                            }
                          }}
                          className={`group cursor-pointer rounded-lg border p-3.5 transition ${
                            isSelected
                              ? 'border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-500/20'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h3 className="truncate text-sm font-semibold text-slate-900">
                                {release.name}
                              </h3>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {formatDateTime(release.date)}
                              </p>
                            </div>

                            <StatusPill status={release.status} />
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span className="font-medium text-slate-700">
                                {release.completedCount}/{release.totalSteps}
                              </span>
                              <span>steps</span>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => void handleDeleteRelease(release, e)}
                              aria-label={`Delete ${release.name}`}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <svg
                                className="h-3.5 w-3.5"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M3 6h18" />
                                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                              </svg>
                              Delete
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right Column: Selected Release Detail */}
          <div className="lg:col-span-7 xl:col-span-8">
            {!selectedRelease ? (
              <section className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <svg
                    className="h-6 w-6"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-900">
                  No Release Selected
                </h2>
                <p className="mt-1 max-w-sm text-sm text-slate-500">
                  Select a release from the list or create a new release to inspect and
                  update its 8-step checklist.
                </p>
              </section>
            ) : (
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                {/* Detail Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-xl font-bold text-slate-900">
                        {selectedRelease.name}
                      </h2>
                      <StatusPill status={selectedRelease.status} />
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      Scheduled for {formatDateTime(selectedRelease.date)}
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      Progress
                    </span>
                    <p className="text-lg font-bold text-slate-900">
                      {selectedRelease.completedCount} / {selectedRelease.totalSteps}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-4">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        selectedRelease.status === 'done'
                          ? 'bg-emerald-500'
                          : selectedRelease.status === 'ongoing'
                            ? 'bg-amber-500'
                            : 'bg-slate-300'
                      }`}
                      style={{
                        width: `${Math.round(
                          (selectedRelease.completedCount / selectedRelease.totalSteps) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* 8-Step Checklist */}
                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Release Verification Checklist
                  </h3>
                  <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {selectedRelease.steps.map((step) => (
                      <li key={step.id}>
                        <label
                          className={`flex cursor-pointer items-center gap-3.5 px-4 py-3.5 transition ${
                            step.completed
                              ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                              : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={step.completed}
                            onChange={() => void handleToggleStep(selectedRelease, step.id)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                              step.completed
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-300 bg-white text-transparent'
                            }`}
                          >
                            <svg
                              className="h-3.5 w-3.5"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          </span>
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                            {step.id}
                          </span>
                          <span
                            className={`text-sm font-medium transition ${
                              step.completed
                                ? 'text-slate-500 line-through'
                                : 'text-slate-800'
                            }`}
                          >
                            {step.title}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Additional Information */}
                <div className="mt-6">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="selected-release-info"
                      className="text-sm font-semibold text-slate-900"
                    >
                      Additional Information
                    </label>
                    <span className="text-xs text-slate-400">
                      {saveState === 'saving'
                        ? 'Saving...'
                        : saveState === 'saved'
                          ? 'Saved'
                          : 'Auto-saves when you leave the field'}
                    </span>
                  </div>
                  <textarea
                    id="selected-release-info"
                    rows={4}
                    value={draftInfo}
                    onChange={(e) => {
                      setDraftInfo(e.target.value);
                      if (saveState === 'saved') setSaveState('idle');
                    }}
                    onBlur={() => void handleInfoBlur()}
                    placeholder="Add rollout notes, rollback triggers, or stakeholder contacts..."
                    className="mt-2 block w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
