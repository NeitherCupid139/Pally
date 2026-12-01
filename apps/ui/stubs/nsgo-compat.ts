// NSGo runtime gaps used by the copied NSH UI.
//
// These names exist in NSH but not in github.com/nsgo-dev/nsgo v0.4.0. Keeping
// them here (instead of inventing them in shared/) lets the copied TSX run
// unchanged on NSGo while the real source stays on the NSH path.

/** Shader effects are not available in NSGo's renderer: fall back to the plain view. */
export const shadersAvailable = () => false

/** NSGo has `locale()` but no localeSettings() accessor. */
export function localeSettings(): { languages?: string[] } | null {
  return null
}
