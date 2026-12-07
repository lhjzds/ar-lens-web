// node_modules/@tracear/sdk/dist/wasm/tracear_wasm.js
var Engine = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    EngineFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_engine_free(ptr, 0);
  }
  /**
   * Add a compiled `.tracear` marker with its physical width (meters, or
   * any unit — poses come out in the same unit; pass 1.0 if unknown).
   * Returns the marker index.
   * @param {Uint8Array} bytes
   * @param {number} physical_width
   * @returns {number}
   */
  add_marker(bytes, physical_width) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.engine_add_marker(this.__wbg_ptr, ptr0, len0, physical_width);
    if (ret[2]) {
      throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] >>> 0;
  }
  /**
   * Add every marker contained in a `.tracear` file — a single-marker file
   * or a multi-marker pack. `physical_widths` supplies widths for the
   * contained markers in order; missing entries default to 1.0. Returns
   * the assigned marker indices.
   * @param {Uint8Array} bytes
   * @param {Float64Array} physical_widths
   * @returns {Uint32Array}
   */
  add_markers(bytes, physical_widths) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayF64ToWasm0(physical_widths, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.engine_add_markers(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    if (ret[3]) {
      throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v3;
  }
  /**
   * Stateless one-shot detection (detectImage API): raw un-filtered pose,
   * zero velocities. Same result layout.
   * @param {Uint8Array} rgba
   * @param {number} width
   * @param {number} height
   * @returns {Float64Array}
   */
  detect_rgba(rgba, width, height) {
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.engine_detect_rgba(this.__wbg_ptr, ptr0, len0, width, height);
    if (ret[3]) {
      throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
  }
  /**
   * @returns {number}
   */
  marker_count() {
    const ret = wasm.engine_marker_count(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * Marker native size as [width, height] for overlay drawing.
   * @param {number} index
   * @returns {Uint32Array}
   */
  marker_size(index) {
    const ret = wasm.engine_marker_size(this.__wbg_ptr, index);
    var v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
  }
  constructor() {
    const ret = wasm.engine_new();
    this.__wbg_ptr = ret;
    EngineFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * Stateful processing of a live RGBA frame: detect<->track, pose
   * estimation, SE(3) filtering. `timestamp` is the frame's capture time
   * in ms (performance.now() domain). Returns RESULT_STRIDE f64 values
   * per marker (see constant above).
   * @param {Uint8Array} rgba
   * @param {number} width
   * @param {number} height
   * @param {number} timestamp
   * @returns {Float64Array}
   */
  process_rgba(rgba, width, height, timestamp) {
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.engine_process_rgba(this.__wbg_ptr, ptr0, len0, width, height, timestamp);
    if (ret[3]) {
      throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
  }
  /**
   * Stateful processing straight from a camera VideoFrame's Y plane
   * (WebCodecs fast path): the luma plane IS the grayscale image. The
   * frame is area-downscaled in here to exactly (out_width, out_height),
   * so the returned homographies live in that pixel space.
   * @param {Uint8Array} y
   * @param {number} stride
   * @param {number} width
   * @param {number} height
   * @param {number} out_width
   * @param {number} out_height
   * @param {number} timestamp
   * @returns {Float64Array}
   */
  process_yplane(y, stride, width, height, out_width, out_height, timestamp) {
    const ptr0 = passArray8ToWasm0(y, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.engine_process_yplane(this.__wbg_ptr, ptr0, len0, stride, width, height, out_width, out_height, timestamp);
    if (ret[3]) {
      throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
    return v2;
  }
  /**
   * Drop all tracking/filter state (e.g. when the camera stops).
   */
  reset() {
    wasm.engine_reset(this.__wbg_ptr);
  }
  /**
   * Cap the number of simultaneously tracked markers (0 = unlimited).
   * With 1 the session is exclusive: once a target is acquired, no other
   * detection runs at all until it is lost — the cheapest and steadiest
   * mode for "one target at a time" experiences.
   * @param {number} n
   */
  set_max_tracked(n) {
    wasm.engine_set_max_tracked(this.__wbg_ptr, n);
  }
};
if (Symbol.dispose) Engine.prototype[Symbol.dispose] = Engine.prototype.free;
function __wbg_get_imports() {
  const import0 = {
    __proto__: null,
    __wbg___wbindgen_throw_bb96b2010945f0bc: function(arg0, arg1) {
      throw new Error(getStringFromWasm0(arg0, arg1));
    },
    __wbindgen_cast_0000000000000001: function(arg0, arg1) {
      const ret = getStringFromWasm0(arg0, arg1);
      return ret;
    },
    __wbindgen_init_externref_table: function() {
      const table = wasm.__wbindgen_externrefs;
      const offset = table.grow(4);
      table.set(0, void 0);
      table.set(offset + 0, void 0);
      table.set(offset + 1, null);
      table.set(offset + 2, true);
      table.set(offset + 3, false);
    }
  };
  return {
    __proto__: null,
    "./tracear_wasm_bg.js": import0
  };
}
var EngineFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_engine_free(ptr, 1));
function getArrayF64FromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}
function getArrayU32FromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}
var cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
  if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
    cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
  }
  return cachedFloat64ArrayMemory0;
}
function getStringFromWasm0(ptr, len) {
  return decodeText(ptr >>> 0, len);
}
var cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
  if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
    cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
  }
  return cachedUint32ArrayMemory0;
}
var cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
  if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
    cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
  }
  return cachedUint8ArrayMemory0;
}
function passArray8ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 1, 1) >>> 0;
  getUint8ArrayMemory0().set(arg, ptr / 1);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function passArrayF64ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 8, 8) >>> 0;
  getFloat64ArrayMemory0().set(arg, ptr / 8);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function takeFromExternrefTable0(idx) {
  const value = wasm.__wbindgen_externrefs.get(idx);
  wasm.__externref_table_dealloc(idx);
  return value;
}
var cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
var MAX_SAFARI_DECODE_BYTES = 2146435072;
var numBytesDecoded = 0;
function decodeText(ptr, len) {
  numBytesDecoded += len;
  if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
    cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
    cachedTextDecoder.decode();
    numBytesDecoded = len;
  }
  return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}
