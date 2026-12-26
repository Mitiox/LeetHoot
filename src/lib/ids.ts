export function normalizeQuestionId(id: string | number): string {
  return String(id).trim().replace(/^#/, '').replace(/^0+(?=\d)/, '');
}

export function parseQuestionIdInput(raw: string): {
  uniqueIds: string[];
  invalidToken: string | null;
} {
  const tokens = raw
    .split(/[,\s]+/)
    .map(normalizeQuestionId)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { uniqueIds: [], invalidToken: null };
  }

  const invalidToken = tokens.find((t) => !/^\d+$/.test(t)) ?? null;
  if (invalidToken) {
    return { uniqueIds: [], invalidToken };
  }

  return { uniqueIds: Array.from<string>(new Set(tokens)), invalidToken: null };
}
