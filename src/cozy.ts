/**
 * The Cozy Hill app's bridge. Inside the app (the collection of all five games),
 * window.Cozy decides which levels are free and opens the app's paywall for the
 * rest. On the web there is no window.Cozy: window.CozyWeb (public/web-limit.js)
 * decides instead, and cozyLevelDone does nothing. Rules and details: cozy-hill-games/app/cozy.js.
 */
interface CozyBridge {
  gate(level: number, mode: string, tier?: string): boolean;
  levelDone(level: number, opts?: { mode?: string; tier?: string }): void;
}
interface WebLimit { gate(level: number, mode: string, tier?: string): boolean }
const bridge = (): CozyBridge | undefined => (window as unknown as { Cozy?: CozyBridge }).Cozy;

/** As play is about to start: true to go ahead, false when the app has opened its paywall, or the web version has pointed to the app. */
export const cozyGate = (level: number, mode: string, tier?: string): boolean => {
  const cozy = bridge();
  if (cozy) return cozy.gate(level, mode, tier);
  const web = (window as unknown as { CozyWeb?: WebLimit }).CozyWeb;
  return !web || web.gate(level, mode, tier);
};

/** A level or daily was finished (for the app's home screen progress and play counts). */
export const cozyLevelDone = (level: number, mode: string, tier?: string): void => bridge()?.levelDone(level, { mode, tier });
