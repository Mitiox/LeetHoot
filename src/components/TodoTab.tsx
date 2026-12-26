import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Check, ExternalLink, Hash, Loader2, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { fetchQuestionByNumber } from '../lib/api';
import { parseQuestionIdInput } from '../lib/ids';
import { isEditableTarget } from '../lib/keyboard';
import type { FetchedQuestion, ProblemRecord, TodoCheckKey, TodoChecks } from '../types';
import { DIFF_COLOR } from './ui';

export const TODO_COLUMNS: Array<{
  key: TodoCheckKey;
  label: string;
  hint: string;
}> = [
  { key: 'learned', label: 'Solved', hint: 'Solved the problem' },
  { key: 'practiced', label: 'Practice', hint: 'Practiced it yourself' },
  { key: 'optimal', label: 'Optimal', hint: 'Can explain optimal time & space' },
  { key: 'revised', label: 'Revision', hint: 'Re-solved cleanly from memory' },
];

export const EMPTY_CHECKS: TodoChecks = {
  practiced: false,
  learned: false,
  optimal: false,
  revised: false,
};

export function isInTodo(problem: ProblemRecord): boolean {
  return Boolean(problem.inTodo);
}

export function isTodoMastered(problem: ProblemRecord): boolean {
  const checks = problem.checks;
  if (!checks) return false;
  return TODO_COLUMNS.every((col) => checks[col.key]);
}

type TodoFilter = 'all' | 'pending' | 'done';

const LONG_PRESS_MS = 1500;
const MOVE_CANCEL_PX = 10;

interface TodoTabProps {
  problems: ProblemRecord[];
  onAddTodoProblems: (questions: FetchedQuestion[]) => void;
  onToggleCheck: (id: string, key: TodoCheckKey) => void;
  onOpenInspector: (id: string) => void;
  onRemoveFromTodo: (ids: string[]) => void;
  onClearAllTodo: () => void;
  showToast: (message: string) => void;
}

