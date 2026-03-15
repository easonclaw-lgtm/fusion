import ReactDOM from "react-dom/client";
import { App } from "./App.js";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Missing #root container for Fusion local interface.");
}

ReactDOM.createRoot(root).render(<App />);
