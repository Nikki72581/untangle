/**
 * Arrow colour palettes. Each theme has a default palette, and players can
 * override it in Settings. Most are drawn from Sandfall's scene palettes,
 * keeping the mid and deep tones so every colour stands out on both the light
 * and the dark cube. Arrows take colours in order, so a palette with fewer
 * colours simply repeats them more often.
 */
export interface Palette {
  id: string;
  name: string;
  colors: string[];
}

export const PALETTES: Palette[] = [
  { id: 'classic', name: 'Classic', colors: ['#d96b40', '#6fa99c', '#eda850', '#a08fc4', '#357a68', '#e5876a', '#7c9db5', '#b03d6c'] },
  { id: 'river', name: 'River Valley', colors: ['#f08652', '#5cab84', '#f5bd52', '#bf9dd8', '#5aa8da', '#d85f68', '#3597a0'] },
  { id: 'desert', name: 'Desert Dusk', colors: ['#a497c0', '#5d4a75', '#e7b47a', '#bf634c', '#d98b6f', '#8a6f9e'] },
  { id: 'coast', name: 'Coastal Morning', colors: ['#87a0b3', '#4d6a49', '#6fb3b6', '#d9b45c', '#df8768', '#3f6f8a'] },
  { id: 'autumn', name: 'Autumn Orchard', colors: ['#e85f26', '#2f8a64', '#f8b42c', '#b580ba', '#56aacb', '#c42d47', '#8fae42'] },
  { id: 'night', name: 'Northern Night', colors: ['#2f74dc', '#df4a52', '#1f9e88', '#f7b52e', '#9377dc', '#c03a68', '#f0803c'] },
  // Muted, distinct botanical tones against the living leaf.
  { id: 'garden', name: 'Garden', colors: ['#e8b53e', '#e38254', '#aa91cc', '#3989a7', '#f0dfb7', '#cb5a62', '#e2a4ac'] },
  // Saturated sweets in every color of the rainbow, clear on cream icing.
  { id: 'candy', name: 'Candy', colors: ['#e3203a', '#1f7be0', '#f7a90a', '#7d35c4', '#4fa81f', '#f56a14', '#12a5a8', '#ee4f93'] },
  { id: 'lavender', name: 'Lavender Fields', colors: ['#6f79a8', '#6b7a3f', '#7fb2c4', '#a888cf', '#e2735f', '#c99ab8'] },
  // Electric tube colours that glow on dark glass.
  { id: 'neon', name: 'Neon', colors: ['#1c84ff', '#ff5c14', '#7ee01f', '#ffb80a', '#8f45ff', '#14d5e8', '#ff3398'] },
  // Okabe–Ito colours: told apart with every common type of colour blindness.
  { id: 'contrast', name: 'High Contrast', colors: ['#e69f00', '#56b4e9', '#009e73', '#d55e00', '#0072b2', '#cc79a7', '#c9b200'] },
];

/** Stored when arrow colours follow the selected theme. */
export const MATCH_THEME = 'theme';

export const paletteById = (id: string | null) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Colour of an arrow under a palette. */
export const arrowColor = (p: Palette, arrowId: number) => p.colors[arrowId % p.colors.length];

/**
 * "Match theme" colors, fitted to the cube they lie on: the theme's palette, in the same order and the same hues,
 * with only the colors that blended into the cube made a little deeper (on pale cubes) or brighter (on dark ones).
 * A palette the player picks for themselves is never changed.
 */
const FITTED: Record<string, Record<'light' | 'dark', string[]>> = {
  classic: {
    light: ['#d96b40', '#6fa99c', '#e48c29', '#a08fc4', '#357a68', '#e5876a', '#7c9db5', '#b03d6c'],
    dark: ['#d96b40', '#6fa99c', '#eda850', '#a08fc4', '#4e927f', '#e5876a', '#7c9db5', '#ca5482'],
  },
  garden: {
    light: ['#e8b53e', '#e38254', '#aa91cc', '#4f9ebc', '#f0dfb7', '#dd6a71', '#e2a4ac'],
    dark: ['#e8b53e', '#e38254', '#aa91cc', '#4f9ebc', '#f0dfb7', '#dd6a71', '#e2a4ac'],
  },
  candy: {
    light: ['#e3203a', '#1f7be0', '#d98007', '#7d35c4', '#4fa81f', '#ee6403', '#12a5a8', '#ee4f93'],
    dark: ['#e3203a', '#1f7be0', '#d98007', '#7d35c4', '#4fa81f', '#ee6403', '#12a5a8', '#ee4f93'],
  },
  cabin: {
    light: ['#e85f26', '#2f8a64', '#db8709', '#b580ba', '#51a5c6', '#c42d47', '#88a73a'],
    dark: ['#e85f26', '#429a73', '#f8b42c', '#b580ba', '#56aacb', '#df495d', '#8fae42'],
  },
  winter: {
    light: ['#2f74dc', '#df4a52', '#1f9e88', '#da8801', '#9377dc', '#c03a68', '#e67731'],
    dark: ['#4a8ffa', '#ef595f', '#31a993', '#f7b52e', '#9b7fe5', '#e35b85', '#f0803c'],
  },
  zen: {
    light: ['#e27945', '#5cab84', '#d98a0c', '#ac8bc5', '#54a2d4', '#d85f68', '#3597a0'],
    dark: ['#f08652', '#5cab84', '#f5bd52', '#bf9dd8', '#5aa8da', '#df656e', '#41a1aa'],
  },
};

/** The palette a theme uses when Arrow colors is set to "Match theme". */
export function themePalette(look: { id: string; palette: string }, theme: 'light' | 'dark'): Palette {
  const palette = paletteById(look.palette), colors = FITTED[look.id]?.[theme];
  return colors ? { ...palette, colors } : palette;
}
