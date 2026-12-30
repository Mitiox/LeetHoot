import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, X } from 'lucide-react';
import { Header } from './components/Header';
import { LastMonthTab } from './components/LastMonthTab';
import { ProblemGridTab } from './components/ProblemGridTab';
import { ProblemInspectorModal } from './components/ProblemInspectorModal';
import { ProfileModal } from './components/ProfileModal';
import { ProfileSummary } from './components/ProfileSummary';
import { QuestionList, type TrackerFilter, type TrackerSort } from './components/QuestionList';
import { QuestionLookup } from './components/QuestionLookup';
import { StatsTab } from './components/StatsTab';
import { EMPTY_CHECKS, isInTodo, TODO_COLUMNS, TodoTab } from './components/TodoTab';
import { TopicFilter } from './components/TopicFilter';
import {
  fetchLeetCodeProfile,
  fetchQuestionByNumber,
  fetchQuestionBySlug,
} from './lib/api';
import { DAY_MS } from './lib/dates';
import { normalizeQuestionId } from './lib/ids';
import { isEditableTarget } from './lib/keyboard';
import {
  loadBackupSnoozedAt,
  loadGoals,
  loadLastBackupAt,
  loadProblems,
  loadProfile,
  loadTheme,
  loadUsername,
  mergeAcHistory,
  saveBackupSnoozedAt,
  saveGoals,
  saveLastBackupAt,
  saveProblems,
  saveProfile,
  saveTheme,
  saveUsername,
} from './lib/storage';
import type {
  ConfidenceLevel,
  FetchedQuestion,
  GoalTargets,
  LastMonthQuestion,
  LeetCodeProfile,
  ProblemRecord,
  ProblemStatus,
  TodoCheckKey,
  TodoChecks,
  TrackerExport,
} from './types';

type AppTab = 'tracker' | 'todo' | 'month' | 'grid' | 'stats';

const LEGACY_PROF_TO_CONF: Record<string, ConfidenceLevel> = {
  very_hard: 1,
  hard: 2,
  orange: 3,
  yellow: 4,
  green: 5,
};

function parseHashTab(): AppTab {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'todo') return 'todo';
  if (hash === '30d' || hash === 'month') return 'month';
  if (hash === 'grid') return 'grid';
  if (hash === 'stats') return 'stats';
  return 'tracker';
}

function usePersistAfterMount<T>(value: T, persist: (next: T) => void) {
  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    persist(value);
  }, [value, persist]);
}

