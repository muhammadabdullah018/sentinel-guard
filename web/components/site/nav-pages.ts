/** The pages in the bar, the menu and the footer. A plain file, so server and client parts can both read it. */
export const PAGES = [
  { href: "/how-it-works", name: "How it works" },
  { href: "/product", name: "Product" },
  { href: "/security", name: "Security" },
  { href: "/research", name: "Research" },
  { href: "/about", name: "About" },
] as const;
