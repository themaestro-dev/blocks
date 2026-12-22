/**
 * Text stays text. ECharts shows a tooltip as HTML, so every string a tooltip is built from (a title, a category,
 * a series name, a figure) goes through here first: what comes out has no character that opens an element or an
 * attribute, so `<img src=x onerror=alert(1)>` is shown as those characters and creates nothing.
 */
export function escapeHtml(text: unknown): string {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("`", "&#96;");
}
