/* ===========================================================
   Page behaviour: reveal on scroll, active HUD link,
   interactive Hermite speed curve, export bar, counters.
   =========================================================== */
(function () {
  document.getElementById("year").textContent = new Date().getFullYear();

  // ---------- reveal on scroll ----------
  const targets = document.querySelectorAll(".panel, .frame__head");
  targets.forEach((el) => el.classList.add("reveal"));
  const rio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); rio.unobserve(e.target); } }), { threshold: 0.12 });
  targets.forEach((el) => rio.observe(el));

  // ---------- active nav link ----------
  const links = [...document.querySelectorAll(".hud__nav a")];
  const nio = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) links.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + e.target.id));
  }), { rootMargin: "-45% 0px -50% 0px" });
  document.querySelectorAll(".frame").forEach((f) => nio.observe(f));

  // ---------- export bar fills when contact is visible ----------
  const fill = document.getElementById("exportFill");
  new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) fill.style.width = "100%"; }), { threshold: 0.4 })
    .observe(document.getElementById("frame-06"));

  // ---------- counters ----------
  const cio = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    const el = e.target, to = +el.dataset.count, suf = el.dataset.suffix || "";
    const t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 1200); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))) + suf; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step); cio.unobserve(el);
  }), { threshold: 0.6 });
  document.querySelectorAll("[data-count]").forEach((el) => cio.observe(el));

  // ---------- interactive speed curve (cubic Hermite / Catmull-Rom tangents) ----------
  const svg = document.getElementById("curve");
  if (!svg) return;
  const W = 600, H = 220, PAD = 20;
  const NS = "http://www.w3.org/2000/svg";
  const grid = svg.querySelector(".curve__grid");
  for (let i = 0; i <= 10; i++) {
    const x = PAD + (i * (W - 2 * PAD)) / 10, l = document.createElementNS(NS, "line");
    l.setAttribute("x1", x); l.setAttribute("x2", x); l.setAttribute("y1", PAD); l.setAttribute("y2", H - PAD); grid.appendChild(l);
  }
  const mid = document.createElementNS(NS, "line");
  mid.setAttribute("x1", PAD); mid.setAttribute("x2", W - PAD); mid.setAttribute("y1", H / 2); mid.setAttribute("y2", H / 2); mid.setAttribute("class", "mid"); grid.appendChild(mid);

  // speed values in [0.1, 4]; y maps log-scale so 1x sits in the middle
  const pts = [{ x: 0, s: 1 }, { x: 0.25, s: 2.2 }, { x: 0.5, s: 0.4 }, { x: 0.75, s: 2.6 }, { x: 1, s: 1 }];
  const toY = (s) => H / 2 - (Math.log2(s) / 2) * (H / 2 - PAD);
  const fromY = (y) => Math.min(4, Math.max(0.25, Math.pow(2, ((H / 2 - y) / (H / 2 - PAD)) * 2)));
  const toX = (x) => PAD + x * (W - 2 * PAD);

  const gPts = document.getElementById("curvePts"), path = document.getElementById("curvePath"), out = document.getElementById("speedOut");
  const circles = pts.map(() => { const c = document.createElementNS(NS, "circle"); c.setAttribute("r", 8); gPts.appendChild(c); return c; });

  function render() {
    const P = pts.map((p) => ({ x: toX(p.x), y: toY(p.s) }));
    let d = `M ${P[0].x} ${P[0].y}`;
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      // Hermite tangents (Catmull-Rom), converted to cubic Bezier control points
      const m1 = { x: (p2.x - p0.x) / 2, y: (p2.y - p0.y) / 2 }, m2 = { x: (p3.x - p1.x) / 2, y: (p3.y - p1.y) / 2 };
      d += ` C ${p1.x + m1.x / 3} ${p1.y + m1.y / 3}, ${p2.x - m2.x / 3} ${p2.y - m2.y / 3}, ${p2.x} ${p2.y}`;
    }
    path.setAttribute("d", d);
    P.forEach((p, i) => { circles[i].setAttribute("cx", p.x); circles[i].setAttribute("cy", p.y); });
    // duration factor = average of 1/speed across the clip (trapezoid over points)
    let inv = 0; for (let i = 0; i < pts.length - 1; i++) inv += ((1 / pts[i].s + 1 / pts[i + 1].s) / 2) * (pts[i + 1].x - pts[i].x);
    out.textContent = inv.toFixed(2);
  }

  let drag = -1;
  const svgPoint = (e) => { const r = svg.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  circles.forEach((c, i) => c.addEventListener("pointerdown", (e) => { drag = i; c.classList.add("drag"); svg.setPointerCapture(e.pointerId); }));
  svg.addEventListener("pointermove", (e) => {
    if (drag < 0) return;
    const p = svgPoint(e);
    pts[drag].s = fromY(p.y);
    if (drag > 0 && drag < pts.length - 1) pts[drag].x = Math.min(pts[drag + 1].x - 0.05, Math.max(pts[drag - 1].x + 0.05, (p.x - PAD) / (W - 2 * PAD)));
    render();
  });
  const end = () => { if (drag >= 0) circles[drag].classList.remove("drag"); drag = -1; };
  svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  render();
})();
