import { Link, NavLink } from "react-router-dom";

export function Nav() {
  return (
    <header>
      <div className="wrap nav">
        <Link to="/" className="logo" aria-label="Altana home">
          <img src="/assets/logo-dark.svg" alt="Altana" />
        </Link>
        <nav className="nav-links">
          <NavLink to="/" className={({ isActive }) => (isActive ? "active" : undefined)} end>
            Skills
          </NavLink>
          <a href="https://docs.altana.network">Docs</a>
          <a href="#">Arena</a>
          <a href="#">Explorer</a>
        </nav>
        <div className="nav-cta">
          <Link to="/submit" className="btn btn-ghost btn-sm">
            Submit a skill
          </Link>
          <a href="#" className="btn btn-primary btn-sm">
            Open app
          </a>
        </div>
      </div>
    </header>
  );
}
