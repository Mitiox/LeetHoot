import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, Loader2, RefreshCw, Sparkles, Unlink, Upload, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { LeetCodeProfile } from '../types';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: LeetCodeProfile | null;
  loading: boolean;
  error: string | null;
  onConnect: (username: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onDisconnect: () => void;
  onSyncRecent: () => Promise<void>;
  syncingRecent: boolean;
  unsyncedRecentCount: number;
  onExport: () => void;
  onImportFile: (file: File) => void;
  hasProblems: boolean;
}

export function ProfileModal({
  open,
  onClose,
  profile,
  loading,
  error,
  onConnect,
  onRefresh,
  onDisconnect,
  onSyncRecent,
  syncingRecent,
  unsyncedRecentCount,
  onExport,
  onImportFile,
  hasProblems,
}: ProfileModalProps) {
  const [usernameInput, setUsernameInput] = useState(profile?.username || '');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setUsernameInput(profile?.username || '');
    }
  }, [open, profile?.username]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    await onConnect(usernameInput.trim());
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="neo-card w-full max-w-sm max-h-[88vh] overflow-y-auto rounded-3xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-neo-primary">Profile &amp; Backup</h2>
              <button
                type="button"
                onClick={onClose}
                className="neo-btn w-8 h-8 rounded-full flex items-center justify-center text-neo-muted hover:text-neo-primary shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus={!profile}
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="LeetCode username"
                  className="neo-input flex-1 h-10 px-4 rounded-2xl text-sm font-mono min-w-0"
                />
                <button
                  type="submit"
                  disabled={loading || !usernameInput.trim()}
                  className="neo-btn-accent h-10 px-4 rounded-2xl text-xs font-semibold shrink-0 flex items-center gap-1.5"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {profile ? 'Save' : 'Link'}
                </button>
              </div>
              {error && (
                <p className="text-xs px-1" style={{ color: 'var(--diff-hard)' }}>
                  {error}
                </p>
              )}
            </form>

            {profile && (
              <div className="neo-inset-sm rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-neo-primary truncate">
                      {profile.realName || profile.username}
                    </div>
                    <div className="text-[11px] text-neo-muted font-mono tabular-nums">
                      {profile.solved.all} solved
                      {profile.ranking ? ` · #${profile.ranking.toLocaleString()}` : ''}
                      {profile.streak > 0 ? ` · ${profile.streak}d streak` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onRefresh}
                      disabled={loading}
                      className="neo-btn w-8 h-8 rounded-full flex items-center justify-center text-neo-secondary hover:text-neo-primary"
                      title="Refresh stats"
                      aria-label="Refresh stats"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={onDisconnect}
                      className="neo-btn w-8 h-8 rounded-full flex items-center justify-center"
                      style={{ color: 'var(--diff-hard)' }}
                      title="Disconnect profile"
                      aria-label="Disconnect profile"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--neo-divider)] text-center font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="font-semibold" style={{ color: 'var(--diff-easy)' }}>
                      {profile.solved.easy}
                    </div>
                    <div className="text-[10px] font-sans text-neo-muted">Easy</div>
                  </div>
                  <div>
                    <div className="font-semibold" style={{ color: 'var(--diff-medium)' }}>
                      {profile.solved.medium}
                    </div>
                    <div className="text-[10px] font-sans text-neo-muted">Med</div>
                  </div>
                  <div>
                    <div className="font-semibold" style={{ color: 'var(--diff-hard)' }}>
                      {profile.solved.hard}
                    </div>
                    <div className="text-[10px] font-sans text-neo-muted">Hard</div>
                  </div>
                </div>

                {unsyncedRecentCount > 0 && (
                  <button
                    type="button"
                    onClick={onSyncRecent}
                    disabled={syncingRecent}
                    className="neo-btn w-full h-9 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5"
                    style={{ color: 'var(--neo-accent)' }}
                  >
                    {syncingRecent ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Import {unsyncedRecentCount} recent solved
                  </button>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-[var(--neo-divider)] flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-neo-muted">Full Backup (JSON)</span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="neo-btn h-8 px-3 rounded-xl text-xs font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3 h-3" /> Import
                </button>
                <button
                  type="button"
                  onClick={onExport}
                  disabled={!hasProblems}
                  className="neo-btn h-8 px-3 rounded-xl text-xs font-medium text-neo-secondary hover:text-neo-primary inline-flex items-center gap-1.5"
                >
                  <Download className="w-3 h-3" /> Export
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
