import type { Metadata } from "next";
import { ConfigDesk } from "@/components/config-desk";

export const metadata: Metadata = { title: "System Config" };

export default function Page() {
  return <ConfigDesk />;
}
