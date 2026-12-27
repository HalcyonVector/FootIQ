// Changing tab: tells the stylesheet which way the visitor is going, so each page can arrive its own way
// (css/site/, "Changing tab"). Loaded in the head: the browser asks for this before the first frame of the new page.
(() => {
  const root = document.documentElement,
    isHome = (u) => {
      try {
        const x = new URL(u);
        return x.origin === location.origin && x.pathname === "/";
      } catch (e) {
        return false;
      }
    };
  const came = performance.getEntriesByType("navigation")[0],
    from = document.referrer;
  const inside = came && came.type === "navigate" && from.startsWith(location.origin + "/");
  if (inside && isHome(location.href) && !isHome(from)) root.classList.add("from-tab"); // the landing camera swoops down (landing.js)
  // lists and bars play their entrance only while the page is arriving, not each time a filter changes
  root.classList.add("arriving");
  setTimeout(() => root.classList.remove("arriving"), 2200);

  addEventListener("pageswap", (e) => {
    // leaving for the landing page: the whole page falls as one picture, header included
    const to = e.activation && e.activation.entry && e.activation.entry.url;
    if (e.viewTransition && to && isHome(to) && !isHome(location.href))
      root.classList.add("falling");
  });
  addEventListener("pagereveal", (e) => {
    root.classList.remove("falling");
    if (!e.viewTransition || !e.viewTransition.types) return;
    const a = window.navigation && navigation.activation,
      was = (a && a.from && a.from.url) || from,
      here = isHome(location.href);
    if (here !== isHome(was)) e.viewTransition.types.add(here ? "to-home" : "from-home");
  });
})();
