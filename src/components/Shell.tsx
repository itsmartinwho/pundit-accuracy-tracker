import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import './Shell.css';

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="mast">
        <div className="wrap mast-in">
          <Link to="/" className="mast-name poster" aria-label="Pundit Accuracy Tracker, home">
            <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true"><path d="M3 20h8v9H3zM12 12h8v17h-8zM21 4h8v25h-8z" fill="var(--right)" /><path d="M21 4h8v5h-8z" fill="var(--ink)" /></svg>
            <span>Pundit Accuracy Tracker</span>
          </Link>
          <nav aria-label="Pages">
            <NavLink to="/" end>People</NavLink>
            <NavLink to="/predictions">Predictions</NavLink>
            <NavLink to="/how">How it works</NavLink>
          </nav>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="foot">
        <div className="wrap foot-in">
          <span>By <a href="https://jjmartin.co">JJ Martin Quesada</a></span>
          <a href="https://github.com/itsmartinwho/pundit-accuracy-tracker">Code and data</a>
        </div>
      </footer>
    </>
  );
}
