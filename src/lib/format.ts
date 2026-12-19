export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

export const dollars = (n: number) => `$${n.toFixed(n >= 100 ? 0 : 2)}`;

export function folderName(path: string | undefined): string {
  if (!path) return "";
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) ?? path;
}

export const providerLabel = (p: "claude" | "chatgpt") => (p === "claude" ? "CLAUDE CODE" : "CHATGPT");
