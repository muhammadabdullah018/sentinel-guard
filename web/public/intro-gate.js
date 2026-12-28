// Runs before the first paint of /welcome: no intro for a returning visitor or with reduced motion.
try {
  if (location.search.includes("intro=0") || sessionStorage.getItem("sg-intro-seen") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.dataset.intro = "skip";
  }
} catch (e) {}
