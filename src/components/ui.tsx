import { CheckCircle2, Circle, CircleDot } from 'lucide-react';
import type { Difficulty, ProblemStatus } from '../types';

export const STATUS_ORDER: ProblemStatus[] = ['todo', 'attempted', 'solved'];

export const STATUS_META: Record<
  ProblemStatus,
  {
    label: string;
    color: string;
    Icon: typeof CheckCircle2;
  }
> = {
  todo: {
    label: 'Not Done',
    color: 'var(--neo-text-muted)',
    Icon: Circle,
  },
  attempted: {
    label: 'Attempted',
    color: 'var(--status-attempted)',
    Icon: CircleDot,
  },
  solved: {
    label: 'Done',
    color: 'var(--diff-easy)',
    Icon: CheckCircle2,
  },
};

export const DIFF_COLOR: Record<Difficulty, string> = {
  Easy: 'var(--diff-easy)',
  Medium: 'var(--diff-medium)',
  Hard: 'var(--diff-hard)',
};

const DIFFICULTY_STYLES: Record<Difficulty, { color: string; bg: string }> = {
  Easy: { color: 'var(--diff-easy)', bg: 'var(--diff-easy-bg)' },
  Medium: { color: 'var(--diff-medium)', bg: 'var(--diff-medium-bg)' },
  Hard: { color: 'var(--diff-hard)', bg: 'var(--diff-hard-bg)' },
};

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const s = DIFFICULTY_STYLES[difficulty];
  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide"
      style={{ color: s.color, backgroundColor: s.bg }}
    >
      {difficulty}
    </span>
  );
}

export function nextStatus(current: ProblemStatus): ProblemStatus {
  const idx = STATUS_ORDER.indexOf(current);
  return STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
}
