"use strict";

(() => {
  const japanese = new URLSearchParams(location.search).get("lang") === "ja";
  const pages = ["1.cover", "7", "9", "10", "14", "26", "35", "59", "80", "84backcover"];
  const folios = [null, 10, 14, 16, 24, 48, 64, 112, 154, null];
  const viewKey = "life-is-chaos.book-view.v1";
  const cartKey = "life-is-chaos.mock-cart";
  const image = document.getElementById("book-spread-image");
  const strip = document.querySelector(".book-thumbnails");
  const quantityOutput = document.getElementById("book-quantity");
  const less = document.getElementById("book-less");
  const more = document.getElementById("book-more");
  const add = document.querySelector(".book-add");
  const status = document.querySelector(".book-cart-status");

  function readStored(storageName, key, fallback) {
    try {
      return JSON.parse(window[storageName].getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function writeStored(storageName, key, value) {
    try {
      window[storageName].setItem(key, JSON.stringify(value));
    } catch {
      // The current view and cart still work when storage is unavailable.
    }
  }

  const saved = readStored("sessionStorage", viewKey, {});
  let selected = Number.isInteger(saved.selected) && saved.selected >= 0 && saved.selected < pages.length
    ? saved.selected : folios.indexOf(10);
  let quantity = Number.isSafeInteger(saved.quantity) && saved.quantity >= 1 ? saved.quantity : 1;
  const storedTotal = readStored("localStorage", cartKey, 0);
  let cartTotal = Number.isSafeInteger(storedTotal) && storedTotal >= 0 ? storedTotal : 0;
  let confirmationTimer;
  let drag = null;
  let dragged = false;

  if (japanese) {
    document.documentElement.lang = "ja";
    document.title = "愛というカオス";
    document.getElementById("book-title").textContent = document.title;
    const logo = document.querySelector(".site-mark");
    logo.href = "1J.html";
    logo.setAttribute("aria-label", "コンテンツ選択に戻る");
    const returnHome = document.querySelector(".book-home");
    returnHome.href = logo.href;
    returnHome.textContent = "ホームに戻る";
    const paragraphs = [
      "『愛というカオス』は、エドワード・N・ローレンツの『カオスのエッセンス』の抜粋と、日本から移住した私の両親へのインタビューを組み合わせた、日英二言語のアーティストブックです。二人がどのように出会い、惹かれ合っていったのかを、それぞれの言葉でたどります。",
      "カオス理論では、一定の規則に従うシステムでも、その先の変化を予測することが難しくなる場合を扱います。出発点のわずかな違いが時間とともに広がり、まったく異なる結果につながることがあります。これが「バタフライ効果」と呼ばれる現象です。非線形なシステムでは、原因の大きさと結果の大きさは、必ずしも比例しません。",
      "こうした考え方に重ねるのは、日本での入社研修、離れて暮らす間に交わした手紙、美術館でのデート、すれ違い、そして留学の計画をめぐる両親の記憶です。同じ出来事をそれぞれの視点から語る二人の言葉に耳を傾けると、一人ひとりの望みと、二人で下した決断が、関係を少しずつ形づくっていく様子が見えてきます。",
      "本書では、日本語と英語の本文に色分けした印を添え、カオス理論の一節と両親の語りを結びつけています。そのときには見えなかった可能性や、二人の人生が交わっていく道筋を、ページをめくりながら考える一冊です。",
    ];
    document.querySelectorAll(".book-description p").forEach((paragraph, index) => {
      paragraph.textContent = paragraphs[index];
    });
    document.querySelector(".book-gallery").setAttribute("aria-label", "本のプレビュー");
    strip.setAttribute("aria-label", "表紙または見開きを選ぶ");
    document.querySelector(".book-purchase").setAttribute("aria-label", "カートに入れる");
    document.querySelector(".book-quantity").setAttribute("aria-label", "数量");
    less.setAttribute("aria-label", "数量を減らす");
    more.setAttribute("aria-label", "数量を増やす");
    add.textContent = "カートに入れる";
    const languages = document.querySelector(".site-language");
    languages.setAttribute("aria-label", "表示言語");
    const trigger = languages.querySelector("button");
    trigger.lang = "ja";
    trigger.textContent = "日本語";
    trigger.setAttribute("aria-label", "日本語（現在の言語）");
    const other = languages.querySelector("a");
    other.href = "book.html";
    other.lang = other.hreflang = "en";
    other.textContent = "ENG";
  }

  function pageLabel(index) {
    if (index === 0) return japanese ? "表紙" : "Front cover";
    if (index === pages.length - 1) return japanese ? "裏表紙" : "Back cover";
    const start = folios[index];
    return japanese ? `${start}–${start + 1}ページ` : `Pages ${start}–${start + 1}`;
  }

  const thumbnails = pages.map((page, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "book-thumbnail";
    button.setAttribute("aria-label", pageLabel(index));
    const thumbnail = new Image();
    thumbnail.src = `assets/book-loop/${String(index + 1).padStart(2, "0")}.webp`;
    thumbnail.alt = "";
    thumbnail.draggable = false;
    button.append(thumbnail);
    button.addEventListener("click", (event) => {
      if (!dragged || event.detail === 0) select(index);
    });
    return button;
  });
  strip.append(...thumbnails);

  function keepInView(button) {
    const bounds = strip.getBoundingClientRect();
    const item = button.getBoundingClientRect();
    if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left;
    if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right;
  }

  function saveView() {
    writeStored("sessionStorage", viewKey, { selected, quantity });
  }

  function select(index, focus = false) {
    selected = index;
    const file = encodeURIComponent(`${pages[index]} Background Removed.png`);
    const path = `assets/preview%20book%20images/${file}`;
    if (image.getAttribute("src") !== path) image.src = path;
    image.alt = japanese ? `愛というカオス、${pageLabel(index)}` : `Love as Chaos, ${pageLabel(index).toLowerCase()}`;
    thumbnails.forEach((button, position) => {
      const current = position === index;
      button.setAttribute("aria-pressed", String(current));
      button.tabIndex = current ? 0 : -1;
    });
    const currentButton = thumbnails[index];
    if (focus) currentButton.focus({ preventScroll: true });
    keepInView(currentButton);
    saveView();
  }

  strip.addEventListener("keydown", (event) => {
    const index = thumbnails.indexOf(event.target);
    if (index < 0) return;
    const destinations = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(pages.length - 1, index + 1),
      Home: 0,
      End: pages.length - 1,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    select(destinations[event.key], true);
  });

  strip.addEventListener("wheel", (event) => {
    if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1;
    const before = strip.scrollLeft;
    strip.scrollLeft += event.deltaY * unit;
    if (strip.scrollLeft !== before) event.preventDefault();
  }, { passive: false });

  strip.addEventListener("pointerdown", (event) => {
    dragged = false;
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    drag = { pointer: event.pointerId, x: event.clientX, scroll: strip.scrollLeft };
  });
  strip.addEventListener("pointermove", (event) => {
    if (drag?.pointer !== event.pointerId || !(event.buttons & 1)) return;
    const distance = event.clientX - drag.x;
    if (!dragged) {
      if (Math.abs(distance) < 5) return;
      dragged = true;
      strip.dataset.dragging = "";
      strip.setPointerCapture(event.pointerId);
    }
    strip.scrollLeft = drag.scroll - distance;
  });
  function endDrag(event) {
    if (drag?.pointer !== event.pointerId) return;
    drag = null;
    delete strip.dataset.dragging;
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) strip.addEventListener(type, endDrag);

  function renderQuantity() {
    quantityOutput.value = String(quantity);
    less.disabled = quantity <= 1;
    more.disabled = quantity >= Number.MAX_SAFE_INTEGER;
    saveView();
  }

  less.addEventListener("click", () => {
    quantity = Math.max(1, quantity - 1);
    renderQuantity();
  });
  more.addEventListener("click", () => {
    quantity = Math.min(Number.MAX_SAFE_INTEGER, quantity + 1);
    renderQuantity();
  });

  add.addEventListener("click", () => {
    const persisted = readStored("localStorage", cartKey, cartTotal);
    if (Number.isSafeInteger(persisted) && persisted >= 0) cartTotal = persisted;
    cartTotal = Math.min(Number.MAX_SAFE_INTEGER, cartTotal + quantity);
    writeStored("localStorage", cartKey, cartTotal);
    status.textContent = japanese
      ? `${quantity}冊をカートに入れました（合計${cartTotal}冊）。`
      : `Added ${quantity} ${quantity === 1 ? "copy" : "copies"} to cart. ${cartTotal} in cart.`;
    clearTimeout(confirmationTimer);
    confirmationTimer = setTimeout(() => { status.textContent = ""; }, 3600);
  });

  select(selected);
  renderQuantity();
})();
