import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { App } from "./App";
import { Catalog } from "./pages/Catalog";
import { SkillDetail } from "./pages/SkillDetail";
import { Submit } from "./pages/Submit";
import "./styles.css";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Catalog /> },
      { path: "skill/:id", element: <SkillDetail /> },
      { path: "submit", element: <Submit /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);
