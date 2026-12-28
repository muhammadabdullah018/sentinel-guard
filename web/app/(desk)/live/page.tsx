import type { Metadata } from "next";
import { LiveFeed } from "@/components/live-feed";

export const metadata: Metadata = { title: "Live Dashboard" };

export default function LiveDashboard() {
  // Both values are public by design. Row rules in the database decide what they can read.
  return <LiveFeed url={process.env.SUPABASE_URL ?? ""} publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY ?? ""} />;
}
