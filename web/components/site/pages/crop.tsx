import type { ComponentProps } from "react";
import { MetalStill } from "@/components/site/metal";

/** A piece of the metal object, cut to the shape the page gives it. Decoration only. */
export function Crop({ className, drift = 6, ...still }: { className: string; drift?: number } & Omit<ComponentProps<typeof MetalStill>, "className">) {
  return (
    <div className={`pg-crop ${className}`} aria-hidden="true">
      <div className="pg-crop-in" data-drift={drift}>
        <MetalStill {...still} className="pg-crop-art" />
      </div>
    </div>
  );
}
