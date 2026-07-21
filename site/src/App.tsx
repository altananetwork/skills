import { Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";

export function App() {
  const { pathname, hash } = useLocation();

  // Reset scroll on route change; honor #use / #hash anchors when present.
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <>
      <Nav />
      <Outlet />
      <Footer />
    </>
  );
}
