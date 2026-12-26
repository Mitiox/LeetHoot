import type { ConfidenceLevel } from '../types';

export const CONFIDENCE_META: Array<{
  level: ConfidenceLevel;
  label: string;
  bg: string;
  fg: string;
}> = [
  { level: 1, label: 'Very Hard', bg: '#8b1e2f', fg: '#ffffff' },
  { level: 2, label: 'Hard', bg: '#d9485f', fg: '#ffffff' },
  { level: 3, label: 'Tricky', bg: '#f08c2b', fg: '#1f160c' },
  { level: 4, label: 'Medium', bg: '#eab308', fg: '#231b04' },
  { level: 5, label: 'Easy', bg: '#22a06b', fg: '#ffffff' },
];

export const CONFIDENCE_MAP = new Map<ConfidenceLevel, (typeof CONFIDENCE_META)[number]>(
  CONFIDENCE_META.map((c) => [c.level, c]),
);
