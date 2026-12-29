// Prüft Vorschau und Editor der Playgrounds: npm run build && node tests/browser.mjs
import { testBook } from './firefox.mjs';

await testBook(async ({ open, press, click, inPage, until }) => {
  const preview = () => document.querySelector('playground-preview')?.iframe?.contentDocument?.body?.innerText;
  const color = () => {
    const frame = document.querySelector('playground-preview').iframe.contentWindow;
    return frame.getComputedStyle(frame.document.querySelector('p')).backgroundColor;
  };

  await open('css-farben.html');
  await until(/Hallo Welt/, preview);
  await until(/^rgb\(255, 0, 0\)$/, color);

  // Text am Ende der letzten Zeile von index.html erscheint in der Vorschau.
  const [x, y] = await inPage(() => {
    const line = [...document.querySelector('playground-file-editor').shadowRoot.querySelector('playground-code-editor').shadowRoot.querySelectorAll('.cm-line')].at(-1);
    line.scrollIntoView({ block: 'center' });
    const { right, y, height } = line.getBoundingClientRect();
    return [Math.round(right - 5), Math.round(y + height / 2)];
  });
  await click(x, y);
  await press(...'Neu');
  await until(/Hallo Welt\s+Neu$/, preview);
});
