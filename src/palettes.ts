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
  { id: 'classic', name: 'Classic', colors: ['#d16942', '#7eaea3', '#eba65d', '#a497c0', '#2f5d52', '#df8768', '#87a0b3', '#a6436c'] },
  { id: 'river', name: 'River Valley', colors: ['#7eaea3', '#2f5d52', '#eba65d', '#d16942', '#5f8f82', '#c98a4b'] },
  { id: 'desert', name: 'Desert Dusk', colors: ['#a497c0', '#5d4a75', '#e7b47a', '#bf634c', '#d98b6f', '#8a6f9e'] },
  { id: 'coast', name: 'Coastal Morning', colors: ['#87a0b3', '#4d6a49', '#6fb3b6', '#d9b45c', '#df8768', '#3f6f8a'] },
  { id: 'autumn', name: 'Autumn Orchard', colors: ['#b88a7c', '#6b4038', '#e2a33f', '#b4452e', '#8fb8b5', '#d27a4a'] },
  { id: 'night', name: 'Northern Night', colors: ['#3e4d73', '#7486ad', '#2c6a62', '#d9be6c', '#a6436c', '#8cc0cc'] },
  // Bright, fruity tones that stand out against the deep green hedge.
  { id: 'garden', name: 'Garden', colors: ['#f0c24f', '#e2774e', '#c98ad6', '#f2a2b4', '#7fc3e0', '#d6553f', '#f4e2a6'] },
  // Saturated sweets that read clearly on pastel icing.
  { id: 'candy', name: 'Candy', colors: ['#e2496f', '#3aa6d0', '#f29a2e', '#7d5cc6', '#2fa27a', '#f06b4f', '#d94fa6'] },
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
