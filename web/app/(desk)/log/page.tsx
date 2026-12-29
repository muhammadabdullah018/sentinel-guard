import type { Metadata } from "next";
import { AuditLog } from "@/components/audit-log";

export const metadata: Metadata = { title: "Audit Log" };

export default function Page() {
  return <AuditLog url={process.env.SUPABASE_URL ?? ""} publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY ?? ""} />;
}
