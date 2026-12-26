import { useMemo } from 'react';
import type { LeetCodeProfile, ProblemRecord } from '../types';

interface ProfileSummaryProps {
  problems: ProblemRecord[];
  profile: LeetCodeProfile | null;
}

export function ProfileSummary({ problems, profile }: ProfileSummaryProps) {
  const stats = useMemo(() => {
    let solved = 0;
    let easy = 0;
    let medium = 0;
    let hard = 0;

    for (const p of problems) {
      if (p.status !== 'solved') continue;
      solved++;
      if (p.difficulty === 'Easy') easy++;
      else if (p.difficulty === 'Medium') medium++;
      else hard++;
    }

    return { solved, easy, medium, hard };
  }, [problems]);

  return (
    <section className="neo-raised rounded-3xl px-5 py-4 space-y-2.5">
      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="space-y-0.5">
          <div
            className="font-mono text-lg sm:text-xl font-semibold tabular-nums leading-tight"
            style={{ color: stats.solved > 0 ? 'var(--neo-accent)' : 'var(--neo-text)' }}
          >
            {stats.solved}
            {problems.length > 0 && (
              <span className="text-[11px] font-normal text-neo-muted">/{problems.length}</span>
            )}
          </div>
          <div className="text-[10px] sm:text-[11px] font-medium text-neo-muted">Solved</div>
        </div>

        <div className="space-y-0.5">
          <div
            className="font-mono text-lg sm:text-xl font-semibold tabular-nums leading-tight"
            style={{ color: stats.easy > 0 ? 'var(--diff-easy)' : 'var(--neo-text)' }}
          >
            {stats.easy}
          </div>
          <div className="text-[10px] sm:text-[11px] font-medium text-neo-muted">Easy</div>
        </div>

        <div className="space-y-0.5">
          <div
            className="font-mono text-lg sm:text-xl font-semibold tabular-nums leading-tight"
            style={{ color: stats.medium > 0 ? 'var(--diff-medium)' : 'var(--neo-text)' }}
          >
            {stats.medium}
          </div>
          <div className="text-[10px] sm:text-[11px] font-medium text-neo-muted">Med</div>
        </div>

        <div className="space-y-0.5">
          <div
            className="font-mono text-lg sm:text-xl font-semibold tabular-nums leading-tight"
            style={{ color: stats.hard > 0 ? 'var(--diff-hard)' : 'var(--neo-text)' }}
          >
            {stats.hard}
          </div>
          <div className="text-[10px] sm:text-[11px] font-medium text-neo-muted">Hard</div>
        </div>
      </div>

      {profile && (
        <div className="pt-2.5 border-t border-[var(--neo-divider)] flex items-center justify-center gap-2 text-[11px] text-neo-muted font-mono tabular-nums">
          <span>LeetCode: {profile.solved.all} solved</span>
          {profile.ranking ? <span>· #{profile.ranking.toLocaleString()}</span> : null}
          {profile.streak > 0 ? <span>· {profile.streak}d streak</span> : null}
        </div>
      )}
    </section>
  );
}
