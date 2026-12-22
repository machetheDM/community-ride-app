// The phone that moves: tabs, a card opening into its page, the basket, the stepper, lists, pull to refresh, photos.
// Only transform and opacity are animated, and nothing waits for an animation before it answers a tap.
(() => {
  const L = document.getElementById("live"), read = document.getElementById("live-read"), $ = (q, r = L) => r.querySelector(q), $$ = (q, r = L) => [...r.querySelectorAll(q)];
  const E1 = "cubic-bezier(.2,0,0,1)", SPRING = "linear(0,.21 9%,.62 22%,.9 34%,1.02 47%,1.03 56%,1.005 74%,1)";
  let still = matchMedia("(prefers-reduced-motion: reduce)").matches, slow = 1;
  const say = (t) => { read.textContent = t; }, nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const go = (el, kf, ms, o = {}) => (still || !el ? { finished: Promise.resolve(), cancel() {} } : el.animate(kf, { duration: ms * slow, easing: E1, fill: "backwards", ...o, delay: (o.delay || 0) * slow }));
  const done = (a) => a.finished.catch(() => {});
  const rise = (els) => els.slice(0, 9).forEach((e, i) => go(e, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], 320, { delay: i * 40 }));
  const pages = $$(".tabpage"), store = $(".store"), det = $(".details"), nav = $(".tabs"), base = $(".base"), scrim = $(".scrim");
  let tab = 0, card = null, from = null;

  // Tabs: the stop runs along the road (CSS) and the page follows in the same direction.
  function toTab(n) {
    if (n === tab) return; const d = n > tab ? 1 : -1, was = pages[tab], now = pages[n]; tab = n;
    $$("button", nav).forEach((b, i) => b.classList.toggle("on", i === n)); nav.style.setProperty("--on", n);
    pages.forEach((p) => (p.hidden = p !== now)); was.hidden = still; $(".scroll", now).scrollTop = 0;
    done(go(was, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-28 * d}px)` }], 120, { fill: "both" })).then(() => { was.getAnimations().forEach((a) => a.cancel()); if (pages[tab] !== was) was.hidden = true; });
    go(now, [{ opacity: 0, transform: `translateX(${36 * d}px)` }, { opacity: 1, transform: "none" }], 240, { delay: 40 });
    rise($$(".item,.shop,.tile,.row-shop", now)); say("Tabs: the stop travels along the road, and the page moves the same way. 240 to 320 ms.");
  }
  $$("button", nav).forEach((b, i) => b.addEventListener("click", () => toTab(i)));

  const link = (q, f) => $$(q, pages[0]).forEach((b) => b.addEventListener("click", f));
  link(".ban.y button,.sec button", () => toTab(1)); link(".ban.k button", () => toTab(2)); link(".ava", () => toTab(4));
  link(".wt,.here", () => say("Ride booking is not in these samples. It gets the same motion in the build.")); link(".h-top .round", () => say("Help keeps today’s design in these samples."));

  // A store slides in; its list arrives as soon as the data does.
  async function openStore() {
    store.style.pointerEvents = ""; store.getAnimations().forEach((a) => a.cancel()); store.hidden = false; $(".scroll", store).scrollTop = 0; const g = $(".grid", store); g.classList.add("loading");
    go(store, [{ transform: "translateX(100%)" }, { transform: "none" }], 320); go(base, [{ transform: "none" }, { transform: "translateX(-22%)" }], 320);
    say("Lists: grey shapes hold the place while the products load, then the cards arrive 40 ms apart. The wait here is pretend.");
    await nap(620 * slow); g.classList.remove("loading"); rise($$(".item", g));
  }
  async function closeStore() { store.style.pointerEvents = "none"; go(base, [{ transform: "translateX(-22%)" }, { transform: "none" }], 280); await done(go(store, [{ transform: "none" }, { transform: "translateX(100%)" }], 280, { fill: "both" })); if (store.style.pointerEvents === "") return; store.hidden = true; store.getAnimations().forEach((a) => a.cancel()); }
  $$("[data-store]").forEach((b) => b.addEventListener("click", openStore)); $(".back", store).addEventListener("click", closeStore);

  // A product card opens into its page: the photo itself travels and grows, the rest rises under it.
  const pager = $(".pager", det), track = $(".track", det), dots = $(".dots", det); let page = 0, count = 2;
  const place = () => { const p = $(".photo,.nophoto", card).getBoundingClientRect(), b = L.getBoundingClientRect(), k = b.width / 390; return `translate(${(p.left - b.left) / k}px,${(p.top - b.top) / k}px) scale(${p.width / k / 390})`; };
  const settle = () => { det.getAnimations({ subtree: true }).forEach((a) => a.cancel()); scrim.getAnimations().forEach((a) => a.cancel()); det.style.pointerEvents = ""; $$(".item").forEach((i) => (i.style.visibility = "")); };
  function openCard(c) {
    settle(); card = c; const src = $(".photo", c), pr = c.dataset.price || $("strong", c).textContent.replace(/\D/g, "").slice(0, -2);
    $("h3", det).textContent = $(".it b", c).textContent; $(".d-title strong", det).textContent = `R${pr}.00`; det.dataset.price = pr; $(".about", det).textContent = `${c.dataset.desc || $(".desc", c).textContent}.`;
    $(".step", det).dataset.q = 1; $(".step output", det).textContent = 1; count = src ? +c.dataset.photos || 1 : 1; page = 0; setPage(0, true); dots.style.visibility = count > 1 ? "visible" : "hidden"; $$(".photo", track).forEach((p, i) => { p.dataset.img = (src?.dataset.img || "x") + (i ? "b" : ""); p.classList.toggle("has", !!src && src.classList.contains("has") && !i); p.style.setProperty("--pic", src?.style.getPropertyValue("--pic") || "none"); });
    sums(); badge(); $(".scroll", det).scrollTop = 0; det.hidden = false; const at = place(); card.style.visibility = still ? "" : "hidden";
    go(scrim, [{ opacity: 0 }, { opacity: 1 }], 240, { fill: "both" }); go(pager, [{ transform: at }, { transform: "none" }], 400);
    go($(".d-hero svg", det), [{ opacity: 0 }, { opacity: 1 }], 200, { delay: 200 }); go($(".d-body", det), [{ opacity: 0, transform: "translateY(70px)" }, { opacity: 1, transform: "none" }], 320, { delay: 90 }); go($(".d-foot", det), [{ transform: "translateY(110%)" }, { transform: "none" }], 320, { delay: 90 }); go($(".d-bar", det), [{ opacity: 0 }, { opacity: 1 }], 200, { delay: 200 });
    say("Opening a product: its photo travels from the card and grows into the page. 400 ms. Press Back and it returns to the same card.");
  }
  async function closeCard() {
    const c = card; if (!c) return; setPage(0, true); c.style.visibility = "hidden"; const at = place(); card = null; det.style.pointerEvents = "none"; // taps reach the page below at once
    const fade = [{ opacity: 1 }, { opacity: 0 }]; for (const q of [".d-hero svg", ".d-body", ".d-foot", ".d-bar"]) go($(q, det), fade, 120, { fill: "both" });
    go(scrim, fade, 280, { fill: "both" }); await done(go(pager, [{ transform: "none" }, { transform: at }], 320, { fill: "both" }));
    if (card) return; det.hidden = true; settle();
  }
  L.addEventListener("click", (e) => { if (moved) return; const c = e.target.closest(".item"); if (c && !e.target.closest(".step")) openCard(c); });
  $(".d-bar .round", det).addEventListener("click", closeCard);

  // Photos: they follow the finger, and the dots follow the photo.
  function setPage(n, now) { page = Math.max(0, Math.min(count - 1, n)); const old = getComputedStyle(track).transform; track.style.transform = `translateX(${-390 * page}px)`; if (!now) go(track, [{ transform: old }, { transform: `translateX(${-390 * page}px)` }], 320, { easing: SPRING }); $$("i", dots).forEach((d, i) => d.classList.toggle("on", i === page)); }
  let moved = false;
  const drag = (el, axis, { start, move, end }) => {
    let s = null; const pt = (e) => (e.touches ? e.touches[0] || e.changedTouches[0] : e), k = () => L.getBoundingClientRect().width / 390;
    const on = (e) => { moved = false; if (start && !start(e)) return; const p = pt(e); s = { x: p.clientX, y: p.clientY, t: performance.now(), live: false }; };
    const mv = (e) => { if (!s) return; const p = pt(e), dx = (p.clientX - s.x) / k(), dy = (p.clientY - s.y) / k(); const a = axis === "x" ? dx : dy, b = axis === "x" ? dy : dx; if (!s.live) { if (Math.abs(b) > 8 && Math.abs(b) > Math.abs(a)) { s = null; return; } if (Math.abs(a) < 6 || (axis === "y" && a < 0)) return; s.live = true; } moved = true; if (e.cancelable) e.preventDefault(); move(a); s.a = a; };
    const up = () => { if (!s) return; const l = s; s = null; if (l.live) { end(l.a || 0, (l.a || 0) / (performance.now() - l.t)); setTimeout(() => (moved = false), 30); } };
    el.addEventListener("mousedown", on); addEventListener("mousemove", mv); addEventListener("mouseup", up); el.addEventListener("touchstart", on, { passive: true }); el.addEventListener("touchmove", mv, { passive: false }); el.addEventListener("touchend", up); el.addEventListener("touchcancel", up);
  };
  drag(pager, "x", { move: (a) => { const edge = (page === 0 && a > 0) || (page === count - 1 && a < 0); track.style.transform = `translateX(${-390 * page + (edge ? a * .28 : a)}px)`; }, end: (a, v) => { setPage(page + (a < -110 || v < -.45 ? 1 : a > 110 || v > .45 ? -1 : 0)); say("Photos: they stay under your finger, resist at the ends, and settle on a soft spring."); } });

  // Numbers roll the way they change.
  function roll(el, text, d) { if (el.textContent === String(text)) return; el.textContent = text; go(el, [{ transform: `translateY(${70 * d}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], 160); }
  const badge = () => { const n = $$(".prod", store).reduce((s, p) => s + +p.dataset.q, 0), b = $(".bag-n", det); b.textContent = n; b.hidden = !n; return n; };
  // Runs before the page's own handler changes the number, so the new one can roll in after it.
  L.addEventListener("click", (e) => { const b = e.target.closest(".step button"); if (!b) return; const box = b.closest("[data-q]"), d = b.classList.contains("plus") ? 1 : -1, was = +box.dataset.q; setTimeout(() => { if (+box.dataset.q === was) return; go($("output", box), [{ transform: `translateY(${70 * d}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], 160); if (box.classList.contains("prod")) { if (d > 0 && was === 0) go($(".minus", box), [{ transform: "translateX(40px)", opacity: 0 }, { transform: "none", opacity: 1 }], 200); if (d > 0) fly($(".photo,.nophoto", box), $(".basket .n", store)); } else { go($(".fee", det), [{ opacity: .2 }, { opacity: 1 }], 200); go($(".sum", det), [{ opacity: .2 }, { opacity: 1 }], 200); } badge(); say("Stepper: the number rolls up for more and down for less, and the totals follow. 160 ms."); }); }, true);

  // Added: a small copy of the photo flies to the basket. The basket has already counted it.
  function fly(a, b) {
    if (still) return; const B = L.getBoundingClientRect(), k = B.width / 390, p = a.getBoundingClientRect(), t = b.getBoundingClientRect(), S = 58;
    const x0 = (p.left + p.width / 2 - B.left) / k - S / 2, y0 = (Math.min(p.top + p.height / 2, B.bottom - 260 * k) - B.top) / k - S / 2, x1 = (t.left + t.width / 2 - B.left) / k - S / 2, y1 = (t.top + t.height / 2 - B.top) / k - S / 2;
    const f = document.createElement("div"), c = document.createElement("span"); f.className = "fly"; c.style.setProperty("--pic", a.style.getPropertyValue("--pic") || "none"); f.append(c); L.append(f);
    const o = { fill: "both" }; go(f, [{ transform: `translateX(${x0}px)` }, { transform: `translateX(${x1}px)` }], 480, { ...o, easing: "linear" });
    done(go(c, [{ transform: `translateY(${y0}px) scale(.5)`, easing: "cubic-bezier(.2,.6,.4,1)" }, { transform: `translateY(${Math.min(y0, y1) - 46}px) scale(1.1)`, offset: .45, easing: "cubic-bezier(.6,0,.9,.6)" }, { transform: `translateY(${y1}px) scale(.3)` }], 480, o)).then(() => { f.remove(); go(b, [{ transform: "scale(1)" }, { transform: "scale(1.28)", offset: .4 }, { transform: "scale(1)" }], 240); });
  }
  let addT; $(".add", det).addEventListener("click", (e) => {
    const n = +$(".step", det).dataset.q, name = $("h3", det).textContent, p = $$(".prod", store).find((x) => $(".it b", x).textContent === name), b = e.currentTarget;
    if (p) { p.dataset.q = +p.dataset.q + n; $(".step output", p).textContent = p.dataset.q; } sums(); badge(); fly(pager, $(".bag", det));
    clearTimeout(addT); b.textContent = "Added"; b.classList.add("ok"); go(b, [{ transform: "scale(.95)" }, { transform: "none" }], 200); addT = setTimeout(() => { b.classList.remove("ok"); sums(); }, 1100);
    say("Add to basket: the count changes at once, the photo flies over in 480 ms, and the button says Added.");
  });

  // Pull to refresh: the page gives, a stretch of road shows, and its lane lines run while it loads.
  const pull = (sc) => {
    const body = $(".pullbody", sc), ptr = $(".ptr", sc); let busy = false, y = 0; const set = (v) => { y = v; body.style.transform = v ? `translateY(${v}px)` : ""; ptr.style.opacity = Math.min(1, v / 50); $(".pin-i", ptr).style.transform = `translateY(${Math.min(0, v - 74)}px) scale(${Math.min(1, .5 + v / 150)})`; };
    const back = (to) => { const o = y; set(to); go(body, [{ transform: `translateY(${o}px)` }, { transform: `translateY(${to}px)` }], 280, { easing: E1 }); };
    const refresh = async () => { if (busy) return; busy = true; ptr.classList.add("run"); back(74); say("Pull to refresh: the pin drops and the lane lines run until fresh data arrives. The wait here is pretend."); await nap(1100 * slow); ptr.classList.remove("run"); back(0); busy = false; rise($$(".item", body)); };
    drag(sc, "y", { start: (e) => sc.scrollTop <= 0 && !busy && !e.target.closest(".banners,.tiles,.shops"), move: (a) => set(Math.max(0, 120 * (1 - Math.exp(-a / 170)))), end: () => (y > 62 ? refresh() : back(0)) }); return { set, refresh, back };
  };
  const P = $$(".pull").map(pull);

  // "Show me": plays each one from wherever the phone is.
  const home = async () => { if (!det.hidden) await closeCard(); if (!store.hidden) await closeStore(); if (tab !== 0) { toTab(0); await nap(300); } $(".scroll", pages[0]).scrollTop = 0; };
  const inStore = async () => { if (!det.hidden) await closeCard(); if (store.hidden) { openStore(); await nap(1250 * slow); } $(".scroll", store).scrollTop = 0; };
  const inDet = async () => { if (det.hidden) { await inStore(); openCard($(".prod", store)); await nap(650 * slow); } };
  const tap = async (b) => { b.classList.add("tapped"); await nap(130); b.classList.remove("tapped"); b.click(); };
  const demos = {
    tabs: async () => { await home(); for (const n of [1, 3, 0]) { await tap($$("button", nav)[n]); await nap(850 * slow); } },
    open: async () => { await inStore(); await tap($(".prod", store)); await nap(1500 * slow); await tap($(".d-bar .round", det)); await nap(420 * slow); },
    add: async () => { await inDet(); await tap($(".add", det)); },
    step: async () => { await inDet(); for (const q of [".plus", ".plus", ".minus"]) { await tap($(`.d-foot ${q}`, det)); await nap(420 * slow); } },
    press: async () => { await inStore(); const c = $$(".prod", store)[1]; c.classList.add("tapped"); say("Presses: a card or button gives slightly under the finger in 120 ms and springs back. The tap itself is never delayed."); await nap(420 * slow); c.classList.remove("tapped"); await nap(250); const b = $(".basket", store); b.classList.add("tapped"); await nap(420 * slow); b.classList.remove("tapped"); },
    list: async () => { await home(); await nap(100); openStore(); },
    pull: async () => { await home(); const p = P[0]; for (let i = 1; i <= 16; i++) { p.set(i * 6); await nap(16 * slow); } p.refresh(); },
    swipe: async () => { await inDet(); setPage(1); say("Photos: they stay under your finger, resist at the ends, and settle on a soft spring. Drag it yourself."); await nap(1200 * slow); setPage(0); },
  };
  let busy = false; document.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", async () => { if (busy) return; busy = true; b.setAttribute("aria-busy", "true"); try { await demos[b.dataset.demo](); } finally { busy = false; b.removeAttribute("aria-busy"); } }));
  const tog = (id, f) => { const b = document.getElementById(id); b.addEventListener("click", () => { const v = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", v); f(v); }); };
  const setStill = (v) => { still = v; L.classList.toggle("still", v); }; document.getElementById("t-still").setAttribute("aria-pressed", still); setStill(still);
  tog("t-still", (v) => { setStill(v); say(v ? "Reduce motion is on: everything still changes, but nothing travels." : "Motion is back on."); }); tog("t-slow", (v) => { slow = v ? 3 : 1; L.style.setProperty("--slow", slow); say(v ? "Slowed to a third of the speed, for looking closely." : "Real speed."); });
  $(".basket", store).addEventListener("click", () => say("The checkout sheet is not part of these samples; it keeps today’s design until you choose.")); badge();
  window.kmLive = { demos, state: () => ({ tab, store: !store.hidden, details: !det.hidden, page, basket: badge() }) };
})();
