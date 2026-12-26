import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Tag, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { TopicTag } from '../types';

interface TopicFilterProps {
  questions: Array<{ topicTags: TopicTag[] }>;
  selectedTags: string[];
  onToggleTag: (slug: string) => void;
  onClearTags: () => void;
  knownTagNames?: Record<string, string>;
}

function formatSlugFallback(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function TopicFilter({
  questions,
  selectedTags,
  onToggleTag,
  onClearTags,
  knownTagNames,
}: TopicFilterProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const tagCounts = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; count: number }>();
    for (const q of questions) {
      for (const tag of q.topicTags) {
        const existing = map.get(tag.slug);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(tag.slug, { slug: tag.slug, name: tag.name, count: 1 });
        }
      }
    }
    // Always keep actively selected tags visible even if the current page has 0 matches or is loading
    for (const slug of selectedTags) {
      if (!map.has(slug)) {
        map.set(slug, {
          slug,
          name: knownTagNames?.[slug] || formatSlugFallback(slug),
          count: 0,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    );
  }, [questions, selectedTags, knownTagNames]);

  const filteredTags = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tagCounts;
    return tagCounts.filter((t) => t.name.toLowerCase().includes(q));
  }, [tagCounts, query]);

  const selectedTagObjects = useMemo(
    () => tagCounts.filter((t) => selectedTags.includes(t.slug)),
    [tagCounts, selectedTags],
  );

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (tagCounts.length === 0 && selectedTags.length === 0) return null;

  const triggerLabel =
    selectedTags.length === 0
      ? 'All Topics'
      : selectedTagObjects.length === 1
        ? selectedTagObjects[0].name
        : `${selectedTags.length} Topics`;

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-2 transition-all cursor-pointer ${
          open || selectedTags.length > 0
            ? 'neo-inset-sm text-neo-primary'
            : 'neo-btn text-neo-secondary hover:text-neo-primary'
        }`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Tag
          className="w-3.5 h-3.5"
          style={selectedTags.length > 0 ? { color: 'var(--neo-accent)' } : undefined}
        />
        <span>{triggerLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-neo-muted transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {selectedTags.length > 0 && (
        <>
          {selectedTagObjects.map((tag) => (
            <button
              key={tag.slug}
              type="button"
              onClick={() => onToggleTag(tag.slug)}
              className="neo-raised-sm h-7 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
              style={{ color: 'var(--neo-accent)' }}
              title={`Remove ${tag.name} filter`}
            >
              <span>{tag.name}</span>
              <X className="w-3 h-3" />
            </button>
          ))}
          {selectedTags.length > 1 && (
            <button
              type="button"
              onClick={onClearTags}
              className="text-[11px] font-medium text-neo-muted hover:text-neo-primary cursor-pointer px-1"
            >
              Clear
            </button>
          )}
        </>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="neo-card absolute left-0 top-11 z-40 w-64 rounded-2xl p-2.5 space-y-2"
            role="listbox"
            aria-multiselectable="true"
            aria-label="Filter by topic tags"
          >
            {tagCounts.length > 6 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neo-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter topics..."
                  className="neo-input w-full h-8 pl-8 pr-7 rounded-xl text-xs"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-neo-muted hover:text-neo-primary cursor-pointer"
                    aria-label="Clear topic search"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
              {filteredTags.length === 0 ? (
                <p className="text-xs text-neo-muted text-center py-4">No topics found</p>
              ) : (
                filteredTags.map((tag) => {
                  const active = selectedTags.includes(tag.slug);
                  return (
                    <button
                      key={tag.slug}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => onToggleTag(tag.slug)}
                      className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer transition-all ${
                        active
                          ? 'neo-inset-sm text-neo-primary font-medium'
                          : 'text-neo-secondary hover:text-neo-primary'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-all ${
                            active ? '' : 'neo-inset-sm'
                          }`}
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--neo-accent)',
                                  color: 'var(--neo-accent-contrast)',
                                }
                              : undefined
                          }
                        >
                          {active && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                        </span>
                        <span className="truncate">{tag.name}</span>
                      </span>
                      <span className="font-mono text-[10px] text-neo-muted tabular-nums shrink-0">
                        {tag.count}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {selectedTags.length > 0 && (
              <div className="pt-1.5 border-t border-[var(--neo-divider)] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClearTags();
                    setQuery('');
                  }}
                  className="text-[11px] font-medium px-2 py-0.5 cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--neo-accent)' }}
                >
                  Clear selection
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
