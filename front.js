"use strict";

(() => {
  const switcher = document.querySelector(".site-language");
  const trigger = switcher.querySelector("button");
  const otherLanguage = switcher.querySelector("a");
  let pointerInside = false;

  function setOpen(open) {
    trigger.setAttribute("aria-expanded", String(open));
    otherLanguage.hidden = !open;
  }

  switcher.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    pointerInside = true;
    setOpen(true);
  });
  switcher.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    pointerInside = false;
    if (!otherLanguage.matches(":focus-visible")) setOpen(false);
  });
  trigger.addEventListener("click", (event) => {
    if (pointerInside && event.detail > 0) return;
    setOpen(otherLanguage.hidden);
  });
  switcher.addEventListener("focusout", (event) => {
    if (!pointerInside && !switcher.contains(event.relatedTarget)) setOpen(false);
  });
  switcher.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || otherLanguage.hidden) return;
    event.stopPropagation();
    trigger.focus();
    setOpen(false);
  });
})();

(() => {
  const stage = document.getElementById("front-stage");
  if (!stage) return;
  const menu = document.querySelector(".front-menu");
  const showLinks = [...menu.querySelectorAll("[data-show-preview]")];
  const book = document.getElementById("book-preview");
  const map = document.getElementById("map-preview");
  const previews = { book, map };
  const bookImage = book.querySelector("img");
  const mapImage = map.querySelector("svg");
  const band = mapImage.querySelector("[data-map-band]");
  const centerline = mapImage.querySelector("[data-map-center]");
  const monthGroup = mapImage.querySelector("[data-map-months]");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let active = null;
  let exitTimer = null;
  let intentTimer = null;
  let pendingChoice = null;
  let bookTimer = null;
  let frames = null;
  let frameIndex = 0;
  let samples = null;
  let animation = null;
  let previousTime = null;
  let heading = 0;
  let lift = 0;
  let overMap = false;

  const isJapanese = document.documentElement.lang === "ja";
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const months = names.map((name, index) => {
    const text = document.createElementNS(monthGroup.namespaceURI, "text");
    text.textContent = isJapanese ? `${index + 1}月` : name;
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.setAttribute("font-size", isJapanese ? ".046" : ".052");
    monthGroup.append(text);
    const angle = (index + 1) / 12 * Math.PI * 2;
    return { text, x: .85 * Math.sin(angle), y: -.85 * Math.cos(angle) };
  });

  function startBook() {
    frames ??= Array.from({ length: 10 }, (_, index) => {
      const frame = new Image();
      frame.src = `assets/book-loop/${String(index + 1).padStart(2, "0")}.webp`;
      return frame;
    });
    if (reduceMotion.matches || document.hidden || bookTimer !== null) return;
    bookTimer = setInterval(() => {
      const next = (frameIndex + 1) % frames.length;
      if (!frames[next].complete || !frames[next].naturalWidth) return;
      bookImage.src = frames[next].src;
      frameIndex = next;
    }, 450);
  }

  function drawMap() {
    const eased = lift * lift * (3 - 2 * lift);
    const rise = eased * 1.2;
    const camera = spiralGeometry.projector(54 + eased * 17, heading, 1.02, .25);
    const paths = spiralGeometry.bandPaths(samples, camera, rise, eased);
    band.setAttribute("d", paths.band);
    centerline.setAttribute("d", paths.center);
    for (const { text, x, y } of months) {
      const [left, top] = camera(x, y, rise / 2);
      text.setAttribute("x", left.toFixed(4));
      text.setAttribute("y", top.toFixed(4));
    }
  }

  function tick(time) {
    animation = null;
    if (active !== "map" || reduceMotion.matches || document.hidden) return;
    const elapsed = previousTime === null ? 0 : Math.min(50, time - previousTime);
    previousTime = time;
    heading = (heading + elapsed * .012) % 360;
    const target = overMap ? 1 : 0;
    const step = elapsed / 1250;
    lift = target > lift ? Math.min(target, lift + step) : Math.max(target, lift - step);
    drawMap();
    animation = requestAnimationFrame(tick);
  }

  function startMap() {
    if (!samples) {
      const events = Array.from({ length: 84 }, (_, index) => {
        const start = 3.1 + index * .478;
        const period = index % 11 === 0;
        return {
          span: { start, end: period ? start + 1.45 : start, point: !period },
          significance: (index * 7 + 3) % 11,
        };
      });
      samples = spiralGeometry.sample({ present: 45.4, birthAngle: .47 }, events);
    }
    drawMap();
    if (!reduceMotion.matches && !document.hidden && animation === null) animation = requestAnimationFrame(tick);
  }

  function stopMotion() {
    clearInterval(bookTimer);
    bookTimer = null;
    cancelAnimationFrame(animation);
    animation = null;
    previousTime = null;
  }

  function show(name) {
    pendingChoice = null;
    clearTimeout(intentTimer);
    clearTimeout(exitTimer);
    if (active === name) return;
    stopMotion();
    active = name;
    book.hidden = name !== "book";
    map.hidden = name !== "map";
    if (name === "book") startBook();
    if (name === "map") {
      lift = 0;
      startMap();
    }
  }

  function dismissLater() {
    clearTimeout(exitTimer);
    exitTimer = setTimeout(() => {
      if (!stage.matches(":hover") && !menu.matches(":hover") &&
          !stage.contains(document.activeElement) && !showLinks.includes(document.activeElement)) show(null);
    }, 280);
  }

  for (const link of showLinks) {
    const name = link.dataset.showPreview;
    link.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      clearTimeout(exitTimer);
      pendingChoice = name;
      clearTimeout(intentTimer);
      intentTimer = setTimeout(() => show(name), active ? 140 : 0);
    });
    link.addEventListener("pointerleave", () => {
      if (pendingChoice === name) clearTimeout(intentTimer);
      dismissLater();
    });
    link.addEventListener("pointerdown", (event) => {
      // A first tap opens the preview. The preview and a second tap both open the destination.
      if (event.pointerType === "touch" && active !== name) link.dataset.previewTap = "true";
    });
    link.addEventListener("focus", () => show(name));
    link.addEventListener("click", (event) => {
      if (!link.dataset.previewTap) return;
      delete link.dataset.previewTap;
      event.preventDefault();
      show(name);
    });
  }

  for (const region of [stage, menu]) {
    region.addEventListener("pointerenter", () => clearTimeout(exitTimer));
    region.addEventListener("pointerleave", dismissLater);
    region.addEventListener("focusout", dismissLater);
  }
  mapImage.addEventListener("pointerenter", (event) => { overMap = event.pointerType !== "touch"; });
  mapImage.addEventListener("pointerleave", () => { overMap = false; });
  map.addEventListener("focus", () => { overMap = true; });
  map.addEventListener("blur", () => { overMap = mapImage.matches(":hover"); });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !active) return;
    if (previews[active].contains(document.activeElement)) {
      showLinks.find((link) => link.dataset.showPreview === active).focus({ preventScroll: true });
    }
    show(null);
  });
  document.addEventListener("visibilitychange", resumeVisible);
  reduceMotion.addEventListener("change", resumeVisible);

  function resumeVisible() {
    stopMotion();
    if (document.hidden) return;
    if (active === "book") startBook();
    if (active === "map") {
      if (reduceMotion.matches) lift = 0;
      startMap();
    }
  }
})();
