import React from "react";
import ReactDOM from "react-dom/client";
import "leaflet/dist/leaflet.css";
import "./styles.css";
import App from "./App.jsx";
import "@fontsource-variable/geist";
import "./strata-theme.css";
// Lapisan desain Strata Pro: token tambahan + kerangka (header, sidebar, status, peta). Harus PALING akhir.
import "./strata-pro.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
