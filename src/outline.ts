import type { MaterialId } from './board';

/**
 * Piece colors are chosen for their hue, so some are nearly as light or as dark as the cube they lie on.
 * A thin line drawn on the cube round each piece keeps its shape and direction clear without relying on color.
 * `line` is that outline. `tone` is roughly the cube's own color: a piece known to be blocked fades
 * toward it, so it reads as an empty outline rather than a filled arrow, with or without color vision.
 */
export interface Edge { line: string; tone: string }
type Themed = Record<'light' | 'dark', Edge>;

const EDGES: Record<Exclude<MaterialId, 'neon'>, Themed> = {
  paper: { light: { line: '#24373a', tone: '#dcd8cc' }, dark: { line: '#e4eeea', tone: '#36525a' } },
  garden: { light: { line: '#131f08', tone: '#5c7a30' }, dark: { line: '#0a1206', tone: '#3c582c' } },
  icing: { light: { line: '#55261c', tone: '#ecd9c6' }, dark: { line: '#4a2018', tone: '#dccab8' } },
  wood: { light: { line: '#371a09', tone: '#d8a769' }, dark: { line: '#f5e1c2', tone: '#5f3a22' } },
  frost: { light: { line: '#112d48', tone: '#b4cee3' }, dark: { line: '#f2f9ff', tone: '#3a5f80' } },
  stone: { light: { line: '#372a1e', tone: '#e0cdb0' }, dark: { line: '#0b0a09', tone: '#4a4742' } },
};
/** Neon tubes are lit against dark glass and need no line; a blocked one is switched off instead. */
export const edgeFor = (surface: MaterialId, theme: 'light' | 'dark'): Edge | null => surface === 'neon' ? null : EDGES[surface][theme];

const ramp = (N: number) => Math.max(0, Math.min(1, (N - 7) / 8));
/** Heads grow a little on crowded cubes, where they'd otherwise be a few pixels across. They still fit their cell's width. */
export const headGrowth = (N: number) => 1 + 0.2 * ramp(N);
/** Width of the line, in cells: about the same on screen whatever the size of the grid. */
export const lineWidth = (N: number) => 0.06 + 0.06 * ramp(N);
