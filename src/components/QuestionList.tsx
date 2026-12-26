import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Check,
  ChevronDown,
  ExternalLink,
  ListPlus,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { isEditableTarget } from '../lib/keyboard';
import { CONFIDENCE_MAP } from '../lib/review';
import type { ProblemRecord, ProblemStatus } from '../types';
import { isInTodo } from './TodoTab';
import { DIFF_COLOR, nextStatus, STATUS_META } from './ui';

export type TrackerFilter = 'all' | ProblemStatus;
export type TrackerSort = 'newest' | 'id' | 'difficulty';

export interface QuestionListProps {
  problems: ProblemRecord[];
  totalCount: number;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  filter: TrackerFilter;
  onFilterChange: (filter: TrackerFilter) => void;
  sortBy: TrackerSort;
  onSortChange: (sort: TrackerSort) => void;
  selectedTags: string[];
  onToggleTag: (slug: string) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onOpenInspector: (id: string) => void;
  onUpdateStatus: (id: string, status: ProblemStatus) => void;
  onSendToTodo: (id: string) => void;
  onRefreshProblem: (id: string) => Promise<void>;
  onDeleteProblem: (id: string) => void;
  onBatchSendToTodo: (ids: string[]) => void;
  onBatchDelete: (ids: string[]) => void;
  onSyncFromLeetCode: () => void;
  syncing: boolean;
  expandedId: string | null;
  onToggleExpand: (id: string | null) => void;
}

const LONG_PRESS_MS = 1500;
const MOVE_CANCEL_PX = 10;

