/**
 * The app's own bars (the view selector and each account's toolbar) are small static pages
 * loaded as data: URLs into sandboxed views. They have no scripts; their preloads wire them.
 */

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; overflow: hidden; }
  body {
    display: flex; align-items: center; gap: 4px; padding: 0 6px;
    background: #2b2b2b; color: #ddd; border-bottom: 1px solid #111;
    font: 12px system-ui, sans-serif; white-space: nowrap;
  }
  button {
    height: 24px; min-width: 26px; padding: 0 8px; border: 1px solid #444; border-radius: 4px;
    background: #3a3a3a; color: inherit; font: inherit; cursor: pointer;
  }
  button:hover:enabled { background: #4a4a4a; }
  button:disabled { opacity: 0.4; cursor: default; }
  button[aria-pressed='true'] { background: #2f5f8f; border-color: #4a86c0; color: #fff; }
`;

/** A self-contained page as a data: URL; its CSP allows inline styles only. */
export function uiPageUrl(title: string, css: string, body: string): string {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${title}</title>
<style>${BASE_CSS}${css}</style>
</head>
<body>
${body}
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