var WASM_VECTOR_LEN = 0;
var wasmModule;
var wasmInstance;
var wasm;
function __wbg_finalize_init(instance, module) {
  wasmInstance = instance;
  wasm = instance.exports;
  wasmModule = module;
  cachedFloat64ArrayMemory0 = null;
  cachedUint32ArrayMemory0 = null;
  cachedUint8ArrayMemory0 = null;
  wasm.__wbindgen_start();
  return wasm;
}
async function __wbg_load(module, imports) {
  if (typeof Response === "function" && module instanceof Response) {
    if (!module.ok) {
      throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
    }
    if (typeof WebAssembly.instantiateStreaming === "function") {
      try {
        return await WebAssembly.instantiateStreaming(module, imports);
      } catch (e) {
        const validResponse = expectedResponseType(module.type);
        if (validResponse && module.headers.get("Content-Type") !== "application/wasm") {
          console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);
        } else {
          throw e;
        }
      }
    }
    const bytes = await module.arrayBuffer();
    return await WebAssembly.instantiate(bytes, imports);
  } else {
    const instance = await WebAssembly.instantiate(module, imports);
    if (instance instanceof WebAssembly.Instance) {
      return { instance, module };
    } else {
      return instance;
    }
  }
  function expectedResponseType(type) {
    switch (type) {
      case "basic":
      case "cors":
      case "default":
        return true;
    }
    return false;
  }
}
async function __wbg_init(module_or_path) {
  if (wasm !== void 0) return wasm;
  if (module_or_path !== void 0) {
    if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
      ({ module_or_path } = module_or_path);
    } else {
      console.warn("using deprecated parameters for the initialization function; pass a single object instead");
    }
  }
  if (module_or_path === void 0) {
    module_or_path = new URL("tracear_wasm_bg.wasm", import.meta.url);
  }
  const imports = __wbg_get_imports();
  if (typeof module_or_path === "string" || typeof Request === "function" && module_or_path instanceof Request || typeof URL === "function" && module_or_path instanceof URL) {
    module_or_path = fetch(module_or_path);
  }
  const { instance, module } = await __wbg_load(await module_or_path, imports);
  return __wbg_finalize_init(instance, module);
}

