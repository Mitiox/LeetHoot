import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { fetchSkillStats } from '../lib/api';
import {
  DAY_MS,
  getDayKey,
  getStartOfWeek,
  getStartOfWeekFromDayKey,
  getUtcDayKey,
  THIRTY_DAYS_MS,
} from '../lib/dates';
import { CONFIDENCE_META } from '../lib/review';
import { loadAcHistory, loadGoals, saveGoals } from '../lib/storage';
import type {
  ConfidenceLevel,
  GoalTargets,
  ProblemRecord,
  SkillStatsResponse,
  SkillTier,
} from '../types';

const TIER_META: Record<SkillTier, { label: string; short: string; color: string }> = {
  fundamental: { label: 'Fundamental', short: 'F', color: '#22a06b' },
  intermediate: { label: 'Intermediate', short: 'I', color: '#eab308' },
  advanced: { label: 'Advanced', short: 'A', color: '#d9485f' },
};

const CONF_COLOR_BY_SCORE = (score: number): { color: string; label: string } => {
  if (score < 1.5) return { color: '#8b1e2f', label: 'Very Hard' };
  if (score < 2.5) return { color: '#d9485f', label: 'Hard' };
  if (score < 3.5) return { color: '#f08c2b', label: 'Tricky' };
  if (score < 4.5) return { color: '#eab308', label: 'Medium' };
  return { color: '#22a06b', label: 'Easy' };
};

const MIN_SAMPLE_FOR_RANKING = 2;

type SortCol = 'tracked' | 'solvedPct' | 'avgConf' | 'globalSolved';

