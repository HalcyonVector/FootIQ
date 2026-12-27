/**
 * FootIQ — generic custom-select upgrade. Wraps a native <select> in a
 * translucent glass dropdown UI while keeping the <select> itself in the
 * DOM (hidden, not removed) as the source of truth, so any existing code
 * that reads `.value` or listens for `change` on these elements keeps
 * working completely unchanged. Only what the OPENED menu looks like
 * changes — a native <select>'s option list is OS-rendered and can't be
 * styled to match the app's glass aesthetic at all, which was the actual
 * limitation this works around.
 *
 * Call upgradeSelects() again after anything dynamically repopulates a
 * <select>'s options (e.g. Explore's category -> metric list) or replaces
 * a select's outer HTML (e.g. Compare's renderSlots()) — it's idempotent
 * and safe to call as often as needed.
 */

function _buildCustomSelect(selectEl) {
  selectEl.dataset.csUpgraded = "1";
  selectEl.classList.add("cs-native");
  selectEl.tabIndex = -1; // the button below takes the focus, so Tab stops here once
  selectEl.setAttribute("aria-hidden", "true");
  const fieldLabel = (
    selectEl.closest(".filter-group")?.querySelector("label")?.textContent ||
    selectEl.getAttribute("aria-label") ||
    ""
  ).trim();

  const wrap = document.createElement("div");
  wrap.className = "custom-select";
  selectEl.parentNode.insertBefore(wrap, selectEl);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "custom-select-btn";
  const labelSpan = document.createElement("span");
  labelSpan.className = "custom-select-label";
  const arrow = document.createElement("span");
  arrow.className = "dd-arrow";
  arrow.textContent = "▾";
  btn.appendChild(labelSpan);
  btn.appendChild(arrow);

  const menu = document.createElement("div");
  menu.className = "custom-select-menu";

  wrap.appendChild(selectEl);
  wrap.appendChild(btn);
  wrap.appendChild(menu);

  function render() {
    const selOpt = selectEl.options[selectEl.selectedIndex];
    labelSpan.textContent = selOpt ? selOpt.text : "";
    const full = labelSpan.textContent,
      at = full.indexOf(" (");
    if (at > 0) {
      // a note in brackets can be hidden where the button is narrow
      const note = document.createElement("span");
      note.className = "cs-note";
      note.textContent = full.slice(at);
      labelSpan.textContent = full.slice(0, at);
      labelSpan.appendChild(note);
    }
    if (fieldLabel) btn.setAttribute("aria-label", `${fieldLabel}: ${labelSpan.textContent}`);
    menu.innerHTML = "";
    let lastGroup = null;
    [...selectEl.options].forEach((opt, i) => {
      // a native <optgroup> becomes a small heading above its first option (headings are not items)
      const group =
        opt.parentElement && opt.parentElement.tagName === "OPTGROUP"
          ? opt.parentElement.label
          : null;
      if (group && group !== lastGroup) {
        const head = document.createElement("div");
        head.className = "custom-select-group";
        head.textContent = group;
        menu.appendChild(head);
      }
      lastGroup = group;
      const item = document.createElement("div");
      item.className = "custom-select-item" + (i === selectEl.selectedIndex ? " active" : "");
      item.textContent = opt.text;
      item.addEventListener("click", () => {
        if (selectEl.selectedIndex !== i) {
          selectEl.selectedIndex = i;
          selectEl.dispatchEvent(new Event("change", { bubbles: true }));
        }
        wrap.classList.remove("open");
      });
      menu.appendChild(item);
    });
  }

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !wrap.classList.contains("open");
    document.querySelectorAll(".custom-select.open").forEach((w) => w.classList.remove("open"));
    if (willOpen) {
      _positionMenu(wrap, btn);
      wrap.classList.add("open");
      _kbSetActive(menu, selectEl.selectedIndex);
    }
  });
  menu.addEventListener("click", (e) => e.stopPropagation());
  selectEl.addEventListener("change", render);

  // ── Keyboard nav: the native <select> this replaces already supported
  // arrow keys, Enter, Escape, Home/End for free — a plain clickable div
  // doesn't, so that's rebuilt here rather than just left worse than before.
  btn.addEventListener("keydown", (e) => {
    const items = _menuItems(menu);
    if (!items.length) return;
    const isOpen = wrap.classList.contains("open");

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        document.querySelectorAll(".custom-select.open").forEach((w) => w.classList.remove("open"));
        _positionMenu(wrap, btn);
        wrap.classList.add("open");
        _kbSetActive(menu, selectEl.selectedIndex);
        return;
      }
      const cur = items.findIndex((i) => i.classList.contains("kb-active"));
      const next =
        e.key === "ArrowDown"
          ? Math.min((cur === -1 ? selectEl.selectedIndex : cur) + 1, items.length - 1)
          : Math.max((cur === -1 ? selectEl.selectedIndex : cur) - 1, 0);
      _kbSetActive(menu, next);
    } else if (e.key === "Home" && isOpen) {
      e.preventDefault();
      _kbSetActive(menu, 0);
    } else if (e.key === "End" && isOpen) {
      e.preventDefault();
      _kbSetActive(menu, items.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      if (isOpen) {
        e.preventDefault();
        const active = items.findIndex((i) => i.classList.contains("kb-active"));
        if (active !== -1) items[active].click();
      }
      // else: let the native click-on-Enter/Space open it, handled by the button itself.
    } else if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      wrap.classList.remove("open");
    }
  });

  wrap._csRender = render;
  render();
}

