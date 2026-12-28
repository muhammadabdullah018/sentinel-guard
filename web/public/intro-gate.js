// Runs before the first paint: no opening for a returning visitor, on an inner page or with reduced motion.
try {
  if (location.pathname !== "/welcome" || location.search.includes("intro=0") || sessionStorage.getItem("sg-intro-seen") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.currentScript.parentElement.dataset.intro = "skip";
  }
} catch (e) {}
