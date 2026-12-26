import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  EyeOff,
  Loader2,
  Lock,
  Minus,
  Paintbrush,
  Plus,
  Search,
  Shuffle,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { fetchCatalogRange, fetchQuestionByNumber, searchLeetCodeProblems } from '../lib/api';
import { CONFIDENCE_MAP, CONFIDENCE_META } from '../lib/review';
import { STUDY_LIST_MAP, STUDY_LISTS, type StudyListKey } from '../lib/studyLists';
import type {
  CatalogEntry,
  ConfidenceLevel,
  FetchedQuestion,
  ProblemRecord,
  ProblemStatus,
  TodoCheckKey,
} from '../types';
import { ProblemInspectorModal } from './ProblemInspectorModal';
import { isInTodo } from './TodoTab';
import { TopicFilter } from './TopicFilter';

type GridMode = 'status' | 'todo' | 'confidence' | 'difficulty';

const MODE_OPTIONS: Array<{ key: GridMode; label: string }> = [
  { key: 'status', label: 'Status' },
  { key: 'todo', label: 'To Do' },
  { key: 'confidence', label: 'Confidence' },
  { key: 'difficulty', label: 'Difficulty' },
];

const TODO_TILE_META = [
  { key: '1', label: 'Solved', bg: 'rgba(91, 124, 250, 0.30)', fg: 'var(--neo-text)' },
  { key: '2', label: 'Practice', bg: 'rgba(91, 124, 250, 0.56)', fg: '#ffffff' },
  { key: '3', label: 'Optimal', bg: 'rgba(76, 110, 245, 0.86)', fg: '#ffffff' },
  { key: '4', label: 'Revision', bg: '#22a06b', fg: '#ffffff' },
] as const;

const STATUS_TILE_COLORS = {
  solved: { bg: '#22a06b', fg: '#ffffff', label: 'Done' },
  attempted: { bg: '#f0a22e', fg: '#211805', label: 'Attempted' },
} as const;

const MIN_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 1000;
const DEFAULT_PAGE_SIZE = 300;
const PAGE_STEP = 50;

function clampPct(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (value / total) * 100));
}

function catalogToFetched(entry: CatalogEntry): FetchedQuestion {
  return {
    id: entry.id,
    title: entry.title,
    titleSlug: entry.titleSlug,
    difficulty: entry.difficulty,
    acRate: null,
    paidOnly: entry.paidOnly,
    url: entry.url,
    topicTags: entry.topicTags,
  };
}

interface GridTileData {
  num: number;
  id: string;
  bg?: string;
  fg?: string;
  highlighted: boolean;
  hasNotes: boolean;
  tooltip: string;
}

interface GridTileProps {
  num: number;
  id: string;
  bg?: string;
  fg?: string;
  highlighted: boolean;
  isPulsing: boolean;
  hasNotes: boolean;
  tooltip: string;
  onSelect: (id: string) => void;
  registerRef: (id: string, el: HTMLButtonElement | null) => void;
}

const GridTile = memo(function GridTile({
  num,
  id,
  bg,
  fg,
  highlighted,
  isPulsing,
  hasNotes,
  tooltip,
  onSelect,
  registerRef,
}: GridTileProps) {
  const colored = Boolean(bg);
  return (
    <button
      ref={(el) => registerRef(id, el)}
      type="button"
      onClick={() => onSelect(id)}
      title={tooltip}
      aria-label={tooltip}
      className={`relative aspect-square rounded-[5px] p-[2px] neo-inset-sm font-mono text-[9px] font-medium tabular-nums flex items-center justify-center transition-all duration-150 hover:scale-110 hover:z-10 active:scale-95 cursor-pointer ${
        highlighted || isPulsing ? 'opacity-100' : 'opacity-[0.14] scale-[0.94] hover:opacity-60'
      } ${isPulsing ? 'neo-tile-pulse' : ''}`}
    >
      <span
        className={`w-full h-full rounded-[3px] flex items-center justify-center ${
          colored ? '' : 'text-neo-muted hover:text-neo-primary'
        }`}
        style={colored ? { backgroundColor: bg, color: fg } : undefined}
      >
        {num}
      </span>
      {hasNotes && (
        <span
          className="w-1 h-1 rounded-full absolute top-[3px] right-[3px] pointer-events-none"
          style={{
            backgroundColor: colored ? 'rgba(255,255,255,0.92)' : 'var(--neo-accent)',
          }}
          aria-hidden="true"
        />
      )}
    </button>
  );
});