// Opens downward by default, but flips above the button when there isn't
// enough room below (e.g. a dropdown near the bottom of a short page) —
// otherwise the menu just spills past the viewport/footer instead of
// clipping or scrolling into view.
function _positionMenu(wrap, btn) {
  const rect = btn.getBoundingClientRect();
  const menuMaxHeight = 260; // matches .custom-select-menu's max-height
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  const dropUp = spaceBelow < menuMaxHeight + 12 && spaceAbove > spaceBelow;
  wrap.classList.toggle("drop-up", dropUp);
}

const _menuItems = (menu) => [...menu.querySelectorAll(".custom-select-item")];

function _kbSetActive(menu, idx) {
  const items = _menuItems(menu);
  items.forEach((item, i) => item.classList.toggle("kb-active", i === idx));
  const target = items[idx];
  if (target) target.scrollIntoView({ block: "nearest" });
}

function upgradeSelects(root = document) {
  root
    .querySelectorAll(
      "select.filter-select:not([data-cs-upgraded]), select.slot-season-sel:not([data-cs-upgraded])",
    )
    .forEach(_buildCustomSelect);

  // Re-sync labels/menus for already-upgraded selects whose OPTIONS may
  // have just changed underneath them (e.g. Explore's metric list).
  root.querySelectorAll("select.cs-native[data-cs-upgraded]").forEach((sel) => {
    const wrap = sel.closest(".custom-select");
    if (wrap && wrap._csRender) wrap._csRender();
  });
}

document.addEventListener("click", () => {
  document.querySelectorAll(".custom-select.open").forEach((w) => w.classList.remove("open"));
});

document.addEventListener("DOMContentLoaded", () => upgradeSelects());

// ─────────────────────────────────────────────────────────────────────────────
// Keyboard and screen-reader support for the two hand-built lists: player search
// results, and the league menu with its logos. Both already work by click, so the
// keys only move a highlight and click the highlighted row.
// ─────────────────────────────────────────────────────────────────────────────
let _listSeq = 0;

function _keyList(list, rowSelector, owner) {
  if (!list.id) list.id = `key-list-${++_listSeq}`;
  list.setAttribute("role", "listbox");
  owner.setAttribute("aria-controls", list.id);
  const rows = () => [...list.querySelectorAll(rowSelector)];
  return {
    rows,
    active: () => rows().findIndex((r) => r.classList.contains("kb-active")),
    mark(i) {
      rows().forEach((r, k) => {
        r.setAttribute("role", "option");
        r.id = `${list.id}-${k}`;
        r.classList.toggle("kb-active", k === i);
        r.setAttribute("aria-selected", k === i ? "true" : "false");
      });
      const row = rows()[i];
      if (row) {
        owner.setAttribute("aria-activedescendant", row.id);
        row.scrollIntoView({ block: "nearest" });
      } else owner.removeAttribute("aria-activedescendant");
    },
  };
}

/** Arrow keys, Enter and Escape for a search box and the results drawn under it. */
function wireSearchKeys(input, list) {
  const keys = _keyList(list, ".result-item[data-player]", input);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  if (!input.getAttribute("aria-label")) input.setAttribute("aria-label", "Search for a player");
  const isOpen = () => list.classList.contains("active");
  const sync = () => input.setAttribute("aria-expanded", String(isOpen()));
  new MutationObserver(sync).observe(list, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => keys.mark(-1)).observe(list, { childList: true }); // new results: nothing highlighted yet
  sync();

  input.addEventListener("keydown", (e) => {
    const n = keys.rows().length;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      e.preventDefault();
      list.classList.add("active");
      const cur = keys.active();
      keys.mark(e.key === "ArrowDown" ? (cur + 1) % n : (cur <= 0 ? n : cur) - 1);
    } else if (e.key === "Enter" && isOpen() && n) {
      e.preventDefault();
      keys.rows()[Math.max(keys.active(), 0)].click(); // Enter alone takes the first result
    } else if (e.key === "Escape" && isOpen()) {
      e.preventDefault();
      list.classList.remove("active");
    } else if (e.key === "Tab") {
      list.classList.remove("active");
    }
  });
}

/** The same keys, plus Space, Home and End, for a menu opened by a box (the league picker). */
function wireMenuKeys(wrap, box, menu, label) {
  const keys = _keyList(menu, ".dd-item", box);
  box.tabIndex = 0;
  box.setAttribute("role", "combobox");
  box.setAttribute("aria-haspopup", "listbox");
  box.setAttribute("aria-label", label);
  const isOpen = () => wrap.classList.contains("open");
  const chosen = () =>
    Math.max(
      keys.rows().findIndex((r) => r.classList.contains("active")),
      0,
    );
  new MutationObserver(() => box.setAttribute("aria-expanded", String(isOpen()))).observe(wrap, {
    attributes: true,
    attributeFilter: ["class"],
  });
  box.setAttribute("aria-expanded", "false");

  box.addEventListener("keydown", (e) => {
    const n = keys.rows().length;
    if (!n) return;
    const moves = {
      ArrowDown: (c) => Math.min(c + 1, n - 1),
      ArrowUp: (c) => Math.max(c - 1, 0),
      Home: () => 0,
      End: () => n - 1,
    };
    if (!isOpen()) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        wrap.classList.add("open");
        keys.mark(chosen());
      }
    } else if (moves[e.key]) {
      e.preventDefault();
      keys.mark(moves[e.key](keys.active() === -1 ? chosen() : keys.active()));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      keys.rows()[keys.active() === -1 ? chosen() : keys.active()].click();
    } else if (e.key === "Escape") {
      e.preventDefault();
      wrap.classList.remove("open");
    } else if (e.key === "Tab") {
      wrap.classList.remove("open");
    }
  });
}
