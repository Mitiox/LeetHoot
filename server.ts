import express from 'express';
import path from 'path';

interface TopicTag {
  name: string;
  slug: string;
}

interface QuestionPayload {
  id: string;
  title: string;
  titleSlug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  acRate: number | null;
  paidOnly: boolean;
  url: string;
  topicTags: TopicTag[];
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const QUESTION_TTL_MS = 24 * 60 * 60 * 1000;
const PROFILE_TTL_MS = 5 * 60 * 1000;
const SEARCH_TTL_MS = 5 * 60 * 1000;
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const CATALOG_BUCKET_SIZE = 100;
const LEETCODE_GRAPHQL = 'https://leetcode.com/graphql';

const MAX_QUESTION_CACHE = 1000;
const MAX_PROFILE_CACHE = 100;
const MAX_SKILLS_CACHE = 100;
const MAX_CATALOG_BUCKETS = 60;
const MAX_SEARCH_CACHE = 100;
const SKILLS_TTL_MS = 10 * 60 * 1000;
const skillsCache = new Map<string, CacheEntry<unknown>>();

const USER_SKILLS_QUERY = `
  query userSkillStats($username: String!) {
    matchedUser(username: $username) {
      username
      tagProblemCounts {
        fundamental { tagName tagSlug problemsSolved }
        intermediate { tagName tagSlug problemsSolved }
        advanced { tagName tagSlug problemsSolved }
      }
      userCalendar {
        submissionCalendar
      }
    }
  }
`;

interface CatalogEntry {
  id: string;
  title: string;
  titleSlug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  paidOnly: boolean;
  topicTags: TopicTag[];
  url: string;
}

interface RawCatalogItem {
  questionFrontendId: string;
  title: string;
  titleSlug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  paidOnly?: boolean;
  topicTags?: TopicTag[];
}

function toCatalogEntry(q: RawCatalogItem): CatalogEntry {
  return {
    id: q.questionFrontendId,
    title: q.title,
    titleSlug: q.titleSlug,
    difficulty: q.difficulty,
    paidOnly: Boolean(q.paidOnly),
    topicTags: q.topicTags ?? [],
    url: `https://leetcode.com/problems/${q.titleSlug}/`,
  };
}

const catalogBucketCache = new Map<string, CacheEntry<{ total: number; items: CatalogEntry[] }>>();
const searchCache = new Map<string, CacheEntry<CatalogEntry[]>>();
let catalogTotalCache: CacheEntry<number> | null = null;

const CATALOG_QUERY = `
  query problemsetCatalog($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
      total: totalNum
      questions: data {
        questionFrontendId
        title
        titleSlug
        difficulty
        paidOnly: isPaidOnly
        topicTags {
          name
          slug
        }
      }
    }
  }
`;

async function fetchCatalogBucket(skip: number): Promise<{ total: number; items: CatalogEntry[] }> {
  const bucketKey = String(skip);
  const cached = getCached(catalogBucketCache, bucketKey);
  if (cached) return cached;

  type CatalogResponse = {
    problemsetQuestionList?: {
      total?: number;
      questions?: RawCatalogItem[];
    };
  };

  const data = await leetcodeGraphQL<CatalogResponse>(
    CATALOG_QUERY,
    { categorySlug: '', skip, limit: CATALOG_BUCKET_SIZE, filters: {} },
    'https://leetcode.com/problemset/',
  );

  const total = data.problemsetQuestionList?.total ?? 4000;
  const items = (data.problemsetQuestionList?.questions ?? []).map(toCatalogEntry);

  const payload = { total, items };
  setCached(catalogBucketCache, bucketKey, payload, CATALOG_TTL_MS, MAX_CATALOG_BUCKETS);
  catalogTotalCache = { data: total, expiresAt: Date.now() + CATALOG_TTL_MS };
  return payload;
}

const questionCache = new Map<string, CacheEntry<QuestionPayload>>();
const slugCache = new Map<string, CacheEntry<QuestionPayload>>();
const profileCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  // Refresh insertion order for LRU behavior
  map.delete(key);
  map.set(key, entry);
  return entry.data;
}

function setCached<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  data: T,
  ttlMs: number,
  maxEntries = 500,
) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { data, expiresAt: Date.now() + ttlMs });
}

