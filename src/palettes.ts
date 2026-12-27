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
  // Bright, fruity tones that stand out against the deep green hedge.
  { id: 'garden', name: 'Garden', colors: ['#f7c02c', '#f0603c', '#b98be3', '#3b9ade', '#33c59b', '#d93a5c', '#f79ab8'] },
  // Saturated sweets in every color of the rainbow, clear on cream icing.
  { id: 'candy', name: 'Candy', colors: ['#e3203a', '#1f7be0', '#f7a90a', '#7d35c4', '#4fa81f', '#f56a14', '#12a5a8', '#ee4f93'] },
  { id: 'lavender', name: 'Lavender Fields', colors: ['#6f79a8', '#6b7a3f', '#7fb2c4', '#a888cf', '#e2735f', '#c99ab8'] },
  // Bright tube colours that glow on dark glass and stay saturated on the light cube.
  { id: 'neon', name: 'Neon', colors: ['#ff3d9a', '#1fc8e3', '#a855f7', '#f5b70f', '#2fd36b', '#ff7a2f', '#4f8dff'] },
  // Okabe–Ito colours: told apart with every common type of colour blindness.
  { id: 'contrast', name: 'High Contrast', colors: ['#e69f00', '#56b4e9', '#009e73', '#d55e00', '#0072b2', '#cc79a7', '#c9b200'] },
];

/** Stored when arrow colours follow the selected theme. */
export const MATCH_THEME = 'theme';

export const paletteById = (id: string | null) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Colour of an arrow under a palette. */
export const arrowColor = (p: Palette, arrowId: number) => p.colors[arrowId % p.colors.length];
