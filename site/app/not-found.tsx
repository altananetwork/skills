import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found · Altana Skills",
  description: "That page does not exist on the Altana skills catalog.",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <div className="wrap">
      <div className="state">
        That page does not exist. <Link href="/">Back to all skills</Link>
      </div>
    </div>
  );
}
