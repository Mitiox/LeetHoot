import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ExternalLink, Hash, Loader2, Plus, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { fetchQuestionByNumber } from '../lib/api';
import { parseQuestionIdInput } from '../lib/ids';
import { isEditableTarget } from '../lib/keyboard';
import type { FetchedQuestion, ProblemRecord } from '../types';
import { DifficultyBadge } from './ui';

interface QuestionLookupProps {
  existingProblems: ProblemRecord[];
  onAddProblems: (questions: FetchedQuestion[]) => void;
  onFocusExisting: (id: string) => void;
}

export function QuestionLookup({
  existingProblems,
  onAddProblems,
  onFocusExisting,
}: QuestionLookupProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<FetchedQuestion[]>([]);
  const [missingIds, setMissingIds] = useState<string[]>([]);
  const [justAddedLabel, setJustAddedLabel] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lookupSeqRef = useRef(0);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) window.clearTimeout(addedTimerRef.current);
    };
  }, []);

  const isSingle = previews.length === 1 && missingIds.length === 0;
  const singlePreview = isSingle ? previews[0] : null;
  const existingMatch = singlePreview
    ? existingProblems.find((p) => p.id === singlePreview.id)
    : undefined;

  const lookup = async (raw: string) => {
    const { uniqueIds, invalidToken } = parseQuestionIdInput(raw);
    if (invalidToken) {
      setError(`"${invalidToken}" is not a valid question number (e.g. 42 or 1, 42, 200).`);
      setPreviews([]);
      setMissingIds([]);
      return;
    }
    if (uniqueIds.length === 0) return;

    const reqId = ++lookupSeqRef.current;
    setLoading(true);
    setError(null);
    setJustAddedLabel(null);
    setMissingIds([]);

    try {
      const results = await Promise.allSettled(uniqueIds.map((id) => fetchQuestionByNumber(id)));
      if (reqId !== lookupSeqRef.current) return;

      const found: FetchedQuestion[] = [];
      const notFound: string[] = [];

      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') found.push(res.value);
        else notFound.push(uniqueIds[idx]);
      });

      if (found.length === 0) {
        setPreviews([]);
        setMissingIds([]);
        setError(
          uniqueIds.length === 1
            ? `Question #${uniqueIds[0]} was not found on LeetCode.`
            : `None found (${notFound.map((id) => `#${id}`).join(', ')}).`,
        );
        return;
      }

      setPreviews(found);
      setMissingIds(notFound);
    } catch (err: unknown) {
      if (reqId !== lookupSeqRef.current) return;
      setPreviews([]);
      setMissingIds([]);
      setError(err instanceof Error ? err.message : 'Could not fetch questions.');
    } finally {
      if (reqId === lookupSeqRef.current) setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void lookup(input);
  };

  const handleAdd = () => {
    if (previews.length === 0) return;
    onAddProblems(previews);
    setJustAddedLabel(previews.length === 1 ? `Added #${previews[0].id}` : `Added ${previews.length}`);
    setInput('');
    setPreviews([]);
    setMissingIds([]);
    setError(null);
    inputRef.current?.focus();
    if (addedTimerRef.current !== null) window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => {
      setJustAddedLabel(null);
      addedTimerRef.current = null;
    }, 2000);
  };

  return (
    <section className="space-y-3">
      <form onSubmit={handleSubmit} className="flex gap-2.5">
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
            placeholder="Question # (e.g. 42 or 1, 42, 200)"
            aria-label="LeetCode question number or comma-separated numbers"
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
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : justAddedLabel ? (
            <Check className="w-4 h-4" />
          ) : (
            <Search className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">
            {loading ? 'Fetching' : justAddedLabel ? justAddedLabel : 'Fetch'}
          </span>
        </button>
      </form>

      {error && (
        <p className="text-xs px-2" style={{ color: 'var(--diff-hard)' }}>
          {error}
        </p>
      )}

      <AnimatePresence mode="wait">
        {previews.length > 0 && (
          <motion.div
            key={singlePreview ? singlePreview.id : `batch-${previews.length}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="neo-card rounded-3xl p-5 space-y-4"
          >
            {singlePreview ? (
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="font-mono text-xs text-neo-muted tabular-nums">
                      #{singlePreview.id}
                    </span>
                    <a
                      href={singlePreview.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-semibold text-neo-primary hover:opacity-75 inline-flex items-center gap-1"
                    >
                      <span>{singlePreview.title}</span>
                      <ExternalLink className="w-3 h-3 text-neo-muted shrink-0" />
                    </a>
                    <DifficultyBadge difficulty={singlePreview.difficulty} />
                  </div>

                  {singlePreview.topicTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {singlePreview.topicTags.map((tag) => (
                        <span
                          key={tag.slug}
                          className="neo-inset-sm px-2.5 py-0.5 rounded-full text-[11px] font-medium text-neo-secondary"
                        >
                          {tag.name}
                        </span>
                      ))}
                    </div>
                  )}

                  {existingMatch && (
                    <button
                      type="button"
                      onClick={() => onFocusExisting(existingMatch.id)}
                      className="text-[11px] font-medium underline decoration-dotted cursor-pointer"
                      style={{ color: 'var(--neo-accent)' }}
                    >
                      Already tracked · jump to row
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPreviews([]);
                    setMissingIds([]);
                    setError(null);
                  }}
                  className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer shrink-0"
                  aria-label="Dismiss preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-neo-primary">
                    Fetched {previews.length} {previews.length === 1 ? 'problem' : 'problems'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviews([]);
                      setMissingIds([]);
                      setError(null);
                    }}
                    className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer"
                    aria-label="Dismiss previews"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {missingIds.length > 0 && (
                  <p className="text-[11px]" style={{ color: 'var(--diff-medium)' }}>
                    Not found: {missingIds.map((id) => `#${id}`).join(', ')}
                  </p>
                )}

                <div className="max-h-56 overflow-y-auto divide-y divide-[var(--neo-divider)] pr-1">
                  {previews.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center flex-wrap gap-2">
                        <span className="font-mono text-xs text-neo-muted tabular-nums shrink-0">
                          #{p.id}
                        </span>
                        <span className="text-xs font-medium text-neo-primary truncate">
                          {p.title}
                        </span>
                        <DifficultyBadge difficulty={p.difficulty} />
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviews((prev) => prev.filter((item) => item.id !== p.id))}
                        className="text-neo-muted hover:text-neo-primary p-1 cursor-pointer shrink-0"
                        aria-label={`Remove #${p.id}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end pt-3 border-t border-[var(--neo-divider)]">
              <button
                type="button"
                onClick={handleAdd}
                className="neo-btn-accent h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {singlePreview
                  ? existingMatch
                    ? 'Update'
                    : 'Add'
                  : `Add All (${previews.length})`}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
