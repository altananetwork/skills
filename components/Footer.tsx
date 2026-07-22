import { site } from "@/lib/site";

export function Footer() {
  return (
    <footer>
      <div className="wrap foot">
        <img src="/assets/logo-white.svg" alt="Altana" />
        <nav>
          <a href={site.docsUrl}>Docs</a>
          <a href={site.githubUrl}>GitHub</a>
          <a href={site.xUrl}>X</a>
          <a href="/llms.txt">llms.txt</a>
        </nav>
        <div className="copy">© 2026 Altana Network</div>
      </div>
    </footer>
  );
}
