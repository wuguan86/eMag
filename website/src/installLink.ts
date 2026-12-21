export function resolveInstallLink(storeUrl: string): string | null {
  const normalized = storeUrl.trim();
  if (!normalized) return null;

  try {
    const parsed = new URL(normalized);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
