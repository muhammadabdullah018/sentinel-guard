import type { Metadata } from "next";
import { ModelLab } from "@/components/model-lab";
import type { Sample } from "@/components/scan-desk";
import samples from "@/lib/sample-pool.json";

export const metadata: Metadata = { title: "Model Lab" };

export default function Page() {
  return <ModelLab samples={samples as Sample[]} />;
}
