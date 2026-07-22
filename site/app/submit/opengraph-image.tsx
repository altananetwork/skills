import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

// A nested segment does not inherit the root opengraph-image, so /submit needs
// its own. It gets a card that speaks to protocol teams rather than agents.
export const alt = "Put your protocol in every agent";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image() {
  return ogCard(
    "Put your protocol in every agent",
    "One markdown file, fork tested by Altana, then live for every AI agent on the network.",
  );
}