async function leetcodeGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
  referer: string,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const response = await fetch(LEETCODE_GRAPHQL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Referer: referer,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      ...extraHeaders,
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`LeetCode responded with HTTP ${response.status}`);
  }

  const json = (await response.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (json.errors?.length && !json.data) {
    throw new Error(json.errors[0].message || 'LeetCode GraphQL error');
  }
  if (!json.data) {
    throw new Error('Empty response from LeetCode');
  }
  return json.data;
}

const QUESTION_LIST_QUERY = `
  query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
      total: totalNum
      questions: data {
        questionFrontendId
        title
        titleSlug
        difficulty
        acRate
        paidOnly: isPaidOnly
        topicTags {
          name
          slug
        }
      }
    }
  }
`;

const QUESTION_BY_SLUG_QUERY = `
  query questionData($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      questionFrontendId
      title
      titleSlug
      difficulty
      isPaidOnly
      stats
      topicTags {
        name
        slug
      }
    }
  }
`;

const RECENT_AC_QUERY = `
  query recentAcSubmissions($username: String!, $limit: Int!) {
    recentAcSubmissionList(username: $username, limit: $limit) {
      id
      title
      titleSlug
      timestamp
    }
  }
`;

const AUTH_SUBMISSIONS_QUERY = `
  query submissionList($offset: Int!, $limit: Int!) {
    submissionList(offset: $offset, limit: $limit) {
      hasNext
      submissions {
        id
        title
        titleSlug
        timestamp
        statusDisplay
      }
    }
  }
`;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let nextIdx = 0;

  async function run() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      try {
        results[idx] = { status: 'fulfilled', value: await worker(items[idx]) };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(workers);
  return results;
}

const USER_PROFILE_QUERY = `
  query userProfileAndRecent($username: String!, $limit: Int!) {
    matchedUser(username: $username) {
      username
      profile {
        realName
        userAvatar
        ranking
      }
      submitStatsGlobal {
        acSubmissionNum {
          difficulty
          count
        }
      }
      userCalendar {
        streak
        totalActiveDays
      }
    }
    recentAcSubmissionList(username: $username, limit: $limit) {
      id
      title
      titleSlug
      timestamp
    }
  }
`;

async function fetchQuestionById(rawId: string): Promise<QuestionPayload | null> {
  const normalized = rawId.trim().replace(/^#/, '').replace(/^0+(?=\d)/, '');
  if (!/^\d+$/.test(normalized)) {
    throw new Error('INVALID_ID');
  }

  const cached = getCached(questionCache, normalized);
  if (cached) return cached;

  type ListResponse = {
    problemsetQuestionList?: {
      questions?: Array<{
        questionFrontendId: string;
        title: string;
        titleSlug: string;
        difficulty: 'Easy' | 'Medium' | 'Hard';
        acRate?: number;
        paidOnly?: boolean;
        topicTags?: TopicTag[];
      }>;
    };
  };

  const data = await leetcodeGraphQL<ListResponse>(
    QUESTION_LIST_QUERY,
    { categorySlug: '', skip: 0, limit: 50, filters: { searchKeywords: normalized } },
    'https://leetcode.com/problemset/',
  );

  const match = data.problemsetQuestionList?.questions?.find(
    (q) => q.questionFrontendId === normalized,
  );
  if (!match) return null;

  const payload: QuestionPayload = {
    id: match.questionFrontendId,
    title: match.title,
    titleSlug: match.titleSlug,
    difficulty: match.difficulty,
    acRate: typeof match.acRate === 'number' ? Math.round(match.acRate * 10) / 10 : null,
    paidOnly: Boolean(match.paidOnly),
    url: `https://leetcode.com/problems/${match.titleSlug}/`,
    topicTags: match.topicTags ?? [],
  };

  setCached(questionCache, normalized, payload, QUESTION_TTL_MS, MAX_QUESTION_CACHE);
  setCached(slugCache, payload.titleSlug, payload, QUESTION_TTL_MS, MAX_QUESTION_CACHE);
  return payload;
}

async function fetchQuestionBySlug(rawSlug: string): Promise<QuestionPayload | null> {
  const slug = rawSlug.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(slug)) {
    throw new Error('INVALID_SLUG');
  }

  const cached = getCached(slugCache, slug);
  if (cached) return cached;

  type SlugResponse = {
    question?: {
      questionFrontendId: string;
      title: string;
      titleSlug: string;
      difficulty: 'Easy' | 'Medium' | 'Hard';
      isPaidOnly?: boolean;
      stats?: string;
      topicTags?: TopicTag[];
    } | null;
  };

  const data = await leetcodeGraphQL<SlugResponse>(
    QUESTION_BY_SLUG_QUERY,
    { titleSlug: slug },
    `https://leetcode.com/problems/${slug}/`,
  );

  const q = data.question;
  if (!q) return null;

  let acRate: number | null = null;
  if (q.stats) {
    try {
      const parsed = JSON.parse(q.stats) as { acRate?: string };
      if (parsed.acRate) {
        const numeric = Number.parseFloat(parsed.acRate.replace('%', ''));
        if (Number.isFinite(numeric)) acRate = Math.round(numeric * 10) / 10;
      }
    } catch {
      acRate = null;
    }
  }

  const payload: QuestionPayload = {
    id: q.questionFrontendId,
    title: q.title,
    titleSlug: q.titleSlug,
    difficulty: q.difficulty,
    acRate,
    paidOnly: Boolean(q.isPaidOnly),
    url: `https://leetcode.com/problems/${q.titleSlug}/`,
    topicTags: q.topicTags ?? [],
  };

  setCached(questionCache, payload.id, payload, QUESTION_TTL_MS, MAX_QUESTION_CACHE);
  setCached(slugCache, payload.titleSlug, payload, QUESTION_TTL_MS, MAX_QUESTION_CACHE);
  return payload;
}

