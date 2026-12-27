/* The landing page's renderer: a floodlit pitch, footballs, their shadows and a goal, in plain WebGL 2.
   World units are metres: X runs to the goal line at 105, Y across the pitch (0-68), Z up.
   Balls are drawn as shaded discs rather than meshes, so a thousand of them cost one draw call, and each
   one softens with its distance from the point in focus, as it would through a long lens. */
window.landingGL = (canvas) => {
  const gl = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const CAMERA = `
    uniform vec3 uEye, uRight, uUp, uFwd; uniform vec2 uFocal, uShift, uView;
    vec4 toClip(vec3 p){ vec3 d = p - uEye; float z = dot(d, uFwd);
      return vec4(dot(d, uRight) * uFocal.x + uShift.x * z, dot(d, uUp) * uFocal.y + uShift.y * z, z * 1.002 - .4, z); }
    float depthOf(vec3 p){ return dot(p - uEye, uFwd); }`;
  const HAZE = `
    uniform vec3 uDeep, uHaze, uPool; uniform float uSeed;
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec3 dither(vec3 c){ return c + (hash(gl_FragCoord.xy + uSeed) - .5) / 160.; }`;
  const LIGHT = `const vec3 KEY = normalize(vec3(-.42, .5, .78)); const vec3 FILL = normalize(vec3(-.5, -.75, .35));`;

  // the sky behind the far touchline and the pitch itself
  const GROUND = [
    `#version 300 es
    in vec2 aPos; out vec2 vNdc; void main(){ vNdc = aPos; gl_Position = vec4(aPos, .9999, 1.); }`,
    `#version 300 es
    precision highp float; in vec2 vNdc; out vec4 oCol;
    uniform vec3 uEye, uRight, uUp, uFwd; uniform vec2 uFocal, uShift; uniform float uLines;
    ${HAZE}
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float box(vec2 p, vec2 a, vec2 b){ vec2 c = (a+b)*.5, h = (b-a)*.5, d = abs(p-c)-h; return abs(length(max(d,0.)) + min(max(d.x,d.y),0.)); }
    float chalk(vec2 p){
      float d = box(p, vec2(0.), vec2(105.,68.));
      if (p.x > -1. && p.x < 106. && p.y > -1. && p.y < 69.) {
        d = min(d, abs(p.x-52.5));
        d = min(d, abs(length(p-vec2(52.5,34.))-9.15));
        d = min(d, max(box(p, vec2(88.5,13.84), vec2(106.,54.16)), p.x-105.));
        d = min(d, max(box(p, vec2(99.5,24.84), vec2(106.,43.16)), p.x-105.));
        d = min(d, max(abs(length(p-vec2(94.,34.))-9.15), p.x-88.5));
        d = min(d, max(box(p, vec2(-1.,13.84), vec2(16.5,54.16)), -p.x));
        d = min(d, max(abs(length(p-vec2(11.,34.))-9.15), 16.5-p.x));
      }
      return d; }
    void main(){
      vec3 ray = uFwd + uRight * (vNdc.x - uShift.x) / uFocal.x + uUp * (vNdc.y - uShift.y) / uFocal.y;
      float up = normalize(ray).z;
      vec3 sky = mix(uHaze, uDeep, pow(smoothstep(-.02, .42, up), .62));
      if (ray.z > -1e-4) { oCol = vec4(dither(sky), 1.); return; }
      float t = -uEye.z / ray.z; vec2 p = uEye.xy + ray.xy * t; float px = fwidth(p.x) + fwidth(p.y);
      float far = smoothstep(34., 130., t);
      // mown bands, then the blades: two scales of noise that give out before they can shimmer
      float band = smoothstep(-.14, .14, sin(p.x * 3.14159 / 5.5)) - .5;
      float lit = 1. + band * .13 * (1. - far);
      lit += (noise(p * vec2(1.1, .8)) - .5) * .10;
      lit += (noise(p * vec2(9., 26.)) - .5) * .34 * smoothstep(.16, .02, px);
      lit += (noise(p * vec2(30., 74.)) - .5) * .42 * smoothstep(.05, .006, px);
      float pool = exp(-pow(length((p - uPool.xy) * vec2(1., .92)) / uPool.z, 2.) * 1.15);
      vec3 grass = mix(vec3(.052,.170,.112), vec3(.20,.47,.30), pool) * lit;
      grass += vec3(.10,.13,.07) * pow(pool, 3.);                                   // where the floodlights meet
      float w = .065, line = 1. - smoothstep(w - px * .6, w + px * .6, chalk(p)); line *= min(1., .13 / max(px, .02));
      grass = mix(grass, vec3(.90,.94,.88) * (.35 + .65 * pool), line * uLines);
      vec3 c = mix(grass, uHaze, max(far, 1. - smoothstep(0., .035, -up)));
      oCol = vec4(dither(mix(uDeep, c, clamp(.16 + pool * 1.1 + far, 0., 1.))), 1.);
    }`,
  ];

  // soft shadows on the grass: they spread and lighten as a ball rises
  const SHADOW = [
    `#version 300 es
    in vec2 aPos; in vec4 aBall; in vec4 aTint; ${CAMERA} out vec2 vUv; out float vA;
    const vec3 KEY = vec3(-.42, .5, .78);
    void main(){ float r = aBall.w, z = max(0., aBall.z - r), s = r * (1.28 + z * .10) + z * .05; vUv = aPos;
      vec2 dir = normalize(-KEY.xy), q = dir * aPos.x * s * 1.35 + vec2(-dir.y, dir.x) * aPos.y * s;
      vec3 p = vec3(aBall.xy - KEY.xy / KEY.z * (z + r * .42) + q, .01);
      vA = aTint.a * .72 / (1. + z * .30); gl_Position = toClip(p); }`,
    `#version 300 es
    precision highp float; in vec2 vUv; in float vA; out vec4 oCol;
    void main(){ float d = dot(vUv, vUv); if (d > 1.) discard; oCol = vec4(.012, .045, .032, vA * pow(1. - d, 1.25)); }`,
  ];

  const BALL = [
    `#version 300 es
    in vec2 aPos; in vec4 aBall; in vec4 aTint; in vec4 aSpin; ${CAMERA} uniform float uFocus, uAperture;
    out vec2 vUv; out vec4 vTint; out vec4 vSpin; out float vSoft, vPx, vHigh, vFog; out vec3 vAt;
    void main(){ float z = depthOf(aBall.xyz), px = aBall.w * uFocal.y * uView.y * .5 / max(z, .1);
      float blur = min(uView.y * .05, uAperture * uView.y * abs(1. / max(z, .1) - 1. / uFocus));
      float grow = (px + blur + 1.) / px; vUv = aPos * grow; vSoft = (blur + .9) / px; vPx = px;
      vTint = aTint; vTint.a *= mix(1., 1. / (grow * grow), .55); vSpin = aSpin; vHigh = aBall.z / aBall.w; vAt = aBall.xyz; vFog = smoothstep(70., 190., z);
      gl_Position = z < .6 ? vec4(2., 2., 2., 1.) : toClip(aBall.xyz + (uRight * aPos.x + uUp * aPos.y) * aBall.w * grow - uFwd * aBall.w); }`,
    `#version 300 es
    precision highp float; in vec2 vUv; in vec4 vTint; in vec4 vSpin; in float vSoft, vPx, vHigh, vFog; in vec3 vAt; out vec4 oCol;
    uniform vec3 uRight, uUp, uFwd; ${HAZE} ${LIGHT}
    vec3 turn(vec3 v, vec4 q){ float s = sin(q.w), c = cos(q.w); return v * c + cross(q.xyz, v) * s + q.xyz * dot(q.xyz, v) * (1. - c); }
    // a football is a truncated icosahedron: 12 pentagons and 20 hexagons, the nearest face plane wins.
    // x: how far inside a pentagon, y: how far from the seam between two hexagons
    vec2 panels(vec3 n){ vec3 m = abs(n); const float a = .5257311, b = .8506508, c = .3568221, d = .9341724;
      float five = max(m.y * a + m.z * b, max(m.x * a + m.y * b, m.z * a + m.x * b)) / 2.327;
      float h1 = dot(m, vec3(.5773503)), h2 = m.x * c + m.z * d, h3 = m.y * c + m.x * d, h4 = m.z * c + m.y * d;
      float hi = max(h1, max(h2, max(h3, h4))), nx = max(min(h1, h2), max(min(h3, h4), min(max(h1, h2), max(h3, h4))));
      nx = max(nx, max(-m.x * c + m.z * d, max(-m.y * c + m.x * d, -m.z * c + m.y * d)) - step(hi - 1e-5, max(h2, max(h3, h4))) * 0.);
      return vec2(five - hi / 2.267, hi - nx); }
    void main(){
      float d = length(vUv), edge = 1. - smoothstep(1. - min(vSoft, .95), 1. + vSoft, d); if (edge * vTint.a < .004) discard;
      vec2 u = d > .985 ? vUv * .985 / d : vUv; float h = sqrt(max(0., 1. - dot(u, u)));
      vec3 n = normalize(uRight * u.x + uUp * u.y - uFwd * h), v = -uFwd;
      float fine = smoothstep(3.5, 9., vPx) * (1. - smoothstep(.25, .8, vSoft)), aa = 1.4 / vPx;
      vec2 k = panels(turn(n, vSpin)); float pent = smoothstep(-aa * .16, aa * .16, k.x), seam = (1. - smoothstep(.008, .016 + aa, k.y)) * (1. - pent);
      vec3 skin = mix(vTint.rgb, vec3(.055,.10,.08), pent * .93 * fine); skin *= 1. - seam * .30 * fine;
      float key = max(0., dot(n, KEY)), fill = max(0., dot(n, FILL)), sky = .5 + .5 * n.z;
      float ground = mix(.42, 1., smoothstep(-.9, .5, n.z + (vHigh - 1.) * .22));          // the grass closes in underneath
      float pool = exp(-pow(length(vAt.xy - uPool.xy) / (uPool.z * 1.15), 2.));
      vec3 c = skin * (vec3(1.0,.97,.90) * key * .98 + vec3(.55,.72,.74) * fill * .24 + mix(vec3(.10,.22,.15), vec3(.34,.42,.40), sky)) * ground;
      vec3 r = reflect(-v, n); float spec = pow(max(0., dot(r, KEY)), 46.) * .55 + pow(max(0., dot(r, FILL)), 22.) * .10;
      float rim = pow(1. - max(0., dot(n, v)), 3.5); c += spec * vec3(1.,.97,.9) + rim * vec3(.50,.66,.58) * .34 * sky;
      c *= mix(.42, 1.12, pool); c = mix(c, uHaze, vFog * .85);
      oCol = vec4(dither(c), edge * vTint.a);
    }`,
  ];

  // posts, net cords and the paths of shots: lines with a real width
  const CORD = [
    `#version 300 es
    in vec2 aPos; in vec3 aFrom; in vec3 aTo; in vec4 aLook; in float aThick; ${CAMERA} out vec4 vLook; out float vSide, vRound;
    void main(){ vec4 a = toClip(aFrom), b = toClip(aTo); float s = aPos.x * .5 + .5; vec4 p = mix(a, b, s);
      vec2 dir = normalize((b.xy / b.w - a.xy / a.w) * uView + 1e-6); float px = aThick * uFocal.y * uView.y * .5 / p.w, wide = max(px, 1.);
      vLook = aLook; vLook.a *= min(1., px / wide + .12); vSide = aPos.y; vRound = step(2.5, px);
      p.xy += vec2(-dir.y, dir.x) * aPos.y * wide / uView * 2. * p.w * .5 ; if (a.w < .6 || b.w < .6) p = vec4(2., 2., 2., 1.); gl_Position = p; }`,
    `#version 300 es
    precision highp float; in vec4 vLook; in float vSide, vRound; out vec4 oCol;
    void main(){ float h = sqrt(max(0., 1. - vSide * vSide)); oCol = vec4(vLook.rgb * mix(1., .42 + .62 * h + .14 * vSide, vRound), vLook.a * smoothstep(0., .45, h)); }`,
  ];

  function program([vs, fs]) {
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src.trim());
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(
        gl.getProgramInfoLog(p) +
          gl
            .getAttachedShaders(p)
            .map((s) => gl.getShaderInfoLog(s))
            .join(""),
      );
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const { name } = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u, at: (name) => gl.getAttribLocation(p, name) };
  }

  let ground, shadow, ball, cord, quad, balls, cords, vaoGround, vaoShadow, vaoBall, vaoCord;
  const BALL_STRIDE = 12,
    CORD_STRIDE = 11;
  function build() {
    ground = program(GROUND);
    shadow = program(SHADOW);
    ball = program(BALL);
    cord = program(CORD);
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    balls = gl.createBuffer();
    cords = gl.createBuffer();
    const vao = (prog, buffer, stride, parts) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(prog.at("aPos"));
      gl.vertexAttribPointer(prog.at("aPos"), 2, gl.FLOAT, false, 0, 0);
      if (buffer) gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const [name, n, from] of parts) {
        const a = prog.at(name);
        if (a < 0) continue;
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, n, gl.FLOAT, false, stride * 4, from * 4);
        gl.vertexAttribDivisor(a, 1);
      }
      return v;
    };
    const parts = [
      ["aBall", 4, 0],
      ["aTint", 4, 4],
      ["aSpin", 4, 8],
    ];
    vaoGround = vao(ground, null, 0, []);
    vaoShadow = vao(shadow, balls, BALL_STRIDE, parts);
    vaoBall = vao(ball, balls, BALL_STRIDE, parts);
    vaoCord = vao(cord, cords, CORD_STRIDE, [
      ["aFrom", 3, 0],
      ["aTo", 3, 3],
      ["aLook", 4, 6],
      ["aThick", 1, 10],
    ]);
  }
  build();

  const use = (prog, cam, w, h) => {
    const { u } = prog;
    gl.useProgram(prog.p);
    const set = (n, ...v) => {
      if (u[n]) gl[`uniform${v.length}f`](u[n], ...v);
    };
    set("uEye", ...cam.eye);
    set("uRight", ...cam.right);
    set("uUp", ...cam.up);
    set("uFwd", ...cam.fwd);
    set("uFocal", (2 * cam.f) / cam.w, (2 * cam.f) / cam.h);
    set("uShift", ...cam.shift);
    set("uView", w, h);
    set("uDeep", ...cam.deep);
    set("uHaze", ...cam.haze);
    set("uPool", ...cam.pool);
    set("uLines", cam.lines);
    set("uFocus", cam.focus);
    set("uAperture", cam.aperture);
    set("uSeed", 0);
  };

  return {
    BALL_STRIDE,
    CORD_STRIDE,
    gl,
    rebuild: build,
    draw(cam, ballData, ballCount, cordData, cordCount) {
      const w = canvas.width,
        h = canvas.height;
      gl.viewport(0, 0, w, h);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      use(ground, cam, w, h);
      gl.bindVertexArray(vaoGround);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (ballCount) {
        gl.bindBuffer(gl.ARRAY_BUFFER, balls);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          ballData.subarray(0, ballCount * BALL_STRIDE),
          gl.DYNAMIC_DRAW,
        );
        use(shadow, cam, w, h);
        gl.bindVertexArray(vaoShadow);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ballCount);
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      if (cordCount) {
        gl.bindBuffer(gl.ARRAY_BUFFER, cords);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          cordData.subarray(0, cordCount * CORD_STRIDE),
          gl.DYNAMIC_DRAW,
        );
        use(cord, cam, w, h);
        gl.bindVertexArray(vaoCord);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cordCount);
      }
      gl.depthMask(false);
      if (ballCount) {
        use(ball, cam, w, h);
        gl.bindVertexArray(vaoBall);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ballCount);
      }
      gl.depthMask(true);
    },
  };
};
