/**
 * Arrow colour palettes. Each theme has a default palette, and players can
 * override it in Settings. Slightly refined for a warmer, more professional
 * feel while keeping the original character of every theme.
 */
export interface Palette {
  id: string;
  name: string;
  colors: string[];
}

export const PALETTES: Palette[] = [
  { id: 'classic', name: 'Classic', colors: ['#c85f3c', '#6f9e94', '#e09a4f', '#9a8bb0', '#2c554b', '#d47b5d', '#7d95a8', '#9c3f66'] },
  { id: 'river', name: 'River Valley', colors: ['#6f9e94', '#2c554b', '#e09a4f', '#c85f3c', '#568277', '#c07f42'] },
  { id: 'desert', name: 'Desert Dusk', colors: ['#9a8bb0', '#56436c', '#e0ae6e', '#b45b45', '#d07e64', '#816594'] },
  { id: 'coast', name: 'Coastal Morning', colors: ['#7d95a8', '#456043', '#64a7aa', '#d1ab52', '#d47b5d', '#38657f'] },
  { id: 'autumn', name: 'Autumn Orchard', colors: ['#ae7f72', '#623a33', '#d99a36', '#a83e28', '#85adaa', '#c86e42'] },
  { id: 'night', name: 'Northern Night', colors: ['#37466a', '#6a7ca3', '#28615a', '#d1b562', '#9c3f66', '#82b6c2'] },
  // Garden: slightly warmer and less candy-bright, still lively on the hedge.
  { id: 'garden', name: 'Garden', colors: ['#e8b844', '#d56b45', '#c07fc8', '#e896a8', '#72b6d4', '#c94c38', '#ecd69a'] },
  // Candy: a touch less saturated so it feels more intentional, still sweet.
  { id: 'candy', name: 'Candy', colors: ['#d43e64', '#3499c4', '#e58e28', '#7354b8', '#2a956e', '#e05e46', '#cc4698'] },
  { id: 'lavender', name: 'Lavender Fields', colors: ['#65709c', '#627236', '#74a6b8', '#9c7cc2', '#d46854', '#bd8eac'] },
  // Neon: still glowing, but slightly deeper so it sits more professionally.
  { id: 'neon', name: 'Neon', colors: ['#f0348e', '#1bb8d2', '#9c4ce8', '#e8ab0e', '#28c462', '#f06e28', '#477ff0'] },
  // High contrast remains accessible and clear.
  { id: 'contrast', name: 'High Contrast', colors: ['#e69f00', '#56b4e9', '#009e73', '#d55e00', '#0072b2', '#cc79a7', '#c9b200'] },
];

/** Stored when arrow colours follow the selected theme. */
export const MATCH_THEME = 'theme';

export const paletteById = (id: string | null) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Colour of an arrow under a palette. */
export const arrowColor = (p: Palette, arrowId: number) => p.colors[arrowId % p.colors.length];
