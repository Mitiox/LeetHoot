import type {
  ConfidenceLevel,
  GoalTargets,
  LastMonthQuestion,
  LeetCodeProfile,
  ProblemRecord,
  ProblemStatus,
  TodoChecks,
} from '../types';
import { THIRTY_DAYS_MS } from './dates';
import { normalizeQuestionId } from './ids';

const STORAGE_KEYS = {
  problems: 'lc_tracker_problems_v2',
  // Legacy v1 keys (read-only migration source)
  legacyQuestions: 'lc_tracker_questions_v1',
  legacyTodo: 'lc_tracker_todo_v1',
  legacyProficiency: 'lc_tracker_proficiency_v1',
  acHistory: 'lc_tracker_ac_history_v1',
  goals: 'lc_tracker_goals_v1',
  profile: 'lc_tracker_profile_v1',
  username: 'lc_tracker_username_v1',
  theme: 'lc_tracker_theme_v1',
  lastBackupAt: 'lc_tracker_last_backup_v1',
  backupSnoozedAt: 'lc_tracker_backup_snoozed_v1',
} as const;

const LEGACY_PROF_TO_CONF: Record<string, ConfidenceLevel> = {
  very_hard: 1,
  hard: 2,
  orange: 3,
  yellow: 4,
  green: 5,
};

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function sanitizeStatus(raw: unknown): ProblemStatus {
  if (raw === 'solved' || raw === 'attempted' || raw === 'todo') return raw;
  if (raw === 'revisit') return 'attempted';
  return 'todo';
}

function sanitizeConfidence(raw: unknown): ConfidenceLevel | null {
  if (typeof raw === 'number' && raw >= 1 && raw <= 5 && Number.isInteger(raw)) {
    return raw as ConfidenceLevel;
  }
  if (typeof raw === 'string' && raw in LEGACY_PROF_TO_CONF) {
    return LEGACY_PROF_TO_CONF[raw];
  }
  return null;
}

function sanitizeChecks(raw: unknown): TodoChecks | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  return {
    practiced: Boolean(obj.practiced),
    learned: Boolean(obj.learned),
    optimal: Boolean(obj.optimal),
    revised: Boolean(obj.revised),
  };
}

/**
 * Loads the unified ProblemRecord[] store.
 * On first load after upgrading from v1, merges legacy questions, todo items,
 * and proficiency ratings automatically with zero data loss.
 */
