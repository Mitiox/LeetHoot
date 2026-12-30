import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  KeyRound,
  ListPlus,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { fetchLastMonthSolved } from '../lib/api';
import { getDayKey } from '../lib/dates';
import { normalizeQuestionId } from '../lib/ids';
import { loadAcHistory, mergeAcHistory } from '../lib/storage';
import type { LastMonthQuestion, ProblemRecord } from '../types';
import { isInTodo } from './TodoTab';
import { TopicFilter } from './TopicFilter';
import { DIFF_COLOR } from './ui';

type GroupMode = 'day' | 'topic';

function formatDayHeading(timestamp: number): string {
  const d = new Date(timestamp);
  const now = new Date();
  const todayKey = getDayKey(now.getTime());
  const yestKey = getDayKey(now.getTime() - 24 * 60 * 60 * 1000);
  const key = getDayKey(timestamp);
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

interface LastMonthTabProps {
  username: string;
  trackedProblems: ProblemRecord[];
  onImportProblems: (items: LastMonthQuestion[]) => void;
  onOpenInspector: (question: LastMonthQuestion) => void;
  onSendToTodo: (question: LastMonthQuestion) => void;
  onUsernameResolved: (username: string) => void;
}

export function LastMonthTab({
  username,
  trackedProblems,
  onImportProblems,
  onOpenInspector,
  onSendToTodo,
  onUsernameResolved,
}: LastMonthTabProps) {
  const [questions, setQuestions] = useState<LastMonthQuestion[]>(() =>
    username ? loadAcHistory(username) : [],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [possiblyTruncated, setPossiblyTruncated] = useState(false);
  const [source, setSource] = useState<'public' | 'session'>('public');

  const [groupMode, setGroupMode] = useState<GroupMode>('day');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [usernameInput, setUsernameInput] = useState(username);

  // Optional session cookie drawer (never persisted)
  const [cookieOpen, setCookieOpen] = useState(false);
  const [cookieHelpOpen, setCookieHelpOpen] = useState(false);
  const [sessionCookie, setSessionCookie] = useState('');

  const reqSeqRef = useRef(0);

  const loadHistory = useCallback(
    async (targetUser: string, cookie = '') => {
      if (!targetUser.trim() && !cookie.trim()) return;
      const reqId = ++reqSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchLastMonthSolved({
          username: targetUser.trim(),
          days: 30,
          sessionCookie: cookie.trim() || undefined,
        });
        if (reqId !== reqSeqRef.current) return;
        const effectiveUser = res.username || targetUser.trim();
        const merged = mergeAcHistory(effectiveUser, res.questions);
        setQuestions(merged);
        setPossiblyTruncated(res.possiblyTruncated);
        setSource(res.source);
        if (cookie.trim()) {
          setSessionCookie('');
          setCookieOpen(false);
        }
      } catch (err: unknown) {
        if (reqId !== reqSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to fetch last 30 days history.');
      } finally {
        if (reqId === reqSeqRef.current) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    setUsernameInput(username);
    if (username) {
      setQuestions(loadAcHistory(username));
      void loadHistory(username);
    } else {
      setQuestions([]);
      setPossiblyTruncated(false);
      setError(null);
    }
  }, [username, loadHistory]);

  const toggleTag = (slug: string) => {
    setSelectedTags((prev) =>
      prev.includes(slug) ? prev.filter((t) => t !== slug) : [...prev, slug],
    );
  };

  const filtered = useMemo(() => {
    const sorted = [...questions].sort((a, b) => b.solvedAt - a.solvedAt);
    if (selectedTags.length === 0) return sorted;
    return sorted.filter((q) =>
      selectedTags.every((slug) => q.topicTags.some((t) => t.slug === slug)),
    );
  }, [questions, selectedTags]);

  const { trackedSolvedIds, trackedTodoIds } = useMemo(() => {
    const solvedSet = new Set<string>();
    const todoSet = new Set<string>();
    for (const p of trackedProblems) {
      const nid = normalizeQuestionId(p.id);
      if (p.status === 'solved') solvedSet.add(nid);
      if (isInTodo(p)) todoSet.add(nid);
    }
    return { trackedSolvedIds: solvedSet, trackedTodoIds: todoSet };
  }, [trackedProblems]);

  const unimportedFiltered = useMemo(
    () => filtered.filter((q) => !trackedSolvedIds.has(normalizeQuestionId(q.id))),
    [filtered, trackedSolvedIds],
  );

  const dayGroups = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: LastMonthQuestion[] }> = [];
    const byKey = new Map<string, { key: string; label: string; items: LastMonthQuestion[] }>();
    for (const q of filtered) {
      const key = getDayKey(q.solvedAt);
      let g = byKey.get(key);
      if (!g) {
        g = { key, label: formatDayHeading(q.solvedAt), items: [] };
        byKey.set(key, g);
        groups.push(g);
      }
      g.items.push(q);
    }
    return groups;
  }, [filtered]);

  const topicGroups = useMemo(() => {
    const selectedSet = new Set(selectedTags);
    const bySlug = new Map<string, { slug: string; name: string; items: LastMonthQuestion[] }>();
    for (const q of filtered) {
      const tags = q.topicTags.length > 0 ? q.topicTags : [{ slug: 'untagged', name: 'Untagged' }];
      for (const tag of tags) {
        if (selectedSet.size > 0 && !selectedSet.has(tag.slug)) continue;
        let g = bySlug.get(tag.slug);
        if (!g) {
          g = { slug: tag.slug, name: tag.name, items: [] };
          bySlug.set(tag.slug, g);
        }
        g.items.push(q);
      }
    }
    return Array.from(bySlug.values()).sort(
      (a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name),
    );
  }, [filtered, selectedTags]);

  const handleConnectSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = usernameInput.trim();
    if (!cleaned) return;
    onUsernameResolved(cleaned);
  };

  const handleCookieSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!sessionCookie.trim()) return;
    void loadHistory(username, sessionCookie);
  };

  if (!username) {
    return (
      <section className="neo-card rounded-3xl p-6 max-w-md mx-auto space-y-4 text-center">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-neo-primary">Last 30 Days History</h2>
          <p className="text-xs text-neo-muted">
            Link your LeetCode username to view problems solved in the past 30 days.
          </p>
        </div>
        <form onSubmit={handleConnectSubmit} className="flex gap-2">
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="LeetCode username"
            className="neo-input flex-1 h-10 px-4 rounded-2xl text-xs font-mono min-w-0"
          />
          <button
            type="submit"
            disabled={!usernameInput.trim()}
            className="neo-btn-accent h-10 px-4 rounded-2xl text-xs font-semibold shrink-0"
          >
            Load
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="space-y-3.5">
      {/* Top bar: count + topic dropdown + grouping toggle + full-fetch + refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <TopicFilter
            questions={questions}
            selectedTags={selectedTags}
            onToggleTag={toggleTag}
            onClearTags={() => setSelectedTags([])}
          />
          <span className="font-mono text-[11px] text-neo-muted tabular-nums">
            {filtered.length} solved{source === 'session' ? ' · full 30d' : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {unimportedFiltered.length > 0 && (
            <button
              type="button"
              onClick={() => onImportProblems(unimportedFiltered)}
              className="neo-btn h-8 px-3 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5"
              style={{ color: 'var(--neo-accent)' }}
              title="Import all visible unsolved/untracked problems into Tracker as Done"
            >
              <Download className="w-3 h-3" />
              Import ({unimportedFiltered.length})
            </button>
          )}

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm">
            <button
              type="button"
              onClick={() => setGroupMode('day')}
              className={`px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-all ${
                groupMode === 'day'
                  ? 'neo-raised-sm text-neo-primary'
                  : 'text-neo-muted hover:text-neo-secondary'
              }`}
            >
              By Day
            </button>
            <button
              type="button"
              onClick={() => setGroupMode('topic')}
              className={`px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-all ${
                groupMode === 'topic'
                  ? 'neo-raised-sm text-neo-primary'
                  : 'text-neo-muted hover:text-neo-secondary'
              }`}
            >
              By Topic
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCookieOpen((v) => !v)}
            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-all ${
              cookieOpen
                ? 'neo-inset-sm text-neo-primary'
                : 'neo-btn text-neo-secondary hover:text-neo-primary'
            }`}
            title="Fetch full 30d with optional LEETCODE_SESSION cookie"
            aria-label="Fetch full 30 days using session cookie"
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void loadHistory(username)}
            disabled={loading}
            className="neo-btn w-8 h-8 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary disabled:opacity-50"
            title="Refresh last 30 days"
            aria-label="Refresh last 30 days"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Optional LEETCODE_SESSION drawer */}
      {cookieOpen && (
        <form onSubmit={handleCookieSubmit} className="neo-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <p className="text-[11px] text-neo-muted leading-relaxed">
              LeetCode&apos;s public API caps recent accepted submissions at <strong>20</strong>. Paste
              your <code className="font-mono text-neo-secondary">LEETCODE_SESSION</code> cookie to
              fetch full 30-day history once — it is sent only to your local server and never saved.
            </p>
            <button
              type="button"
              onClick={() => setCookieHelpOpen((v) => !v)}
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-mono font-semibold cursor-pointer transition-all ${
                cookieHelpOpen
                  ? 'neo-inset-sm text-neo-primary'
                  : 'neo-btn text-neo-muted hover:text-neo-primary'
              }`}
              title="How to find your LEETCODE_SESSION key"
              aria-label="How to find your LEETCODE_SESSION key"
              aria-expanded={cookieHelpOpen}
            >
              ?
            </button>
          </div>
          {cookieHelpOpen && (
            <ol className="neo-inset-sm rounded-xl px-3.5 py-2.5 space-y-1 text-[11px] text-neo-secondary list-decimal list-inside leading-relaxed">
              <li>Sign in to <strong>leetcode.com</strong> in your browser.</li>
              <li>Open DevTools (<span className="font-mono">F12</span> or <span className="font-mono">Ctrl+Shift+I</span>).</li>
              <li>Go to <strong>Application</strong> (or <strong>Storage</strong>) → <strong>Cookies</strong> → <span className="font-mono">https://leetcode.com</span>.</li>
              <li>Copy the value of <span className="font-mono">LEETCODE_SESSION</span> and paste it below.</li>
            </ol>
          )}
          <div className="flex gap-2">
            <input
              type="password"
              value={sessionCookie}
              onChange={(e) => setSessionCookie(e.target.value)}
              placeholder="LEETCODE_SESSION value..."
              className="neo-input flex-1 h-9 px-3.5 rounded-xl text-xs font-mono min-w-0"
            />
            <button
              type="submit"
              disabled={loading || !sessionCookie.trim()}
              className="neo-btn-accent h-9 px-4 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center gap-1.5"
            >
              {loading && <Loader2 className="w-3 h-3 animate-spin" />}
              Fetch full 30d
            </button>
          </div>
        </form>
      )}

      {possiblyTruncated && source === 'public' && !cookieOpen && (
        <p className="text-[11px] text-neo-muted px-1">
          Showing your latest 20 public accepted submissions (cached over time). Use the{' '}
          <button
            type="button"
            onClick={() => setCookieOpen(true)}
            className="underline decoration-dotted cursor-pointer hover:text-neo-primary"
          >
            key button
          </button>{' '}
          to pull full 30-day history.
        </p>
      )}

      {error && (
        <p className="text-xs px-1" style={{ color: 'var(--diff-hard)' }}>
          {error}
        </p>
      )}

      {loading && questions.length === 0 ? (
        <div className="neo-card rounded-3xl py-12 flex items-center justify-center gap-2 text-xs text-neo-muted">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading last 30 days...
        </div>
      ) : filtered.length === 0 ? (
        <div className="neo-raised rounded-3xl px-5 py-10 text-center text-xs text-neo-muted">
          {questions.length === 0
            ? 'No accepted submissions found in the last 30 days.'
            : 'No problems match the selected topics.'}
        </div>
      ) : groupMode === 'day' ? (
        <div className="space-y-3">
          {dayGroups.map((group) => (
            <div key={group.key} className="neo-card rounded-3xl overflow-hidden">
              <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--neo-divider)] flex items-center justify-between text-[11px]">
                <span className="font-semibold text-neo-primary">{group.label}</span>
                <span className="font-mono text-neo-muted tabular-nums">{group.items.length}</span>
              </div>
              <div className="divide-y divide-[var(--neo-divider)]">
                {group.items.map((q) => {
                  const nid = normalizeQuestionId(q.id);
                  return (
                    <HistoryRow
                      key={q.id}
                      question={q}
                      imported={trackedSolvedIds.has(nid)}
                      inTodo={trackedTodoIds.has(nid)}
                      onImport={() => onImportProblems([q])}
                      onOpenInspector={() => onOpenInspector(q)}
                      onSendToTodo={() => onSendToTodo(q)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {topicGroups.map((group) => (
            <div key={group.slug} className="neo-card rounded-3xl overflow-hidden">
              <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--neo-divider)] flex items-center justify-between text-[11px]">
                <span className="font-semibold text-neo-primary">{group.name}</span>
                <span className="font-mono text-neo-muted tabular-nums">{group.items.length}</span>
              </div>
              <div className="divide-y divide-[var(--neo-divider)]">
                {group.items.map((q) => {
                  const nid = normalizeQuestionId(q.id);
                  return (
                    <HistoryRow
                      key={`${group.slug}-${q.id}`}
                      question={q}
                      showDate
                      imported={trackedSolvedIds.has(nid)}
                      inTodo={trackedTodoIds.has(nid)}
                      onImport={() => onImportProblems([q])}
                      onOpenInspector={() => onOpenInspector(q)}
                      onSendToTodo={() => onSendToTodo(q)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function HistoryRow({
  question,
  showDate = false,
  imported,
  inTodo,
  onImport,
  onOpenInspector,
  onSendToTodo,
}: {
  key?: string;
  question: LastMonthQuestion;
  showDate?: boolean;
  imported: boolean;
  inTodo: boolean;
  onImport: () => void;
  onOpenInspector: () => void;
  onSendToTodo: () => void;
}) {
  const timeLabel = showDate
    ? new Date(question.solvedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : new Date(question.solvedAt).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      });

  return (
    <div className="group px-4 sm:px-5 py-3 flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="font-mono text-xs text-neo-muted tabular-nums shrink-0">
            {question.id}
          </span>
          <a
            href={question.url}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-medium text-neo-primary hover:opacity-70 truncate inline-flex items-center gap-1"
          >
            <span className="truncate">{question.title}</span>
            <ExternalLink className="w-3 h-3 text-neo-muted shrink-0 opacity-60" />
          </a>
        </div>
        {question.topicTags.length > 0 && (
          <div className="flex flex-wrap gap-x-2 gap-y-0.5">
            {question.topicTags.map((tag) => (
              <span key={tag.slug} className="text-[11px] text-neo-muted">
                {tag.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0 pt-0.5">
        <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            onClick={onOpenInspector}
            className="p-0.5 text-neo-muted hover:text-neo-primary cursor-pointer transition-colors"
            title="Edit status, To Do & confidence"
            aria-label={`Open details for #${question.id}`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onSendToTodo}
            className="p-0.5 cursor-pointer transition-transform active:scale-90 hover:opacity-80"
            style={{ color: inTodo ? 'var(--diff-easy)' : 'var(--neo-text-muted)' }}
            title={inTodo ? 'In To Do' : 'Export to To Do'}
            aria-label={inTodo ? `#${question.id} is in To Do` : `Export #${question.id} to To Do`}
          >
            {inTodo ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : <ListPlus className="w-3.5 h-3.5" />}
          </button>
        </div>
        <span
          className="text-[11px] font-medium"
          style={{ color: DIFF_COLOR[question.difficulty] }}
        >
          {question.difficulty}
        </span>
        <span className="font-mono text-[10px] text-neo-muted tabular-nums w-14 text-right">
          {timeLabel}
        </span>
        <button
          type="button"
          onClick={onImport}
          disabled={imported}
          className="w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer disabled:cursor-default hover:opacity-80"
          style={{ color: imported ? 'var(--diff-easy)' : 'var(--neo-text-muted)' }}
          title={imported ? 'Already in Tracker (Done)' : 'Import to Tracker as Done'}
          aria-label={imported ? `#${question.id} already in Tracker` : `Import #${question.id} to Tracker`}
        >
          {imported ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
