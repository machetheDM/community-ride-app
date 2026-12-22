// Slots: a picture chosen for one slot fills every slot with the same number. Nothing leaves the page.
const put = (id, file) => { const u = URL.createObjectURL(file); document.querySelectorAll(`[data-img="${id}"]`).forEach((s) => { s.style.setProperty("--pic", `url("${u}")`); s.classList.add("has"); }); };
document.addEventListener("change", (e) => { const s = e.target.closest("[data-img]"); if (s && e.target.files?.[0]) put(s.dataset.img, e.target.files[0]); });
document.getElementById("many").addEventListener("change", (e) => { let n = 0; for (const f of e.target.files) { const m = f.name.match(/^0*(\d+)/); if (m && document.querySelector(`[data-img="${+m[1]}"]`)) { put(+m[1], f); n++; } } document.getElementById("many-out").textContent = `${n} of ${e.target.files.length} pictures placed in the phones above.`; });

// Welcome: the field gives way to the keyboard.
document.addEventListener("focusin", (e) => { if (e.target.closest(".num")) { const s = e.target.closest(".welcome"); s.classList.add("typing"); s.scrollTop = 0; } });
document.addEventListener("focusout", (e) => { if (e.target.closest(".num")) e.target.closest(".welcome").classList.remove("typing"); });
// Tab bar: the stop travels along the route.
document.addEventListener("click", (e) => { const b = e.target.closest(".tabs button"); if (!b) return; const nav = b.parentElement, all = [...nav.querySelectorAll("button")]; all.forEach((x) => x.classList.toggle("on", x === b)); nav.style.setProperty("--on", all.indexOf(b)); });
document.addEventListener("click", (e) => { const b = e.target.closest(".cats button"); if (b) b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); });
document.querySelectorAll(".banners").forEach((el) => el.addEventListener("scroll", () => { const i = Math.round(el.scrollLeft / 350); [...el.nextElementSibling.children].forEach((d, n) => d.classList.toggle("on", n === i)); }, { passive: true }));

// The server's delivery rule (AGENTS.md, R4), repeated here only so the mock-up adds up.
const fee = (n) => (n ? 18 * n * (1 - (n === 1 ? 0 : Math.min(60, 40 + 5 * (n - 2))) / 100) : 0), R = (v) => `R${v.toFixed(2)}`;
function sums() {
  document.querySelectorAll(".store").forEach((s) => { let n = 0, t = 0; s.querySelectorAll(".prod").forEach((p) => { n += +p.dataset.q; t += p.dataset.q * p.dataset.price; }); const k = s.querySelector(".basket"); k.classList.toggle("none", !n); if (n) { k.querySelector(".n").textContent = n; k.querySelector("small").textContent = t < 50 ? `Add ${R(50 - t)} more to reach the R50 minimum` : `Includes ${R(fee(n))} delivery`; k.querySelector("b").textContent = R(t + fee(n)); } });
  document.querySelectorAll(".details").forEach((s) => { const n = +s.querySelector(".step").dataset.q; s.querySelector(".dq").textContent = `${n} item${n > 1 ? "s" : ""}`; s.querySelector(".fee").textContent = R(fee(n)); s.querySelector(".sum").textContent = R((s.dataset.price || 65) * n + fee(n)); s.querySelector(".add").textContent = `Add ${n} to basket`; });
}
document.addEventListener("click", (e) => { const b = e.target.closest(".step button"); if (!b) return; const box = b.closest("[data-q]"), min = box.classList.contains("prod") ? 0 : 1; box.dataset.q = Math.max(min, Math.min(20, +box.dataset.q + (b.classList.contains("plus") ? 1 : -1))); box.querySelector("output").textContent = box.dataset.q; sums(); const n = b.closest(".store")?.querySelector(".basket .n"); if (n) { n.classList.remove("bump"); void n.offsetWidth; n.classList.add("bump"); } });
sums();

