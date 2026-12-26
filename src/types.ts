export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export type ProblemStatus = 'todo' | 'attempted' | 'solved';

/** Personal confidence / difficulty rating: 1 = Very Hard ... 5 = Easy */
export type ConfidenceLevel = 1 | 2 | 3 | 4 | 5;

export type TodoCheckKey = 'practiced' | 'learned' | 'optimal' | 'revised';

export type TodoChecks = Record<TodoCheckKey, boolean>;

export interface TopicTag {
  name: string;
  slug: string;
}

export interface FetchedQuestion {
  id: string;
  title: string;
  titleSlug: string;
  difficulty: Difficulty;
  acRate: number | null;
  paidOnly: boolean;
  url: string;
  topicTags: TopicTag[];
}

/** Single unified record per LeetCode problem. */
export interface ProblemRecord extends FetchedQuestion {
  status: ProblemStatus;
  confidence: ConfidenceLevel | null;
  notes: string;
  addedAt: number;
  updatedAt: number;
  lastSolvedAt?: number;
  inTodo?: boolean;
  checks?: TodoChecks;
}

export interface RecentSubmission {
  id: string;
  title: string;
  titleSlug: string;
  timestamp: number;
}

export interface LeetCodeProfile {
  username: string;
  realName: string;
  avatar: string;
  ranking: number | null;
  streak: number;
  totalActiveDays: number;
  solved: {
    all: number;
    easy: number;
    medium: number;
    hard: number;
  };
  recentAccepted: RecentSubmission[];
  fetchedAt: number;
}

export interface CatalogEntry {
  id: string;
  title: string;
  titleSlug: string;
  difficulty: Difficulty;
  paidOnly: boolean;
  topicTags: TopicTag[];
  url: string;
}

export interface CatalogResponse {
  start: number;
  end: number;
  total: number;
  items: Record<string, CatalogEntry>;
}

export type SkillTier = 'fundamental' | 'intermediate' | 'advanced';

export interface TagSkillEntry {
  name: string;
  slug: string;
  solved: number;
  tier: SkillTier;
}

export interface SkillStatsResponse {
  username: string;
  fundamental: TagSkillEntry[];
  intermediate: TagSkillEntry[];
  advanced: TagSkillEntry[];
  dailySubmissions: Record<string, number>;
  fetchedAt: number;
}

export interface GoalTargets {
  weekly: number;
  monthly: number;
}

export interface LastMonthQuestion extends FetchedQuestion {
  solvedAt: number;
}

export interface LastMonthResponse {
  username: string;
  days: number;
  cutoffMs: number;
  source: 'public' | 'session';
  possiblyTruncated: boolean;
  totalUnique: number;
  questions: LastMonthQuestion[];
  fetchedAt: number;
}

export interface TrackerExport {
  version: 2;
  exportedAt: number;
  username: string;
  problems: ProblemRecord[];
  goals?: GoalTargets;
  theme?: 'light' | 'dark';
}
