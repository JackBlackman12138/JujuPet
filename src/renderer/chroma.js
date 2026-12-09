// 实时绿幕抠像 + 无缝过渡
// 两段画面在同一个着色器里按“预乘透明度”混合：重叠处始终 100% 不透明，切换时不会发白/透出桌面
(function () {
  const VS = `attribute vec2 p; varying vec2 uv;
    void main(){ uv = vec2((p.x+1.0)*0.5, 1.0-(p.y+1.0)*0.5); gl_Position = vec4(p,0.0,1.0); }`;
  const FS = `precision mediump float; varying vec2 uv;
    uniform sampler2D texA, texB; uniform vec2 keyA, keyB; uniform vec3 rgbA, rgbB; uniform float mixT, fracA, fracB, rawA, rawB;
    vec2 cc(vec3 c){ return vec2(-0.169*c.r-0.331*c.g+0.5*c.b, 0.5*c.r-0.419*c.g-0.081*c.b); }
    // frac = 该素材在画布里占的高度比例；素材统一贴底对齐（方形素材下方对齐，竖版素材头顶有余量）
    vec4 keyed(sampler2D tx, vec2 kc, vec3 krgb, float frac){
      float ty = (uv.y - (1.0 - frac)) / frac;
      if (ty < 0.0) return vec4(0.0);
      vec3 c = texture2D(tx, vec2(uv.x, ty)).rgb;
      float d = distance(cc(c), kc);
      float a = smoothstep(0.13, 0.27, d);
      // 反混合：半透明像素 = a·前景 + (1-a)·绿幕，把绿幕成分减掉，光晕 / 发丝边缘还原成本来的颜色（不再发灰发绿）
      if (a > 0.0 && a < 1.0) c = clamp((c - (1.0 - a) * krgb) / max(a, 0.05), 0.0, 1.0);
      float spill = 1.0 - smoothstep(0.20, 0.45, d);
      float m = max(c.r, c.b);
      if (c.g > m) c.g = mix(c.g, m, max(spill, 1.0 - a));
      return vec4(c * a, a);              // 预乘
    }
    // raw = 已经抠好图的快照（过渡被打断时，把屏幕上的混合画面存下来接着过渡）
    vec4 src(sampler2D tx, vec2 kc, vec3 krgb, float frac, float raw){
      if (raw > 0.5) { vec4 c = texture2D(tx, uv); return vec4(c.rgb * c.a, c.a); }
      return keyed(tx, kc, krgb, frac);
    }
    void main(){
      vec4 A = src(texA, keyA, rgbA, fracA, rawA);
      gl_FragColor = mixT > 0.0 ? mix(A, src(texB, keyB, rgbB, fracB, rawB), mixT) : A;
    }`;

  const isReady = (el) => !!el && (el.tagName === 'VIDEO' ? el.readyState >= 2 && !el.seeking : el.tagName === 'CANVAS' ? el.width > 0 : el.complete && el.naturalWidth > 0);

  class ChromaStage {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true, antialias: false });
      this.gl = gl;
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr); gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.tex = [0, 1].map((i) => {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 255, 0, 255]));
        return t;
      });
      gl.uniform1i(gl.getUniformLocation(pr, 'texA'), 0);
      gl.uniform1i(gl.getUniformLocation(pr, 'texB'), 1);
      this.uKey = [gl.getUniformLocation(pr, 'keyA'), gl.getUniformLocation(pr, 'keyB')];
      this.uRGB = [gl.getUniformLocation(pr, 'rgbA'), gl.getUniformLocation(pr, 'rgbB')];
      this.uMix = gl.getUniformLocation(pr, 'mixT');
      this.uFrac = [gl.getUniformLocation(pr, 'fracA'), gl.getUniformLocation(pr, 'fracB')];
      this.uRaw = [gl.getUniformLocation(pr, 'rawA'), gl.getUniformLocation(pr, 'rawB')];
      this.snap = document.createElement('canvas');
      this.keys = new WeakMap();
      this.sampler = document.createElement('canvas'); this.sampler.width = this.sampler.height = 16;
    }
    static ready(el) { return isReady(el); }
    // 从画面四角取样背景色（每个素材只取一次），兼容不同模型给的“绿”
    keyFor(el) {
      if (this.keys.has(el)) return this.keys.get(el);
      let k = [0, 1, 0];
      try {
        const w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight;
        const x = this.sampler.getContext('2d', { willReadFrequently: true });
        let acc = [0, 0, 0], n = 0;
        for (const [sx, sy] of [[2, 2], [w - 6, 2], [2, h - 6], [w - 6, h - 6]]) {
          x.drawImage(el, sx, sy, 4, 4, 0, 0, 4, 4);
          const d = x.getImageData(0, 0, 4, 4).data;
          for (let i = 0; i < d.length; i += 4) { acc[0] += d[i]; acc[1] += d[i + 1]; acc[2] += d[i + 2]; n++; }
        }
        const s = acc.map((v) => v / n / 255);
        if (s[1] > 0.5 && s[1] > s[0] + 0.2 && s[1] > s[2] + 0.2) k = s;
      } catch (e) {}
      const cc = [-0.169 * k[0] - 0.331 * k[1] + 0.5 * k[2], 0.5 * k[0] - 0.419 * k[1] - 0.081 * k[2], k[0], k[1], k[2]];
      this.keys.set(el, cc);
      return cc;
    }
    upload(i, el) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]);
      if (el.tagName === 'CANVAS') {                 // 快照：直接用它的透明度，不抠像
        if (el._uploaded) { gl.uniform1f(this.uRaw[i], 1); return; }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
        el._uploaded = true;
        gl.uniform1f(this.uRaw[i], 1); gl.uniform1f(this.uFrac[i], 1);
        return;
      }
      gl.uniform1f(this.uRaw[i], 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, el);
      const k = this.keyFor(el); gl.uniform2f(this.uKey[i], k[0], k[1]); gl.uniform3f(this.uRGB[i], k[2], k[3], k[4]);
      const w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight;
      const frac = Math.min(1, (h / w) / (this.canvas.height / this.canvas.width));
      gl.uniform1f(this.uFrac[i], frac);
    }
    // a = 当前画面，b = 正在淡入的画面，t = 0..1
    draw(a, b, t) {
      const gl = this.gl;
      const okA = isReady(a), okB = !!b && b !== a && isReady(b) && t > 0;
      if (!okA && !okB) return;   // 都没准备好：保留上一帧，绝不画空白
      if (okA) this.upload(0, a); else this.upload(0, b);
      if (okB) this.upload(1, b);
      gl.uniform1f(this.uMix, okA && okB ? Math.min(1, t) : 0);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // 把当前屏幕上的画面（可能是两段动画的混合）存成快照，作为下一次过渡的起点
    snapshot() {
      const c = this.snap;
      if (c.width !== this.canvas.width || c.height !== this.canvas.height) { c.width = this.canvas.width; c.height = this.canvas.height; }
      const x = c.getContext('2d');
      x.clearRect(0, 0, c.width, c.height);
      x.drawImage(this.canvas, 0, 0);
      c._uploaded = false;
      return c;
    }
    alphaAt(x, y) {
      const gl = this.gl, px = new Uint8Array(4);
      gl.readPixels(Math.round(x), Math.round(this.canvas.height - y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[3] / 255;
    }
  }
  window.ChromaStage = ChromaStage;
})();