export function loadProblems(): ProblemRecord[] {
  const existing = readJSON<unknown>(STORAGE_KEYS.problems);
  if (Array.isArray(existing)) {
    const seen = new Map<string, ProblemRecord>();
    for (const item of existing as Partial<ProblemRecord>[]) {
      if (!item || typeof item.title !== 'string' || !Array.isArray(item.topicTags)) continue;
      const id = normalizeQuestionId(item.id ?? '');
      if (!/^\d+$/.test(id) || seen.has(id)) continue;
      const status = sanitizeStatus(item.status);
      const confidence = sanitizeConfidence(item.confidence);
      const now = Date.now();
      seen.set(id, {
        id,
        title: item.title,
        titleSlug: item.titleSlug || '',
        difficulty: item.difficulty === 'Easy' || item.difficulty === 'Hard' ? item.difficulty : 'Medium',
        acRate: typeof item.acRate === 'number' ? item.acRate : null,
        paidOnly: Boolean(item.paidOnly),
        url: item.url || `https://leetcode.com/problems/${item.titleSlug || ''}/`,
        topicTags: item.topicTags,
        status,
        confidence,
        notes: typeof item.notes === 'string' ? item.notes : '',
        addedAt: typeof item.addedAt === 'number' ? item.addedAt : now,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
        lastSolvedAt: typeof item.lastSolvedAt === 'number' ? item.lastSolvedAt : undefined,
        inTodo: typeof item.inTodo === 'boolean' ? item.inTodo : undefined,
        checks: sanitizeChecks(item.checks),
      });
    }
    return Array.from(seen.values());
  }

  // One-time migration from legacy v1 keys
  const legacyQ = readJSON<Array<Record<string, unknown>>>(STORAGE_KEYS.legacyQuestions) ?? [];
  const legacyTodo = readJSON<Array<Record<string, unknown>>>(STORAGE_KEYS.legacyTodo) ?? [];
  const legacyProf = readJSON<Record<string, string>>(STORAGE_KEYS.legacyProficiency) ?? {};

  const map = new Map<string, ProblemRecord>();
  const now = Date.now();

  for (const q of legacyQ) {
    const id = normalizeQuestionId(String(q?.id ?? ''));
    if (!/^\d+$/.test(id) || typeof q?.title !== 'string') continue;
    const rawStatus = q.status;
    const status = sanitizeStatus(rawStatus);
    const confidence = sanitizeConfidence(legacyProf[id]);
    const solvedAt = typeof q.solvedAt === 'number' ? q.solvedAt : status === 'solved' ? now : undefined;

    map.set(id, {
      id,
      title: q.title,
      titleSlug: typeof q.titleSlug === 'string' ? q.titleSlug : '',
      difficulty: q.difficulty === 'Easy' || q.difficulty === 'Hard' ? q.difficulty : 'Medium',
      acRate: typeof q.acRate === 'number' ? q.acRate : null,
      paidOnly: Boolean(q.paidOnly),
      url: typeof q.url === 'string' ? q.url : `https://leetcode.com/problems/${q.titleSlug || ''}/`,
      topicTags: Array.isArray(q.topicTags) ? (q.topicTags as ProblemRecord['topicTags']) : [],
      status,
      confidence,
      notes: typeof q.notes === 'string' ? q.notes : '',
      addedAt: typeof q.addedAt === 'number' ? q.addedAt : now,
      updatedAt: typeof q.updatedAt === 'number' ? q.updatedAt : now,
      lastSolvedAt: solvedAt,
    });
  }

  for (const item of legacyTodo) {
    const id = normalizeQuestionId(String(item?.id ?? ''));
    if (!/^\d+$/.test(id)) continue;
    const checks = (item.checks as Record<string, boolean>) || {};
    const sanitizedChecks: TodoChecks = {
      practiced: Boolean(checks.practiced),
      learned: Boolean(checks.learned),
      optimal: Boolean(checks.optimal),
      revised: Boolean(checks.revised),
    };
    const checkedCount = ['practiced', 'learned', 'optimal', 'revised'].filter((k) => Boolean(checks[k])).length;
    const existing = map.get(id);
    if (existing) {
      existing.inTodo = true;
      existing.checks = sanitizedChecks;
      continue;
    }

    const status: ProblemStatus = checkedCount >= 4 ? 'solved' : checkedCount >= 1 ? 'attempted' : 'todo';
    const confidence = sanitizeConfidence(legacyProf[id]);

    map.set(id, {
      id,
      title: typeof item.title === 'string' ? item.title : `Problem #${id}`,
      titleSlug: typeof item.titleSlug === 'string' ? item.titleSlug : '',
      difficulty: item.difficulty === 'Easy' || item.difficulty === 'Hard' ? item.difficulty : 'Medium',
      acRate: null,
      paidOnly: false,
      url: typeof item.url === 'string' ? item.url : `https://leetcode.com/problemset/`,
      topicTags: [],
      status,
      confidence,
      notes: '',
      addedAt: typeof item.addedAt === 'number' ? item.addedAt : now,
      updatedAt: now,
      lastSolvedAt: status === 'solved' ? now : undefined,
      inTodo: true,
      checks: sanitizedChecks,
    });
  }

  const migrated = Array.from(map.values()).sort((a, b) => b.addedAt - a.addedAt);
  if (migrated.length > 0 || legacyQ.length > 0 || legacyTodo.length > 0) {
    writeJSON(STORAGE_KEYS.problems, migrated);
  }
  return migrated;
}

export function saveProblems(problems: ProblemRecord[]) {
  writeJSON(STORAGE_KEYS.problems, problems);
}

function readAcStore(): Record<string, LastMonthQuestion[]> {
  const parsed = readJSON<unknown>(STORAGE_KEYS.acHistory);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, LastMonthQuestion[]>)
    : {};
}

