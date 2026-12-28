import { Shell } from "@/components/shell";
import { SmoothScroll } from "@/components/smooth-scroll";

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return <><SmoothScroll /><Shell>{children}</Shell></>;
}
