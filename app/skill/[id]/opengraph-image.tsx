import { getEntry, getRegistry } from "@/lib/data";
import { chainLabel } from "@/lib/registry";
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const alt = "Altana skill";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export function generateStaticParams() {
  return getRegistry().map((e) => ({ id: e.id }));
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const entry = getEntry(id);
  const name = entry?.name || id;
  const chain = chainLabel(entry?.chain || "");
  const sub = entry?.description || "Protocol know-how for AI agents.";
  return ogCard(name, `${chain ? `${chain}. ` : ""}${sub}`);
}
