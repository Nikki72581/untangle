/**
 * The Cozy Hill app's bridge. Inside the app (the collection of all five games),
 * window.Cozy decides which levels are free and opens the app's paywall for the
 * rest. On the web there is no window.Cozy: cozyGate always says yes and
 * cozyLevelDone does nothing. Rules and details: cozy-hill-games/app/cozy.js.
 */
interface CozyBridge {
  gate(level: number, mode: string, tier?: string): boolean;
  levelDone(level: number, opts?: { mode?: string; tier?: string }): void;
}
const bridge = (): CozyBridge | undefined => (window as unknown as { Cozy?: CozyBridge }).Cozy;

/** As play is about to start: true to go ahead, false when the app has opened its paywall instead. */
export const cozyGate = (level: number, mode: string, tier?: string): boolean => {
  const cozy = bridge();
  return !cozy || cozy.gate(level, mode, tier);
};

/** A level or daily was finished (for the app's home screen progress and play counts). */
export const cozyLevelDone = (level: number, mode: string, tier?: string): void => bridge()?.levelDone(level, { mode, tier });