export function loadAcHistory(username: string): LastMonthQuestion[] {
  if (!username) return [];
  const list = readAcStore()[username.toLowerCase()];
  if (!Array.isArray(list)) return [];
  const cutoff = Date.now() - THIRTY_DAYS_MS;
  return list.filter((q) => q && typeof q.id === 'string' && q.solvedAt >= cutoff);
}

export function mergeAcHistory(username: string, incoming: LastMonthQuestion[]): LastMonthQuestion[] {
  const cutoff = Date.now() - THIRTY_DAYS_MS;
  const key = username.toLowerCase();
  const store = readAcStore();
  const pruned: Record<string, LastMonthQuestion[]> = {};

  for (const [u, list] of Object.entries(store)) {
    if (!Array.isArray(list)) continue;
    const fresh = list.filter((q) => q && typeof q.id === 'string' && q.solvedAt >= cutoff);
    if (fresh.length > 0) pruned[u] = fresh;
  }

  const merged = new Map<string, LastMonthQuestion>();
  for (const q of pruned[key] ?? []) {
    merged.set(normalizeQuestionId(q.id), q);
  }
  for (const q of incoming) {
    if (!q || typeof q.id !== 'string' || q.solvedAt < cutoff) continue;
    const id = normalizeQuestionId(q.id);
    const prev = merged.get(id);
    if (!prev || q.solvedAt > prev.solvedAt) {
      merged.set(id, {
        id,
        title: q.title,
        titleSlug: q.titleSlug,
        difficulty: q.difficulty,
        acRate: null,
        paidOnly: Boolean(q.paidOnly),
        url: q.url,
        topicTags: Array.isArray(q.topicTags) ? q.topicTags : [],
        solvedAt: q.solvedAt,
      });
    }
  }

  const sorted = Array.from(merged.values()).sort((a, b) => b.solvedAt - a.solvedAt);
  if (key) {
    if (sorted.length > 0) pruned[key] = sorted;
    else delete pruned[key];
    writeJSON(STORAGE_KEYS.acHistory, pruned);
  }
  return sorted;
}

export function loadProfile(): LeetCodeProfile | null {
  return readJSON<LeetCodeProfile>(STORAGE_KEYS.profile);
}

export function saveProfile(profile: LeetCodeProfile | null) {
  try {
    if (!profile) localStorage.removeItem(STORAGE_KEYS.profile);
    else localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

export function loadUsername(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.username) || '';
  } catch {
    return '';
  }
}

export function saveUsername(username: string) {
  try {
    if (!username) localStorage.removeItem(STORAGE_KEYS.username);
    else localStorage.setItem(STORAGE_KEYS.username, username);
  } catch {
    // ignore
  }
}

export function loadGoals(): GoalTargets {
  const parsed = readJSON<Partial<GoalTargets>>(STORAGE_KEYS.goals);
  const weekly = Number(parsed?.weekly);
  const monthly = Number(parsed?.monthly);
  return {
    weekly: Number.isFinite(weekly) && weekly >= 1 ? Math.floor(weekly) : 10,
    monthly: Number.isFinite(monthly) && monthly >= 1 ? Math.floor(monthly) : 30,
  };
}

export function saveGoals(goals: GoalTargets) {
  writeJSON(STORAGE_KEYS.goals, goals);
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.theme);
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark') {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  } catch {
    // ignore
  }
}

export function loadLastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.lastBackupAt);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export function saveLastBackupAt(timestamp: number) {
  try {
    localStorage.setItem(STORAGE_KEYS.lastBackupAt, String(timestamp));
    localStorage.removeItem(STORAGE_KEYS.backupSnoozedAt);
  } catch {
    // ignore
  }
}

export function loadBackupSnoozedAt(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.backupSnoozedAt);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export function saveBackupSnoozedAt(timestamp: number) {
  try {
    localStorage.setItem(STORAGE_KEYS.backupSnoozedAt, String(timestamp));
  } catch {
    // ignore
  }
}