export function TodoTab({
  problems,
  onAddTodoProblems,
  onToggleCheck,
  onOpenInspector,
  onRemoveFromTodo,
  onClearAllTodo,
  showToast,
}: TodoTabProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TodoFilter>('all');
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const todoItems = useMemo(() => {
    return problems
      .filter(isInTodo)
      .sort((a, b) => {
        const aDone = isTodoMastered(a) ? 1 : 0;
        const bDone = isTodoMastered(b) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return b.addedAt - a.addedAt;
      });
  }, [problems]);

  const todoIdSet = useMemo(() => new Set(todoItems.map((p) => p.id)), [todoItems]);

  const filteredItems = useMemo(() => {
    if (filter === 'pending') return todoItems.filter((p) => !isTodoMastered(p));
    if (filter === 'done') return todoItems.filter(isTodoMastered);
    return todoItems;
  }, [todoItems, filter]);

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
        onRemoveFromTodo(Array.from<string>(selectedIds));
        setSelecting(false);
        setSelectedIds(new Set());
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && filteredItems.length > 0) {
        e.preventDefault();
        setSelectedIds(new Set(filteredItems.map((p) => p.id)));
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [selecting, selectedIds, filteredItems, onRemoveFromTodo]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visible = new Set(filteredItems.map((p) => p.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visible.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
    if (todoItems.length === 0) {
      setConfirmClearAll(false);
      setSelecting(false);
    }
  }, [filteredItems, todoItems.length]);

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((p) => selectedIds.has(p.id));

  const exitSelectMode = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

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
        for (const p of filteredItems) next.delete(p.id);
      } else {
        for (const p of filteredItems) next.add(p.id);
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const { uniqueIds, invalidToken } = parseQuestionIdInput(input);
    if (invalidToken) {
      setError(`"${invalidToken}" is not a valid question number (e.g. 42 or 1, 42, 200).`);
      return;
    }
    if (uniqueIds.length === 0) return;

    const freshIds = uniqueIds.filter((id) => !todoIdSet.has(id));
    if (freshIds.length === 0) {
      setError(
        uniqueIds.length === 1
          ? `#${uniqueIds[0]} is already in To Do.`
          : 'All entered problems are already in To Do.',
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled(freshIds.map((id) => fetchQuestionByNumber(id)));
      const found: FetchedQuestion[] = [];
      const missing: string[] = [];

      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') found.push(res.value);
        else missing.push(freshIds[idx]);
      });

      if (found.length === 0) {
        setError(`Could not find ${missing.map((id) => `#${id}`).join(', ')}.`);
        return;
      }

      onAddTodoProblems(found);
      const dupCount = uniqueIds.length - freshIds.length;
      if (missing.length > 0) {
        setError(`Not found: ${missing.map((id) => `#${id}`).join(', ')}`);
      }
      showToast(
        dupCount > 0
          ? `Added ${found.length} (${dupCount} already listed)`
          : found.length === 1
            ? `Added #${found[0].id} to To Do`
            : `Added ${found.length} to To Do`,
      );
      setInput('');
      inputRef.current?.focus();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch question.');
    } finally {
      setLoading(false);
    }
  };

  const selectedArray = Array.from<string>(selectedIds);

  return (
    <section ref={sectionRef} className="space-y-4">
      {/* Add input */}
      <div className="space-y-2">
        <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-2.5">
          <div className="relative flex-1">
            <Hash className="w-4 h-4 text-neo-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Add # to To Do (e.g. 42 or 1, 42, 200)"
              aria-label="Add question number or comma-separated numbers to To Do"
              className="neo-input w-full h-12 pl-10 pr-10 rounded-2xl text-sm font-mono tabular-nums"
            />
            {input && (
              <button
                type="button"
                onClick={() => {
                  setInput('');
                  setError(null);
                  inputRef.current?.focus();
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neo-muted hover:text-neo-primary p-1 cursor-pointer"
                aria-label="Clear input"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="neo-btn-accent h-12 px-5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span className="hidden sm:inline">Add</span>
          </button>
        </form>
        {error && (
          <p className="text-xs px-2" style={{ color: 'var(--diff-hard)' }}>
            {error}
          </p>
        )}
      </div>

      {todoItems.length === 0 ? (
        <p className="text-center text-xs text-neo-muted py-12">
          Your To Do list is empty. Add a problem number above or export one from Tracker.
        </p>
      ) : (
        <div className="space-y-3">
          {/* Controls bar: Filter + Select mode / Clear all */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1">
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'done', label: 'Done' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                    filter === opt.key
                      ? 'neo-inset-sm text-neo-primary'
                      : 'text-neo-muted hover:text-neo-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {selecting ? (
                <>
                  <button
                    type="button"
                    onClick={toggleSelectAllVisible}
                    className="text-[11px] font-medium text-neo-secondary hover:text-neo-primary cursor-pointer px-1"
                  >
                    {allVisibleSelected ? 'None' : 'All'}
                  </button>
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveFromTodo(selectedArray);
                        exitSelectMode();
                      }}
                      className="neo-btn px-2.5 py-1 rounded-full text-[11px] font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1"
                      title="Delete selected (Del)"
                    >
                      <Trash2 className="w-3 h-3" />
                      ({selectedIds.size})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={exitSelectMode}
                    className="text-[11px] font-medium text-neo-muted hover:text-neo-primary cursor-pointer px-1"
                  >
                    Cancel
                  </button>
                </>
              ) : confirmClearAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllTodo();
                      exitSelectMode();
                      setConfirmClearAll(false);
                    }}
                    className="neo-btn px-2.5 py-1 rounded-full text-[11px] font-medium"
                    style={{ color: 'var(--diff-hard)' }}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="text-[11px] font-medium text-neo-muted hover:text-neo-primary cursor-pointer px-1"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="text-[11px] font-medium text-neo-muted hover:text-neo-primary cursor-pointer px-1"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="neo-raised rounded-3xl px-5 py-10 text-center text-xs text-neo-muted">
              No {filter === 'done' ? 'completed' : 'pending'} items.
            </div>
          ) : (
            <div className="neo-card rounded-3xl overflow-hidden">
              {/* Header row */}
              <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--neo-divider)] flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wider text-neo-muted">
                {selecting && (
                  <button
                    type="button"
                    onClick={toggleSelectAllVisible}
                    role="checkbox"
                    aria-checked={allVisibleSelected}
                    aria-label="Select all visible To Do items"
                    className={`w-4 h-4 rounded flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                      allVisibleSelected ? '' : 'neo-inset-sm'
                    }`}
                    style={
                      allVisibleSelected
                        ? {
                            backgroundColor: 'var(--neo-accent)',
                            color: 'var(--neo-accent-contrast)',
                          }
                        : undefined
                    }
                  >
                    {allVisibleSelected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                  </button>
                )}

                <span className="flex-1 min-w-0">Problem</span>

                <div className="hidden sm:grid grid-cols-4 gap-2 w-[256px] text-center shrink-0">
                  {TODO_COLUMNS.map((col) => (
                    <span key={col.key} title={col.hint}>
                      {col.label}
                    </span>
                  ))}
                </div>

                <span className="hidden sm:block w-14 shrink-0" />
              </div>

              <div className="divide-y divide-[var(--neo-divider)]">
                <AnimatePresence initial={false}>
                  {filteredItems.map((item) => (
                    <TodoRow
                      key={item.id}
                      item={item}
                      selecting={selecting}
                      selected={selectedIds.has(item.id)}
                      onToggleCheck={onToggleCheck}
                      onOpenInspector={() => onOpenInspector(item.id)}
                      onRemove={() => onRemoveFromTodo([item.id])}
                      onToggleSelect={() => toggleSelect(item.id)}
                      onEnterSelect={() => {
                        setSelecting(true);
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          next.add(item.id);
                          return next;
                        });
                      }}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

interface TodoRowProps {
  key?: string;
  item: ProblemRecord;
  selecting: boolean;
  selected: boolean;
  onToggleCheck: (id: string, key: TodoCheckKey) => void;
  onOpenInspector: () => void;
  onRemove: () => void;
  onToggleSelect: () => void;
  onEnterSelect: () => void;
}

function TodoRow({
  item,
  selecting,
  selected,
  onToggleCheck,
  onOpenInspector,
  onRemove,
  onToggleSelect,
  onEnterSelect,
}: TodoRowProps) {
  const checks = item.checks ?? EMPTY_CHECKS;
  const mastered = isTodoMastered(item);

  const [holding, setHolding] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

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
      className={`relative z-0 overflow-hidden px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 select-none ${
        selecting ? 'cursor-pointer' : ''
      } ${mastered ? 'opacity-65' : ''}`}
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

      <div className="flex items-center gap-3 flex-1 min-w-0">
        {selecting && (
          <button
            type="button"
            onClick={onToggleSelect}
            role="checkbox"
            aria-checked={selected}
            aria-label={`Select #${item.id}`}
            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 cursor-pointer transition-all ${
              selected ? '' : 'neo-inset-sm'
            }`}
            style={
              selected
                ? {
                    backgroundColor: 'var(--neo-accent)',
                    color: 'var(--neo-accent-contrast)',
                  }
                : undefined
            }
          >
            {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
          </button>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-mono text-xs text-neo-muted tabular-nums shrink-0">
              {item.id}
            </span>
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className={`text-sm font-medium text-neo-primary hover:opacity-70 truncate inline-flex items-center gap-1 ${
                mastered ? 'line-through decoration-[var(--neo-text-muted)]' : ''
              }`}
            >
              <span className="truncate">{item.title}</span>
              <ExternalLink className="w-3 h-3 text-neo-muted shrink-0 opacity-60" />
            </a>
          </div>
          <div
            className="text-[10px] font-medium mt-0.5"
            style={{ color: DIFF_COLOR[item.difficulty] }}
          >
            {item.difficulty}
          </div>
        </div>

        <div className="sm:hidden flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenInspector}
            className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer"
            title="Edit status, To Do & confidence"
            aria-label={`Open details for #${item.id}`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer"
            aria-label={`Remove #${item.id} from To Do`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:w-[256px] shrink-0">
        {TODO_COLUMNS.map((col) => {
          const checked = checks[col.key];
          const color = col.key === 'revised' ? '#22a06b' : 'var(--neo-accent)';
          return (
            <button
              key={col.key}
              type="button"
              onClick={() => onToggleCheck(item.id, col.key)}
              role="checkbox"
              aria-checked={checked}
              aria-label={`${col.label} for #${item.id}`}
              title={col.hint}
              className="flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer group"
            >
              <span
                className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all active:scale-90 ${
                  checked ? '' : 'neo-inset-sm group-hover:opacity-80'
                }`}
                style={checked ? { backgroundColor: color, color: '#ffffff' } : undefined}
              >
                {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
              </span>
              <span className="text-[9px] text-neo-muted sm:hidden">{col.label}</span>
            </button>
          );
        })}
      </div>

      <div className="hidden sm:flex items-center justify-end gap-1 w-14 shrink-0">
        <button
          type="button"
          onClick={onOpenInspector}
          className="w-6 h-6 flex items-center justify-center text-neo-muted hover:text-neo-primary cursor-pointer"
          title="Edit status, To Do & confidence"
          aria-label={`Open details for #${item.id}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="w-6 h-6 flex items-center justify-center text-neo-muted hover:text-neo-primary cursor-pointer"
          title="Remove from To Do"
          aria-label={`Remove #${item.id} from To Do`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </motion.div>
  );
}
