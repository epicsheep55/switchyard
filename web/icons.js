// Twenty-four unit, stroke-based control glyphs.
const drawings = {
  ticket: '<path d="M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6zM14 5v2m0 4v2m0 4v2"/>',
  simulate:
    '<path d="M4 8h8m5 0h3M4 16h3m5 0h8"/><circle cx="14.5" cy="8" r="2.5"/><circle cx="9.5" cy="16" r="2.5"/>',
  diagram: '<path d="M3 6h4c4 0 5 12 10 12h4M3 18h4c4 0 5-12 10-12h4"/>',
  graph:
    '<path d="m7 7 10 3M7 17l10-5M5 8v7"/><circle cx="5" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="11" r="3"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 15h18M10 9v11"/>',
  guide:
    '<circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.8 2.8 0 0 1 5.6.3c0 2.5-2.8 2.5-2.8 4.2M12 16.8h.01"/>',
  github:
    '<path d="M9 21v-3.1c-4.4 1.4-4.4-2-6-2.5M15 21v-3.2c0-.8-.1-1.6-.7-2 3.2-.4 6-1.5 6-6a4.8 4.8 0 0 0-1.4-3.4 4.6 4.6 0 0 0-.1-3.5s-1.2-.3-3.8 1.4a12.4 12.4 0 0 0-6 0C6.4 2.6 5.2 2.9 5.2 2.9a4.6 4.6 0 0 0-.1 3.5 4.8 4.8 0 0 0-1.4 3.4c0 4.5 2.8 5.6 6 6-.5.4-.7 1.1-.7 2"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  night: '<path d="M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  link: '<path d="M10 6l2-2a5.7 5.7 0 1 1 8 8l-3 3a5.5 5.5 0 0 1-8 0M14 18l-2 2a5.7 5.7 0 1 1-8-8l3-3a5.5 5.5 0 0 1 8 0"/>',
  cube: '<path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  shrink: '<path d="M9 4v5H4m16 0h-5V4m-6 16v-5H4m16 0h-5v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  focus:
    '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>',
  reset: '<path d="M4 4v6h6M4 10a8.3 8.3 0 1 1 .9 6.6"/>',
  prev: '<path d="M6 5v14M18 6 9.5 12l8.5 6z" fill="currentColor"/>',
  next: '<path d="M18 5v14M6 6l8.5 6L6 18z" fill="currentColor"/>',
  play: '<path d="M6.5 4.5 19.5 12l-13 7.5z" fill="currentColor"/>',
  pause: '<path d="M6.5 5h3v14h-3zm8 0h3v14h-3z" fill="currentColor"/>',
  conflict:
    '<path d="M10 4a2.3 2.3 0 0 1 4 0l8 13.5a2 2 0 0 1-1.8 3H3.8a2 2 0 0 1-1.8-3Z"/><path d="M12 9v4.5m0 3h.01"/>',
  deadlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  complete: '<circle cx="12" cy="12" r="9"/><path d="m7.7 12 3 3 5.7-6"/>',
  guard: '<path d="m12 2 8 3v6c0 4.9-3.4 8.6-8 11-4.6-2.4-8-6.1-8-11V5zM8.5 11.5l2.3 2.3 4.7-4.7"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  swap: '<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
  random:
    '<path d="M3 6h3c5.5 0 6.5 12 12 12h3m-3-3 3 3-3 3M3 18h3c1.9 0 2.9-1 4-2.5M14 9c1-1.7 2-3 4-3h3m-3-3 3 3-3 3"/>',
  save: '<path d="M12 3v12M7 10l5 5 5-5M4 16v4h16v-4"/>',
  load: '<path d="M12 15V3M7 8l5-5 5 5M4 16v4h16v-4"/>',
  signal:
    '<rect x="7" y="2" width="10" height="16" rx="4"/><path d="M12 18v4M12 7h.01M12 13h.01" stroke-width="2.6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
}
export function icon(name) {
  if (!Object.hasOwn(drawings, name)) throw new Error('Unknown icon')
  return `<svg viewBox="0 0 24 24" class="glyph" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawings[name]}</svg>`
}
export function paintIcons(el) {
  for (const span of el.querySelectorAll('[data-icon]')) span.replaceWith(fragmentIcon(span.dataset.icon))
}
function fragmentIcon(name) {
  const el = document.createElement('span')
  el.innerHTML = icon(name)
  return el.firstChild
}
