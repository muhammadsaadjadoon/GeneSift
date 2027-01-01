/** Draws many thousand dots and moves them from one arrangement to the next. WebGL2, with a plain canvas as a fallback. */
export interface Scene { pos: Float32Array; rgba: Float32Array; size: Float32Array }
const VERT = `#version 300 es
layout(location=0) in vec2 a; layout(location=1) in vec2 b; layout(location=2) in vec4 ca; layout(location=3) in vec4 cb; layout(location=4) in vec2 s; layout(location=5) in float wait;
uniform vec2 res; uniform float t, k; out vec4 c; out float r;
void main() {
  float u = clamp((t - wait * .38) / .62, 0., 1.); u = u < .5 ? 4. * u * u * u : 1. - pow(-2. * u + 2., 3.) / 2.;
  vec2 p = mix(a, b, u); vec2 d = b - a; p += vec2(-d.y, d.x) * sin(u * 3.14159) * .09 * (wait - .5);
  c = mix(ca, cb, u); r = mix(s.x, s.y, u) * k; gl_Position = vec4(p / res * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); gl_PointSize = r + 1.5;
}`
const FRAG = `#version 300 es
precision mediump float; in vec4 c; in float r; out vec4 o;
void main() { float d = length(gl_PointCoord - .5) * (r + 1.5); float m = smoothstep(r * .5 + .6, r * .5 - .6, d) * c.a; o = vec4(c.rgb * m, m); }`

export class Swarm {
  private gl: WebGL2RenderingContext | null; private c2: CanvasRenderingContext2D | null = null; private prog: WebGLProgram | null = null; private bufs: WebGLBuffer[] = []
  private from: Scene | null = null; private to: Scene | null = null; private wait = new Float32Array(0); private start = 0; private span = 1; private id = 0; private w = 0; private h = 0; private k = 1; private el: HTMLCanvasElement
  calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  constructor(el: HTMLCanvasElement) {
    this.el = el; this.gl = el.getContext('webgl2', { premultipliedAlpha: true, antialias: false })
    const gl = this.gl
    if (gl) {
      const p = gl.createProgram()
      for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const h = gl.createShader(k)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h) }
      gl.linkProgram(p); this.prog = p; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      ;[2, 2, 4, 4, 2, 1].forEach((n, i) => { const b = gl.createBuffer()!; this.bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0) })
    } else this.c2 = el.getContext('2d')
  }
  size(w: number, h: number) { this.k = Math.min(2, window.devicePixelRatio || 1); this.w = w; this.h = h; this.el.width = Math.round(w * this.k); this.el.height = Math.round(h * this.k); this.draw() }
  /** Move to a new arrangement. `ms` 0 jumps. */
  go(next: Scene, ms = 1300) {
    const n = next.size.length
    if (this.calm) ms = 0
    if (!this.to || this.to.size.length !== n) { this.from = { pos: next.pos.slice(), rgba: next.rgba.slice(), size: next.size.slice() }; for (let i = 0; i < n; i++) { this.from.rgba[i * 4 + 3] = 0; this.from.pos[i * 2] = this.w / 2 + (next.pos[i * 2] - this.w / 2) * 1.5; this.from.pos[i * 2 + 1] = this.h / 2 + (next.pos[i * 2 + 1] - this.h / 2) * 1.5 } this.wait = Float32Array.from({ length: n }, (_, i) => (i * 0.6180339) % 1) } else this.from = this.now()
    this.to = next; this.span = Math.max(1, ms); this.start = performance.now() - (ms ? 0 : 1); this.upload(); this.wake()
  }
  /** Where every dot is at this moment. */
  private now(): Scene {
    const a = this.from!, b = this.to!, t = Math.min(1, (performance.now() - this.start) / this.span); if (t >= 1) return b
    const n = b.size.length, out = { pos: new Float32Array(n * 2), rgba: new Float32Array(n * 4), size: new Float32Array(n) }
    for (let i = 0; i < n; i++) {
      let u = Math.max(0, Math.min(1, (t - this.wait[i] * 0.38) / 0.62)); u = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2
      for (let j = 0; j < 2; j++) out.pos[i * 2 + j] = a.pos[i * 2 + j] + (b.pos[i * 2 + j] - a.pos[i * 2 + j]) * u
      for (let j = 0; j < 4; j++) out.rgba[i * 4 + j] = a.rgba[i * 4 + j] + (b.rgba[i * 4 + j] - a.rgba[i * 4 + j]) * u
      out.size[i] = a.size[i] + (b.size[i] - a.size[i]) * u
    }
    return out
  }
  private upload() {
    const gl = this.gl; if (!gl || !this.from || !this.to) return
    const n = this.to.size.length, s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { s[i * 2] = this.from.size[i]; s[i * 2 + 1] = this.to.size[i] }
    ;[this.from.pos, this.to.pos, this.from.rgba, this.to.rgba, s, this.wait].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[i]); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW) })
  }
  private wake() { if (!this.id) this.id = requestAnimationFrame(() => { this.id = 0; this.draw(); if (performance.now() - this.start < this.span + 40) this.wake() }) }
  draw() {
    if (!this.to || !this.w) return
    const t = Math.min(1, (performance.now() - this.start) / this.span), gl = this.gl
    if (gl && this.prog) {
      gl.viewport(0, 0, this.el.width, this.el.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(this.prog)
      gl.uniform2f(gl.getUniformLocation(this.prog, 'res'), this.w, this.h); gl.uniform1f(gl.getUniformLocation(this.prog, 't'), t); gl.uniform1f(gl.getUniformLocation(this.prog, 'k'), this.k); gl.drawArrays(gl.POINTS, 0, this.to.size.length)
    } else if (this.c2) {
      const c = this.c2, s = this.now(); c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, this.w, this.h)
      for (let i = 0; i < s.size.length; i++) { const a = s.rgba[i * 4 + 3]; if (a < 0.02) continue; c.fillStyle = `rgba(${s.rgba[i * 4] * 255 | 0},${s.rgba[i * 4 + 1] * 255 | 0},${s.rgba[i * 4 + 2] * 255 | 0},${a})`; const d = s.size[i]; c.fillRect(s.pos[i * 2] - d / 2, s.pos[i * 2 + 1] - d / 2, d, d) }
    }
  }
  stop() { cancelAnimationFrame(this.id); this.gl?.getExtension('WEBGL_lose_context')?.loseContext() }
}