// ---------------------------------------------------------------- the splash
const stage = document.getElementById("splash-phone"), tpl = document.getElementById("splash-tpl"), out = document.getElementById("splash-read");
const EASE = "cubic-bezier(.2,0,0,1)"; let run = 0; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function play({ ready, signedIn = false, still = false }) {
  const id = ++run, t0 = performance.now(); stage.querySelector(".splash")?.remove(); stage.append(tpl.content.cloneNode(true));
  const s = stage.querySelector(".splash"), $ = (q) => s.querySelector(q);
  stage.querySelector(".welcome").hidden = signedIn; stage.querySelector(".home").hidden = !signedIn;
  out.textContent = "Playing…"; const done = (m) => { if (id === run) out.textContent = m; };
  if (still) { await wait(Math.max(ready, 100)); if (id !== run) return; await s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" }).finished; if (id !== run) return; s.remove(); return done(`Reduce motion: the finished logo stands still, then fades. App ready at ${(ready / 1000).toFixed(1)} s, logo gone at ${((performance.now() - t0) / 1000).toFixed(1)} s.`); }
  const a = []; const an = (el, kf, o) => { const x = el.animate(kf, { easing: EASE, fill: "both", ...o }); a.push(x); return x; };
  // The live-location rings keep pulsing until the app is ready, so a slow phone never looks frozen.
  const flow = [...s.querySelectorAll(".ring")].map((f, i) => f.animate([{ transform: "scale(.45)", opacity: 0 }, { opacity: 1, offset: .35 }, { transform: "scale(1.35)", opacity: 0 }], { duration: 1100, delay: i * 260, iterations: Infinity, fill: "backwards" }));
  for (const r of s.querySelectorAll(".logo-s .rt")) an(r, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 520, delay: 140, easing: "cubic-bezier(.45,0,.2,1)" });
  an($(".nodes"), [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 520 });
  an($(".pin"), [{ transform: "scale(0)" }, { transform: "scale(1.12)", offset: .6 }, { transform: "scale(1)" }], { duration: 340, delay: 580 });
  an($(".homeg"), [{ transform: "scale(0)" }, { transform: "scale(1.15)", offset: .65 }, { transform: "scale(1)" }], { duration: 260, delay: 760 });
  an($(".lamp"), [{ fill: "#0B6B4B" }, { fill: "#0B6B4B", offset: .4 }, { fill: "#F5C400" }], { duration: 300, delay: 940, easing: "linear" });
  an($(".clip .word"), [{ transform: "translateY(150%)" }, { transform: "translateY(0)" }], { duration: 420, delay: 700 });
  an($(".ws p"), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 1000 });
  const intro = Promise.all(a.map((x) => x.finished)); await wait(ready); if (id !== run) return;
  a.forEach((x) => x.playState !== "finished" && x.updatePlaybackRate(7)); await intro; if (id !== run) return;
  const up = signedIn ? -1020 : -410, D = 420; // the field lifts until its edge is the next screen's edge
  const l = $(".lift").animate([{ transform: "none" }, { transform: `translateY(${up}px)` }], { duration: D, easing: EASE, fill: "forwards" });
  $(".ws").animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-50px)" }], { duration: 160, fill: "forwards" });
  $(".logo-s").animate(signedIn ? [{ transform: "none", opacity: 1 }, { transform: "translateY(-500px)", opacity: 1 }] : [{ transform: "none" }, { transform: "translate(-27px,-151px) scale(.1267)" }], { duration: D, easing: EASE, fill: "forwards" });
  // The form rises as the field lifts; what stands on the field follows once it has settled.
  if (!signedIn) for (const [q, d] of [[".w-form", 120], [".w-head", 380], [".s-rider", 420], [".p1", 500], [".p2", 540], [".hero > .route", 540]]) stage.querySelector(`.welcome ${q}`).animate([{ opacity: 0, transform: q === ".s-rider" ? "translateX(-160px)" : "translateY(26px)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: d, easing: EASE, fill: "backwards" });
  if (!signedIn) { s.style.zIndex = 1; stage.querySelector(".welcome").style.zIndex = 0; }
  await l.finished; if (id !== run) return; flow.forEach((f) => f.cancel()); s.remove();
  done(`App ready at ${(ready / 1000).toFixed(1)} s. Splash completely gone at ${((performance.now() - t0) / 1000).toFixed(1)} s. The screen under it takes touches from the moment the app is ready.`);
}
document.querySelectorAll("[data-play]").forEach((b) => b.addEventListener("click", () => play(JSON.parse(b.dataset.play))));
const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { io.disconnect(); play({ ready: 1400, still: matchMedia("(prefers-reduced-motion: reduce)").matches }); } }, { threshold: .4 }); io.observe(stage);
window.kmPlay = play;

const copy = async (t, b) => { try { await navigator.clipboard.writeText(t); } catch { const x = document.createElement("textarea"); x.value = t; document.body.append(x); x.select(); document.execCommand("copy"); x.remove(); } const o = b.textContent; b.textContent = "Copied"; setTimeout(() => (b.textContent = o), 1400); };
document.addEventListener("click", (e) => { const b = e.target.closest("[data-copy]"); if (b) copy(document.getElementById(b.dataset.copy).textContent, b); });
document.getElementById("copy-answer").addEventListener("click", (e) => { const v = [...document.querySelectorAll(".ask fieldset")].map((f) => { const c = [...f.querySelectorAll("input:checked")].map((i) => i.value).join("; "); return `${f.dataset.k}: ${c || "not chosen yet"}`; }).join("\n"); document.getElementById("answer").textContent = v; copy(v, e.target); });
