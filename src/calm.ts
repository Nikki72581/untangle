import type { MaterialId } from './board';

/**
 * How far each cube's picture steps back so the pieces on it stand out. A pale cube is mixed toward `toward`;
 * a dark one is made deeper, keeping its grain. `by` runs from 0, as painted, to 1.
 */
export type Calm = { toward: string; by: number } | { deeper: number };
type Themed = Record<'light' | 'dark', Calm>;

const cream: Calm = { toward: '#fffaf0', by: 0.35 };
const CALM: Partial<Record<MaterialId, Themed>> = {
  paper: { light: { toward: '#fffefa', by: 0.15 }, dark: { deeper: 0.2 } },
  garden: { light: { deeper: 0.42 }, dark: { deeper: 0.3 } },
  icing: { light: cream, dark: cream },
  wood: { light: { toward: '#ffedc9', by: 0.42 }, dark: { deeper: 0.48 } },
  frost: { light: { toward: '#f4faff', by: 0.4 }, dark: { deeper: 0.58 } },
  stone: { light: { toward: '#fff5e4', by: 0.35 }, dark: { deeper: 0.42 } },
};
export const calmFor = (surface: MaterialId, theme: 'light' | 'dark'): Calm | null => CALM[surface]?.[theme] ?? null;
