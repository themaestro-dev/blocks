import { renderToString } from "react-dom/server";
import { App } from "./app.js";
import { saveAndResolve } from "./save.js";

/** The page's body, drawn on the server (every table is in it), and the resolved dashboard the client draws again. */
export async function render(): Promise<{ html: string; json: string }> {
  const { resolved } = await saveAndResolve();
  return {
    html: renderToString(<App resolved={resolved} />),
    // `<` is written as an escape, so that nothing in the data can end the script element it sits in.
    json: JSON.stringify(resolved).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029"),
  };
}
