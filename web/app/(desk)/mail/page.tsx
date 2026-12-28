import type { Metadata } from "next";
import { MailGuard } from "@/components/mail-guard";

export const metadata: Metadata = { title: "Mail Guard" };

export default function Page() {
  return <MailGuard />;
}
