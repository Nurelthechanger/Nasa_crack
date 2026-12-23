/**
 * The 3D magnifier: one WebGL fragment shader, no libraries. The rim is shaded
 * as a brass torus, the handle as a cylinder, the glass bends the picture near
 * the edge, and the whole thing casts a soft shadow that grows as it is lifted.
 * Loaded on demand (dynamic import), drawn only when something changes.
 */
export interface LensFrame {
  /** Lens centre and radius in canvas CSS px. */
  cx: number;
  cy: number;
  r: number;
  /** Handle direction, radians clockwise from +x. */
  angle: number;
  /** Light direction in the screen plane. */
  light: [number, number];
  /** 0 = resting on the page, 1 = picked up. */
  lift: number;
}

export interface LensRenderer {
  resize(cssSize: number, dpr: number): void;
  setPicture(source: HTMLCanvasElement): void;
  draw(f: LensFrame, fringe: boolean): void;
  dispose(): void;
}

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `
precision highp float;
uniform vec2 uSize, uC, uLight;
uniform float uR, uAngle, uLift, uDpr, uFringe;
uniform sampler2D uTex;

float seg(vec2 p, vec2 a, vec2 b){
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.);
  return length(p - a - ab * t);
}
/* outline of the whole object, for the shadow */
float body(vec2 p, float rw, vec2 h0, vec2 h1, float hr){
  return min(length(p - uC) - uR - rw, seg(p, h0, h1) - hr);
}
vec3 brass(vec3 n, vec3 l){
  float diff = max(dot(n, l), 0.);
  vec3 h = normalize(l + vec3(0., 0., 1.));
  float spec = pow(max(dot(n, h), 0.), 48.);
  float sky = .5 + .5 * sin(n.x * 5. - n.y * 4.);
  vec3 base = mix(vec3(.34, .23, .09), vec3(.86, .68, .36), diff);
  return base + vec3(.12, .09, .04) * sky + vec3(1., .95, .8) * spec * .9;
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  float aa = 1. / uDpr;
  float rw = uR * .11;
  float hr = uR * .135;
  vec2 dir = vec2(cos(uAngle), sin(uAngle));
  vec2 h0 = uC + dir * (uR + rw * .6);
  vec2 h1 = uC + dir * (uR + rw + uR * .82);
  vec3 l = normalize(vec3(uLight, .85));

  /* shadow */
  vec2 off = -uLight * uR * (.09 + .16 * uLift);
  float blur = uR * (.07 + .15 * uLift);
  float sd = body(p - off, rw, h0, h1, hr);
  float sa = (.5 - .14 * uLift) * (1. - smoothstep(-blur, blur, sd));
  vec4 col = vec4(0., 0., 0., sa);

  /* handle: a lit cylinder with a brass collar */
  float hd = seg(p, h0, h1);
  if (hd < hr + aa) {
    vec2 perp = vec2(-dir.y, dir.x);
    float along = dot(p - h0, dir);
    float s = clamp(dot(p - h0, perp) / hr, -1., 1.);
    vec3 n = normalize(vec3(perp * s, sqrt(max(1. - s * s, 0.)) + .05));
    vec3 h = normalize(l + vec3(0., 0., 1.));
    vec3 wood = vec3(.20, .12, .075) * (.45 + .9 * max(dot(n, l), 0.))
              + vec3(.9, .82, .7) * pow(max(dot(n, h), 0.), 30.) * .35;
    wood *= .92 + .08 * sin(along * .55);
    vec3 c = along < uR * .2 || along > uR * .76 ? brass(n, l) : wood;
    float a = 1. - smoothstep(hr - aa, hr + aa, hd);
    col = vec4(c * a, a) + col * (1. - a);
  }

  vec2 d = p - uC;
  float dist = length(d);

  /* glass */
  if (dist < uR + aa) {
    vec2 uv = d / uR;
    float r = min(length(uv), 1.);
    float bend = 1. + .13 * pow(r, 6.);
    float fr = .018 * pow(r, 4.) * uFringe;
    vec3 c;
    c.r = texture2D(uTex, uv * (bend - fr) * .5 + .5).r;
    c.g = texture2D(uTex, uv * bend * .5 + .5).g;
    c.b = texture2D(uTex, uv * (bend + fr) * .5 + .5).b;
    c *= 1. - .38 * smoothstep(.74, 1., r);
    c += vec3(.02, .04, .05);
    vec3 n = normalize(vec3(uv * .75, sqrt(max(1. - r * r * .56, 0.))));
    vec3 h = normalize(l + vec3(0., 0., 1.));
    float glare = pow(max(dot(n, h), 0.), 90.) * .3;
    float arc = smoothstep(.08, 0., abs(r - .86)) * pow(max(dot(uv / max(r, .001), normalize(uLight)), 0.), 5.) * .4;
    float back = smoothstep(.06, 0., abs(r - .91)) * pow(max(dot(uv / max(r, .001), -normalize(uLight)), 0.), 8.) * .18;
    c += vec3(.85, .93, 1.) * (glare + arc + back);
    float a = 1. - smoothstep(uR - aa, uR + aa, dist);
    col = vec4(c * a, a) + col * (1. - a);
  }

  /* rim: a brass torus */
  float t = (dist - uR - rw * .5) / (rw * .5);
  if (abs(t) < 1. + aa / rw) {
    float tc = clamp(t, -1., 1.);
    vec3 n = normalize(vec3(d / max(dist, .001) * tc, sqrt(max(1. - tc * tc, 0.)) + .08));
    float a = 1. - smoothstep(rw * .5 - aa, rw * .5 + aa, abs(dist - uR - rw * .5));
    col = vec4(brass(n, l) * a, a) + col * (1. - a);
  }
  gl_FragColor = col;
}`;

/** Returns null when WebGL is not available. */
export function createLensRenderer(canvas: HTMLCanvasElement, onLost: () => void): LensRenderer | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
  ]) {
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const u = { size: U('uSize'), c: U('uC'), light: U('uLight'), r: U('uR'), angle: U('uAngle'), lift: U('uLift'), dpr: U('uDpr'), fringe: U('uFringe') };
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);
  let size = 0;
  let dpr = 1;
  return {
    resize(cssSize, ratio) {
      size = cssSize;
      dpr = ratio;
      canvas.width = canvas.height = Math.round(cssSize * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    setPicture(source) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    },
    draw(f, fringe) {
      gl.uniform2f(u.size, size, size);
      gl.uniform2f(u.c, f.cx, f.cy);
      gl.uniform2f(u.light, f.light[0], f.light[1]);
      gl.uniform1f(u.r, f.r);
      gl.uniform1f(u.angle, f.angle);
      gl.uniform1f(u.lift, f.lift);
      gl.uniform1f(u.dpr, dpr);
      gl.uniform1f(u.fringe, fringe ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      // the context itself goes away with the canvas element
      canvas.removeEventListener('webglcontextlost', lost);
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}
