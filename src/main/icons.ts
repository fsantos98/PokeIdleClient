/**
 * Small coloured icons for the app's own pages (sidebar, stats view), as one inline SVG sprite.
 * A page includes {@link ICON_SPRITE} once and draws an icon with {@link icon} (static HTML) or
 * a `<use href="#i-<name>">` element (preloads). Inline only, so the pages' CSP stays closed.
 */

export const ICON_NAMES = [
  'gold',
  'diamond',
  'xp',
  'level',
  'ball',
  'potion',
  'revive',
  'battle',
  'clock',
  'heart',
  'shiny',
  'map',
  'catch',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** 16×16 drawings, by name. */
const SHAPES: Record<IconName, string> = {
  gold: `<circle cx="8" cy="8" r="6.5" fill="#f2c94c" stroke="#b8901f"/><circle cx="8" cy="8" r="3.8" fill="none" stroke="#b8901f"/>`,
  diamond: `<path d="M4 2.5h8l3 4-7 8-7-8z" fill="#6fd3f7" stroke="#2a8db5"/><path d="M1 6.5h14M5.5 6.5 8 14.5l2.5-8M4 2.5l1.5 4M12 2.5l-1.5 4" fill="none" stroke="#2a8db5" stroke-width=".8"/>`,
  xp: `<path d="M8 1.2l2 4.3 4.7.5-3.5 3.2 1 4.6L8 11.5l-4.2 2.3 1-4.6L1.3 6l4.7-.5z" fill="#5c9ded" stroke="#2f6bb5"/>`,
  level: `<path d="M8 2l5.5 6H10v6H6V8H2.5z" fill="#9be39f" stroke="#3f8f45"/>`,
  ball: `<circle cx="8" cy="8" r="6.5" fill="#f4f4f4" stroke="#222"/><path d="M1.5 8a6.5 6.5 0 0 1 13 0z" fill="#e53935" stroke="#222"/><circle cx="8" cy="8" r="2" fill="#f4f4f4" stroke="#222" stroke-width="1.2"/>`,
  potion: `<path d="M6 1.5h4v4l3.5 6a2 2 0 0 1-1.7 3H4.2a2 2 0 0 1-1.7-3L6 5.5z" fill="#b388ff" stroke="#6a3fbf"/><path d="M5.5 1.5h5" stroke="#6a3fbf" stroke-width="1.4"/>`,
  revive: `<path d="M8 1l2 5h5l-4 3.2 1.6 5L8 11l-4.6 3.2 1.6-5L1 6h5z" fill="#ffd54f" stroke="#b28704"/><path d="M8 5.5v5M5.5 8h5" stroke="#b28704" stroke-width="1.4"/>`,
  battle: `<path d="M2 2l7 7M14 2 7 9" stroke="#cfd8dc" stroke-width="1.8"/><path d="M3.5 10.5l2 2M12.5 10.5l-2 2M1.8 14.2l2.5-2.5M14.2 14.2l-2.5-2.5" stroke="#a1887f" stroke-width="1.8"/>`,
  clock: `<circle cx="8" cy="8" r="6.5" fill="#37474f" stroke="#b0bec5"/><path d="M8 4v4l2.8 1.8" fill="none" stroke="#eceff1" stroke-width="1.4"/>`,
  heart: `<path d="M8 14S1.5 9.8 1.5 5.6A3.3 3.3 0 0 1 8 4a3.3 3.3 0 0 1 6.5 1.6C14.5 9.8 8 14 8 14z" fill="#66bb6a" stroke="#2e7d32"/>`,
  shiny: `<path d="M8 .8l1.4 5.8L15.2 8l-5.8 1.4L8 15.2 6.6 9.4.8 8l5.8-1.4zM13 1.5l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z" fill="#ffe082" stroke="#c79a00" stroke-width=".7"/>`,
  map: `<path d="M8 15s-5-5.2-5-8.5a5 5 0 0 1 10 0C13 9.8 8 15 8 15z" fill="#ef5350" stroke="#a52a2a"/><circle cx="8" cy="6.5" r="1.8" fill="#fff"/>`,
  catch: `<circle cx="8" cy="8" r="6.5" fill="#f4f4f4" stroke="#222"/><path d="M1.5 8a6.5 6.5 0 0 1 13 0z" fill="#43a047" stroke="#222"/><path d="M5 8.2l2 2 4-4" fill="none" stroke="#fff" stroke-width="1.6"/>`,
};

/** Hidden `<svg>` defining every icon as a symbol `#i-<name>`. */
export const ICON_SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${ICON_NAMES.map(
  (name) => `<symbol id="i-${name}" viewBox="0 0 16 16">${SHAPES[name]}</symbol>`,
).join('')}</svg>`;

/** CSS for `.icon`, to add to a page's styles. */
export const ICON_CSS = `
  .icon { width: 14px; height: 14px; flex: none; vertical-align: -2px; margin-right: 4px; }
`;

/** An icon as static HTML. */
export function icon(name: IconName): string {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}
