import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { MainApp } from "./components/MainApp";
import { OverlayWindow } from "./components/OverlayWindow";

const params = new URLSearchParams(window.location.search);
const isOverlayWindow = params.get("window") === "overlay";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isOverlayWindow ? <OverlayWindow /> : <MainApp />}
  </React.StrictMode>
);
