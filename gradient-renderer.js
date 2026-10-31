(function initializeLiaGradientRenderer(root, factory) {
  const renderer = factory();
  if (typeof module === "object" && module.exports) module.exports = renderer;
  else root.LiaGradientRenderer = renderer;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // Gradient backgrounds paint here instead of with CSS when WebGL is
  // available. The browser rounds CSS gradients to 8 bits per channel, and on
  // many GPUs it adds too little dithering to hide the steps, so the soft
  // clouds show visible rings in dark themes. This shader computes each pixel
  // in floating point and adds about one level of noise before rounding.
  //
  // Cloud centers and fade ends are fractions of the overscanned box that the
  // CSS fallback (`.background-image-layer::before` in styles.css) uses: the
  // viewport grown by 18% on each side and then scaled by 1.06. Keep the two
  // in step.
  const GRADIENT_CLOUDS = Object.freeze([
    Object.freeze({ x: 0.12, y: 0.18, end: 0.5 }),
    Object.freeze({ x: 0.85, y: 0.75, end: 0.47 }),
    Object.freeze({ x: 0.82, y: 0.06, end: 0.48 }),
    Object.freeze({ x: 0.08, y: 1, end: 0.5 })
  ]);
  const OVERSCAN = 1.36 * 1.06;

  // Each cloud is a CSS `radial-gradient(ellipse at x y)` with the default
  // farthest-corner size: the farthest-side radii scaled by the square root
  // of two. Returns device-pixel centers and the radii where each cloud
  // fades out, with y measured from the top.
  function cloudGeometry(width, height) {
    const boxWidth = width * OVERSCAN;
    const boxHeight = height * OVERSCAN;
    const left = (width - boxWidth) / 2;
    const top = (height - boxHeight) / 2;
    return GRADIENT_CLOUDS.map((cloud) => ({
      x: left + cloud.x * boxWidth,
      y: top + cloud.y * boxHeight,
      radiusX: Math.max(cloud.x, 1 - cloud.x) * boxWidth * Math.SQRT2 * cloud.end,
      radiusY: Math.max(cloud.y, 1 - cloud.y) * boxHeight * Math.SQRT2 * cloud.end
    }));
  }

  function hexToRgb(hex) {
    return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  }

  // The shader blends the clouds in array order, so the last one ends on top.
  // CSS paints the first background layer on top, so the arrays hold the
  // clouds in reverse to give the canvas the same overlaps as the fallback.
  function shaderUniforms(presetColors, width, height) {
    const [base, ...clouds] = presetColors.map(hexToRgb);
    const geometry = cloudGeometry(width, height);
    const bottomFirst = (list) => [...list].reverse();
    return {
      base,
      colors: bottomFirst(clouds).flat(),
      centers: bottomFirst(geometry).flatMap((cloud) => [cloud.x, cloud.y]),
      inverseRadii: bottomFirst(geometry).flatMap((cloud) => [1 / cloud.radiusX, 1 / cloud.radiusY])
    };
  }

  const VERTEX_SHADER = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

  const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float height;
uniform vec3 base;
uniform vec3 colors[4];
uniform vec2 centers[4];
uniform vec2 inverseRadii[4];

float hash(vec2 point) {
  vec3 p = fract(vec3(point.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, height - gl_FragCoord.y);
  vec3 color = base;
  for (int index = 0; index < 4; index++) {
    float reach = length((pixel - centers[index]) * inverseRadii[index]);
    color = mix(color, colors[index], 1.0 - smoothstep(0.0, 1.0, reach));
  }
  // Triangular noise spanning one level on each side hides 8-bit steps
  // without visible grain.
  float noise = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.13) - 1.0;
  gl_FragColor = vec4(color + noise / 255.0, 1.0);
}`;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createProgram(gl) {
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vertex || !fragment) return null;
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniform = (name) => gl.getUniformLocation(program, name);
    return {
      height: uniform("height"),
      base: uniform("base"),
      colors: uniform("colors"),
      centers: uniform("centers"),
      inverseRadii: uniform("inverseRadii")
    };
  }

  // Returns null when WebGL is unavailable so the caller keeps the CSS
  // gradient. `onContextChange` runs after the context is lost or restored;
  // draw() returns false while no context is usable, and isContextLost()
  // reports it.
  function createGradientRenderer(canvas, onContextChange) {
    const options = { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" };
    const gl = canvas.getContext("webgl", options);
    if (!gl) return null;
    let uniforms = createProgram(gl);
    if (!uniforms) return null;
    let lost = false;

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      lost = true;
      uniforms = null;
      onContextChange?.();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      lost = false;
      uniforms = createProgram(gl);
      onContextChange?.();
    });

    function draw(presetColors, width, height) {
      if (lost || !uniforms) return false;
      const maxSize = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      const scale = Math.min(1, maxSize[0] / width, maxSize[1] / height);
      const pixelWidth = Math.max(1, Math.floor(width * scale));
      const pixelHeight = Math.max(1, Math.floor(height * scale));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

      const values = shaderUniforms(presetColors, pixelWidth, pixelHeight);
      gl.viewport(0, 0, pixelWidth, pixelHeight);
      gl.uniform1f(uniforms.height, pixelHeight);
      gl.uniform3fv(uniforms.base, values.base);
      gl.uniform3fv(uniforms.colors, values.colors);
      gl.uniform2fv(uniforms.centers, values.centers);
      gl.uniform2fv(uniforms.inverseRadii, values.inverseRadii);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    }

    // Shrinking the drawing buffer releases its memory while another
    // background type is showing.
    function release() {
      canvas.width = 0;
      canvas.height = 0;
    }

    function isContextLost() {
      return lost || gl.isContextLost();
    }

    return Object.freeze({ draw, release, isContextLost });
  }

  return Object.freeze({
    GRADIENT_CLOUDS,
    cloudGeometry,
    shaderUniforms,
    createGradientRenderer
  });
}));
