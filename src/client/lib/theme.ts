// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

// The colour theme: follow the system, or force light or dark. Stored per
// device; localStorage can be missing or throw, and then the choice is simply
// not remembered.

export type Theme = 'system' | 'light' | 'dark'

const THEME_KEY = 'wantlist.theme'

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY)
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system'
  }
}

export function writeTheme(t: Theme): void {
  try {
    if (t === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, t)
  } catch {
    /* storage unavailable */
  }
}

const STYLE_KEY = 'wantlist.style'

/** The styles in Settings. styles.css holds their colours; these copies (light, dark) are for the browser bar and the picker. */
export const STYLES = [
  { id: 'quote-slip', label: 'Quote slip', hint: 'Warm paper and dark green', ground: ['#ECE6DB', '#12100D'], accent: ['#2C5B4B', '#8DC4A9'] },
  { id: 'blueprint', label: 'Blueprint', hint: 'Drafting paper and ink blue', ground: ['#dfe7f1', '#0b1220'], accent: ['#1f4e9c', '#94bcff'] },
  { id: 'gift-wrap', label: 'Gift wrap', hint: 'Raspberry on pale pink paper', ground: ['#f7e1e6', '#1a0b10'], accent: ['#a31545', '#ff9db9'] },
] as const

export type StyleId = (typeof STYLES)[number]['id']

const styleOf = (id: string | null | undefined) => STYLES.find((s) => s.id === id) ?? STYLES[0]

export function readStyle(): StyleId {
  try {
    return styleOf(localStorage.getItem(STYLE_KEY)).id
  } catch {
    return STYLES[0].id
  }
}

export function writeStyle(id: StyleId): void {
  try {
    localStorage.setItem(STYLE_KEY, id)
  } catch {
    /* storage unavailable */
  }
}

/** Sets `data-theme` and `data-style` on <html>, which the CSS tokens follow, and the browser bar colour with them. */
export function applyTheme(t: Theme, style: StyleId = readStyle()): void {
  document.documentElement.dataset.style = style
  const [light, dark] = styleOf(style).ground
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
  // Each meta keeps its own scheme under system, and both take the forced theme otherwise.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const isDark = t === 'system' ? meta.getAttribute('media')?.includes('dark') : t === 'dark'
    meta.content = isDark ? dark : light
  }
}

export function nextTheme(t: Theme): Theme {
  return t === 'system' ? 'light' : t === 'light' ? 'dark' : 'system'
}
