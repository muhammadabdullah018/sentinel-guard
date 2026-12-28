import "../(site)/base.css";
import "../(site)/auth.css";

/** Next loads the styles of a layout with its "not found" page, but not the styles that page asks for itself. */
export default function LostLayout({ children }: { children: React.ReactNode }) {
  return children;
}