interface ProblemGridTabProps {
  problems: ProblemRecord[];
  onSetStatus: (fetched: FetchedQuestion, status: ProblemStatus) => void;
  onSetConfidence: (
    id: string,
    confidence: ConfidenceLevel | null,
    fallback?: FetchedQuestion,
  ) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onToggleTodoCheck: (id: string, key: TodoCheckKey, fallback?: FetchedQuestion) => void;
  onRemoveProblem: (id: string) => void;
}

export function ProblemGridTab({
  problems,
  onSetStatus,
  onSetConfidence,
  onUpdateNotes,
  onToggleTodoCheck,
  onRemoveProblem,
}: ProblemGridTabProps) {
  const [mode, setMode] = useState<GridMode>('status');
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [totalProblems, setTotalProblems] = useState<number>(4000);
  const [catalog, setCatalog] = useState<Record<string, CatalogEntry>>({});
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Overlays & filters
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [studyList, setStudyList] = useState<StudyListKey | null>(null);
  const [dimSolved, setDimSolved] = useState(false);
  const [dimPremium, setDimPremium] = useState(false);
  const [legendFilter, setLegendFilter] = useState<string | null>(null);

  // Confidence paint brush
  const [confInteraction, setConfInteraction] = useState<'filter' | 'paint'>('filter');
  const [brush, setBrush] = useState<ConfidenceLevel | 'clear'>(4);

  // Jump / Search & Pulse highlight
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpResults, setJumpResults] = useState<CatalogEntry[]>([]);
  const [jumpLoading, setJumpLoading] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [pulseId, setPulseId] = useState<string | null>(null);
  const jumpContainerRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pulseTimerRef = useRef<number | null>(null);
  const jumpSeqRef = useRef(0);

  // Inspector modal
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeDetails, setActiveDetails] = useState<FetchedQuestion | null>(null);
  const [activeLoading, setActiveLoading] = useState(false);
  const [activeError, setActiveError] = useState<string | null>(null);
  const activeSeqRef = useRef(0);

  const problemMap = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);

  const totalPages = Math.max(1, Math.ceil(totalProblems / pageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);
  const startId = safePageIndex * pageSize + 1;
  const endId = Math.min(totalProblems, startId + pageSize - 1);

  const numbers = useMemo(() => {
    const arr: number[] = [];
    for (let n = startId; n <= endId; n++) arr.push(n);
    return arr;
  }, [startId, endId]);

  const mergeCatalog = useCallback((entries: Record<string, CatalogEntry>) => {
    setCatalog((prev) => {
      let hasNew = false;
      for (const id of Object.keys(entries)) {
        if (!prev[id]) {
          hasNew = true;
          break;
        }
      }
      return hasNew ? { ...prev, ...entries } : prev;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);

    fetchCatalogRange(startId, endId)
      .then((res) => {
        if (cancelled) return;
        setTotalProblems(res.total);
        mergeCatalog(res.items);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCatalogError(err instanceof Error ? err.message : 'Could not load LeetCode catalog.');
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [startId, endId, mergeCatalog]);

  useEffect(() => {
    setLegendFilter(null);
    if (mode !== 'confidence') setConfInteraction('filter');
  }, [mode]);

  useEffect(() => {
    if (!jumpOpen) return;
    const onDown = (e: MouseEvent) => {
      if (jumpContainerRef.current && !jumpContainerRef.current.contains(e.target as Node)) {
        setJumpOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [jumpOpen]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  const activeProblem = activeId ? problemMap.get(activeId) : undefined;

  useEffect(() => {
    if (!pulseId) return;
    const num = Number(pulseId);
    if (num < startId || num > endId) return;
    const raf = window.requestAnimationFrame(() => {
      tileRefs.current.get(pulseId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pulseId, startId, endId]);

  const registerTileRef = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) tileRefs.current.set(id, el);
    else tileRefs.current.delete(id);
  }, []);

  const knownTagNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const p of problems) {
      for (const tag of p.topicTags) names[tag.slug] = tag.name;
    }
    for (const entry of Object.values(catalog) as CatalogEntry[]) {
      for (const tag of entry.topicTags) names[tag.slug] = tag.name;
    }
    return names;
  }, [problems, catalog]);

  const topicSourceForPage = useMemo(() => {
    const list: Array<{ topicTags: CatalogEntry['topicTags'] }> = [];
    for (const num of numbers) {
      const id = String(num);
      const tags = catalog[id]?.topicTags ?? problemMap.get(id)?.topicTags;
      if (tags && tags.length > 0) list.push({ topicTags: tags });
    }
    return list;
  }, [numbers, catalog, problemMap]);

  const hasAnyOverlay =
    selectedTags.length > 0 ||
    studyList !== null ||
    dimSolved ||
    dimPremium ||
    legendFilter !== null;

  const { tiles, highlightedCount, highlightedNums, pageStats } = useMemo(() => {
    const activeStudySet = studyList ? STUDY_LIST_MAP.get(studyList)?.ids : undefined;

    let solved = 0;
    let attempted = 0;
    let todo = 0;
    let untracked = 0;
    const todoCounts: Record<string, number> = {
      none: 0,
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
    };
    const confCounts: Record<string, number> = {
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
      '5': 0,
      unrated: 0,
    };
    let easy = 0;
    let medium = 0;
    let hard = 0;
    let visibleCount = 0;
    const visibleNums: number[] = [];
    const tileList: GridTileData[] = new Array(numbers.length);

    for (let i = 0; i < numbers.length; i++) {
      const num = numbers[i];
      const id = String(num);
      const record = problemMap.get(id);
      const cat = catalog[id];

      // Status bucket
      let statusCat: 'solved' | 'attempted' | 'todo' | 'untracked' = 'untracked';
      if (record) {
        if (record.status === 'solved') {
          solved++;
          statusCat = 'solved';
        } else if (record.status === 'attempted') {
          attempted++;
          statusCat = 'attempted';
        } else {
          todo++;
          statusCat = 'todo';
        }
      } else {
        untracked++;
      }

      const conf = record?.confidence ?? null;
      if (conf) confCounts[String(conf)]++;
      else confCounts.unrated++;

      const inTodoList = record ? isInTodo(record) : false;
      // Pick the highest checked stage in order: Revision > Optimal > Practice > Solved
      const checks = record?.checks;
      const todoCat = checks?.revised
        ? '4'
        : checks?.optimal
          ? '3'
          : checks?.practiced
            ? '2'
            : checks?.learned
              ? '1'
              : 'none';
      todoCounts[todoCat]++;

      const diff = cat?.difficulty || record?.difficulty;
      if (diff === 'Easy') easy++;
      else if (diff === 'Medium') medium++;
      else if (diff === 'Hard') hard++;

      let categoryKey: string;
      let bg: string | undefined;
      let fg: string | undefined;
      let titleSuffix: string;

      if (mode === 'status') {
        categoryKey = statusCat;
        if (statusCat === 'solved' || statusCat === 'attempted') {
          const style = STATUS_TILE_COLORS[statusCat];
          bg = style.bg;
          fg = style.fg;
          titleSuffix = style.label;
        } else {
          titleSuffix = statusCat === 'todo' ? 'Not Done' : 'Not started';
        }
      } else if (mode === 'todo') {
        categoryKey = todoCat;
        if (todoCat === 'none') {
          titleSuffix = inTodoList ? 'In To Do' : 'Not in To Do';
        } else {
          const step = TODO_TILE_META.find((t) => t.key === todoCat);
          bg = step?.bg;
          fg = step?.fg;
          titleSuffix = step?.label || 'In To Do';
        }
      } else if (mode === 'confidence') {
        categoryKey = conf ? String(conf) : 'unrated';
        if (!conf) {
          titleSuffix = 'Unrated';
        } else {
          const lvl = CONFIDENCE_MAP.get(conf);
          bg = lvl?.bg;
          fg = lvl?.fg;
          titleSuffix = lvl?.label || 'Rated';
        }
      } else {
        categoryKey = diff || 'unknown';
        if (diff === 'Easy') {
          bg = 'rgba(34, 160, 107, 0.78)';
          fg = '#ffffff';
          titleSuffix = 'Easy';
        } else if (diff === 'Medium') {
          bg = 'rgba(234, 179, 8, 0.85)';
          fg = '#231b04';
          titleSuffix = 'Medium';
        } else if (diff === 'Hard') {
          bg = 'rgba(217, 72, 95, 0.86)';
          fg = '#ffffff';
          titleSuffix = 'Hard';
        } else {
          titleSuffix = catalogLoading ? 'Loading...' : 'Unavailable';
        }
      }

      let highlighted = true;
      if (dimSolved && record?.status === 'solved') {
        highlighted = false;
      } else if (dimPremium && (cat?.paidOnly || record?.paidOnly)) {
        highlighted = false;
      } else if (activeStudySet && !activeStudySet.has(id)) {
        highlighted = false;
      } else if (selectedTags.length > 0) {
        if (!cat && !record && catalogLoading) {
          highlighted = false;
        } else {
          const tags = cat?.topicTags ?? record?.topicTags ?? [];
          if (!selectedTags.every((slug) => tags.some((t) => t.slug === slug))) {
            highlighted = false;
          }
        }
      }
      if (highlighted && legendFilter !== null && categoryKey !== legendFilter) {
        highlighted = false;
      }

      if (highlighted) {
        visibleCount++;
        visibleNums.push(num);
      }

      const label = cat?.title || record?.title;
      const paid = Boolean(cat?.paidOnly || record?.paidOnly);
      const hasNotes = Boolean(record?.notes && record.notes.trim().length > 0);
      const tooltip = label
        ? `#${num} · ${label}${paid ? ' (Premium)' : ''}${hasNotes ? ' · has notes' : ''} — ${titleSuffix}`
        : `#${num}${hasNotes ? ' · has notes' : ''} (${titleSuffix})`;

      tileList[i] = { num, id, bg, fg, highlighted, hasNotes, tooltip };
    }

    return {
      tiles: tileList,
      highlightedCount: visibleCount,
      highlightedNums: visibleNums,
      pageStats: { solved, attempted, todo, untracked, todoCounts, confCounts, easy, medium, hard },
    };
  }, [
    numbers,
    problemMap,
    catalog,
    mode,
    dimSolved,
    dimPremium,
    studyList,
    selectedTags,
    legendFilter,
    catalogLoading,
  ]);

  const overallSolved = useMemo(
    () => problems.reduce((sum, p) => sum + (p.status === 'solved' ? 1 : 0), 0),
    [problems],
  );

  const pageSolvedPct = clampPct(pageStats.solved, numbers.length);
  const overallSolvedPct = clampPct(overallSolved, totalProblems);

  const openSquareRef = useRef<(id: string) => void>(() => {});
  openSquareRef.current = (id: string) => {
    if (mode === 'confidence' && confInteraction === 'paint') {
      const cat = catalog[id];
      onSetConfidence(id, brush === 'clear' ? null : brush, cat ? catalogToFetched(cat) : undefined);
      return;
    }

    const reqId = ++activeSeqRef.current;
    setActiveId(id);
    setActiveError(null);
    const existing = problemMap.get(id);
    if (existing) {
      setActiveDetails(existing);
      setActiveLoading(false);
      return;
    }

    setActiveDetails(null);
    setActiveLoading(true);
    fetchQuestionByNumber(id)
      .then((fetched) => {
        if (reqId !== activeSeqRef.current) return;
        setActiveDetails(fetched);
      })
      .catch((err: unknown) => {
        if (reqId !== activeSeqRef.current) return;
        setActiveError(err instanceof Error ? err.message : `Could not fetch #${id}`);
      })
      .finally(() => {
        if (reqId === activeSeqRef.current) setActiveLoading(false);
      });
  };

  const handleTileSelect = useCallback((id: string) => {
    openSquareRef.current(id);
  }, []);

  const changePageSize = (nextSize: number) => {
    const clamped = Math.max(
      MIN_PAGE_SIZE,
      Math.min(MAX_PAGE_SIZE, Math.round(nextSize / PAGE_STEP) * PAGE_STEP),
    );
    if (clamped === pageSize) return;
    const currentStart = safePageIndex * pageSize;
    setPageSize(clamped);
    setPageIndex(Math.floor(currentStart / clamped));
  };

  const toggleTag = (slug: string) => {
    setSelectedTags((prev) =>
      prev.includes(slug) ? prev.filter((t) => t !== slug) : [...prev, slug],
    );
  };

  const toggleLegendFilter = (key: string) => {
    setLegendFilter((prev) => (prev === key ? null : key));
  };

  const clearAllOverlays = () => {
    setSelectedTags([]);
    setStudyList(null);
    setDimSolved(false);
    setDimPremium(false);
    setLegendFilter(null);
  };

  const jumpToProblem = (targetId: string, openModal = false) => {
    const num = Number(targetId);
    if (!Number.isFinite(num) || num < 1 || num > totalProblems) return;
    setPageIndex(Math.floor((num - 1) / pageSize));
    setPulseId(targetId);
    setJumpOpen(false);
    setJumpError(null);

    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulseId((curr) => (curr === targetId ? null : curr));
      pulseTimerRef.current = null;
    }, 2400);

    if (openModal) {
      openSquareRef.current(targetId);
    }
  };

  const handleJumpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = jumpQuery.trim().replace(/^#/, '');
    if (!raw) return;

    if (/^\d+$/.test(raw)) {
      const normalized = raw.replace(/^0+(?=\d)/, '');
      const num = Number(normalized);
      if (num < 1 || num > totalProblems) {
        setJumpError(`Enter a number between 1 and ${totalProblems}.`);
        return;
      }
      jumpToProblem(normalized, false);
      setJumpQuery('');
      setJumpResults([]);
      return;
    }

    const reqId = ++jumpSeqRef.current;
    setJumpError(null);
    setJumpLoading(true);
    setJumpOpen(true);
    try {
      const results = await searchLeetCodeProblems(raw);
      if (reqId !== jumpSeqRef.current) return;
      setJumpResults(results);
      if (results.length > 0) {
        const mapped: Record<string, CatalogEntry> = {};
        for (const item of results) mapped[item.id] = item;
        mergeCatalog(mapped);
      }
      if (results.length === 1) {
        jumpToProblem(results[0].id, false);
        setJumpQuery('');
        setJumpResults([]);
      }
    } catch {
      if (reqId === jumpSeqRef.current) setJumpResults([]);
    } finally {
      if (reqId === jumpSeqRef.current) setJumpLoading(false);
    }
  };

  const handlePickRandom = () => {
    const pool = hasAnyOverlay ? highlightedNums : numbers;
    if (pool.length === 0) {
      setJumpError('No problems match the active filter on this page.');
      return;
    }

    setJumpError(null);
    // When a specific legend chip is active (e.g. Done, Very Hard, Easy), pick uniformly from it
    const candidates =
      legendFilter !== null
        ? pool
        : (() => {
            const preferred = pool.filter((n) => {
              const record = problemMap.get(String(n));
              return !record || record.status !== 'solved' || record.confidence === 1;
            });
            return preferred.length > 0 ? preferred : pool;
          })();

    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    jumpToProblem(String(pick), true);
  };

  const activeCatalog = activeId ? catalog[activeId] : undefined;
  const activeFetched: FetchedQuestion | undefined =
    activeDetails ?? (activeCatalog ? catalogToFetched(activeCatalog) : undefined);

  const legendChipClass = (active: boolean) =>
    `px-2 py-0.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-all ${
      active ? 'neo-inset-sm text-neo-primary font-semibold' : 'hover:text-neo-primary'
    }`;

  return (
    <section className="space-y-3">
      {/* Row 1: 3 Mode pills + Jump/Search + Random + Page size stepper */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-0.5 p-1 rounded-full neo-inset-sm">
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setMode(opt.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
                  active ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted hover:text-neo-secondary'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div ref={jumpContainerRef} className="relative">
            <form onSubmit={(e) => void handleJumpSubmit(e)} className="relative">
              <Search className="w-3.5 h-3.5 text-neo-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={jumpQuery}
                onChange={(e) => {
                  setJumpQuery(e.target.value);
                  if (jumpError) setJumpError(null);
                  if (!e.target.value.trim()) {
                    setJumpResults([]);
                    setJumpOpen(false);
                  }
                }}
                placeholder="Jump # or title..."
                aria-label="Jump to question number or search title"
                className="neo-input h-8 w-40 sm:w-44 pl-8 pr-7 rounded-full text-xs font-mono"
              />
              {jumpQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setJumpQuery('');
                    setJumpResults([]);
                    setJumpOpen(false);
                    setJumpError(null);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neo-muted hover:text-neo-primary cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </form>

            <AnimatePresence>
              {jumpOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.14 }}
                  className="neo-card absolute right-0 top-10 z-40 w-64 rounded-2xl p-2 space-y-0.5"
                >
                  {jumpLoading ? (
                    <div className="py-4 flex items-center justify-center gap-2 text-xs text-neo-muted">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Searching...
                    </div>
                  ) : jumpResults.length === 0 ? (
                    <p className="py-3 text-center text-xs text-neo-muted">No matches</p>
                  ) : (
                    jumpResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          jumpToProblem(item.id, false);
                          setJumpQuery('');
                          setJumpResults([]);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 hover:opacity-80 cursor-pointer transition-opacity"
                      >
                        <span className="flex items-baseline gap-1.5 min-w-0">
                          <span className="font-mono text-[11px] text-neo-muted tabular-nums shrink-0">
                            #{item.id}
                          </span>
                          <span className="truncate text-neo-primary font-medium">{item.title}</span>
                        </span>
                        <span className="text-[10px] text-neo-muted shrink-0">
                          {item.difficulty[0]}
                        </span>
                      </button>
                    ))
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={handlePickRandom}
            disabled={hasAnyOverlay && highlightedNums.length === 0}
            className="neo-btn h-8 px-3 rounded-full text-[11px] font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1.5"
            title={
              hasAnyOverlay
                ? `Pick a random problem matching the active filter (${highlightedNums.length} on this page)`
                : 'Pick a random unsolved or hard problem from this page'
            }
          >
            <Shuffle className="w-3 h-3" />
            <span className="hidden sm:inline">Random</span>
          </button>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm">
            <button
              type="button"
              onClick={() => changePageSize(pageSize - PAGE_STEP)}
              disabled={pageSize <= MIN_PAGE_SIZE}
              className="w-6 h-6 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Decrease problems per page by 50"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="font-mono text-[11px] font-semibold text-neo-primary tabular-nums px-1.5 min-w-[34px] text-center">
              {pageSize}
            </span>
            <button
              type="button"
              onClick={() => changePageSize(pageSize + PAGE_STEP)}
              disabled={pageSize >= MAX_PAGE_SIZE}
              className="w-6 h-6 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Increase problems per page by 50"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {jumpError && (
        <p className="text-[11px] px-1 text-right" style={{ color: 'var(--diff-hard)' }}>
          {jumpError}
        </p>
      )}

      {/* Row 2: Compact overlays */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <TopicFilter
            questions={topicSourceForPage}
            selectedTags={selectedTags}
            onToggleTag={toggleTag}
            onClearTags={() => setSelectedTags([])}
            knownTagNames={knownTagNames}
          />

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm">
            {STUDY_LISTS.map((list) => {
              const active = studyList === list.key;
              return (
                <button
                  key={list.key}
                  type="button"
                  onClick={() => setStudyList((prev) => (prev === list.key ? null : list.key))}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-all ${
                    active ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted hover:text-neo-secondary'
                  }`}
                  style={active ? { color: 'var(--neo-accent)' } : undefined}
                  aria-pressed={active}
                >
                  {list.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDimSolved((v) => !v)}
            className={`h-8 px-3 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              dimSolved
                ? 'neo-inset-sm text-neo-primary'
                : 'neo-btn text-neo-secondary hover:text-neo-primary'
            }`}
            aria-pressed={dimSolved}
          >
            <EyeOff className="w-3 h-3" />
            Solved
          </button>

          <button
            type="button"
            onClick={() => setDimPremium((v) => !v)}
            className={`h-8 px-3 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              dimPremium
                ? 'neo-inset-sm text-neo-primary'
                : 'neo-btn text-neo-secondary hover:text-neo-primary'
            }`}
            aria-pressed={dimPremium}
          >
            <Lock className="w-3 h-3" />
            Premium
          </button>

          {hasAnyOverlay && (
            <button
              type="button"
              onClick={clearAllOverlays}
              className="h-8 px-2 text-[11px] font-medium cursor-pointer hover:opacity-80"
              style={{ color: 'var(--neo-accent)' }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Row 3: Legend / Paint controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-neo-muted">
        {mode === 'status' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['solved', 'attempted'] as const).map((key) => {
              const count = pageStats[key];
              const meta = STATUS_TILE_COLORS[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleLegendFilter(key)}
                  className={legendChipClass(legendFilter === key)}
                >
                  <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: meta.bg }} />
                  {meta.label} ({count})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => toggleLegendFilter('todo')}
              className={legendChipClass(legendFilter === 'todo')}
            >
              <span className="w-2.5 h-2.5 rounded neo-inset-sm" />
              Not Done ({pageStats.todo})
            </button>
          </div>
        )}

        {mode === 'todo' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {TODO_TILE_META.map((step) => (
              <button
                key={step.key}
                type="button"
                onClick={() => toggleLegendFilter(step.key)}
                className={legendChipClass(legendFilter === step.key)}
              >
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: step.bg }} />
                {step.label} ({pageStats.todoCounts[step.key]})
              </button>
            ))}
          </div>
        )}

        {mode === 'confidence' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full neo-inset-sm mr-1">
              <button
                type="button"
                onClick={() => setConfInteraction('filter')}
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer ${
                  confInteraction === 'filter' ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                }`}
              >
                Filter
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfInteraction('paint');
                  setLegendFilter(null);
                }}
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                  confInteraction === 'paint' ? 'neo-raised-sm text-neo-primary' : 'text-neo-muted'
                }`}
              >
                <Paintbrush className="w-2.5 h-2.5" />
                Paint
              </button>
            </div>

            {CONFIDENCE_META.map((lvl) => {
              const key = String(lvl.level);
              const active =
                confInteraction === 'paint' ? brush === lvl.level : legendFilter === key;
              return (
                <button
                  key={lvl.level}
                  type="button"
                  onClick={() =>
                    confInteraction === 'paint' ? setBrush(lvl.level) : toggleLegendFilter(key)
                  }
                  className={legendChipClass(active)}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: lvl.bg }} />
                  <span>
                    {lvl.label}
                    {confInteraction === 'filter' ? ` (${pageStats.confCounts[key]})` : ''}
                  </span>
                </button>
              );
            })}

            {confInteraction === 'paint' && (
              <button
                type="button"
                onClick={() => setBrush('clear')}
                className={legendChipClass(brush === 'clear')}
                title="Erase confidence rating"
              >
                <Eraser className="w-3 h-3" />
                Erase
              </button>
            )}
          </div>
        )}

        {mode === 'difficulty' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleLegendFilter('Easy')}
              className={legendChipClass(legendFilter === 'Easy')}
            >
              <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'rgba(34, 160, 107, 0.78)' }} />
              Easy ({pageStats.easy})
            </button>
            <button
              type="button"
              onClick={() => toggleLegendFilter('Medium')}
              className={legendChipClass(legendFilter === 'Medium')}
            >
              <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'rgba(234, 179, 8, 0.85)' }} />
              Medium ({pageStats.medium})
            </button>
            <button
              type="button"
              onClick={() => toggleLegendFilter('Hard')}
              className={legendChipClass(legendFilter === 'Hard')}
            >
              <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'rgba(217, 72, 95, 0.86)' }} />
              Hard ({pageStats.hard})
            </button>
            {catalogLoading && (
              <span className="inline-flex items-center gap-1 ml-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Loading...
              </span>
            )}
          </div>
        )}

        {hasAnyOverlay && (
          <span className="font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5">
            {catalogLoading && (selectedTags.length > 0 || dimPremium || mode === 'difficulty') ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                Applying...
              </>
            ) : (
              `${highlightedCount}/${numbers.length} shown`
            )}
          </span>
        )}
      </div>

      {catalogError && (
        <p className="text-xs px-1" style={{ color: 'var(--diff-hard)' }}>
          {catalogError}
        </p>
      )}

      {/* Slim page & overall progress bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-1">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neo-muted">
            <span>
              Page {startId}–{endId}
            </span>
            <span>
              <span style={{ color: '#22a06b' }}>{pageSolvedPct.toFixed(1)}%</span> solved ({pageStats.solved})
            </span>
          </div>
          <div className="h-1.5 rounded-full neo-inset-sm overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pageSolvedPct}%`, backgroundColor: '#22a06b' }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neo-muted">
            <span>All {totalProblems.toLocaleString()}</span>
            <span>
              <span style={{ color: '#22a06b' }}>{overallSolvedPct.toFixed(1)}%</span> solved ({overallSolved})
            </span>
          </div>
          <div className="h-1.5 rounded-full neo-inset-sm overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${overallSolvedPct}%`, backgroundColor: '#22a06b' }}
            />
          </div>
        </div>
      </div>

      {/* Grid Card */}
      <div className="neo-card rounded-3xl p-3 sm:p-4">
        <div className="grid gap-0.5 grid-cols-10 sm:grid-cols-[repeat(25,minmax(0,1fr))]">
          {tiles.map((tile) => (
            <GridTile
              key={tile.num}
              num={tile.num}
              id={tile.id}
              bg={tile.bg}
              fg={tile.fg}
              highlighted={tile.highlighted}
              isPulsing={pulseId === tile.id}
              hasNotes={tile.hasNotes}
              tooltip={tile.tooltip}
              onSelect={handleTileSelect}
              registerRef={registerTileRef}
            />
          ))}
        </div>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between gap-3 px-1">
        <button
          type="button"
          onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
          disabled={safePageIndex === 0}
          className="neo-btn h-9 px-3.5 rounded-full text-xs font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>

        <div className="flex items-center gap-2">
          <select
            value={safePageIndex}
            onChange={(e) => setPageIndex(Number(e.target.value))}
            className="neo-input h-9 px-3 rounded-full text-xs font-mono tabular-nums cursor-pointer"
            aria-label="Jump to problem range"
          >
            {Array.from({ length: totalPages }, (_, idx) => {
              const s = idx * pageSize + 1;
              const e = Math.min(totalProblems, s + pageSize - 1);
              return (
                <option key={idx} value={idx}>
                  {s} – {e}
                </option>
              );
            })}
          </select>
          <span className="text-xs font-mono text-neo-muted tabular-nums">
            of {totalProblems}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
          disabled={safePageIndex >= totalPages - 1}
          className="neo-btn h-9 px-3.5 rounded-full text-xs font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Unified Problem Inspector Modal */}
      <ProblemInspectorModal
        activeId={activeId}
        problem={activeProblem}
        fetched={activeFetched}
        loading={activeLoading}
        error={activeError}
        onClose={() => {
          activeSeqRef.current++;
          setActiveId(null);
        }}
        onSetStatus={onSetStatus}
        onSetConfidence={onSetConfidence}
        onUpdateNotes={onUpdateNotes}
        onToggleTodoCheck={onToggleTodoCheck}
        onRemoveProblem={onRemoveProblem}
      />
    </section>
  );
}