export function QuestionList({
  problems,
  totalCount,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
  sortBy,
  onSortChange,
  selectedTags,
  onToggleTag,
  onUpdateNotes,
  onOpenInspector,
  onUpdateStatus,
  onSendToTodo,
  onRefreshProblem,
  onDeleteProblem,
  onBatchSendToTodo,
  onBatchDelete,
  onSyncFromLeetCode,
  syncing,
  expandedId,
  onToggleExpand,
}: QuestionListProps) {
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!selecting) return;
    const handleOutside = (e: MouseEvent) => {
      if (sectionRef.current && !sectionRef.current.contains(e.target as Node)) {
        setSelecting(false);
        setSelectedIds(new Set());
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelecting(false);
        setSelectedIds(new Set());
        return;
      }
      if (isEditableTarget(e.target)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
        e.preventDefault();
        onBatchDelete(Array.from<string>(selectedIds));
        setSelecting(false);
        setSelectedIds(new Set());
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && problems.length > 0) {
        e.preventDefault();
        setSelectedIds(new Set(problems.map((p) => p.id)));
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [selecting, selectedIds, problems, onBatchDelete]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visible = new Set(problems.map((p) => p.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visible.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
    if (totalCount === 0) setSelecting(false);
  }, [problems, totalCount]);

  const allVisibleSelected =
    problems.length > 0 && problems.every((p) => selectedIds.has(p.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const p of problems) next.delete(p.id);
      } else {
        for (const p of problems) next.add(p.id);
      }
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const handleRefresh = async (id: string) => {
    setRefreshingId(id);
    try {
      await onRefreshProblem(id);
    } finally {
      setRefreshingId(null);
    }
  };

  const selectedArray = Array.from<string>(selectedIds);

  if (totalCount === 0) {
    return (
      <div className="py-12 flex flex-col items-center gap-3">
        <p className="text-center text-xs text-neo-muted">
          Add a question number above (or sync recent solved from LeetCode).
        </p>
        <button
          type="button"
          onClick={onSyncFromLeetCode}
          disabled={syncing}
          className="neo-btn h-9 px-4 rounded-full text-xs font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          Refresh from LeetCode
        </button>
      </div>
    );
  }

  return (
    <section ref={sectionRef} className="space-y-3">
      {/* Compact search + refresh bar */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-neo-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search..."
            aria-label="Search problems"
            className="neo-input w-full h-9 pl-9 pr-8 rounded-full text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neo-muted hover:text-neo-primary p-0.5 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onSyncFromLeetCode}
          disabled={syncing}
          className="neo-btn w-9 h-9 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary shrink-0 disabled:opacity-60"
          title="Refresh & import newly solved problems from LeetCode (R)"
          aria-label="Refresh from LeetCode"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
        </button>

        <select
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as TrackerSort)}
          aria-label="Sort problems"
          className="neo-input h-9 px-3 rounded-full text-[11px] font-medium cursor-pointer shrink-0"
        >
          <option value="newest">Newest</option>
          <option value="id"># Asc</option>
          <option value="difficulty">Difficulty</option>
        </select>

        {selecting ? (
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="text-[11px] font-medium text-neo-secondary hover:text-neo-primary cursor-pointer px-1"
            >
              {allVisibleSelected ? 'None' : 'All'}
            </button>
            {selectedIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onBatchSendToTodo(selectedArray);
                    exitSelectMode();
                  }}
                  className="neo-btn px-2.5 py-1 rounded-full text-[11px] font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1"
                  title="Export selected to To Do"
                >
                  <ListPlus className="w-3 h-3" />
                  To Do
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBatchDelete(selectedArray);
                    exitSelectMode();
                  }}
                  className="neo-btn px-2.5 py-1 rounded-full text-[11px] font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1"
                  title="Delete selected (Del)"
                >
                  <Trash2 className="w-3 h-3" />
                  ({selectedIds.size})
                </button>
              </>
            )}
            <button
              type="button"
              onClick={exitSelectMode}
              className="text-[11px] font-medium text-neo-muted hover:text-neo-primary cursor-pointer px-1"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 flex-wrap">
            {(['all', 'solved', 'attempted', 'todo'] as const).map((key) => {
              const active = filter === key;
              const label = key === 'all' ? 'All' : STATUS_META[key].label;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onFilterChange(key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'neo-inset-sm text-neo-primary'
                      : 'text-neo-muted hover:text-neo-secondary'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Problem list */}
      {problems.length === 0 ? (
        <div className="neo-raised rounded-3xl px-5 py-10 text-center text-xs text-neo-muted">
          No matching problems.
        </div>
      ) : (
        <div className="neo-card rounded-3xl overflow-hidden divide-y divide-[var(--neo-divider)]">
          <AnimatePresence initial={false}>
            {problems.map((p) => (
              <ProblemRow
                key={p.id}
                problem={p}
                expanded={expandedId === p.id}
                onToggleExpand={() => onToggleExpand(expandedId === p.id ? null : p.id)}
                selectedTags={selectedTags}
                onToggleTag={onToggleTag}
                onUpdateNotes={onUpdateNotes}
                onOpenInspector={() => onOpenInspector(p.id)}
                onUpdateStatus={onUpdateStatus}
                onSendToTodo={() => onSendToTodo(p.id)}
                onRefresh={() => handleRefresh(p.id)}
                refreshing={refreshingId === p.id}
                onDelete={() => onDeleteProblem(p.id)}
                selecting={selecting}
                selected={selectedIds.has(p.id)}
                onToggleSelect={() => toggleSelect(p.id)}
                onEnterSelect={() => {
                  setSelecting(true);
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    next.add(p.id);
                    return next;
                  });
                }}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}

interface ProblemRowProps {
  key?: string;
  problem: ProblemRecord;
  expanded: boolean;
  onToggleExpand: () => void;
  selectedTags: string[];
  onToggleTag: (slug: string) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onOpenInspector: () => void;
  onUpdateStatus: (id: string, status: ProblemStatus) => void;
  onSendToTodo: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  onDelete: () => void;
  selecting: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onEnterSelect: () => void;
}

function ProblemRow({
  problem,
  expanded,
  onToggleExpand,
  selectedTags,
  onToggleTag,
  onUpdateNotes,
  onOpenInspector,
  onUpdateStatus,
  onSendToTodo,
  onRefresh,
  refreshing,
  onDelete,
  selecting,
  selected,
  onToggleSelect,
  onEnterSelect,
}: ProblemRowProps) {
  const meta = STATUS_META[problem.status];
  const confMeta = problem.confidence ? CONFIDENCE_MAP.get(problem.confidence) : null;
  const inTodo = isInTodo(problem);

  const [notesDraft, setNotesDraft] = useState(problem.notes);
  const [holding, setHolding] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    setNotesDraft(problem.notes);
  }, [problem.notes]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pressOriginRef.current = null;
    setHolding(false);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (selecting || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('a, button, textarea, input')) return;

    cancelHold();
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    setHolding(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      pressOriginRef.current = null;
      suppressNextClickRef.current = true;
      setHolding(false);
      onEnterSelect();
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pressOriginRef.current) return;
    const dx = e.clientX - pressOriginRef.current.x;
    const dy = e.clientY - pressOriginRef.current.y;
    if (dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
      cancelHold();
    }
  };

  const commitDraft = () => {
    if (notesDraft !== problem.notes) {
      onUpdateNotes(problem.id, notesDraft);
    }
  };

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{
        layout: { type: 'spring', stiffness: 320, damping: 32 },
        opacity: { duration: 0.16 },
      }}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onClick={(e) => {
          if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
          }
          const target = e.target as HTMLElement | null;
          if (target?.closest('a, button, textarea, input')) return;
          if (!selecting) {
            if (e.detail === 2) {
              cancelHold();
              onEnterSelect();
            }
            return;
          }
          onToggleSelect();
        }}
        className={`relative z-0 overflow-hidden px-4 sm:px-5 py-3.5 flex items-start gap-3 select-none ${
          selecting ? 'cursor-pointer' : ''
        }`}
      >
        {holding && (
          <motion.span
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: LONG_PRESS_MS / 1000, ease: 'linear' }}
            className="absolute inset-0 -z-10 origin-left pointer-events-none"
            style={{ backgroundColor: 'var(--neo-accent-soft)' }}
            aria-hidden="true"
          />
        )}

        {selecting ? (
          <button
            type="button"
            onClick={onToggleSelect}
            role="checkbox"
            aria-checked={selected}
            aria-label={`Select ${problem.title}`}
            className={`mt-1 w-4 h-4 rounded flex items-center justify-center shrink-0 cursor-pointer transition-all ${
              selected ? '' : 'neo-inset-sm'
            }`}
            style={
              selected
                ? { backgroundColor: 'var(--neo-accent)', color: 'var(--neo-accent-contrast)' }
                : undefined
            }
          >
            {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onUpdateStatus(problem.id, nextStatus(problem.status))}
            className="mt-0.5 shrink-0 cursor-pointer transition-transform active:scale-90 hover:opacity-80"
            style={{ color: meta.color }}
            title={`${meta.label} — click to cycle (Not Done → Attempted → Done)`}
            aria-label={`Change status for ${problem.title} (currently ${meta.label})`}
          >
            <meta.Icon className="w-[18px] h-[18px]" />
          </button>
        )}

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono text-xs text-neo-muted tabular-nums shrink-0">
                {problem.id}
              </span>
              <a
                href={problem.url}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-medium text-neo-primary hover:opacity-70 truncate inline-flex items-center gap-1"
              >
                <span className="truncate">{problem.title}</span>
                <ExternalLink className="w-3 h-3 text-neo-muted shrink-0 opacity-60" />
              </a>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {confMeta && (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: confMeta.bg }}
                  title={`Confidence: ${confMeta.label}`}
                />
              )}
              <span
                className="text-[11px] font-medium"
                style={{ color: DIFF_COLOR[problem.difficulty] }}
              >
                {problem.difficulty}
              </span>
              {!selecting && (
                <>
                  <button
                    type="button"
                    onClick={onOpenInspector}
                    className="p-0.5 text-neo-muted hover:text-neo-primary cursor-pointer transition-colors"
                    title="Open details & confidence"
                    aria-label={`Open details for ${problem.title}`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onSendToTodo}
                    className="p-0.5 cursor-pointer transition-transform active:scale-90 hover:opacity-80"
                    style={{ color: inTodo ? 'var(--diff-easy)' : 'var(--neo-text-muted)' }}
                    title={inTodo ? 'In To Do' : 'Export to To Do'}
                    aria-label={inTodo ? `${problem.title} is in To Do` : `Export ${problem.title} to To Do`}
                  >
                    {inTodo ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : <ListPlus className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onToggleExpand}
                className="text-neo-muted hover:text-neo-primary p-0.5 cursor-pointer"
                aria-expanded={expanded}
                aria-label={expanded ? 'Collapse' : 'Expand'}
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
          </div>

          {problem.topicTags.length > 0 && (
            <div className="flex flex-wrap gap-x-2 gap-y-0.5">
              {problem.topicTags.map((tag) => {
                const active = selectedTags.includes(tag.slug);
                return (
                  <button
                    key={tag.slug}
                    type="button"
                    onClick={() => onToggleTag(tag.slug)}
                    className={`text-[11px] transition-colors cursor-pointer ${
                      active ? 'font-semibold' : 'text-neo-muted hover:text-neo-primary'
                    }`}
                    style={active ? { color: 'var(--neo-accent)' } : undefined}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div className="pl-12 pr-5 pb-4 space-y-3">
              <textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                onBlur={commitDraft}
                rows={2}
                placeholder="Notes..."
                className="neo-input w-full px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed resize-y"
              />

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenInspector}
                  className="neo-btn px-3 py-1 rounded-full text-[11px] font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1.5"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Details &amp; Confidence
                </button>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={refreshing}
                    className="text-[11px] font-medium text-neo-muted hover:text-neo-primary inline-flex items-center gap-1 cursor-pointer"
                    title="Re-fetch metadata & tags from LeetCode"
                  >
                    {refreshing ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    className="text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-75"
                    style={{ color: 'var(--diff-hard)' }}
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
