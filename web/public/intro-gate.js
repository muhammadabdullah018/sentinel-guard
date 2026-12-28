// Runs before the first paint: no opening for a returning visitor, on an inner page or with reduced motion.
try {
  const site = document.currentScript.parentElement;
  if (location.pathname !== "/welcome" || location.search.includes("intro=0") || sessionStorage.getItem("sg-intro-seen") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    site.dataset.intro = "skip";
  } else {
    // Skip and Escape work before the page's own scripts have arrived. Later loader.tsx answers them.
    const skip = (e) => {
      const cover = document.querySelector(".opening");
      if (!cover || "ready" in cover.dataset || !(e.key === "Escape" || (e.type === "click" && e.target.closest(".opening-skip")))) return;
      site.dataset.intro = "skip";
      sessionStorage.setItem("sg-intro-seen", "1");
    };
    addEventListener("click", skip);
    addEventListener("keydown", skip);
  }
} catch (e) {}
