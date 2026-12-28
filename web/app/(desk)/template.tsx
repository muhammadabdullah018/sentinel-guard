/** Next makes this again for every screen, so each one arrives with a short rise. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="appear">{children}</div>;
}