function MiniDonut({
  segments,
  centerValue,
  centerLabel,
  size = 104,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  centerValue: string | number;
  centerLabel: string;
  size?: number;
}) {
  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = segments.reduce((s, x) => s + x.value, 0);
  let cumulative = 0;

  return (
    <div
      className="relative shrink-0 flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--neo-shadow-dark)"
          strokeOpacity="0.22"
          strokeWidth={stroke}
        />
        {total > 0 &&
          segments.map((seg) => {
            if (seg.value <= 0) return null;
            const len = (seg.value / total) * c;
            const dashOffset = -cumulative;
            cumulative += len;
            return (
              <circle
                key={seg.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={dashOffset}
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-mono text-base font-semibold tabular-nums text-neo-primary">
          {centerValue}
        </span>
        <span className="text-[10px] text-neo-muted mt-1">{centerLabel}</span>
      </div>
    </div>
  );
}

interface StatsTabProps {
  problems: ProblemRecord[];
  username: string;
}

export function StatsTab({
  problems,
  username,
}: StatsTabProps) {
  const [goals, setGoals] = useState<GoalTargets>(loadGoals);
  const [trendMode, setTrendMode] = useState<'daily' | 'weekly'>('daily');
  const [trendSource, setTrendSource] = useState<'leetcode' | 'tracker'>(() =>
    username ? 'leetcode' : 'tracker',
  );
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  const [skills, setSkills] = useState<SkillStatsResponse | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const skillsSeqRef = useRef(0);

  const [tierFilter, setTierFilter] = useState<'all' | SkillTier>('all');
  const [topicSearch, setTopicSearch] = useState('');
  const [sortCol, setSortCol] = useState<SortCol>('tracked');
  const [sortAsc, setSortAsc] = useState(false);

  const updateGoal = (key: keyof GoalTargets, delta: number) => {
    setGoals((prev) => {
      const next = {
        ...prev,
        [key]: Math.max(1, Math.min(500, prev[key] + delta)),
      };
      saveGoals(next);
      return next;
    });
  };

  const loadSkills = async (force = false) => {
    if (!username) return;
    const reqId = ++skillsSeqRef.current;
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      const data = await fetchSkillStats(username, force);
      if (reqId !== skillsSeqRef.current) return;
      setSkills(data);
    } catch (err: unknown) {
      if (reqId !== skillsSeqRef.current) return;
      setSkillsError(err instanceof Error ? err.message : 'Unable to fetch skill stats.');
    } finally {
      if (reqId === skillsSeqRef.current) setSkillsLoading(false);
    }
  };

  useEffect(() => {
    skillsSeqRef.current++;
    setSkills(null);
    setSkillsError(null);
    if (username) {
      setTrendSource('leetcode');
      void loadSkills(false);
    } else {
      setTrendSource('tracker');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  // Read cached 30d AC history only when username changes (avoids re-parsing JSON on every edit)
  const acHistory = useMemo(() => (username ? loadAcHistory(username) : []), [username]);

  // Deduplicated solved events across Tracker + cached 30d AC history
  const solvedEvents = useMemo(() => {
    const byId = new Map<
      string,
      {
        id: string;
        difficulty: ProblemRecord['difficulty'];
        solvedAt: number;
        topicTags: ProblemRecord['topicTags'];
      }
    >();

    for (const p of problems) {
      if (p.status !== 'solved' || !p.lastSolvedAt) continue;
      byId.set(p.id, {
        id: p.id,
        difficulty: p.difficulty,
        solvedAt: p.lastSolvedAt,
        topicTags: p.topicTags,
      });
    }

    for (const item of acHistory) {
      const prev = byId.get(item.id);
      if (!prev || item.solvedAt > prev.solvedAt) {
        byId.set(item.id, {
          id: item.id,
          difficulty: item.difficulty,
          solvedAt: item.solvedAt,
          topicTags: item.topicTags.length > 0 ? item.topicTags : prev?.topicTags ?? [],
        });
      }
    }

    return Array.from(byId.values());
  }, [problems, acHistory]);

  const goalProgress = useMemo(() => {
    const now = Date.now();
    const weekStart = getStartOfWeek(now);
    const d = new Date(now);
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();

    let weekCount = 0;
    let monthCount = 0;
    for (const ev of solvedEvents) {
      if (ev.solvedAt >= weekStart) weekCount++;
      if (ev.solvedAt >= monthStart) monthCount++;
    }

    const dayOfWeek = (d.getDay() + 6) % 7;
    const daysLeftWeek = Math.max(1, 7 - dayOfWeek);
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const daysLeftMonth = Math.max(1, daysInMonth - d.getDate() + 1);

    return {
      weekCount,
      weekPct: Math.min(100, (weekCount / goals.weekly) * 100),
      weekNeed: Math.max(0, goals.weekly - weekCount),
      daysLeftWeek,
      monthCount,
      monthPct: Math.min(100, (monthCount / goals.monthly) * 100),
      monthNeed: Math.max(0, goals.monthly - monthCount),
      daysLeftMonth,
    };
  }, [solvedEvents, goals]);

  const trendSeries = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const calByDay = new Map<string, number>();
    if (skills?.dailySubmissions) {
      for (const [secStr, count] of Object.entries(skills.dailySubmissions)) {
        // LeetCode submissionCalendar keys are UTC midnight timestamps
        const key = getUtcDayKey(Number(secStr) * 1000);
        calByDay.set(key, (calByDay.get(key) ?? 0) + Number(count));
      }
    }

    if (trendMode === 'daily') {
      const buckets = Array.from({ length: 30 }, (_, idx) => {
        const ts = todayStart - (29 - idx) * DAY_MS;
        const key = getDayKey(ts);
        return {
          key,
          label: new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          shortLabel: idx % 5 === 0 || idx === 29 ? String(new Date(ts).getDate()) : '',
          easy: 0,
          medium: 0,
          hard: 0,
          subs: calByDay.get(key) ?? 0,
        };
      });
      const bucketMap = new Map(buckets.map((b) => [b.key, b]));
      for (const ev of solvedEvents) {
        const b = bucketMap.get(getDayKey(ev.solvedAt));
        if (!b) continue;
        if (ev.difficulty === 'Easy') b.easy++;
        else if (ev.difficulty === 'Medium') b.medium++;
        else b.hard++;
      }
      return buckets;
    }

    const thisWeekStart = getStartOfWeek(todayStart);
    const buckets = Array.from({ length: 12 }, (_, idx) => {
      const ws = thisWeekStart - (11 - idx) * 7 * DAY_MS;
      const d = new Date(ws);
      return {
        ws,
        key: String(ws),
        label: `Week of ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
        shortLabel: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        easy: 0,
        medium: 0,
        hard: 0,
        subs: 0,
      };
    });
    const bucketMap = new Map(buckets.map((b) => [b.ws, b]));
    for (const ev of solvedEvents) {
      const b = bucketMap.get(getStartOfWeek(ev.solvedAt));
      if (!b) continue;
      if (ev.difficulty === 'Easy') b.easy++;
      else if (ev.difficulty === 'Medium') b.medium++;
      else b.hard++;
    }
    if (skills?.dailySubmissions) {
      for (const [secStr, count] of Object.entries(skills.dailySubmissions)) {
        const dayKey = getUtcDayKey(Number(secStr) * 1000);
        const b = bucketMap.get(getStartOfWeekFromDayKey(dayKey));
        if (b) b.subs += Number(count);
      }
    }
    return buckets;
  }, [trendMode, solvedEvents, skills]);

  const maxTrendValue = useMemo(() => {
    let max = 1;
    for (const b of trendSeries) {
      const total = b.easy + b.medium + b.hard;
      if (total > max) max = total;
    }
    return max;
  }, [trendSeries]);

  const hasCalendarData = Boolean(skills?.dailySubmissions && Object.keys(skills.dailySubmissions).length > 0);
  const useLeetCodeCalendar = trendSource === 'leetcode' && hasCalendarData;

  const maxSubsValue = useMemo(() => {
    let max = 1;
    for (const b of trendSeries) {
      if (b.subs > max) max = b.subs;
    }
    return max;
  }, [trendSeries]);

  const visuals = useMemo(() => {
    let easy = 0;
    let medium = 0;
    let hard = 0;
    let ratedTotal = 0;
    const confCounts: Record<ConfidenceLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    for (const p of problems) {
      if (p.confidence) {
        confCounts[p.confidence]++;
        ratedTotal++;
      }
      if (p.status !== 'solved') continue;
      if (p.difficulty === 'Easy') easy++;
      else if (p.difficulty === 'Medium') medium++;
      else hard++;
    }

    const tierTotals = {
      fundamental: (skills?.fundamental ?? []).reduce((s, x) => s + x.solved, 0),
      intermediate: (skills?.intermediate ?? []).reduce((s, x) => s + x.solved, 0),
      advanced: (skills?.advanced ?? []).reduce((s, x) => s + x.solved, 0),
    };

    return { easy, medium, hard, ratedTotal, confCounts, tierTotals };
  }, [problems, skills]);

  const topicRows = useMemo(() => {
    const globalMap = new Map<string, { name: string; solved: number; tier: SkillTier }>();
    if (skills) {
      for (const tier of ['fundamental', 'intermediate', 'advanced'] as const) {
        for (const item of skills[tier]) {
          globalMap.set(item.slug, { name: item.name, solved: item.solved, tier });
        }
      }
    }

    const rowMap = new Map<
      string,
      {
        slug: string;
        name: string;
        tier?: SkillTier;
        tracked: number;
        solved: number;
        confSum: number;
        confCount: number;
        globalSolved: number;
        lastSolvedAt: number | null;
      }
    >();

    const ensure = (slug: string, name: string) => {
      let row = rowMap.get(slug);
      if (!row) {
        const g = globalMap.get(slug);
        row = {
          slug,
          name: g?.name || name,
          tier: g?.tier,
          tracked: 0,
          solved: 0,
          confSum: 0,
          confCount: 0,
          globalSolved: g?.solved ?? 0,
          lastSolvedAt: null,
        };
        rowMap.set(slug, row);
      }
      return row;
    };

    for (const [slug, g] of globalMap.entries()) {
      ensure(slug, g.name);
    }

    for (const p of problems) {
      const isSolved = p.status === 'solved';
      for (const tag of p.topicTags) {
        const row = ensure(tag.slug, tag.name);
        row.tracked++;
        if (isSolved) {
          row.solved++;
          if (p.lastSolvedAt && (!row.lastSolvedAt || p.lastSolvedAt > row.lastSolvedAt)) {
            row.lastSolvedAt = p.lastSolvedAt;
          }
        }
        if (p.confidence) {
          row.confSum += p.confidence;
          row.confCount++;
        }
      }
    }

    for (const ev of solvedEvents) {
      for (const tag of ev.topicTags) {
        const row = rowMap.get(tag.slug);
        if (row && (!row.lastSolvedAt || ev.solvedAt > row.lastSolvedAt)) {
          row.lastSolvedAt = ev.solvedAt;
        }
      }
    }

    return Array.from(rowMap.values()).map((r) => {
      const solvedPct = r.tracked > 0 ? (r.solved / r.tracked) * 100 : 0;
      const avgConf = r.confCount > 0 ? r.confSum / r.confCount : null;
      const strength =
        r.tracked > 0 ? solvedPct * 0.6 + ((avgConf ?? 3) / 5) * 100 * 0.4 : 0;
      return { ...r, solvedPct, avgConf, strength };
    });
  }, [problems, skills, solvedEvents]);

  // Require >= MIN_SAMPLE_FOR_RANKING tracked problems so 1 solved item never dominates rankings
  const { strongest, weakest, eligibleTopicCount } = useMemo(() => {
    const eligible = topicRows.filter((r) => r.tracked >= MIN_SAMPLE_FOR_RANKING);
    if (eligible.length === 0) {
      return { strongest: [], weakest: [], eligibleTopicCount: 0 };
    }
    const sorted = [...eligible].sort((a, b) => b.strength - a.strength || b.solved - a.solved);
    return {
      strongest: sorted.slice(0, 4),
      weakest: [...sorted].reverse().slice(0, 4),
      eligibleTopicCount: eligible.length,
    };
  }, [topicRows]);

  const coverageGaps = useMemo(() => {
    const now = Date.now();
    const cutoff = now - THIRTY_DAYS_MS;
    return topicRows
      .filter(
        (r) =>
          (r.tracked > 0 || r.globalSolved > 0) && (!r.lastSolvedAt || r.lastSolvedAt < cutoff),
      )
      .sort((a, b) => {
        if (a.lastSolvedAt && b.lastSolvedAt) return a.lastSolvedAt - b.lastSolvedAt;
        if (a.lastSolvedAt) return -1;
        if (b.lastSolvedAt) return 1;
        return b.tracked - a.tracked || b.globalSolved - a.globalSolved;
      })
      .slice(0, 12)
      .map((g) => ({
        ...g,
        daysIdle: g.lastSolvedAt ? `${Math.floor((now - g.lastSolvedAt) / DAY_MS)}d` : 'idle',
      }));
  }, [topicRows]);

  const filteredTopicRows = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return topicRows
      .filter((r) => {
        if (tierFilter !== 'all' && r.tier !== tierFilter) return false;
        if (q && !r.name.toLowerCase().includes(q)) return false;
        return r.tracked > 0 || r.globalSolved > 0;
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        const valA = sortCol === 'avgConf' ? (a.avgConf ?? -1) : a[sortCol];
        const valB = sortCol === 'avgConf' ? (b.avgConf ?? -1) : b[sortCol];
        return (valA - valB) * dir || a.name.localeCompare(b.name);
      });
  }, [topicRows, tierFilter, topicSearch, sortCol, sortAsc]);

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) setSortAsc((v) => !v);
    else {
      setSortCol(col);
      setSortAsc(false);
    }
  };

  const hovered = hoveredBar !== null ? trendSeries[hoveredBar] : null;
  const totalSolved = visuals.easy + visuals.medium + visuals.hard;

  return (
    <section className="space-y-4">
      {/* Row 1: Weekly & Monthly Goals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="neo-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-neo-primary">
              <Target className="w-3.5 h-3.5" style={{ color: 'var(--neo-accent)' }} />
              Weekly Goal
            </div>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-full neo-inset-sm">
              <button
                type="button"
                onClick={() => updateGoal('weekly', -1)}
                className="w-5 h-5 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary cursor-pointer"
                aria-label="Decrease weekly goal"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
              <span className="font-mono text-[11px] font-semibold tabular-nums px-1.5 text-neo-primary">
                {goals.weekly}
              </span>
              <button
                type="button"
                onClick={() => updateGoal('weekly', 1)}
                className="w-5 h-5 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary cursor-pointer"
                aria-label="Increase weekly goal"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
          <div className="h-2 rounded-full neo-inset-sm overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${goalProgress.weekPct}%`,
                backgroundColor: goalProgress.weekPct >= 100 ? '#22a06b' : 'var(--neo-accent)',
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neo-muted">
            <span>
              <span className="text-neo-primary font-semibold">{goalProgress.weekCount}</span>/
              {goals.weekly} ({Math.round(goalProgress.weekPct)}%)
            </span>
            <span>
              {goalProgress.weekNeed === 0
                ? 'Target met'
                : `${goalProgress.weekNeed} left · ${(goalProgress.weekNeed / goalProgress.daysLeftWeek).toFixed(1)}/d`}
            </span>
          </div>
        </div>

        <div className="neo-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-neo-primary">
              <Target className="w-3.5 h-3.5" style={{ color: '#22a06b' }} />
              Monthly Goal
            </div>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-full neo-inset-sm">
              <button
                type="button"
                onClick={() => updateGoal('monthly', -5)}
                className="w-5 h-5 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary cursor-pointer"
                aria-label="Decrease monthly goal"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
              <span className="font-mono text-[11px] font-semibold tabular-nums px-1.5 text-neo-primary">
                {goals.monthly}
              </span>
              <button
                type="button"
                onClick={() => updateGoal('monthly', 5)}
                className="w-5 h-5 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary cursor-pointer"
                aria-label="Increase monthly goal"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
          <div className="h-2 rounded-full neo-inset-sm overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${goalProgress.monthPct}%`,
                backgroundColor: goalProgress.monthPct >= 100 ? '#22a06b' : 'var(--neo-accent)',
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neo-muted">
            <span>
              <span className="text-neo-primary font-semibold">{goalProgress.monthCount}</span>/
              {goals.monthly} ({Math.round(goalProgress.monthPct)}%)
            </span>
            <span>
              {goalProgress.monthNeed === 0
                ? 'Target met'
                : `${goalProgress.monthNeed} left · ${(goalProgress.monthNeed / goalProgress.daysLeftMonth).toFixed(1)}/d`}
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Daily / Weekly Stacked Bar Chart */}
      <div className="neo-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4" style={{ color: 'var(--neo-accent)' }} />
            <h2 className="text-sm font-semibold text-neo-primary">
              {trendMode === 'daily' ? 'Daily Trend (30d)' : 'Weekly Trend (12w)'}
            </h2>
            {useLeetCodeCalendar && (
              <span className="text-[10px] text-neo-muted">(LeetCode activity)</span>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {hovered ? (
              <span className="font-mono text-[11px] tabular-nums text-neo-secondary">
                {hovered.label}:{' '}
                {useLeetCodeCalendar ? (
                  <span className="font-semibold text-neo-primary">
                    {hovered.subs} {hovered.subs === 1 ? 'submission' : 'submissions'}
                  </span>
                ) : (
                  <>
                    <span className="font-semibold text-neo-primary">
                      {hovered.easy + hovered.medium + hovered.hard}
                    </span>{' '}
                    (<span style={{ color: '#22a06b' }}>E{hovered.easy}</span>{' '}
                    <span style={{ color: '#eab308' }}>M{hovered.medium}</span>{' '}
                    <span style={{ color: '#d9485f' }}>H{hovered.hard}</span>)
                  </>
                )}
              </span>
            ) : !useLeetCodeCalendar ? (
              <div className="flex items-center gap-2.5 text-[10px] text-neo-muted">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#22a06b' }} /> Easy
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#eab308' }} /> Med
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: '#d9485f' }} /> Hard
                </span>
              </div>
            ) : null}

            {hasCalendarData && (
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm">
                <button
                  type="button"
                  onClick={() => {
                    setTrendSource('leetcode');
                    setHoveredBar(null);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                    trendSource === 'leetcode' ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                  }`}
                >
                  LeetCode
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrendSource('tracker');
                    setHoveredBar(null);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                    trendSource === 'tracker' ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                  }`}
                >
                  Tracker
                </button>
              </div>
            )}

            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm">
              <button
                type="button"
                onClick={() => {
                  setTrendMode('daily');
                  setHoveredBar(null);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                  trendMode === 'daily' ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                }`}
              >
                Daily
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrendMode('weekly');
                  setHoveredBar(null);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                  trendMode === 'weekly' ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                }`}
              >
                Weekly
              </button>
            </div>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <div className="min-w-[420px]">
            <svg
              viewBox="0 0 600 156"
              className="w-full h-auto block"
              onMouseLeave={() => setHoveredBar(null)}
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const y = 128 - frac * 112;
                return (
                  <line
                    key={frac}
                    x1="0"
                    y1={y}
                    x2="600"
                    y2={y}
                    stroke="var(--neo-divider)"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                );
              })}

              {trendSeries.map((bucket, idx) => {
                const slotW = 600 / trendSeries.length;
                const barW = Math.max(8, slotW * 0.62);
                const x = idx * slotW + (slotW - barW) / 2;
                const isHovered = hoveredBar === idx;

                if (useLeetCodeCalendar) {
                  const h = bucket.subs > 0 ? Math.max(4, (bucket.subs / maxSubsValue) * 112) : 2;
                  return (
                    <g
                      key={bucket.key}
                      onMouseEnter={() => setHoveredBar(idx)}
                      className="cursor-pointer"
                    >
                      <rect x={idx * slotW} y={0} width={slotW} height={156} fill="transparent" />
                      <rect
                        x={x}
                        y={128 - h}
                        width={barW}
                        height={h}
                        rx={Math.min(5, barW / 2)}
                        fill={bucket.subs > 0 ? 'var(--neo-accent)' : 'var(--neo-shadow-dark)'}
                        opacity={bucket.subs > 0 ? (isHovered ? 1 : 0.78) : 0.2}
                      />
                      {bucket.shortLabel && (
                        <text
                          x={idx * slotW + slotW / 2}
                          y="148"
                          textAnchor="middle"
                          fontSize="9"
                          fill="var(--neo-text-muted)"
                          fontFamily="var(--font-mono)"
                        >
                          {bucket.shortLabel}
                        </text>
                      )}
                    </g>
                  );
                }

                const total = bucket.easy + bucket.medium + bucket.hard;
                const scale = 112 / maxTrendValue;
                const hEasy = bucket.easy * scale;
                const hMed = bucket.medium * scale;
                const hHard = bucket.hard * scale;

                const yEasy = 128 - hEasy;
                const yMed = yEasy - hMed;
                const yHard = yMed - hHard;

                return (
                  <g
                    key={bucket.key}
                    onMouseEnter={() => setHoveredBar(idx)}
                    className="cursor-pointer"
                  >
                    <rect x={idx * slotW} y={0} width={slotW} height={156} fill="transparent" />
                    {total === 0 ? (
                      <rect
                        x={x}
                        y={126}
                        width={barW}
                        height={2}
                        rx={1}
                        fill="var(--neo-shadow-dark)"
                        opacity={isHovered ? 0.45 : 0.2}
                      />
                    ) : (
                      <g opacity={hoveredBar === null || isHovered ? 1 : 0.55}>
                        {bucket.easy > 0 && (
                          <rect
                            x={x}
                            y={yEasy}
                            width={barW}
                            height={Math.max(2, hEasy)}
                            rx={2}
                            fill="#22a06b"
                          />
                        )}
                        {bucket.medium > 0 && (
                          <rect
                            x={x}
                            y={yMed}
                            width={barW}
                            height={Math.max(2, hMed)}
                            rx={2}
                            fill="#eab308"
                          />
                        )}
                        {bucket.hard > 0 && (
                          <rect
                            x={x}
                            y={yHard}
                            width={barW}
                            height={Math.max(2, hHard)}
                            rx={2}
                            fill="#d9485f"
                          />
                        )}
                      </g>
                    )}
                    {bucket.shortLabel && (
                      <text
                        x={idx * slotW + slotW / 2}
                        y="148"
                        textAnchor="middle"
                        fontSize="9"
                        fill="var(--neo-text-muted)"
                        fontFamily="var(--font-mono)"
                      >
                        {bucket.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Row 3: Difficulty & Confidence Donuts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="neo-card rounded-3xl p-5 flex items-center gap-4">
          <MiniDonut
            centerValue={totalSolved}
            centerLabel="solved"
            segments={[
              { label: 'Easy', value: visuals.easy, color: '#22a06b' },
              { label: 'Medium', value: visuals.medium, color: '#eab308' },
              { label: 'Hard', value: visuals.hard, color: '#d9485f' },
            ]}
          />
          <div className="space-y-1.5 text-xs min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-neo-primary mb-2">Difficulty Split</div>
            <div className="flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums">
              <span style={{ color: '#22a06b' }}>Easy</span>
              <span className="text-neo-primary font-semibold">{visuals.easy}</span>
            </div>
            <div className="flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums">
              <span style={{ color: '#eab308' }}>Medium</span>
              <span className="text-neo-primary font-semibold">{visuals.medium}</span>
            </div>
            <div className="flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums">
              <span style={{ color: '#d9485f' }}>Hard</span>
              <span className="text-neo-primary font-semibold">{visuals.hard}</span>
            </div>
          </div>
        </div>

        <div className="neo-card rounded-3xl p-5 flex items-center gap-4">
          <MiniDonut
            centerValue={visuals.ratedTotal}
            centerLabel="rated"
            segments={CONFIDENCE_META.map((c) => ({
              label: c.label,
              value: visuals.confCounts[c.level],
              color: c.bg,
            }))}
          />
          <div className="space-y-1 text-[11px] min-w-0 flex-1">
            <div className="font-semibold text-neo-primary mb-1.5">Confidence</div>
            {CONFIDENCE_META.map((c) => (
              <div
                key={c.level}
                className="flex items-center justify-between gap-2 font-mono tabular-nums"
              >
                <span className="inline-flex items-center gap-1.5 text-neo-secondary truncate">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.bg }} />
                  <span className="truncate font-sans text-[10px]">{c.label}</span>
                </span>
                <span className="text-neo-primary font-semibold text-[10px]">
                  {visuals.confCounts[c.level]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 4: Coverage Gaps (30d) */}
      <div className="neo-card rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-neo-primary">Coverage Gaps (30d)</h3>
          <span className="text-[10px] text-neo-muted">0 solved in last 30d</span>
        </div>
        {coverageGaps.length === 0 ? (
          <p className="text-xs text-neo-muted py-4 text-center">No rusty topics detected yet.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {coverageGaps.map((g) => (
              <span
                key={g.slug}
                className="neo-inset-sm px-2.5 py-1 rounded-full text-[11px] inline-flex items-center gap-1.5 text-neo-secondary"
                title={
                  g.lastSolvedAt
                    ? `Last solved ${new Date(g.lastSolvedAt).toLocaleDateString()}`
                    : 'No solve recorded in the last 30 days'
                }
              >
                <span>{g.name}</span>
                <span className="font-mono text-[10px] opacity-65 tabular-nums">{g.daysIdle}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Row 5: Strongest vs Weakest Topics (sample-size honest) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="neo-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-neo-primary">Strongest Topics</h3>
            <span className="text-[10px] text-neo-muted">min {MIN_SAMPLE_FOR_RANKING} tracked</span>
          </div>
          {eligibleTopicCount === 0 ? (
            <p className="text-xs text-neo-muted py-4 text-center">
              Track at least {MIN_SAMPLE_FOR_RANKING} problems in a topic to rank strengths.
            </p>
          ) : (
            <div className="space-y-2.5">
              {strongest.map((t) => (
                <div key={t.slug} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neo-primary font-medium truncate">{t.name}</span>
                    <span className="font-mono text-[10px] tabular-nums" style={{ color: '#22a06b' }}>
                      {Math.round(t.strength)} pts · {t.solved}/{t.tracked}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full neo-inset-sm overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, t.strength)}%`, backgroundColor: '#22a06b' }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="neo-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-neo-primary">Weakest Topics</h3>
            <span className="text-[10px] text-neo-muted">min {MIN_SAMPLE_FOR_RANKING} tracked</span>
          </div>
          {eligibleTopicCount === 0 ? (
            <p className="text-xs text-neo-muted py-4 text-center">
              Track at least {MIN_SAMPLE_FOR_RANKING} problems in a topic to spot weak spots.
            </p>
          ) : (
            <div className="space-y-2.5">
              {weakest.map((t) => (
                <div key={t.slug} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neo-primary font-medium truncate">{t.name}</span>
                    <span className="font-mono text-[10px] tabular-nums" style={{ color: '#d9485f' }}>
                      {Math.round(t.strength)} pts · {t.solved}/{t.tracked}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full neo-inset-sm overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, t.strength)}%`, backgroundColor: '#d9485f' }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 6: Topic Breakdown Table */}
      <div className="neo-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-semibold text-neo-primary">Topic Breakdown</h3>
            {username && (
              <button
                type="button"
                onClick={() => void loadSkills(true)}
                disabled={skillsLoading}
                className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer"
                title="Refresh LeetCode global skill counts"
                aria-label="Refresh LeetCode global skill counts"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${skillsLoading ? 'animate-spin' : ''}`} />
              </button>
            )}
            {skills && (
              <span className="hidden sm:inline-flex items-center gap-2 text-[10px] font-mono text-neo-muted tabular-nums">
                <span style={{ color: TIER_META.fundamental.color }}>
                  F {visuals.tierTotals.fundamental}
                </span>
                <span style={{ color: TIER_META.intermediate.color }}>
                  I {visuals.tierTotals.intermediate}
                </span>
                <span style={{ color: TIER_META.advanced.color }}>
                  A {visuals.tierTotals.advanced}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3 h-3 text-neo-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                placeholder="Filter topic..."
                className="neo-input h-8 w-36 pl-8 pr-7 rounded-full text-xs"
              />
              {topicSearch && (
                <button
                  type="button"
                  onClick={() => setTopicSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neo-muted cursor-pointer"
                  aria-label="Clear topic filter"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {skills && (
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm">
                {(['all', 'fundamental', 'intermediate', 'advanced'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`px-2 py-1 rounded-full text-[10px] font-medium cursor-pointer ${
                      tierFilter === tier ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                    }`}
                  >
                    {tier === 'all' ? 'All' : TIER_META[tier].label.slice(0, 4)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {skillsError && (
          <p className="text-[11px]" style={{ color: 'var(--diff-hard)' }}>
            {skillsError}
          </p>
        )}

        {!username && !skills && (
          <p className="text-[11px] text-neo-muted">
            Link your LeetCode username in{' '}
            <span className="font-semibold text-neo-secondary">Profile</span> to load global solved
            counts per topic and Fundamental / Intermediate / Advanced tiers.
          </p>
        )}

        {skillsLoading && topicRows.length === 0 ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-neo-muted">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading topic stats...
          </div>
        ) : filteredTopicRows.length === 0 ? (
          <p className="text-xs text-neo-muted py-8 text-center">
            No topic data yet — add problems to Tracker or link your LeetCode profile.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-neo-muted border-b border-[var(--neo-divider)]">
                  <th className="text-left py-2 pr-3 font-semibold">Topic</th>
                  <th className="text-right py-2 px-2 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('tracked')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-neo-primary"
                    >
                      Tracked <ArrowUpDown className="w-2.5 h-2.5" />
                    </button>
                  </th>
                  <th className="text-left py-2 px-3 font-semibold w-36">
                    <button
                      type="button"
                      onClick={() => toggleSort('solvedPct')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-neo-primary"
                    >
                      Solved % <ArrowUpDown className="w-2.5 h-2.5" />
                    </button>
                  </th>
                  <th className="text-left py-2 px-2 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('avgConf')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-neo-primary"
                    >
                      Avg Conf <ArrowUpDown className="w-2.5 h-2.5" />
                    </button>
                  </th>
                  <th className="text-right py-2 pl-2 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('globalSolved')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-neo-primary"
                    >
                      LC Global <ArrowUpDown className="w-2.5 h-2.5" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--neo-divider)]">
                {filteredTopicRows.map((row) => {
                  const confMeta = row.avgConf !== null ? CONF_COLOR_BY_SCORE(row.avgConf) : null;
                  const tierMeta = row.tier ? TIER_META[row.tier] : null;
                  return (
                    <tr key={row.slug} className="hover:opacity-90">
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-2 font-medium text-neo-primary">
                          {tierMeta && (
                            <span
                              className="w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: `${tierMeta.color}22`,
                                color: tierMeta.color,
                              }}
                              title={tierMeta.label}
                            >
                              {tierMeta.short}
                            </span>
                          )}
                          <span>{row.name}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-[11px] tabular-nums text-neo-secondary">
                        {row.tracked}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full neo-inset-sm overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${row.solvedPct}%`, backgroundColor: '#22a06b' }}
                            />
                          </div>
                          <span className="font-mono text-[10px] tabular-nums text-neo-muted w-8 text-right">
                            {row.tracked > 0 ? `${Math.round(row.solvedPct)}%` : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        {confMeta ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-neo-secondary">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: confMeta.color }}
                            />
                            {confMeta.label}
                          </span>
                        ) : (
                          <span className="text-[11px] text-neo-muted">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-[11px] tabular-nums font-semibold text-neo-primary">
                        {row.globalSolved > 0 ? row.globalSolved : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
