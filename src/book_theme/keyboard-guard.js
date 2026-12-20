// mdBook 0.5.4 prüft nur input/select/textarea; Editoren sind oft contenteditable oder im Shadow DOM.
// shortcut: globaler Helfer aus mdBook 0.5.4; bei einem mdBook-Upgrade erneut prüfen.
(() => {
  const original = window.mdbook_something_else_has_focus;
  if (typeof original !== 'function') return;

  const interactive = [
    '[contenteditable]:not([contenteditable="false"])',
    'py-editor',
    'playground-html-css',
    '.thebe-cell',
    '.ods-table',
    '.handsontable',
    'codapi-snippet',
    '.codapi',
    '.cm-editor',
  ].join(',');

  window.mdbook_something_else_has_focus = (event) =>
    original(event) ||
    (event.composedPath?.() ?? [event.target]).some((node) => node.matches?.(interactive));
})();
