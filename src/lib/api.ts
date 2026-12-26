import type {
  CatalogEntry,
  CatalogResponse,
  FetchedQuestion,
  LastMonthResponse,
  LeetCodeProfile,
  SkillStatsResponse,
} from '../types';

export async function fetchQuestionByNumber(questionNumber: string): Promise<FetchedQuestion> {
  const cleaned = questionNumber.trim().replace(/^#/, '');
  const res = await fetch(`/api/leetcode/question/${encodeURIComponent(cleaned)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to fetch question #${cleaned}`);
  }
  return data as FetchedQuestion;
}

export async function fetchQuestionBySlug(slug: string): Promise<FetchedQuestion> {
  const res = await fetch(`/api/leetcode/question-by-slug/${encodeURIComponent(slug)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to fetch "${slug}"`);
  }
  return data as FetchedQuestion;
}

export async function fetchLeetCodeProfile(
  username: string,
  refresh = false,
): Promise<LeetCodeProfile> {
  const url = `/api/leetcode/profile/${encodeURIComponent(username.trim())}${refresh ? '?refresh=1' : ''}`;
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to fetch profile "${username}"`);
  }
  return data as LeetCodeProfile;
}

export async function fetchLastMonthSolved(options: {
  username: string;
  days?: number;
  sessionCookie?: string;
}): Promise<LastMonthResponse> {
  const res = await fetch('/api/leetcode/last-month', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: options.username.trim(),
      days: options.days ?? 30,
      ...(options.sessionCookie?.trim() ? { sessionCookie: options.sessionCookie.trim() } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to fetch last 30 days history');
  }
  return data as LastMonthResponse;
}

export async function fetchCatalogRange(start: number, end: number): Promise<CatalogResponse> {
  const res = await fetch(`/api/leetcode/catalog?start=${start}&end=${end}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load LeetCode catalog');
  }
  return data as CatalogResponse;
}

export async function searchLeetCodeProblems(query: string): Promise<CatalogEntry[]> {
  const res = await fetch(`/api/leetcode/search?q=${encodeURIComponent(query.trim())}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to search LeetCode problems');
  }
  return Array.isArray(data.results) ? (data.results as CatalogEntry[]) : [];
}

export async function fetchSkillStats(
  username: string,
  refresh = false,
): Promise<SkillStatsResponse> {
  const url = `/api/leetcode/skills/${encodeURIComponent(username.trim())}${refresh ? '?refresh=1' : ''}`;
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to fetch skill stats for "${username}"`);
  }
  return data as SkillStatsResponse;
}