export async function startServer(options?: { port?: number; host?: string }) {
  const app = express();
  const PORT = options?.port !== undefined ? options.port : Number(process.env.PORT) || 3000;
  const HOST = options?.host || process.env.HOST || '127.0.0.1';
  const isProd =
    process.env.NODE_ENV === 'production' ||
    path.basename(process.argv[1] || '') === 'server.cjs';

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/leetcode/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (!q) {
      return res.json({ results: [] });
    }

    const cacheKey = q.toLowerCase();
    const cached = getCached(searchCache, cacheKey);
    if (cached) {
      return res.json({ results: cached });
    }

    try {
      type SearchResponse = {
        problemsetQuestionList?: {
          questions?: RawCatalogItem[];
        };
      };

      const data = await leetcodeGraphQL<SearchResponse>(
        CATALOG_QUERY,
        { categorySlug: '', skip: 0, limit: 8, filters: { searchKeywords: q } },
        'https://leetcode.com/problemset/',
      );

      const results = (data.problemsetQuestionList?.questions ?? []).map(toCatalogEntry);
      setCached(searchCache, cacheKey, results, SEARCH_TTL_MS, MAX_SEARCH_CACHE);
      return res.json({ results });
    } catch (err: unknown) {
      console.error('Error searching catalog:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to search LeetCode.',
      });
    }
  });

  app.get('/api/leetcode/catalog', async (req, res) => {
    const startRaw = Number(req.query.start ?? 1);
    const endRaw = Number(req.query.end ?? 500);

    if (!Number.isFinite(startRaw) || !Number.isFinite(endRaw)) {
      return res.status(400).json({ error: 'Invalid start or end parameter.' });
    }

    const start = Math.max(1, Math.floor(startRaw));
    const end = Math.max(start, Math.min(start + 999, Math.floor(endRaw)));

    // Fetch overlapping 100-item GraphQL buckets in parallel (with small concurrency cap)
    const firstBucket = Math.floor((start - 1) / CATALOG_BUCKET_SIZE) * CATALOG_BUCKET_SIZE;
    const lastBucket = Math.floor((end - 1) / CATALOG_BUCKET_SIZE) * CATALOG_BUCKET_SIZE;
    const skips: number[] = [];
    for (let s = firstBucket; s <= lastBucket; s += CATALOG_BUCKET_SIZE) {
      skips.push(s);
    }

    try {
      const results = await mapWithConcurrency(skips, 5, (skip) => fetchCatalogBucket(skip));
      let total = catalogTotalCache && Date.now() <= catalogTotalCache.expiresAt ? catalogTotalCache.data : 4000;
      const items: Record<string, CatalogEntry> = {};
      let fulfilledCount = 0;
      let firstError: unknown = null;

      for (const r of results) {
        if (r.status === 'fulfilled') {
          fulfilledCount++;
          if (r.value.total > total || total === 4000) total = r.value.total;
          for (const entry of r.value.items) {
            const num = Number(entry.id);
            if (num >= start && num <= end) {
              items[entry.id] = entry;
            }
          }
        } else if (!firstError) {
          firstError = r.reason;
        }
      }

      if (fulfilledCount === 0 && skips.length > 0) {
        throw firstError instanceof Error ? firstError : new Error('Unable to fetch LeetCode catalog.');
      }

      return res.json({
        start,
        end,
        total,
        items,
      });
    } catch (err: unknown) {
      console.error('Error fetching catalog:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch LeetCode catalog.',
      });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/leetcode/question/:id', async (req, res) => {
    try {
      const result = await fetchQuestionById(req.params.id);
      if (!result) {
        return res.status(404).json({ error: `Question #${req.params.id.replace(/^#/, '')} was not found on LeetCode.` });
      }
      return res.json(result);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'INVALID_ID') {
        return res.status(400).json({ error: 'Please enter a valid positive question number (e.g., 1, 42, 200).' });
      }
      console.error('Error fetching question by id:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach LeetCode right now.',
      });
    }
  });

  app.get('/api/leetcode/question-by-slug/:slug', async (req, res) => {
    try {
      const result = await fetchQuestionBySlug(req.params.slug);
      if (!result) {
        return res.status(404).json({ error: `Question "${req.params.slug}" was not found.` });
      }
      return res.json(result);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'INVALID_SLUG') {
        return res.status(400).json({ error: 'Invalid question slug.' });
      }
      console.error('Error fetching question by slug:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach LeetCode right now.',
      });
    }
  });

  app.get('/api/leetcode/skills/:username', async (req, res) => {
    const username = req.params.username.trim();
    if (!username || !/^[a-zA-Z0-9_-]{1,50}$/.test(username)) {
      return res.status(400).json({ error: 'Please enter a valid LeetCode username.' });
    }

    const cacheKey = username.toLowerCase();
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh) {
      const cached = getCached(skillsCache, cacheKey);
      if (cached) return res.json(cached);
    }

    try {
      type SkillsResponse = {
        matchedUser?: {
          username: string;
          tagProblemCounts?: {
            fundamental?: Array<{ tagName: string; tagSlug: string; problemsSolved: number }>;
            intermediate?: Array<{ tagName: string; tagSlug: string; problemsSolved: number }>;
            advanced?: Array<{ tagName: string; tagSlug: string; problemsSolved: number }>;
          };
          userCalendar?: { submissionCalendar?: string };
        } | null;
      };

      const data = await leetcodeGraphQL<SkillsResponse>(
        USER_SKILLS_QUERY,
        { username },
        `https://leetcode.com/u/${username}/`,
      );

      if (!data.matchedUser) {
        return res.status(404).json({ error: `LeetCode user "${username}" not found.` });
      }

      const mapTier = (
        arr: Array<{ tagName: string; tagSlug: string; problemsSolved: number }> | undefined,
        tier: 'fundamental' | 'intermediate' | 'advanced',
      ) =>
        (arr ?? []).map((t) => ({
          name: t.tagName,
          slug: t.tagSlug,
          solved: t.problemsSolved,
          tier,
        }));

      let dailySubmissions: Record<string, number> = {};
      if (data.matchedUser.userCalendar?.submissionCalendar) {
        try {
          dailySubmissions = JSON.parse(data.matchedUser.userCalendar.submissionCalendar) as Record<
            string,
            number
          >;
        } catch {
          dailySubmissions = {};
        }
      }

      const payload = {
        username: data.matchedUser.username,
        fundamental: mapTier(data.matchedUser.tagProblemCounts?.fundamental, 'fundamental'),
        intermediate: mapTier(data.matchedUser.tagProblemCounts?.intermediate, 'intermediate'),
        advanced: mapTier(data.matchedUser.tagProblemCounts?.advanced, 'advanced'),
        dailySubmissions,
        fetchedAt: Date.now(),
      };

      setCached(skillsCache, cacheKey, payload, SKILLS_TTL_MS, MAX_SKILLS_CACHE);
      return res.json(payload);
    } catch (err: unknown) {
      console.error('Error fetching LeetCode skills:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch skill stats right now.',
      });
    }
  });

  app.get('/api/leetcode/profile/:username', async (req, res) => {
    const username = req.params.username.trim();
    if (!username || !/^[a-zA-Z0-9_-]{1,50}$/.test(username)) {
      return res.status(400).json({ error: 'Please enter a valid LeetCode username.' });
    }

    const cacheKey = username.toLowerCase();
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh) {
      const cached = getCached(profileCache, cacheKey);
      if (cached) return res.json(cached);
    }

    try {
      type ProfileResponse = {
        matchedUser?: {
          username: string;
          profile?: { realName?: string; userAvatar?: string; ranking?: number };
          submitStatsGlobal?: {
            acSubmissionNum?: Array<{ difficulty: string; count: number }>;
          };
          userCalendar?: { streak?: number; totalActiveDays?: number };
        } | null;
        recentAcSubmissionList?: Array<{
          id: string;
          title: string;
          titleSlug: string;
          timestamp: string;
        }>;
      };

      const data = await leetcodeGraphQL<ProfileResponse>(
        USER_PROFILE_QUERY,
        { username, limit: 20 },
        `https://leetcode.com/u/${username}/`,
      );

      if (!data.matchedUser) {
        return res.status(404).json({ error: `LeetCode user "${username}" not found.` });
      }

      const counts = new Map<string, number>();
      for (const item of data.matchedUser.submitStatsGlobal?.acSubmissionNum ?? []) {
        counts.set(item.difficulty, item.count);
      }

      const payload = {
        username: data.matchedUser.username,
        realName: data.matchedUser.profile?.realName || '',
        avatar: data.matchedUser.profile?.userAvatar || '',
        ranking: data.matchedUser.profile?.ranking || null,
        streak: data.matchedUser.userCalendar?.streak ?? 0,
        totalActiveDays: data.matchedUser.userCalendar?.totalActiveDays ?? 0,
        solved: {
          all: counts.get('All') ?? 0,
          easy: counts.get('Easy') ?? 0,
          medium: counts.get('Medium') ?? 0,
          hard: counts.get('Hard') ?? 0,
        },
        recentAccepted: (data.recentAcSubmissionList ?? []).map((item) => ({
          id: item.id,
          title: item.title,
          titleSlug: item.titleSlug,
          timestamp: Number(item.timestamp) * 1000,
        })),
        fetchedAt: Date.now(),
      };

      setCached(profileCache, cacheKey, payload, PROFILE_TTL_MS, MAX_PROFILE_CACHE);
      return res.json(payload);
    } catch (err: unknown) {
      console.error('Error fetching LeetCode profile:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch LeetCode profile right now.',
      });
    }
  });

  app.post('/api/leetcode/last-month', async (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const sessionCookie =
      typeof req.body?.sessionCookie === 'string' ? req.body.sessionCookie.trim() : '';
    const daysRaw = Number(req.body?.days);
    const days = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 365 ? Math.floor(daysRaw) : 30;
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;

    if (!sessionCookie && (!rawUsername || !/^[a-zA-Z0-9_-]{1,50}$/.test(rawUsername))) {
      return res.status(400).json({ error: 'Please enter a valid LeetCode username.' });
    }
    if (sessionCookie && /[\r\n]/.test(sessionCookie)) {
      return res.status(400).json({ error: 'Invalid session cookie format.' });
    }

    try {
      const slugMap = new Map<string, { title: string; titleSlug: string; solvedAt: number }>();
      let source: 'public' | 'session' = 'public';
      let possiblyTruncated = false;

      if (sessionCookie) {
        source = 'session';
        const pageSize = 20;
        const maxPages = 100; // up to 2,000 recent submissions
        const cookieHeader = sessionCookie.includes('LEETCODE_SESSION=')
          ? sessionCookie
          : `LEETCODE_SESSION=${sessionCookie}`;

        type AuthSubResponse = {
          submissionList?: {
            hasNext?: boolean | null;
            submissions?: Array<{
              id: string;
              title: string;
              titleSlug: string;
              timestamp: string;
              statusDisplay: string;
            }> | null;
          } | null;
        };

        let offset = 0;
        let sawAny = false;
        for (let page = 0; page < maxPages; page++) {
          const data = await leetcodeGraphQL<AuthSubResponse>(
            AUTH_SUBMISSIONS_QUERY,
            { offset, limit: pageSize },
            'https://leetcode.com/submissions/',
            { Cookie: cookieHeader },
          );

          const submissions = data.submissionList?.submissions;
          if (!submissions) {
            if (!sawAny) {
              return res.status(401).json({
                error: 'Session cookie was rejected or expired. Leave it blank to use public fetch.',
              });
            }
            break;
          }

          sawAny = true;
          if (submissions.length === 0) break;

          let reachedOlder = false;
          for (const sub of submissions) {
            const ts = Number(sub.timestamp) * 1000;
            if (!Number.isFinite(ts)) continue;
            if (ts < cutoffMs) {
              reachedOlder = true;
              continue;
            }
            if (sub.statusDisplay !== 'Accepted') continue;
            const prev = slugMap.get(sub.titleSlug);
            if (!prev || ts > prev.solvedAt) {
              slugMap.set(sub.titleSlug, { title: sub.title, titleSlug: sub.titleSlug, solvedAt: ts });
            }
          }

          if (reachedOlder || !data.submissionList?.hasNext) break;
          if (page === maxPages - 1 && data.submissionList?.hasNext) {
            possiblyTruncated = true;
          }
          offset += pageSize;
        }
      } else {
        type RecentAcResponse = {
          recentAcSubmissionList?: Array<{
            id: string;
            title: string;
            titleSlug: string;
            timestamp: string;
          }>;
        };

        const data = await leetcodeGraphQL<RecentAcResponse>(
          RECENT_AC_QUERY,
          { username: rawUsername, limit: 20 },
          `https://leetcode.com/u/${rawUsername}/`,
        );

        const list = data.recentAcSubmissionList ?? [];
        let oldestTs = Infinity;
        for (const sub of list) {
          const ts = Number(sub.timestamp) * 1000;
          if (!Number.isFinite(ts)) continue;
          if (ts < oldestTs) oldestTs = ts;
          if (ts < cutoffMs) continue;
          const prev = slugMap.get(sub.titleSlug);
          if (!prev || ts > prev.solvedAt) {
            slugMap.set(sub.titleSlug, { title: sub.title, titleSlug: sub.titleSlug, solvedAt: ts });
          }
        }

        if (list.length >= 20 && oldestTs >= cutoffMs) {
          possiblyTruncated = true;
        }
      }

      const entries = Array.from(slugMap.values()).sort((a, b) => b.solvedAt - a.solvedAt);
      const enrichedResults = await mapWithConcurrency(entries, 6, async (entry) => {
        const q = await fetchQuestionBySlug(entry.titleSlug);
        return q ? { ...q, solvedAt: entry.solvedAt } : null;
      });

      const questions = enrichedResults
        .filter(
          (r): r is PromiseFulfilledResult<QuestionPayload & { solvedAt: number }> =>
            r.status === 'fulfilled' && r.value !== null,
        )
        .map((r) => r.value)
        .sort((a, b) => b.solvedAt - a.solvedAt);

      return res.json({
        username: rawUsername,
        days,
        cutoffMs,
        source,
        possiblyTruncated,
        totalUnique: questions.length,
        questions,
        fetchedAt: Date.now(),
      });
    } catch (err: unknown) {
      console.error('Error fetching last month submissions:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch recent solved problems.',
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath =
      typeof __dirname !== 'undefined' && path.basename(__dirname) === 'dist'
        ? __dirname
        : path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return await new Promise<{ server: ReturnType<typeof app.listen>; port: number }>((resolve, reject) => {
    const server = app.listen(PORT, HOST);
    const onError = (err: Error) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : PORT;
      console.log(`LeetHoot running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${boundPort}`);
      resolve({ server, port: boundPort });
    };
    server.once('error', onError);
    server.once('listening', onListening);
  });
}

if (process.env.LEETHOOT_EMBEDDED !== '1') {
  startServer().catch(console.error);
}
