import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Page not found" };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

/** Every address no other page has. */
export default function Lost() {
  notFound();
}
