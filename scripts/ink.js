// Add the corner masks and the brush field before thresholding so they fuse.
function createInkRenderer(canvas, blobImage) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false
  });
  if (!gl) return null;

  const brushVertex = `#version 300 es
    layout(location = 0) in vec3 a_point;
    uniform vec2 u_resolution;
    uniform vec3 u_scene;
    out vec2 v_distance;
    flat out float v_weight;

    void main() {
      const vec2 corners[4] = vec2[4](
        vec2(-1, -1), vec2(1, -1), vec2(-1, 1), vec2(1, 1)
      );
      v_distance = 2.4 * corners[gl_VertexID];
      v_weight = a_point.z;
      vec2 screen = u_scene.xy + (a_point.xy + 64.0 * v_distance) * u_scene.z;
      gl_Position = vec4(screen / u_resolution * vec2(2, -2) + vec2(-1, 1), 0, 1);
    }`;

  const brushFragment = `#version 300 es
    precision highp float;
    in vec2 v_distance;
    flat in float v_weight;
    uniform float u_fieldScale;
    out vec4 color;

    void main() {
      color = vec4(v_weight * exp(-dot(v_distance, v_distance)) * u_fieldScale, 0, 0, 0);
    }`;

  const fullscreenVertex = `#version 300 es
    void main() {
      const vec2 corners[4] = vec2[4](
        vec2(-1, -1), vec2(1, -1), vec2(-1, 1), vec2(1, 1)
      );
      gl_Position = vec4(corners[gl_VertexID], 0, 1);
    }`;

  const compositeFragment = `#version 300 es
    precision highp float;
    uniform sampler2D u_blobs;
    uniform sampler2D u_trail;
    uniform sampler2D u_text;
    uniform vec2 u_resolution;
    uniform vec3 u_scene;
    uniform vec3 u_top;
    uniform vec2 u_leftDrift;
    uniform vec2 u_rightDrift;
    uniform float u_dpr;
    uniform float u_fieldScale;
    out vec4 color;

    const vec3 ink = vec3(11, 34, 56) / 255.0;
    const vec3 sand = vec3(232, 229, 217) / 255.0;
    const vec2 frameSize = vec2(1440, 968);

    float hash(vec2 cell) {
      vec3 p = fract(vec3(cell.xyx) * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float stars(vec2 pixel) {
      vec2 frame = (pixel - u_scene.xy) / u_scene.z;
      vec2 cell = floor(frame / 22.0);
      if (hash(cell) <= 0.8) return 0.0;
      vec2 center = (cell + 0.2 + 0.6 * vec2(
        hash(cell + vec2(12.1, 8.2)), hash(cell + vec2(4.4, 9.6))
      )) * 22.0;
      float radius = mix(0.55, 1.5, hash(cell + 6.1)) * u_scene.z + 0.35 * u_dpr;
      float distanceToCenter = length(frame - center) * u_scene.z;
      float light = 1.0 - smoothstep(max(0.0, radius - 0.45 * u_dpr),
        radius + 0.45 * u_dpr, distanceToCenter);
      return light * mix(0.45, 1.0, hash(cell + 16.5));
    }

    void main() {
      vec2 pixel = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
      vec2 top = (pixel - u_top.xy) / u_top.z;
      vec2 scene = (pixel - u_scene.xy) / u_scene.z;
      float field = texture(u_blobs, top / frameSize).r
        + texture(u_blobs, (scene - u_leftDrift) / frameSize).g
        + texture(u_blobs, (scene - u_rightDrift) / frameSize).b
        + texture(u_trail, gl_FragCoord.xy / u_resolution).r / u_fieldScale;
      float aa = max(fwidth(field) * 0.75, 0.001);
      float alpha = smoothstep(0.5 - aa, 0.5 + aa, field);
      if (alpha == 0.0) discard;
      float text = texture(u_text, pixel / u_resolution).a;
      vec3 colorInInk = mix(mix(ink, sand, stars(pixel)), sand, text);
      color = vec4(colorInInk * alpha, alpha);
    }`;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function program(vertex, fragment, names) {
    const vertexShader = compile(gl.VERTEX_SHADER, vertex);
    const fragmentShader = compile(gl.FRAGMENT_SHADER, fragment);
    const handle = gl.createProgram();
    gl.attachShader(handle, vertexShader);
    gl.attachShader(handle, fragmentShader);
    gl.linkProgram(handle);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(handle));
    }
    const uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(handle, "u_" + name)]));
    return { handle, uniforms };
  }

  function texture() {
    const handle = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return handle;
  }

  const brush = program(brushVertex, brushFragment, ["resolution", "scene", "fieldScale"]);
  const composite = program(fullscreenVertex, compositeFragment, [
    "blobs", "trail", "text", "resolution", "scene", "top", "leftDrift", "rightDrift", "dpr", "fieldScale"
  ]);
  const brushArray = gl.createVertexArray();
  const pointBuffer = gl.createBuffer();
  gl.bindVertexArray(brushArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.bindVertexArray(null);

  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const blobs = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, blobImage);

  const trail = texture();
  const text = texture();
  const framebuffer = gl.createFramebuffer();
  let floatField = Boolean(gl.getExtension("EXT_color_buffer_float"));
  let fieldWidth;
  let fieldHeight;

  gl.useProgram(composite.handle);
  gl.uniform1i(composite.uniforms.blobs, 0);
  gl.uniform1i(composite.uniforms.trail, 1);
  gl.uniform1i(composite.uniforms.text, 2);
  gl.clearColor(0, 0, 0, 0);

  function resize(width, height, reveal) {
    canvas.width = width;
    canvas.height = height;
    fieldWidth = Math.max(1, Math.ceil(width / 4));
    fieldHeight = Math.max(1, Math.ceil(height / 4));

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, text);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, reveal);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, trail);
    gl.texImage2D(gl.TEXTURE_2D, 0, floatField ? gl.RGBA16F : gl.RGBA8, fieldWidth, fieldHeight,
      0, gl.RGBA, floatField ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, trail, 0);
    if (floatField && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      floatField = false;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fieldWidth, fieldHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, blobs);
  }

  function draw(points, scene, top, dpr, leftDrift, rightDrift) {
    const { width, height } = canvas;
    const fieldScale = floatField ? 1 : 0.25;

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, fieldWidth, fieldHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (points.length) {
      gl.useProgram(brush.handle);
      gl.uniform2f(brush.uniforms.resolution, width, height);
      gl.uniform3fv(brush.uniforms.scene, scene);
      gl.uniform1f(brush.uniforms.fieldScale, fieldScale);
      gl.bindVertexArray(brushArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, points.length / 3);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(composite.handle);
    gl.uniform2f(composite.uniforms.resolution, width, height);
    gl.uniform3fv(composite.uniforms.scene, scene);
    gl.uniform3fv(composite.uniforms.top, top);
    gl.uniform2fv(composite.uniforms.leftDrift, leftDrift);
    gl.uniform2fv(composite.uniforms.rightDrift, rightDrift);
    gl.uniform1f(composite.uniforms.dpr, dpr);
    gl.uniform1f(composite.uniforms.fieldScale, fieldScale);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return { resize, draw };
}