function buildRecord(
  fetched: FetchedQuestion,
  status: ProblemStatus,
  confidence: ConfidenceLevel | null,
  notes: string,
  now: number,
  solvedAt?: number,
): ProblemRecord {
  const nid = normalizeQuestionId(fetched.id);
  const lastSolvedAt = status === 'solved' ? solvedAt || now : undefined;

  return {
    ...fetched,
    id: nid,
    status,
    confidence,
    notes,
    addedAt: now,
    updatedAt: now,
    lastSolvedAt,
  };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadTheme);
  const [problems, setProblemsRaw] = useState<ProblemRecord[]>(loadProblems);
  const problemsRef = useRef<ProblemRecord[]>(problems);
  problemsRef.current = problems;
  const pastRef = useRef<ProblemRecord[][]>([]);
  const futureRef = useRef<ProblemRecord[][]>([]);
  const MAX_HISTORY = 30;

  const setProblems = useCallback(
    (nextOrUpdater: ProblemRecord[] | ((prev: ProblemRecord[]) => ProblemRecord[])) => {
      const prev = problemsRef.current;
      const next =
        typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      if (next === prev) return;
      pastRef.current.push(prev);
      if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
      futureRef.current = [];
      problemsRef.current = next;
      setProblemsRaw(next);
    },
    [],
  );

  const [username, setUsername] = useState<string>(loadUsername);
  const [profile, setProfile] = useState<LeetCodeProfile | null>(loadProfile);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [syncingRecent, setSyncingRecent] = useState(false);

  const [activeTab, setActiveTabState] = useState<AppTab>(parseHashTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<TrackerFilter>('all');
  const [sortBy, setSortBy] = useState<TrackerSort>('newest');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [inspectorId, setInspectorId] = useState<string | null>(null);
  const [inspectorFallback, setInspectorFallback] = useState<FetchedQuestion | undefined>(undefined);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(loadLastBackupAt);
  const [backupSnoozedAt, setBackupSnoozedAt] = useState<number | null>(loadBackupSnoozedAt);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const setActiveTab = useCallback((tab: AppTab) => {
    setActiveTabState(tab);
    const nextHash = `#${tab === 'month' ? '30d' : tab}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setActiveTabState(parseHashTab());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  usePersistAfterMount(problems, saveProblems);
  usePersistAfterMount(profile, saveProfile);
  usePersistAfterMount(username, saveUsername);

  const AUTO_REFRESH_MIN_GAP_MS = 60 * 1000;
  const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
  const activeUsernameRef = useRef(username);
  const autoRefreshInFlightRef = useRef(false);
  const lastProfileFetchRef = useRef(profile?.fetchedAt ?? 0);

  useEffect(() => {
    activeUsernameRef.current = username;
  }, [username]);

  const refreshProfileSilently = useCallback(async (force = false) => {
    const targetUser = activeUsernameRef.current.trim();
    if (!targetUser || autoRefreshInFlightRef.current) return;
    if (!force && Date.now() - lastProfileFetchRef.current < AUTO_REFRESH_MIN_GAP_MS) return;

    autoRefreshInFlightRef.current = true;
    try {
      const fetched = await fetchLeetCodeProfile(targetUser, true);
      if (activeUsernameRef.current.trim().toLowerCase() !== targetUser.toLowerCase()) return;
      lastProfileFetchRef.current = fetched.fetchedAt || Date.now();
      setProfile(fetched);
    } catch {
      // Silent background sync: keep showing last known profile until next attempt
    } finally {
      autoRefreshInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!username.trim()) return;
    // Fetch fresh solved count, ranking, and streak automatically on launch / account change
    // (skip duplicate fetch if we literally just connected this profile moments ago).
    const shouldForce = Date.now() - lastProfileFetchRef.current > 10 * 1000;
    void refreshProfileSilently(shouldForce);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshProfileSilently(false);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshProfileSilently(true);
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [username, refreshProfileSilently]);

  const handleConnectProfile = async (nextUsername: string) => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const fetched = await fetchLeetCodeProfile(nextUsername, true);
      lastProfileFetchRef.current = fetched.fetchedAt || Date.now();
      setProfile(fetched);
      setUsername(fetched.username);
      showToast(`Connected @${fetched.username}`);
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleRefreshProfile = async () => {
    if (!username) return;
    setProfileLoading(true);
    setProfileError(null);
    try {
      const fetched = await fetchLeetCodeProfile(username, true);
      lastProfileFetchRef.current = fetched.fetchedAt || Date.now();
      setProfile(fetched);
      showToast('Stats refreshed');
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Unable to refresh profile.');
      showToast('Could not refresh');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleDisconnectProfile = () => {
    lastProfileFetchRef.current = 0;
    setProfile(null);
    setUsername('');
    setProfileError(null);
    showToast('Profile disconnected');
  };

  const problemMap = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const trackedSlugs = useMemo(() => new Set(problems.map((p) => p.titleSlug)), [problems]);
  const unsyncedRecentCount =
    profile?.recentAccepted.filter((s) => !trackedSlugs.has(s.titleSlug)).length ?? 0;

  const fetchRecentAdditions = useCallback(
    async (recentList: LeetCodeProfile['recentAccepted'], existingSlugs: Set<string>, now: number) => {
      const missing = recentList.filter((s) => !existingSlugs.has(s.titleSlug));
      if (missing.length === 0) return [] as ProblemRecord[];
      const results = await Promise.allSettled(
        missing.map((item) => fetchQuestionBySlug(item.titleSlug)),
      );
      const additions: ProblemRecord[] = [];
      results.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          additions.push(
            buildRecord(result.value, 'solved', null, '', now, missing[idx].timestamp || now),
          );
        }
      });
      return additions;
    },
    [],
  );

  const handleSyncRecent = async () => {
    if (!profile) return;
    setSyncingRecent(true);
    try {
      const additions = await fetchRecentAdditions(profile.recentAccepted, trackedSlugs, Date.now());
      if (additions.length > 0) {
        setProblems((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const unique = additions.filter((a) => !existingIds.has(a.id));
          return [...unique, ...prev];
        });
        showToast(`Imported ${additions.length} problem${additions.length === 1 ? '' : 's'}`);
      } else {
        showToast('Could not import recent');
      }
    } finally {
      setSyncingRecent(false);
    }
  };

  const handleTrackerRefresh = async () => {
    if (!username) {
      setProfileError(null);
      setProfileModalOpen(true);
      return;
    }
    setSyncingRecent(true);
    setProfileError(null);
    try {
      const fetched = await fetchLeetCodeProfile(username, true);
      lastProfileFetchRef.current = fetched.fetchedAt || Date.now();
      setProfile(fetched);

      const recentMap = new Map<string, number>(
        fetched.recentAccepted.map((s) => [s.titleSlug, s.timestamp]),
      );
      const upgradedCount = problems.filter(
        (p) => p.status !== 'solved' && recentMap.has(p.titleSlug),
      ).length;
      const dateCorrectedCount = problems.filter((p) => {
        const ts = recentMap.get(p.titleSlug);
        return ts !== undefined && p.status === 'solved' && p.lastSolvedAt !== ts;
      }).length;
      const now = Date.now();
      const additions = await fetchRecentAdditions(fetched.recentAccepted, trackedSlugs, now);

      // Keep rolling 30d AC history cache updated with real LeetCode timestamps
      const acEntries: LastMonthQuestion[] = [];
      for (const a of additions) {
        if (a.lastSolvedAt) acEntries.push({ ...a, solvedAt: a.lastSolvedAt });
      }
      for (const p of problems) {
        const ts = recentMap.get(p.titleSlug);
        if (ts !== undefined) acEntries.push({ ...p, solvedAt: ts });
      }
      if (acEntries.length > 0) {
        mergeAcHistory(fetched.username, acEntries);
      }

      if (additions.length > 0 || upgradedCount > 0 || dateCorrectedCount > 0) {
        setProblems((prev) => {
          const next = prev.map((p) => {
            const ts = recentMap.get(p.titleSlug);
            if (ts === undefined) return p;
            if (p.status !== 'solved' || p.lastSolvedAt !== ts) {
              return { ...p, status: 'solved' as const, lastSolvedAt: ts || now, updatedAt: now };
            }
            return p;
          });
          const existingIds = new Set(next.map((p) => p.id));
          const unique = additions.filter((a) => !existingIds.has(a.id));
          return [...unique, ...next];
        });
        showToast(
          additions.length > 0
            ? `Synced · ${additions.length} new solved`
            : upgradedCount > 0
              ? `Synced · updated ${upgradedCount} solved`
              : `Synced solve dates (${dateCorrectedCount})`,
        );
      } else {
        showToast('Up to date');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not refresh';
      setProfileError(msg);
      showToast('Could not refresh');
    } finally {
      setSyncingRecent(false);
    }
  };

  const handleAddProblems = useCallback(
    (fetchedList: FetchedQuestion[]) => {
      if (fetchedList.length === 0) return;
      const now = Date.now();
      const recentMap = new Map<string, number>(
        (profile?.recentAccepted ?? []).map((s) => [s.titleSlug, s.timestamp]),
      );
      setProblems((prev) => {
        const map = new Map<string, ProblemRecord>(
          prev.map((p) => [normalizeQuestionId(p.id), p]),
        );
        fetchedList.forEach((fetched, idx) => {
          const nid = normalizeQuestionId(fetched.id);
          const existing = map.get(nid);
          const acTs = recentMap.get(fetched.titleSlug);
          if (existing) {
            const nextStatus: ProblemStatus = acTs !== undefined ? 'solved' : existing.status;
            map.set(nid, {
              ...existing,
              ...fetched,
              id: nid,
              status: nextStatus,
              updatedAt: now,
              lastSolvedAt: acTs ?? existing.lastSolvedAt,
            });
          } else {
            const status: ProblemStatus = acTs !== undefined ? 'solved' : 'todo';
            map.set(nid, buildRecord(fetched, status, null, '', now - idx, acTs));
          }
        });
        return Array.from(map.values()).sort((a, b) => b.addedAt - a.addedAt);
      });
      showToast(
        fetchedList.length === 1
          ? `Added #${fetchedList[0].id}`
          : `Added ${fetchedList.length} problems`,
      );
    },
    [profile?.recentAccepted, showToast],
  );

  const handleSetProblemStatus = useCallback(
    (fetched: FetchedQuestion, status: ProblemStatus) => {
      const nid = normalizeQuestionId(fetched.id);
      const now = Date.now();
      setProblems((prev) => {
        const existing = prev.find((p) => p.id === nid);
        if (existing) {
          const lastSolvedAt =
            status === 'solved'
              ? existing.status === 'solved'
                ? existing.lastSolvedAt || now
                : now
              : undefined;
          return prev.map((p) =>
            p.id === nid
              ? {
                  ...p,
                  ...fetched,
                  id: nid,
                  status,
                  updatedAt: now,
                  lastSolvedAt,
                }
              : p,
          );
        }
        return [buildRecord(fetched, status, null, '', now), ...prev];
      });
      const label = status === 'solved' ? 'Done' : status === 'attempted' ? 'Attempted' : 'Not Done';
      showToast(`#${nid} → ${label}`);
    },
    [showToast],
  );

  const handleUpdateStatus = useCallback((id: string, status: ProblemStatus) => {
    const now = Date.now();
    setProblems((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const lastSolvedAt =
          status === 'solved'
            ? p.status === 'solved'
              ? p.lastSolvedAt || now
              : now
            : undefined;
        return {
          ...p,
          status,
          updatedAt: now,
          lastSolvedAt,
        };
      }),
    );
  }, []);

  const handleUpdateConfidence = useCallback(
    (id: string, confidence: ConfidenceLevel | null, fallback?: FetchedQuestion) => {
      const nid = normalizeQuestionId(id);
      const now = Date.now();
      setProblems((prev) => {
        const existing = prev.find((p) => p.id === nid);
        if (existing) {
          return prev.map((p) =>
            p.id === nid ? { ...p, confidence, updatedAt: now } : p,
          );
        }
        if (confidence !== null && fallback) {
          return [buildRecord(fallback, 'todo', confidence, '', now), ...prev];
        }
        return prev;
      });
    },
    [],
  );

  const handleUpdateNotes = useCallback((id: string, notes: string) => {
    const now = Date.now();
    setProblems((prev) =>
      prev.map((p) => (p.id === id ? { ...p, notes, updatedAt: now } : p)),
    );
  }, []);

  const handleSendToTodo = useCallback(
    (id: string) => {
      const target = problems.find((p) => p.id === id);
      if (!target) return;
      if (isInTodo(target)) {
        showToast('Already in To Do');
        return;
      }
      const now = Date.now();
      setProblems((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                inTodo: true,
                checks: {
                  ...(p.checks ?? EMPTY_CHECKS),
                  learned: p.status === 'solved' ? true : Boolean(p.checks?.learned),
                },
                updatedAt: now,
              }
            : p,
        ),
      );
      showToast(`Exported #${id} to To Do`);
    },
    [problems, showToast],
  );

  const handleBatchSendToTodo = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const toAdd = problems.filter((p) => idSet.has(p.id) && !isInTodo(p)).length;
      if (toAdd === 0) {
        showToast('Already in To Do');
        return;
      }
      const now = Date.now();
      setProblems((prev) =>
        prev.map((p) => {
          if (!idSet.has(p.id) || isInTodo(p)) return p;
          return {
            ...p,
            inTodo: true,
            checks: {
              ...(p.checks ?? EMPTY_CHECKS),
              learned: p.status === 'solved' ? true : Boolean(p.checks?.learned),
            },
            updatedAt: now,
          };
        }),
      );
      showToast(toAdd === 1 ? 'Exported 1 to To Do' : `Exported ${toAdd} to To Do`);
    },
    [problems, showToast],
  );

  const handleRefreshProblem = async (id: string) => {
    try {
      const fresh = await fetchQuestionByNumber(id);
      const now = Date.now();
      setProblems((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...fresh, updatedAt: now } : p)),
      );
      showToast(`Refreshed #${id}`);
    } catch {
      showToast(`Failed to refresh #${id}`);
    }
  };

  const handleDeleteProblem = useCallback(
    (id: string) => {
      setProblems((prev) => prev.filter((p) => p.id !== id));
      setExpandedId((curr) => (curr === id ? null : curr));
      setInspectorId((curr) => (curr === id ? null : curr));
      setInspectorFallback((curr) => (curr?.id === id ? undefined : curr));
      showToast(`Removed #${id}`);
    },
    [showToast],
  );

  const handleAddTodoProblems = useCallback((fetchedList: FetchedQuestion[]) => {
    if (fetchedList.length === 0) return;
    const now = Date.now();
    setProblems((prev) => {
      const map = new Map<string, ProblemRecord>(
        prev.map((p) => [normalizeQuestionId(p.id), p]),
      );
      fetchedList.forEach((fetched, idx) => {
        const nid = normalizeQuestionId(fetched.id);
        const existing = map.get(nid);
        if (existing) {
          if (isInTodo(existing)) return;
          map.set(nid, {
            ...existing,
            inTodo: true,
            checks: {
              ...(existing.checks ?? EMPTY_CHECKS),
              learned: existing.status === 'solved' ? true : Boolean(existing.checks?.learned),
            },
            updatedAt: now,
          });
        } else {
          map.set(nid, {
            ...buildRecord(fetched, 'todo', null, '', now - idx),
            inTodo: true,
            checks: { ...EMPTY_CHECKS },
          });
        }
      });
      return Array.from(map.values()).sort((a, b) => b.addedAt - a.addedAt);
    });
  }, []);

  const handleSendHistoryToTodo = useCallback(
    (question: LastMonthQuestion) => {
      const nid = normalizeQuestionId(question.id);
      const existing = problemMap.get(nid);
      if (existing) {
        if (isInTodo(existing)) {
          showToast('Already in To Do');
          return;
        }
        const now = Date.now();
        setProblems((prev) =>
          prev.map((p) =>
            p.id === nid
              ? {
                  ...p,
                  inTodo: true,
                  checks: {
                    ...(p.checks ?? EMPTY_CHECKS),
                    learned: true,
                  },
                  updatedAt: now,
                }
              : p,
          ),
        );
        showToast(`Exported #${nid} to To Do`);
        return;
      }
      const now = Date.now();
      setProblems((prev) => [
        {
          ...buildRecord(question, 'solved', null, '', now, question.solvedAt),
          inTodo: true,
          checks: { ...EMPTY_CHECKS, learned: true },
        },
        ...prev,
      ]);
      showToast(`Exported #${nid} to To Do`);
    },
    [problemMap, showToast],
  );

  const handleImportFromHistory = useCallback(
    (items: LastMonthQuestion[]) => {
      if (items.length === 0) return;
      const now = Date.now();
      let added = 0;
      let updated = 0;
      const existingMap = new Map<string, ProblemRecord>(problems.map((p) => [p.id, p]));
      for (const item of items) {
        const nid = normalizeQuestionId(item.id);
        const prev = existingMap.get(nid);
        if (!prev) added++;
        else if (prev.status !== 'solved') updated++;
      }

      if (added === 0 && updated === 0) {
        showToast('Already in Tracker');
        return;
      }

      setProblems((prev) => {
        const map = new Map<string, ProblemRecord>(
          prev.map((p) => [normalizeQuestionId(p.id), p]),
        );
        items.forEach((item, idx) => {
          const nid = normalizeQuestionId(item.id);
          const existing = map.get(nid);
          if (existing) {
            if (existing.status !== 'solved') {
              map.set(nid, {
                ...existing,
                status: 'solved',
                lastSolvedAt: item.solvedAt || existing.lastSolvedAt || now,
                updatedAt: now,
              });
            }
          } else {
            map.set(
              nid,
              buildRecord(item, 'solved', null, '', now - idx, item.solvedAt),
            );
          }
        });
        return Array.from(map.values()).sort((a, b) => b.addedAt - a.addedAt);
      });

      const total = added + updated;
      showToast(
        added > 0
          ? `Imported ${added} problem${added === 1 ? '' : 's'}`
          : `Marked ${total} as Done`,
      );
    },
    [problems, showToast],
  );

  const handleToggleTodoCheck = useCallback(
    (id: string, key: TodoCheckKey, fallback?: FetchedQuestion) => {
      const nid = normalizeQuestionId(id);
      const now = Date.now();
      setProblems((prev) => {
        const existing = prev.find((p) => p.id === nid);
        if (!existing) {
          if (!fallback) return prev;
          const nextChecks: TodoChecks = { ...EMPTY_CHECKS, [key]: true };
          return [
            {
              ...buildRecord(fallback, 'todo', null, '', now),
              inTodo: true,
              checks: nextChecks,
            },
            ...prev,
          ];
        }
        return prev.map((p) => {
          if (p.id !== nid) return p;
          const currentChecks: TodoChecks = p.checks ?? { ...EMPTY_CHECKS };
          const nextChecks: TodoChecks = { ...currentChecks, [key]: !currentChecks[key] };
          return {
            ...p,
            inTodo: true,
            checks: nextChecks,
            updatedAt: now,
          };
        });
      });
    },
    [],
  );

  const handleRemoveFromTodo = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const now = Date.now();
      setProblems((prev) =>
        prev.map((p) =>
          idSet.has(p.id)
            ? { ...p, inTodo: false, checks: undefined, updatedAt: now }
            : p,
        ),
      );
      showToast(ids.length === 1 ? `Removed #${ids[0]} from To Do` : `Removed ${ids.length} from To Do`);
    },
    [showToast],
  );

  const handleClearAllTodo = useCallback(() => {
    const now = Date.now();
    setProblems((prev) =>
      prev.map((p) =>
        isInTodo(p) ? { ...p, inTodo: false, checks: undefined, updatedAt: now } : p,
      ),
    );
    showToast('Cleared To Do list');
  }, [showToast]);

  const handleBatchDelete = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      setProblems((prev) => prev.filter((p) => !idSet.has(p.id)));
      setExpandedId((curr) => (curr && idSet.has(curr) ? null : curr));
      showToast(ids.length === 1 ? `Removed #${ids[0]}` : `Removed ${ids.length} items`);
    },
    [showToast],
  );

  const handleToggleTag = useCallback((slug: string) => {
    setSelectedTags((prev) =>
      prev.includes(slug) ? prev.filter((t) => t !== slug) : [...prev, slug],
    );
  }, []);

  const handleExport = () => {
    const now = Date.now();
    const payload: TrackerExport = {
      version: 2,
      exportedAt: now,
      username,
      problems,
      goals: loadGoals(),
      theme,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leethoot-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    saveLastBackupAt(now);
    setLastBackupAt(now);
    setBackupSnoozedAt(null);
    showToast('Exported backup (JSON)');
  };

  const handleSnoozeBackupReminder = () => {
    const now = Date.now();
    saveBackupSnoozedAt(now);
    setBackupSnoozedAt(now);
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const now = Date.now();
      const incoming = new Map<string, ProblemRecord>();

      const rawProblems = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.problems)
          ? parsed.problems
          : null;

      if (rawProblems) {
        for (const raw of rawProblems as Partial<ProblemRecord>[]) {
          if (!raw || typeof raw.title !== 'string' || !Array.isArray(raw.topicTags)) continue;
          const id = normalizeQuestionId(String(raw.id ?? ''));
          if (!/^\d+$/.test(id)) continue;
          const status: ProblemStatus =
            raw.status === 'solved' || raw.status === 'attempted' || raw.status === 'todo'
              ? raw.status
              : 'todo';
          const conf =
            typeof raw.confidence === 'number' &&
            raw.confidence >= 1 &&
            raw.confidence <= 5 &&
            Number.isInteger(raw.confidence)
              ? (raw.confidence as ConfidenceLevel)
              : null;
          const lastSolvedAt = typeof raw.lastSolvedAt === 'number' ? raw.lastSolvedAt : undefined;
          incoming.set(id, {
            id,
            title: raw.title,
            titleSlug: raw.titleSlug || '',
            difficulty:
              raw.difficulty === 'Easy' || raw.difficulty === 'Hard' ? raw.difficulty : 'Medium',
            acRate: typeof raw.acRate === 'number' ? raw.acRate : null,
            paidOnly: Boolean(raw.paidOnly),
            url: raw.url || `https://leetcode.com/problems/${raw.titleSlug || ''}/`,
            topicTags: raw.topicTags,
            status,
            confidence: conf,
            notes: typeof raw.notes === 'string' ? raw.notes : '',
            addedAt: typeof raw.addedAt === 'number' ? raw.addedAt : now,
            updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
            lastSolvedAt,
            inTodo: typeof raw.inTodo === 'boolean' ? raw.inTodo : undefined,
            checks:
              raw.checks && typeof raw.checks === 'object' && !Array.isArray(raw.checks)
                ? {
                    practiced: Boolean(raw.checks.practiced),
                    learned: Boolean(raw.checks.learned),
                    optimal: Boolean(raw.checks.optimal),
                    revised: Boolean(raw.checks.revised),
                  }
                : undefined,
          });
        }
      } else if (!Array.isArray(parsed) && Array.isArray(parsed.questions)) {
        // Legacy v1 backup import
        const legacyProf =
          parsed.proficiency &&
          typeof parsed.proficiency === 'object' &&
          !Array.isArray(parsed.proficiency)
            ? (parsed.proficiency as Record<string, string>)
            : {};

        for (const q of parsed.questions as Array<Record<string, unknown>>) {
          if (!q || typeof q.title !== 'string' || !Array.isArray(q.topicTags)) continue;
          const id = normalizeQuestionId(String(q.id ?? ''));
          if (!/^\d+$/.test(id)) continue;
          const rawStatus = q.status;
          const status: ProblemStatus =
            rawStatus === 'solved'
              ? 'solved'
              : rawStatus === 'attempted' || rawStatus === 'revisit'
                ? 'attempted'
                : 'todo';
          const conf = LEGACY_PROF_TO_CONF[legacyProf[id]] ?? null;
          const solvedAt = typeof q.solvedAt === 'number' ? q.solvedAt : undefined;
          const rec = buildRecord(
            {
              id,
              title: q.title,
              titleSlug: typeof q.titleSlug === 'string' ? q.titleSlug : '',
              difficulty: q.difficulty === 'Easy' || q.difficulty === 'Hard' ? q.difficulty : 'Medium',
              acRate: typeof q.acRate === 'number' ? q.acRate : null,
              paidOnly: Boolean(q.paidOnly),
              url: typeof q.url === 'string' ? q.url : `https://leetcode.com/problemset/`,
              topicTags: q.topicTags as ProblemRecord['topicTags'],
            },
            status,
            conf,
            typeof q.notes === 'string' ? q.notes : '',
            typeof q.addedAt === 'number' ? q.addedAt : now,
            solvedAt,
          );
          incoming.set(id, rec);
        }

        // Also migrate legacy v1 todoItems if present
        if (Array.isArray(parsed.todoItems)) {
          for (const item of parsed.todoItems as Array<Record<string, unknown>>) {
            const id = normalizeQuestionId(String(item?.id ?? ''));
            if (!/^\d+$/.test(id)) continue;
            const checks = (item.checks as Record<string, boolean>) || {};
            const sanitizedChecks = {
              practiced: Boolean(checks.practiced),
              learned: Boolean(checks.learned),
              optimal: Boolean(checks.optimal),
              revised: Boolean(checks.revised),
            };
            const existing = incoming.get(id);
            if (existing) {
              existing.inTodo = true;
              existing.checks = sanitizedChecks;
              continue;
            }
            const checkedCount = ['practiced', 'learned', 'optimal', 'revised'].filter((k) =>
              Boolean(checks[k]),
            ).length;
            const status: ProblemStatus =
              checkedCount >= 4 ? 'solved' : checkedCount >= 1 ? 'attempted' : 'todo';
            const rec = buildRecord(
              {
                id,
                title: typeof item.title === 'string' ? item.title : `Problem #${id}`,
                titleSlug: typeof item.titleSlug === 'string' ? item.titleSlug : '',
                difficulty:
                  item.difficulty === 'Easy' || item.difficulty === 'Hard'
                    ? item.difficulty
                    : 'Medium',
                acRate: null,
                paidOnly: false,
                url: typeof item.url === 'string' ? item.url : 'https://leetcode.com/problemset/',
                topicTags: [],
              },
              status,
              LEGACY_PROF_TO_CONF[legacyProf[id]] ?? null,
              '',
              typeof item.addedAt === 'number' ? item.addedAt : now,
              status === 'solved' ? now : undefined,
            );
            rec.inTodo = true;
            rec.checks = sanitizedChecks;
            incoming.set(id, rec);
          }
        }
      } else {
        showToast('Invalid backup file');
        return;
      }

      if (!Array.isArray(parsed) && parsed.goals && typeof parsed.goals === 'object') {
        const g = parsed.goals as Partial<GoalTargets>;
        if (typeof g.weekly === 'number' && typeof g.monthly === 'number') {
          saveGoals({
            weekly: Math.max(1, Math.floor(g.weekly)),
            monthly: Math.max(1, Math.floor(g.monthly)),
          });
        }
      }

      if (!Array.isArray(parsed) && typeof parsed.username === 'string' && parsed.username.trim()) {
        setUsername(parsed.username.trim());
      }

      if (!Array.isArray(parsed) && (parsed.theme === 'light' || parsed.theme === 'dark')) {
        setTheme(parsed.theme);
      }

      setProblems((prev) => {
        const map = new Map<string, ProblemRecord>(prev.map((p) => [p.id, p]));
        for (const [id, rec] of incoming) {
          map.set(id, rec);
        }
        return Array.from(map.values()).sort((a, b) => b.addedAt - a.addedAt);
      });
      showToast(`Restored ${incoming.size} problem${incoming.size === 1 ? '' : 's'}`);
    } catch {
      showToast('Could not read file');
    }
  };

  const handleJumpToTracker = useCallback(
    (id: string) => {
      setActiveTab('tracker');
      setExpandedId(id);
      setFilter('all');
      setSelectedTags([]);
      setSearchQuery('');
    },
    [setActiveTab],
  );

  const handleUndo = useCallback(() => {
    const prev = pastRef.current.pop();
    if (!prev) {
      showToast('Nothing to undo');
      return;
    }
    futureRef.current.push(problemsRef.current);
    if (futureRef.current.length > MAX_HISTORY) futureRef.current.shift();
    problemsRef.current = prev;
    setProblemsRaw(prev);
    showToast('Undid last change');
  }, [showToast]);

  const handleRedo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) {
      showToast('Nothing to redo');
      return;
    }
    pastRef.current.push(problemsRef.current);
    if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
    problemsRef.current = next;
    setProblemsRaw(next);
    showToast('Redid change');
  }, [showToast]);

  const filteredProblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = problems.filter((item) => {
      if (filter !== 'all' && item.status !== filter) {
        return false;
      }
      if (
        selectedTags.length > 0 &&
        !selectedTags.every((slug) => item.topicTags.some((t) => t.slug === slug))
      ) {
        return false;
      }
      if (q) {
        const haystack = [
          item.id,
          `#${item.id}`,
          item.title,
          item.notes,
          ...item.topicTags.map((t) => t.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'id') {
      return list.sort((a, b) => Number(a.id) - Number(b.id));
    }

    if (sortBy === 'difficulty') {
      const rank: Record<ProblemRecord['difficulty'], number> = { Easy: 0, Medium: 1, Hard: 2 };
      return list.sort(
        (a, b) => rank[a.difficulty] - rank[b.difficulty] || Number(a.id) - Number(b.id),
      );
    }

    // Keep unsolved (todo / attempted) above solved so newly completed rows smoothly drop down
    return list.sort((a, b) => {
      const aDone = a.status === 'solved' ? 1 : 0;
      const bDone = b.status === 'solved' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return b.addedAt - a.addedAt;
    });
  }, [problems, searchQuery, filter, selectedTags, sortBy]);

  const refreshRef = useRef<() => void>(() => {});
  refreshRef.current = () => {
    void handleTrackerRefresh();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if (isEditableTarget(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z') {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
        return;
      }
      if (e.altKey) return;
      if (profileModalOpen || inspectorId !== null || shortcutsOpen) return;

      if (e.key === '1') setActiveTab('tracker');
      else if (e.key === '2') setActiveTab('todo');
      else if (e.key === '3') setActiveTab('month');
      else if (e.key === '4') setActiveTab('grid');
      else if (e.key.toLowerCase() === 's') {
        setActiveTab(activeTab === 'stats' ? 'tracker' : 'stats');
      } else if (e.key.toLowerCase() === 't') {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
      } else if (e.key.toLowerCase() === 'r') {
        refreshRef.current();
      } else if (e.key === '?') {
        setShortcutsOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeTab, profileModalOpen, inspectorId, shortcutsOpen, setActiveTab, handleUndo, handleRedo]);

  const inspectedProblem = inspectorId ? problemMap.get(inspectorId) : undefined;
  const hasBackupData = problems.length > 0 || Boolean(username);

  const backupReminderDays = useMemo(() => {
    if (problems.length === 0) return null;
    const now = Date.now();
    if (backupSnoozedAt && now - backupSnoozedAt < DAY_MS) return null;
    let baseline = lastBackupAt;
    if (!baseline) {
      let oldest = Infinity;
      for (const p of problems) {
        if (p.addedAt < oldest) oldest = p.addedAt;
      }
      baseline = Number.isFinite(oldest) ? oldest : now;
    }
    const elapsedDays = Math.floor((now - baseline) / DAY_MS);
    return elapsedDays >= 10 ? elapsedDays : null;
  }, [problems, lastBackupAt, backupSnoozedAt]);

  return (
    <div className="min-h-screen px-4 sm:px-6 pb-16">
      <div className="mx-auto max-w-5xl space-y-5">
        <Header
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          username={username}
          onOpenProfile={() => {
            setProfileError(null);
            setProfileModalOpen(true);
          }}
          statsActive={activeTab === 'stats'}
          onToggleStats={() => setActiveTab(activeTab === 'stats' ? 'tracker' : 'stats')}
        />

        <ProfileSummary problems={problems} profile={profile} />

        <QuestionLookup
          existingProblems={problems}
          onAddProblems={handleAddProblems}
          onFocusExisting={handleJumpToTracker}
        />

        {backupReminderDays !== null && (
          <div className="neo-raised rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-neo-secondary">
              {lastBackupAt
                ? `Last backup was ${backupReminderDays} days ago.`
                : 'No backup yet — save your data as JSON.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExport}
                className="neo-btn h-7 px-3 rounded-full text-[11px] font-medium inline-flex items-center gap-1"
                style={{ color: 'var(--neo-accent)' }}
              >
                <Download className="w-3 h-3" />
                Backup
              </button>
              <button
                type="button"
                onClick={handleSnoozeBackupReminder}
                className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer"
                title="Remind me tomorrow"
                aria-label="Dismiss backup reminder"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Primary 3-tab navigation directly under Fetch search bar */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center gap-1 p-1 rounded-full neo-inset-sm">
            {(
              [
                { key: 'tracker', label: 'Tracker' },
                { key: 'todo', label: 'To Do' },
                { key: 'month', label: 'Last 30d' },
                { key: 'grid', label: 'Grid' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'neo-raised-sm text-neo-primary'
                      : 'text-neo-muted hover:text-neo-secondary'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {activeTab === 'tracker' && (
          <div className="space-y-3">
            <TopicFilter
              questions={problems}
              selectedTags={selectedTags}
              onToggleTag={handleToggleTag}
              onClearTags={() => setSelectedTags([])}
            />

            <QuestionList
              problems={filteredProblems}
              totalCount={problems.length}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filter={filter}
              onFilterChange={setFilter}
              sortBy={sortBy}
              onSortChange={setSortBy}
              selectedTags={selectedTags}
              onToggleTag={handleToggleTag}
              onUpdateNotes={handleUpdateNotes}
              onOpenInspector={(id) => {
                setInspectorFallback(undefined);
                setInspectorId(id);
              }}
              onUpdateStatus={handleUpdateStatus}
              onSendToTodo={handleSendToTodo}
              onRefreshProblem={handleRefreshProblem}
              onDeleteProblem={handleDeleteProblem}
              onBatchSendToTodo={handleBatchSendToTodo}
              onBatchDelete={handleBatchDelete}
              onSyncFromLeetCode={() => void handleTrackerRefresh()}
              syncing={syncingRecent}
              expandedId={expandedId}
              onToggleExpand={setExpandedId}
            />
          </div>
        )}

        {activeTab === 'todo' && (
          <TodoTab
            problems={problems}
            onAddTodoProblems={handleAddTodoProblems}
            onToggleCheck={handleToggleTodoCheck}
            onOpenInspector={(id) => {
              setInspectorFallback(undefined);
              setInspectorId(id);
            }}
            onRemoveFromTodo={handleRemoveFromTodo}
            onClearAllTodo={handleClearAllTodo}
            showToast={showToast}
          />
        )}

        {activeTab === 'month' && (
          <LastMonthTab
            username={username}
            trackedProblems={problems}
            onImportProblems={handleImportFromHistory}
            onOpenInspector={(q) => {
              setInspectorFallback(q);
              setInspectorId(normalizeQuestionId(q.id));
            }}
            onSendToTodo={handleSendHistoryToTodo}
            onUsernameResolved={(next) => {
              void handleConnectProfile(next);
            }}
          />
        )}

        {activeTab === 'grid' && (
          <ProblemGridTab
            problems={problems}
            onSetStatus={handleSetProblemStatus}
            onSetConfidence={handleUpdateConfidence}
            onUpdateNotes={handleUpdateNotes}
            onToggleTodoCheck={handleToggleTodoCheck}
            onRemoveProblem={handleDeleteProblem}
          />
        )}

        {activeTab === 'stats' && (
          <StatsTab problems={problems} username={username} />
        )}

        <footer className="pt-4 flex items-center justify-center">
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="text-[11px] text-neo-muted hover:text-neo-primary cursor-pointer inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Shortcuts</span>
            <span className="font-mono text-[10px]">?</span>
          </button>
        </footer>
      </div>

      <ProblemInspectorModal
        activeId={inspectorId}
        problem={inspectedProblem}
        fetched={inspectedProblem ?? inspectorFallback}
        onClose={() => {
          setInspectorId(null);
          setInspectorFallback(undefined);
        }}
        onSetStatus={handleSetProblemStatus}
        onSetConfidence={handleUpdateConfidence}
        onUpdateNotes={handleUpdateNotes}
        onToggleTodoCheck={handleToggleTodoCheck}
        onRemoveProblem={handleDeleteProblem}
      />

      <ProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        profile={profile}
        loading={profileLoading}
        error={profileError}
        onConnect={handleConnectProfile}
        onRefresh={handleRefreshProfile}
        onDisconnect={handleDisconnectProfile}
        onSyncRecent={handleSyncRecent}
        syncingRecent={syncingRecent}
        unsyncedRecentCount={unsyncedRecentCount}
        onExport={handleExport}
        onImportFile={handleImportFile}
        hasProblems={hasBackupData}
      />

      <AnimatePresence>
        {shortcutsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[2px]"
            onClick={() => setShortcutsOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="neo-card w-full max-w-xs rounded-3xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neo-primary">Keyboard Shortcuts</h2>
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(false)}
                  className="neo-btn w-7 h-7 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {[
                  ['1 – 4', 'Switch tabs'],
                  ['S', 'Toggle Stats'],
                  ['/', 'Focus Fetch input'],
                  ['R', 'Sync from LeetCode'],
                  ['T', 'Toggle theme'],
                  ['Ctrl+Z', 'Undo last change'],
                  ['Ctrl+Y', 'Redo change'],
                  ['Del', 'Delete selected items'],
                  ['Ctrl+A', 'Select all (in select mode)'],
                  ['Esc', 'Cancel select / close modal'],
                  ['?', 'Show shortcuts'],
                ].map(([keys, desc]) => (
                  <div key={keys} className="flex items-center justify-between gap-3">
                    <span className="text-neo-secondary">{desc}</span>
                    <span className="font-mono text-[11px] font-medium text-neo-primary shrink-0">
                      {keys}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 neo-raised px-4 py-2 rounded-full text-xs font-medium text-neo-primary pointer-events-none"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
