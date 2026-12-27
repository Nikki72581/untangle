import type { MaterialId } from './board';
import type { PieceStyle } from './creatures';

/**
 * A theme bundles everything about the game's look into one choice: the
 * puzzle pieces, the cube's surface, the backdrop behind the cube and the
 * default arrow colours. Light/dark appearance is chosen separately and
 * applies on top of any theme.
 */
export type LookId = 'classic' | 'garden' | 'candy' | 'cabin' | 'winter' | 'zen' | 'neon';

export interface Look {
  id: LookId;
  name: string;
  description: string;
  pieces: PieceStyle;
  surface: MaterialId;
  /** Palette id used when Arrow colors is set to "Match theme". */
  palette: string;
}

export const LOOKS: Look[] = [
  { id: 'classic', name: 'Classic Paper', description: 'Clean arrows on warm paper', pieces: 'cutout', surface: 'paper', palette: 'classic' },
  { id: 'garden', name: 'Botanical Garden', description: 'Petal paths on a living leaf', pieces: 'botanical', surface: 'garden', palette: 'garden' },
  { id: 'candy', name: 'Candy Shop', description: 'Rainbow candy on cream icing', pieces: 'candy', surface: 'icing', palette: 'candy' },
  { id: 'cabin', name: 'Woodland Cabin', description: 'Painted arrows on maple and walnut', pieces: 'painted', surface: 'wood', palette: 'autumn' },
  { id: 'winter', name: 'Winter Frost', description: 'Bright arrows on a block of ice', pieces: 'painted', surface: 'frost', palette: 'night' },
  { id: 'zen', name: 'Zen Stone', description: 'Carved arrows on smooth stone', pieces: 'carved', surface: 'stone', palette: 'river' },
  { id: 'neon', name: 'Neon', description: 'Glowing glass tubes on a smoked glass cube', pieces: 'neon', surface: 'neon', palette: 'neon' },
];

export const lookById = (id: string | null) => LOOKS.find(l => l.id === id) ?? LOOKS[0];

/** Map the old separate "Puzzle pieces" and "Cube material" settings to the
 * closest theme, so returning players keep roughly the look they chose. */
export function lookFromLegacy(material: string | null, pieces: string | null): Look {
  if (pieces === 'botanical' || pieces === 'caterpillar' || pieces === 'snake' || material === 'garden') return lookById('garden');
  const bySurface: Record<string, LookId> = { wood: 'cabin', frost: 'winter', stone: 'zen' };
  return lookById(material ? bySurface[material] ?? 'classic' : 'classic');
}
