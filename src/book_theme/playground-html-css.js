// <playground-html-css>: interaktive HTML/CSS-Beispiele (Editoren + Vorschau).
//   <script type="sample/html" filename="index.html"> ... </script>
//   <script type="sample/css" filename="style.css"> ... </script>
// Ohne filename gelten index.html / style.css; mehrere Dateien (z.B.
// index.html + subpage.html) werden 1:1 ins Projekt übernommen (kein Auto-Link).
// Vorschau wächst mit dem gerenderten Inhalt mit (Deckel per CSS/JS).
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

class PlaygroundHtmlCss extends HTMLElement {
  connectedCallback() {
    if (this._init) return;
    this._init = true;

    const sources = this.querySelectorAll('script[type^="sample/"]');
    if (!sources.length)
      return console.error("<playground-html-css> enthält weder HTML noch CSS.");

    const project = el("playground-project", {
      sandboxBaseUrl: new URL("../playground/", import.meta.url).href,
    });

    const box = el("div", { className: "playground-html-css-editors" });
    let entry;
    for (const s of sources) {
      const kind = s.getAttribute("type").split("/")[1];
      if (kind !== "html" && kind !== "css") continue;
      const name = s.getAttribute("filename") || (kind === "html" ? "index.html" : "style.css");
      if (kind === "html" && (name === "index.html" || !entry)) entry = name;

      s.textContent = s.textContent.trim();
      s.setAttribute("filename", name);
      project.append(s);

      const editor = el("playground-file-editor", { project, filename: name, lineNumbers: true });
      const section = el("div");
      section.append(el("div", { className: "playground-html-css-header", textContent: name }), editor);
      box.appendChild(section);
    }
    if (!box.children.length)
      return console.error("<playground-html-css> enthält keine unterstützten Dateien.");

    const preview = el("playground-preview", { project, className: "playground-html-css-preview" });
    preview.setAttribute("html-file", entry || "index.html");

    const root = el("div", { className: "playground-html-css" });
    root.append(box, preview);
    this.replaceChildren(project, root);

    requestAnimationFrame(() => {
      for (const editor of box.querySelectorAll("playground-file-editor")) {
        const content = editor.shadowRoot
          ?.querySelector("playground-code-editor")?.shadowRoot?.querySelector(".cm-content");
        content?.setAttribute("aria-label", editor.filename);
      }
    });

    // Die Dokumenthöhe reagiert auch auf nachgeladene Bilder und geänderte Fensterbreiten.
    const resize = new ResizeObserver(([entry]) => {
      const height = entry.target.offsetHeight;
      if (height) preview.style.height = `${Math.min(height + 41 + 8, 600)}px`; // Toolbar und Abstand
    });
    preview.updateComplete.then(() => {
      const frame = preview.iframe;
      frame.addEventListener("load", () => {
        resize.disconnect();
        const doc = frame.contentDocument;
        if (doc) resize.observe(doc.documentElement);
      });
    });
  }
}

customElements.define("playground-html-css", PlaygroundHtmlCss);
