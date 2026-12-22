import type { ResolvedDashboard } from "@themaestro/charts";
import { hydrateRoot } from "react-dom/client";
import { App } from "./app.js";

const root = document.getElementById("root");
const data = document.getElementById("resolved");
if (root && data?.textContent) hydrateRoot(root, <App resolved={JSON.parse(data.textContent) as ResolvedDashboard} />);
