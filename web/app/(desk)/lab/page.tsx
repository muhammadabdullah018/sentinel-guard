import type { Metadata } from "next";
import { ModelLab } from "@/components/model-lab";
import samples from "@/lib/samples.json";

export const metadata: Metadata = { title: "Model Lab" };

export default function Page() {
  return <ModelLab start={samples[0]?.message ?? ""} />;
}
