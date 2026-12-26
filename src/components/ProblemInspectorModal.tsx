import { useEffect, useState } from 'react';
import { Check, ExternalLink, Loader2, Lock, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CONFIDENCE_META } from '../lib/review';
import type {
  ConfidenceLevel,
  FetchedQuestion,
  ProblemRecord,
  ProblemStatus,
  TodoCheckKey,
} from '../types';
import { EMPTY_CHECKS, TODO_COLUMNS } from './TodoTab';
import { DifficultyBadge, STATUS_META, STATUS_ORDER } from './ui';

interface ProblemInspectorModalProps {
  activeId: string | null;
  problem?: ProblemRecord;
  fetched?: FetchedQuestion;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  onSetStatus?: (fetched: FetchedQuestion, status: ProblemStatus) => void;
  onSetConfidence: (
    id: string,
    confidence: ConfidenceLevel | null,
    fallback?: FetchedQuestion,
  ) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onToggleTodoCheck?: (id: string, key: TodoCheckKey, fallback?: FetchedQuestion) => void;
  onRemoveProblem?: (id: string) => void;
}

export function ProblemInspectorModal({
  activeId,
  problem,
  fetched,
  loading = false,
  error = null,
  onClose,
  onSetStatus,
  onSetConfidence,
  onUpdateNotes,
  onToggleTodoCheck,
  onRemoveProblem,
}: ProblemInspectorModalProps) {
  const [notesDraft, setNotesDraft] = useState('');

  useEffect(() => {
    setNotesDraft(problem?.notes ?? '');
  }, [activeId, problem?.notes]);

  useEffect(() => {
    if (!activeId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeId, onClose]);

  return (
    <AnimatePresence>
      {activeId && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="neo-card w-full max-w-sm rounded-3xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono text-xs font-semibold text-neo-muted tabular-nums">
                    #{activeId}
                  </span>
                  {loading && !fetched ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-neo-muted" />
                  ) : fetched ? (
                    <a
                      href={fetched.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-semibold text-neo-primary hover:opacity-75 truncate inline-flex items-center gap-1"
                    >
                      <span className="truncate">{fetched.title}</span>
                      <ExternalLink className="w-3 h-3 text-neo-muted shrink-0" />
                    </a>
                  ) : null}
                </div>

                <div className="flex items-center flex-wrap gap-2 text-[11px] font-medium text-neo-muted">
                  {fetched?.difficulty && <DifficultyBadge difficulty={fetched.difficulty} />}
                  {fetched?.paidOnly && (
                    <span
                      className="inline-flex items-center gap-0.5"
                      style={{ color: 'var(--diff-medium)' }}
                    >
                      <Lock className="w-2.5 h-2.5" /> Premium
                    </span>
                  )}
                </div>

                {fetched?.topicTags?.length ? (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {fetched.topicTags.map((t) => (
                      <span
                        key={t.slug}
                        className="neo-inset-sm px-2 py-0.5 rounded-full text-[10px] text-neo-secondary"
                      >
                        {t.name}
                      </span>
                    ))}
                  </div>
                ) : null}

                {error && (
                  <p className="text-[11px]" style={{ color: 'var(--diff-hard)' }}>
                    {error}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="neo-btn w-8 h-8 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Status */}
            {onSetStatus && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-neo-muted">
                  Status
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {STATUS_ORDER.map((st) => {
                    const meta = STATUS_META[st];
                    const selected = problem?.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={!fetched}
                        onClick={() => fetched && onSetStatus(fetched, st)}
                        className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-all disabled:opacity-40 ${
                          selected ? 'neo-inset-sm' : 'neo-btn text-neo-secondary'
                        }`}
                        style={
                          selected
                            ? {
                                color:
                                  meta.color === 'var(--neo-text-muted)'
                                    ? 'var(--neo-text)'
                                    : meta.color,
                              }
                            : undefined
                        }
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                  {problem && onRemoveProblem && (
                    <button
                      type="button"
                      onClick={() => onRemoveProblem(activeId)}
                      className="px-2.5 py-1 rounded-full text-xs font-medium text-neo-muted hover:text-neo-primary cursor-pointer ml-auto"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* To Do checklist */}
            {onToggleTodoCheck && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-neo-muted">
                  To Do
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {TODO_COLUMNS.map((col) => {
                    const checked = Boolean((problem?.checks ?? EMPTY_CHECKS)[col.key]);
                    const color = col.key === 'revised' ? '#22a06b' : 'var(--neo-accent)';
                    return (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => onToggleTodoCheck(activeId, col.key, fetched)}
                        className="flex flex-col items-center gap-1 cursor-pointer group"
                        role="checkbox"
                        aria-checked={checked}
                        title={col.hint}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all active:scale-90 ${
                            checked ? '' : 'neo-inset-sm group-hover:opacity-80'
                          }`}
                          style={checked ? { backgroundColor: color, color: '#ffffff' } : undefined}
                        >
                          {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                        </span>
                        <span className="text-[10px] text-neo-muted">{col.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Confidence */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-neo-muted">
                  Confidence
                </span>
                {problem?.confidence && (
                  <button
                    type="button"
                    onClick={() => onSetConfidence(activeId, null)}
                    className="text-[10px] text-neo-muted hover:text-neo-primary cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CONFIDENCE_META.map((lvl) => {
                  const selected = problem?.confidence === lvl.level;
                  return (
                    <button
                      key={lvl.level}
                      type="button"
                      onClick={() =>
                        onSetConfidence(activeId, selected ? null : lvl.level, fetched)
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-offset-[var(--neo-surface)]'
                          : 'neo-btn text-neo-secondary'
                      }`}
                      style={
                        selected
                          ? {
                              backgroundColor: lvl.bg,
                              color: lvl.fg,
                              borderColor: lvl.bg,
                            }
                          : undefined
                      }
                    >
                      {!selected && (
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: lvl.bg }}
                        />
                      )}
                      {lvl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Notes */}
            {problem && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-neo-muted">
                  Notes
                </span>
                <textarea
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  onBlur={() => {
                    if (notesDraft !== problem.notes) {
                      onUpdateNotes(activeId, notesDraft);
                    }
                  }}
                  rows={2}
                  placeholder="Key insight, time/space complexity..."
                  className="neo-input w-full px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed resize-y"
                />
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
