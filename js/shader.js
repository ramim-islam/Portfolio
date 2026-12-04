/* ===========================================================
   Raw WebGL fragment shaders: full-screen background + the
   small "render" previews on each project card.
   =========================================================== */
(function () {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const VERT = `
    attribute vec2 p;
    void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

  // Shared noise helpers
  const NOISE = `
    precision mediump float;
    uniform vec2 u_res; uniform float u_time; uniform vec2 u_mouse;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float noise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      vec2 u = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
    }
    float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }`;

  // Background: domain-warped flow field, pulled toward the cursor
  const BG = NOISE + `
    void main(){
      vec2 uv = gl_FragCoord.xy / u_res;
      vec2 p = uv * vec2(u_res.x/u_res.y, 1.0) * 2.2;
      vec2 m = u_mouse * vec2(u_res.x/u_res.y, 1.0) * 2.2;
      float d = length(p - m);
      float t = u_time * 0.06;
      vec2 q = vec2(fbm(p + t), fbm(p - t + 3.1));
      vec2 r = vec2(fbm(p + 3.0*q + vec2(1.7, 9.2) + 0.15*u_time), fbm(p + 3.0*q + vec2(8.3, 2.8) - 0.12*u_time));
      float f = fbm(p + 2.5*r + 0.6/(d+0.6));
      vec3 cyan = vec3(0.22, 1.0, 0.53), pink = vec3(0.0, 0.76, 0.66), deep = vec3(0.01, 0.03, 0.02);
      vec3 col = mix(deep, cyan*0.55, smoothstep(0.35, 0.95, f));
      col = mix(col, pink*0.55, smoothstep(0.55, 1.0, r.x) * 0.8);
      col += cyan * 0.18 * exp(-d*2.4);                       // cursor glow
      // digital rain: falling glyph columns
      float cols = 90.0;
      float cx = floor(uv.x * cols);
      float speed = 0.15 + 0.35*hash(vec2(cx, 1.0));
      float head = fract(hash(vec2(cx, 7.0)) - u_time*speed*0.25);
      float y = 1.0 - uv.y;
      float trail = fract(y - head);
      float drop = smoothstep(0.35, 0.0, trail) * step(0.55, hash(vec2(cx, 3.0)));
      vec2 cell = vec2(cx, floor(y*60.0));
      float glyph = step(0.45, hash(cell + floor(u_time*6.0*hash(vec2(cx,9.0)))));
      float inCol = step(0.2, fract(uv.x*cols)) * step(fract(uv.x*cols), 0.8);
      col += cyan * drop * glyph * inCol * 0.35;
      col += vec3(0.85,1.0,0.9) * smoothstep(0.02, 0.0, trail) * step(0.55, hash(vec2(cx,3.0))) * glyph * inCol * 0.5;
      col *= 0.55 + 0.45*smoothstep(1.2, 0.2, length(uv-0.5)); // vignette
      gl_FragColor = vec4(col * 0.75, 1.0);
    }`;

  // Card previews
  const EFFECTS = {
    // person-segmentation style mask sweeping over a noisy "video frame"
    seg: NOISE + `
      void main(){
        vec2 uv = gl_FragCoord.xy / u_res;
        vec2 c = uv - vec2(0.5 + 0.12*sin(u_time*0.8), 0.30);
        c.x *= u_res.x/u_res.y;
        float body = smoothstep(0.24, 0.22, length(c*vec2(1.6,0.9)));
        float head = smoothstep(0.10, 0.09, length(c - vec2(0.0, 0.36)));
        float mask = max(body, head);
        vec3 frame = mix(vec3(0.05,0.07,0.12), vec3(0.05,0.18,0.1), fbm(uv*5.0 + u_time*0.2));
        vec3 col = mix(frame*0.6, vec3(0.22,1.0,0.53)*0.85, mask);
        float edge = mask*(1.0-mask)*4.0;
        col += vec3(0.84,1.0,0.29) * edge;
        float scan = step(0.985, fract(uv.y*1.0 - u_time*0.35));
        col += vec3(0.84,1.0,0.29)*scan*0.6;
        gl_FragColor = vec4(col,1.0);
      }`,
    // blur strength driven by a moving circular mask
    blur: NOISE + `
      void main(){
        vec2 uv = gl_FragCoord.xy / u_res;
        vec2 a = uv * vec2(u_res.x/u_res.y,1.0);
        vec2 ctr = vec2(0.5*u_res.x/u_res.y + 0.35*sin(u_time*0.6), 0.5 + 0.2*cos(u_time*0.9));
        float m = smoothstep(0.32, 0.18, length(a-ctr));
        float sharp = step(0.5, fract(a.x*8.0)) * step(0.5, fract(a.y*5.0)) + 0.2*noise(a*30.0);
        float soft = fbm(a*2.0 + u_time*0.1);
        float v = mix(soft, sharp, m);
        vec3 col = mix(vec3(0.02,0.1,0.06), vec3(0.0,0.76,0.66), v*0.8);
        col = mix(col, vec3(0.22,1.0,0.53)*v, m*0.5);
        col += vec3(0.84,1.0,0.29) * smoothstep(0.02,0.0, abs(length(a-ctr)-0.25)) * 0.8;
        gl_FragColor = vec4(col,1.0);
      }`,
    // Bezier curve hugging landmark points (eyeshadow idea)
    skin: NOISE + `
      vec2 bez(vec2 a, vec2 b, vec2 c, float t){ return mix(mix(a,b,t), mix(b,c,t), t); }
      void main(){
        vec2 uv = gl_FragCoord.xy / u_res;
        vec2 p = uv * vec2(u_res.x/u_res.y,1.0);
        float w = u_res.x/u_res.y;
        vec2 A = vec2(w*0.2, 0.45), C = vec2(w*0.8, 0.45);
        vec2 B = vec2(w*0.5, 0.85 + 0.08*sin(u_time*1.4));
        float d = 1e3;
        for (int i=0;i<40;i++){ float t=float(i)/39.0; d=min(d, length(p-bez(A,B,C,t))); }
        vec3 skin = mix(vec3(0.38,0.24,0.22), vec3(0.62,0.42,0.36), fbm(p*4.0));
        vec3 col = skin*0.5;
        col = mix(col, vec3(0.0,0.76,0.66), smoothstep(0.16, 0.0, d)*0.7);
        col += vec3(0.22,1.0,0.53) * smoothstep(0.012, 0.0, d);
        float pts = smoothstep(0.03,0.02,length(p-A)) + smoothstep(0.03,0.02,length(p-C)) + smoothstep(0.03,0.02,length(p-B));
        col += vec3(0.84,1.0,0.29)*pts;
        gl_FragColor = vec4(col,1.0);
      }`,
    // grid of tenant cells lighting up (backend project)
    grid: NOISE + `
      void main(){
        vec2 uv = gl_FragCoord.xy / u_res;
        vec2 g = uv * vec2(14.0*u_res.x/u_res.y, 7.0);
        vec2 id = floor(g), f = fract(g);
        float on = step(0.72, hash(id + floor(u_time*1.5)));
        float box = step(0.12, f.x)*step(f.x,0.88)*step(0.15,f.y)*step(f.y,0.85);
        vec3 col = vec3(0.04,0.05,0.09);
        col += box * mix(vec3(0.08,0.1,0.16), mix(vec3(0.22,1.0,0.53), vec3(0.0,0.76,0.66), hash(id)), on) * 0.9;
        gl_FragColor = vec4(col,1.0);
      }`
  };

  function setup(canvas, fragSrc) {
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; } return s; };
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    return { gl, canvas, u: { res: gl.getUniformLocation(prog, "u_res"), time: gl.getUniformLocation(prog, "u_time"), mouse: gl.getUniformLocation(prog, "u_mouse") } };
  }

  function resize(ctx, scale) {
    const { canvas, gl } = ctx;
    const w = Math.max(1, Math.floor(canvas.clientWidth * scale)), h = Math.max(1, Math.floor(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  }

  const mouse = { x: 0.65, y: 0.55, tx: 0.65, ty: 0.55 };
  window.addEventListener("pointermove", (e) => { mouse.tx = e.clientX / innerWidth; mouse.ty = 1 - e.clientY / innerHeight; });
  window.shaderMouse = mouse;

  // Background (rendered at reduced resolution for speed)
  const bg = setup(document.getElementById("gl"), BG);
  if (!bg) document.body.classList.add("no-webgl");

  // Card previews: only animate while visible
  const minis = [];
  document.querySelectorAll("canvas.mini").forEach((c) => {
    const ctx = setup(c, EFFECTS[c.dataset.effect]);
    if (ctx) { ctx.visible = false; minis.push(ctx); }
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { const m = minis.find((x) => x.canvas === e.target); if (m) m.visible = e.isIntersecting; }));
  minis.forEach((m) => io.observe(m.canvas));

  const fpsEl = document.getElementById("fps"), frameEl = document.getElementById("frameNo"), mouseEl = document.getElementById("mouseRead");
  let frame = 0, last = performance.now(), acc = 0, count = 0;
  const start = performance.now();

  function draw(ctx, t, scale) {
    resize(ctx, scale);
    const { gl, u } = ctx;
    gl.uniform2f(u.res, ctx.canvas.width, ctx.canvas.height);
    gl.uniform1f(u.time, t);
    if (u.mouse) gl.uniform2f(u.mouse, mouse.x, mouse.y);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function loop(now) {
    const t = (now - start) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06;
    if (bg) draw(bg, t, innerWidth < 700 ? 0.35 : 0.5);
    minis.forEach((m) => { if (m.visible) draw(m, t, Math.min(devicePixelRatio, 1.5)); });

    frame++; acc += now - last; count++; last = now;
    if (acc > 500) { if (fpsEl) fpsEl.textContent = Math.round((count * 1000) / acc); acc = 0; count = 0; }
    if (frameEl) frameEl.textContent = String(frame % 10000).padStart(4, "0");
    if (mouseEl) mouseEl.textContent = mouse.x.toFixed(2) + ", " + mouse.y.toFixed(2);
    if (!reduced) requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
