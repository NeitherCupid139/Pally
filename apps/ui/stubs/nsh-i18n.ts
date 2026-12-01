// Minimal stand-in for nsh/i18n. Pally's own i18n signal keeps working; the
// native locale bridge is not part of this gallery-only NSGo build.
export function addTranslations(_dicts: Record<string, unknown>): void {}

export function setLocale(_locale: string | null): void {}
