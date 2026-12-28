import type { Metadata } from "next";
import { ScanDesk, type Sample } from "@/components/scan-desk";
import samples from "@/lib/samples.json";

export const metadata: Metadata = { title: "Threat Scan" };

export default function ThreatScan() {
  return <ScanDesk samples={samples as Sample[]} />;
}
