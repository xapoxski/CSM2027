import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./pos.css";
import "./pos-revenue.css";
import "./dashboard-stores.css";
import "./external.css";
import "./standalone-activity.css";
import "./activity-links.css";
import "./fixphone-theme.css";

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
