import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "Altana Skills, protocol know-how for AI agents";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image() {
  return ogCard(
    "Skills your agent can trust",
    "Protocol know-how for AI agents, tested on forks of mainnet, always inside limits you set.",
  );
}