// node_modules/@tracear/sdk/dist/worker.js
var post = (msg, transfer = []) => self.postMessage(msg, transfer);
var engine = null;
var canvas = null;
var ctx = null;
var gl;
var glTex = null;
var glBuf = null;
var glW = 0;
var glH = 0;
function rgbaFromBitmapGL(bitmap, w, h) {
  if (gl === void 0) {
    try {
      gl = new OffscreenCanvas(1, 1).getContext("webgl", {
        antialias: false,
        depth: false,
        stencil: false
      });
      if (gl) {
        glTex = gl.createTexture();
        gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
        gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      }
    } catch {
      gl = null;
    }
  }
  if (!gl || !glTex)
    return null;
  try {
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glTex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl = null;
      return null;
    }
    if (!glBuf || glW !== w || glH !== h) {
      glBuf = new Uint8Array(w * h * 4);
      glW = w;
      glH = h;
    }
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, glBuf);
    bitmap.close();
    return glBuf;
  } catch {
    gl = null;
    return null;
  }
}
function rgbaFromBitmap(bitmap, w, h) {
  const viaGl = rgbaFromBitmapGL(bitmap, w, h);
  if (viaGl)
    return viaGl;
  if (!canvas || canvas.width !== w || canvas.height !== h) {
    canvas = new OffscreenCanvas(w, h);
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!ctx)
    throw new Error("tracear worker: no 2d context");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
}
self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === "init") {
      await __wbg_init();
      engine = new Engine();
      if (msg.maxTracked && msg.maxTracked > 0) {
        engine.set_max_tracked(msg.maxTracked);
      }
      const markerSizes = [];
      let widthCursor = 0;
      for (let i = 0; i < msg.markers.length; i++) {
        const widths = new Float64Array(msg.widths.slice(widthCursor).map((w) => w ?? 1));
        const indices = engine.add_markers(new Uint8Array(msg.markers[i]), widths);
        widthCursor += indices.length;
        for (const idx of indices) {
          const size = engine.marker_size(idx);
          markerSizes.push([size[0], size[1]]);
        }
      }
      post({ type: "ready", markerSizes });
    } else if (msg.type === "frame") {
      if (!engine) {
        msg.videoFrame?.close();
        return;
      }
      const t0 = performance.now();
      let data;
      if (msg.videoFrame) {
        const frame = msg.videoFrame;
        const fmt = frame.format ?? "";
        const rect = frame.visibleRect ?? { x: 0, y: 0, width: frame.codedWidth, height: frame.codedHeight };
        const aspectOk = rect.width > 0 && rect.height > 0 && Math.abs(rect.width / rect.height - msg.width / msg.height) / (msg.width / msg.height) < 0.01;
        if (!(fmt.startsWith("I420") || fmt === "NV12") || !aspectOk) {
          frame.close();
          post({ type: "fallback" });
          return;
        }
        const size = frame.allocationSize({ rect });
        const buf = new Uint8Array(size);
        const layout = await frame.copyTo(buf, { rect });
        frame.close();
        data = engine.process_yplane(buf.subarray(layout[0].offset), layout[0].stride, rect.width, rect.height, msg.width, msg.height, msg.timestamp);
      } else {
        const px = msg.bitmap ? rgbaFromBitmap(msg.bitmap, msg.width, msg.height) : new Uint8Array(msg.buf);
        data = msg.requestId !== void 0 ? engine.detect_rgba(px, msg.width, msg.height) : engine.process_rgba(px, msg.width, msg.height, msg.timestamp);
      }
      const ms = performance.now() - t0;
      post({
        type: "result",
        data,
        ms,
        timestamp: msg.timestamp,
        width: msg.width,
        height: msg.height,
        requestId: msg.requestId
      }, [data.buffer]);
    }
  } catch (e) {
    const frameMsg = msg;
    if (frameMsg.videoFrame) {
      try {
        frameMsg.videoFrame.close();
      } catch {
      }
      post({ type: "fallback" });
    } else {
      post({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
};
