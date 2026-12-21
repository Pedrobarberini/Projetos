// Mesma malha e projeção no WebGL e na versão para aparelhos sem WebGL.
export function createRenderer() {
  const surface = document.createElement("canvas");
  const gl = surface.getContext("webgl2", {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return software;
  const program = gl.createProgram();
  function shader(type, source) {
    const obj = gl.createShader(type);
    gl.shaderSource(obj, source);
    gl.compileShader(obj);
    if (!gl.getShaderParameter(obj, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(obj));
    gl.attachShader(program, obj);
    gl.deleteShader(obj);
  }
  shader(
    gl.VERTEX_SHADER,
    `#version 300 es
    in vec3 position;
    in vec3 color;
    uniform mat4 viewProjection;
    out vec3 light;
    void main(){gl_Position=viewProjection*vec4(position,1.);light=color;}
  `,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `#version 300 es
    precision highp float;
    in vec3 light;
    out vec4 pixel;
    void main(){pixel=vec4(light,1.);}
  `,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.031, 0.038, 0.085, 1);
  const matrix = gl.getUniformLocation(program, "viewProjection");
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, offset] of [
    ["position", 0],
    ["color", 12],
  ]) {
    const i = gl.getAttribLocation(program, name);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, offset);
    gl.enableVertexAttribArray(i);
  }
  let uploaded;
  return (ctx, mesh, projection) => {
    if (gl.isContextLost()) return software(ctx, mesh, projection);
    const { width, height } = ctx.canvas;
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (uploaded !== mesh) {
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      uploaded = mesh;
    }
    gl.uniformMatrix4fv(matrix, false, projection.elements);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 6);
    ctx.drawImage(surface, 0, 0);
  };
}

// Rasterização de triângulos com corte no plano próximo e teste de profundidade.
export function software(ctx, mesh, projection) {
  const { width: w, height: h } = ctx.canvas;
  const frame = ctx.createImageData(w, h),
    pixels = new Uint32Array(frame.data.buffer);
  pixels.fill(0xff160a08);
  const depth = new Float32Array(w * h).fill(1);
  const m = projection.elements;
  function vertex(i) {
    const x = mesh[i],
      y = mesh[i + 1],
      z = mesh[i + 2];
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
      m[3] * x + m[7] * y + m[11] * z + m[15],
      mesh[i + 3] * 255,
      mesh[i + 4] * 255,
      mesh[i + 5] * 255,
    ];
  }
  function triangle(a, b, c) {
    const ax = ((1 + a[0] / a[3]) * w) / 2,
      ay = ((1 - a[1] / a[3]) * h) / 2,
      az = a[2] / a[3],
      bx = ((1 + b[0] / b[3]) * w) / 2,
      by = ((1 - b[1] / b[3]) * h) / 2,
      bz = b[2] / b[3],
      cx = ((1 + c[0] / c[3]) * w) / 2,
      cy = ((1 - c[1] / c[3]) * h) / 2,
      cz = c[2] / c[3];
    const l = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      r = Math.min(w, Math.ceil(Math.max(ax, bx, cx))),
      t = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      d = Math.min(h, Math.ceil(Math.max(ay, by, cy)));
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (l >= r || t >= d || !det) return;
    for (let y = t; y < d; y++) {
      for (let x = l; x < r; x++) {
        const i = y * w + x,
          u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / det;
        if (u < -0.00001) continue;
        const v =
          ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / det;
        const q = 1 - u - v;
        if (v < -0.00001 || q < -0.00001) continue;
        const z = az * u + bz * v + cz * q;
        if (z >= depth[i]) continue;
        depth[i] = z;
        pixels[i] =
          0xff000000 |
          ((a[6] * u + b[6] * v + c[6] * q) << 16) |
          ((a[5] * u + b[5] * v + c[5] * q) << 8) |
          (a[4] * u + b[4] * v + c[4] * q);
      }
    }
  }
  for (let i = 0; i < mesh.length; i += 18) {
    const a = vertex(i),
      b = vertex(i + 6),
      c = vertex(i + 12);
    if (a[2] + a[3] >= 0 && b[2] + b[3] >= 0 && c[2] + c[3] >= 0)
      triangle(a, b, c);
    else {
      const poly = [];
      let prev = c;
      for (const cur of [a, b, c]) {
        const p = prev[2] + prev[3],
          n = cur[2] + cur[3];
        if (p < 0 !== n < 0)
          poly.push(prev.map((v, k) => v + ((cur[k] - v) * p) / (p - n)));
        if (n >= 0) poly.push(cur);
        prev = cur;
      }
      for (let j = 2; j < poly.length; j++)
        triangle(poly[0], poly[j - 1], poly[j]);
    }
  }
  ctx.putImageData(frame, 0, 0);
}
