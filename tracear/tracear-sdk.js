var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// tmp/tracear-build/dist/events.js
var Emitter = class {
  constructor() {
    this.listeners = /* @__PURE__ */ new Map();
  }
  /** Returns an unsubscribe function. */
  on(event, cb) {
    let set = this.listeners.get(event);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.listeners.set(event, set);
    }
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }
  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set)
      return;
    for (const cb of set)
      cb(payload);
  }
  clear() {
    this.listeners.clear();
  }
};

// tmp/tracear-build/dist/math.js
function quatSlerp(a2, b2, t2) {
  let [bx, by, bz, bw] = b2;
  let dot = a2[0] * bx + a2[1] * by + a2[2] * bz + a2[3] * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  if (dot > 0.9995) {
    const x2 = a2[0] + (bx - a2[0]) * t2;
    const y2 = a2[1] + (by - a2[1]) * t2;
    const z2 = a2[2] + (bz - a2[2]) * t2;
    const w2 = a2[3] + (bw - a2[3]) * t2;
    const n2 = Math.hypot(x2, y2, z2, w2) || 1;
    return [x2 / n2, y2 / n2, z2 / n2, w2 / n2];
  }
  const theta = Math.acos(dot);
  const s2 = Math.sin(theta);
  const wa2 = Math.sin((1 - t2) * theta) / s2;
  const wb = Math.sin(t2 * theta) / s2;
  return [a2[0] * wa2 + bx * wb, a2[1] * wa2 + by * wb, a2[2] * wa2 + bz * wb, a2[3] * wa2 + bw * wb];
}
function quatAngle(a2, b2) {
  const dot = Math.abs(a2[0] * b2[0] + a2[1] * b2[1] + a2[2] * b2[2] + a2[3] * b2[3]);
  return 2 * Math.acos(Math.min(1, dot));
}
function mat4FromPose(q2, t2, out) {
  const m2 = out ?? new Float32Array(16);
  const [x2, y2, z2, w2] = q2;
  const x22 = x2 + x2;
  const y22 = y2 + y2;
  const z22 = z2 + z2;
  const xx = x2 * x22;
  const xy = x2 * y22;
  const xz = x2 * z22;
  const yy = y2 * y22;
  const yz = y2 * z22;
  const zz = z2 * z22;
  const wx = w2 * x22;
  const wy = w2 * y22;
  const wz = w2 * z22;
  m2[0] = 1 - (yy + zz);
  m2[1] = xy + wz;
  m2[2] = xz - wy;
  m2[3] = 0;
  m2[4] = xy - wz;
  m2[5] = 1 - (xx + zz);
  m2[6] = yz + wx;
  m2[7] = 0;
  m2[8] = xz + wy;
  m2[9] = yz - wx;
  m2[10] = 1 - (xx + yy);
  m2[11] = 0;
  m2[12] = t2[0];
  m2[13] = t2[1];
  m2[14] = t2[2];
  m2[15] = 1;
  return m2;
}

// tmp/tracear-build/dist/index.js
var RESULT_STRIDE = 37;
var Tracear = class _Tracear {
  constructor(config, worker, markerSizes) {
    this.emitter = new Emitter();
    this.targets = [];
    this.canvas = null;
    this.ctx = null;
    this.stream = null;
    this.running = false;
    this.inflight = false;
    this.frameCb = null;
    this.usesRvfc = false;
    this.processW = 0;
    this.processH = 0;
    this.nextRequestId = 1;
    this.pending = /* @__PURE__ */ new Map();
    this.lastPoses = [];
    this.renderQuats = [];
    this.focalRatio = 0;
    this.lastProcessW = 0;
    this.lastProcessH = 0;
    this.useVideoFramePath = typeof VideoFrame === "function";
    this.useBitmapPath = typeof createImageBitmap === "function" && typeof OffscreenCanvas === "function";
    this.config = { maxProcessSize: 640, lostAfterMisses: 8, ...config };
    this.worker = worker;
    this.targets = markerSizes.map(([width, height]) => ({ found: false, misses: 0, width, height }));
    this.lastPoses = markerSizes.map(() => null);
    this.renderQuats = markerSizes.map(() => null);
    this.video = document.createElement("video");
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.style.display = "block";
    this.video.style.width = "100%";
    this.worker.onmessage = (ev) => {
      if (ev.data.type === "result") {
        const { requestId } = ev.data;
        if (requestId !== void 0) {
          this.pending.get(requestId)?.(ev.data);
          this.pending.delete(requestId);
        } else {
          this.onResult(ev.data);
        }
      } else if (ev.data.type === "fallback") {
        this.useVideoFramePath = false;
        this.inflight = false;
      } else if (ev.data.type === "error") {
        this.inflight = false;
        this.emitter.emit("error", { message: ev.data.message });
      }
    };
  }
  static async create(config) {
    if (!config.targets.length)
      throw new Error("tracear: at least one target is required");
    const markers = [];
    for (const t2 of config.targets) {
      if (typeof t2 === "string") {
        const res = await fetch(t2);
        if (!res.ok)
          throw new Error(`tracear: failed to fetch target ${t2} (${res.status})`);
        markers.push(await res.arrayBuffer());
      } else if (t2 instanceof Uint8Array) {
        markers.push(t2.slice().buffer);
      } else {
        markers.push(t2.slice(0));
      }
    }
    const worker = new Worker(new URL("./tracear-worker.js", import.meta.url), { type: "module" });
    const ready = new Promise((resolve, reject) => {
      worker.onmessage = (ev) => {
        if (ev.data.type === "ready")
          resolve(ev.data);
        else if (ev.data.type === "error")
          reject(new Error(`tracear: worker init failed: ${ev.data.message}`));
      };
      worker.onerror = (e2) => reject(new Error(`tracear: worker failed to load: ${e2.message}`));
    });
    const widths = config.targetWidthsMeters ?? [];
    worker.postMessage({ type: "init", markers, widths, maxTracked: config.maxTracked ?? 0 }, markers);
    const readyMsg = await ready;
    return new _Tracear(config, worker, readyMsg.markerSizes);
  }
  on(event, cb) {
    return this.emitter.on(event, cb);
  }
  async start() {
    if (this.running)
      return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        ...this.config.videoConstraints
      }
    });
    this.video.srcObject = this.stream;
    this.config.container.appendChild(this.video);
    await new Promise((resolve) => {
      if (this.video.readyState >= 2)
        resolve();
      else
        this.video.onloadeddata = () => resolve();
    });
    await this.video.play();
    const vw = this.video.videoWidth;
    const vh2 = this.video.videoHeight;
    const scale = Math.min(1, this.config.maxProcessSize / Math.max(vw, vh2));
    this.processW = Math.max(2, Math.round(vw * scale));
    this.processH = Math.max(2, Math.round(vh2 * scale));
    this.canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(this.processW, this.processH) : Object.assign(document.createElement("canvas"), { width: this.processW, height: this.processH });
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!this.ctx)
      throw new Error("tracear: could not create 2d context");
    this.running = true;
    this.inflight = false;
    this.usesRvfc = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
    this.scheduleFrame();
  }
  stop() {
    this.running = false;
    if (this.frameCb !== null) {
      if (this.usesRvfc)
        this.video.cancelVideoFrameCallback(this.frameCb);
      else
        cancelAnimationFrame(this.frameCb);
      this.frameCb = null;
    }
    this.stream?.getTracks().forEach((t2) => t2.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
  dispose() {
    this.stop();
    this.worker.terminate();
    this.video.remove();
    this.emitter.clear();
  }
  /**
   * Filtered pose extrapolated to a render timestamp (performance.now()
   * domain) — the render-time prediction that cancels filter/pipeline
   * latency. Returns a column-major 4x4 marker-object -> OpenCV-camera
   * matrix, or null while the target is not tracked. `tracear/three`
   * consumes this and handles axis conversion.
   */
  poseAt(index, timestamp) {
    const lp2 = this.lastPoses[index];
    if (!lp2)
      return null;
    const { pose } = lp2;
    const smoothstep = (x2, lo2, hi2) => {
      const t2 = Math.min(Math.max((x2 - lo2) / (hi2 - lo2), 0), 1);
      return t2 * t2 * (3 - 2 * t2);
    };
    const alphaSpeed = Math.max(smoothstep(lp2.emaSpeed, 0.1, 0.5), smoothstep(lp2.emaAngSpeed, 0.15, 0.8));
    const dp2 = [
      pose.rawPosition[0] - pose.position[0],
      pose.rawPosition[1] - pose.position[1],
      pose.rawPosition[2] - pose.position[2]
    ];
    const relPosErr = Math.hypot(dp2[0], dp2[1], dp2[2]) / Math.max(Math.abs(pose.position[2]), 0.2);
    const rotErr = quatAngle(pose.quaternion, pose.rawQuaternion);
    const alpha = Math.max(Math.min(alphaSpeed, 0.55), smoothstep(relPosErr, 4e-3, 0.02));
    const alphaRot = Math.max(Math.min(alphaSpeed, 0.8) * 0.5, smoothstep(rotErr, 0.025, 0.09));
    const basePos = [
      pose.position[0] + (pose.rawPosition[0] - pose.position[0]) * alpha,
      pose.position[1] + (pose.rawPosition[1] - pose.position[1]) * alpha,
      pose.position[2] + (pose.rawPosition[2] - pose.position[2]) * alpha
    ];
    const baseQ = quatSlerp(pose.quaternion, pose.rawQuaternion, alphaRot);
    const latency = Math.min(Math.max((timestamp - lp2.timestamp) / 1e3, 0), 0.1);
    const v2 = pose.velocity.map((x2) => Math.abs(x2) < 0.01 ? 0 : x2);
    const step = Math.hypot(v2[0], v2[1], v2[2]) * latency;
    const posScale = step > 0.2 ? 0.2 / step : 1;
    const p2 = [
      basePos[0] + v2[0] * latency * posScale,
      basePos[1] + v2[1] * latency * posScale,
      basePos[2] + v2[2] * latency * posScale
    ];
    const prevQ = this.renderQuats[index];
    const q2 = prevQ ? quatSlerp(prevQ, baseQ, 0.5) : baseQ;
    this.renderQuats[index] = q2;
    return mat4FromPose(q2, p2);
  }
  /** Latest camera intrinsics estimate (null before the first result). */
  intrinsics() {
    if (!this.focalRatio || !this.lastProcessW)
      return null;
    const f2 = this.focalRatio * Math.max(this.lastProcessW, this.lastProcessH);
    return {
      fx: f2,
      fy: f2,
      cx: this.lastProcessW / 2,
      cy: this.lastProcessH / 2,
      width: this.lastProcessW,
      height: this.lastProcessH
    };
  }
  /**
   * One-shot detection on a still image (no camera needed) — useful for
   * validating a marker, thumbnails, or automated tests. Returns one entry
   * per configured target, null where the target wasn't found. Does not
   * emit found/lost/update events.
   */
  async detectImage(source) {
    const bmp = await createImageBitmap(source);
    const scale = Math.min(1, this.config.maxProcessSize / Math.max(bmp.width, bmp.height));
    const w2 = Math.max(2, Math.round(bmp.width * scale));
    const h2 = Math.max(2, Math.round(bmp.height * scale));
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w2, h2) : Object.assign(document.createElement("canvas"), { width: w2, height: h2 });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx)
      throw new Error("tracear: could not create 2d context");
    ctx.drawImage(bmp, 0, 0, w2, h2);
    bmp.close();
    const img = ctx.getImageData(0, 0, w2, h2);
    const requestId = this.nextRequestId++;
    const result = await new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      this.worker.postMessage({ type: "frame", buf: img.data.buffer, width: w2, height: h2, timestamp: performance.now(), requestId }, [img.data.buffer]);
    });
    const out = [];
    for (let i2 = 0; i2 < this.targets.length; i2++) {
      out.push(this.parseUpdate(result, i2));
    }
    return out;
  }
  scheduleFrame() {
    if (!this.running)
      return;
    if (this.usesRvfc) {
      this.frameCb = this.video.requestVideoFrameCallback(() => this.processFrame());
    } else {
      this.frameCb = requestAnimationFrame(() => this.processFrame());
    }
  }
  processFrame() {
    if (!this.running)
      return;
    if (!this.inflight && this.video.readyState >= 2) {
      const timestamp = performance.now();
      if (this.useVideoFramePath) {
        let frame = null;
        try {
          frame = new VideoFrame(this.video);
        } catch {
          this.useVideoFramePath = false;
        }
        if (frame) {
          this.inflight = true;
          this.worker.postMessage({ type: "frame", videoFrame: frame, width: this.processW, height: this.processH, timestamp }, [frame]);
        }
      } else if (this.useBitmapPath) {
        this.inflight = true;
        createImageBitmap(this.video, {
          resizeWidth: this.processW,
          resizeHeight: this.processH
        }).then((bitmap) => {
          if (!this.running) {
            bitmap.close();
            this.inflight = false;
            return;
          }
          this.worker.postMessage({ type: "frame", bitmap, width: this.processW, height: this.processH, timestamp }, [bitmap]);
        }, () => {
          this.useBitmapPath = false;
          this.inflight = false;
        });
      } else if (this.ctx) {
        this.ctx.drawImage(this.video, 0, 0, this.processW, this.processH);
        const img = this.ctx.getImageData(0, 0, this.processW, this.processH);
        this.inflight = true;
        this.worker.postMessage({ type: "frame", buf: img.data.buffer, width: this.processW, height: this.processH, timestamp }, [img.data.buffer]);
      }
    }
    this.scheduleFrame();
  }
  parseUpdate(msg, index) {
    const d2 = msg.data;
    const base = index * RESULT_STRIDE;
    const status = d2[base];
    if (status === 0)
      return null;
    const state = this.targets[index];
    let pose;
    if (d2[base + 13] === 1) {
      pose = {
        quaternion: [d2[base + 14], d2[base + 15], d2[base + 16], d2[base + 17]],
        position: [d2[base + 18], d2[base + 19], d2[base + 20]],
        velocity: [d2[base + 21], d2[base + 22], d2[base + 23]],
        angularVelocity: [d2[base + 24], d2[base + 25], d2[base + 26]],
        posLagS: d2[base + 27],
        rotLagS: d2[base + 28],
        rawQuaternion: [d2[base + 29], d2[base + 30], d2[base + 31], d2[base + 32]],
        rawPosition: [d2[base + 33], d2[base + 34], d2[base + 35]]
      };
    }
    return {
      index,
      homography: d2.slice(base + 1, base + 10),
      markerWidth: state.width,
      markerHeight: state.height,
      tracking: status === 2,
      inliers: d2[base + 10],
      matches: d2[base + 11],
      quality: d2[base + 12],
      pose,
      timestamp: msg.timestamp,
      processWidth: msg.width,
      processHeight: msg.height,
      workerMs: msg.ms
    };
  }
  onResult(msg) {
    this.inflight = false;
    this.lastProcessW = msg.width;
    this.lastProcessH = msg.height;
    for (let i2 = 0; i2 < this.targets.length; i2++) {
      const state = this.targets[i2];
      const update = this.parseUpdate(msg, i2);
      if (update) {
        this.focalRatio = msg.data[i2 * RESULT_STRIDE + 36];
        if (update.pose) {
          const prev = this.lastPoses[i2];
          let instSpeed = 0;
          let instAngSpeed = 0;
          if (prev) {
            const dt2 = Math.max((msg.timestamp - prev.timestamp) / 1e3, 1e-3);
            const dp2 = update.pose.rawPosition.map((v2, k2) => v2 - prev.pose.rawPosition[k2]);
            instSpeed = Math.hypot(dp2[0], dp2[1], dp2[2]) / dt2;
            instAngSpeed = quatAngle(update.pose.rawQuaternion, prev.pose.rawQuaternion) / dt2;
          }
          const emaSpeed = prev ? prev.emaSpeed + 0.35 * (instSpeed - prev.emaSpeed) : instSpeed;
          const emaAngSpeed = prev ? prev.emaAngSpeed + 0.35 * (instAngSpeed - prev.emaAngSpeed) : instAngSpeed;
          this.lastPoses[i2] = { pose: update.pose, timestamp: msg.timestamp, emaSpeed, emaAngSpeed };
        }
        state.misses = 0;
        if (!state.found) {
          state.found = true;
          this.emitter.emit("targetFound", { index: i2 });
        }
        this.emitter.emit("update", update);
      } else if (state.found) {
        state.misses++;
        if (state.misses >= this.config.lostAfterMisses) {
          state.found = false;
          state.misses = 0;
          this.lastPoses[i2] = null;
          this.renderQuats[i2] = null;
          this.emitter.emit("targetLost", { index: i2 });
        }
      }
    }
  }
};

// tmp/tracear-build/three.module.min.js
var three_module_min_exports = {};
__export(three_module_min_exports, {
  ACESFilmicToneMapping: () => et,
  AddEquation: () => y,
  AddOperation: () => J,
  AdditiveAnimationBlendMode: () => ze,
  AdditiveBlending: () => g,
  AgXToneMapping: () => it,
  AlphaFormat: () => Bt,
  AlwaysCompare: () => Tn,
  AlwaysDepth: () => V,
  AlwaysStencilFunc: () => gn,
  AmbientLight: () => fp,
  AnimationAction: () => rm,
  AnimationClip: () => zd,
  AnimationLoader: () => Yd,
  AnimationMixer: () => am,
  AnimationObjectGroup: () => im,
  AnimationUtils: () => Ed,
  ArcCurve: () => Wh,
  ArrayCamera: () => Xl,
  ArrowHelper: () => Qm,
  AttachedBindMode: () => st,
  Audio: () => Hp,
  AudioAnalyser: () => Yp,
  AudioContext: () => Cp,
  AudioListener: () => Vp,
  AudioLoader: () => Ip,
  AxesHelper: () => tf,
  BackSide: () => d,
  BasicDepthPacking: () => Ge,
  BasicShadowMap: () => o,
  BatchedMesh: () => mh,
  Bone: () => Fc,
  BooleanKeyframeTrack: () => Ld,
  Box2: () => ym,
  Box3: () => Li,
  Box3Helper: () => Ym,
  BoxGeometry: () => ks,
  BoxHelper: () => qm,
  BufferAttribute: () => cs,
  BufferGeometry: () => Es,
  BufferGeometryLoader: () => Sp,
  ByteType: () => At,
  Cache: () => Vd,
  Camera: () => js,
  CameraHelper: () => Wm,
  CanvasTexture: () => Vh,
  CapsuleGeometry: () => uu,
  CatmullRomCurve3: () => Jh,
  CineonToneMapping: () => tt,
  CircleGeometry: () => du,
  ClampToEdgeWrapping: () => mt,
  Clock: () => Np,
  Color: () => Kr,
  ColorKeyframeTrack: () => Ud,
  ColorManagement: () => ai,
  CompressedArrayTexture: () => zh,
  CompressedCubeTexture: () => kh,
  CompressedTexture: () => Bh,
  CompressedTextureLoader: () => Zd,
  ConeGeometry: () => mu,
  ConstantAlphaFactor: () => B,
  ConstantColorFactor: () => O,
  Controls: () => nf,
  CubeCamera: () => $s,
  CubeReflectionMapping: () => lt,
  CubeRefractionMapping: () => ct,
  CubeTexture: () => Qs,
  CubeTextureLoader: () => Kd,
  CubeUVReflectionMapping: () => dt,
  CubicBezierCurve: () => tu,
  CubicBezierCurve3: () => eu,
  CubicInterpolant: () => Rd,
  CullFaceBack: () => r,
  CullFaceFront: () => s,
  CullFaceFrontBack: () => a,
  CullFaceNone: () => i,
  Curve: () => Hh,
  CurvePath: () => lu,
  CustomBlending: () => x,
  CustomToneMapping: () => nt,
  CylinderGeometry: () => pu,
  Cylindrical: () => vm,
  Data3DTexture: () => Ei,
  DataArrayTexture: () => Ti,
  DataTexture: () => Bc,
  DataTextureLoader: () => $d,
  DataUtils: () => as,
  DecrementStencilOp: () => sn,
  DecrementWrapStencilOp: () => on,
  DefaultLoadingManager: () => Gd,
  DepthFormat: () => Gt,
  DepthStencilFormat: () => Wt,
  DepthTexture: () => Ya,
  DetachedBindMode: () => at,
  DirectionalLight: () => mp,
  DirectionalLightHelper: () => Vm,
  DiscreteInterpolant: () => Id,
  DodecahedronGeometry: () => gu,
  DoubleSide: () => p,
  DstAlphaFactor: () => P,
  DstColorFactor: () => U,
  DynamicCopyUsage: () => Ln,
  DynamicDrawUsage: () => En,
  DynamicReadUsage: () => Cn,
  EdgesGeometry: () => Mu,
  EllipseCurve: () => Gh,
  EqualCompare: () => xn,
  EqualDepth: () => W,
  EqualStencilFunc: () => un,
  EquirectangularReflectionMapping: () => ht,
  EquirectangularRefractionMapping: () => ut,
  Euler: () => fr,
  EventDispatcher: () => Bn,
  ExtrudeGeometry: () => Ku,
  FileLoader: () => qd,
  Float16BufferAttribute: () => vs,
  Float32BufferAttribute: () => _s,
  FloatType: () => Lt,
  Fog: () => ic,
  FogExp2: () => nc,
  FramebufferTexture: () => Fh,
  FrontSide: () => u,
  Frustum: () => oa,
  GLBufferAttribute: () => um,
  GLSL1: () => Dn,
  GLSL3: () => Nn,
  GreaterCompare: () => Mn,
  GreaterDepth: () => j,
  GreaterEqualCompare: () => bn,
  GreaterEqualDepth: () => X,
  GreaterEqualStencilFunc: () => fn,
  GreaterStencilFunc: () => pn,
  GridHelper: () => Om,
  Group: () => jl,
  HalfFloatType: () => Ut,
  HemisphereLight: () => ep,
  HemisphereLightHelper: () => Nm,
  IcosahedronGeometry: () => Qu,
  ImageBitmapLoader: () => Ap,
  ImageLoader: () => Jd,
  ImageUtils: () => fi,
  IncrementStencilOp: () => rn,
  IncrementWrapStencilOp: () => an,
  InstancedBufferAttribute: () => Hc,
  InstancedBufferGeometry: () => Mp,
  InstancedInterleavedBuffer: () => hm,
  InstancedMesh: () => Jc,
  Int16BufferAttribute: () => ps,
  Int32BufferAttribute: () => fs,
  Int8BufferAttribute: () => hs,
  IntType: () => It,
  InterleavedBuffer: () => sc,
  InterleavedBufferAttribute: () => oc,
  Interpolant: () => Ad,
  InterpolateDiscrete: () => Le,
  InterpolateLinear: () => Ue,
  InterpolateSmooth: () => De,
  InvertStencilOp: () => ln,
  KeepStencilOp: () => en,
  KeyframeTrack: () => Pd,
  LOD: () => Ec,
  LatheGeometry: () => hu,
  Layers: () => gr,
  LessCompare: () => _n,
  LessDepth: () => H,
  LessEqualCompare: () => yn,
  LessEqualDepth: () => G,
  LessEqualStencilFunc: () => dn,
  LessStencilFunc: () => hn,
  Light: () => tp,
  LightProbe: () => _p,
  Line: () => bh,
  Line3: () => bm,
  LineBasicMaterial: () => fh,
  LineCurve: () => nu,
  LineCurve3: () => iu,
  LineDashedMaterial: () => yd,
  LineLoop: () => Rh,
  LineSegments: () => Ah,
  LinearFilter: () => Mt,
  LinearInterpolant: () => Cd,
  LinearMipMapLinearFilter: () => wt,
  LinearMipMapNearestFilter: () => bt,
  LinearMipmapLinearFilter: () => Tt,
  LinearMipmapNearestFilter: () => St,
  LinearSRGBColorSpace: () => Ke,
  LinearToneMapping: () => $,
  LinearTransfer: () => $e,
  Loader: () => Wd,
  LoaderUtils: () => yp,
  LoadingManager: () => Hd,
  LoopOnce: () => Ce,
  LoopPingPong: () => Pe,
  LoopRepeat: () => Ie,
  LuminanceAlphaFormat: () => Ht,
  LuminanceFormat: () => Vt,
  MOUSE: () => e,
  Material: () => ts,
  MaterialLoader: () => xp,
  MathUtils: () => Zn,
  Matrix2: () => _m,
  Matrix3: () => Kn,
  Matrix4: () => sr,
  MaxEquation: () => T,
  Mesh: () => Bs,
  MeshBasicMaterial: () => es,
  MeshDepthMaterial: () => Ol,
  MeshDistanceMaterial: () => Fl,
  MeshLambertMaterial: () => _d,
  MeshMatcapMaterial: () => xd,
  MeshNormalMaterial: () => vd,
  MeshPhongMaterial: () => fd,
  MeshPhysicalMaterial: () => md,
  MeshStandardMaterial: () => pd,
  MeshToonMaterial: () => gd,
  MinEquation: () => b,
  MirroredRepeatWrapping: () => ft,
  MixOperation: () => Z,
  MultiplyBlending: () => _,
  MultiplyOperation: () => Y,
  NearestFilter: () => gt,
  NearestMipMapLinearFilter: () => yt,
  NearestMipMapNearestFilter: () => _t,
  NearestMipmapLinearFilter: () => xt,
  NearestMipmapNearestFilter: () => vt,
  NeutralToneMapping: () => rt,
  NeverCompare: () => vn,
  NeverDepth: () => k,
  NeverStencilFunc: () => cn,
  NoBlending: () => m,
  NoColorSpace: () => Ze,
  NoToneMapping: () => K,
  NormalAnimationBlendMode: () => Be,
  NormalBlending: () => f,
  NotEqualCompare: () => Sn,
  NotEqualDepth: () => q,
  NotEqualStencilFunc: () => mn,
  NumberKeyframeTrack: () => Dd,
  Object3D: () => Lr,
  ObjectLoader: () => bp,
  ObjectSpaceNormalMap: () => Ye,
  OctahedronGeometry: () => td,
  OneFactor: () => E,
  OneMinusConstantAlphaFactor: () => z,
  OneMinusConstantColorFactor: () => F,
  OneMinusDstAlphaFactor: () => L,
  OneMinusDstColorFactor: () => D,
  OneMinusSrcAlphaFactor: () => I,
  OneMinusSrcColorFactor: () => R,
  OrthographicCamera: () => ba,
  PCFShadowMap: () => l,
  PCFSoftShadowMap: () => c,
  PMREMGenerator: () => Na,
  Path: () => cu,
  PerspectiveCamera: () => Js,
  Plane: () => ra,
  PlaneGeometry: () => ha,
  PlaneHelper: () => Zm,
  PointLight: () => dp,
  PointLightHelper: () => Pm,
  Points: () => Dh,
  PointsMaterial: () => Ch,
  PolarGridHelper: () => Fm,
  PolyhedronGeometry: () => fu,
  PositionalAudio: () => qp,
  PropertyBinding: () => nm,
  PropertyMixer: () => Zp,
  QuadraticBezierCurve: () => ru,
  QuadraticBezierCurve3: () => su,
  Quaternion: () => Ri,
  QuaternionKeyframeTrack: () => Od,
  QuaternionLinearInterpolant: () => Nd,
  RED_GREEN_RGTC2_Format: () => Ae,
  RED_RGTC1_Format: () => we,
  REVISION: () => t,
  RGBADepthPacking: () => We,
  RGBAFormat: () => kt,
  RGBAIntegerFormat: () => Jt,
  RGBA_ASTC_10x10_Format: () => xe,
  RGBA_ASTC_10x5_Format: () => ge,
  RGBA_ASTC_10x6_Format: () => ve,
  RGBA_ASTC_10x8_Format: () => _e,
  RGBA_ASTC_12x10_Format: () => ye,
  RGBA_ASTC_12x12_Format: () => Me,
  RGBA_ASTC_4x4_Format: () => le,
  RGBA_ASTC_5x4_Format: () => ce,
  RGBA_ASTC_5x5_Format: () => he,
  RGBA_ASTC_6x5_Format: () => ue,
  RGBA_ASTC_6x6_Format: () => de,
  RGBA_ASTC_8x5_Format: () => pe,
  RGBA_ASTC_8x6_Format: () => me,
  RGBA_ASTC_8x8_Format: () => fe,
  RGBA_BPTC_Format: () => Se,
  RGBA_ETC2_EAC_Format: () => oe,
  RGBA_PVRTC_2BPPV1_Format: () => re,
  RGBA_PVRTC_4BPPV1_Format: () => ie,
  RGBA_S3TC_DXT1_Format: () => $t,
  RGBA_S3TC_DXT3_Format: () => Qt,
  RGBA_S3TC_DXT5_Format: () => te,
  RGBDepthPacking: () => Xe,
  RGBFormat: () => zt,
  RGBIntegerFormat: () => Zt,
  RGB_BPTC_SIGNED_Format: () => be,
  RGB_BPTC_UNSIGNED_Format: () => Te,
  RGB_ETC1_Format: () => se,
  RGB_ETC2_Format: () => ae,
  RGB_PVRTC_2BPPV1_Format: () => ne,
  RGB_PVRTC_4BPPV1_Format: () => ee,
  RGB_S3TC_DXT1_Format: () => Kt,
  RGDepthPacking: () => je,
  RGFormat: () => qt,
  RGIntegerFormat: () => Yt,
  RawShaderMaterial: () => dd,
  Ray: () => rr,
  Raycaster: () => pm,
  RectAreaLight: () => gp,
  RedFormat: () => Xt,
  RedIntegerFormat: () => jt,
  ReinhardToneMapping: () => Q,
  RenderTarget: () => Si,
  RepeatWrapping: () => pt,
  ReplaceStencilOp: () => nn,
  ReverseSubtractEquation: () => S,
  RingGeometry: () => ed,
  SIGNED_RED_GREEN_RGTC2_Format: () => Re,
  SIGNED_RED_RGTC1_Format: () => Ee,
  SRGBColorSpace: () => Je,
  SRGBTransfer: () => Qe,
  Scene: () => rc,
  ShaderChunk: () => ua,
  ShaderLib: () => pa,
  ShaderMaterial: () => Xs,
  ShadowMaterial: () => ud,
  Shape: () => Su,
  ShapeGeometry: () => nd,
  ShapePath: () => ef,
  ShapeUtils: () => Yu,
  ShortType: () => Rt,
  Skeleton: () => Vc,
  SkeletonHelper: () => Cm,
  SkinnedMesh: () => Oc,
  Source: () => vi,
  Sphere: () => Ji,
  SphereGeometry: () => id,
  Spherical: () => gm,
  SphericalHarmonics3: () => vp,
  SplineCurve: () => au,
  SpotLight: () => op,
  SpotLightHelper: () => wm,
  Sprite: () => Sc,
  SpriteMaterial: () => lc,
  SrcAlphaFactor: () => C,
  SrcAlphaSaturateFactor: () => N,
  SrcColorFactor: () => A,
  StaticCopyUsage: () => Pn,
  StaticDrawUsage: () => wn,
  StaticReadUsage: () => Rn,
  StereoCamera: () => Dp,
  StreamCopyUsage: () => Un,
  StreamDrawUsage: () => An,
  StreamReadUsage: () => In,
  StringKeyframeTrack: () => Fd,
  SubtractEquation: () => M,
  SubtractiveBlending: () => v,
  TOUCH: () => n,
  TangentSpaceNormalMap: () => qe,
  TetrahedronGeometry: () => rd,
  Texture: () => yi,
  TextureLoader: () => Qd,
  TextureUtils: () => Hl,
  TorusGeometry: () => sd,
  TorusKnotGeometry: () => ad,
  Triangle: () => jr,
  TriangleFanDrawMode: () => He,
  TriangleStripDrawMode: () => Ve,
  TrianglesDrawMode: () => ke,
  TubeGeometry: () => od,
  UVMapping: () => ot,
  Uint16BufferAttribute: () => ms,
  Uint32BufferAttribute: () => gs,
  Uint8BufferAttribute: () => us,
  Uint8ClampedBufferAttribute: () => ds,
  Uniform: () => om,
  UniformsGroup: () => cm,
  UniformsLib: () => da,
  UniformsUtils: () => Ws,
  UnsignedByteType: () => Et,
  UnsignedInt248Type: () => Ot,
  UnsignedInt5999Type: () => Ft,
  UnsignedIntType: () => Pt,
  UnsignedShort4444Type: () => Dt,
  UnsignedShort5551Type: () => Nt,
  UnsignedShortType: () => Ct,
  VSMShadowMap: () => h,
  Vector2: () => Jn,
  Vector3: () => Ci,
  Vector4: () => Mi,
  VectorKeyframeTrack: () => Bd,
  VideoTexture: () => Oh,
  WebGL3DRenderTarget: () => Ai,
  WebGLArrayRenderTarget: () => wi,
  WebGLCoordinateSystem: () => On,
  WebGLCubeRenderTarget: () => ta,
  WebGLMultipleRenderTargets: () => rf,
  WebGLRenderTarget: () => bi,
  WebGLRenderer: () => ec,
  WebGLUtils: () => Wl,
  WebGPUCoordinateSystem: () => Fn,
  WireframeGeometry: () => ld,
  WrapAroundEnding: () => Fe,
  ZeroCurvatureEnding: () => Ne,
  ZeroFactor: () => w,
  ZeroSlopeEnding: () => Oe,
  ZeroStencilOp: () => tn,
  createCanvasElement: () => ii
});
var t = "170";
var e = { LEFT: 0, MIDDLE: 1, RIGHT: 2, ROTATE: 0, DOLLY: 1, PAN: 2 };
var n = { ROTATE: 0, PAN: 1, DOLLY_PAN: 2, DOLLY_ROTATE: 3 };
var i = 0;
var r = 1;
var s = 2;
var a = 3;
var o = 0;
var l = 1;
var c = 2;
var h = 3;
var u = 0;
var d = 1;
var p = 2;
var m = 0;
var f = 1;
var g = 2;
var v = 3;
var _ = 4;
var x = 5;
var y = 100;
var M = 101;
var S = 102;
var b = 103;
var T = 104;
var w = 200;
var E = 201;
var A = 202;
var R = 203;
var C = 204;
var I = 205;
var P = 206;
var L = 207;
var U = 208;
var D = 209;
var N = 210;
var O = 211;
var F = 212;
var B = 213;
var z = 214;
var k = 0;
var V = 1;
var H = 2;
var G = 3;
var W = 4;
var X = 5;
var j = 6;
var q = 7;
var Y = 0;
var Z = 1;
var J = 2;
var K = 0;
var $ = 1;
var Q = 2;
var tt = 3;
var et = 4;
var nt = 5;
var it = 6;
var rt = 7;
var st = "attached";
var at = "detached";
var ot = 300;
var lt = 301;
var ct = 302;
var ht = 303;
var ut = 304;
var dt = 306;
var pt = 1e3;
var mt = 1001;
var ft = 1002;
var gt = 1003;
var vt = 1004;
var _t = 1004;
var xt = 1005;
var yt = 1005;
var Mt = 1006;
var St = 1007;
var bt = 1007;
var Tt = 1008;
var wt = 1008;
var Et = 1009;
var At = 1010;
var Rt = 1011;
var Ct = 1012;
var It = 1013;
var Pt = 1014;
var Lt = 1015;
var Ut = 1016;
var Dt = 1017;
var Nt = 1018;
var Ot = 1020;
var Ft = 35902;
var Bt = 1021;
var zt = 1022;
var kt = 1023;
var Vt = 1024;
var Ht = 1025;
var Gt = 1026;
var Wt = 1027;
var Xt = 1028;
var jt = 1029;
var qt = 1030;
var Yt = 1031;
var Zt = 1032;
var Jt = 1033;
var Kt = 33776;
var $t = 33777;
var Qt = 33778;
var te = 33779;
var ee = 35840;
var ne = 35841;
var ie = 35842;
var re = 35843;
var se = 36196;
var ae = 37492;
var oe = 37496;
var le = 37808;
var ce = 37809;
var he = 37810;
var ue = 37811;
var de = 37812;
var pe = 37813;
var me = 37814;
var fe = 37815;
var ge = 37816;
var ve = 37817;
var _e = 37818;
var xe = 37819;
var ye = 37820;
var Me = 37821;
var Se = 36492;
var be = 36494;
var Te = 36495;
var we = 36283;
var Ee = 36284;
var Ae = 36285;
var Re = 36286;
var Ce = 2200;
var Ie = 2201;
var Pe = 2202;
var Le = 2300;
var Ue = 2301;
var De = 2302;
var Ne = 2400;
var Oe = 2401;
var Fe = 2402;
var Be = 2500;
var ze = 2501;
var ke = 0;
var Ve = 1;
var He = 2;
var Ge = 3200;
var We = 3201;
var Xe = 3202;
var je = 3203;
var qe = 0;
var Ye = 1;
var Ze = "";
var Je = "srgb";
var Ke = "srgb-linear";
var $e = "linear";
var Qe = "srgb";
var tn = 0;
var en = 7680;
var nn = 7681;
var rn = 7682;
var sn = 7683;
var an = 34055;
var on = 34056;
var ln = 5386;
var cn = 512;
var hn = 513;
var un = 514;
var dn = 515;
var pn = 516;
var mn = 517;
var fn = 518;
var gn = 519;
var vn = 512;
var _n = 513;
var xn = 514;
var yn = 515;
var Mn = 516;
var Sn = 517;
var bn = 518;
var Tn = 519;
var wn = 35044;
var En = 35048;
var An = 35040;
var Rn = 35045;
var Cn = 35049;
var In = 35041;
var Pn = 35046;
var Ln = 35050;
var Un = 35042;
var Dn = "100";
var Nn = "300 es";
var On = 2e3;
var Fn = 2001;
var Bn = class {
  addEventListener(t2, e2) {
    void 0 === this._listeners && (this._listeners = {});
    const n2 = this._listeners;
    void 0 === n2[t2] && (n2[t2] = []), -1 === n2[t2].indexOf(e2) && n2[t2].push(e2);
  }
  hasEventListener(t2, e2) {
    if (void 0 === this._listeners) return false;
    const n2 = this._listeners;
    return void 0 !== n2[t2] && -1 !== n2[t2].indexOf(e2);
  }
  removeEventListener(t2, e2) {
    if (void 0 === this._listeners) return;
    const n2 = this._listeners[t2];
    if (void 0 !== n2) {
      const t3 = n2.indexOf(e2);
      -1 !== t3 && n2.splice(t3, 1);
    }
  }
  dispatchEvent(t2) {
    if (void 0 === this._listeners) return;
    const e2 = this._listeners[t2.type];
    if (void 0 !== e2) {
      t2.target = this;
      const n2 = e2.slice(0);
      for (let e3 = 0, i2 = n2.length; e3 < i2; e3++) n2[e3].call(this, t2);
      t2.target = null;
    }
  }
};
var zn = ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09", "0a", "0b", "0c", "0d", "0e", "0f", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "1a", "1b", "1c", "1d", "1e", "1f", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "2a", "2b", "2c", "2d", "2e", "2f", "30", "31", "32", "33", "34", "35", "36", "37", "38", "39", "3a", "3b", "3c", "3d", "3e", "3f", "40", "41", "42", "43", "44", "45", "46", "47", "48", "49", "4a", "4b", "4c", "4d", "4e", "4f", "50", "51", "52", "53", "54", "55", "56", "57", "58", "59", "5a", "5b", "5c", "5d", "5e", "5f", "60", "61", "62", "63", "64", "65", "66", "67", "68", "69", "6a", "6b", "6c", "6d", "6e", "6f", "70", "71", "72", "73", "74", "75", "76", "77", "78", "79", "7a", "7b", "7c", "7d", "7e", "7f", "80", "81", "82", "83", "84", "85", "86", "87", "88", "89", "8a", "8b", "8c", "8d", "8e", "8f", "90", "91", "92", "93", "94", "95", "96", "97", "98", "99", "9a", "9b", "9c", "9d", "9e", "9f", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "aa", "ab", "ac", "ad", "ae", "af", "b0", "b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b9", "ba", "bb", "bc", "bd", "be", "bf", "c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "ca", "cb", "cc", "cd", "ce", "cf", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "da", "db", "dc", "dd", "de", "df", "e0", "e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9", "ea", "eb", "ec", "ed", "ee", "ef", "f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "fa", "fb", "fc", "fd", "fe", "ff"];
var kn = 1234567;
var Vn = Math.PI / 180;
var Hn = 180 / Math.PI;
function Gn() {
  const t2 = 4294967295 * Math.random() | 0, e2 = 4294967295 * Math.random() | 0, n2 = 4294967295 * Math.random() | 0, i2 = 4294967295 * Math.random() | 0;
  return (zn[255 & t2] + zn[t2 >> 8 & 255] + zn[t2 >> 16 & 255] + zn[t2 >> 24 & 255] + "-" + zn[255 & e2] + zn[e2 >> 8 & 255] + "-" + zn[e2 >> 16 & 15 | 64] + zn[e2 >> 24 & 255] + "-" + zn[63 & n2 | 128] + zn[n2 >> 8 & 255] + "-" + zn[n2 >> 16 & 255] + zn[n2 >> 24 & 255] + zn[255 & i2] + zn[i2 >> 8 & 255] + zn[i2 >> 16 & 255] + zn[i2 >> 24 & 255]).toLowerCase();
}
function Wn(t2, e2, n2) {
  return Math.max(e2, Math.min(n2, t2));
}
function Xn(t2, e2) {
  return (t2 % e2 + e2) % e2;
}
function jn(t2, e2, n2) {
  return (1 - n2) * t2 + n2 * e2;
}
function qn(t2, e2) {
  switch (e2.constructor) {
    case Float32Array:
      return t2;
    case Uint32Array:
      return t2 / 4294967295;
    case Uint16Array:
      return t2 / 65535;
    case Uint8Array:
      return t2 / 255;
    case Int32Array:
      return Math.max(t2 / 2147483647, -1);
    case Int16Array:
      return Math.max(t2 / 32767, -1);
    case Int8Array:
      return Math.max(t2 / 127, -1);
    default:
      throw new Error("Invalid component type.");
  }
}
function Yn(t2, e2) {
  switch (e2.constructor) {
    case Float32Array:
      return t2;
    case Uint32Array:
      return Math.round(4294967295 * t2);
    case Uint16Array:
      return Math.round(65535 * t2);
    case Uint8Array:
      return Math.round(255 * t2);
    case Int32Array:
      return Math.round(2147483647 * t2);
    case Int16Array:
      return Math.round(32767 * t2);
    case Int8Array:
      return Math.round(127 * t2);
    default:
      throw new Error("Invalid component type.");
  }
}
var Zn = { DEG2RAD: Vn, RAD2DEG: Hn, generateUUID: Gn, clamp: Wn, euclideanModulo: Xn, mapLinear: function(t2, e2, n2, i2, r2) {
  return i2 + (t2 - e2) * (r2 - i2) / (n2 - e2);
}, inverseLerp: function(t2, e2, n2) {
  return t2 !== e2 ? (n2 - t2) / (e2 - t2) : 0;
}, lerp: jn, damp: function(t2, e2, n2, i2) {
  return jn(t2, e2, 1 - Math.exp(-n2 * i2));
}, pingpong: function(t2, e2 = 1) {
  return e2 - Math.abs(Xn(t2, 2 * e2) - e2);
}, smoothstep: function(t2, e2, n2) {
  return t2 <= e2 ? 0 : t2 >= n2 ? 1 : (t2 = (t2 - e2) / (n2 - e2)) * t2 * (3 - 2 * t2);
}, smootherstep: function(t2, e2, n2) {
  return t2 <= e2 ? 0 : t2 >= n2 ? 1 : (t2 = (t2 - e2) / (n2 - e2)) * t2 * t2 * (t2 * (6 * t2 - 15) + 10);
}, randInt: function(t2, e2) {
  return t2 + Math.floor(Math.random() * (e2 - t2 + 1));
}, randFloat: function(t2, e2) {
  return t2 + Math.random() * (e2 - t2);
}, randFloatSpread: function(t2) {
  return t2 * (0.5 - Math.random());
}, seededRandom: function(t2) {
  void 0 !== t2 && (kn = t2);
  let e2 = kn += 1831565813;
  return e2 = Math.imul(e2 ^ e2 >>> 15, 1 | e2), e2 ^= e2 + Math.imul(e2 ^ e2 >>> 7, 61 | e2), ((e2 ^ e2 >>> 14) >>> 0) / 4294967296;
}, degToRad: function(t2) {
  return t2 * Vn;
}, radToDeg: function(t2) {
  return t2 * Hn;
}, isPowerOfTwo: function(t2) {
  return !(t2 & t2 - 1) && 0 !== t2;
}, ceilPowerOfTwo: function(t2) {
  return Math.pow(2, Math.ceil(Math.log(t2) / Math.LN2));
}, floorPowerOfTwo: function(t2) {
  return Math.pow(2, Math.floor(Math.log(t2) / Math.LN2));
}, setQuaternionFromProperEuler: function(t2, e2, n2, i2, r2) {
  const s2 = Math.cos, a2 = Math.sin, o2 = s2(n2 / 2), l2 = a2(n2 / 2), c2 = s2((e2 + i2) / 2), h2 = a2((e2 + i2) / 2), u2 = s2((e2 - i2) / 2), d2 = a2((e2 - i2) / 2), p2 = s2((i2 - e2) / 2), m2 = a2((i2 - e2) / 2);
  switch (r2) {
    case "XYX":
      t2.set(o2 * h2, l2 * u2, l2 * d2, o2 * c2);
      break;
    case "YZY":
      t2.set(l2 * d2, o2 * h2, l2 * u2, o2 * c2);
      break;
    case "ZXZ":
      t2.set(l2 * u2, l2 * d2, o2 * h2, o2 * c2);
      break;
    case "XZX":
      t2.set(o2 * h2, l2 * m2, l2 * p2, o2 * c2);
      break;
    case "YXY":
      t2.set(l2 * p2, o2 * h2, l2 * m2, o2 * c2);
      break;
    case "ZYZ":
      t2.set(l2 * m2, l2 * p2, o2 * h2, o2 * c2);
      break;
    default:
      console.warn("THREE.MathUtils: .setQuaternionFromProperEuler() encountered an unknown order: " + r2);
  }
}, normalize: Yn, denormalize: qn };
var Jn = class _Jn {
  constructor(t2 = 0, e2 = 0) {
    _Jn.prototype.isVector2 = true, this.x = t2, this.y = e2;
  }
  get width() {
    return this.x;
  }
  set width(t2) {
    this.x = t2;
  }
  get height() {
    return this.y;
  }
  set height(t2) {
    this.y = t2;
  }
  set(t2, e2) {
    return this.x = t2, this.y = e2, this;
  }
  setScalar(t2) {
    return this.x = t2, this.y = t2, this;
  }
  setX(t2) {
    return this.x = t2, this;
  }
  setY(t2) {
    return this.y = t2, this;
  }
  setComponent(t2, e2) {
    switch (t2) {
      case 0:
        this.x = e2;
        break;
      case 1:
        this.y = e2;
        break;
      default:
        throw new Error("index is out of range: " + t2);
    }
    return this;
  }
  getComponent(t2) {
    switch (t2) {
      case 0:
        return this.x;
      case 1:
        return this.y;
      default:
        throw new Error("index is out of range: " + t2);
    }
  }
  clone() {
    return new this.constructor(this.x, this.y);
  }
  copy(t2) {
    return this.x = t2.x, this.y = t2.y, this;
  }
  add(t2) {
    return this.x += t2.x, this.y += t2.y, this;
  }
  addScalar(t2) {
    return this.x += t2, this.y += t2, this;
  }
  addVectors(t2, e2) {
    return this.x = t2.x + e2.x, this.y = t2.y + e2.y, this;
  }
  addScaledVector(t2, e2) {
    return this.x += t2.x * e2, this.y += t2.y * e2, this;
  }
  sub(t2) {
    return this.x -= t2.x, this.y -= t2.y, this;
  }
  subScalar(t2) {
    return this.x -= t2, this.y -= t2, this;
  }
  subVectors(t2, e2) {
    return this.x = t2.x - e2.x, this.y = t2.y - e2.y, this;
  }
  multiply(t2) {
    return this.x *= t2.x, this.y *= t2.y, this;
  }
  multiplyScalar(t2) {
    return this.x *= t2, this.y *= t2, this;
  }
  divide(t2) {
    return this.x /= t2.x, this.y /= t2.y, this;
  }
  divideScalar(t2) {
    return this.multiplyScalar(1 / t2);
  }
  applyMatrix3(t2) {
    const e2 = this.x, n2 = this.y, i2 = t2.elements;
    return this.x = i2[0] * e2 + i2[3] * n2 + i2[6], this.y = i2[1] * e2 + i2[4] * n2 + i2[7], this;
  }
  min(t2) {
    return this.x = Math.min(this.x, t2.x), this.y = Math.min(this.y, t2.y), this;
  }
  max(t2) {
    return this.x = Math.max(this.x, t2.x), this.y = Math.max(this.y, t2.y), this;
  }
  clamp(t2, e2) {
    return this.x = Math.max(t2.x, Math.min(e2.x, this.x)), this.y = Math.max(t2.y, Math.min(e2.y, this.y)), this;
  }
  clampScalar(t2, e2) {
    return this.x = Math.max(t2, Math.min(e2, this.x)), this.y = Math.max(t2, Math.min(e2, this.y)), this;
  }
  clampLength(t2, e2) {
    const n2 = this.length();
    return this.divideScalar(n2 || 1).multiplyScalar(Math.max(t2, Math.min(e2, n2)));
  }
  floor() {
    return this.x = Math.floor(this.x), this.y = Math.floor(this.y), this;
  }
  ceil() {
    return this.x = Math.ceil(this.x), this.y = Math.ceil(this.y), this;
  }
  round() {
    return this.x = Math.round(this.x), this.y = Math.round(this.y), this;
  }
  roundToZero() {
    return this.x = Math.trunc(this.x), this.y = Math.trunc(this.y), this;
  }
  negate() {
    return this.x = -this.x, this.y = -this.y, this;
  }
  dot(t2) {
    return this.x * t2.x + this.y * t2.y;
  }
  cross(t2) {
    return this.x * t2.y - this.y * t2.x;
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y;
  }
  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }
  manhattanLength() {
    return Math.abs(this.x) + Math.abs(this.y);
  }
  normalize() {
    return this.divideScalar(this.length() || 1);
  }
  angle() {
    return Math.atan2(-this.y, -this.x) + Math.PI;
  }
  angleTo(t2) {
    const e2 = Math.sqrt(this.lengthSq() * t2.lengthSq());
    if (0 === e2) return Math.PI / 2;
    const n2 = this.dot(t2) / e2;
    return Math.acos(Wn(n2, -1, 1));
  }
  distanceTo(t2) {
    return Math.sqrt(this.distanceToSquared(t2));
  }
  distanceToSquared(t2) {
    const e2 = this.x - t2.x, n2 = this.y - t2.y;
    return e2 * e2 + n2 * n2;
  }
  manhattanDistanceTo(t2) {
    return Math.abs(this.x - t2.x) + Math.abs(this.y - t2.y);
  }
  setLength(t2) {
    return this.normalize().multiplyScalar(t2);
  }
  lerp(t2, e2) {
    return this.x += (t2.x - this.x) * e2, this.y += (t2.y - this.y) * e2, this;
  }
  lerpVectors(t2, e2, n2) {
    return this.x = t2.x + (e2.x - t2.x) * n2, this.y = t2.y + (e2.y - t2.y) * n2, this;
  }
  equals(t2) {
    return t2.x === this.x && t2.y === this.y;
  }
  fromArray(t2, e2 = 0) {
    return this.x = t2[e2], this.y = t2[e2 + 1], this;
  }
  toArray(t2 = [], e2 = 0) {
    return t2[e2] = this.x, t2[e2 + 1] = this.y, t2;
  }
  fromBufferAttribute(t2, e2) {
    return this.x = t2.getX(e2), this.y = t2.getY(e2), this;
  }
  rotateAround(t2, e2) {
    const n2 = Math.cos(e2), i2 = Math.sin(e2), r2 = this.x - t2.x, s2 = this.y - t2.y;
    return this.x = r2 * n2 - s2 * i2 + t2.x, this.y = r2 * i2 + s2 * n2 + t2.y, this;
  }
  random() {
    return this.x = Math.random(), this.y = Math.random(), this;
  }
  *[Symbol.iterator]() {
    yield this.x, yield this.y;
  }
};
var Kn = class _Kn {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2) {
    _Kn.prototype.isMatrix3 = true, this.elements = [1, 0, 0, 0, 1, 0, 0, 0, 1], void 0 !== t2 && this.set(t2, e2, n2, i2, r2, s2, a2, o2, l2);
  }
  set(t2, e2, n2, i2, r2, s2, a2, o2, l2) {
    const c2 = this.elements;
    return c2[0] = t2, c2[1] = i2, c2[2] = a2, c2[3] = e2, c2[4] = r2, c2[5] = o2, c2[6] = n2, c2[7] = s2, c2[8] = l2, this;
  }
  identity() {
    return this.set(1, 0, 0, 0, 1, 0, 0, 0, 1), this;
  }
  copy(t2) {
    const e2 = this.elements, n2 = t2.elements;
    return e2[0] = n2[0], e2[1] = n2[1], e2[2] = n2[2], e2[3] = n2[3], e2[4] = n2[4], e2[5] = n2[5], e2[6] = n2[6], e2[7] = n2[7], e2[8] = n2[8], this;
  }
  extractBasis(t2, e2, n2) {
    return t2.setFromMatrix3Column(this, 0), e2.setFromMatrix3Column(this, 1), n2.setFromMatrix3Column(this, 2), this;
  }
  setFromMatrix4(t2) {
    const e2 = t2.elements;
    return this.set(e2[0], e2[4], e2[8], e2[1], e2[5], e2[9], e2[2], e2[6], e2[10]), this;
  }
  multiply(t2) {
    return this.multiplyMatrices(this, t2);
  }
  premultiply(t2) {
    return this.multiplyMatrices(t2, this);
  }
  multiplyMatrices(t2, e2) {
    const n2 = t2.elements, i2 = e2.elements, r2 = this.elements, s2 = n2[0], a2 = n2[3], o2 = n2[6], l2 = n2[1], c2 = n2[4], h2 = n2[7], u2 = n2[2], d2 = n2[5], p2 = n2[8], m2 = i2[0], f2 = i2[3], g2 = i2[6], v2 = i2[1], _2 = i2[4], x2 = i2[7], y2 = i2[2], M2 = i2[5], S2 = i2[8];
    return r2[0] = s2 * m2 + a2 * v2 + o2 * y2, r2[3] = s2 * f2 + a2 * _2 + o2 * M2, r2[6] = s2 * g2 + a2 * x2 + o2 * S2, r2[1] = l2 * m2 + c2 * v2 + h2 * y2, r2[4] = l2 * f2 + c2 * _2 + h2 * M2, r2[7] = l2 * g2 + c2 * x2 + h2 * S2, r2[2] = u2 * m2 + d2 * v2 + p2 * y2, r2[5] = u2 * f2 + d2 * _2 + p2 * M2, r2[8] = u2 * g2 + d2 * x2 + p2 * S2, this;
  }
  multiplyScalar(t2) {
    const e2 = this.elements;
    return e2[0] *= t2, e2[3] *= t2, e2[6] *= t2, e2[1] *= t2, e2[4] *= t2, e2[7] *= t2, e2[2] *= t2, e2[5] *= t2, e2[8] *= t2, this;
  }
  determinant() {
    const t2 = this.elements, e2 = t2[0], n2 = t2[1], i2 = t2[2], r2 = t2[3], s2 = t2[4], a2 = t2[5], o2 = t2[6], l2 = t2[7], c2 = t2[8];
    return e2 * s2 * c2 - e2 * a2 * l2 - n2 * r2 * c2 + n2 * a2 * o2 + i2 * r2 * l2 - i2 * s2 * o2;
  }
  invert() {
    const t2 = this.elements, e2 = t2[0], n2 = t2[1], i2 = t2[2], r2 = t2[3], s2 = t2[4], a2 = t2[5], o2 = t2[6], l2 = t2[7], c2 = t2[8], h2 = c2 * s2 - a2 * l2, u2 = a2 * o2 - c2 * r2, d2 = l2 * r2 - s2 * o2, p2 = e2 * h2 + n2 * u2 + i2 * d2;
    if (0 === p2) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    const m2 = 1 / p2;
    return t2[0] = h2 * m2, t2[1] = (i2 * l2 - c2 * n2) * m2, t2[2] = (a2 * n2 - i2 * s2) * m2, t2[3] = u2 * m2, t2[4] = (c2 * e2 - i2 * o2) * m2, t2[5] = (i2 * r2 - a2 * e2) * m2, t2[6] = d2 * m2, t2[7] = (n2 * o2 - l2 * e2) * m2, t2[8] = (s2 * e2 - n2 * r2) * m2, this;
  }
  transpose() {
    let t2;
    const e2 = this.elements;
    return t2 = e2[1], e2[1] = e2[3], e2[3] = t2, t2 = e2[2], e2[2] = e2[6], e2[6] = t2, t2 = e2[5], e2[5] = e2[7], e2[7] = t2, this;
  }
  getNormalMatrix(t2) {
    return this.setFromMatrix4(t2).invert().transpose();
  }
  transposeIntoArray(t2) {
    const e2 = this.elements;
    return t2[0] = e2[0], t2[1] = e2[3], t2[2] = e2[6], t2[3] = e2[1], t2[4] = e2[4], t2[5] = e2[7], t2[6] = e2[2], t2[7] = e2[5], t2[8] = e2[8], this;
  }
  setUvTransform(t2, e2, n2, i2, r2, s2, a2) {
    const o2 = Math.cos(r2), l2 = Math.sin(r2);
    return this.set(n2 * o2, n2 * l2, -n2 * (o2 * s2 + l2 * a2) + s2 + t2, -i2 * l2, i2 * o2, -i2 * (-l2 * s2 + o2 * a2) + a2 + e2, 0, 0, 1), this;
  }
  scale(t2, e2) {
    return this.premultiply($n.makeScale(t2, e2)), this;
  }
  rotate(t2) {
    return this.premultiply($n.makeRotation(-t2)), this;
  }
  translate(t2, e2) {
    return this.premultiply($n.makeTranslation(t2, e2)), this;
  }
  makeTranslation(t2, e2) {
    return t2.isVector2 ? this.set(1, 0, t2.x, 0, 1, t2.y, 0, 0, 1) : this.set(1, 0, t2, 0, 1, e2, 0, 0, 1), this;
  }
  makeRotation(t2) {
    const e2 = Math.cos(t2), n2 = Math.sin(t2);
    return this.set(e2, -n2, 0, n2, e2, 0, 0, 0, 1), this;
  }
  makeScale(t2, e2) {
    return this.set(t2, 0, 0, 0, e2, 0, 0, 0, 1), this;
  }
  equals(t2) {
    const e2 = this.elements, n2 = t2.elements;
    for (let t3 = 0; t3 < 9; t3++) if (e2[t3] !== n2[t3]) return false;
    return true;
  }
  fromArray(t2, e2 = 0) {
    for (let n2 = 0; n2 < 9; n2++) this.elements[n2] = t2[n2 + e2];
    return this;
  }
  toArray(t2 = [], e2 = 0) {
    const n2 = this.elements;
    return t2[e2] = n2[0], t2[e2 + 1] = n2[1], t2[e2 + 2] = n2[2], t2[e2 + 3] = n2[3], t2[e2 + 4] = n2[4], t2[e2 + 5] = n2[5], t2[e2 + 6] = n2[6], t2[e2 + 7] = n2[7], t2[e2 + 8] = n2[8], t2;
  }
  clone() {
    return new this.constructor().fromArray(this.elements);
  }
};
var $n = new Kn();
function Qn(t2) {
  for (let e2 = t2.length - 1; e2 >= 0; --e2) if (t2[e2] >= 65535) return true;
  return false;
}
var ti = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };
function ei(t2, e2) {
  return new ti[t2](e2);
}
function ni(t2) {
  return document.createElementNS("http://www.w3.org/1999/xhtml", t2);
}
function ii() {
  const t2 = ni("canvas");
  return t2.style.display = "block", t2;
}
var ri = {};
function si(t2) {
  t2 in ri || (ri[t2] = true, console.warn(t2));
}
var ai = { enabled: true, workingColorSpace: Ke, spaces: {}, convert: function(t2, e2, n2) {
  return false !== this.enabled && e2 !== n2 && e2 && n2 ? (this.spaces[e2].transfer === Qe && (t2.r = oi(t2.r), t2.g = oi(t2.g), t2.b = oi(t2.b)), this.spaces[e2].primaries !== this.spaces[n2].primaries && (t2.applyMatrix3(this.spaces[e2].toXYZ), t2.applyMatrix3(this.spaces[n2].fromXYZ)), this.spaces[n2].transfer === Qe && (t2.r = li(t2.r), t2.g = li(t2.g), t2.b = li(t2.b)), t2) : t2;
}, fromWorkingColorSpace: function(t2, e2) {
  return this.convert(t2, this.workingColorSpace, e2);
}, toWorkingColorSpace: function(t2, e2) {
  return this.convert(t2, e2, this.workingColorSpace);
}, getPrimaries: function(t2) {
  return this.spaces[t2].primaries;
}, getTransfer: function(t2) {
  return t2 === Ze ? $e : this.spaces[t2].transfer;
}, getLuminanceCoefficients: function(t2, e2 = this.workingColorSpace) {
  return t2.fromArray(this.spaces[e2].luminanceCoefficients);
}, define: function(t2) {
  Object.assign(this.spaces, t2);
}, _getMatrix: function(t2, e2, n2) {
  return t2.copy(this.spaces[e2].toXYZ).multiply(this.spaces[n2].fromXYZ);
}, _getDrawingBufferColorSpace: function(t2) {
  return this.spaces[t2].outputColorSpaceConfig.drawingBufferColorSpace;
}, _getUnpackColorSpace: function(t2 = this.workingColorSpace) {
  return this.spaces[t2].workingColorSpaceConfig.unpackColorSpace;
} };
function oi(t2) {
  return t2 < 0.04045 ? 0.0773993808 * t2 : Math.pow(0.9478672986 * t2 + 0.0521327014, 2.4);
}
function li(t2) {
  return t2 < 31308e-7 ? 12.92 * t2 : 1.055 * Math.pow(t2, 0.41666) - 0.055;
}
var ci = [0.64, 0.33, 0.3, 0.6, 0.15, 0.06];
var hi = [0.2126, 0.7152, 0.0722];
var ui = [0.3127, 0.329];
var di = new Kn().set(0.4123908, 0.3575843, 0.1804808, 0.212639, 0.7151687, 0.0721923, 0.0193308, 0.1191948, 0.9505322);
var pi = new Kn().set(3.2409699, -1.5373832, -0.4986108, -0.9692436, 1.8759675, 0.0415551, 0.0556301, -0.203977, 1.0569715);
var mi;
ai.define({ [Ke]: { primaries: ci, whitePoint: ui, transfer: $e, toXYZ: di, fromXYZ: pi, luminanceCoefficients: hi, workingColorSpaceConfig: { unpackColorSpace: Je }, outputColorSpaceConfig: { drawingBufferColorSpace: Je } }, [Je]: { primaries: ci, whitePoint: ui, transfer: Qe, toXYZ: di, fromXYZ: pi, luminanceCoefficients: hi, outputColorSpaceConfig: { drawingBufferColorSpace: Je } } });
var fi = class {
  static getDataURL(t2) {
    if (/^data:/i.test(t2.src)) return t2.src;
    if ("undefined" == typeof HTMLCanvasElement) return t2.src;
    let e2;
    if (t2 instanceof HTMLCanvasElement) e2 = t2;
    else {
      void 0 === mi && (mi = ni("canvas")), mi.width = t2.width, mi.height = t2.height;
      const n2 = mi.getContext("2d");
      t2 instanceof ImageData ? n2.putImageData(t2, 0, 0) : n2.drawImage(t2, 0, 0, t2.width, t2.height), e2 = mi;
    }
    return e2.width > 2048 || e2.height > 2048 ? (console.warn("THREE.ImageUtils.getDataURL: Image converted to jpg for performance reasons", t2), e2.toDataURL("image/jpeg", 0.6)) : e2.toDataURL("image/png");
  }
  static sRGBToLinear(t2) {
    if ("undefined" != typeof HTMLImageElement && t2 instanceof HTMLImageElement || "undefined" != typeof HTMLCanvasElement && t2 instanceof HTMLCanvasElement || "undefined" != typeof ImageBitmap && t2 instanceof ImageBitmap) {
      const e2 = ni("canvas");
      e2.width = t2.width, e2.height = t2.height;
      const n2 = e2.getContext("2d");
      n2.drawImage(t2, 0, 0, t2.width, t2.height);
      const i2 = n2.getImageData(0, 0, t2.width, t2.height), r2 = i2.data;
      for (let t3 = 0; t3 < r2.length; t3++) r2[t3] = 255 * oi(r2[t3] / 255);
      return n2.putImageData(i2, 0, 0), e2;
    }
    if (t2.data) {
      const e2 = t2.data.slice(0);
      for (let t3 = 0; t3 < e2.length; t3++) e2 instanceof Uint8Array || e2 instanceof Uint8ClampedArray ? e2[t3] = Math.floor(255 * oi(e2[t3] / 255)) : e2[t3] = oi(e2[t3]);
      return { data: e2, width: t2.width, height: t2.height };
    }
    return console.warn("THREE.ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."), t2;
  }
};
var gi = 0;
var vi = class {
  constructor(t2 = null) {
    this.isSource = true, Object.defineProperty(this, "id", { value: gi++ }), this.uuid = Gn(), this.data = t2, this.dataReady = true, this.version = 0;
  }
  set needsUpdate(t2) {
    true === t2 && this.version++;
  }
  toJSON(t2) {
    const e2 = void 0 === t2 || "string" == typeof t2;
    if (!e2 && void 0 !== t2.images[this.uuid]) return t2.images[this.uuid];
    const n2 = { uuid: this.uuid, url: "" }, i2 = this.data;
    if (null !== i2) {
      let t3;
      if (Array.isArray(i2)) {
        t3 = [];
        for (let e3 = 0, n3 = i2.length; e3 < n3; e3++) i2[e3].isDataTexture ? t3.push(_i(i2[e3].image)) : t3.push(_i(i2[e3]));
      } else t3 = _i(i2);
      n2.url = t3;
    }
    return e2 || (t2.images[this.uuid] = n2), n2;
  }
};
function _i(t2) {
  return "undefined" != typeof HTMLImageElement && t2 instanceof HTMLImageElement || "undefined" != typeof HTMLCanvasElement && t2 instanceof HTMLCanvasElement || "undefined" != typeof ImageBitmap && t2 instanceof ImageBitmap ? fi.getDataURL(t2) : t2.data ? { data: Array.from(t2.data), width: t2.width, height: t2.height, type: t2.data.constructor.name } : (console.warn("THREE.Texture: Unable to serialize Texture."), {});
}
var xi = 0;
var yi = class _yi extends Bn {
  constructor(t2 = _yi.DEFAULT_IMAGE, e2 = _yi.DEFAULT_MAPPING, n2 = 1001, i2 = 1001, r2 = 1006, s2 = 1008, a2 = 1023, o2 = 1009, l2 = _yi.DEFAULT_ANISOTROPY, c2 = "") {
    super(), this.isTexture = true, Object.defineProperty(this, "id", { value: xi++ }), this.uuid = Gn(), this.name = "", this.source = new vi(t2), this.mipmaps = [], this.mapping = e2, this.channel = 0, this.wrapS = n2, this.wrapT = i2, this.magFilter = r2, this.minFilter = s2, this.anisotropy = l2, this.format = a2, this.internalFormat = null, this.type = o2, this.offset = new Jn(0, 0), this.repeat = new Jn(1, 1), this.center = new Jn(0, 0), this.rotation = 0, this.matrixAutoUpdate = true, this.matrix = new Kn(), this.generateMipmaps = true, this.premultiplyAlpha = false, this.flipY = true, this.unpackAlignment = 4, this.colorSpace = c2, this.userData = {}, this.version = 0, this.onUpdate = null, this.isRenderTargetTexture = false, this.pmremVersion = 0;
  }
  get image() {
    return this.source.data;
  }
  set image(t2 = null) {
    this.source.data = t2;
  }
  updateMatrix() {
    this.matrix.setUvTransform(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y);
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    return this.name = t2.name, this.source = t2.source, this.mipmaps = t2.mipmaps.slice(0), this.mapping = t2.mapping, this.channel = t2.channel, this.wrapS = t2.wrapS, this.wrapT = t2.wrapT, this.magFilter = t2.magFilter, this.minFilter = t2.minFilter, this.anisotropy = t2.anisotropy, this.format = t2.format, this.internalFormat = t2.internalFormat, this.type = t2.type, this.offset.copy(t2.offset), this.repeat.copy(t2.repeat), this.center.copy(t2.center), this.rotation = t2.rotation, this.matrixAutoUpdate = t2.matrixAutoUpdate, this.matrix.copy(t2.matrix), this.generateMipmaps = t2.generateMipmaps, this.premultiplyAlpha = t2.premultiplyAlpha, this.flipY = t2.flipY, this.unpackAlignment = t2.unpackAlignment, this.colorSpace = t2.colorSpace, this.userData = JSON.parse(JSON.stringify(t2.userData)), this.needsUpdate = true, this;
  }
  toJSON(t2) {
    const e2 = void 0 === t2 || "string" == typeof t2;
    if (!e2 && void 0 !== t2.textures[this.uuid]) return t2.textures[this.uuid];
    const n2 = { metadata: { version: 4.6, type: "Texture", generator: "Texture.toJSON" }, uuid: this.uuid, name: this.name, image: this.source.toJSON(t2).uuid, mapping: this.mapping, channel: this.channel, repeat: [this.repeat.x, this.repeat.y], offset: [this.offset.x, this.offset.y], center: [this.center.x, this.center.y], rotation: this.rotation, wrap: [this.wrapS, this.wrapT], format: this.format, internalFormat: this.internalFormat, type: this.type, colorSpace: this.colorSpace, minFilter: this.minFilter, magFilter: this.magFilter, anisotropy: this.anisotropy, flipY: this.flipY, generateMipmaps: this.generateMipmaps, premultiplyAlpha: this.premultiplyAlpha, unpackAlignment: this.unpackAlignment };
    return Object.keys(this.userData).length > 0 && (n2.userData = this.userData), e2 || (t2.textures[this.uuid] = n2), n2;
  }
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
  transformUv(t2) {
    if (this.mapping !== ot) return t2;
    if (t2.applyMatrix3(this.matrix), t2.x < 0 || t2.x > 1) switch (this.wrapS) {
      case pt:
        t2.x = t2.x - Math.floor(t2.x);
        break;
      case mt:
        t2.x = t2.x < 0 ? 0 : 1;
        break;
      case ft:
        1 === Math.abs(Math.floor(t2.x) % 2) ? t2.x = Math.ceil(t2.x) - t2.x : t2.x = t2.x - Math.floor(t2.x);
    }
    if (t2.y < 0 || t2.y > 1) switch (this.wrapT) {
      case pt:
        t2.y = t2.y - Math.floor(t2.y);
        break;
      case mt:
        t2.y = t2.y < 0 ? 0 : 1;
        break;
      case ft:
        1 === Math.abs(Math.floor(t2.y) % 2) ? t2.y = Math.ceil(t2.y) - t2.y : t2.y = t2.y - Math.floor(t2.y);
    }
    return this.flipY && (t2.y = 1 - t2.y), t2;
  }
  set needsUpdate(t2) {
    true === t2 && (this.version++, this.source.needsUpdate = true);
  }
  set needsPMREMUpdate(t2) {
    true === t2 && this.pmremVersion++;
  }
};
yi.DEFAULT_IMAGE = null, yi.DEFAULT_MAPPING = ot, yi.DEFAULT_ANISOTROPY = 1;
var Mi = class _Mi {
  constructor(t2 = 0, e2 = 0, n2 = 0, i2 = 1) {
    _Mi.prototype.isVector4 = true, this.x = t2, this.y = e2, this.z = n2, this.w = i2;
  }
  get width() {
    return this.z;
  }
  set width(t2) {
    this.z = t2;
  }
  get height() {
    return this.w;
  }
  set height(t2) {
    this.w = t2;
  }
  set(t2, e2, n2, i2) {
    return this.x = t2, this.y = e2, this.z = n2, this.w = i2, this;
  }
  setScalar(t2) {
    return this.x = t2, this.y = t2, this.z = t2, this.w = t2, this;
  }
  setX(t2) {
    return this.x = t2, this;
  }
  setY(t2) {
    return this.y = t2, this;
  }
  setZ(t2) {
    return this.z = t2, this;
  }
  setW(t2) {
    return this.w = t2, this;
  }
  setComponent(t2, e2) {
    switch (t2) {
      case 0:
        this.x = e2;
        break;
      case 1:
        this.y = e2;
        break;
      case 2:
        this.z = e2;
        break;
      case 3:
        this.w = e2;
        break;
      default:
        throw new Error("index is out of range: " + t2);
    }
    return this;
  }
  getComponent(t2) {
    switch (t2) {
      case 0:
        return this.x;
      case 1:
        return this.y;
      case 2:
        return this.z;
      case 3:
        return this.w;
      default:
        throw new Error("index is out of range: " + t2);
    }
  }
  clone() {
    return new this.constructor(this.x, this.y, this.z, this.w);
  }
  copy(t2) {
    return this.x = t2.x, this.y = t2.y, this.z = t2.z, this.w = void 0 !== t2.w ? t2.w : 1, this;
  }
  add(t2) {
    return this.x += t2.x, this.y += t2.y, this.z += t2.z, this.w += t2.w, this;
  }
  addScalar(t2) {
    return this.x += t2, this.y += t2, this.z += t2, this.w += t2, this;
  }
  addVectors(t2, e2) {
    return this.x = t2.x + e2.x, this.y = t2.y + e2.y, this.z = t2.z + e2.z, this.w = t2.w + e2.w, this;
  }
  addScaledVector(t2, e2) {
    return this.x += t2.x * e2, this.y += t2.y * e2, this.z += t2.z * e2, this.w += t2.w * e2, this;
  }
  sub(t2) {
    return this.x -= t2.x, this.y -= t2.y, this.z -= t2.z, this.w -= t2.w, this;
  }
  subScalar(t2) {
    return this.x -= t2, this.y -= t2, this.z -= t2, this.w -= t2, this;
  }
  subVectors(t2, e2) {
    return this.x = t2.x - e2.x, this.y = t2.y - e2.y, this.z = t2.z - e2.z, this.w = t2.w - e2.w, this;
  }
  multiply(t2) {
    return this.x *= t2.x, this.y *= t2.y, this.z *= t2.z, this.w *= t2.w, this;
  }
  multiplyScalar(t2) {
    return this.x *= t2, this.y *= t2, this.z *= t2, this.w *= t2, this;
  }
  applyMatrix4(t2) {
    const e2 = this.x, n2 = this.y, i2 = this.z, r2 = this.w, s2 = t2.elements;
    return this.x = s2[0] * e2 + s2[4] * n2 + s2[8] * i2 + s2[12] * r2, this.y = s2[1] * e2 + s2[5] * n2 + s2[9] * i2 + s2[13] * r2, this.z = s2[2] * e2 + s2[6] * n2 + s2[10] * i2 + s2[14] * r2, this.w = s2[3] * e2 + s2[7] * n2 + s2[11] * i2 + s2[15] * r2, this;
  }
  divide(t2) {
    return this.x /= t2.x, this.y /= t2.y, this.z /= t2.z, this.w /= t2.w, this;
  }
  divideScalar(t2) {
    return this.multiplyScalar(1 / t2);
  }
  setAxisAngleFromQuaternion(t2) {
    this.w = 2 * Math.acos(t2.w);
    const e2 = Math.sqrt(1 - t2.w * t2.w);
    return e2 < 1e-4 ? (this.x = 1, this.y = 0, this.z = 0) : (this.x = t2.x / e2, this.y = t2.y / e2, this.z = t2.z / e2), this;
  }
  setAxisAngleFromRotationMatrix(t2) {
    let e2, n2, i2, r2;
    const s2 = 0.01, a2 = 0.1, o2 = t2.elements, l2 = o2[0], c2 = o2[4], h2 = o2[8], u2 = o2[1], d2 = o2[5], p2 = o2[9], m2 = o2[2], f2 = o2[6], g2 = o2[10];
    if (Math.abs(c2 - u2) < s2 && Math.abs(h2 - m2) < s2 && Math.abs(p2 - f2) < s2) {
      if (Math.abs(c2 + u2) < a2 && Math.abs(h2 + m2) < a2 && Math.abs(p2 + f2) < a2 && Math.abs(l2 + d2 + g2 - 3) < a2) return this.set(1, 0, 0, 0), this;
      e2 = Math.PI;
      const t3 = (l2 + 1) / 2, o3 = (d2 + 1) / 2, v3 = (g2 + 1) / 2, _2 = (c2 + u2) / 4, x2 = (h2 + m2) / 4, y2 = (p2 + f2) / 4;
      return t3 > o3 && t3 > v3 ? t3 < s2 ? (n2 = 0, i2 = 0.707106781, r2 = 0.707106781) : (n2 = Math.sqrt(t3), i2 = _2 / n2, r2 = x2 / n2) : o3 > v3 ? o3 < s2 ? (n2 = 0.707106781, i2 = 0, r2 = 0.707106781) : (i2 = Math.sqrt(o3), n2 = _2 / i2, r2 = y2 / i2) : v3 < s2 ? (n2 = 0.707106781, i2 = 0.707106781, r2 = 0) : (r2 = Math.sqrt(v3), n2 = x2 / r2, i2 = y2 / r2), this.set(n2, i2, r2, e2), this;
    }
    let v2 = Math.sqrt((f2 - p2) * (f2 - p2) + (h2 - m2) * (h2 - m2) + (u2 - c2) * (u2 - c2));
    return Math.abs(v2) < 1e-3 && (v2 = 1), this.x = (f2 - p2) / v2, this.y = (h2 - m2) / v2, this.z = (u2 - c2) / v2, this.w = Math.acos((l2 + d2 + g2 - 1) / 2), this;
  }
  setFromMatrixPosition(t2) {
    const e2 = t2.elements;
    return this.x = e2[12], this.y = e2[13], this.z = e2[14], this.w = e2[15], this;
  }
  min(t2) {
    return this.x = Math.min(this.x, t2.x), this.y = Math.min(this.y, t2.y), this.z = Math.min(this.z, t2.z), this.w = Math.min(this.w, t2.w), this;
  }
  max(t2) {
    return this.x = Math.max(this.x, t2.x), this.y = Math.max(this.y, t2.y), this.z = Math.max(this.z, t2.z), this.w = Math.max(this.w, t2.w), this;
  }
  clamp(t2, e2) {
    return this.x = Math.max(t2.x, Math.min(e2.x, this.x)), this.y = Math.max(t2.y, Math.min(e2.y, this.y)), this.z = Math.max(t2.z, Math.min(e2.z, this.z)), this.w = Math.max(t2.w, Math.min(e2.w, this.w)), this;
  }
  clampScalar(t2, e2) {
    return this.x = Math.max(t2, Math.min(e2, this.x)), this.y = Math.max(t2, Math.min(e2, this.y)), this.z = Math.max(t2, Math.min(e2, this.z)), this.w = Math.max(t2, Math.min(e2, this.w)), this;
  }
  clampLength(t2, e2) {
    const n2 = this.length();
    return this.divideScalar(n2 || 1).multiplyScalar(Math.max(t2, Math.min(e2, n2)));
  }
  floor() {
    return this.x = Math.floor(this.x), this.y = Math.floor(this.y), this.z = Math.floor(this.z), this.w = Math.floor(this.w), this;
  }
  ceil() {
    return this.x = Math.ceil(this.x), this.y = Math.ceil(this.y), this.z = Math.ceil(this.z), this.w = Math.ceil(this.w), this;
  }
  round() {
    return this.x = Math.round(this.x), this.y = Math.round(this.y), this.z = Math.round(this.z), this.w = Math.round(this.w), this;
  }
  roundToZero() {
    return this.x = Math.trunc(this.x), this.y = Math.trunc(this.y), this.z = Math.trunc(this.z), this.w = Math.trunc(this.w), this;
  }
  negate() {
    return this.x = -this.x, this.y = -this.y, this.z = -this.z, this.w = -this.w, this;
  }
  dot(t2) {
    return this.x * t2.x + this.y * t2.y + this.z * t2.z + this.w * t2.w;
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w;
  }
  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
  }
  manhattanLength() {
    return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) + Math.abs(this.w);
  }
  normalize() {
    return this.divideScalar(this.length() || 1);
  }
  setLength(t2) {
    return this.normalize().multiplyScalar(t2);
  }
  lerp(t2, e2) {
    return this.x += (t2.x - this.x) * e2, this.y += (t2.y - this.y) * e2, this.z += (t2.z - this.z) * e2, this.w += (t2.w - this.w) * e2, this;
  }
  lerpVectors(t2, e2, n2) {
    return this.x = t2.x + (e2.x - t2.x) * n2, this.y = t2.y + (e2.y - t2.y) * n2, this.z = t2.z + (e2.z - t2.z) * n2, this.w = t2.w + (e2.w - t2.w) * n2, this;
  }
  equals(t2) {
    return t2.x === this.x && t2.y === this.y && t2.z === this.z && t2.w === this.w;
  }
  fromArray(t2, e2 = 0) {
    return this.x = t2[e2], this.y = t2[e2 + 1], this.z = t2[e2 + 2], this.w = t2[e2 + 3], this;
  }
  toArray(t2 = [], e2 = 0) {
    return t2[e2] = this.x, t2[e2 + 1] = this.y, t2[e2 + 2] = this.z, t2[e2 + 3] = this.w, t2;
  }
  fromBufferAttribute(t2, e2) {
    return this.x = t2.getX(e2), this.y = t2.getY(e2), this.z = t2.getZ(e2), this.w = t2.getW(e2), this;
  }
  random() {
    return this.x = Math.random(), this.y = Math.random(), this.z = Math.random(), this.w = Math.random(), this;
  }
  *[Symbol.iterator]() {
    yield this.x, yield this.y, yield this.z, yield this.w;
  }
};
var Si = class extends Bn {
  constructor(t2 = 1, e2 = 1, n2 = {}) {
    super(), this.isRenderTarget = true, this.width = t2, this.height = e2, this.depth = 1, this.scissor = new Mi(0, 0, t2, e2), this.scissorTest = false, this.viewport = new Mi(0, 0, t2, e2);
    const i2 = { width: t2, height: e2, depth: 1 };
    n2 = Object.assign({ generateMipmaps: false, internalFormat: null, minFilter: Mt, depthBuffer: true, stencilBuffer: false, resolveDepthBuffer: true, resolveStencilBuffer: true, depthTexture: null, samples: 0, count: 1 }, n2);
    const r2 = new yi(i2, n2.mapping, n2.wrapS, n2.wrapT, n2.magFilter, n2.minFilter, n2.format, n2.type, n2.anisotropy, n2.colorSpace);
    r2.flipY = false, r2.generateMipmaps = n2.generateMipmaps, r2.internalFormat = n2.internalFormat, this.textures = [];
    const s2 = n2.count;
    for (let t3 = 0; t3 < s2; t3++) this.textures[t3] = r2.clone(), this.textures[t3].isRenderTargetTexture = true;
    this.depthBuffer = n2.depthBuffer, this.stencilBuffer = n2.stencilBuffer, this.resolveDepthBuffer = n2.resolveDepthBuffer, this.resolveStencilBuffer = n2.resolveStencilBuffer, this.depthTexture = n2.depthTexture, this.samples = n2.samples;
  }
  get texture() {
    return this.textures[0];
  }
  set texture(t2) {
    this.textures[0] = t2;
  }
  setSize(t2, e2, n2 = 1) {
    if (this.width !== t2 || this.height !== e2 || this.depth !== n2) {
      this.width = t2, this.height = e2, this.depth = n2;
      for (let i2 = 0, r2 = this.textures.length; i2 < r2; i2++) this.textures[i2].image.width = t2, this.textures[i2].image.height = e2, this.textures[i2].image.depth = n2;
      this.dispose();
    }
    this.viewport.set(0, 0, t2, e2), this.scissor.set(0, 0, t2, e2);
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    this.width = t2.width, this.height = t2.height, this.depth = t2.depth, this.scissor.copy(t2.scissor), this.scissorTest = t2.scissorTest, this.viewport.copy(t2.viewport), this.textures.length = 0;
    for (let e3 = 0, n2 = t2.textures.length; e3 < n2; e3++) this.textures[e3] = t2.textures[e3].clone(), this.textures[e3].isRenderTargetTexture = true;
    const e2 = Object.assign({}, t2.texture.image);
    return this.texture.source = new vi(e2), this.depthBuffer = t2.depthBuffer, this.stencilBuffer = t2.stencilBuffer, this.resolveDepthBuffer = t2.resolveDepthBuffer, this.resolveStencilBuffer = t2.resolveStencilBuffer, null !== t2.depthTexture && (this.depthTexture = t2.depthTexture.clone()), this.samples = t2.samples, this;
  }
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
};
var bi = class extends Si {
  constructor(t2 = 1, e2 = 1, n2 = {}) {
    super(t2, e2, n2), this.isWebGLRenderTarget = true;
  }
};
var Ti = class extends yi {
  constructor(t2 = null, e2 = 1, n2 = 1, i2 = 1) {
    super(null), this.isDataArrayTexture = true, this.image = { data: t2, width: e2, height: n2, depth: i2 }, this.magFilter = gt, this.minFilter = gt, this.wrapR = mt, this.generateMipmaps = false, this.flipY = false, this.unpackAlignment = 1, this.layerUpdates = /* @__PURE__ */ new Set();
  }
  addLayerUpdate(t2) {
    this.layerUpdates.add(t2);
  }
  clearLayerUpdates() {
    this.layerUpdates.clear();
  }
};
var wi = class extends bi {
  constructor(t2 = 1, e2 = 1, n2 = 1, i2 = {}) {
    super(t2, e2, i2), this.isWebGLArrayRenderTarget = true, this.depth = n2, this.texture = new Ti(null, t2, e2, n2), this.texture.isRenderTargetTexture = true;
  }
};
var Ei = class extends yi {
  constructor(t2 = null, e2 = 1, n2 = 1, i2 = 1) {
    super(null), this.isData3DTexture = true, this.image = { data: t2, width: e2, height: n2, depth: i2 }, this.magFilter = gt, this.minFilter = gt, this.wrapR = mt, this.generateMipmaps = false, this.flipY = false, this.unpackAlignment = 1;
  }
};
var Ai = class extends bi {
  constructor(t2 = 1, e2 = 1, n2 = 1, i2 = {}) {
    super(t2, e2, i2), this.isWebGL3DRenderTarget = true, this.depth = n2, this.texture = new Ei(null, t2, e2, n2), this.texture.isRenderTargetTexture = true;
  }
};
var Ri = class {
  constructor(t2 = 0, e2 = 0, n2 = 0, i2 = 1) {
    this.isQuaternion = true, this._x = t2, this._y = e2, this._z = n2, this._w = i2;
  }
  static slerpFlat(t2, e2, n2, i2, r2, s2, a2) {
    let o2 = n2[i2 + 0], l2 = n2[i2 + 1], c2 = n2[i2 + 2], h2 = n2[i2 + 3];
    const u2 = r2[s2 + 0], d2 = r2[s2 + 1], p2 = r2[s2 + 2], m2 = r2[s2 + 3];
    if (0 === a2) return t2[e2 + 0] = o2, t2[e2 + 1] = l2, t2[e2 + 2] = c2, void (t2[e2 + 3] = h2);
    if (1 === a2) return t2[e2 + 0] = u2, t2[e2 + 1] = d2, t2[e2 + 2] = p2, void (t2[e2 + 3] = m2);
    if (h2 !== m2 || o2 !== u2 || l2 !== d2 || c2 !== p2) {
      let t3 = 1 - a2;
      const e3 = o2 * u2 + l2 * d2 + c2 * p2 + h2 * m2, n3 = e3 >= 0 ? 1 : -1, i3 = 1 - e3 * e3;
      if (i3 > Number.EPSILON) {
        const r4 = Math.sqrt(i3), s3 = Math.atan2(r4, e3 * n3);
        t3 = Math.sin(t3 * s3) / r4, a2 = Math.sin(a2 * s3) / r4;
      }
      const r3 = a2 * n3;
      if (o2 = o2 * t3 + u2 * r3, l2 = l2 * t3 + d2 * r3, c2 = c2 * t3 + p2 * r3, h2 = h2 * t3 + m2 * r3, t3 === 1 - a2) {
        const t4 = 1 / Math.sqrt(o2 * o2 + l2 * l2 + c2 * c2 + h2 * h2);
        o2 *= t4, l2 *= t4, c2 *= t4, h2 *= t4;
      }
    }
    t2[e2] = o2, t2[e2 + 1] = l2, t2[e2 + 2] = c2, t2[e2 + 3] = h2;
  }
  static multiplyQuaternionsFlat(t2, e2, n2, i2, r2, s2) {
    const a2 = n2[i2], o2 = n2[i2 + 1], l2 = n2[i2 + 2], c2 = n2[i2 + 3], h2 = r2[s2], u2 = r2[s2 + 1], d2 = r2[s2 + 2], p2 = r2[s2 + 3];
    return t2[e2] = a2 * p2 + c2 * h2 + o2 * d2 - l2 * u2, t2[e2 + 1] = o2 * p2 + c2 * u2 + l2 * h2 - a2 * d2, t2[e2 + 2] = l2 * p2 + c2 * d2 + a2 * u2 - o2 * h2, t2[e2 + 3] = c2 * p2 - a2 * h2 - o2 * u2 - l2 * d2, t2;
  }
  get x() {
    return this._x;
  }
  set x(t2) {
    this._x = t2, this._onChangeCallback();
  }
  get y() {
    return this._y;
  }
  set y(t2) {
    this._y = t2, this._onChangeCallback();
  }
  get z() {
    return this._z;
  }
  set z(t2) {
    this._z = t2, this._onChangeCallback();
  }
  get w() {
    return this._w;
  }
  set w(t2) {
    this._w = t2, this._onChangeCallback();
  }
  set(t2, e2, n2, i2) {
    return this._x = t2, this._y = e2, this._z = n2, this._w = i2, this._onChangeCallback(), this;
  }
  clone() {
    return new this.constructor(this._x, this._y, this._z, this._w);
  }
  copy(t2) {
    return this._x = t2.x, this._y = t2.y, this._z = t2.z, this._w = t2.w, this._onChangeCallback(), this;
  }
  setFromEuler(t2, e2 = true) {
    const n2 = t2._x, i2 = t2._y, r2 = t2._z, s2 = t2._order, a2 = Math.cos, o2 = Math.sin, l2 = a2(n2 / 2), c2 = a2(i2 / 2), h2 = a2(r2 / 2), u2 = o2(n2 / 2), d2 = o2(i2 / 2), p2 = o2(r2 / 2);
    switch (s2) {
      case "XYZ":
        this._x = u2 * c2 * h2 + l2 * d2 * p2, this._y = l2 * d2 * h2 - u2 * c2 * p2, this._z = l2 * c2 * p2 + u2 * d2 * h2, this._w = l2 * c2 * h2 - u2 * d2 * p2;
        break;
      case "YXZ":
        this._x = u2 * c2 * h2 + l2 * d2 * p2, this._y = l2 * d2 * h2 - u2 * c2 * p2, this._z = l2 * c2 * p2 - u2 * d2 * h2, this._w = l2 * c2 * h2 + u2 * d2 * p2;
        break;
      case "ZXY":
        this._x = u2 * c2 * h2 - l2 * d2 * p2, this._y = l2 * d2 * h2 + u2 * c2 * p2, this._z = l2 * c2 * p2 + u2 * d2 * h2, this._w = l2 * c2 * h2 - u2 * d2 * p2;
        break;
      case "ZYX":
        this._x = u2 * c2 * h2 - l2 * d2 * p2, this._y = l2 * d2 * h2 + u2 * c2 * p2, this._z = l2 * c2 * p2 - u2 * d2 * h2, this._w = l2 * c2 * h2 + u2 * d2 * p2;
        break;
      case "YZX":
        this._x = u2 * c2 * h2 + l2 * d2 * p2, this._y = l2 * d2 * h2 + u2 * c2 * p2, this._z = l2 * c2 * p2 - u2 * d2 * h2, this._w = l2 * c2 * h2 - u2 * d2 * p2;
        break;
      case "XZY":
        this._x = u2 * c2 * h2 - l2 * d2 * p2, this._y = l2 * d2 * h2 - u2 * c2 * p2, this._z = l2 * c2 * p2 + u2 * d2 * h2, this._w = l2 * c2 * h2 + u2 * d2 * p2;
        break;
      default:
        console.warn("THREE.Quaternion: .setFromEuler() encountered an unknown order: " + s2);
    }
    return true === e2 && this._onChangeCallback(), this;
  }
  setFromAxisAngle(t2, e2) {
    const n2 = e2 / 2, i2 = Math.sin(n2);
    return this._x = t2.x * i2, this._y = t2.y * i2, this._z = t2.z * i2, this._w = Math.cos(n2), this._onChangeCallback(), this;
  }
  setFromRotationMatrix(t2) {
    const e2 = t2.elements, n2 = e2[0], i2 = e2[4], r2 = e2[8], s2 = e2[1], a2 = e2[5], o2 = e2[9], l2 = e2[2], c2 = e2[6], h2 = e2[10], u2 = n2 + a2 + h2;
    if (u2 > 0) {
      const t3 = 0.5 / Math.sqrt(u2 + 1);
      this._w = 0.25 / t3, this._x = (c2 - o2) * t3, this._y = (r2 - l2) * t3, this._z = (s2 - i2) * t3;
    } else if (n2 > a2 && n2 > h2) {
      const t3 = 2 * Math.sqrt(1 + n2 - a2 - h2);
      this._w = (c2 - o2) / t3, this._x = 0.25 * t3, this._y = (i2 + s2) / t3, this._z = (r2 + l2) / t3;
    } else if (a2 > h2) {
      const t3 = 2 * Math.sqrt(1 + a2 - n2 - h2);
      this._w = (r2 - l2) / t3, this._x = (i2 + s2) / t3, this._y = 0.25 * t3, this._z = (o2 + c2) / t3;
    } else {
      const t3 = 2 * Math.sqrt(1 + h2 - n2 - a2);
      this._w = (s2 - i2) / t3, this._x = (r2 + l2) / t3, this._y = (o2 + c2) / t3, this._z = 0.25 * t3;
    }
    return this._onChangeCallback(), this;
  }
  setFromUnitVectors(t2, e2) {
    let n2 = t2.dot(e2) + 1;
    return n2 < Number.EPSILON ? (n2 = 0, Math.abs(t2.x) > Math.abs(t2.z) ? (this._x = -t2.y, this._y = t2.x, this._z = 0, this._w = n2) : (this._x = 0, this._y = -t2.z, this._z = t2.y, this._w = n2)) : (this._x = t2.y * e2.z - t2.z * e2.y, this._y = t2.z * e2.x - t2.x * e2.z, this._z = t2.x * e2.y - t2.y * e2.x, this._w = n2), this.normalize();
  }
  angleTo(t2) {
    return 2 * Math.acos(Math.abs(Wn(this.dot(t2), -1, 1)));
  }
  rotateTowards(t2, e2) {
    const n2 = this.angleTo(t2);
    if (0 === n2) return this;
    const i2 = Math.min(1, e2 / n2);
    return this.slerp(t2, i2), this;
  }
  identity() {
    return this.set(0, 0, 0, 1);
  }
  invert() {
    return this.conjugate();
  }
  conjugate() {
    return this._x *= -1, this._y *= -1, this._z *= -1, this._onChangeCallback(), this;
  }
  dot(t2) {
    return this._x * t2._x + this._y * t2._y + this._z * t2._z + this._w * t2._w;
  }
  lengthSq() {
    return this._x * this._x + this._y * this._y + this._z * this._z + this._w * this._w;
  }
  length() {
    return Math.sqrt(this._x * this._x + this._y * this._y + this._z * this._z + this._w * this._w);
  }
  normalize() {
    let t2 = this.length();
    return 0 === t2 ? (this._x = 0, this._y = 0, this._z = 0, this._w = 1) : (t2 = 1 / t2, this._x = this._x * t2, this._y = this._y * t2, this._z = this._z * t2, this._w = this._w * t2), this._onChangeCallback(), this;
  }
  multiply(t2) {
    return this.multiplyQuaternions(this, t2);
  }
  premultiply(t2) {
    return this.multiplyQuaternions(t2, this);
  }
  multiplyQuaternions(t2, e2) {
    const n2 = t2._x, i2 = t2._y, r2 = t2._z, s2 = t2._w, a2 = e2._x, o2 = e2._y, l2 = e2._z, c2 = e2._w;
    return this._x = n2 * c2 + s2 * a2 + i2 * l2 - r2 * o2, this._y = i2 * c2 + s2 * o2 + r2 * a2 - n2 * l2, this._z = r2 * c2 + s2 * l2 + n2 * o2 - i2 * a2, this._w = s2 * c2 - n2 * a2 - i2 * o2 - r2 * l2, this._onChangeCallback(), this;
  }
  slerp(t2, e2) {
    if (0 === e2) return this;
    if (1 === e2) return this.copy(t2);
    const n2 = this._x, i2 = this._y, r2 = this._z, s2 = this._w;
    let a2 = s2 * t2._w + n2 * t2._x + i2 * t2._y + r2 * t2._z;
    if (a2 < 0 ? (this._w = -t2._w, this._x = -t2._x, this._y = -t2._y, this._z = -t2._z, a2 = -a2) : this.copy(t2), a2 >= 1) return this._w = s2, this._x = n2, this._y = i2, this._z = r2, this;
    const o2 = 1 - a2 * a2;
    if (o2 <= Number.EPSILON) {
      const t3 = 1 - e2;
      return this._w = t3 * s2 + e2 * this._w, this._x = t3 * n2 + e2 * this._x, this._y = t3 * i2 + e2 * this._y, this._z = t3 * r2 + e2 * this._z, this.normalize(), this;
    }
    const l2 = Math.sqrt(o2), c2 = Math.atan2(l2, a2), h2 = Math.sin((1 - e2) * c2) / l2, u2 = Math.sin(e2 * c2) / l2;
    return this._w = s2 * h2 + this._w * u2, this._x = n2 * h2 + this._x * u2, this._y = i2 * h2 + this._y * u2, this._z = r2 * h2 + this._z * u2, this._onChangeCallback(), this;
  }
  slerpQuaternions(t2, e2, n2) {
    return this.copy(t2).slerp(e2, n2);
  }
  random() {
    const t2 = 2 * Math.PI * Math.random(), e2 = 2 * Math.PI * Math.random(), n2 = Math.random(), i2 = Math.sqrt(1 - n2), r2 = Math.sqrt(n2);
    return this.set(i2 * Math.sin(t2), i2 * Math.cos(t2), r2 * Math.sin(e2), r2 * Math.cos(e2));
  }
  equals(t2) {
    return t2._x === this._x && t2._y === this._y && t2._z === this._z && t2._w === this._w;
  }
  fromArray(t2, e2 = 0) {
    return this._x = t2[e2], this._y = t2[e2 + 1], this._z = t2[e2 + 2], this._w = t2[e2 + 3], this._onChangeCallback(), this;
  }
  toArray(t2 = [], e2 = 0) {
    return t2[e2] = this._x, t2[e2 + 1] = this._y, t2[e2 + 2] = this._z, t2[e2 + 3] = this._w, t2;
  }
  fromBufferAttribute(t2, e2) {
    return this._x = t2.getX(e2), this._y = t2.getY(e2), this._z = t2.getZ(e2), this._w = t2.getW(e2), this._onChangeCallback(), this;
  }
  toJSON() {
    return this.toArray();
  }
  _onChange(t2) {
    return this._onChangeCallback = t2, this;
  }
  _onChangeCallback() {
  }
  *[Symbol.iterator]() {
    yield this._x, yield this._y, yield this._z, yield this._w;
  }
};
var Ci = class _Ci {
  constructor(t2 = 0, e2 = 0, n2 = 0) {
    _Ci.prototype.isVector3 = true, this.x = t2, this.y = e2, this.z = n2;
  }
  set(t2, e2, n2) {
    return void 0 === n2 && (n2 = this.z), this.x = t2, this.y = e2, this.z = n2, this;
  }
  setScalar(t2) {
    return this.x = t2, this.y = t2, this.z = t2, this;
  }
  setX(t2) {
    return this.x = t2, this;
  }
  setY(t2) {
    return this.y = t2, this;
  }
  setZ(t2) {
    return this.z = t2, this;
  }
  setComponent(t2, e2) {
    switch (t2) {
      case 0:
        this.x = e2;
        break;
      case 1:
        this.y = e2;
        break;
      case 2:
        this.z = e2;
        break;
      default:
        throw new Error("index is out of range: " + t2);
    }
    return this;
  }
  getComponent(t2) {
    switch (t2) {
      case 0:
        return this.x;
      case 1:
        return this.y;
      case 2:
        return this.z;
      default:
        throw new Error("index is out of range: " + t2);
    }
  }
  clone() {
    return new this.constructor(this.x, this.y, this.z);
  }
  copy(t2) {
    return this.x = t2.x, this.y = t2.y, this.z = t2.z, this;
  }
  add(t2) {
    return this.x += t2.x, this.y += t2.y, this.z += t2.z, this;
  }
  addScalar(t2) {
    return this.x += t2, this.y += t2, this.z += t2, this;
  }
  addVectors(t2, e2) {
    return this.x = t2.x + e2.x, this.y = t2.y + e2.y, this.z = t2.z + e2.z, this;
  }
  addScaledVector(t2, e2) {
    return this.x += t2.x * e2, this.y += t2.y * e2, this.z += t2.z * e2, this;
  }
  sub(t2) {
    return this.x -= t2.x, this.y -= t2.y, this.z -= t2.z, this;
  }
  subScalar(t2) {
    return this.x -= t2, this.y -= t2, this.z -= t2, this;
  }
  subVectors(t2, e2) {
    return this.x = t2.x - e2.x, this.y = t2.y - e2.y, this.z = t2.z - e2.z, this;
  }
  multiply(t2) {
    return this.x *= t2.x, this.y *= t2.y, this.z *= t2.z, this;
  }
  multiplyScalar(t2) {
    return this.x *= t2, this.y *= t2, this.z *= t2, this;
  }
  multiplyVectors(t2, e2) {
    return this.x = t2.x * e2.x, this.y = t2.y * e2.y, this.z = t2.z * e2.z, this;
  }
  applyEuler(t2) {
    return this.applyQuaternion(Pi.setFromEuler(t2));
  }
  applyAxisAngle(t2, e2) {
    return this.applyQuaternion(Pi.setFromAxisAngle(t2, e2));
  }
  applyMatrix3(t2) {
    const e2 = this.x, n2 = this.y, i2 = this.z, r2 = t2.elements;
    return this.x = r2[0] * e2 + r2[3] * n2 + r2[6] * i2, this.y = r2[1] * e2 + r2[4] * n2 + r2[7] * i2, this.z = r2[2] * e2 + r2[5] * n2 + r2[8] * i2, this;
  }
  applyNormalMatrix(t2) {
    return this.applyMatrix3(t2).normalize();
  }
  applyMatrix4(t2) {
    const e2 = this.x, n2 = this.y, i2 = this.z, r2 = t2.elements, s2 = 1 / (r2[3] * e2 + r2[7] * n2 + r2[11] * i2 + r2[15]);
    return this.x = (r2[0] * e2 + r2[4] * n2 + r2[8] * i2 + r2[12]) * s2, this.y = (r2[1] * e2 + r2[5] * n2 + r2[9] * i2 + r2[13]) * s2, this.z = (r2[2] * e2 + r2[6] * n2 + r2[10] * i2 + r2[14]) * s2, this;
  }
  applyQuaternion(t2) {
    const e2 = this.x, n2 = this.y, i2 = this.z, r2 = t2.x, s2 = t2.y, a2 = t2.z, o2 = t2.w, l2 = 2 * (s2 * i2 - a2 * n2), c2 = 2 * (a2 * e2 - r2 * i2), h2 = 2 * (r2 * n2 - s2 * e2);
    return this.x = e2 + o2 * l2 + s2 * h2 - a2 * c2, this.y = n2 + o2 * c2 + a2 * l2 - r2 * h2, this.z = i2 + o2 * h2 + r2 * c2 - s2 * l2, this;
  }
  project(t2) {
    return this.applyMatrix4(t2.matrixWorldInverse).applyMatrix4(t2.projectionMatrix);
  }
  unproject(t2) {
    return this.applyMatrix4(t2.projectionMatrixInverse).applyMatrix4(t2.matrixWorld);
  }
  transformDirection(t2) {
    const e2 = this.x, n2 = this.y, i2 = this.z, r2 = t2.elements;
    return this.x = r2[0] * e2 + r2[4] * n2 + r2[8] * i2, this.y = r2[1] * e2 + r2[5] * n2 + r2[9] * i2, this.z = r2[2] * e2 + r2[6] * n2 + r2[10] * i2, this.normalize();
  }
  divide(t2) {
    return this.x /= t2.x, this.y /= t2.y, this.z /= t2.z, this;
  }
  divideScalar(t2) {
    return this.multiplyScalar(1 / t2);
  }
  min(t2) {
    return this.x = Math.min(this.x, t2.x), this.y = Math.min(this.y, t2.y), this.z = Math.min(this.z, t2.z), this;
  }
  max(t2) {
    return this.x = Math.max(this.x, t2.x), this.y = Math.max(this.y, t2.y), this.z = Math.max(this.z, t2.z), this;
  }
  clamp(t2, e2) {
    return this.x = Math.max(t2.x, Math.min(e2.x, this.x)), this.y = Math.max(t2.y, Math.min(e2.y, this.y)), this.z = Math.max(t2.z, Math.min(e2.z, this.z)), this;
  }
  clampScalar(t2, e2) {
    return this.x = Math.max(t2, Math.min(e2, this.x)), this.y = Math.max(t2, Math.min(e2, this.y)), this.z = Math.max(t2, Math.min(e2, this.z)), this;
  }
  clampLength(t2, e2) {
    const n2 = this.length();
    return this.divideScalar(n2 || 1).multiplyScalar(Math.max(t2, Math.min(e2, n2)));
  }
  floor() {
    return this.x = Math.floor(this.x), this.y = Math.floor(this.y), this.z = Math.floor(this.z), this;
  }
  ceil() {
    return this.x = Math.ceil(this.x), this.y = Math.ceil(this.y), this.z = Math.ceil(this.z), this;
  }
  round() {
    return this.x = Math.round(this.x), this.y = Math.round(this.y), this.z = Math.round(this.z), this;
  }
  roundToZero() {
    return this.x = Math.trunc(this.x), this.y = Math.trunc(this.y), this.z = Math.trunc(this.z), this;
  }
  negate() {
    return this.x = -this.x, this.y = -this.y, this.z = -this.z, this;
  }
  dot(t2) {
    return this.x * t2.x + this.y * t2.y + this.z * t2.z;
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }
  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
  }
  manhattanLength() {
    return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z);
  }
  normalize() {
    return this.divideScalar(this.length() || 1);
  }
  setLength(t2) {
    return this.normalize().multiplyScalar(t2);
  }
  lerp(t2, e2) {
    return this.x += (t2.x - this.x) * e2, this.y += (t2.y - this.y) * e2, this.z += (t2.z - this.z) * e2, this;
  }
  lerpVectors(t2, e2, n2) {
    return this.x = t2.x + (e2.x - t2.x) * n2, this.y = t2.y + (e2.y - t2.y) * n2, this.z = t2.z + (e2.z - t2.z) * n2, this;
  }
  cross(t2) {
    return this.crossVectors(this, t2);
  }
  crossVectors(t2, e2) {
    const n2 = t2.x, i2 = t2.y, r2 = t2.z, s2 = e2.x, a2 = e2.y, o2 = e2.z;
    return this.x = i2 * o2 - r2 * a2, this.y = r2 * s2 - n2 * o2, this.z = n2 * a2 - i2 * s2, this;
  }
  projectOnVector(t2) {
    const e2 = t2.lengthSq();
    if (0 === e2) return this.set(0, 0, 0);
    const n2 = t2.dot(this) / e2;
    return this.copy(t2).multiplyScalar(n2);
  }
  projectOnPlane(t2) {
    return Ii.copy(this).projectOnVector(t2), this.sub(Ii);
  }
  reflect(t2) {
    return this.sub(Ii.copy(t2).multiplyScalar(2 * this.dot(t2)));
  }
  angleTo(t2) {
    const e2 = Math.sqrt(this.lengthSq() * t2.lengthSq());
    if (0 === e2) return Math.PI / 2;
    const n2 = this.dot(t2) / e2;
    return Math.acos(Wn(n2, -1, 1));
  }
  distanceTo(t2) {
    return Math.sqrt(this.distanceToSquared(t2));
  }
  distanceToSquared(t2) {
    const e2 = this.x - t2.x, n2 = this.y - t2.y, i2 = this.z - t2.z;
    return e2 * e2 + n2 * n2 + i2 * i2;
  }
  manhattanDistanceTo(t2) {
    return Math.abs(this.x - t2.x) + Math.abs(this.y - t2.y) + Math.abs(this.z - t2.z);
  }
  setFromSpherical(t2) {
    return this.setFromSphericalCoords(t2.radius, t2.phi, t2.theta);
  }
  setFromSphericalCoords(t2, e2, n2) {
    const i2 = Math.sin(e2) * t2;
    return this.x = i2 * Math.sin(n2), this.y = Math.cos(e2) * t2, this.z = i2 * Math.cos(n2), this;
  }
  setFromCylindrical(t2) {
    return this.setFromCylindricalCoords(t2.radius, t2.theta, t2.y);
  }
  setFromCylindricalCoords(t2, e2, n2) {
    return this.x = t2 * Math.sin(e2), this.y = n2, this.z = t2 * Math.cos(e2), this;
  }
  setFromMatrixPosition(t2) {
    const e2 = t2.elements;
    return this.x = e2[12], this.y = e2[13], this.z = e2[14], this;
  }
  setFromMatrixScale(t2) {
    const e2 = this.setFromMatrixColumn(t2, 0).length(), n2 = this.setFromMatrixColumn(t2, 1).length(), i2 = this.setFromMatrixColumn(t2, 2).length();
    return this.x = e2, this.y = n2, this.z = i2, this;
  }
  setFromMatrixColumn(t2, e2) {
    return this.fromArray(t2.elements, 4 * e2);
  }
  setFromMatrix3Column(t2, e2) {
    return this.fromArray(t2.elements, 3 * e2);
  }
  setFromEuler(t2) {
    return this.x = t2._x, this.y = t2._y, this.z = t2._z, this;
  }
  setFromColor(t2) {
    return this.x = t2.r, this.y = t2.g, this.z = t2.b, this;
  }
  equals(t2) {
    return t2.x === this.x && t2.y === this.y && t2.z === this.z;
  }
  fromArray(t2, e2 = 0) {
    return this.x = t2[e2], this.y = t2[e2 + 1], this.z = t2[e2 + 2], this;
  }
  toArray(t2 = [], e2 = 0) {
    return t2[e2] = this.x, t2[e2 + 1] = this.y, t2[e2 + 2] = this.z, t2;
  }
  fromBufferAttribute(t2, e2) {
    return this.x = t2.getX(e2), this.y = t2.getY(e2), this.z = t2.getZ(e2), this;
  }
  random() {
    return this.x = Math.random(), this.y = Math.random(), this.z = Math.random(), this;
  }
  randomDirection() {
    const t2 = Math.random() * Math.PI * 2, e2 = 2 * Math.random() - 1, n2 = Math.sqrt(1 - e2 * e2);
    return this.x = n2 * Math.cos(t2), this.y = e2, this.z = n2 * Math.sin(t2), this;
  }
  *[Symbol.iterator]() {
    yield this.x, yield this.y, yield this.z;
  }
};
var Ii = new Ci();
var Pi = new Ri();
var Li = class {
  constructor(t2 = new Ci(1 / 0, 1 / 0, 1 / 0), e2 = new Ci(-1 / 0, -1 / 0, -1 / 0)) {
    this.isBox3 = true, this.min = t2, this.max = e2;
  }
  set(t2, e2) {
    return this.min.copy(t2), this.max.copy(e2), this;
  }
  setFromArray(t2) {
    this.makeEmpty();
    for (let e2 = 0, n2 = t2.length; e2 < n2; e2 += 3) this.expandByPoint(Di.fromArray(t2, e2));
    return this;
  }
  setFromBufferAttribute(t2) {
    this.makeEmpty();
    for (let e2 = 0, n2 = t2.count; e2 < n2; e2++) this.expandByPoint(Di.fromBufferAttribute(t2, e2));
    return this;
  }
  setFromPoints(t2) {
    this.makeEmpty();
    for (let e2 = 0, n2 = t2.length; e2 < n2; e2++) this.expandByPoint(t2[e2]);
    return this;
  }
  setFromCenterAndSize(t2, e2) {
    const n2 = Di.copy(e2).multiplyScalar(0.5);
    return this.min.copy(t2).sub(n2), this.max.copy(t2).add(n2), this;
  }
  setFromObject(t2, e2 = false) {
    return this.makeEmpty(), this.expandByObject(t2, e2);
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    return this.min.copy(t2.min), this.max.copy(t2.max), this;
  }
  makeEmpty() {
    return this.min.x = this.min.y = this.min.z = 1 / 0, this.max.x = this.max.y = this.max.z = -1 / 0, this;
  }
  isEmpty() {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }
  getCenter(t2) {
    return this.isEmpty() ? t2.set(0, 0, 0) : t2.addVectors(this.min, this.max).multiplyScalar(0.5);
  }
  getSize(t2) {
    return this.isEmpty() ? t2.set(0, 0, 0) : t2.subVectors(this.max, this.min);
  }
  expandByPoint(t2) {
    return this.min.min(t2), this.max.max(t2), this;
  }
  expandByVector(t2) {
    return this.min.sub(t2), this.max.add(t2), this;
  }
  expandByScalar(t2) {
    return this.min.addScalar(-t2), this.max.addScalar(t2), this;
  }
  expandByObject(t2, e2 = false) {
    t2.updateWorldMatrix(false, false);
    const n2 = t2.geometry;
    if (void 0 !== n2) {
      const i3 = n2.getAttribute("position");
      if (true === e2 && void 0 !== i3 && true !== t2.isInstancedMesh) for (let e3 = 0, n3 = i3.count; e3 < n3; e3++) true === t2.isMesh ? t2.getVertexPosition(e3, Di) : Di.fromBufferAttribute(i3, e3), Di.applyMatrix4(t2.matrixWorld), this.expandByPoint(Di);
      else void 0 !== t2.boundingBox ? (null === t2.boundingBox && t2.computeBoundingBox(), Ni.copy(t2.boundingBox)) : (null === n2.boundingBox && n2.computeBoundingBox(), Ni.copy(n2.boundingBox)), Ni.applyMatrix4(t2.matrixWorld), this.union(Ni);
    }
    const i2 = t2.children;
    for (let t3 = 0, n3 = i2.length; t3 < n3; t3++) this.expandByObject(i2[t3], e2);
    return this;
  }
  containsPoint(t2) {
    return t2.x >= this.min.x && t2.x <= this.max.x && t2.y >= this.min.y && t2.y <= this.max.y && t2.z >= this.min.z && t2.z <= this.max.z;
  }
  containsBox(t2) {
    return this.min.x <= t2.min.x && t2.max.x <= this.max.x && this.min.y <= t2.min.y && t2.max.y <= this.max.y && this.min.z <= t2.min.z && t2.max.z <= this.max.z;
  }
  getParameter(t2, e2) {
    return e2.set((t2.x - this.min.x) / (this.max.x - this.min.x), (t2.y - this.min.y) / (this.max.y - this.min.y), (t2.z - this.min.z) / (this.max.z - this.min.z));
  }
  intersectsBox(t2) {
    return t2.max.x >= this.min.x && t2.min.x <= this.max.x && t2.max.y >= this.min.y && t2.min.y <= this.max.y && t2.max.z >= this.min.z && t2.min.z <= this.max.z;
  }
  intersectsSphere(t2) {
    return this.clampPoint(t2.center, Di), Di.distanceToSquared(t2.center) <= t2.radius * t2.radius;
  }
  intersectsPlane(t2) {
    let e2, n2;
    return t2.normal.x > 0 ? (e2 = t2.normal.x * this.min.x, n2 = t2.normal.x * this.max.x) : (e2 = t2.normal.x * this.max.x, n2 = t2.normal.x * this.min.x), t2.normal.y > 0 ? (e2 += t2.normal.y * this.min.y, n2 += t2.normal.y * this.max.y) : (e2 += t2.normal.y * this.max.y, n2 += t2.normal.y * this.min.y), t2.normal.z > 0 ? (e2 += t2.normal.z * this.min.z, n2 += t2.normal.z * this.max.z) : (e2 += t2.normal.z * this.max.z, n2 += t2.normal.z * this.min.z), e2 <= -t2.constant && n2 >= -t2.constant;
  }
  intersectsTriangle(t2) {
    if (this.isEmpty()) return false;
    this.getCenter(Hi), Gi.subVectors(this.max, Hi), Oi.subVectors(t2.a, Hi), Fi.subVectors(t2.b, Hi), Bi.subVectors(t2.c, Hi), zi.subVectors(Fi, Oi), ki.subVectors(Bi, Fi), Vi.subVectors(Oi, Bi);
    let e2 = [0, -zi.z, zi.y, 0, -ki.z, ki.y, 0, -Vi.z, Vi.y, zi.z, 0, -zi.x, ki.z, 0, -ki.x, Vi.z, 0, -Vi.x, -zi.y, zi.x, 0, -ki.y, ki.x, 0, -Vi.y, Vi.x, 0];
    return !!ji(e2, Oi, Fi, Bi, Gi) && (e2 = [1, 0, 0, 0, 1, 0, 0, 0, 1], !!ji(e2, Oi, Fi, Bi, Gi) && (Wi.crossVectors(zi, ki), e2 = [Wi.x, Wi.y, Wi.z], ji(e2, Oi, Fi, Bi, Gi)));
  }
  clampPoint(t2, e2) {
    return e2.copy(t2).clamp(this.min, this.max);
  }
  distanceToPoint(t2) {
    return this.clampPoint(t2, Di).distanceTo(t2);
  }
  getBoundingSphere(t2) {
    return this.isEmpty() ? t2.makeEmpty() : (this.getCenter(t2.center), t2.radius = 0.5 * this.getSize(Di).length()), t2;
  }
  intersect(t2) {
    return this.min.max(t2.min), this.max.min(t2.max), this.isEmpty() && this.makeEmpty(), this;
  }
  union(t2) {
    return this.min.min(t2.min), this.max.max(t2.max), this;
  }
  applyMatrix4(t2) {
    return this.isEmpty() || (Ui[0].set(this.min.x, this.min.y, this.min.z).applyMatrix4(t2), Ui[1].set(this.min.x, this.min.y, this.max.z).applyMatrix4(t2), Ui[2].set(this.min.x, this.max.y, this.min.z).applyMatrix4(t2), Ui[3].set(this.min.x, this.max.y, this.max.z).applyMatrix4(t2), Ui[4].set(this.max.x, this.min.y, this.min.z).applyMatrix4(t2), Ui[5].set(this.max.x, this.min.y, this.max.z).applyMatrix4(t2), Ui[6].set(this.max.x, this.max.y, this.min.z).applyMatrix4(t2), Ui[7].set(this.max.x, this.max.y, this.max.z).applyMatrix4(t2), this.setFromPoints(Ui)), this;
  }
  translate(t2) {
    return this.min.add(t2), this.max.add(t2), this;
  }
  equals(t2) {
    return t2.min.equals(this.min) && t2.max.equals(this.max);
  }
};
var Ui = [new Ci(), new Ci(), new Ci(), new Ci(), new Ci(), new Ci(), new Ci(), new Ci()];
var Di = new Ci();
var Ni = new Li();
var Oi = new Ci();
var Fi = new Ci();
var Bi = new Ci();
var zi = new Ci();
var ki = new Ci();
var Vi = new Ci();
var Hi = new Ci();
var Gi = new Ci();
var Wi = new Ci();
var Xi = new Ci();
function ji(t2, e2, n2, i2, r2) {
  for (let s2 = 0, a2 = t2.length - 3; s2 <= a2; s2 += 3) {
    Xi.fromArray(t2, s2);
    const a3 = r2.x * Math.abs(Xi.x) + r2.y * Math.abs(Xi.y) + r2.z * Math.abs(Xi.z), o2 = e2.dot(Xi), l2 = n2.dot(Xi), c2 = i2.dot(Xi);
    if (Math.max(-Math.max(o2, l2, c2), Math.min(o2, l2, c2)) > a3) return false;
  }
  return true;
}
var qi = new Li();
var Yi = new Ci();
var Zi = new Ci();
var Ji = class {
  constructor(t2 = new Ci(), e2 = -1) {
    this.isSphere = true, this.center = t2, this.radius = e2;
  }
  set(t2, e2) {
    return this.center.copy(t2), this.radius = e2, this;
  }
  setFromPoints(t2, e2) {
    const n2 = this.center;
    void 0 !== e2 ? n2.copy(e2) : qi.setFromPoints(t2).getCenter(n2);
    let i2 = 0;
    for (let e3 = 0, r2 = t2.length; e3 < r2; e3++) i2 = Math.max(i2, n2.distanceToSquared(t2[e3]));
    return this.radius = Math.sqrt(i2), this;
  }
  copy(t2) {
    return this.center.copy(t2.center), this.radius = t2.radius, this;
  }
  isEmpty() {
    return this.radius < 0;
  }
  makeEmpty() {
    return this.center.set(0, 0, 0), this.radius = -1, this;
  }
  containsPoint(t2) {
    return t2.distanceToSquared(this.center) <= this.radius * this.radius;
  }
  distanceToPoint(t2) {
    return t2.distanceTo(this.center) - this.radius;
  }
  intersectsSphere(t2) {
    const e2 = this.radius + t2.radius;
    return t2.center.distanceToSquared(this.center) <= e2 * e2;
  }
  intersectsBox(t2) {
    return t2.intersectsSphere(this);
  }
  intersectsPlane(t2) {
    return Math.abs(t2.distanceToPoint(this.center)) <= this.radius;
  }
  clampPoint(t2, e2) {
    const n2 = this.center.distanceToSquared(t2);
    return e2.copy(t2), n2 > this.radius * this.radius && (e2.sub(this.center).normalize(), e2.multiplyScalar(this.radius).add(this.center)), e2;
  }
  getBoundingBox(t2) {
    return this.isEmpty() ? (t2.makeEmpty(), t2) : (t2.set(this.center, this.center), t2.expandByScalar(this.radius), t2);
  }
  applyMatrix4(t2) {
    return this.center.applyMatrix4(t2), this.radius = this.radius * t2.getMaxScaleOnAxis(), this;
  }
  translate(t2) {
    return this.center.add(t2), this;
  }
  expandByPoint(t2) {
    if (this.isEmpty()) return this.center.copy(t2), this.radius = 0, this;
    Yi.subVectors(t2, this.center);
    const e2 = Yi.lengthSq();
    if (e2 > this.radius * this.radius) {
      const t3 = Math.sqrt(e2), n2 = 0.5 * (t3 - this.radius);
      this.center.addScaledVector(Yi, n2 / t3), this.radius += n2;
    }
    return this;
  }
  union(t2) {
    return t2.isEmpty() ? this : this.isEmpty() ? (this.copy(t2), this) : (true === this.center.equals(t2.center) ? this.radius = Math.max(this.radius, t2.radius) : (Zi.subVectors(t2.center, this.center).setLength(t2.radius), this.expandByPoint(Yi.copy(t2.center).add(Zi)), this.expandByPoint(Yi.copy(t2.center).sub(Zi))), this);
  }
  equals(t2) {
    return t2.center.equals(this.center) && t2.radius === this.radius;
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var Ki = new Ci();
var $i = new Ci();
var Qi = new Ci();
var tr = new Ci();
var er = new Ci();
var nr = new Ci();
var ir = new Ci();
var rr = class {
  constructor(t2 = new Ci(), e2 = new Ci(0, 0, -1)) {
    this.origin = t2, this.direction = e2;
  }
  set(t2, e2) {
    return this.origin.copy(t2), this.direction.copy(e2), this;
  }
  copy(t2) {
    return this.origin.copy(t2.origin), this.direction.copy(t2.direction), this;
  }
  at(t2, e2) {
    return e2.copy(this.origin).addScaledVector(this.direction, t2);
  }
  lookAt(t2) {
    return this.direction.copy(t2).sub(this.origin).normalize(), this;
  }
  recast(t2) {
    return this.origin.copy(this.at(t2, Ki)), this;
  }
  closestPointToPoint(t2, e2) {
    e2.subVectors(t2, this.origin);
    const n2 = e2.dot(this.direction);
    return n2 < 0 ? e2.copy(this.origin) : e2.copy(this.origin).addScaledVector(this.direction, n2);
  }
  distanceToPoint(t2) {
    return Math.sqrt(this.distanceSqToPoint(t2));
  }
  distanceSqToPoint(t2) {
    const e2 = Ki.subVectors(t2, this.origin).dot(this.direction);
    return e2 < 0 ? this.origin.distanceToSquared(t2) : (Ki.copy(this.origin).addScaledVector(this.direction, e2), Ki.distanceToSquared(t2));
  }
  distanceSqToSegment(t2, e2, n2, i2) {
    $i.copy(t2).add(e2).multiplyScalar(0.5), Qi.copy(e2).sub(t2).normalize(), tr.copy(this.origin).sub($i);
    const r2 = 0.5 * t2.distanceTo(e2), s2 = -this.direction.dot(Qi), a2 = tr.dot(this.direction), o2 = -tr.dot(Qi), l2 = tr.lengthSq(), c2 = Math.abs(1 - s2 * s2);
    let h2, u2, d2, p2;
    if (c2 > 0) if (h2 = s2 * o2 - a2, u2 = s2 * a2 - o2, p2 = r2 * c2, h2 >= 0) if (u2 >= -p2) if (u2 <= p2) {
      const t3 = 1 / c2;
      h2 *= t3, u2 *= t3, d2 = h2 * (h2 + s2 * u2 + 2 * a2) + u2 * (s2 * h2 + u2 + 2 * o2) + l2;
    } else u2 = r2, h2 = Math.max(0, -(s2 * u2 + a2)), d2 = -h2 * h2 + u2 * (u2 + 2 * o2) + l2;
    else u2 = -r2, h2 = Math.max(0, -(s2 * u2 + a2)), d2 = -h2 * h2 + u2 * (u2 + 2 * o2) + l2;
    else u2 <= -p2 ? (h2 = Math.max(0, -(-s2 * r2 + a2)), u2 = h2 > 0 ? -r2 : Math.min(Math.max(-r2, -o2), r2), d2 = -h2 * h2 + u2 * (u2 + 2 * o2) + l2) : u2 <= p2 ? (h2 = 0, u2 = Math.min(Math.max(-r2, -o2), r2), d2 = u2 * (u2 + 2 * o2) + l2) : (h2 = Math.max(0, -(s2 * r2 + a2)), u2 = h2 > 0 ? r2 : Math.min(Math.max(-r2, -o2), r2), d2 = -h2 * h2 + u2 * (u2 + 2 * o2) + l2);
    else u2 = s2 > 0 ? -r2 : r2, h2 = Math.max(0, -(s2 * u2 + a2)), d2 = -h2 * h2 + u2 * (u2 + 2 * o2) + l2;
    return n2 && n2.copy(this.origin).addScaledVector(this.direction, h2), i2 && i2.copy($i).addScaledVector(Qi, u2), d2;
  }
  intersectSphere(t2, e2) {
    Ki.subVectors(t2.center, this.origin);
    const n2 = Ki.dot(this.direction), i2 = Ki.dot(Ki) - n2 * n2, r2 = t2.radius * t2.radius;
    if (i2 > r2) return null;
    const s2 = Math.sqrt(r2 - i2), a2 = n2 - s2, o2 = n2 + s2;
    return o2 < 0 ? null : a2 < 0 ? this.at(o2, e2) : this.at(a2, e2);
  }
  intersectsSphere(t2) {
    return this.distanceSqToPoint(t2.center) <= t2.radius * t2.radius;
  }
  distanceToPlane(t2) {
    const e2 = t2.normal.dot(this.direction);
    if (0 === e2) return 0 === t2.distanceToPoint(this.origin) ? 0 : null;
    const n2 = -(this.origin.dot(t2.normal) + t2.constant) / e2;
    return n2 >= 0 ? n2 : null;
  }
  intersectPlane(t2, e2) {
    const n2 = this.distanceToPlane(t2);
    return null === n2 ? null : this.at(n2, e2);
  }
  intersectsPlane(t2) {
    const e2 = t2.distanceToPoint(this.origin);
    if (0 === e2) return true;
    return t2.normal.dot(this.direction) * e2 < 0;
  }
  intersectBox(t2, e2) {
    let n2, i2, r2, s2, a2, o2;
    const l2 = 1 / this.direction.x, c2 = 1 / this.direction.y, h2 = 1 / this.direction.z, u2 = this.origin;
    return l2 >= 0 ? (n2 = (t2.min.x - u2.x) * l2, i2 = (t2.max.x - u2.x) * l2) : (n2 = (t2.max.x - u2.x) * l2, i2 = (t2.min.x - u2.x) * l2), c2 >= 0 ? (r2 = (t2.min.y - u2.y) * c2, s2 = (t2.max.y - u2.y) * c2) : (r2 = (t2.max.y - u2.y) * c2, s2 = (t2.min.y - u2.y) * c2), n2 > s2 || r2 > i2 ? null : ((r2 > n2 || isNaN(n2)) && (n2 = r2), (s2 < i2 || isNaN(i2)) && (i2 = s2), h2 >= 0 ? (a2 = (t2.min.z - u2.z) * h2, o2 = (t2.max.z - u2.z) * h2) : (a2 = (t2.max.z - u2.z) * h2, o2 = (t2.min.z - u2.z) * h2), n2 > o2 || a2 > i2 ? null : ((a2 > n2 || n2 != n2) && (n2 = a2), (o2 < i2 || i2 != i2) && (i2 = o2), i2 < 0 ? null : this.at(n2 >= 0 ? n2 : i2, e2)));
  }
  intersectsBox(t2) {
    return null !== this.intersectBox(t2, Ki);
  }
  intersectTriangle(t2, e2, n2, i2, r2) {
    er.subVectors(e2, t2), nr.subVectors(n2, t2), ir.crossVectors(er, nr);
    let s2, a2 = this.direction.dot(ir);
    if (a2 > 0) {
      if (i2) return null;
      s2 = 1;
    } else {
      if (!(a2 < 0)) return null;
      s2 = -1, a2 = -a2;
    }
    tr.subVectors(this.origin, t2);
    const o2 = s2 * this.direction.dot(nr.crossVectors(tr, nr));
    if (o2 < 0) return null;
    const l2 = s2 * this.direction.dot(er.cross(tr));
    if (l2 < 0) return null;
    if (o2 + l2 > a2) return null;
    const c2 = -s2 * tr.dot(ir);
    return c2 < 0 ? null : this.at(c2 / a2, r2);
  }
  applyMatrix4(t2) {
    return this.origin.applyMatrix4(t2), this.direction.transformDirection(t2), this;
  }
  equals(t2) {
    return t2.origin.equals(this.origin) && t2.direction.equals(this.direction);
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var sr = class _sr {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2, h2, u2, d2, p2, m2, f2) {
    _sr.prototype.isMatrix4 = true, this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], void 0 !== t2 && this.set(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2, h2, u2, d2, p2, m2, f2);
  }
  set(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2, h2, u2, d2, p2, m2, f2) {
    const g2 = this.elements;
    return g2[0] = t2, g2[4] = e2, g2[8] = n2, g2[12] = i2, g2[1] = r2, g2[5] = s2, g2[9] = a2, g2[13] = o2, g2[2] = l2, g2[6] = c2, g2[10] = h2, g2[14] = u2, g2[3] = d2, g2[7] = p2, g2[11] = m2, g2[15] = f2, this;
  }
  identity() {
    return this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1), this;
  }
  clone() {
    return new _sr().fromArray(this.elements);
  }
  copy(t2) {
    const e2 = this.elements, n2 = t2.elements;
    return e2[0] = n2[0], e2[1] = n2[1], e2[2] = n2[2], e2[3] = n2[3], e2[4] = n2[4], e2[5] = n2[5], e2[6] = n2[6], e2[7] = n2[7], e2[8] = n2[8], e2[9] = n2[9], e2[10] = n2[10], e2[11] = n2[11], e2[12] = n2[12], e2[13] = n2[13], e2[14] = n2[14], e2[15] = n2[15], this;
  }
  copyPosition(t2) {
    const e2 = this.elements, n2 = t2.elements;
    return e2[12] = n2[12], e2[13] = n2[13], e2[14] = n2[14], this;
  }
  setFromMatrix3(t2) {
    const e2 = t2.elements;
    return this.set(e2[0], e2[3], e2[6], 0, e2[1], e2[4], e2[7], 0, e2[2], e2[5], e2[8], 0, 0, 0, 0, 1), this;
  }
  extractBasis(t2, e2, n2) {
    return t2.setFromMatrixColumn(this, 0), e2.setFromMatrixColumn(this, 1), n2.setFromMatrixColumn(this, 2), this;
  }
  makeBasis(t2, e2, n2) {
    return this.set(t2.x, e2.x, n2.x, 0, t2.y, e2.y, n2.y, 0, t2.z, e2.z, n2.z, 0, 0, 0, 0, 1), this;
  }
  extractRotation(t2) {
    const e2 = this.elements, n2 = t2.elements, i2 = 1 / ar.setFromMatrixColumn(t2, 0).length(), r2 = 1 / ar.setFromMatrixColumn(t2, 1).length(), s2 = 1 / ar.setFromMatrixColumn(t2, 2).length();
    return e2[0] = n2[0] * i2, e2[1] = n2[1] * i2, e2[2] = n2[2] * i2, e2[3] = 0, e2[4] = n2[4] * r2, e2[5] = n2[5] * r2, e2[6] = n2[6] * r2, e2[7] = 0, e2[8] = n2[8] * s2, e2[9] = n2[9] * s2, e2[10] = n2[10] * s2, e2[11] = 0, e2[12] = 0, e2[13] = 0, e2[14] = 0, e2[15] = 1, this;
  }
  makeRotationFromEuler(t2) {
    const e2 = this.elements, n2 = t2.x, i2 = t2.y, r2 = t2.z, s2 = Math.cos(n2), a2 = Math.sin(n2), o2 = Math.cos(i2), l2 = Math.sin(i2), c2 = Math.cos(r2), h2 = Math.sin(r2);
    if ("XYZ" === t2.order) {
      const t3 = s2 * c2, n3 = s2 * h2, i3 = a2 * c2, r3 = a2 * h2;
      e2[0] = o2 * c2, e2[4] = -o2 * h2, e2[8] = l2, e2[1] = n3 + i3 * l2, e2[5] = t3 - r3 * l2, e2[9] = -a2 * o2, e2[2] = r3 - t3 * l2, e2[6] = i3 + n3 * l2, e2[10] = s2 * o2;
    } else if ("YXZ" === t2.order) {
      const t3 = o2 * c2, n3 = o2 * h2, i3 = l2 * c2, r3 = l2 * h2;
      e2[0] = t3 + r3 * a2, e2[4] = i3 * a2 - n3, e2[8] = s2 * l2, e2[1] = s2 * h2, e2[5] = s2 * c2, e2[9] = -a2, e2[2] = n3 * a2 - i3, e2[6] = r3 + t3 * a2, e2[10] = s2 * o2;
    } else if ("ZXY" === t2.order) {
      const t3 = o2 * c2, n3 = o2 * h2, i3 = l2 * c2, r3 = l2 * h2;
      e2[0] = t3 - r3 * a2, e2[4] = -s2 * h2, e2[8] = i3 + n3 * a2, e2[1] = n3 + i3 * a2, e2[5] = s2 * c2, e2[9] = r3 - t3 * a2, e2[2] = -s2 * l2, e2[6] = a2, e2[10] = s2 * o2;
    } else if ("ZYX" === t2.order) {
      const t3 = s2 * c2, n3 = s2 * h2, i3 = a2 * c2, r3 = a2 * h2;
      e2[0] = o2 * c2, e2[4] = i3 * l2 - n3, e2[8] = t3 * l2 + r3, e2[1] = o2 * h2, e2[5] = r3 * l2 + t3, e2[9] = n3 * l2 - i3, e2[2] = -l2, e2[6] = a2 * o2, e2[10] = s2 * o2;
    } else if ("YZX" === t2.order) {
      const t3 = s2 * o2, n3 = s2 * l2, i3 = a2 * o2, r3 = a2 * l2;
      e2[0] = o2 * c2, e2[4] = r3 - t3 * h2, e2[8] = i3 * h2 + n3, e2[1] = h2, e2[5] = s2 * c2, e2[9] = -a2 * c2, e2[2] = -l2 * c2, e2[6] = n3 * h2 + i3, e2[10] = t3 - r3 * h2;
    } else if ("XZY" === t2.order) {
      const t3 = s2 * o2, n3 = s2 * l2, i3 = a2 * o2, r3 = a2 * l2;
      e2[0] = o2 * c2, e2[4] = -h2, e2[8] = l2 * c2, e2[1] = t3 * h2 + r3, e2[5] = s2 * c2, e2[9] = n3 * h2 - i3, e2[2] = i3 * h2 - n3, e2[6] = a2 * c2, e2[10] = r3 * h2 + t3;
    }
    return e2[3] = 0, e2[7] = 0, e2[11] = 0, e2[12] = 0, e2[13] = 0, e2[14] = 0, e2[15] = 1, this;
  }
  makeRotationFromQuaternion(t2) {
    return this.compose(lr, t2, cr);
  }
  lookAt(t2, e2, n2) {
    const i2 = this.elements;
    return dr.subVectors(t2, e2), 0 === dr.lengthSq() && (dr.z = 1), dr.normalize(), hr.crossVectors(n2, dr), 0 === hr.lengthSq() && (1 === Math.abs(n2.z) ? dr.x += 1e-4 : dr.z += 1e-4, dr.normalize(), hr.crossVectors(n2, dr)), hr.normalize(), ur.crossVectors(dr, hr), i2[0] = hr.x, i2[4] = ur.x, i2[8] = dr.x, i2[1] = hr.y, i2[5] = ur.y, i2[9] = dr.y, i2[2] = hr.z, i2[6] = ur.z, i2[10] = dr.z, this;
  }
  multiply(t2) {
    return this.multiplyMatrices(this, t2);
  }
  premultiply(t2) {
    return this.multiplyMatrices(t2, this);
  }
  multiplyMatrices(t2, e2) {
    const n2 = t2.elements, i2 = e2.elements, r2 = this.elements, s2 = n2[0], a2 = n2[4], o2 = n2[8], l2 = n2[12], c2 = n2[1], h2 = n2[5], u2 = n2[9], d2 = n2[13], p2 = n2[2], m2 = n2[6], f2 = n2[10], g2 = n2[14], v2 = n2[3], _2 = n2[7], x2 = n2[11], y2 = n2[15], M2 = i2[0], S2 = i2[4], b2 = i2[8], T2 = i2[12], w2 = i2[1], E2 = i2[5], A2 = i2[9], R2 = i2[13], C2 = i2[2], I2 = i2[6], P2 = i2[10], L2 = i2[14], U2 = i2[3], D2 = i2[7], N2 = i2[11], O2 = i2[15];
    return r2[0] = s2 * M2 + a2 * w2 + o2 * C2 + l2 * U2, r2[4] = s2 * S2 + a2 * E2 + o2 * I2 + l2 * D2, r2[8] = s2 * b2 + a2 * A2 + o2 * P2 + l2 * N2, r2[12] = s2 * T2 + a2 * R2 + o2 * L2 + l2 * O2, r2[1] = c2 * M2 + h2 * w2 + u2 * C2 + d2 * U2, r2[5] = c2 * S2 + h2 * E2 + u2 * I2 + d2 * D2, r2[9] = c2 * b2 + h2 * A2 + u2 * P2 + d2 * N2, r2[13] = c2 * T2 + h2 * R2 + u2 * L2 + d2 * O2, r2[2] = p2 * M2 + m2 * w2 + f2 * C2 + g2 * U2, r2[6] = p2 * S2 + m2 * E2 + f2 * I2 + g2 * D2, r2[10] = p2 * b2 + m2 * A2 + f2 * P2 + g2 * N2, r2[14] = p2 * T2 + m2 * R2 + f2 * L2 + g2 * O2, r2[3] = v2 * M2 + _2 * w2 + x2 * C2 + y2 * U2, r2[7] = v2 * S2 + _2 * E2 + x2 * I2 + y2 * D2, r2[11] = v2 * b2 + _2 * A2 + x2 * P2 + y2 * N2, r2[15] = v2 * T2 + _2 * R2 + x2 * L2 + y2 * O2, this;
  }
  multiplyScalar(t2) {
    const e2 = this.elements;
    return e2[0] *= t2, e2[4] *= t2, e2[8] *= t2, e2[12] *= t2, e2[1] *= t2, e2[5] *= t2, e2[9] *= t2, e2[13] *= t2, e2[2] *= t2, e2[6] *= t2, e2[10] *= t2, e2[14] *= t2, e2[3] *= t2, e2[7] *= t2, e2[11] *= t2, e2[15] *= t2, this;
  }
  determinant() {
    const t2 = this.elements, e2 = t2[0], n2 = t2[4], i2 = t2[8], r2 = t2[12], s2 = t2[1], a2 = t2[5], o2 = t2[9], l2 = t2[13], c2 = t2[2], h2 = t2[6], u2 = t2[10], d2 = t2[14];
    return t2[3] * (+r2 * o2 * h2 - i2 * l2 * h2 - r2 * a2 * u2 + n2 * l2 * u2 + i2 * a2 * d2 - n2 * o2 * d2) + t2[7] * (+e2 * o2 * d2 - e2 * l2 * u2 + r2 * s2 * u2 - i2 * s2 * d2 + i2 * l2 * c2 - r2 * o2 * c2) + t2[11] * (+e2 * l2 * h2 - e2 * a2 * d2 - r2 * s2 * h2 + n2 * s2 * d2 + r2 * a2 * c2 - n2 * l2 * c2) + t2[15] * (-i2 * a2 * c2 - e2 * o2 * h2 + e2 * a2 * u2 + i2 * s2 * h2 - n2 * s2 * u2 + n2 * o2 * c2);
  }
  transpose() {
    const t2 = this.elements;
    let e2;
    return e2 = t2[1], t2[1] = t2[4], t2[4] = e2, e2 = t2[2], t2[2] = t2[8], t2[8] = e2, e2 = t2[6], t2[6] = t2[9], t2[9] = e2, e2 = t2[3], t2[3] = t2[12], t2[12] = e2, e2 = t2[7], t2[7] = t2[13], t2[13] = e2, e2 = t2[11], t2[11] = t2[14], t2[14] = e2, this;
  }
  setPosition(t2, e2, n2) {
    const i2 = this.elements;
    return t2.isVector3 ? (i2[12] = t2.x, i2[13] = t2.y, i2[14] = t2.z) : (i2[12] = t2, i2[13] = e2, i2[14] = n2), this;
  }
  invert() {
    const t2 = this.elements, e2 = t2[0], n2 = t2[1], i2 = t2[2], r2 = t2[3], s2 = t2[4], a2 = t2[5], o2 = t2[6], l2 = t2[7], c2 = t2[8], h2 = t2[9], u2 = t2[10], d2 = t2[11], p2 = t2[12], m2 = t2[13], f2 = t2[14], g2 = t2[15], v2 = h2 * f2 * l2 - m2 * u2 * l2 + m2 * o2 * d2 - a2 * f2 * d2 - h2 * o2 * g2 + a2 * u2 * g2, _2 = p2 * u2 * l2 - c2 * f2 * l2 - p2 * o2 * d2 + s2 * f2 * d2 + c2 * o2 * g2 - s2 * u2 * g2, x2 = c2 * m2 * l2 - p2 * h2 * l2 + p2 * a2 * d2 - s2 * m2 * d2 - c2 * a2 * g2 + s2 * h2 * g2, y2 = p2 * h2 * o2 - c2 * m2 * o2 - p2 * a2 * u2 + s2 * m2 * u2 + c2 * a2 * f2 - s2 * h2 * f2, M2 = e2 * v2 + n2 * _2 + i2 * x2 + r2 * y2;
    if (0 === M2) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const S2 = 1 / M2;
    return t2[0] = v2 * S2, t2[1] = (m2 * u2 * r2 - h2 * f2 * r2 - m2 * i2 * d2 + n2 * f2 * d2 + h2 * i2 * g2 - n2 * u2 * g2) * S2, t2[2] = (a2 * f2 * r2 - m2 * o2 * r2 + m2 * i2 * l2 - n2 * f2 * l2 - a2 * i2 * g2 + n2 * o2 * g2) * S2, t2[3] = (h2 * o2 * r2 - a2 * u2 * r2 - h2 * i2 * l2 + n2 * u2 * l2 + a2 * i2 * d2 - n2 * o2 * d2) * S2, t2[4] = _2 * S2, t2[5] = (c2 * f2 * r2 - p2 * u2 * r2 + p2 * i2 * d2 - e2 * f2 * d2 - c2 * i2 * g2 + e2 * u2 * g2) * S2, t2[6] = (p2 * o2 * r2 - s2 * f2 * r2 - p2 * i2 * l2 + e2 * f2 * l2 + s2 * i2 * g2 - e2 * o2 * g2) * S2, t2[7] = (s2 * u2 * r2 - c2 * o2 * r2 + c2 * i2 * l2 - e2 * u2 * l2 - s2 * i2 * d2 + e2 * o2 * d2) * S2, t2[8] = x2 * S2, t2[9] = (p2 * h2 * r2 - c2 * m2 * r2 - p2 * n2 * d2 + e2 * m2 * d2 + c2 * n2 * g2 - e2 * h2 * g2) * S2, t2[10] = (s2 * m2 * r2 - p2 * a2 * r2 + p2 * n2 * l2 - e2 * m2 * l2 - s2 * n2 * g2 + e2 * a2 * g2) * S2, t2[11] = (c2 * a2 * r2 - s2 * h2 * r2 - c2 * n2 * l2 + e2 * h2 * l2 + s2 * n2 * d2 - e2 * a2 * d2) * S2, t2[12] = y2 * S2, t2[13] = (c2 * m2 * i2 - p2 * h2 * i2 + p2 * n2 * u2 - e2 * m2 * u2 - c2 * n2 * f2 + e2 * h2 * f2) * S2, t2[14] = (p2 * a2 * i2 - s2 * m2 * i2 - p2 * n2 * o2 + e2 * m2 * o2 + s2 * n2 * f2 - e2 * a2 * f2) * S2, t2[15] = (s2 * h2 * i2 - c2 * a2 * i2 + c2 * n2 * o2 - e2 * h2 * o2 - s2 * n2 * u2 + e2 * a2 * u2) * S2, this;
  }
  scale(t2) {
    const e2 = this.elements, n2 = t2.x, i2 = t2.y, r2 = t2.z;
    return e2[0] *= n2, e2[4] *= i2, e2[8] *= r2, e2[1] *= n2, e2[5] *= i2, e2[9] *= r2, e2[2] *= n2, e2[6] *= i2, e2[10] *= r2, e2[3] *= n2, e2[7] *= i2, e2[11] *= r2, this;
  }
  getMaxScaleOnAxis() {
    const t2 = this.elements, e2 = t2[0] * t2[0] + t2[1] * t2[1] + t2[2] * t2[2], n2 = t2[4] * t2[4] + t2[5] * t2[5] + t2[6] * t2[6], i2 = t2[8] * t2[8] + t2[9] * t2[9] + t2[10] * t2[10];
    return Math.sqrt(Math.max(e2, n2, i2));
  }
  makeTranslation(t2, e2, n2) {
    return t2.isVector3 ? this.set(1, 0, 0, t2.x, 0, 1, 0, t2.y, 0, 0, 1, t2.z, 0, 0, 0, 1) : this.set(1, 0, 0, t2, 0, 1, 0, e2, 0, 0, 1, n2, 0, 0, 0, 1), this;
  }
  makeRotationX(t2) {
    const e2 = Math.cos(t2), n2 = Math.sin(t2);
    return this.set(1, 0, 0, 0, 0, e2, -n2, 0, 0, n2, e2, 0, 0, 0, 0, 1), this;
  }
  makeRotationY(t2) {
    const e2 = Math.cos(t2), n2 = Math.sin(t2);
    return this.set(e2, 0, n2, 0, 0, 1, 0, 0, -n2, 0, e2, 0, 0, 0, 0, 1), this;
  }
  makeRotationZ(t2) {
    const e2 = Math.cos(t2), n2 = Math.sin(t2);
    return this.set(e2, -n2, 0, 0, n2, e2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1), this;
  }
  makeRotationAxis(t2, e2) {
    const n2 = Math.cos(e2), i2 = Math.sin(e2), r2 = 1 - n2, s2 = t2.x, a2 = t2.y, o2 = t2.z, l2 = r2 * s2, c2 = r2 * a2;
    return this.set(l2 * s2 + n2, l2 * a2 - i2 * o2, l2 * o2 + i2 * a2, 0, l2 * a2 + i2 * o2, c2 * a2 + n2, c2 * o2 - i2 * s2, 0, l2 * o2 - i2 * a2, c2 * o2 + i2 * s2, r2 * o2 * o2 + n2, 0, 0, 0, 0, 1), this;
  }
  makeScale(t2, e2, n2) {
    return this.set(t2, 0, 0, 0, 0, e2, 0, 0, 0, 0, n2, 0, 0, 0, 0, 1), this;
  }
  makeShear(t2, e2, n2, i2, r2, s2) {
    return this.set(1, n2, r2, 0, t2, 1, s2, 0, e2, i2, 1, 0, 0, 0, 0, 1), this;
  }
  compose(t2, e2, n2) {
    const i2 = this.elements, r2 = e2._x, s2 = e2._y, a2 = e2._z, o2 = e2._w, l2 = r2 + r2, c2 = s2 + s2, h2 = a2 + a2, u2 = r2 * l2, d2 = r2 * c2, p2 = r2 * h2, m2 = s2 * c2, f2 = s2 * h2, g2 = a2 * h2, v2 = o2 * l2, _2 = o2 * c2, x2 = o2 * h2, y2 = n2.x, M2 = n2.y, S2 = n2.z;
    return i2[0] = (1 - (m2 + g2)) * y2, i2[1] = (d2 + x2) * y2, i2[2] = (p2 - _2) * y2, i2[3] = 0, i2[4] = (d2 - x2) * M2, i2[5] = (1 - (u2 + g2)) * M2, i2[6] = (f2 + v2) * M2, i2[7] = 0, i2[8] = (p2 + _2) * S2, i2[9] = (f2 - v2) * S2, i2[10] = (1 - (u2 + m2)) * S2, i2[11] = 0, i2[12] = t2.x, i2[13] = t2.y, i2[14] = t2.z, i2[15] = 1, this;
  }
  decompose(t2, e2, n2) {
    const i2 = this.elements;
    let r2 = ar.set(i2[0], i2[1], i2[2]).length();
    const s2 = ar.set(i2[4], i2[5], i2[6]).length(), a2 = ar.set(i2[8], i2[9], i2[10]).length();
    this.determinant() < 0 && (r2 = -r2), t2.x = i2[12], t2.y = i2[13], t2.z = i2[14], or.copy(this);
    const o2 = 1 / r2, l2 = 1 / s2, c2 = 1 / a2;
    return or.elements[0] *= o2, or.elements[1] *= o2, or.elements[2] *= o2, or.elements[4] *= l2, or.elements[5] *= l2, or.elements[6] *= l2, or.elements[8] *= c2, or.elements[9] *= c2, or.elements[10] *= c2, e2.setFromRotationMatrix(or), n2.x = r2, n2.y = s2, n2.z = a2, this;
  }
  makePerspective(t2, e2, n2, i2, r2, s2, a2 = 2e3) {
    const o2 = this.elements, l2 = 2 * r2 / (e2 - t2), c2 = 2 * r2 / (n2 - i2), h2 = (e2 + t2) / (e2 - t2), u2 = (n2 + i2) / (n2 - i2);
    let d2, p2;
    if (a2 === On) d2 = -(s2 + r2) / (s2 - r2), p2 = -2 * s2 * r2 / (s2 - r2);
    else {
      if (a2 !== Fn) throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: " + a2);
      d2 = -s2 / (s2 - r2), p2 = -s2 * r2 / (s2 - r2);
    }
    return o2[0] = l2, o2[4] = 0, o2[8] = h2, o2[12] = 0, o2[1] = 0, o2[5] = c2, o2[9] = u2, o2[13] = 0, o2[2] = 0, o2[6] = 0, o2[10] = d2, o2[14] = p2, o2[3] = 0, o2[7] = 0, o2[11] = -1, o2[15] = 0, this;
  }
  makeOrthographic(t2, e2, n2, i2, r2, s2, a2 = 2e3) {
    const o2 = this.elements, l2 = 1 / (e2 - t2), c2 = 1 / (n2 - i2), h2 = 1 / (s2 - r2), u2 = (e2 + t2) * l2, d2 = (n2 + i2) * c2;
    let p2, m2;
    if (a2 === On) p2 = (s2 + r2) * h2, m2 = -2 * h2;
    else {
      if (a2 !== Fn) throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: " + a2);
      p2 = r2 * h2, m2 = -1 * h2;
    }
    return o2[0] = 2 * l2, o2[4] = 0, o2[8] = 0, o2[12] = -u2, o2[1] = 0, o2[5] = 2 * c2, o2[9] = 0, o2[13] = -d2, o2[2] = 0, o2[6] = 0, o2[10] = m2, o2[14] = -p2, o2[3] = 0, o2[7] = 0, o2[11] = 0, o2[15] = 1, this;
  }
  equals(t2) {
    const e2 = this.elements, n2 = t2.elements;
    for (let t3 = 0; t3 < 16; t3++) if (e2[t3] !== n2[t3]) return false;
    return true;
  }
  fromArray(t2, e2 = 0) {
    for (let n2 = 0; n2 < 16; n2++) this.elements[n2] = t2[n2 + e2];
    return this;
  }
  toArray(t2 = [], e2 = 0) {
    const n2 = this.elements;
    return t2[e2] = n2[0], t2[e2 + 1] = n2[1], t2[e2 + 2] = n2[2], t2[e2 + 3] = n2[3], t2[e2 + 4] = n2[4], t2[e2 + 5] = n2[5], t2[e2 + 6] = n2[6], t2[e2 + 7] = n2[7], t2[e2 + 8] = n2[8], t2[e2 + 9] = n2[9], t2[e2 + 10] = n2[10], t2[e2 + 11] = n2[11], t2[e2 + 12] = n2[12], t2[e2 + 13] = n2[13], t2[e2 + 14] = n2[14], t2[e2 + 15] = n2[15], t2;
  }
};
var ar = new Ci();
var or = new sr();
var lr = new Ci(0, 0, 0);
var cr = new Ci(1, 1, 1);
var hr = new Ci();
var ur = new Ci();
var dr = new Ci();
var pr = new sr();
var mr = new Ri();
var fr = class _fr {
  constructor(t2 = 0, e2 = 0, n2 = 0, i2 = _fr.DEFAULT_ORDER) {
    this.isEuler = true, this._x = t2, this._y = e2, this._z = n2, this._order = i2;
  }
  get x() {
    return this._x;
  }
  set x(t2) {
    this._x = t2, this._onChangeCallback();
  }
  get y() {
    return this._y;
  }
  set y(t2) {
    this._y = t2, this._onChangeCallback();
  }
  get z() {
    return this._z;
  }
  set z(t2) {
    this._z = t2, this._onChangeCallback();
  }
  get order() {
    return this._order;
  }
  set order(t2) {
    this._order = t2, this._onChangeCallback();
  }
  set(t2, e2, n2, i2 = this._order) {
    return this._x = t2, this._y = e2, this._z = n2, this._order = i2, this._onChangeCallback(), this;
  }
  clone() {
    return new this.constructor(this._x, this._y, this._z, this._order);
  }
  copy(t2) {
    return this._x = t2._x, this._y = t2._y, this._z = t2._z, this._order = t2._order, this._onChangeCallback(), this;
  }
  setFromRotationMatrix(t2, e2 = this._order, n2 = true) {
    const i2 = t2.elements, r2 = i2[0], s2 = i2[4], a2 = i2[8], o2 = i2[1], l2 = i2[5], c2 = i2[9], h2 = i2[2], u2 = i2[6], d2 = i2[10];
    switch (e2) {
      case "XYZ":
        this._y = Math.asin(Wn(a2, -1, 1)), Math.abs(a2) < 0.9999999 ? (this._x = Math.atan2(-c2, d2), this._z = Math.atan2(-s2, r2)) : (this._x = Math.atan2(u2, l2), this._z = 0);
        break;
      case "YXZ":
        this._x = Math.asin(-Wn(c2, -1, 1)), Math.abs(c2) < 0.9999999 ? (this._y = Math.atan2(a2, d2), this._z = Math.atan2(o2, l2)) : (this._y = Math.atan2(-h2, r2), this._z = 0);
        break;
      case "ZXY":
        this._x = Math.asin(Wn(u2, -1, 1)), Math.abs(u2) < 0.9999999 ? (this._y = Math.atan2(-h2, d2), this._z = Math.atan2(-s2, l2)) : (this._y = 0, this._z = Math.atan2(o2, r2));
        break;
      case "ZYX":
        this._y = Math.asin(-Wn(h2, -1, 1)), Math.abs(h2) < 0.9999999 ? (this._x = Math.atan2(u2, d2), this._z = Math.atan2(o2, r2)) : (this._x = 0, this._z = Math.atan2(-s2, l2));
        break;
      case "YZX":
        this._z = Math.asin(Wn(o2, -1, 1)), Math.abs(o2) < 0.9999999 ? (this._x = Math.atan2(-c2, l2), this._y = Math.atan2(-h2, r2)) : (this._x = 0, this._y = Math.atan2(a2, d2));
        break;
      case "XZY":
        this._z = Math.asin(-Wn(s2, -1, 1)), Math.abs(s2) < 0.9999999 ? (this._x = Math.atan2(u2, l2), this._y = Math.atan2(a2, r2)) : (this._x = Math.atan2(-c2, d2), this._y = 0);
        break;
      default:
        console.warn("THREE.Euler: .setFromRotationMatrix() encountered an unknown order: " + e2);
    }
    return this._order = e2, true === n2 && this._onChangeCallback(), this;
  }
  setFromQuaternion(t2, e2, n2) {
    return pr.makeRotationFromQuaternion(t2), this.setFromRotationMatrix(pr, e2, n2);
  }
  setFromVector3(t2, e2 = this._order) {
    return this.set(t2.x, t2.y, t2.z, e2);
  }
  reorder(t2) {
    return mr.setFromEuler(this), this.setFromQuaternion(mr, t2);
  }
  equals(t2) {
    return t2._x === this._x && t2._y === this._y && t2._z === this._z && t2._order === this._order;
  }
  fromArray(t2) {
    return this._x = t2[0], this._y = t2[1], this._z = t2[2], void 0 !== t2[3] && (this._order = t2[3]), this._onChangeCallback(), this;
  }
  toArray(t2 = [], e2 = 0) {
    return t2[e2] = this._x, t2[e2 + 1] = this._y, t2[e2 + 2] = this._z, t2[e2 + 3] = this._order, t2;
  }
  _onChange(t2) {
    return this._onChangeCallback = t2, this;
  }
  _onChangeCallback() {
  }
  *[Symbol.iterator]() {
    yield this._x, yield this._y, yield this._z, yield this._order;
  }
};
fr.DEFAULT_ORDER = "XYZ";
var gr = class {
  constructor() {
    this.mask = 1;
  }
  set(t2) {
    this.mask = 1 << t2 >>> 0;
  }
  enable(t2) {
    this.mask |= 1 << t2;
  }
  enableAll() {
    this.mask = -1;
  }
  toggle(t2) {
    this.mask ^= 1 << t2;
  }
  disable(t2) {
    this.mask &= ~(1 << t2);
  }
  disableAll() {
    this.mask = 0;
  }
  test(t2) {
    return !!(this.mask & t2.mask);
  }
  isEnabled(t2) {
    return !!(this.mask & 1 << t2);
  }
};
var vr = 0;
var _r = new Ci();
var xr = new Ri();
var yr = new sr();
var Mr = new Ci();
var Sr = new Ci();
var br = new Ci();
var Tr = new Ri();
var wr = new Ci(1, 0, 0);
var Er = new Ci(0, 1, 0);
var Ar = new Ci(0, 0, 1);
var Rr = { type: "added" };
var Cr = { type: "removed" };
var Ir = { type: "childadded", child: null };
var Pr = { type: "childremoved", child: null };
var Lr = class _Lr extends Bn {
  constructor() {
    super(), this.isObject3D = true, Object.defineProperty(this, "id", { value: vr++ }), this.uuid = Gn(), this.name = "", this.type = "Object3D", this.parent = null, this.children = [], this.up = _Lr.DEFAULT_UP.clone();
    const t2 = new Ci(), e2 = new fr(), n2 = new Ri(), i2 = new Ci(1, 1, 1);
    e2._onChange(function() {
      n2.setFromEuler(e2, false);
    }), n2._onChange(function() {
      e2.setFromQuaternion(n2, void 0, false);
    }), Object.defineProperties(this, { position: { configurable: true, enumerable: true, value: t2 }, rotation: { configurable: true, enumerable: true, value: e2 }, quaternion: { configurable: true, enumerable: true, value: n2 }, scale: { configurable: true, enumerable: true, value: i2 }, modelViewMatrix: { value: new sr() }, normalMatrix: { value: new Kn() } }), this.matrix = new sr(), this.matrixWorld = new sr(), this.matrixAutoUpdate = _Lr.DEFAULT_MATRIX_AUTO_UPDATE, this.matrixWorldAutoUpdate = _Lr.DEFAULT_MATRIX_WORLD_AUTO_UPDATE, this.matrixWorldNeedsUpdate = false, this.layers = new gr(), this.visible = true, this.castShadow = false, this.receiveShadow = false, this.frustumCulled = true, this.renderOrder = 0, this.animations = [], this.userData = {};
  }
  onBeforeShadow() {
  }
  onAfterShadow() {
  }
  onBeforeRender() {
  }
  onAfterRender() {
  }
  applyMatrix4(t2) {
    this.matrixAutoUpdate && this.updateMatrix(), this.matrix.premultiply(t2), this.matrix.decompose(this.position, this.quaternion, this.scale);
  }
  applyQuaternion(t2) {
    return this.quaternion.premultiply(t2), this;
  }
  setRotationFromAxisAngle(t2, e2) {
    this.quaternion.setFromAxisAngle(t2, e2);
  }
  setRotationFromEuler(t2) {
    this.quaternion.setFromEuler(t2, true);
  }
  setRotationFromMatrix(t2) {
    this.quaternion.setFromRotationMatrix(t2);
  }
  setRotationFromQuaternion(t2) {
    this.quaternion.copy(t2);
  }
  rotateOnAxis(t2, e2) {
    return xr.setFromAxisAngle(t2, e2), this.quaternion.multiply(xr), this;
  }
  rotateOnWorldAxis(t2, e2) {
    return xr.setFromAxisAngle(t2, e2), this.quaternion.premultiply(xr), this;
  }
  rotateX(t2) {
    return this.rotateOnAxis(wr, t2);
  }
  rotateY(t2) {
    return this.rotateOnAxis(Er, t2);
  }
  rotateZ(t2) {
    return this.rotateOnAxis(Ar, t2);
  }
  translateOnAxis(t2, e2) {
    return _r.copy(t2).applyQuaternion(this.quaternion), this.position.add(_r.multiplyScalar(e2)), this;
  }
  translateX(t2) {
    return this.translateOnAxis(wr, t2);
  }
  translateY(t2) {
    return this.translateOnAxis(Er, t2);
  }
  translateZ(t2) {
    return this.translateOnAxis(Ar, t2);
  }
  localToWorld(t2) {
    return this.updateWorldMatrix(true, false), t2.applyMatrix4(this.matrixWorld);
  }
  worldToLocal(t2) {
    return this.updateWorldMatrix(true, false), t2.applyMatrix4(yr.copy(this.matrixWorld).invert());
  }
  lookAt(t2, e2, n2) {
    t2.isVector3 ? Mr.copy(t2) : Mr.set(t2, e2, n2);
    const i2 = this.parent;
    this.updateWorldMatrix(true, false), Sr.setFromMatrixPosition(this.matrixWorld), this.isCamera || this.isLight ? yr.lookAt(Sr, Mr, this.up) : yr.lookAt(Mr, Sr, this.up), this.quaternion.setFromRotationMatrix(yr), i2 && (yr.extractRotation(i2.matrixWorld), xr.setFromRotationMatrix(yr), this.quaternion.premultiply(xr.invert()));
  }
  add(t2) {
    if (arguments.length > 1) {
      for (let t3 = 0; t3 < arguments.length; t3++) this.add(arguments[t3]);
      return this;
    }
    return t2 === this ? (console.error("THREE.Object3D.add: object can't be added as a child of itself.", t2), this) : (t2 && t2.isObject3D ? (t2.removeFromParent(), t2.parent = this, this.children.push(t2), t2.dispatchEvent(Rr), Ir.child = t2, this.dispatchEvent(Ir), Ir.child = null) : console.error("THREE.Object3D.add: object not an instance of THREE.Object3D.", t2), this);
  }
  remove(t2) {
    if (arguments.length > 1) {
      for (let t3 = 0; t3 < arguments.length; t3++) this.remove(arguments[t3]);
      return this;
    }
    const e2 = this.children.indexOf(t2);
    return -1 !== e2 && (t2.parent = null, this.children.splice(e2, 1), t2.dispatchEvent(Cr), Pr.child = t2, this.dispatchEvent(Pr), Pr.child = null), this;
  }
  removeFromParent() {
    const t2 = this.parent;
    return null !== t2 && t2.remove(this), this;
  }
  clear() {
    return this.remove(...this.children);
  }
  attach(t2) {
    return this.updateWorldMatrix(true, false), yr.copy(this.matrixWorld).invert(), null !== t2.parent && (t2.parent.updateWorldMatrix(true, false), yr.multiply(t2.parent.matrixWorld)), t2.applyMatrix4(yr), t2.removeFromParent(), t2.parent = this, this.children.push(t2), t2.updateWorldMatrix(false, true), t2.dispatchEvent(Rr), Ir.child = t2, this.dispatchEvent(Ir), Ir.child = null, this;
  }
  getObjectById(t2) {
    return this.getObjectByProperty("id", t2);
  }
  getObjectByName(t2) {
    return this.getObjectByProperty("name", t2);
  }
  getObjectByProperty(t2, e2) {
    if (this[t2] === e2) return this;
    for (let n2 = 0, i2 = this.children.length; n2 < i2; n2++) {
      const i3 = this.children[n2].getObjectByProperty(t2, e2);
      if (void 0 !== i3) return i3;
    }
  }
  getObjectsByProperty(t2, e2, n2 = []) {
    this[t2] === e2 && n2.push(this);
    const i2 = this.children;
    for (let r2 = 0, s2 = i2.length; r2 < s2; r2++) i2[r2].getObjectsByProperty(t2, e2, n2);
    return n2;
  }
  getWorldPosition(t2) {
    return this.updateWorldMatrix(true, false), t2.setFromMatrixPosition(this.matrixWorld);
  }
  getWorldQuaternion(t2) {
    return this.updateWorldMatrix(true, false), this.matrixWorld.decompose(Sr, t2, br), t2;
  }
  getWorldScale(t2) {
    return this.updateWorldMatrix(true, false), this.matrixWorld.decompose(Sr, Tr, t2), t2;
  }
  getWorldDirection(t2) {
    this.updateWorldMatrix(true, false);
    const e2 = this.matrixWorld.elements;
    return t2.set(e2[8], e2[9], e2[10]).normalize();
  }
  raycast() {
  }
  traverse(t2) {
    t2(this);
    const e2 = this.children;
    for (let n2 = 0, i2 = e2.length; n2 < i2; n2++) e2[n2].traverse(t2);
  }
  traverseVisible(t2) {
    if (false === this.visible) return;
    t2(this);
    const e2 = this.children;
    for (let n2 = 0, i2 = e2.length; n2 < i2; n2++) e2[n2].traverseVisible(t2);
  }
  traverseAncestors(t2) {
    const e2 = this.parent;
    null !== e2 && (t2(e2), e2.traverseAncestors(t2));
  }
  updateMatrix() {
    this.matrix.compose(this.position, this.quaternion, this.scale), this.matrixWorldNeedsUpdate = true;
  }
  updateMatrixWorld(t2) {
    this.matrixAutoUpdate && this.updateMatrix(), (this.matrixWorldNeedsUpdate || t2) && (true === this.matrixWorldAutoUpdate && (null === this.parent ? this.matrixWorld.copy(this.matrix) : this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)), this.matrixWorldNeedsUpdate = false, t2 = true);
    const e2 = this.children;
    for (let n2 = 0, i2 = e2.length; n2 < i2; n2++) {
      e2[n2].updateMatrixWorld(t2);
    }
  }
  updateWorldMatrix(t2, e2) {
    const n2 = this.parent;
    if (true === t2 && null !== n2 && n2.updateWorldMatrix(true, false), this.matrixAutoUpdate && this.updateMatrix(), true === this.matrixWorldAutoUpdate && (null === this.parent ? this.matrixWorld.copy(this.matrix) : this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)), true === e2) {
      const t3 = this.children;
      for (let e3 = 0, n3 = t3.length; e3 < n3; e3++) {
        t3[e3].updateWorldMatrix(false, true);
      }
    }
  }
  toJSON(t2) {
    const e2 = void 0 === t2 || "string" == typeof t2, n2 = {};
    e2 && (t2 = { geometries: {}, materials: {}, textures: {}, images: {}, shapes: {}, skeletons: {}, animations: {}, nodes: {} }, n2.metadata = { version: 4.6, type: "Object", generator: "Object3D.toJSON" });
    const i2 = {};
    function r2(e3, n3) {
      return void 0 === e3[n3.uuid] && (e3[n3.uuid] = n3.toJSON(t2)), n3.uuid;
    }
    if (i2.uuid = this.uuid, i2.type = this.type, "" !== this.name && (i2.name = this.name), true === this.castShadow && (i2.castShadow = true), true === this.receiveShadow && (i2.receiveShadow = true), false === this.visible && (i2.visible = false), false === this.frustumCulled && (i2.frustumCulled = false), 0 !== this.renderOrder && (i2.renderOrder = this.renderOrder), Object.keys(this.userData).length > 0 && (i2.userData = this.userData), i2.layers = this.layers.mask, i2.matrix = this.matrix.toArray(), i2.up = this.up.toArray(), false === this.matrixAutoUpdate && (i2.matrixAutoUpdate = false), this.isInstancedMesh && (i2.type = "InstancedMesh", i2.count = this.count, i2.instanceMatrix = this.instanceMatrix.toJSON(), null !== this.instanceColor && (i2.instanceColor = this.instanceColor.toJSON())), this.isBatchedMesh && (i2.type = "BatchedMesh", i2.perObjectFrustumCulled = this.perObjectFrustumCulled, i2.sortObjects = this.sortObjects, i2.drawRanges = this._drawRanges, i2.reservedRanges = this._reservedRanges, i2.visibility = this._visibility, i2.active = this._active, i2.bounds = this._bounds.map((t3) => ({ boxInitialized: t3.boxInitialized, boxMin: t3.box.min.toArray(), boxMax: t3.box.max.toArray(), sphereInitialized: t3.sphereInitialized, sphereRadius: t3.sphere.radius, sphereCenter: t3.sphere.center.toArray() })), i2.maxInstanceCount = this._maxInstanceCount, i2.maxVertexCount = this._maxVertexCount, i2.maxIndexCount = this._maxIndexCount, i2.geometryInitialized = this._geometryInitialized, i2.geometryCount = this._geometryCount, i2.matricesTexture = this._matricesTexture.toJSON(t2), null !== this._colorsTexture && (i2.colorsTexture = this._colorsTexture.toJSON(t2)), null !== this.boundingSphere && (i2.boundingSphere = { center: i2.boundingSphere.center.toArray(), radius: i2.boundingSphere.radius }), null !== this.boundingBox && (i2.boundingBox = { min: i2.boundingBox.min.toArray(), max: i2.boundingBox.max.toArray() })), this.isScene) this.background && (this.background.isColor ? i2.background = this.background.toJSON() : this.background.isTexture && (i2.background = this.background.toJSON(t2).uuid)), this.environment && this.environment.isTexture && true !== this.environment.isRenderTargetTexture && (i2.environment = this.environment.toJSON(t2).uuid);
    else if (this.isMesh || this.isLine || this.isPoints) {
      i2.geometry = r2(t2.geometries, this.geometry);
      const e3 = this.geometry.parameters;
      if (void 0 !== e3 && void 0 !== e3.shapes) {
        const n3 = e3.shapes;
        if (Array.isArray(n3)) for (let e4 = 0, i3 = n3.length; e4 < i3; e4++) {
          const i4 = n3[e4];
          r2(t2.shapes, i4);
        }
        else r2(t2.shapes, n3);
      }
    }
    if (this.isSkinnedMesh && (i2.bindMode = this.bindMode, i2.bindMatrix = this.bindMatrix.toArray(), void 0 !== this.skeleton && (r2(t2.skeletons, this.skeleton), i2.skeleton = this.skeleton.uuid)), void 0 !== this.material) if (Array.isArray(this.material)) {
      const e3 = [];
      for (let n3 = 0, i3 = this.material.length; n3 < i3; n3++) e3.push(r2(t2.materials, this.material[n3]));
      i2.material = e3;
    } else i2.material = r2(t2.materials, this.material);
    if (this.children.length > 0) {
      i2.children = [];
      for (let e3 = 0; e3 < this.children.length; e3++) i2.children.push(this.children[e3].toJSON(t2).object);
    }
    if (this.animations.length > 0) {
      i2.animations = [];
      for (let e3 = 0; e3 < this.animations.length; e3++) {
        const n3 = this.animations[e3];
        i2.animations.push(r2(t2.animations, n3));
      }
    }
    if (e2) {
      const e3 = s2(t2.geometries), i3 = s2(t2.materials), r3 = s2(t2.textures), a2 = s2(t2.images), o2 = s2(t2.shapes), l2 = s2(t2.skeletons), c2 = s2(t2.animations), h2 = s2(t2.nodes);
      e3.length > 0 && (n2.geometries = e3), i3.length > 0 && (n2.materials = i3), r3.length > 0 && (n2.textures = r3), a2.length > 0 && (n2.images = a2), o2.length > 0 && (n2.shapes = o2), l2.length > 0 && (n2.skeletons = l2), c2.length > 0 && (n2.animations = c2), h2.length > 0 && (n2.nodes = h2);
    }
    return n2.object = i2, n2;
    function s2(t3) {
      const e3 = [];
      for (const n3 in t3) {
        const i3 = t3[n3];
        delete i3.metadata, e3.push(i3);
      }
      return e3;
    }
  }
  clone(t2) {
    return new this.constructor().copy(this, t2);
  }
  copy(t2, e2 = true) {
    if (this.name = t2.name, this.up.copy(t2.up), this.position.copy(t2.position), this.rotation.order = t2.rotation.order, this.quaternion.copy(t2.quaternion), this.scale.copy(t2.scale), this.matrix.copy(t2.matrix), this.matrixWorld.copy(t2.matrixWorld), this.matrixAutoUpdate = t2.matrixAutoUpdate, this.matrixWorldAutoUpdate = t2.matrixWorldAutoUpdate, this.matrixWorldNeedsUpdate = t2.matrixWorldNeedsUpdate, this.layers.mask = t2.layers.mask, this.visible = t2.visible, this.castShadow = t2.castShadow, this.receiveShadow = t2.receiveShadow, this.frustumCulled = t2.frustumCulled, this.renderOrder = t2.renderOrder, this.animations = t2.animations.slice(), this.userData = JSON.parse(JSON.stringify(t2.userData)), true === e2) for (let e3 = 0; e3 < t2.children.length; e3++) {
      const n2 = t2.children[e3];
      this.add(n2.clone());
    }
    return this;
  }
};
Lr.DEFAULT_UP = new Ci(0, 1, 0), Lr.DEFAULT_MATRIX_AUTO_UPDATE = true, Lr.DEFAULT_MATRIX_WORLD_AUTO_UPDATE = true;
var Ur = new Ci();
var Dr = new Ci();
var Nr = new Ci();
var Or = new Ci();
var Fr = new Ci();
var Br = new Ci();
var zr = new Ci();
var kr = new Ci();
var Vr = new Ci();
var Hr = new Ci();
var Gr = new Mi();
var Wr = new Mi();
var Xr = new Mi();
var jr = class _jr {
  constructor(t2 = new Ci(), e2 = new Ci(), n2 = new Ci()) {
    this.a = t2, this.b = e2, this.c = n2;
  }
  static getNormal(t2, e2, n2, i2) {
    i2.subVectors(n2, e2), Ur.subVectors(t2, e2), i2.cross(Ur);
    const r2 = i2.lengthSq();
    return r2 > 0 ? i2.multiplyScalar(1 / Math.sqrt(r2)) : i2.set(0, 0, 0);
  }
  static getBarycoord(t2, e2, n2, i2, r2) {
    Ur.subVectors(i2, e2), Dr.subVectors(n2, e2), Nr.subVectors(t2, e2);
    const s2 = Ur.dot(Ur), a2 = Ur.dot(Dr), o2 = Ur.dot(Nr), l2 = Dr.dot(Dr), c2 = Dr.dot(Nr), h2 = s2 * l2 - a2 * a2;
    if (0 === h2) return r2.set(0, 0, 0), null;
    const u2 = 1 / h2, d2 = (l2 * o2 - a2 * c2) * u2, p2 = (s2 * c2 - a2 * o2) * u2;
    return r2.set(1 - d2 - p2, p2, d2);
  }
  static containsPoint(t2, e2, n2, i2) {
    return null !== this.getBarycoord(t2, e2, n2, i2, Or) && (Or.x >= 0 && Or.y >= 0 && Or.x + Or.y <= 1);
  }
  static getInterpolation(t2, e2, n2, i2, r2, s2, a2, o2) {
    return null === this.getBarycoord(t2, e2, n2, i2, Or) ? (o2.x = 0, o2.y = 0, "z" in o2 && (o2.z = 0), "w" in o2 && (o2.w = 0), null) : (o2.setScalar(0), o2.addScaledVector(r2, Or.x), o2.addScaledVector(s2, Or.y), o2.addScaledVector(a2, Or.z), o2);
  }
  static getInterpolatedAttribute(t2, e2, n2, i2, r2, s2) {
    return Gr.setScalar(0), Wr.setScalar(0), Xr.setScalar(0), Gr.fromBufferAttribute(t2, e2), Wr.fromBufferAttribute(t2, n2), Xr.fromBufferAttribute(t2, i2), s2.setScalar(0), s2.addScaledVector(Gr, r2.x), s2.addScaledVector(Wr, r2.y), s2.addScaledVector(Xr, r2.z), s2;
  }
  static isFrontFacing(t2, e2, n2, i2) {
    return Ur.subVectors(n2, e2), Dr.subVectors(t2, e2), Ur.cross(Dr).dot(i2) < 0;
  }
  set(t2, e2, n2) {
    return this.a.copy(t2), this.b.copy(e2), this.c.copy(n2), this;
  }
  setFromPointsAndIndices(t2, e2, n2, i2) {
    return this.a.copy(t2[e2]), this.b.copy(t2[n2]), this.c.copy(t2[i2]), this;
  }
  setFromAttributeAndIndices(t2, e2, n2, i2) {
    return this.a.fromBufferAttribute(t2, e2), this.b.fromBufferAttribute(t2, n2), this.c.fromBufferAttribute(t2, i2), this;
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    return this.a.copy(t2.a), this.b.copy(t2.b), this.c.copy(t2.c), this;
  }
  getArea() {
    return Ur.subVectors(this.c, this.b), Dr.subVectors(this.a, this.b), 0.5 * Ur.cross(Dr).length();
  }
  getMidpoint(t2) {
    return t2.addVectors(this.a, this.b).add(this.c).multiplyScalar(1 / 3);
  }
  getNormal(t2) {
    return _jr.getNormal(this.a, this.b, this.c, t2);
  }
  getPlane(t2) {
    return t2.setFromCoplanarPoints(this.a, this.b, this.c);
  }
  getBarycoord(t2, e2) {
    return _jr.getBarycoord(t2, this.a, this.b, this.c, e2);
  }
  getInterpolation(t2, e2, n2, i2, r2) {
    return _jr.getInterpolation(t2, this.a, this.b, this.c, e2, n2, i2, r2);
  }
  containsPoint(t2) {
    return _jr.containsPoint(t2, this.a, this.b, this.c);
  }
  isFrontFacing(t2) {
    return _jr.isFrontFacing(this.a, this.b, this.c, t2);
  }
  intersectsBox(t2) {
    return t2.intersectsTriangle(this);
  }
  closestPointToPoint(t2, e2) {
    const n2 = this.a, i2 = this.b, r2 = this.c;
    let s2, a2;
    Fr.subVectors(i2, n2), Br.subVectors(r2, n2), kr.subVectors(t2, n2);
    const o2 = Fr.dot(kr), l2 = Br.dot(kr);
    if (o2 <= 0 && l2 <= 0) return e2.copy(n2);
    Vr.subVectors(t2, i2);
    const c2 = Fr.dot(Vr), h2 = Br.dot(Vr);
    if (c2 >= 0 && h2 <= c2) return e2.copy(i2);
    const u2 = o2 * h2 - c2 * l2;
    if (u2 <= 0 && o2 >= 0 && c2 <= 0) return s2 = o2 / (o2 - c2), e2.copy(n2).addScaledVector(Fr, s2);
    Hr.subVectors(t2, r2);
    const d2 = Fr.dot(Hr), p2 = Br.dot(Hr);
    if (p2 >= 0 && d2 <= p2) return e2.copy(r2);
    const m2 = d2 * l2 - o2 * p2;
    if (m2 <= 0 && l2 >= 0 && p2 <= 0) return a2 = l2 / (l2 - p2), e2.copy(n2).addScaledVector(Br, a2);
    const f2 = c2 * p2 - d2 * h2;
    if (f2 <= 0 && h2 - c2 >= 0 && d2 - p2 >= 0) return zr.subVectors(r2, i2), a2 = (h2 - c2) / (h2 - c2 + (d2 - p2)), e2.copy(i2).addScaledVector(zr, a2);
    const g2 = 1 / (f2 + m2 + u2);
    return s2 = m2 * g2, a2 = u2 * g2, e2.copy(n2).addScaledVector(Fr, s2).addScaledVector(Br, a2);
  }
  equals(t2) {
    return t2.a.equals(this.a) && t2.b.equals(this.b) && t2.c.equals(this.c);
  }
};
var qr = { aliceblue: 15792383, antiquewhite: 16444375, aqua: 65535, aquamarine: 8388564, azure: 15794175, beige: 16119260, bisque: 16770244, black: 0, blanchedalmond: 16772045, blue: 255, blueviolet: 9055202, brown: 10824234, burlywood: 14596231, cadetblue: 6266528, chartreuse: 8388352, chocolate: 13789470, coral: 16744272, cornflowerblue: 6591981, cornsilk: 16775388, crimson: 14423100, cyan: 65535, darkblue: 139, darkcyan: 35723, darkgoldenrod: 12092939, darkgray: 11119017, darkgreen: 25600, darkgrey: 11119017, darkkhaki: 12433259, darkmagenta: 9109643, darkolivegreen: 5597999, darkorange: 16747520, darkorchid: 10040012, darkred: 9109504, darksalmon: 15308410, darkseagreen: 9419919, darkslateblue: 4734347, darkslategray: 3100495, darkslategrey: 3100495, darkturquoise: 52945, darkviolet: 9699539, deeppink: 16716947, deepskyblue: 49151, dimgray: 6908265, dimgrey: 6908265, dodgerblue: 2003199, firebrick: 11674146, floralwhite: 16775920, forestgreen: 2263842, fuchsia: 16711935, gainsboro: 14474460, ghostwhite: 16316671, gold: 16766720, goldenrod: 14329120, gray: 8421504, green: 32768, greenyellow: 11403055, grey: 8421504, honeydew: 15794160, hotpink: 16738740, indianred: 13458524, indigo: 4915330, ivory: 16777200, khaki: 15787660, lavender: 15132410, lavenderblush: 16773365, lawngreen: 8190976, lemonchiffon: 16775885, lightblue: 11393254, lightcoral: 15761536, lightcyan: 14745599, lightgoldenrodyellow: 16448210, lightgray: 13882323, lightgreen: 9498256, lightgrey: 13882323, lightpink: 16758465, lightsalmon: 16752762, lightseagreen: 2142890, lightskyblue: 8900346, lightslategray: 7833753, lightslategrey: 7833753, lightsteelblue: 11584734, lightyellow: 16777184, lime: 65280, limegreen: 3329330, linen: 16445670, magenta: 16711935, maroon: 8388608, mediumaquamarine: 6737322, mediumblue: 205, mediumorchid: 12211667, mediumpurple: 9662683, mediumseagreen: 3978097, mediumslateblue: 8087790, mediumspringgreen: 64154, mediumturquoise: 4772300, mediumvioletred: 13047173, midnightblue: 1644912, mintcream: 16121850, mistyrose: 16770273, moccasin: 16770229, navajowhite: 16768685, navy: 128, oldlace: 16643558, olive: 8421376, olivedrab: 7048739, orange: 16753920, orangered: 16729344, orchid: 14315734, palegoldenrod: 15657130, palegreen: 10025880, paleturquoise: 11529966, palevioletred: 14381203, papayawhip: 16773077, peachpuff: 16767673, peru: 13468991, pink: 16761035, plum: 14524637, powderblue: 11591910, purple: 8388736, rebeccapurple: 6697881, red: 16711680, rosybrown: 12357519, royalblue: 4286945, saddlebrown: 9127187, salmon: 16416882, sandybrown: 16032864, seagreen: 3050327, seashell: 16774638, sienna: 10506797, silver: 12632256, skyblue: 8900331, slateblue: 6970061, slategray: 7372944, slategrey: 7372944, snow: 16775930, springgreen: 65407, steelblue: 4620980, tan: 13808780, teal: 32896, thistle: 14204888, tomato: 16737095, turquoise: 4251856, violet: 15631086, wheat: 16113331, white: 16777215, whitesmoke: 16119285, yellow: 16776960, yellowgreen: 10145074 };
var Yr = { h: 0, s: 0, l: 0 };
var Zr = { h: 0, s: 0, l: 0 };
function Jr(t2, e2, n2) {
  return n2 < 0 && (n2 += 1), n2 > 1 && (n2 -= 1), n2 < 1 / 6 ? t2 + 6 * (e2 - t2) * n2 : n2 < 0.5 ? e2 : n2 < 2 / 3 ? t2 + 6 * (e2 - t2) * (2 / 3 - n2) : t2;
}
var Kr = class {
  constructor(t2, e2, n2) {
    return this.isColor = true, this.r = 1, this.g = 1, this.b = 1, this.set(t2, e2, n2);
  }
  set(t2, e2, n2) {
    if (void 0 === e2 && void 0 === n2) {
      const e3 = t2;
      e3 && e3.isColor ? this.copy(e3) : "number" == typeof e3 ? this.setHex(e3) : "string" == typeof e3 && this.setStyle(e3);
    } else this.setRGB(t2, e2, n2);
    return this;
  }
  setScalar(t2) {
    return this.r = t2, this.g = t2, this.b = t2, this;
  }
  setHex(t2, e2 = Je) {
    return t2 = Math.floor(t2), this.r = (t2 >> 16 & 255) / 255, this.g = (t2 >> 8 & 255) / 255, this.b = (255 & t2) / 255, ai.toWorkingColorSpace(this, e2), this;
  }
  setRGB(t2, e2, n2, i2 = ai.workingColorSpace) {
    return this.r = t2, this.g = e2, this.b = n2, ai.toWorkingColorSpace(this, i2), this;
  }
  setHSL(t2, e2, n2, i2 = ai.workingColorSpace) {
    if (t2 = Xn(t2, 1), e2 = Wn(e2, 0, 1), n2 = Wn(n2, 0, 1), 0 === e2) this.r = this.g = this.b = n2;
    else {
      const i3 = n2 <= 0.5 ? n2 * (1 + e2) : n2 + e2 - n2 * e2, r2 = 2 * n2 - i3;
      this.r = Jr(r2, i3, t2 + 1 / 3), this.g = Jr(r2, i3, t2), this.b = Jr(r2, i3, t2 - 1 / 3);
    }
    return ai.toWorkingColorSpace(this, i2), this;
  }
  setStyle(t2, e2 = Je) {
    function n2(e3) {
      void 0 !== e3 && parseFloat(e3) < 1 && console.warn("THREE.Color: Alpha component of " + t2 + " will be ignored.");
    }
    let i2;
    if (i2 = /^(\w+)\(([^\)]*)\)/.exec(t2)) {
      let r2;
      const s2 = i2[1], a2 = i2[2];
      switch (s2) {
        case "rgb":
        case "rgba":
          if (r2 = /^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(a2)) return n2(r2[4]), this.setRGB(Math.min(255, parseInt(r2[1], 10)) / 255, Math.min(255, parseInt(r2[2], 10)) / 255, Math.min(255, parseInt(r2[3], 10)) / 255, e2);
          if (r2 = /^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(a2)) return n2(r2[4]), this.setRGB(Math.min(100, parseInt(r2[1], 10)) / 100, Math.min(100, parseInt(r2[2], 10)) / 100, Math.min(100, parseInt(r2[3], 10)) / 100, e2);
          break;
        case "hsl":
        case "hsla":
          if (r2 = /^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(a2)) return n2(r2[4]), this.setHSL(parseFloat(r2[1]) / 360, parseFloat(r2[2]) / 100, parseFloat(r2[3]) / 100, e2);
          break;
        default:
          console.warn("THREE.Color: Unknown color model " + t2);
      }
    } else if (i2 = /^\#([A-Fa-f\d]+)$/.exec(t2)) {
      const n3 = i2[1], r2 = n3.length;
      if (3 === r2) return this.setRGB(parseInt(n3.charAt(0), 16) / 15, parseInt(n3.charAt(1), 16) / 15, parseInt(n3.charAt(2), 16) / 15, e2);
      if (6 === r2) return this.setHex(parseInt(n3, 16), e2);
      console.warn("THREE.Color: Invalid hex color " + t2);
    } else if (t2 && t2.length > 0) return this.setColorName(t2, e2);
    return this;
  }
  setColorName(t2, e2 = Je) {
    const n2 = qr[t2.toLowerCase()];
    return void 0 !== n2 ? this.setHex(n2, e2) : console.warn("THREE.Color: Unknown color " + t2), this;
  }
  clone() {
    return new this.constructor(this.r, this.g, this.b);
  }
  copy(t2) {
    return this.r = t2.r, this.g = t2.g, this.b = t2.b, this;
  }
  copySRGBToLinear(t2) {
    return this.r = oi(t2.r), this.g = oi(t2.g), this.b = oi(t2.b), this;
  }
  copyLinearToSRGB(t2) {
    return this.r = li(t2.r), this.g = li(t2.g), this.b = li(t2.b), this;
  }
  convertSRGBToLinear() {
    return this.copySRGBToLinear(this), this;
  }
  convertLinearToSRGB() {
    return this.copyLinearToSRGB(this), this;
  }
  getHex(t2 = Je) {
    return ai.fromWorkingColorSpace($r.copy(this), t2), 65536 * Math.round(Wn(255 * $r.r, 0, 255)) + 256 * Math.round(Wn(255 * $r.g, 0, 255)) + Math.round(Wn(255 * $r.b, 0, 255));
  }
  getHexString(t2 = Je) {
    return ("000000" + this.getHex(t2).toString(16)).slice(-6);
  }
  getHSL(t2, e2 = ai.workingColorSpace) {
    ai.fromWorkingColorSpace($r.copy(this), e2);
    const n2 = $r.r, i2 = $r.g, r2 = $r.b, s2 = Math.max(n2, i2, r2), a2 = Math.min(n2, i2, r2);
    let o2, l2;
    const c2 = (a2 + s2) / 2;
    if (a2 === s2) o2 = 0, l2 = 0;
    else {
      const t3 = s2 - a2;
      switch (l2 = c2 <= 0.5 ? t3 / (s2 + a2) : t3 / (2 - s2 - a2), s2) {
        case n2:
          o2 = (i2 - r2) / t3 + (i2 < r2 ? 6 : 0);
          break;
        case i2:
          o2 = (r2 - n2) / t3 + 2;
          break;
        case r2:
          o2 = (n2 - i2) / t3 + 4;
      }
      o2 /= 6;
    }
    return t2.h = o2, t2.s = l2, t2.l = c2, t2;
  }
  getRGB(t2, e2 = ai.workingColorSpace) {
    return ai.fromWorkingColorSpace($r.copy(this), e2), t2.r = $r.r, t2.g = $r.g, t2.b = $r.b, t2;
  }
  getStyle(t2 = Je) {
    ai.fromWorkingColorSpace($r.copy(this), t2);
    const e2 = $r.r, n2 = $r.g, i2 = $r.b;
    return t2 !== Je ? `color(${t2} ${e2.toFixed(3)} ${n2.toFixed(3)} ${i2.toFixed(3)})` : `rgb(${Math.round(255 * e2)},${Math.round(255 * n2)},${Math.round(255 * i2)})`;
  }
  offsetHSL(t2, e2, n2) {
    return this.getHSL(Yr), this.setHSL(Yr.h + t2, Yr.s + e2, Yr.l + n2);
  }
  add(t2) {
    return this.r += t2.r, this.g += t2.g, this.b += t2.b, this;
  }
  addColors(t2, e2) {
    return this.r = t2.r + e2.r, this.g = t2.g + e2.g, this.b = t2.b + e2.b, this;
  }
  addScalar(t2) {
    return this.r += t2, this.g += t2, this.b += t2, this;
  }
  sub(t2) {
    return this.r = Math.max(0, this.r - t2.r), this.g = Math.max(0, this.g - t2.g), this.b = Math.max(0, this.b - t2.b), this;
  }
  multiply(t2) {
    return this.r *= t2.r, this.g *= t2.g, this.b *= t2.b, this;
  }
  multiplyScalar(t2) {
    return this.r *= t2, this.g *= t2, this.b *= t2, this;
  }
  lerp(t2, e2) {
    return this.r += (t2.r - this.r) * e2, this.g += (t2.g - this.g) * e2, this.b += (t2.b - this.b) * e2, this;
  }
  lerpColors(t2, e2, n2) {
    return this.r = t2.r + (e2.r - t2.r) * n2, this.g = t2.g + (e2.g - t2.g) * n2, this.b = t2.b + (e2.b - t2.b) * n2, this;
  }
  lerpHSL(t2, e2) {
    this.getHSL(Yr), t2.getHSL(Zr);
    const n2 = jn(Yr.h, Zr.h, e2), i2 = jn(Yr.s, Zr.s, e2), r2 = jn(Yr.l, Zr.l, e2);
    return this.setHSL(n2, i2, r2), this;
  }
  setFromVector3(t2) {
    return this.r = t2.x, this.g = t2.y, this.b = t2.z, this;
  }
  applyMatrix3(t2) {
    const e2 = this.r, n2 = this.g, i2 = this.b, r2 = t2.elements;
    return this.r = r2[0] * e2 + r2[3] * n2 + r2[6] * i2, this.g = r2[1] * e2 + r2[4] * n2 + r2[7] * i2, this.b = r2[2] * e2 + r2[5] * n2 + r2[8] * i2, this;
  }
  equals(t2) {
    return t2.r === this.r && t2.g === this.g && t2.b === this.b;
  }
  fromArray(t2, e2 = 0) {
    return this.r = t2[e2], this.g = t2[e2 + 1], this.b = t2[e2 + 2], this;
  }
  toArray(t2 = [], e2 = 0) {
    return t2[e2] = this.r, t2[e2 + 1] = this.g, t2[e2 + 2] = this.b, t2;
  }
  fromBufferAttribute(t2, e2) {
    return this.r = t2.getX(e2), this.g = t2.getY(e2), this.b = t2.getZ(e2), this;
  }
  toJSON() {
    return this.getHex();
  }
  *[Symbol.iterator]() {
    yield this.r, yield this.g, yield this.b;
  }
};
var $r = new Kr();
Kr.NAMES = qr;
var Qr = 0;
var ts = class extends Bn {
  static get type() {
    return "Material";
  }
  get type() {
    return this.constructor.type;
  }
  set type(t2) {
  }
  constructor() {
    super(), this.isMaterial = true, Object.defineProperty(this, "id", { value: Qr++ }), this.uuid = Gn(), this.name = "", this.blending = 1, this.side = 0, this.vertexColors = false, this.opacity = 1, this.transparent = false, this.alphaHash = false, this.blendSrc = C, this.blendDst = I, this.blendEquation = y, this.blendSrcAlpha = null, this.blendDstAlpha = null, this.blendEquationAlpha = null, this.blendColor = new Kr(0, 0, 0), this.blendAlpha = 0, this.depthFunc = 3, this.depthTest = true, this.depthWrite = true, this.stencilWriteMask = 255, this.stencilFunc = 519, this.stencilRef = 0, this.stencilFuncMask = 255, this.stencilFail = en, this.stencilZFail = en, this.stencilZPass = en, this.stencilWrite = false, this.clippingPlanes = null, this.clipIntersection = false, this.clipShadows = false, this.shadowSide = null, this.colorWrite = true, this.precision = null, this.polygonOffset = false, this.polygonOffsetFactor = 0, this.polygonOffsetUnits = 0, this.dithering = false, this.alphaToCoverage = false, this.premultipliedAlpha = false, this.forceSinglePass = false, this.visible = true, this.toneMapped = true, this.userData = {}, this.version = 0, this._alphaTest = 0;
  }
  get alphaTest() {
    return this._alphaTest;
  }
  set alphaTest(t2) {
    this._alphaTest > 0 != t2 > 0 && this.version++, this._alphaTest = t2;
  }
  onBeforeRender() {
  }
  onBeforeCompile() {
  }
  customProgramCacheKey() {
    return this.onBeforeCompile.toString();
  }
  setValues(t2) {
    if (void 0 !== t2) for (const e2 in t2) {
      const n2 = t2[e2];
      if (void 0 === n2) {
        console.warn(`THREE.Material: parameter '${e2}' has value of undefined.`);
        continue;
      }
      const i2 = this[e2];
      void 0 !== i2 ? i2 && i2.isColor ? i2.set(n2) : i2 && i2.isVector3 && n2 && n2.isVector3 ? i2.copy(n2) : this[e2] = n2 : console.warn(`THREE.Material: '${e2}' is not a property of THREE.${this.type}.`);
    }
  }
  toJSON(t2) {
    const e2 = void 0 === t2 || "string" == typeof t2;
    e2 && (t2 = { textures: {}, images: {} });
    const n2 = { metadata: { version: 4.6, type: "Material", generator: "Material.toJSON" } };
    function i2(t3) {
      const e3 = [];
      for (const n3 in t3) {
        const i3 = t3[n3];
        delete i3.metadata, e3.push(i3);
      }
      return e3;
    }
    if (n2.uuid = this.uuid, n2.type = this.type, "" !== this.name && (n2.name = this.name), this.color && this.color.isColor && (n2.color = this.color.getHex()), void 0 !== this.roughness && (n2.roughness = this.roughness), void 0 !== this.metalness && (n2.metalness = this.metalness), void 0 !== this.sheen && (n2.sheen = this.sheen), this.sheenColor && this.sheenColor.isColor && (n2.sheenColor = this.sheenColor.getHex()), void 0 !== this.sheenRoughness && (n2.sheenRoughness = this.sheenRoughness), this.emissive && this.emissive.isColor && (n2.emissive = this.emissive.getHex()), void 0 !== this.emissiveIntensity && 1 !== this.emissiveIntensity && (n2.emissiveIntensity = this.emissiveIntensity), this.specular && this.specular.isColor && (n2.specular = this.specular.getHex()), void 0 !== this.specularIntensity && (n2.specularIntensity = this.specularIntensity), this.specularColor && this.specularColor.isColor && (n2.specularColor = this.specularColor.getHex()), void 0 !== this.shininess && (n2.shininess = this.shininess), void 0 !== this.clearcoat && (n2.clearcoat = this.clearcoat), void 0 !== this.clearcoatRoughness && (n2.clearcoatRoughness = this.clearcoatRoughness), this.clearcoatMap && this.clearcoatMap.isTexture && (n2.clearcoatMap = this.clearcoatMap.toJSON(t2).uuid), this.clearcoatRoughnessMap && this.clearcoatRoughnessMap.isTexture && (n2.clearcoatRoughnessMap = this.clearcoatRoughnessMap.toJSON(t2).uuid), this.clearcoatNormalMap && this.clearcoatNormalMap.isTexture && (n2.clearcoatNormalMap = this.clearcoatNormalMap.toJSON(t2).uuid, n2.clearcoatNormalScale = this.clearcoatNormalScale.toArray()), void 0 !== this.dispersion && (n2.dispersion = this.dispersion), void 0 !== this.iridescence && (n2.iridescence = this.iridescence), void 0 !== this.iridescenceIOR && (n2.iridescenceIOR = this.iridescenceIOR), void 0 !== this.iridescenceThicknessRange && (n2.iridescenceThicknessRange = this.iridescenceThicknessRange), this.iridescenceMap && this.iridescenceMap.isTexture && (n2.iridescenceMap = this.iridescenceMap.toJSON(t2).uuid), this.iridescenceThicknessMap && this.iridescenceThicknessMap.isTexture && (n2.iridescenceThicknessMap = this.iridescenceThicknessMap.toJSON(t2).uuid), void 0 !== this.anisotropy && (n2.anisotropy = this.anisotropy), void 0 !== this.anisotropyRotation && (n2.anisotropyRotation = this.anisotropyRotation), this.anisotropyMap && this.anisotropyMap.isTexture && (n2.anisotropyMap = this.anisotropyMap.toJSON(t2).uuid), this.map && this.map.isTexture && (n2.map = this.map.toJSON(t2).uuid), this.matcap && this.matcap.isTexture && (n2.matcap = this.matcap.toJSON(t2).uuid), this.alphaMap && this.alphaMap.isTexture && (n2.alphaMap = this.alphaMap.toJSON(t2).uuid), this.lightMap && this.lightMap.isTexture && (n2.lightMap = this.lightMap.toJSON(t2).uuid, n2.lightMapIntensity = this.lightMapIntensity), this.aoMap && this.aoMap.isTexture && (n2.aoMap = this.aoMap.toJSON(t2).uuid, n2.aoMapIntensity = this.aoMapIntensity), this.bumpMap && this.bumpMap.isTexture && (n2.bumpMap = this.bumpMap.toJSON(t2).uuid, n2.bumpScale = this.bumpScale), this.normalMap && this.normalMap.isTexture && (n2.normalMap = this.normalMap.toJSON(t2).uuid, n2.normalMapType = this.normalMapType, n2.normalScale = this.normalScale.toArray()), this.displacementMap && this.displacementMap.isTexture && (n2.displacementMap = this.displacementMap.toJSON(t2).uuid, n2.displacementScale = this.displacementScale, n2.displacementBias = this.displacementBias), this.roughnessMap && this.roughnessMap.isTexture && (n2.roughnessMap = this.roughnessMap.toJSON(t2).uuid), this.metalnessMap && this.metalnessMap.isTexture && (n2.metalnessMap = this.metalnessMap.toJSON(t2).uuid), this.emissiveMap && this.emissiveMap.isTexture && (n2.emissiveMap = this.emissiveMap.toJSON(t2).uuid), this.specularMap && this.specularMap.isTexture && (n2.specularMap = this.specularMap.toJSON(t2).uuid), this.specularIntensityMap && this.specularIntensityMap.isTexture && (n2.specularIntensityMap = this.specularIntensityMap.toJSON(t2).uuid), this.specularColorMap && this.specularColorMap.isTexture && (n2.specularColorMap = this.specularColorMap.toJSON(t2).uuid), this.envMap && this.envMap.isTexture && (n2.envMap = this.envMap.toJSON(t2).uuid, void 0 !== this.combine && (n2.combine = this.combine)), void 0 !== this.envMapRotation && (n2.envMapRotation = this.envMapRotation.toArray()), void 0 !== this.envMapIntensity && (n2.envMapIntensity = this.envMapIntensity), void 0 !== this.reflectivity && (n2.reflectivity = this.reflectivity), void 0 !== this.refractionRatio && (n2.refractionRatio = this.refractionRatio), this.gradientMap && this.gradientMap.isTexture && (n2.gradientMap = this.gradientMap.toJSON(t2).uuid), void 0 !== this.transmission && (n2.transmission = this.transmission), this.transmissionMap && this.transmissionMap.isTexture && (n2.transmissionMap = this.transmissionMap.toJSON(t2).uuid), void 0 !== this.thickness && (n2.thickness = this.thickness), this.thicknessMap && this.thicknessMap.isTexture && (n2.thicknessMap = this.thicknessMap.toJSON(t2).uuid), void 0 !== this.attenuationDistance && this.attenuationDistance !== 1 / 0 && (n2.attenuationDistance = this.attenuationDistance), void 0 !== this.attenuationColor && (n2.attenuationColor = this.attenuationColor.getHex()), void 0 !== this.size && (n2.size = this.size), null !== this.shadowSide && (n2.shadowSide = this.shadowSide), void 0 !== this.sizeAttenuation && (n2.sizeAttenuation = this.sizeAttenuation), 1 !== this.blending && (n2.blending = this.blending), 0 !== this.side && (n2.side = this.side), true === this.vertexColors && (n2.vertexColors = true), this.opacity < 1 && (n2.opacity = this.opacity), true === this.transparent && (n2.transparent = true), this.blendSrc !== C && (n2.blendSrc = this.blendSrc), this.blendDst !== I && (n2.blendDst = this.blendDst), this.blendEquation !== y && (n2.blendEquation = this.blendEquation), null !== this.blendSrcAlpha && (n2.blendSrcAlpha = this.blendSrcAlpha), null !== this.blendDstAlpha && (n2.blendDstAlpha = this.blendDstAlpha), null !== this.blendEquationAlpha && (n2.blendEquationAlpha = this.blendEquationAlpha), this.blendColor && this.blendColor.isColor && (n2.blendColor = this.blendColor.getHex()), 0 !== this.blendAlpha && (n2.blendAlpha = this.blendAlpha), 3 !== this.depthFunc && (n2.depthFunc = this.depthFunc), false === this.depthTest && (n2.depthTest = this.depthTest), false === this.depthWrite && (n2.depthWrite = this.depthWrite), false === this.colorWrite && (n2.colorWrite = this.colorWrite), 255 !== this.stencilWriteMask && (n2.stencilWriteMask = this.stencilWriteMask), 519 !== this.stencilFunc && (n2.stencilFunc = this.stencilFunc), 0 !== this.stencilRef && (n2.stencilRef = this.stencilRef), 255 !== this.stencilFuncMask && (n2.stencilFuncMask = this.stencilFuncMask), this.stencilFail !== en && (n2.stencilFail = this.stencilFail), this.stencilZFail !== en && (n2.stencilZFail = this.stencilZFail), this.stencilZPass !== en && (n2.stencilZPass = this.stencilZPass), true === this.stencilWrite && (n2.stencilWrite = this.stencilWrite), void 0 !== this.rotation && 0 !== this.rotation && (n2.rotation = this.rotation), true === this.polygonOffset && (n2.polygonOffset = true), 0 !== this.polygonOffsetFactor && (n2.polygonOffsetFactor = this.polygonOffsetFactor), 0 !== this.polygonOffsetUnits && (n2.polygonOffsetUnits = this.polygonOffsetUnits), void 0 !== this.linewidth && 1 !== this.linewidth && (n2.linewidth = this.linewidth), void 0 !== this.dashSize && (n2.dashSize = this.dashSize), void 0 !== this.gapSize && (n2.gapSize = this.gapSize), void 0 !== this.scale && (n2.scale = this.scale), true === this.dithering && (n2.dithering = true), this.alphaTest > 0 && (n2.alphaTest = this.alphaTest), true === this.alphaHash && (n2.alphaHash = true), true === this.alphaToCoverage && (n2.alphaToCoverage = true), true === this.premultipliedAlpha && (n2.premultipliedAlpha = true), true === this.forceSinglePass && (n2.forceSinglePass = true), true === this.wireframe && (n2.wireframe = true), this.wireframeLinewidth > 1 && (n2.wireframeLinewidth = this.wireframeLinewidth), "round" !== this.wireframeLinecap && (n2.wireframeLinecap = this.wireframeLinecap), "round" !== this.wireframeLinejoin && (n2.wireframeLinejoin = this.wireframeLinejoin), true === this.flatShading && (n2.flatShading = true), false === this.visible && (n2.visible = false), false === this.toneMapped && (n2.toneMapped = false), false === this.fog && (n2.fog = false), Object.keys(this.userData).length > 0 && (n2.userData = this.userData), e2) {
      const e3 = i2(t2.textures), r2 = i2(t2.images);
      e3.length > 0 && (n2.textures = e3), r2.length > 0 && (n2.images = r2);
    }
    return n2;
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    this.name = t2.name, this.blending = t2.blending, this.side = t2.side, this.vertexColors = t2.vertexColors, this.opacity = t2.opacity, this.transparent = t2.transparent, this.blendSrc = t2.blendSrc, this.blendDst = t2.blendDst, this.blendEquation = t2.blendEquation, this.blendSrcAlpha = t2.blendSrcAlpha, this.blendDstAlpha = t2.blendDstAlpha, this.blendEquationAlpha = t2.blendEquationAlpha, this.blendColor.copy(t2.blendColor), this.blendAlpha = t2.blendAlpha, this.depthFunc = t2.depthFunc, this.depthTest = t2.depthTest, this.depthWrite = t2.depthWrite, this.stencilWriteMask = t2.stencilWriteMask, this.stencilFunc = t2.stencilFunc, this.stencilRef = t2.stencilRef, this.stencilFuncMask = t2.stencilFuncMask, this.stencilFail = t2.stencilFail, this.stencilZFail = t2.stencilZFail, this.stencilZPass = t2.stencilZPass, this.stencilWrite = t2.stencilWrite;
    const e2 = t2.clippingPlanes;
    let n2 = null;
    if (null !== e2) {
      const t3 = e2.length;
      n2 = new Array(t3);
      for (let i2 = 0; i2 !== t3; ++i2) n2[i2] = e2[i2].clone();
    }
    return this.clippingPlanes = n2, this.clipIntersection = t2.clipIntersection, this.clipShadows = t2.clipShadows, this.shadowSide = t2.shadowSide, this.colorWrite = t2.colorWrite, this.precision = t2.precision, this.polygonOffset = t2.polygonOffset, this.polygonOffsetFactor = t2.polygonOffsetFactor, this.polygonOffsetUnits = t2.polygonOffsetUnits, this.dithering = t2.dithering, this.alphaTest = t2.alphaTest, this.alphaHash = t2.alphaHash, this.alphaToCoverage = t2.alphaToCoverage, this.premultipliedAlpha = t2.premultipliedAlpha, this.forceSinglePass = t2.forceSinglePass, this.visible = t2.visible, this.toneMapped = t2.toneMapped, this.userData = JSON.parse(JSON.stringify(t2.userData)), this;
  }
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
  set needsUpdate(t2) {
    true === t2 && this.version++;
  }
  onBuild() {
    console.warn("Material: onBuild() has been removed.");
  }
};
var es = class extends ts {
  static get type() {
    return "MeshBasicMaterial";
  }
  constructor(t2) {
    super(), this.isMeshBasicMaterial = true, this.color = new Kr(16777215), this.map = null, this.lightMap = null, this.lightMapIntensity = 1, this.aoMap = null, this.aoMapIntensity = 1, this.specularMap = null, this.alphaMap = null, this.envMap = null, this.envMapRotation = new fr(), this.combine = 0, this.reflectivity = 1, this.refractionRatio = 0.98, this.wireframe = false, this.wireframeLinewidth = 1, this.wireframeLinecap = "round", this.wireframeLinejoin = "round", this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.map = t2.map, this.lightMap = t2.lightMap, this.lightMapIntensity = t2.lightMapIntensity, this.aoMap = t2.aoMap, this.aoMapIntensity = t2.aoMapIntensity, this.specularMap = t2.specularMap, this.alphaMap = t2.alphaMap, this.envMap = t2.envMap, this.envMapRotation.copy(t2.envMapRotation), this.combine = t2.combine, this.reflectivity = t2.reflectivity, this.refractionRatio = t2.refractionRatio, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.wireframeLinecap = t2.wireframeLinecap, this.wireframeLinejoin = t2.wireframeLinejoin, this.fog = t2.fog, this;
  }
};
var ns = is();
function is() {
  const t2 = new ArrayBuffer(4), e2 = new Float32Array(t2), n2 = new Uint32Array(t2), i2 = new Uint32Array(512), r2 = new Uint32Array(512);
  for (let t3 = 0; t3 < 256; ++t3) {
    const e3 = t3 - 127;
    e3 < -27 ? (i2[t3] = 0, i2[256 | t3] = 32768, r2[t3] = 24, r2[256 | t3] = 24) : e3 < -14 ? (i2[t3] = 1024 >> -e3 - 14, i2[256 | t3] = 1024 >> -e3 - 14 | 32768, r2[t3] = -e3 - 1, r2[256 | t3] = -e3 - 1) : e3 <= 15 ? (i2[t3] = e3 + 15 << 10, i2[256 | t3] = e3 + 15 << 10 | 32768, r2[t3] = 13, r2[256 | t3] = 13) : e3 < 128 ? (i2[t3] = 31744, i2[256 | t3] = 64512, r2[t3] = 24, r2[256 | t3] = 24) : (i2[t3] = 31744, i2[256 | t3] = 64512, r2[t3] = 13, r2[256 | t3] = 13);
  }
  const s2 = new Uint32Array(2048), a2 = new Uint32Array(64), o2 = new Uint32Array(64);
  for (let t3 = 1; t3 < 1024; ++t3) {
    let e3 = t3 << 13, n3 = 0;
    for (; !(8388608 & e3); ) e3 <<= 1, n3 -= 8388608;
    e3 &= -8388609, n3 += 947912704, s2[t3] = e3 | n3;
  }
  for (let t3 = 1024; t3 < 2048; ++t3) s2[t3] = 939524096 + (t3 - 1024 << 13);
  for (let t3 = 1; t3 < 31; ++t3) a2[t3] = t3 << 23;
  a2[31] = 1199570944, a2[32] = 2147483648;
  for (let t3 = 33; t3 < 63; ++t3) a2[t3] = 2147483648 + (t3 - 32 << 23);
  a2[63] = 3347054592;
  for (let t3 = 1; t3 < 64; ++t3) 32 !== t3 && (o2[t3] = 1024);
  return { floatView: e2, uint32View: n2, baseTable: i2, shiftTable: r2, mantissaTable: s2, exponentTable: a2, offsetTable: o2 };
}
function rs(t2) {
  Math.abs(t2) > 65504 && console.warn("THREE.DataUtils.toHalfFloat(): Value out of range."), t2 = Wn(t2, -65504, 65504), ns.floatView[0] = t2;
  const e2 = ns.uint32View[0], n2 = e2 >> 23 & 511;
  return ns.baseTable[n2] + ((8388607 & e2) >> ns.shiftTable[n2]);
}
function ss(t2) {
  const e2 = t2 >> 10;
  return ns.uint32View[0] = ns.mantissaTable[ns.offsetTable[e2] + (1023 & t2)] + ns.exponentTable[e2], ns.floatView[0];
}
var as = { toHalfFloat: rs, fromHalfFloat: ss };
var os = new Ci();
var ls = new Jn();
var cs = class {
  constructor(t2, e2, n2 = false) {
    if (Array.isArray(t2)) throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");
    this.isBufferAttribute = true, this.name = "", this.array = t2, this.itemSize = e2, this.count = void 0 !== t2 ? t2.length / e2 : 0, this.normalized = n2, this.usage = wn, this.updateRanges = [], this.gpuType = Lt, this.version = 0;
  }
  onUploadCallback() {
  }
  set needsUpdate(t2) {
    true === t2 && this.version++;
  }
  setUsage(t2) {
    return this.usage = t2, this;
  }
  addUpdateRange(t2, e2) {
    this.updateRanges.push({ start: t2, count: e2 });
  }
  clearUpdateRanges() {
    this.updateRanges.length = 0;
  }
  copy(t2) {
    return this.name = t2.name, this.array = new t2.array.constructor(t2.array), this.itemSize = t2.itemSize, this.count = t2.count, this.normalized = t2.normalized, this.usage = t2.usage, this.gpuType = t2.gpuType, this;
  }
  copyAt(t2, e2, n2) {
    t2 *= this.itemSize, n2 *= e2.itemSize;
    for (let i2 = 0, r2 = this.itemSize; i2 < r2; i2++) this.array[t2 + i2] = e2.array[n2 + i2];
    return this;
  }
  copyArray(t2) {
    return this.array.set(t2), this;
  }
  applyMatrix3(t2) {
    if (2 === this.itemSize) for (let e2 = 0, n2 = this.count; e2 < n2; e2++) ls.fromBufferAttribute(this, e2), ls.applyMatrix3(t2), this.setXY(e2, ls.x, ls.y);
    else if (3 === this.itemSize) for (let e2 = 0, n2 = this.count; e2 < n2; e2++) os.fromBufferAttribute(this, e2), os.applyMatrix3(t2), this.setXYZ(e2, os.x, os.y, os.z);
    return this;
  }
  applyMatrix4(t2) {
    for (let e2 = 0, n2 = this.count; e2 < n2; e2++) os.fromBufferAttribute(this, e2), os.applyMatrix4(t2), this.setXYZ(e2, os.x, os.y, os.z);
    return this;
  }
  applyNormalMatrix(t2) {
    for (let e2 = 0, n2 = this.count; e2 < n2; e2++) os.fromBufferAttribute(this, e2), os.applyNormalMatrix(t2), this.setXYZ(e2, os.x, os.y, os.z);
    return this;
  }
  transformDirection(t2) {
    for (let e2 = 0, n2 = this.count; e2 < n2; e2++) os.fromBufferAttribute(this, e2), os.transformDirection(t2), this.setXYZ(e2, os.x, os.y, os.z);
    return this;
  }
  set(t2, e2 = 0) {
    return this.array.set(t2, e2), this;
  }
  getComponent(t2, e2) {
    let n2 = this.array[t2 * this.itemSize + e2];
    return this.normalized && (n2 = qn(n2, this.array)), n2;
  }
  setComponent(t2, e2, n2) {
    return this.normalized && (n2 = Yn(n2, this.array)), this.array[t2 * this.itemSize + e2] = n2, this;
  }
  getX(t2) {
    let e2 = this.array[t2 * this.itemSize];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setX(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize] = e2, this;
  }
  getY(t2) {
    let e2 = this.array[t2 * this.itemSize + 1];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setY(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize + 1] = e2, this;
  }
  getZ(t2) {
    let e2 = this.array[t2 * this.itemSize + 2];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setZ(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize + 2] = e2, this;
  }
  getW(t2) {
    let e2 = this.array[t2 * this.itemSize + 3];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setW(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize + 3] = e2, this;
  }
  setXY(t2, e2, n2) {
    return t2 *= this.itemSize, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array)), this.array[t2 + 0] = e2, this.array[t2 + 1] = n2, this;
  }
  setXYZ(t2, e2, n2, i2) {
    return t2 *= this.itemSize, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array), i2 = Yn(i2, this.array)), this.array[t2 + 0] = e2, this.array[t2 + 1] = n2, this.array[t2 + 2] = i2, this;
  }
  setXYZW(t2, e2, n2, i2, r2) {
    return t2 *= this.itemSize, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array), i2 = Yn(i2, this.array), r2 = Yn(r2, this.array)), this.array[t2 + 0] = e2, this.array[t2 + 1] = n2, this.array[t2 + 2] = i2, this.array[t2 + 3] = r2, this;
  }
  onUpload(t2) {
    return this.onUploadCallback = t2, this;
  }
  clone() {
    return new this.constructor(this.array, this.itemSize).copy(this);
  }
  toJSON() {
    const t2 = { itemSize: this.itemSize, type: this.array.constructor.name, array: Array.from(this.array), normalized: this.normalized };
    return "" !== this.name && (t2.name = this.name), this.usage !== wn && (t2.usage = this.usage), t2;
  }
};
var hs = class extends cs {
  constructor(t2, e2, n2) {
    super(new Int8Array(t2), e2, n2);
  }
};
var us = class extends cs {
  constructor(t2, e2, n2) {
    super(new Uint8Array(t2), e2, n2);
  }
};
var ds = class extends cs {
  constructor(t2, e2, n2) {
    super(new Uint8ClampedArray(t2), e2, n2);
  }
};
var ps = class extends cs {
  constructor(t2, e2, n2) {
    super(new Int16Array(t2), e2, n2);
  }
};
var ms = class extends cs {
  constructor(t2, e2, n2) {
    super(new Uint16Array(t2), e2, n2);
  }
};
var fs = class extends cs {
  constructor(t2, e2, n2) {
    super(new Int32Array(t2), e2, n2);
  }
};
var gs = class extends cs {
  constructor(t2, e2, n2) {
    super(new Uint32Array(t2), e2, n2);
  }
};
var vs = class extends cs {
  constructor(t2, e2, n2) {
    super(new Uint16Array(t2), e2, n2), this.isFloat16BufferAttribute = true;
  }
  getX(t2) {
    let e2 = ss(this.array[t2 * this.itemSize]);
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setX(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize] = rs(e2), this;
  }
  getY(t2) {
    let e2 = ss(this.array[t2 * this.itemSize + 1]);
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setY(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize + 1] = rs(e2), this;
  }
  getZ(t2) {
    let e2 = ss(this.array[t2 * this.itemSize + 2]);
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setZ(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize + 2] = rs(e2), this;
  }
  getW(t2) {
    let e2 = ss(this.array[t2 * this.itemSize + 3]);
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setW(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.array[t2 * this.itemSize + 3] = rs(e2), this;
  }
  setXY(t2, e2, n2) {
    return t2 *= this.itemSize, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array)), this.array[t2 + 0] = rs(e2), this.array[t2 + 1] = rs(n2), this;
  }
  setXYZ(t2, e2, n2, i2) {
    return t2 *= this.itemSize, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array), i2 = Yn(i2, this.array)), this.array[t2 + 0] = rs(e2), this.array[t2 + 1] = rs(n2), this.array[t2 + 2] = rs(i2), this;
  }
  setXYZW(t2, e2, n2, i2, r2) {
    return t2 *= this.itemSize, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array), i2 = Yn(i2, this.array), r2 = Yn(r2, this.array)), this.array[t2 + 0] = rs(e2), this.array[t2 + 1] = rs(n2), this.array[t2 + 2] = rs(i2), this.array[t2 + 3] = rs(r2), this;
  }
};
var _s = class extends cs {
  constructor(t2, e2, n2) {
    super(new Float32Array(t2), e2, n2);
  }
};
var xs = 0;
var ys = new sr();
var Ms = new Lr();
var Ss = new Ci();
var bs = new Li();
var Ts = new Li();
var ws = new Ci();
var Es = class _Es extends Bn {
  constructor() {
    super(), this.isBufferGeometry = true, Object.defineProperty(this, "id", { value: xs++ }), this.uuid = Gn(), this.name = "", this.type = "BufferGeometry", this.index = null, this.indirect = null, this.attributes = {}, this.morphAttributes = {}, this.morphTargetsRelative = false, this.groups = [], this.boundingBox = null, this.boundingSphere = null, this.drawRange = { start: 0, count: 1 / 0 }, this.userData = {};
  }
  getIndex() {
    return this.index;
  }
  setIndex(t2) {
    return Array.isArray(t2) ? this.index = new (Qn(t2) ? gs : ms)(t2, 1) : this.index = t2, this;
  }
  setIndirect(t2) {
    return this.indirect = t2, this;
  }
  getIndirect() {
    return this.indirect;
  }
  getAttribute(t2) {
    return this.attributes[t2];
  }
  setAttribute(t2, e2) {
    return this.attributes[t2] = e2, this;
  }
  deleteAttribute(t2) {
    return delete this.attributes[t2], this;
  }
  hasAttribute(t2) {
    return void 0 !== this.attributes[t2];
  }
  addGroup(t2, e2, n2 = 0) {
    this.groups.push({ start: t2, count: e2, materialIndex: n2 });
  }
  clearGroups() {
    this.groups = [];
  }
  setDrawRange(t2, e2) {
    this.drawRange.start = t2, this.drawRange.count = e2;
  }
  applyMatrix4(t2) {
    const e2 = this.attributes.position;
    void 0 !== e2 && (e2.applyMatrix4(t2), e2.needsUpdate = true);
    const n2 = this.attributes.normal;
    if (void 0 !== n2) {
      const e3 = new Kn().getNormalMatrix(t2);
      n2.applyNormalMatrix(e3), n2.needsUpdate = true;
    }
    const i2 = this.attributes.tangent;
    return void 0 !== i2 && (i2.transformDirection(t2), i2.needsUpdate = true), null !== this.boundingBox && this.computeBoundingBox(), null !== this.boundingSphere && this.computeBoundingSphere(), this;
  }
  applyQuaternion(t2) {
    return ys.makeRotationFromQuaternion(t2), this.applyMatrix4(ys), this;
  }
  rotateX(t2) {
    return ys.makeRotationX(t2), this.applyMatrix4(ys), this;
  }
  rotateY(t2) {
    return ys.makeRotationY(t2), this.applyMatrix4(ys), this;
  }
  rotateZ(t2) {
    return ys.makeRotationZ(t2), this.applyMatrix4(ys), this;
  }
  translate(t2, e2, n2) {
    return ys.makeTranslation(t2, e2, n2), this.applyMatrix4(ys), this;
  }
  scale(t2, e2, n2) {
    return ys.makeScale(t2, e2, n2), this.applyMatrix4(ys), this;
  }
  lookAt(t2) {
    return Ms.lookAt(t2), Ms.updateMatrix(), this.applyMatrix4(Ms.matrix), this;
  }
  center() {
    return this.computeBoundingBox(), this.boundingBox.getCenter(Ss).negate(), this.translate(Ss.x, Ss.y, Ss.z), this;
  }
  setFromPoints(t2) {
    const e2 = this.getAttribute("position");
    if (void 0 === e2) {
      const e3 = [];
      for (let n2 = 0, i2 = t2.length; n2 < i2; n2++) {
        const i3 = t2[n2];
        e3.push(i3.x, i3.y, i3.z || 0);
      }
      this.setAttribute("position", new _s(e3, 3));
    } else {
      for (let n2 = 0, i2 = e2.count; n2 < i2; n2++) {
        const i3 = t2[n2];
        e2.setXYZ(n2, i3.x, i3.y, i3.z || 0);
      }
      t2.length > e2.count && console.warn("THREE.BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."), e2.needsUpdate = true;
    }
    return this;
  }
  computeBoundingBox() {
    null === this.boundingBox && (this.boundingBox = new Li());
    const t2 = this.attributes.position, e2 = this.morphAttributes.position;
    if (t2 && t2.isGLBufferAttribute) return console.error("THREE.BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.", this), void this.boundingBox.set(new Ci(-1 / 0, -1 / 0, -1 / 0), new Ci(1 / 0, 1 / 0, 1 / 0));
    if (void 0 !== t2) {
      if (this.boundingBox.setFromBufferAttribute(t2), e2) for (let t3 = 0, n2 = e2.length; t3 < n2; t3++) {
        const n3 = e2[t3];
        bs.setFromBufferAttribute(n3), this.morphTargetsRelative ? (ws.addVectors(this.boundingBox.min, bs.min), this.boundingBox.expandByPoint(ws), ws.addVectors(this.boundingBox.max, bs.max), this.boundingBox.expandByPoint(ws)) : (this.boundingBox.expandByPoint(bs.min), this.boundingBox.expandByPoint(bs.max));
      }
    } else this.boundingBox.makeEmpty();
    (isNaN(this.boundingBox.min.x) || isNaN(this.boundingBox.min.y) || isNaN(this.boundingBox.min.z)) && console.error('THREE.BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.', this);
  }
  computeBoundingSphere() {
    null === this.boundingSphere && (this.boundingSphere = new Ji());
    const t2 = this.attributes.position, e2 = this.morphAttributes.position;
    if (t2 && t2.isGLBufferAttribute) return console.error("THREE.BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.", this), void this.boundingSphere.set(new Ci(), 1 / 0);
    if (t2) {
      const n2 = this.boundingSphere.center;
      if (bs.setFromBufferAttribute(t2), e2) for (let t3 = 0, n3 = e2.length; t3 < n3; t3++) {
        const n4 = e2[t3];
        Ts.setFromBufferAttribute(n4), this.morphTargetsRelative ? (ws.addVectors(bs.min, Ts.min), bs.expandByPoint(ws), ws.addVectors(bs.max, Ts.max), bs.expandByPoint(ws)) : (bs.expandByPoint(Ts.min), bs.expandByPoint(Ts.max));
      }
      bs.getCenter(n2);
      let i2 = 0;
      for (let e3 = 0, r2 = t2.count; e3 < r2; e3++) ws.fromBufferAttribute(t2, e3), i2 = Math.max(i2, n2.distanceToSquared(ws));
      if (e2) for (let r2 = 0, s2 = e2.length; r2 < s2; r2++) {
        const s3 = e2[r2], a2 = this.morphTargetsRelative;
        for (let e3 = 0, r3 = s3.count; e3 < r3; e3++) ws.fromBufferAttribute(s3, e3), a2 && (Ss.fromBufferAttribute(t2, e3), ws.add(Ss)), i2 = Math.max(i2, n2.distanceToSquared(ws));
      }
      this.boundingSphere.radius = Math.sqrt(i2), isNaN(this.boundingSphere.radius) && console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.', this);
    }
  }
  computeTangents() {
    const t2 = this.index, e2 = this.attributes;
    if (null === t2 || void 0 === e2.position || void 0 === e2.normal || void 0 === e2.uv) return void console.error("THREE.BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");
    const n2 = e2.position, i2 = e2.normal, r2 = e2.uv;
    false === this.hasAttribute("tangent") && this.setAttribute("tangent", new cs(new Float32Array(4 * n2.count), 4));
    const s2 = this.getAttribute("tangent"), a2 = [], o2 = [];
    for (let t3 = 0; t3 < n2.count; t3++) a2[t3] = new Ci(), o2[t3] = new Ci();
    const l2 = new Ci(), c2 = new Ci(), h2 = new Ci(), u2 = new Jn(), d2 = new Jn(), p2 = new Jn(), m2 = new Ci(), f2 = new Ci();
    function g2(t3, e3, i3) {
      l2.fromBufferAttribute(n2, t3), c2.fromBufferAttribute(n2, e3), h2.fromBufferAttribute(n2, i3), u2.fromBufferAttribute(r2, t3), d2.fromBufferAttribute(r2, e3), p2.fromBufferAttribute(r2, i3), c2.sub(l2), h2.sub(l2), d2.sub(u2), p2.sub(u2);
      const s3 = 1 / (d2.x * p2.y - p2.x * d2.y);
      isFinite(s3) && (m2.copy(c2).multiplyScalar(p2.y).addScaledVector(h2, -d2.y).multiplyScalar(s3), f2.copy(h2).multiplyScalar(d2.x).addScaledVector(c2, -p2.x).multiplyScalar(s3), a2[t3].add(m2), a2[e3].add(m2), a2[i3].add(m2), o2[t3].add(f2), o2[e3].add(f2), o2[i3].add(f2));
    }
    let v2 = this.groups;
    0 === v2.length && (v2 = [{ start: 0, count: t2.count }]);
    for (let e3 = 0, n3 = v2.length; e3 < n3; ++e3) {
      const n4 = v2[e3], i3 = n4.start;
      for (let e4 = i3, r3 = i3 + n4.count; e4 < r3; e4 += 3) g2(t2.getX(e4 + 0), t2.getX(e4 + 1), t2.getX(e4 + 2));
    }
    const _2 = new Ci(), x2 = new Ci(), y2 = new Ci(), M2 = new Ci();
    function S2(t3) {
      y2.fromBufferAttribute(i2, t3), M2.copy(y2);
      const e3 = a2[t3];
      _2.copy(e3), _2.sub(y2.multiplyScalar(y2.dot(e3))).normalize(), x2.crossVectors(M2, e3);
      const n3 = x2.dot(o2[t3]) < 0 ? -1 : 1;
      s2.setXYZW(t3, _2.x, _2.y, _2.z, n3);
    }
    for (let e3 = 0, n3 = v2.length; e3 < n3; ++e3) {
      const n4 = v2[e3], i3 = n4.start;
      for (let e4 = i3, r3 = i3 + n4.count; e4 < r3; e4 += 3) S2(t2.getX(e4 + 0)), S2(t2.getX(e4 + 1)), S2(t2.getX(e4 + 2));
    }
  }
  computeVertexNormals() {
    const t2 = this.index, e2 = this.getAttribute("position");
    if (void 0 !== e2) {
      let n2 = this.getAttribute("normal");
      if (void 0 === n2) n2 = new cs(new Float32Array(3 * e2.count), 3), this.setAttribute("normal", n2);
      else for (let t3 = 0, e3 = n2.count; t3 < e3; t3++) n2.setXYZ(t3, 0, 0, 0);
      const i2 = new Ci(), r2 = new Ci(), s2 = new Ci(), a2 = new Ci(), o2 = new Ci(), l2 = new Ci(), c2 = new Ci(), h2 = new Ci();
      if (t2) for (let u2 = 0, d2 = t2.count; u2 < d2; u2 += 3) {
        const d3 = t2.getX(u2 + 0), p2 = t2.getX(u2 + 1), m2 = t2.getX(u2 + 2);
        i2.fromBufferAttribute(e2, d3), r2.fromBufferAttribute(e2, p2), s2.fromBufferAttribute(e2, m2), c2.subVectors(s2, r2), h2.subVectors(i2, r2), c2.cross(h2), a2.fromBufferAttribute(n2, d3), o2.fromBufferAttribute(n2, p2), l2.fromBufferAttribute(n2, m2), a2.add(c2), o2.add(c2), l2.add(c2), n2.setXYZ(d3, a2.x, a2.y, a2.z), n2.setXYZ(p2, o2.x, o2.y, o2.z), n2.setXYZ(m2, l2.x, l2.y, l2.z);
      }
      else for (let t3 = 0, a3 = e2.count; t3 < a3; t3 += 3) i2.fromBufferAttribute(e2, t3 + 0), r2.fromBufferAttribute(e2, t3 + 1), s2.fromBufferAttribute(e2, t3 + 2), c2.subVectors(s2, r2), h2.subVectors(i2, r2), c2.cross(h2), n2.setXYZ(t3 + 0, c2.x, c2.y, c2.z), n2.setXYZ(t3 + 1, c2.x, c2.y, c2.z), n2.setXYZ(t3 + 2, c2.x, c2.y, c2.z);
      this.normalizeNormals(), n2.needsUpdate = true;
    }
  }
  normalizeNormals() {
    const t2 = this.attributes.normal;
    for (let e2 = 0, n2 = t2.count; e2 < n2; e2++) ws.fromBufferAttribute(t2, e2), ws.normalize(), t2.setXYZ(e2, ws.x, ws.y, ws.z);
  }
  toNonIndexed() {
    function t2(t3, e3) {
      const n3 = t3.array, i3 = t3.itemSize, r3 = t3.normalized, s3 = new n3.constructor(e3.length * i3);
      let a2 = 0, o2 = 0;
      for (let r4 = 0, l2 = e3.length; r4 < l2; r4++) {
        a2 = t3.isInterleavedBufferAttribute ? e3[r4] * t3.data.stride + t3.offset : e3[r4] * i3;
        for (let t4 = 0; t4 < i3; t4++) s3[o2++] = n3[a2++];
      }
      return new cs(s3, i3, r3);
    }
    if (null === this.index) return console.warn("THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."), this;
    const e2 = new _Es(), n2 = this.index.array, i2 = this.attributes;
    for (const r3 in i2) {
      const s3 = t2(i2[r3], n2);
      e2.setAttribute(r3, s3);
    }
    const r2 = this.morphAttributes;
    for (const i3 in r2) {
      const s3 = [], a2 = r2[i3];
      for (let e3 = 0, i4 = a2.length; e3 < i4; e3++) {
        const i5 = t2(a2[e3], n2);
        s3.push(i5);
      }
      e2.morphAttributes[i3] = s3;
    }
    e2.morphTargetsRelative = this.morphTargetsRelative;
    const s2 = this.groups;
    for (let t3 = 0, n3 = s2.length; t3 < n3; t3++) {
      const n4 = s2[t3];
      e2.addGroup(n4.start, n4.count, n4.materialIndex);
    }
    return e2;
  }
  toJSON() {
    const t2 = { metadata: { version: 4.6, type: "BufferGeometry", generator: "BufferGeometry.toJSON" } };
    if (t2.uuid = this.uuid, t2.type = this.type, "" !== this.name && (t2.name = this.name), Object.keys(this.userData).length > 0 && (t2.userData = this.userData), void 0 !== this.parameters) {
      const e3 = this.parameters;
      for (const n3 in e3) void 0 !== e3[n3] && (t2[n3] = e3[n3]);
      return t2;
    }
    t2.data = { attributes: {} };
    const e2 = this.index;
    null !== e2 && (t2.data.index = { type: e2.array.constructor.name, array: Array.prototype.slice.call(e2.array) });
    const n2 = this.attributes;
    for (const e3 in n2) {
      const i3 = n2[e3];
      t2.data.attributes[e3] = i3.toJSON(t2.data);
    }
    const i2 = {};
    let r2 = false;
    for (const e3 in this.morphAttributes) {
      const n3 = this.morphAttributes[e3], s3 = [];
      for (let e4 = 0, i3 = n3.length; e4 < i3; e4++) {
        const i4 = n3[e4];
        s3.push(i4.toJSON(t2.data));
      }
      s3.length > 0 && (i2[e3] = s3, r2 = true);
    }
    r2 && (t2.data.morphAttributes = i2, t2.data.morphTargetsRelative = this.morphTargetsRelative);
    const s2 = this.groups;
    s2.length > 0 && (t2.data.groups = JSON.parse(JSON.stringify(s2)));
    const a2 = this.boundingSphere;
    return null !== a2 && (t2.data.boundingSphere = { center: a2.center.toArray(), radius: a2.radius }), t2;
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    this.index = null, this.attributes = {}, this.morphAttributes = {}, this.groups = [], this.boundingBox = null, this.boundingSphere = null;
    const e2 = {};
    this.name = t2.name;
    const n2 = t2.index;
    null !== n2 && this.setIndex(n2.clone(e2));
    const i2 = t2.attributes;
    for (const t3 in i2) {
      const n3 = i2[t3];
      this.setAttribute(t3, n3.clone(e2));
    }
    const r2 = t2.morphAttributes;
    for (const t3 in r2) {
      const n3 = [], i3 = r2[t3];
      for (let t4 = 0, r3 = i3.length; t4 < r3; t4++) n3.push(i3[t4].clone(e2));
      this.morphAttributes[t3] = n3;
    }
    this.morphTargetsRelative = t2.morphTargetsRelative;
    const s2 = t2.groups;
    for (let t3 = 0, e3 = s2.length; t3 < e3; t3++) {
      const e4 = s2[t3];
      this.addGroup(e4.start, e4.count, e4.materialIndex);
    }
    const a2 = t2.boundingBox;
    null !== a2 && (this.boundingBox = a2.clone());
    const o2 = t2.boundingSphere;
    return null !== o2 && (this.boundingSphere = o2.clone()), this.drawRange.start = t2.drawRange.start, this.drawRange.count = t2.drawRange.count, this.userData = t2.userData, this;
  }
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
};
var As = new sr();
var Rs = new rr();
var Cs = new Ji();
var Is = new Ci();
var Ps = new Ci();
var Ls = new Ci();
var Us = new Ci();
var Ds = new Ci();
var Ns = new Ci();
var Os = new Ci();
var Fs = new Ci();
var Bs = class extends Lr {
  constructor(t2 = new Es(), e2 = new es()) {
    super(), this.isMesh = true, this.type = "Mesh", this.geometry = t2, this.material = e2, this.updateMorphTargets();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), void 0 !== t2.morphTargetInfluences && (this.morphTargetInfluences = t2.morphTargetInfluences.slice()), void 0 !== t2.morphTargetDictionary && (this.morphTargetDictionary = Object.assign({}, t2.morphTargetDictionary)), this.material = Array.isArray(t2.material) ? t2.material.slice() : t2.material, this.geometry = t2.geometry, this;
  }
  updateMorphTargets() {
    const t2 = this.geometry.morphAttributes, e2 = Object.keys(t2);
    if (e2.length > 0) {
      const n2 = t2[e2[0]];
      if (void 0 !== n2) {
        this.morphTargetInfluences = [], this.morphTargetDictionary = {};
        for (let t3 = 0, e3 = n2.length; t3 < e3; t3++) {
          const e4 = n2[t3].name || String(t3);
          this.morphTargetInfluences.push(0), this.morphTargetDictionary[e4] = t3;
        }
      }
    }
  }
  getVertexPosition(t2, e2) {
    const n2 = this.geometry, i2 = n2.attributes.position, r2 = n2.morphAttributes.position, s2 = n2.morphTargetsRelative;
    e2.fromBufferAttribute(i2, t2);
    const a2 = this.morphTargetInfluences;
    if (r2 && a2) {
      Ns.set(0, 0, 0);
      for (let n3 = 0, i3 = r2.length; n3 < i3; n3++) {
        const i4 = a2[n3], o2 = r2[n3];
        0 !== i4 && (Ds.fromBufferAttribute(o2, t2), s2 ? Ns.addScaledVector(Ds, i4) : Ns.addScaledVector(Ds.sub(e2), i4));
      }
      e2.add(Ns);
    }
    return e2;
  }
  raycast(t2, e2) {
    const n2 = this.geometry, i2 = this.material, r2 = this.matrixWorld;
    if (void 0 !== i2) {
      if (null === n2.boundingSphere && n2.computeBoundingSphere(), Cs.copy(n2.boundingSphere), Cs.applyMatrix4(r2), Rs.copy(t2.ray).recast(t2.near), false === Cs.containsPoint(Rs.origin)) {
        if (null === Rs.intersectSphere(Cs, Is)) return;
        if (Rs.origin.distanceToSquared(Is) > (t2.far - t2.near) ** 2) return;
      }
      As.copy(r2).invert(), Rs.copy(t2.ray).applyMatrix4(As), null !== n2.boundingBox && false === Rs.intersectsBox(n2.boundingBox) || this._computeIntersections(t2, e2, Rs);
    }
  }
  _computeIntersections(t2, e2, n2) {
    let i2;
    const r2 = this.geometry, s2 = this.material, a2 = r2.index, o2 = r2.attributes.position, l2 = r2.attributes.uv, c2 = r2.attributes.uv1, h2 = r2.attributes.normal, u2 = r2.groups, d2 = r2.drawRange;
    if (null !== a2) if (Array.isArray(s2)) for (let r3 = 0, o3 = u2.length; r3 < o3; r3++) {
      const o4 = u2[r3], p2 = s2[o4.materialIndex];
      for (let r4 = Math.max(o4.start, d2.start), s3 = Math.min(a2.count, Math.min(o4.start + o4.count, d2.start + d2.count)); r4 < s3; r4 += 3) {
        i2 = zs(this, p2, t2, n2, l2, c2, h2, a2.getX(r4), a2.getX(r4 + 1), a2.getX(r4 + 2)), i2 && (i2.faceIndex = Math.floor(r4 / 3), i2.face.materialIndex = o4.materialIndex, e2.push(i2));
      }
    }
    else {
      for (let r3 = Math.max(0, d2.start), o3 = Math.min(a2.count, d2.start + d2.count); r3 < o3; r3 += 3) {
        i2 = zs(this, s2, t2, n2, l2, c2, h2, a2.getX(r3), a2.getX(r3 + 1), a2.getX(r3 + 2)), i2 && (i2.faceIndex = Math.floor(r3 / 3), e2.push(i2));
      }
    }
    else if (void 0 !== o2) if (Array.isArray(s2)) for (let r3 = 0, a3 = u2.length; r3 < a3; r3++) {
      const a4 = u2[r3], p2 = s2[a4.materialIndex];
      for (let r4 = Math.max(a4.start, d2.start), s3 = Math.min(o2.count, Math.min(a4.start + a4.count, d2.start + d2.count)); r4 < s3; r4 += 3) {
        i2 = zs(this, p2, t2, n2, l2, c2, h2, r4, r4 + 1, r4 + 2), i2 && (i2.faceIndex = Math.floor(r4 / 3), i2.face.materialIndex = a4.materialIndex, e2.push(i2));
      }
    }
    else {
      for (let r3 = Math.max(0, d2.start), a3 = Math.min(o2.count, d2.start + d2.count); r3 < a3; r3 += 3) {
        i2 = zs(this, s2, t2, n2, l2, c2, h2, r3, r3 + 1, r3 + 2), i2 && (i2.faceIndex = Math.floor(r3 / 3), e2.push(i2));
      }
    }
  }
};
function zs(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2) {
  t2.getVertexPosition(o2, Ps), t2.getVertexPosition(l2, Ls), t2.getVertexPosition(c2, Us);
  const h2 = function(t3, e3, n3, i3, r3, s3, a3, o3) {
    let l3;
    if (l3 = 1 === e3.side ? i3.intersectTriangle(a3, s3, r3, true, o3) : i3.intersectTriangle(r3, s3, a3, 0 === e3.side, o3), null === l3) return null;
    Fs.copy(o3), Fs.applyMatrix4(t3.matrixWorld);
    const c3 = n3.ray.origin.distanceTo(Fs);
    return c3 < n3.near || c3 > n3.far ? null : { distance: c3, point: Fs.clone(), object: t3 };
  }(t2, e2, n2, i2, Ps, Ls, Us, Os);
  if (h2) {
    const t3 = new Ci();
    jr.getBarycoord(Os, Ps, Ls, Us, t3), r2 && (h2.uv = jr.getInterpolatedAttribute(r2, o2, l2, c2, t3, new Jn())), s2 && (h2.uv1 = jr.getInterpolatedAttribute(s2, o2, l2, c2, t3, new Jn())), a2 && (h2.normal = jr.getInterpolatedAttribute(a2, o2, l2, c2, t3, new Ci()), h2.normal.dot(i2.direction) > 0 && h2.normal.multiplyScalar(-1));
    const e3 = { a: o2, b: l2, c: c2, normal: new Ci(), materialIndex: 0 };
    jr.getNormal(Ps, Ls, Us, e3.normal), h2.face = e3, h2.barycoord = t3;
  }
  return h2;
}
var ks = class _ks extends Es {
  constructor(t2 = 1, e2 = 1, n2 = 1, i2 = 1, r2 = 1, s2 = 1) {
    super(), this.type = "BoxGeometry", this.parameters = { width: t2, height: e2, depth: n2, widthSegments: i2, heightSegments: r2, depthSegments: s2 };
    const a2 = this;
    i2 = Math.floor(i2), r2 = Math.floor(r2), s2 = Math.floor(s2);
    const o2 = [], l2 = [], c2 = [], h2 = [];
    let u2 = 0, d2 = 0;
    function p2(t3, e3, n3, i3, r3, s3, p3, m2, f2, g2, v2) {
      const _2 = s3 / f2, x2 = p3 / g2, y2 = s3 / 2, M2 = p3 / 2, S2 = m2 / 2, b2 = f2 + 1, T2 = g2 + 1;
      let w2 = 0, E2 = 0;
      const A2 = new Ci();
      for (let s4 = 0; s4 < T2; s4++) {
        const a3 = s4 * x2 - M2;
        for (let o3 = 0; o3 < b2; o3++) {
          const u3 = o3 * _2 - y2;
          A2[t3] = u3 * i3, A2[e3] = a3 * r3, A2[n3] = S2, l2.push(A2.x, A2.y, A2.z), A2[t3] = 0, A2[e3] = 0, A2[n3] = m2 > 0 ? 1 : -1, c2.push(A2.x, A2.y, A2.z), h2.push(o3 / f2), h2.push(1 - s4 / g2), w2 += 1;
        }
      }
      for (let t4 = 0; t4 < g2; t4++) for (let e4 = 0; e4 < f2; e4++) {
        const n4 = u2 + e4 + b2 * t4, i4 = u2 + e4 + b2 * (t4 + 1), r4 = u2 + (e4 + 1) + b2 * (t4 + 1), s4 = u2 + (e4 + 1) + b2 * t4;
        o2.push(n4, i4, s4), o2.push(i4, r4, s4), E2 += 6;
      }
      a2.addGroup(d2, E2, v2), d2 += E2, u2 += w2;
    }
    p2("z", "y", "x", -1, -1, n2, e2, t2, s2, r2, 0), p2("z", "y", "x", 1, -1, n2, e2, -t2, s2, r2, 1), p2("x", "z", "y", 1, 1, t2, n2, e2, i2, s2, 2), p2("x", "z", "y", 1, -1, t2, n2, -e2, i2, s2, 3), p2("x", "y", "z", 1, -1, t2, e2, n2, i2, r2, 4), p2("x", "y", "z", -1, -1, t2, e2, -n2, i2, r2, 5), this.setIndex(o2), this.setAttribute("position", new _s(l2, 3)), this.setAttribute("normal", new _s(c2, 3)), this.setAttribute("uv", new _s(h2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _ks(t2.width, t2.height, t2.depth, t2.widthSegments, t2.heightSegments, t2.depthSegments);
  }
};
function Vs(t2) {
  const e2 = {};
  for (const n2 in t2) {
    e2[n2] = {};
    for (const i2 in t2[n2]) {
      const r2 = t2[n2][i2];
      r2 && (r2.isColor || r2.isMatrix3 || r2.isMatrix4 || r2.isVector2 || r2.isVector3 || r2.isVector4 || r2.isTexture || r2.isQuaternion) ? r2.isRenderTargetTexture ? (console.warn("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."), e2[n2][i2] = null) : e2[n2][i2] = r2.clone() : Array.isArray(r2) ? e2[n2][i2] = r2.slice() : e2[n2][i2] = r2;
    }
  }
  return e2;
}
function Hs(t2) {
  const e2 = {};
  for (let n2 = 0; n2 < t2.length; n2++) {
    const i2 = Vs(t2[n2]);
    for (const t3 in i2) e2[t3] = i2[t3];
  }
  return e2;
}
function Gs(t2) {
  const e2 = t2.getRenderTarget();
  return null === e2 ? t2.outputColorSpace : true === e2.isXRRenderTarget ? e2.texture.colorSpace : ai.workingColorSpace;
}
var Ws = { clone: Vs, merge: Hs };
var Xs = class extends ts {
  static get type() {
    return "ShaderMaterial";
  }
  constructor(t2) {
    super(), this.isShaderMaterial = true, this.defines = {}, this.uniforms = {}, this.uniformsGroups = [], this.vertexShader = "void main() {\n	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n}", this.fragmentShader = "void main() {\n	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );\n}", this.linewidth = 1, this.wireframe = false, this.wireframeLinewidth = 1, this.fog = false, this.lights = false, this.clipping = false, this.forceSinglePass = true, this.extensions = { clipCullDistance: false, multiDraw: false }, this.defaultAttributeValues = { color: [1, 1, 1], uv: [0, 0], uv1: [0, 0] }, this.index0AttributeName = void 0, this.uniformsNeedUpdate = false, this.glslVersion = null, void 0 !== t2 && this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.fragmentShader = t2.fragmentShader, this.vertexShader = t2.vertexShader, this.uniforms = Vs(t2.uniforms), this.uniformsGroups = function(t3) {
      const e2 = [];
      for (let n2 = 0; n2 < t3.length; n2++) e2.push(t3[n2].clone());
      return e2;
    }(t2.uniformsGroups), this.defines = Object.assign({}, t2.defines), this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.fog = t2.fog, this.lights = t2.lights, this.clipping = t2.clipping, this.extensions = Object.assign({}, t2.extensions), this.glslVersion = t2.glslVersion, this;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    e2.glslVersion = this.glslVersion, e2.uniforms = {};
    for (const n3 in this.uniforms) {
      const i2 = this.uniforms[n3].value;
      i2 && i2.isTexture ? e2.uniforms[n3] = { type: "t", value: i2.toJSON(t2).uuid } : i2 && i2.isColor ? e2.uniforms[n3] = { type: "c", value: i2.getHex() } : i2 && i2.isVector2 ? e2.uniforms[n3] = { type: "v2", value: i2.toArray() } : i2 && i2.isVector3 ? e2.uniforms[n3] = { type: "v3", value: i2.toArray() } : i2 && i2.isVector4 ? e2.uniforms[n3] = { type: "v4", value: i2.toArray() } : i2 && i2.isMatrix3 ? e2.uniforms[n3] = { type: "m3", value: i2.toArray() } : i2 && i2.isMatrix4 ? e2.uniforms[n3] = { type: "m4", value: i2.toArray() } : e2.uniforms[n3] = { value: i2 };
    }
    Object.keys(this.defines).length > 0 && (e2.defines = this.defines), e2.vertexShader = this.vertexShader, e2.fragmentShader = this.fragmentShader, e2.lights = this.lights, e2.clipping = this.clipping;
    const n2 = {};
    for (const t3 in this.extensions) true === this.extensions[t3] && (n2[t3] = true);
    return Object.keys(n2).length > 0 && (e2.extensions = n2), e2;
  }
};
var js = class extends Lr {
  constructor() {
    super(), this.isCamera = true, this.type = "Camera", this.matrixWorldInverse = new sr(), this.projectionMatrix = new sr(), this.projectionMatrixInverse = new sr(), this.coordinateSystem = On;
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.matrixWorldInverse.copy(t2.matrixWorldInverse), this.projectionMatrix.copy(t2.projectionMatrix), this.projectionMatrixInverse.copy(t2.projectionMatrixInverse), this.coordinateSystem = t2.coordinateSystem, this;
  }
  getWorldDirection(t2) {
    return super.getWorldDirection(t2).negate();
  }
  updateMatrixWorld(t2) {
    super.updateMatrixWorld(t2), this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
  updateWorldMatrix(t2, e2) {
    super.updateWorldMatrix(t2, e2), this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var qs = new Ci();
var Ys = new Jn();
var Zs = new Jn();
var Js = class extends js {
  constructor(t2 = 50, e2 = 1, n2 = 0.1, i2 = 2e3) {
    super(), this.isPerspectiveCamera = true, this.type = "PerspectiveCamera", this.fov = t2, this.zoom = 1, this.near = n2, this.far = i2, this.focus = 10, this.aspect = e2, this.view = null, this.filmGauge = 35, this.filmOffset = 0, this.updateProjectionMatrix();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.fov = t2.fov, this.zoom = t2.zoom, this.near = t2.near, this.far = t2.far, this.focus = t2.focus, this.aspect = t2.aspect, this.view = null === t2.view ? null : Object.assign({}, t2.view), this.filmGauge = t2.filmGauge, this.filmOffset = t2.filmOffset, this;
  }
  setFocalLength(t2) {
    const e2 = 0.5 * this.getFilmHeight() / t2;
    this.fov = 2 * Hn * Math.atan(e2), this.updateProjectionMatrix();
  }
  getFocalLength() {
    const t2 = Math.tan(0.5 * Vn * this.fov);
    return 0.5 * this.getFilmHeight() / t2;
  }
  getEffectiveFOV() {
    return 2 * Hn * Math.atan(Math.tan(0.5 * Vn * this.fov) / this.zoom);
  }
  getFilmWidth() {
    return this.filmGauge * Math.min(this.aspect, 1);
  }
  getFilmHeight() {
    return this.filmGauge / Math.max(this.aspect, 1);
  }
  getViewBounds(t2, e2, n2) {
    qs.set(-1, -1, 0.5).applyMatrix4(this.projectionMatrixInverse), e2.set(qs.x, qs.y).multiplyScalar(-t2 / qs.z), qs.set(1, 1, 0.5).applyMatrix4(this.projectionMatrixInverse), n2.set(qs.x, qs.y).multiplyScalar(-t2 / qs.z);
  }
  getViewSize(t2, e2) {
    return this.getViewBounds(t2, Ys, Zs), e2.subVectors(Zs, Ys);
  }
  setViewOffset(t2, e2, n2, i2, r2, s2) {
    this.aspect = t2 / e2, null === this.view && (this.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 }), this.view.enabled = true, this.view.fullWidth = t2, this.view.fullHeight = e2, this.view.offsetX = n2, this.view.offsetY = i2, this.view.width = r2, this.view.height = s2, this.updateProjectionMatrix();
  }
  clearViewOffset() {
    null !== this.view && (this.view.enabled = false), this.updateProjectionMatrix();
  }
  updateProjectionMatrix() {
    const t2 = this.near;
    let e2 = t2 * Math.tan(0.5 * Vn * this.fov) / this.zoom, n2 = 2 * e2, i2 = this.aspect * n2, r2 = -0.5 * i2;
    const s2 = this.view;
    if (null !== this.view && this.view.enabled) {
      const t3 = s2.fullWidth, a3 = s2.fullHeight;
      r2 += s2.offsetX * i2 / t3, e2 -= s2.offsetY * n2 / a3, i2 *= s2.width / t3, n2 *= s2.height / a3;
    }
    const a2 = this.filmOffset;
    0 !== a2 && (r2 += t2 * a2 / this.getFilmWidth()), this.projectionMatrix.makePerspective(r2, r2 + i2, e2, e2 - n2, t2, this.far, this.coordinateSystem), this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return e2.object.fov = this.fov, e2.object.zoom = this.zoom, e2.object.near = this.near, e2.object.far = this.far, e2.object.focus = this.focus, e2.object.aspect = this.aspect, null !== this.view && (e2.object.view = Object.assign({}, this.view)), e2.object.filmGauge = this.filmGauge, e2.object.filmOffset = this.filmOffset, e2;
  }
};
var Ks = -90;
var $s = class extends Lr {
  constructor(t2, e2, n2) {
    super(), this.type = "CubeCamera", this.renderTarget = n2, this.coordinateSystem = null, this.activeMipmapLevel = 0;
    const i2 = new Js(Ks, 1, t2, e2);
    i2.layers = this.layers, this.add(i2);
    const r2 = new Js(Ks, 1, t2, e2);
    r2.layers = this.layers, this.add(r2);
    const s2 = new Js(Ks, 1, t2, e2);
    s2.layers = this.layers, this.add(s2);
    const a2 = new Js(Ks, 1, t2, e2);
    a2.layers = this.layers, this.add(a2);
    const o2 = new Js(Ks, 1, t2, e2);
    o2.layers = this.layers, this.add(o2);
    const l2 = new Js(Ks, 1, t2, e2);
    l2.layers = this.layers, this.add(l2);
  }
  updateCoordinateSystem() {
    const t2 = this.coordinateSystem, e2 = this.children.concat(), [n2, i2, r2, s2, a2, o2] = e2;
    for (const t3 of e2) this.remove(t3);
    if (t2 === On) n2.up.set(0, 1, 0), n2.lookAt(1, 0, 0), i2.up.set(0, 1, 0), i2.lookAt(-1, 0, 0), r2.up.set(0, 0, -1), r2.lookAt(0, 1, 0), s2.up.set(0, 0, 1), s2.lookAt(0, -1, 0), a2.up.set(0, 1, 0), a2.lookAt(0, 0, 1), o2.up.set(0, 1, 0), o2.lookAt(0, 0, -1);
    else {
      if (t2 !== Fn) throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: " + t2);
      n2.up.set(0, -1, 0), n2.lookAt(-1, 0, 0), i2.up.set(0, -1, 0), i2.lookAt(1, 0, 0), r2.up.set(0, 0, 1), r2.lookAt(0, 1, 0), s2.up.set(0, 0, -1), s2.lookAt(0, -1, 0), a2.up.set(0, -1, 0), a2.lookAt(0, 0, 1), o2.up.set(0, -1, 0), o2.lookAt(0, 0, -1);
    }
    for (const t3 of e2) this.add(t3), t3.updateMatrixWorld();
  }
  update(t2, e2) {
    null === this.parent && this.updateMatrixWorld();
    const { renderTarget: n2, activeMipmapLevel: i2 } = this;
    this.coordinateSystem !== t2.coordinateSystem && (this.coordinateSystem = t2.coordinateSystem, this.updateCoordinateSystem());
    const [r2, s2, a2, o2, l2, c2] = this.children, h2 = t2.getRenderTarget(), u2 = t2.getActiveCubeFace(), d2 = t2.getActiveMipmapLevel(), p2 = t2.xr.enabled;
    t2.xr.enabled = false;
    const m2 = n2.texture.generateMipmaps;
    n2.texture.generateMipmaps = false, t2.setRenderTarget(n2, 0, i2), t2.render(e2, r2), t2.setRenderTarget(n2, 1, i2), t2.render(e2, s2), t2.setRenderTarget(n2, 2, i2), t2.render(e2, a2), t2.setRenderTarget(n2, 3, i2), t2.render(e2, o2), t2.setRenderTarget(n2, 4, i2), t2.render(e2, l2), n2.texture.generateMipmaps = m2, t2.setRenderTarget(n2, 5, i2), t2.render(e2, c2), t2.setRenderTarget(h2, u2, d2), t2.xr.enabled = p2, n2.texture.needsPMREMUpdate = true;
  }
};
var Qs = class extends yi {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2) {
    super(t2 = void 0 !== t2 ? t2 : [], e2 = void 0 !== e2 ? e2 : lt, n2, i2, r2, s2, a2, o2, l2, c2), this.isCubeTexture = true, this.flipY = false;
  }
  get images() {
    return this.image;
  }
  set images(t2) {
    this.image = t2;
  }
};
var ta = class extends bi {
  constructor(t2 = 1, e2 = {}) {
    super(t2, t2, e2), this.isWebGLCubeRenderTarget = true;
    const n2 = { width: t2, height: t2, depth: 1 }, i2 = [n2, n2, n2, n2, n2, n2];
    this.texture = new Qs(i2, e2.mapping, e2.wrapS, e2.wrapT, e2.magFilter, e2.minFilter, e2.format, e2.type, e2.anisotropy, e2.colorSpace), this.texture.isRenderTargetTexture = true, this.texture.generateMipmaps = void 0 !== e2.generateMipmaps && e2.generateMipmaps, this.texture.minFilter = void 0 !== e2.minFilter ? e2.minFilter : Mt;
  }
  fromEquirectangularTexture(t2, e2) {
    this.texture.type = e2.type, this.texture.colorSpace = e2.colorSpace, this.texture.generateMipmaps = e2.generateMipmaps, this.texture.minFilter = e2.minFilter, this.texture.magFilter = e2.magFilter;
    const n2 = { uniforms: { tEquirect: { value: null } }, vertexShader: "\n\n				varying vec3 vWorldDirection;\n\n				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {\n\n					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );\n\n				}\n\n				void main() {\n\n					vWorldDirection = transformDirection( position, modelMatrix );\n\n					#include <begin_vertex>\n					#include <project_vertex>\n\n				}\n			", fragmentShader: "\n\n				uniform sampler2D tEquirect;\n\n				varying vec3 vWorldDirection;\n\n				#include <common>\n\n				void main() {\n\n					vec3 direction = normalize( vWorldDirection );\n\n					vec2 sampleUV = equirectUv( direction );\n\n					gl_FragColor = texture2D( tEquirect, sampleUV );\n\n				}\n			" }, i2 = new ks(5, 5, 5), r2 = new Xs({ name: "CubemapFromEquirect", uniforms: Vs(n2.uniforms), vertexShader: n2.vertexShader, fragmentShader: n2.fragmentShader, side: 1, blending: 0 });
    r2.uniforms.tEquirect.value = e2;
    const s2 = new Bs(i2, r2), a2 = e2.minFilter;
    e2.minFilter === Tt && (e2.minFilter = Mt);
    return new $s(1, 10, this).update(t2, s2), e2.minFilter = a2, s2.geometry.dispose(), s2.material.dispose(), this;
  }
  clear(t2, e2, n2, i2) {
    const r2 = t2.getRenderTarget();
    for (let r3 = 0; r3 < 6; r3++) t2.setRenderTarget(this, r3), t2.clear(e2, n2, i2);
    t2.setRenderTarget(r2);
  }
};
var ea = new Ci();
var na = new Ci();
var ia = new Kn();
var ra = class {
  constructor(t2 = new Ci(1, 0, 0), e2 = 0) {
    this.isPlane = true, this.normal = t2, this.constant = e2;
  }
  set(t2, e2) {
    return this.normal.copy(t2), this.constant = e2, this;
  }
  setComponents(t2, e2, n2, i2) {
    return this.normal.set(t2, e2, n2), this.constant = i2, this;
  }
  setFromNormalAndCoplanarPoint(t2, e2) {
    return this.normal.copy(t2), this.constant = -e2.dot(this.normal), this;
  }
  setFromCoplanarPoints(t2, e2, n2) {
    const i2 = ea.subVectors(n2, e2).cross(na.subVectors(t2, e2)).normalize();
    return this.setFromNormalAndCoplanarPoint(i2, t2), this;
  }
  copy(t2) {
    return this.normal.copy(t2.normal), this.constant = t2.constant, this;
  }
  normalize() {
    const t2 = 1 / this.normal.length();
    return this.normal.multiplyScalar(t2), this.constant *= t2, this;
  }
  negate() {
    return this.constant *= -1, this.normal.negate(), this;
  }
  distanceToPoint(t2) {
    return this.normal.dot(t2) + this.constant;
  }
  distanceToSphere(t2) {
    return this.distanceToPoint(t2.center) - t2.radius;
  }
  projectPoint(t2, e2) {
    return e2.copy(t2).addScaledVector(this.normal, -this.distanceToPoint(t2));
  }
  intersectLine(t2, e2) {
    const n2 = t2.delta(ea), i2 = this.normal.dot(n2);
    if (0 === i2) return 0 === this.distanceToPoint(t2.start) ? e2.copy(t2.start) : null;
    const r2 = -(t2.start.dot(this.normal) + this.constant) / i2;
    return r2 < 0 || r2 > 1 ? null : e2.copy(t2.start).addScaledVector(n2, r2);
  }
  intersectsLine(t2) {
    const e2 = this.distanceToPoint(t2.start), n2 = this.distanceToPoint(t2.end);
    return e2 < 0 && n2 > 0 || n2 < 0 && e2 > 0;
  }
  intersectsBox(t2) {
    return t2.intersectsPlane(this);
  }
  intersectsSphere(t2) {
    return t2.intersectsPlane(this);
  }
  coplanarPoint(t2) {
    return t2.copy(this.normal).multiplyScalar(-this.constant);
  }
  applyMatrix4(t2, e2) {
    const n2 = e2 || ia.getNormalMatrix(t2), i2 = this.coplanarPoint(ea).applyMatrix4(t2), r2 = this.normal.applyMatrix3(n2).normalize();
    return this.constant = -i2.dot(r2), this;
  }
  translate(t2) {
    return this.constant -= t2.dot(this.normal), this;
  }
  equals(t2) {
    return t2.normal.equals(this.normal) && t2.constant === this.constant;
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var sa = new Ji();
var aa = new Ci();
var oa = class {
  constructor(t2 = new ra(), e2 = new ra(), n2 = new ra(), i2 = new ra(), r2 = new ra(), s2 = new ra()) {
    this.planes = [t2, e2, n2, i2, r2, s2];
  }
  set(t2, e2, n2, i2, r2, s2) {
    const a2 = this.planes;
    return a2[0].copy(t2), a2[1].copy(e2), a2[2].copy(n2), a2[3].copy(i2), a2[4].copy(r2), a2[5].copy(s2), this;
  }
  copy(t2) {
    const e2 = this.planes;
    for (let n2 = 0; n2 < 6; n2++) e2[n2].copy(t2.planes[n2]);
    return this;
  }
  setFromProjectionMatrix(t2, e2 = 2e3) {
    const n2 = this.planes, i2 = t2.elements, r2 = i2[0], s2 = i2[1], a2 = i2[2], o2 = i2[3], l2 = i2[4], c2 = i2[5], h2 = i2[6], u2 = i2[7], d2 = i2[8], p2 = i2[9], m2 = i2[10], f2 = i2[11], g2 = i2[12], v2 = i2[13], _2 = i2[14], x2 = i2[15];
    if (n2[0].setComponents(o2 - r2, u2 - l2, f2 - d2, x2 - g2).normalize(), n2[1].setComponents(o2 + r2, u2 + l2, f2 + d2, x2 + g2).normalize(), n2[2].setComponents(o2 + s2, u2 + c2, f2 + p2, x2 + v2).normalize(), n2[3].setComponents(o2 - s2, u2 - c2, f2 - p2, x2 - v2).normalize(), n2[4].setComponents(o2 - a2, u2 - h2, f2 - m2, x2 - _2).normalize(), e2 === On) n2[5].setComponents(o2 + a2, u2 + h2, f2 + m2, x2 + _2).normalize();
    else {
      if (e2 !== Fn) throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: " + e2);
      n2[5].setComponents(a2, h2, m2, _2).normalize();
    }
    return this;
  }
  intersectsObject(t2) {
    if (void 0 !== t2.boundingSphere) null === t2.boundingSphere && t2.computeBoundingSphere(), sa.copy(t2.boundingSphere).applyMatrix4(t2.matrixWorld);
    else {
      const e2 = t2.geometry;
      null === e2.boundingSphere && e2.computeBoundingSphere(), sa.copy(e2.boundingSphere).applyMatrix4(t2.matrixWorld);
    }
    return this.intersectsSphere(sa);
  }
  intersectsSprite(t2) {
    return sa.center.set(0, 0, 0), sa.radius = 0.7071067811865476, sa.applyMatrix4(t2.matrixWorld), this.intersectsSphere(sa);
  }
  intersectsSphere(t2) {
    const e2 = this.planes, n2 = t2.center, i2 = -t2.radius;
    for (let t3 = 0; t3 < 6; t3++) {
      if (e2[t3].distanceToPoint(n2) < i2) return false;
    }
    return true;
  }
  intersectsBox(t2) {
    const e2 = this.planes;
    for (let n2 = 0; n2 < 6; n2++) {
      const i2 = e2[n2];
      if (aa.x = i2.normal.x > 0 ? t2.max.x : t2.min.x, aa.y = i2.normal.y > 0 ? t2.max.y : t2.min.y, aa.z = i2.normal.z > 0 ? t2.max.z : t2.min.z, i2.distanceToPoint(aa) < 0) return false;
    }
    return true;
  }
  containsPoint(t2) {
    const e2 = this.planes;
    for (let n2 = 0; n2 < 6; n2++) if (e2[n2].distanceToPoint(t2) < 0) return false;
    return true;
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
function la() {
  let t2 = null, e2 = false, n2 = null, i2 = null;
  function r2(e3, s2) {
    n2(e3, s2), i2 = t2.requestAnimationFrame(r2);
  }
  return { start: function() {
    true !== e2 && null !== n2 && (i2 = t2.requestAnimationFrame(r2), e2 = true);
  }, stop: function() {
    t2.cancelAnimationFrame(i2), e2 = false;
  }, setAnimationLoop: function(t3) {
    n2 = t3;
  }, setContext: function(e3) {
    t2 = e3;
  } };
}
function ca(t2) {
  const e2 = /* @__PURE__ */ new WeakMap();
  return { get: function(t3) {
    return t3.isInterleavedBufferAttribute && (t3 = t3.data), e2.get(t3);
  }, remove: function(n2) {
    n2.isInterleavedBufferAttribute && (n2 = n2.data);
    const i2 = e2.get(n2);
    i2 && (t2.deleteBuffer(i2.buffer), e2.delete(n2));
  }, update: function(n2, i2) {
    if (n2.isInterleavedBufferAttribute && (n2 = n2.data), n2.isGLBufferAttribute) {
      const t3 = e2.get(n2);
      return void ((!t3 || t3.version < n2.version) && e2.set(n2, { buffer: n2.buffer, type: n2.type, bytesPerElement: n2.elementSize, version: n2.version }));
    }
    const r2 = e2.get(n2);
    if (void 0 === r2) e2.set(n2, function(e3, n3) {
      const i3 = e3.array, r3 = e3.usage, s2 = i3.byteLength, a2 = t2.createBuffer();
      let o2;
      if (t2.bindBuffer(n3, a2), t2.bufferData(n3, i3, r3), e3.onUploadCallback(), i3 instanceof Float32Array) o2 = t2.FLOAT;
      else if (i3 instanceof Uint16Array) o2 = e3.isFloat16BufferAttribute ? t2.HALF_FLOAT : t2.UNSIGNED_SHORT;
      else if (i3 instanceof Int16Array) o2 = t2.SHORT;
      else if (i3 instanceof Uint32Array) o2 = t2.UNSIGNED_INT;
      else if (i3 instanceof Int32Array) o2 = t2.INT;
      else if (i3 instanceof Int8Array) o2 = t2.BYTE;
      else if (i3 instanceof Uint8Array) o2 = t2.UNSIGNED_BYTE;
      else {
        if (!(i3 instanceof Uint8ClampedArray)) throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: " + i3);
        o2 = t2.UNSIGNED_BYTE;
      }
      return { buffer: a2, type: o2, bytesPerElement: i3.BYTES_PER_ELEMENT, version: e3.version, size: s2 };
    }(n2, i2));
    else if (r2.version < n2.version) {
      if (r2.size !== n2.array.byteLength) throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");
      !function(e3, n3, i3) {
        const r3 = n3.array, s2 = n3.updateRanges;
        if (t2.bindBuffer(i3, e3), 0 === s2.length) t2.bufferSubData(i3, 0, r3);
        else {
          s2.sort((t3, e5) => t3.start - e5.start);
          let e4 = 0;
          for (let t3 = 1; t3 < s2.length; t3++) {
            const n4 = s2[e4], i4 = s2[t3];
            i4.start <= n4.start + n4.count + 1 ? n4.count = Math.max(n4.count, i4.start + i4.count - n4.start) : (++e4, s2[e4] = i4);
          }
          s2.length = e4 + 1;
          for (let e5 = 0, n4 = s2.length; e5 < n4; e5++) {
            const n5 = s2[e5];
            t2.bufferSubData(i3, n5.start * r3.BYTES_PER_ELEMENT, r3, n5.start, n5.count);
          }
          n3.clearUpdateRanges();
        }
        n3.onUploadCallback();
      }(r2.buffer, n2, i2), r2.version = n2.version;
    }
  } };
}
var ha = class _ha extends Es {
  constructor(t2 = 1, e2 = 1, n2 = 1, i2 = 1) {
    super(), this.type = "PlaneGeometry", this.parameters = { width: t2, height: e2, widthSegments: n2, heightSegments: i2 };
    const r2 = t2 / 2, s2 = e2 / 2, a2 = Math.floor(n2), o2 = Math.floor(i2), l2 = a2 + 1, c2 = o2 + 1, h2 = t2 / a2, u2 = e2 / o2, d2 = [], p2 = [], m2 = [], f2 = [];
    for (let t3 = 0; t3 < c2; t3++) {
      const e3 = t3 * u2 - s2;
      for (let n3 = 0; n3 < l2; n3++) {
        const i3 = n3 * h2 - r2;
        p2.push(i3, -e3, 0), m2.push(0, 0, 1), f2.push(n3 / a2), f2.push(1 - t3 / o2);
      }
    }
    for (let t3 = 0; t3 < o2; t3++) for (let e3 = 0; e3 < a2; e3++) {
      const n3 = e3 + l2 * t3, i3 = e3 + l2 * (t3 + 1), r3 = e3 + 1 + l2 * (t3 + 1), s3 = e3 + 1 + l2 * t3;
      d2.push(n3, i3, s3), d2.push(i3, r3, s3);
    }
    this.setIndex(d2), this.setAttribute("position", new _s(p2, 3)), this.setAttribute("normal", new _s(m2, 3)), this.setAttribute("uv", new _s(f2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _ha(t2.width, t2.height, t2.widthSegments, t2.heightSegments);
  }
};
var ua = { alphahash_fragment: "#ifdef USE_ALPHAHASH\n	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;\n#endif", alphahash_pars_fragment: "#ifdef USE_ALPHAHASH\n	const float ALPHA_HASH_SCALE = 0.05;\n	float hash2D( vec2 value ) {\n		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );\n	}\n	float hash3D( vec3 value ) {\n		return hash2D( vec2( hash2D( value.xy ), value.z ) );\n	}\n	float getAlphaHashThreshold( vec3 position ) {\n		float maxDeriv = max(\n			length( dFdx( position.xyz ) ),\n			length( dFdy( position.xyz ) )\n		);\n		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );\n		vec2 pixScales = vec2(\n			exp2( floor( log2( pixScale ) ) ),\n			exp2( ceil( log2( pixScale ) ) )\n		);\n		vec2 alpha = vec2(\n			hash3D( floor( pixScales.x * position.xyz ) ),\n			hash3D( floor( pixScales.y * position.xyz ) )\n		);\n		float lerpFactor = fract( log2( pixScale ) );\n		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;\n		float a = min( lerpFactor, 1.0 - lerpFactor );\n		vec3 cases = vec3(\n			x * x / ( 2.0 * a * ( 1.0 - a ) ),\n			( x - 0.5 * a ) / ( 1.0 - a ),\n			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )\n		);\n		float threshold = ( x < ( 1.0 - a ) )\n			? ( ( x < a ) ? cases.x : cases.y )\n			: cases.z;\n		return clamp( threshold , 1.0e-6, 1.0 );\n	}\n#endif", alphamap_fragment: "#ifdef USE_ALPHAMAP\n	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;\n#endif", alphamap_pars_fragment: "#ifdef USE_ALPHAMAP\n	uniform sampler2D alphaMap;\n#endif", alphatest_fragment: "#ifdef USE_ALPHATEST\n	#ifdef ALPHA_TO_COVERAGE\n	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );\n	if ( diffuseColor.a == 0.0 ) discard;\n	#else\n	if ( diffuseColor.a < alphaTest ) discard;\n	#endif\n#endif", alphatest_pars_fragment: "#ifdef USE_ALPHATEST\n	uniform float alphaTest;\n#endif", aomap_fragment: "#ifdef USE_AOMAP\n	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;\n	reflectedLight.indirectDiffuse *= ambientOcclusion;\n	#if defined( USE_CLEARCOAT ) \n		clearcoatSpecularIndirect *= ambientOcclusion;\n	#endif\n	#if defined( USE_SHEEN ) \n		sheenSpecularIndirect *= ambientOcclusion;\n	#endif\n	#if defined( USE_ENVMAP ) && defined( STANDARD )\n		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );\n		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );\n	#endif\n#endif", aomap_pars_fragment: "#ifdef USE_AOMAP\n	uniform sampler2D aoMap;\n	uniform float aoMapIntensity;\n#endif", batching_pars_vertex: "#ifdef USE_BATCHING\n	#if ! defined( GL_ANGLE_multi_draw )\n	#define gl_DrawID _gl_DrawID\n	uniform int _gl_DrawID;\n	#endif\n	uniform highp sampler2D batchingTexture;\n	uniform highp usampler2D batchingIdTexture;\n	mat4 getBatchingMatrix( const in float i ) {\n		int size = textureSize( batchingTexture, 0 ).x;\n		int j = int( i ) * 4;\n		int x = j % size;\n		int y = j / size;\n		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );\n		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );\n		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );\n		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );\n		return mat4( v1, v2, v3, v4 );\n	}\n	float getIndirectIndex( const in int i ) {\n		int size = textureSize( batchingIdTexture, 0 ).x;\n		int x = i % size;\n		int y = i / size;\n		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );\n	}\n#endif\n#ifdef USE_BATCHING_COLOR\n	uniform sampler2D batchingColorTexture;\n	vec3 getBatchingColor( const in float i ) {\n		int size = textureSize( batchingColorTexture, 0 ).x;\n		int j = int( i );\n		int x = j % size;\n		int y = j / size;\n		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 ).rgb;\n	}\n#endif", batching_vertex: "#ifdef USE_BATCHING\n	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );\n#endif", begin_vertex: "vec3 transformed = vec3( position );\n#ifdef USE_ALPHAHASH\n	vPosition = vec3( position );\n#endif", beginnormal_vertex: "vec3 objectNormal = vec3( normal );\n#ifdef USE_TANGENT\n	vec3 objectTangent = vec3( tangent.xyz );\n#endif", bsdfs: "float G_BlinnPhong_Implicit( ) {\n	return 0.25;\n}\nfloat D_BlinnPhong( const in float shininess, const in float dotNH ) {\n	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );\n}\nvec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {\n	vec3 halfDir = normalize( lightDir + viewDir );\n	float dotNH = saturate( dot( normal, halfDir ) );\n	float dotVH = saturate( dot( viewDir, halfDir ) );\n	vec3 F = F_Schlick( specularColor, 1.0, dotVH );\n	float G = G_BlinnPhong_Implicit( );\n	float D = D_BlinnPhong( shininess, dotNH );\n	return F * ( G * D );\n} // validated", iridescence_fragment: "#ifdef USE_IRIDESCENCE\n	const mat3 XYZ_TO_REC709 = mat3(\n		 3.2404542, -0.9692660,  0.0556434,\n		-1.5371385,  1.8760108, -0.2040259,\n		-0.4985314,  0.0415560,  1.0572252\n	);\n	vec3 Fresnel0ToIor( vec3 fresnel0 ) {\n		vec3 sqrtF0 = sqrt( fresnel0 );\n		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );\n	}\n	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {\n		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );\n	}\n	float IorToFresnel0( float transmittedIor, float incidentIor ) {\n		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));\n	}\n	vec3 evalSensitivity( float OPD, vec3 shift ) {\n		float phase = 2.0 * PI * OPD * 1.0e-9;\n		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );\n		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );\n		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );\n		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );\n		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );\n		xyz /= 1.0685e-7;\n		vec3 rgb = XYZ_TO_REC709 * xyz;\n		return rgb;\n	}\n	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {\n		vec3 I;\n		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );\n		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );\n		float cosTheta2Sq = 1.0 - sinTheta2Sq;\n		if ( cosTheta2Sq < 0.0 ) {\n			return vec3( 1.0 );\n		}\n		float cosTheta2 = sqrt( cosTheta2Sq );\n		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );\n		float R12 = F_Schlick( R0, 1.0, cosTheta1 );\n		float T121 = 1.0 - R12;\n		float phi12 = 0.0;\n		if ( iridescenceIOR < outsideIOR ) phi12 = PI;\n		float phi21 = PI - phi12;\n		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );\n		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );\n		vec3 phi23 = vec3( 0.0 );\n		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;\n		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;\n		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;\n		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;\n		vec3 phi = vec3( phi21 ) + phi23;\n		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );\n		vec3 r123 = sqrt( R123 );\n		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );\n		vec3 C0 = R12 + Rs;\n		I = C0;\n		vec3 Cm = Rs - T121;\n		for ( int m = 1; m <= 2; ++ m ) {\n			Cm *= r123;\n			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );\n			I += Cm * Sm;\n		}\n		return max( I, vec3( 0.0 ) );\n	}\n#endif", bumpmap_pars_fragment: "#ifdef USE_BUMPMAP\n	uniform sampler2D bumpMap;\n	uniform float bumpScale;\n	vec2 dHdxy_fwd() {\n		vec2 dSTdx = dFdx( vBumpMapUv );\n		vec2 dSTdy = dFdy( vBumpMapUv );\n		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;\n		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;\n		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;\n		return vec2( dBx, dBy );\n	}\n	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {\n		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );\n		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );\n		vec3 vN = surf_norm;\n		vec3 R1 = cross( vSigmaY, vN );\n		vec3 R2 = cross( vN, vSigmaX );\n		float fDet = dot( vSigmaX, R1 ) * faceDirection;\n		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );\n		return normalize( abs( fDet ) * surf_norm - vGrad );\n	}\n#endif", clipping_planes_fragment: "#if NUM_CLIPPING_PLANES > 0\n	vec4 plane;\n	#ifdef ALPHA_TO_COVERAGE\n		float distanceToPlane, distanceGradient;\n		float clipOpacity = 1.0;\n		#pragma unroll_loop_start\n		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {\n			plane = clippingPlanes[ i ];\n			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;\n			distanceGradient = fwidth( distanceToPlane ) / 2.0;\n			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );\n			if ( clipOpacity == 0.0 ) discard;\n		}\n		#pragma unroll_loop_end\n		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES\n			float unionClipOpacity = 1.0;\n			#pragma unroll_loop_start\n			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {\n				plane = clippingPlanes[ i ];\n				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;\n				distanceGradient = fwidth( distanceToPlane ) / 2.0;\n				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );\n			}\n			#pragma unroll_loop_end\n			clipOpacity *= 1.0 - unionClipOpacity;\n		#endif\n		diffuseColor.a *= clipOpacity;\n		if ( diffuseColor.a == 0.0 ) discard;\n	#else\n		#pragma unroll_loop_start\n		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {\n			plane = clippingPlanes[ i ];\n			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;\n		}\n		#pragma unroll_loop_end\n		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES\n			bool clipped = true;\n			#pragma unroll_loop_start\n			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {\n				plane = clippingPlanes[ i ];\n				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;\n			}\n			#pragma unroll_loop_end\n			if ( clipped ) discard;\n		#endif\n	#endif\n#endif", clipping_planes_pars_fragment: "#if NUM_CLIPPING_PLANES > 0\n	varying vec3 vClipPosition;\n	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];\n#endif", clipping_planes_pars_vertex: "#if NUM_CLIPPING_PLANES > 0\n	varying vec3 vClipPosition;\n#endif", clipping_planes_vertex: "#if NUM_CLIPPING_PLANES > 0\n	vClipPosition = - mvPosition.xyz;\n#endif", color_fragment: "#if defined( USE_COLOR_ALPHA )\n	diffuseColor *= vColor;\n#elif defined( USE_COLOR )\n	diffuseColor.rgb *= vColor;\n#endif", color_pars_fragment: "#if defined( USE_COLOR_ALPHA )\n	varying vec4 vColor;\n#elif defined( USE_COLOR )\n	varying vec3 vColor;\n#endif", color_pars_vertex: "#if defined( USE_COLOR_ALPHA )\n	varying vec4 vColor;\n#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )\n	varying vec3 vColor;\n#endif", color_vertex: "#if defined( USE_COLOR_ALPHA )\n	vColor = vec4( 1.0 );\n#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )\n	vColor = vec3( 1.0 );\n#endif\n#ifdef USE_COLOR\n	vColor *= color;\n#endif\n#ifdef USE_INSTANCING_COLOR\n	vColor.xyz *= instanceColor.xyz;\n#endif\n#ifdef USE_BATCHING_COLOR\n	vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );\n	vColor.xyz *= batchingColor.xyz;\n#endif", common: "#define PI 3.141592653589793\n#define PI2 6.283185307179586\n#define PI_HALF 1.5707963267948966\n#define RECIPROCAL_PI 0.3183098861837907\n#define RECIPROCAL_PI2 0.15915494309189535\n#define EPSILON 1e-6\n#ifndef saturate\n#define saturate( a ) clamp( a, 0.0, 1.0 )\n#endif\n#define whiteComplement( a ) ( 1.0 - saturate( a ) )\nfloat pow2( const in float x ) { return x*x; }\nvec3 pow2( const in vec3 x ) { return x*x; }\nfloat pow3( const in float x ) { return x*x*x; }\nfloat pow4( const in float x ) { float x2 = x*x; return x2*x2; }\nfloat max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }\nfloat average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }\nhighp float rand( const in vec2 uv ) {\n	const highp float a = 12.9898, b = 78.233, c = 43758.5453;\n	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );\n	return fract( sin( sn ) * c );\n}\n#ifdef HIGH_PRECISION\n	float precisionSafeLength( vec3 v ) { return length( v ); }\n#else\n	float precisionSafeLength( vec3 v ) {\n		float maxComponent = max3( abs( v ) );\n		return length( v / maxComponent ) * maxComponent;\n	}\n#endif\nstruct IncidentLight {\n	vec3 color;\n	vec3 direction;\n	bool visible;\n};\nstruct ReflectedLight {\n	vec3 directDiffuse;\n	vec3 directSpecular;\n	vec3 indirectDiffuse;\n	vec3 indirectSpecular;\n};\n#ifdef USE_ALPHAHASH\n	varying vec3 vPosition;\n#endif\nvec3 transformDirection( in vec3 dir, in mat4 matrix ) {\n	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );\n}\nvec3 inverseTransformDirection( in vec3 dir, in mat4 matrix ) {\n	return normalize( ( vec4( dir, 0.0 ) * matrix ).xyz );\n}\nmat3 transposeMat3( const in mat3 m ) {\n	mat3 tmp;\n	tmp[ 0 ] = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x );\n	tmp[ 1 ] = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y );\n	tmp[ 2 ] = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );\n	return tmp;\n}\nbool isPerspectiveMatrix( mat4 m ) {\n	return m[ 2 ][ 3 ] == - 1.0;\n}\nvec2 equirectUv( in vec3 dir ) {\n	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;\n	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;\n	return vec2( u, v );\n}\nvec3 BRDF_Lambert( const in vec3 diffuseColor ) {\n	return RECIPROCAL_PI * diffuseColor;\n}\nvec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {\n	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );\n	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );\n}\nfloat F_Schlick( const in float f0, const in float f90, const in float dotVH ) {\n	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );\n	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );\n} // validated", cube_uv_reflection_fragment: "#ifdef ENVMAP_TYPE_CUBE_UV\n	#define cubeUV_minMipLevel 4.0\n	#define cubeUV_minTileSize 16.0\n	float getFace( vec3 direction ) {\n		vec3 absDirection = abs( direction );\n		float face = - 1.0;\n		if ( absDirection.x > absDirection.z ) {\n			if ( absDirection.x > absDirection.y )\n				face = direction.x > 0.0 ? 0.0 : 3.0;\n			else\n				face = direction.y > 0.0 ? 1.0 : 4.0;\n		} else {\n			if ( absDirection.z > absDirection.y )\n				face = direction.z > 0.0 ? 2.0 : 5.0;\n			else\n				face = direction.y > 0.0 ? 1.0 : 4.0;\n		}\n		return face;\n	}\n	vec2 getUV( vec3 direction, float face ) {\n		vec2 uv;\n		if ( face == 0.0 ) {\n			uv = vec2( direction.z, direction.y ) / abs( direction.x );\n		} else if ( face == 1.0 ) {\n			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );\n		} else if ( face == 2.0 ) {\n			uv = vec2( - direction.x, direction.y ) / abs( direction.z );\n		} else if ( face == 3.0 ) {\n			uv = vec2( - direction.z, direction.y ) / abs( direction.x );\n		} else if ( face == 4.0 ) {\n			uv = vec2( - direction.x, direction.z ) / abs( direction.y );\n		} else {\n			uv = vec2( direction.x, direction.y ) / abs( direction.z );\n		}\n		return 0.5 * ( uv + 1.0 );\n	}\n	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {\n		float face = getFace( direction );\n		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );\n		mipInt = max( mipInt, cubeUV_minMipLevel );\n		float faceSize = exp2( mipInt );\n		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;\n		if ( face > 2.0 ) {\n			uv.y += faceSize;\n			face -= 3.0;\n		}\n		uv.x += face * faceSize;\n		uv.x += filterInt * 3.0 * cubeUV_minTileSize;\n		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );\n		uv.x *= CUBEUV_TEXEL_WIDTH;\n		uv.y *= CUBEUV_TEXEL_HEIGHT;\n		#ifdef texture2DGradEXT\n			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;\n		#else\n			return texture2D( envMap, uv ).rgb;\n		#endif\n	}\n	#define cubeUV_r0 1.0\n	#define cubeUV_m0 - 2.0\n	#define cubeUV_r1 0.8\n	#define cubeUV_m1 - 1.0\n	#define cubeUV_r4 0.4\n	#define cubeUV_m4 2.0\n	#define cubeUV_r5 0.305\n	#define cubeUV_m5 3.0\n	#define cubeUV_r6 0.21\n	#define cubeUV_m6 4.0\n	float roughnessToMip( float roughness ) {\n		float mip = 0.0;\n		if ( roughness >= cubeUV_r1 ) {\n			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;\n		} else if ( roughness >= cubeUV_r4 ) {\n			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;\n		} else if ( roughness >= cubeUV_r5 ) {\n			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;\n		} else if ( roughness >= cubeUV_r6 ) {\n			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;\n		} else {\n			mip = - 2.0 * log2( 1.16 * roughness );		}\n		return mip;\n	}\n	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {\n		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );\n		float mipF = fract( mip );\n		float mipInt = floor( mip );\n		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );\n		if ( mipF == 0.0 ) {\n			return vec4( color0, 1.0 );\n		} else {\n			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );\n			return vec4( mix( color0, color1, mipF ), 1.0 );\n		}\n	}\n#endif", defaultnormal_vertex: "vec3 transformedNormal = objectNormal;\n#ifdef USE_TANGENT\n	vec3 transformedTangent = objectTangent;\n#endif\n#ifdef USE_BATCHING\n	mat3 bm = mat3( batchingMatrix );\n	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );\n	transformedNormal = bm * transformedNormal;\n	#ifdef USE_TANGENT\n		transformedTangent = bm * transformedTangent;\n	#endif\n#endif\n#ifdef USE_INSTANCING\n	mat3 im = mat3( instanceMatrix );\n	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );\n	transformedNormal = im * transformedNormal;\n	#ifdef USE_TANGENT\n		transformedTangent = im * transformedTangent;\n	#endif\n#endif\ntransformedNormal = normalMatrix * transformedNormal;\n#ifdef FLIP_SIDED\n	transformedNormal = - transformedNormal;\n#endif\n#ifdef USE_TANGENT\n	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;\n	#ifdef FLIP_SIDED\n		transformedTangent = - transformedTangent;\n	#endif\n#endif", displacementmap_pars_vertex: "#ifdef USE_DISPLACEMENTMAP\n	uniform sampler2D displacementMap;\n	uniform float displacementScale;\n	uniform float displacementBias;\n#endif", displacementmap_vertex: "#ifdef USE_DISPLACEMENTMAP\n	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );\n#endif", emissivemap_fragment: "#ifdef USE_EMISSIVEMAP\n	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );\n	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE\n		emissiveColor = sRGBTransferEOTF( emissiveColor );\n	#endif\n	totalEmissiveRadiance *= emissiveColor.rgb;\n#endif", emissivemap_pars_fragment: "#ifdef USE_EMISSIVEMAP\n	uniform sampler2D emissiveMap;\n#endif", colorspace_fragment: "gl_FragColor = linearToOutputTexel( gl_FragColor );", colorspace_pars_fragment: "vec4 LinearTransferOETF( in vec4 value ) {\n	return value;\n}\nvec4 sRGBTransferEOTF( in vec4 value ) {\n	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );\n}\nvec4 sRGBTransferOETF( in vec4 value ) {\n	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );\n}", envmap_fragment: "#ifdef USE_ENVMAP\n	#ifdef ENV_WORLDPOS\n		vec3 cameraToFrag;\n		if ( isOrthographic ) {\n			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );\n		} else {\n			cameraToFrag = normalize( vWorldPosition - cameraPosition );\n		}\n		vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );\n		#ifdef ENVMAP_MODE_REFLECTION\n			vec3 reflectVec = reflect( cameraToFrag, worldNormal );\n		#else\n			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );\n		#endif\n	#else\n		vec3 reflectVec = vReflect;\n	#endif\n	#ifdef ENVMAP_TYPE_CUBE\n		vec4 envColor = textureCube( envMap, envMapRotation * vec3( flipEnvMap * reflectVec.x, reflectVec.yz ) );\n	#else\n		vec4 envColor = vec4( 0.0 );\n	#endif\n	#ifdef ENVMAP_BLENDING_MULTIPLY\n		outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );\n	#elif defined( ENVMAP_BLENDING_MIX )\n		outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );\n	#elif defined( ENVMAP_BLENDING_ADD )\n		outgoingLight += envColor.xyz * specularStrength * reflectivity;\n	#endif\n#endif", envmap_common_pars_fragment: "#ifdef USE_ENVMAP\n	uniform float envMapIntensity;\n	uniform float flipEnvMap;\n	uniform mat3 envMapRotation;\n	#ifdef ENVMAP_TYPE_CUBE\n		uniform samplerCube envMap;\n	#else\n		uniform sampler2D envMap;\n	#endif\n	\n#endif", envmap_pars_fragment: "#ifdef USE_ENVMAP\n	uniform float reflectivity;\n	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )\n		#define ENV_WORLDPOS\n	#endif\n	#ifdef ENV_WORLDPOS\n		varying vec3 vWorldPosition;\n		uniform float refractionRatio;\n	#else\n		varying vec3 vReflect;\n	#endif\n#endif", envmap_pars_vertex: "#ifdef USE_ENVMAP\n	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )\n		#define ENV_WORLDPOS\n	#endif\n	#ifdef ENV_WORLDPOS\n		\n		varying vec3 vWorldPosition;\n	#else\n		varying vec3 vReflect;\n		uniform float refractionRatio;\n	#endif\n#endif", envmap_physical_pars_fragment: "#ifdef USE_ENVMAP\n	vec3 getIBLIrradiance( const in vec3 normal ) {\n		#ifdef ENVMAP_TYPE_CUBE_UV\n			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );\n			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );\n			return PI * envMapColor.rgb * envMapIntensity;\n		#else\n			return vec3( 0.0 );\n		#endif\n	}\n	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {\n		#ifdef ENVMAP_TYPE_CUBE_UV\n			vec3 reflectVec = reflect( - viewDir, normal );\n			reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );\n			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );\n			return envMapColor.rgb * envMapIntensity;\n		#else\n			return vec3( 0.0 );\n		#endif\n	}\n	#ifdef USE_ANISOTROPY\n		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {\n			#ifdef ENVMAP_TYPE_CUBE_UV\n				vec3 bentNormal = cross( bitangent, viewDir );\n				bentNormal = normalize( cross( bentNormal, bitangent ) );\n				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );\n				return getIBLRadiance( viewDir, bentNormal, roughness );\n			#else\n				return vec3( 0.0 );\n			#endif\n		}\n	#endif\n#endif", envmap_vertex: "#ifdef USE_ENVMAP\n	#ifdef ENV_WORLDPOS\n		vWorldPosition = worldPosition.xyz;\n	#else\n		vec3 cameraToVertex;\n		if ( isOrthographic ) {\n			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );\n		} else {\n			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );\n		}\n		vec3 worldNormal = inverseTransformDirection( transformedNormal, viewMatrix );\n		#ifdef ENVMAP_MODE_REFLECTION\n			vReflect = reflect( cameraToVertex, worldNormal );\n		#else\n			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );\n		#endif\n	#endif\n#endif", fog_vertex: "#ifdef USE_FOG\n	vFogDepth = - mvPosition.z;\n#endif", fog_pars_vertex: "#ifdef USE_FOG\n	varying float vFogDepth;\n#endif", fog_fragment: "#ifdef USE_FOG\n	#ifdef FOG_EXP2\n		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );\n	#else\n		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );\n	#endif\n	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#endif", fog_pars_fragment: "#ifdef USE_FOG\n	uniform vec3 fogColor;\n	varying float vFogDepth;\n	#ifdef FOG_EXP2\n		uniform float fogDensity;\n	#else\n		uniform float fogNear;\n		uniform float fogFar;\n	#endif\n#endif", gradientmap_pars_fragment: "#ifdef USE_GRADIENTMAP\n	uniform sampler2D gradientMap;\n#endif\nvec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {\n	float dotNL = dot( normal, lightDirection );\n	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );\n	#ifdef USE_GRADIENTMAP\n		return vec3( texture2D( gradientMap, coord ).r );\n	#else\n		vec2 fw = fwidth( coord ) * 0.5;\n		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );\n	#endif\n}", lightmap_pars_fragment: "#ifdef USE_LIGHTMAP\n	uniform sampler2D lightMap;\n	uniform float lightMapIntensity;\n#endif", lights_lambert_fragment: "LambertMaterial material;\nmaterial.diffuseColor = diffuseColor.rgb;\nmaterial.specularStrength = specularStrength;", lights_lambert_pars_fragment: "varying vec3 vViewPosition;\nstruct LambertMaterial {\n	vec3 diffuseColor;\n	float specularStrength;\n};\nvoid RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {\n	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n	vec3 irradiance = dotNL * directLight.color;\n	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\nvoid RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {\n	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\n#define RE_Direct				RE_Direct_Lambert\n#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert", lights_pars_begin: "uniform bool receiveShadow;\nuniform vec3 ambientLightColor;\n#if defined( USE_LIGHT_PROBES )\n	uniform vec3 lightProbe[ 9 ];\n#endif\nvec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {\n	float x = normal.x, y = normal.y, z = normal.z;\n	vec3 result = shCoefficients[ 0 ] * 0.886227;\n	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;\n	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;\n	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;\n	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;\n	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;\n	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );\n	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;\n	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );\n	return result;\n}\nvec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {\n	vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );\n	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );\n	return irradiance;\n}\nvec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {\n	vec3 irradiance = ambientLightColor;\n	return irradiance;\n}\nfloat getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {\n	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );\n	if ( cutoffDistance > 0.0 ) {\n		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );\n	}\n	return distanceFalloff;\n}\nfloat getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {\n	return smoothstep( coneCosine, penumbraCosine, angleCosine );\n}\n#if NUM_DIR_LIGHTS > 0\n	struct DirectionalLight {\n		vec3 direction;\n		vec3 color;\n	};\n	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];\n	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {\n		light.color = directionalLight.color;\n		light.direction = directionalLight.direction;\n		light.visible = true;\n	}\n#endif\n#if NUM_POINT_LIGHTS > 0\n	struct PointLight {\n		vec3 position;\n		vec3 color;\n		float distance;\n		float decay;\n	};\n	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];\n	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {\n		vec3 lVector = pointLight.position - geometryPosition;\n		light.direction = normalize( lVector );\n		float lightDistance = length( lVector );\n		light.color = pointLight.color;\n		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );\n		light.visible = ( light.color != vec3( 0.0 ) );\n	}\n#endif\n#if NUM_SPOT_LIGHTS > 0\n	struct SpotLight {\n		vec3 position;\n		vec3 direction;\n		vec3 color;\n		float distance;\n		float decay;\n		float coneCos;\n		float penumbraCos;\n	};\n	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];\n	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {\n		vec3 lVector = spotLight.position - geometryPosition;\n		light.direction = normalize( lVector );\n		float angleCos = dot( light.direction, spotLight.direction );\n		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );\n		if ( spotAttenuation > 0.0 ) {\n			float lightDistance = length( lVector );\n			light.color = spotLight.color * spotAttenuation;\n			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );\n			light.visible = ( light.color != vec3( 0.0 ) );\n		} else {\n			light.color = vec3( 0.0 );\n			light.visible = false;\n		}\n	}\n#endif\n#if NUM_RECT_AREA_LIGHTS > 0\n	struct RectAreaLight {\n		vec3 color;\n		vec3 position;\n		vec3 halfWidth;\n		vec3 halfHeight;\n	};\n	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;\n	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];\n#endif\n#if NUM_HEMI_LIGHTS > 0\n	struct HemisphereLight {\n		vec3 direction;\n		vec3 skyColor;\n		vec3 groundColor;\n	};\n	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];\n	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {\n		float dotNL = dot( normal, hemiLight.direction );\n		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;\n		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );\n		return irradiance;\n	}\n#endif", lights_toon_fragment: "ToonMaterial material;\nmaterial.diffuseColor = diffuseColor.rgb;", lights_toon_pars_fragment: "varying vec3 vViewPosition;\nstruct ToonMaterial {\n	vec3 diffuseColor;\n};\nvoid RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {\n	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;\n	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\nvoid RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {\n	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\n#define RE_Direct				RE_Direct_Toon\n#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon", lights_phong_fragment: "BlinnPhongMaterial material;\nmaterial.diffuseColor = diffuseColor.rgb;\nmaterial.specularColor = specular;\nmaterial.specularShininess = shininess;\nmaterial.specularStrength = specularStrength;", lights_phong_pars_fragment: "varying vec3 vViewPosition;\nstruct BlinnPhongMaterial {\n	vec3 diffuseColor;\n	vec3 specularColor;\n	float specularShininess;\n	float specularStrength;\n};\nvoid RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {\n	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n	vec3 irradiance = dotNL * directLight.color;\n	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;\n}\nvoid RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {\n	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\n#define RE_Direct				RE_Direct_BlinnPhong\n#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong", lights_physical_fragment: "PhysicalMaterial material;\nmaterial.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor );\nvec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );\nfloat geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );\nmaterial.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;\nmaterial.roughness = min( material.roughness, 1.0 );\n#ifdef IOR\n	material.ior = ior;\n	#ifdef USE_SPECULAR\n		float specularIntensityFactor = specularIntensity;\n		vec3 specularColorFactor = specularColor;\n		#ifdef USE_SPECULAR_COLORMAP\n			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;\n		#endif\n		#ifdef USE_SPECULAR_INTENSITYMAP\n			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;\n		#endif\n		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );\n	#else\n		float specularIntensityFactor = 1.0;\n		vec3 specularColorFactor = vec3( 1.0 );\n		material.specularF90 = 1.0;\n	#endif\n	material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor, diffuseColor.rgb, metalnessFactor );\n#else\n	material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );\n	material.specularF90 = 1.0;\n#endif\n#ifdef USE_CLEARCOAT\n	material.clearcoat = clearcoat;\n	material.clearcoatRoughness = clearcoatRoughness;\n	material.clearcoatF0 = vec3( 0.04 );\n	material.clearcoatF90 = 1.0;\n	#ifdef USE_CLEARCOATMAP\n		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;\n	#endif\n	#ifdef USE_CLEARCOAT_ROUGHNESSMAP\n		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;\n	#endif\n	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );\n	material.clearcoatRoughness += geometryRoughness;\n	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );\n#endif\n#ifdef USE_DISPERSION\n	material.dispersion = dispersion;\n#endif\n#ifdef USE_IRIDESCENCE\n	material.iridescence = iridescence;\n	material.iridescenceIOR = iridescenceIOR;\n	#ifdef USE_IRIDESCENCEMAP\n		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;\n	#endif\n	#ifdef USE_IRIDESCENCE_THICKNESSMAP\n		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;\n	#else\n		material.iridescenceThickness = iridescenceThicknessMaximum;\n	#endif\n#endif\n#ifdef USE_SHEEN\n	material.sheenColor = sheenColor;\n	#ifdef USE_SHEEN_COLORMAP\n		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;\n	#endif\n	material.sheenRoughness = clamp( sheenRoughness, 0.07, 1.0 );\n	#ifdef USE_SHEEN_ROUGHNESSMAP\n		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;\n	#endif\n#endif\n#ifdef USE_ANISOTROPY\n	#ifdef USE_ANISOTROPYMAP\n		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );\n		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;\n		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;\n	#else\n		vec2 anisotropyV = anisotropyVector;\n	#endif\n	material.anisotropy = length( anisotropyV );\n	if( material.anisotropy == 0.0 ) {\n		anisotropyV = vec2( 1.0, 0.0 );\n	} else {\n		anisotropyV /= material.anisotropy;\n		material.anisotropy = saturate( material.anisotropy );\n	}\n	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );\n	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;\n	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;\n#endif", lights_physical_pars_fragment: "struct PhysicalMaterial {\n	vec3 diffuseColor;\n	float roughness;\n	vec3 specularColor;\n	float specularF90;\n	float dispersion;\n	#ifdef USE_CLEARCOAT\n		float clearcoat;\n		float clearcoatRoughness;\n		vec3 clearcoatF0;\n		float clearcoatF90;\n	#endif\n	#ifdef USE_IRIDESCENCE\n		float iridescence;\n		float iridescenceIOR;\n		float iridescenceThickness;\n		vec3 iridescenceFresnel;\n		vec3 iridescenceF0;\n	#endif\n	#ifdef USE_SHEEN\n		vec3 sheenColor;\n		float sheenRoughness;\n	#endif\n	#ifdef IOR\n		float ior;\n	#endif\n	#ifdef USE_TRANSMISSION\n		float transmission;\n		float transmissionAlpha;\n		float thickness;\n		float attenuationDistance;\n		vec3 attenuationColor;\n	#endif\n	#ifdef USE_ANISOTROPY\n		float anisotropy;\n		float alphaT;\n		vec3 anisotropyT;\n		vec3 anisotropyB;\n	#endif\n};\nvec3 clearcoatSpecularDirect = vec3( 0.0 );\nvec3 clearcoatSpecularIndirect = vec3( 0.0 );\nvec3 sheenSpecularDirect = vec3( 0.0 );\nvec3 sheenSpecularIndirect = vec3(0.0 );\nvec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {\n    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );\n    float x2 = x * x;\n    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );\n    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );\n}\nfloat V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {\n	float a2 = pow2( alpha );\n	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );\n	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );\n	return 0.5 / max( gv + gl, EPSILON );\n}\nfloat D_GGX( const in float alpha, const in float dotNH ) {\n	float a2 = pow2( alpha );\n	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;\n	return RECIPROCAL_PI * a2 / pow2( denom );\n}\n#ifdef USE_ANISOTROPY\n	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {\n		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );\n		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );\n		float v = 0.5 / ( gv + gl );\n		return saturate(v);\n	}\n	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {\n		float a2 = alphaT * alphaB;\n		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );\n		highp float v2 = dot( v, v );\n		float w2 = a2 / v2;\n		return RECIPROCAL_PI * a2 * pow2 ( w2 );\n	}\n#endif\n#ifdef USE_CLEARCOAT\n	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {\n		vec3 f0 = material.clearcoatF0;\n		float f90 = material.clearcoatF90;\n		float roughness = material.clearcoatRoughness;\n		float alpha = pow2( roughness );\n		vec3 halfDir = normalize( lightDir + viewDir );\n		float dotNL = saturate( dot( normal, lightDir ) );\n		float dotNV = saturate( dot( normal, viewDir ) );\n		float dotNH = saturate( dot( normal, halfDir ) );\n		float dotVH = saturate( dot( viewDir, halfDir ) );\n		vec3 F = F_Schlick( f0, f90, dotVH );\n		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );\n		float D = D_GGX( alpha, dotNH );\n		return F * ( V * D );\n	}\n#endif\nvec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {\n	vec3 f0 = material.specularColor;\n	float f90 = material.specularF90;\n	float roughness = material.roughness;\n	float alpha = pow2( roughness );\n	vec3 halfDir = normalize( lightDir + viewDir );\n	float dotNL = saturate( dot( normal, lightDir ) );\n	float dotNV = saturate( dot( normal, viewDir ) );\n	float dotNH = saturate( dot( normal, halfDir ) );\n	float dotVH = saturate( dot( viewDir, halfDir ) );\n	vec3 F = F_Schlick( f0, f90, dotVH );\n	#ifdef USE_IRIDESCENCE\n		F = mix( F, material.iridescenceFresnel, material.iridescence );\n	#endif\n	#ifdef USE_ANISOTROPY\n		float dotTL = dot( material.anisotropyT, lightDir );\n		float dotTV = dot( material.anisotropyT, viewDir );\n		float dotTH = dot( material.anisotropyT, halfDir );\n		float dotBL = dot( material.anisotropyB, lightDir );\n		float dotBV = dot( material.anisotropyB, viewDir );\n		float dotBH = dot( material.anisotropyB, halfDir );\n		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );\n		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );\n	#else\n		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );\n		float D = D_GGX( alpha, dotNH );\n	#endif\n	return F * ( V * D );\n}\nvec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {\n	const float LUT_SIZE = 64.0;\n	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;\n	const float LUT_BIAS = 0.5 / LUT_SIZE;\n	float dotNV = saturate( dot( N, V ) );\n	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );\n	uv = uv * LUT_SCALE + LUT_BIAS;\n	return uv;\n}\nfloat LTC_ClippedSphereFormFactor( const in vec3 f ) {\n	float l = length( f );\n	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );\n}\nvec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {\n	float x = dot( v1, v2 );\n	float y = abs( x );\n	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;\n	float b = 3.4175940 + ( 4.1616724 + y ) * y;\n	float v = a / b;\n	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;\n	return cross( v1, v2 ) * theta_sintheta;\n}\nvec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {\n	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];\n	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];\n	vec3 lightNormal = cross( v1, v2 );\n	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );\n	vec3 T1, T2;\n	T1 = normalize( V - N * dot( V, N ) );\n	T2 = - cross( N, T1 );\n	mat3 mat = mInv * transposeMat3( mat3( T1, T2, N ) );\n	vec3 coords[ 4 ];\n	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );\n	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );\n	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );\n	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );\n	coords[ 0 ] = normalize( coords[ 0 ] );\n	coords[ 1 ] = normalize( coords[ 1 ] );\n	coords[ 2 ] = normalize( coords[ 2 ] );\n	coords[ 3 ] = normalize( coords[ 3 ] );\n	vec3 vectorFormFactor = vec3( 0.0 );\n	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );\n	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );\n	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );\n	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );\n	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );\n	return vec3( result );\n}\n#if defined( USE_SHEEN )\nfloat D_Charlie( float roughness, float dotNH ) {\n	float alpha = pow2( roughness );\n	float invAlpha = 1.0 / alpha;\n	float cos2h = dotNH * dotNH;\n	float sin2h = max( 1.0 - cos2h, 0.0078125 );\n	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );\n}\nfloat V_Neubelt( float dotNV, float dotNL ) {\n	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );\n}\nvec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {\n	vec3 halfDir = normalize( lightDir + viewDir );\n	float dotNL = saturate( dot( normal, lightDir ) );\n	float dotNV = saturate( dot( normal, viewDir ) );\n	float dotNH = saturate( dot( normal, halfDir ) );\n	float D = D_Charlie( sheenRoughness, dotNH );\n	float V = V_Neubelt( dotNV, dotNL );\n	return sheenColor * ( D * V );\n}\n#endif\nfloat IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {\n	float dotNV = saturate( dot( normal, viewDir ) );\n	float r2 = roughness * roughness;\n	float a = roughness < 0.25 ? -339.2 * r2 + 161.4 * roughness - 25.9 : -8.48 * r2 + 14.3 * roughness - 9.95;\n	float b = roughness < 0.25 ? 44.0 * r2 - 23.7 * roughness + 3.26 : 1.97 * r2 - 3.27 * roughness + 0.72;\n	float DG = exp( a * dotNV + b ) + ( roughness < 0.25 ? 0.0 : 0.1 * ( roughness - 0.25 ) );\n	return saturate( DG * RECIPROCAL_PI );\n}\nvec2 DFGApprox( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {\n	float dotNV = saturate( dot( normal, viewDir ) );\n	const vec4 c0 = vec4( - 1, - 0.0275, - 0.572, 0.022 );\n	const vec4 c1 = vec4( 1, 0.0425, 1.04, - 0.04 );\n	vec4 r = roughness * c0 + c1;\n	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;\n	vec2 fab = vec2( - 1.04, 1.04 ) * a004 + r.zw;\n	return fab;\n}\nvec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {\n	vec2 fab = DFGApprox( normal, viewDir, roughness );\n	return specularColor * fab.x + specularF90 * fab.y;\n}\n#ifdef USE_IRIDESCENCE\nvoid computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {\n#else\nvoid computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {\n#endif\n	vec2 fab = DFGApprox( normal, viewDir, roughness );\n	#ifdef USE_IRIDESCENCE\n		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );\n	#else\n		vec3 Fr = specularColor;\n	#endif\n	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;\n	float Ess = fab.x + fab.y;\n	float Ems = 1.0 - Ess;\n	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );\n	singleScatter += FssEss;\n	multiScatter += Fms * Ems;\n}\n#if NUM_RECT_AREA_LIGHTS > 0\n	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {\n		vec3 normal = geometryNormal;\n		vec3 viewDir = geometryViewDir;\n		vec3 position = geometryPosition;\n		vec3 lightPos = rectAreaLight.position;\n		vec3 halfWidth = rectAreaLight.halfWidth;\n		vec3 halfHeight = rectAreaLight.halfHeight;\n		vec3 lightColor = rectAreaLight.color;\n		float roughness = material.roughness;\n		vec3 rectCoords[ 4 ];\n		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;\n		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;\n		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;\n		vec2 uv = LTC_Uv( normal, viewDir, roughness );\n		vec4 t1 = texture2D( ltc_1, uv );\n		vec4 t2 = texture2D( ltc_2, uv );\n		mat3 mInv = mat3(\n			vec3( t1.x, 0, t1.y ),\n			vec3(    0, 1,    0 ),\n			vec3( t1.z, 0, t1.w )\n		);\n		vec3 fresnel = ( material.specularColor * t2.x + ( vec3( 1.0 ) - material.specularColor ) * t2.y );\n		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );\n		reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );\n	}\n#endif\nvoid RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {\n	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n	vec3 irradiance = dotNL * directLight.color;\n	#ifdef USE_CLEARCOAT\n		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );\n		vec3 ccIrradiance = dotNLcc * directLight.color;\n		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );\n	#endif\n	#ifdef USE_SHEEN\n		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );\n	#endif\n	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );\n	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\nvoid RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {\n	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}\nvoid RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {\n	#ifdef USE_CLEARCOAT\n		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );\n	#endif\n	#ifdef USE_SHEEN\n		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );\n	#endif\n	vec3 singleScattering = vec3( 0.0 );\n	vec3 multiScattering = vec3( 0.0 );\n	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;\n	#ifdef USE_IRIDESCENCE\n		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnel, material.roughness, singleScattering, multiScattering );\n	#else\n		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScattering, multiScattering );\n	#endif\n	vec3 totalScattering = singleScattering + multiScattering;\n	vec3 diffuse = material.diffuseColor * ( 1.0 - max( max( totalScattering.r, totalScattering.g ), totalScattering.b ) );\n	reflectedLight.indirectSpecular += radiance * singleScattering;\n	reflectedLight.indirectSpecular += multiScattering * cosineWeightedIrradiance;\n	reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;\n}\n#define RE_Direct				RE_Direct_Physical\n#define RE_Direct_RectArea		RE_Direct_RectArea_Physical\n#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical\n#define RE_IndirectSpecular		RE_IndirectSpecular_Physical\nfloat computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {\n	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );\n}", lights_fragment_begin: "\nvec3 geometryPosition = - vViewPosition;\nvec3 geometryNormal = normal;\nvec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );\nvec3 geometryClearcoatNormal = vec3( 0.0 );\n#ifdef USE_CLEARCOAT\n	geometryClearcoatNormal = clearcoatNormal;\n#endif\n#ifdef USE_IRIDESCENCE\n	float dotNVi = saturate( dot( normal, geometryViewDir ) );\n	if ( material.iridescenceThickness == 0.0 ) {\n		material.iridescence = 0.0;\n	} else {\n		material.iridescence = saturate( material.iridescence );\n	}\n	if ( material.iridescence > 0.0 ) {\n		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );\n		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );\n	}\n#endif\nIncidentLight directLight;\n#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )\n	PointLight pointLight;\n	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0\n	PointLightShadow pointLightShadow;\n	#endif\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {\n		pointLight = pointLights[ i ];\n		getPointLightInfo( pointLight, geometryPosition, directLight );\n		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )\n		pointLightShadow = pointLightShadows[ i ];\n		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;\n		#endif\n		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n	}\n	#pragma unroll_loop_end\n#endif\n#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )\n	SpotLight spotLight;\n	vec4 spotColor;\n	vec3 spotLightCoord;\n	bool inSpotLightMap;\n	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0\n	SpotLightShadow spotLightShadow;\n	#endif\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {\n		spotLight = spotLights[ i ];\n		getSpotLightInfo( spotLight, geometryPosition, directLight );\n		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )\n		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX\n		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )\n		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS\n		#else\n		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )\n		#endif\n		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )\n			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;\n			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );\n			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );\n			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;\n		#endif\n		#undef SPOT_LIGHT_MAP_INDEX\n		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )\n		spotLightShadow = spotLightShadows[ i ];\n		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;\n		#endif\n		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n	}\n	#pragma unroll_loop_end\n#endif\n#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )\n	DirectionalLight directionalLight;\n	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n	DirectionalLightShadow directionalLightShadow;\n	#endif\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {\n		directionalLight = directionalLights[ i ];\n		getDirectionalLightInfo( directionalLight, directLight );\n		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )\n		directionalLightShadow = directionalLightShadows[ i ];\n		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;\n		#endif\n		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n	}\n	#pragma unroll_loop_end\n#endif\n#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )\n	RectAreaLight rectAreaLight;\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {\n		rectAreaLight = rectAreaLights[ i ];\n		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n	}\n	#pragma unroll_loop_end\n#endif\n#if defined( RE_IndirectDiffuse )\n	vec3 iblIrradiance = vec3( 0.0 );\n	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );\n	#if defined( USE_LIGHT_PROBES )\n		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );\n	#endif\n	#if ( NUM_HEMI_LIGHTS > 0 )\n		#pragma unroll_loop_start\n		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {\n			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );\n		}\n		#pragma unroll_loop_end\n	#endif\n#endif\n#if defined( RE_IndirectSpecular )\n	vec3 radiance = vec3( 0.0 );\n	vec3 clearcoatRadiance = vec3( 0.0 );\n#endif", lights_fragment_maps: "#if defined( RE_IndirectDiffuse )\n	#ifdef USE_LIGHTMAP\n		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );\n		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;\n		irradiance += lightMapIrradiance;\n	#endif\n	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )\n		iblIrradiance += getIBLIrradiance( geometryNormal );\n	#endif\n#endif\n#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\n	#ifdef USE_ANISOTROPY\n		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );\n	#else\n		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );\n	#endif\n	#ifdef USE_CLEARCOAT\n		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );\n	#endif\n#endif", lights_fragment_end: "#if defined( RE_IndirectDiffuse )\n	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n#endif\n#if defined( RE_IndirectSpecular )\n	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n#endif", logdepthbuf_fragment: "#if defined( USE_LOGDEPTHBUF )\n	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;\n#endif", logdepthbuf_pars_fragment: "#if defined( USE_LOGDEPTHBUF )\n	uniform float logDepthBufFC;\n	varying float vFragDepth;\n	varying float vIsPerspective;\n#endif", logdepthbuf_pars_vertex: "#ifdef USE_LOGDEPTHBUF\n	varying float vFragDepth;\n	varying float vIsPerspective;\n#endif", logdepthbuf_vertex: "#ifdef USE_LOGDEPTHBUF\n	vFragDepth = 1.0 + gl_Position.w;\n	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );\n#endif", map_fragment: "#ifdef USE_MAP\n	vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n	#ifdef DECODE_VIDEO_TEXTURE\n		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );\n	#endif\n	diffuseColor *= sampledDiffuseColor;\n#endif", map_pars_fragment: "#ifdef USE_MAP\n	uniform sampler2D map;\n#endif", map_particle_fragment: "#if defined( USE_MAP ) || defined( USE_ALPHAMAP )\n	#if defined( USE_POINTS_UV )\n		vec2 uv = vUv;\n	#else\n		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;\n	#endif\n#endif\n#ifdef USE_MAP\n	diffuseColor *= texture2D( map, uv );\n#endif\n#ifdef USE_ALPHAMAP\n	diffuseColor.a *= texture2D( alphaMap, uv ).g;\n#endif", map_particle_pars_fragment: "#if defined( USE_POINTS_UV )\n	varying vec2 vUv;\n#else\n	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )\n		uniform mat3 uvTransform;\n	#endif\n#endif\n#ifdef USE_MAP\n	uniform sampler2D map;\n#endif\n#ifdef USE_ALPHAMAP\n	uniform sampler2D alphaMap;\n#endif", metalnessmap_fragment: "float metalnessFactor = metalness;\n#ifdef USE_METALNESSMAP\n	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );\n	metalnessFactor *= texelMetalness.b;\n#endif", metalnessmap_pars_fragment: "#ifdef USE_METALNESSMAP\n	uniform sampler2D metalnessMap;\n#endif", morphinstance_vertex: "#ifdef USE_INSTANCING_MORPH\n	float morphTargetInfluences[ MORPHTARGETS_COUNT ];\n	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;\n	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {\n		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;\n	}\n#endif", morphcolor_vertex: "#if defined( USE_MORPHCOLORS )\n	vColor *= morphTargetBaseInfluence;\n	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {\n		#if defined( USE_COLOR_ALPHA )\n			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];\n		#elif defined( USE_COLOR )\n			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];\n		#endif\n	}\n#endif", morphnormal_vertex: "#ifdef USE_MORPHNORMALS\n	objectNormal *= morphTargetBaseInfluence;\n	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {\n		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];\n	}\n#endif", morphtarget_pars_vertex: "#ifdef USE_MORPHTARGETS\n	#ifndef USE_INSTANCING_MORPH\n		uniform float morphTargetBaseInfluence;\n		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];\n	#endif\n	uniform sampler2DArray morphTargetsTexture;\n	uniform ivec2 morphTargetsTextureSize;\n	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {\n		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;\n		int y = texelIndex / morphTargetsTextureSize.x;\n		int x = texelIndex - y * morphTargetsTextureSize.x;\n		ivec3 morphUV = ivec3( x, y, morphTargetIndex );\n		return texelFetch( morphTargetsTexture, morphUV, 0 );\n	}\n#endif", morphtarget_vertex: "#ifdef USE_MORPHTARGETS\n	transformed *= morphTargetBaseInfluence;\n	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {\n		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];\n	}\n#endif", normal_fragment_begin: "float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;\n#ifdef FLAT_SHADED\n	vec3 fdx = dFdx( vViewPosition );\n	vec3 fdy = dFdy( vViewPosition );\n	vec3 normal = normalize( cross( fdx, fdy ) );\n#else\n	vec3 normal = normalize( vNormal );\n	#ifdef DOUBLE_SIDED\n		normal *= faceDirection;\n	#endif\n#endif\n#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )\n	#ifdef USE_TANGENT\n		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );\n	#else\n		mat3 tbn = getTangentFrame( - vViewPosition, normal,\n		#if defined( USE_NORMALMAP )\n			vNormalMapUv\n		#elif defined( USE_CLEARCOAT_NORMALMAP )\n			vClearcoatNormalMapUv\n		#else\n			vUv\n		#endif\n		);\n	#endif\n	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )\n		tbn[0] *= faceDirection;\n		tbn[1] *= faceDirection;\n	#endif\n#endif\n#ifdef USE_CLEARCOAT_NORMALMAP\n	#ifdef USE_TANGENT\n		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );\n	#else\n		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );\n	#endif\n	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )\n		tbn2[0] *= faceDirection;\n		tbn2[1] *= faceDirection;\n	#endif\n#endif\nvec3 nonPerturbedNormal = normal;", normal_fragment_maps: "#ifdef USE_NORMALMAP_OBJECTSPACE\n	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\n	#ifdef FLIP_SIDED\n		normal = - normal;\n	#endif\n	#ifdef DOUBLE_SIDED\n		normal = normal * faceDirection;\n	#endif\n	normal = normalize( normalMatrix * normal );\n#elif defined( USE_NORMALMAP_TANGENTSPACE )\n	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\n	mapN.xy *= normalScale;\n	normal = normalize( tbn * mapN );\n#elif defined( USE_BUMPMAP )\n	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );\n#endif", normal_pars_fragment: "#ifndef FLAT_SHADED\n	varying vec3 vNormal;\n	#ifdef USE_TANGENT\n		varying vec3 vTangent;\n		varying vec3 vBitangent;\n	#endif\n#endif", normal_pars_vertex: "#ifndef FLAT_SHADED\n	varying vec3 vNormal;\n	#ifdef USE_TANGENT\n		varying vec3 vTangent;\n		varying vec3 vBitangent;\n	#endif\n#endif", normal_vertex: "#ifndef FLAT_SHADED\n	vNormal = normalize( transformedNormal );\n	#ifdef USE_TANGENT\n		vTangent = normalize( transformedTangent );\n		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );\n	#endif\n#endif", normalmap_pars_fragment: "#ifdef USE_NORMALMAP\n	uniform sampler2D normalMap;\n	uniform vec2 normalScale;\n#endif\n#ifdef USE_NORMALMAP_OBJECTSPACE\n	uniform mat3 normalMatrix;\n#endif\n#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )\n	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {\n		vec3 q0 = dFdx( eye_pos.xyz );\n		vec3 q1 = dFdy( eye_pos.xyz );\n		vec2 st0 = dFdx( uv.st );\n		vec2 st1 = dFdy( uv.st );\n		vec3 N = surf_norm;\n		vec3 q1perp = cross( q1, N );\n		vec3 q0perp = cross( N, q0 );\n		vec3 T = q1perp * st0.x + q0perp * st1.x;\n		vec3 B = q1perp * st0.y + q0perp * st1.y;\n		float det = max( dot( T, T ), dot( B, B ) );\n		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );\n		return mat3( T * scale, B * scale, N );\n	}\n#endif", clearcoat_normal_fragment_begin: "#ifdef USE_CLEARCOAT\n	vec3 clearcoatNormal = nonPerturbedNormal;\n#endif", clearcoat_normal_fragment_maps: "#ifdef USE_CLEARCOAT_NORMALMAP\n	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;\n	clearcoatMapN.xy *= clearcoatNormalScale;\n	clearcoatNormal = normalize( tbn2 * clearcoatMapN );\n#endif", clearcoat_pars_fragment: "#ifdef USE_CLEARCOATMAP\n	uniform sampler2D clearcoatMap;\n#endif\n#ifdef USE_CLEARCOAT_NORMALMAP\n	uniform sampler2D clearcoatNormalMap;\n	uniform vec2 clearcoatNormalScale;\n#endif\n#ifdef USE_CLEARCOAT_ROUGHNESSMAP\n	uniform sampler2D clearcoatRoughnessMap;\n#endif", iridescence_pars_fragment: "#ifdef USE_IRIDESCENCEMAP\n	uniform sampler2D iridescenceMap;\n#endif\n#ifdef USE_IRIDESCENCE_THICKNESSMAP\n	uniform sampler2D iridescenceThicknessMap;\n#endif", opaque_fragment: "#ifdef OPAQUE\ndiffuseColor.a = 1.0;\n#endif\n#ifdef USE_TRANSMISSION\ndiffuseColor.a *= material.transmissionAlpha;\n#endif\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );", packing: "vec3 packNormalToRGB( const in vec3 normal ) {\n	return normalize( normal ) * 0.5 + 0.5;\n}\nvec3 unpackRGBToNormal( const in vec3 rgb ) {\n	return 2.0 * rgb.xyz - 1.0;\n}\nconst float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;\nconst float Inv255 = 1. / 255.;\nconst vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );\nconst vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );\nconst vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );\nconst vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );\nvec4 packDepthToRGBA( const in float v ) {\n	if( v <= 0.0 )\n		return vec4( 0., 0., 0., 0. );\n	if( v >= 1.0 )\n		return vec4( 1., 1., 1., 1. );\n	float vuf;\n	float af = modf( v * PackFactors.a, vuf );\n	float bf = modf( vuf * ShiftRight8, vuf );\n	float gf = modf( vuf * ShiftRight8, vuf );\n	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );\n}\nvec3 packDepthToRGB( const in float v ) {\n	if( v <= 0.0 )\n		return vec3( 0., 0., 0. );\n	if( v >= 1.0 )\n		return vec3( 1., 1., 1. );\n	float vuf;\n	float bf = modf( v * PackFactors.b, vuf );\n	float gf = modf( vuf * ShiftRight8, vuf );\n	return vec3( vuf * Inv255, gf * PackUpscale, bf );\n}\nvec2 packDepthToRG( const in float v ) {\n	if( v <= 0.0 )\n		return vec2( 0., 0. );\n	if( v >= 1.0 )\n		return vec2( 1., 1. );\n	float vuf;\n	float gf = modf( v * 256., vuf );\n	return vec2( vuf * Inv255, gf );\n}\nfloat unpackRGBAToDepth( const in vec4 v ) {\n	return dot( v, UnpackFactors4 );\n}\nfloat unpackRGBToDepth( const in vec3 v ) {\n	return dot( v, UnpackFactors3 );\n}\nfloat unpackRGToDepth( const in vec2 v ) {\n	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;\n}\nvec4 pack2HalfToRGBA( const in vec2 v ) {\n	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );\n	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );\n}\nvec2 unpackRGBATo2Half( const in vec4 v ) {\n	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );\n}\nfloat viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {\n	return ( viewZ + near ) / ( near - far );\n}\nfloat orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {\n	return depth * ( near - far ) - near;\n}\nfloat viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {\n	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );\n}\nfloat perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {\n	return ( near * far ) / ( ( far - near ) * depth - far );\n}", premultiplied_alpha_fragment: "#ifdef PREMULTIPLIED_ALPHA\n	gl_FragColor.rgb *= gl_FragColor.a;\n#endif", project_vertex: "vec4 mvPosition = vec4( transformed, 1.0 );\n#ifdef USE_BATCHING\n	mvPosition = batchingMatrix * mvPosition;\n#endif\n#ifdef USE_INSTANCING\n	mvPosition = instanceMatrix * mvPosition;\n#endif\nmvPosition = modelViewMatrix * mvPosition;\ngl_Position = projectionMatrix * mvPosition;", dithering_fragment: "#ifdef DITHERING\n	gl_FragColor.rgb = dithering( gl_FragColor.rgb );\n#endif", dithering_pars_fragment: "#ifdef DITHERING\n	vec3 dithering( vec3 color ) {\n		float grid_position = rand( gl_FragCoord.xy );\n		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );\n		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );\n		return color + dither_shift_RGB;\n	}\n#endif", roughnessmap_fragment: "float roughnessFactor = roughness;\n#ifdef USE_ROUGHNESSMAP\n	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );\n	roughnessFactor *= texelRoughness.g;\n#endif", roughnessmap_pars_fragment: "#ifdef USE_ROUGHNESSMAP\n	uniform sampler2D roughnessMap;\n#endif", shadowmap_pars_fragment: "#if NUM_SPOT_LIGHT_COORDS > 0\n	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];\n#endif\n#if NUM_SPOT_LIGHT_MAPS > 0\n	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];\n#endif\n#ifdef USE_SHADOWMAP\n	#if NUM_DIR_LIGHT_SHADOWS > 0\n		uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];\n		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];\n		struct DirectionalLightShadow {\n			float shadowIntensity;\n			float shadowBias;\n			float shadowNormalBias;\n			float shadowRadius;\n			vec2 shadowMapSize;\n		};\n		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];\n	#endif\n	#if NUM_SPOT_LIGHT_SHADOWS > 0\n		uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];\n		struct SpotLightShadow {\n			float shadowIntensity;\n			float shadowBias;\n			float shadowNormalBias;\n			float shadowRadius;\n			vec2 shadowMapSize;\n		};\n		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];\n	#endif\n	#if NUM_POINT_LIGHT_SHADOWS > 0\n		uniform sampler2D pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];\n		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];\n		struct PointLightShadow {\n			float shadowIntensity;\n			float shadowBias;\n			float shadowNormalBias;\n			float shadowRadius;\n			vec2 shadowMapSize;\n			float shadowCameraNear;\n			float shadowCameraFar;\n		};\n		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];\n	#endif\n	float texture2DCompare( sampler2D depths, vec2 uv, float compare ) {\n		return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );\n	}\n	vec2 texture2DDistribution( sampler2D shadow, vec2 uv ) {\n		return unpackRGBATo2Half( texture2D( shadow, uv ) );\n	}\n	float VSMShadow (sampler2D shadow, vec2 uv, float compare ){\n		float occlusion = 1.0;\n		vec2 distribution = texture2DDistribution( shadow, uv );\n		float hard_shadow = step( compare , distribution.x );\n		if (hard_shadow != 1.0 ) {\n			float distance = compare - distribution.x ;\n			float variance = max( 0.00000, distribution.y * distribution.y );\n			float softness_probability = variance / (variance + distance * distance );			softness_probability = clamp( ( softness_probability - 0.3 ) / ( 0.95 - 0.3 ), 0.0, 1.0 );			occlusion = clamp( max( hard_shadow, softness_probability ), 0.0, 1.0 );\n		}\n		return occlusion;\n	}\n	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {\n		float shadow = 1.0;\n		shadowCoord.xyz /= shadowCoord.w;\n		shadowCoord.z += shadowBias;\n		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;\n		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;\n		if ( frustumTest ) {\n		#if defined( SHADOWMAP_TYPE_PCF )\n			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;\n			float dx0 = - texelSize.x * shadowRadius;\n			float dy0 = - texelSize.y * shadowRadius;\n			float dx1 = + texelSize.x * shadowRadius;\n			float dy1 = + texelSize.y * shadowRadius;\n			float dx2 = dx0 / 2.0;\n			float dy2 = dy0 / 2.0;\n			float dx3 = dx1 / 2.0;\n			float dy3 = dy1 / 2.0;\n			shadow = (\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )\n			) * ( 1.0 / 17.0 );\n		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )\n			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;\n			float dx = texelSize.x;\n			float dy = texelSize.y;\n			vec2 uv = shadowCoord.xy;\n			vec2 f = fract( uv * shadowMapSize + 0.5 );\n			uv -= f * texelSize;\n			shadow = (\n				texture2DCompare( shadowMap, uv, shadowCoord.z ) +\n				texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +\n				texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +\n				mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ),\n					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ),\n					 f.x ) +\n				mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ),\n					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ),\n					 f.x ) +\n				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ),\n					 texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ),\n					 f.y ) +\n				mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ),\n					 texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ),\n					 f.y ) +\n				mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ),\n						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ),\n						  f.x ),\n					 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ),\n						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ),\n						  f.x ),\n					 f.y )\n			) * ( 1.0 / 9.0 );\n		#elif defined( SHADOWMAP_TYPE_VSM )\n			shadow = VSMShadow( shadowMap, shadowCoord.xy, shadowCoord.z );\n		#else\n			shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );\n		#endif\n		}\n		return mix( 1.0, shadow, shadowIntensity );\n	}\n	vec2 cubeToUV( vec3 v, float texelSizeY ) {\n		vec3 absV = abs( v );\n		float scaleToCube = 1.0 / max( absV.x, max( absV.y, absV.z ) );\n		absV *= scaleToCube;\n		v *= scaleToCube * ( 1.0 - 2.0 * texelSizeY );\n		vec2 planar = v.xy;\n		float almostATexel = 1.5 * texelSizeY;\n		float almostOne = 1.0 - almostATexel;\n		if ( absV.z >= almostOne ) {\n			if ( v.z > 0.0 )\n				planar.x = 4.0 - v.x;\n		} else if ( absV.x >= almostOne ) {\n			float signX = sign( v.x );\n			planar.x = v.z * signX + 2.0 * signX;\n		} else if ( absV.y >= almostOne ) {\n			float signY = sign( v.y );\n			planar.x = v.x + 2.0 * signY + 2.0;\n			planar.y = v.z * signY - 2.0;\n		}\n		return vec2( 0.125, 0.25 ) * planar + vec2( 0.375, 0.75 );\n	}\n	float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {\n		float shadow = 1.0;\n		vec3 lightToPosition = shadowCoord.xyz;\n		\n		float lightToPositionLength = length( lightToPosition );\n		if ( lightToPositionLength - shadowCameraFar <= 0.0 && lightToPositionLength - shadowCameraNear >= 0.0 ) {\n			float dp = ( lightToPositionLength - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );			dp += shadowBias;\n			vec3 bd3D = normalize( lightToPosition );\n			vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );\n			#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT ) || defined( SHADOWMAP_TYPE_VSM )\n				vec2 offset = vec2( - 1, 1 ) * shadowRadius * texelSize.y;\n				shadow = (\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyy, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyy, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyx, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyx, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxy, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxy, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxx, texelSize.y ), dp ) +\n					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxx, texelSize.y ), dp )\n				) * ( 1.0 / 9.0 );\n			#else\n				shadow = texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp );\n			#endif\n		}\n		return mix( 1.0, shadow, shadowIntensity );\n	}\n#endif", shadowmap_pars_vertex: "#if NUM_SPOT_LIGHT_COORDS > 0\n	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];\n	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];\n#endif\n#ifdef USE_SHADOWMAP\n	#if NUM_DIR_LIGHT_SHADOWS > 0\n		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];\n		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];\n		struct DirectionalLightShadow {\n			float shadowIntensity;\n			float shadowBias;\n			float shadowNormalBias;\n			float shadowRadius;\n			vec2 shadowMapSize;\n		};\n		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];\n	#endif\n	#if NUM_SPOT_LIGHT_SHADOWS > 0\n		struct SpotLightShadow {\n			float shadowIntensity;\n			float shadowBias;\n			float shadowNormalBias;\n			float shadowRadius;\n			vec2 shadowMapSize;\n		};\n		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];\n	#endif\n	#if NUM_POINT_LIGHT_SHADOWS > 0\n		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];\n		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];\n		struct PointLightShadow {\n			float shadowIntensity;\n			float shadowBias;\n			float shadowNormalBias;\n			float shadowRadius;\n			vec2 shadowMapSize;\n			float shadowCameraNear;\n			float shadowCameraFar;\n		};\n		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];\n	#endif\n#endif", shadowmap_vertex: "#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )\n	vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );\n	vec4 shadowWorldPosition;\n#endif\n#if defined( USE_SHADOWMAP )\n	#if NUM_DIR_LIGHT_SHADOWS > 0\n		#pragma unroll_loop_start\n		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {\n			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );\n			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;\n		}\n		#pragma unroll_loop_end\n	#endif\n	#if NUM_POINT_LIGHT_SHADOWS > 0\n		#pragma unroll_loop_start\n		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {\n			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );\n			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;\n		}\n		#pragma unroll_loop_end\n	#endif\n#endif\n#if NUM_SPOT_LIGHT_COORDS > 0\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {\n		shadowWorldPosition = worldPosition;\n		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )\n			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;\n		#endif\n		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;\n	}\n	#pragma unroll_loop_end\n#endif", shadowmask_pars_fragment: "float getShadowMask() {\n	float shadow = 1.0;\n	#ifdef USE_SHADOWMAP\n	#if NUM_DIR_LIGHT_SHADOWS > 0\n	DirectionalLightShadow directionalLight;\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {\n		directionalLight = directionalLightShadows[ i ];\n		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;\n	}\n	#pragma unroll_loop_end\n	#endif\n	#if NUM_SPOT_LIGHT_SHADOWS > 0\n	SpotLightShadow spotLight;\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {\n		spotLight = spotLightShadows[ i ];\n		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;\n	}\n	#pragma unroll_loop_end\n	#endif\n	#if NUM_POINT_LIGHT_SHADOWS > 0\n	PointLightShadow pointLight;\n	#pragma unroll_loop_start\n	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {\n		pointLight = pointLightShadows[ i ];\n		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;\n	}\n	#pragma unroll_loop_end\n	#endif\n	#endif\n	return shadow;\n}", skinbase_vertex: "#ifdef USE_SKINNING\n	mat4 boneMatX = getBoneMatrix( skinIndex.x );\n	mat4 boneMatY = getBoneMatrix( skinIndex.y );\n	mat4 boneMatZ = getBoneMatrix( skinIndex.z );\n	mat4 boneMatW = getBoneMatrix( skinIndex.w );\n#endif", skinning_pars_vertex: "#ifdef USE_SKINNING\n	uniform mat4 bindMatrix;\n	uniform mat4 bindMatrixInverse;\n	uniform highp sampler2D boneTexture;\n	mat4 getBoneMatrix( const in float i ) {\n		int size = textureSize( boneTexture, 0 ).x;\n		int j = int( i ) * 4;\n		int x = j % size;\n		int y = j / size;\n		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );\n		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );\n		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );\n		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );\n		return mat4( v1, v2, v3, v4 );\n	}\n#endif", skinning_vertex: "#ifdef USE_SKINNING\n	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );\n	vec4 skinned = vec4( 0.0 );\n	skinned += boneMatX * skinVertex * skinWeight.x;\n	skinned += boneMatY * skinVertex * skinWeight.y;\n	skinned += boneMatZ * skinVertex * skinWeight.z;\n	skinned += boneMatW * skinVertex * skinWeight.w;\n	transformed = ( bindMatrixInverse * skinned ).xyz;\n#endif", skinnormal_vertex: "#ifdef USE_SKINNING\n	mat4 skinMatrix = mat4( 0.0 );\n	skinMatrix += skinWeight.x * boneMatX;\n	skinMatrix += skinWeight.y * boneMatY;\n	skinMatrix += skinWeight.z * boneMatZ;\n	skinMatrix += skinWeight.w * boneMatW;\n	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;\n	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;\n	#ifdef USE_TANGENT\n		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;\n	#endif\n#endif", specularmap_fragment: "float specularStrength;\n#ifdef USE_SPECULARMAP\n	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );\n	specularStrength = texelSpecular.r;\n#else\n	specularStrength = 1.0;\n#endif", specularmap_pars_fragment: "#ifdef USE_SPECULARMAP\n	uniform sampler2D specularMap;\n#endif", tonemapping_fragment: "#if defined( TONE_MAPPING )\n	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );\n#endif", tonemapping_pars_fragment: "#ifndef saturate\n#define saturate( a ) clamp( a, 0.0, 1.0 )\n#endif\nuniform float toneMappingExposure;\nvec3 LinearToneMapping( vec3 color ) {\n	return saturate( toneMappingExposure * color );\n}\nvec3 ReinhardToneMapping( vec3 color ) {\n	color *= toneMappingExposure;\n	return saturate( color / ( vec3( 1.0 ) + color ) );\n}\nvec3 CineonToneMapping( vec3 color ) {\n	color *= toneMappingExposure;\n	color = max( vec3( 0.0 ), color - 0.004 );\n	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );\n}\nvec3 RRTAndODTFit( vec3 v ) {\n	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;\n	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;\n	return a / b;\n}\nvec3 ACESFilmicToneMapping( vec3 color ) {\n	const mat3 ACESInputMat = mat3(\n		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),\n		vec3( 0.04823, 0.01566, 0.83777 )\n	);\n	const mat3 ACESOutputMat = mat3(\n		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),\n		vec3( -0.07367, -0.00605,  1.07602 )\n	);\n	color *= toneMappingExposure / 0.6;\n	color = ACESInputMat * color;\n	color = RRTAndODTFit( color );\n	color = ACESOutputMat * color;\n	return saturate( color );\n}\nconst mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(\n	vec3( 1.6605, - 0.1246, - 0.0182 ),\n	vec3( - 0.5876, 1.1329, - 0.1006 ),\n	vec3( - 0.0728, - 0.0083, 1.1187 )\n);\nconst mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(\n	vec3( 0.6274, 0.0691, 0.0164 ),\n	vec3( 0.3293, 0.9195, 0.0880 ),\n	vec3( 0.0433, 0.0113, 0.8956 )\n);\nvec3 agxDefaultContrastApprox( vec3 x ) {\n	vec3 x2 = x * x;\n	vec3 x4 = x2 * x2;\n	return + 15.5 * x4 * x2\n		- 40.14 * x4 * x\n		+ 31.96 * x4\n		- 6.868 * x2 * x\n		+ 0.4298 * x2\n		+ 0.1191 * x\n		- 0.00232;\n}\nvec3 AgXToneMapping( vec3 color ) {\n	const mat3 AgXInsetMatrix = mat3(\n		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),\n		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),\n		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )\n	);\n	const mat3 AgXOutsetMatrix = mat3(\n		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),\n		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),\n		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )\n	);\n	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;\n	color *= toneMappingExposure;\n	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;\n	color = AgXInsetMatrix * color;\n	color = max( color, 1e-10 );	color = log2( color );\n	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );\n	color = clamp( color, 0.0, 1.0 );\n	color = agxDefaultContrastApprox( color );\n	color = AgXOutsetMatrix * color;\n	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );\n	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;\n	color = clamp( color, 0.0, 1.0 );\n	return color;\n}\nvec3 NeutralToneMapping( vec3 color ) {\n	const float StartCompression = 0.8 - 0.04;\n	const float Desaturation = 0.15;\n	color *= toneMappingExposure;\n	float x = min( color.r, min( color.g, color.b ) );\n	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;\n	color -= offset;\n	float peak = max( color.r, max( color.g, color.b ) );\n	if ( peak < StartCompression ) return color;\n	float d = 1. - StartCompression;\n	float newPeak = 1. - d * d / ( peak + d - StartCompression );\n	color *= newPeak / peak;\n	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );\n	return mix( color, vec3( newPeak ), g );\n}\nvec3 CustomToneMapping( vec3 color ) { return color; }", transmission_fragment: "#ifdef USE_TRANSMISSION\n	material.transmission = transmission;\n	material.transmissionAlpha = 1.0;\n	material.thickness = thickness;\n	material.attenuationDistance = attenuationDistance;\n	material.attenuationColor = attenuationColor;\n	#ifdef USE_TRANSMISSIONMAP\n		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;\n	#endif\n	#ifdef USE_THICKNESSMAP\n		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;\n	#endif\n	vec3 pos = vWorldPosition;\n	vec3 v = normalize( cameraPosition - pos );\n	vec3 n = inverseTransformDirection( normal, viewMatrix );\n	vec4 transmitted = getIBLVolumeRefraction(\n		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,\n		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,\n		material.attenuationColor, material.attenuationDistance );\n	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );\n	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );\n#endif", transmission_pars_fragment: "#ifdef USE_TRANSMISSION\n	uniform float transmission;\n	uniform float thickness;\n	uniform float attenuationDistance;\n	uniform vec3 attenuationColor;\n	#ifdef USE_TRANSMISSIONMAP\n		uniform sampler2D transmissionMap;\n	#endif\n	#ifdef USE_THICKNESSMAP\n		uniform sampler2D thicknessMap;\n	#endif\n	uniform vec2 transmissionSamplerSize;\n	uniform sampler2D transmissionSamplerMap;\n	uniform mat4 modelMatrix;\n	uniform mat4 projectionMatrix;\n	varying vec3 vWorldPosition;\n	float w0( float a ) {\n		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );\n	}\n	float w1( float a ) {\n		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );\n	}\n	float w2( float a ){\n		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );\n	}\n	float w3( float a ) {\n		return ( 1.0 / 6.0 ) * ( a * a * a );\n	}\n	float g0( float a ) {\n		return w0( a ) + w1( a );\n	}\n	float g1( float a ) {\n		return w2( a ) + w3( a );\n	}\n	float h0( float a ) {\n		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );\n	}\n	float h1( float a ) {\n		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );\n	}\n	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {\n		uv = uv * texelSize.zw + 0.5;\n		vec2 iuv = floor( uv );\n		vec2 fuv = fract( uv );\n		float g0x = g0( fuv.x );\n		float g1x = g1( fuv.x );\n		float h0x = h0( fuv.x );\n		float h1x = h1( fuv.x );\n		float h0y = h0( fuv.y );\n		float h1y = h1( fuv.y );\n		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;\n		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;\n		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;\n		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;\n		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +\n			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );\n	}\n	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {\n		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );\n		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );\n		vec2 fLodSizeInv = 1.0 / fLodSize;\n		vec2 cLodSizeInv = 1.0 / cLodSize;\n		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );\n		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );\n		return mix( fSample, cSample, fract( lod ) );\n	}\n	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {\n		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );\n		vec3 modelScale;\n		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );\n		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );\n		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );\n		return normalize( refractionVector ) * thickness * modelScale;\n	}\n	float applyIorToRoughness( const in float roughness, const in float ior ) {\n		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );\n	}\n	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {\n		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );\n		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );\n	}\n	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {\n		if ( isinf( attenuationDistance ) ) {\n			return vec3( 1.0 );\n		} else {\n			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;\n			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;\n		}\n	}\n	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,\n		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,\n		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,\n		const in vec3 attenuationColor, const in float attenuationDistance ) {\n		vec4 transmittedLight;\n		vec3 transmittance;\n		#ifdef USE_DISPERSION\n			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;\n			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );\n			for ( int i = 0; i < 3; i ++ ) {\n				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );\n				vec3 refractedRayExit = position + transmissionRay;\n		\n				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );\n				vec2 refractionCoords = ndcPos.xy / ndcPos.w;\n				refractionCoords += 1.0;\n				refractionCoords /= 2.0;\n		\n				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );\n				transmittedLight[ i ] = transmissionSample[ i ];\n				transmittedLight.a += transmissionSample.a;\n				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];\n			}\n			transmittedLight.a /= 3.0;\n		\n		#else\n		\n			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );\n			vec3 refractedRayExit = position + transmissionRay;\n			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );\n			vec2 refractionCoords = ndcPos.xy / ndcPos.w;\n			refractionCoords += 1.0;\n			refractionCoords /= 2.0;\n			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );\n			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );\n		\n		#endif\n		vec3 attenuatedColor = transmittance * transmittedLight.rgb;\n		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );\n		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;\n		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );\n	}\n#endif", uv_pars_fragment: "#if defined( USE_UV ) || defined( USE_ANISOTROPY )\n	varying vec2 vUv;\n#endif\n#ifdef USE_MAP\n	varying vec2 vMapUv;\n#endif\n#ifdef USE_ALPHAMAP\n	varying vec2 vAlphaMapUv;\n#endif\n#ifdef USE_LIGHTMAP\n	varying vec2 vLightMapUv;\n#endif\n#ifdef USE_AOMAP\n	varying vec2 vAoMapUv;\n#endif\n#ifdef USE_BUMPMAP\n	varying vec2 vBumpMapUv;\n#endif\n#ifdef USE_NORMALMAP\n	varying vec2 vNormalMapUv;\n#endif\n#ifdef USE_EMISSIVEMAP\n	varying vec2 vEmissiveMapUv;\n#endif\n#ifdef USE_METALNESSMAP\n	varying vec2 vMetalnessMapUv;\n#endif\n#ifdef USE_ROUGHNESSMAP\n	varying vec2 vRoughnessMapUv;\n#endif\n#ifdef USE_ANISOTROPYMAP\n	varying vec2 vAnisotropyMapUv;\n#endif\n#ifdef USE_CLEARCOATMAP\n	varying vec2 vClearcoatMapUv;\n#endif\n#ifdef USE_CLEARCOAT_NORMALMAP\n	varying vec2 vClearcoatNormalMapUv;\n#endif\n#ifdef USE_CLEARCOAT_ROUGHNESSMAP\n	varying vec2 vClearcoatRoughnessMapUv;\n#endif\n#ifdef USE_IRIDESCENCEMAP\n	varying vec2 vIridescenceMapUv;\n#endif\n#ifdef USE_IRIDESCENCE_THICKNESSMAP\n	varying vec2 vIridescenceThicknessMapUv;\n#endif\n#ifdef USE_SHEEN_COLORMAP\n	varying vec2 vSheenColorMapUv;\n#endif\n#ifdef USE_SHEEN_ROUGHNESSMAP\n	varying vec2 vSheenRoughnessMapUv;\n#endif\n#ifdef USE_SPECULARMAP\n	varying vec2 vSpecularMapUv;\n#endif\n#ifdef USE_SPECULAR_COLORMAP\n	varying vec2 vSpecularColorMapUv;\n#endif\n#ifdef USE_SPECULAR_INTENSITYMAP\n	varying vec2 vSpecularIntensityMapUv;\n#endif\n#ifdef USE_TRANSMISSIONMAP\n	uniform mat3 transmissionMapTransform;\n	varying vec2 vTransmissionMapUv;\n#endif\n#ifdef USE_THICKNESSMAP\n	uniform mat3 thicknessMapTransform;\n	varying vec2 vThicknessMapUv;\n#endif", uv_pars_vertex: "#if defined( USE_UV ) || defined( USE_ANISOTROPY )\n	varying vec2 vUv;\n#endif\n#ifdef USE_MAP\n	uniform mat3 mapTransform;\n	varying vec2 vMapUv;\n#endif\n#ifdef USE_ALPHAMAP\n	uniform mat3 alphaMapTransform;\n	varying vec2 vAlphaMapUv;\n#endif\n#ifdef USE_LIGHTMAP\n	uniform mat3 lightMapTransform;\n	varying vec2 vLightMapUv;\n#endif\n#ifdef USE_AOMAP\n	uniform mat3 aoMapTransform;\n	varying vec2 vAoMapUv;\n#endif\n#ifdef USE_BUMPMAP\n	uniform mat3 bumpMapTransform;\n	varying vec2 vBumpMapUv;\n#endif\n#ifdef USE_NORMALMAP\n	uniform mat3 normalMapTransform;\n	varying vec2 vNormalMapUv;\n#endif\n#ifdef USE_DISPLACEMENTMAP\n	uniform mat3 displacementMapTransform;\n	varying vec2 vDisplacementMapUv;\n#endif\n#ifdef USE_EMISSIVEMAP\n	uniform mat3 emissiveMapTransform;\n	varying vec2 vEmissiveMapUv;\n#endif\n#ifdef USE_METALNESSMAP\n	uniform mat3 metalnessMapTransform;\n	varying vec2 vMetalnessMapUv;\n#endif\n#ifdef USE_ROUGHNESSMAP\n	uniform mat3 roughnessMapTransform;\n	varying vec2 vRoughnessMapUv;\n#endif\n#ifdef USE_ANISOTROPYMAP\n	uniform mat3 anisotropyMapTransform;\n	varying vec2 vAnisotropyMapUv;\n#endif\n#ifdef USE_CLEARCOATMAP\n	uniform mat3 clearcoatMapTransform;\n	varying vec2 vClearcoatMapUv;\n#endif\n#ifdef USE_CLEARCOAT_NORMALMAP\n	uniform mat3 clearcoatNormalMapTransform;\n	varying vec2 vClearcoatNormalMapUv;\n#endif\n#ifdef USE_CLEARCOAT_ROUGHNESSMAP\n	uniform mat3 clearcoatRoughnessMapTransform;\n	varying vec2 vClearcoatRoughnessMapUv;\n#endif\n#ifdef USE_SHEEN_COLORMAP\n	uniform mat3 sheenColorMapTransform;\n	varying vec2 vSheenColorMapUv;\n#endif\n#ifdef USE_SHEEN_ROUGHNESSMAP\n	uniform mat3 sheenRoughnessMapTransform;\n	varying vec2 vSheenRoughnessMapUv;\n#endif\n#ifdef USE_IRIDESCENCEMAP\n	uniform mat3 iridescenceMapTransform;\n	varying vec2 vIridescenceMapUv;\n#endif\n#ifdef USE_IRIDESCENCE_THICKNESSMAP\n	uniform mat3 iridescenceThicknessMapTransform;\n	varying vec2 vIridescenceThicknessMapUv;\n#endif\n#ifdef USE_SPECULARMAP\n	uniform mat3 specularMapTransform;\n	varying vec2 vSpecularMapUv;\n#endif\n#ifdef USE_SPECULAR_COLORMAP\n	uniform mat3 specularColorMapTransform;\n	varying vec2 vSpecularColorMapUv;\n#endif\n#ifdef USE_SPECULAR_INTENSITYMAP\n	uniform mat3 specularIntensityMapTransform;\n	varying vec2 vSpecularIntensityMapUv;\n#endif\n#ifdef USE_TRANSMISSIONMAP\n	uniform mat3 transmissionMapTransform;\n	varying vec2 vTransmissionMapUv;\n#endif\n#ifdef USE_THICKNESSMAP\n	uniform mat3 thicknessMapTransform;\n	varying vec2 vThicknessMapUv;\n#endif", uv_vertex: "#if defined( USE_UV ) || defined( USE_ANISOTROPY )\n	vUv = vec3( uv, 1 ).xy;\n#endif\n#ifdef USE_MAP\n	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_ALPHAMAP\n	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_LIGHTMAP\n	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_AOMAP\n	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_BUMPMAP\n	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_NORMALMAP\n	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_DISPLACEMENTMAP\n	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_EMISSIVEMAP\n	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_METALNESSMAP\n	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_ROUGHNESSMAP\n	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_ANISOTROPYMAP\n	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_CLEARCOATMAP\n	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_CLEARCOAT_NORMALMAP\n	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_CLEARCOAT_ROUGHNESSMAP\n	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_IRIDESCENCEMAP\n	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_IRIDESCENCE_THICKNESSMAP\n	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_SHEEN_COLORMAP\n	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_SHEEN_ROUGHNESSMAP\n	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_SPECULARMAP\n	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_SPECULAR_COLORMAP\n	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_SPECULAR_INTENSITYMAP\n	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_TRANSMISSIONMAP\n	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;\n#endif\n#ifdef USE_THICKNESSMAP\n	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;\n#endif", worldpos_vertex: "#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0\n	vec4 worldPosition = vec4( transformed, 1.0 );\n	#ifdef USE_BATCHING\n		worldPosition = batchingMatrix * worldPosition;\n	#endif\n	#ifdef USE_INSTANCING\n		worldPosition = instanceMatrix * worldPosition;\n	#endif\n	worldPosition = modelMatrix * worldPosition;\n#endif", background_vert: "varying vec2 vUv;\nuniform mat3 uvTransform;\nvoid main() {\n	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;\n	gl_Position = vec4( position.xy, 1.0, 1.0 );\n}", background_frag: "uniform sampler2D t2D;\nuniform float backgroundIntensity;\nvarying vec2 vUv;\nvoid main() {\n	vec4 texColor = texture2D( t2D, vUv );\n	#ifdef DECODE_VIDEO_TEXTURE\n		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );\n	#endif\n	texColor.rgb *= backgroundIntensity;\n	gl_FragColor = texColor;\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n}", backgroundCube_vert: "varying vec3 vWorldDirection;\n#include <common>\nvoid main() {\n	vWorldDirection = transformDirection( position, modelMatrix );\n	#include <begin_vertex>\n	#include <project_vertex>\n	gl_Position.z = gl_Position.w;\n}", backgroundCube_frag: "#ifdef ENVMAP_TYPE_CUBE\n	uniform samplerCube envMap;\n#elif defined( ENVMAP_TYPE_CUBE_UV )\n	uniform sampler2D envMap;\n#endif\nuniform float flipEnvMap;\nuniform float backgroundBlurriness;\nuniform float backgroundIntensity;\nuniform mat3 backgroundRotation;\nvarying vec3 vWorldDirection;\n#include <cube_uv_reflection_fragment>\nvoid main() {\n	#ifdef ENVMAP_TYPE_CUBE\n		vec4 texColor = textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) );\n	#elif defined( ENVMAP_TYPE_CUBE_UV )\n		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );\n	#else\n		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );\n	#endif\n	texColor.rgb *= backgroundIntensity;\n	gl_FragColor = texColor;\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n}", cube_vert: "varying vec3 vWorldDirection;\n#include <common>\nvoid main() {\n	vWorldDirection = transformDirection( position, modelMatrix );\n	#include <begin_vertex>\n	#include <project_vertex>\n	gl_Position.z = gl_Position.w;\n}", cube_frag: "uniform samplerCube tCube;\nuniform float tFlip;\nuniform float opacity;\nvarying vec3 vWorldDirection;\nvoid main() {\n	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );\n	gl_FragColor = texColor;\n	gl_FragColor.a *= opacity;\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n}", depth_vert: "#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvarying vec2 vHighPrecisionZW;\nvoid main() {\n	#include <uv_vertex>\n	#include <batching_vertex>\n	#include <skinbase_vertex>\n	#include <morphinstance_vertex>\n	#ifdef USE_DISPLACEMENTMAP\n		#include <beginnormal_vertex>\n		#include <morphnormal_vertex>\n		#include <skinnormal_vertex>\n	#endif\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	vHighPrecisionZW = gl_Position.zw;\n}", depth_frag: "#if DEPTH_PACKING == 3200\n	uniform float opacity;\n#endif\n#include <common>\n#include <packing>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvarying vec2 vHighPrecisionZW;\nvoid main() {\n	vec4 diffuseColor = vec4( 1.0 );\n	#include <clipping_planes_fragment>\n	#if DEPTH_PACKING == 3200\n		diffuseColor.a = opacity;\n	#endif\n	#include <map_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <logdepthbuf_fragment>\n	float fragCoordZ = 0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5;\n	#if DEPTH_PACKING == 3200\n		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );\n	#elif DEPTH_PACKING == 3201\n		gl_FragColor = packDepthToRGBA( fragCoordZ );\n	#elif DEPTH_PACKING == 3202\n		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );\n	#elif DEPTH_PACKING == 3203\n		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );\n	#endif\n}", distanceRGBA_vert: "#define DISTANCE\nvarying vec3 vWorldPosition;\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <batching_vertex>\n	#include <skinbase_vertex>\n	#include <morphinstance_vertex>\n	#ifdef USE_DISPLACEMENTMAP\n		#include <beginnormal_vertex>\n		#include <morphnormal_vertex>\n		#include <skinnormal_vertex>\n	#endif\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <worldpos_vertex>\n	#include <clipping_planes_vertex>\n	vWorldPosition = worldPosition.xyz;\n}", distanceRGBA_frag: "#define DISTANCE\nuniform vec3 referencePosition;\nuniform float nearDistance;\nuniform float farDistance;\nvarying vec3 vWorldPosition;\n#include <common>\n#include <packing>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main () {\n	vec4 diffuseColor = vec4( 1.0 );\n	#include <clipping_planes_fragment>\n	#include <map_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	float dist = length( vWorldPosition - referencePosition );\n	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );\n	dist = saturate( dist );\n	gl_FragColor = packDepthToRGBA( dist );\n}", equirect_vert: "varying vec3 vWorldDirection;\n#include <common>\nvoid main() {\n	vWorldDirection = transformDirection( position, modelMatrix );\n	#include <begin_vertex>\n	#include <project_vertex>\n}", equirect_frag: "uniform sampler2D tEquirect;\nvarying vec3 vWorldDirection;\n#include <common>\nvoid main() {\n	vec3 direction = normalize( vWorldDirection );\n	vec2 sampleUV = equirectUv( direction );\n	gl_FragColor = texture2D( tEquirect, sampleUV );\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n}", linedashed_vert: "uniform float scale;\nattribute float lineDistance;\nvarying float vLineDistance;\n#include <common>\n#include <uv_pars_vertex>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	vLineDistance = scale * lineDistance;\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	#include <fog_vertex>\n}", linedashed_frag: "uniform vec3 diffuse;\nuniform float opacity;\nuniform float dashSize;\nuniform float totalSize;\nvarying float vLineDistance;\n#include <common>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <fog_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	if ( mod( vLineDistance, totalSize ) > dashSize ) {\n		discard;\n	}\n	vec3 outgoingLight = vec3( 0.0 );\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	outgoingLight = diffuseColor.rgb;\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n}", meshbasic_vert: "#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <envmap_pars_vertex>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <batching_vertex>\n	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )\n		#include <beginnormal_vertex>\n		#include <morphnormal_vertex>\n		#include <skinbase_vertex>\n		#include <skinnormal_vertex>\n		#include <defaultnormal_vertex>\n	#endif\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	#include <worldpos_vertex>\n	#include <envmap_vertex>\n	#include <fog_vertex>\n}", meshbasic_frag: "uniform vec3 diffuse;\nuniform float opacity;\n#ifndef FLAT_SHADED\n	varying vec3 vNormal;\n#endif\n#include <common>\n#include <dithering_pars_fragment>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <aomap_pars_fragment>\n#include <lightmap_pars_fragment>\n#include <envmap_common_pars_fragment>\n#include <envmap_pars_fragment>\n#include <fog_pars_fragment>\n#include <specularmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <specularmap_fragment>\n	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );\n	#ifdef USE_LIGHTMAP\n		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );\n		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;\n	#else\n		reflectedLight.indirectDiffuse += vec3( 1.0 );\n	#endif\n	#include <aomap_fragment>\n	reflectedLight.indirectDiffuse *= diffuseColor.rgb;\n	vec3 outgoingLight = reflectedLight.indirectDiffuse;\n	#include <envmap_fragment>\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n	#include <dithering_fragment>\n}", meshlambert_vert: "#define LAMBERT\nvarying vec3 vViewPosition;\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <envmap_pars_vertex>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <normal_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <shadowmap_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <normal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	vViewPosition = - mvPosition.xyz;\n	#include <worldpos_vertex>\n	#include <envmap_vertex>\n	#include <shadowmap_vertex>\n	#include <fog_vertex>\n}", meshlambert_frag: "#define LAMBERT\nuniform vec3 diffuse;\nuniform vec3 emissive;\nuniform float opacity;\n#include <common>\n#include <packing>\n#include <dithering_pars_fragment>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <aomap_pars_fragment>\n#include <lightmap_pars_fragment>\n#include <emissivemap_pars_fragment>\n#include <envmap_common_pars_fragment>\n#include <envmap_pars_fragment>\n#include <fog_pars_fragment>\n#include <bsdfs>\n#include <lights_pars_begin>\n#include <normal_pars_fragment>\n#include <lights_lambert_pars_fragment>\n#include <shadowmap_pars_fragment>\n#include <bumpmap_pars_fragment>\n#include <normalmap_pars_fragment>\n#include <specularmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );\n	vec3 totalEmissiveRadiance = emissive;\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <specularmap_fragment>\n	#include <normal_fragment_begin>\n	#include <normal_fragment_maps>\n	#include <emissivemap_fragment>\n	#include <lights_lambert_fragment>\n	#include <lights_fragment_begin>\n	#include <lights_fragment_maps>\n	#include <lights_fragment_end>\n	#include <aomap_fragment>\n	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;\n	#include <envmap_fragment>\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n	#include <dithering_fragment>\n}", meshmatcap_vert: "#define MATCAP\nvarying vec3 vViewPosition;\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <color_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <fog_pars_vertex>\n#include <normal_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <normal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	#include <fog_vertex>\n	vViewPosition = - mvPosition.xyz;\n}", meshmatcap_frag: "#define MATCAP\nuniform vec3 diffuse;\nuniform float opacity;\nuniform sampler2D matcap;\nvarying vec3 vViewPosition;\n#include <common>\n#include <dithering_pars_fragment>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <fog_pars_fragment>\n#include <normal_pars_fragment>\n#include <bumpmap_pars_fragment>\n#include <normalmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <normal_fragment_begin>\n	#include <normal_fragment_maps>\n	vec3 viewDir = normalize( vViewPosition );\n	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );\n	vec3 y = cross( viewDir, x );\n	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;\n	#ifdef USE_MATCAP\n		vec4 matcapColor = texture2D( matcap, uv );\n	#else\n		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );\n	#endif\n	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n	#include <dithering_fragment>\n}", meshnormal_vert: "#define NORMAL\n#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )\n	varying vec3 vViewPosition;\n#endif\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <normal_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphinstance_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <normal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )\n	vViewPosition = - mvPosition.xyz;\n#endif\n}", meshnormal_frag: "#define NORMAL\nuniform float opacity;\n#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )\n	varying vec3 vViewPosition;\n#endif\n#include <packing>\n#include <uv_pars_fragment>\n#include <normal_pars_fragment>\n#include <bumpmap_pars_fragment>\n#include <normalmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );\n	#include <clipping_planes_fragment>\n	#include <logdepthbuf_fragment>\n	#include <normal_fragment_begin>\n	#include <normal_fragment_maps>\n	gl_FragColor = vec4( packNormalToRGB( normal ), diffuseColor.a );\n	#ifdef OPAQUE\n		gl_FragColor.a = 1.0;\n	#endif\n}", meshphong_vert: "#define PHONG\nvarying vec3 vViewPosition;\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <envmap_pars_vertex>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <normal_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <shadowmap_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphcolor_vertex>\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphinstance_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <normal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	vViewPosition = - mvPosition.xyz;\n	#include <worldpos_vertex>\n	#include <envmap_vertex>\n	#include <shadowmap_vertex>\n	#include <fog_vertex>\n}", meshphong_frag: "#define PHONG\nuniform vec3 diffuse;\nuniform vec3 emissive;\nuniform vec3 specular;\nuniform float shininess;\nuniform float opacity;\n#include <common>\n#include <packing>\n#include <dithering_pars_fragment>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <aomap_pars_fragment>\n#include <lightmap_pars_fragment>\n#include <emissivemap_pars_fragment>\n#include <envmap_common_pars_fragment>\n#include <envmap_pars_fragment>\n#include <fog_pars_fragment>\n#include <bsdfs>\n#include <lights_pars_begin>\n#include <normal_pars_fragment>\n#include <lights_phong_pars_fragment>\n#include <shadowmap_pars_fragment>\n#include <bumpmap_pars_fragment>\n#include <normalmap_pars_fragment>\n#include <specularmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );\n	vec3 totalEmissiveRadiance = emissive;\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <specularmap_fragment>\n	#include <normal_fragment_begin>\n	#include <normal_fragment_maps>\n	#include <emissivemap_fragment>\n	#include <lights_phong_fragment>\n	#include <lights_fragment_begin>\n	#include <lights_fragment_maps>\n	#include <lights_fragment_end>\n	#include <aomap_fragment>\n	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;\n	#include <envmap_fragment>\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n	#include <dithering_fragment>\n}", meshphysical_vert: "#define STANDARD\nvarying vec3 vViewPosition;\n#ifdef USE_TRANSMISSION\n	varying vec3 vWorldPosition;\n#endif\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <normal_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <shadowmap_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <normal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	vViewPosition = - mvPosition.xyz;\n	#include <worldpos_vertex>\n	#include <shadowmap_vertex>\n	#include <fog_vertex>\n#ifdef USE_TRANSMISSION\n	vWorldPosition = worldPosition.xyz;\n#endif\n}", meshphysical_frag: "#define STANDARD\n#ifdef PHYSICAL\n	#define IOR\n	#define USE_SPECULAR\n#endif\nuniform vec3 diffuse;\nuniform vec3 emissive;\nuniform float roughness;\nuniform float metalness;\nuniform float opacity;\n#ifdef IOR\n	uniform float ior;\n#endif\n#ifdef USE_SPECULAR\n	uniform float specularIntensity;\n	uniform vec3 specularColor;\n	#ifdef USE_SPECULAR_COLORMAP\n		uniform sampler2D specularColorMap;\n	#endif\n	#ifdef USE_SPECULAR_INTENSITYMAP\n		uniform sampler2D specularIntensityMap;\n	#endif\n#endif\n#ifdef USE_CLEARCOAT\n	uniform float clearcoat;\n	uniform float clearcoatRoughness;\n#endif\n#ifdef USE_DISPERSION\n	uniform float dispersion;\n#endif\n#ifdef USE_IRIDESCENCE\n	uniform float iridescence;\n	uniform float iridescenceIOR;\n	uniform float iridescenceThicknessMinimum;\n	uniform float iridescenceThicknessMaximum;\n#endif\n#ifdef USE_SHEEN\n	uniform vec3 sheenColor;\n	uniform float sheenRoughness;\n	#ifdef USE_SHEEN_COLORMAP\n		uniform sampler2D sheenColorMap;\n	#endif\n	#ifdef USE_SHEEN_ROUGHNESSMAP\n		uniform sampler2D sheenRoughnessMap;\n	#endif\n#endif\n#ifdef USE_ANISOTROPY\n	uniform vec2 anisotropyVector;\n	#ifdef USE_ANISOTROPYMAP\n		uniform sampler2D anisotropyMap;\n	#endif\n#endif\nvarying vec3 vViewPosition;\n#include <common>\n#include <packing>\n#include <dithering_pars_fragment>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <aomap_pars_fragment>\n#include <lightmap_pars_fragment>\n#include <emissivemap_pars_fragment>\n#include <iridescence_fragment>\n#include <cube_uv_reflection_fragment>\n#include <envmap_common_pars_fragment>\n#include <envmap_physical_pars_fragment>\n#include <fog_pars_fragment>\n#include <lights_pars_begin>\n#include <normal_pars_fragment>\n#include <lights_physical_pars_fragment>\n#include <transmission_pars_fragment>\n#include <shadowmap_pars_fragment>\n#include <bumpmap_pars_fragment>\n#include <normalmap_pars_fragment>\n#include <clearcoat_pars_fragment>\n#include <iridescence_pars_fragment>\n#include <roughnessmap_pars_fragment>\n#include <metalnessmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );\n	vec3 totalEmissiveRadiance = emissive;\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <roughnessmap_fragment>\n	#include <metalnessmap_fragment>\n	#include <normal_fragment_begin>\n	#include <normal_fragment_maps>\n	#include <clearcoat_normal_fragment_begin>\n	#include <clearcoat_normal_fragment_maps>\n	#include <emissivemap_fragment>\n	#include <lights_physical_fragment>\n	#include <lights_fragment_begin>\n	#include <lights_fragment_maps>\n	#include <lights_fragment_end>\n	#include <aomap_fragment>\n	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;\n	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;\n	#include <transmission_fragment>\n	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;\n	#ifdef USE_SHEEN\n		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );\n		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecularDirect + sheenSpecularIndirect;\n	#endif\n	#ifdef USE_CLEARCOAT\n		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );\n		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );\n		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;\n	#endif\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n	#include <dithering_fragment>\n}", meshtoon_vert: "#define TOON\nvarying vec3 vViewPosition;\n#include <common>\n#include <batching_pars_vertex>\n#include <uv_pars_vertex>\n#include <displacementmap_pars_vertex>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <normal_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <shadowmap_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <normal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <displacementmap_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	vViewPosition = - mvPosition.xyz;\n	#include <worldpos_vertex>\n	#include <shadowmap_vertex>\n	#include <fog_vertex>\n}", meshtoon_frag: "#define TOON\nuniform vec3 diffuse;\nuniform vec3 emissive;\nuniform float opacity;\n#include <common>\n#include <packing>\n#include <dithering_pars_fragment>\n#include <color_pars_fragment>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <aomap_pars_fragment>\n#include <lightmap_pars_fragment>\n#include <emissivemap_pars_fragment>\n#include <gradientmap_pars_fragment>\n#include <fog_pars_fragment>\n#include <bsdfs>\n#include <lights_pars_begin>\n#include <normal_pars_fragment>\n#include <lights_toon_pars_fragment>\n#include <shadowmap_pars_fragment>\n#include <bumpmap_pars_fragment>\n#include <normalmap_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );\n	vec3 totalEmissiveRadiance = emissive;\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <color_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	#include <normal_fragment_begin>\n	#include <normal_fragment_maps>\n	#include <emissivemap_fragment>\n	#include <lights_toon_fragment>\n	#include <lights_fragment_begin>\n	#include <lights_fragment_maps>\n	#include <lights_fragment_end>\n	#include <aomap_fragment>\n	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n	#include <dithering_fragment>\n}", points_vert: "uniform float size;\nuniform float scale;\n#include <common>\n#include <color_pars_vertex>\n#include <fog_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\n#ifdef USE_POINTS_UV\n	varying vec2 vUv;\n	uniform mat3 uvTransform;\n#endif\nvoid main() {\n	#ifdef USE_POINTS_UV\n		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;\n	#endif\n	#include <color_vertex>\n	#include <morphinstance_vertex>\n	#include <morphcolor_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <project_vertex>\n	gl_PointSize = size;\n	#ifdef USE_SIZEATTENUATION\n		bool isPerspective = isPerspectiveMatrix( projectionMatrix );\n		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );\n	#endif\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	#include <worldpos_vertex>\n	#include <fog_vertex>\n}", points_frag: "uniform vec3 diffuse;\nuniform float opacity;\n#include <common>\n#include <color_pars_fragment>\n#include <map_particle_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <fog_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	vec3 outgoingLight = vec3( 0.0 );\n	#include <logdepthbuf_fragment>\n	#include <map_particle_fragment>\n	#include <color_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	outgoingLight = diffuseColor.rgb;\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n	#include <premultiplied_alpha_fragment>\n}", shadow_vert: "#include <common>\n#include <batching_pars_vertex>\n#include <fog_pars_vertex>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <shadowmap_pars_vertex>\nvoid main() {\n	#include <batching_vertex>\n	#include <beginnormal_vertex>\n	#include <morphinstance_vertex>\n	#include <morphnormal_vertex>\n	#include <skinbase_vertex>\n	#include <skinnormal_vertex>\n	#include <defaultnormal_vertex>\n	#include <begin_vertex>\n	#include <morphtarget_vertex>\n	#include <skinning_vertex>\n	#include <project_vertex>\n	#include <logdepthbuf_vertex>\n	#include <worldpos_vertex>\n	#include <shadowmap_vertex>\n	#include <fog_vertex>\n}", shadow_frag: "uniform vec3 color;\nuniform float opacity;\n#include <common>\n#include <packing>\n#include <fog_pars_fragment>\n#include <bsdfs>\n#include <lights_pars_begin>\n#include <logdepthbuf_pars_fragment>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nvoid main() {\n	#include <logdepthbuf_fragment>\n	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n}", sprite_vert: "uniform float rotation;\nuniform vec2 center;\n#include <common>\n#include <uv_pars_vertex>\n#include <fog_pars_vertex>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\nvoid main() {\n	#include <uv_vertex>\n	vec4 mvPosition = modelViewMatrix[ 3 ];\n	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );\n	#ifndef USE_SIZEATTENUATION\n		bool isPerspective = isPerspectiveMatrix( projectionMatrix );\n		if ( isPerspective ) scale *= - mvPosition.z;\n	#endif\n	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;\n	vec2 rotatedPosition;\n	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;\n	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;\n	mvPosition.xy += rotatedPosition;\n	gl_Position = projectionMatrix * mvPosition;\n	#include <logdepthbuf_vertex>\n	#include <clipping_planes_vertex>\n	#include <fog_vertex>\n}", sprite_frag: "uniform vec3 diffuse;\nuniform float opacity;\n#include <common>\n#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>\n#include <alphahash_pars_fragment>\n#include <fog_pars_fragment>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\nvoid main() {\n	vec4 diffuseColor = vec4( diffuse, opacity );\n	#include <clipping_planes_fragment>\n	vec3 outgoingLight = vec3( 0.0 );\n	#include <logdepthbuf_fragment>\n	#include <map_fragment>\n	#include <alphamap_fragment>\n	#include <alphatest_fragment>\n	#include <alphahash_fragment>\n	outgoingLight = diffuseColor.rgb;\n	#include <opaque_fragment>\n	#include <tonemapping_fragment>\n	#include <colorspace_fragment>\n	#include <fog_fragment>\n}" };
var da = { common: { diffuse: { value: new Kr(16777215) }, opacity: { value: 1 }, map: { value: null }, mapTransform: { value: new Kn() }, alphaMap: { value: null }, alphaMapTransform: { value: new Kn() }, alphaTest: { value: 0 } }, specularmap: { specularMap: { value: null }, specularMapTransform: { value: new Kn() } }, envmap: { envMap: { value: null }, envMapRotation: { value: new Kn() }, flipEnvMap: { value: -1 }, reflectivity: { value: 1 }, ior: { value: 1.5 }, refractionRatio: { value: 0.98 } }, aomap: { aoMap: { value: null }, aoMapIntensity: { value: 1 }, aoMapTransform: { value: new Kn() } }, lightmap: { lightMap: { value: null }, lightMapIntensity: { value: 1 }, lightMapTransform: { value: new Kn() } }, bumpmap: { bumpMap: { value: null }, bumpMapTransform: { value: new Kn() }, bumpScale: { value: 1 } }, normalmap: { normalMap: { value: null }, normalMapTransform: { value: new Kn() }, normalScale: { value: new Jn(1, 1) } }, displacementmap: { displacementMap: { value: null }, displacementMapTransform: { value: new Kn() }, displacementScale: { value: 1 }, displacementBias: { value: 0 } }, emissivemap: { emissiveMap: { value: null }, emissiveMapTransform: { value: new Kn() } }, metalnessmap: { metalnessMap: { value: null }, metalnessMapTransform: { value: new Kn() } }, roughnessmap: { roughnessMap: { value: null }, roughnessMapTransform: { value: new Kn() } }, gradientmap: { gradientMap: { value: null } }, fog: { fogDensity: { value: 25e-5 }, fogNear: { value: 1 }, fogFar: { value: 2e3 }, fogColor: { value: new Kr(16777215) } }, lights: { ambientLightColor: { value: [] }, lightProbe: { value: [] }, directionalLights: { value: [], properties: { direction: {}, color: {} } }, directionalLightShadows: { value: [], properties: { shadowIntensity: 1, shadowBias: {}, shadowNormalBias: {}, shadowRadius: {}, shadowMapSize: {} } }, directionalShadowMap: { value: [] }, directionalShadowMatrix: { value: [] }, spotLights: { value: [], properties: { color: {}, position: {}, direction: {}, distance: {}, coneCos: {}, penumbraCos: {}, decay: {} } }, spotLightShadows: { value: [], properties: { shadowIntensity: 1, shadowBias: {}, shadowNormalBias: {}, shadowRadius: {}, shadowMapSize: {} } }, spotLightMap: { value: [] }, spotShadowMap: { value: [] }, spotLightMatrix: { value: [] }, pointLights: { value: [], properties: { color: {}, position: {}, decay: {}, distance: {} } }, pointLightShadows: { value: [], properties: { shadowIntensity: 1, shadowBias: {}, shadowNormalBias: {}, shadowRadius: {}, shadowMapSize: {}, shadowCameraNear: {}, shadowCameraFar: {} } }, pointShadowMap: { value: [] }, pointShadowMatrix: { value: [] }, hemisphereLights: { value: [], properties: { direction: {}, skyColor: {}, groundColor: {} } }, rectAreaLights: { value: [], properties: { color: {}, position: {}, width: {}, height: {} } }, ltc_1: { value: null }, ltc_2: { value: null } }, points: { diffuse: { value: new Kr(16777215) }, opacity: { value: 1 }, size: { value: 1 }, scale: { value: 1 }, map: { value: null }, alphaMap: { value: null }, alphaMapTransform: { value: new Kn() }, alphaTest: { value: 0 }, uvTransform: { value: new Kn() } }, sprite: { diffuse: { value: new Kr(16777215) }, opacity: { value: 1 }, center: { value: new Jn(0.5, 0.5) }, rotation: { value: 0 }, map: { value: null }, mapTransform: { value: new Kn() }, alphaMap: { value: null }, alphaMapTransform: { value: new Kn() }, alphaTest: { value: 0 } } };
var pa = { basic: { uniforms: Hs([da.common, da.specularmap, da.envmap, da.aomap, da.lightmap, da.fog]), vertexShader: ua.meshbasic_vert, fragmentShader: ua.meshbasic_frag }, lambert: { uniforms: Hs([da.common, da.specularmap, da.envmap, da.aomap, da.lightmap, da.emissivemap, da.bumpmap, da.normalmap, da.displacementmap, da.fog, da.lights, { emissive: { value: new Kr(0) } }]), vertexShader: ua.meshlambert_vert, fragmentShader: ua.meshlambert_frag }, phong: { uniforms: Hs([da.common, da.specularmap, da.envmap, da.aomap, da.lightmap, da.emissivemap, da.bumpmap, da.normalmap, da.displacementmap, da.fog, da.lights, { emissive: { value: new Kr(0) }, specular: { value: new Kr(1118481) }, shininess: { value: 30 } }]), vertexShader: ua.meshphong_vert, fragmentShader: ua.meshphong_frag }, standard: { uniforms: Hs([da.common, da.envmap, da.aomap, da.lightmap, da.emissivemap, da.bumpmap, da.normalmap, da.displacementmap, da.roughnessmap, da.metalnessmap, da.fog, da.lights, { emissive: { value: new Kr(0) }, roughness: { value: 1 }, metalness: { value: 0 }, envMapIntensity: { value: 1 } }]), vertexShader: ua.meshphysical_vert, fragmentShader: ua.meshphysical_frag }, toon: { uniforms: Hs([da.common, da.aomap, da.lightmap, da.emissivemap, da.bumpmap, da.normalmap, da.displacementmap, da.gradientmap, da.fog, da.lights, { emissive: { value: new Kr(0) } }]), vertexShader: ua.meshtoon_vert, fragmentShader: ua.meshtoon_frag }, matcap: { uniforms: Hs([da.common, da.bumpmap, da.normalmap, da.displacementmap, da.fog, { matcap: { value: null } }]), vertexShader: ua.meshmatcap_vert, fragmentShader: ua.meshmatcap_frag }, points: { uniforms: Hs([da.points, da.fog]), vertexShader: ua.points_vert, fragmentShader: ua.points_frag }, dashed: { uniforms: Hs([da.common, da.fog, { scale: { value: 1 }, dashSize: { value: 1 }, totalSize: { value: 2 } }]), vertexShader: ua.linedashed_vert, fragmentShader: ua.linedashed_frag }, depth: { uniforms: Hs([da.common, da.displacementmap]), vertexShader: ua.depth_vert, fragmentShader: ua.depth_frag }, normal: { uniforms: Hs([da.common, da.bumpmap, da.normalmap, da.displacementmap, { opacity: { value: 1 } }]), vertexShader: ua.meshnormal_vert, fragmentShader: ua.meshnormal_frag }, sprite: { uniforms: Hs([da.sprite, da.fog]), vertexShader: ua.sprite_vert, fragmentShader: ua.sprite_frag }, background: { uniforms: { uvTransform: { value: new Kn() }, t2D: { value: null }, backgroundIntensity: { value: 1 } }, vertexShader: ua.background_vert, fragmentShader: ua.background_frag }, backgroundCube: { uniforms: { envMap: { value: null }, flipEnvMap: { value: -1 }, backgroundBlurriness: { value: 0 }, backgroundIntensity: { value: 1 }, backgroundRotation: { value: new Kn() } }, vertexShader: ua.backgroundCube_vert, fragmentShader: ua.backgroundCube_frag }, cube: { uniforms: { tCube: { value: null }, tFlip: { value: -1 }, opacity: { value: 1 } }, vertexShader: ua.cube_vert, fragmentShader: ua.cube_frag }, equirect: { uniforms: { tEquirect: { value: null } }, vertexShader: ua.equirect_vert, fragmentShader: ua.equirect_frag }, distanceRGBA: { uniforms: Hs([da.common, da.displacementmap, { referencePosition: { value: new Ci() }, nearDistance: { value: 1 }, farDistance: { value: 1e3 } }]), vertexShader: ua.distanceRGBA_vert, fragmentShader: ua.distanceRGBA_frag }, shadow: { uniforms: Hs([da.lights, da.fog, { color: { value: new Kr(0) }, opacity: { value: 1 } }]), vertexShader: ua.shadow_vert, fragmentShader: ua.shadow_frag } };
pa.physical = { uniforms: Hs([pa.standard.uniforms, { clearcoat: { value: 0 }, clearcoatMap: { value: null }, clearcoatMapTransform: { value: new Kn() }, clearcoatNormalMap: { value: null }, clearcoatNormalMapTransform: { value: new Kn() }, clearcoatNormalScale: { value: new Jn(1, 1) }, clearcoatRoughness: { value: 0 }, clearcoatRoughnessMap: { value: null }, clearcoatRoughnessMapTransform: { value: new Kn() }, dispersion: { value: 0 }, iridescence: { value: 0 }, iridescenceMap: { value: null }, iridescenceMapTransform: { value: new Kn() }, iridescenceIOR: { value: 1.3 }, iridescenceThicknessMinimum: { value: 100 }, iridescenceThicknessMaximum: { value: 400 }, iridescenceThicknessMap: { value: null }, iridescenceThicknessMapTransform: { value: new Kn() }, sheen: { value: 0 }, sheenColor: { value: new Kr(0) }, sheenColorMap: { value: null }, sheenColorMapTransform: { value: new Kn() }, sheenRoughness: { value: 1 }, sheenRoughnessMap: { value: null }, sheenRoughnessMapTransform: { value: new Kn() }, transmission: { value: 0 }, transmissionMap: { value: null }, transmissionMapTransform: { value: new Kn() }, transmissionSamplerSize: { value: new Jn() }, transmissionSamplerMap: { value: null }, thickness: { value: 0 }, thicknessMap: { value: null }, thicknessMapTransform: { value: new Kn() }, attenuationDistance: { value: 0 }, attenuationColor: { value: new Kr(0) }, specularColor: { value: new Kr(1, 1, 1) }, specularColorMap: { value: null }, specularColorMapTransform: { value: new Kn() }, specularIntensity: { value: 1 }, specularIntensityMap: { value: null }, specularIntensityMapTransform: { value: new Kn() }, anisotropyVector: { value: new Jn() }, anisotropyMap: { value: null }, anisotropyMapTransform: { value: new Kn() } }]), vertexShader: ua.meshphysical_vert, fragmentShader: ua.meshphysical_frag };
var ma = { r: 0, b: 0, g: 0 };
var fa = new fr();
var ga = new sr();
function va(t2, e2, n2, i2, r2, s2, a2) {
  const o2 = new Kr(0);
  let l2, c2, h2 = true === s2 ? 0 : 1, u2 = null, d2 = 0, p2 = null;
  function m2(t3) {
    let i3 = true === t3.isScene ? t3.background : null;
    if (i3 && i3.isTexture) {
      i3 = (t3.backgroundBlurriness > 0 ? n2 : e2).get(i3);
    }
    return i3;
  }
  function f2(e3, n3) {
    e3.getRGB(ma, Gs(t2)), i2.buffers.color.setClear(ma.r, ma.g, ma.b, n3, a2);
  }
  return { getClearColor: function() {
    return o2;
  }, setClearColor: function(t3, e3 = 1) {
    o2.set(t3), h2 = e3, f2(o2, h2);
  }, getClearAlpha: function() {
    return h2;
  }, setClearAlpha: function(t3) {
    h2 = t3, f2(o2, h2);
  }, render: function(e3) {
    let n3 = false;
    const r3 = m2(e3);
    null === r3 ? f2(o2, h2) : r3 && r3.isColor && (f2(r3, 1), n3 = true);
    const s3 = t2.xr.getEnvironmentBlendMode();
    "additive" === s3 ? i2.buffers.color.setClear(0, 0, 0, 1, a2) : "alpha-blend" === s3 && i2.buffers.color.setClear(0, 0, 0, 0, a2), (t2.autoClear || n3) && (i2.buffers.depth.setTest(true), i2.buffers.depth.setMask(true), i2.buffers.color.setMask(true), t2.clear(t2.autoClearColor, t2.autoClearDepth, t2.autoClearStencil));
  }, addToRenderList: function(e3, n3) {
    const i3 = m2(n3);
    i3 && (i3.isCubeTexture || i3.mapping === dt) ? (void 0 === c2 && (c2 = new Bs(new ks(1, 1, 1), new Xs({ name: "BackgroundCubeMaterial", uniforms: Vs(pa.backgroundCube.uniforms), vertexShader: pa.backgroundCube.vertexShader, fragmentShader: pa.backgroundCube.fragmentShader, side: 1, depthTest: false, depthWrite: false, fog: false })), c2.geometry.deleteAttribute("normal"), c2.geometry.deleteAttribute("uv"), c2.onBeforeRender = function(t3, e4, n4) {
      this.matrixWorld.copyPosition(n4.matrixWorld);
    }, Object.defineProperty(c2.material, "envMap", { get: function() {
      return this.uniforms.envMap.value;
    } }), r2.update(c2)), fa.copy(n3.backgroundRotation), fa.x *= -1, fa.y *= -1, fa.z *= -1, i3.isCubeTexture && false === i3.isRenderTargetTexture && (fa.y *= -1, fa.z *= -1), c2.material.uniforms.envMap.value = i3, c2.material.uniforms.flipEnvMap.value = i3.isCubeTexture && false === i3.isRenderTargetTexture ? -1 : 1, c2.material.uniforms.backgroundBlurriness.value = n3.backgroundBlurriness, c2.material.uniforms.backgroundIntensity.value = n3.backgroundIntensity, c2.material.uniforms.backgroundRotation.value.setFromMatrix4(ga.makeRotationFromEuler(fa)), c2.material.toneMapped = ai.getTransfer(i3.colorSpace) !== Qe, u2 === i3 && d2 === i3.version && p2 === t2.toneMapping || (c2.material.needsUpdate = true, u2 = i3, d2 = i3.version, p2 = t2.toneMapping), c2.layers.enableAll(), e3.unshift(c2, c2.geometry, c2.material, 0, 0, null)) : i3 && i3.isTexture && (void 0 === l2 && (l2 = new Bs(new ha(2, 2), new Xs({ name: "BackgroundMaterial", uniforms: Vs(pa.background.uniforms), vertexShader: pa.background.vertexShader, fragmentShader: pa.background.fragmentShader, side: 0, depthTest: false, depthWrite: false, fog: false })), l2.geometry.deleteAttribute("normal"), Object.defineProperty(l2.material, "map", { get: function() {
      return this.uniforms.t2D.value;
    } }), r2.update(l2)), l2.material.uniforms.t2D.value = i3, l2.material.uniforms.backgroundIntensity.value = n3.backgroundIntensity, l2.material.toneMapped = ai.getTransfer(i3.colorSpace) !== Qe, true === i3.matrixAutoUpdate && i3.updateMatrix(), l2.material.uniforms.uvTransform.value.copy(i3.matrix), u2 === i3 && d2 === i3.version && p2 === t2.toneMapping || (l2.material.needsUpdate = true, u2 = i3, d2 = i3.version, p2 = t2.toneMapping), l2.layers.enableAll(), e3.unshift(l2, l2.geometry, l2.material, 0, 0, null));
  } };
}
function _a(t2, e2) {
  const n2 = t2.getParameter(t2.MAX_VERTEX_ATTRIBS), i2 = {}, r2 = c2(null);
  let s2 = r2, a2 = false;
  function o2(e3) {
    return t2.bindVertexArray(e3);
  }
  function l2(e3) {
    return t2.deleteVertexArray(e3);
  }
  function c2(t3) {
    const e3 = [], i3 = [], r3 = [];
    for (let t4 = 0; t4 < n2; t4++) e3[t4] = 0, i3[t4] = 0, r3[t4] = 0;
    return { geometry: null, program: null, wireframe: false, newAttributes: e3, enabledAttributes: i3, attributeDivisors: r3, object: t3, attributes: {}, index: null };
  }
  function h2() {
    const t3 = s2.newAttributes;
    for (let e3 = 0, n3 = t3.length; e3 < n3; e3++) t3[e3] = 0;
  }
  function u2(t3) {
    d2(t3, 0);
  }
  function d2(e3, n3) {
    const i3 = s2.newAttributes, r3 = s2.enabledAttributes, a3 = s2.attributeDivisors;
    i3[e3] = 1, 0 === r3[e3] && (t2.enableVertexAttribArray(e3), r3[e3] = 1), a3[e3] !== n3 && (t2.vertexAttribDivisor(e3, n3), a3[e3] = n3);
  }
  function p2() {
    const e3 = s2.newAttributes, n3 = s2.enabledAttributes;
    for (let i3 = 0, r3 = n3.length; i3 < r3; i3++) n3[i3] !== e3[i3] && (t2.disableVertexAttribArray(i3), n3[i3] = 0);
  }
  function m2(e3, n3, i3, r3, s3, a3, o3) {
    true === o3 ? t2.vertexAttribIPointer(e3, n3, i3, s3, a3) : t2.vertexAttribPointer(e3, n3, i3, r3, s3, a3);
  }
  function f2() {
    g2(), a2 = true, s2 !== r2 && (s2 = r2, o2(s2.object));
  }
  function g2() {
    r2.geometry = null, r2.program = null, r2.wireframe = false;
  }
  return { setup: function(n3, r3, l3, f3, g3) {
    let v2 = false;
    const _2 = function(e3, n4, r4) {
      const s3 = true === r4.wireframe;
      let a3 = i2[e3.id];
      void 0 === a3 && (a3 = {}, i2[e3.id] = a3);
      let o3 = a3[n4.id];
      void 0 === o3 && (o3 = {}, a3[n4.id] = o3);
      let l4 = o3[s3];
      void 0 === l4 && (l4 = c2(t2.createVertexArray()), o3[s3] = l4);
      return l4;
    }(f3, l3, r3);
    s2 !== _2 && (s2 = _2, o2(s2.object)), v2 = function(t3, e3, n4, i3) {
      const r4 = s2.attributes, a3 = e3.attributes;
      let o3 = 0;
      const l4 = n4.getAttributes();
      for (const e4 in l4) {
        if (l4[e4].location >= 0) {
          const n5 = r4[e4];
          let i4 = a3[e4];
          if (void 0 === i4 && ("instanceMatrix" === e4 && t3.instanceMatrix && (i4 = t3.instanceMatrix), "instanceColor" === e4 && t3.instanceColor && (i4 = t3.instanceColor)), void 0 === n5) return true;
          if (n5.attribute !== i4) return true;
          if (i4 && n5.data !== i4.data) return true;
          o3++;
        }
      }
      return s2.attributesNum !== o3 || s2.index !== i3;
    }(n3, f3, l3, g3), v2 && function(t3, e3, n4, i3) {
      const r4 = {}, a3 = e3.attributes;
      let o3 = 0;
      const l4 = n4.getAttributes();
      for (const e4 in l4) {
        if (l4[e4].location >= 0) {
          let n5 = a3[e4];
          void 0 === n5 && ("instanceMatrix" === e4 && t3.instanceMatrix && (n5 = t3.instanceMatrix), "instanceColor" === e4 && t3.instanceColor && (n5 = t3.instanceColor));
          const i4 = {};
          i4.attribute = n5, n5 && n5.data && (i4.data = n5.data), r4[e4] = i4, o3++;
        }
      }
      s2.attributes = r4, s2.attributesNum = o3, s2.index = i3;
    }(n3, f3, l3, g3), null !== g3 && e2.update(g3, t2.ELEMENT_ARRAY_BUFFER), (v2 || a2) && (a2 = false, function(n4, i3, r4, s3) {
      h2();
      const a3 = s3.attributes, o3 = r4.getAttributes(), l4 = i3.defaultAttributeValues;
      for (const i4 in o3) {
        const r5 = o3[i4];
        if (r5.location >= 0) {
          let o4 = a3[i4];
          if (void 0 === o4 && ("instanceMatrix" === i4 && n4.instanceMatrix && (o4 = n4.instanceMatrix), "instanceColor" === i4 && n4.instanceColor && (o4 = n4.instanceColor)), void 0 !== o4) {
            const i5 = o4.normalized, a4 = o4.itemSize, l5 = e2.get(o4);
            if (void 0 === l5) continue;
            const c3 = l5.buffer, h3 = l5.type, p3 = l5.bytesPerElement, f4 = h3 === t2.INT || h3 === t2.UNSIGNED_INT || o4.gpuType === It;
            if (o4.isInterleavedBufferAttribute) {
              const e3 = o4.data, l6 = e3.stride, g4 = o4.offset;
              if (e3.isInstancedInterleavedBuffer) {
                for (let t3 = 0; t3 < r5.locationSize; t3++) d2(r5.location + t3, e3.meshPerAttribute);
                true !== n4.isInstancedMesh && void 0 === s3._maxInstanceCount && (s3._maxInstanceCount = e3.meshPerAttribute * e3.count);
              } else for (let t3 = 0; t3 < r5.locationSize; t3++) u2(r5.location + t3);
              t2.bindBuffer(t2.ARRAY_BUFFER, c3);
              for (let t3 = 0; t3 < r5.locationSize; t3++) m2(r5.location + t3, a4 / r5.locationSize, h3, i5, l6 * p3, (g4 + a4 / r5.locationSize * t3) * p3, f4);
            } else {
              if (o4.isInstancedBufferAttribute) {
                for (let t3 = 0; t3 < r5.locationSize; t3++) d2(r5.location + t3, o4.meshPerAttribute);
                true !== n4.isInstancedMesh && void 0 === s3._maxInstanceCount && (s3._maxInstanceCount = o4.meshPerAttribute * o4.count);
              } else for (let t3 = 0; t3 < r5.locationSize; t3++) u2(r5.location + t3);
              t2.bindBuffer(t2.ARRAY_BUFFER, c3);
              for (let t3 = 0; t3 < r5.locationSize; t3++) m2(r5.location + t3, a4 / r5.locationSize, h3, i5, a4 * p3, a4 / r5.locationSize * t3 * p3, f4);
            }
          } else if (void 0 !== l4) {
            const e3 = l4[i4];
            if (void 0 !== e3) switch (e3.length) {
              case 2:
                t2.vertexAttrib2fv(r5.location, e3);
                break;
              case 3:
                t2.vertexAttrib3fv(r5.location, e3);
                break;
              case 4:
                t2.vertexAttrib4fv(r5.location, e3);
                break;
              default:
                t2.vertexAttrib1fv(r5.location, e3);
            }
          }
        }
      }
      p2();
    }(n3, r3, l3, f3), null !== g3 && t2.bindBuffer(t2.ELEMENT_ARRAY_BUFFER, e2.get(g3).buffer));
  }, reset: f2, resetDefaultState: g2, dispose: function() {
    f2();
    for (const t3 in i2) {
      const e3 = i2[t3];
      for (const t4 in e3) {
        const n3 = e3[t4];
        for (const t5 in n3) l2(n3[t5].object), delete n3[t5];
        delete e3[t4];
      }
      delete i2[t3];
    }
  }, releaseStatesOfGeometry: function(t3) {
    if (void 0 === i2[t3.id]) return;
    const e3 = i2[t3.id];
    for (const t4 in e3) {
      const n3 = e3[t4];
      for (const t5 in n3) l2(n3[t5].object), delete n3[t5];
      delete e3[t4];
    }
    delete i2[t3.id];
  }, releaseStatesOfProgram: function(t3) {
    for (const e3 in i2) {
      const n3 = i2[e3];
      if (void 0 === n3[t3.id]) continue;
      const r3 = n3[t3.id];
      for (const t4 in r3) l2(r3[t4].object), delete r3[t4];
      delete n3[t3.id];
    }
  }, initAttributes: h2, enableAttribute: u2, disableUnusedAttributes: p2 };
}
function xa(t2, e2, n2) {
  let i2;
  function r2(e3, r3, s2) {
    0 !== s2 && (t2.drawArraysInstanced(i2, e3, r3, s2), n2.update(r3, i2, s2));
  }
  this.setMode = function(t3) {
    i2 = t3;
  }, this.render = function(e3, r3) {
    t2.drawArrays(i2, e3, r3), n2.update(r3, i2, 1);
  }, this.renderInstances = r2, this.renderMultiDraw = function(t3, r3, s2) {
    if (0 === s2) return;
    e2.get("WEBGL_multi_draw").multiDrawArraysWEBGL(i2, t3, 0, r3, 0, s2);
    let a2 = 0;
    for (let t4 = 0; t4 < s2; t4++) a2 += r3[t4];
    n2.update(a2, i2, 1);
  }, this.renderMultiDrawInstances = function(t3, s2, a2, o2) {
    if (0 === a2) return;
    const l2 = e2.get("WEBGL_multi_draw");
    if (null === l2) for (let e3 = 0; e3 < t3.length; e3++) r2(t3[e3], s2[e3], o2[e3]);
    else {
      l2.multiDrawArraysInstancedWEBGL(i2, t3, 0, s2, 0, o2, 0, a2);
      let e3 = 0;
      for (let t4 = 0; t4 < a2; t4++) e3 += s2[t4] * o2[t4];
      n2.update(e3, i2, 1);
    }
  };
}
function ya(t2, e2, n2, i2) {
  let r2;
  function s2(e3) {
    if ("highp" === e3) {
      if (t2.getShaderPrecisionFormat(t2.VERTEX_SHADER, t2.HIGH_FLOAT).precision > 0 && t2.getShaderPrecisionFormat(t2.FRAGMENT_SHADER, t2.HIGH_FLOAT).precision > 0) return "highp";
      e3 = "mediump";
    }
    return "mediump" === e3 && t2.getShaderPrecisionFormat(t2.VERTEX_SHADER, t2.MEDIUM_FLOAT).precision > 0 && t2.getShaderPrecisionFormat(t2.FRAGMENT_SHADER, t2.MEDIUM_FLOAT).precision > 0 ? "mediump" : "lowp";
  }
  let a2 = void 0 !== n2.precision ? n2.precision : "highp";
  const o2 = s2(a2);
  o2 !== a2 && (console.warn("THREE.WebGLRenderer:", a2, "not supported, using", o2, "instead."), a2 = o2);
  const l2 = true === n2.logarithmicDepthBuffer, c2 = true === n2.reverseDepthBuffer && e2.has("EXT_clip_control"), h2 = t2.getParameter(t2.MAX_TEXTURE_IMAGE_UNITS), u2 = t2.getParameter(t2.MAX_VERTEX_TEXTURE_IMAGE_UNITS);
  return { isWebGL2: true, getMaxAnisotropy: function() {
    if (void 0 !== r2) return r2;
    if (true === e2.has("EXT_texture_filter_anisotropic")) {
      const n3 = e2.get("EXT_texture_filter_anisotropic");
      r2 = t2.getParameter(n3.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    } else r2 = 0;
    return r2;
  }, getMaxPrecision: s2, textureFormatReadable: function(e3) {
    return e3 === kt || i2.convert(e3) === t2.getParameter(t2.IMPLEMENTATION_COLOR_READ_FORMAT);
  }, textureTypeReadable: function(n3) {
    const r3 = n3 === Ut && (e2.has("EXT_color_buffer_half_float") || e2.has("EXT_color_buffer_float"));
    return !(n3 !== Et && i2.convert(n3) !== t2.getParameter(t2.IMPLEMENTATION_COLOR_READ_TYPE) && n3 !== Lt && !r3);
  }, precision: a2, logarithmicDepthBuffer: l2, reverseDepthBuffer: c2, maxTextures: h2, maxVertexTextures: u2, maxTextureSize: t2.getParameter(t2.MAX_TEXTURE_SIZE), maxCubemapSize: t2.getParameter(t2.MAX_CUBE_MAP_TEXTURE_SIZE), maxAttributes: t2.getParameter(t2.MAX_VERTEX_ATTRIBS), maxVertexUniforms: t2.getParameter(t2.MAX_VERTEX_UNIFORM_VECTORS), maxVaryings: t2.getParameter(t2.MAX_VARYING_VECTORS), maxFragmentUniforms: t2.getParameter(t2.MAX_FRAGMENT_UNIFORM_VECTORS), vertexTextures: u2 > 0, maxSamples: t2.getParameter(t2.MAX_SAMPLES) };
}
function Ma(t2) {
  const e2 = this;
  let n2 = null, i2 = 0, r2 = false, s2 = false;
  const a2 = new ra(), o2 = new Kn(), l2 = { value: null, needsUpdate: false };
  function c2(t3, n3, i3, r3) {
    const s3 = null !== t3 ? t3.length : 0;
    let c3 = null;
    if (0 !== s3) {
      if (c3 = l2.value, true !== r3 || null === c3) {
        const e3 = i3 + 4 * s3, r4 = n3.matrixWorldInverse;
        o2.getNormalMatrix(r4), (null === c3 || c3.length < e3) && (c3 = new Float32Array(e3));
        for (let e4 = 0, n4 = i3; e4 !== s3; ++e4, n4 += 4) a2.copy(t3[e4]).applyMatrix4(r4, o2), a2.normal.toArray(c3, n4), c3[n4 + 3] = a2.constant;
      }
      l2.value = c3, l2.needsUpdate = true;
    }
    return e2.numPlanes = s3, e2.numIntersection = 0, c3;
  }
  this.uniform = l2, this.numPlanes = 0, this.numIntersection = 0, this.init = function(t3, e3) {
    const n3 = 0 !== t3.length || e3 || 0 !== i2 || r2;
    return r2 = e3, i2 = t3.length, n3;
  }, this.beginShadows = function() {
    s2 = true, c2(null);
  }, this.endShadows = function() {
    s2 = false;
  }, this.setGlobalState = function(t3, e3) {
    n2 = c2(t3, e3, 0);
  }, this.setState = function(a3, o3, h2) {
    const u2 = a3.clippingPlanes, d2 = a3.clipIntersection, p2 = a3.clipShadows, m2 = t2.get(a3);
    if (!r2 || null === u2 || 0 === u2.length || s2 && !p2) s2 ? c2(null) : function() {
      l2.value !== n2 && (l2.value = n2, l2.needsUpdate = i2 > 0);
      e2.numPlanes = i2, e2.numIntersection = 0;
    }();
    else {
      const t3 = s2 ? 0 : i2, e3 = 4 * t3;
      let r3 = m2.clippingState || null;
      l2.value = r3, r3 = c2(u2, o3, e3, h2);
      for (let t4 = 0; t4 !== e3; ++t4) r3[t4] = n2[t4];
      m2.clippingState = r3, this.numIntersection = d2 ? this.numPlanes : 0, this.numPlanes += t3;
    }
  };
}
function Sa(t2) {
  let e2 = /* @__PURE__ */ new WeakMap();
  function n2(t3, e3) {
    return e3 === ht ? t3.mapping = lt : e3 === ut && (t3.mapping = ct), t3;
  }
  function i2(t3) {
    const n3 = t3.target;
    n3.removeEventListener("dispose", i2);
    const r2 = e2.get(n3);
    void 0 !== r2 && (e2.delete(n3), r2.dispose());
  }
  return { get: function(r2) {
    if (r2 && r2.isTexture) {
      const s2 = r2.mapping;
      if (s2 === ht || s2 === ut) {
        if (e2.has(r2)) {
          return n2(e2.get(r2).texture, r2.mapping);
        }
        {
          const s3 = r2.image;
          if (s3 && s3.height > 0) {
            const a2 = new ta(s3.height);
            return a2.fromEquirectangularTexture(t2, r2), e2.set(r2, a2), r2.addEventListener("dispose", i2), n2(a2.texture, r2.mapping);
          }
          return null;
        }
      }
    }
    return r2;
  }, dispose: function() {
    e2 = /* @__PURE__ */ new WeakMap();
  } };
}
var ba = class extends js {
  constructor(t2 = -1, e2 = 1, n2 = 1, i2 = -1, r2 = 0.1, s2 = 2e3) {
    super(), this.isOrthographicCamera = true, this.type = "OrthographicCamera", this.zoom = 1, this.view = null, this.left = t2, this.right = e2, this.top = n2, this.bottom = i2, this.near = r2, this.far = s2, this.updateProjectionMatrix();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.left = t2.left, this.right = t2.right, this.top = t2.top, this.bottom = t2.bottom, this.near = t2.near, this.far = t2.far, this.zoom = t2.zoom, this.view = null === t2.view ? null : Object.assign({}, t2.view), this;
  }
  setViewOffset(t2, e2, n2, i2, r2, s2) {
    null === this.view && (this.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 }), this.view.enabled = true, this.view.fullWidth = t2, this.view.fullHeight = e2, this.view.offsetX = n2, this.view.offsetY = i2, this.view.width = r2, this.view.height = s2, this.updateProjectionMatrix();
  }
  clearViewOffset() {
    null !== this.view && (this.view.enabled = false), this.updateProjectionMatrix();
  }
  updateProjectionMatrix() {
    const t2 = (this.right - this.left) / (2 * this.zoom), e2 = (this.top - this.bottom) / (2 * this.zoom), n2 = (this.right + this.left) / 2, i2 = (this.top + this.bottom) / 2;
    let r2 = n2 - t2, s2 = n2 + t2, a2 = i2 + e2, o2 = i2 - e2;
    if (null !== this.view && this.view.enabled) {
      const t3 = (this.right - this.left) / this.view.fullWidth / this.zoom, e3 = (this.top - this.bottom) / this.view.fullHeight / this.zoom;
      r2 += t3 * this.view.offsetX, s2 = r2 + t3 * this.view.width, a2 -= e3 * this.view.offsetY, o2 = a2 - e3 * this.view.height;
    }
    this.projectionMatrix.makeOrthographic(r2, s2, a2, o2, this.near, this.far, this.coordinateSystem), this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return e2.object.zoom = this.zoom, e2.object.left = this.left, e2.object.right = this.right, e2.object.top = this.top, e2.object.bottom = this.bottom, e2.object.near = this.near, e2.object.far = this.far, null !== this.view && (e2.object.view = Object.assign({}, this.view)), e2;
  }
};
var Ta = [0.125, 0.215, 0.35, 0.446, 0.526, 0.582];
var wa = 20;
var Ea = new ba();
var Aa = new Kr();
var Ra = null;
var Ca = 0;
var Ia = 0;
var Pa = false;
var La = (1 + Math.sqrt(5)) / 2;
var Ua = 1 / La;
var Da = [new Ci(-La, Ua, 0), new Ci(La, Ua, 0), new Ci(-Ua, 0, La), new Ci(Ua, 0, La), new Ci(0, La, -Ua), new Ci(0, La, Ua), new Ci(-1, 1, -1), new Ci(1, 1, -1), new Ci(-1, 1, 1), new Ci(1, 1, 1)];
var Na = class {
  constructor(t2) {
    this._renderer = t2, this._pingPongRenderTarget = null, this._lodMax = 0, this._cubeSize = 0, this._lodPlanes = [], this._sizeLods = [], this._sigmas = [], this._blurMaterial = null, this._cubemapMaterial = null, this._equirectMaterial = null, this._compileMaterial(this._blurMaterial);
  }
  fromScene(t2, e2 = 0, n2 = 0.1, i2 = 100) {
    Ra = this._renderer.getRenderTarget(), Ca = this._renderer.getActiveCubeFace(), Ia = this._renderer.getActiveMipmapLevel(), Pa = this._renderer.xr.enabled, this._renderer.xr.enabled = false, this._setSize(256);
    const r2 = this._allocateTargets();
    return r2.depthBuffer = true, this._sceneToCubeUV(t2, n2, i2, r2), e2 > 0 && this._blur(r2, 0, 0, e2), this._applyPMREM(r2), this._cleanup(r2), r2;
  }
  fromEquirectangular(t2, e2 = null) {
    return this._fromTexture(t2, e2);
  }
  fromCubemap(t2, e2 = null) {
    return this._fromTexture(t2, e2);
  }
  compileCubemapShader() {
    null === this._cubemapMaterial && (this._cubemapMaterial = za(), this._compileMaterial(this._cubemapMaterial));
  }
  compileEquirectangularShader() {
    null === this._equirectMaterial && (this._equirectMaterial = Ba(), this._compileMaterial(this._equirectMaterial));
  }
  dispose() {
    this._dispose(), null !== this._cubemapMaterial && this._cubemapMaterial.dispose(), null !== this._equirectMaterial && this._equirectMaterial.dispose();
  }
  _setSize(t2) {
    this._lodMax = Math.floor(Math.log2(t2)), this._cubeSize = Math.pow(2, this._lodMax);
  }
  _dispose() {
    null !== this._blurMaterial && this._blurMaterial.dispose(), null !== this._pingPongRenderTarget && this._pingPongRenderTarget.dispose();
    for (let t2 = 0; t2 < this._lodPlanes.length; t2++) this._lodPlanes[t2].dispose();
  }
  _cleanup(t2) {
    this._renderer.setRenderTarget(Ra, Ca, Ia), this._renderer.xr.enabled = Pa, t2.scissorTest = false, Fa(t2, 0, 0, t2.width, t2.height);
  }
  _fromTexture(t2, e2) {
    t2.mapping === lt || t2.mapping === ct ? this._setSize(0 === t2.image.length ? 16 : t2.image[0].width || t2.image[0].image.width) : this._setSize(t2.image.width / 4), Ra = this._renderer.getRenderTarget(), Ca = this._renderer.getActiveCubeFace(), Ia = this._renderer.getActiveMipmapLevel(), Pa = this._renderer.xr.enabled, this._renderer.xr.enabled = false;
    const n2 = e2 || this._allocateTargets();
    return this._textureToCubeUV(t2, n2), this._applyPMREM(n2), this._cleanup(n2), n2;
  }
  _allocateTargets() {
    const t2 = 3 * Math.max(this._cubeSize, 112), e2 = 4 * this._cubeSize, n2 = { magFilter: Mt, minFilter: Mt, generateMipmaps: false, type: Ut, format: kt, colorSpace: Ke, depthBuffer: false }, i2 = Oa(t2, e2, n2);
    if (null === this._pingPongRenderTarget || this._pingPongRenderTarget.width !== t2 || this._pingPongRenderTarget.height !== e2) {
      null !== this._pingPongRenderTarget && this._dispose(), this._pingPongRenderTarget = Oa(t2, e2, n2);
      const { _lodMax: i3 } = this;
      ({ sizeLods: this._sizeLods, lodPlanes: this._lodPlanes, sigmas: this._sigmas } = function(t3) {
        const e3 = [], n3 = [], i4 = [];
        let r2 = t3;
        const s2 = t3 - 4 + 1 + Ta.length;
        for (let a2 = 0; a2 < s2; a2++) {
          const s3 = Math.pow(2, r2);
          n3.push(s3);
          let o2 = 1 / s3;
          a2 > t3 - 4 ? o2 = Ta[a2 - t3 + 4 - 1] : 0 === a2 && (o2 = 0), i4.push(o2);
          const l2 = 1 / (s3 - 2), c2 = -l2, h2 = 1 + l2, u2 = [c2, c2, h2, c2, h2, h2, c2, c2, h2, h2, c2, h2], d2 = 6, p2 = 6, m2 = 3, f2 = 2, g2 = 1, v2 = new Float32Array(m2 * p2 * d2), _2 = new Float32Array(f2 * p2 * d2), x2 = new Float32Array(g2 * p2 * d2);
          for (let t4 = 0; t4 < d2; t4++) {
            const e4 = t4 % 3 * 2 / 3 - 1, n4 = t4 > 2 ? 0 : -1, i5 = [e4, n4, 0, e4 + 2 / 3, n4, 0, e4 + 2 / 3, n4 + 1, 0, e4, n4, 0, e4 + 2 / 3, n4 + 1, 0, e4, n4 + 1, 0];
            v2.set(i5, m2 * p2 * t4), _2.set(u2, f2 * p2 * t4);
            const r3 = [t4, t4, t4, t4, t4, t4];
            x2.set(r3, g2 * p2 * t4);
          }
          const y2 = new Es();
          y2.setAttribute("position", new cs(v2, m2)), y2.setAttribute("uv", new cs(_2, f2)), y2.setAttribute("faceIndex", new cs(x2, g2)), e3.push(y2), r2 > 4 && r2--;
        }
        return { lodPlanes: e3, sizeLods: n3, sigmas: i4 };
      }(i3)), this._blurMaterial = function(t3, e3, n3) {
        const i4 = new Float32Array(wa), r2 = new Ci(0, 1, 0), s2 = new Xs({ name: "SphericalGaussianBlur", defines: { n: wa, CUBEUV_TEXEL_WIDTH: 1 / e3, CUBEUV_TEXEL_HEIGHT: 1 / n3, CUBEUV_MAX_MIP: `${t3}.0` }, uniforms: { envMap: { value: null }, samples: { value: 1 }, weights: { value: i4 }, latitudinal: { value: false }, dTheta: { value: 0 }, mipInt: { value: 0 }, poleAxis: { value: r2 } }, vertexShader: ka(), fragmentShader: "\n\n			precision mediump float;\n			precision mediump int;\n\n			varying vec3 vOutputDirection;\n\n			uniform sampler2D envMap;\n			uniform int samples;\n			uniform float weights[ n ];\n			uniform bool latitudinal;\n			uniform float dTheta;\n			uniform float mipInt;\n			uniform vec3 poleAxis;\n\n			#define ENVMAP_TYPE_CUBE_UV\n			#include <cube_uv_reflection_fragment>\n\n			vec3 getSample( float theta, vec3 axis ) {\n\n				float cosTheta = cos( theta );\n				// Rodrigues' axis-angle rotation\n				vec3 sampleDirection = vOutputDirection * cosTheta\n					+ cross( axis, vOutputDirection ) * sin( theta )\n					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );\n\n				return bilinearCubeUV( envMap, sampleDirection, mipInt );\n\n			}\n\n			void main() {\n\n				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );\n\n				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {\n\n					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );\n\n				}\n\n				axis = normalize( axis );\n\n				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );\n				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );\n\n				for ( int i = 1; i < n; i++ ) {\n\n					if ( i >= samples ) {\n\n						break;\n\n					}\n\n					float theta = dTheta * float( i );\n					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );\n					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );\n\n				}\n\n			}\n		", blending: 0, depthTest: false, depthWrite: false });
        return s2;
      }(i3, t2, e2);
    }
    return i2;
  }
  _compileMaterial(t2) {
    const e2 = new Bs(this._lodPlanes[0], t2);
    this._renderer.compile(e2, Ea);
  }
  _sceneToCubeUV(t2, e2, n2, i2) {
    const r2 = new Js(90, 1, e2, n2), s2 = [1, -1, 1, 1, 1, 1], a2 = [1, 1, 1, -1, -1, -1], o2 = this._renderer, l2 = o2.autoClear, c2 = o2.toneMapping;
    o2.getClearColor(Aa), o2.toneMapping = 0, o2.autoClear = false;
    const h2 = new es({ name: "PMREM.Background", side: 1, depthWrite: false, depthTest: false }), u2 = new Bs(new ks(), h2);
    let d2 = false;
    const p2 = t2.background;
    p2 ? p2.isColor && (h2.color.copy(p2), t2.background = null, d2 = true) : (h2.color.copy(Aa), d2 = true);
    for (let e3 = 0; e3 < 6; e3++) {
      const n3 = e3 % 3;
      0 === n3 ? (r2.up.set(0, s2[e3], 0), r2.lookAt(a2[e3], 0, 0)) : 1 === n3 ? (r2.up.set(0, 0, s2[e3]), r2.lookAt(0, a2[e3], 0)) : (r2.up.set(0, s2[e3], 0), r2.lookAt(0, 0, a2[e3]));
      const l3 = this._cubeSize;
      Fa(i2, n3 * l3, e3 > 2 ? l3 : 0, l3, l3), o2.setRenderTarget(i2), d2 && o2.render(u2, r2), o2.render(t2, r2);
    }
    u2.geometry.dispose(), u2.material.dispose(), o2.toneMapping = c2, o2.autoClear = l2, t2.background = p2;
  }
  _textureToCubeUV(t2, e2) {
    const n2 = this._renderer, i2 = t2.mapping === lt || t2.mapping === ct;
    i2 ? (null === this._cubemapMaterial && (this._cubemapMaterial = za()), this._cubemapMaterial.uniforms.flipEnvMap.value = false === t2.isRenderTargetTexture ? -1 : 1) : null === this._equirectMaterial && (this._equirectMaterial = Ba());
    const r2 = i2 ? this._cubemapMaterial : this._equirectMaterial, s2 = new Bs(this._lodPlanes[0], r2);
    r2.uniforms.envMap.value = t2;
    const a2 = this._cubeSize;
    Fa(e2, 0, 0, 3 * a2, 2 * a2), n2.setRenderTarget(e2), n2.render(s2, Ea);
  }
  _applyPMREM(t2) {
    const e2 = this._renderer, n2 = e2.autoClear;
    e2.autoClear = false;
    const i2 = this._lodPlanes.length;
    for (let e3 = 1; e3 < i2; e3++) {
      const n3 = Math.sqrt(this._sigmas[e3] * this._sigmas[e3] - this._sigmas[e3 - 1] * this._sigmas[e3 - 1]), r2 = Da[(i2 - e3 - 1) % Da.length];
      this._blur(t2, e3 - 1, e3, n3, r2);
    }
    e2.autoClear = n2;
  }
  _blur(t2, e2, n2, i2, r2) {
    const s2 = this._pingPongRenderTarget;
    this._halfBlur(t2, s2, e2, n2, i2, "latitudinal", r2), this._halfBlur(s2, t2, n2, n2, i2, "longitudinal", r2);
  }
  _halfBlur(t2, e2, n2, i2, r2, s2, a2) {
    const o2 = this._renderer, l2 = this._blurMaterial;
    "latitudinal" !== s2 && "longitudinal" !== s2 && console.error("blur direction must be either latitudinal or longitudinal!");
    const c2 = new Bs(this._lodPlanes[i2], l2), h2 = l2.uniforms, u2 = this._sizeLods[n2] - 1, d2 = isFinite(r2) ? Math.PI / (2 * u2) : 2 * Math.PI / 39, p2 = r2 / d2, m2 = isFinite(r2) ? 1 + Math.floor(3 * p2) : wa;
    m2 > wa && console.warn(`sigmaRadians, ${r2}, is too large and will clip, as it requested ${m2} samples when the maximum is set to 20`);
    const f2 = [];
    let g2 = 0;
    for (let t3 = 0; t3 < wa; ++t3) {
      const e3 = t3 / p2, n3 = Math.exp(-e3 * e3 / 2);
      f2.push(n3), 0 === t3 ? g2 += n3 : t3 < m2 && (g2 += 2 * n3);
    }
    for (let t3 = 0; t3 < f2.length; t3++) f2[t3] = f2[t3] / g2;
    h2.envMap.value = t2.texture, h2.samples.value = m2, h2.weights.value = f2, h2.latitudinal.value = "latitudinal" === s2, a2 && (h2.poleAxis.value = a2);
    const { _lodMax: v2 } = this;
    h2.dTheta.value = d2, h2.mipInt.value = v2 - n2;
    const _2 = this._sizeLods[i2];
    Fa(e2, 3 * _2 * (i2 > v2 - 4 ? i2 - v2 + 4 : 0), 4 * (this._cubeSize - _2), 3 * _2, 2 * _2), o2.setRenderTarget(e2), o2.render(c2, Ea);
  }
};
function Oa(t2, e2, n2) {
  const i2 = new bi(t2, e2, n2);
  return i2.texture.mapping = dt, i2.texture.name = "PMREM.cubeUv", i2.scissorTest = true, i2;
}
function Fa(t2, e2, n2, i2, r2) {
  t2.viewport.set(e2, n2, i2, r2), t2.scissor.set(e2, n2, i2, r2);
}
function Ba() {
  return new Xs({ name: "EquirectangularToCubeUV", uniforms: { envMap: { value: null } }, vertexShader: ka(), fragmentShader: "\n\n			precision mediump float;\n			precision mediump int;\n\n			varying vec3 vOutputDirection;\n\n			uniform sampler2D envMap;\n\n			#include <common>\n\n			void main() {\n\n				vec3 outputDirection = normalize( vOutputDirection );\n				vec2 uv = equirectUv( outputDirection );\n\n				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );\n\n			}\n		", blending: 0, depthTest: false, depthWrite: false });
}
function za() {
  return new Xs({ name: "CubemapToCubeUV", uniforms: { envMap: { value: null }, flipEnvMap: { value: -1 } }, vertexShader: ka(), fragmentShader: "\n\n			precision mediump float;\n			precision mediump int;\n\n			uniform float flipEnvMap;\n\n			varying vec3 vOutputDirection;\n\n			uniform samplerCube envMap;\n\n			void main() {\n\n				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );\n\n			}\n		", blending: 0, depthTest: false, depthWrite: false });
}
function ka() {
  return "\n\n		precision mediump float;\n		precision mediump int;\n\n		attribute float faceIndex;\n\n		varying vec3 vOutputDirection;\n\n		// RH coordinate system; PMREM face-indexing convention\n		vec3 getDirection( vec2 uv, float face ) {\n\n			uv = 2.0 * uv - 1.0;\n\n			vec3 direction = vec3( uv, 1.0 );\n\n			if ( face == 0.0 ) {\n\n				direction = direction.zyx; // ( 1, v, u ) pos x\n\n			} else if ( face == 1.0 ) {\n\n				direction = direction.xzy;\n				direction.xz *= -1.0; // ( -u, 1, -v ) pos y\n\n			} else if ( face == 2.0 ) {\n\n				direction.x *= -1.0; // ( -u, v, 1 ) pos z\n\n			} else if ( face == 3.0 ) {\n\n				direction = direction.zyx;\n				direction.xz *= -1.0; // ( -1, v, -u ) neg x\n\n			} else if ( face == 4.0 ) {\n\n				direction = direction.xzy;\n				direction.xy *= -1.0; // ( -u, -1, v ) neg y\n\n			} else if ( face == 5.0 ) {\n\n				direction.z *= -1.0; // ( u, v, -1 ) neg z\n\n			}\n\n			return direction;\n\n		}\n\n		void main() {\n\n			vOutputDirection = getDirection( uv, faceIndex );\n			gl_Position = vec4( position, 1.0 );\n\n		}\n	";
}
function Va(t2) {
  let e2 = /* @__PURE__ */ new WeakMap(), n2 = null;
  function i2(t3) {
    const n3 = t3.target;
    n3.removeEventListener("dispose", i2);
    const r2 = e2.get(n3);
    void 0 !== r2 && (e2.delete(n3), r2.dispose());
  }
  return { get: function(r2) {
    if (r2 && r2.isTexture) {
      const s2 = r2.mapping, a2 = s2 === ht || s2 === ut, o2 = s2 === lt || s2 === ct;
      if (a2 || o2) {
        let s3 = e2.get(r2);
        const l2 = void 0 !== s3 ? s3.texture.pmremVersion : 0;
        if (r2.isRenderTargetTexture && r2.pmremVersion !== l2) return null === n2 && (n2 = new Na(t2)), s3 = a2 ? n2.fromEquirectangular(r2, s3) : n2.fromCubemap(r2, s3), s3.texture.pmremVersion = r2.pmremVersion, e2.set(r2, s3), s3.texture;
        if (void 0 !== s3) return s3.texture;
        {
          const l3 = r2.image;
          return a2 && l3 && l3.height > 0 || o2 && l3 && function(t3) {
            let e3 = 0;
            const n3 = 6;
            for (let i3 = 0; i3 < n3; i3++) void 0 !== t3[i3] && e3++;
            return e3 === n3;
          }(l3) ? (null === n2 && (n2 = new Na(t2)), s3 = a2 ? n2.fromEquirectangular(r2) : n2.fromCubemap(r2), s3.texture.pmremVersion = r2.pmremVersion, e2.set(r2, s3), r2.addEventListener("dispose", i2), s3.texture) : null;
        }
      }
    }
    return r2;
  }, dispose: function() {
    e2 = /* @__PURE__ */ new WeakMap(), null !== n2 && (n2.dispose(), n2 = null);
  } };
}
function Ha(t2) {
  const e2 = {};
  function n2(n3) {
    if (void 0 !== e2[n3]) return e2[n3];
    let i2;
    switch (n3) {
      case "WEBGL_depth_texture":
        i2 = t2.getExtension("WEBGL_depth_texture") || t2.getExtension("MOZ_WEBGL_depth_texture") || t2.getExtension("WEBKIT_WEBGL_depth_texture");
        break;
      case "EXT_texture_filter_anisotropic":
        i2 = t2.getExtension("EXT_texture_filter_anisotropic") || t2.getExtension("MOZ_EXT_texture_filter_anisotropic") || t2.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
        break;
      case "WEBGL_compressed_texture_s3tc":
        i2 = t2.getExtension("WEBGL_compressed_texture_s3tc") || t2.getExtension("MOZ_WEBGL_compressed_texture_s3tc") || t2.getExtension("WEBKIT_WEBGL_compressed_texture_s3tc");
        break;
      case "WEBGL_compressed_texture_pvrtc":
        i2 = t2.getExtension("WEBGL_compressed_texture_pvrtc") || t2.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc");
        break;
      default:
        i2 = t2.getExtension(n3);
    }
    return e2[n3] = i2, i2;
  }
  return { has: function(t3) {
    return null !== n2(t3);
  }, init: function() {
    n2("EXT_color_buffer_float"), n2("WEBGL_clip_cull_distance"), n2("OES_texture_float_linear"), n2("EXT_color_buffer_half_float"), n2("WEBGL_multisampled_render_to_texture"), n2("WEBGL_render_shared_exponent");
  }, get: function(t3) {
    const e3 = n2(t3);
    return null === e3 && si("THREE.WebGLRenderer: " + t3 + " extension not supported."), e3;
  } };
}
function Ga(t2, e2, n2, i2) {
  const r2 = {}, s2 = /* @__PURE__ */ new WeakMap();
  function a2(t3) {
    const o3 = t3.target;
    null !== o3.index && e2.remove(o3.index);
    for (const t4 in o3.attributes) e2.remove(o3.attributes[t4]);
    for (const t4 in o3.morphAttributes) {
      const n3 = o3.morphAttributes[t4];
      for (let t5 = 0, i3 = n3.length; t5 < i3; t5++) e2.remove(n3[t5]);
    }
    o3.removeEventListener("dispose", a2), delete r2[o3.id];
    const l2 = s2.get(o3);
    l2 && (e2.remove(l2), s2.delete(o3)), i2.releaseStatesOfGeometry(o3), true === o3.isInstancedBufferGeometry && delete o3._maxInstanceCount, n2.memory.geometries--;
  }
  function o2(t3) {
    const n3 = [], i3 = t3.index, r3 = t3.attributes.position;
    let a3 = 0;
    if (null !== i3) {
      const t4 = i3.array;
      a3 = i3.version;
      for (let e3 = 0, i4 = t4.length; e3 < i4; e3 += 3) {
        const i5 = t4[e3 + 0], r4 = t4[e3 + 1], s3 = t4[e3 + 2];
        n3.push(i5, r4, r4, s3, s3, i5);
      }
    } else {
      if (void 0 === r3) return;
      {
        const t4 = r3.array;
        a3 = r3.version;
        for (let e3 = 0, i4 = t4.length / 3 - 1; e3 < i4; e3 += 3) {
          const t5 = e3 + 0, i5 = e3 + 1, r4 = e3 + 2;
          n3.push(t5, i5, i5, r4, r4, t5);
        }
      }
    }
    const o3 = new (Qn(n3) ? gs : ms)(n3, 1);
    o3.version = a3;
    const l2 = s2.get(t3);
    l2 && e2.remove(l2), s2.set(t3, o3);
  }
  return { get: function(t3, e3) {
    return true === r2[e3.id] || (e3.addEventListener("dispose", a2), r2[e3.id] = true, n2.memory.geometries++), e3;
  }, update: function(n3) {
    const i3 = n3.attributes;
    for (const n4 in i3) e2.update(i3[n4], t2.ARRAY_BUFFER);
    const r3 = n3.morphAttributes;
    for (const n4 in r3) {
      const i4 = r3[n4];
      for (let n5 = 0, r4 = i4.length; n5 < r4; n5++) e2.update(i4[n5], t2.ARRAY_BUFFER);
    }
  }, getWireframeAttribute: function(t3) {
    const e3 = s2.get(t3);
    if (e3) {
      const n3 = t3.index;
      null !== n3 && e3.version < n3.version && o2(t3);
    } else o2(t3);
    return s2.get(t3);
  } };
}
function Wa(t2, e2, n2) {
  let i2, r2, s2;
  function a2(e3, a3, o2) {
    0 !== o2 && (t2.drawElementsInstanced(i2, a3, r2, e3 * s2, o2), n2.update(a3, i2, o2));
  }
  this.setMode = function(t3) {
    i2 = t3;
  }, this.setIndex = function(t3) {
    r2 = t3.type, s2 = t3.bytesPerElement;
  }, this.render = function(e3, a3) {
    t2.drawElements(i2, a3, r2, e3 * s2), n2.update(a3, i2, 1);
  }, this.renderInstances = a2, this.renderMultiDraw = function(t3, s3, a3) {
    if (0 === a3) return;
    e2.get("WEBGL_multi_draw").multiDrawElementsWEBGL(i2, s3, 0, r2, t3, 0, a3);
    let o2 = 0;
    for (let t4 = 0; t4 < a3; t4++) o2 += s3[t4];
    n2.update(o2, i2, 1);
  }, this.renderMultiDrawInstances = function(t3, o2, l2, c2) {
    if (0 === l2) return;
    const h2 = e2.get("WEBGL_multi_draw");
    if (null === h2) for (let e3 = 0; e3 < t3.length; e3++) a2(t3[e3] / s2, o2[e3], c2[e3]);
    else {
      h2.multiDrawElementsInstancedWEBGL(i2, o2, 0, r2, t3, 0, c2, 0, l2);
      let e3 = 0;
      for (let t4 = 0; t4 < l2; t4++) e3 += o2[t4] * c2[t4];
      n2.update(e3, i2, 1);
    }
  };
}
function Xa(t2) {
  const e2 = { frame: 0, calls: 0, triangles: 0, points: 0, lines: 0 };
  return { memory: { geometries: 0, textures: 0 }, render: e2, programs: null, autoReset: true, reset: function() {
    e2.calls = 0, e2.triangles = 0, e2.points = 0, e2.lines = 0;
  }, update: function(n2, i2, r2) {
    switch (e2.calls++, i2) {
      case t2.TRIANGLES:
        e2.triangles += r2 * (n2 / 3);
        break;
      case t2.LINES:
        e2.lines += r2 * (n2 / 2);
        break;
      case t2.LINE_STRIP:
        e2.lines += r2 * (n2 - 1);
        break;
      case t2.LINE_LOOP:
        e2.lines += r2 * n2;
        break;
      case t2.POINTS:
        e2.points += r2 * n2;
        break;
      default:
        console.error("THREE.WebGLInfo: Unknown draw mode:", i2);
    }
  } };
}
function ja(t2, e2, n2) {
  const i2 = /* @__PURE__ */ new WeakMap(), r2 = new Mi();
  return { update: function(s2, a2, o2) {
    const l2 = s2.morphTargetInfluences, c2 = a2.morphAttributes.position || a2.morphAttributes.normal || a2.morphAttributes.color, h2 = void 0 !== c2 ? c2.length : 0;
    let u2 = i2.get(a2);
    if (void 0 === u2 || u2.count !== h2) {
      let T2 = function() {
        S2.dispose(), i2.delete(a2), a2.removeEventListener("dispose", T2);
      };
      void 0 !== u2 && u2.texture.dispose();
      const d2 = void 0 !== a2.morphAttributes.position, p2 = void 0 !== a2.morphAttributes.normal, m2 = void 0 !== a2.morphAttributes.color, f2 = a2.morphAttributes.position || [], g2 = a2.morphAttributes.normal || [], v2 = a2.morphAttributes.color || [];
      let _2 = 0;
      true === d2 && (_2 = 1), true === p2 && (_2 = 2), true === m2 && (_2 = 3);
      let x2 = a2.attributes.position.count * _2, y2 = 1;
      x2 > e2.maxTextureSize && (y2 = Math.ceil(x2 / e2.maxTextureSize), x2 = e2.maxTextureSize);
      const M2 = new Float32Array(x2 * y2 * 4 * h2), S2 = new Ti(M2, x2, y2, h2);
      S2.type = Lt, S2.needsUpdate = true;
      const b2 = 4 * _2;
      for (let w2 = 0; w2 < h2; w2++) {
        const E2 = f2[w2], A2 = g2[w2], R2 = v2[w2], C2 = x2 * y2 * 4 * w2;
        for (let I2 = 0; I2 < E2.count; I2++) {
          const P2 = I2 * b2;
          true === d2 && (r2.fromBufferAttribute(E2, I2), M2[C2 + P2 + 0] = r2.x, M2[C2 + P2 + 1] = r2.y, M2[C2 + P2 + 2] = r2.z, M2[C2 + P2 + 3] = 0), true === p2 && (r2.fromBufferAttribute(A2, I2), M2[C2 + P2 + 4] = r2.x, M2[C2 + P2 + 5] = r2.y, M2[C2 + P2 + 6] = r2.z, M2[C2 + P2 + 7] = 0), true === m2 && (r2.fromBufferAttribute(R2, I2), M2[C2 + P2 + 8] = r2.x, M2[C2 + P2 + 9] = r2.y, M2[C2 + P2 + 10] = r2.z, M2[C2 + P2 + 11] = 4 === R2.itemSize ? r2.w : 1);
        }
      }
      u2 = { count: h2, texture: S2, size: new Jn(x2, y2) }, i2.set(a2, u2), a2.addEventListener("dispose", T2);
    }
    if (true === s2.isInstancedMesh && null !== s2.morphTexture) o2.getUniforms().setValue(t2, "morphTexture", s2.morphTexture, n2);
    else {
      let L2 = 0;
      for (let D2 = 0; D2 < l2.length; D2++) L2 += l2[D2];
      const U2 = a2.morphTargetsRelative ? 1 : 1 - L2;
      o2.getUniforms().setValue(t2, "morphTargetBaseInfluence", U2), o2.getUniforms().setValue(t2, "morphTargetInfluences", l2);
    }
    o2.getUniforms().setValue(t2, "morphTargetsTexture", u2.texture, n2), o2.getUniforms().setValue(t2, "morphTargetsTextureSize", u2.size);
  } };
}
function qa(t2, e2, n2, i2) {
  let r2 = /* @__PURE__ */ new WeakMap();
  function s2(t3) {
    const e3 = t3.target;
    e3.removeEventListener("dispose", s2), n2.remove(e3.instanceMatrix), null !== e3.instanceColor && n2.remove(e3.instanceColor);
  }
  return { update: function(a2) {
    const o2 = i2.render.frame, l2 = a2.geometry, c2 = e2.get(a2, l2);
    if (r2.get(c2) !== o2 && (e2.update(c2), r2.set(c2, o2)), a2.isInstancedMesh && (false === a2.hasEventListener("dispose", s2) && a2.addEventListener("dispose", s2), r2.get(a2) !== o2 && (n2.update(a2.instanceMatrix, t2.ARRAY_BUFFER), null !== a2.instanceColor && n2.update(a2.instanceColor, t2.ARRAY_BUFFER), r2.set(a2, o2))), a2.isSkinnedMesh) {
      const t3 = a2.skeleton;
      r2.get(t3) !== o2 && (t3.update(), r2.set(t3, o2));
    }
    return c2;
  }, dispose: function() {
    r2 = /* @__PURE__ */ new WeakMap();
  } };
}
var Ya = class extends yi {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2 = 1026) {
    if (c2 !== Gt && c2 !== Wt) throw new Error("DepthTexture format must be either THREE.DepthFormat or THREE.DepthStencilFormat");
    void 0 === n2 && c2 === Gt && (n2 = Pt), void 0 === n2 && c2 === Wt && (n2 = Ot), super(null, i2, r2, s2, a2, o2, c2, n2, l2), this.isDepthTexture = true, this.image = { width: t2, height: e2 }, this.magFilter = void 0 !== a2 ? a2 : gt, this.minFilter = void 0 !== o2 ? o2 : gt, this.flipY = false, this.generateMipmaps = false, this.compareFunction = null;
  }
  copy(t2) {
    return super.copy(t2), this.compareFunction = t2.compareFunction, this;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return null !== this.compareFunction && (e2.compareFunction = this.compareFunction), e2;
  }
};
var Za = new yi();
var Ja = new Ya(1, 1);
var Ka = new Ti();
var $a = new Ei();
var Qa = new Qs();
var to = [];
var eo = [];
var no = new Float32Array(16);
var io = new Float32Array(9);
var ro = new Float32Array(4);
function so(t2, e2, n2) {
  const i2 = t2[0];
  if (i2 <= 0 || i2 > 0) return t2;
  const r2 = e2 * n2;
  let s2 = to[r2];
  if (void 0 === s2 && (s2 = new Float32Array(r2), to[r2] = s2), 0 !== e2) {
    i2.toArray(s2, 0);
    for (let i3 = 1, r3 = 0; i3 !== e2; ++i3) r3 += n2, t2[i3].toArray(s2, r3);
  }
  return s2;
}
function ao(t2, e2) {
  if (t2.length !== e2.length) return false;
  for (let n2 = 0, i2 = t2.length; n2 < i2; n2++) if (t2[n2] !== e2[n2]) return false;
  return true;
}
function oo(t2, e2) {
  for (let n2 = 0, i2 = e2.length; n2 < i2; n2++) t2[n2] = e2[n2];
}
function lo(t2, e2) {
  let n2 = eo[e2];
  void 0 === n2 && (n2 = new Int32Array(e2), eo[e2] = n2);
  for (let i2 = 0; i2 !== e2; ++i2) n2[i2] = t2.allocateTextureUnit();
  return n2;
}
function co(t2, e2) {
  const n2 = this.cache;
  n2[0] !== e2 && (t2.uniform1f(this.addr, e2), n2[0] = e2);
}
function ho(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y || (t2.uniform2f(this.addr, e2.x, e2.y), n2[0] = e2.x, n2[1] = e2.y);
  else {
    if (ao(n2, e2)) return;
    t2.uniform2fv(this.addr, e2), oo(n2, e2);
  }
}
function uo(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y && n2[2] === e2.z || (t2.uniform3f(this.addr, e2.x, e2.y, e2.z), n2[0] = e2.x, n2[1] = e2.y, n2[2] = e2.z);
  else if (void 0 !== e2.r) n2[0] === e2.r && n2[1] === e2.g && n2[2] === e2.b || (t2.uniform3f(this.addr, e2.r, e2.g, e2.b), n2[0] = e2.r, n2[1] = e2.g, n2[2] = e2.b);
  else {
    if (ao(n2, e2)) return;
    t2.uniform3fv(this.addr, e2), oo(n2, e2);
  }
}
function po(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y && n2[2] === e2.z && n2[3] === e2.w || (t2.uniform4f(this.addr, e2.x, e2.y, e2.z, e2.w), n2[0] = e2.x, n2[1] = e2.y, n2[2] = e2.z, n2[3] = e2.w);
  else {
    if (ao(n2, e2)) return;
    t2.uniform4fv(this.addr, e2), oo(n2, e2);
  }
}
function mo(t2, e2) {
  const n2 = this.cache, i2 = e2.elements;
  if (void 0 === i2) {
    if (ao(n2, e2)) return;
    t2.uniformMatrix2fv(this.addr, false, e2), oo(n2, e2);
  } else {
    if (ao(n2, i2)) return;
    ro.set(i2), t2.uniformMatrix2fv(this.addr, false, ro), oo(n2, i2);
  }
}
function fo(t2, e2) {
  const n2 = this.cache, i2 = e2.elements;
  if (void 0 === i2) {
    if (ao(n2, e2)) return;
    t2.uniformMatrix3fv(this.addr, false, e2), oo(n2, e2);
  } else {
    if (ao(n2, i2)) return;
    io.set(i2), t2.uniformMatrix3fv(this.addr, false, io), oo(n2, i2);
  }
}
function go(t2, e2) {
  const n2 = this.cache, i2 = e2.elements;
  if (void 0 === i2) {
    if (ao(n2, e2)) return;
    t2.uniformMatrix4fv(this.addr, false, e2), oo(n2, e2);
  } else {
    if (ao(n2, i2)) return;
    no.set(i2), t2.uniformMatrix4fv(this.addr, false, no), oo(n2, i2);
  }
}
function vo(t2, e2) {
  const n2 = this.cache;
  n2[0] !== e2 && (t2.uniform1i(this.addr, e2), n2[0] = e2);
}
function _o(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y || (t2.uniform2i(this.addr, e2.x, e2.y), n2[0] = e2.x, n2[1] = e2.y);
  else {
    if (ao(n2, e2)) return;
    t2.uniform2iv(this.addr, e2), oo(n2, e2);
  }
}
function xo(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y && n2[2] === e2.z || (t2.uniform3i(this.addr, e2.x, e2.y, e2.z), n2[0] = e2.x, n2[1] = e2.y, n2[2] = e2.z);
  else {
    if (ao(n2, e2)) return;
    t2.uniform3iv(this.addr, e2), oo(n2, e2);
  }
}
function yo(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y && n2[2] === e2.z && n2[3] === e2.w || (t2.uniform4i(this.addr, e2.x, e2.y, e2.z, e2.w), n2[0] = e2.x, n2[1] = e2.y, n2[2] = e2.z, n2[3] = e2.w);
  else {
    if (ao(n2, e2)) return;
    t2.uniform4iv(this.addr, e2), oo(n2, e2);
  }
}
function Mo(t2, e2) {
  const n2 = this.cache;
  n2[0] !== e2 && (t2.uniform1ui(this.addr, e2), n2[0] = e2);
}
function So(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y || (t2.uniform2ui(this.addr, e2.x, e2.y), n2[0] = e2.x, n2[1] = e2.y);
  else {
    if (ao(n2, e2)) return;
    t2.uniform2uiv(this.addr, e2), oo(n2, e2);
  }
}
function bo(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y && n2[2] === e2.z || (t2.uniform3ui(this.addr, e2.x, e2.y, e2.z), n2[0] = e2.x, n2[1] = e2.y, n2[2] = e2.z);
  else {
    if (ao(n2, e2)) return;
    t2.uniform3uiv(this.addr, e2), oo(n2, e2);
  }
}
function To(t2, e2) {
  const n2 = this.cache;
  if (void 0 !== e2.x) n2[0] === e2.x && n2[1] === e2.y && n2[2] === e2.z && n2[3] === e2.w || (t2.uniform4ui(this.addr, e2.x, e2.y, e2.z, e2.w), n2[0] = e2.x, n2[1] = e2.y, n2[2] = e2.z, n2[3] = e2.w);
  else {
    if (ao(n2, e2)) return;
    t2.uniform4uiv(this.addr, e2), oo(n2, e2);
  }
}
function wo(t2, e2, n2) {
  const i2 = this.cache, r2 = n2.allocateTextureUnit();
  let s2;
  i2[0] !== r2 && (t2.uniform1i(this.addr, r2), i2[0] = r2), this.type === t2.SAMPLER_2D_SHADOW ? (Ja.compareFunction = 515, s2 = Ja) : s2 = Za, n2.setTexture2D(e2 || s2, r2);
}
function Eo(t2, e2, n2) {
  const i2 = this.cache, r2 = n2.allocateTextureUnit();
  i2[0] !== r2 && (t2.uniform1i(this.addr, r2), i2[0] = r2), n2.setTexture3D(e2 || $a, r2);
}
function Ao(t2, e2, n2) {
  const i2 = this.cache, r2 = n2.allocateTextureUnit();
  i2[0] !== r2 && (t2.uniform1i(this.addr, r2), i2[0] = r2), n2.setTextureCube(e2 || Qa, r2);
}
function Ro(t2, e2, n2) {
  const i2 = this.cache, r2 = n2.allocateTextureUnit();
  i2[0] !== r2 && (t2.uniform1i(this.addr, r2), i2[0] = r2), n2.setTexture2DArray(e2 || Ka, r2);
}
function Co(t2, e2) {
  t2.uniform1fv(this.addr, e2);
}
function Io(t2, e2) {
  const n2 = so(e2, this.size, 2);
  t2.uniform2fv(this.addr, n2);
}
function Po(t2, e2) {
  const n2 = so(e2, this.size, 3);
  t2.uniform3fv(this.addr, n2);
}
function Lo(t2, e2) {
  const n2 = so(e2, this.size, 4);
  t2.uniform4fv(this.addr, n2);
}
function Uo(t2, e2) {
  const n2 = so(e2, this.size, 4);
  t2.uniformMatrix2fv(this.addr, false, n2);
}
function Do(t2, e2) {
  const n2 = so(e2, this.size, 9);
  t2.uniformMatrix3fv(this.addr, false, n2);
}
function No(t2, e2) {
  const n2 = so(e2, this.size, 16);
  t2.uniformMatrix4fv(this.addr, false, n2);
}
function Oo(t2, e2) {
  t2.uniform1iv(this.addr, e2);
}
function Fo(t2, e2) {
  t2.uniform2iv(this.addr, e2);
}
function Bo(t2, e2) {
  t2.uniform3iv(this.addr, e2);
}
function zo(t2, e2) {
  t2.uniform4iv(this.addr, e2);
}
function ko(t2, e2) {
  t2.uniform1uiv(this.addr, e2);
}
function Vo(t2, e2) {
  t2.uniform2uiv(this.addr, e2);
}
function Ho(t2, e2) {
  t2.uniform3uiv(this.addr, e2);
}
function Go(t2, e2) {
  t2.uniform4uiv(this.addr, e2);
}
function Wo(t2, e2, n2) {
  const i2 = this.cache, r2 = e2.length, s2 = lo(n2, r2);
  ao(i2, s2) || (t2.uniform1iv(this.addr, s2), oo(i2, s2));
  for (let t3 = 0; t3 !== r2; ++t3) n2.setTexture2D(e2[t3] || Za, s2[t3]);
}
function Xo(t2, e2, n2) {
  const i2 = this.cache, r2 = e2.length, s2 = lo(n2, r2);
  ao(i2, s2) || (t2.uniform1iv(this.addr, s2), oo(i2, s2));
  for (let t3 = 0; t3 !== r2; ++t3) n2.setTexture3D(e2[t3] || $a, s2[t3]);
}
function jo(t2, e2, n2) {
  const i2 = this.cache, r2 = e2.length, s2 = lo(n2, r2);
  ao(i2, s2) || (t2.uniform1iv(this.addr, s2), oo(i2, s2));
  for (let t3 = 0; t3 !== r2; ++t3) n2.setTextureCube(e2[t3] || Qa, s2[t3]);
}
function qo(t2, e2, n2) {
  const i2 = this.cache, r2 = e2.length, s2 = lo(n2, r2);
  ao(i2, s2) || (t2.uniform1iv(this.addr, s2), oo(i2, s2));
  for (let t3 = 0; t3 !== r2; ++t3) n2.setTexture2DArray(e2[t3] || Ka, s2[t3]);
}
var Yo = class {
  constructor(t2, e2, n2) {
    this.id = t2, this.addr = n2, this.cache = [], this.type = e2.type, this.setValue = function(t3) {
      switch (t3) {
        case 5126:
          return co;
        case 35664:
          return ho;
        case 35665:
          return uo;
        case 35666:
          return po;
        case 35674:
          return mo;
        case 35675:
          return fo;
        case 35676:
          return go;
        case 5124:
        case 35670:
          return vo;
        case 35667:
        case 35671:
          return _o;
        case 35668:
        case 35672:
          return xo;
        case 35669:
        case 35673:
          return yo;
        case 5125:
          return Mo;
        case 36294:
          return So;
        case 36295:
          return bo;
        case 36296:
          return To;
        case 35678:
        case 36198:
        case 36298:
        case 36306:
        case 35682:
          return wo;
        case 35679:
        case 36299:
        case 36307:
          return Eo;
        case 35680:
        case 36300:
        case 36308:
        case 36293:
          return Ao;
        case 36289:
        case 36303:
        case 36311:
        case 36292:
          return Ro;
      }
    }(e2.type);
  }
};
var Zo = class {
  constructor(t2, e2, n2) {
    this.id = t2, this.addr = n2, this.cache = [], this.type = e2.type, this.size = e2.size, this.setValue = function(t3) {
      switch (t3) {
        case 5126:
          return Co;
        case 35664:
          return Io;
        case 35665:
          return Po;
        case 35666:
          return Lo;
        case 35674:
          return Uo;
        case 35675:
          return Do;
        case 35676:
          return No;
        case 5124:
        case 35670:
          return Oo;
        case 35667:
        case 35671:
          return Fo;
        case 35668:
        case 35672:
          return Bo;
        case 35669:
        case 35673:
          return zo;
        case 5125:
          return ko;
        case 36294:
          return Vo;
        case 36295:
          return Ho;
        case 36296:
          return Go;
        case 35678:
        case 36198:
        case 36298:
        case 36306:
        case 35682:
          return Wo;
        case 35679:
        case 36299:
        case 36307:
          return Xo;
        case 35680:
        case 36300:
        case 36308:
        case 36293:
          return jo;
        case 36289:
        case 36303:
        case 36311:
        case 36292:
          return qo;
      }
    }(e2.type);
  }
};
var Jo = class {
  constructor(t2) {
    this.id = t2, this.seq = [], this.map = {};
  }
  setValue(t2, e2, n2) {
    const i2 = this.seq;
    for (let r2 = 0, s2 = i2.length; r2 !== s2; ++r2) {
      const s3 = i2[r2];
      s3.setValue(t2, e2[s3.id], n2);
    }
  }
};
var Ko = /(\w+)(\])?(\[|\.)?/g;
function $o(t2, e2) {
  t2.seq.push(e2), t2.map[e2.id] = e2;
}
function Qo(t2, e2, n2) {
  const i2 = t2.name, r2 = i2.length;
  for (Ko.lastIndex = 0; ; ) {
    const s2 = Ko.exec(i2), a2 = Ko.lastIndex;
    let o2 = s2[1];
    const l2 = "]" === s2[2], c2 = s2[3];
    if (l2 && (o2 |= 0), void 0 === c2 || "[" === c2 && a2 + 2 === r2) {
      $o(n2, void 0 === c2 ? new Yo(o2, t2, e2) : new Zo(o2, t2, e2));
      break;
    }
    {
      let t3 = n2.map[o2];
      void 0 === t3 && (t3 = new Jo(o2), $o(n2, t3)), n2 = t3;
    }
  }
}
var tl = class {
  constructor(t2, e2) {
    this.seq = [], this.map = {};
    const n2 = t2.getProgramParameter(e2, t2.ACTIVE_UNIFORMS);
    for (let i2 = 0; i2 < n2; ++i2) {
      const n3 = t2.getActiveUniform(e2, i2);
      Qo(n3, t2.getUniformLocation(e2, n3.name), this);
    }
  }
  setValue(t2, e2, n2, i2) {
    const r2 = this.map[e2];
    void 0 !== r2 && r2.setValue(t2, n2, i2);
  }
  setOptional(t2, e2, n2) {
    const i2 = e2[n2];
    void 0 !== i2 && this.setValue(t2, n2, i2);
  }
  static upload(t2, e2, n2, i2) {
    for (let r2 = 0, s2 = e2.length; r2 !== s2; ++r2) {
      const s3 = e2[r2], a2 = n2[s3.id];
      false !== a2.needsUpdate && s3.setValue(t2, a2.value, i2);
    }
  }
  static seqWithValue(t2, e2) {
    const n2 = [];
    for (let i2 = 0, r2 = t2.length; i2 !== r2; ++i2) {
      const r3 = t2[i2];
      r3.id in e2 && n2.push(r3);
    }
    return n2;
  }
};
function el(t2, e2, n2) {
  const i2 = t2.createShader(e2);
  return t2.shaderSource(i2, n2), t2.compileShader(i2), i2;
}
var nl = 0;
var il = new Kn();
function rl(t2, e2, n2) {
  const i2 = t2.getShaderParameter(e2, t2.COMPILE_STATUS), r2 = t2.getShaderInfoLog(e2).trim();
  if (i2 && "" === r2) return "";
  const s2 = /ERROR: 0:(\d+)/.exec(r2);
  if (s2) {
    const i3 = parseInt(s2[1]);
    return n2.toUpperCase() + "\n\n" + r2 + "\n\n" + function(t3, e3) {
      const n3 = t3.split("\n"), i4 = [], r3 = Math.max(e3 - 6, 0), s3 = Math.min(e3 + 6, n3.length);
      for (let t4 = r3; t4 < s3; t4++) {
        const r4 = t4 + 1;
        i4.push(`${r4 === e3 ? ">" : " "} ${r4}: ${n3[t4]}`);
      }
      return i4.join("\n");
    }(t2.getShaderSource(e2), i3);
  }
  return r2;
}
function sl(t2, e2) {
  const n2 = function(t3) {
    ai._getMatrix(il, ai.workingColorSpace, t3);
    const e3 = `mat3( ${il.elements.map((t4) => t4.toFixed(4))} )`;
    switch (ai.getTransfer(t3)) {
      case $e:
        return [e3, "LinearTransferOETF"];
      case Qe:
        return [e3, "sRGBTransferOETF"];
      default:
        return console.warn("THREE.WebGLProgram: Unsupported color space: ", t3), [e3, "LinearTransferOETF"];
    }
  }(e2);
  return [`vec4 ${t2}( vec4 value ) {`, `	return ${n2[1]}( vec4( value.rgb * ${n2[0]}, value.a ) );`, "}"].join("\n");
}
function al(t2, e2) {
  let n2;
  switch (e2) {
    case 1:
      n2 = "Linear";
      break;
    case 2:
      n2 = "Reinhard";
      break;
    case 3:
      n2 = "Cineon";
      break;
    case 4:
      n2 = "ACESFilmic";
      break;
    case 6:
      n2 = "AgX";
      break;
    case 7:
      n2 = "Neutral";
      break;
    case 5:
      n2 = "Custom";
      break;
    default:
      console.warn("THREE.WebGLProgram: Unsupported toneMapping:", e2), n2 = "Linear";
  }
  return "vec3 " + t2 + "( vec3 color ) { return " + n2 + "ToneMapping( color ); }";
}
var ol = new Ci();
function ll() {
  ai.getLuminanceCoefficients(ol);
  return ["float luminance( const in vec3 rgb ) {", `	const vec3 weights = vec3( ${ol.x.toFixed(4)}, ${ol.y.toFixed(4)}, ${ol.z.toFixed(4)} );`, "	return dot( weights, rgb );", "}"].join("\n");
}
function cl(t2) {
  return "" !== t2;
}
function hl(t2, e2) {
  const n2 = e2.numSpotLightShadows + e2.numSpotLightMaps - e2.numSpotLightShadowsWithMaps;
  return t2.replace(/NUM_DIR_LIGHTS/g, e2.numDirLights).replace(/NUM_SPOT_LIGHTS/g, e2.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g, e2.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g, n2).replace(/NUM_RECT_AREA_LIGHTS/g, e2.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g, e2.numPointLights).replace(/NUM_HEMI_LIGHTS/g, e2.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g, e2.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g, e2.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g, e2.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g, e2.numPointLightShadows);
}
function ul(t2, e2) {
  return t2.replace(/NUM_CLIPPING_PLANES/g, e2.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g, e2.numClippingPlanes - e2.numClipIntersection);
}
var dl = /^[ \t]*#include +<([\w\d./]+)>/gm;
function pl(t2) {
  return t2.replace(dl, fl);
}
var ml = /* @__PURE__ */ new Map();
function fl(t2, e2) {
  let n2 = ua[e2];
  if (void 0 === n2) {
    const t3 = ml.get(e2);
    if (void 0 === t3) throw new Error("Can not resolve #include <" + e2 + ">");
    n2 = ua[t3], console.warn('THREE.WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.', e2, t3);
  }
  return pl(n2);
}
var gl = /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;
function vl(t2) {
  return t2.replace(gl, _l);
}
function _l(t2, e2, n2, i2) {
  let r2 = "";
  for (let t3 = parseInt(e2); t3 < parseInt(n2); t3++) r2 += i2.replace(/\[\s*i\s*\]/g, "[ " + t3 + " ]").replace(/UNROLLED_LOOP_INDEX/g, t3);
  return r2;
}
function xl(t2) {
  let e2 = `precision ${t2.precision} float;
	precision ${t2.precision} int;
	precision ${t2.precision} sampler2D;
	precision ${t2.precision} samplerCube;
	precision ${t2.precision} sampler3D;
	precision ${t2.precision} sampler2DArray;
	precision ${t2.precision} sampler2DShadow;
	precision ${t2.precision} samplerCubeShadow;
	precision ${t2.precision} sampler2DArrayShadow;
	precision ${t2.precision} isampler2D;
	precision ${t2.precision} isampler3D;
	precision ${t2.precision} isamplerCube;
	precision ${t2.precision} isampler2DArray;
	precision ${t2.precision} usampler2D;
	precision ${t2.precision} usampler3D;
	precision ${t2.precision} usamplerCube;
	precision ${t2.precision} usampler2DArray;
	`;
  return "highp" === t2.precision ? e2 += "\n#define HIGH_PRECISION" : "mediump" === t2.precision ? e2 += "\n#define MEDIUM_PRECISION" : "lowp" === t2.precision && (e2 += "\n#define LOW_PRECISION"), e2;
}
function yl(t2, e2, n2, i2) {
  const r2 = t2.getContext(), s2 = n2.defines;
  let a2 = n2.vertexShader, o2 = n2.fragmentShader;
  const l2 = function(t3) {
    let e3 = "SHADOWMAP_TYPE_BASIC";
    return 1 === t3.shadowMapType ? e3 = "SHADOWMAP_TYPE_PCF" : 2 === t3.shadowMapType ? e3 = "SHADOWMAP_TYPE_PCF_SOFT" : 3 === t3.shadowMapType && (e3 = "SHADOWMAP_TYPE_VSM"), e3;
  }(n2), c2 = function(t3) {
    let e3 = "ENVMAP_TYPE_CUBE";
    if (t3.envMap) switch (t3.envMapMode) {
      case lt:
      case ct:
        e3 = "ENVMAP_TYPE_CUBE";
        break;
      case dt:
        e3 = "ENVMAP_TYPE_CUBE_UV";
    }
    return e3;
  }(n2), h2 = function(t3) {
    let e3 = "ENVMAP_MODE_REFLECTION";
    t3.envMap && t3.envMapMode === ct && (e3 = "ENVMAP_MODE_REFRACTION");
    return e3;
  }(n2), u2 = function(t3) {
    let e3 = "ENVMAP_BLENDING_NONE";
    if (t3.envMap) switch (t3.combine) {
      case 0:
        e3 = "ENVMAP_BLENDING_MULTIPLY";
        break;
      case 1:
        e3 = "ENVMAP_BLENDING_MIX";
        break;
      case 2:
        e3 = "ENVMAP_BLENDING_ADD";
    }
    return e3;
  }(n2), d2 = function(t3) {
    const e3 = t3.envMapCubeUVHeight;
    if (null === e3) return null;
    const n3 = Math.log2(e3) - 2, i3 = 1 / e3;
    return { texelWidth: 1 / (3 * Math.max(Math.pow(2, n3), 112)), texelHeight: i3, maxMip: n3 };
  }(n2), p2 = function(t3) {
    return [t3.extensionClipCullDistance ? "#extension GL_ANGLE_clip_cull_distance : require" : "", t3.extensionMultiDraw ? "#extension GL_ANGLE_multi_draw : require" : ""].filter(cl).join("\n");
  }(n2), m2 = function(t3) {
    const e3 = [];
    for (const n3 in t3) {
      const i3 = t3[n3];
      false !== i3 && e3.push("#define " + n3 + " " + i3);
    }
    return e3.join("\n");
  }(s2), f2 = r2.createProgram();
  let g2, v2, _2 = n2.glslVersion ? "#version " + n2.glslVersion + "\n" : "";
  n2.isRawShaderMaterial ? (g2 = ["#define SHADER_TYPE " + n2.shaderType, "#define SHADER_NAME " + n2.shaderName, m2].filter(cl).join("\n"), g2.length > 0 && (g2 += "\n"), v2 = ["#define SHADER_TYPE " + n2.shaderType, "#define SHADER_NAME " + n2.shaderName, m2].filter(cl).join("\n"), v2.length > 0 && (v2 += "\n")) : (g2 = [xl(n2), "#define SHADER_TYPE " + n2.shaderType, "#define SHADER_NAME " + n2.shaderName, m2, n2.extensionClipCullDistance ? "#define USE_CLIP_DISTANCE" : "", n2.batching ? "#define USE_BATCHING" : "", n2.batchingColor ? "#define USE_BATCHING_COLOR" : "", n2.instancing ? "#define USE_INSTANCING" : "", n2.instancingColor ? "#define USE_INSTANCING_COLOR" : "", n2.instancingMorph ? "#define USE_INSTANCING_MORPH" : "", n2.useFog && n2.fog ? "#define USE_FOG" : "", n2.useFog && n2.fogExp2 ? "#define FOG_EXP2" : "", n2.map ? "#define USE_MAP" : "", n2.envMap ? "#define USE_ENVMAP" : "", n2.envMap ? "#define " + h2 : "", n2.lightMap ? "#define USE_LIGHTMAP" : "", n2.aoMap ? "#define USE_AOMAP" : "", n2.bumpMap ? "#define USE_BUMPMAP" : "", n2.normalMap ? "#define USE_NORMALMAP" : "", n2.normalMapObjectSpace ? "#define USE_NORMALMAP_OBJECTSPACE" : "", n2.normalMapTangentSpace ? "#define USE_NORMALMAP_TANGENTSPACE" : "", n2.displacementMap ? "#define USE_DISPLACEMENTMAP" : "", n2.emissiveMap ? "#define USE_EMISSIVEMAP" : "", n2.anisotropy ? "#define USE_ANISOTROPY" : "", n2.anisotropyMap ? "#define USE_ANISOTROPYMAP" : "", n2.clearcoatMap ? "#define USE_CLEARCOATMAP" : "", n2.clearcoatRoughnessMap ? "#define USE_CLEARCOAT_ROUGHNESSMAP" : "", n2.clearcoatNormalMap ? "#define USE_CLEARCOAT_NORMALMAP" : "", n2.iridescenceMap ? "#define USE_IRIDESCENCEMAP" : "", n2.iridescenceThicknessMap ? "#define USE_IRIDESCENCE_THICKNESSMAP" : "", n2.specularMap ? "#define USE_SPECULARMAP" : "", n2.specularColorMap ? "#define USE_SPECULAR_COLORMAP" : "", n2.specularIntensityMap ? "#define USE_SPECULAR_INTENSITYMAP" : "", n2.roughnessMap ? "#define USE_ROUGHNESSMAP" : "", n2.metalnessMap ? "#define USE_METALNESSMAP" : "", n2.alphaMap ? "#define USE_ALPHAMAP" : "", n2.alphaHash ? "#define USE_ALPHAHASH" : "", n2.transmission ? "#define USE_TRANSMISSION" : "", n2.transmissionMap ? "#define USE_TRANSMISSIONMAP" : "", n2.thicknessMap ? "#define USE_THICKNESSMAP" : "", n2.sheenColorMap ? "#define USE_SHEEN_COLORMAP" : "", n2.sheenRoughnessMap ? "#define USE_SHEEN_ROUGHNESSMAP" : "", n2.mapUv ? "#define MAP_UV " + n2.mapUv : "", n2.alphaMapUv ? "#define ALPHAMAP_UV " + n2.alphaMapUv : "", n2.lightMapUv ? "#define LIGHTMAP_UV " + n2.lightMapUv : "", n2.aoMapUv ? "#define AOMAP_UV " + n2.aoMapUv : "", n2.emissiveMapUv ? "#define EMISSIVEMAP_UV " + n2.emissiveMapUv : "", n2.bumpMapUv ? "#define BUMPMAP_UV " + n2.bumpMapUv : "", n2.normalMapUv ? "#define NORMALMAP_UV " + n2.normalMapUv : "", n2.displacementMapUv ? "#define DISPLACEMENTMAP_UV " + n2.displacementMapUv : "", n2.metalnessMapUv ? "#define METALNESSMAP_UV " + n2.metalnessMapUv : "", n2.roughnessMapUv ? "#define ROUGHNESSMAP_UV " + n2.roughnessMapUv : "", n2.anisotropyMapUv ? "#define ANISOTROPYMAP_UV " + n2.anisotropyMapUv : "", n2.clearcoatMapUv ? "#define CLEARCOATMAP_UV " + n2.clearcoatMapUv : "", n2.clearcoatNormalMapUv ? "#define CLEARCOAT_NORMALMAP_UV " + n2.clearcoatNormalMapUv : "", n2.clearcoatRoughnessMapUv ? "#define CLEARCOAT_ROUGHNESSMAP_UV " + n2.clearcoatRoughnessMapUv : "", n2.iridescenceMapUv ? "#define IRIDESCENCEMAP_UV " + n2.iridescenceMapUv : "", n2.iridescenceThicknessMapUv ? "#define IRIDESCENCE_THICKNESSMAP_UV " + n2.iridescenceThicknessMapUv : "", n2.sheenColorMapUv ? "#define SHEEN_COLORMAP_UV " + n2.sheenColorMapUv : "", n2.sheenRoughnessMapUv ? "#define SHEEN_ROUGHNESSMAP_UV " + n2.sheenRoughnessMapUv : "", n2.specularMapUv ? "#define SPECULARMAP_UV " + n2.specularMapUv : "", n2.specularColorMapUv ? "#define SPECULAR_COLORMAP_UV " + n2.specularColorMapUv : "", n2.specularIntensityMapUv ? "#define SPECULAR_INTENSITYMAP_UV " + n2.specularIntensityMapUv : "", n2.transmissionMapUv ? "#define TRANSMISSIONMAP_UV " + n2.transmissionMapUv : "", n2.thicknessMapUv ? "#define THICKNESSMAP_UV " + n2.thicknessMapUv : "", n2.vertexTangents && false === n2.flatShading ? "#define USE_TANGENT" : "", n2.vertexColors ? "#define USE_COLOR" : "", n2.vertexAlphas ? "#define USE_COLOR_ALPHA" : "", n2.vertexUv1s ? "#define USE_UV1" : "", n2.vertexUv2s ? "#define USE_UV2" : "", n2.vertexUv3s ? "#define USE_UV3" : "", n2.pointsUvs ? "#define USE_POINTS_UV" : "", n2.flatShading ? "#define FLAT_SHADED" : "", n2.skinning ? "#define USE_SKINNING" : "", n2.morphTargets ? "#define USE_MORPHTARGETS" : "", n2.morphNormals && false === n2.flatShading ? "#define USE_MORPHNORMALS" : "", n2.morphColors ? "#define USE_MORPHCOLORS" : "", n2.morphTargetsCount > 0 ? "#define MORPHTARGETS_TEXTURE_STRIDE " + n2.morphTextureStride : "", n2.morphTargetsCount > 0 ? "#define MORPHTARGETS_COUNT " + n2.morphTargetsCount : "", n2.doubleSided ? "#define DOUBLE_SIDED" : "", n2.flipSided ? "#define FLIP_SIDED" : "", n2.shadowMapEnabled ? "#define USE_SHADOWMAP" : "", n2.shadowMapEnabled ? "#define " + l2 : "", n2.sizeAttenuation ? "#define USE_SIZEATTENUATION" : "", n2.numLightProbes > 0 ? "#define USE_LIGHT_PROBES" : "", n2.logarithmicDepthBuffer ? "#define USE_LOGDEPTHBUF" : "", n2.reverseDepthBuffer ? "#define USE_REVERSEDEPTHBUF" : "", "uniform mat4 modelMatrix;", "uniform mat4 modelViewMatrix;", "uniform mat4 projectionMatrix;", "uniform mat4 viewMatrix;", "uniform mat3 normalMatrix;", "uniform vec3 cameraPosition;", "uniform bool isOrthographic;", "#ifdef USE_INSTANCING", "	attribute mat4 instanceMatrix;", "#endif", "#ifdef USE_INSTANCING_COLOR", "	attribute vec3 instanceColor;", "#endif", "#ifdef USE_INSTANCING_MORPH", "	uniform sampler2D morphTexture;", "#endif", "attribute vec3 position;", "attribute vec3 normal;", "attribute vec2 uv;", "#ifdef USE_UV1", "	attribute vec2 uv1;", "#endif", "#ifdef USE_UV2", "	attribute vec2 uv2;", "#endif", "#ifdef USE_UV3", "	attribute vec2 uv3;", "#endif", "#ifdef USE_TANGENT", "	attribute vec4 tangent;", "#endif", "#if defined( USE_COLOR_ALPHA )", "	attribute vec4 color;", "#elif defined( USE_COLOR )", "	attribute vec3 color;", "#endif", "#ifdef USE_SKINNING", "	attribute vec4 skinIndex;", "	attribute vec4 skinWeight;", "#endif", "\n"].filter(cl).join("\n"), v2 = [xl(n2), "#define SHADER_TYPE " + n2.shaderType, "#define SHADER_NAME " + n2.shaderName, m2, n2.useFog && n2.fog ? "#define USE_FOG" : "", n2.useFog && n2.fogExp2 ? "#define FOG_EXP2" : "", n2.alphaToCoverage ? "#define ALPHA_TO_COVERAGE" : "", n2.map ? "#define USE_MAP" : "", n2.matcap ? "#define USE_MATCAP" : "", n2.envMap ? "#define USE_ENVMAP" : "", n2.envMap ? "#define " + c2 : "", n2.envMap ? "#define " + h2 : "", n2.envMap ? "#define " + u2 : "", d2 ? "#define CUBEUV_TEXEL_WIDTH " + d2.texelWidth : "", d2 ? "#define CUBEUV_TEXEL_HEIGHT " + d2.texelHeight : "", d2 ? "#define CUBEUV_MAX_MIP " + d2.maxMip + ".0" : "", n2.lightMap ? "#define USE_LIGHTMAP" : "", n2.aoMap ? "#define USE_AOMAP" : "", n2.bumpMap ? "#define USE_BUMPMAP" : "", n2.normalMap ? "#define USE_NORMALMAP" : "", n2.normalMapObjectSpace ? "#define USE_NORMALMAP_OBJECTSPACE" : "", n2.normalMapTangentSpace ? "#define USE_NORMALMAP_TANGENTSPACE" : "", n2.emissiveMap ? "#define USE_EMISSIVEMAP" : "", n2.anisotropy ? "#define USE_ANISOTROPY" : "", n2.anisotropyMap ? "#define USE_ANISOTROPYMAP" : "", n2.clearcoat ? "#define USE_CLEARCOAT" : "", n2.clearcoatMap ? "#define USE_CLEARCOATMAP" : "", n2.clearcoatRoughnessMap ? "#define USE_CLEARCOAT_ROUGHNESSMAP" : "", n2.clearcoatNormalMap ? "#define USE_CLEARCOAT_NORMALMAP" : "", n2.dispersion ? "#define USE_DISPERSION" : "", n2.iridescence ? "#define USE_IRIDESCENCE" : "", n2.iridescenceMap ? "#define USE_IRIDESCENCEMAP" : "", n2.iridescenceThicknessMap ? "#define USE_IRIDESCENCE_THICKNESSMAP" : "", n2.specularMap ? "#define USE_SPECULARMAP" : "", n2.specularColorMap ? "#define USE_SPECULAR_COLORMAP" : "", n2.specularIntensityMap ? "#define USE_SPECULAR_INTENSITYMAP" : "", n2.roughnessMap ? "#define USE_ROUGHNESSMAP" : "", n2.metalnessMap ? "#define USE_METALNESSMAP" : "", n2.alphaMap ? "#define USE_ALPHAMAP" : "", n2.alphaTest ? "#define USE_ALPHATEST" : "", n2.alphaHash ? "#define USE_ALPHAHASH" : "", n2.sheen ? "#define USE_SHEEN" : "", n2.sheenColorMap ? "#define USE_SHEEN_COLORMAP" : "", n2.sheenRoughnessMap ? "#define USE_SHEEN_ROUGHNESSMAP" : "", n2.transmission ? "#define USE_TRANSMISSION" : "", n2.transmissionMap ? "#define USE_TRANSMISSIONMAP" : "", n2.thicknessMap ? "#define USE_THICKNESSMAP" : "", n2.vertexTangents && false === n2.flatShading ? "#define USE_TANGENT" : "", n2.vertexColors || n2.instancingColor || n2.batchingColor ? "#define USE_COLOR" : "", n2.vertexAlphas ? "#define USE_COLOR_ALPHA" : "", n2.vertexUv1s ? "#define USE_UV1" : "", n2.vertexUv2s ? "#define USE_UV2" : "", n2.vertexUv3s ? "#define USE_UV3" : "", n2.pointsUvs ? "#define USE_POINTS_UV" : "", n2.gradientMap ? "#define USE_GRADIENTMAP" : "", n2.flatShading ? "#define FLAT_SHADED" : "", n2.doubleSided ? "#define DOUBLE_SIDED" : "", n2.flipSided ? "#define FLIP_SIDED" : "", n2.shadowMapEnabled ? "#define USE_SHADOWMAP" : "", n2.shadowMapEnabled ? "#define " + l2 : "", n2.premultipliedAlpha ? "#define PREMULTIPLIED_ALPHA" : "", n2.numLightProbes > 0 ? "#define USE_LIGHT_PROBES" : "", n2.decodeVideoTexture ? "#define DECODE_VIDEO_TEXTURE" : "", n2.decodeVideoTextureEmissive ? "#define DECODE_VIDEO_TEXTURE_EMISSIVE" : "", n2.logarithmicDepthBuffer ? "#define USE_LOGDEPTHBUF" : "", n2.reverseDepthBuffer ? "#define USE_REVERSEDEPTHBUF" : "", "uniform mat4 viewMatrix;", "uniform vec3 cameraPosition;", "uniform bool isOrthographic;", 0 !== n2.toneMapping ? "#define TONE_MAPPING" : "", 0 !== n2.toneMapping ? ua.tonemapping_pars_fragment : "", 0 !== n2.toneMapping ? al("toneMapping", n2.toneMapping) : "", n2.dithering ? "#define DITHERING" : "", n2.opaque ? "#define OPAQUE" : "", ua.colorspace_pars_fragment, sl("linearToOutputTexel", n2.outputColorSpace), ll(), n2.useDepthPacking ? "#define DEPTH_PACKING " + n2.depthPacking : "", "\n"].filter(cl).join("\n")), a2 = pl(a2), a2 = hl(a2, n2), a2 = ul(a2, n2), o2 = pl(o2), o2 = hl(o2, n2), o2 = ul(o2, n2), a2 = vl(a2), o2 = vl(o2), true !== n2.isRawShaderMaterial && (_2 = "#version 300 es\n", g2 = [p2, "#define attribute in", "#define varying out", "#define texture2D texture"].join("\n") + "\n" + g2, v2 = ["#define varying in", n2.glslVersion === Nn ? "" : "layout(location = 0) out highp vec4 pc_fragColor;", n2.glslVersion === Nn ? "" : "#define gl_FragColor pc_fragColor", "#define gl_FragDepthEXT gl_FragDepth", "#define texture2D texture", "#define textureCube texture", "#define texture2DProj textureProj", "#define texture2DLodEXT textureLod", "#define texture2DProjLodEXT textureProjLod", "#define textureCubeLodEXT textureLod", "#define texture2DGradEXT textureGrad", "#define texture2DProjGradEXT textureProjGrad", "#define textureCubeGradEXT textureGrad"].join("\n") + "\n" + v2);
  const x2 = _2 + g2 + a2, y2 = _2 + v2 + o2, M2 = el(r2, r2.VERTEX_SHADER, x2), S2 = el(r2, r2.FRAGMENT_SHADER, y2);
  function b2(e3) {
    if (t2.debug.checkShaderErrors) {
      const n3 = r2.getProgramInfoLog(f2).trim(), i3 = r2.getShaderInfoLog(M2).trim(), s3 = r2.getShaderInfoLog(S2).trim();
      let a3 = true, o3 = true;
      if (false === r2.getProgramParameter(f2, r2.LINK_STATUS)) if (a3 = false, "function" == typeof t2.debug.onShaderError) t2.debug.onShaderError(r2, f2, M2, S2);
      else {
        const t3 = rl(r2, M2, "vertex"), i4 = rl(r2, S2, "fragment");
        console.error("THREE.WebGLProgram: Shader Error " + r2.getError() + " - VALIDATE_STATUS " + r2.getProgramParameter(f2, r2.VALIDATE_STATUS) + "\n\nMaterial Name: " + e3.name + "\nMaterial Type: " + e3.type + "\n\nProgram Info Log: " + n3 + "\n" + t3 + "\n" + i4);
      }
      else "" !== n3 ? console.warn("THREE.WebGLProgram: Program Info Log:", n3) : "" !== i3 && "" !== s3 || (o3 = false);
      o3 && (e3.diagnostics = { runnable: a3, programLog: n3, vertexShader: { log: i3, prefix: g2 }, fragmentShader: { log: s3, prefix: v2 } });
    }
    r2.deleteShader(M2), r2.deleteShader(S2), T2 = new tl(r2, f2), w2 = function(t3, e4) {
      const n3 = {}, i3 = t3.getProgramParameter(e4, t3.ACTIVE_ATTRIBUTES);
      for (let r3 = 0; r3 < i3; r3++) {
        const i4 = t3.getActiveAttrib(e4, r3), s3 = i4.name;
        let a3 = 1;
        i4.type === t3.FLOAT_MAT2 && (a3 = 2), i4.type === t3.FLOAT_MAT3 && (a3 = 3), i4.type === t3.FLOAT_MAT4 && (a3 = 4), n3[s3] = { type: i4.type, location: t3.getAttribLocation(e4, s3), locationSize: a3 };
      }
      return n3;
    }(r2, f2);
  }
  let T2, w2;
  r2.attachShader(f2, M2), r2.attachShader(f2, S2), void 0 !== n2.index0AttributeName ? r2.bindAttribLocation(f2, 0, n2.index0AttributeName) : true === n2.morphTargets && r2.bindAttribLocation(f2, 0, "position"), r2.linkProgram(f2), this.getUniforms = function() {
    return void 0 === T2 && b2(this), T2;
  }, this.getAttributes = function() {
    return void 0 === w2 && b2(this), w2;
  };
  let E2 = false === n2.rendererExtensionParallelShaderCompile;
  return this.isReady = function() {
    return false === E2 && (E2 = r2.getProgramParameter(f2, 37297)), E2;
  }, this.destroy = function() {
    i2.releaseStatesOfProgram(this), r2.deleteProgram(f2), this.program = void 0;
  }, this.type = n2.shaderType, this.name = n2.shaderName, this.id = nl++, this.cacheKey = e2, this.usedTimes = 1, this.program = f2, this.vertexShader = M2, this.fragmentShader = S2, this;
}
var Ml = 0;
var Sl = class {
  constructor() {
    this.shaderCache = /* @__PURE__ */ new Map(), this.materialCache = /* @__PURE__ */ new Map();
  }
  update(t2) {
    const e2 = t2.vertexShader, n2 = t2.fragmentShader, i2 = this._getShaderStage(e2), r2 = this._getShaderStage(n2), s2 = this._getShaderCacheForMaterial(t2);
    return false === s2.has(i2) && (s2.add(i2), i2.usedTimes++), false === s2.has(r2) && (s2.add(r2), r2.usedTimes++), this;
  }
  remove(t2) {
    const e2 = this.materialCache.get(t2);
    for (const t3 of e2) t3.usedTimes--, 0 === t3.usedTimes && this.shaderCache.delete(t3.code);
    return this.materialCache.delete(t2), this;
  }
  getVertexShaderID(t2) {
    return this._getShaderStage(t2.vertexShader).id;
  }
  getFragmentShaderID(t2) {
    return this._getShaderStage(t2.fragmentShader).id;
  }
  dispose() {
    this.shaderCache.clear(), this.materialCache.clear();
  }
  _getShaderCacheForMaterial(t2) {
    const e2 = this.materialCache;
    let n2 = e2.get(t2);
    return void 0 === n2 && (n2 = /* @__PURE__ */ new Set(), e2.set(t2, n2)), n2;
  }
  _getShaderStage(t2) {
    const e2 = this.shaderCache;
    let n2 = e2.get(t2);
    return void 0 === n2 && (n2 = new bl(t2), e2.set(t2, n2)), n2;
  }
};
var bl = class {
  constructor(t2) {
    this.id = Ml++, this.code = t2, this.usedTimes = 0;
  }
};
function Tl(t2, e2, n2, i2, r2, s2, a2) {
  const o2 = new gr(), l2 = new Sl(), c2 = /* @__PURE__ */ new Set(), h2 = [], u2 = r2.logarithmicDepthBuffer, d2 = r2.vertexTextures;
  let p2 = r2.precision;
  const m2 = { MeshDepthMaterial: "depth", MeshDistanceMaterial: "distanceRGBA", MeshNormalMaterial: "normal", MeshBasicMaterial: "basic", MeshLambertMaterial: "lambert", MeshPhongMaterial: "phong", MeshToonMaterial: "toon", MeshStandardMaterial: "physical", MeshPhysicalMaterial: "physical", MeshMatcapMaterial: "matcap", LineBasicMaterial: "basic", LineDashedMaterial: "dashed", PointsMaterial: "points", ShadowMaterial: "shadow", SpriteMaterial: "sprite" };
  function f2(t3) {
    return c2.add(t3), 0 === t3 ? "uv" : `uv${t3}`;
  }
  return { getParameters: function(s3, o3, h3, g2, v2) {
    const _2 = g2.fog, x2 = v2.geometry, y2 = s3.isMeshStandardMaterial ? g2.environment : null, M2 = (s3.isMeshStandardMaterial ? n2 : e2).get(s3.envMap || y2), S2 = M2 && M2.mapping === dt ? M2.image.height : null, b2 = m2[s3.type];
    null !== s3.precision && (p2 = r2.getMaxPrecision(s3.precision), p2 !== s3.precision && console.warn("THREE.WebGLProgram.getParameters:", s3.precision, "not supported, using", p2, "instead."));
    const T2 = x2.morphAttributes.position || x2.morphAttributes.normal || x2.morphAttributes.color, w2 = void 0 !== T2 ? T2.length : 0;
    let E2, A2, R2, C2, I2 = 0;
    if (void 0 !== x2.morphAttributes.position && (I2 = 1), void 0 !== x2.morphAttributes.normal && (I2 = 2), void 0 !== x2.morphAttributes.color && (I2 = 3), b2) {
      const t3 = pa[b2];
      E2 = t3.vertexShader, A2 = t3.fragmentShader;
    } else E2 = s3.vertexShader, A2 = s3.fragmentShader, l2.update(s3), R2 = l2.getVertexShaderID(s3), C2 = l2.getFragmentShaderID(s3);
    const P2 = t2.getRenderTarget(), L2 = t2.state.buffers.depth.getReversed(), U2 = true === v2.isInstancedMesh, D2 = true === v2.isBatchedMesh, N2 = !!s3.map, O2 = !!s3.matcap, F2 = !!M2, B2 = !!s3.aoMap, z2 = !!s3.lightMap, k2 = !!s3.bumpMap, V2 = !!s3.normalMap, H2 = !!s3.displacementMap, G2 = !!s3.emissiveMap, W2 = !!s3.metalnessMap, X2 = !!s3.roughnessMap, j2 = s3.anisotropy > 0, q2 = s3.clearcoat > 0, Y2 = s3.dispersion > 0, Z2 = s3.iridescence > 0, J2 = s3.sheen > 0, K2 = s3.transmission > 0, $2 = j2 && !!s3.anisotropyMap, Q2 = q2 && !!s3.clearcoatMap, tt2 = q2 && !!s3.clearcoatNormalMap, et2 = q2 && !!s3.clearcoatRoughnessMap, nt2 = Z2 && !!s3.iridescenceMap, it2 = Z2 && !!s3.iridescenceThicknessMap, rt2 = J2 && !!s3.sheenColorMap, st2 = J2 && !!s3.sheenRoughnessMap, at2 = !!s3.specularMap, ot2 = !!s3.specularColorMap, lt2 = !!s3.specularIntensityMap, ct2 = K2 && !!s3.transmissionMap, ht2 = K2 && !!s3.thicknessMap, ut2 = !!s3.gradientMap, pt2 = !!s3.alphaMap, mt2 = s3.alphaTest > 0, ft2 = !!s3.alphaHash, gt2 = !!s3.extensions;
    let vt2 = 0;
    s3.toneMapped && (null !== P2 && true !== P2.isXRRenderTarget || (vt2 = t2.toneMapping));
    const _t2 = { shaderID: b2, shaderType: s3.type, shaderName: s3.name, vertexShader: E2, fragmentShader: A2, defines: s3.defines, customVertexShaderID: R2, customFragmentShaderID: C2, isRawShaderMaterial: true === s3.isRawShaderMaterial, glslVersion: s3.glslVersion, precision: p2, batching: D2, batchingColor: D2 && null !== v2._colorsTexture, instancing: U2, instancingColor: U2 && null !== v2.instanceColor, instancingMorph: U2 && null !== v2.morphTexture, supportsVertexTextures: d2, outputColorSpace: null === P2 ? t2.outputColorSpace : true === P2.isXRRenderTarget ? P2.texture.colorSpace : Ke, alphaToCoverage: !!s3.alphaToCoverage, map: N2, matcap: O2, envMap: F2, envMapMode: F2 && M2.mapping, envMapCubeUVHeight: S2, aoMap: B2, lightMap: z2, bumpMap: k2, normalMap: V2, displacementMap: d2 && H2, emissiveMap: G2, normalMapObjectSpace: V2 && 1 === s3.normalMapType, normalMapTangentSpace: V2 && 0 === s3.normalMapType, metalnessMap: W2, roughnessMap: X2, anisotropy: j2, anisotropyMap: $2, clearcoat: q2, clearcoatMap: Q2, clearcoatNormalMap: tt2, clearcoatRoughnessMap: et2, dispersion: Y2, iridescence: Z2, iridescenceMap: nt2, iridescenceThicknessMap: it2, sheen: J2, sheenColorMap: rt2, sheenRoughnessMap: st2, specularMap: at2, specularColorMap: ot2, specularIntensityMap: lt2, transmission: K2, transmissionMap: ct2, thicknessMap: ht2, gradientMap: ut2, opaque: false === s3.transparent && 1 === s3.blending && false === s3.alphaToCoverage, alphaMap: pt2, alphaTest: mt2, alphaHash: ft2, combine: s3.combine, mapUv: N2 && f2(s3.map.channel), aoMapUv: B2 && f2(s3.aoMap.channel), lightMapUv: z2 && f2(s3.lightMap.channel), bumpMapUv: k2 && f2(s3.bumpMap.channel), normalMapUv: V2 && f2(s3.normalMap.channel), displacementMapUv: H2 && f2(s3.displacementMap.channel), emissiveMapUv: G2 && f2(s3.emissiveMap.channel), metalnessMapUv: W2 && f2(s3.metalnessMap.channel), roughnessMapUv: X2 && f2(s3.roughnessMap.channel), anisotropyMapUv: $2 && f2(s3.anisotropyMap.channel), clearcoatMapUv: Q2 && f2(s3.clearcoatMap.channel), clearcoatNormalMapUv: tt2 && f2(s3.clearcoatNormalMap.channel), clearcoatRoughnessMapUv: et2 && f2(s3.clearcoatRoughnessMap.channel), iridescenceMapUv: nt2 && f2(s3.iridescenceMap.channel), iridescenceThicknessMapUv: it2 && f2(s3.iridescenceThicknessMap.channel), sheenColorMapUv: rt2 && f2(s3.sheenColorMap.channel), sheenRoughnessMapUv: st2 && f2(s3.sheenRoughnessMap.channel), specularMapUv: at2 && f2(s3.specularMap.channel), specularColorMapUv: ot2 && f2(s3.specularColorMap.channel), specularIntensityMapUv: lt2 && f2(s3.specularIntensityMap.channel), transmissionMapUv: ct2 && f2(s3.transmissionMap.channel), thicknessMapUv: ht2 && f2(s3.thicknessMap.channel), alphaMapUv: pt2 && f2(s3.alphaMap.channel), vertexTangents: !!x2.attributes.tangent && (V2 || j2), vertexColors: s3.vertexColors, vertexAlphas: true === s3.vertexColors && !!x2.attributes.color && 4 === x2.attributes.color.itemSize, pointsUvs: true === v2.isPoints && !!x2.attributes.uv && (N2 || pt2), fog: !!_2, useFog: true === s3.fog, fogExp2: !!_2 && _2.isFogExp2, flatShading: true === s3.flatShading, sizeAttenuation: true === s3.sizeAttenuation, logarithmicDepthBuffer: u2, reverseDepthBuffer: L2, skinning: true === v2.isSkinnedMesh, morphTargets: void 0 !== x2.morphAttributes.position, morphNormals: void 0 !== x2.morphAttributes.normal, morphColors: void 0 !== x2.morphAttributes.color, morphTargetsCount: w2, morphTextureStride: I2, numDirLights: o3.directional.length, numPointLights: o3.point.length, numSpotLights: o3.spot.length, numSpotLightMaps: o3.spotLightMap.length, numRectAreaLights: o3.rectArea.length, numHemiLights: o3.hemi.length, numDirLightShadows: o3.directionalShadowMap.length, numPointLightShadows: o3.pointShadowMap.length, numSpotLightShadows: o3.spotShadowMap.length, numSpotLightShadowsWithMaps: o3.numSpotLightShadowsWithMaps, numLightProbes: o3.numLightProbes, numClippingPlanes: a2.numPlanes, numClipIntersection: a2.numIntersection, dithering: s3.dithering, shadowMapEnabled: t2.shadowMap.enabled && h3.length > 0, shadowMapType: t2.shadowMap.type, toneMapping: vt2, decodeVideoTexture: N2 && true === s3.map.isVideoTexture && ai.getTransfer(s3.map.colorSpace) === Qe, decodeVideoTextureEmissive: G2 && true === s3.emissiveMap.isVideoTexture && ai.getTransfer(s3.emissiveMap.colorSpace) === Qe, premultipliedAlpha: s3.premultipliedAlpha, doubleSided: 2 === s3.side, flipSided: 1 === s3.side, useDepthPacking: s3.depthPacking >= 0, depthPacking: s3.depthPacking || 0, index0AttributeName: s3.index0AttributeName, extensionClipCullDistance: gt2 && true === s3.extensions.clipCullDistance && i2.has("WEBGL_clip_cull_distance"), extensionMultiDraw: (gt2 && true === s3.extensions.multiDraw || D2) && i2.has("WEBGL_multi_draw"), rendererExtensionParallelShaderCompile: i2.has("KHR_parallel_shader_compile"), customProgramCacheKey: s3.customProgramCacheKey() };
    return _t2.vertexUv1s = c2.has(1), _t2.vertexUv2s = c2.has(2), _t2.vertexUv3s = c2.has(3), c2.clear(), _t2;
  }, getProgramCacheKey: function(e3) {
    const n3 = [];
    if (e3.shaderID ? n3.push(e3.shaderID) : (n3.push(e3.customVertexShaderID), n3.push(e3.customFragmentShaderID)), void 0 !== e3.defines) for (const t3 in e3.defines) n3.push(t3), n3.push(e3.defines[t3]);
    return false === e3.isRawShaderMaterial && (!function(t3, e4) {
      t3.push(e4.precision), t3.push(e4.outputColorSpace), t3.push(e4.envMapMode), t3.push(e4.envMapCubeUVHeight), t3.push(e4.mapUv), t3.push(e4.alphaMapUv), t3.push(e4.lightMapUv), t3.push(e4.aoMapUv), t3.push(e4.bumpMapUv), t3.push(e4.normalMapUv), t3.push(e4.displacementMapUv), t3.push(e4.emissiveMapUv), t3.push(e4.metalnessMapUv), t3.push(e4.roughnessMapUv), t3.push(e4.anisotropyMapUv), t3.push(e4.clearcoatMapUv), t3.push(e4.clearcoatNormalMapUv), t3.push(e4.clearcoatRoughnessMapUv), t3.push(e4.iridescenceMapUv), t3.push(e4.iridescenceThicknessMapUv), t3.push(e4.sheenColorMapUv), t3.push(e4.sheenRoughnessMapUv), t3.push(e4.specularMapUv), t3.push(e4.specularColorMapUv), t3.push(e4.specularIntensityMapUv), t3.push(e4.transmissionMapUv), t3.push(e4.thicknessMapUv), t3.push(e4.combine), t3.push(e4.fogExp2), t3.push(e4.sizeAttenuation), t3.push(e4.morphTargetsCount), t3.push(e4.morphAttributeCount), t3.push(e4.numDirLights), t3.push(e4.numPointLights), t3.push(e4.numSpotLights), t3.push(e4.numSpotLightMaps), t3.push(e4.numHemiLights), t3.push(e4.numRectAreaLights), t3.push(e4.numDirLightShadows), t3.push(e4.numPointLightShadows), t3.push(e4.numSpotLightShadows), t3.push(e4.numSpotLightShadowsWithMaps), t3.push(e4.numLightProbes), t3.push(e4.shadowMapType), t3.push(e4.toneMapping), t3.push(e4.numClippingPlanes), t3.push(e4.numClipIntersection), t3.push(e4.depthPacking);
    }(n3, e3), function(t3, e4) {
      o2.disableAll(), e4.supportsVertexTextures && o2.enable(0);
      e4.instancing && o2.enable(1);
      e4.instancingColor && o2.enable(2);
      e4.instancingMorph && o2.enable(3);
      e4.matcap && o2.enable(4);
      e4.envMap && o2.enable(5);
      e4.normalMapObjectSpace && o2.enable(6);
      e4.normalMapTangentSpace && o2.enable(7);
      e4.clearcoat && o2.enable(8);
      e4.iridescence && o2.enable(9);
      e4.alphaTest && o2.enable(10);
      e4.vertexColors && o2.enable(11);
      e4.vertexAlphas && o2.enable(12);
      e4.vertexUv1s && o2.enable(13);
      e4.vertexUv2s && o2.enable(14);
      e4.vertexUv3s && o2.enable(15);
      e4.vertexTangents && o2.enable(16);
      e4.anisotropy && o2.enable(17);
      e4.alphaHash && o2.enable(18);
      e4.batching && o2.enable(19);
      e4.dispersion && o2.enable(20);
      e4.batchingColor && o2.enable(21);
      t3.push(o2.mask), o2.disableAll(), e4.fog && o2.enable(0);
      e4.useFog && o2.enable(1);
      e4.flatShading && o2.enable(2);
      e4.logarithmicDepthBuffer && o2.enable(3);
      e4.reverseDepthBuffer && o2.enable(4);
      e4.skinning && o2.enable(5);
      e4.morphTargets && o2.enable(6);
      e4.morphNormals && o2.enable(7);
      e4.morphColors && o2.enable(8);
      e4.premultipliedAlpha && o2.enable(9);
      e4.shadowMapEnabled && o2.enable(10);
      e4.doubleSided && o2.enable(11);
      e4.flipSided && o2.enable(12);
      e4.useDepthPacking && o2.enable(13);
      e4.dithering && o2.enable(14);
      e4.transmission && o2.enable(15);
      e4.sheen && o2.enable(16);
      e4.opaque && o2.enable(17);
      e4.pointsUvs && o2.enable(18);
      e4.decodeVideoTexture && o2.enable(19);
      e4.decodeVideoTextureEmissive && o2.enable(20);
      e4.alphaToCoverage && o2.enable(21);
      t3.push(o2.mask);
    }(n3, e3), n3.push(t2.outputColorSpace)), n3.push(e3.customProgramCacheKey), n3.join();
  }, getUniforms: function(t3) {
    const e3 = m2[t3.type];
    let n3;
    if (e3) {
      const t4 = pa[e3];
      n3 = Ws.clone(t4.uniforms);
    } else n3 = t3.uniforms;
    return n3;
  }, acquireProgram: function(e3, n3) {
    let i3;
    for (let t3 = 0, e4 = h2.length; t3 < e4; t3++) {
      const e5 = h2[t3];
      if (e5.cacheKey === n3) {
        i3 = e5, ++i3.usedTimes;
        break;
      }
    }
    return void 0 === i3 && (i3 = new yl(t2, n3, e3, s2), h2.push(i3)), i3;
  }, releaseProgram: function(t3) {
    if (0 == --t3.usedTimes) {
      const e3 = h2.indexOf(t3);
      h2[e3] = h2[h2.length - 1], h2.pop(), t3.destroy();
    }
  }, releaseShaderCache: function(t3) {
    l2.remove(t3);
  }, programs: h2, dispose: function() {
    l2.dispose();
  } };
}
function wl() {
  let t2 = /* @__PURE__ */ new WeakMap();
  return { has: function(e2) {
    return t2.has(e2);
  }, get: function(e2) {
    let n2 = t2.get(e2);
    return void 0 === n2 && (n2 = {}, t2.set(e2, n2)), n2;
  }, remove: function(e2) {
    t2.delete(e2);
  }, update: function(e2, n2, i2) {
    t2.get(e2)[n2] = i2;
  }, dispose: function() {
    t2 = /* @__PURE__ */ new WeakMap();
  } };
}
function El(t2, e2) {
  return t2.groupOrder !== e2.groupOrder ? t2.groupOrder - e2.groupOrder : t2.renderOrder !== e2.renderOrder ? t2.renderOrder - e2.renderOrder : t2.material.id !== e2.material.id ? t2.material.id - e2.material.id : t2.z !== e2.z ? t2.z - e2.z : t2.id - e2.id;
}
function Al(t2, e2) {
  return t2.groupOrder !== e2.groupOrder ? t2.groupOrder - e2.groupOrder : t2.renderOrder !== e2.renderOrder ? t2.renderOrder - e2.renderOrder : t2.z !== e2.z ? e2.z - t2.z : t2.id - e2.id;
}
function Rl() {
  const t2 = [];
  let e2 = 0;
  const n2 = [], i2 = [], r2 = [];
  function s2(n3, i3, r3, s3, a2, o2) {
    let l2 = t2[e2];
    return void 0 === l2 ? (l2 = { id: n3.id, object: n3, geometry: i3, material: r3, groupOrder: s3, renderOrder: n3.renderOrder, z: a2, group: o2 }, t2[e2] = l2) : (l2.id = n3.id, l2.object = n3, l2.geometry = i3, l2.material = r3, l2.groupOrder = s3, l2.renderOrder = n3.renderOrder, l2.z = a2, l2.group = o2), e2++, l2;
  }
  return { opaque: n2, transmissive: i2, transparent: r2, init: function() {
    e2 = 0, n2.length = 0, i2.length = 0, r2.length = 0;
  }, push: function(t3, e3, a2, o2, l2, c2) {
    const h2 = s2(t3, e3, a2, o2, l2, c2);
    a2.transmission > 0 ? i2.push(h2) : true === a2.transparent ? r2.push(h2) : n2.push(h2);
  }, unshift: function(t3, e3, a2, o2, l2, c2) {
    const h2 = s2(t3, e3, a2, o2, l2, c2);
    a2.transmission > 0 ? i2.unshift(h2) : true === a2.transparent ? r2.unshift(h2) : n2.unshift(h2);
  }, finish: function() {
    for (let n3 = e2, i3 = t2.length; n3 < i3; n3++) {
      const e3 = t2[n3];
      if (null === e3.id) break;
      e3.id = null, e3.object = null, e3.geometry = null, e3.material = null, e3.group = null;
    }
  }, sort: function(t3, e3) {
    n2.length > 1 && n2.sort(t3 || El), i2.length > 1 && i2.sort(e3 || Al), r2.length > 1 && r2.sort(e3 || Al);
  } };
}
function Cl() {
  let t2 = /* @__PURE__ */ new WeakMap();
  return { get: function(e2, n2) {
    const i2 = t2.get(e2);
    let r2;
    return void 0 === i2 ? (r2 = new Rl(), t2.set(e2, [r2])) : n2 >= i2.length ? (r2 = new Rl(), i2.push(r2)) : r2 = i2[n2], r2;
  }, dispose: function() {
    t2 = /* @__PURE__ */ new WeakMap();
  } };
}
function Il() {
  const t2 = {};
  return { get: function(e2) {
    if (void 0 !== t2[e2.id]) return t2[e2.id];
    let n2;
    switch (e2.type) {
      case "DirectionalLight":
        n2 = { direction: new Ci(), color: new Kr() };
        break;
      case "SpotLight":
        n2 = { position: new Ci(), direction: new Ci(), color: new Kr(), distance: 0, coneCos: 0, penumbraCos: 0, decay: 0 };
        break;
      case "PointLight":
        n2 = { position: new Ci(), color: new Kr(), distance: 0, decay: 0 };
        break;
      case "HemisphereLight":
        n2 = { direction: new Ci(), skyColor: new Kr(), groundColor: new Kr() };
        break;
      case "RectAreaLight":
        n2 = { color: new Kr(), position: new Ci(), halfWidth: new Ci(), halfHeight: new Ci() };
    }
    return t2[e2.id] = n2, n2;
  } };
}
var Pl = 0;
function Ll(t2, e2) {
  return (e2.castShadow ? 2 : 0) - (t2.castShadow ? 2 : 0) + (e2.map ? 1 : 0) - (t2.map ? 1 : 0);
}
function Ul(t2) {
  const e2 = new Il(), n2 = /* @__PURE__ */ function() {
    const t3 = {};
    return { get: function(e3) {
      if (void 0 !== t3[e3.id]) return t3[e3.id];
      let n3;
      switch (e3.type) {
        case "DirectionalLight":
        case "SpotLight":
          n3 = { shadowIntensity: 1, shadowBias: 0, shadowNormalBias: 0, shadowRadius: 1, shadowMapSize: new Jn() };
          break;
        case "PointLight":
          n3 = { shadowIntensity: 1, shadowBias: 0, shadowNormalBias: 0, shadowRadius: 1, shadowMapSize: new Jn(), shadowCameraNear: 1, shadowCameraFar: 1e3 };
      }
      return t3[e3.id] = n3, n3;
    } };
  }(), i2 = { version: 0, hash: { directionalLength: -1, pointLength: -1, spotLength: -1, rectAreaLength: -1, hemiLength: -1, numDirectionalShadows: -1, numPointShadows: -1, numSpotShadows: -1, numSpotMaps: -1, numLightProbes: -1 }, ambient: [0, 0, 0], probe: [], directional: [], directionalShadow: [], directionalShadowMap: [], directionalShadowMatrix: [], spot: [], spotLightMap: [], spotShadow: [], spotShadowMap: [], spotLightMatrix: [], rectArea: [], rectAreaLTC1: null, rectAreaLTC2: null, point: [], pointShadow: [], pointShadowMap: [], pointShadowMatrix: [], hemi: [], numSpotLightShadowsWithMaps: 0, numLightProbes: 0 };
  for (let t3 = 0; t3 < 9; t3++) i2.probe.push(new Ci());
  const r2 = new Ci(), s2 = new sr(), a2 = new sr();
  return { setup: function(r3) {
    let s3 = 0, a3 = 0, o2 = 0;
    for (let t3 = 0; t3 < 9; t3++) i2.probe[t3].set(0, 0, 0);
    let l2 = 0, c2 = 0, h2 = 0, u2 = 0, d2 = 0, p2 = 0, m2 = 0, f2 = 0, g2 = 0, v2 = 0, _2 = 0;
    r3.sort(Ll);
    for (let t3 = 0, x3 = r3.length; t3 < x3; t3++) {
      const x4 = r3[t3], y2 = x4.color, M2 = x4.intensity, S2 = x4.distance, b2 = x4.shadow && x4.shadow.map ? x4.shadow.map.texture : null;
      if (x4.isAmbientLight) s3 += y2.r * M2, a3 += y2.g * M2, o2 += y2.b * M2;
      else if (x4.isLightProbe) {
        for (let t4 = 0; t4 < 9; t4++) i2.probe[t4].addScaledVector(x4.sh.coefficients[t4], M2);
        _2++;
      } else if (x4.isDirectionalLight) {
        const t4 = e2.get(x4);
        if (t4.color.copy(x4.color).multiplyScalar(x4.intensity), x4.castShadow) {
          const t5 = x4.shadow, e3 = n2.get(x4);
          e3.shadowIntensity = t5.intensity, e3.shadowBias = t5.bias, e3.shadowNormalBias = t5.normalBias, e3.shadowRadius = t5.radius, e3.shadowMapSize = t5.mapSize, i2.directionalShadow[l2] = e3, i2.directionalShadowMap[l2] = b2, i2.directionalShadowMatrix[l2] = x4.shadow.matrix, p2++;
        }
        i2.directional[l2] = t4, l2++;
      } else if (x4.isSpotLight) {
        const t4 = e2.get(x4);
        t4.position.setFromMatrixPosition(x4.matrixWorld), t4.color.copy(y2).multiplyScalar(M2), t4.distance = S2, t4.coneCos = Math.cos(x4.angle), t4.penumbraCos = Math.cos(x4.angle * (1 - x4.penumbra)), t4.decay = x4.decay, i2.spot[h2] = t4;
        const r4 = x4.shadow;
        if (x4.map && (i2.spotLightMap[g2] = x4.map, g2++, r4.updateMatrices(x4), x4.castShadow && v2++), i2.spotLightMatrix[h2] = r4.matrix, x4.castShadow) {
          const t5 = n2.get(x4);
          t5.shadowIntensity = r4.intensity, t5.shadowBias = r4.bias, t5.shadowNormalBias = r4.normalBias, t5.shadowRadius = r4.radius, t5.shadowMapSize = r4.mapSize, i2.spotShadow[h2] = t5, i2.spotShadowMap[h2] = b2, f2++;
        }
        h2++;
      } else if (x4.isRectAreaLight) {
        const t4 = e2.get(x4);
        t4.color.copy(y2).multiplyScalar(M2), t4.halfWidth.set(0.5 * x4.width, 0, 0), t4.halfHeight.set(0, 0.5 * x4.height, 0), i2.rectArea[u2] = t4, u2++;
      } else if (x4.isPointLight) {
        const t4 = e2.get(x4);
        if (t4.color.copy(x4.color).multiplyScalar(x4.intensity), t4.distance = x4.distance, t4.decay = x4.decay, x4.castShadow) {
          const t5 = x4.shadow, e3 = n2.get(x4);
          e3.shadowIntensity = t5.intensity, e3.shadowBias = t5.bias, e3.shadowNormalBias = t5.normalBias, e3.shadowRadius = t5.radius, e3.shadowMapSize = t5.mapSize, e3.shadowCameraNear = t5.camera.near, e3.shadowCameraFar = t5.camera.far, i2.pointShadow[c2] = e3, i2.pointShadowMap[c2] = b2, i2.pointShadowMatrix[c2] = x4.shadow.matrix, m2++;
        }
        i2.point[c2] = t4, c2++;
      } else if (x4.isHemisphereLight) {
        const t4 = e2.get(x4);
        t4.skyColor.copy(x4.color).multiplyScalar(M2), t4.groundColor.copy(x4.groundColor).multiplyScalar(M2), i2.hemi[d2] = t4, d2++;
      }
    }
    u2 > 0 && (true === t2.has("OES_texture_float_linear") ? (i2.rectAreaLTC1 = da.LTC_FLOAT_1, i2.rectAreaLTC2 = da.LTC_FLOAT_2) : (i2.rectAreaLTC1 = da.LTC_HALF_1, i2.rectAreaLTC2 = da.LTC_HALF_2)), i2.ambient[0] = s3, i2.ambient[1] = a3, i2.ambient[2] = o2;
    const x2 = i2.hash;
    x2.directionalLength === l2 && x2.pointLength === c2 && x2.spotLength === h2 && x2.rectAreaLength === u2 && x2.hemiLength === d2 && x2.numDirectionalShadows === p2 && x2.numPointShadows === m2 && x2.numSpotShadows === f2 && x2.numSpotMaps === g2 && x2.numLightProbes === _2 || (i2.directional.length = l2, i2.spot.length = h2, i2.rectArea.length = u2, i2.point.length = c2, i2.hemi.length = d2, i2.directionalShadow.length = p2, i2.directionalShadowMap.length = p2, i2.pointShadow.length = m2, i2.pointShadowMap.length = m2, i2.spotShadow.length = f2, i2.spotShadowMap.length = f2, i2.directionalShadowMatrix.length = p2, i2.pointShadowMatrix.length = m2, i2.spotLightMatrix.length = f2 + g2 - v2, i2.spotLightMap.length = g2, i2.numSpotLightShadowsWithMaps = v2, i2.numLightProbes = _2, x2.directionalLength = l2, x2.pointLength = c2, x2.spotLength = h2, x2.rectAreaLength = u2, x2.hemiLength = d2, x2.numDirectionalShadows = p2, x2.numPointShadows = m2, x2.numSpotShadows = f2, x2.numSpotMaps = g2, x2.numLightProbes = _2, i2.version = Pl++);
  }, setupView: function(t3, e3) {
    let n3 = 0, o2 = 0, l2 = 0, c2 = 0, h2 = 0;
    const u2 = e3.matrixWorldInverse;
    for (let e4 = 0, d2 = t3.length; e4 < d2; e4++) {
      const d3 = t3[e4];
      if (d3.isDirectionalLight) {
        const t4 = i2.directional[n3];
        t4.direction.setFromMatrixPosition(d3.matrixWorld), r2.setFromMatrixPosition(d3.target.matrixWorld), t4.direction.sub(r2), t4.direction.transformDirection(u2), n3++;
      } else if (d3.isSpotLight) {
        const t4 = i2.spot[l2];
        t4.position.setFromMatrixPosition(d3.matrixWorld), t4.position.applyMatrix4(u2), t4.direction.setFromMatrixPosition(d3.matrixWorld), r2.setFromMatrixPosition(d3.target.matrixWorld), t4.direction.sub(r2), t4.direction.transformDirection(u2), l2++;
      } else if (d3.isRectAreaLight) {
        const t4 = i2.rectArea[c2];
        t4.position.setFromMatrixPosition(d3.matrixWorld), t4.position.applyMatrix4(u2), a2.identity(), s2.copy(d3.matrixWorld), s2.premultiply(u2), a2.extractRotation(s2), t4.halfWidth.set(0.5 * d3.width, 0, 0), t4.halfHeight.set(0, 0.5 * d3.height, 0), t4.halfWidth.applyMatrix4(a2), t4.halfHeight.applyMatrix4(a2), c2++;
      } else if (d3.isPointLight) {
        const t4 = i2.point[o2];
        t4.position.setFromMatrixPosition(d3.matrixWorld), t4.position.applyMatrix4(u2), o2++;
      } else if (d3.isHemisphereLight) {
        const t4 = i2.hemi[h2];
        t4.direction.setFromMatrixPosition(d3.matrixWorld), t4.direction.transformDirection(u2), h2++;
      }
    }
  }, state: i2 };
}
function Dl(t2) {
  const e2 = new Ul(t2), n2 = [], i2 = [];
  const r2 = { lightsArray: n2, shadowsArray: i2, camera: null, lights: e2, transmissionRenderTarget: {} };
  return { init: function(t3) {
    r2.camera = t3, n2.length = 0, i2.length = 0;
  }, state: r2, setupLights: function() {
    e2.setup(n2);
  }, setupLightsView: function(t3) {
    e2.setupView(n2, t3);
  }, pushLight: function(t3) {
    n2.push(t3);
  }, pushShadow: function(t3) {
    i2.push(t3);
  } };
}
function Nl(t2) {
  let e2 = /* @__PURE__ */ new WeakMap();
  return { get: function(n2, i2 = 0) {
    const r2 = e2.get(n2);
    let s2;
    return void 0 === r2 ? (s2 = new Dl(t2), e2.set(n2, [s2])) : i2 >= r2.length ? (s2 = new Dl(t2), r2.push(s2)) : s2 = r2[i2], s2;
  }, dispose: function() {
    e2 = /* @__PURE__ */ new WeakMap();
  } };
}
var Ol = class extends ts {
  static get type() {
    return "MeshDepthMaterial";
  }
  constructor(t2) {
    super(), this.isMeshDepthMaterial = true, this.depthPacking = 3200, this.map = null, this.alphaMap = null, this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.wireframe = false, this.wireframeLinewidth = 1, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.depthPacking = t2.depthPacking, this.map = t2.map, this.alphaMap = t2.alphaMap, this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this;
  }
};
var Fl = class extends ts {
  static get type() {
    return "MeshDistanceMaterial";
  }
  constructor(t2) {
    super(), this.isMeshDistanceMaterial = true, this.map = null, this.alphaMap = null, this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.map = t2.map, this.alphaMap = t2.alphaMap, this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this;
  }
};
function Bl(t2, e2, n2) {
  let i2 = new oa();
  const r2 = new Jn(), s2 = new Jn(), a2 = new Mi(), o2 = new Ol({ depthPacking: 3201 }), l2 = new Fl(), c2 = {}, h2 = n2.maxTextureSize, m2 = { [u]: 1, [d]: 0, [p]: 2 }, f2 = new Xs({ defines: { VSM_SAMPLES: 8 }, uniforms: { shadow_pass: { value: null }, resolution: { value: new Jn() }, radius: { value: 4 } }, vertexShader: "void main() {\n	gl_Position = vec4( position, 1.0 );\n}", fragmentShader: "uniform sampler2D shadow_pass;\nuniform vec2 resolution;\nuniform float radius;\n#include <packing>\nvoid main() {\n	const float samples = float( VSM_SAMPLES );\n	float mean = 0.0;\n	float squared_mean = 0.0;\n	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );\n	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;\n	for ( float i = 0.0; i < samples; i ++ ) {\n		float uvOffset = uvStart + i * uvStride;\n		#ifdef HORIZONTAL_PASS\n			vec2 distribution = unpackRGBATo2Half( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ) );\n			mean += distribution.x;\n			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;\n		#else\n			float depth = unpackRGBAToDepth( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ) );\n			mean += depth;\n			squared_mean += depth * depth;\n		#endif\n	}\n	mean = mean / samples;\n	squared_mean = squared_mean / samples;\n	float std_dev = sqrt( squared_mean - mean * mean );\n	gl_FragColor = pack2HalfToRGBA( vec2( mean, std_dev ) );\n}" }), g2 = f2.clone();
  g2.defines.HORIZONTAL_PASS = 1;
  const v2 = new Es();
  v2.setAttribute("position", new cs(new Float32Array([-1, -1, 0.5, 3, -1, 0.5, -1, 3, 0.5]), 3));
  const _2 = new Bs(v2, f2), x2 = this;
  this.enabled = false, this.autoUpdate = true, this.needsUpdate = false, this.type = 1;
  let y2 = this.type;
  function M2(n3, i3) {
    const s3 = e2.update(_2);
    f2.defines.VSM_SAMPLES !== n3.blurSamples && (f2.defines.VSM_SAMPLES = n3.blurSamples, g2.defines.VSM_SAMPLES = n3.blurSamples, f2.needsUpdate = true, g2.needsUpdate = true), null === n3.mapPass && (n3.mapPass = new bi(r2.x, r2.y)), f2.uniforms.shadow_pass.value = n3.map.texture, f2.uniforms.resolution.value = n3.mapSize, f2.uniforms.radius.value = n3.radius, t2.setRenderTarget(n3.mapPass), t2.clear(), t2.renderBufferDirect(i3, null, s3, f2, _2, null), g2.uniforms.shadow_pass.value = n3.mapPass.texture, g2.uniforms.resolution.value = n3.mapSize, g2.uniforms.radius.value = n3.radius, t2.setRenderTarget(n3.map), t2.clear(), t2.renderBufferDirect(i3, null, s3, g2, _2, null);
  }
  function S2(e3, n3, i3, r3) {
    let s3 = null;
    const a3 = true === i3.isPointLight ? e3.customDistanceMaterial : e3.customDepthMaterial;
    if (void 0 !== a3) s3 = a3;
    else if (s3 = true === i3.isPointLight ? l2 : o2, t2.localClippingEnabled && true === n3.clipShadows && Array.isArray(n3.clippingPlanes) && 0 !== n3.clippingPlanes.length || n3.displacementMap && 0 !== n3.displacementScale || n3.alphaMap && n3.alphaTest > 0 || n3.map && n3.alphaTest > 0) {
      const t3 = s3.uuid, e4 = n3.uuid;
      let i4 = c2[t3];
      void 0 === i4 && (i4 = {}, c2[t3] = i4);
      let r4 = i4[e4];
      void 0 === r4 && (r4 = s3.clone(), i4[e4] = r4, n3.addEventListener("dispose", T2)), s3 = r4;
    }
    if (s3.visible = n3.visible, s3.wireframe = n3.wireframe, s3.side = 3 === r3 ? null !== n3.shadowSide ? n3.shadowSide : n3.side : null !== n3.shadowSide ? n3.shadowSide : m2[n3.side], s3.alphaMap = n3.alphaMap, s3.alphaTest = n3.alphaTest, s3.map = n3.map, s3.clipShadows = n3.clipShadows, s3.clippingPlanes = n3.clippingPlanes, s3.clipIntersection = n3.clipIntersection, s3.displacementMap = n3.displacementMap, s3.displacementScale = n3.displacementScale, s3.displacementBias = n3.displacementBias, s3.wireframeLinewidth = n3.wireframeLinewidth, s3.linewidth = n3.linewidth, true === i3.isPointLight && true === s3.isMeshDistanceMaterial) {
      t2.properties.get(s3).light = i3;
    }
    return s3;
  }
  function b2(n3, r3, s3, a3, o3) {
    if (false === n3.visible) return;
    if (n3.layers.test(r3.layers) && (n3.isMesh || n3.isLine || n3.isPoints) && (n3.castShadow || n3.receiveShadow && 3 === o3) && (!n3.frustumCulled || i2.intersectsObject(n3))) {
      n3.modelViewMatrix.multiplyMatrices(s3.matrixWorldInverse, n3.matrixWorld);
      const i3 = e2.update(n3), l4 = n3.material;
      if (Array.isArray(l4)) {
        const e3 = i3.groups;
        for (let c3 = 0, h3 = e3.length; c3 < h3; c3++) {
          const h4 = e3[c3], u2 = l4[h4.materialIndex];
          if (u2 && u2.visible) {
            const e4 = S2(n3, u2, a3, o3);
            n3.onBeforeShadow(t2, n3, r3, s3, i3, e4, h4), t2.renderBufferDirect(s3, null, i3, e4, n3, h4), n3.onAfterShadow(t2, n3, r3, s3, i3, e4, h4);
          }
        }
      } else if (l4.visible) {
        const e3 = S2(n3, l4, a3, o3);
        n3.onBeforeShadow(t2, n3, r3, s3, i3, e3, null), t2.renderBufferDirect(s3, null, i3, e3, n3, null), n3.onAfterShadow(t2, n3, r3, s3, i3, e3, null);
      }
    }
    const l3 = n3.children;
    for (let t3 = 0, e3 = l3.length; t3 < e3; t3++) b2(l3[t3], r3, s3, a3, o3);
  }
  function T2(t3) {
    t3.target.removeEventListener("dispose", T2);
    for (const e3 in c2) {
      const n3 = c2[e3], i3 = t3.target.uuid;
      if (i3 in n3) {
        n3[i3].dispose(), delete n3[i3];
      }
    }
  }
  this.render = function(e3, n3, o3) {
    if (false === x2.enabled) return;
    if (false === x2.autoUpdate && false === x2.needsUpdate) return;
    if (0 === e3.length) return;
    const l3 = t2.getRenderTarget(), c3 = t2.getActiveCubeFace(), u2 = t2.getActiveMipmapLevel(), d2 = t2.state;
    d2.setBlending(0), d2.buffers.color.setClear(1, 1, 1, 1), d2.buffers.depth.setTest(true), d2.setScissorTest(false);
    const p2 = 3 !== y2 && 3 === this.type, m3 = 3 === y2 && 3 !== this.type;
    for (let l4 = 0, c4 = e3.length; l4 < c4; l4++) {
      const c5 = e3[l4], u3 = c5.shadow;
      if (void 0 === u3) {
        console.warn("THREE.WebGLShadowMap:", c5, "has no shadow.");
        continue;
      }
      if (false === u3.autoUpdate && false === u3.needsUpdate) continue;
      r2.copy(u3.mapSize);
      const f3 = u3.getFrameExtents();
      if (r2.multiply(f3), s2.copy(u3.mapSize), (r2.x > h2 || r2.y > h2) && (r2.x > h2 && (s2.x = Math.floor(h2 / f3.x), r2.x = s2.x * f3.x, u3.mapSize.x = s2.x), r2.y > h2 && (s2.y = Math.floor(h2 / f3.y), r2.y = s2.y * f3.y, u3.mapSize.y = s2.y)), null === u3.map || true === p2 || true === m3) {
        const t3 = 3 !== this.type ? { minFilter: gt, magFilter: gt } : {};
        null !== u3.map && u3.map.dispose(), u3.map = new bi(r2.x, r2.y, t3), u3.map.texture.name = c5.name + ".shadowMap", u3.camera.updateProjectionMatrix();
      }
      t2.setRenderTarget(u3.map), t2.clear();
      const g3 = u3.getViewportCount();
      for (let t3 = 0; t3 < g3; t3++) {
        const e4 = u3.getViewport(t3);
        a2.set(s2.x * e4.x, s2.y * e4.y, s2.x * e4.z, s2.y * e4.w), d2.viewport(a2), u3.updateMatrices(c5, t3), i2 = u3.getFrustum(), b2(n3, o3, u3.camera, c5, this.type);
      }
      true !== u3.isPointLightShadow && 3 === this.type && M2(u3, o3), u3.needsUpdate = false;
    }
    y2 = this.type, x2.needsUpdate = false, t2.setRenderTarget(l3, c3, u2);
  };
}
var zl = { [k]: 1, [H]: 6, [W]: 7, [G]: 5, [V]: 0, [j]: 2, [q]: 4, [X]: 3 };
function kl(t2, e2) {
  const n2 = new function() {
    let e3 = false;
    const n3 = new Mi();
    let i3 = null;
    const r3 = new Mi(0, 0, 0, 0);
    return { setMask: function(n4) {
      i3 === n4 || e3 || (t2.colorMask(n4, n4, n4, n4), i3 = n4);
    }, setLocked: function(t3) {
      e3 = t3;
    }, setClear: function(e4, i4, s3, a3, o3) {
      true === o3 && (e4 *= a3, i4 *= a3, s3 *= a3), n3.set(e4, i4, s3, a3), false === r3.equals(n3) && (t2.clearColor(e4, i4, s3, a3), r3.copy(n3));
    }, reset: function() {
      e3 = false, i3 = null, r3.set(-1, 0, 0, 0);
    } };
  }(), i2 = new function() {
    let n3 = false, i3 = false, r3 = null, s3 = null, a3 = null;
    return { setReversed: function(t3) {
      if (i3 !== t3) {
        const t4 = e2.get("EXT_clip_control");
        i3 ? t4.clipControlEXT(t4.LOWER_LEFT_EXT, t4.ZERO_TO_ONE_EXT) : t4.clipControlEXT(t4.LOWER_LEFT_EXT, t4.NEGATIVE_ONE_TO_ONE_EXT);
        const n4 = a3;
        a3 = null, this.setClear(n4);
      }
      i3 = t3;
    }, getReversed: function() {
      return i3;
    }, setTest: function(e3) {
      e3 ? rt2(t2.DEPTH_TEST) : st2(t2.DEPTH_TEST);
    }, setMask: function(e3) {
      r3 === e3 || n3 || (t2.depthMask(e3), r3 = e3);
    }, setFunc: function(e3) {
      if (i3 && (e3 = zl[e3]), s3 !== e3) {
        switch (e3) {
          case 0:
            t2.depthFunc(t2.NEVER);
            break;
          case 1:
            t2.depthFunc(t2.ALWAYS);
            break;
          case 2:
            t2.depthFunc(t2.LESS);
            break;
          case 3:
          default:
            t2.depthFunc(t2.LEQUAL);
            break;
          case 4:
            t2.depthFunc(t2.EQUAL);
            break;
          case 5:
            t2.depthFunc(t2.GEQUAL);
            break;
          case 6:
            t2.depthFunc(t2.GREATER);
            break;
          case 7:
            t2.depthFunc(t2.NOTEQUAL);
        }
        s3 = e3;
      }
    }, setLocked: function(t3) {
      n3 = t3;
    }, setClear: function(e3) {
      a3 !== e3 && (i3 && (e3 = 1 - e3), t2.clearDepth(e3), a3 = e3);
    }, reset: function() {
      n3 = false, r3 = null, s3 = null, a3 = null, i3 = false;
    } };
  }(), r2 = new function() {
    let e3 = false, n3 = null, i3 = null, r3 = null, s3 = null, a3 = null, o3 = null, l3 = null, c3 = null;
    return { setTest: function(n4) {
      e3 || (n4 ? rt2(t2.STENCIL_TEST) : st2(t2.STENCIL_TEST));
    }, setMask: function(i4) {
      n3 === i4 || e3 || (t2.stencilMask(i4), n3 = i4);
    }, setFunc: function(e4, n4, a4) {
      i3 === e4 && r3 === n4 && s3 === a4 || (t2.stencilFunc(e4, n4, a4), i3 = e4, r3 = n4, s3 = a4);
    }, setOp: function(e4, n4, i4) {
      a3 === e4 && o3 === n4 && l3 === i4 || (t2.stencilOp(e4, n4, i4), a3 = e4, o3 = n4, l3 = i4);
    }, setLocked: function(t3) {
      e3 = t3;
    }, setClear: function(e4) {
      c3 !== e4 && (t2.clearStencil(e4), c3 = e4);
    }, reset: function() {
      e3 = false, n3 = null, i3 = null, r3 = null, s3 = null, a3 = null, o3 = null, l3 = null, c3 = null;
    } };
  }(), s2 = /* @__PURE__ */ new WeakMap(), a2 = /* @__PURE__ */ new WeakMap();
  let o2 = {}, l2 = {}, c2 = /* @__PURE__ */ new WeakMap(), h2 = [], u2 = null, d2 = false, p2 = null, m2 = null, f2 = null, g2 = null, v2 = null, _2 = null, x2 = null, b2 = new Kr(0, 0, 0), T2 = 0, k2 = false, V2 = null, H2 = null, G2 = null, W2 = null, X2 = null;
  const j2 = t2.getParameter(t2.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
  let q2 = false, Y2 = 0;
  const Z2 = t2.getParameter(t2.VERSION);
  -1 !== Z2.indexOf("WebGL") ? (Y2 = parseFloat(/^WebGL (\d)/.exec(Z2)[1]), q2 = Y2 >= 1) : -1 !== Z2.indexOf("OpenGL ES") && (Y2 = parseFloat(/^OpenGL ES (\d)/.exec(Z2)[1]), q2 = Y2 >= 2);
  let J2 = null, K2 = {};
  const $2 = t2.getParameter(t2.SCISSOR_BOX), Q2 = t2.getParameter(t2.VIEWPORT), tt2 = new Mi().fromArray($2), et2 = new Mi().fromArray(Q2);
  function nt2(e3, n3, i3, r3) {
    const s3 = new Uint8Array(4), a3 = t2.createTexture();
    t2.bindTexture(e3, a3), t2.texParameteri(e3, t2.TEXTURE_MIN_FILTER, t2.NEAREST), t2.texParameteri(e3, t2.TEXTURE_MAG_FILTER, t2.NEAREST);
    for (let a4 = 0; a4 < i3; a4++) e3 === t2.TEXTURE_3D || e3 === t2.TEXTURE_2D_ARRAY ? t2.texImage3D(n3, 0, t2.RGBA, 1, 1, r3, 0, t2.RGBA, t2.UNSIGNED_BYTE, s3) : t2.texImage2D(n3 + a4, 0, t2.RGBA, 1, 1, 0, t2.RGBA, t2.UNSIGNED_BYTE, s3);
    return a3;
  }
  const it2 = {};
  function rt2(e3) {
    true !== o2[e3] && (t2.enable(e3), o2[e3] = true);
  }
  function st2(e3) {
    false !== o2[e3] && (t2.disable(e3), o2[e3] = false);
  }
  it2[t2.TEXTURE_2D] = nt2(t2.TEXTURE_2D, t2.TEXTURE_2D, 1), it2[t2.TEXTURE_CUBE_MAP] = nt2(t2.TEXTURE_CUBE_MAP, t2.TEXTURE_CUBE_MAP_POSITIVE_X, 6), it2[t2.TEXTURE_2D_ARRAY] = nt2(t2.TEXTURE_2D_ARRAY, t2.TEXTURE_2D_ARRAY, 1, 1), it2[t2.TEXTURE_3D] = nt2(t2.TEXTURE_3D, t2.TEXTURE_3D, 1, 1), n2.setClear(0, 0, 0, 1), i2.setClear(1), r2.setClear(0), rt2(t2.DEPTH_TEST), i2.setFunc(3), ct2(false), ht2(1), rt2(t2.CULL_FACE), lt2(0);
  const at2 = { [y]: t2.FUNC_ADD, [M]: t2.FUNC_SUBTRACT, [S]: t2.FUNC_REVERSE_SUBTRACT };
  at2[103] = t2.MIN, at2[104] = t2.MAX;
  const ot2 = { [w]: t2.ZERO, [E]: t2.ONE, [A]: t2.SRC_COLOR, [C]: t2.SRC_ALPHA, [N]: t2.SRC_ALPHA_SATURATE, [U]: t2.DST_COLOR, [P]: t2.DST_ALPHA, [R]: t2.ONE_MINUS_SRC_COLOR, [I]: t2.ONE_MINUS_SRC_ALPHA, [D]: t2.ONE_MINUS_DST_COLOR, [L]: t2.ONE_MINUS_DST_ALPHA, [O]: t2.CONSTANT_COLOR, [F]: t2.ONE_MINUS_CONSTANT_COLOR, [B]: t2.CONSTANT_ALPHA, [z]: t2.ONE_MINUS_CONSTANT_ALPHA };
  function lt2(e3, n3, i3, r3, s3, a3, o3, l3, c3, h3) {
    if (0 !== e3) {
      if (false === d2 && (rt2(t2.BLEND), d2 = true), 5 === e3) s3 = s3 || n3, a3 = a3 || i3, o3 = o3 || r3, n3 === m2 && s3 === v2 || (t2.blendEquationSeparate(at2[n3], at2[s3]), m2 = n3, v2 = s3), i3 === f2 && r3 === g2 && a3 === _2 && o3 === x2 || (t2.blendFuncSeparate(ot2[i3], ot2[r3], ot2[a3], ot2[o3]), f2 = i3, g2 = r3, _2 = a3, x2 = o3), false !== l3.equals(b2) && c3 === T2 || (t2.blendColor(l3.r, l3.g, l3.b, c3), b2.copy(l3), T2 = c3), p2 = e3, k2 = false;
      else if (e3 !== p2 || h3 !== k2) {
        if (m2 === y && v2 === y || (t2.blendEquation(t2.FUNC_ADD), m2 = y, v2 = y), h3) switch (e3) {
          case 1:
            t2.blendFuncSeparate(t2.ONE, t2.ONE_MINUS_SRC_ALPHA, t2.ONE, t2.ONE_MINUS_SRC_ALPHA);
            break;
          case 2:
            t2.blendFunc(t2.ONE, t2.ONE);
            break;
          case 3:
            t2.blendFuncSeparate(t2.ZERO, t2.ONE_MINUS_SRC_COLOR, t2.ZERO, t2.ONE);
            break;
          case 4:
            t2.blendFuncSeparate(t2.ZERO, t2.SRC_COLOR, t2.ZERO, t2.SRC_ALPHA);
            break;
          default:
            console.error("THREE.WebGLState: Invalid blending: ", e3);
        }
        else switch (e3) {
          case 1:
            t2.blendFuncSeparate(t2.SRC_ALPHA, t2.ONE_MINUS_SRC_ALPHA, t2.ONE, t2.ONE_MINUS_SRC_ALPHA);
            break;
          case 2:
            t2.blendFunc(t2.SRC_ALPHA, t2.ONE);
            break;
          case 3:
            t2.blendFuncSeparate(t2.ZERO, t2.ONE_MINUS_SRC_COLOR, t2.ZERO, t2.ONE);
            break;
          case 4:
            t2.blendFunc(t2.ZERO, t2.SRC_COLOR);
            break;
          default:
            console.error("THREE.WebGLState: Invalid blending: ", e3);
        }
        f2 = null, g2 = null, _2 = null, x2 = null, b2.set(0, 0, 0), T2 = 0, p2 = e3, k2 = h3;
      }
    } else true === d2 && (st2(t2.BLEND), d2 = false);
  }
  function ct2(e3) {
    V2 !== e3 && (e3 ? t2.frontFace(t2.CW) : t2.frontFace(t2.CCW), V2 = e3);
  }
  function ht2(e3) {
    0 !== e3 ? (rt2(t2.CULL_FACE), e3 !== H2 && (1 === e3 ? t2.cullFace(t2.BACK) : 2 === e3 ? t2.cullFace(t2.FRONT) : t2.cullFace(t2.FRONT_AND_BACK))) : st2(t2.CULL_FACE), H2 = e3;
  }
  function ut2(e3, n3, i3) {
    e3 ? (rt2(t2.POLYGON_OFFSET_FILL), W2 === n3 && X2 === i3 || (t2.polygonOffset(n3, i3), W2 = n3, X2 = i3)) : st2(t2.POLYGON_OFFSET_FILL);
  }
  return { buffers: { color: n2, depth: i2, stencil: r2 }, enable: rt2, disable: st2, bindFramebuffer: function(e3, n3) {
    return l2[e3] !== n3 && (t2.bindFramebuffer(e3, n3), l2[e3] = n3, e3 === t2.DRAW_FRAMEBUFFER && (l2[t2.FRAMEBUFFER] = n3), e3 === t2.FRAMEBUFFER && (l2[t2.DRAW_FRAMEBUFFER] = n3), true);
  }, drawBuffers: function(e3, n3) {
    let i3 = h2, r3 = false;
    if (e3) {
      i3 = c2.get(n3), void 0 === i3 && (i3 = [], c2.set(n3, i3));
      const s3 = e3.textures;
      if (i3.length !== s3.length || i3[0] !== t2.COLOR_ATTACHMENT0) {
        for (let e4 = 0, n4 = s3.length; e4 < n4; e4++) i3[e4] = t2.COLOR_ATTACHMENT0 + e4;
        i3.length = s3.length, r3 = true;
      }
    } else i3[0] !== t2.BACK && (i3[0] = t2.BACK, r3 = true);
    r3 && t2.drawBuffers(i3);
  }, useProgram: function(e3) {
    return u2 !== e3 && (t2.useProgram(e3), u2 = e3, true);
  }, setBlending: lt2, setMaterial: function(e3, s3) {
    2 === e3.side ? st2(t2.CULL_FACE) : rt2(t2.CULL_FACE);
    let a3 = 1 === e3.side;
    s3 && (a3 = !a3), ct2(a3), 1 === e3.blending && false === e3.transparent ? lt2(0) : lt2(e3.blending, e3.blendEquation, e3.blendSrc, e3.blendDst, e3.blendEquationAlpha, e3.blendSrcAlpha, e3.blendDstAlpha, e3.blendColor, e3.blendAlpha, e3.premultipliedAlpha), i2.setFunc(e3.depthFunc), i2.setTest(e3.depthTest), i2.setMask(e3.depthWrite), n2.setMask(e3.colorWrite);
    const o3 = e3.stencilWrite;
    r2.setTest(o3), o3 && (r2.setMask(e3.stencilWriteMask), r2.setFunc(e3.stencilFunc, e3.stencilRef, e3.stencilFuncMask), r2.setOp(e3.stencilFail, e3.stencilZFail, e3.stencilZPass)), ut2(e3.polygonOffset, e3.polygonOffsetFactor, e3.polygonOffsetUnits), true === e3.alphaToCoverage ? rt2(t2.SAMPLE_ALPHA_TO_COVERAGE) : st2(t2.SAMPLE_ALPHA_TO_COVERAGE);
  }, setFlipSided: ct2, setCullFace: ht2, setLineWidth: function(e3) {
    e3 !== G2 && (q2 && t2.lineWidth(e3), G2 = e3);
  }, setPolygonOffset: ut2, setScissorTest: function(e3) {
    e3 ? rt2(t2.SCISSOR_TEST) : st2(t2.SCISSOR_TEST);
  }, activeTexture: function(e3) {
    void 0 === e3 && (e3 = t2.TEXTURE0 + j2 - 1), J2 !== e3 && (t2.activeTexture(e3), J2 = e3);
  }, bindTexture: function(e3, n3, i3) {
    void 0 === i3 && (i3 = null === J2 ? t2.TEXTURE0 + j2 - 1 : J2);
    let r3 = K2[i3];
    void 0 === r3 && (r3 = { type: void 0, texture: void 0 }, K2[i3] = r3), r3.type === e3 && r3.texture === n3 || (J2 !== i3 && (t2.activeTexture(i3), J2 = i3), t2.bindTexture(e3, n3 || it2[e3]), r3.type = e3, r3.texture = n3);
  }, unbindTexture: function() {
    const e3 = K2[J2];
    void 0 !== e3 && void 0 !== e3.type && (t2.bindTexture(e3.type, null), e3.type = void 0, e3.texture = void 0);
  }, compressedTexImage2D: function() {
    try {
      t2.compressedTexImage2D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, compressedTexImage3D: function() {
    try {
      t2.compressedTexImage3D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, texImage2D: function() {
    try {
      t2.texImage2D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, texImage3D: function() {
    try {
      t2.texImage3D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, updateUBOMapping: function(e3, n3) {
    let i3 = a2.get(n3);
    void 0 === i3 && (i3 = /* @__PURE__ */ new WeakMap(), a2.set(n3, i3));
    let r3 = i3.get(e3);
    void 0 === r3 && (r3 = t2.getUniformBlockIndex(n3, e3.name), i3.set(e3, r3));
  }, uniformBlockBinding: function(e3, n3) {
    const i3 = a2.get(n3).get(e3);
    s2.get(n3) !== i3 && (t2.uniformBlockBinding(n3, i3, e3.__bindingPointIndex), s2.set(n3, i3));
  }, texStorage2D: function() {
    try {
      t2.texStorage2D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, texStorage3D: function() {
    try {
      t2.texStorage3D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, texSubImage2D: function() {
    try {
      t2.texSubImage2D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, texSubImage3D: function() {
    try {
      t2.texSubImage3D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, compressedTexSubImage2D: function() {
    try {
      t2.compressedTexSubImage2D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, compressedTexSubImage3D: function() {
    try {
      t2.compressedTexSubImage3D.apply(t2, arguments);
    } catch (t3) {
      console.error("THREE.WebGLState:", t3);
    }
  }, scissor: function(e3) {
    false === tt2.equals(e3) && (t2.scissor(e3.x, e3.y, e3.z, e3.w), tt2.copy(e3));
  }, viewport: function(e3) {
    false === et2.equals(e3) && (t2.viewport(e3.x, e3.y, e3.z, e3.w), et2.copy(e3));
  }, reset: function() {
    t2.disable(t2.BLEND), t2.disable(t2.CULL_FACE), t2.disable(t2.DEPTH_TEST), t2.disable(t2.POLYGON_OFFSET_FILL), t2.disable(t2.SCISSOR_TEST), t2.disable(t2.STENCIL_TEST), t2.disable(t2.SAMPLE_ALPHA_TO_COVERAGE), t2.blendEquation(t2.FUNC_ADD), t2.blendFunc(t2.ONE, t2.ZERO), t2.blendFuncSeparate(t2.ONE, t2.ZERO, t2.ONE, t2.ZERO), t2.blendColor(0, 0, 0, 0), t2.colorMask(true, true, true, true), t2.clearColor(0, 0, 0, 0), t2.depthMask(true), t2.depthFunc(t2.LESS), i2.setReversed(false), t2.clearDepth(1), t2.stencilMask(4294967295), t2.stencilFunc(t2.ALWAYS, 0, 4294967295), t2.stencilOp(t2.KEEP, t2.KEEP, t2.KEEP), t2.clearStencil(0), t2.cullFace(t2.BACK), t2.frontFace(t2.CCW), t2.polygonOffset(0, 0), t2.activeTexture(t2.TEXTURE0), t2.bindFramebuffer(t2.FRAMEBUFFER, null), t2.bindFramebuffer(t2.DRAW_FRAMEBUFFER, null), t2.bindFramebuffer(t2.READ_FRAMEBUFFER, null), t2.useProgram(null), t2.lineWidth(1), t2.scissor(0, 0, t2.canvas.width, t2.canvas.height), t2.viewport(0, 0, t2.canvas.width, t2.canvas.height), o2 = {}, J2 = null, K2 = {}, l2 = {}, c2 = /* @__PURE__ */ new WeakMap(), h2 = [], u2 = null, d2 = false, p2 = null, m2 = null, f2 = null, g2 = null, v2 = null, _2 = null, x2 = null, b2 = new Kr(0, 0, 0), T2 = 0, k2 = false, V2 = null, H2 = null, G2 = null, W2 = null, X2 = null, tt2.set(0, 0, t2.canvas.width, t2.canvas.height), et2.set(0, 0, t2.canvas.width, t2.canvas.height), n2.reset(), i2.reset(), r2.reset();
  } };
}
function Vl(t2, e2, n2, i2) {
  const r2 = function(t3) {
    switch (t3) {
      case Et:
      case At:
        return { byteLength: 1, components: 1 };
      case Ct:
      case Rt:
      case Ut:
        return { byteLength: 2, components: 1 };
      case Dt:
      case Nt:
        return { byteLength: 2, components: 4 };
      case Pt:
      case It:
      case Lt:
        return { byteLength: 4, components: 1 };
      case Ft:
        return { byteLength: 4, components: 3 };
    }
    throw new Error(`Unknown texture type ${t3}.`);
  }(i2);
  switch (n2) {
    case Bt:
    case Vt:
      return t2 * e2;
    case Ht:
      return t2 * e2 * 2;
    case Xt:
    case jt:
      return t2 * e2 / r2.components * r2.byteLength;
    case qt:
    case Yt:
      return t2 * e2 * 2 / r2.components * r2.byteLength;
    case zt:
      return t2 * e2 * 3 / r2.components * r2.byteLength;
    case kt:
    case Jt:
      return t2 * e2 * 4 / r2.components * r2.byteLength;
    case Kt:
    case $t:
      return Math.floor((t2 + 3) / 4) * Math.floor((e2 + 3) / 4) * 8;
    case Qt:
    case te:
      return Math.floor((t2 + 3) / 4) * Math.floor((e2 + 3) / 4) * 16;
    case ne:
    case re:
      return Math.max(t2, 16) * Math.max(e2, 8) / 4;
    case ee:
    case ie:
      return Math.max(t2, 8) * Math.max(e2, 8) / 2;
    case se:
    case ae:
      return Math.floor((t2 + 3) / 4) * Math.floor((e2 + 3) / 4) * 8;
    case oe:
    case le:
      return Math.floor((t2 + 3) / 4) * Math.floor((e2 + 3) / 4) * 16;
    case ce:
      return Math.floor((t2 + 4) / 5) * Math.floor((e2 + 3) / 4) * 16;
    case he:
      return Math.floor((t2 + 4) / 5) * Math.floor((e2 + 4) / 5) * 16;
    case ue:
      return Math.floor((t2 + 5) / 6) * Math.floor((e2 + 4) / 5) * 16;
    case de:
      return Math.floor((t2 + 5) / 6) * Math.floor((e2 + 5) / 6) * 16;
    case pe:
      return Math.floor((t2 + 7) / 8) * Math.floor((e2 + 4) / 5) * 16;
    case me:
      return Math.floor((t2 + 7) / 8) * Math.floor((e2 + 5) / 6) * 16;
    case fe:
      return Math.floor((t2 + 7) / 8) * Math.floor((e2 + 7) / 8) * 16;
    case ge:
      return Math.floor((t2 + 9) / 10) * Math.floor((e2 + 4) / 5) * 16;
    case ve:
      return Math.floor((t2 + 9) / 10) * Math.floor((e2 + 5) / 6) * 16;
    case _e:
      return Math.floor((t2 + 9) / 10) * Math.floor((e2 + 7) / 8) * 16;
    case xe:
      return Math.floor((t2 + 9) / 10) * Math.floor((e2 + 9) / 10) * 16;
    case ye:
      return Math.floor((t2 + 11) / 12) * Math.floor((e2 + 9) / 10) * 16;
    case Me:
      return Math.floor((t2 + 11) / 12) * Math.floor((e2 + 11) / 12) * 16;
    case Se:
    case be:
    case Te:
      return Math.ceil(t2 / 4) * Math.ceil(e2 / 4) * 16;
    case we:
    case Ee:
      return Math.ceil(t2 / 4) * Math.ceil(e2 / 4) * 8;
    case Ae:
    case Re:
      return Math.ceil(t2 / 4) * Math.ceil(e2 / 4) * 16;
  }
  throw new Error(`Unable to determine texture byte length for ${n2} format.`);
}
var Hl = { contain: function(t2, e2) {
  const n2 = t2.image && t2.image.width ? t2.image.width / t2.image.height : 1;
  return n2 > e2 ? (t2.repeat.x = 1, t2.repeat.y = n2 / e2, t2.offset.x = 0, t2.offset.y = (1 - t2.repeat.y) / 2) : (t2.repeat.x = e2 / n2, t2.repeat.y = 1, t2.offset.x = (1 - t2.repeat.x) / 2, t2.offset.y = 0), t2;
}, cover: function(t2, e2) {
  const n2 = t2.image && t2.image.width ? t2.image.width / t2.image.height : 1;
  return n2 > e2 ? (t2.repeat.x = e2 / n2, t2.repeat.y = 1, t2.offset.x = (1 - t2.repeat.x) / 2, t2.offset.y = 0) : (t2.repeat.x = 1, t2.repeat.y = n2 / e2, t2.offset.x = 0, t2.offset.y = (1 - t2.repeat.y) / 2), t2;
}, fill: function(t2) {
  return t2.repeat.x = 1, t2.repeat.y = 1, t2.offset.x = 0, t2.offset.y = 0, t2;
}, getByteLength: Vl };
function Gl(t2, e2, n2, i2, r2, s2, a2) {
  const o2 = e2.has("WEBGL_multisampled_render_to_texture") ? e2.get("WEBGL_multisampled_render_to_texture") : null, l2 = "undefined" != typeof navigator && /OculusBrowser/g.test(navigator.userAgent), c2 = new Jn(), h2 = /* @__PURE__ */ new WeakMap();
  let u2;
  const d2 = /* @__PURE__ */ new WeakMap();
  let p2 = false;
  try {
    p2 = "undefined" != typeof OffscreenCanvas && null !== new OffscreenCanvas(1, 1).getContext("2d");
  } catch (t3) {
  }
  function m2(t3, e3) {
    return p2 ? new OffscreenCanvas(t3, e3) : ni("canvas");
  }
  function f2(t3, e3, n3) {
    let i3 = 1;
    const r3 = V2(t3);
    if ((r3.width > n3 || r3.height > n3) && (i3 = n3 / Math.max(r3.width, r3.height)), i3 < 1) {
      if ("undefined" != typeof HTMLImageElement && t3 instanceof HTMLImageElement || "undefined" != typeof HTMLCanvasElement && t3 instanceof HTMLCanvasElement || "undefined" != typeof ImageBitmap && t3 instanceof ImageBitmap || "undefined" != typeof VideoFrame && t3 instanceof VideoFrame) {
        const n4 = Math.floor(i3 * r3.width), s3 = Math.floor(i3 * r3.height);
        void 0 === u2 && (u2 = m2(n4, s3));
        const a3 = e3 ? m2(n4, s3) : u2;
        a3.width = n4, a3.height = s3;
        return a3.getContext("2d").drawImage(t3, 0, 0, n4, s3), console.warn("THREE.WebGLRenderer: Texture has been resized from (" + r3.width + "x" + r3.height + ") to (" + n4 + "x" + s3 + ")."), a3;
      }
      return "data" in t3 && console.warn("THREE.WebGLRenderer: Image in DataTexture is too big (" + r3.width + "x" + r3.height + ")."), t3;
    }
    return t3;
  }
  function g2(t3) {
    return t3.generateMipmaps;
  }
  function v2(e3) {
    t2.generateMipmap(e3);
  }
  function _2(e3) {
    return e3.isWebGLCubeRenderTarget ? t2.TEXTURE_CUBE_MAP : e3.isWebGL3DRenderTarget ? t2.TEXTURE_3D : e3.isWebGLArrayRenderTarget || e3.isCompressedArrayTexture ? t2.TEXTURE_2D_ARRAY : t2.TEXTURE_2D;
  }
  function x2(n3, i3, r3, s3, a3 = false) {
    if (null !== n3) {
      if (void 0 !== t2[n3]) return t2[n3];
      console.warn("THREE.WebGLRenderer: Attempt to use non-existing WebGL internal format '" + n3 + "'");
    }
    let o3 = i3;
    if (i3 === t2.RED && (r3 === t2.FLOAT && (o3 = t2.R32F), r3 === t2.HALF_FLOAT && (o3 = t2.R16F), r3 === t2.UNSIGNED_BYTE && (o3 = t2.R8)), i3 === t2.RED_INTEGER && (r3 === t2.UNSIGNED_BYTE && (o3 = t2.R8UI), r3 === t2.UNSIGNED_SHORT && (o3 = t2.R16UI), r3 === t2.UNSIGNED_INT && (o3 = t2.R32UI), r3 === t2.BYTE && (o3 = t2.R8I), r3 === t2.SHORT && (o3 = t2.R16I), r3 === t2.INT && (o3 = t2.R32I)), i3 === t2.RG && (r3 === t2.FLOAT && (o3 = t2.RG32F), r3 === t2.HALF_FLOAT && (o3 = t2.RG16F), r3 === t2.UNSIGNED_BYTE && (o3 = t2.RG8)), i3 === t2.RG_INTEGER && (r3 === t2.UNSIGNED_BYTE && (o3 = t2.RG8UI), r3 === t2.UNSIGNED_SHORT && (o3 = t2.RG16UI), r3 === t2.UNSIGNED_INT && (o3 = t2.RG32UI), r3 === t2.BYTE && (o3 = t2.RG8I), r3 === t2.SHORT && (o3 = t2.RG16I), r3 === t2.INT && (o3 = t2.RG32I)), i3 === t2.RGB_INTEGER && (r3 === t2.UNSIGNED_BYTE && (o3 = t2.RGB8UI), r3 === t2.UNSIGNED_SHORT && (o3 = t2.RGB16UI), r3 === t2.UNSIGNED_INT && (o3 = t2.RGB32UI), r3 === t2.BYTE && (o3 = t2.RGB8I), r3 === t2.SHORT && (o3 = t2.RGB16I), r3 === t2.INT && (o3 = t2.RGB32I)), i3 === t2.RGBA_INTEGER && (r3 === t2.UNSIGNED_BYTE && (o3 = t2.RGBA8UI), r3 === t2.UNSIGNED_SHORT && (o3 = t2.RGBA16UI), r3 === t2.UNSIGNED_INT && (o3 = t2.RGBA32UI), r3 === t2.BYTE && (o3 = t2.RGBA8I), r3 === t2.SHORT && (o3 = t2.RGBA16I), r3 === t2.INT && (o3 = t2.RGBA32I)), i3 === t2.RGB && r3 === t2.UNSIGNED_INT_5_9_9_9_REV && (o3 = t2.RGB9_E5), i3 === t2.RGBA) {
      const e3 = a3 ? $e : ai.getTransfer(s3);
      r3 === t2.FLOAT && (o3 = t2.RGBA32F), r3 === t2.HALF_FLOAT && (o3 = t2.RGBA16F), r3 === t2.UNSIGNED_BYTE && (o3 = e3 === Qe ? t2.SRGB8_ALPHA8 : t2.RGBA8), r3 === t2.UNSIGNED_SHORT_4_4_4_4 && (o3 = t2.RGBA4), r3 === t2.UNSIGNED_SHORT_5_5_5_1 && (o3 = t2.RGB5_A1);
    }
    return o3 !== t2.R16F && o3 !== t2.R32F && o3 !== t2.RG16F && o3 !== t2.RG32F && o3 !== t2.RGBA16F && o3 !== t2.RGBA32F || e2.get("EXT_color_buffer_float"), o3;
  }
  function y2(e3, n3) {
    let i3;
    return e3 ? null === n3 || n3 === Pt || n3 === Ot ? i3 = t2.DEPTH24_STENCIL8 : n3 === Lt ? i3 = t2.DEPTH32F_STENCIL8 : n3 === Ct && (i3 = t2.DEPTH24_STENCIL8, console.warn("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")) : null === n3 || n3 === Pt || n3 === Ot ? i3 = t2.DEPTH_COMPONENT24 : n3 === Lt ? i3 = t2.DEPTH_COMPONENT32F : n3 === Ct && (i3 = t2.DEPTH_COMPONENT16), i3;
  }
  function M2(t3, e3) {
    return true === g2(t3) || t3.isFramebufferTexture && t3.minFilter !== gt && t3.minFilter !== Mt ? Math.log2(Math.max(e3.width, e3.height)) + 1 : void 0 !== t3.mipmaps && t3.mipmaps.length > 0 ? t3.mipmaps.length : t3.isCompressedTexture && Array.isArray(t3.image) ? e3.mipmaps.length : 1;
  }
  function S2(t3) {
    const e3 = t3.target;
    e3.removeEventListener("dispose", S2), function(t4) {
      const e4 = i2.get(t4);
      if (void 0 === e4.__webglInit) return;
      const n3 = t4.source, r3 = d2.get(n3);
      if (r3) {
        const i3 = r3[e4.__cacheKey];
        i3.usedTimes--, 0 === i3.usedTimes && T2(t4), 0 === Object.keys(r3).length && d2.delete(n3);
      }
      i2.remove(t4);
    }(e3), e3.isVideoTexture && h2.delete(e3);
  }
  function b2(e3) {
    const n3 = e3.target;
    n3.removeEventListener("dispose", b2), function(e4) {
      const n4 = i2.get(e4);
      e4.depthTexture && (e4.depthTexture.dispose(), i2.remove(e4.depthTexture));
      if (e4.isWebGLCubeRenderTarget) for (let e5 = 0; e5 < 6; e5++) {
        if (Array.isArray(n4.__webglFramebuffer[e5])) for (let i3 = 0; i3 < n4.__webglFramebuffer[e5].length; i3++) t2.deleteFramebuffer(n4.__webglFramebuffer[e5][i3]);
        else t2.deleteFramebuffer(n4.__webglFramebuffer[e5]);
        n4.__webglDepthbuffer && t2.deleteRenderbuffer(n4.__webglDepthbuffer[e5]);
      }
      else {
        if (Array.isArray(n4.__webglFramebuffer)) for (let e5 = 0; e5 < n4.__webglFramebuffer.length; e5++) t2.deleteFramebuffer(n4.__webglFramebuffer[e5]);
        else t2.deleteFramebuffer(n4.__webglFramebuffer);
        if (n4.__webglDepthbuffer && t2.deleteRenderbuffer(n4.__webglDepthbuffer), n4.__webglMultisampledFramebuffer && t2.deleteFramebuffer(n4.__webglMultisampledFramebuffer), n4.__webglColorRenderbuffer) for (let e5 = 0; e5 < n4.__webglColorRenderbuffer.length; e5++) n4.__webglColorRenderbuffer[e5] && t2.deleteRenderbuffer(n4.__webglColorRenderbuffer[e5]);
        n4.__webglDepthRenderbuffer && t2.deleteRenderbuffer(n4.__webglDepthRenderbuffer);
      }
      const r3 = e4.textures;
      for (let e5 = 0, n5 = r3.length; e5 < n5; e5++) {
        const n6 = i2.get(r3[e5]);
        n6.__webglTexture && (t2.deleteTexture(n6.__webglTexture), a2.memory.textures--), i2.remove(r3[e5]);
      }
      i2.remove(e4);
    }(n3);
  }
  function T2(e3) {
    const n3 = i2.get(e3);
    t2.deleteTexture(n3.__webglTexture);
    const r3 = e3.source;
    delete d2.get(r3)[n3.__cacheKey], a2.memory.textures--;
  }
  let w2 = 0;
  function E2(e3, r3) {
    const s3 = i2.get(e3);
    if (e3.isVideoTexture && function(t3) {
      const e4 = a2.render.frame;
      h2.get(t3) !== e4 && (h2.set(t3, e4), t3.update());
    }(e3), false === e3.isRenderTargetTexture && e3.version > 0 && s3.__version !== e3.version) {
      const t3 = e3.image;
      if (null === t3) console.warn("THREE.WebGLRenderer: Texture marked for update but no image data found.");
      else {
        if (false !== t3.complete) return void L2(s3, e3, r3);
        console.warn("THREE.WebGLRenderer: Texture marked for update but image is incomplete");
      }
    }
    n2.bindTexture(t2.TEXTURE_2D, s3.__webglTexture, t2.TEXTURE0 + r3);
  }
  const A2 = { [pt]: t2.REPEAT, [mt]: t2.CLAMP_TO_EDGE, [ft]: t2.MIRRORED_REPEAT }, R2 = { [gt]: t2.NEAREST, [vt]: t2.NEAREST_MIPMAP_NEAREST, [xt]: t2.NEAREST_MIPMAP_LINEAR, [Mt]: t2.LINEAR, [St]: t2.LINEAR_MIPMAP_NEAREST, [Tt]: t2.LINEAR_MIPMAP_LINEAR }, C2 = { [vn]: t2.NEVER, [Tn]: t2.ALWAYS, [_n]: t2.LESS, [yn]: t2.LEQUAL, [xn]: t2.EQUAL, [bn]: t2.GEQUAL, [Mn]: t2.GREATER, [Sn]: t2.NOTEQUAL };
  function I2(n3, s3) {
    if (s3.type !== Lt || false !== e2.has("OES_texture_float_linear") || s3.magFilter !== Mt && s3.magFilter !== St && s3.magFilter !== xt && s3.magFilter !== Tt && s3.minFilter !== Mt && s3.minFilter !== St && s3.minFilter !== xt && s3.minFilter !== Tt || console.warn("THREE.WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."), t2.texParameteri(n3, t2.TEXTURE_WRAP_S, A2[s3.wrapS]), t2.texParameteri(n3, t2.TEXTURE_WRAP_T, A2[s3.wrapT]), n3 !== t2.TEXTURE_3D && n3 !== t2.TEXTURE_2D_ARRAY || t2.texParameteri(n3, t2.TEXTURE_WRAP_R, A2[s3.wrapR]), t2.texParameteri(n3, t2.TEXTURE_MAG_FILTER, R2[s3.magFilter]), t2.texParameteri(n3, t2.TEXTURE_MIN_FILTER, R2[s3.minFilter]), s3.compareFunction && (t2.texParameteri(n3, t2.TEXTURE_COMPARE_MODE, t2.COMPARE_REF_TO_TEXTURE), t2.texParameteri(n3, t2.TEXTURE_COMPARE_FUNC, C2[s3.compareFunction])), true === e2.has("EXT_texture_filter_anisotropic")) {
      if (s3.magFilter === gt) return;
      if (s3.minFilter !== xt && s3.minFilter !== Tt) return;
      if (s3.type === Lt && false === e2.has("OES_texture_float_linear")) return;
      if (s3.anisotropy > 1 || i2.get(s3).__currentAnisotropy) {
        const a3 = e2.get("EXT_texture_filter_anisotropic");
        t2.texParameterf(n3, a3.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(s3.anisotropy, r2.getMaxAnisotropy())), i2.get(s3).__currentAnisotropy = s3.anisotropy;
      }
    }
  }
  function P2(e3, n3) {
    let i3 = false;
    void 0 === e3.__webglInit && (e3.__webglInit = true, n3.addEventListener("dispose", S2));
    const r3 = n3.source;
    let s3 = d2.get(r3);
    void 0 === s3 && (s3 = {}, d2.set(r3, s3));
    const o3 = function(t3) {
      const e4 = [];
      return e4.push(t3.wrapS), e4.push(t3.wrapT), e4.push(t3.wrapR || 0), e4.push(t3.magFilter), e4.push(t3.minFilter), e4.push(t3.anisotropy), e4.push(t3.internalFormat), e4.push(t3.format), e4.push(t3.type), e4.push(t3.generateMipmaps), e4.push(t3.premultiplyAlpha), e4.push(t3.flipY), e4.push(t3.unpackAlignment), e4.push(t3.colorSpace), e4.join();
    }(n3);
    if (o3 !== e3.__cacheKey) {
      void 0 === s3[o3] && (s3[o3] = { texture: t2.createTexture(), usedTimes: 0 }, a2.memory.textures++, i3 = true), s3[o3].usedTimes++;
      const r4 = s3[e3.__cacheKey];
      void 0 !== r4 && (s3[e3.__cacheKey].usedTimes--, 0 === r4.usedTimes && T2(n3)), e3.__cacheKey = o3, e3.__webglTexture = s3[o3].texture;
    }
    return i3;
  }
  function L2(e3, a3, o3) {
    let l3 = t2.TEXTURE_2D;
    (a3.isDataArrayTexture || a3.isCompressedArrayTexture) && (l3 = t2.TEXTURE_2D_ARRAY), a3.isData3DTexture && (l3 = t2.TEXTURE_3D);
    const c3 = P2(e3, a3), h3 = a3.source;
    n2.bindTexture(l3, e3.__webglTexture, t2.TEXTURE0 + o3);
    const u3 = i2.get(h3);
    if (h3.version !== u3.__version || true === c3) {
      n2.activeTexture(t2.TEXTURE0 + o3);
      const e4 = ai.getPrimaries(ai.workingColorSpace), i3 = a3.colorSpace === Ze ? null : ai.getPrimaries(a3.colorSpace), d3 = a3.colorSpace === Ze || e4 === i3 ? t2.NONE : t2.BROWSER_DEFAULT_WEBGL;
      t2.pixelStorei(t2.UNPACK_FLIP_Y_WEBGL, a3.flipY), t2.pixelStorei(t2.UNPACK_PREMULTIPLY_ALPHA_WEBGL, a3.premultiplyAlpha), t2.pixelStorei(t2.UNPACK_ALIGNMENT, a3.unpackAlignment), t2.pixelStorei(t2.UNPACK_COLORSPACE_CONVERSION_WEBGL, d3);
      let p3 = f2(a3.image, false, r2.maxTextureSize);
      p3 = k2(a3, p3);
      const m3 = s2.convert(a3.format, a3.colorSpace), _3 = s2.convert(a3.type);
      let S3, b3 = x2(a3.internalFormat, m3, _3, a3.colorSpace, a3.isVideoTexture);
      I2(l3, a3);
      const T3 = a3.mipmaps, w3 = true !== a3.isVideoTexture, E3 = void 0 === u3.__version || true === c3, A3 = h3.dataReady, R3 = M2(a3, p3);
      if (a3.isDepthTexture) b3 = y2(a3.format === Wt, a3.type), E3 && (w3 ? n2.texStorage2D(t2.TEXTURE_2D, 1, b3, p3.width, p3.height) : n2.texImage2D(t2.TEXTURE_2D, 0, b3, p3.width, p3.height, 0, m3, _3, null));
      else if (a3.isDataTexture) if (T3.length > 0) {
        w3 && E3 && n2.texStorage2D(t2.TEXTURE_2D, R3, b3, T3[0].width, T3[0].height);
        for (let e5 = 0, i4 = T3.length; e5 < i4; e5++) S3 = T3[e5], w3 ? A3 && n2.texSubImage2D(t2.TEXTURE_2D, e5, 0, 0, S3.width, S3.height, m3, _3, S3.data) : n2.texImage2D(t2.TEXTURE_2D, e5, b3, S3.width, S3.height, 0, m3, _3, S3.data);
        a3.generateMipmaps = false;
      } else w3 ? (E3 && n2.texStorage2D(t2.TEXTURE_2D, R3, b3, p3.width, p3.height), A3 && n2.texSubImage2D(t2.TEXTURE_2D, 0, 0, 0, p3.width, p3.height, m3, _3, p3.data)) : n2.texImage2D(t2.TEXTURE_2D, 0, b3, p3.width, p3.height, 0, m3, _3, p3.data);
      else if (a3.isCompressedTexture) if (a3.isCompressedArrayTexture) {
        w3 && E3 && n2.texStorage3D(t2.TEXTURE_2D_ARRAY, R3, b3, T3[0].width, T3[0].height, p3.depth);
        for (let e5 = 0, i4 = T3.length; e5 < i4; e5++) if (S3 = T3[e5], a3.format !== kt) if (null !== m3) if (w3) {
          if (A3) if (a3.layerUpdates.size > 0) {
            const i5 = Vl(S3.width, S3.height, a3.format, a3.type);
            for (const r3 of a3.layerUpdates) {
              const s3 = S3.data.subarray(r3 * i5 / S3.data.BYTES_PER_ELEMENT, (r3 + 1) * i5 / S3.data.BYTES_PER_ELEMENT);
              n2.compressedTexSubImage3D(t2.TEXTURE_2D_ARRAY, e5, 0, 0, r3, S3.width, S3.height, 1, m3, s3);
            }
            a3.clearLayerUpdates();
          } else n2.compressedTexSubImage3D(t2.TEXTURE_2D_ARRAY, e5, 0, 0, 0, S3.width, S3.height, p3.depth, m3, S3.data);
        } else n2.compressedTexImage3D(t2.TEXTURE_2D_ARRAY, e5, b3, S3.width, S3.height, p3.depth, 0, S3.data, 0, 0);
        else console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");
        else w3 ? A3 && n2.texSubImage3D(t2.TEXTURE_2D_ARRAY, e5, 0, 0, 0, S3.width, S3.height, p3.depth, m3, _3, S3.data) : n2.texImage3D(t2.TEXTURE_2D_ARRAY, e5, b3, S3.width, S3.height, p3.depth, 0, m3, _3, S3.data);
      } else {
        w3 && E3 && n2.texStorage2D(t2.TEXTURE_2D, R3, b3, T3[0].width, T3[0].height);
        for (let e5 = 0, i4 = T3.length; e5 < i4; e5++) S3 = T3[e5], a3.format !== kt ? null !== m3 ? w3 ? A3 && n2.compressedTexSubImage2D(t2.TEXTURE_2D, e5, 0, 0, S3.width, S3.height, m3, S3.data) : n2.compressedTexImage2D(t2.TEXTURE_2D, e5, b3, S3.width, S3.height, 0, S3.data) : console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()") : w3 ? A3 && n2.texSubImage2D(t2.TEXTURE_2D, e5, 0, 0, S3.width, S3.height, m3, _3, S3.data) : n2.texImage2D(t2.TEXTURE_2D, e5, b3, S3.width, S3.height, 0, m3, _3, S3.data);
      }
      else if (a3.isDataArrayTexture) if (w3) {
        if (E3 && n2.texStorage3D(t2.TEXTURE_2D_ARRAY, R3, b3, p3.width, p3.height, p3.depth), A3) if (a3.layerUpdates.size > 0) {
          const e5 = Vl(p3.width, p3.height, a3.format, a3.type);
          for (const i4 of a3.layerUpdates) {
            const r3 = p3.data.subarray(i4 * e5 / p3.data.BYTES_PER_ELEMENT, (i4 + 1) * e5 / p3.data.BYTES_PER_ELEMENT);
            n2.texSubImage3D(t2.TEXTURE_2D_ARRAY, 0, 0, 0, i4, p3.width, p3.height, 1, m3, _3, r3);
          }
          a3.clearLayerUpdates();
        } else n2.texSubImage3D(t2.TEXTURE_2D_ARRAY, 0, 0, 0, 0, p3.width, p3.height, p3.depth, m3, _3, p3.data);
      } else n2.texImage3D(t2.TEXTURE_2D_ARRAY, 0, b3, p3.width, p3.height, p3.depth, 0, m3, _3, p3.data);
      else if (a3.isData3DTexture) w3 ? (E3 && n2.texStorage3D(t2.TEXTURE_3D, R3, b3, p3.width, p3.height, p3.depth), A3 && n2.texSubImage3D(t2.TEXTURE_3D, 0, 0, 0, 0, p3.width, p3.height, p3.depth, m3, _3, p3.data)) : n2.texImage3D(t2.TEXTURE_3D, 0, b3, p3.width, p3.height, p3.depth, 0, m3, _3, p3.data);
      else if (a3.isFramebufferTexture) {
        if (E3) if (w3) n2.texStorage2D(t2.TEXTURE_2D, R3, b3, p3.width, p3.height);
        else {
          let e5 = p3.width, i4 = p3.height;
          for (let r3 = 0; r3 < R3; r3++) n2.texImage2D(t2.TEXTURE_2D, r3, b3, e5, i4, 0, m3, _3, null), e5 >>= 1, i4 >>= 1;
        }
      } else if (T3.length > 0) {
        if (w3 && E3) {
          const e5 = V2(T3[0]);
          n2.texStorage2D(t2.TEXTURE_2D, R3, b3, e5.width, e5.height);
        }
        for (let e5 = 0, i4 = T3.length; e5 < i4; e5++) S3 = T3[e5], w3 ? A3 && n2.texSubImage2D(t2.TEXTURE_2D, e5, 0, 0, m3, _3, S3) : n2.texImage2D(t2.TEXTURE_2D, e5, b3, m3, _3, S3);
        a3.generateMipmaps = false;
      } else if (w3) {
        if (E3) {
          const e5 = V2(p3);
          n2.texStorage2D(t2.TEXTURE_2D, R3, b3, e5.width, e5.height);
        }
        A3 && n2.texSubImage2D(t2.TEXTURE_2D, 0, 0, 0, m3, _3, p3);
      } else n2.texImage2D(t2.TEXTURE_2D, 0, b3, m3, _3, p3);
      g2(a3) && v2(l3), u3.__version = h3.version, a3.onUpdate && a3.onUpdate(a3);
    }
    e3.__version = a3.version;
  }
  function U2(e3, r3, a3, l3, c3, h3) {
    const u3 = s2.convert(a3.format, a3.colorSpace), d3 = s2.convert(a3.type), p3 = x2(a3.internalFormat, u3, d3, a3.colorSpace), m3 = i2.get(r3), f3 = i2.get(a3);
    if (f3.__renderTarget = r3, !m3.__hasExternalTextures) {
      const e4 = Math.max(1, r3.width >> h3), i3 = Math.max(1, r3.height >> h3);
      c3 === t2.TEXTURE_3D || c3 === t2.TEXTURE_2D_ARRAY ? n2.texImage3D(c3, h3, p3, e4, i3, r3.depth, 0, u3, d3, null) : n2.texImage2D(c3, h3, p3, e4, i3, 0, u3, d3, null);
    }
    n2.bindFramebuffer(t2.FRAMEBUFFER, e3), z2(r3) ? o2.framebufferTexture2DMultisampleEXT(t2.FRAMEBUFFER, l3, c3, f3.__webglTexture, 0, B2(r3)) : (c3 === t2.TEXTURE_2D || c3 >= t2.TEXTURE_CUBE_MAP_POSITIVE_X && c3 <= t2.TEXTURE_CUBE_MAP_NEGATIVE_Z) && t2.framebufferTexture2D(t2.FRAMEBUFFER, l3, c3, f3.__webglTexture, h3), n2.bindFramebuffer(t2.FRAMEBUFFER, null);
  }
  function D2(e3, n3, i3) {
    if (t2.bindRenderbuffer(t2.RENDERBUFFER, e3), n3.depthBuffer) {
      const r3 = n3.depthTexture, s3 = r3 && r3.isDepthTexture ? r3.type : null, a3 = y2(n3.stencilBuffer, s3), l3 = n3.stencilBuffer ? t2.DEPTH_STENCIL_ATTACHMENT : t2.DEPTH_ATTACHMENT, c3 = B2(n3);
      z2(n3) ? o2.renderbufferStorageMultisampleEXT(t2.RENDERBUFFER, c3, a3, n3.width, n3.height) : i3 ? t2.renderbufferStorageMultisample(t2.RENDERBUFFER, c3, a3, n3.width, n3.height) : t2.renderbufferStorage(t2.RENDERBUFFER, a3, n3.width, n3.height), t2.framebufferRenderbuffer(t2.FRAMEBUFFER, l3, t2.RENDERBUFFER, e3);
    } else {
      const e4 = n3.textures;
      for (let r3 = 0; r3 < e4.length; r3++) {
        const a3 = e4[r3], l3 = s2.convert(a3.format, a3.colorSpace), c3 = s2.convert(a3.type), h3 = x2(a3.internalFormat, l3, c3, a3.colorSpace), u3 = B2(n3);
        i3 && false === z2(n3) ? t2.renderbufferStorageMultisample(t2.RENDERBUFFER, u3, h3, n3.width, n3.height) : z2(n3) ? o2.renderbufferStorageMultisampleEXT(t2.RENDERBUFFER, u3, h3, n3.width, n3.height) : t2.renderbufferStorage(t2.RENDERBUFFER, h3, n3.width, n3.height);
      }
    }
    t2.bindRenderbuffer(t2.RENDERBUFFER, null);
  }
  function N2(e3) {
    const r3 = i2.get(e3), s3 = true === e3.isWebGLCubeRenderTarget;
    if (r3.__boundDepthTexture !== e3.depthTexture) {
      const t3 = e3.depthTexture;
      if (r3.__depthDisposeCallback && r3.__depthDisposeCallback(), t3) {
        const e4 = () => {
          delete r3.__boundDepthTexture, delete r3.__depthDisposeCallback, t3.removeEventListener("dispose", e4);
        };
        t3.addEventListener("dispose", e4), r3.__depthDisposeCallback = e4;
      }
      r3.__boundDepthTexture = t3;
    }
    if (e3.depthTexture && !r3.__autoAllocateDepthBuffer) {
      if (s3) throw new Error("target.depthTexture not supported in Cube render targets");
      !function(e4, r4) {
        if (r4 && r4.isWebGLCubeRenderTarget) throw new Error("Depth Texture with cube render targets is not supported");
        if (n2.bindFramebuffer(t2.FRAMEBUFFER, e4), !r4.depthTexture || !r4.depthTexture.isDepthTexture) throw new Error("renderTarget.depthTexture must be an instance of THREE.DepthTexture");
        const s4 = i2.get(r4.depthTexture);
        s4.__renderTarget = r4, s4.__webglTexture && r4.depthTexture.image.width === r4.width && r4.depthTexture.image.height === r4.height || (r4.depthTexture.image.width = r4.width, r4.depthTexture.image.height = r4.height, r4.depthTexture.needsUpdate = true), E2(r4.depthTexture, 0);
        const a3 = s4.__webglTexture, l3 = B2(r4);
        if (r4.depthTexture.format === Gt) z2(r4) ? o2.framebufferTexture2DMultisampleEXT(t2.FRAMEBUFFER, t2.DEPTH_ATTACHMENT, t2.TEXTURE_2D, a3, 0, l3) : t2.framebufferTexture2D(t2.FRAMEBUFFER, t2.DEPTH_ATTACHMENT, t2.TEXTURE_2D, a3, 0);
        else {
          if (r4.depthTexture.format !== Wt) throw new Error("Unknown depthTexture format");
          z2(r4) ? o2.framebufferTexture2DMultisampleEXT(t2.FRAMEBUFFER, t2.DEPTH_STENCIL_ATTACHMENT, t2.TEXTURE_2D, a3, 0, l3) : t2.framebufferTexture2D(t2.FRAMEBUFFER, t2.DEPTH_STENCIL_ATTACHMENT, t2.TEXTURE_2D, a3, 0);
        }
      }(r3.__webglFramebuffer, e3);
    } else if (s3) {
      r3.__webglDepthbuffer = [];
      for (let i3 = 0; i3 < 6; i3++) if (n2.bindFramebuffer(t2.FRAMEBUFFER, r3.__webglFramebuffer[i3]), void 0 === r3.__webglDepthbuffer[i3]) r3.__webglDepthbuffer[i3] = t2.createRenderbuffer(), D2(r3.__webglDepthbuffer[i3], e3, false);
      else {
        const n3 = e3.stencilBuffer ? t2.DEPTH_STENCIL_ATTACHMENT : t2.DEPTH_ATTACHMENT, s4 = r3.__webglDepthbuffer[i3];
        t2.bindRenderbuffer(t2.RENDERBUFFER, s4), t2.framebufferRenderbuffer(t2.FRAMEBUFFER, n3, t2.RENDERBUFFER, s4);
      }
    } else if (n2.bindFramebuffer(t2.FRAMEBUFFER, r3.__webglFramebuffer), void 0 === r3.__webglDepthbuffer) r3.__webglDepthbuffer = t2.createRenderbuffer(), D2(r3.__webglDepthbuffer, e3, false);
    else {
      const n3 = e3.stencilBuffer ? t2.DEPTH_STENCIL_ATTACHMENT : t2.DEPTH_ATTACHMENT, i3 = r3.__webglDepthbuffer;
      t2.bindRenderbuffer(t2.RENDERBUFFER, i3), t2.framebufferRenderbuffer(t2.FRAMEBUFFER, n3, t2.RENDERBUFFER, i3);
    }
    n2.bindFramebuffer(t2.FRAMEBUFFER, null);
  }
  const O2 = [], F2 = [];
  function B2(t3) {
    return Math.min(r2.maxSamples, t3.samples);
  }
  function z2(t3) {
    const n3 = i2.get(t3);
    return t3.samples > 0 && true === e2.has("WEBGL_multisampled_render_to_texture") && false !== n3.__useRenderToTexture;
  }
  function k2(t3, e3) {
    const n3 = t3.colorSpace, i3 = t3.format, r3 = t3.type;
    return true === t3.isCompressedTexture || true === t3.isVideoTexture || n3 !== Ke && n3 !== Ze && (ai.getTransfer(n3) === Qe ? i3 === kt && r3 === Et || console.warn("THREE.WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType.") : console.error("THREE.WebGLTextures: Unsupported texture color space:", n3)), e3;
  }
  function V2(t3) {
    return "undefined" != typeof HTMLImageElement && t3 instanceof HTMLImageElement ? (c2.width = t3.naturalWidth || t3.width, c2.height = t3.naturalHeight || t3.height) : "undefined" != typeof VideoFrame && t3 instanceof VideoFrame ? (c2.width = t3.displayWidth, c2.height = t3.displayHeight) : (c2.width = t3.width, c2.height = t3.height), c2;
  }
  this.allocateTextureUnit = function() {
    const t3 = w2;
    return t3 >= r2.maxTextures && console.warn("THREE.WebGLTextures: Trying to use " + t3 + " texture units while this GPU supports only " + r2.maxTextures), w2 += 1, t3;
  }, this.resetTextureUnits = function() {
    w2 = 0;
  }, this.setTexture2D = E2, this.setTexture2DArray = function(e3, r3) {
    const s3 = i2.get(e3);
    e3.version > 0 && s3.__version !== e3.version ? L2(s3, e3, r3) : n2.bindTexture(t2.TEXTURE_2D_ARRAY, s3.__webglTexture, t2.TEXTURE0 + r3);
  }, this.setTexture3D = function(e3, r3) {
    const s3 = i2.get(e3);
    e3.version > 0 && s3.__version !== e3.version ? L2(s3, e3, r3) : n2.bindTexture(t2.TEXTURE_3D, s3.__webglTexture, t2.TEXTURE0 + r3);
  }, this.setTextureCube = function(e3, a3) {
    const o3 = i2.get(e3);
    e3.version > 0 && o3.__version !== e3.version ? function(e4, a4, o4) {
      if (6 !== a4.image.length) return;
      const l3 = P2(e4, a4), c3 = a4.source;
      n2.bindTexture(t2.TEXTURE_CUBE_MAP, e4.__webglTexture, t2.TEXTURE0 + o4);
      const h3 = i2.get(c3);
      if (c3.version !== h3.__version || true === l3) {
        n2.activeTexture(t2.TEXTURE0 + o4);
        const e5 = ai.getPrimaries(ai.workingColorSpace), i3 = a4.colorSpace === Ze ? null : ai.getPrimaries(a4.colorSpace), u3 = a4.colorSpace === Ze || e5 === i3 ? t2.NONE : t2.BROWSER_DEFAULT_WEBGL;
        t2.pixelStorei(t2.UNPACK_FLIP_Y_WEBGL, a4.flipY), t2.pixelStorei(t2.UNPACK_PREMULTIPLY_ALPHA_WEBGL, a4.premultiplyAlpha), t2.pixelStorei(t2.UNPACK_ALIGNMENT, a4.unpackAlignment), t2.pixelStorei(t2.UNPACK_COLORSPACE_CONVERSION_WEBGL, u3);
        const d3 = a4.isCompressedTexture || a4.image[0].isCompressedTexture, p3 = a4.image[0] && a4.image[0].isDataTexture, m3 = [];
        for (let t3 = 0; t3 < 6; t3++) m3[t3] = d3 || p3 ? p3 ? a4.image[t3].image : a4.image[t3] : f2(a4.image[t3], true, r2.maxCubemapSize), m3[t3] = k2(a4, m3[t3]);
        const _3 = m3[0], y3 = s2.convert(a4.format, a4.colorSpace), S3 = s2.convert(a4.type), b3 = x2(a4.internalFormat, y3, S3, a4.colorSpace), T3 = true !== a4.isVideoTexture, w3 = void 0 === h3.__version || true === l3, E3 = c3.dataReady;
        let A3, R3 = M2(a4, _3);
        if (I2(t2.TEXTURE_CUBE_MAP, a4), d3) {
          T3 && w3 && n2.texStorage2D(t2.TEXTURE_CUBE_MAP, R3, b3, _3.width, _3.height);
          for (let e6 = 0; e6 < 6; e6++) {
            A3 = m3[e6].mipmaps;
            for (let i4 = 0; i4 < A3.length; i4++) {
              const r3 = A3[i4];
              a4.format !== kt ? null !== y3 ? T3 ? E3 && n2.compressedTexSubImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4, 0, 0, r3.width, r3.height, y3, r3.data) : n2.compressedTexImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4, b3, r3.width, r3.height, 0, r3.data) : console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()") : T3 ? E3 && n2.texSubImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4, 0, 0, r3.width, r3.height, y3, S3, r3.data) : n2.texImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4, b3, r3.width, r3.height, 0, y3, S3, r3.data);
            }
          }
        } else {
          if (A3 = a4.mipmaps, T3 && w3) {
            A3.length > 0 && R3++;
            const e6 = V2(m3[0]);
            n2.texStorage2D(t2.TEXTURE_CUBE_MAP, R3, b3, e6.width, e6.height);
          }
          for (let e6 = 0; e6 < 6; e6++) if (p3) {
            T3 ? E3 && n2.texSubImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, 0, 0, 0, m3[e6].width, m3[e6].height, y3, S3, m3[e6].data) : n2.texImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, 0, b3, m3[e6].width, m3[e6].height, 0, y3, S3, m3[e6].data);
            for (let i4 = 0; i4 < A3.length; i4++) {
              const r3 = A3[i4].image[e6].image;
              T3 ? E3 && n2.texSubImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4 + 1, 0, 0, r3.width, r3.height, y3, S3, r3.data) : n2.texImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4 + 1, b3, r3.width, r3.height, 0, y3, S3, r3.data);
            }
          } else {
            T3 ? E3 && n2.texSubImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, 0, 0, 0, y3, S3, m3[e6]) : n2.texImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, 0, b3, y3, S3, m3[e6]);
            for (let i4 = 0; i4 < A3.length; i4++) {
              const r3 = A3[i4];
              T3 ? E3 && n2.texSubImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4 + 1, 0, 0, y3, S3, r3.image[e6]) : n2.texImage2D(t2.TEXTURE_CUBE_MAP_POSITIVE_X + e6, i4 + 1, b3, y3, S3, r3.image[e6]);
            }
          }
        }
        g2(a4) && v2(t2.TEXTURE_CUBE_MAP), h3.__version = c3.version, a4.onUpdate && a4.onUpdate(a4);
      }
      e4.__version = a4.version;
    }(o3, e3, a3) : n2.bindTexture(t2.TEXTURE_CUBE_MAP, o3.__webglTexture, t2.TEXTURE0 + a3);
  }, this.rebindTextures = function(e3, n3, r3) {
    const s3 = i2.get(e3);
    void 0 !== n3 && U2(s3.__webglFramebuffer, e3, e3.texture, t2.COLOR_ATTACHMENT0, t2.TEXTURE_2D, 0), void 0 !== r3 && N2(e3);
  }, this.setupRenderTarget = function(e3) {
    const r3 = e3.texture, o3 = i2.get(e3), l3 = i2.get(r3);
    e3.addEventListener("dispose", b2);
    const c3 = e3.textures, h3 = true === e3.isWebGLCubeRenderTarget, u3 = c3.length > 1;
    if (u3 || (void 0 === l3.__webglTexture && (l3.__webglTexture = t2.createTexture()), l3.__version = r3.version, a2.memory.textures++), h3) {
      o3.__webglFramebuffer = [];
      for (let e4 = 0; e4 < 6; e4++) if (r3.mipmaps && r3.mipmaps.length > 0) {
        o3.__webglFramebuffer[e4] = [];
        for (let n3 = 0; n3 < r3.mipmaps.length; n3++) o3.__webglFramebuffer[e4][n3] = t2.createFramebuffer();
      } else o3.__webglFramebuffer[e4] = t2.createFramebuffer();
    } else {
      if (r3.mipmaps && r3.mipmaps.length > 0) {
        o3.__webglFramebuffer = [];
        for (let e4 = 0; e4 < r3.mipmaps.length; e4++) o3.__webglFramebuffer[e4] = t2.createFramebuffer();
      } else o3.__webglFramebuffer = t2.createFramebuffer();
      if (u3) for (let e4 = 0, n3 = c3.length; e4 < n3; e4++) {
        const n4 = i2.get(c3[e4]);
        void 0 === n4.__webglTexture && (n4.__webglTexture = t2.createTexture(), a2.memory.textures++);
      }
      if (e3.samples > 0 && false === z2(e3)) {
        o3.__webglMultisampledFramebuffer = t2.createFramebuffer(), o3.__webglColorRenderbuffer = [], n2.bindFramebuffer(t2.FRAMEBUFFER, o3.__webglMultisampledFramebuffer);
        for (let n3 = 0; n3 < c3.length; n3++) {
          const i3 = c3[n3];
          o3.__webglColorRenderbuffer[n3] = t2.createRenderbuffer(), t2.bindRenderbuffer(t2.RENDERBUFFER, o3.__webglColorRenderbuffer[n3]);
          const r4 = s2.convert(i3.format, i3.colorSpace), a3 = s2.convert(i3.type), l4 = x2(i3.internalFormat, r4, a3, i3.colorSpace, true === e3.isXRRenderTarget), h4 = B2(e3);
          t2.renderbufferStorageMultisample(t2.RENDERBUFFER, h4, l4, e3.width, e3.height), t2.framebufferRenderbuffer(t2.FRAMEBUFFER, t2.COLOR_ATTACHMENT0 + n3, t2.RENDERBUFFER, o3.__webglColorRenderbuffer[n3]);
        }
        t2.bindRenderbuffer(t2.RENDERBUFFER, null), e3.depthBuffer && (o3.__webglDepthRenderbuffer = t2.createRenderbuffer(), D2(o3.__webglDepthRenderbuffer, e3, true)), n2.bindFramebuffer(t2.FRAMEBUFFER, null);
      }
    }
    if (h3) {
      n2.bindTexture(t2.TEXTURE_CUBE_MAP, l3.__webglTexture), I2(t2.TEXTURE_CUBE_MAP, r3);
      for (let n3 = 0; n3 < 6; n3++) if (r3.mipmaps && r3.mipmaps.length > 0) for (let i3 = 0; i3 < r3.mipmaps.length; i3++) U2(o3.__webglFramebuffer[n3][i3], e3, r3, t2.COLOR_ATTACHMENT0, t2.TEXTURE_CUBE_MAP_POSITIVE_X + n3, i3);
      else U2(o3.__webglFramebuffer[n3], e3, r3, t2.COLOR_ATTACHMENT0, t2.TEXTURE_CUBE_MAP_POSITIVE_X + n3, 0);
      g2(r3) && v2(t2.TEXTURE_CUBE_MAP), n2.unbindTexture();
    } else if (u3) {
      for (let r4 = 0, s3 = c3.length; r4 < s3; r4++) {
        const s4 = c3[r4], a3 = i2.get(s4);
        n2.bindTexture(t2.TEXTURE_2D, a3.__webglTexture), I2(t2.TEXTURE_2D, s4), U2(o3.__webglFramebuffer, e3, s4, t2.COLOR_ATTACHMENT0 + r4, t2.TEXTURE_2D, 0), g2(s4) && v2(t2.TEXTURE_2D);
      }
      n2.unbindTexture();
    } else {
      let i3 = t2.TEXTURE_2D;
      if ((e3.isWebGL3DRenderTarget || e3.isWebGLArrayRenderTarget) && (i3 = e3.isWebGL3DRenderTarget ? t2.TEXTURE_3D : t2.TEXTURE_2D_ARRAY), n2.bindTexture(i3, l3.__webglTexture), I2(i3, r3), r3.mipmaps && r3.mipmaps.length > 0) for (let n3 = 0; n3 < r3.mipmaps.length; n3++) U2(o3.__webglFramebuffer[n3], e3, r3, t2.COLOR_ATTACHMENT0, i3, n3);
      else U2(o3.__webglFramebuffer, e3, r3, t2.COLOR_ATTACHMENT0, i3, 0);
      g2(r3) && v2(i3), n2.unbindTexture();
    }
    e3.depthBuffer && N2(e3);
  }, this.updateRenderTargetMipmap = function(t3) {
    const e3 = t3.textures;
    for (let r3 = 0, s3 = e3.length; r3 < s3; r3++) {
      const s4 = e3[r3];
      if (g2(s4)) {
        const e4 = _2(t3), r4 = i2.get(s4).__webglTexture;
        n2.bindTexture(e4, r4), v2(e4), n2.unbindTexture();
      }
    }
  }, this.updateMultisampleRenderTarget = function(e3) {
    if (e3.samples > 0) {
      if (false === z2(e3)) {
        const r3 = e3.textures, s3 = e3.width, a3 = e3.height;
        let o3 = t2.COLOR_BUFFER_BIT;
        const c3 = e3.stencilBuffer ? t2.DEPTH_STENCIL_ATTACHMENT : t2.DEPTH_ATTACHMENT, h3 = i2.get(e3), u3 = r3.length > 1;
        if (u3) for (let e4 = 0; e4 < r3.length; e4++) n2.bindFramebuffer(t2.FRAMEBUFFER, h3.__webglMultisampledFramebuffer), t2.framebufferRenderbuffer(t2.FRAMEBUFFER, t2.COLOR_ATTACHMENT0 + e4, t2.RENDERBUFFER, null), n2.bindFramebuffer(t2.FRAMEBUFFER, h3.__webglFramebuffer), t2.framebufferTexture2D(t2.DRAW_FRAMEBUFFER, t2.COLOR_ATTACHMENT0 + e4, t2.TEXTURE_2D, null, 0);
        n2.bindFramebuffer(t2.READ_FRAMEBUFFER, h3.__webglMultisampledFramebuffer), n2.bindFramebuffer(t2.DRAW_FRAMEBUFFER, h3.__webglFramebuffer);
        for (let n3 = 0; n3 < r3.length; n3++) {
          if (e3.resolveDepthBuffer && (e3.depthBuffer && (o3 |= t2.DEPTH_BUFFER_BIT), e3.stencilBuffer && e3.resolveStencilBuffer && (o3 |= t2.STENCIL_BUFFER_BIT)), u3) {
            t2.framebufferRenderbuffer(t2.READ_FRAMEBUFFER, t2.COLOR_ATTACHMENT0, t2.RENDERBUFFER, h3.__webglColorRenderbuffer[n3]);
            const e4 = i2.get(r3[n3]).__webglTexture;
            t2.framebufferTexture2D(t2.DRAW_FRAMEBUFFER, t2.COLOR_ATTACHMENT0, t2.TEXTURE_2D, e4, 0);
          }
          t2.blitFramebuffer(0, 0, s3, a3, 0, 0, s3, a3, o3, t2.NEAREST), true === l2 && (O2.length = 0, F2.length = 0, O2.push(t2.COLOR_ATTACHMENT0 + n3), e3.depthBuffer && false === e3.resolveDepthBuffer && (O2.push(c3), F2.push(c3), t2.invalidateFramebuffer(t2.DRAW_FRAMEBUFFER, F2)), t2.invalidateFramebuffer(t2.READ_FRAMEBUFFER, O2));
        }
        if (n2.bindFramebuffer(t2.READ_FRAMEBUFFER, null), n2.bindFramebuffer(t2.DRAW_FRAMEBUFFER, null), u3) for (let e4 = 0; e4 < r3.length; e4++) {
          n2.bindFramebuffer(t2.FRAMEBUFFER, h3.__webglMultisampledFramebuffer), t2.framebufferRenderbuffer(t2.FRAMEBUFFER, t2.COLOR_ATTACHMENT0 + e4, t2.RENDERBUFFER, h3.__webglColorRenderbuffer[e4]);
          const s4 = i2.get(r3[e4]).__webglTexture;
          n2.bindFramebuffer(t2.FRAMEBUFFER, h3.__webglFramebuffer), t2.framebufferTexture2D(t2.DRAW_FRAMEBUFFER, t2.COLOR_ATTACHMENT0 + e4, t2.TEXTURE_2D, s4, 0);
        }
        n2.bindFramebuffer(t2.DRAW_FRAMEBUFFER, h3.__webglMultisampledFramebuffer);
      } else if (e3.depthBuffer && false === e3.resolveDepthBuffer && l2) {
        const n3 = e3.stencilBuffer ? t2.DEPTH_STENCIL_ATTACHMENT : t2.DEPTH_ATTACHMENT;
        t2.invalidateFramebuffer(t2.DRAW_FRAMEBUFFER, [n3]);
      }
    }
  }, this.setupDepthRenderbuffer = N2, this.setupFrameBufferTexture = U2, this.useMultisampledRTT = z2;
}
function Wl(t2, e2) {
  return { convert: function(n2, i2 = "") {
    let r2;
    const s2 = ai.getTransfer(i2);
    if (n2 === Et) return t2.UNSIGNED_BYTE;
    if (n2 === Dt) return t2.UNSIGNED_SHORT_4_4_4_4;
    if (n2 === Nt) return t2.UNSIGNED_SHORT_5_5_5_1;
    if (n2 === Ft) return t2.UNSIGNED_INT_5_9_9_9_REV;
    if (n2 === At) return t2.BYTE;
    if (n2 === Rt) return t2.SHORT;
    if (n2 === Ct) return t2.UNSIGNED_SHORT;
    if (n2 === It) return t2.INT;
    if (n2 === Pt) return t2.UNSIGNED_INT;
    if (n2 === Lt) return t2.FLOAT;
    if (n2 === Ut) return t2.HALF_FLOAT;
    if (n2 === Bt) return t2.ALPHA;
    if (n2 === zt) return t2.RGB;
    if (n2 === kt) return t2.RGBA;
    if (n2 === Vt) return t2.LUMINANCE;
    if (n2 === Ht) return t2.LUMINANCE_ALPHA;
    if (n2 === Gt) return t2.DEPTH_COMPONENT;
    if (n2 === Wt) return t2.DEPTH_STENCIL;
    if (n2 === Xt) return t2.RED;
    if (n2 === jt) return t2.RED_INTEGER;
    if (n2 === qt) return t2.RG;
    if (n2 === Yt) return t2.RG_INTEGER;
    if (n2 === Jt) return t2.RGBA_INTEGER;
    if (n2 === Kt || n2 === $t || n2 === Qt || n2 === te) if (s2 === Qe) {
      if (r2 = e2.get("WEBGL_compressed_texture_s3tc_srgb"), null === r2) return null;
      if (n2 === Kt) return r2.COMPRESSED_SRGB_S3TC_DXT1_EXT;
      if (n2 === $t) return r2.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;
      if (n2 === Qt) return r2.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;
      if (n2 === te) return r2.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT;
    } else {
      if (r2 = e2.get("WEBGL_compressed_texture_s3tc"), null === r2) return null;
      if (n2 === Kt) return r2.COMPRESSED_RGB_S3TC_DXT1_EXT;
      if (n2 === $t) return r2.COMPRESSED_RGBA_S3TC_DXT1_EXT;
      if (n2 === Qt) return r2.COMPRESSED_RGBA_S3TC_DXT3_EXT;
      if (n2 === te) return r2.COMPRESSED_RGBA_S3TC_DXT5_EXT;
    }
    if (n2 === ee || n2 === ne || n2 === ie || n2 === re) {
      if (r2 = e2.get("WEBGL_compressed_texture_pvrtc"), null === r2) return null;
      if (n2 === ee) return r2.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;
      if (n2 === ne) return r2.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;
      if (n2 === ie) return r2.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;
      if (n2 === re) return r2.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG;
    }
    if (n2 === se || n2 === ae || n2 === oe) {
      if (r2 = e2.get("WEBGL_compressed_texture_etc"), null === r2) return null;
      if (n2 === se || n2 === ae) return s2 === Qe ? r2.COMPRESSED_SRGB8_ETC2 : r2.COMPRESSED_RGB8_ETC2;
      if (n2 === oe) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC : r2.COMPRESSED_RGBA8_ETC2_EAC;
    }
    if (n2 === le || n2 === ce || n2 === he || n2 === ue || n2 === de || n2 === pe || n2 === me || n2 === fe || n2 === ge || n2 === ve || n2 === _e || n2 === xe || n2 === ye || n2 === Me) {
      if (r2 = e2.get("WEBGL_compressed_texture_astc"), null === r2) return null;
      if (n2 === le) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR : r2.COMPRESSED_RGBA_ASTC_4x4_KHR;
      if (n2 === ce) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR : r2.COMPRESSED_RGBA_ASTC_5x4_KHR;
      if (n2 === he) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR : r2.COMPRESSED_RGBA_ASTC_5x5_KHR;
      if (n2 === ue) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR : r2.COMPRESSED_RGBA_ASTC_6x5_KHR;
      if (n2 === de) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR : r2.COMPRESSED_RGBA_ASTC_6x6_KHR;
      if (n2 === pe) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR : r2.COMPRESSED_RGBA_ASTC_8x5_KHR;
      if (n2 === me) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR : r2.COMPRESSED_RGBA_ASTC_8x6_KHR;
      if (n2 === fe) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR : r2.COMPRESSED_RGBA_ASTC_8x8_KHR;
      if (n2 === ge) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR : r2.COMPRESSED_RGBA_ASTC_10x5_KHR;
      if (n2 === ve) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR : r2.COMPRESSED_RGBA_ASTC_10x6_KHR;
      if (n2 === _e) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR : r2.COMPRESSED_RGBA_ASTC_10x8_KHR;
      if (n2 === xe) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR : r2.COMPRESSED_RGBA_ASTC_10x10_KHR;
      if (n2 === ye) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR : r2.COMPRESSED_RGBA_ASTC_12x10_KHR;
      if (n2 === Me) return s2 === Qe ? r2.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR : r2.COMPRESSED_RGBA_ASTC_12x12_KHR;
    }
    if (n2 === Se || n2 === be || n2 === Te) {
      if (r2 = e2.get("EXT_texture_compression_bptc"), null === r2) return null;
      if (n2 === Se) return s2 === Qe ? r2.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : r2.COMPRESSED_RGBA_BPTC_UNORM_EXT;
      if (n2 === be) return r2.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;
      if (n2 === Te) return r2.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT;
    }
    if (n2 === we || n2 === Ee || n2 === Ae || n2 === Re) {
      if (r2 = e2.get("EXT_texture_compression_rgtc"), null === r2) return null;
      if (n2 === Se) return r2.COMPRESSED_RED_RGTC1_EXT;
      if (n2 === Ee) return r2.COMPRESSED_SIGNED_RED_RGTC1_EXT;
      if (n2 === Ae) return r2.COMPRESSED_RED_GREEN_RGTC2_EXT;
      if (n2 === Re) return r2.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT;
    }
    return n2 === Ot ? t2.UNSIGNED_INT_24_8 : void 0 !== t2[n2] ? t2[n2] : null;
  } };
}
var Xl = class extends Js {
  constructor(t2 = []) {
    super(), this.isArrayCamera = true, this.cameras = t2;
  }
};
var jl = class extends Lr {
  constructor() {
    super(), this.isGroup = true, this.type = "Group";
  }
};
var ql = { type: "move" };
var Yl = class {
  constructor() {
    this._targetRay = null, this._grip = null, this._hand = null;
  }
  getHandSpace() {
    return null === this._hand && (this._hand = new jl(), this._hand.matrixAutoUpdate = false, this._hand.visible = false, this._hand.joints = {}, this._hand.inputState = { pinching: false }), this._hand;
  }
  getTargetRaySpace() {
    return null === this._targetRay && (this._targetRay = new jl(), this._targetRay.matrixAutoUpdate = false, this._targetRay.visible = false, this._targetRay.hasLinearVelocity = false, this._targetRay.linearVelocity = new Ci(), this._targetRay.hasAngularVelocity = false, this._targetRay.angularVelocity = new Ci()), this._targetRay;
  }
  getGripSpace() {
    return null === this._grip && (this._grip = new jl(), this._grip.matrixAutoUpdate = false, this._grip.visible = false, this._grip.hasLinearVelocity = false, this._grip.linearVelocity = new Ci(), this._grip.hasAngularVelocity = false, this._grip.angularVelocity = new Ci()), this._grip;
  }
  dispatchEvent(t2) {
    return null !== this._targetRay && this._targetRay.dispatchEvent(t2), null !== this._grip && this._grip.dispatchEvent(t2), null !== this._hand && this._hand.dispatchEvent(t2), this;
  }
  connect(t2) {
    if (t2 && t2.hand) {
      const e2 = this._hand;
      if (e2) for (const n2 of t2.hand.values()) this._getHandJoint(e2, n2);
    }
    return this.dispatchEvent({ type: "connected", data: t2 }), this;
  }
  disconnect(t2) {
    return this.dispatchEvent({ type: "disconnected", data: t2 }), null !== this._targetRay && (this._targetRay.visible = false), null !== this._grip && (this._grip.visible = false), null !== this._hand && (this._hand.visible = false), this;
  }
  update(t2, e2, n2) {
    let i2 = null, r2 = null, s2 = null;
    const a2 = this._targetRay, o2 = this._grip, l2 = this._hand;
    if (t2 && "visible-blurred" !== e2.session.visibilityState) {
      if (l2 && t2.hand) {
        s2 = true;
        for (const i4 of t2.hand.values()) {
          const t3 = e2.getJointPose(i4, n2), r4 = this._getHandJoint(l2, i4);
          null !== t3 && (r4.matrix.fromArray(t3.transform.matrix), r4.matrix.decompose(r4.position, r4.rotation, r4.scale), r4.matrixWorldNeedsUpdate = true, r4.jointRadius = t3.radius), r4.visible = null !== t3;
        }
        const i3 = l2.joints["index-finger-tip"], r3 = l2.joints["thumb-tip"], a3 = i3.position.distanceTo(r3.position), o3 = 0.02, c2 = 5e-3;
        l2.inputState.pinching && a3 > o3 + c2 ? (l2.inputState.pinching = false, this.dispatchEvent({ type: "pinchend", handedness: t2.handedness, target: this })) : !l2.inputState.pinching && a3 <= o3 - c2 && (l2.inputState.pinching = true, this.dispatchEvent({ type: "pinchstart", handedness: t2.handedness, target: this }));
      } else null !== o2 && t2.gripSpace && (r2 = e2.getPose(t2.gripSpace, n2), null !== r2 && (o2.matrix.fromArray(r2.transform.matrix), o2.matrix.decompose(o2.position, o2.rotation, o2.scale), o2.matrixWorldNeedsUpdate = true, r2.linearVelocity ? (o2.hasLinearVelocity = true, o2.linearVelocity.copy(r2.linearVelocity)) : o2.hasLinearVelocity = false, r2.angularVelocity ? (o2.hasAngularVelocity = true, o2.angularVelocity.copy(r2.angularVelocity)) : o2.hasAngularVelocity = false));
      null !== a2 && (i2 = e2.getPose(t2.targetRaySpace, n2), null === i2 && null !== r2 && (i2 = r2), null !== i2 && (a2.matrix.fromArray(i2.transform.matrix), a2.matrix.decompose(a2.position, a2.rotation, a2.scale), a2.matrixWorldNeedsUpdate = true, i2.linearVelocity ? (a2.hasLinearVelocity = true, a2.linearVelocity.copy(i2.linearVelocity)) : a2.hasLinearVelocity = false, i2.angularVelocity ? (a2.hasAngularVelocity = true, a2.angularVelocity.copy(i2.angularVelocity)) : a2.hasAngularVelocity = false, this.dispatchEvent(ql)));
    }
    return null !== a2 && (a2.visible = null !== i2), null !== o2 && (o2.visible = null !== r2), null !== l2 && (l2.visible = null !== s2), this;
  }
  _getHandJoint(t2, e2) {
    if (void 0 === t2.joints[e2.jointName]) {
      const n2 = new jl();
      n2.matrixAutoUpdate = false, n2.visible = false, t2.joints[e2.jointName] = n2, t2.add(n2);
    }
    return t2.joints[e2.jointName];
  }
};
var Zl = class {
  constructor() {
    this.texture = null, this.mesh = null, this.depthNear = 0, this.depthFar = 0;
  }
  init(t2, e2, n2) {
    if (null === this.texture) {
      const i2 = new yi();
      t2.properties.get(i2).__webglTexture = e2.texture, e2.depthNear == n2.depthNear && e2.depthFar == n2.depthFar || (this.depthNear = e2.depthNear, this.depthFar = e2.depthFar), this.texture = i2;
    }
  }
  getMesh(t2) {
    if (null !== this.texture && null === this.mesh) {
      const e2 = t2.cameras[0].viewport, n2 = new Xs({ vertexShader: "\nvoid main() {\n\n	gl_Position = vec4( position, 1.0 );\n\n}", fragmentShader: "\nuniform sampler2DArray depthColor;\nuniform float depthWidth;\nuniform float depthHeight;\n\nvoid main() {\n\n	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );\n\n	if ( coord.x >= 1.0 ) {\n\n		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;\n\n	} else {\n\n		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;\n\n	}\n\n}", uniforms: { depthColor: { value: this.texture }, depthWidth: { value: e2.z }, depthHeight: { value: e2.w } } });
      this.mesh = new Bs(new ha(20, 20), n2);
    }
    return this.mesh;
  }
  reset() {
    this.texture = null, this.mesh = null;
  }
  getDepthTexture() {
    return this.texture;
  }
};
var Jl = class extends Bn {
  constructor(t2, e2) {
    super();
    const n2 = this;
    let i2 = null, r2 = 1, s2 = null, a2 = "local-floor", o2 = 1, l2 = null, c2 = null, h2 = null, u2 = null, d2 = null, p2 = null;
    const m2 = new Zl(), f2 = e2.getContextAttributes();
    let g2 = null, v2 = null;
    const _2 = [], x2 = [], y2 = new Jn();
    let M2 = null;
    const S2 = new Js();
    S2.viewport = new Mi();
    const b2 = new Js();
    b2.viewport = new Mi();
    const T2 = [S2, b2], w2 = new Xl();
    let E2 = null, A2 = null;
    function R2(t3) {
      const e3 = x2.indexOf(t3.inputSource);
      if (-1 === e3) return;
      const n3 = _2[e3];
      void 0 !== n3 && (n3.update(t3.inputSource, t3.frame, l2 || s2), n3.dispatchEvent({ type: t3.type, data: t3.inputSource }));
    }
    function C2() {
      i2.removeEventListener("select", R2), i2.removeEventListener("selectstart", R2), i2.removeEventListener("selectend", R2), i2.removeEventListener("squeeze", R2), i2.removeEventListener("squeezestart", R2), i2.removeEventListener("squeezeend", R2), i2.removeEventListener("end", C2), i2.removeEventListener("inputsourceschange", I2);
      for (let t3 = 0; t3 < _2.length; t3++) {
        const e3 = x2[t3];
        null !== e3 && (x2[t3] = null, _2[t3].disconnect(e3));
      }
      E2 = null, A2 = null, m2.reset(), t2.setRenderTarget(g2), d2 = null, u2 = null, h2 = null, i2 = null, v2 = null, N2.stop(), n2.isPresenting = false, t2.setPixelRatio(M2), t2.setSize(y2.width, y2.height, false), n2.dispatchEvent({ type: "sessionend" });
    }
    function I2(t3) {
      for (let e3 = 0; e3 < t3.removed.length; e3++) {
        const n3 = t3.removed[e3], i3 = x2.indexOf(n3);
        i3 >= 0 && (x2[i3] = null, _2[i3].disconnect(n3));
      }
      for (let e3 = 0; e3 < t3.added.length; e3++) {
        const n3 = t3.added[e3];
        let i3 = x2.indexOf(n3);
        if (-1 === i3) {
          for (let t4 = 0; t4 < _2.length; t4++) {
            if (t4 >= x2.length) {
              x2.push(n3), i3 = t4;
              break;
            }
            if (null === x2[t4]) {
              x2[t4] = n3, i3 = t4;
              break;
            }
          }
          if (-1 === i3) break;
        }
        const r3 = _2[i3];
        r3 && r3.connect(n3);
      }
    }
    this.cameraAutoUpdate = true, this.enabled = false, this.isPresenting = false, this.getController = function(t3) {
      let e3 = _2[t3];
      return void 0 === e3 && (e3 = new Yl(), _2[t3] = e3), e3.getTargetRaySpace();
    }, this.getControllerGrip = function(t3) {
      let e3 = _2[t3];
      return void 0 === e3 && (e3 = new Yl(), _2[t3] = e3), e3.getGripSpace();
    }, this.getHand = function(t3) {
      let e3 = _2[t3];
      return void 0 === e3 && (e3 = new Yl(), _2[t3] = e3), e3.getHandSpace();
    }, this.setFramebufferScaleFactor = function(t3) {
      r2 = t3, true === n2.isPresenting && console.warn("THREE.WebXRManager: Cannot change framebuffer scale while presenting.");
    }, this.setReferenceSpaceType = function(t3) {
      a2 = t3, true === n2.isPresenting && console.warn("THREE.WebXRManager: Cannot change reference space type while presenting.");
    }, this.getReferenceSpace = function() {
      return l2 || s2;
    }, this.setReferenceSpace = function(t3) {
      l2 = t3;
    }, this.getBaseLayer = function() {
      return null !== u2 ? u2 : d2;
    }, this.getBinding = function() {
      return h2;
    }, this.getFrame = function() {
      return p2;
    }, this.getSession = function() {
      return i2;
    }, this.setSession = async function(c3) {
      if (i2 = c3, null !== i2) {
        if (g2 = t2.getRenderTarget(), i2.addEventListener("select", R2), i2.addEventListener("selectstart", R2), i2.addEventListener("selectend", R2), i2.addEventListener("squeeze", R2), i2.addEventListener("squeezestart", R2), i2.addEventListener("squeezeend", R2), i2.addEventListener("end", C2), i2.addEventListener("inputsourceschange", I2), true !== f2.xrCompatible && await e2.makeXRCompatible(), M2 = t2.getPixelRatio(), t2.getSize(y2), void 0 === i2.renderState.layers) {
          const n3 = { antialias: f2.antialias, alpha: true, depth: f2.depth, stencil: f2.stencil, framebufferScaleFactor: r2 };
          d2 = new XRWebGLLayer(i2, e2, n3), i2.updateRenderState({ baseLayer: d2 }), t2.setPixelRatio(1), t2.setSize(d2.framebufferWidth, d2.framebufferHeight, false), v2 = new bi(d2.framebufferWidth, d2.framebufferHeight, { format: kt, type: Et, colorSpace: t2.outputColorSpace, stencilBuffer: f2.stencil });
        } else {
          let n3 = null, s3 = null, a3 = null;
          f2.depth && (a3 = f2.stencil ? e2.DEPTH24_STENCIL8 : e2.DEPTH_COMPONENT24, n3 = f2.stencil ? Wt : Gt, s3 = f2.stencil ? Ot : Pt);
          const o3 = { colorFormat: e2.RGBA8, depthFormat: a3, scaleFactor: r2 };
          h2 = new XRWebGLBinding(i2, e2), u2 = h2.createProjectionLayer(o3), i2.updateRenderState({ layers: [u2] }), t2.setPixelRatio(1), t2.setSize(u2.textureWidth, u2.textureHeight, false), v2 = new bi(u2.textureWidth, u2.textureHeight, { format: kt, type: Et, depthTexture: new Ya(u2.textureWidth, u2.textureHeight, s3, void 0, void 0, void 0, void 0, void 0, void 0, n3), stencilBuffer: f2.stencil, colorSpace: t2.outputColorSpace, samples: f2.antialias ? 4 : 0, resolveDepthBuffer: false === u2.ignoreDepthValues });
        }
        v2.isXRRenderTarget = true, this.setFoveation(o2), l2 = null, s2 = await i2.requestReferenceSpace(a2), N2.setContext(i2), N2.start(), n2.isPresenting = true, n2.dispatchEvent({ type: "sessionstart" });
      }
    }, this.getEnvironmentBlendMode = function() {
      if (null !== i2) return i2.environmentBlendMode;
    }, this.getDepthTexture = function() {
      return m2.getDepthTexture();
    };
    const P2 = new Ci(), L2 = new Ci();
    function U2(t3, e3) {
      null === e3 ? t3.matrixWorld.copy(t3.matrix) : t3.matrixWorld.multiplyMatrices(e3.matrixWorld, t3.matrix), t3.matrixWorldInverse.copy(t3.matrixWorld).invert();
    }
    this.updateCamera = function(t3) {
      if (null === i2) return;
      let e3 = t3.near, n3 = t3.far;
      null !== m2.texture && (m2.depthNear > 0 && (e3 = m2.depthNear), m2.depthFar > 0 && (n3 = m2.depthFar)), w2.near = b2.near = S2.near = e3, w2.far = b2.far = S2.far = n3, E2 === w2.near && A2 === w2.far || (i2.updateRenderState({ depthNear: w2.near, depthFar: w2.far }), E2 = w2.near, A2 = w2.far), S2.layers.mask = 2 | t3.layers.mask, b2.layers.mask = 4 | t3.layers.mask, w2.layers.mask = S2.layers.mask | b2.layers.mask;
      const r3 = t3.parent, s3 = w2.cameras;
      U2(w2, r3);
      for (let t4 = 0; t4 < s3.length; t4++) U2(s3[t4], r3);
      2 === s3.length ? function(t4, e4, n4) {
        P2.setFromMatrixPosition(e4.matrixWorld), L2.setFromMatrixPosition(n4.matrixWorld);
        const i3 = P2.distanceTo(L2), r4 = e4.projectionMatrix.elements, s4 = n4.projectionMatrix.elements, a3 = r4[14] / (r4[10] - 1), o3 = r4[14] / (r4[10] + 1), l3 = (r4[9] + 1) / r4[5], c3 = (r4[9] - 1) / r4[5], h3 = (r4[8] - 1) / r4[0], u3 = (s4[8] + 1) / s4[0], d3 = a3 * h3, p3 = a3 * u3, m3 = i3 / (-h3 + u3), f3 = m3 * -h3;
        if (e4.matrixWorld.decompose(t4.position, t4.quaternion, t4.scale), t4.translateX(f3), t4.translateZ(m3), t4.matrixWorld.compose(t4.position, t4.quaternion, t4.scale), t4.matrixWorldInverse.copy(t4.matrixWorld).invert(), -1 === r4[10]) t4.projectionMatrix.copy(e4.projectionMatrix), t4.projectionMatrixInverse.copy(e4.projectionMatrixInverse);
        else {
          const e5 = a3 + m3, n5 = o3 + m3, r5 = d3 - f3, s5 = p3 + (i3 - f3), h4 = l3 * o3 / n5 * e5, u4 = c3 * o3 / n5 * e5;
          t4.projectionMatrix.makePerspective(r5, s5, h4, u4, e5, n5), t4.projectionMatrixInverse.copy(t4.projectionMatrix).invert();
        }
      }(w2, S2, b2) : w2.projectionMatrix.copy(S2.projectionMatrix), function(t4, e4, n4) {
        null === n4 ? t4.matrix.copy(e4.matrixWorld) : (t4.matrix.copy(n4.matrixWorld), t4.matrix.invert(), t4.matrix.multiply(e4.matrixWorld));
        t4.matrix.decompose(t4.position, t4.quaternion, t4.scale), t4.updateMatrixWorld(true), t4.projectionMatrix.copy(e4.projectionMatrix), t4.projectionMatrixInverse.copy(e4.projectionMatrixInverse), t4.isPerspectiveCamera && (t4.fov = 2 * Hn * Math.atan(1 / t4.projectionMatrix.elements[5]), t4.zoom = 1);
      }(t3, w2, r3);
    }, this.getCamera = function() {
      return w2;
    }, this.getFoveation = function() {
      if (null !== u2 || null !== d2) return o2;
    }, this.setFoveation = function(t3) {
      o2 = t3, null !== u2 && (u2.fixedFoveation = t3), null !== d2 && void 0 !== d2.fixedFoveation && (d2.fixedFoveation = t3);
    }, this.hasDepthSensing = function() {
      return null !== m2.texture;
    }, this.getDepthSensingMesh = function() {
      return m2.getMesh(w2);
    };
    let D2 = null;
    const N2 = new la();
    N2.setAnimationLoop(function(e3, r3) {
      if (c2 = r3.getViewerPose(l2 || s2), p2 = r3, null !== c2) {
        const e4 = c2.views;
        null !== d2 && (t2.setRenderTargetFramebuffer(v2, d2.framebuffer), t2.setRenderTarget(v2));
        let n3 = false;
        e4.length !== w2.cameras.length && (w2.cameras.length = 0, n3 = true);
        for (let i3 = 0; i3 < e4.length; i3++) {
          const r5 = e4[i3];
          let s3 = null;
          if (null !== d2) s3 = d2.getViewport(r5);
          else {
            const e5 = h2.getViewSubImage(u2, r5);
            s3 = e5.viewport, 0 === i3 && (t2.setRenderTargetTextures(v2, e5.colorTexture, u2.ignoreDepthValues ? void 0 : e5.depthStencilTexture), t2.setRenderTarget(v2));
          }
          let a3 = T2[i3];
          void 0 === a3 && (a3 = new Js(), a3.layers.enable(i3), a3.viewport = new Mi(), T2[i3] = a3), a3.matrix.fromArray(r5.transform.matrix), a3.matrix.decompose(a3.position, a3.quaternion, a3.scale), a3.projectionMatrix.fromArray(r5.projectionMatrix), a3.projectionMatrixInverse.copy(a3.projectionMatrix).invert(), a3.viewport.set(s3.x, s3.y, s3.width, s3.height), 0 === i3 && (w2.matrix.copy(a3.matrix), w2.matrix.decompose(w2.position, w2.quaternion, w2.scale)), true === n3 && w2.cameras.push(a3);
        }
        const r4 = i2.enabledFeatures;
        if (r4 && r4.includes("depth-sensing")) {
          const n4 = h2.getDepthInformation(e4[0]);
          n4 && n4.isValid && n4.texture && m2.init(t2, n4, i2.renderState);
        }
      }
      for (let t3 = 0; t3 < _2.length; t3++) {
        const e4 = x2[t3], n3 = _2[t3];
        null !== e4 && void 0 !== n3 && n3.update(e4, r3, l2 || s2);
      }
      D2 && D2(e3, r3), r3.detectedPlanes && n2.dispatchEvent({ type: "planesdetected", data: r3 }), p2 = null;
    }), this.setAnimationLoop = function(t3) {
      D2 = t3;
    }, this.dispose = function() {
    };
  }
};
var Kl = new fr();
var $l = new sr();
function Ql(t2, e2) {
  function n2(t3, e3) {
    true === t3.matrixAutoUpdate && t3.updateMatrix(), e3.value.copy(t3.matrix);
  }
  function i2(t3, i3) {
    t3.opacity.value = i3.opacity, i3.color && t3.diffuse.value.copy(i3.color), i3.emissive && t3.emissive.value.copy(i3.emissive).multiplyScalar(i3.emissiveIntensity), i3.map && (t3.map.value = i3.map, n2(i3.map, t3.mapTransform)), i3.alphaMap && (t3.alphaMap.value = i3.alphaMap, n2(i3.alphaMap, t3.alphaMapTransform)), i3.bumpMap && (t3.bumpMap.value = i3.bumpMap, n2(i3.bumpMap, t3.bumpMapTransform), t3.bumpScale.value = i3.bumpScale, 1 === i3.side && (t3.bumpScale.value *= -1)), i3.normalMap && (t3.normalMap.value = i3.normalMap, n2(i3.normalMap, t3.normalMapTransform), t3.normalScale.value.copy(i3.normalScale), 1 === i3.side && t3.normalScale.value.negate()), i3.displacementMap && (t3.displacementMap.value = i3.displacementMap, n2(i3.displacementMap, t3.displacementMapTransform), t3.displacementScale.value = i3.displacementScale, t3.displacementBias.value = i3.displacementBias), i3.emissiveMap && (t3.emissiveMap.value = i3.emissiveMap, n2(i3.emissiveMap, t3.emissiveMapTransform)), i3.specularMap && (t3.specularMap.value = i3.specularMap, n2(i3.specularMap, t3.specularMapTransform)), i3.alphaTest > 0 && (t3.alphaTest.value = i3.alphaTest);
    const r2 = e2.get(i3), s2 = r2.envMap, a2 = r2.envMapRotation;
    s2 && (t3.envMap.value = s2, Kl.copy(a2), Kl.x *= -1, Kl.y *= -1, Kl.z *= -1, s2.isCubeTexture && false === s2.isRenderTargetTexture && (Kl.y *= -1, Kl.z *= -1), t3.envMapRotation.value.setFromMatrix4($l.makeRotationFromEuler(Kl)), t3.flipEnvMap.value = s2.isCubeTexture && false === s2.isRenderTargetTexture ? -1 : 1, t3.reflectivity.value = i3.reflectivity, t3.ior.value = i3.ior, t3.refractionRatio.value = i3.refractionRatio), i3.lightMap && (t3.lightMap.value = i3.lightMap, t3.lightMapIntensity.value = i3.lightMapIntensity, n2(i3.lightMap, t3.lightMapTransform)), i3.aoMap && (t3.aoMap.value = i3.aoMap, t3.aoMapIntensity.value = i3.aoMapIntensity, n2(i3.aoMap, t3.aoMapTransform));
  }
  return { refreshFogUniforms: function(e3, n3) {
    n3.color.getRGB(e3.fogColor.value, Gs(t2)), n3.isFog ? (e3.fogNear.value = n3.near, e3.fogFar.value = n3.far) : n3.isFogExp2 && (e3.fogDensity.value = n3.density);
  }, refreshMaterialUniforms: function(t3, r2, s2, a2, o2) {
    r2.isMeshBasicMaterial || r2.isMeshLambertMaterial ? i2(t3, r2) : r2.isMeshToonMaterial ? (i2(t3, r2), function(t4, e3) {
      e3.gradientMap && (t4.gradientMap.value = e3.gradientMap);
    }(t3, r2)) : r2.isMeshPhongMaterial ? (i2(t3, r2), function(t4, e3) {
      t4.specular.value.copy(e3.specular), t4.shininess.value = Math.max(e3.shininess, 1e-4);
    }(t3, r2)) : r2.isMeshStandardMaterial ? (i2(t3, r2), function(t4, e3) {
      t4.metalness.value = e3.metalness, e3.metalnessMap && (t4.metalnessMap.value = e3.metalnessMap, n2(e3.metalnessMap, t4.metalnessMapTransform));
      t4.roughness.value = e3.roughness, e3.roughnessMap && (t4.roughnessMap.value = e3.roughnessMap, n2(e3.roughnessMap, t4.roughnessMapTransform));
      e3.envMap && (t4.envMapIntensity.value = e3.envMapIntensity);
    }(t3, r2), r2.isMeshPhysicalMaterial && function(t4, e3, i3) {
      t4.ior.value = e3.ior, e3.sheen > 0 && (t4.sheenColor.value.copy(e3.sheenColor).multiplyScalar(e3.sheen), t4.sheenRoughness.value = e3.sheenRoughness, e3.sheenColorMap && (t4.sheenColorMap.value = e3.sheenColorMap, n2(e3.sheenColorMap, t4.sheenColorMapTransform)), e3.sheenRoughnessMap && (t4.sheenRoughnessMap.value = e3.sheenRoughnessMap, n2(e3.sheenRoughnessMap, t4.sheenRoughnessMapTransform)));
      e3.clearcoat > 0 && (t4.clearcoat.value = e3.clearcoat, t4.clearcoatRoughness.value = e3.clearcoatRoughness, e3.clearcoatMap && (t4.clearcoatMap.value = e3.clearcoatMap, n2(e3.clearcoatMap, t4.clearcoatMapTransform)), e3.clearcoatRoughnessMap && (t4.clearcoatRoughnessMap.value = e3.clearcoatRoughnessMap, n2(e3.clearcoatRoughnessMap, t4.clearcoatRoughnessMapTransform)), e3.clearcoatNormalMap && (t4.clearcoatNormalMap.value = e3.clearcoatNormalMap, n2(e3.clearcoatNormalMap, t4.clearcoatNormalMapTransform), t4.clearcoatNormalScale.value.copy(e3.clearcoatNormalScale), 1 === e3.side && t4.clearcoatNormalScale.value.negate()));
      e3.dispersion > 0 && (t4.dispersion.value = e3.dispersion);
      e3.iridescence > 0 && (t4.iridescence.value = e3.iridescence, t4.iridescenceIOR.value = e3.iridescenceIOR, t4.iridescenceThicknessMinimum.value = e3.iridescenceThicknessRange[0], t4.iridescenceThicknessMaximum.value = e3.iridescenceThicknessRange[1], e3.iridescenceMap && (t4.iridescenceMap.value = e3.iridescenceMap, n2(e3.iridescenceMap, t4.iridescenceMapTransform)), e3.iridescenceThicknessMap && (t4.iridescenceThicknessMap.value = e3.iridescenceThicknessMap, n2(e3.iridescenceThicknessMap, t4.iridescenceThicknessMapTransform)));
      e3.transmission > 0 && (t4.transmission.value = e3.transmission, t4.transmissionSamplerMap.value = i3.texture, t4.transmissionSamplerSize.value.set(i3.width, i3.height), e3.transmissionMap && (t4.transmissionMap.value = e3.transmissionMap, n2(e3.transmissionMap, t4.transmissionMapTransform)), t4.thickness.value = e3.thickness, e3.thicknessMap && (t4.thicknessMap.value = e3.thicknessMap, n2(e3.thicknessMap, t4.thicknessMapTransform)), t4.attenuationDistance.value = e3.attenuationDistance, t4.attenuationColor.value.copy(e3.attenuationColor));
      e3.anisotropy > 0 && (t4.anisotropyVector.value.set(e3.anisotropy * Math.cos(e3.anisotropyRotation), e3.anisotropy * Math.sin(e3.anisotropyRotation)), e3.anisotropyMap && (t4.anisotropyMap.value = e3.anisotropyMap, n2(e3.anisotropyMap, t4.anisotropyMapTransform)));
      t4.specularIntensity.value = e3.specularIntensity, t4.specularColor.value.copy(e3.specularColor), e3.specularColorMap && (t4.specularColorMap.value = e3.specularColorMap, n2(e3.specularColorMap, t4.specularColorMapTransform));
      e3.specularIntensityMap && (t4.specularIntensityMap.value = e3.specularIntensityMap, n2(e3.specularIntensityMap, t4.specularIntensityMapTransform));
    }(t3, r2, o2)) : r2.isMeshMatcapMaterial ? (i2(t3, r2), function(t4, e3) {
      e3.matcap && (t4.matcap.value = e3.matcap);
    }(t3, r2)) : r2.isMeshDepthMaterial ? i2(t3, r2) : r2.isMeshDistanceMaterial ? (i2(t3, r2), function(t4, n3) {
      const i3 = e2.get(n3).light;
      t4.referencePosition.value.setFromMatrixPosition(i3.matrixWorld), t4.nearDistance.value = i3.shadow.camera.near, t4.farDistance.value = i3.shadow.camera.far;
    }(t3, r2)) : r2.isMeshNormalMaterial ? i2(t3, r2) : r2.isLineBasicMaterial ? (function(t4, e3) {
      t4.diffuse.value.copy(e3.color), t4.opacity.value = e3.opacity, e3.map && (t4.map.value = e3.map, n2(e3.map, t4.mapTransform));
    }(t3, r2), r2.isLineDashedMaterial && function(t4, e3) {
      t4.dashSize.value = e3.dashSize, t4.totalSize.value = e3.dashSize + e3.gapSize, t4.scale.value = e3.scale;
    }(t3, r2)) : r2.isPointsMaterial ? function(t4, e3, i3, r3) {
      t4.diffuse.value.copy(e3.color), t4.opacity.value = e3.opacity, t4.size.value = e3.size * i3, t4.scale.value = 0.5 * r3, e3.map && (t4.map.value = e3.map, n2(e3.map, t4.uvTransform));
      e3.alphaMap && (t4.alphaMap.value = e3.alphaMap, n2(e3.alphaMap, t4.alphaMapTransform));
      e3.alphaTest > 0 && (t4.alphaTest.value = e3.alphaTest);
    }(t3, r2, s2, a2) : r2.isSpriteMaterial ? function(t4, e3) {
      t4.diffuse.value.copy(e3.color), t4.opacity.value = e3.opacity, t4.rotation.value = e3.rotation, e3.map && (t4.map.value = e3.map, n2(e3.map, t4.mapTransform));
      e3.alphaMap && (t4.alphaMap.value = e3.alphaMap, n2(e3.alphaMap, t4.alphaMapTransform));
      e3.alphaTest > 0 && (t4.alphaTest.value = e3.alphaTest);
    }(t3, r2) : r2.isShadowMaterial ? (t3.color.value.copy(r2.color), t3.opacity.value = r2.opacity) : r2.isShaderMaterial && (r2.uniformsNeedUpdate = false);
  } };
}
function tc(t2, e2, n2, i2) {
  let r2 = {}, s2 = {}, a2 = [];
  const o2 = t2.getParameter(t2.MAX_UNIFORM_BUFFER_BINDINGS);
  function l2(t3, e3, n3, i3) {
    const r3 = t3.value, s3 = e3 + "_" + n3;
    if (void 0 === i3[s3]) return i3[s3] = "number" == typeof r3 || "boolean" == typeof r3 ? r3 : r3.clone(), true;
    {
      const t4 = i3[s3];
      if ("number" == typeof r3 || "boolean" == typeof r3) {
        if (t4 !== r3) return i3[s3] = r3, true;
      } else if (false === t4.equals(r3)) return t4.copy(r3), true;
    }
    return false;
  }
  function c2(t3) {
    const e3 = { boundary: 0, storage: 0 };
    return "number" == typeof t3 || "boolean" == typeof t3 ? (e3.boundary = 4, e3.storage = 4) : t3.isVector2 ? (e3.boundary = 8, e3.storage = 8) : t3.isVector3 || t3.isColor ? (e3.boundary = 16, e3.storage = 12) : t3.isVector4 ? (e3.boundary = 16, e3.storage = 16) : t3.isMatrix3 ? (e3.boundary = 48, e3.storage = 48) : t3.isMatrix4 ? (e3.boundary = 64, e3.storage = 64) : t3.isTexture ? console.warn("THREE.WebGLRenderer: Texture samplers can not be part of an uniforms group.") : console.warn("THREE.WebGLRenderer: Unsupported uniform value type.", t3), e3;
  }
  function h2(e3) {
    const n3 = e3.target;
    n3.removeEventListener("dispose", h2);
    const i3 = a2.indexOf(n3.__bindingPointIndex);
    a2.splice(i3, 1), t2.deleteBuffer(r2[n3.id]), delete r2[n3.id], delete s2[n3.id];
  }
  return { bind: function(t3, e3) {
    const n3 = e3.program;
    i2.uniformBlockBinding(t3, n3);
  }, update: function(n3, u2) {
    let d2 = r2[n3.id];
    void 0 === d2 && (!function(t3) {
      const e3 = t3.uniforms;
      let n4 = 0;
      const i3 = 16;
      for (let t4 = 0, r4 = e3.length; t4 < r4; t4++) {
        const r5 = Array.isArray(e3[t4]) ? e3[t4] : [e3[t4]];
        for (let t5 = 0, e4 = r5.length; t5 < e4; t5++) {
          const e5 = r5[t5], s3 = Array.isArray(e5.value) ? e5.value : [e5.value];
          for (let t6 = 0, r6 = s3.length; t6 < r6; t6++) {
            const r7 = c2(s3[t6]), a3 = n4 % i3, o3 = a3 % r7.boundary, l3 = a3 + o3;
            n4 += o3, 0 !== l3 && i3 - l3 < r7.storage && (n4 += i3 - l3), e5.__data = new Float32Array(r7.storage / Float32Array.BYTES_PER_ELEMENT), e5.__offset = n4, n4 += r7.storage;
          }
        }
      }
      const r3 = n4 % i3;
      r3 > 0 && (n4 += i3 - r3);
      t3.__size = n4, t3.__cache = {};
    }(n3), d2 = function(e3) {
      const n4 = function() {
        for (let t3 = 0; t3 < o2; t3++) if (-1 === a2.indexOf(t3)) return a2.push(t3), t3;
        return console.error("THREE.WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."), 0;
      }();
      e3.__bindingPointIndex = n4;
      const i3 = t2.createBuffer(), r3 = e3.__size, s3 = e3.usage;
      return t2.bindBuffer(t2.UNIFORM_BUFFER, i3), t2.bufferData(t2.UNIFORM_BUFFER, r3, s3), t2.bindBuffer(t2.UNIFORM_BUFFER, null), t2.bindBufferBase(t2.UNIFORM_BUFFER, n4, i3), i3;
    }(n3), r2[n3.id] = d2, n3.addEventListener("dispose", h2));
    const p2 = u2.program;
    i2.updateUBOMapping(n3, p2);
    const m2 = e2.render.frame;
    s2[n3.id] !== m2 && (!function(e3) {
      const n4 = r2[e3.id], i3 = e3.uniforms, s3 = e3.__cache;
      t2.bindBuffer(t2.UNIFORM_BUFFER, n4);
      for (let e4 = 0, n5 = i3.length; e4 < n5; e4++) {
        const n6 = Array.isArray(i3[e4]) ? i3[e4] : [i3[e4]];
        for (let i4 = 0, r3 = n6.length; i4 < r3; i4++) {
          const r4 = n6[i4];
          if (true === l2(r4, e4, i4, s3)) {
            const e5 = r4.__offset, n7 = Array.isArray(r4.value) ? r4.value : [r4.value];
            let i5 = 0;
            for (let s4 = 0; s4 < n7.length; s4++) {
              const a3 = n7[s4], o3 = c2(a3);
              "number" == typeof a3 || "boolean" == typeof a3 ? (r4.__data[0] = a3, t2.bufferSubData(t2.UNIFORM_BUFFER, e5 + i5, r4.__data)) : a3.isMatrix3 ? (r4.__data[0] = a3.elements[0], r4.__data[1] = a3.elements[1], r4.__data[2] = a3.elements[2], r4.__data[3] = 0, r4.__data[4] = a3.elements[3], r4.__data[5] = a3.elements[4], r4.__data[6] = a3.elements[5], r4.__data[7] = 0, r4.__data[8] = a3.elements[6], r4.__data[9] = a3.elements[7], r4.__data[10] = a3.elements[8], r4.__data[11] = 0) : (a3.toArray(r4.__data, i5), i5 += o3.storage / Float32Array.BYTES_PER_ELEMENT);
            }
            t2.bufferSubData(t2.UNIFORM_BUFFER, e5, r4.__data);
          }
        }
      }
      t2.bindBuffer(t2.UNIFORM_BUFFER, null);
    }(n3), s2[n3.id] = m2);
  }, dispose: function() {
    for (const e3 in r2) t2.deleteBuffer(r2[e3]);
    a2 = [], r2 = {}, s2 = {};
  } };
}
var ec = class {
  constructor(e2 = {}) {
    const { canvas: n2 = ii(), context: i2 = null, depth: r2 = true, stencil: s2 = false, alpha: a2 = false, antialias: o2 = false, premultipliedAlpha: l2 = true, preserveDrawingBuffer: c2 = false, powerPreference: h2 = "default", failIfMajorPerformanceCaveat: u2 = false, reverseDepthBuffer: d2 = false } = e2;
    let p2;
    if (this.isWebGLRenderer = true, null !== i2) {
      if ("undefined" != typeof WebGLRenderingContext && i2 instanceof WebGLRenderingContext) throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");
      p2 = i2.getContextAttributes().alpha;
    } else p2 = a2;
    const m2 = new Uint32Array(4), f2 = new Int32Array(4);
    let g2 = null, v2 = null;
    const _2 = [], x2 = [];
    this.domElement = n2, this.debug = { checkShaderErrors: true, onShaderError: null }, this.autoClear = true, this.autoClearColor = true, this.autoClearDepth = true, this.autoClearStencil = true, this.sortObjects = true, this.clippingPlanes = [], this.localClippingEnabled = false, this._outputColorSpace = Je, this.toneMapping = 0, this.toneMappingExposure = 1;
    const y2 = this;
    let M2 = false, S2 = 0, b2 = 0, T2 = null, w2 = -1, E2 = null;
    const A2 = new Mi(), R2 = new Mi();
    let C2 = null;
    const I2 = new Kr(0);
    let P2 = 0, L2 = n2.width, U2 = n2.height, D2 = 1, N2 = null, O2 = null;
    const F2 = new Mi(0, 0, L2, U2), B2 = new Mi(0, 0, L2, U2);
    let z2 = false;
    const k2 = new oa();
    let V2 = false, H2 = false;
    const G2 = new sr(), W2 = new sr(), X2 = new Ci(), j2 = new Mi(), q2 = { background: null, fog: null, environment: null, overrideMaterial: null, isScene: true };
    let Y2 = false;
    function Z2() {
      return null === T2 ? D2 : 1;
    }
    let J2, K2, $2, Q2, tt2, et2, nt2, it2, rt2, st2, at2, ot2, lt2, ct2, ht2, ut2, dt2, pt2, mt2, ft2, gt2, vt2, _t2, xt2, yt2 = i2;
    function Mt2(t2, e3) {
      return n2.getContext(t2, e3);
    }
    try {
      const e3 = { alpha: true, depth: r2, stencil: s2, antialias: o2, premultipliedAlpha: l2, preserveDrawingBuffer: c2, powerPreference: h2, failIfMajorPerformanceCaveat: u2 };
      if ("setAttribute" in n2 && n2.setAttribute("data-engine", `three.js r${t}`), n2.addEventListener("webglcontextlost", wt2, false), n2.addEventListener("webglcontextrestored", At2, false), n2.addEventListener("webglcontextcreationerror", Rt2, false), null === yt2) {
        const t2 = "webgl2";
        if (yt2 = Mt2(t2, e3), null === yt2) throw Mt2(t2) ? new Error("Error creating WebGL context with your selected attributes.") : new Error("Error creating WebGL context.");
      }
    } catch (t2) {
      throw console.error("THREE.WebGLRenderer: " + t2.message), t2;
    }
    function St2() {
      J2 = new Ha(yt2), J2.init(), vt2 = new Wl(yt2, J2), K2 = new ya(yt2, J2, e2, vt2), $2 = new kl(yt2, J2), K2.reverseDepthBuffer && d2 && $2.buffers.depth.setReversed(true), Q2 = new Xa(yt2), tt2 = new wl(), et2 = new Gl(yt2, J2, $2, tt2, K2, vt2, Q2), nt2 = new Sa(y2), it2 = new Va(y2), rt2 = new ca(yt2), _t2 = new _a(yt2, rt2), st2 = new Ga(yt2, rt2, Q2, _t2), at2 = new qa(yt2, st2, rt2, Q2), mt2 = new ja(yt2, K2, et2), ut2 = new Ma(tt2), ot2 = new Tl(y2, nt2, it2, J2, K2, _t2, ut2), lt2 = new Ql(y2, tt2), ct2 = new Cl(), ht2 = new Nl(J2), pt2 = new va(y2, nt2, it2, $2, at2, p2, l2), dt2 = new Bl(y2, at2, K2), xt2 = new tc(yt2, Q2, K2, $2), ft2 = new xa(yt2, J2, Q2), gt2 = new Wa(yt2, J2, Q2), Q2.programs = ot2.programs, y2.capabilities = K2, y2.extensions = J2, y2.properties = tt2, y2.renderLists = ct2, y2.shadowMap = dt2, y2.state = $2, y2.info = Q2;
    }
    St2();
    const bt2 = new Jl(y2, yt2);
    function wt2(t2) {
      t2.preventDefault(), console.log("THREE.WebGLRenderer: Context Lost."), M2 = true;
    }
    function At2() {
      console.log("THREE.WebGLRenderer: Context Restored."), M2 = false;
      const t2 = Q2.autoReset, e3 = dt2.enabled, n3 = dt2.autoUpdate, i3 = dt2.needsUpdate, r3 = dt2.type;
      St2(), Q2.autoReset = t2, dt2.enabled = e3, dt2.autoUpdate = n3, dt2.needsUpdate = i3, dt2.type = r3;
    }
    function Rt2(t2) {
      console.error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: ", t2.statusMessage);
    }
    function It2(t2) {
      const e3 = t2.target;
      e3.removeEventListener("dispose", It2), function(t3) {
        (function(t4) {
          const e4 = tt2.get(t4).programs;
          void 0 !== e4 && (e4.forEach(function(t5) {
            ot2.releaseProgram(t5);
          }), t4.isShaderMaterial && ot2.releaseShaderCache(t4));
        })(t3), tt2.remove(t3);
      }(e3);
    }
    function Lt2(t2, e3, n3) {
      true === t2.transparent && 2 === t2.side && false === t2.forceSinglePass ? (t2.side = 1, t2.needsUpdate = true, qt2(t2, e3, n3), t2.side = 0, t2.needsUpdate = true, qt2(t2, e3, n3), t2.side = 2) : qt2(t2, e3, n3);
    }
    this.xr = bt2, this.getContext = function() {
      return yt2;
    }, this.getContextAttributes = function() {
      return yt2.getContextAttributes();
    }, this.forceContextLoss = function() {
      const t2 = J2.get("WEBGL_lose_context");
      t2 && t2.loseContext();
    }, this.forceContextRestore = function() {
      const t2 = J2.get("WEBGL_lose_context");
      t2 && t2.restoreContext();
    }, this.getPixelRatio = function() {
      return D2;
    }, this.setPixelRatio = function(t2) {
      void 0 !== t2 && (D2 = t2, this.setSize(L2, U2, false));
    }, this.getSize = function(t2) {
      return t2.set(L2, U2);
    }, this.setSize = function(t2, e3, i3 = true) {
      bt2.isPresenting ? console.warn("THREE.WebGLRenderer: Can't change size while VR device is presenting.") : (L2 = t2, U2 = e3, n2.width = Math.floor(t2 * D2), n2.height = Math.floor(e3 * D2), true === i3 && (n2.style.width = t2 + "px", n2.style.height = e3 + "px"), this.setViewport(0, 0, t2, e3));
    }, this.getDrawingBufferSize = function(t2) {
      return t2.set(L2 * D2, U2 * D2).floor();
    }, this.setDrawingBufferSize = function(t2, e3, i3) {
      L2 = t2, U2 = e3, D2 = i3, n2.width = Math.floor(t2 * i3), n2.height = Math.floor(e3 * i3), this.setViewport(0, 0, t2, e3);
    }, this.getCurrentViewport = function(t2) {
      return t2.copy(A2);
    }, this.getViewport = function(t2) {
      return t2.copy(F2);
    }, this.setViewport = function(t2, e3, n3, i3) {
      t2.isVector4 ? F2.set(t2.x, t2.y, t2.z, t2.w) : F2.set(t2, e3, n3, i3), $2.viewport(A2.copy(F2).multiplyScalar(D2).round());
    }, this.getScissor = function(t2) {
      return t2.copy(B2);
    }, this.setScissor = function(t2, e3, n3, i3) {
      t2.isVector4 ? B2.set(t2.x, t2.y, t2.z, t2.w) : B2.set(t2, e3, n3, i3), $2.scissor(R2.copy(B2).multiplyScalar(D2).round());
    }, this.getScissorTest = function() {
      return z2;
    }, this.setScissorTest = function(t2) {
      $2.setScissorTest(z2 = t2);
    }, this.setOpaqueSort = function(t2) {
      N2 = t2;
    }, this.setTransparentSort = function(t2) {
      O2 = t2;
    }, this.getClearColor = function(t2) {
      return t2.copy(pt2.getClearColor());
    }, this.setClearColor = function() {
      pt2.setClearColor.apply(pt2, arguments);
    }, this.getClearAlpha = function() {
      return pt2.getClearAlpha();
    }, this.setClearAlpha = function() {
      pt2.setClearAlpha.apply(pt2, arguments);
    }, this.clear = function(t2 = true, e3 = true, n3 = true) {
      let i3 = 0;
      if (t2) {
        let t3 = false;
        if (null !== T2) {
          const e4 = T2.texture.format;
          t3 = e4 === Jt || e4 === Yt || e4 === jt;
        }
        if (t3) {
          const t4 = T2.texture.type, e4 = t4 === Et || t4 === Pt || t4 === Ct || t4 === Ot || t4 === Dt || t4 === Nt, n4 = pt2.getClearColor(), i4 = pt2.getClearAlpha(), r3 = n4.r, s3 = n4.g, a3 = n4.b;
          e4 ? (m2[0] = r3, m2[1] = s3, m2[2] = a3, m2[3] = i4, yt2.clearBufferuiv(yt2.COLOR, 0, m2)) : (f2[0] = r3, f2[1] = s3, f2[2] = a3, f2[3] = i4, yt2.clearBufferiv(yt2.COLOR, 0, f2));
        } else i3 |= yt2.COLOR_BUFFER_BIT;
      }
      e3 && (i3 |= yt2.DEPTH_BUFFER_BIT), n3 && (i3 |= yt2.STENCIL_BUFFER_BIT, this.state.buffers.stencil.setMask(4294967295)), yt2.clear(i3);
    }, this.clearColor = function() {
      this.clear(true, false, false);
    }, this.clearDepth = function() {
      this.clear(false, true, false);
    }, this.clearStencil = function() {
      this.clear(false, false, true);
    }, this.dispose = function() {
      n2.removeEventListener("webglcontextlost", wt2, false), n2.removeEventListener("webglcontextrestored", At2, false), n2.removeEventListener("webglcontextcreationerror", Rt2, false), ct2.dispose(), ht2.dispose(), tt2.dispose(), nt2.dispose(), it2.dispose(), at2.dispose(), _t2.dispose(), xt2.dispose(), ot2.dispose(), bt2.dispose(), bt2.removeEventListener("sessionstart", Bt2), bt2.removeEventListener("sessionend", zt2), kt2.stop();
    }, this.renderBufferDirect = function(t2, e3, n3, i3, r3, s3) {
      null === e3 && (e3 = q2);
      const a3 = r3.isMesh && r3.matrixWorld.determinant() < 0, o3 = function(t3, e4, n4, i4, r4) {
        true !== e4.isScene && (e4 = q2);
        et2.resetTextureUnits();
        const s4 = e4.fog, a4 = i4.isMeshStandardMaterial ? e4.environment : null, o4 = null === T2 ? y2.outputColorSpace : true === T2.isXRRenderTarget ? T2.texture.colorSpace : Ke, l4 = (i4.isMeshStandardMaterial ? it2 : nt2).get(i4.envMap || a4), c4 = true === i4.vertexColors && !!n4.attributes.color && 4 === n4.attributes.color.itemSize, h4 = !!n4.attributes.tangent && (!!i4.normalMap || i4.anisotropy > 0), u4 = !!n4.morphAttributes.position, d4 = !!n4.morphAttributes.normal, p4 = !!n4.morphAttributes.color;
        let m4 = 0;
        i4.toneMapped && (null !== T2 && true !== T2.isXRRenderTarget || (m4 = y2.toneMapping));
        const f4 = n4.morphAttributes.position || n4.morphAttributes.normal || n4.morphAttributes.color, g4 = void 0 !== f4 ? f4.length : 0, _3 = tt2.get(i4), x3 = v2.state.lights;
        if (true === V2 && (true === H2 || t3 !== E2)) {
          const e5 = t3 === E2 && i4.id === w2;
          ut2.setState(i4, t3, e5);
        }
        let M3 = false;
        i4.version === _3.__version ? _3.needsLights && _3.lightsStateVersion !== x3.state.version || _3.outputColorSpace !== o4 || r4.isBatchedMesh && false === _3.batching ? M3 = true : r4.isBatchedMesh || true !== _3.batching ? r4.isBatchedMesh && true === _3.batchingColor && null === r4.colorTexture || r4.isBatchedMesh && false === _3.batchingColor && null !== r4.colorTexture || r4.isInstancedMesh && false === _3.instancing ? M3 = true : r4.isInstancedMesh || true !== _3.instancing ? r4.isSkinnedMesh && false === _3.skinning ? M3 = true : r4.isSkinnedMesh || true !== _3.skinning ? r4.isInstancedMesh && true === _3.instancingColor && null === r4.instanceColor || r4.isInstancedMesh && false === _3.instancingColor && null !== r4.instanceColor || r4.isInstancedMesh && true === _3.instancingMorph && null === r4.morphTexture || r4.isInstancedMesh && false === _3.instancingMorph && null !== r4.morphTexture || _3.envMap !== l4 || true === i4.fog && _3.fog !== s4 ? M3 = true : void 0 === _3.numClippingPlanes || _3.numClippingPlanes === ut2.numPlanes && _3.numIntersection === ut2.numIntersection ? (_3.vertexAlphas !== c4 || _3.vertexTangents !== h4 || _3.morphTargets !== u4 || _3.morphNormals !== d4 || _3.morphColors !== p4 || _3.toneMapping !== m4 || _3.morphTargetsCount !== g4) && (M3 = true) : M3 = true : M3 = true : M3 = true : M3 = true : (M3 = true, _3.__version = i4.version);
        let S3 = _3.currentProgram;
        true === M3 && (S3 = qt2(i4, e4, r4));
        let b3 = false, A3 = false, R3 = false;
        const C3 = S3.getUniforms(), I3 = _3.uniforms;
        $2.useProgram(S3.program) && (b3 = true, A3 = true, R3 = true);
        i4.id !== w2 && (w2 = i4.id, A3 = true);
        if (b3 || E2 !== t3) {
          $2.buffers.depth.getReversed() ? (G2.copy(t3.projectionMatrix), function(t4) {
            const e6 = t4.elements;
            e6[2] = 0.5 * e6[2] + 0.5 * e6[3], e6[6] = 0.5 * e6[6] + 0.5 * e6[7], e6[10] = 0.5 * e6[10] + 0.5 * e6[11], e6[14] = 0.5 * e6[14] + 0.5 * e6[15];
          }(G2), function(t4) {
            const e6 = t4.elements;
            -1 === e6[11] ? (e6[10] = -e6[10] - 1, e6[14] = -e6[14]) : (e6[10] = -e6[10], e6[14] = 1 - e6[14]);
          }(G2), C3.setValue(yt2, "projectionMatrix", G2)) : C3.setValue(yt2, "projectionMatrix", t3.projectionMatrix), C3.setValue(yt2, "viewMatrix", t3.matrixWorldInverse);
          const e5 = C3.map.cameraPosition;
          void 0 !== e5 && e5.setValue(yt2, X2.setFromMatrixPosition(t3.matrixWorld)), K2.logarithmicDepthBuffer && C3.setValue(yt2, "logDepthBufFC", 2 / (Math.log(t3.far + 1) / Math.LN2)), (i4.isMeshPhongMaterial || i4.isMeshToonMaterial || i4.isMeshLambertMaterial || i4.isMeshBasicMaterial || i4.isMeshStandardMaterial || i4.isShaderMaterial) && C3.setValue(yt2, "isOrthographic", true === t3.isOrthographicCamera), E2 !== t3 && (E2 = t3, A3 = true, R3 = true);
        }
        if (r4.isSkinnedMesh) {
          C3.setOptional(yt2, r4, "bindMatrix"), C3.setOptional(yt2, r4, "bindMatrixInverse");
          const t4 = r4.skeleton;
          t4 && (null === t4.boneTexture && t4.computeBoneTexture(), C3.setValue(yt2, "boneTexture", t4.boneTexture, et2));
        }
        r4.isBatchedMesh && (C3.setOptional(yt2, r4, "batchingTexture"), C3.setValue(yt2, "batchingTexture", r4._matricesTexture, et2), C3.setOptional(yt2, r4, "batchingIdTexture"), C3.setValue(yt2, "batchingIdTexture", r4._indirectTexture, et2), C3.setOptional(yt2, r4, "batchingColorTexture"), null !== r4._colorsTexture && C3.setValue(yt2, "batchingColorTexture", r4._colorsTexture, et2));
        const P3 = n4.morphAttributes;
        void 0 === P3.position && void 0 === P3.normal && void 0 === P3.color || mt2.update(r4, n4, S3);
        (A3 || _3.receiveShadow !== r4.receiveShadow) && (_3.receiveShadow = r4.receiveShadow, C3.setValue(yt2, "receiveShadow", r4.receiveShadow));
        i4.isMeshGouraudMaterial && null !== i4.envMap && (I3.envMap.value = l4, I3.flipEnvMap.value = l4.isCubeTexture && false === l4.isRenderTargetTexture ? -1 : 1);
        i4.isMeshStandardMaterial && null === i4.envMap && null !== e4.environment && (I3.envMapIntensity.value = e4.environmentIntensity);
        A3 && (C3.setValue(yt2, "toneMappingExposure", y2.toneMappingExposure), _3.needsLights && (N3 = R3, (L3 = I3).ambientLightColor.needsUpdate = N3, L3.lightProbe.needsUpdate = N3, L3.directionalLights.needsUpdate = N3, L3.directionalLightShadows.needsUpdate = N3, L3.pointLights.needsUpdate = N3, L3.pointLightShadows.needsUpdate = N3, L3.spotLights.needsUpdate = N3, L3.spotLightShadows.needsUpdate = N3, L3.rectAreaLights.needsUpdate = N3, L3.hemisphereLights.needsUpdate = N3), s4 && true === i4.fog && lt2.refreshFogUniforms(I3, s4), lt2.refreshMaterialUniforms(I3, i4, D2, U2, v2.state.transmissionRenderTarget[t3.id]), tl.upload(yt2, Zt2(_3), I3, et2));
        var L3, N3;
        i4.isShaderMaterial && true === i4.uniformsNeedUpdate && (tl.upload(yt2, Zt2(_3), I3, et2), i4.uniformsNeedUpdate = false);
        i4.isSpriteMaterial && C3.setValue(yt2, "center", r4.center);
        if (C3.setValue(yt2, "modelViewMatrix", r4.modelViewMatrix), C3.setValue(yt2, "normalMatrix", r4.normalMatrix), C3.setValue(yt2, "modelMatrix", r4.matrixWorld), i4.isShaderMaterial || i4.isRawShaderMaterial) {
          const t4 = i4.uniformsGroups;
          for (let e5 = 0, n5 = t4.length; e5 < n5; e5++) {
            const n6 = t4[e5];
            xt2.update(n6, S3), xt2.bind(n6, S3);
          }
        }
        return S3;
      }(t2, e3, n3, i3, r3);
      $2.setMaterial(i3, a3);
      let l3 = n3.index, c3 = 1;
      if (true === i3.wireframe) {
        if (l3 = st2.getWireframeAttribute(n3), void 0 === l3) return;
        c3 = 2;
      }
      const h3 = n3.drawRange, u3 = n3.attributes.position;
      let d3 = h3.start * c3, p3 = (h3.start + h3.count) * c3;
      null !== s3 && (d3 = Math.max(d3, s3.start * c3), p3 = Math.min(p3, (s3.start + s3.count) * c3)), null !== l3 ? (d3 = Math.max(d3, 0), p3 = Math.min(p3, l3.count)) : null != u3 && (d3 = Math.max(d3, 0), p3 = Math.min(p3, u3.count));
      const m3 = p3 - d3;
      if (m3 < 0 || m3 === 1 / 0) return;
      let f3;
      _t2.setup(r3, i3, o3, n3, l3);
      let g3 = ft2;
      if (null !== l3 && (f3 = rt2.get(l3), g3 = gt2, g3.setIndex(f3)), r3.isMesh) true === i3.wireframe ? ($2.setLineWidth(i3.wireframeLinewidth * Z2()), g3.setMode(yt2.LINES)) : g3.setMode(yt2.TRIANGLES);
      else if (r3.isLine) {
        let t3 = i3.linewidth;
        void 0 === t3 && (t3 = 1), $2.setLineWidth(t3 * Z2()), r3.isLineSegments ? g3.setMode(yt2.LINES) : r3.isLineLoop ? g3.setMode(yt2.LINE_LOOP) : g3.setMode(yt2.LINE_STRIP);
      } else r3.isPoints ? g3.setMode(yt2.POINTS) : r3.isSprite && g3.setMode(yt2.TRIANGLES);
      if (r3.isBatchedMesh) if (null !== r3._multiDrawInstances) g3.renderMultiDrawInstances(r3._multiDrawStarts, r3._multiDrawCounts, r3._multiDrawCount, r3._multiDrawInstances);
      else if (J2.get("WEBGL_multi_draw")) g3.renderMultiDraw(r3._multiDrawStarts, r3._multiDrawCounts, r3._multiDrawCount);
      else {
        const t3 = r3._multiDrawStarts, e4 = r3._multiDrawCounts, n4 = r3._multiDrawCount, s4 = l3 ? rt2.get(l3).bytesPerElement : 1, a4 = tt2.get(i3).currentProgram.getUniforms();
        for (let i4 = 0; i4 < n4; i4++) a4.setValue(yt2, "_gl_DrawID", i4), g3.render(t3[i4] / s4, e4[i4]);
      }
      else if (r3.isInstancedMesh) g3.renderInstances(d3, m3, r3.count);
      else if (n3.isInstancedBufferGeometry) {
        const t3 = void 0 !== n3._maxInstanceCount ? n3._maxInstanceCount : 1 / 0, e4 = Math.min(n3.instanceCount, t3);
        g3.renderInstances(d3, m3, e4);
      } else g3.render(d3, m3);
    }, this.compile = function(t2, e3, n3 = null) {
      null === n3 && (n3 = t2), v2 = ht2.get(n3), v2.init(e3), x2.push(v2), n3.traverseVisible(function(t3) {
        t3.isLight && t3.layers.test(e3.layers) && (v2.pushLight(t3), t3.castShadow && v2.pushShadow(t3));
      }), t2 !== n3 && t2.traverseVisible(function(t3) {
        t3.isLight && t3.layers.test(e3.layers) && (v2.pushLight(t3), t3.castShadow && v2.pushShadow(t3));
      }), v2.setupLights();
      const i3 = /* @__PURE__ */ new Set();
      return t2.traverse(function(t3) {
        if (!(t3.isMesh || t3.isPoints || t3.isLine || t3.isSprite)) return;
        const e4 = t3.material;
        if (e4) if (Array.isArray(e4)) for (let r3 = 0; r3 < e4.length; r3++) {
          const s3 = e4[r3];
          Lt2(s3, n3, t3), i3.add(s3);
        }
        else Lt2(e4, n3, t3), i3.add(e4);
      }), x2.pop(), v2 = null, i3;
    }, this.compileAsync = function(t2, e3, n3 = null) {
      const i3 = this.compile(t2, e3, n3);
      return new Promise((e4) => {
        function n4() {
          i3.forEach(function(t3) {
            tt2.get(t3).currentProgram.isReady() && i3.delete(t3);
          }), 0 !== i3.size ? setTimeout(n4, 10) : e4(t2);
        }
        null !== J2.get("KHR_parallel_shader_compile") ? n4() : setTimeout(n4, 10);
      });
    };
    let Ft2 = null;
    function Bt2() {
      kt2.stop();
    }
    function zt2() {
      kt2.start();
    }
    const kt2 = new la();
    function Vt2(t2, e3, n3, i3) {
      if (false === t2.visible) return;
      if (t2.layers.test(e3.layers)) {
        if (t2.isGroup) n3 = t2.renderOrder;
        else if (t2.isLOD) true === t2.autoUpdate && t2.update(e3);
        else if (t2.isLight) v2.pushLight(t2), t2.castShadow && v2.pushShadow(t2);
        else if (t2.isSprite) {
          if (!t2.frustumCulled || k2.intersectsSprite(t2)) {
            i3 && j2.setFromMatrixPosition(t2.matrixWorld).applyMatrix4(W2);
            const e4 = at2.update(t2), r4 = t2.material;
            r4.visible && g2.push(t2, e4, r4, n3, j2.z, null);
          }
        } else if ((t2.isMesh || t2.isLine || t2.isPoints) && (!t2.frustumCulled || k2.intersectsObject(t2))) {
          const e4 = at2.update(t2), r4 = t2.material;
          if (i3 && (void 0 !== t2.boundingSphere ? (null === t2.boundingSphere && t2.computeBoundingSphere(), j2.copy(t2.boundingSphere.center)) : (null === e4.boundingSphere && e4.computeBoundingSphere(), j2.copy(e4.boundingSphere.center)), j2.applyMatrix4(t2.matrixWorld).applyMatrix4(W2)), Array.isArray(r4)) {
            const i4 = e4.groups;
            for (let s3 = 0, a3 = i4.length; s3 < a3; s3++) {
              const a4 = i4[s3], o3 = r4[a4.materialIndex];
              o3 && o3.visible && g2.push(t2, e4, o3, n3, j2.z, a4);
            }
          } else r4.visible && g2.push(t2, e4, r4, n3, j2.z, null);
        }
      }
      const r3 = t2.children;
      for (let t3 = 0, s3 = r3.length; t3 < s3; t3++) Vt2(r3[t3], e3, n3, i3);
    }
    function Ht2(t2, e3, n3, i3) {
      const r3 = t2.opaque, s3 = t2.transmissive, a3 = t2.transparent;
      v2.setupLightsView(n3), true === V2 && ut2.setGlobalState(y2.clippingPlanes, n3), i3 && $2.viewport(A2.copy(i3)), r3.length > 0 && Wt2(r3, e3, n3), s3.length > 0 && Wt2(s3, e3, n3), a3.length > 0 && Wt2(a3, e3, n3), $2.buffers.depth.setTest(true), $2.buffers.depth.setMask(true), $2.buffers.color.setMask(true), $2.setPolygonOffset(false);
    }
    function Gt2(t2, e3, n3, i3) {
      if (null !== (true === n3.isScene ? n3.overrideMaterial : null)) return;
      void 0 === v2.state.transmissionRenderTarget[i3.id] && (v2.state.transmissionRenderTarget[i3.id] = new bi(1, 1, { generateMipmaps: true, type: J2.has("EXT_color_buffer_half_float") || J2.has("EXT_color_buffer_float") ? Ut : Et, minFilter: Tt, samples: 4, stencilBuffer: s2, resolveDepthBuffer: false, resolveStencilBuffer: false, colorSpace: ai.workingColorSpace }));
      const r3 = v2.state.transmissionRenderTarget[i3.id], a3 = i3.viewport || A2;
      r3.setSize(a3.z, a3.w);
      const o3 = y2.getRenderTarget();
      y2.setRenderTarget(r3), y2.getClearColor(I2), P2 = y2.getClearAlpha(), P2 < 1 && y2.setClearColor(16777215, 0.5), y2.clear(), Y2 && pt2.render(n3);
      const l3 = y2.toneMapping;
      y2.toneMapping = 0;
      const c3 = i3.viewport;
      if (void 0 !== i3.viewport && (i3.viewport = void 0), v2.setupLightsView(i3), true === V2 && ut2.setGlobalState(y2.clippingPlanes, i3), Wt2(t2, n3, i3), et2.updateMultisampleRenderTarget(r3), et2.updateRenderTargetMipmap(r3), false === J2.has("WEBGL_multisampled_render_to_texture")) {
        let t3 = false;
        for (let r4 = 0, s3 = e3.length; r4 < s3; r4++) {
          const s4 = e3[r4], a4 = s4.object, o4 = s4.geometry, l4 = s4.material, c4 = s4.group;
          if (2 === l4.side && a4.layers.test(i3.layers)) {
            const e4 = l4.side;
            l4.side = 1, l4.needsUpdate = true, Xt2(a4, n3, i3, o4, l4, c4), l4.side = e4, l4.needsUpdate = true, t3 = true;
          }
        }
        true === t3 && (et2.updateMultisampleRenderTarget(r3), et2.updateRenderTargetMipmap(r3));
      }
      y2.setRenderTarget(o3), y2.setClearColor(I2, P2), void 0 !== c3 && (i3.viewport = c3), y2.toneMapping = l3;
    }
    function Wt2(t2, e3, n3) {
      const i3 = true === e3.isScene ? e3.overrideMaterial : null;
      for (let r3 = 0, s3 = t2.length; r3 < s3; r3++) {
        const s4 = t2[r3], a3 = s4.object, o3 = s4.geometry, l3 = null === i3 ? s4.material : i3, c3 = s4.group;
        a3.layers.test(n3.layers) && Xt2(a3, e3, n3, o3, l3, c3);
      }
    }
    function Xt2(t2, e3, n3, i3, r3, s3) {
      t2.onBeforeRender(y2, e3, n3, i3, r3, s3), t2.modelViewMatrix.multiplyMatrices(n3.matrixWorldInverse, t2.matrixWorld), t2.normalMatrix.getNormalMatrix(t2.modelViewMatrix), r3.onBeforeRender(y2, e3, n3, i3, t2, s3), true === r3.transparent && 2 === r3.side && false === r3.forceSinglePass ? (r3.side = 1, r3.needsUpdate = true, y2.renderBufferDirect(n3, e3, i3, r3, t2, s3), r3.side = 0, r3.needsUpdate = true, y2.renderBufferDirect(n3, e3, i3, r3, t2, s3), r3.side = 2) : y2.renderBufferDirect(n3, e3, i3, r3, t2, s3), t2.onAfterRender(y2, e3, n3, i3, r3, s3);
    }
    function qt2(t2, e3, n3) {
      true !== e3.isScene && (e3 = q2);
      const i3 = tt2.get(t2), r3 = v2.state.lights, s3 = v2.state.shadowsArray, a3 = r3.state.version, o3 = ot2.getParameters(t2, r3.state, s3, e3, n3), l3 = ot2.getProgramCacheKey(o3);
      let c3 = i3.programs;
      i3.environment = t2.isMeshStandardMaterial ? e3.environment : null, i3.fog = e3.fog, i3.envMap = (t2.isMeshStandardMaterial ? it2 : nt2).get(t2.envMap || i3.environment), i3.envMapRotation = null !== i3.environment && null === t2.envMap ? e3.environmentRotation : t2.envMapRotation, void 0 === c3 && (t2.addEventListener("dispose", It2), c3 = /* @__PURE__ */ new Map(), i3.programs = c3);
      let h3 = c3.get(l3);
      if (void 0 !== h3) {
        if (i3.currentProgram === h3 && i3.lightsStateVersion === a3) return Kt2(t2, o3), h3;
      } else o3.uniforms = ot2.getUniforms(t2), t2.onBeforeCompile(o3, y2), h3 = ot2.acquireProgram(o3, l3), c3.set(l3, h3), i3.uniforms = o3.uniforms;
      const u3 = i3.uniforms;
      return (t2.isShaderMaterial || t2.isRawShaderMaterial) && true !== t2.clipping || (u3.clippingPlanes = ut2.uniform), Kt2(t2, o3), i3.needsLights = function(t3) {
        return t3.isMeshLambertMaterial || t3.isMeshToonMaterial || t3.isMeshPhongMaterial || t3.isMeshStandardMaterial || t3.isShadowMaterial || t3.isShaderMaterial && true === t3.lights;
      }(t2), i3.lightsStateVersion = a3, i3.needsLights && (u3.ambientLightColor.value = r3.state.ambient, u3.lightProbe.value = r3.state.probe, u3.directionalLights.value = r3.state.directional, u3.directionalLightShadows.value = r3.state.directionalShadow, u3.spotLights.value = r3.state.spot, u3.spotLightShadows.value = r3.state.spotShadow, u3.rectAreaLights.value = r3.state.rectArea, u3.ltc_1.value = r3.state.rectAreaLTC1, u3.ltc_2.value = r3.state.rectAreaLTC2, u3.pointLights.value = r3.state.point, u3.pointLightShadows.value = r3.state.pointShadow, u3.hemisphereLights.value = r3.state.hemi, u3.directionalShadowMap.value = r3.state.directionalShadowMap, u3.directionalShadowMatrix.value = r3.state.directionalShadowMatrix, u3.spotShadowMap.value = r3.state.spotShadowMap, u3.spotLightMatrix.value = r3.state.spotLightMatrix, u3.spotLightMap.value = r3.state.spotLightMap, u3.pointShadowMap.value = r3.state.pointShadowMap, u3.pointShadowMatrix.value = r3.state.pointShadowMatrix), i3.currentProgram = h3, i3.uniformsList = null, h3;
    }
    function Zt2(t2) {
      if (null === t2.uniformsList) {
        const e3 = t2.currentProgram.getUniforms();
        t2.uniformsList = tl.seqWithValue(e3.seq, t2.uniforms);
      }
      return t2.uniformsList;
    }
    function Kt2(t2, e3) {
      const n3 = tt2.get(t2);
      n3.outputColorSpace = e3.outputColorSpace, n3.batching = e3.batching, n3.batchingColor = e3.batchingColor, n3.instancing = e3.instancing, n3.instancingColor = e3.instancingColor, n3.instancingMorph = e3.instancingMorph, n3.skinning = e3.skinning, n3.morphTargets = e3.morphTargets, n3.morphNormals = e3.morphNormals, n3.morphColors = e3.morphColors, n3.morphTargetsCount = e3.morphTargetsCount, n3.numClippingPlanes = e3.numClippingPlanes, n3.numIntersection = e3.numClipIntersection, n3.vertexAlphas = e3.vertexAlphas, n3.vertexTangents = e3.vertexTangents, n3.toneMapping = e3.toneMapping;
    }
    kt2.setAnimationLoop(function(t2) {
      Ft2 && Ft2(t2);
    }), "undefined" != typeof self && kt2.setContext(self), this.setAnimationLoop = function(t2) {
      Ft2 = t2, bt2.setAnimationLoop(t2), null === t2 ? kt2.stop() : kt2.start();
    }, bt2.addEventListener("sessionstart", Bt2), bt2.addEventListener("sessionend", zt2), this.render = function(t2, e3) {
      if (void 0 !== e3 && true !== e3.isCamera) return void console.error("THREE.WebGLRenderer.render: camera is not an instance of THREE.Camera.");
      if (true === M2) return;
      if (true === t2.matrixWorldAutoUpdate && t2.updateMatrixWorld(), null === e3.parent && true === e3.matrixWorldAutoUpdate && e3.updateMatrixWorld(), true === bt2.enabled && true === bt2.isPresenting && (true === bt2.cameraAutoUpdate && bt2.updateCamera(e3), e3 = bt2.getCamera()), true === t2.isScene && t2.onBeforeRender(y2, t2, e3, T2), v2 = ht2.get(t2, x2.length), v2.init(e3), x2.push(v2), W2.multiplyMatrices(e3.projectionMatrix, e3.matrixWorldInverse), k2.setFromProjectionMatrix(W2), H2 = this.localClippingEnabled, V2 = ut2.init(this.clippingPlanes, H2), g2 = ct2.get(t2, _2.length), g2.init(), _2.push(g2), true === bt2.enabled && true === bt2.isPresenting) {
        const t3 = y2.xr.getDepthSensingMesh();
        null !== t3 && Vt2(t3, e3, -1 / 0, y2.sortObjects);
      }
      Vt2(t2, e3, 0, y2.sortObjects), g2.finish(), true === y2.sortObjects && g2.sort(N2, O2), Y2 = false === bt2.enabled || false === bt2.isPresenting || false === bt2.hasDepthSensing(), Y2 && pt2.addToRenderList(g2, t2), this.info.render.frame++, true === V2 && ut2.beginShadows();
      const n3 = v2.state.shadowsArray;
      dt2.render(n3, t2, e3), true === V2 && ut2.endShadows(), true === this.info.autoReset && this.info.reset();
      const i3 = g2.opaque, r3 = g2.transmissive;
      if (v2.setupLights(), e3.isArrayCamera) {
        const n4 = e3.cameras;
        if (r3.length > 0) for (let e4 = 0, s3 = n4.length; e4 < s3; e4++) {
          Gt2(i3, r3, t2, n4[e4]);
        }
        Y2 && pt2.render(t2);
        for (let e4 = 0, i4 = n4.length; e4 < i4; e4++) {
          const i5 = n4[e4];
          Ht2(g2, t2, i5, i5.viewport);
        }
      } else r3.length > 0 && Gt2(i3, r3, t2, e3), Y2 && pt2.render(t2), Ht2(g2, t2, e3);
      null !== T2 && (et2.updateMultisampleRenderTarget(T2), et2.updateRenderTargetMipmap(T2)), true === t2.isScene && t2.onAfterRender(y2, t2, e3), _t2.resetDefaultState(), w2 = -1, E2 = null, x2.pop(), x2.length > 0 ? (v2 = x2[x2.length - 1], true === V2 && ut2.setGlobalState(y2.clippingPlanes, v2.state.camera)) : v2 = null, _2.pop(), g2 = _2.length > 0 ? _2[_2.length - 1] : null;
    }, this.getActiveCubeFace = function() {
      return S2;
    }, this.getActiveMipmapLevel = function() {
      return b2;
    }, this.getRenderTarget = function() {
      return T2;
    }, this.setRenderTargetTextures = function(t2, e3, n3) {
      tt2.get(t2.texture).__webglTexture = e3, tt2.get(t2.depthTexture).__webglTexture = n3;
      const i3 = tt2.get(t2);
      i3.__hasExternalTextures = true, i3.__autoAllocateDepthBuffer = void 0 === n3, i3.__autoAllocateDepthBuffer || true === J2.has("WEBGL_multisampled_render_to_texture") && (console.warn("THREE.WebGLRenderer: Render-to-texture extension was disabled because an external texture was provided"), i3.__useRenderToTexture = false);
    }, this.setRenderTargetFramebuffer = function(t2, e3) {
      const n3 = tt2.get(t2);
      n3.__webglFramebuffer = e3, n3.__useDefaultFramebuffer = void 0 === e3;
    }, this.setRenderTarget = function(t2, e3 = 0, n3 = 0) {
      T2 = t2, S2 = e3, b2 = n3;
      let i3 = true, r3 = null, s3 = false, a3 = false;
      if (t2) {
        const o3 = tt2.get(t2);
        if (void 0 !== o3.__useDefaultFramebuffer) $2.bindFramebuffer(yt2.FRAMEBUFFER, null), i3 = false;
        else if (void 0 === o3.__webglFramebuffer) et2.setupRenderTarget(t2);
        else if (o3.__hasExternalTextures) et2.rebindTextures(t2, tt2.get(t2.texture).__webglTexture, tt2.get(t2.depthTexture).__webglTexture);
        else if (t2.depthBuffer) {
          const e4 = t2.depthTexture;
          if (o3.__boundDepthTexture !== e4) {
            if (null !== e4 && tt2.has(e4) && (t2.width !== e4.image.width || t2.height !== e4.image.height)) throw new Error("WebGLRenderTarget: Attached DepthTexture is initialized to the incorrect size.");
            et2.setupDepthRenderbuffer(t2);
          }
        }
        const l3 = t2.texture;
        (l3.isData3DTexture || l3.isDataArrayTexture || l3.isCompressedArrayTexture) && (a3 = true);
        const c3 = tt2.get(t2).__webglFramebuffer;
        t2.isWebGLCubeRenderTarget ? (r3 = Array.isArray(c3[e3]) ? c3[e3][n3] : c3[e3], s3 = true) : r3 = t2.samples > 0 && false === et2.useMultisampledRTT(t2) ? tt2.get(t2).__webglMultisampledFramebuffer : Array.isArray(c3) ? c3[n3] : c3, A2.copy(t2.viewport), R2.copy(t2.scissor), C2 = t2.scissorTest;
      } else A2.copy(F2).multiplyScalar(D2).floor(), R2.copy(B2).multiplyScalar(D2).floor(), C2 = z2;
      if ($2.bindFramebuffer(yt2.FRAMEBUFFER, r3) && i3 && $2.drawBuffers(t2, r3), $2.viewport(A2), $2.scissor(R2), $2.setScissorTest(C2), s3) {
        const i4 = tt2.get(t2.texture);
        yt2.framebufferTexture2D(yt2.FRAMEBUFFER, yt2.COLOR_ATTACHMENT0, yt2.TEXTURE_CUBE_MAP_POSITIVE_X + e3, i4.__webglTexture, n3);
      } else if (a3) {
        const i4 = tt2.get(t2.texture), r4 = e3 || 0;
        yt2.framebufferTextureLayer(yt2.FRAMEBUFFER, yt2.COLOR_ATTACHMENT0, i4.__webglTexture, n3 || 0, r4);
      }
      w2 = -1;
    }, this.readRenderTargetPixels = function(t2, e3, n3, i3, r3, s3, a3) {
      if (!t2 || !t2.isWebGLRenderTarget) return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");
      let o3 = tt2.get(t2).__webglFramebuffer;
      if (t2.isWebGLCubeRenderTarget && void 0 !== a3 && (o3 = o3[a3]), o3) {
        $2.bindFramebuffer(yt2.FRAMEBUFFER, o3);
        try {
          const a4 = t2.texture, o4 = a4.format, l3 = a4.type;
          if (!K2.textureFormatReadable(o4)) return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");
          if (!K2.textureTypeReadable(l3)) return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");
          e3 >= 0 && e3 <= t2.width - i3 && n3 >= 0 && n3 <= t2.height - r3 && yt2.readPixels(e3, n3, i3, r3, vt2.convert(o4), vt2.convert(l3), s3);
        } finally {
          const t3 = null !== T2 ? tt2.get(T2).__webglFramebuffer : null;
          $2.bindFramebuffer(yt2.FRAMEBUFFER, t3);
        }
      }
    }, this.readRenderTargetPixelsAsync = async function(t2, e3, n3, i3, r3, s3, a3) {
      if (!t2 || !t2.isWebGLRenderTarget) throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");
      let o3 = tt2.get(t2).__webglFramebuffer;
      if (t2.isWebGLCubeRenderTarget && void 0 !== a3 && (o3 = o3[a3]), o3) {
        const a4 = t2.texture, l3 = a4.format, c3 = a4.type;
        if (!K2.textureFormatReadable(l3)) throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");
        if (!K2.textureTypeReadable(c3)) throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");
        if (e3 >= 0 && e3 <= t2.width - i3 && n3 >= 0 && n3 <= t2.height - r3) {
          $2.bindFramebuffer(yt2.FRAMEBUFFER, o3);
          const t3 = yt2.createBuffer();
          yt2.bindBuffer(yt2.PIXEL_PACK_BUFFER, t3), yt2.bufferData(yt2.PIXEL_PACK_BUFFER, s3.byteLength, yt2.STREAM_READ), yt2.readPixels(e3, n3, i3, r3, vt2.convert(l3), vt2.convert(c3), 0);
          const a5 = null !== T2 ? tt2.get(T2).__webglFramebuffer : null;
          $2.bindFramebuffer(yt2.FRAMEBUFFER, a5);
          const h3 = yt2.fenceSync(yt2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          return yt2.flush(), await function(t4, e4, n4) {
            return new Promise(function(i4, r4) {
              setTimeout(function s4() {
                switch (t4.clientWaitSync(e4, t4.SYNC_FLUSH_COMMANDS_BIT, 0)) {
                  case t4.WAIT_FAILED:
                    r4();
                    break;
                  case t4.TIMEOUT_EXPIRED:
                    setTimeout(s4, n4);
                    break;
                  default:
                    i4();
                }
              }, n4);
            });
          }(yt2, h3, 4), yt2.bindBuffer(yt2.PIXEL_PACK_BUFFER, t3), yt2.getBufferSubData(yt2.PIXEL_PACK_BUFFER, 0, s3), yt2.deleteBuffer(t3), yt2.deleteSync(h3), s3;
        }
        throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.");
      }
    }, this.copyFramebufferToTexture = function(t2, e3 = null, n3 = 0) {
      true !== t2.isTexture && (si("WebGLRenderer: copyFramebufferToTexture function signature has changed."), e3 = arguments[0] || null, t2 = arguments[1]);
      const i3 = Math.pow(2, -n3), r3 = Math.floor(t2.image.width * i3), s3 = Math.floor(t2.image.height * i3), a3 = null !== e3 ? e3.x : 0, o3 = null !== e3 ? e3.y : 0;
      et2.setTexture2D(t2, 0), yt2.copyTexSubImage2D(yt2.TEXTURE_2D, n3, 0, 0, a3, o3, r3, s3), $2.unbindTexture();
    }, this.copyTextureToTexture = function(t2, e3, n3 = null, i3 = null, r3 = 0) {
      let s3, a3, o3, l3, c3, h3, u3, d3, p3;
      true !== t2.isTexture && (si("WebGLRenderer: copyTextureToTexture function signature has changed."), i3 = arguments[0] || null, t2 = arguments[1], e3 = arguments[2], r3 = arguments[3] || 0, n3 = null);
      const m3 = t2.isCompressedTexture ? t2.mipmaps[r3] : t2.image;
      null !== n3 ? (s3 = n3.max.x - n3.min.x, a3 = n3.max.y - n3.min.y, o3 = n3.isBox3 ? n3.max.z - n3.min.z : 1, l3 = n3.min.x, c3 = n3.min.y, h3 = n3.isBox3 ? n3.min.z : 0) : (s3 = m3.width, a3 = m3.height, o3 = m3.depth || 1, l3 = 0, c3 = 0, h3 = 0), null !== i3 ? (u3 = i3.x, d3 = i3.y, p3 = i3.z) : (u3 = 0, d3 = 0, p3 = 0);
      const f3 = vt2.convert(e3.format), g3 = vt2.convert(e3.type);
      let v3;
      e3.isData3DTexture ? (et2.setTexture3D(e3, 0), v3 = yt2.TEXTURE_3D) : e3.isDataArrayTexture || e3.isCompressedArrayTexture ? (et2.setTexture2DArray(e3, 0), v3 = yt2.TEXTURE_2D_ARRAY) : (et2.setTexture2D(e3, 0), v3 = yt2.TEXTURE_2D), yt2.pixelStorei(yt2.UNPACK_FLIP_Y_WEBGL, e3.flipY), yt2.pixelStorei(yt2.UNPACK_PREMULTIPLY_ALPHA_WEBGL, e3.premultiplyAlpha), yt2.pixelStorei(yt2.UNPACK_ALIGNMENT, e3.unpackAlignment);
      const _3 = yt2.getParameter(yt2.UNPACK_ROW_LENGTH), x3 = yt2.getParameter(yt2.UNPACK_IMAGE_HEIGHT), y3 = yt2.getParameter(yt2.UNPACK_SKIP_PIXELS), M3 = yt2.getParameter(yt2.UNPACK_SKIP_ROWS), S3 = yt2.getParameter(yt2.UNPACK_SKIP_IMAGES);
      yt2.pixelStorei(yt2.UNPACK_ROW_LENGTH, m3.width), yt2.pixelStorei(yt2.UNPACK_IMAGE_HEIGHT, m3.height), yt2.pixelStorei(yt2.UNPACK_SKIP_PIXELS, l3), yt2.pixelStorei(yt2.UNPACK_SKIP_ROWS, c3), yt2.pixelStorei(yt2.UNPACK_SKIP_IMAGES, h3);
      const b3 = t2.isDataArrayTexture || t2.isData3DTexture, T3 = e3.isDataArrayTexture || e3.isData3DTexture;
      if (t2.isRenderTargetTexture || t2.isDepthTexture) {
        const n4 = tt2.get(t2), i4 = tt2.get(e3), m4 = tt2.get(n4.__renderTarget), f4 = tt2.get(i4.__renderTarget);
        $2.bindFramebuffer(yt2.READ_FRAMEBUFFER, m4.__webglFramebuffer), $2.bindFramebuffer(yt2.DRAW_FRAMEBUFFER, f4.__webglFramebuffer);
        for (let n5 = 0; n5 < o3; n5++) b3 && yt2.framebufferTextureLayer(yt2.READ_FRAMEBUFFER, yt2.COLOR_ATTACHMENT0, tt2.get(t2).__webglTexture, r3, h3 + n5), t2.isDepthTexture ? (T3 && yt2.framebufferTextureLayer(yt2.DRAW_FRAMEBUFFER, yt2.COLOR_ATTACHMENT0, tt2.get(e3).__webglTexture, r3, p3 + n5), yt2.blitFramebuffer(l3, c3, s3, a3, u3, d3, s3, a3, yt2.DEPTH_BUFFER_BIT, yt2.NEAREST)) : T3 ? yt2.copyTexSubImage3D(v3, r3, u3, d3, p3 + n5, l3, c3, s3, a3) : yt2.copyTexSubImage2D(v3, r3, u3, d3, p3 + n5, l3, c3, s3, a3);
        $2.bindFramebuffer(yt2.READ_FRAMEBUFFER, null), $2.bindFramebuffer(yt2.DRAW_FRAMEBUFFER, null);
      } else T3 ? t2.isDataTexture || t2.isData3DTexture ? yt2.texSubImage3D(v3, r3, u3, d3, p3, s3, a3, o3, f3, g3, m3.data) : e3.isCompressedArrayTexture ? yt2.compressedTexSubImage3D(v3, r3, u3, d3, p3, s3, a3, o3, f3, m3.data) : yt2.texSubImage3D(v3, r3, u3, d3, p3, s3, a3, o3, f3, g3, m3) : t2.isDataTexture ? yt2.texSubImage2D(yt2.TEXTURE_2D, r3, u3, d3, s3, a3, f3, g3, m3.data) : t2.isCompressedTexture ? yt2.compressedTexSubImage2D(yt2.TEXTURE_2D, r3, u3, d3, m3.width, m3.height, f3, m3.data) : yt2.texSubImage2D(yt2.TEXTURE_2D, r3, u3, d3, s3, a3, f3, g3, m3);
      yt2.pixelStorei(yt2.UNPACK_ROW_LENGTH, _3), yt2.pixelStorei(yt2.UNPACK_IMAGE_HEIGHT, x3), yt2.pixelStorei(yt2.UNPACK_SKIP_PIXELS, y3), yt2.pixelStorei(yt2.UNPACK_SKIP_ROWS, M3), yt2.pixelStorei(yt2.UNPACK_SKIP_IMAGES, S3), 0 === r3 && e3.generateMipmaps && yt2.generateMipmap(v3), $2.unbindTexture();
    }, this.copyTextureToTexture3D = function(t2, e3, n3 = null, i3 = null, r3 = 0) {
      return true !== t2.isTexture && (si("WebGLRenderer: copyTextureToTexture3D function signature has changed."), n3 = arguments[0] || null, i3 = arguments[1] || null, t2 = arguments[2], e3 = arguments[3], r3 = arguments[4] || 0), si('WebGLRenderer: copyTextureToTexture3D function has been deprecated. Use "copyTextureToTexture" instead.'), this.copyTextureToTexture(t2, e3, n3, i3, r3);
    }, this.initRenderTarget = function(t2) {
      void 0 === tt2.get(t2).__webglFramebuffer && et2.setupRenderTarget(t2);
    }, this.initTexture = function(t2) {
      t2.isCubeTexture ? et2.setTextureCube(t2, 0) : t2.isData3DTexture ? et2.setTexture3D(t2, 0) : t2.isDataArrayTexture || t2.isCompressedArrayTexture ? et2.setTexture2DArray(t2, 0) : et2.setTexture2D(t2, 0), $2.unbindTexture();
    }, this.resetState = function() {
      S2 = 0, b2 = 0, T2 = null, $2.reset(), _t2.reset();
    }, "undefined" != typeof __THREE_DEVTOOLS__ && __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: this }));
  }
  get coordinateSystem() {
    return On;
  }
  get outputColorSpace() {
    return this._outputColorSpace;
  }
  set outputColorSpace(t2) {
    this._outputColorSpace = t2;
    const e2 = this.getContext();
    e2.drawingBufferColorspace = ai._getDrawingBufferColorSpace(t2), e2.unpackColorSpace = ai._getUnpackColorSpace();
  }
};
var nc = class _nc {
  constructor(t2, e2 = 25e-5) {
    this.isFogExp2 = true, this.name = "", this.color = new Kr(t2), this.density = e2;
  }
  clone() {
    return new _nc(this.color, this.density);
  }
  toJSON() {
    return { type: "FogExp2", name: this.name, color: this.color.getHex(), density: this.density };
  }
};
var ic = class _ic {
  constructor(t2, e2 = 1, n2 = 1e3) {
    this.isFog = true, this.name = "", this.color = new Kr(t2), this.near = e2, this.far = n2;
  }
  clone() {
    return new _ic(this.color, this.near, this.far);
  }
  toJSON() {
    return { type: "Fog", name: this.name, color: this.color.getHex(), near: this.near, far: this.far };
  }
};
var rc = class extends Lr {
  constructor() {
    super(), this.isScene = true, this.type = "Scene", this.background = null, this.environment = null, this.fog = null, this.backgroundBlurriness = 0, this.backgroundIntensity = 1, this.backgroundRotation = new fr(), this.environmentIntensity = 1, this.environmentRotation = new fr(), this.overrideMaterial = null, "undefined" != typeof __THREE_DEVTOOLS__ && __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: this }));
  }
  copy(t2, e2) {
    return super.copy(t2, e2), null !== t2.background && (this.background = t2.background.clone()), null !== t2.environment && (this.environment = t2.environment.clone()), null !== t2.fog && (this.fog = t2.fog.clone()), this.backgroundBlurriness = t2.backgroundBlurriness, this.backgroundIntensity = t2.backgroundIntensity, this.backgroundRotation.copy(t2.backgroundRotation), this.environmentIntensity = t2.environmentIntensity, this.environmentRotation.copy(t2.environmentRotation), null !== t2.overrideMaterial && (this.overrideMaterial = t2.overrideMaterial.clone()), this.matrixAutoUpdate = t2.matrixAutoUpdate, this;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return null !== this.fog && (e2.object.fog = this.fog.toJSON()), this.backgroundBlurriness > 0 && (e2.object.backgroundBlurriness = this.backgroundBlurriness), 1 !== this.backgroundIntensity && (e2.object.backgroundIntensity = this.backgroundIntensity), e2.object.backgroundRotation = this.backgroundRotation.toArray(), 1 !== this.environmentIntensity && (e2.object.environmentIntensity = this.environmentIntensity), e2.object.environmentRotation = this.environmentRotation.toArray(), e2;
  }
};
var sc = class {
  constructor(t2, e2) {
    this.isInterleavedBuffer = true, this.array = t2, this.stride = e2, this.count = void 0 !== t2 ? t2.length / e2 : 0, this.usage = wn, this.updateRanges = [], this.version = 0, this.uuid = Gn();
  }
  onUploadCallback() {
  }
  set needsUpdate(t2) {
    true === t2 && this.version++;
  }
  setUsage(t2) {
    return this.usage = t2, this;
  }
  addUpdateRange(t2, e2) {
    this.updateRanges.push({ start: t2, count: e2 });
  }
  clearUpdateRanges() {
    this.updateRanges.length = 0;
  }
  copy(t2) {
    return this.array = new t2.array.constructor(t2.array), this.count = t2.count, this.stride = t2.stride, this.usage = t2.usage, this;
  }
  copyAt(t2, e2, n2) {
    t2 *= this.stride, n2 *= e2.stride;
    for (let i2 = 0, r2 = this.stride; i2 < r2; i2++) this.array[t2 + i2] = e2.array[n2 + i2];
    return this;
  }
  set(t2, e2 = 0) {
    return this.array.set(t2, e2), this;
  }
  clone(t2) {
    void 0 === t2.arrayBuffers && (t2.arrayBuffers = {}), void 0 === this.array.buffer._uuid && (this.array.buffer._uuid = Gn()), void 0 === t2.arrayBuffers[this.array.buffer._uuid] && (t2.arrayBuffers[this.array.buffer._uuid] = this.array.slice(0).buffer);
    const e2 = new this.array.constructor(t2.arrayBuffers[this.array.buffer._uuid]), n2 = new this.constructor(e2, this.stride);
    return n2.setUsage(this.usage), n2;
  }
  onUpload(t2) {
    return this.onUploadCallback = t2, this;
  }
  toJSON(t2) {
    return void 0 === t2.arrayBuffers && (t2.arrayBuffers = {}), void 0 === this.array.buffer._uuid && (this.array.buffer._uuid = Gn()), void 0 === t2.arrayBuffers[this.array.buffer._uuid] && (t2.arrayBuffers[this.array.buffer._uuid] = Array.from(new Uint32Array(this.array.buffer))), { uuid: this.uuid, buffer: this.array.buffer._uuid, type: this.array.constructor.name, stride: this.stride };
  }
};
var ac = new Ci();
var oc = class _oc {
  constructor(t2, e2, n2, i2 = false) {
    this.isInterleavedBufferAttribute = true, this.name = "", this.data = t2, this.itemSize = e2, this.offset = n2, this.normalized = i2;
  }
  get count() {
    return this.data.count;
  }
  get array() {
    return this.data.array;
  }
  set needsUpdate(t2) {
    this.data.needsUpdate = t2;
  }
  applyMatrix4(t2) {
    for (let e2 = 0, n2 = this.data.count; e2 < n2; e2++) ac.fromBufferAttribute(this, e2), ac.applyMatrix4(t2), this.setXYZ(e2, ac.x, ac.y, ac.z);
    return this;
  }
  applyNormalMatrix(t2) {
    for (let e2 = 0, n2 = this.count; e2 < n2; e2++) ac.fromBufferAttribute(this, e2), ac.applyNormalMatrix(t2), this.setXYZ(e2, ac.x, ac.y, ac.z);
    return this;
  }
  transformDirection(t2) {
    for (let e2 = 0, n2 = this.count; e2 < n2; e2++) ac.fromBufferAttribute(this, e2), ac.transformDirection(t2), this.setXYZ(e2, ac.x, ac.y, ac.z);
    return this;
  }
  getComponent(t2, e2) {
    let n2 = this.array[t2 * this.data.stride + this.offset + e2];
    return this.normalized && (n2 = qn(n2, this.array)), n2;
  }
  setComponent(t2, e2, n2) {
    return this.normalized && (n2 = Yn(n2, this.array)), this.data.array[t2 * this.data.stride + this.offset + e2] = n2, this;
  }
  setX(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.data.array[t2 * this.data.stride + this.offset] = e2, this;
  }
  setY(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.data.array[t2 * this.data.stride + this.offset + 1] = e2, this;
  }
  setZ(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.data.array[t2 * this.data.stride + this.offset + 2] = e2, this;
  }
  setW(t2, e2) {
    return this.normalized && (e2 = Yn(e2, this.array)), this.data.array[t2 * this.data.stride + this.offset + 3] = e2, this;
  }
  getX(t2) {
    let e2 = this.data.array[t2 * this.data.stride + this.offset];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  getY(t2) {
    let e2 = this.data.array[t2 * this.data.stride + this.offset + 1];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  getZ(t2) {
    let e2 = this.data.array[t2 * this.data.stride + this.offset + 2];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  getW(t2) {
    let e2 = this.data.array[t2 * this.data.stride + this.offset + 3];
    return this.normalized && (e2 = qn(e2, this.array)), e2;
  }
  setXY(t2, e2, n2) {
    return t2 = t2 * this.data.stride + this.offset, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array)), this.data.array[t2 + 0] = e2, this.data.array[t2 + 1] = n2, this;
  }
  setXYZ(t2, e2, n2, i2) {
    return t2 = t2 * this.data.stride + this.offset, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array), i2 = Yn(i2, this.array)), this.data.array[t2 + 0] = e2, this.data.array[t2 + 1] = n2, this.data.array[t2 + 2] = i2, this;
  }
  setXYZW(t2, e2, n2, i2, r2) {
    return t2 = t2 * this.data.stride + this.offset, this.normalized && (e2 = Yn(e2, this.array), n2 = Yn(n2, this.array), i2 = Yn(i2, this.array), r2 = Yn(r2, this.array)), this.data.array[t2 + 0] = e2, this.data.array[t2 + 1] = n2, this.data.array[t2 + 2] = i2, this.data.array[t2 + 3] = r2, this;
  }
  clone(t2) {
    if (void 0 === t2) {
      console.log("THREE.InterleavedBufferAttribute.clone(): Cloning an interleaved buffer attribute will de-interleave buffer data.");
      const t3 = [];
      for (let e2 = 0; e2 < this.count; e2++) {
        const n2 = e2 * this.data.stride + this.offset;
        for (let e3 = 0; e3 < this.itemSize; e3++) t3.push(this.data.array[n2 + e3]);
      }
      return new cs(new this.array.constructor(t3), this.itemSize, this.normalized);
    }
    return void 0 === t2.interleavedBuffers && (t2.interleavedBuffers = {}), void 0 === t2.interleavedBuffers[this.data.uuid] && (t2.interleavedBuffers[this.data.uuid] = this.data.clone(t2)), new _oc(t2.interleavedBuffers[this.data.uuid], this.itemSize, this.offset, this.normalized);
  }
  toJSON(t2) {
    if (void 0 === t2) {
      console.log("THREE.InterleavedBufferAttribute.toJSON(): Serializing an interleaved buffer attribute will de-interleave buffer data.");
      const t3 = [];
      for (let e2 = 0; e2 < this.count; e2++) {
        const n2 = e2 * this.data.stride + this.offset;
        for (let e3 = 0; e3 < this.itemSize; e3++) t3.push(this.data.array[n2 + e3]);
      }
      return { itemSize: this.itemSize, type: this.array.constructor.name, array: t3, normalized: this.normalized };
    }
    return void 0 === t2.interleavedBuffers && (t2.interleavedBuffers = {}), void 0 === t2.interleavedBuffers[this.data.uuid] && (t2.interleavedBuffers[this.data.uuid] = this.data.toJSON(t2)), { isInterleavedBufferAttribute: true, itemSize: this.itemSize, data: this.data.uuid, offset: this.offset, normalized: this.normalized };
  }
};
var lc = class extends ts {
  static get type() {
    return "SpriteMaterial";
  }
  constructor(t2) {
    super(), this.isSpriteMaterial = true, this.color = new Kr(16777215), this.map = null, this.alphaMap = null, this.rotation = 0, this.sizeAttenuation = true, this.transparent = true, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.map = t2.map, this.alphaMap = t2.alphaMap, this.rotation = t2.rotation, this.sizeAttenuation = t2.sizeAttenuation, this.fog = t2.fog, this;
  }
};
var cc;
var hc = new Ci();
var uc = new Ci();
var dc = new Ci();
var pc = new Jn();
var mc = new Jn();
var fc = new sr();
var gc = new Ci();
var vc = new Ci();
var _c = new Ci();
var xc = new Jn();
var yc = new Jn();
var Mc = new Jn();
var Sc = class extends Lr {
  constructor(t2 = new lc()) {
    if (super(), this.isSprite = true, this.type = "Sprite", void 0 === cc) {
      cc = new Es();
      const t3 = new Float32Array([-0.5, -0.5, 0, 0, 0, 0.5, -0.5, 0, 1, 0, 0.5, 0.5, 0, 1, 1, -0.5, 0.5, 0, 0, 1]), e2 = new sc(t3, 5);
      cc.setIndex([0, 1, 2, 0, 2, 3]), cc.setAttribute("position", new oc(e2, 3, 0, false)), cc.setAttribute("uv", new oc(e2, 2, 3, false));
    }
    this.geometry = cc, this.material = t2, this.center = new Jn(0.5, 0.5);
  }
  raycast(t2, e2) {
    null === t2.camera && console.error('THREE.Sprite: "Raycaster.camera" needs to be set in order to raycast against sprites.'), uc.setFromMatrixScale(this.matrixWorld), fc.copy(t2.camera.matrixWorld), this.modelViewMatrix.multiplyMatrices(t2.camera.matrixWorldInverse, this.matrixWorld), dc.setFromMatrixPosition(this.modelViewMatrix), t2.camera.isPerspectiveCamera && false === this.material.sizeAttenuation && uc.multiplyScalar(-dc.z);
    const n2 = this.material.rotation;
    let i2, r2;
    0 !== n2 && (r2 = Math.cos(n2), i2 = Math.sin(n2));
    const s2 = this.center;
    bc(gc.set(-0.5, -0.5, 0), dc, s2, uc, i2, r2), bc(vc.set(0.5, -0.5, 0), dc, s2, uc, i2, r2), bc(_c.set(0.5, 0.5, 0), dc, s2, uc, i2, r2), xc.set(0, 0), yc.set(1, 0), Mc.set(1, 1);
    let a2 = t2.ray.intersectTriangle(gc, vc, _c, false, hc);
    if (null === a2 && (bc(vc.set(-0.5, 0.5, 0), dc, s2, uc, i2, r2), yc.set(0, 1), a2 = t2.ray.intersectTriangle(gc, _c, vc, false, hc), null === a2)) return;
    const o2 = t2.ray.origin.distanceTo(hc);
    o2 < t2.near || o2 > t2.far || e2.push({ distance: o2, point: hc.clone(), uv: jr.getInterpolation(hc, gc, vc, _c, xc, yc, Mc, new Jn()), face: null, object: this });
  }
  copy(t2, e2) {
    return super.copy(t2, e2), void 0 !== t2.center && this.center.copy(t2.center), this.material = t2.material, this;
  }
};
function bc(t2, e2, n2, i2, r2, s2) {
  pc.subVectors(t2, n2).addScalar(0.5).multiply(i2), void 0 !== r2 ? (mc.x = s2 * pc.x - r2 * pc.y, mc.y = r2 * pc.x + s2 * pc.y) : mc.copy(pc), t2.copy(e2), t2.x += mc.x, t2.y += mc.y, t2.applyMatrix4(fc);
}
var Tc = new Ci();
var wc = new Ci();
var Ec = class extends Lr {
  constructor() {
    super(), this._currentLevel = 0, this.type = "LOD", Object.defineProperties(this, { levels: { enumerable: true, value: [] }, isLOD: { value: true } }), this.autoUpdate = true;
  }
  copy(t2) {
    super.copy(t2, false);
    const e2 = t2.levels;
    for (let t3 = 0, n2 = e2.length; t3 < n2; t3++) {
      const n3 = e2[t3];
      this.addLevel(n3.object.clone(), n3.distance, n3.hysteresis);
    }
    return this.autoUpdate = t2.autoUpdate, this;
  }
  addLevel(t2, e2 = 0, n2 = 0) {
    e2 = Math.abs(e2);
    const i2 = this.levels;
    let r2;
    for (r2 = 0; r2 < i2.length && !(e2 < i2[r2].distance); r2++) ;
    return i2.splice(r2, 0, { distance: e2, hysteresis: n2, object: t2 }), this.add(t2), this;
  }
  removeLevel(t2) {
    const e2 = this.levels;
    for (let n2 = 0; n2 < e2.length; n2++) if (e2[n2].distance === t2) {
      const t3 = e2.splice(n2, 1);
      return this.remove(t3[0].object), true;
    }
    return false;
  }
  getCurrentLevel() {
    return this._currentLevel;
  }
  getObjectForDistance(t2) {
    const e2 = this.levels;
    if (e2.length > 0) {
      let n2, i2;
      for (n2 = 1, i2 = e2.length; n2 < i2; n2++) {
        let i3 = e2[n2].distance;
        if (e2[n2].object.visible && (i3 -= i3 * e2[n2].hysteresis), t2 < i3) break;
      }
      return e2[n2 - 1].object;
    }
    return null;
  }
  raycast(t2, e2) {
    if (this.levels.length > 0) {
      Tc.setFromMatrixPosition(this.matrixWorld);
      const n2 = t2.ray.origin.distanceTo(Tc);
      this.getObjectForDistance(n2).raycast(t2, e2);
    }
  }
  update(t2) {
    const e2 = this.levels;
    if (e2.length > 1) {
      Tc.setFromMatrixPosition(t2.matrixWorld), wc.setFromMatrixPosition(this.matrixWorld);
      const n2 = Tc.distanceTo(wc) / t2.zoom;
      let i2, r2;
      for (e2[0].object.visible = true, i2 = 1, r2 = e2.length; i2 < r2; i2++) {
        let t3 = e2[i2].distance;
        if (e2[i2].object.visible && (t3 -= t3 * e2[i2].hysteresis), !(n2 >= t3)) break;
        e2[i2 - 1].object.visible = false, e2[i2].object.visible = true;
      }
      for (this._currentLevel = i2 - 1; i2 < r2; i2++) e2[i2].object.visible = false;
    }
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    false === this.autoUpdate && (e2.object.autoUpdate = false), e2.object.levels = [];
    const n2 = this.levels;
    for (let t3 = 0, i2 = n2.length; t3 < i2; t3++) {
      const i3 = n2[t3];
      e2.object.levels.push({ object: i3.object.uuid, distance: i3.distance, hysteresis: i3.hysteresis });
    }
    return e2;
  }
};
var Ac = new Ci();
var Rc = new Mi();
var Cc = new Mi();
var Ic = new Ci();
var Pc = new sr();
var Lc = new Ci();
var Uc = new Ji();
var Dc = new sr();
var Nc = new rr();
var Oc = class extends Bs {
  constructor(t2, e2) {
    super(t2, e2), this.isSkinnedMesh = true, this.type = "SkinnedMesh", this.bindMode = st, this.bindMatrix = new sr(), this.bindMatrixInverse = new sr(), this.boundingBox = null, this.boundingSphere = null;
  }
  computeBoundingBox() {
    const t2 = this.geometry;
    null === this.boundingBox && (this.boundingBox = new Li()), this.boundingBox.makeEmpty();
    const e2 = t2.getAttribute("position");
    for (let t3 = 0; t3 < e2.count; t3++) this.getVertexPosition(t3, Lc), this.boundingBox.expandByPoint(Lc);
  }
  computeBoundingSphere() {
    const t2 = this.geometry;
    null === this.boundingSphere && (this.boundingSphere = new Ji()), this.boundingSphere.makeEmpty();
    const e2 = t2.getAttribute("position");
    for (let t3 = 0; t3 < e2.count; t3++) this.getVertexPosition(t3, Lc), this.boundingSphere.expandByPoint(Lc);
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.bindMode = t2.bindMode, this.bindMatrix.copy(t2.bindMatrix), this.bindMatrixInverse.copy(t2.bindMatrixInverse), this.skeleton = t2.skeleton, null !== t2.boundingBox && (this.boundingBox = t2.boundingBox.clone()), null !== t2.boundingSphere && (this.boundingSphere = t2.boundingSphere.clone()), this;
  }
  raycast(t2, e2) {
    const n2 = this.material, i2 = this.matrixWorld;
    void 0 !== n2 && (null === this.boundingSphere && this.computeBoundingSphere(), Uc.copy(this.boundingSphere), Uc.applyMatrix4(i2), false !== t2.ray.intersectsSphere(Uc) && (Dc.copy(i2).invert(), Nc.copy(t2.ray).applyMatrix4(Dc), null !== this.boundingBox && false === Nc.intersectsBox(this.boundingBox) || this._computeIntersections(t2, e2, Nc)));
  }
  getVertexPosition(t2, e2) {
    return super.getVertexPosition(t2, e2), this.applyBoneTransform(t2, e2), e2;
  }
  bind(t2, e2) {
    this.skeleton = t2, void 0 === e2 && (this.updateMatrixWorld(true), this.skeleton.calculateInverses(), e2 = this.matrixWorld), this.bindMatrix.copy(e2), this.bindMatrixInverse.copy(e2).invert();
  }
  pose() {
    this.skeleton.pose();
  }
  normalizeSkinWeights() {
    const t2 = new Mi(), e2 = this.geometry.attributes.skinWeight;
    for (let n2 = 0, i2 = e2.count; n2 < i2; n2++) {
      t2.fromBufferAttribute(e2, n2);
      const i3 = 1 / t2.manhattanLength();
      i3 !== 1 / 0 ? t2.multiplyScalar(i3) : t2.set(1, 0, 0, 0), e2.setXYZW(n2, t2.x, t2.y, t2.z, t2.w);
    }
  }
  updateMatrixWorld(t2) {
    super.updateMatrixWorld(t2), this.bindMode === st ? this.bindMatrixInverse.copy(this.matrixWorld).invert() : this.bindMode === at ? this.bindMatrixInverse.copy(this.bindMatrix).invert() : console.warn("THREE.SkinnedMesh: Unrecognized bindMode: " + this.bindMode);
  }
  applyBoneTransform(t2, e2) {
    const n2 = this.skeleton, i2 = this.geometry;
    Rc.fromBufferAttribute(i2.attributes.skinIndex, t2), Cc.fromBufferAttribute(i2.attributes.skinWeight, t2), Ac.copy(e2).applyMatrix4(this.bindMatrix), e2.set(0, 0, 0);
    for (let t3 = 0; t3 < 4; t3++) {
      const i3 = Cc.getComponent(t3);
      if (0 !== i3) {
        const r2 = Rc.getComponent(t3);
        Pc.multiplyMatrices(n2.bones[r2].matrixWorld, n2.boneInverses[r2]), e2.addScaledVector(Ic.copy(Ac).applyMatrix4(Pc), i3);
      }
    }
    return e2.applyMatrix4(this.bindMatrixInverse);
  }
};
var Fc = class extends Lr {
  constructor() {
    super(), this.isBone = true, this.type = "Bone";
  }
};
var Bc = class extends yi {
  constructor(t2 = null, e2 = 1, n2 = 1, i2, r2, s2, a2, o2, l2 = 1003, c2 = 1003, h2, u2) {
    super(null, s2, a2, o2, l2, c2, i2, r2, h2, u2), this.isDataTexture = true, this.image = { data: t2, width: e2, height: n2 }, this.generateMipmaps = false, this.flipY = false, this.unpackAlignment = 1;
  }
};
var zc = new sr();
var kc = new sr();
var Vc = class _Vc {
  constructor(t2 = [], e2 = []) {
    this.uuid = Gn(), this.bones = t2.slice(0), this.boneInverses = e2, this.boneMatrices = null, this.boneTexture = null, this.init();
  }
  init() {
    const t2 = this.bones, e2 = this.boneInverses;
    if (this.boneMatrices = new Float32Array(16 * t2.length), 0 === e2.length) this.calculateInverses();
    else if (t2.length !== e2.length) {
      console.warn("THREE.Skeleton: Number of inverse bone matrices does not match amount of bones."), this.boneInverses = [];
      for (let t3 = 0, e3 = this.bones.length; t3 < e3; t3++) this.boneInverses.push(new sr());
    }
  }
  calculateInverses() {
    this.boneInverses.length = 0;
    for (let t2 = 0, e2 = this.bones.length; t2 < e2; t2++) {
      const e3 = new sr();
      this.bones[t2] && e3.copy(this.bones[t2].matrixWorld).invert(), this.boneInverses.push(e3);
    }
  }
  pose() {
    for (let t2 = 0, e2 = this.bones.length; t2 < e2; t2++) {
      const e3 = this.bones[t2];
      e3 && e3.matrixWorld.copy(this.boneInverses[t2]).invert();
    }
    for (let t2 = 0, e2 = this.bones.length; t2 < e2; t2++) {
      const e3 = this.bones[t2];
      e3 && (e3.parent && e3.parent.isBone ? (e3.matrix.copy(e3.parent.matrixWorld).invert(), e3.matrix.multiply(e3.matrixWorld)) : e3.matrix.copy(e3.matrixWorld), e3.matrix.decompose(e3.position, e3.quaternion, e3.scale));
    }
  }
  update() {
    const t2 = this.bones, e2 = this.boneInverses, n2 = this.boneMatrices, i2 = this.boneTexture;
    for (let i3 = 0, r2 = t2.length; i3 < r2; i3++) {
      const r3 = t2[i3] ? t2[i3].matrixWorld : kc;
      zc.multiplyMatrices(r3, e2[i3]), zc.toArray(n2, 16 * i3);
    }
    null !== i2 && (i2.needsUpdate = true);
  }
  clone() {
    return new _Vc(this.bones, this.boneInverses);
  }
  computeBoneTexture() {
    let t2 = Math.sqrt(4 * this.bones.length);
    t2 = 4 * Math.ceil(t2 / 4), t2 = Math.max(t2, 4);
    const e2 = new Float32Array(t2 * t2 * 4);
    e2.set(this.boneMatrices);
    const n2 = new Bc(e2, t2, t2, kt, Lt);
    return n2.needsUpdate = true, this.boneMatrices = e2, this.boneTexture = n2, this;
  }
  getBoneByName(t2) {
    for (let e2 = 0, n2 = this.bones.length; e2 < n2; e2++) {
      const n3 = this.bones[e2];
      if (n3.name === t2) return n3;
    }
  }
  dispose() {
    null !== this.boneTexture && (this.boneTexture.dispose(), this.boneTexture = null);
  }
  fromJSON(t2, e2) {
    this.uuid = t2.uuid;
    for (let n2 = 0, i2 = t2.bones.length; n2 < i2; n2++) {
      const i3 = t2.bones[n2];
      let r2 = e2[i3];
      void 0 === r2 && (console.warn("THREE.Skeleton: No bone found with UUID:", i3), r2 = new Fc()), this.bones.push(r2), this.boneInverses.push(new sr().fromArray(t2.boneInverses[n2]));
    }
    return this.init(), this;
  }
  toJSON() {
    const t2 = { metadata: { version: 4.6, type: "Skeleton", generator: "Skeleton.toJSON" }, bones: [], boneInverses: [] };
    t2.uuid = this.uuid;
    const e2 = this.bones, n2 = this.boneInverses;
    for (let i2 = 0, r2 = e2.length; i2 < r2; i2++) {
      const r3 = e2[i2];
      t2.bones.push(r3.uuid);
      const s2 = n2[i2];
      t2.boneInverses.push(s2.toArray());
    }
    return t2;
  }
};
var Hc = class extends cs {
  constructor(t2, e2, n2, i2 = 1) {
    super(t2, e2, n2), this.isInstancedBufferAttribute = true, this.meshPerAttribute = i2;
  }
  copy(t2) {
    return super.copy(t2), this.meshPerAttribute = t2.meshPerAttribute, this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.meshPerAttribute = this.meshPerAttribute, t2.isInstancedBufferAttribute = true, t2;
  }
};
var Gc = new sr();
var Wc = new sr();
var Xc = [];
var jc = new Li();
var qc = new sr();
var Yc = new Bs();
var Zc = new Ji();
var Jc = class extends Bs {
  constructor(t2, e2, n2) {
    super(t2, e2), this.isInstancedMesh = true, this.instanceMatrix = new Hc(new Float32Array(16 * n2), 16), this.instanceColor = null, this.morphTexture = null, this.count = n2, this.boundingBox = null, this.boundingSphere = null;
    for (let t3 = 0; t3 < n2; t3++) this.setMatrixAt(t3, qc);
  }
  computeBoundingBox() {
    const t2 = this.geometry, e2 = this.count;
    null === this.boundingBox && (this.boundingBox = new Li()), null === t2.boundingBox && t2.computeBoundingBox(), this.boundingBox.makeEmpty();
    for (let n2 = 0; n2 < e2; n2++) this.getMatrixAt(n2, Gc), jc.copy(t2.boundingBox).applyMatrix4(Gc), this.boundingBox.union(jc);
  }
  computeBoundingSphere() {
    const t2 = this.geometry, e2 = this.count;
    null === this.boundingSphere && (this.boundingSphere = new Ji()), null === t2.boundingSphere && t2.computeBoundingSphere(), this.boundingSphere.makeEmpty();
    for (let n2 = 0; n2 < e2; n2++) this.getMatrixAt(n2, Gc), Zc.copy(t2.boundingSphere).applyMatrix4(Gc), this.boundingSphere.union(Zc);
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.instanceMatrix.copy(t2.instanceMatrix), null !== t2.morphTexture && (this.morphTexture = t2.morphTexture.clone()), null !== t2.instanceColor && (this.instanceColor = t2.instanceColor.clone()), this.count = t2.count, null !== t2.boundingBox && (this.boundingBox = t2.boundingBox.clone()), null !== t2.boundingSphere && (this.boundingSphere = t2.boundingSphere.clone()), this;
  }
  getColorAt(t2, e2) {
    e2.fromArray(this.instanceColor.array, 3 * t2);
  }
  getMatrixAt(t2, e2) {
    e2.fromArray(this.instanceMatrix.array, 16 * t2);
  }
  getMorphAt(t2, e2) {
    const n2 = e2.morphTargetInfluences, i2 = this.morphTexture.source.data.data, r2 = t2 * (n2.length + 1) + 1;
    for (let t3 = 0; t3 < n2.length; t3++) n2[t3] = i2[r2 + t3];
  }
  raycast(t2, e2) {
    const n2 = this.matrixWorld, i2 = this.count;
    if (Yc.geometry = this.geometry, Yc.material = this.material, void 0 !== Yc.material && (null === this.boundingSphere && this.computeBoundingSphere(), Zc.copy(this.boundingSphere), Zc.applyMatrix4(n2), false !== t2.ray.intersectsSphere(Zc))) for (let r2 = 0; r2 < i2; r2++) {
      this.getMatrixAt(r2, Gc), Wc.multiplyMatrices(n2, Gc), Yc.matrixWorld = Wc, Yc.raycast(t2, Xc);
      for (let t3 = 0, n3 = Xc.length; t3 < n3; t3++) {
        const n4 = Xc[t3];
        n4.instanceId = r2, n4.object = this, e2.push(n4);
      }
      Xc.length = 0;
    }
  }
  setColorAt(t2, e2) {
    null === this.instanceColor && (this.instanceColor = new Hc(new Float32Array(3 * this.instanceMatrix.count).fill(1), 3)), e2.toArray(this.instanceColor.array, 3 * t2);
  }
  setMatrixAt(t2, e2) {
    e2.toArray(this.instanceMatrix.array, 16 * t2);
  }
  setMorphAt(t2, e2) {
    const n2 = e2.morphTargetInfluences, i2 = n2.length + 1;
    null === this.morphTexture && (this.morphTexture = new Bc(new Float32Array(i2 * this.count), i2, this.count, Xt, Lt));
    const r2 = this.morphTexture.source.data.data;
    let s2 = 0;
    for (let t3 = 0; t3 < n2.length; t3++) s2 += n2[t3];
    const a2 = this.geometry.morphTargetsRelative ? 1 : 1 - s2, o2 = i2 * t2;
    r2[o2] = a2, r2.set(n2, o2 + 1);
  }
  updateMorphTargets() {
  }
  dispose() {
    return this.dispatchEvent({ type: "dispose" }), null !== this.morphTexture && (this.morphTexture.dispose(), this.morphTexture = null), this;
  }
};
function Kc(t2, e2) {
  return t2 - e2;
}
function $c(t2, e2) {
  return t2.z - e2.z;
}
function Qc(t2, e2) {
  return e2.z - t2.z;
}
var th = class {
  constructor() {
    this.index = 0, this.pool = [], this.list = [];
  }
  push(t2, e2, n2, i2) {
    const r2 = this.pool, s2 = this.list;
    this.index >= r2.length && r2.push({ start: -1, count: -1, z: -1, index: -1 });
    const a2 = r2[this.index];
    s2.push(a2), this.index++, a2.start = t2, a2.count = e2, a2.z = n2, a2.index = i2;
  }
  reset() {
    this.list.length = 0, this.index = 0;
  }
};
var eh = new sr();
var nh = new Kr(1, 1, 1);
var ih = new oa();
var rh = new Li();
var sh = new Ji();
var ah = new Ci();
var oh = new Ci();
var lh = new Ci();
var ch = new th();
var hh = new Bs();
var uh = [];
function dh(t2, e2, n2 = 0) {
  const i2 = e2.itemSize;
  if (t2.isInterleavedBufferAttribute || t2.array.constructor !== e2.array.constructor) {
    const r2 = t2.count;
    for (let s2 = 0; s2 < r2; s2++) for (let r3 = 0; r3 < i2; r3++) e2.setComponent(s2 + n2, r3, t2.getComponent(s2, r3));
  } else e2.array.set(t2.array, n2 * i2);
  e2.needsUpdate = true;
}
function ph(t2, e2) {
  if (t2.constructor !== e2.constructor) {
    const n2 = Math.min(t2.length, e2.length);
    for (let i2 = 0; i2 < n2; i2++) e2[i2] = t2[i2];
  } else {
    const n2 = Math.min(t2.length, e2.length);
    e2.set(new t2.constructor(t2.buffer, 0, n2));
  }
}
var mh = class extends Bs {
  get maxInstanceCount() {
    return this._maxInstanceCount;
  }
  get instanceCount() {
    return this._instanceInfo.length - this._availableInstanceIds.length;
  }
  get unusedVertexCount() {
    return this._maxVertexCount - this._nextVertexStart;
  }
  get unusedIndexCount() {
    return this._maxIndexCount - this._nextIndexStart;
  }
  constructor(t2, e2, n2 = 2 * e2, i2) {
    super(new Es(), i2), this.isBatchedMesh = true, this.perObjectFrustumCulled = true, this.sortObjects = true, this.boundingBox = null, this.boundingSphere = null, this.customSort = null, this._instanceInfo = [], this._geometryInfo = [], this._availableInstanceIds = [], this._availableGeometryIds = [], this._nextIndexStart = 0, this._nextVertexStart = 0, this._geometryCount = 0, this._visibilityChanged = true, this._geometryInitialized = false, this._maxInstanceCount = t2, this._maxVertexCount = e2, this._maxIndexCount = n2, this._multiDrawCounts = new Int32Array(t2), this._multiDrawStarts = new Int32Array(t2), this._multiDrawCount = 0, this._multiDrawInstances = null, this._matricesTexture = null, this._indirectTexture = null, this._colorsTexture = null, this._initMatricesTexture(), this._initIndirectTexture();
  }
  _initMatricesTexture() {
    let t2 = Math.sqrt(4 * this._maxInstanceCount);
    t2 = 4 * Math.ceil(t2 / 4), t2 = Math.max(t2, 4);
    const e2 = new Float32Array(t2 * t2 * 4), n2 = new Bc(e2, t2, t2, kt, Lt);
    this._matricesTexture = n2;
  }
  _initIndirectTexture() {
    let t2 = Math.sqrt(this._maxInstanceCount);
    t2 = Math.ceil(t2);
    const e2 = new Uint32Array(t2 * t2), n2 = new Bc(e2, t2, t2, jt, Pt);
    this._indirectTexture = n2;
  }
  _initColorsTexture() {
    let t2 = Math.sqrt(this._maxInstanceCount);
    t2 = Math.ceil(t2);
    const e2 = new Float32Array(t2 * t2 * 4).fill(1), n2 = new Bc(e2, t2, t2, kt, Lt);
    n2.colorSpace = ai.workingColorSpace, this._colorsTexture = n2;
  }
  _initializeGeometry(t2) {
    const e2 = this.geometry, n2 = this._maxVertexCount, i2 = this._maxIndexCount;
    if (false === this._geometryInitialized) {
      for (const i3 in t2.attributes) {
        const r2 = t2.getAttribute(i3), { array: s2, itemSize: a2, normalized: o2 } = r2, l2 = new s2.constructor(n2 * a2), c2 = new cs(l2, a2, o2);
        e2.setAttribute(i3, c2);
      }
      if (null !== t2.getIndex()) {
        const t3 = n2 > 65535 ? new Uint32Array(i2) : new Uint16Array(i2);
        e2.setIndex(new cs(t3, 1));
      }
      this._geometryInitialized = true;
    }
  }
  _validateGeometry(t2) {
    const e2 = this.geometry;
    if (Boolean(t2.getIndex()) !== Boolean(e2.getIndex())) throw new Error('BatchedMesh: All geometries must consistently have "index".');
    for (const n2 in e2.attributes) {
      if (!t2.hasAttribute(n2)) throw new Error(`BatchedMesh: Added geometry missing "${n2}". All geometries must have consistent attributes.`);
      const i2 = t2.getAttribute(n2), r2 = e2.getAttribute(n2);
      if (i2.itemSize !== r2.itemSize || i2.normalized !== r2.normalized) throw new Error("BatchedMesh: All attributes must have a consistent itemSize and normalized value.");
    }
  }
  setCustomSort(t2) {
    return this.customSort = t2, this;
  }
  computeBoundingBox() {
    null === this.boundingBox && (this.boundingBox = new Li());
    const t2 = this.boundingBox, e2 = this._instanceInfo;
    t2.makeEmpty();
    for (let n2 = 0, i2 = e2.length; n2 < i2; n2++) {
      if (false === e2[n2].active) continue;
      const i3 = e2[n2].geometryIndex;
      this.getMatrixAt(n2, eh), this.getBoundingBoxAt(i3, rh).applyMatrix4(eh), t2.union(rh);
    }
  }
  computeBoundingSphere() {
    null === this.boundingSphere && (this.boundingSphere = new Ji());
    const t2 = this.boundingSphere, e2 = this._instanceInfo;
    t2.makeEmpty();
    for (let n2 = 0, i2 = e2.length; n2 < i2; n2++) {
      if (false === e2[n2].active) continue;
      const i3 = e2[n2].geometryIndex;
      this.getMatrixAt(n2, eh), this.getBoundingSphereAt(i3, sh).applyMatrix4(eh), t2.union(sh);
    }
  }
  addInstance(t2) {
    if (this._instanceInfo.length >= this.maxInstanceCount && 0 === this._availableInstanceIds.length) throw new Error("BatchedMesh: Maximum item count reached.");
    const e2 = { visible: true, active: true, geometryIndex: t2 };
    let n2 = null;
    this._availableInstanceIds.length > 0 ? (this._availableInstanceIds.sort(Kc), n2 = this._availableInstanceIds.shift(), this._instanceInfo[n2] = e2) : (n2 = this._instanceInfo.length, this._instanceInfo.push(e2));
    const i2 = this._matricesTexture;
    eh.identity().toArray(i2.image.data, 16 * n2), i2.needsUpdate = true;
    const r2 = this._colorsTexture;
    return r2 && (nh.toArray(r2.image.data, 4 * n2), r2.needsUpdate = true), this._visibilityChanged = true, n2;
  }
  addGeometry(t2, e2 = -1, n2 = -1) {
    this._initializeGeometry(t2), this._validateGeometry(t2);
    const i2 = { vertexStart: -1, vertexCount: -1, reservedVertexCount: -1, indexStart: -1, indexCount: -1, reservedIndexCount: -1, start: -1, count: -1, boundingBox: null, boundingSphere: null, active: true }, r2 = this._geometryInfo;
    i2.vertexStart = this._nextVertexStart, i2.reservedVertexCount = -1 === e2 ? t2.getAttribute("position").count : e2;
    const s2 = t2.getIndex();
    if (null !== s2 && (i2.indexStart = this._nextIndexStart, i2.reservedIndexCount = -1 === n2 ? s2.count : n2), -1 !== i2.indexStart && i2.indexStart + i2.reservedIndexCount > this._maxIndexCount || i2.vertexStart + i2.reservedVertexCount > this._maxVertexCount) throw new Error("BatchedMesh: Reserved space request exceeds the maximum buffer size.");
    let a2;
    return this._availableGeometryIds.length > 0 ? (this._availableGeometryIds.sort(Kc), a2 = this._availableGeometryIds.shift(), r2[a2] = i2) : (a2 = this._geometryCount, this._geometryCount++, r2.push(i2)), this.setGeometryAt(a2, t2), this._nextIndexStart = i2.indexStart + i2.reservedIndexCount, this._nextVertexStart = i2.vertexStart + i2.reservedVertexCount, a2;
  }
  setGeometryAt(t2, e2) {
    if (t2 >= this._geometryCount) throw new Error("BatchedMesh: Maximum geometry count reached.");
    this._validateGeometry(e2);
    const n2 = this.geometry, i2 = null !== n2.getIndex(), r2 = n2.getIndex(), s2 = e2.getIndex(), a2 = this._geometryInfo[t2];
    if (i2 && s2.count > a2.reservedIndexCount || e2.attributes.position.count > a2.reservedVertexCount) throw new Error("BatchedMesh: Reserved space not large enough for provided geometry.");
    const o2 = a2.vertexStart, l2 = a2.reservedVertexCount;
    a2.vertexCount = e2.getAttribute("position").count;
    for (const t3 in n2.attributes) {
      const i3 = e2.getAttribute(t3), r3 = n2.getAttribute(t3);
      dh(i3, r3, o2);
      const s3 = i3.itemSize;
      for (let t4 = i3.count, e3 = l2; t4 < e3; t4++) {
        const e4 = o2 + t4;
        for (let t5 = 0; t5 < s3; t5++) r3.setComponent(e4, t5, 0);
      }
      r3.needsUpdate = true, r3.addUpdateRange(o2 * s3, l2 * s3);
    }
    if (i2) {
      const t3 = a2.indexStart, n3 = a2.reservedIndexCount;
      a2.indexCount = e2.getIndex().count;
      for (let e3 = 0; e3 < s2.count; e3++) r2.setX(t3 + e3, o2 + s2.getX(e3));
      for (let e3 = s2.count, i3 = n3; e3 < i3; e3++) r2.setX(t3 + e3, o2);
      r2.needsUpdate = true, r2.addUpdateRange(t3, a2.reservedIndexCount);
    }
    return a2.start = i2 ? a2.indexStart : a2.vertexStart, a2.count = i2 ? a2.indexCount : a2.vertexCount, a2.boundingBox = null, null !== e2.boundingBox && (a2.boundingBox = e2.boundingBox.clone()), a2.boundingSphere = null, null !== e2.boundingSphere && (a2.boundingSphere = e2.boundingSphere.clone()), this._visibilityChanged = true, t2;
  }
  deleteGeometry(t2) {
    const e2 = this._geometryInfo;
    if (t2 >= e2.length || false === e2[t2].active) return this;
    const n2 = this._instanceInfo;
    for (let e3 = 0, i2 = n2.length; e3 < i2; e3++) n2[e3].geometryIndex === t2 && this.deleteInstance(e3);
    return e2[t2].active = false, this._availableGeometryIds.push(t2), this._visibilityChanged = true, this;
  }
  deleteInstance(t2) {
    const e2 = this._instanceInfo;
    return t2 >= e2.length || false === e2[t2].active || (e2[t2].active = false, this._availableInstanceIds.push(t2), this._visibilityChanged = true), this;
  }
  optimize() {
    let t2 = 0, e2 = 0;
    const n2 = this._geometryInfo, i2 = n2.map((t3, e3) => e3).sort((t3, e3) => n2[t3].vertexStart - n2[e3].vertexStart), r2 = this.geometry;
    for (let s2 = 0, a2 = n2.length; s2 < a2; s2++) {
      const a3 = i2[s2], o2 = n2[a3];
      if (false !== o2.active) {
        if (null !== r2.index) {
          if (o2.indexStart !== e2) {
            const { indexStart: n3, vertexStart: i3, reservedIndexCount: s3 } = o2, a4 = r2.index, l2 = a4.array, c2 = t2 - i3;
            for (let t3 = n3; t3 < n3 + s3; t3++) l2[t3] = l2[t3] + c2;
            a4.array.copyWithin(e2, n3, n3 + s3), a4.addUpdateRange(e2, s3), o2.indexStart = e2;
          }
          e2 += o2.reservedIndexCount;
        }
        if (o2.vertexStart !== t2) {
          const { vertexStart: e3, reservedVertexCount: n3 } = o2, i3 = r2.attributes;
          for (const r3 in i3) {
            const s3 = i3[r3], { array: a4, itemSize: o3 } = s3;
            a4.copyWithin(t2 * o3, e3 * o3, (e3 + n3) * o3), s3.addUpdateRange(t2 * o3, n3 * o3);
          }
          o2.vertexStart = t2;
        }
        t2 += o2.reservedVertexCount, o2.start = r2.index ? o2.indexStart : o2.vertexStart, this._nextIndexStart = r2.index ? o2.indexStart + o2.reservedIndexCount : 0, this._nextVertexStart = o2.vertexStart + o2.reservedVertexCount;
      }
    }
    return this;
  }
  getBoundingBoxAt(t2, e2) {
    if (t2 >= this._geometryCount) return null;
    const n2 = this.geometry, i2 = this._geometryInfo[t2];
    if (null === i2.boundingBox) {
      const t3 = new Li(), e3 = n2.index, r2 = n2.attributes.position;
      for (let n3 = i2.start, s2 = i2.start + i2.count; n3 < s2; n3++) {
        let i3 = n3;
        e3 && (i3 = e3.getX(i3)), t3.expandByPoint(ah.fromBufferAttribute(r2, i3));
      }
      i2.boundingBox = t3;
    }
    return e2.copy(i2.boundingBox), e2;
  }
  getBoundingSphereAt(t2, e2) {
    if (t2 >= this._geometryCount) return null;
    const n2 = this.geometry, i2 = this._geometryInfo[t2];
    if (null === i2.boundingSphere) {
      const e3 = new Ji();
      this.getBoundingBoxAt(t2, rh), rh.getCenter(e3.center);
      const r2 = n2.index, s2 = n2.attributes.position;
      let a2 = 0;
      for (let t3 = i2.start, n3 = i2.start + i2.count; t3 < n3; t3++) {
        let n4 = t3;
        r2 && (n4 = r2.getX(n4)), ah.fromBufferAttribute(s2, n4), a2 = Math.max(a2, e3.center.distanceToSquared(ah));
      }
      e3.radius = Math.sqrt(a2), i2.boundingSphere = e3;
    }
    return e2.copy(i2.boundingSphere), e2;
  }
  setMatrixAt(t2, e2) {
    const n2 = this._instanceInfo, i2 = this._matricesTexture, r2 = this._matricesTexture.image.data;
    return t2 >= n2.length || false === n2[t2].active || (e2.toArray(r2, 16 * t2), i2.needsUpdate = true), this;
  }
  getMatrixAt(t2, e2) {
    const n2 = this._instanceInfo, i2 = this._matricesTexture.image.data;
    return t2 >= n2.length || false === n2[t2].active ? null : e2.fromArray(i2, 16 * t2);
  }
  setColorAt(t2, e2) {
    null === this._colorsTexture && this._initColorsTexture();
    const n2 = this._colorsTexture, i2 = this._colorsTexture.image.data, r2 = this._instanceInfo;
    return t2 >= r2.length || false === r2[t2].active || (e2.toArray(i2, 4 * t2), n2.needsUpdate = true), this;
  }
  getColorAt(t2, e2) {
    const n2 = this._colorsTexture.image.data, i2 = this._instanceInfo;
    return t2 >= i2.length || false === i2[t2].active ? null : e2.fromArray(n2, 4 * t2);
  }
  setVisibleAt(t2, e2) {
    const n2 = this._instanceInfo;
    return t2 >= n2.length || false === n2[t2].active || n2[t2].visible === e2 || (n2[t2].visible = e2, this._visibilityChanged = true), this;
  }
  getVisibleAt(t2) {
    const e2 = this._instanceInfo;
    return !(t2 >= e2.length || false === e2[t2].active) && e2[t2].visible;
  }
  setGeometryIdAt(t2, e2) {
    const n2 = this._instanceInfo, i2 = this._geometryInfo;
    return t2 >= n2.length || false === n2[t2].active || e2 >= i2.length || false === i2[e2].active ? null : (n2[t2].geometryIndex = e2, this);
  }
  getGeometryIdAt(t2) {
    const e2 = this._instanceInfo;
    return t2 >= e2.length || false === e2[t2].active ? -1 : e2[t2].geometryIndex;
  }
  getGeometryRangeAt(t2, e2 = {}) {
    if (t2 < 0 || t2 >= this._geometryCount) return null;
    const n2 = this._geometryInfo[t2];
    return e2.vertexStart = n2.vertexStart, e2.vertexCount = n2.vertexCount, e2.reservedVertexCount = n2.reservedVertexCount, e2.indexStart = n2.indexStart, e2.indexCount = n2.indexCount, e2.reservedIndexCount = n2.reservedIndexCount, e2.start = n2.start, e2.count = n2.count, e2;
  }
  setInstanceCount(t2) {
    const e2 = this._availableInstanceIds, n2 = this._instanceInfo;
    for (e2.sort(Kc); e2[e2.length - 1] === n2.length; ) n2.pop(), e2.pop();
    if (t2 < n2.length) throw new Error(`BatchedMesh: Instance ids outside the range ${t2} are being used. Cannot shrink instance count.`);
    const i2 = new Int32Array(t2), r2 = new Int32Array(t2);
    ph(this._multiDrawCounts, i2), ph(this._multiDrawStarts, r2), this._multiDrawCounts = i2, this._multiDrawStarts = r2, this._maxInstanceCount = t2;
    const s2 = this._indirectTexture, a2 = this._matricesTexture, o2 = this._colorsTexture;
    s2.dispose(), this._initIndirectTexture(), ph(s2.image.data, this._indirectTexture.image.data), a2.dispose(), this._initMatricesTexture(), ph(a2.image.data, this._matricesTexture.image.data), o2 && (o2.dispose(), this._initColorsTexture(), ph(o2.image.data, this._colorsTexture.image.data));
  }
  setGeometrySize(t2, e2) {
    const n2 = [...this._geometryInfo].filter((t3) => t3.active);
    if (Math.max(...n2.map((t3) => t3.vertexStart + t3.reservedVertexCount)) > t2) throw new Error(`BatchedMesh: Geometry vertex values are being used outside the range ${e2}. Cannot shrink further.`);
    if (this.geometry.index) {
      if (Math.max(...n2.map((t3) => t3.indexStart + t3.reservedIndexCount)) > e2) throw new Error(`BatchedMesh: Geometry index values are being used outside the range ${e2}. Cannot shrink further.`);
    }
    const i2 = this.geometry;
    i2.dispose(), this._maxVertexCount = t2, this._maxIndexCount = e2, this._geometryInitialized && (this._geometryInitialized = false, this.geometry = new Es(), this._initializeGeometry(i2));
    const r2 = this.geometry;
    i2.index && ph(i2.index.array, r2.index.array);
    for (const t3 in i2.attributes) ph(i2.attributes[t3].array, r2.attributes[t3].array);
  }
  raycast(t2, e2) {
    const n2 = this._instanceInfo, i2 = this._geometryInfo, r2 = this.matrixWorld, s2 = this.geometry;
    hh.material = this.material, hh.geometry.index = s2.index, hh.geometry.attributes = s2.attributes, null === hh.geometry.boundingBox && (hh.geometry.boundingBox = new Li()), null === hh.geometry.boundingSphere && (hh.geometry.boundingSphere = new Ji());
    for (let s3 = 0, a2 = n2.length; s3 < a2; s3++) {
      if (!n2[s3].visible || !n2[s3].active) continue;
      const a3 = n2[s3].geometryIndex, o2 = i2[a3];
      hh.geometry.setDrawRange(o2.start, o2.count), this.getMatrixAt(s3, hh.matrixWorld).premultiply(r2), this.getBoundingBoxAt(a3, hh.geometry.boundingBox), this.getBoundingSphereAt(a3, hh.geometry.boundingSphere), hh.raycast(t2, uh);
      for (let t3 = 0, n3 = uh.length; t3 < n3; t3++) {
        const n4 = uh[t3];
        n4.object = this, n4.batchId = s3, e2.push(n4);
      }
      uh.length = 0;
    }
    hh.material = null, hh.geometry.index = null, hh.geometry.attributes = {}, hh.geometry.setDrawRange(0, 1 / 0);
  }
  copy(t2) {
    return super.copy(t2), this.geometry = t2.geometry.clone(), this.perObjectFrustumCulled = t2.perObjectFrustumCulled, this.sortObjects = t2.sortObjects, this.boundingBox = null !== t2.boundingBox ? t2.boundingBox.clone() : null, this.boundingSphere = null !== t2.boundingSphere ? t2.boundingSphere.clone() : null, this._geometryInfo = t2._geometryInfo.map((t3) => ({ ...t3, boundingBox: null !== t3.boundingBox ? t3.boundingBox.clone() : null, boundingSphere: null !== t3.boundingSphere ? t3.boundingSphere.clone() : null })), this._instanceInfo = t2._instanceInfo.map((t3) => ({ ...t3 })), this._maxInstanceCount = t2._maxInstanceCount, this._maxVertexCount = t2._maxVertexCount, this._maxIndexCount = t2._maxIndexCount, this._geometryInitialized = t2._geometryInitialized, this._geometryCount = t2._geometryCount, this._multiDrawCounts = t2._multiDrawCounts.slice(), this._multiDrawStarts = t2._multiDrawStarts.slice(), this._matricesTexture = t2._matricesTexture.clone(), this._matricesTexture.image.data = this._matricesTexture.image.data.slice(), null !== this._colorsTexture && (this._colorsTexture = t2._colorsTexture.clone(), this._colorsTexture.image.data = this._colorsTexture.image.data.slice()), this;
  }
  dispose() {
    return this.geometry.dispose(), this._matricesTexture.dispose(), this._matricesTexture = null, this._indirectTexture.dispose(), this._indirectTexture = null, null !== this._colorsTexture && (this._colorsTexture.dispose(), this._colorsTexture = null), this;
  }
  onBeforeRender(t2, e2, n2, i2, r2) {
    if (!this._visibilityChanged && !this.perObjectFrustumCulled && !this.sortObjects) return;
    const s2 = i2.getIndex(), a2 = null === s2 ? 1 : s2.array.BYTES_PER_ELEMENT, o2 = this._instanceInfo, l2 = this._multiDrawStarts, c2 = this._multiDrawCounts, h2 = this._geometryInfo, u2 = this.perObjectFrustumCulled, d2 = this._indirectTexture, p2 = d2.image.data;
    u2 && (eh.multiplyMatrices(n2.projectionMatrix, n2.matrixWorldInverse).multiply(this.matrixWorld), ih.setFromProjectionMatrix(eh, t2.coordinateSystem));
    let m2 = 0;
    if (this.sortObjects) {
      eh.copy(this.matrixWorld).invert(), ah.setFromMatrixPosition(n2.matrixWorld).applyMatrix4(eh), oh.set(0, 0, -1).transformDirection(n2.matrixWorld).transformDirection(eh);
      for (let t4 = 0, e4 = o2.length; t4 < e4; t4++) if (o2[t4].visible && o2[t4].active) {
        const e5 = o2[t4].geometryIndex;
        this.getMatrixAt(t4, eh), this.getBoundingSphereAt(e5, sh).applyMatrix4(eh);
        let n3 = false;
        if (u2 && (n3 = !ih.intersectsSphere(sh)), !n3) {
          const n4 = h2[e5], i3 = lh.subVectors(sh.center, ah).dot(oh);
          ch.push(n4.start, n4.count, i3, t4);
        }
      }
      const t3 = ch.list, e3 = this.customSort;
      null === e3 ? t3.sort(r2.transparent ? Qc : $c) : e3.call(this, t3, n2);
      for (let e4 = 0, n3 = t3.length; e4 < n3; e4++) {
        const n4 = t3[e4];
        l2[m2] = n4.start * a2, c2[m2] = n4.count, p2[m2] = n4.index, m2++;
      }
      ch.reset();
    } else for (let t3 = 0, e3 = o2.length; t3 < e3; t3++) if (o2[t3].visible && o2[t3].active) {
      const e4 = o2[t3].geometryIndex;
      let n3 = false;
      if (u2 && (this.getMatrixAt(t3, eh), this.getBoundingSphereAt(e4, sh).applyMatrix4(eh), n3 = !ih.intersectsSphere(sh)), !n3) {
        const n4 = h2[e4];
        l2[m2] = n4.start * a2, c2[m2] = n4.count, p2[m2] = t3, m2++;
      }
    }
    d2.needsUpdate = true, this._multiDrawCount = m2, this._visibilityChanged = false;
  }
  onBeforeShadow(t2, e2, n2, i2, r2, s2) {
    this.onBeforeRender(t2, null, i2, r2, s2);
  }
};
var fh = class extends ts {
  static get type() {
    return "LineBasicMaterial";
  }
  constructor(t2) {
    super(), this.isLineBasicMaterial = true, this.color = new Kr(16777215), this.map = null, this.linewidth = 1, this.linecap = "round", this.linejoin = "round", this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.map = t2.map, this.linewidth = t2.linewidth, this.linecap = t2.linecap, this.linejoin = t2.linejoin, this.fog = t2.fog, this;
  }
};
var gh = new Ci();
var vh = new Ci();
var _h = new sr();
var xh = new rr();
var yh = new Ji();
var Mh = new Ci();
var Sh = new Ci();
var bh = class extends Lr {
  constructor(t2 = new Es(), e2 = new fh()) {
    super(), this.isLine = true, this.type = "Line", this.geometry = t2, this.material = e2, this.updateMorphTargets();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.material = Array.isArray(t2.material) ? t2.material.slice() : t2.material, this.geometry = t2.geometry, this;
  }
  computeLineDistances() {
    const t2 = this.geometry;
    if (null === t2.index) {
      const e2 = t2.attributes.position, n2 = [0];
      for (let t3 = 1, i2 = e2.count; t3 < i2; t3++) gh.fromBufferAttribute(e2, t3 - 1), vh.fromBufferAttribute(e2, t3), n2[t3] = n2[t3 - 1], n2[t3] += gh.distanceTo(vh);
      t2.setAttribute("lineDistance", new _s(n2, 1));
    } else console.warn("THREE.Line.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");
    return this;
  }
  raycast(t2, e2) {
    const n2 = this.geometry, i2 = this.matrixWorld, r2 = t2.params.Line.threshold, s2 = n2.drawRange;
    if (null === n2.boundingSphere && n2.computeBoundingSphere(), yh.copy(n2.boundingSphere), yh.applyMatrix4(i2), yh.radius += r2, false === t2.ray.intersectsSphere(yh)) return;
    _h.copy(i2).invert(), xh.copy(t2.ray).applyMatrix4(_h);
    const a2 = r2 / ((this.scale.x + this.scale.y + this.scale.z) / 3), o2 = a2 * a2, l2 = this.isLineSegments ? 2 : 1, c2 = n2.index, h2 = n2.attributes.position;
    if (null !== c2) {
      const n3 = Math.max(0, s2.start), i3 = Math.min(c2.count, s2.start + s2.count);
      for (let r3 = n3, s3 = i3 - 1; r3 < s3; r3 += l2) {
        const n4 = c2.getX(r3), i4 = c2.getX(r3 + 1), s4 = Th(this, t2, xh, o2, n4, i4);
        s4 && e2.push(s4);
      }
      if (this.isLineLoop) {
        const r3 = c2.getX(i3 - 1), s3 = c2.getX(n3), a3 = Th(this, t2, xh, o2, r3, s3);
        a3 && e2.push(a3);
      }
    } else {
      const n3 = Math.max(0, s2.start), i3 = Math.min(h2.count, s2.start + s2.count);
      for (let r3 = n3, s3 = i3 - 1; r3 < s3; r3 += l2) {
        const n4 = Th(this, t2, xh, o2, r3, r3 + 1);
        n4 && e2.push(n4);
      }
      if (this.isLineLoop) {
        const r3 = Th(this, t2, xh, o2, i3 - 1, n3);
        r3 && e2.push(r3);
      }
    }
  }
  updateMorphTargets() {
    const t2 = this.geometry.morphAttributes, e2 = Object.keys(t2);
    if (e2.length > 0) {
      const n2 = t2[e2[0]];
      if (void 0 !== n2) {
        this.morphTargetInfluences = [], this.morphTargetDictionary = {};
        for (let t3 = 0, e3 = n2.length; t3 < e3; t3++) {
          const e4 = n2[t3].name || String(t3);
          this.morphTargetInfluences.push(0), this.morphTargetDictionary[e4] = t3;
        }
      }
    }
  }
};
function Th(t2, e2, n2, i2, r2, s2) {
  const a2 = t2.geometry.attributes.position;
  gh.fromBufferAttribute(a2, r2), vh.fromBufferAttribute(a2, s2);
  if (n2.distanceSqToSegment(gh, vh, Mh, Sh) > i2) return;
  Mh.applyMatrix4(t2.matrixWorld);
  const o2 = e2.ray.origin.distanceTo(Mh);
  return o2 < e2.near || o2 > e2.far ? void 0 : { distance: o2, point: Sh.clone().applyMatrix4(t2.matrixWorld), index: r2, face: null, faceIndex: null, barycoord: null, object: t2 };
}
var wh = new Ci();
var Eh = new Ci();
var Ah = class extends bh {
  constructor(t2, e2) {
    super(t2, e2), this.isLineSegments = true, this.type = "LineSegments";
  }
  computeLineDistances() {
    const t2 = this.geometry;
    if (null === t2.index) {
      const e2 = t2.attributes.position, n2 = [];
      for (let t3 = 0, i2 = e2.count; t3 < i2; t3 += 2) wh.fromBufferAttribute(e2, t3), Eh.fromBufferAttribute(e2, t3 + 1), n2[t3] = 0 === t3 ? 0 : n2[t3 - 1], n2[t3 + 1] = n2[t3] + wh.distanceTo(Eh);
      t2.setAttribute("lineDistance", new _s(n2, 1));
    } else console.warn("THREE.LineSegments.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");
    return this;
  }
};
var Rh = class extends bh {
  constructor(t2, e2) {
    super(t2, e2), this.isLineLoop = true, this.type = "LineLoop";
  }
};
var Ch = class extends ts {
  static get type() {
    return "PointsMaterial";
  }
  constructor(t2) {
    super(), this.isPointsMaterial = true, this.color = new Kr(16777215), this.map = null, this.alphaMap = null, this.size = 1, this.sizeAttenuation = true, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.map = t2.map, this.alphaMap = t2.alphaMap, this.size = t2.size, this.sizeAttenuation = t2.sizeAttenuation, this.fog = t2.fog, this;
  }
};
var Ih = new sr();
var Ph = new rr();
var Lh = new Ji();
var Uh = new Ci();
var Dh = class extends Lr {
  constructor(t2 = new Es(), e2 = new Ch()) {
    super(), this.isPoints = true, this.type = "Points", this.geometry = t2, this.material = e2, this.updateMorphTargets();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.material = Array.isArray(t2.material) ? t2.material.slice() : t2.material, this.geometry = t2.geometry, this;
  }
  raycast(t2, e2) {
    const n2 = this.geometry, i2 = this.matrixWorld, r2 = t2.params.Points.threshold, s2 = n2.drawRange;
    if (null === n2.boundingSphere && n2.computeBoundingSphere(), Lh.copy(n2.boundingSphere), Lh.applyMatrix4(i2), Lh.radius += r2, false === t2.ray.intersectsSphere(Lh)) return;
    Ih.copy(i2).invert(), Ph.copy(t2.ray).applyMatrix4(Ih);
    const a2 = r2 / ((this.scale.x + this.scale.y + this.scale.z) / 3), o2 = a2 * a2, l2 = n2.index, c2 = n2.attributes.position;
    if (null !== l2) {
      for (let n3 = Math.max(0, s2.start), r3 = Math.min(l2.count, s2.start + s2.count); n3 < r3; n3++) {
        const r4 = l2.getX(n3);
        Uh.fromBufferAttribute(c2, r4), Nh(Uh, r4, o2, i2, t2, e2, this);
      }
    } else {
      for (let n3 = Math.max(0, s2.start), r3 = Math.min(c2.count, s2.start + s2.count); n3 < r3; n3++) Uh.fromBufferAttribute(c2, n3), Nh(Uh, n3, o2, i2, t2, e2, this);
    }
  }
  updateMorphTargets() {
    const t2 = this.geometry.morphAttributes, e2 = Object.keys(t2);
    if (e2.length > 0) {
      const n2 = t2[e2[0]];
      if (void 0 !== n2) {
        this.morphTargetInfluences = [], this.morphTargetDictionary = {};
        for (let t3 = 0, e3 = n2.length; t3 < e3; t3++) {
          const e4 = n2[t3].name || String(t3);
          this.morphTargetInfluences.push(0), this.morphTargetDictionary[e4] = t3;
        }
      }
    }
  }
};
function Nh(t2, e2, n2, i2, r2, s2, a2) {
  const o2 = Ph.distanceSqToPoint(t2);
  if (o2 < n2) {
    const n3 = new Ci();
    Ph.closestPointToPoint(t2, n3), n3.applyMatrix4(i2);
    const l2 = r2.ray.origin.distanceTo(n3);
    if (l2 < r2.near || l2 > r2.far) return;
    s2.push({ distance: l2, distanceToRay: Math.sqrt(o2), point: n3, index: e2, face: null, faceIndex: null, barycoord: null, object: a2 });
  }
}
var Oh = class extends yi {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2) {
    super(t2, e2, n2, i2, r2, s2, a2, o2, l2), this.isVideoTexture = true, this.minFilter = void 0 !== s2 ? s2 : Mt, this.magFilter = void 0 !== r2 ? r2 : Mt, this.generateMipmaps = false;
    const c2 = this;
    "requestVideoFrameCallback" in t2 && t2.requestVideoFrameCallback(function e3() {
      c2.needsUpdate = true, t2.requestVideoFrameCallback(e3);
    });
  }
  clone() {
    return new this.constructor(this.image).copy(this);
  }
  update() {
    const t2 = this.image;
    false === "requestVideoFrameCallback" in t2 && t2.readyState >= t2.HAVE_CURRENT_DATA && (this.needsUpdate = true);
  }
};
var Fh = class extends yi {
  constructor(t2, e2) {
    super({ width: t2, height: e2 }), this.isFramebufferTexture = true, this.magFilter = gt, this.minFilter = gt, this.generateMipmaps = false, this.needsUpdate = true;
  }
};
var Bh = class extends yi {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2, c2, h2, u2) {
    super(null, s2, a2, o2, l2, c2, i2, r2, h2, u2), this.isCompressedTexture = true, this.image = { width: e2, height: n2 }, this.mipmaps = t2, this.flipY = false, this.generateMipmaps = false;
  }
};
var zh = class extends Bh {
  constructor(t2, e2, n2, i2, r2, s2) {
    super(t2, e2, n2, r2, s2), this.isCompressedArrayTexture = true, this.image.depth = i2, this.wrapR = mt, this.layerUpdates = /* @__PURE__ */ new Set();
  }
  addLayerUpdate(t2) {
    this.layerUpdates.add(t2);
  }
  clearLayerUpdates() {
    this.layerUpdates.clear();
  }
};
var kh = class extends Bh {
  constructor(t2, e2, n2) {
    super(void 0, t2[0].width, t2[0].height, e2, n2, lt), this.isCompressedCubeTexture = true, this.isCubeTexture = true, this.image = t2;
  }
};
var Vh = class extends yi {
  constructor(t2, e2, n2, i2, r2, s2, a2, o2, l2) {
    super(t2, e2, n2, i2, r2, s2, a2, o2, l2), this.isCanvasTexture = true, this.needsUpdate = true;
  }
};
var Hh = class {
  constructor() {
    this.type = "Curve", this.arcLengthDivisions = 200;
  }
  getPoint() {
    return console.warn("THREE.Curve: .getPoint() not implemented."), null;
  }
  getPointAt(t2, e2) {
    const n2 = this.getUtoTmapping(t2);
    return this.getPoint(n2, e2);
  }
  getPoints(t2 = 5) {
    const e2 = [];
    for (let n2 = 0; n2 <= t2; n2++) e2.push(this.getPoint(n2 / t2));
    return e2;
  }
  getSpacedPoints(t2 = 5) {
    const e2 = [];
    for (let n2 = 0; n2 <= t2; n2++) e2.push(this.getPointAt(n2 / t2));
    return e2;
  }
  getLength() {
    const t2 = this.getLengths();
    return t2[t2.length - 1];
  }
  getLengths(t2 = this.arcLengthDivisions) {
    if (this.cacheArcLengths && this.cacheArcLengths.length === t2 + 1 && !this.needsUpdate) return this.cacheArcLengths;
    this.needsUpdate = false;
    const e2 = [];
    let n2, i2 = this.getPoint(0), r2 = 0;
    e2.push(0);
    for (let s2 = 1; s2 <= t2; s2++) n2 = this.getPoint(s2 / t2), r2 += n2.distanceTo(i2), e2.push(r2), i2 = n2;
    return this.cacheArcLengths = e2, e2;
  }
  updateArcLengths() {
    this.needsUpdate = true, this.getLengths();
  }
  getUtoTmapping(t2, e2) {
    const n2 = this.getLengths();
    let i2 = 0;
    const r2 = n2.length;
    let s2;
    s2 = e2 || t2 * n2[r2 - 1];
    let a2, o2 = 0, l2 = r2 - 1;
    for (; o2 <= l2; ) if (i2 = Math.floor(o2 + (l2 - o2) / 2), a2 = n2[i2] - s2, a2 < 0) o2 = i2 + 1;
    else {
      if (!(a2 > 0)) {
        l2 = i2;
        break;
      }
      l2 = i2 - 1;
    }
    if (i2 = l2, n2[i2] === s2) return i2 / (r2 - 1);
    const c2 = n2[i2];
    return (i2 + (s2 - c2) / (n2[i2 + 1] - c2)) / (r2 - 1);
  }
  getTangent(t2, e2) {
    const n2 = 1e-4;
    let i2 = t2 - n2, r2 = t2 + n2;
    i2 < 0 && (i2 = 0), r2 > 1 && (r2 = 1);
    const s2 = this.getPoint(i2), a2 = this.getPoint(r2), o2 = e2 || (s2.isVector2 ? new Jn() : new Ci());
    return o2.copy(a2).sub(s2).normalize(), o2;
  }
  getTangentAt(t2, e2) {
    const n2 = this.getUtoTmapping(t2);
    return this.getTangent(n2, e2);
  }
  computeFrenetFrames(t2, e2) {
    const n2 = new Ci(), i2 = [], r2 = [], s2 = [], a2 = new Ci(), o2 = new sr();
    for (let e3 = 0; e3 <= t2; e3++) {
      const n3 = e3 / t2;
      i2[e3] = this.getTangentAt(n3, new Ci());
    }
    r2[0] = new Ci(), s2[0] = new Ci();
    let l2 = Number.MAX_VALUE;
    const c2 = Math.abs(i2[0].x), h2 = Math.abs(i2[0].y), u2 = Math.abs(i2[0].z);
    c2 <= l2 && (l2 = c2, n2.set(1, 0, 0)), h2 <= l2 && (l2 = h2, n2.set(0, 1, 0)), u2 <= l2 && n2.set(0, 0, 1), a2.crossVectors(i2[0], n2).normalize(), r2[0].crossVectors(i2[0], a2), s2[0].crossVectors(i2[0], r2[0]);
    for (let e3 = 1; e3 <= t2; e3++) {
      if (r2[e3] = r2[e3 - 1].clone(), s2[e3] = s2[e3 - 1].clone(), a2.crossVectors(i2[e3 - 1], i2[e3]), a2.length() > Number.EPSILON) {
        a2.normalize();
        const t3 = Math.acos(Wn(i2[e3 - 1].dot(i2[e3]), -1, 1));
        r2[e3].applyMatrix4(o2.makeRotationAxis(a2, t3));
      }
      s2[e3].crossVectors(i2[e3], r2[e3]);
    }
    if (true === e2) {
      let e3 = Math.acos(Wn(r2[0].dot(r2[t2]), -1, 1));
      e3 /= t2, i2[0].dot(a2.crossVectors(r2[0], r2[t2])) > 0 && (e3 = -e3);
      for (let n3 = 1; n3 <= t2; n3++) r2[n3].applyMatrix4(o2.makeRotationAxis(i2[n3], e3 * n3)), s2[n3].crossVectors(i2[n3], r2[n3]);
    }
    return { tangents: i2, normals: r2, binormals: s2 };
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    return this.arcLengthDivisions = t2.arcLengthDivisions, this;
  }
  toJSON() {
    const t2 = { metadata: { version: 4.6, type: "Curve", generator: "Curve.toJSON" } };
    return t2.arcLengthDivisions = this.arcLengthDivisions, t2.type = this.type, t2;
  }
  fromJSON(t2) {
    return this.arcLengthDivisions = t2.arcLengthDivisions, this;
  }
};
var Gh = class extends Hh {
  constructor(t2 = 0, e2 = 0, n2 = 1, i2 = 1, r2 = 0, s2 = 2 * Math.PI, a2 = false, o2 = 0) {
    super(), this.isEllipseCurve = true, this.type = "EllipseCurve", this.aX = t2, this.aY = e2, this.xRadius = n2, this.yRadius = i2, this.aStartAngle = r2, this.aEndAngle = s2, this.aClockwise = a2, this.aRotation = o2;
  }
  getPoint(t2, e2 = new Jn()) {
    const n2 = e2, i2 = 2 * Math.PI;
    let r2 = this.aEndAngle - this.aStartAngle;
    const s2 = Math.abs(r2) < Number.EPSILON;
    for (; r2 < 0; ) r2 += i2;
    for (; r2 > i2; ) r2 -= i2;
    r2 < Number.EPSILON && (r2 = s2 ? 0 : i2), true !== this.aClockwise || s2 || (r2 === i2 ? r2 = -i2 : r2 -= i2);
    const a2 = this.aStartAngle + t2 * r2;
    let o2 = this.aX + this.xRadius * Math.cos(a2), l2 = this.aY + this.yRadius * Math.sin(a2);
    if (0 !== this.aRotation) {
      const t3 = Math.cos(this.aRotation), e3 = Math.sin(this.aRotation), n3 = o2 - this.aX, i3 = l2 - this.aY;
      o2 = n3 * t3 - i3 * e3 + this.aX, l2 = n3 * e3 + i3 * t3 + this.aY;
    }
    return n2.set(o2, l2);
  }
  copy(t2) {
    return super.copy(t2), this.aX = t2.aX, this.aY = t2.aY, this.xRadius = t2.xRadius, this.yRadius = t2.yRadius, this.aStartAngle = t2.aStartAngle, this.aEndAngle = t2.aEndAngle, this.aClockwise = t2.aClockwise, this.aRotation = t2.aRotation, this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.aX = this.aX, t2.aY = this.aY, t2.xRadius = this.xRadius, t2.yRadius = this.yRadius, t2.aStartAngle = this.aStartAngle, t2.aEndAngle = this.aEndAngle, t2.aClockwise = this.aClockwise, t2.aRotation = this.aRotation, t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.aX = t2.aX, this.aY = t2.aY, this.xRadius = t2.xRadius, this.yRadius = t2.yRadius, this.aStartAngle = t2.aStartAngle, this.aEndAngle = t2.aEndAngle, this.aClockwise = t2.aClockwise, this.aRotation = t2.aRotation, this;
  }
};
var Wh = class extends Gh {
  constructor(t2, e2, n2, i2, r2, s2) {
    super(t2, e2, n2, n2, i2, r2, s2), this.isArcCurve = true, this.type = "ArcCurve";
  }
};
function Xh() {
  let t2 = 0, e2 = 0, n2 = 0, i2 = 0;
  function r2(r3, s2, a2, o2) {
    t2 = r3, e2 = a2, n2 = -3 * r3 + 3 * s2 - 2 * a2 - o2, i2 = 2 * r3 - 2 * s2 + a2 + o2;
  }
  return { initCatmullRom: function(t3, e3, n3, i3, s2) {
    r2(e3, n3, s2 * (n3 - t3), s2 * (i3 - e3));
  }, initNonuniformCatmullRom: function(t3, e3, n3, i3, s2, a2, o2) {
    let l2 = (e3 - t3) / s2 - (n3 - t3) / (s2 + a2) + (n3 - e3) / a2, c2 = (n3 - e3) / a2 - (i3 - e3) / (a2 + o2) + (i3 - n3) / o2;
    l2 *= a2, c2 *= a2, r2(e3, n3, l2, c2);
  }, calc: function(r3) {
    const s2 = r3 * r3;
    return t2 + e2 * r3 + n2 * s2 + i2 * (s2 * r3);
  } };
}
var jh = new Ci();
var qh = new Xh();
var Yh = new Xh();
var Zh = new Xh();
var Jh = class extends Hh {
  constructor(t2 = [], e2 = false, n2 = "centripetal", i2 = 0.5) {
    super(), this.isCatmullRomCurve3 = true, this.type = "CatmullRomCurve3", this.points = t2, this.closed = e2, this.curveType = n2, this.tension = i2;
  }
  getPoint(t2, e2 = new Ci()) {
    const n2 = e2, i2 = this.points, r2 = i2.length, s2 = (r2 - (this.closed ? 0 : 1)) * t2;
    let a2, o2, l2 = Math.floor(s2), c2 = s2 - l2;
    this.closed ? l2 += l2 > 0 ? 0 : (Math.floor(Math.abs(l2) / r2) + 1) * r2 : 0 === c2 && l2 === r2 - 1 && (l2 = r2 - 2, c2 = 1), this.closed || l2 > 0 ? a2 = i2[(l2 - 1) % r2] : (jh.subVectors(i2[0], i2[1]).add(i2[0]), a2 = jh);
    const h2 = i2[l2 % r2], u2 = i2[(l2 + 1) % r2];
    if (this.closed || l2 + 2 < r2 ? o2 = i2[(l2 + 2) % r2] : (jh.subVectors(i2[r2 - 1], i2[r2 - 2]).add(i2[r2 - 1]), o2 = jh), "centripetal" === this.curveType || "chordal" === this.curveType) {
      const t3 = "chordal" === this.curveType ? 0.5 : 0.25;
      let e3 = Math.pow(a2.distanceToSquared(h2), t3), n3 = Math.pow(h2.distanceToSquared(u2), t3), i3 = Math.pow(u2.distanceToSquared(o2), t3);
      n3 < 1e-4 && (n3 = 1), e3 < 1e-4 && (e3 = n3), i3 < 1e-4 && (i3 = n3), qh.initNonuniformCatmullRom(a2.x, h2.x, u2.x, o2.x, e3, n3, i3), Yh.initNonuniformCatmullRom(a2.y, h2.y, u2.y, o2.y, e3, n3, i3), Zh.initNonuniformCatmullRom(a2.z, h2.z, u2.z, o2.z, e3, n3, i3);
    } else "catmullrom" === this.curveType && (qh.initCatmullRom(a2.x, h2.x, u2.x, o2.x, this.tension), Yh.initCatmullRom(a2.y, h2.y, u2.y, o2.y, this.tension), Zh.initCatmullRom(a2.z, h2.z, u2.z, o2.z, this.tension));
    return n2.set(qh.calc(c2), Yh.calc(c2), Zh.calc(c2)), n2;
  }
  copy(t2) {
    super.copy(t2), this.points = [];
    for (let e2 = 0, n2 = t2.points.length; e2 < n2; e2++) {
      const n3 = t2.points[e2];
      this.points.push(n3.clone());
    }
    return this.closed = t2.closed, this.curveType = t2.curveType, this.tension = t2.tension, this;
  }
  toJSON() {
    const t2 = super.toJSON();
    t2.points = [];
    for (let e2 = 0, n2 = this.points.length; e2 < n2; e2++) {
      const n3 = this.points[e2];
      t2.points.push(n3.toArray());
    }
    return t2.closed = this.closed, t2.curveType = this.curveType, t2.tension = this.tension, t2;
  }
  fromJSON(t2) {
    super.fromJSON(t2), this.points = [];
    for (let e2 = 0, n2 = t2.points.length; e2 < n2; e2++) {
      const n3 = t2.points[e2];
      this.points.push(new Ci().fromArray(n3));
    }
    return this.closed = t2.closed, this.curveType = t2.curveType, this.tension = t2.tension, this;
  }
};
function Kh(t2, e2, n2, i2, r2) {
  const s2 = 0.5 * (i2 - e2), a2 = 0.5 * (r2 - n2), o2 = t2 * t2;
  return (2 * n2 - 2 * i2 + s2 + a2) * (t2 * o2) + (-3 * n2 + 3 * i2 - 2 * s2 - a2) * o2 + s2 * t2 + n2;
}
function $h(t2, e2, n2, i2) {
  return function(t3, e3) {
    const n3 = 1 - t3;
    return n3 * n3 * e3;
  }(t2, e2) + function(t3, e3) {
    return 2 * (1 - t3) * t3 * e3;
  }(t2, n2) + function(t3, e3) {
    return t3 * t3 * e3;
  }(t2, i2);
}
function Qh(t2, e2, n2, i2, r2) {
  return function(t3, e3) {
    const n3 = 1 - t3;
    return n3 * n3 * n3 * e3;
  }(t2, e2) + function(t3, e3) {
    const n3 = 1 - t3;
    return 3 * n3 * n3 * t3 * e3;
  }(t2, n2) + function(t3, e3) {
    return 3 * (1 - t3) * t3 * t3 * e3;
  }(t2, i2) + function(t3, e3) {
    return t3 * t3 * t3 * e3;
  }(t2, r2);
}
var tu = class extends Hh {
  constructor(t2 = new Jn(), e2 = new Jn(), n2 = new Jn(), i2 = new Jn()) {
    super(), this.isCubicBezierCurve = true, this.type = "CubicBezierCurve", this.v0 = t2, this.v1 = e2, this.v2 = n2, this.v3 = i2;
  }
  getPoint(t2, e2 = new Jn()) {
    const n2 = e2, i2 = this.v0, r2 = this.v1, s2 = this.v2, a2 = this.v3;
    return n2.set(Qh(t2, i2.x, r2.x, s2.x, a2.x), Qh(t2, i2.y, r2.y, s2.y, a2.y)), n2;
  }
  copy(t2) {
    return super.copy(t2), this.v0.copy(t2.v0), this.v1.copy(t2.v1), this.v2.copy(t2.v2), this.v3.copy(t2.v3), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.v0 = this.v0.toArray(), t2.v1 = this.v1.toArray(), t2.v2 = this.v2.toArray(), t2.v3 = this.v3.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.v0.fromArray(t2.v0), this.v1.fromArray(t2.v1), this.v2.fromArray(t2.v2), this.v3.fromArray(t2.v3), this;
  }
};
var eu = class extends Hh {
  constructor(t2 = new Ci(), e2 = new Ci(), n2 = new Ci(), i2 = new Ci()) {
    super(), this.isCubicBezierCurve3 = true, this.type = "CubicBezierCurve3", this.v0 = t2, this.v1 = e2, this.v2 = n2, this.v3 = i2;
  }
  getPoint(t2, e2 = new Ci()) {
    const n2 = e2, i2 = this.v0, r2 = this.v1, s2 = this.v2, a2 = this.v3;
    return n2.set(Qh(t2, i2.x, r2.x, s2.x, a2.x), Qh(t2, i2.y, r2.y, s2.y, a2.y), Qh(t2, i2.z, r2.z, s2.z, a2.z)), n2;
  }
  copy(t2) {
    return super.copy(t2), this.v0.copy(t2.v0), this.v1.copy(t2.v1), this.v2.copy(t2.v2), this.v3.copy(t2.v3), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.v0 = this.v0.toArray(), t2.v1 = this.v1.toArray(), t2.v2 = this.v2.toArray(), t2.v3 = this.v3.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.v0.fromArray(t2.v0), this.v1.fromArray(t2.v1), this.v2.fromArray(t2.v2), this.v3.fromArray(t2.v3), this;
  }
};
var nu = class extends Hh {
  constructor(t2 = new Jn(), e2 = new Jn()) {
    super(), this.isLineCurve = true, this.type = "LineCurve", this.v1 = t2, this.v2 = e2;
  }
  getPoint(t2, e2 = new Jn()) {
    const n2 = e2;
    return 1 === t2 ? n2.copy(this.v2) : (n2.copy(this.v2).sub(this.v1), n2.multiplyScalar(t2).add(this.v1)), n2;
  }
  getPointAt(t2, e2) {
    return this.getPoint(t2, e2);
  }
  getTangent(t2, e2 = new Jn()) {
    return e2.subVectors(this.v2, this.v1).normalize();
  }
  getTangentAt(t2, e2) {
    return this.getTangent(t2, e2);
  }
  copy(t2) {
    return super.copy(t2), this.v1.copy(t2.v1), this.v2.copy(t2.v2), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.v1 = this.v1.toArray(), t2.v2 = this.v2.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.v1.fromArray(t2.v1), this.v2.fromArray(t2.v2), this;
  }
};
var iu = class extends Hh {
  constructor(t2 = new Ci(), e2 = new Ci()) {
    super(), this.isLineCurve3 = true, this.type = "LineCurve3", this.v1 = t2, this.v2 = e2;
  }
  getPoint(t2, e2 = new Ci()) {
    const n2 = e2;
    return 1 === t2 ? n2.copy(this.v2) : (n2.copy(this.v2).sub(this.v1), n2.multiplyScalar(t2).add(this.v1)), n2;
  }
  getPointAt(t2, e2) {
    return this.getPoint(t2, e2);
  }
  getTangent(t2, e2 = new Ci()) {
    return e2.subVectors(this.v2, this.v1).normalize();
  }
  getTangentAt(t2, e2) {
    return this.getTangent(t2, e2);
  }
  copy(t2) {
    return super.copy(t2), this.v1.copy(t2.v1), this.v2.copy(t2.v2), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.v1 = this.v1.toArray(), t2.v2 = this.v2.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.v1.fromArray(t2.v1), this.v2.fromArray(t2.v2), this;
  }
};
var ru = class extends Hh {
  constructor(t2 = new Jn(), e2 = new Jn(), n2 = new Jn()) {
    super(), this.isQuadraticBezierCurve = true, this.type = "QuadraticBezierCurve", this.v0 = t2, this.v1 = e2, this.v2 = n2;
  }
  getPoint(t2, e2 = new Jn()) {
    const n2 = e2, i2 = this.v0, r2 = this.v1, s2 = this.v2;
    return n2.set($h(t2, i2.x, r2.x, s2.x), $h(t2, i2.y, r2.y, s2.y)), n2;
  }
  copy(t2) {
    return super.copy(t2), this.v0.copy(t2.v0), this.v1.copy(t2.v1), this.v2.copy(t2.v2), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.v0 = this.v0.toArray(), t2.v1 = this.v1.toArray(), t2.v2 = this.v2.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.v0.fromArray(t2.v0), this.v1.fromArray(t2.v1), this.v2.fromArray(t2.v2), this;
  }
};
var su = class extends Hh {
  constructor(t2 = new Ci(), e2 = new Ci(), n2 = new Ci()) {
    super(), this.isQuadraticBezierCurve3 = true, this.type = "QuadraticBezierCurve3", this.v0 = t2, this.v1 = e2, this.v2 = n2;
  }
  getPoint(t2, e2 = new Ci()) {
    const n2 = e2, i2 = this.v0, r2 = this.v1, s2 = this.v2;
    return n2.set($h(t2, i2.x, r2.x, s2.x), $h(t2, i2.y, r2.y, s2.y), $h(t2, i2.z, r2.z, s2.z)), n2;
  }
  copy(t2) {
    return super.copy(t2), this.v0.copy(t2.v0), this.v1.copy(t2.v1), this.v2.copy(t2.v2), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.v0 = this.v0.toArray(), t2.v1 = this.v1.toArray(), t2.v2 = this.v2.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.v0.fromArray(t2.v0), this.v1.fromArray(t2.v1), this.v2.fromArray(t2.v2), this;
  }
};
var au = class extends Hh {
  constructor(t2 = []) {
    super(), this.isSplineCurve = true, this.type = "SplineCurve", this.points = t2;
  }
  getPoint(t2, e2 = new Jn()) {
    const n2 = e2, i2 = this.points, r2 = (i2.length - 1) * t2, s2 = Math.floor(r2), a2 = r2 - s2, o2 = i2[0 === s2 ? s2 : s2 - 1], l2 = i2[s2], c2 = i2[s2 > i2.length - 2 ? i2.length - 1 : s2 + 1], h2 = i2[s2 > i2.length - 3 ? i2.length - 1 : s2 + 2];
    return n2.set(Kh(a2, o2.x, l2.x, c2.x, h2.x), Kh(a2, o2.y, l2.y, c2.y, h2.y)), n2;
  }
  copy(t2) {
    super.copy(t2), this.points = [];
    for (let e2 = 0, n2 = t2.points.length; e2 < n2; e2++) {
      const n3 = t2.points[e2];
      this.points.push(n3.clone());
    }
    return this;
  }
  toJSON() {
    const t2 = super.toJSON();
    t2.points = [];
    for (let e2 = 0, n2 = this.points.length; e2 < n2; e2++) {
      const n3 = this.points[e2];
      t2.points.push(n3.toArray());
    }
    return t2;
  }
  fromJSON(t2) {
    super.fromJSON(t2), this.points = [];
    for (let e2 = 0, n2 = t2.points.length; e2 < n2; e2++) {
      const n3 = t2.points[e2];
      this.points.push(new Jn().fromArray(n3));
    }
    return this;
  }
};
var ou = Object.freeze({ __proto__: null, ArcCurve: Wh, CatmullRomCurve3: Jh, CubicBezierCurve: tu, CubicBezierCurve3: eu, EllipseCurve: Gh, LineCurve: nu, LineCurve3: iu, QuadraticBezierCurve: ru, QuadraticBezierCurve3: su, SplineCurve: au });
var lu = class extends Hh {
  constructor() {
    super(), this.type = "CurvePath", this.curves = [], this.autoClose = false;
  }
  add(t2) {
    this.curves.push(t2);
  }
  closePath() {
    const t2 = this.curves[0].getPoint(0), e2 = this.curves[this.curves.length - 1].getPoint(1);
    if (!t2.equals(e2)) {
      const n2 = true === t2.isVector2 ? "LineCurve" : "LineCurve3";
      this.curves.push(new ou[n2](e2, t2));
    }
    return this;
  }
  getPoint(t2, e2) {
    const n2 = t2 * this.getLength(), i2 = this.getCurveLengths();
    let r2 = 0;
    for (; r2 < i2.length; ) {
      if (i2[r2] >= n2) {
        const t3 = i2[r2] - n2, s2 = this.curves[r2], a2 = s2.getLength(), o2 = 0 === a2 ? 0 : 1 - t3 / a2;
        return s2.getPointAt(o2, e2);
      }
      r2++;
    }
    return null;
  }
  getLength() {
    const t2 = this.getCurveLengths();
    return t2[t2.length - 1];
  }
  updateArcLengths() {
    this.needsUpdate = true, this.cacheLengths = null, this.getCurveLengths();
  }
  getCurveLengths() {
    if (this.cacheLengths && this.cacheLengths.length === this.curves.length) return this.cacheLengths;
    const t2 = [];
    let e2 = 0;
    for (let n2 = 0, i2 = this.curves.length; n2 < i2; n2++) e2 += this.curves[n2].getLength(), t2.push(e2);
    return this.cacheLengths = t2, t2;
  }
  getSpacedPoints(t2 = 40) {
    const e2 = [];
    for (let n2 = 0; n2 <= t2; n2++) e2.push(this.getPoint(n2 / t2));
    return this.autoClose && e2.push(e2[0]), e2;
  }
  getPoints(t2 = 12) {
    const e2 = [];
    let n2;
    for (let i2 = 0, r2 = this.curves; i2 < r2.length; i2++) {
      const s2 = r2[i2], a2 = s2.isEllipseCurve ? 2 * t2 : s2.isLineCurve || s2.isLineCurve3 ? 1 : s2.isSplineCurve ? t2 * s2.points.length : t2, o2 = s2.getPoints(a2);
      for (let t3 = 0; t3 < o2.length; t3++) {
        const i3 = o2[t3];
        n2 && n2.equals(i3) || (e2.push(i3), n2 = i3);
      }
    }
    return this.autoClose && e2.length > 1 && !e2[e2.length - 1].equals(e2[0]) && e2.push(e2[0]), e2;
  }
  copy(t2) {
    super.copy(t2), this.curves = [];
    for (let e2 = 0, n2 = t2.curves.length; e2 < n2; e2++) {
      const n3 = t2.curves[e2];
      this.curves.push(n3.clone());
    }
    return this.autoClose = t2.autoClose, this;
  }
  toJSON() {
    const t2 = super.toJSON();
    t2.autoClose = this.autoClose, t2.curves = [];
    for (let e2 = 0, n2 = this.curves.length; e2 < n2; e2++) {
      const n3 = this.curves[e2];
      t2.curves.push(n3.toJSON());
    }
    return t2;
  }
  fromJSON(t2) {
    super.fromJSON(t2), this.autoClose = t2.autoClose, this.curves = [];
    for (let e2 = 0, n2 = t2.curves.length; e2 < n2; e2++) {
      const n3 = t2.curves[e2];
      this.curves.push(new ou[n3.type]().fromJSON(n3));
    }
    return this;
  }
};
var cu = class extends lu {
  constructor(t2) {
    super(), this.type = "Path", this.currentPoint = new Jn(), t2 && this.setFromPoints(t2);
  }
  setFromPoints(t2) {
    this.moveTo(t2[0].x, t2[0].y);
    for (let e2 = 1, n2 = t2.length; e2 < n2; e2++) this.lineTo(t2[e2].x, t2[e2].y);
    return this;
  }
  moveTo(t2, e2) {
    return this.currentPoint.set(t2, e2), this;
  }
  lineTo(t2, e2) {
    const n2 = new nu(this.currentPoint.clone(), new Jn(t2, e2));
    return this.curves.push(n2), this.currentPoint.set(t2, e2), this;
  }
  quadraticCurveTo(t2, e2, n2, i2) {
    const r2 = new ru(this.currentPoint.clone(), new Jn(t2, e2), new Jn(n2, i2));
    return this.curves.push(r2), this.currentPoint.set(n2, i2), this;
  }
  bezierCurveTo(t2, e2, n2, i2, r2, s2) {
    const a2 = new tu(this.currentPoint.clone(), new Jn(t2, e2), new Jn(n2, i2), new Jn(r2, s2));
    return this.curves.push(a2), this.currentPoint.set(r2, s2), this;
  }
  splineThru(t2) {
    const e2 = [this.currentPoint.clone()].concat(t2), n2 = new au(e2);
    return this.curves.push(n2), this.currentPoint.copy(t2[t2.length - 1]), this;
  }
  arc(t2, e2, n2, i2, r2, s2) {
    const a2 = this.currentPoint.x, o2 = this.currentPoint.y;
    return this.absarc(t2 + a2, e2 + o2, n2, i2, r2, s2), this;
  }
  absarc(t2, e2, n2, i2, r2, s2) {
    return this.absellipse(t2, e2, n2, n2, i2, r2, s2), this;
  }
  ellipse(t2, e2, n2, i2, r2, s2, a2, o2) {
    const l2 = this.currentPoint.x, c2 = this.currentPoint.y;
    return this.absellipse(t2 + l2, e2 + c2, n2, i2, r2, s2, a2, o2), this;
  }
  absellipse(t2, e2, n2, i2, r2, s2, a2, o2) {
    const l2 = new Gh(t2, e2, n2, i2, r2, s2, a2, o2);
    if (this.curves.length > 0) {
      const t3 = l2.getPoint(0);
      t3.equals(this.currentPoint) || this.lineTo(t3.x, t3.y);
    }
    this.curves.push(l2);
    const c2 = l2.getPoint(1);
    return this.currentPoint.copy(c2), this;
  }
  copy(t2) {
    return super.copy(t2), this.currentPoint.copy(t2.currentPoint), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.currentPoint = this.currentPoint.toArray(), t2;
  }
  fromJSON(t2) {
    return super.fromJSON(t2), this.currentPoint.fromArray(t2.currentPoint), this;
  }
};
var hu = class _hu extends Es {
  constructor(t2 = [new Jn(0, -0.5), new Jn(0.5, 0), new Jn(0, 0.5)], e2 = 12, n2 = 0, i2 = 2 * Math.PI) {
    super(), this.type = "LatheGeometry", this.parameters = { points: t2, segments: e2, phiStart: n2, phiLength: i2 }, e2 = Math.floor(e2), i2 = Wn(i2, 0, 2 * Math.PI);
    const r2 = [], s2 = [], a2 = [], o2 = [], l2 = [], c2 = 1 / e2, h2 = new Ci(), u2 = new Jn(), d2 = new Ci(), p2 = new Ci(), m2 = new Ci();
    let f2 = 0, g2 = 0;
    for (let e3 = 0; e3 <= t2.length - 1; e3++) switch (e3) {
      case 0:
        f2 = t2[e3 + 1].x - t2[e3].x, g2 = t2[e3 + 1].y - t2[e3].y, d2.x = 1 * g2, d2.y = -f2, d2.z = 0 * g2, m2.copy(d2), d2.normalize(), o2.push(d2.x, d2.y, d2.z);
        break;
      case t2.length - 1:
        o2.push(m2.x, m2.y, m2.z);
        break;
      default:
        f2 = t2[e3 + 1].x - t2[e3].x, g2 = t2[e3 + 1].y - t2[e3].y, d2.x = 1 * g2, d2.y = -f2, d2.z = 0 * g2, p2.copy(d2), d2.x += m2.x, d2.y += m2.y, d2.z += m2.z, d2.normalize(), o2.push(d2.x, d2.y, d2.z), m2.copy(p2);
    }
    for (let r3 = 0; r3 <= e2; r3++) {
      const d3 = n2 + r3 * c2 * i2, p3 = Math.sin(d3), m3 = Math.cos(d3);
      for (let n3 = 0; n3 <= t2.length - 1; n3++) {
        h2.x = t2[n3].x * p3, h2.y = t2[n3].y, h2.z = t2[n3].x * m3, s2.push(h2.x, h2.y, h2.z), u2.x = r3 / e2, u2.y = n3 / (t2.length - 1), a2.push(u2.x, u2.y);
        const i3 = o2[3 * n3 + 0] * p3, c3 = o2[3 * n3 + 1], d4 = o2[3 * n3 + 0] * m3;
        l2.push(i3, c3, d4);
      }
    }
    for (let n3 = 0; n3 < e2; n3++) for (let e3 = 0; e3 < t2.length - 1; e3++) {
      const i3 = e3 + n3 * t2.length, s3 = i3, a3 = i3 + t2.length, o3 = i3 + t2.length + 1, l3 = i3 + 1;
      r2.push(s3, a3, l3), r2.push(o3, l3, a3);
    }
    this.setIndex(r2), this.setAttribute("position", new _s(s2, 3)), this.setAttribute("uv", new _s(a2, 2)), this.setAttribute("normal", new _s(l2, 3));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _hu(t2.points, t2.segments, t2.phiStart, t2.phiLength);
  }
};
var uu = class _uu extends hu {
  constructor(t2 = 1, e2 = 1, n2 = 4, i2 = 8) {
    const r2 = new cu();
    r2.absarc(0, -e2 / 2, t2, 1.5 * Math.PI, 0), r2.absarc(0, e2 / 2, t2, 0, 0.5 * Math.PI), super(r2.getPoints(n2), i2), this.type = "CapsuleGeometry", this.parameters = { radius: t2, length: e2, capSegments: n2, radialSegments: i2 };
  }
  static fromJSON(t2) {
    return new _uu(t2.radius, t2.length, t2.capSegments, t2.radialSegments);
  }
};
var du = class _du extends Es {
  constructor(t2 = 1, e2 = 32, n2 = 0, i2 = 2 * Math.PI) {
    super(), this.type = "CircleGeometry", this.parameters = { radius: t2, segments: e2, thetaStart: n2, thetaLength: i2 }, e2 = Math.max(3, e2);
    const r2 = [], s2 = [], a2 = [], o2 = [], l2 = new Ci(), c2 = new Jn();
    s2.push(0, 0, 0), a2.push(0, 0, 1), o2.push(0.5, 0.5);
    for (let r3 = 0, h2 = 3; r3 <= e2; r3++, h2 += 3) {
      const u2 = n2 + r3 / e2 * i2;
      l2.x = t2 * Math.cos(u2), l2.y = t2 * Math.sin(u2), s2.push(l2.x, l2.y, l2.z), a2.push(0, 0, 1), c2.x = (s2[h2] / t2 + 1) / 2, c2.y = (s2[h2 + 1] / t2 + 1) / 2, o2.push(c2.x, c2.y);
    }
    for (let t3 = 1; t3 <= e2; t3++) r2.push(t3, t3 + 1, 0);
    this.setIndex(r2), this.setAttribute("position", new _s(s2, 3)), this.setAttribute("normal", new _s(a2, 3)), this.setAttribute("uv", new _s(o2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _du(t2.radius, t2.segments, t2.thetaStart, t2.thetaLength);
  }
};
var pu = class _pu extends Es {
  constructor(t2 = 1, e2 = 1, n2 = 1, i2 = 32, r2 = 1, s2 = false, a2 = 0, o2 = 2 * Math.PI) {
    super(), this.type = "CylinderGeometry", this.parameters = { radiusTop: t2, radiusBottom: e2, height: n2, radialSegments: i2, heightSegments: r2, openEnded: s2, thetaStart: a2, thetaLength: o2 };
    const l2 = this;
    i2 = Math.floor(i2), r2 = Math.floor(r2);
    const c2 = [], h2 = [], u2 = [], d2 = [];
    let p2 = 0;
    const m2 = [], f2 = n2 / 2;
    let g2 = 0;
    function v2(n3) {
      const r3 = p2, s3 = new Jn(), m3 = new Ci();
      let v3 = 0;
      const _2 = true === n3 ? t2 : e2, x2 = true === n3 ? 1 : -1;
      for (let t3 = 1; t3 <= i2; t3++) h2.push(0, f2 * x2, 0), u2.push(0, x2, 0), d2.push(0.5, 0.5), p2++;
      const y2 = p2;
      for (let t3 = 0; t3 <= i2; t3++) {
        const e3 = t3 / i2 * o2 + a2, n4 = Math.cos(e3), r4 = Math.sin(e3);
        m3.x = _2 * r4, m3.y = f2 * x2, m3.z = _2 * n4, h2.push(m3.x, m3.y, m3.z), u2.push(0, x2, 0), s3.x = 0.5 * n4 + 0.5, s3.y = 0.5 * r4 * x2 + 0.5, d2.push(s3.x, s3.y), p2++;
      }
      for (let t3 = 0; t3 < i2; t3++) {
        const e3 = r3 + t3, i3 = y2 + t3;
        true === n3 ? c2.push(i3, i3 + 1, e3) : c2.push(i3 + 1, i3, e3), v3 += 3;
      }
      l2.addGroup(g2, v3, true === n3 ? 1 : 2), g2 += v3;
    }
    !function() {
      const s3 = new Ci(), v3 = new Ci();
      let _2 = 0;
      const x2 = (e2 - t2) / n2;
      for (let l3 = 0; l3 <= r2; l3++) {
        const c3 = [], g3 = l3 / r2, _3 = g3 * (e2 - t2) + t2;
        for (let t3 = 0; t3 <= i2; t3++) {
          const e3 = t3 / i2, r3 = e3 * o2 + a2, l4 = Math.sin(r3), m3 = Math.cos(r3);
          v3.x = _3 * l4, v3.y = -g3 * n2 + f2, v3.z = _3 * m3, h2.push(v3.x, v3.y, v3.z), s3.set(l4, x2, m3).normalize(), u2.push(s3.x, s3.y, s3.z), d2.push(e3, 1 - g3), c3.push(p2++);
        }
        m2.push(c3);
      }
      for (let n3 = 0; n3 < i2; n3++) for (let i3 = 0; i3 < r2; i3++) {
        const s4 = m2[i3][n3], a3 = m2[i3 + 1][n3], o3 = m2[i3 + 1][n3 + 1], l3 = m2[i3][n3 + 1];
        (t2 > 0 || 0 !== i3) && (c2.push(s4, a3, l3), _2 += 3), (e2 > 0 || i3 !== r2 - 1) && (c2.push(a3, o3, l3), _2 += 3);
      }
      l2.addGroup(g2, _2, 0), g2 += _2;
    }(), false === s2 && (t2 > 0 && v2(true), e2 > 0 && v2(false)), this.setIndex(c2), this.setAttribute("position", new _s(h2, 3)), this.setAttribute("normal", new _s(u2, 3)), this.setAttribute("uv", new _s(d2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _pu(t2.radiusTop, t2.radiusBottom, t2.height, t2.radialSegments, t2.heightSegments, t2.openEnded, t2.thetaStart, t2.thetaLength);
  }
};
var mu = class _mu extends pu {
  constructor(t2 = 1, e2 = 1, n2 = 32, i2 = 1, r2 = false, s2 = 0, a2 = 2 * Math.PI) {
    super(0, t2, e2, n2, i2, r2, s2, a2), this.type = "ConeGeometry", this.parameters = { radius: t2, height: e2, radialSegments: n2, heightSegments: i2, openEnded: r2, thetaStart: s2, thetaLength: a2 };
  }
  static fromJSON(t2) {
    return new _mu(t2.radius, t2.height, t2.radialSegments, t2.heightSegments, t2.openEnded, t2.thetaStart, t2.thetaLength);
  }
};
var fu = class _fu extends Es {
  constructor(t2 = [], e2 = [], n2 = 1, i2 = 0) {
    super(), this.type = "PolyhedronGeometry", this.parameters = { vertices: t2, indices: e2, radius: n2, detail: i2 };
    const r2 = [], s2 = [];
    function a2(t3, e3, n3, i3) {
      const r3 = i3 + 1, s3 = [];
      for (let i4 = 0; i4 <= r3; i4++) {
        s3[i4] = [];
        const a3 = t3.clone().lerp(n3, i4 / r3), o3 = e3.clone().lerp(n3, i4 / r3), l3 = r3 - i4;
        for (let t4 = 0; t4 <= l3; t4++) s3[i4][t4] = 0 === t4 && i4 === r3 ? a3 : a3.clone().lerp(o3, t4 / l3);
      }
      for (let t4 = 0; t4 < r3; t4++) for (let e4 = 0; e4 < 2 * (r3 - t4) - 1; e4++) {
        const n4 = Math.floor(e4 / 2);
        e4 % 2 == 0 ? (o2(s3[t4][n4 + 1]), o2(s3[t4 + 1][n4]), o2(s3[t4][n4])) : (o2(s3[t4][n4 + 1]), o2(s3[t4 + 1][n4 + 1]), o2(s3[t4 + 1][n4]));
      }
    }
    function o2(t3) {
      r2.push(t3.x, t3.y, t3.z);
    }
    function l2(e3, n3) {
      const i3 = 3 * e3;
      n3.x = t2[i3 + 0], n3.y = t2[i3 + 1], n3.z = t2[i3 + 2];
    }
    function c2(t3, e3, n3, i3) {
      i3 < 0 && 1 === t3.x && (s2[e3] = t3.x - 1), 0 === n3.x && 0 === n3.z && (s2[e3] = i3 / 2 / Math.PI + 0.5);
    }
    function h2(t3) {
      return Math.atan2(t3.z, -t3.x);
    }
    !function(t3) {
      const n3 = new Ci(), i3 = new Ci(), r3 = new Ci();
      for (let s3 = 0; s3 < e2.length; s3 += 3) l2(e2[s3 + 0], n3), l2(e2[s3 + 1], i3), l2(e2[s3 + 2], r3), a2(n3, i3, r3, t3);
    }(i2), function(t3) {
      const e3 = new Ci();
      for (let n3 = 0; n3 < r2.length; n3 += 3) e3.x = r2[n3 + 0], e3.y = r2[n3 + 1], e3.z = r2[n3 + 2], e3.normalize().multiplyScalar(t3), r2[n3 + 0] = e3.x, r2[n3 + 1] = e3.y, r2[n3 + 2] = e3.z;
    }(n2), function() {
      const t3 = new Ci();
      for (let n3 = 0; n3 < r2.length; n3 += 3) {
        t3.x = r2[n3 + 0], t3.y = r2[n3 + 1], t3.z = r2[n3 + 2];
        const i3 = h2(t3) / 2 / Math.PI + 0.5, a3 = (e3 = t3, Math.atan2(-e3.y, Math.sqrt(e3.x * e3.x + e3.z * e3.z)) / Math.PI + 0.5);
        s2.push(i3, 1 - a3);
      }
      var e3;
      (function() {
        const t4 = new Ci(), e4 = new Ci(), n3 = new Ci(), i3 = new Ci(), a3 = new Jn(), o3 = new Jn(), l3 = new Jn();
        for (let u2 = 0, d2 = 0; u2 < r2.length; u2 += 9, d2 += 6) {
          t4.set(r2[u2 + 0], r2[u2 + 1], r2[u2 + 2]), e4.set(r2[u2 + 3], r2[u2 + 4], r2[u2 + 5]), n3.set(r2[u2 + 6], r2[u2 + 7], r2[u2 + 8]), a3.set(s2[d2 + 0], s2[d2 + 1]), o3.set(s2[d2 + 2], s2[d2 + 3]), l3.set(s2[d2 + 4], s2[d2 + 5]), i3.copy(t4).add(e4).add(n3).divideScalar(3);
          const p2 = h2(i3);
          c2(a3, d2 + 0, t4, p2), c2(o3, d2 + 2, e4, p2), c2(l3, d2 + 4, n3, p2);
        }
      })(), function() {
        for (let t4 = 0; t4 < s2.length; t4 += 6) {
          const e4 = s2[t4 + 0], n3 = s2[t4 + 2], i3 = s2[t4 + 4], r3 = Math.max(e4, n3, i3), a3 = Math.min(e4, n3, i3);
          r3 > 0.9 && a3 < 0.1 && (e4 < 0.2 && (s2[t4 + 0] += 1), n3 < 0.2 && (s2[t4 + 2] += 1), i3 < 0.2 && (s2[t4 + 4] += 1));
        }
      }();
    }(), this.setAttribute("position", new _s(r2, 3)), this.setAttribute("normal", new _s(r2.slice(), 3)), this.setAttribute("uv", new _s(s2, 2)), 0 === i2 ? this.computeVertexNormals() : this.normalizeNormals();
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _fu(t2.vertices, t2.indices, t2.radius, t2.details);
  }
};
var gu = class _gu extends fu {
  constructor(t2 = 1, e2 = 0) {
    const n2 = (1 + Math.sqrt(5)) / 2, i2 = 1 / n2;
    super([-1, -1, -1, -1, -1, 1, -1, 1, -1, -1, 1, 1, 1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1, 0, -i2, -n2, 0, -i2, n2, 0, i2, -n2, 0, i2, n2, -i2, -n2, 0, -i2, n2, 0, i2, -n2, 0, i2, n2, 0, -n2, 0, -i2, n2, 0, -i2, -n2, 0, i2, n2, 0, i2], [3, 11, 7, 3, 7, 15, 3, 15, 13, 7, 19, 17, 7, 17, 6, 7, 6, 15, 17, 4, 8, 17, 8, 10, 17, 10, 6, 8, 0, 16, 8, 16, 2, 8, 2, 10, 0, 12, 1, 0, 1, 18, 0, 18, 16, 6, 10, 2, 6, 2, 13, 6, 13, 15, 2, 16, 18, 2, 18, 3, 2, 3, 13, 18, 1, 9, 18, 9, 11, 18, 11, 3, 4, 14, 12, 4, 12, 0, 4, 0, 8, 11, 9, 5, 11, 5, 19, 11, 19, 7, 19, 5, 14, 19, 14, 4, 19, 4, 17, 1, 12, 14, 1, 14, 5, 1, 5, 9], t2, e2), this.type = "DodecahedronGeometry", this.parameters = { radius: t2, detail: e2 };
  }
  static fromJSON(t2) {
    return new _gu(t2.radius, t2.detail);
  }
};
var vu = new Ci();
var _u = new Ci();
var xu = new Ci();
var yu = new jr();
var Mu = class extends Es {
  constructor(t2 = null, e2 = 1) {
    if (super(), this.type = "EdgesGeometry", this.parameters = { geometry: t2, thresholdAngle: e2 }, null !== t2) {
      const n2 = 4, i2 = Math.pow(10, n2), r2 = Math.cos(Vn * e2), s2 = t2.getIndex(), a2 = t2.getAttribute("position"), o2 = s2 ? s2.count : a2.count, l2 = [0, 0, 0], c2 = ["a", "b", "c"], h2 = new Array(3), u2 = {}, d2 = [];
      for (let t3 = 0; t3 < o2; t3 += 3) {
        s2 ? (l2[0] = s2.getX(t3), l2[1] = s2.getX(t3 + 1), l2[2] = s2.getX(t3 + 2)) : (l2[0] = t3, l2[1] = t3 + 1, l2[2] = t3 + 2);
        const { a: e3, b: n3, c: o3 } = yu;
        if (e3.fromBufferAttribute(a2, l2[0]), n3.fromBufferAttribute(a2, l2[1]), o3.fromBufferAttribute(a2, l2[2]), yu.getNormal(xu), h2[0] = `${Math.round(e3.x * i2)},${Math.round(e3.y * i2)},${Math.round(e3.z * i2)}`, h2[1] = `${Math.round(n3.x * i2)},${Math.round(n3.y * i2)},${Math.round(n3.z * i2)}`, h2[2] = `${Math.round(o3.x * i2)},${Math.round(o3.y * i2)},${Math.round(o3.z * i2)}`, h2[0] !== h2[1] && h2[1] !== h2[2] && h2[2] !== h2[0]) for (let t4 = 0; t4 < 3; t4++) {
          const e4 = (t4 + 1) % 3, n4 = h2[t4], i3 = h2[e4], s3 = yu[c2[t4]], a3 = yu[c2[e4]], o4 = `${n4}_${i3}`, p2 = `${i3}_${n4}`;
          p2 in u2 && u2[p2] ? (xu.dot(u2[p2].normal) <= r2 && (d2.push(s3.x, s3.y, s3.z), d2.push(a3.x, a3.y, a3.z)), u2[p2] = null) : o4 in u2 || (u2[o4] = { index0: l2[t4], index1: l2[e4], normal: xu.clone() });
        }
      }
      for (const t3 in u2) if (u2[t3]) {
        const { index0: e3, index1: n3 } = u2[t3];
        vu.fromBufferAttribute(a2, e3), _u.fromBufferAttribute(a2, n3), d2.push(vu.x, vu.y, vu.z), d2.push(_u.x, _u.y, _u.z);
      }
      this.setAttribute("position", new _s(d2, 3));
    }
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
};
var Su = class extends cu {
  constructor(t2) {
    super(t2), this.uuid = Gn(), this.type = "Shape", this.holes = [];
  }
  getPointsHoles(t2) {
    const e2 = [];
    for (let n2 = 0, i2 = this.holes.length; n2 < i2; n2++) e2[n2] = this.holes[n2].getPoints(t2);
    return e2;
  }
  extractPoints(t2) {
    return { shape: this.getPoints(t2), holes: this.getPointsHoles(t2) };
  }
  copy(t2) {
    super.copy(t2), this.holes = [];
    for (let e2 = 0, n2 = t2.holes.length; e2 < n2; e2++) {
      const n3 = t2.holes[e2];
      this.holes.push(n3.clone());
    }
    return this;
  }
  toJSON() {
    const t2 = super.toJSON();
    t2.uuid = this.uuid, t2.holes = [];
    for (let e2 = 0, n2 = this.holes.length; e2 < n2; e2++) {
      const n3 = this.holes[e2];
      t2.holes.push(n3.toJSON());
    }
    return t2;
  }
  fromJSON(t2) {
    super.fromJSON(t2), this.uuid = t2.uuid, this.holes = [];
    for (let e2 = 0, n2 = t2.holes.length; e2 < n2; e2++) {
      const n3 = t2.holes[e2];
      this.holes.push(new cu().fromJSON(n3));
    }
    return this;
  }
};
var bu = function(t2, e2, n2 = 2) {
  const i2 = e2 && e2.length, r2 = i2 ? e2[0] * n2 : t2.length;
  let s2 = Tu(t2, 0, r2, n2, true);
  const a2 = [];
  if (!s2 || s2.next === s2.prev) return a2;
  let o2, l2, c2, h2, u2, d2, p2;
  if (i2 && (s2 = function(t3, e3, n3, i3) {
    const r3 = [];
    let s3, a3, o3, l3, c3;
    for (s3 = 0, a3 = e3.length; s3 < a3; s3++) o3 = e3[s3] * i3, l3 = s3 < a3 - 1 ? e3[s3 + 1] * i3 : t3.length, c3 = Tu(t3, o3, l3, i3, false), c3 === c3.next && (c3.steiner = true), r3.push(Nu(c3));
    for (r3.sort(Pu), s3 = 0; s3 < r3.length; s3++) n3 = Lu(r3[s3], n3);
    return n3;
  }(t2, e2, s2, n2)), t2.length > 80 * n2) {
    o2 = c2 = t2[0], l2 = h2 = t2[1];
    for (let e3 = n2; e3 < r2; e3 += n2) u2 = t2[e3], d2 = t2[e3 + 1], u2 < o2 && (o2 = u2), d2 < l2 && (l2 = d2), u2 > c2 && (c2 = u2), d2 > h2 && (h2 = d2);
    p2 = Math.max(c2 - o2, h2 - l2), p2 = 0 !== p2 ? 32767 / p2 : 0;
  }
  return Eu(s2, a2, n2, o2, l2, p2, 0), a2;
};
function Tu(t2, e2, n2, i2, r2) {
  let s2, a2;
  if (r2 === function(t3, e3, n3, i3) {
    let r3 = 0;
    for (let s3 = e3, a3 = n3 - i3; s3 < n3; s3 += i3) r3 += (t3[a3] - t3[s3]) * (t3[s3 + 1] + t3[a3 + 1]), a3 = s3;
    return r3;
  }(t2, e2, n2, i2) > 0) for (s2 = e2; s2 < n2; s2 += i2) a2 = Xu(s2, t2[s2], t2[s2 + 1], a2);
  else for (s2 = n2 - i2; s2 >= e2; s2 -= i2) a2 = Xu(s2, t2[s2], t2[s2 + 1], a2);
  return a2 && zu(a2, a2.next) && (ju(a2), a2 = a2.next), a2;
}
function wu(t2, e2) {
  if (!t2) return t2;
  e2 || (e2 = t2);
  let n2, i2 = t2;
  do {
    if (n2 = false, i2.steiner || !zu(i2, i2.next) && 0 !== Bu(i2.prev, i2, i2.next)) i2 = i2.next;
    else {
      if (ju(i2), i2 = e2 = i2.prev, i2 === i2.next) break;
      n2 = true;
    }
  } while (n2 || i2 !== e2);
  return e2;
}
function Eu(t2, e2, n2, i2, r2, s2, a2) {
  if (!t2) return;
  !a2 && s2 && function(t3, e3, n3, i3) {
    let r3 = t3;
    do {
      0 === r3.z && (r3.z = Du(r3.x, r3.y, e3, n3, i3)), r3.prevZ = r3.prev, r3.nextZ = r3.next, r3 = r3.next;
    } while (r3 !== t3);
    r3.prevZ.nextZ = null, r3.prevZ = null, function(t4) {
      let e4, n4, i4, r4, s3, a3, o3, l3, c3 = 1;
      do {
        for (n4 = t4, t4 = null, s3 = null, a3 = 0; n4; ) {
          for (a3++, i4 = n4, o3 = 0, e4 = 0; e4 < c3 && (o3++, i4 = i4.nextZ, i4); e4++) ;
          for (l3 = c3; o3 > 0 || l3 > 0 && i4; ) 0 !== o3 && (0 === l3 || !i4 || n4.z <= i4.z) ? (r4 = n4, n4 = n4.nextZ, o3--) : (r4 = i4, i4 = i4.nextZ, l3--), s3 ? s3.nextZ = r4 : t4 = r4, r4.prevZ = s3, s3 = r4;
          n4 = i4;
        }
        s3.nextZ = null, c3 *= 2;
      } while (a3 > 1);
    }(r3);
  }(t2, i2, r2, s2);
  let o2, l2, c2 = t2;
  for (; t2.prev !== t2.next; ) if (o2 = t2.prev, l2 = t2.next, s2 ? Ru(t2, i2, r2, s2) : Au(t2)) e2.push(o2.i / n2 | 0), e2.push(t2.i / n2 | 0), e2.push(l2.i / n2 | 0), ju(t2), t2 = l2.next, c2 = l2.next;
  else if ((t2 = l2) === c2) {
    a2 ? 1 === a2 ? Eu(t2 = Cu(wu(t2), e2, n2), e2, n2, i2, r2, s2, 2) : 2 === a2 && Iu(t2, e2, n2, i2, r2, s2) : Eu(wu(t2), e2, n2, i2, r2, s2, 1);
    break;
  }
}
function Au(t2) {
  const e2 = t2.prev, n2 = t2, i2 = t2.next;
  if (Bu(e2, n2, i2) >= 0) return false;
  const r2 = e2.x, s2 = n2.x, a2 = i2.x, o2 = e2.y, l2 = n2.y, c2 = i2.y, h2 = r2 < s2 ? r2 < a2 ? r2 : a2 : s2 < a2 ? s2 : a2, u2 = o2 < l2 ? o2 < c2 ? o2 : c2 : l2 < c2 ? l2 : c2, d2 = r2 > s2 ? r2 > a2 ? r2 : a2 : s2 > a2 ? s2 : a2, p2 = o2 > l2 ? o2 > c2 ? o2 : c2 : l2 > c2 ? l2 : c2;
  let m2 = i2.next;
  for (; m2 !== e2; ) {
    if (m2.x >= h2 && m2.x <= d2 && m2.y >= u2 && m2.y <= p2 && Ou(r2, o2, s2, l2, a2, c2, m2.x, m2.y) && Bu(m2.prev, m2, m2.next) >= 0) return false;
    m2 = m2.next;
  }
  return true;
}
function Ru(t2, e2, n2, i2) {
  const r2 = t2.prev, s2 = t2, a2 = t2.next;
  if (Bu(r2, s2, a2) >= 0) return false;
  const o2 = r2.x, l2 = s2.x, c2 = a2.x, h2 = r2.y, u2 = s2.y, d2 = a2.y, p2 = o2 < l2 ? o2 < c2 ? o2 : c2 : l2 < c2 ? l2 : c2, m2 = h2 < u2 ? h2 < d2 ? h2 : d2 : u2 < d2 ? u2 : d2, f2 = o2 > l2 ? o2 > c2 ? o2 : c2 : l2 > c2 ? l2 : c2, g2 = h2 > u2 ? h2 > d2 ? h2 : d2 : u2 > d2 ? u2 : d2, v2 = Du(p2, m2, e2, n2, i2), _2 = Du(f2, g2, e2, n2, i2);
  let x2 = t2.prevZ, y2 = t2.nextZ;
  for (; x2 && x2.z >= v2 && y2 && y2.z <= _2; ) {
    if (x2.x >= p2 && x2.x <= f2 && x2.y >= m2 && x2.y <= g2 && x2 !== r2 && x2 !== a2 && Ou(o2, h2, l2, u2, c2, d2, x2.x, x2.y) && Bu(x2.prev, x2, x2.next) >= 0) return false;
    if (x2 = x2.prevZ, y2.x >= p2 && y2.x <= f2 && y2.y >= m2 && y2.y <= g2 && y2 !== r2 && y2 !== a2 && Ou(o2, h2, l2, u2, c2, d2, y2.x, y2.y) && Bu(y2.prev, y2, y2.next) >= 0) return false;
    y2 = y2.nextZ;
  }
  for (; x2 && x2.z >= v2; ) {
    if (x2.x >= p2 && x2.x <= f2 && x2.y >= m2 && x2.y <= g2 && x2 !== r2 && x2 !== a2 && Ou(o2, h2, l2, u2, c2, d2, x2.x, x2.y) && Bu(x2.prev, x2, x2.next) >= 0) return false;
    x2 = x2.prevZ;
  }
  for (; y2 && y2.z <= _2; ) {
    if (y2.x >= p2 && y2.x <= f2 && y2.y >= m2 && y2.y <= g2 && y2 !== r2 && y2 !== a2 && Ou(o2, h2, l2, u2, c2, d2, y2.x, y2.y) && Bu(y2.prev, y2, y2.next) >= 0) return false;
    y2 = y2.nextZ;
  }
  return true;
}
function Cu(t2, e2, n2) {
  let i2 = t2;
  do {
    const r2 = i2.prev, s2 = i2.next.next;
    !zu(r2, s2) && ku(r2, i2, i2.next, s2) && Gu(r2, s2) && Gu(s2, r2) && (e2.push(r2.i / n2 | 0), e2.push(i2.i / n2 | 0), e2.push(s2.i / n2 | 0), ju(i2), ju(i2.next), i2 = t2 = s2), i2 = i2.next;
  } while (i2 !== t2);
  return wu(i2);
}
function Iu(t2, e2, n2, i2, r2, s2) {
  let a2 = t2;
  do {
    let t3 = a2.next.next;
    for (; t3 !== a2.prev; ) {
      if (a2.i !== t3.i && Fu(a2, t3)) {
        let o2 = Wu(a2, t3);
        return a2 = wu(a2, a2.next), o2 = wu(o2, o2.next), Eu(a2, e2, n2, i2, r2, s2, 0), void Eu(o2, e2, n2, i2, r2, s2, 0);
      }
      t3 = t3.next;
    }
    a2 = a2.next;
  } while (a2 !== t2);
}
function Pu(t2, e2) {
  return t2.x - e2.x;
}
function Lu(t2, e2) {
  const n2 = function(t3, e3) {
    let n3, i3 = e3, r2 = -1 / 0;
    const s2 = t3.x, a2 = t3.y;
    do {
      if (a2 <= i3.y && a2 >= i3.next.y && i3.next.y !== i3.y) {
        const t4 = i3.x + (a2 - i3.y) * (i3.next.x - i3.x) / (i3.next.y - i3.y);
        if (t4 <= s2 && t4 > r2 && (r2 = t4, n3 = i3.x < i3.next.x ? i3 : i3.next, t4 === s2)) return n3;
      }
      i3 = i3.next;
    } while (i3 !== e3);
    if (!n3) return null;
    const o2 = n3, l2 = n3.x, c2 = n3.y;
    let h2, u2 = 1 / 0;
    i3 = n3;
    do {
      s2 >= i3.x && i3.x >= l2 && s2 !== i3.x && Ou(a2 < c2 ? s2 : r2, a2, l2, c2, a2 < c2 ? r2 : s2, a2, i3.x, i3.y) && (h2 = Math.abs(a2 - i3.y) / (s2 - i3.x), Gu(i3, t3) && (h2 < u2 || h2 === u2 && (i3.x > n3.x || i3.x === n3.x && Uu(n3, i3))) && (n3 = i3, u2 = h2)), i3 = i3.next;
    } while (i3 !== o2);
    return n3;
  }(t2, e2);
  if (!n2) return e2;
  const i2 = Wu(n2, t2);
  return wu(i2, i2.next), wu(n2, n2.next);
}
function Uu(t2, e2) {
  return Bu(t2.prev, t2, e2.prev) < 0 && Bu(e2.next, t2, t2.next) < 0;
}
function Du(t2, e2, n2, i2, r2) {
  return (t2 = 1431655765 & ((t2 = 858993459 & ((t2 = 252645135 & ((t2 = 16711935 & ((t2 = (t2 - n2) * r2 | 0) | t2 << 8)) | t2 << 4)) | t2 << 2)) | t2 << 1)) | (e2 = 1431655765 & ((e2 = 858993459 & ((e2 = 252645135 & ((e2 = 16711935 & ((e2 = (e2 - i2) * r2 | 0) | e2 << 8)) | e2 << 4)) | e2 << 2)) | e2 << 1)) << 1;
}
function Nu(t2) {
  let e2 = t2, n2 = t2;
  do {
    (e2.x < n2.x || e2.x === n2.x && e2.y < n2.y) && (n2 = e2), e2 = e2.next;
  } while (e2 !== t2);
  return n2;
}
function Ou(t2, e2, n2, i2, r2, s2, a2, o2) {
  return (r2 - a2) * (e2 - o2) >= (t2 - a2) * (s2 - o2) && (t2 - a2) * (i2 - o2) >= (n2 - a2) * (e2 - o2) && (n2 - a2) * (s2 - o2) >= (r2 - a2) * (i2 - o2);
}
function Fu(t2, e2) {
  return t2.next.i !== e2.i && t2.prev.i !== e2.i && !function(t3, e3) {
    let n2 = t3;
    do {
      if (n2.i !== t3.i && n2.next.i !== t3.i && n2.i !== e3.i && n2.next.i !== e3.i && ku(n2, n2.next, t3, e3)) return true;
      n2 = n2.next;
    } while (n2 !== t3);
    return false;
  }(t2, e2) && (Gu(t2, e2) && Gu(e2, t2) && function(t3, e3) {
    let n2 = t3, i2 = false;
    const r2 = (t3.x + e3.x) / 2, s2 = (t3.y + e3.y) / 2;
    do {
      n2.y > s2 != n2.next.y > s2 && n2.next.y !== n2.y && r2 < (n2.next.x - n2.x) * (s2 - n2.y) / (n2.next.y - n2.y) + n2.x && (i2 = !i2), n2 = n2.next;
    } while (n2 !== t3);
    return i2;
  }(t2, e2) && (Bu(t2.prev, t2, e2.prev) || Bu(t2, e2.prev, e2)) || zu(t2, e2) && Bu(t2.prev, t2, t2.next) > 0 && Bu(e2.prev, e2, e2.next) > 0);
}
function Bu(t2, e2, n2) {
  return (e2.y - t2.y) * (n2.x - e2.x) - (e2.x - t2.x) * (n2.y - e2.y);
}
function zu(t2, e2) {
  return t2.x === e2.x && t2.y === e2.y;
}
function ku(t2, e2, n2, i2) {
  const r2 = Hu(Bu(t2, e2, n2)), s2 = Hu(Bu(t2, e2, i2)), a2 = Hu(Bu(n2, i2, t2)), o2 = Hu(Bu(n2, i2, e2));
  return r2 !== s2 && a2 !== o2 || (!(0 !== r2 || !Vu(t2, n2, e2)) || (!(0 !== s2 || !Vu(t2, i2, e2)) || (!(0 !== a2 || !Vu(n2, t2, i2)) || !(0 !== o2 || !Vu(n2, e2, i2)))));
}
function Vu(t2, e2, n2) {
  return e2.x <= Math.max(t2.x, n2.x) && e2.x >= Math.min(t2.x, n2.x) && e2.y <= Math.max(t2.y, n2.y) && e2.y >= Math.min(t2.y, n2.y);
}
function Hu(t2) {
  return t2 > 0 ? 1 : t2 < 0 ? -1 : 0;
}
function Gu(t2, e2) {
  return Bu(t2.prev, t2, t2.next) < 0 ? Bu(t2, e2, t2.next) >= 0 && Bu(t2, t2.prev, e2) >= 0 : Bu(t2, e2, t2.prev) < 0 || Bu(t2, t2.next, e2) < 0;
}
function Wu(t2, e2) {
  const n2 = new qu(t2.i, t2.x, t2.y), i2 = new qu(e2.i, e2.x, e2.y), r2 = t2.next, s2 = e2.prev;
  return t2.next = e2, e2.prev = t2, n2.next = r2, r2.prev = n2, i2.next = n2, n2.prev = i2, s2.next = i2, i2.prev = s2, i2;
}
function Xu(t2, e2, n2, i2) {
  const r2 = new qu(t2, e2, n2);
  return i2 ? (r2.next = i2.next, r2.prev = i2, i2.next.prev = r2, i2.next = r2) : (r2.prev = r2, r2.next = r2), r2;
}
function ju(t2) {
  t2.next.prev = t2.prev, t2.prev.next = t2.next, t2.prevZ && (t2.prevZ.nextZ = t2.nextZ), t2.nextZ && (t2.nextZ.prevZ = t2.prevZ);
}
function qu(t2, e2, n2) {
  this.i = t2, this.x = e2, this.y = n2, this.prev = null, this.next = null, this.z = 0, this.prevZ = null, this.nextZ = null, this.steiner = false;
}
var Yu = class _Yu {
  static area(t2) {
    const e2 = t2.length;
    let n2 = 0;
    for (let i2 = e2 - 1, r2 = 0; r2 < e2; i2 = r2++) n2 += t2[i2].x * t2[r2].y - t2[r2].x * t2[i2].y;
    return 0.5 * n2;
  }
  static isClockWise(t2) {
    return _Yu.area(t2) < 0;
  }
  static triangulateShape(t2, e2) {
    const n2 = [], i2 = [], r2 = [];
    Zu(t2), Ju(n2, t2);
    let s2 = t2.length;
    e2.forEach(Zu);
    for (let t3 = 0; t3 < e2.length; t3++) i2.push(s2), s2 += e2[t3].length, Ju(n2, e2[t3]);
    const a2 = bu(n2, i2);
    for (let t3 = 0; t3 < a2.length; t3 += 3) r2.push(a2.slice(t3, t3 + 3));
    return r2;
  }
};
function Zu(t2) {
  const e2 = t2.length;
  e2 > 2 && t2[e2 - 1].equals(t2[0]) && t2.pop();
}
function Ju(t2, e2) {
  for (let n2 = 0; n2 < e2.length; n2++) t2.push(e2[n2].x), t2.push(e2[n2].y);
}
var Ku = class _Ku extends Es {
  constructor(t2 = new Su([new Jn(0.5, 0.5), new Jn(-0.5, 0.5), new Jn(-0.5, -0.5), new Jn(0.5, -0.5)]), e2 = {}) {
    super(), this.type = "ExtrudeGeometry", this.parameters = { shapes: t2, options: e2 }, t2 = Array.isArray(t2) ? t2 : [t2];
    const n2 = this, i2 = [], r2 = [];
    for (let e3 = 0, n3 = t2.length; e3 < n3; e3++) {
      s2(t2[e3]);
    }
    function s2(t3) {
      const s3 = [], a2 = void 0 !== e2.curveSegments ? e2.curveSegments : 12, o2 = void 0 !== e2.steps ? e2.steps : 1, l2 = void 0 !== e2.depth ? e2.depth : 1;
      let c2 = void 0 === e2.bevelEnabled || e2.bevelEnabled, h2 = void 0 !== e2.bevelThickness ? e2.bevelThickness : 0.2, u2 = void 0 !== e2.bevelSize ? e2.bevelSize : h2 - 0.1, d2 = void 0 !== e2.bevelOffset ? e2.bevelOffset : 0, p2 = void 0 !== e2.bevelSegments ? e2.bevelSegments : 3;
      const m2 = e2.extrudePath, f2 = void 0 !== e2.UVGenerator ? e2.UVGenerator : $u;
      let g2, v2, _2, x2, y2, M2 = false;
      m2 && (g2 = m2.getSpacedPoints(o2), M2 = true, c2 = false, v2 = m2.computeFrenetFrames(o2, false), _2 = new Ci(), x2 = new Ci(), y2 = new Ci()), c2 || (p2 = 0, h2 = 0, u2 = 0, d2 = 0);
      const S2 = t3.extractPoints(a2);
      let b2 = S2.shape;
      const T2 = S2.holes;
      if (!Yu.isClockWise(b2)) {
        b2 = b2.reverse();
        for (let t4 = 0, e3 = T2.length; t4 < e3; t4++) {
          const e4 = T2[t4];
          Yu.isClockWise(e4) && (T2[t4] = e4.reverse());
        }
      }
      const w2 = Yu.triangulateShape(b2, T2), E2 = b2;
      for (let t4 = 0, e3 = T2.length; t4 < e3; t4++) {
        const e4 = T2[t4];
        b2 = b2.concat(e4);
      }
      function A2(t4, e3, n3) {
        return e3 || console.error("THREE.ExtrudeGeometry: vec does not exist"), t4.clone().addScaledVector(e3, n3);
      }
      const R2 = b2.length, C2 = w2.length;
      function I2(t4, e3, n3) {
        let i3, r3, s4;
        const a3 = t4.x - e3.x, o3 = t4.y - e3.y, l3 = n3.x - t4.x, c3 = n3.y - t4.y, h3 = a3 * a3 + o3 * o3, u3 = a3 * c3 - o3 * l3;
        if (Math.abs(u3) > Number.EPSILON) {
          const u4 = Math.sqrt(h3), d3 = Math.sqrt(l3 * l3 + c3 * c3), p3 = e3.x - o3 / u4, m3 = e3.y + a3 / u4, f3 = ((n3.x - c3 / d3 - p3) * c3 - (n3.y + l3 / d3 - m3) * l3) / (a3 * c3 - o3 * l3);
          i3 = p3 + a3 * f3 - t4.x, r3 = m3 + o3 * f3 - t4.y;
          const g3 = i3 * i3 + r3 * r3;
          if (g3 <= 2) return new Jn(i3, r3);
          s4 = Math.sqrt(g3 / 2);
        } else {
          let t5 = false;
          a3 > Number.EPSILON ? l3 > Number.EPSILON && (t5 = true) : a3 < -Number.EPSILON ? l3 < -Number.EPSILON && (t5 = true) : Math.sign(o3) === Math.sign(c3) && (t5 = true), t5 ? (i3 = -o3, r3 = a3, s4 = Math.sqrt(h3)) : (i3 = a3, r3 = o3, s4 = Math.sqrt(h3 / 2));
        }
        return new Jn(i3 / s4, r3 / s4);
      }
      const P2 = [];
      for (let t4 = 0, e3 = E2.length, n3 = e3 - 1, i3 = t4 + 1; t4 < e3; t4++, n3++, i3++) n3 === e3 && (n3 = 0), i3 === e3 && (i3 = 0), P2[t4] = I2(E2[t4], E2[n3], E2[i3]);
      const L2 = [];
      let U2, D2 = P2.concat();
      for (let t4 = 0, e3 = T2.length; t4 < e3; t4++) {
        const e4 = T2[t4];
        U2 = [];
        for (let t5 = 0, n3 = e4.length, i3 = n3 - 1, r3 = t5 + 1; t5 < n3; t5++, i3++, r3++) i3 === n3 && (i3 = 0), r3 === n3 && (r3 = 0), U2[t5] = I2(e4[t5], e4[i3], e4[r3]);
        L2.push(U2), D2 = D2.concat(U2);
      }
      for (let t4 = 0; t4 < p2; t4++) {
        const e3 = t4 / p2, n3 = h2 * Math.cos(e3 * Math.PI / 2), i3 = u2 * Math.sin(e3 * Math.PI / 2) + d2;
        for (let t5 = 0, e4 = E2.length; t5 < e4; t5++) {
          const e5 = A2(E2[t5], P2[t5], i3);
          F2(e5.x, e5.y, -n3);
        }
        for (let t5 = 0, e4 = T2.length; t5 < e4; t5++) {
          const e5 = T2[t5];
          U2 = L2[t5];
          for (let t6 = 0, r3 = e5.length; t6 < r3; t6++) {
            const r4 = A2(e5[t6], U2[t6], i3);
            F2(r4.x, r4.y, -n3);
          }
        }
      }
      const N2 = u2 + d2;
      for (let t4 = 0; t4 < R2; t4++) {
        const e3 = c2 ? A2(b2[t4], D2[t4], N2) : b2[t4];
        M2 ? (x2.copy(v2.normals[0]).multiplyScalar(e3.x), _2.copy(v2.binormals[0]).multiplyScalar(e3.y), y2.copy(g2[0]).add(x2).add(_2), F2(y2.x, y2.y, y2.z)) : F2(e3.x, e3.y, 0);
      }
      for (let t4 = 1; t4 <= o2; t4++) for (let e3 = 0; e3 < R2; e3++) {
        const n3 = c2 ? A2(b2[e3], D2[e3], N2) : b2[e3];
        M2 ? (x2.copy(v2.normals[t4]).multiplyScalar(n3.x), _2.copy(v2.binormals[t4]).multiplyScalar(n3.y), y2.copy(g2[t4]).add(x2).add(_2), F2(y2.x, y2.y, y2.z)) : F2(n3.x, n3.y, l2 / o2 * t4);
      }
      for (let t4 = p2 - 1; t4 >= 0; t4--) {
        const e3 = t4 / p2, n3 = h2 * Math.cos(e3 * Math.PI / 2), i3 = u2 * Math.sin(e3 * Math.PI / 2) + d2;
        for (let t5 = 0, e4 = E2.length; t5 < e4; t5++) {
          const e5 = A2(E2[t5], P2[t5], i3);
          F2(e5.x, e5.y, l2 + n3);
        }
        for (let t5 = 0, e4 = T2.length; t5 < e4; t5++) {
          const e5 = T2[t5];
          U2 = L2[t5];
          for (let t6 = 0, r3 = e5.length; t6 < r3; t6++) {
            const r4 = A2(e5[t6], U2[t6], i3);
            M2 ? F2(r4.x, r4.y + g2[o2 - 1].y, g2[o2 - 1].x + n3) : F2(r4.x, r4.y, l2 + n3);
          }
        }
      }
      function O2(t4, e3) {
        let n3 = t4.length;
        for (; --n3 >= 0; ) {
          const i3 = n3;
          let r3 = n3 - 1;
          r3 < 0 && (r3 = t4.length - 1);
          for (let t5 = 0, n4 = o2 + 2 * p2; t5 < n4; t5++) {
            const n5 = R2 * t5, s4 = R2 * (t5 + 1);
            z2(e3 + i3 + n5, e3 + r3 + n5, e3 + r3 + s4, e3 + i3 + s4);
          }
        }
      }
      function F2(t4, e3, n3) {
        s3.push(t4), s3.push(e3), s3.push(n3);
      }
      function B2(t4, e3, r3) {
        k2(t4), k2(e3), k2(r3);
        const s4 = i2.length / 3, a3 = f2.generateTopUV(n2, i2, s4 - 3, s4 - 2, s4 - 1);
        V2(a3[0]), V2(a3[1]), V2(a3[2]);
      }
      function z2(t4, e3, r3, s4) {
        k2(t4), k2(e3), k2(s4), k2(e3), k2(r3), k2(s4);
        const a3 = i2.length / 3, o3 = f2.generateSideWallUV(n2, i2, a3 - 6, a3 - 3, a3 - 2, a3 - 1);
        V2(o3[0]), V2(o3[1]), V2(o3[3]), V2(o3[1]), V2(o3[2]), V2(o3[3]);
      }
      function k2(t4) {
        i2.push(s3[3 * t4 + 0]), i2.push(s3[3 * t4 + 1]), i2.push(s3[3 * t4 + 2]);
      }
      function V2(t4) {
        r2.push(t4.x), r2.push(t4.y);
      }
      !function() {
        const t4 = i2.length / 3;
        if (c2) {
          let t5 = 0, e3 = R2 * t5;
          for (let t6 = 0; t6 < C2; t6++) {
            const n3 = w2[t6];
            B2(n3[2] + e3, n3[1] + e3, n3[0] + e3);
          }
          t5 = o2 + 2 * p2, e3 = R2 * t5;
          for (let t6 = 0; t6 < C2; t6++) {
            const n3 = w2[t6];
            B2(n3[0] + e3, n3[1] + e3, n3[2] + e3);
          }
        } else {
          for (let t5 = 0; t5 < C2; t5++) {
            const e3 = w2[t5];
            B2(e3[2], e3[1], e3[0]);
          }
          for (let t5 = 0; t5 < C2; t5++) {
            const e3 = w2[t5];
            B2(e3[0] + R2 * o2, e3[1] + R2 * o2, e3[2] + R2 * o2);
          }
        }
        n2.addGroup(t4, i2.length / 3 - t4, 0);
      }(), function() {
        const t4 = i2.length / 3;
        let e3 = 0;
        O2(E2, e3), e3 += E2.length;
        for (let t5 = 0, n3 = T2.length; t5 < n3; t5++) {
          const n4 = T2[t5];
          O2(n4, e3), e3 += n4.length;
        }
        n2.addGroup(t4, i2.length / 3 - t4, 1);
      }();
    }
    this.setAttribute("position", new _s(i2, 3)), this.setAttribute("uv", new _s(r2, 2)), this.computeVertexNormals();
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return function(t3, e2, n2) {
      if (n2.shapes = [], Array.isArray(t3)) for (let e3 = 0, i2 = t3.length; e3 < i2; e3++) {
        const i3 = t3[e3];
        n2.shapes.push(i3.uuid);
      }
      else n2.shapes.push(t3.uuid);
      n2.options = Object.assign({}, e2), void 0 !== e2.extrudePath && (n2.options.extrudePath = e2.extrudePath.toJSON());
      return n2;
    }(this.parameters.shapes, this.parameters.options, t2);
  }
  static fromJSON(t2, e2) {
    const n2 = [];
    for (let i3 = 0, r2 = t2.shapes.length; i3 < r2; i3++) {
      const r3 = e2[t2.shapes[i3]];
      n2.push(r3);
    }
    const i2 = t2.options.extrudePath;
    return void 0 !== i2 && (t2.options.extrudePath = new ou[i2.type]().fromJSON(i2)), new _Ku(n2, t2.options);
  }
};
var $u = { generateTopUV: function(t2, e2, n2, i2, r2) {
  const s2 = e2[3 * n2], a2 = e2[3 * n2 + 1], o2 = e2[3 * i2], l2 = e2[3 * i2 + 1], c2 = e2[3 * r2], h2 = e2[3 * r2 + 1];
  return [new Jn(s2, a2), new Jn(o2, l2), new Jn(c2, h2)];
}, generateSideWallUV: function(t2, e2, n2, i2, r2, s2) {
  const a2 = e2[3 * n2], o2 = e2[3 * n2 + 1], l2 = e2[3 * n2 + 2], c2 = e2[3 * i2], h2 = e2[3 * i2 + 1], u2 = e2[3 * i2 + 2], d2 = e2[3 * r2], p2 = e2[3 * r2 + 1], m2 = e2[3 * r2 + 2], f2 = e2[3 * s2], g2 = e2[3 * s2 + 1], v2 = e2[3 * s2 + 2];
  return Math.abs(o2 - h2) < Math.abs(a2 - c2) ? [new Jn(a2, 1 - l2), new Jn(c2, 1 - u2), new Jn(d2, 1 - m2), new Jn(f2, 1 - v2)] : [new Jn(o2, 1 - l2), new Jn(h2, 1 - u2), new Jn(p2, 1 - m2), new Jn(g2, 1 - v2)];
} };
var Qu = class _Qu extends fu {
  constructor(t2 = 1, e2 = 0) {
    const n2 = (1 + Math.sqrt(5)) / 2;
    super([-1, n2, 0, 1, n2, 0, -1, -n2, 0, 1, -n2, 0, 0, -1, n2, 0, 1, n2, 0, -1, -n2, 0, 1, -n2, n2, 0, -1, n2, 0, 1, -n2, 0, -1, -n2, 0, 1], [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1], t2, e2), this.type = "IcosahedronGeometry", this.parameters = { radius: t2, detail: e2 };
  }
  static fromJSON(t2) {
    return new _Qu(t2.radius, t2.detail);
  }
};
var td = class _td extends fu {
  constructor(t2 = 1, e2 = 0) {
    super([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1], [0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2], t2, e2), this.type = "OctahedronGeometry", this.parameters = { radius: t2, detail: e2 };
  }
  static fromJSON(t2) {
    return new _td(t2.radius, t2.detail);
  }
};
var ed = class _ed extends Es {
  constructor(t2 = 0.5, e2 = 1, n2 = 32, i2 = 1, r2 = 0, s2 = 2 * Math.PI) {
    super(), this.type = "RingGeometry", this.parameters = { innerRadius: t2, outerRadius: e2, thetaSegments: n2, phiSegments: i2, thetaStart: r2, thetaLength: s2 }, n2 = Math.max(3, n2);
    const a2 = [], o2 = [], l2 = [], c2 = [];
    let h2 = t2;
    const u2 = (e2 - t2) / (i2 = Math.max(1, i2)), d2 = new Ci(), p2 = new Jn();
    for (let t3 = 0; t3 <= i2; t3++) {
      for (let t4 = 0; t4 <= n2; t4++) {
        const i3 = r2 + t4 / n2 * s2;
        d2.x = h2 * Math.cos(i3), d2.y = h2 * Math.sin(i3), o2.push(d2.x, d2.y, d2.z), l2.push(0, 0, 1), p2.x = (d2.x / e2 + 1) / 2, p2.y = (d2.y / e2 + 1) / 2, c2.push(p2.x, p2.y);
      }
      h2 += u2;
    }
    for (let t3 = 0; t3 < i2; t3++) {
      const e3 = t3 * (n2 + 1);
      for (let t4 = 0; t4 < n2; t4++) {
        const i3 = t4 + e3, r3 = i3, s3 = i3 + n2 + 1, o3 = i3 + n2 + 2, l3 = i3 + 1;
        a2.push(r3, s3, l3), a2.push(s3, o3, l3);
      }
    }
    this.setIndex(a2), this.setAttribute("position", new _s(o2, 3)), this.setAttribute("normal", new _s(l2, 3)), this.setAttribute("uv", new _s(c2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _ed(t2.innerRadius, t2.outerRadius, t2.thetaSegments, t2.phiSegments, t2.thetaStart, t2.thetaLength);
  }
};
var nd = class _nd extends Es {
  constructor(t2 = new Su([new Jn(0, 0.5), new Jn(-0.5, -0.5), new Jn(0.5, -0.5)]), e2 = 12) {
    super(), this.type = "ShapeGeometry", this.parameters = { shapes: t2, curveSegments: e2 };
    const n2 = [], i2 = [], r2 = [], s2 = [];
    let a2 = 0, o2 = 0;
    if (false === Array.isArray(t2)) l2(t2);
    else for (let e3 = 0; e3 < t2.length; e3++) l2(t2[e3]), this.addGroup(a2, o2, e3), a2 += o2, o2 = 0;
    function l2(t3) {
      const a3 = i2.length / 3, l3 = t3.extractPoints(e2);
      let c2 = l3.shape;
      const h2 = l3.holes;
      false === Yu.isClockWise(c2) && (c2 = c2.reverse());
      for (let t4 = 0, e3 = h2.length; t4 < e3; t4++) {
        const e4 = h2[t4];
        true === Yu.isClockWise(e4) && (h2[t4] = e4.reverse());
      }
      const u2 = Yu.triangulateShape(c2, h2);
      for (let t4 = 0, e3 = h2.length; t4 < e3; t4++) {
        const e4 = h2[t4];
        c2 = c2.concat(e4);
      }
      for (let t4 = 0, e3 = c2.length; t4 < e3; t4++) {
        const e4 = c2[t4];
        i2.push(e4.x, e4.y, 0), r2.push(0, 0, 1), s2.push(e4.x, e4.y);
      }
      for (let t4 = 0, e3 = u2.length; t4 < e3; t4++) {
        const e4 = u2[t4], i3 = e4[0] + a3, r3 = e4[1] + a3, s3 = e4[2] + a3;
        n2.push(i3, r3, s3), o2 += 3;
      }
    }
    this.setIndex(n2), this.setAttribute("position", new _s(i2, 3)), this.setAttribute("normal", new _s(r2, 3)), this.setAttribute("uv", new _s(s2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return function(t3, e2) {
      if (e2.shapes = [], Array.isArray(t3)) for (let n2 = 0, i2 = t3.length; n2 < i2; n2++) {
        const i3 = t3[n2];
        e2.shapes.push(i3.uuid);
      }
      else e2.shapes.push(t3.uuid);
      return e2;
    }(this.parameters.shapes, t2);
  }
  static fromJSON(t2, e2) {
    const n2 = [];
    for (let i2 = 0, r2 = t2.shapes.length; i2 < r2; i2++) {
      const r3 = e2[t2.shapes[i2]];
      n2.push(r3);
    }
    return new _nd(n2, t2.curveSegments);
  }
};
var id = class _id extends Es {
  constructor(t2 = 1, e2 = 32, n2 = 16, i2 = 0, r2 = 2 * Math.PI, s2 = 0, a2 = Math.PI) {
    super(), this.type = "SphereGeometry", this.parameters = { radius: t2, widthSegments: e2, heightSegments: n2, phiStart: i2, phiLength: r2, thetaStart: s2, thetaLength: a2 }, e2 = Math.max(3, Math.floor(e2)), n2 = Math.max(2, Math.floor(n2));
    const o2 = Math.min(s2 + a2, Math.PI);
    let l2 = 0;
    const c2 = [], h2 = new Ci(), u2 = new Ci(), d2 = [], p2 = [], m2 = [], f2 = [];
    for (let d3 = 0; d3 <= n2; d3++) {
      const g2 = [], v2 = d3 / n2;
      let _2 = 0;
      0 === d3 && 0 === s2 ? _2 = 0.5 / e2 : d3 === n2 && o2 === Math.PI && (_2 = -0.5 / e2);
      for (let n3 = 0; n3 <= e2; n3++) {
        const o3 = n3 / e2;
        h2.x = -t2 * Math.cos(i2 + o3 * r2) * Math.sin(s2 + v2 * a2), h2.y = t2 * Math.cos(s2 + v2 * a2), h2.z = t2 * Math.sin(i2 + o3 * r2) * Math.sin(s2 + v2 * a2), p2.push(h2.x, h2.y, h2.z), u2.copy(h2).normalize(), m2.push(u2.x, u2.y, u2.z), f2.push(o3 + _2, 1 - v2), g2.push(l2++);
      }
      c2.push(g2);
    }
    for (let t3 = 0; t3 < n2; t3++) for (let i3 = 0; i3 < e2; i3++) {
      const e3 = c2[t3][i3 + 1], r3 = c2[t3][i3], a3 = c2[t3 + 1][i3], l3 = c2[t3 + 1][i3 + 1];
      (0 !== t3 || s2 > 0) && d2.push(e3, r3, l3), (t3 !== n2 - 1 || o2 < Math.PI) && d2.push(r3, a3, l3);
    }
    this.setIndex(d2), this.setAttribute("position", new _s(p2, 3)), this.setAttribute("normal", new _s(m2, 3)), this.setAttribute("uv", new _s(f2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _id(t2.radius, t2.widthSegments, t2.heightSegments, t2.phiStart, t2.phiLength, t2.thetaStart, t2.thetaLength);
  }
};
var rd = class _rd extends fu {
  constructor(t2 = 1, e2 = 0) {
    super([1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1], [2, 1, 0, 0, 3, 2, 1, 3, 0, 2, 3, 1], t2, e2), this.type = "TetrahedronGeometry", this.parameters = { radius: t2, detail: e2 };
  }
  static fromJSON(t2) {
    return new _rd(t2.radius, t2.detail);
  }
};
var sd = class _sd extends Es {
  constructor(t2 = 1, e2 = 0.4, n2 = 12, i2 = 48, r2 = 2 * Math.PI) {
    super(), this.type = "TorusGeometry", this.parameters = { radius: t2, tube: e2, radialSegments: n2, tubularSegments: i2, arc: r2 }, n2 = Math.floor(n2), i2 = Math.floor(i2);
    const s2 = [], a2 = [], o2 = [], l2 = [], c2 = new Ci(), h2 = new Ci(), u2 = new Ci();
    for (let s3 = 0; s3 <= n2; s3++) for (let d2 = 0; d2 <= i2; d2++) {
      const p2 = d2 / i2 * r2, m2 = s3 / n2 * Math.PI * 2;
      h2.x = (t2 + e2 * Math.cos(m2)) * Math.cos(p2), h2.y = (t2 + e2 * Math.cos(m2)) * Math.sin(p2), h2.z = e2 * Math.sin(m2), a2.push(h2.x, h2.y, h2.z), c2.x = t2 * Math.cos(p2), c2.y = t2 * Math.sin(p2), u2.subVectors(h2, c2).normalize(), o2.push(u2.x, u2.y, u2.z), l2.push(d2 / i2), l2.push(s3 / n2);
    }
    for (let t3 = 1; t3 <= n2; t3++) for (let e3 = 1; e3 <= i2; e3++) {
      const n3 = (i2 + 1) * t3 + e3 - 1, r3 = (i2 + 1) * (t3 - 1) + e3 - 1, a3 = (i2 + 1) * (t3 - 1) + e3, o3 = (i2 + 1) * t3 + e3;
      s2.push(n3, r3, o3), s2.push(r3, a3, o3);
    }
    this.setIndex(s2), this.setAttribute("position", new _s(a2, 3)), this.setAttribute("normal", new _s(o2, 3)), this.setAttribute("uv", new _s(l2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _sd(t2.radius, t2.tube, t2.radialSegments, t2.tubularSegments, t2.arc);
  }
};
var ad = class _ad extends Es {
  constructor(t2 = 1, e2 = 0.4, n2 = 64, i2 = 8, r2 = 2, s2 = 3) {
    super(), this.type = "TorusKnotGeometry", this.parameters = { radius: t2, tube: e2, tubularSegments: n2, radialSegments: i2, p: r2, q: s2 }, n2 = Math.floor(n2), i2 = Math.floor(i2);
    const a2 = [], o2 = [], l2 = [], c2 = [], h2 = new Ci(), u2 = new Ci(), d2 = new Ci(), p2 = new Ci(), m2 = new Ci(), f2 = new Ci(), g2 = new Ci();
    for (let a3 = 0; a3 <= n2; ++a3) {
      const _2 = a3 / n2 * r2 * Math.PI * 2;
      v2(_2, r2, s2, t2, d2), v2(_2 + 0.01, r2, s2, t2, p2), f2.subVectors(p2, d2), g2.addVectors(p2, d2), m2.crossVectors(f2, g2), g2.crossVectors(m2, f2), m2.normalize(), g2.normalize();
      for (let t3 = 0; t3 <= i2; ++t3) {
        const r3 = t3 / i2 * Math.PI * 2, s3 = -e2 * Math.cos(r3), p3 = e2 * Math.sin(r3);
        h2.x = d2.x + (s3 * g2.x + p3 * m2.x), h2.y = d2.y + (s3 * g2.y + p3 * m2.y), h2.z = d2.z + (s3 * g2.z + p3 * m2.z), o2.push(h2.x, h2.y, h2.z), u2.subVectors(h2, d2).normalize(), l2.push(u2.x, u2.y, u2.z), c2.push(a3 / n2), c2.push(t3 / i2);
      }
    }
    for (let t3 = 1; t3 <= n2; t3++) for (let e3 = 1; e3 <= i2; e3++) {
      const n3 = (i2 + 1) * (t3 - 1) + (e3 - 1), r3 = (i2 + 1) * t3 + (e3 - 1), s3 = (i2 + 1) * t3 + e3, o3 = (i2 + 1) * (t3 - 1) + e3;
      a2.push(n3, r3, o3), a2.push(r3, s3, o3);
    }
    function v2(t3, e3, n3, i3, r3) {
      const s3 = Math.cos(t3), a3 = Math.sin(t3), o3 = n3 / e3 * t3, l3 = Math.cos(o3);
      r3.x = i3 * (2 + l3) * 0.5 * s3, r3.y = i3 * (2 + l3) * a3 * 0.5, r3.z = i3 * Math.sin(o3) * 0.5;
    }
    this.setIndex(a2), this.setAttribute("position", new _s(o2, 3)), this.setAttribute("normal", new _s(l2, 3)), this.setAttribute("uv", new _s(c2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  static fromJSON(t2) {
    return new _ad(t2.radius, t2.tube, t2.tubularSegments, t2.radialSegments, t2.p, t2.q);
  }
};
var od = class _od extends Es {
  constructor(t2 = new su(new Ci(-1, -1, 0), new Ci(-1, 1, 0), new Ci(1, 1, 0)), e2 = 64, n2 = 1, i2 = 8, r2 = false) {
    super(), this.type = "TubeGeometry", this.parameters = { path: t2, tubularSegments: e2, radius: n2, radialSegments: i2, closed: r2 };
    const s2 = t2.computeFrenetFrames(e2, r2);
    this.tangents = s2.tangents, this.normals = s2.normals, this.binormals = s2.binormals;
    const a2 = new Ci(), o2 = new Ci(), l2 = new Jn();
    let c2 = new Ci();
    const h2 = [], u2 = [], d2 = [], p2 = [];
    function m2(r3) {
      c2 = t2.getPointAt(r3 / e2, c2);
      const l3 = s2.normals[r3], d3 = s2.binormals[r3];
      for (let t3 = 0; t3 <= i2; t3++) {
        const e3 = t3 / i2 * Math.PI * 2, r4 = Math.sin(e3), s3 = -Math.cos(e3);
        o2.x = s3 * l3.x + r4 * d3.x, o2.y = s3 * l3.y + r4 * d3.y, o2.z = s3 * l3.z + r4 * d3.z, o2.normalize(), u2.push(o2.x, o2.y, o2.z), a2.x = c2.x + n2 * o2.x, a2.y = c2.y + n2 * o2.y, a2.z = c2.z + n2 * o2.z, h2.push(a2.x, a2.y, a2.z);
      }
    }
    !function() {
      for (let t3 = 0; t3 < e2; t3++) m2(t3);
      m2(false === r2 ? e2 : 0), function() {
        for (let t3 = 0; t3 <= e2; t3++) for (let n3 = 0; n3 <= i2; n3++) l2.x = t3 / e2, l2.y = n3 / i2, d2.push(l2.x, l2.y);
      }(), function() {
        for (let t3 = 1; t3 <= e2; t3++) for (let e3 = 1; e3 <= i2; e3++) {
          const n3 = (i2 + 1) * (t3 - 1) + (e3 - 1), r3 = (i2 + 1) * t3 + (e3 - 1), s3 = (i2 + 1) * t3 + e3, a3 = (i2 + 1) * (t3 - 1) + e3;
          p2.push(n3, r3, a3), p2.push(r3, s3, a3);
        }
      }();
    }(), this.setIndex(p2), this.setAttribute("position", new _s(h2, 3)), this.setAttribute("normal", new _s(u2, 3)), this.setAttribute("uv", new _s(d2, 2));
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.path = this.parameters.path.toJSON(), t2;
  }
  static fromJSON(t2) {
    return new _od(new ou[t2.path.type]().fromJSON(t2.path), t2.tubularSegments, t2.radius, t2.radialSegments, t2.closed);
  }
};
var ld = class extends Es {
  constructor(t2 = null) {
    if (super(), this.type = "WireframeGeometry", this.parameters = { geometry: t2 }, null !== t2) {
      const e2 = [], n2 = /* @__PURE__ */ new Set(), i2 = new Ci(), r2 = new Ci();
      if (null !== t2.index) {
        const s2 = t2.attributes.position, a2 = t2.index;
        let o2 = t2.groups;
        0 === o2.length && (o2 = [{ start: 0, count: a2.count, materialIndex: 0 }]);
        for (let t3 = 0, l2 = o2.length; t3 < l2; ++t3) {
          const l3 = o2[t3], c2 = l3.start;
          for (let t4 = c2, o3 = c2 + l3.count; t4 < o3; t4 += 3) for (let o4 = 0; o4 < 3; o4++) {
            const l4 = a2.getX(t4 + o4), c3 = a2.getX(t4 + (o4 + 1) % 3);
            i2.fromBufferAttribute(s2, l4), r2.fromBufferAttribute(s2, c3), true === cd(i2, r2, n2) && (e2.push(i2.x, i2.y, i2.z), e2.push(r2.x, r2.y, r2.z));
          }
        }
      } else {
        const s2 = t2.attributes.position;
        for (let t3 = 0, a2 = s2.count / 3; t3 < a2; t3++) for (let a3 = 0; a3 < 3; a3++) {
          const o2 = 3 * t3 + a3, l2 = 3 * t3 + (a3 + 1) % 3;
          i2.fromBufferAttribute(s2, o2), r2.fromBufferAttribute(s2, l2), true === cd(i2, r2, n2) && (e2.push(i2.x, i2.y, i2.z), e2.push(r2.x, r2.y, r2.z));
        }
      }
      this.setAttribute("position", new _s(e2, 3));
    }
  }
  copy(t2) {
    return super.copy(t2), this.parameters = Object.assign({}, t2.parameters), this;
  }
};
function cd(t2, e2, n2) {
  const i2 = `${t2.x},${t2.y},${t2.z}-${e2.x},${e2.y},${e2.z}`, r2 = `${e2.x},${e2.y},${e2.z}-${t2.x},${t2.y},${t2.z}`;
  return true !== n2.has(i2) && true !== n2.has(r2) && (n2.add(i2), n2.add(r2), true);
}
var hd = Object.freeze({ __proto__: null, BoxGeometry: ks, CapsuleGeometry: uu, CircleGeometry: du, ConeGeometry: mu, CylinderGeometry: pu, DodecahedronGeometry: gu, EdgesGeometry: Mu, ExtrudeGeometry: Ku, IcosahedronGeometry: Qu, LatheGeometry: hu, OctahedronGeometry: td, PlaneGeometry: ha, PolyhedronGeometry: fu, RingGeometry: ed, ShapeGeometry: nd, SphereGeometry: id, TetrahedronGeometry: rd, TorusGeometry: sd, TorusKnotGeometry: ad, TubeGeometry: od, WireframeGeometry: ld });
var ud = class extends ts {
  static get type() {
    return "ShadowMaterial";
  }
  constructor(t2) {
    super(), this.isShadowMaterial = true, this.color = new Kr(0), this.transparent = true, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.fog = t2.fog, this;
  }
};
var dd = class extends Xs {
  static get type() {
    return "RawShaderMaterial";
  }
  constructor(t2) {
    super(t2), this.isRawShaderMaterial = true;
  }
};
var pd = class extends ts {
  static get type() {
    return "MeshStandardMaterial";
  }
  constructor(t2) {
    super(), this.isMeshStandardMaterial = true, this.defines = { STANDARD: "" }, this.color = new Kr(16777215), this.roughness = 1, this.metalness = 0, this.map = null, this.lightMap = null, this.lightMapIntensity = 1, this.aoMap = null, this.aoMapIntensity = 1, this.emissive = new Kr(0), this.emissiveIntensity = 1, this.emissiveMap = null, this.bumpMap = null, this.bumpScale = 1, this.normalMap = null, this.normalMapType = 0, this.normalScale = new Jn(1, 1), this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.roughnessMap = null, this.metalnessMap = null, this.alphaMap = null, this.envMap = null, this.envMapRotation = new fr(), this.envMapIntensity = 1, this.wireframe = false, this.wireframeLinewidth = 1, this.wireframeLinecap = "round", this.wireframeLinejoin = "round", this.flatShading = false, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.defines = { STANDARD: "" }, this.color.copy(t2.color), this.roughness = t2.roughness, this.metalness = t2.metalness, this.map = t2.map, this.lightMap = t2.lightMap, this.lightMapIntensity = t2.lightMapIntensity, this.aoMap = t2.aoMap, this.aoMapIntensity = t2.aoMapIntensity, this.emissive.copy(t2.emissive), this.emissiveMap = t2.emissiveMap, this.emissiveIntensity = t2.emissiveIntensity, this.bumpMap = t2.bumpMap, this.bumpScale = t2.bumpScale, this.normalMap = t2.normalMap, this.normalMapType = t2.normalMapType, this.normalScale.copy(t2.normalScale), this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.roughnessMap = t2.roughnessMap, this.metalnessMap = t2.metalnessMap, this.alphaMap = t2.alphaMap, this.envMap = t2.envMap, this.envMapRotation.copy(t2.envMapRotation), this.envMapIntensity = t2.envMapIntensity, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.wireframeLinecap = t2.wireframeLinecap, this.wireframeLinejoin = t2.wireframeLinejoin, this.flatShading = t2.flatShading, this.fog = t2.fog, this;
  }
};
var md = class extends pd {
  static get type() {
    return "MeshPhysicalMaterial";
  }
  constructor(t2) {
    super(), this.isMeshPhysicalMaterial = true, this.defines = { STANDARD: "", PHYSICAL: "" }, this.anisotropyRotation = 0, this.anisotropyMap = null, this.clearcoatMap = null, this.clearcoatRoughness = 0, this.clearcoatRoughnessMap = null, this.clearcoatNormalScale = new Jn(1, 1), this.clearcoatNormalMap = null, this.ior = 1.5, Object.defineProperty(this, "reflectivity", { get: function() {
      return Wn(2.5 * (this.ior - 1) / (this.ior + 1), 0, 1);
    }, set: function(t3) {
      this.ior = (1 + 0.4 * t3) / (1 - 0.4 * t3);
    } }), this.iridescenceMap = null, this.iridescenceIOR = 1.3, this.iridescenceThicknessRange = [100, 400], this.iridescenceThicknessMap = null, this.sheenColor = new Kr(0), this.sheenColorMap = null, this.sheenRoughness = 1, this.sheenRoughnessMap = null, this.transmissionMap = null, this.thickness = 0, this.thicknessMap = null, this.attenuationDistance = 1 / 0, this.attenuationColor = new Kr(1, 1, 1), this.specularIntensity = 1, this.specularIntensityMap = null, this.specularColor = new Kr(1, 1, 1), this.specularColorMap = null, this._anisotropy = 0, this._clearcoat = 0, this._dispersion = 0, this._iridescence = 0, this._sheen = 0, this._transmission = 0, this.setValues(t2);
  }
  get anisotropy() {
    return this._anisotropy;
  }
  set anisotropy(t2) {
    this._anisotropy > 0 != t2 > 0 && this.version++, this._anisotropy = t2;
  }
  get clearcoat() {
    return this._clearcoat;
  }
  set clearcoat(t2) {
    this._clearcoat > 0 != t2 > 0 && this.version++, this._clearcoat = t2;
  }
  get iridescence() {
    return this._iridescence;
  }
  set iridescence(t2) {
    this._iridescence > 0 != t2 > 0 && this.version++, this._iridescence = t2;
  }
  get dispersion() {
    return this._dispersion;
  }
  set dispersion(t2) {
    this._dispersion > 0 != t2 > 0 && this.version++, this._dispersion = t2;
  }
  get sheen() {
    return this._sheen;
  }
  set sheen(t2) {
    this._sheen > 0 != t2 > 0 && this.version++, this._sheen = t2;
  }
  get transmission() {
    return this._transmission;
  }
  set transmission(t2) {
    this._transmission > 0 != t2 > 0 && this.version++, this._transmission = t2;
  }
  copy(t2) {
    return super.copy(t2), this.defines = { STANDARD: "", PHYSICAL: "" }, this.anisotropy = t2.anisotropy, this.anisotropyRotation = t2.anisotropyRotation, this.anisotropyMap = t2.anisotropyMap, this.clearcoat = t2.clearcoat, this.clearcoatMap = t2.clearcoatMap, this.clearcoatRoughness = t2.clearcoatRoughness, this.clearcoatRoughnessMap = t2.clearcoatRoughnessMap, this.clearcoatNormalMap = t2.clearcoatNormalMap, this.clearcoatNormalScale.copy(t2.clearcoatNormalScale), this.dispersion = t2.dispersion, this.ior = t2.ior, this.iridescence = t2.iridescence, this.iridescenceMap = t2.iridescenceMap, this.iridescenceIOR = t2.iridescenceIOR, this.iridescenceThicknessRange = [...t2.iridescenceThicknessRange], this.iridescenceThicknessMap = t2.iridescenceThicknessMap, this.sheen = t2.sheen, this.sheenColor.copy(t2.sheenColor), this.sheenColorMap = t2.sheenColorMap, this.sheenRoughness = t2.sheenRoughness, this.sheenRoughnessMap = t2.sheenRoughnessMap, this.transmission = t2.transmission, this.transmissionMap = t2.transmissionMap, this.thickness = t2.thickness, this.thicknessMap = t2.thicknessMap, this.attenuationDistance = t2.attenuationDistance, this.attenuationColor.copy(t2.attenuationColor), this.specularIntensity = t2.specularIntensity, this.specularIntensityMap = t2.specularIntensityMap, this.specularColor.copy(t2.specularColor), this.specularColorMap = t2.specularColorMap, this;
  }
};
var fd = class extends ts {
  static get type() {
    return "MeshPhongMaterial";
  }
  constructor(t2) {
    super(), this.isMeshPhongMaterial = true, this.color = new Kr(16777215), this.specular = new Kr(1118481), this.shininess = 30, this.map = null, this.lightMap = null, this.lightMapIntensity = 1, this.aoMap = null, this.aoMapIntensity = 1, this.emissive = new Kr(0), this.emissiveIntensity = 1, this.emissiveMap = null, this.bumpMap = null, this.bumpScale = 1, this.normalMap = null, this.normalMapType = 0, this.normalScale = new Jn(1, 1), this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.specularMap = null, this.alphaMap = null, this.envMap = null, this.envMapRotation = new fr(), this.combine = 0, this.reflectivity = 1, this.refractionRatio = 0.98, this.wireframe = false, this.wireframeLinewidth = 1, this.wireframeLinecap = "round", this.wireframeLinejoin = "round", this.flatShading = false, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.specular.copy(t2.specular), this.shininess = t2.shininess, this.map = t2.map, this.lightMap = t2.lightMap, this.lightMapIntensity = t2.lightMapIntensity, this.aoMap = t2.aoMap, this.aoMapIntensity = t2.aoMapIntensity, this.emissive.copy(t2.emissive), this.emissiveMap = t2.emissiveMap, this.emissiveIntensity = t2.emissiveIntensity, this.bumpMap = t2.bumpMap, this.bumpScale = t2.bumpScale, this.normalMap = t2.normalMap, this.normalMapType = t2.normalMapType, this.normalScale.copy(t2.normalScale), this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.specularMap = t2.specularMap, this.alphaMap = t2.alphaMap, this.envMap = t2.envMap, this.envMapRotation.copy(t2.envMapRotation), this.combine = t2.combine, this.reflectivity = t2.reflectivity, this.refractionRatio = t2.refractionRatio, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.wireframeLinecap = t2.wireframeLinecap, this.wireframeLinejoin = t2.wireframeLinejoin, this.flatShading = t2.flatShading, this.fog = t2.fog, this;
  }
};
var gd = class extends ts {
  static get type() {
    return "MeshToonMaterial";
  }
  constructor(t2) {
    super(), this.isMeshToonMaterial = true, this.defines = { TOON: "" }, this.color = new Kr(16777215), this.map = null, this.gradientMap = null, this.lightMap = null, this.lightMapIntensity = 1, this.aoMap = null, this.aoMapIntensity = 1, this.emissive = new Kr(0), this.emissiveIntensity = 1, this.emissiveMap = null, this.bumpMap = null, this.bumpScale = 1, this.normalMap = null, this.normalMapType = 0, this.normalScale = new Jn(1, 1), this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.alphaMap = null, this.wireframe = false, this.wireframeLinewidth = 1, this.wireframeLinecap = "round", this.wireframeLinejoin = "round", this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.map = t2.map, this.gradientMap = t2.gradientMap, this.lightMap = t2.lightMap, this.lightMapIntensity = t2.lightMapIntensity, this.aoMap = t2.aoMap, this.aoMapIntensity = t2.aoMapIntensity, this.emissive.copy(t2.emissive), this.emissiveMap = t2.emissiveMap, this.emissiveIntensity = t2.emissiveIntensity, this.bumpMap = t2.bumpMap, this.bumpScale = t2.bumpScale, this.normalMap = t2.normalMap, this.normalMapType = t2.normalMapType, this.normalScale.copy(t2.normalScale), this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.alphaMap = t2.alphaMap, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.wireframeLinecap = t2.wireframeLinecap, this.wireframeLinejoin = t2.wireframeLinejoin, this.fog = t2.fog, this;
  }
};
var vd = class extends ts {
  static get type() {
    return "MeshNormalMaterial";
  }
  constructor(t2) {
    super(), this.isMeshNormalMaterial = true, this.bumpMap = null, this.bumpScale = 1, this.normalMap = null, this.normalMapType = 0, this.normalScale = new Jn(1, 1), this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.wireframe = false, this.wireframeLinewidth = 1, this.flatShading = false, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.bumpMap = t2.bumpMap, this.bumpScale = t2.bumpScale, this.normalMap = t2.normalMap, this.normalMapType = t2.normalMapType, this.normalScale.copy(t2.normalScale), this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.flatShading = t2.flatShading, this;
  }
};
var _d = class extends ts {
  static get type() {
    return "MeshLambertMaterial";
  }
  constructor(t2) {
    super(), this.isMeshLambertMaterial = true, this.color = new Kr(16777215), this.map = null, this.lightMap = null, this.lightMapIntensity = 1, this.aoMap = null, this.aoMapIntensity = 1, this.emissive = new Kr(0), this.emissiveIntensity = 1, this.emissiveMap = null, this.bumpMap = null, this.bumpScale = 1, this.normalMap = null, this.normalMapType = 0, this.normalScale = new Jn(1, 1), this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.specularMap = null, this.alphaMap = null, this.envMap = null, this.envMapRotation = new fr(), this.combine = 0, this.reflectivity = 1, this.refractionRatio = 0.98, this.wireframe = false, this.wireframeLinewidth = 1, this.wireframeLinecap = "round", this.wireframeLinejoin = "round", this.flatShading = false, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.color.copy(t2.color), this.map = t2.map, this.lightMap = t2.lightMap, this.lightMapIntensity = t2.lightMapIntensity, this.aoMap = t2.aoMap, this.aoMapIntensity = t2.aoMapIntensity, this.emissive.copy(t2.emissive), this.emissiveMap = t2.emissiveMap, this.emissiveIntensity = t2.emissiveIntensity, this.bumpMap = t2.bumpMap, this.bumpScale = t2.bumpScale, this.normalMap = t2.normalMap, this.normalMapType = t2.normalMapType, this.normalScale.copy(t2.normalScale), this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.specularMap = t2.specularMap, this.alphaMap = t2.alphaMap, this.envMap = t2.envMap, this.envMapRotation.copy(t2.envMapRotation), this.combine = t2.combine, this.reflectivity = t2.reflectivity, this.refractionRatio = t2.refractionRatio, this.wireframe = t2.wireframe, this.wireframeLinewidth = t2.wireframeLinewidth, this.wireframeLinecap = t2.wireframeLinecap, this.wireframeLinejoin = t2.wireframeLinejoin, this.flatShading = t2.flatShading, this.fog = t2.fog, this;
  }
};
var xd = class extends ts {
  static get type() {
    return "MeshMatcapMaterial";
  }
  constructor(t2) {
    super(), this.isMeshMatcapMaterial = true, this.defines = { MATCAP: "" }, this.color = new Kr(16777215), this.matcap = null, this.map = null, this.bumpMap = null, this.bumpScale = 1, this.normalMap = null, this.normalMapType = 0, this.normalScale = new Jn(1, 1), this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.alphaMap = null, this.flatShading = false, this.fog = true, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.defines = { MATCAP: "" }, this.color.copy(t2.color), this.matcap = t2.matcap, this.map = t2.map, this.bumpMap = t2.bumpMap, this.bumpScale = t2.bumpScale, this.normalMap = t2.normalMap, this.normalMapType = t2.normalMapType, this.normalScale.copy(t2.normalScale), this.displacementMap = t2.displacementMap, this.displacementScale = t2.displacementScale, this.displacementBias = t2.displacementBias, this.alphaMap = t2.alphaMap, this.flatShading = t2.flatShading, this.fog = t2.fog, this;
  }
};
var yd = class extends fh {
  static get type() {
    return "LineDashedMaterial";
  }
  constructor(t2) {
    super(), this.isLineDashedMaterial = true, this.scale = 1, this.dashSize = 3, this.gapSize = 1, this.setValues(t2);
  }
  copy(t2) {
    return super.copy(t2), this.scale = t2.scale, this.dashSize = t2.dashSize, this.gapSize = t2.gapSize, this;
  }
};
function Md(t2, e2, n2) {
  return !t2 || !n2 && t2.constructor === e2 ? t2 : "number" == typeof e2.BYTES_PER_ELEMENT ? new e2(t2) : Array.prototype.slice.call(t2);
}
function Sd(t2) {
  return ArrayBuffer.isView(t2) && !(t2 instanceof DataView);
}
function bd(t2) {
  const e2 = t2.length, n2 = new Array(e2);
  for (let t3 = 0; t3 !== e2; ++t3) n2[t3] = t3;
  return n2.sort(function(e3, n3) {
    return t2[e3] - t2[n3];
  }), n2;
}
function Td(t2, e2, n2) {
  const i2 = t2.length, r2 = new t2.constructor(i2);
  for (let s2 = 0, a2 = 0; a2 !== i2; ++s2) {
    const i3 = n2[s2] * e2;
    for (let n3 = 0; n3 !== e2; ++n3) r2[a2++] = t2[i3 + n3];
  }
  return r2;
}
function wd(t2, e2, n2, i2) {
  let r2 = 1, s2 = t2[0];
  for (; void 0 !== s2 && void 0 === s2[i2]; ) s2 = t2[r2++];
  if (void 0 === s2) return;
  let a2 = s2[i2];
  if (void 0 !== a2) if (Array.isArray(a2)) do {
    a2 = s2[i2], void 0 !== a2 && (e2.push(s2.time), n2.push.apply(n2, a2)), s2 = t2[r2++];
  } while (void 0 !== s2);
  else if (void 0 !== a2.toArray) do {
    a2 = s2[i2], void 0 !== a2 && (e2.push(s2.time), a2.toArray(n2, n2.length)), s2 = t2[r2++];
  } while (void 0 !== s2);
  else do {
    a2 = s2[i2], void 0 !== a2 && (e2.push(s2.time), n2.push(a2)), s2 = t2[r2++];
  } while (void 0 !== s2);
}
var Ed = { convertArray: Md, isTypedArray: Sd, getKeyframeOrder: bd, sortedArray: Td, flattenJSON: wd, subclip: function(t2, e2, n2, i2, r2 = 30) {
  const s2 = t2.clone();
  s2.name = e2;
  const a2 = [];
  for (let t3 = 0; t3 < s2.tracks.length; ++t3) {
    const e3 = s2.tracks[t3], o3 = e3.getValueSize(), l2 = [], c2 = [];
    for (let t4 = 0; t4 < e3.times.length; ++t4) {
      const s3 = e3.times[t4] * r2;
      if (!(s3 < n2 || s3 >= i2)) {
        l2.push(e3.times[t4]);
        for (let n3 = 0; n3 < o3; ++n3) c2.push(e3.values[t4 * o3 + n3]);
      }
    }
    0 !== l2.length && (e3.times = Md(l2, e3.times.constructor), e3.values = Md(c2, e3.values.constructor), a2.push(e3));
  }
  s2.tracks = a2;
  let o2 = 1 / 0;
  for (let t3 = 0; t3 < s2.tracks.length; ++t3) o2 > s2.tracks[t3].times[0] && (o2 = s2.tracks[t3].times[0]);
  for (let t3 = 0; t3 < s2.tracks.length; ++t3) s2.tracks[t3].shift(-1 * o2);
  return s2.resetDuration(), s2;
}, makeClipAdditive: function(t2, e2 = 0, n2 = t2, i2 = 30) {
  i2 <= 0 && (i2 = 30);
  const r2 = n2.tracks.length, s2 = e2 / i2;
  for (let e3 = 0; e3 < r2; ++e3) {
    const i3 = n2.tracks[e3], r3 = i3.ValueTypeName;
    if ("bool" === r3 || "string" === r3) continue;
    const a2 = t2.tracks.find(function(t3) {
      return t3.name === i3.name && t3.ValueTypeName === r3;
    });
    if (void 0 === a2) continue;
    let o2 = 0;
    const l2 = i3.getValueSize();
    i3.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline && (o2 = l2 / 3);
    let c2 = 0;
    const h2 = a2.getValueSize();
    a2.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline && (c2 = h2 / 3);
    const u2 = i3.times.length - 1;
    let d2;
    if (s2 <= i3.times[0]) {
      const t3 = o2, e4 = l2 - o2;
      d2 = i3.values.slice(t3, e4);
    } else if (s2 >= i3.times[u2]) {
      const t3 = u2 * l2 + o2, e4 = t3 + l2 - o2;
      d2 = i3.values.slice(t3, e4);
    } else {
      const t3 = i3.createInterpolant(), e4 = o2, n3 = l2 - o2;
      t3.evaluate(s2), d2 = t3.resultBuffer.slice(e4, n3);
    }
    if ("quaternion" === r3) {
      new Ri().fromArray(d2).normalize().conjugate().toArray(d2);
    }
    const p2 = a2.times.length;
    for (let t3 = 0; t3 < p2; ++t3) {
      const e4 = t3 * h2 + c2;
      if ("quaternion" === r3) Ri.multiplyQuaternionsFlat(a2.values, e4, d2, 0, a2.values, e4);
      else {
        const t4 = h2 - 2 * c2;
        for (let n3 = 0; n3 < t4; ++n3) a2.values[e4 + n3] -= d2[n3];
      }
    }
  }
  return t2.blendMode = ze, t2;
} };
var Ad = class {
  constructor(t2, e2, n2, i2) {
    this.parameterPositions = t2, this._cachedIndex = 0, this.resultBuffer = void 0 !== i2 ? i2 : new e2.constructor(n2), this.sampleValues = e2, this.valueSize = n2, this.settings = null, this.DefaultSettings_ = {};
  }
  evaluate(t2) {
    const e2 = this.parameterPositions;
    let n2 = this._cachedIndex, i2 = e2[n2], r2 = e2[n2 - 1];
    t: {
      e: {
        let s2;
        n: {
          i: if (!(t2 < i2)) {
            for (let s3 = n2 + 2; ; ) {
              if (void 0 === i2) {
                if (t2 < r2) break i;
                return n2 = e2.length, this._cachedIndex = n2, this.copySampleValue_(n2 - 1);
              }
              if (n2 === s3) break;
              if (r2 = i2, i2 = e2[++n2], t2 < i2) break e;
            }
            s2 = e2.length;
            break n;
          }
          if (t2 >= r2) break t;
          {
            const a2 = e2[1];
            t2 < a2 && (n2 = 2, r2 = a2);
            for (let s3 = n2 - 2; ; ) {
              if (void 0 === r2) return this._cachedIndex = 0, this.copySampleValue_(0);
              if (n2 === s3) break;
              if (i2 = r2, r2 = e2[--n2 - 1], t2 >= r2) break e;
            }
            s2 = n2, n2 = 0;
          }
        }
        for (; n2 < s2; ) {
          const i3 = n2 + s2 >>> 1;
          t2 < e2[i3] ? s2 = i3 : n2 = i3 + 1;
        }
        if (i2 = e2[n2], r2 = e2[n2 - 1], void 0 === r2) return this._cachedIndex = 0, this.copySampleValue_(0);
        if (void 0 === i2) return n2 = e2.length, this._cachedIndex = n2, this.copySampleValue_(n2 - 1);
      }
      this._cachedIndex = n2, this.intervalChanged_(n2, r2, i2);
    }
    return this.interpolate_(n2, r2, t2, i2);
  }
  getSettings_() {
    return this.settings || this.DefaultSettings_;
  }
  copySampleValue_(t2) {
    const e2 = this.resultBuffer, n2 = this.sampleValues, i2 = this.valueSize, r2 = t2 * i2;
    for (let t3 = 0; t3 !== i2; ++t3) e2[t3] = n2[r2 + t3];
    return e2;
  }
  interpolate_() {
    throw new Error("call to abstract method");
  }
  intervalChanged_() {
  }
};
var Rd = class extends Ad {
  constructor(t2, e2, n2, i2) {
    super(t2, e2, n2, i2), this._weightPrev = -0, this._offsetPrev = -0, this._weightNext = -0, this._offsetNext = -0, this.DefaultSettings_ = { endingStart: Ne, endingEnd: Ne };
  }
  intervalChanged_(t2, e2, n2) {
    const i2 = this.parameterPositions;
    let r2 = t2 - 2, s2 = t2 + 1, a2 = i2[r2], o2 = i2[s2];
    if (void 0 === a2) switch (this.getSettings_().endingStart) {
      case Oe:
        r2 = t2, a2 = 2 * e2 - n2;
        break;
      case Fe:
        r2 = i2.length - 2, a2 = e2 + i2[r2] - i2[r2 + 1];
        break;
      default:
        r2 = t2, a2 = n2;
    }
    if (void 0 === o2) switch (this.getSettings_().endingEnd) {
      case Oe:
        s2 = t2, o2 = 2 * n2 - e2;
        break;
      case Fe:
        s2 = 1, o2 = n2 + i2[1] - i2[0];
        break;
      default:
        s2 = t2 - 1, o2 = e2;
    }
    const l2 = 0.5 * (n2 - e2), c2 = this.valueSize;
    this._weightPrev = l2 / (e2 - a2), this._weightNext = l2 / (o2 - n2), this._offsetPrev = r2 * c2, this._offsetNext = s2 * c2;
  }
  interpolate_(t2, e2, n2, i2) {
    const r2 = this.resultBuffer, s2 = this.sampleValues, a2 = this.valueSize, o2 = t2 * a2, l2 = o2 - a2, c2 = this._offsetPrev, h2 = this._offsetNext, u2 = this._weightPrev, d2 = this._weightNext, p2 = (n2 - e2) / (i2 - e2), m2 = p2 * p2, f2 = m2 * p2, g2 = -u2 * f2 + 2 * u2 * m2 - u2 * p2, v2 = (1 + u2) * f2 + (-1.5 - 2 * u2) * m2 + (-0.5 + u2) * p2 + 1, _2 = (-1 - d2) * f2 + (1.5 + d2) * m2 + 0.5 * p2, x2 = d2 * f2 - d2 * m2;
    for (let t3 = 0; t3 !== a2; ++t3) r2[t3] = g2 * s2[c2 + t3] + v2 * s2[l2 + t3] + _2 * s2[o2 + t3] + x2 * s2[h2 + t3];
    return r2;
  }
};
var Cd = class extends Ad {
  constructor(t2, e2, n2, i2) {
    super(t2, e2, n2, i2);
  }
  interpolate_(t2, e2, n2, i2) {
    const r2 = this.resultBuffer, s2 = this.sampleValues, a2 = this.valueSize, o2 = t2 * a2, l2 = o2 - a2, c2 = (n2 - e2) / (i2 - e2), h2 = 1 - c2;
    for (let t3 = 0; t3 !== a2; ++t3) r2[t3] = s2[l2 + t3] * h2 + s2[o2 + t3] * c2;
    return r2;
  }
};
var Id = class extends Ad {
  constructor(t2, e2, n2, i2) {
    super(t2, e2, n2, i2);
  }
  interpolate_(t2) {
    return this.copySampleValue_(t2 - 1);
  }
};
var Pd = class {
  constructor(t2, e2, n2, i2) {
    if (void 0 === t2) throw new Error("THREE.KeyframeTrack: track name is undefined");
    if (void 0 === e2 || 0 === e2.length) throw new Error("THREE.KeyframeTrack: no keyframes in track named " + t2);
    this.name = t2, this.times = Md(e2, this.TimeBufferType), this.values = Md(n2, this.ValueBufferType), this.setInterpolation(i2 || this.DefaultInterpolation);
  }
  static toJSON(t2) {
    const e2 = t2.constructor;
    let n2;
    if (e2.toJSON !== this.toJSON) n2 = e2.toJSON(t2);
    else {
      n2 = { name: t2.name, times: Md(t2.times, Array), values: Md(t2.values, Array) };
      const e3 = t2.getInterpolation();
      e3 !== t2.DefaultInterpolation && (n2.interpolation = e3);
    }
    return n2.type = t2.ValueTypeName, n2;
  }
  InterpolantFactoryMethodDiscrete(t2) {
    return new Id(this.times, this.values, this.getValueSize(), t2);
  }
  InterpolantFactoryMethodLinear(t2) {
    return new Cd(this.times, this.values, this.getValueSize(), t2);
  }
  InterpolantFactoryMethodSmooth(t2) {
    return new Rd(this.times, this.values, this.getValueSize(), t2);
  }
  setInterpolation(t2) {
    let e2;
    switch (t2) {
      case Le:
        e2 = this.InterpolantFactoryMethodDiscrete;
        break;
      case Ue:
        e2 = this.InterpolantFactoryMethodLinear;
        break;
      case De:
        e2 = this.InterpolantFactoryMethodSmooth;
    }
    if (void 0 === e2) {
      const e3 = "unsupported interpolation for " + this.ValueTypeName + " keyframe track named " + this.name;
      if (void 0 === this.createInterpolant) {
        if (t2 === this.DefaultInterpolation) throw new Error(e3);
        this.setInterpolation(this.DefaultInterpolation);
      }
      return console.warn("THREE.KeyframeTrack:", e3), this;
    }
    return this.createInterpolant = e2, this;
  }
  getInterpolation() {
    switch (this.createInterpolant) {
      case this.InterpolantFactoryMethodDiscrete:
        return Le;
      case this.InterpolantFactoryMethodLinear:
        return Ue;
      case this.InterpolantFactoryMethodSmooth:
        return De;
    }
  }
  getValueSize() {
    return this.values.length / this.times.length;
  }
  shift(t2) {
    if (0 !== t2) {
      const e2 = this.times;
      for (let n2 = 0, i2 = e2.length; n2 !== i2; ++n2) e2[n2] += t2;
    }
    return this;
  }
  scale(t2) {
    if (1 !== t2) {
      const e2 = this.times;
      for (let n2 = 0, i2 = e2.length; n2 !== i2; ++n2) e2[n2] *= t2;
    }
    return this;
  }
  trim(t2, e2) {
    const n2 = this.times, i2 = n2.length;
    let r2 = 0, s2 = i2 - 1;
    for (; r2 !== i2 && n2[r2] < t2; ) ++r2;
    for (; -1 !== s2 && n2[s2] > e2; ) --s2;
    if (++s2, 0 !== r2 || s2 !== i2) {
      r2 >= s2 && (s2 = Math.max(s2, 1), r2 = s2 - 1);
      const t3 = this.getValueSize();
      this.times = n2.slice(r2, s2), this.values = this.values.slice(r2 * t3, s2 * t3);
    }
    return this;
  }
  validate() {
    let t2 = true;
    const e2 = this.getValueSize();
    e2 - Math.floor(e2) != 0 && (console.error("THREE.KeyframeTrack: Invalid value size in track.", this), t2 = false);
    const n2 = this.times, i2 = this.values, r2 = n2.length;
    0 === r2 && (console.error("THREE.KeyframeTrack: Track is empty.", this), t2 = false);
    let s2 = null;
    for (let e3 = 0; e3 !== r2; e3++) {
      const i3 = n2[e3];
      if ("number" == typeof i3 && isNaN(i3)) {
        console.error("THREE.KeyframeTrack: Time is not a valid number.", this, e3, i3), t2 = false;
        break;
      }
      if (null !== s2 && s2 > i3) {
        console.error("THREE.KeyframeTrack: Out of order keys.", this, e3, i3, s2), t2 = false;
        break;
      }
      s2 = i3;
    }
    if (void 0 !== i2 && Sd(i2)) for (let e3 = 0, n3 = i2.length; e3 !== n3; ++e3) {
      const n4 = i2[e3];
      if (isNaN(n4)) {
        console.error("THREE.KeyframeTrack: Value is not a valid number.", this, e3, n4), t2 = false;
        break;
      }
    }
    return t2;
  }
  optimize() {
    const t2 = this.times.slice(), e2 = this.values.slice(), n2 = this.getValueSize(), i2 = this.getInterpolation() === De, r2 = t2.length - 1;
    let s2 = 1;
    for (let a2 = 1; a2 < r2; ++a2) {
      let r3 = false;
      const o2 = t2[a2];
      if (o2 !== t2[a2 + 1] && (1 !== a2 || o2 !== t2[0])) if (i2) r3 = true;
      else {
        const t3 = a2 * n2, i3 = t3 - n2, s3 = t3 + n2;
        for (let a3 = 0; a3 !== n2; ++a3) {
          const n3 = e2[t3 + a3];
          if (n3 !== e2[i3 + a3] || n3 !== e2[s3 + a3]) {
            r3 = true;
            break;
          }
        }
      }
      if (r3) {
        if (a2 !== s2) {
          t2[s2] = t2[a2];
          const i3 = a2 * n2, r4 = s2 * n2;
          for (let t3 = 0; t3 !== n2; ++t3) e2[r4 + t3] = e2[i3 + t3];
        }
        ++s2;
      }
    }
    if (r2 > 0) {
      t2[s2] = t2[r2];
      for (let t3 = r2 * n2, i3 = s2 * n2, a2 = 0; a2 !== n2; ++a2) e2[i3 + a2] = e2[t3 + a2];
      ++s2;
    }
    return s2 !== t2.length ? (this.times = t2.slice(0, s2), this.values = e2.slice(0, s2 * n2)) : (this.times = t2, this.values = e2), this;
  }
  clone() {
    const t2 = this.times.slice(), e2 = this.values.slice(), n2 = new (0, this.constructor)(this.name, t2, e2);
    return n2.createInterpolant = this.createInterpolant, n2;
  }
};
Pd.prototype.TimeBufferType = Float32Array, Pd.prototype.ValueBufferType = Float32Array, Pd.prototype.DefaultInterpolation = Ue;
var Ld = class extends Pd {
  constructor(t2, e2, n2) {
    super(t2, e2, n2);
  }
};
Ld.prototype.ValueTypeName = "bool", Ld.prototype.ValueBufferType = Array, Ld.prototype.DefaultInterpolation = Le, Ld.prototype.InterpolantFactoryMethodLinear = void 0, Ld.prototype.InterpolantFactoryMethodSmooth = void 0;
var Ud = class extends Pd {
};
Ud.prototype.ValueTypeName = "color";
var Dd = class extends Pd {
};
Dd.prototype.ValueTypeName = "number";
var Nd = class extends Ad {
  constructor(t2, e2, n2, i2) {
    super(t2, e2, n2, i2);
  }
  interpolate_(t2, e2, n2, i2) {
    const r2 = this.resultBuffer, s2 = this.sampleValues, a2 = this.valueSize, o2 = (n2 - e2) / (i2 - e2);
    let l2 = t2 * a2;
    for (let t3 = l2 + a2; l2 !== t3; l2 += 4) Ri.slerpFlat(r2, 0, s2, l2 - a2, s2, l2, o2);
    return r2;
  }
};
var Od = class extends Pd {
  InterpolantFactoryMethodLinear(t2) {
    return new Nd(this.times, this.values, this.getValueSize(), t2);
  }
};
Od.prototype.ValueTypeName = "quaternion", Od.prototype.InterpolantFactoryMethodSmooth = void 0;
var Fd = class extends Pd {
  constructor(t2, e2, n2) {
    super(t2, e2, n2);
  }
};
Fd.prototype.ValueTypeName = "string", Fd.prototype.ValueBufferType = Array, Fd.prototype.DefaultInterpolation = Le, Fd.prototype.InterpolantFactoryMethodLinear = void 0, Fd.prototype.InterpolantFactoryMethodSmooth = void 0;
var Bd = class extends Pd {
};
Bd.prototype.ValueTypeName = "vector";
var zd = class {
  constructor(t2 = "", e2 = -1, n2 = [], i2 = 2500) {
    this.name = t2, this.tracks = n2, this.duration = e2, this.blendMode = i2, this.uuid = Gn(), this.duration < 0 && this.resetDuration();
  }
  static parse(t2) {
    const e2 = [], n2 = t2.tracks, i2 = 1 / (t2.fps || 1);
    for (let t3 = 0, r3 = n2.length; t3 !== r3; ++t3) e2.push(kd(n2[t3]).scale(i2));
    const r2 = new this(t2.name, t2.duration, e2, t2.blendMode);
    return r2.uuid = t2.uuid, r2;
  }
  static toJSON(t2) {
    const e2 = [], n2 = t2.tracks, i2 = { name: t2.name, duration: t2.duration, tracks: e2, uuid: t2.uuid, blendMode: t2.blendMode };
    for (let t3 = 0, i3 = n2.length; t3 !== i3; ++t3) e2.push(Pd.toJSON(n2[t3]));
    return i2;
  }
  static CreateFromMorphTargetSequence(t2, e2, n2, i2) {
    const r2 = e2.length, s2 = [];
    for (let t3 = 0; t3 < r2; t3++) {
      let a2 = [], o2 = [];
      a2.push((t3 + r2 - 1) % r2, t3, (t3 + 1) % r2), o2.push(0, 1, 0);
      const l2 = bd(a2);
      a2 = Td(a2, 1, l2), o2 = Td(o2, 1, l2), i2 || 0 !== a2[0] || (a2.push(r2), o2.push(o2[0])), s2.push(new Dd(".morphTargetInfluences[" + e2[t3].name + "]", a2, o2).scale(1 / n2));
    }
    return new this(t2, -1, s2);
  }
  static findByName(t2, e2) {
    let n2 = t2;
    if (!Array.isArray(t2)) {
      const e3 = t2;
      n2 = e3.geometry && e3.geometry.animations || e3.animations;
    }
    for (let t3 = 0; t3 < n2.length; t3++) if (n2[t3].name === e2) return n2[t3];
    return null;
  }
  static CreateClipsFromMorphTargetSequences(t2, e2, n2) {
    const i2 = {}, r2 = /^([\w-]*?)([\d]+)$/;
    for (let e3 = 0, n3 = t2.length; e3 < n3; e3++) {
      const n4 = t2[e3], s3 = n4.name.match(r2);
      if (s3 && s3.length > 1) {
        const t3 = s3[1];
        let e4 = i2[t3];
        e4 || (i2[t3] = e4 = []), e4.push(n4);
      }
    }
    const s2 = [];
    for (const t3 in i2) s2.push(this.CreateFromMorphTargetSequence(t3, i2[t3], e2, n2));
    return s2;
  }
  static parseAnimation(t2, e2) {
    if (!t2) return console.error("THREE.AnimationClip: No animation in JSONLoader data."), null;
    const n2 = function(t3, e3, n3, i3, r3) {
      if (0 !== n3.length) {
        const s3 = [], a3 = [];
        wd(n3, s3, a3, i3), 0 !== s3.length && r3.push(new t3(e3, s3, a3));
      }
    }, i2 = [], r2 = t2.name || "default", s2 = t2.fps || 30, a2 = t2.blendMode;
    let o2 = t2.length || -1;
    const l2 = t2.hierarchy || [];
    for (let t3 = 0; t3 < l2.length; t3++) {
      const r3 = l2[t3].keys;
      if (r3 && 0 !== r3.length) if (r3[0].morphTargets) {
        const t4 = {};
        let e3;
        for (e3 = 0; e3 < r3.length; e3++) if (r3[e3].morphTargets) for (let n3 = 0; n3 < r3[e3].morphTargets.length; n3++) t4[r3[e3].morphTargets[n3]] = -1;
        for (const n3 in t4) {
          const t5 = [], s3 = [];
          for (let i3 = 0; i3 !== r3[e3].morphTargets.length; ++i3) {
            const i4 = r3[e3];
            t5.push(i4.time), s3.push(i4.morphTarget === n3 ? 1 : 0);
          }
          i2.push(new Dd(".morphTargetInfluence[" + n3 + "]", t5, s3));
        }
        o2 = t4.length * s2;
      } else {
        const s3 = ".bones[" + e2[t3].name + "]";
        n2(Bd, s3 + ".position", r3, "pos", i2), n2(Od, s3 + ".quaternion", r3, "rot", i2), n2(Bd, s3 + ".scale", r3, "scl", i2);
      }
    }
    if (0 === i2.length) return null;
    return new this(r2, o2, i2, a2);
  }
  resetDuration() {
    let t2 = 0;
    for (let e2 = 0, n2 = this.tracks.length; e2 !== n2; ++e2) {
      const n3 = this.tracks[e2];
      t2 = Math.max(t2, n3.times[n3.times.length - 1]);
    }
    return this.duration = t2, this;
  }
  trim() {
    for (let t2 = 0; t2 < this.tracks.length; t2++) this.tracks[t2].trim(0, this.duration);
    return this;
  }
  validate() {
    let t2 = true;
    for (let e2 = 0; e2 < this.tracks.length; e2++) t2 = t2 && this.tracks[e2].validate();
    return t2;
  }
  optimize() {
    for (let t2 = 0; t2 < this.tracks.length; t2++) this.tracks[t2].optimize();
    return this;
  }
  clone() {
    const t2 = [];
    for (let e2 = 0; e2 < this.tracks.length; e2++) t2.push(this.tracks[e2].clone());
    return new this.constructor(this.name, this.duration, t2, this.blendMode);
  }
  toJSON() {
    return this.constructor.toJSON(this);
  }
};
function kd(t2) {
  if (void 0 === t2.type) throw new Error("THREE.KeyframeTrack: track type undefined, can not parse");
  const e2 = function(t3) {
    switch (t3.toLowerCase()) {
      case "scalar":
      case "double":
      case "float":
      case "number":
      case "integer":
        return Dd;
      case "vector":
      case "vector2":
      case "vector3":
      case "vector4":
        return Bd;
      case "color":
        return Ud;
      case "quaternion":
        return Od;
      case "bool":
      case "boolean":
        return Ld;
      case "string":
        return Fd;
    }
    throw new Error("THREE.KeyframeTrack: Unsupported typeName: " + t3);
  }(t2.type);
  if (void 0 === t2.times) {
    const e3 = [], n2 = [];
    wd(t2.keys, e3, n2, "value"), t2.times = e3, t2.values = n2;
  }
  return void 0 !== e2.parse ? e2.parse(t2) : new e2(t2.name, t2.times, t2.values, t2.interpolation);
}
var Vd = { enabled: false, files: {}, add: function(t2, e2) {
  false !== this.enabled && (this.files[t2] = e2);
}, get: function(t2) {
  if (false !== this.enabled) return this.files[t2];
}, remove: function(t2) {
  delete this.files[t2];
}, clear: function() {
  this.files = {};
} };
var Hd = class {
  constructor(t2, e2, n2) {
    const i2 = this;
    let r2, s2 = false, a2 = 0, o2 = 0;
    const l2 = [];
    this.onStart = void 0, this.onLoad = t2, this.onProgress = e2, this.onError = n2, this.itemStart = function(t3) {
      o2++, false === s2 && void 0 !== i2.onStart && i2.onStart(t3, a2, o2), s2 = true;
    }, this.itemEnd = function(t3) {
      a2++, void 0 !== i2.onProgress && i2.onProgress(t3, a2, o2), a2 === o2 && (s2 = false, void 0 !== i2.onLoad && i2.onLoad());
    }, this.itemError = function(t3) {
      void 0 !== i2.onError && i2.onError(t3);
    }, this.resolveURL = function(t3) {
      return r2 ? r2(t3) : t3;
    }, this.setURLModifier = function(t3) {
      return r2 = t3, this;
    }, this.addHandler = function(t3, e3) {
      return l2.push(t3, e3), this;
    }, this.removeHandler = function(t3) {
      const e3 = l2.indexOf(t3);
      return -1 !== e3 && l2.splice(e3, 2), this;
    }, this.getHandler = function(t3) {
      for (let e3 = 0, n3 = l2.length; e3 < n3; e3 += 2) {
        const n4 = l2[e3], i3 = l2[e3 + 1];
        if (n4.global && (n4.lastIndex = 0), n4.test(t3)) return i3;
      }
      return null;
    };
  }
};
var Gd = new Hd();
var Wd = class {
  constructor(t2) {
    this.manager = void 0 !== t2 ? t2 : Gd, this.crossOrigin = "anonymous", this.withCredentials = false, this.path = "", this.resourcePath = "", this.requestHeader = {};
  }
  load() {
  }
  loadAsync(t2, e2) {
    const n2 = this;
    return new Promise(function(i2, r2) {
      n2.load(t2, i2, e2, r2);
    });
  }
  parse() {
  }
  setCrossOrigin(t2) {
    return this.crossOrigin = t2, this;
  }
  setWithCredentials(t2) {
    return this.withCredentials = t2, this;
  }
  setPath(t2) {
    return this.path = t2, this;
  }
  setResourcePath(t2) {
    return this.resourcePath = t2, this;
  }
  setRequestHeader(t2) {
    return this.requestHeader = t2, this;
  }
};
Wd.DEFAULT_MATERIAL_NAME = "__DEFAULT";
var Xd = {};
var jd = class extends Error {
  constructor(t2, e2) {
    super(t2), this.response = e2;
  }
};
var qd = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    void 0 === t2 && (t2 = ""), void 0 !== this.path && (t2 = this.path + t2), t2 = this.manager.resolveURL(t2);
    const r2 = Vd.get(t2);
    if (void 0 !== r2) return this.manager.itemStart(t2), setTimeout(() => {
      e2 && e2(r2), this.manager.itemEnd(t2);
    }, 0), r2;
    if (void 0 !== Xd[t2]) return void Xd[t2].push({ onLoad: e2, onProgress: n2, onError: i2 });
    Xd[t2] = [], Xd[t2].push({ onLoad: e2, onProgress: n2, onError: i2 });
    const s2 = new Request(t2, { headers: new Headers(this.requestHeader), credentials: this.withCredentials ? "include" : "same-origin" }), a2 = this.mimeType, o2 = this.responseType;
    fetch(s2).then((e3) => {
      if (200 === e3.status || 0 === e3.status) {
        if (0 === e3.status && console.warn("THREE.FileLoader: HTTP Status 0 received."), "undefined" == typeof ReadableStream || void 0 === e3.body || void 0 === e3.body.getReader) return e3;
        const n3 = Xd[t2], i3 = e3.body.getReader(), r3 = e3.headers.get("X-File-Size") || e3.headers.get("Content-Length"), s3 = r3 ? parseInt(r3) : 0, a3 = 0 !== s3;
        let o3 = 0;
        const l2 = new ReadableStream({ start(t3) {
          !function e4() {
            i3.read().then(({ done: i4, value: r4 }) => {
              if (i4) t3.close();
              else {
                o3 += r4.byteLength;
                const i5 = new ProgressEvent("progress", { lengthComputable: a3, loaded: o3, total: s3 });
                for (let t4 = 0, e5 = n3.length; t4 < e5; t4++) {
                  const e6 = n3[t4];
                  e6.onProgress && e6.onProgress(i5);
                }
                t3.enqueue(r4), e4();
              }
            }, (e5) => {
              t3.error(e5);
            });
          }();
        } });
        return new Response(l2);
      }
      throw new jd(`fetch for "${e3.url}" responded with ${e3.status}: ${e3.statusText}`, e3);
    }).then((t3) => {
      switch (o2) {
        case "arraybuffer":
          return t3.arrayBuffer();
        case "blob":
          return t3.blob();
        case "document":
          return t3.text().then((t4) => new DOMParser().parseFromString(t4, a2));
        case "json":
          return t3.json();
        default:
          if (void 0 === a2) return t3.text();
          {
            const e3 = /charset="?([^;"\s]*)"?/i.exec(a2), n3 = e3 && e3[1] ? e3[1].toLowerCase() : void 0, i3 = new TextDecoder(n3);
            return t3.arrayBuffer().then((t4) => i3.decode(t4));
          }
      }
    }).then((e3) => {
      Vd.add(t2, e3);
      const n3 = Xd[t2];
      delete Xd[t2];
      for (let t3 = 0, i3 = n3.length; t3 < i3; t3++) {
        const i4 = n3[t3];
        i4.onLoad && i4.onLoad(e3);
      }
    }).catch((e3) => {
      const n3 = Xd[t2];
      if (void 0 === n3) throw this.manager.itemError(t2), e3;
      delete Xd[t2];
      for (let t3 = 0, i3 = n3.length; t3 < i3; t3++) {
        const i4 = n3[t3];
        i4.onError && i4.onError(e3);
      }
      this.manager.itemError(t2);
    }).finally(() => {
      this.manager.itemEnd(t2);
    }), this.manager.itemStart(t2);
  }
  setResponseType(t2) {
    return this.responseType = t2, this;
  }
  setMimeType(t2) {
    return this.mimeType = t2, this;
  }
};
var Yd = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = new qd(this.manager);
    s2.setPath(this.path), s2.setRequestHeader(this.requestHeader), s2.setWithCredentials(this.withCredentials), s2.load(t2, function(n3) {
      try {
        e2(r2.parse(JSON.parse(n3)));
      } catch (e3) {
        i2 ? i2(e3) : console.error(e3), r2.manager.itemError(t2);
      }
    }, n2, i2);
  }
  parse(t2) {
    const e2 = [];
    for (let n2 = 0; n2 < t2.length; n2++) {
      const i2 = zd.parse(t2[n2]);
      e2.push(i2);
    }
    return e2;
  }
};
var Zd = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = [], a2 = new Bh(), o2 = new qd(this.manager);
    o2.setPath(this.path), o2.setResponseType("arraybuffer"), o2.setRequestHeader(this.requestHeader), o2.setWithCredentials(r2.withCredentials);
    let l2 = 0;
    function c2(c3) {
      o2.load(t2[c3], function(t3) {
        const n3 = r2.parse(t3, true);
        s2[c3] = { width: n3.width, height: n3.height, format: n3.format, mipmaps: n3.mipmaps }, l2 += 1, 6 === l2 && (1 === n3.mipmapCount && (a2.minFilter = Mt), a2.image = s2, a2.format = n3.format, a2.needsUpdate = true, e2 && e2(a2));
      }, n2, i2);
    }
    if (Array.isArray(t2)) for (let e3 = 0, n3 = t2.length; e3 < n3; ++e3) c2(e3);
    else o2.load(t2, function(t3) {
      const n3 = r2.parse(t3, true);
      if (n3.isCubemap) {
        const t4 = n3.mipmaps.length / n3.mipmapCount;
        for (let e3 = 0; e3 < t4; e3++) {
          s2[e3] = { mipmaps: [] };
          for (let t5 = 0; t5 < n3.mipmapCount; t5++) s2[e3].mipmaps.push(n3.mipmaps[e3 * n3.mipmapCount + t5]), s2[e3].format = n3.format, s2[e3].width = n3.width, s2[e3].height = n3.height;
        }
        a2.image = s2;
      } else a2.image.width = n3.width, a2.image.height = n3.height, a2.mipmaps = n3.mipmaps;
      1 === n3.mipmapCount && (a2.minFilter = Mt), a2.format = n3.format, a2.needsUpdate = true, e2 && e2(a2);
    }, n2, i2);
    return a2;
  }
};
var Jd = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    void 0 !== this.path && (t2 = this.path + t2), t2 = this.manager.resolveURL(t2);
    const r2 = this, s2 = Vd.get(t2);
    if (void 0 !== s2) return r2.manager.itemStart(t2), setTimeout(function() {
      e2 && e2(s2), r2.manager.itemEnd(t2);
    }, 0), s2;
    const a2 = ni("img");
    function o2() {
      c2(), Vd.add(t2, this), e2 && e2(this), r2.manager.itemEnd(t2);
    }
    function l2(e3) {
      c2(), i2 && i2(e3), r2.manager.itemError(t2), r2.manager.itemEnd(t2);
    }
    function c2() {
      a2.removeEventListener("load", o2, false), a2.removeEventListener("error", l2, false);
    }
    return a2.addEventListener("load", o2, false), a2.addEventListener("error", l2, false), "data:" !== t2.slice(0, 5) && void 0 !== this.crossOrigin && (a2.crossOrigin = this.crossOrigin), r2.manager.itemStart(t2), a2.src = t2, a2;
  }
};
var Kd = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = new Qs();
    r2.colorSpace = Je;
    const s2 = new Jd(this.manager);
    s2.setCrossOrigin(this.crossOrigin), s2.setPath(this.path);
    let a2 = 0;
    function o2(n3) {
      s2.load(t2[n3], function(t3) {
        r2.images[n3] = t3, a2++, 6 === a2 && (r2.needsUpdate = true, e2 && e2(r2));
      }, void 0, i2);
    }
    for (let e3 = 0; e3 < t2.length; ++e3) o2(e3);
    return r2;
  }
};
var $d = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = new Bc(), a2 = new qd(this.manager);
    return a2.setResponseType("arraybuffer"), a2.setRequestHeader(this.requestHeader), a2.setPath(this.path), a2.setWithCredentials(r2.withCredentials), a2.load(t2, function(t3) {
      let n3;
      try {
        n3 = r2.parse(t3);
      } catch (t4) {
        if (void 0 === i2) return void console.error(t4);
        i2(t4);
      }
      void 0 !== n3.image ? s2.image = n3.image : void 0 !== n3.data && (s2.image.width = n3.width, s2.image.height = n3.height, s2.image.data = n3.data), s2.wrapS = void 0 !== n3.wrapS ? n3.wrapS : mt, s2.wrapT = void 0 !== n3.wrapT ? n3.wrapT : mt, s2.magFilter = void 0 !== n3.magFilter ? n3.magFilter : Mt, s2.minFilter = void 0 !== n3.minFilter ? n3.minFilter : Mt, s2.anisotropy = void 0 !== n3.anisotropy ? n3.anisotropy : 1, void 0 !== n3.colorSpace && (s2.colorSpace = n3.colorSpace), void 0 !== n3.flipY && (s2.flipY = n3.flipY), void 0 !== n3.format && (s2.format = n3.format), void 0 !== n3.type && (s2.type = n3.type), void 0 !== n3.mipmaps && (s2.mipmaps = n3.mipmaps, s2.minFilter = Tt), 1 === n3.mipmapCount && (s2.minFilter = Mt), void 0 !== n3.generateMipmaps && (s2.generateMipmaps = n3.generateMipmaps), s2.needsUpdate = true, e2 && e2(s2, n3);
    }, n2, i2), s2;
  }
};
var Qd = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = new yi(), s2 = new Jd(this.manager);
    return s2.setCrossOrigin(this.crossOrigin), s2.setPath(this.path), s2.load(t2, function(t3) {
      r2.image = t3, r2.needsUpdate = true, void 0 !== e2 && e2(r2);
    }, n2, i2), r2;
  }
};
var tp = class extends Lr {
  constructor(t2, e2 = 1) {
    super(), this.isLight = true, this.type = "Light", this.color = new Kr(t2), this.intensity = e2;
  }
  dispose() {
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.color.copy(t2.color), this.intensity = t2.intensity, this;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return e2.object.color = this.color.getHex(), e2.object.intensity = this.intensity, void 0 !== this.groundColor && (e2.object.groundColor = this.groundColor.getHex()), void 0 !== this.distance && (e2.object.distance = this.distance), void 0 !== this.angle && (e2.object.angle = this.angle), void 0 !== this.decay && (e2.object.decay = this.decay), void 0 !== this.penumbra && (e2.object.penumbra = this.penumbra), void 0 !== this.shadow && (e2.object.shadow = this.shadow.toJSON()), void 0 !== this.target && (e2.object.target = this.target.uuid), e2;
  }
};
var ep = class extends tp {
  constructor(t2, e2, n2) {
    super(t2, n2), this.isHemisphereLight = true, this.type = "HemisphereLight", this.position.copy(Lr.DEFAULT_UP), this.updateMatrix(), this.groundColor = new Kr(e2);
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.groundColor.copy(t2.groundColor), this;
  }
};
var np = new sr();
var ip = new Ci();
var rp = new Ci();
var sp = class {
  constructor(t2) {
    this.camera = t2, this.intensity = 1, this.bias = 0, this.normalBias = 0, this.radius = 1, this.blurSamples = 8, this.mapSize = new Jn(512, 512), this.map = null, this.mapPass = null, this.matrix = new sr(), this.autoUpdate = true, this.needsUpdate = false, this._frustum = new oa(), this._frameExtents = new Jn(1, 1), this._viewportCount = 1, this._viewports = [new Mi(0, 0, 1, 1)];
  }
  getViewportCount() {
    return this._viewportCount;
  }
  getFrustum() {
    return this._frustum;
  }
  updateMatrices(t2) {
    const e2 = this.camera, n2 = this.matrix;
    ip.setFromMatrixPosition(t2.matrixWorld), e2.position.copy(ip), rp.setFromMatrixPosition(t2.target.matrixWorld), e2.lookAt(rp), e2.updateMatrixWorld(), np.multiplyMatrices(e2.projectionMatrix, e2.matrixWorldInverse), this._frustum.setFromProjectionMatrix(np), n2.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), n2.multiply(np);
  }
  getViewport(t2) {
    return this._viewports[t2];
  }
  getFrameExtents() {
    return this._frameExtents;
  }
  dispose() {
    this.map && this.map.dispose(), this.mapPass && this.mapPass.dispose();
  }
  copy(t2) {
    return this.camera = t2.camera.clone(), this.intensity = t2.intensity, this.bias = t2.bias, this.radius = t2.radius, this.mapSize.copy(t2.mapSize), this;
  }
  clone() {
    return new this.constructor().copy(this);
  }
  toJSON() {
    const t2 = {};
    return 1 !== this.intensity && (t2.intensity = this.intensity), 0 !== this.bias && (t2.bias = this.bias), 0 !== this.normalBias && (t2.normalBias = this.normalBias), 1 !== this.radius && (t2.radius = this.radius), 512 === this.mapSize.x && 512 === this.mapSize.y || (t2.mapSize = this.mapSize.toArray()), t2.camera = this.camera.toJSON(false).object, delete t2.camera.matrix, t2;
  }
};
var ap = class extends sp {
  constructor() {
    super(new Js(50, 1, 0.5, 500)), this.isSpotLightShadow = true, this.focus = 1;
  }
  updateMatrices(t2) {
    const e2 = this.camera, n2 = 2 * Hn * t2.angle * this.focus, i2 = this.mapSize.width / this.mapSize.height, r2 = t2.distance || e2.far;
    n2 === e2.fov && i2 === e2.aspect && r2 === e2.far || (e2.fov = n2, e2.aspect = i2, e2.far = r2, e2.updateProjectionMatrix()), super.updateMatrices(t2);
  }
  copy(t2) {
    return super.copy(t2), this.focus = t2.focus, this;
  }
};
var op = class extends tp {
  constructor(t2, e2, n2 = 0, i2 = Math.PI / 3, r2 = 0, s2 = 2) {
    super(t2, e2), this.isSpotLight = true, this.type = "SpotLight", this.position.copy(Lr.DEFAULT_UP), this.updateMatrix(), this.target = new Lr(), this.distance = n2, this.angle = i2, this.penumbra = r2, this.decay = s2, this.map = null, this.shadow = new ap();
  }
  get power() {
    return this.intensity * Math.PI;
  }
  set power(t2) {
    this.intensity = t2 / Math.PI;
  }
  dispose() {
    this.shadow.dispose();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.distance = t2.distance, this.angle = t2.angle, this.penumbra = t2.penumbra, this.decay = t2.decay, this.target = t2.target.clone(), this.shadow = t2.shadow.clone(), this;
  }
};
var lp = new sr();
var cp = new Ci();
var hp = new Ci();
var up = class extends sp {
  constructor() {
    super(new Js(90, 1, 0.5, 500)), this.isPointLightShadow = true, this._frameExtents = new Jn(4, 2), this._viewportCount = 6, this._viewports = [new Mi(2, 1, 1, 1), new Mi(0, 1, 1, 1), new Mi(3, 1, 1, 1), new Mi(1, 1, 1, 1), new Mi(3, 0, 1, 1), new Mi(1, 0, 1, 1)], this._cubeDirections = [new Ci(1, 0, 0), new Ci(-1, 0, 0), new Ci(0, 0, 1), new Ci(0, 0, -1), new Ci(0, 1, 0), new Ci(0, -1, 0)], this._cubeUps = [new Ci(0, 1, 0), new Ci(0, 1, 0), new Ci(0, 1, 0), new Ci(0, 1, 0), new Ci(0, 0, 1), new Ci(0, 0, -1)];
  }
  updateMatrices(t2, e2 = 0) {
    const n2 = this.camera, i2 = this.matrix, r2 = t2.distance || n2.far;
    r2 !== n2.far && (n2.far = r2, n2.updateProjectionMatrix()), cp.setFromMatrixPosition(t2.matrixWorld), n2.position.copy(cp), hp.copy(n2.position), hp.add(this._cubeDirections[e2]), n2.up.copy(this._cubeUps[e2]), n2.lookAt(hp), n2.updateMatrixWorld(), i2.makeTranslation(-cp.x, -cp.y, -cp.z), lp.multiplyMatrices(n2.projectionMatrix, n2.matrixWorldInverse), this._frustum.setFromProjectionMatrix(lp);
  }
};
var dp = class extends tp {
  constructor(t2, e2, n2 = 0, i2 = 2) {
    super(t2, e2), this.isPointLight = true, this.type = "PointLight", this.distance = n2, this.decay = i2, this.shadow = new up();
  }
  get power() {
    return 4 * this.intensity * Math.PI;
  }
  set power(t2) {
    this.intensity = t2 / (4 * Math.PI);
  }
  dispose() {
    this.shadow.dispose();
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.distance = t2.distance, this.decay = t2.decay, this.shadow = t2.shadow.clone(), this;
  }
};
var pp = class extends sp {
  constructor() {
    super(new ba(-5, 5, 5, -5, 0.5, 500)), this.isDirectionalLightShadow = true;
  }
};
var mp = class extends tp {
  constructor(t2, e2) {
    super(t2, e2), this.isDirectionalLight = true, this.type = "DirectionalLight", this.position.copy(Lr.DEFAULT_UP), this.updateMatrix(), this.target = new Lr(), this.shadow = new pp();
  }
  dispose() {
    this.shadow.dispose();
  }
  copy(t2) {
    return super.copy(t2), this.target = t2.target.clone(), this.shadow = t2.shadow.clone(), this;
  }
};
var fp = class extends tp {
  constructor(t2, e2) {
    super(t2, e2), this.isAmbientLight = true, this.type = "AmbientLight";
  }
};
var gp = class extends tp {
  constructor(t2, e2, n2 = 10, i2 = 10) {
    super(t2, e2), this.isRectAreaLight = true, this.type = "RectAreaLight", this.width = n2, this.height = i2;
  }
  get power() {
    return this.intensity * this.width * this.height * Math.PI;
  }
  set power(t2) {
    this.intensity = t2 / (this.width * this.height * Math.PI);
  }
  copy(t2) {
    return super.copy(t2), this.width = t2.width, this.height = t2.height, this;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return e2.object.width = this.width, e2.object.height = this.height, e2;
  }
};
var vp = class {
  constructor() {
    this.isSphericalHarmonics3 = true, this.coefficients = [];
    for (let t2 = 0; t2 < 9; t2++) this.coefficients.push(new Ci());
  }
  set(t2) {
    for (let e2 = 0; e2 < 9; e2++) this.coefficients[e2].copy(t2[e2]);
    return this;
  }
  zero() {
    for (let t2 = 0; t2 < 9; t2++) this.coefficients[t2].set(0, 0, 0);
    return this;
  }
  getAt(t2, e2) {
    const n2 = t2.x, i2 = t2.y, r2 = t2.z, s2 = this.coefficients;
    return e2.copy(s2[0]).multiplyScalar(0.282095), e2.addScaledVector(s2[1], 0.488603 * i2), e2.addScaledVector(s2[2], 0.488603 * r2), e2.addScaledVector(s2[3], 0.488603 * n2), e2.addScaledVector(s2[4], n2 * i2 * 1.092548), e2.addScaledVector(s2[5], i2 * r2 * 1.092548), e2.addScaledVector(s2[6], 0.315392 * (3 * r2 * r2 - 1)), e2.addScaledVector(s2[7], n2 * r2 * 1.092548), e2.addScaledVector(s2[8], 0.546274 * (n2 * n2 - i2 * i2)), e2;
  }
  getIrradianceAt(t2, e2) {
    const n2 = t2.x, i2 = t2.y, r2 = t2.z, s2 = this.coefficients;
    return e2.copy(s2[0]).multiplyScalar(0.886227), e2.addScaledVector(s2[1], 1.023328 * i2), e2.addScaledVector(s2[2], 1.023328 * r2), e2.addScaledVector(s2[3], 1.023328 * n2), e2.addScaledVector(s2[4], 0.858086 * n2 * i2), e2.addScaledVector(s2[5], 0.858086 * i2 * r2), e2.addScaledVector(s2[6], 0.743125 * r2 * r2 - 0.247708), e2.addScaledVector(s2[7], 0.858086 * n2 * r2), e2.addScaledVector(s2[8], 0.429043 * (n2 * n2 - i2 * i2)), e2;
  }
  add(t2) {
    for (let e2 = 0; e2 < 9; e2++) this.coefficients[e2].add(t2.coefficients[e2]);
    return this;
  }
  addScaledSH(t2, e2) {
    for (let n2 = 0; n2 < 9; n2++) this.coefficients[n2].addScaledVector(t2.coefficients[n2], e2);
    return this;
  }
  scale(t2) {
    for (let e2 = 0; e2 < 9; e2++) this.coefficients[e2].multiplyScalar(t2);
    return this;
  }
  lerp(t2, e2) {
    for (let n2 = 0; n2 < 9; n2++) this.coefficients[n2].lerp(t2.coefficients[n2], e2);
    return this;
  }
  equals(t2) {
    for (let e2 = 0; e2 < 9; e2++) if (!this.coefficients[e2].equals(t2.coefficients[e2])) return false;
    return true;
  }
  copy(t2) {
    return this.set(t2.coefficients);
  }
  clone() {
    return new this.constructor().copy(this);
  }
  fromArray(t2, e2 = 0) {
    const n2 = this.coefficients;
    for (let i2 = 0; i2 < 9; i2++) n2[i2].fromArray(t2, e2 + 3 * i2);
    return this;
  }
  toArray(t2 = [], e2 = 0) {
    const n2 = this.coefficients;
    for (let i2 = 0; i2 < 9; i2++) n2[i2].toArray(t2, e2 + 3 * i2);
    return t2;
  }
  static getBasisAt(t2, e2) {
    const n2 = t2.x, i2 = t2.y, r2 = t2.z;
    e2[0] = 0.282095, e2[1] = 0.488603 * i2, e2[2] = 0.488603 * r2, e2[3] = 0.488603 * n2, e2[4] = 1.092548 * n2 * i2, e2[5] = 1.092548 * i2 * r2, e2[6] = 0.315392 * (3 * r2 * r2 - 1), e2[7] = 1.092548 * n2 * r2, e2[8] = 0.546274 * (n2 * n2 - i2 * i2);
  }
};
var _p = class extends tp {
  constructor(t2 = new vp(), e2 = 1) {
    super(void 0, e2), this.isLightProbe = true, this.sh = t2;
  }
  copy(t2) {
    return super.copy(t2), this.sh.copy(t2.sh), this;
  }
  fromJSON(t2) {
    return this.intensity = t2.intensity, this.sh.fromArray(t2.sh), this;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return e2.object.sh = this.sh.toArray(), e2;
  }
};
var xp = class _xp extends Wd {
  constructor(t2) {
    super(t2), this.textures = {};
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = new qd(r2.manager);
    s2.setPath(r2.path), s2.setRequestHeader(r2.requestHeader), s2.setWithCredentials(r2.withCredentials), s2.load(t2, function(n3) {
      try {
        e2(r2.parse(JSON.parse(n3)));
      } catch (e3) {
        i2 ? i2(e3) : console.error(e3), r2.manager.itemError(t2);
      }
    }, n2, i2);
  }
  parse(t2) {
    const e2 = this.textures;
    function n2(t3) {
      return void 0 === e2[t3] && console.warn("THREE.MaterialLoader: Undefined texture", t3), e2[t3];
    }
    const i2 = this.createMaterialFromType(t2.type);
    if (void 0 !== t2.uuid && (i2.uuid = t2.uuid), void 0 !== t2.name && (i2.name = t2.name), void 0 !== t2.color && void 0 !== i2.color && i2.color.setHex(t2.color), void 0 !== t2.roughness && (i2.roughness = t2.roughness), void 0 !== t2.metalness && (i2.metalness = t2.metalness), void 0 !== t2.sheen && (i2.sheen = t2.sheen), void 0 !== t2.sheenColor && (i2.sheenColor = new Kr().setHex(t2.sheenColor)), void 0 !== t2.sheenRoughness && (i2.sheenRoughness = t2.sheenRoughness), void 0 !== t2.emissive && void 0 !== i2.emissive && i2.emissive.setHex(t2.emissive), void 0 !== t2.specular && void 0 !== i2.specular && i2.specular.setHex(t2.specular), void 0 !== t2.specularIntensity && (i2.specularIntensity = t2.specularIntensity), void 0 !== t2.specularColor && void 0 !== i2.specularColor && i2.specularColor.setHex(t2.specularColor), void 0 !== t2.shininess && (i2.shininess = t2.shininess), void 0 !== t2.clearcoat && (i2.clearcoat = t2.clearcoat), void 0 !== t2.clearcoatRoughness && (i2.clearcoatRoughness = t2.clearcoatRoughness), void 0 !== t2.dispersion && (i2.dispersion = t2.dispersion), void 0 !== t2.iridescence && (i2.iridescence = t2.iridescence), void 0 !== t2.iridescenceIOR && (i2.iridescenceIOR = t2.iridescenceIOR), void 0 !== t2.iridescenceThicknessRange && (i2.iridescenceThicknessRange = t2.iridescenceThicknessRange), void 0 !== t2.transmission && (i2.transmission = t2.transmission), void 0 !== t2.thickness && (i2.thickness = t2.thickness), void 0 !== t2.attenuationDistance && (i2.attenuationDistance = t2.attenuationDistance), void 0 !== t2.attenuationColor && void 0 !== i2.attenuationColor && i2.attenuationColor.setHex(t2.attenuationColor), void 0 !== t2.anisotropy && (i2.anisotropy = t2.anisotropy), void 0 !== t2.anisotropyRotation && (i2.anisotropyRotation = t2.anisotropyRotation), void 0 !== t2.fog && (i2.fog = t2.fog), void 0 !== t2.flatShading && (i2.flatShading = t2.flatShading), void 0 !== t2.blending && (i2.blending = t2.blending), void 0 !== t2.combine && (i2.combine = t2.combine), void 0 !== t2.side && (i2.side = t2.side), void 0 !== t2.shadowSide && (i2.shadowSide = t2.shadowSide), void 0 !== t2.opacity && (i2.opacity = t2.opacity), void 0 !== t2.transparent && (i2.transparent = t2.transparent), void 0 !== t2.alphaTest && (i2.alphaTest = t2.alphaTest), void 0 !== t2.alphaHash && (i2.alphaHash = t2.alphaHash), void 0 !== t2.depthFunc && (i2.depthFunc = t2.depthFunc), void 0 !== t2.depthTest && (i2.depthTest = t2.depthTest), void 0 !== t2.depthWrite && (i2.depthWrite = t2.depthWrite), void 0 !== t2.colorWrite && (i2.colorWrite = t2.colorWrite), void 0 !== t2.blendSrc && (i2.blendSrc = t2.blendSrc), void 0 !== t2.blendDst && (i2.blendDst = t2.blendDst), void 0 !== t2.blendEquation && (i2.blendEquation = t2.blendEquation), void 0 !== t2.blendSrcAlpha && (i2.blendSrcAlpha = t2.blendSrcAlpha), void 0 !== t2.blendDstAlpha && (i2.blendDstAlpha = t2.blendDstAlpha), void 0 !== t2.blendEquationAlpha && (i2.blendEquationAlpha = t2.blendEquationAlpha), void 0 !== t2.blendColor && void 0 !== i2.blendColor && i2.blendColor.setHex(t2.blendColor), void 0 !== t2.blendAlpha && (i2.blendAlpha = t2.blendAlpha), void 0 !== t2.stencilWriteMask && (i2.stencilWriteMask = t2.stencilWriteMask), void 0 !== t2.stencilFunc && (i2.stencilFunc = t2.stencilFunc), void 0 !== t2.stencilRef && (i2.stencilRef = t2.stencilRef), void 0 !== t2.stencilFuncMask && (i2.stencilFuncMask = t2.stencilFuncMask), void 0 !== t2.stencilFail && (i2.stencilFail = t2.stencilFail), void 0 !== t2.stencilZFail && (i2.stencilZFail = t2.stencilZFail), void 0 !== t2.stencilZPass && (i2.stencilZPass = t2.stencilZPass), void 0 !== t2.stencilWrite && (i2.stencilWrite = t2.stencilWrite), void 0 !== t2.wireframe && (i2.wireframe = t2.wireframe), void 0 !== t2.wireframeLinewidth && (i2.wireframeLinewidth = t2.wireframeLinewidth), void 0 !== t2.wireframeLinecap && (i2.wireframeLinecap = t2.wireframeLinecap), void 0 !== t2.wireframeLinejoin && (i2.wireframeLinejoin = t2.wireframeLinejoin), void 0 !== t2.rotation && (i2.rotation = t2.rotation), void 0 !== t2.linewidth && (i2.linewidth = t2.linewidth), void 0 !== t2.dashSize && (i2.dashSize = t2.dashSize), void 0 !== t2.gapSize && (i2.gapSize = t2.gapSize), void 0 !== t2.scale && (i2.scale = t2.scale), void 0 !== t2.polygonOffset && (i2.polygonOffset = t2.polygonOffset), void 0 !== t2.polygonOffsetFactor && (i2.polygonOffsetFactor = t2.polygonOffsetFactor), void 0 !== t2.polygonOffsetUnits && (i2.polygonOffsetUnits = t2.polygonOffsetUnits), void 0 !== t2.dithering && (i2.dithering = t2.dithering), void 0 !== t2.alphaToCoverage && (i2.alphaToCoverage = t2.alphaToCoverage), void 0 !== t2.premultipliedAlpha && (i2.premultipliedAlpha = t2.premultipliedAlpha), void 0 !== t2.forceSinglePass && (i2.forceSinglePass = t2.forceSinglePass), void 0 !== t2.visible && (i2.visible = t2.visible), void 0 !== t2.toneMapped && (i2.toneMapped = t2.toneMapped), void 0 !== t2.userData && (i2.userData = t2.userData), void 0 !== t2.vertexColors && ("number" == typeof t2.vertexColors ? i2.vertexColors = t2.vertexColors > 0 : i2.vertexColors = t2.vertexColors), void 0 !== t2.uniforms) for (const e3 in t2.uniforms) {
      const r2 = t2.uniforms[e3];
      switch (i2.uniforms[e3] = {}, r2.type) {
        case "t":
          i2.uniforms[e3].value = n2(r2.value);
          break;
        case "c":
          i2.uniforms[e3].value = new Kr().setHex(r2.value);
          break;
        case "v2":
          i2.uniforms[e3].value = new Jn().fromArray(r2.value);
          break;
        case "v3":
          i2.uniforms[e3].value = new Ci().fromArray(r2.value);
          break;
        case "v4":
          i2.uniforms[e3].value = new Mi().fromArray(r2.value);
          break;
        case "m3":
          i2.uniforms[e3].value = new Kn().fromArray(r2.value);
          break;
        case "m4":
          i2.uniforms[e3].value = new sr().fromArray(r2.value);
          break;
        default:
          i2.uniforms[e3].value = r2.value;
      }
    }
    if (void 0 !== t2.defines && (i2.defines = t2.defines), void 0 !== t2.vertexShader && (i2.vertexShader = t2.vertexShader), void 0 !== t2.fragmentShader && (i2.fragmentShader = t2.fragmentShader), void 0 !== t2.glslVersion && (i2.glslVersion = t2.glslVersion), void 0 !== t2.extensions) for (const e3 in t2.extensions) i2.extensions[e3] = t2.extensions[e3];
    if (void 0 !== t2.lights && (i2.lights = t2.lights), void 0 !== t2.clipping && (i2.clipping = t2.clipping), void 0 !== t2.size && (i2.size = t2.size), void 0 !== t2.sizeAttenuation && (i2.sizeAttenuation = t2.sizeAttenuation), void 0 !== t2.map && (i2.map = n2(t2.map)), void 0 !== t2.matcap && (i2.matcap = n2(t2.matcap)), void 0 !== t2.alphaMap && (i2.alphaMap = n2(t2.alphaMap)), void 0 !== t2.bumpMap && (i2.bumpMap = n2(t2.bumpMap)), void 0 !== t2.bumpScale && (i2.bumpScale = t2.bumpScale), void 0 !== t2.normalMap && (i2.normalMap = n2(t2.normalMap)), void 0 !== t2.normalMapType && (i2.normalMapType = t2.normalMapType), void 0 !== t2.normalScale) {
      let e3 = t2.normalScale;
      false === Array.isArray(e3) && (e3 = [e3, e3]), i2.normalScale = new Jn().fromArray(e3);
    }
    return void 0 !== t2.displacementMap && (i2.displacementMap = n2(t2.displacementMap)), void 0 !== t2.displacementScale && (i2.displacementScale = t2.displacementScale), void 0 !== t2.displacementBias && (i2.displacementBias = t2.displacementBias), void 0 !== t2.roughnessMap && (i2.roughnessMap = n2(t2.roughnessMap)), void 0 !== t2.metalnessMap && (i2.metalnessMap = n2(t2.metalnessMap)), void 0 !== t2.emissiveMap && (i2.emissiveMap = n2(t2.emissiveMap)), void 0 !== t2.emissiveIntensity && (i2.emissiveIntensity = t2.emissiveIntensity), void 0 !== t2.specularMap && (i2.specularMap = n2(t2.specularMap)), void 0 !== t2.specularIntensityMap && (i2.specularIntensityMap = n2(t2.specularIntensityMap)), void 0 !== t2.specularColorMap && (i2.specularColorMap = n2(t2.specularColorMap)), void 0 !== t2.envMap && (i2.envMap = n2(t2.envMap)), void 0 !== t2.envMapRotation && i2.envMapRotation.fromArray(t2.envMapRotation), void 0 !== t2.envMapIntensity && (i2.envMapIntensity = t2.envMapIntensity), void 0 !== t2.reflectivity && (i2.reflectivity = t2.reflectivity), void 0 !== t2.refractionRatio && (i2.refractionRatio = t2.refractionRatio), void 0 !== t2.lightMap && (i2.lightMap = n2(t2.lightMap)), void 0 !== t2.lightMapIntensity && (i2.lightMapIntensity = t2.lightMapIntensity), void 0 !== t2.aoMap && (i2.aoMap = n2(t2.aoMap)), void 0 !== t2.aoMapIntensity && (i2.aoMapIntensity = t2.aoMapIntensity), void 0 !== t2.gradientMap && (i2.gradientMap = n2(t2.gradientMap)), void 0 !== t2.clearcoatMap && (i2.clearcoatMap = n2(t2.clearcoatMap)), void 0 !== t2.clearcoatRoughnessMap && (i2.clearcoatRoughnessMap = n2(t2.clearcoatRoughnessMap)), void 0 !== t2.clearcoatNormalMap && (i2.clearcoatNormalMap = n2(t2.clearcoatNormalMap)), void 0 !== t2.clearcoatNormalScale && (i2.clearcoatNormalScale = new Jn().fromArray(t2.clearcoatNormalScale)), void 0 !== t2.iridescenceMap && (i2.iridescenceMap = n2(t2.iridescenceMap)), void 0 !== t2.iridescenceThicknessMap && (i2.iridescenceThicknessMap = n2(t2.iridescenceThicknessMap)), void 0 !== t2.transmissionMap && (i2.transmissionMap = n2(t2.transmissionMap)), void 0 !== t2.thicknessMap && (i2.thicknessMap = n2(t2.thicknessMap)), void 0 !== t2.anisotropyMap && (i2.anisotropyMap = n2(t2.anisotropyMap)), void 0 !== t2.sheenColorMap && (i2.sheenColorMap = n2(t2.sheenColorMap)), void 0 !== t2.sheenRoughnessMap && (i2.sheenRoughnessMap = n2(t2.sheenRoughnessMap)), i2;
  }
  setTextures(t2) {
    return this.textures = t2, this;
  }
  createMaterialFromType(t2) {
    return _xp.createMaterialFromType(t2);
  }
  static createMaterialFromType(t2) {
    return new { ShadowMaterial: ud, SpriteMaterial: lc, RawShaderMaterial: dd, ShaderMaterial: Xs, PointsMaterial: Ch, MeshPhysicalMaterial: md, MeshStandardMaterial: pd, MeshPhongMaterial: fd, MeshToonMaterial: gd, MeshNormalMaterial: vd, MeshLambertMaterial: _d, MeshDepthMaterial: Ol, MeshDistanceMaterial: Fl, MeshBasicMaterial: es, MeshMatcapMaterial: xd, LineDashedMaterial: yd, LineBasicMaterial: fh, Material: ts }[t2]();
  }
};
var yp = class {
  static decodeText(t2) {
    if (console.warn("THREE.LoaderUtils: decodeText() has been deprecated with r165 and will be removed with r175. Use TextDecoder instead."), "undefined" != typeof TextDecoder) return new TextDecoder().decode(t2);
    let e2 = "";
    for (let n2 = 0, i2 = t2.length; n2 < i2; n2++) e2 += String.fromCharCode(t2[n2]);
    try {
      return decodeURIComponent(escape(e2));
    } catch (t3) {
      return e2;
    }
  }
  static extractUrlBase(t2) {
    const e2 = t2.lastIndexOf("/");
    return -1 === e2 ? "./" : t2.slice(0, e2 + 1);
  }
  static resolveURL(t2, e2) {
    return "string" != typeof t2 || "" === t2 ? "" : (/^https?:\/\//i.test(e2) && /^\//.test(t2) && (e2 = e2.replace(/(^https?:\/\/[^\/]+).*/i, "$1")), /^(https?:)?\/\//i.test(t2) || /^data:.*,.*$/i.test(t2) || /^blob:.*$/i.test(t2) ? t2 : e2 + t2);
  }
};
var Mp = class extends Es {
  constructor() {
    super(), this.isInstancedBufferGeometry = true, this.type = "InstancedBufferGeometry", this.instanceCount = 1 / 0;
  }
  copy(t2) {
    return super.copy(t2), this.instanceCount = t2.instanceCount, this;
  }
  toJSON() {
    const t2 = super.toJSON();
    return t2.instanceCount = this.instanceCount, t2.isInstancedBufferGeometry = true, t2;
  }
};
var Sp = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = new qd(r2.manager);
    s2.setPath(r2.path), s2.setRequestHeader(r2.requestHeader), s2.setWithCredentials(r2.withCredentials), s2.load(t2, function(n3) {
      try {
        e2(r2.parse(JSON.parse(n3)));
      } catch (e3) {
        i2 ? i2(e3) : console.error(e3), r2.manager.itemError(t2);
      }
    }, n2, i2);
  }
  parse(t2) {
    const e2 = {}, n2 = {};
    function i2(t3, i3) {
      if (void 0 !== e2[i3]) return e2[i3];
      const r3 = t3.interleavedBuffers[i3], s3 = function(t4, e3) {
        if (void 0 !== n2[e3]) return n2[e3];
        const i4 = t4.arrayBuffers, r4 = i4[e3], s4 = new Uint32Array(r4).buffer;
        return n2[e3] = s4, s4;
      }(t3, r3.buffer), a3 = ei(r3.type, s3), o3 = new sc(a3, r3.stride);
      return o3.uuid = r3.uuid, e2[i3] = o3, o3;
    }
    const r2 = t2.isInstancedBufferGeometry ? new Mp() : new Es(), s2 = t2.data.index;
    if (void 0 !== s2) {
      const t3 = ei(s2.type, s2.array);
      r2.setIndex(new cs(t3, 1));
    }
    const a2 = t2.data.attributes;
    for (const e3 in a2) {
      const n3 = a2[e3];
      let s3;
      if (n3.isInterleavedBufferAttribute) {
        const e4 = i2(t2.data, n3.data);
        s3 = new oc(e4, n3.itemSize, n3.offset, n3.normalized);
      } else {
        const t3 = ei(n3.type, n3.array);
        s3 = new (n3.isInstancedBufferAttribute ? Hc : cs)(t3, n3.itemSize, n3.normalized);
      }
      void 0 !== n3.name && (s3.name = n3.name), void 0 !== n3.usage && s3.setUsage(n3.usage), r2.setAttribute(e3, s3);
    }
    const o2 = t2.data.morphAttributes;
    if (o2) for (const e3 in o2) {
      const n3 = o2[e3], s3 = [];
      for (let e4 = 0, r3 = n3.length; e4 < r3; e4++) {
        const r4 = n3[e4];
        let a3;
        if (r4.isInterleavedBufferAttribute) {
          const e5 = i2(t2.data, r4.data);
          a3 = new oc(e5, r4.itemSize, r4.offset, r4.normalized);
        } else {
          const t3 = ei(r4.type, r4.array);
          a3 = new cs(t3, r4.itemSize, r4.normalized);
        }
        void 0 !== r4.name && (a3.name = r4.name), s3.push(a3);
      }
      r2.morphAttributes[e3] = s3;
    }
    t2.data.morphTargetsRelative && (r2.morphTargetsRelative = true);
    const l2 = t2.data.groups || t2.data.drawcalls || t2.data.offsets;
    if (void 0 !== l2) for (let t3 = 0, e3 = l2.length; t3 !== e3; ++t3) {
      const e4 = l2[t3];
      r2.addGroup(e4.start, e4.count, e4.materialIndex);
    }
    const c2 = t2.data.boundingSphere;
    if (void 0 !== c2) {
      const t3 = new Ci();
      void 0 !== c2.center && t3.fromArray(c2.center), r2.boundingSphere = new Ji(t3, c2.radius);
    }
    return t2.name && (r2.name = t2.name), t2.userData && (r2.userData = t2.userData), r2;
  }
};
var bp = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = "" === this.path ? yp.extractUrlBase(t2) : this.path;
    this.resourcePath = this.resourcePath || s2;
    const a2 = new qd(this.manager);
    a2.setPath(this.path), a2.setRequestHeader(this.requestHeader), a2.setWithCredentials(this.withCredentials), a2.load(t2, function(n3) {
      let s3 = null;
      try {
        s3 = JSON.parse(n3);
      } catch (e3) {
        return void 0 !== i2 && i2(e3), void console.error("THREE:ObjectLoader: Can't parse " + t2 + ".", e3.message);
      }
      const a3 = s3.metadata;
      if (void 0 === a3 || void 0 === a3.type || "geometry" === a3.type.toLowerCase()) return void 0 !== i2 && i2(new Error("THREE.ObjectLoader: Can't load " + t2)), void console.error("THREE.ObjectLoader: Can't load " + t2);
      r2.parse(s3, e2);
    }, n2, i2);
  }
  async loadAsync(t2, e2) {
    const n2 = "" === this.path ? yp.extractUrlBase(t2) : this.path;
    this.resourcePath = this.resourcePath || n2;
    const i2 = new qd(this.manager);
    i2.setPath(this.path), i2.setRequestHeader(this.requestHeader), i2.setWithCredentials(this.withCredentials);
    const r2 = await i2.loadAsync(t2, e2), s2 = JSON.parse(r2), a2 = s2.metadata;
    if (void 0 === a2 || void 0 === a2.type || "geometry" === a2.type.toLowerCase()) throw new Error("THREE.ObjectLoader: Can't load " + t2);
    return await this.parseAsync(s2);
  }
  parse(t2, e2) {
    const n2 = this.parseAnimations(t2.animations), i2 = this.parseShapes(t2.shapes), r2 = this.parseGeometries(t2.geometries, i2), s2 = this.parseImages(t2.images, function() {
      void 0 !== e2 && e2(l2);
    }), a2 = this.parseTextures(t2.textures, s2), o2 = this.parseMaterials(t2.materials, a2), l2 = this.parseObject(t2.object, r2, o2, a2, n2), c2 = this.parseSkeletons(t2.skeletons, l2);
    if (this.bindSkeletons(l2, c2), this.bindLightTargets(l2), void 0 !== e2) {
      let t3 = false;
      for (const e3 in s2) if (s2[e3].data instanceof HTMLImageElement) {
        t3 = true;
        break;
      }
      false === t3 && e2(l2);
    }
    return l2;
  }
  async parseAsync(t2) {
    const e2 = this.parseAnimations(t2.animations), n2 = this.parseShapes(t2.shapes), i2 = this.parseGeometries(t2.geometries, n2), r2 = await this.parseImagesAsync(t2.images), s2 = this.parseTextures(t2.textures, r2), a2 = this.parseMaterials(t2.materials, s2), o2 = this.parseObject(t2.object, i2, a2, s2, e2), l2 = this.parseSkeletons(t2.skeletons, o2);
    return this.bindSkeletons(o2, l2), this.bindLightTargets(o2), o2;
  }
  parseShapes(t2) {
    const e2 = {};
    if (void 0 !== t2) for (let n2 = 0, i2 = t2.length; n2 < i2; n2++) {
      const i3 = new Su().fromJSON(t2[n2]);
      e2[i3.uuid] = i3;
    }
    return e2;
  }
  parseSkeletons(t2, e2) {
    const n2 = {}, i2 = {};
    if (e2.traverse(function(t3) {
      t3.isBone && (i2[t3.uuid] = t3);
    }), void 0 !== t2) for (let e3 = 0, r2 = t2.length; e3 < r2; e3++) {
      const r3 = new Vc().fromJSON(t2[e3], i2);
      n2[r3.uuid] = r3;
    }
    return n2;
  }
  parseGeometries(t2, e2) {
    const n2 = {};
    if (void 0 !== t2) {
      const i2 = new Sp();
      for (let r2 = 0, s2 = t2.length; r2 < s2; r2++) {
        let s3;
        const a2 = t2[r2];
        switch (a2.type) {
          case "BufferGeometry":
          case "InstancedBufferGeometry":
            s3 = i2.parse(a2);
            break;
          default:
            a2.type in hd ? s3 = hd[a2.type].fromJSON(a2, e2) : console.warn(`THREE.ObjectLoader: Unsupported geometry type "${a2.type}"`);
        }
        s3.uuid = a2.uuid, void 0 !== a2.name && (s3.name = a2.name), void 0 !== a2.userData && (s3.userData = a2.userData), n2[a2.uuid] = s3;
      }
    }
    return n2;
  }
  parseMaterials(t2, e2) {
    const n2 = {}, i2 = {};
    if (void 0 !== t2) {
      const r2 = new xp();
      r2.setTextures(e2);
      for (let e3 = 0, s2 = t2.length; e3 < s2; e3++) {
        const s3 = t2[e3];
        void 0 === n2[s3.uuid] && (n2[s3.uuid] = r2.parse(s3)), i2[s3.uuid] = n2[s3.uuid];
      }
    }
    return i2;
  }
  parseAnimations(t2) {
    const e2 = {};
    if (void 0 !== t2) for (let n2 = 0; n2 < t2.length; n2++) {
      const i2 = t2[n2], r2 = zd.parse(i2);
      e2[r2.uuid] = r2;
    }
    return e2;
  }
  parseImages(t2, e2) {
    const n2 = this, i2 = {};
    let r2;
    function s2(t3) {
      if ("string" == typeof t3) {
        const e3 = t3;
        return function(t4) {
          return n2.manager.itemStart(t4), r2.load(t4, function() {
            n2.manager.itemEnd(t4);
          }, void 0, function() {
            n2.manager.itemError(t4), n2.manager.itemEnd(t4);
          });
        }(/^(\/\/)|([a-z]+:(\/\/)?)/i.test(e3) ? e3 : n2.resourcePath + e3);
      }
      return t3.data ? { data: ei(t3.type, t3.data), width: t3.width, height: t3.height } : null;
    }
    if (void 0 !== t2 && t2.length > 0) {
      const n3 = new Hd(e2);
      r2 = new Jd(n3), r2.setCrossOrigin(this.crossOrigin);
      for (let e3 = 0, n4 = t2.length; e3 < n4; e3++) {
        const n5 = t2[e3], r3 = n5.url;
        if (Array.isArray(r3)) {
          const t3 = [];
          for (let e4 = 0, n6 = r3.length; e4 < n6; e4++) {
            const n7 = s2(r3[e4]);
            null !== n7 && (n7 instanceof HTMLImageElement ? t3.push(n7) : t3.push(new Bc(n7.data, n7.width, n7.height)));
          }
          i2[n5.uuid] = new vi(t3);
        } else {
          const t3 = s2(n5.url);
          i2[n5.uuid] = new vi(t3);
        }
      }
    }
    return i2;
  }
  async parseImagesAsync(t2) {
    const e2 = this, n2 = {};
    let i2;
    async function r2(t3) {
      if ("string" == typeof t3) {
        const n3 = t3, r3 = /^(\/\/)|([a-z]+:(\/\/)?)/i.test(n3) ? n3 : e2.resourcePath + n3;
        return await i2.loadAsync(r3);
      }
      return t3.data ? { data: ei(t3.type, t3.data), width: t3.width, height: t3.height } : null;
    }
    if (void 0 !== t2 && t2.length > 0) {
      i2 = new Jd(this.manager), i2.setCrossOrigin(this.crossOrigin);
      for (let e3 = 0, i3 = t2.length; e3 < i3; e3++) {
        const i4 = t2[e3], s2 = i4.url;
        if (Array.isArray(s2)) {
          const t3 = [];
          for (let e4 = 0, n3 = s2.length; e4 < n3; e4++) {
            const n4 = s2[e4], i5 = await r2(n4);
            null !== i5 && (i5 instanceof HTMLImageElement ? t3.push(i5) : t3.push(new Bc(i5.data, i5.width, i5.height)));
          }
          n2[i4.uuid] = new vi(t3);
        } else {
          const t3 = await r2(i4.url);
          n2[i4.uuid] = new vi(t3);
        }
      }
    }
    return n2;
  }
  parseTextures(t2, e2) {
    function n2(t3, e3) {
      return "number" == typeof t3 ? t3 : (console.warn("THREE.ObjectLoader.parseTexture: Constant should be in numeric form.", t3), e3[t3]);
    }
    const i2 = {};
    if (void 0 !== t2) for (let r2 = 0, s2 = t2.length; r2 < s2; r2++) {
      const s3 = t2[r2];
      void 0 === s3.image && console.warn('THREE.ObjectLoader: No "image" specified for', s3.uuid), void 0 === e2[s3.image] && console.warn("THREE.ObjectLoader: Undefined image", s3.image);
      const a2 = e2[s3.image], o2 = a2.data;
      let l2;
      Array.isArray(o2) ? (l2 = new Qs(), 6 === o2.length && (l2.needsUpdate = true)) : (l2 = o2 && o2.data ? new Bc() : new yi(), o2 && (l2.needsUpdate = true)), l2.source = a2, l2.uuid = s3.uuid, void 0 !== s3.name && (l2.name = s3.name), void 0 !== s3.mapping && (l2.mapping = n2(s3.mapping, Tp)), void 0 !== s3.channel && (l2.channel = s3.channel), void 0 !== s3.offset && l2.offset.fromArray(s3.offset), void 0 !== s3.repeat && l2.repeat.fromArray(s3.repeat), void 0 !== s3.center && l2.center.fromArray(s3.center), void 0 !== s3.rotation && (l2.rotation = s3.rotation), void 0 !== s3.wrap && (l2.wrapS = n2(s3.wrap[0], wp), l2.wrapT = n2(s3.wrap[1], wp)), void 0 !== s3.format && (l2.format = s3.format), void 0 !== s3.internalFormat && (l2.internalFormat = s3.internalFormat), void 0 !== s3.type && (l2.type = s3.type), void 0 !== s3.colorSpace && (l2.colorSpace = s3.colorSpace), void 0 !== s3.minFilter && (l2.minFilter = n2(s3.minFilter, Ep)), void 0 !== s3.magFilter && (l2.magFilter = n2(s3.magFilter, Ep)), void 0 !== s3.anisotropy && (l2.anisotropy = s3.anisotropy), void 0 !== s3.flipY && (l2.flipY = s3.flipY), void 0 !== s3.generateMipmaps && (l2.generateMipmaps = s3.generateMipmaps), void 0 !== s3.premultiplyAlpha && (l2.premultiplyAlpha = s3.premultiplyAlpha), void 0 !== s3.unpackAlignment && (l2.unpackAlignment = s3.unpackAlignment), void 0 !== s3.compareFunction && (l2.compareFunction = s3.compareFunction), void 0 !== s3.userData && (l2.userData = s3.userData), i2[s3.uuid] = l2;
    }
    return i2;
  }
  parseObject(t2, e2, n2, i2, r2) {
    let s2, a2, o2;
    function l2(t3) {
      return void 0 === e2[t3] && console.warn("THREE.ObjectLoader: Undefined geometry", t3), e2[t3];
    }
    function c2(t3) {
      if (void 0 !== t3) {
        if (Array.isArray(t3)) {
          const e3 = [];
          for (let i3 = 0, r3 = t3.length; i3 < r3; i3++) {
            const r4 = t3[i3];
            void 0 === n2[r4] && console.warn("THREE.ObjectLoader: Undefined material", r4), e3.push(n2[r4]);
          }
          return e3;
        }
        return void 0 === n2[t3] && console.warn("THREE.ObjectLoader: Undefined material", t3), n2[t3];
      }
    }
    function h2(t3) {
      return void 0 === i2[t3] && console.warn("THREE.ObjectLoader: Undefined texture", t3), i2[t3];
    }
    switch (t2.type) {
      case "Scene":
        s2 = new rc(), void 0 !== t2.background && (Number.isInteger(t2.background) ? s2.background = new Kr(t2.background) : s2.background = h2(t2.background)), void 0 !== t2.environment && (s2.environment = h2(t2.environment)), void 0 !== t2.fog && ("Fog" === t2.fog.type ? s2.fog = new ic(t2.fog.color, t2.fog.near, t2.fog.far) : "FogExp2" === t2.fog.type && (s2.fog = new nc(t2.fog.color, t2.fog.density)), "" !== t2.fog.name && (s2.fog.name = t2.fog.name)), void 0 !== t2.backgroundBlurriness && (s2.backgroundBlurriness = t2.backgroundBlurriness), void 0 !== t2.backgroundIntensity && (s2.backgroundIntensity = t2.backgroundIntensity), void 0 !== t2.backgroundRotation && s2.backgroundRotation.fromArray(t2.backgroundRotation), void 0 !== t2.environmentIntensity && (s2.environmentIntensity = t2.environmentIntensity), void 0 !== t2.environmentRotation && s2.environmentRotation.fromArray(t2.environmentRotation);
        break;
      case "PerspectiveCamera":
        s2 = new Js(t2.fov, t2.aspect, t2.near, t2.far), void 0 !== t2.focus && (s2.focus = t2.focus), void 0 !== t2.zoom && (s2.zoom = t2.zoom), void 0 !== t2.filmGauge && (s2.filmGauge = t2.filmGauge), void 0 !== t2.filmOffset && (s2.filmOffset = t2.filmOffset), void 0 !== t2.view && (s2.view = Object.assign({}, t2.view));
        break;
      case "OrthographicCamera":
        s2 = new ba(t2.left, t2.right, t2.top, t2.bottom, t2.near, t2.far), void 0 !== t2.zoom && (s2.zoom = t2.zoom), void 0 !== t2.view && (s2.view = Object.assign({}, t2.view));
        break;
      case "AmbientLight":
        s2 = new fp(t2.color, t2.intensity);
        break;
      case "DirectionalLight":
        s2 = new mp(t2.color, t2.intensity), s2.target = t2.target || "";
        break;
      case "PointLight":
        s2 = new dp(t2.color, t2.intensity, t2.distance, t2.decay);
        break;
      case "RectAreaLight":
        s2 = new gp(t2.color, t2.intensity, t2.width, t2.height);
        break;
      case "SpotLight":
        s2 = new op(t2.color, t2.intensity, t2.distance, t2.angle, t2.penumbra, t2.decay), s2.target = t2.target || "";
        break;
      case "HemisphereLight":
        s2 = new ep(t2.color, t2.groundColor, t2.intensity);
        break;
      case "LightProbe":
        s2 = new _p().fromJSON(t2);
        break;
      case "SkinnedMesh":
        a2 = l2(t2.geometry), o2 = c2(t2.material), s2 = new Oc(a2, o2), void 0 !== t2.bindMode && (s2.bindMode = t2.bindMode), void 0 !== t2.bindMatrix && s2.bindMatrix.fromArray(t2.bindMatrix), void 0 !== t2.skeleton && (s2.skeleton = t2.skeleton);
        break;
      case "Mesh":
        a2 = l2(t2.geometry), o2 = c2(t2.material), s2 = new Bs(a2, o2);
        break;
      case "InstancedMesh":
        a2 = l2(t2.geometry), o2 = c2(t2.material);
        const e3 = t2.count, n3 = t2.instanceMatrix, i3 = t2.instanceColor;
        s2 = new Jc(a2, o2, e3), s2.instanceMatrix = new Hc(new Float32Array(n3.array), 16), void 0 !== i3 && (s2.instanceColor = new Hc(new Float32Array(i3.array), i3.itemSize));
        break;
      case "BatchedMesh":
        a2 = l2(t2.geometry), o2 = c2(t2.material), s2 = new mh(t2.maxInstanceCount, t2.maxVertexCount, t2.maxIndexCount, o2), s2.geometry = a2, s2.perObjectFrustumCulled = t2.perObjectFrustumCulled, s2.sortObjects = t2.sortObjects, s2._drawRanges = t2.drawRanges, s2._reservedRanges = t2.reservedRanges, s2._visibility = t2.visibility, s2._active = t2.active, s2._bounds = t2.bounds.map((t3) => {
          const e4 = new Li();
          e4.min.fromArray(t3.boxMin), e4.max.fromArray(t3.boxMax);
          const n4 = new Ji();
          return n4.radius = t3.sphereRadius, n4.center.fromArray(t3.sphereCenter), { boxInitialized: t3.boxInitialized, box: e4, sphereInitialized: t3.sphereInitialized, sphere: n4 };
        }), s2._maxInstanceCount = t2.maxInstanceCount, s2._maxVertexCount = t2.maxVertexCount, s2._maxIndexCount = t2.maxIndexCount, s2._geometryInitialized = t2.geometryInitialized, s2._geometryCount = t2.geometryCount, s2._matricesTexture = h2(t2.matricesTexture.uuid), void 0 !== t2.colorsTexture && (s2._colorsTexture = h2(t2.colorsTexture.uuid));
        break;
      case "LOD":
        s2 = new Ec();
        break;
      case "Line":
        s2 = new bh(l2(t2.geometry), c2(t2.material));
        break;
      case "LineLoop":
        s2 = new Rh(l2(t2.geometry), c2(t2.material));
        break;
      case "LineSegments":
        s2 = new Ah(l2(t2.geometry), c2(t2.material));
        break;
      case "PointCloud":
      case "Points":
        s2 = new Dh(l2(t2.geometry), c2(t2.material));
        break;
      case "Sprite":
        s2 = new Sc(c2(t2.material));
        break;
      case "Group":
        s2 = new jl();
        break;
      case "Bone":
        s2 = new Fc();
        break;
      default:
        s2 = new Lr();
    }
    if (s2.uuid = t2.uuid, void 0 !== t2.name && (s2.name = t2.name), void 0 !== t2.matrix ? (s2.matrix.fromArray(t2.matrix), void 0 !== t2.matrixAutoUpdate && (s2.matrixAutoUpdate = t2.matrixAutoUpdate), s2.matrixAutoUpdate && s2.matrix.decompose(s2.position, s2.quaternion, s2.scale)) : (void 0 !== t2.position && s2.position.fromArray(t2.position), void 0 !== t2.rotation && s2.rotation.fromArray(t2.rotation), void 0 !== t2.quaternion && s2.quaternion.fromArray(t2.quaternion), void 0 !== t2.scale && s2.scale.fromArray(t2.scale)), void 0 !== t2.up && s2.up.fromArray(t2.up), void 0 !== t2.castShadow && (s2.castShadow = t2.castShadow), void 0 !== t2.receiveShadow && (s2.receiveShadow = t2.receiveShadow), t2.shadow && (void 0 !== t2.shadow.intensity && (s2.shadow.intensity = t2.shadow.intensity), void 0 !== t2.shadow.bias && (s2.shadow.bias = t2.shadow.bias), void 0 !== t2.shadow.normalBias && (s2.shadow.normalBias = t2.shadow.normalBias), void 0 !== t2.shadow.radius && (s2.shadow.radius = t2.shadow.radius), void 0 !== t2.shadow.mapSize && s2.shadow.mapSize.fromArray(t2.shadow.mapSize), void 0 !== t2.shadow.camera && (s2.shadow.camera = this.parseObject(t2.shadow.camera))), void 0 !== t2.visible && (s2.visible = t2.visible), void 0 !== t2.frustumCulled && (s2.frustumCulled = t2.frustumCulled), void 0 !== t2.renderOrder && (s2.renderOrder = t2.renderOrder), void 0 !== t2.userData && (s2.userData = t2.userData), void 0 !== t2.layers && (s2.layers.mask = t2.layers), void 0 !== t2.children) {
      const a3 = t2.children;
      for (let t3 = 0; t3 < a3.length; t3++) s2.add(this.parseObject(a3[t3], e2, n2, i2, r2));
    }
    if (void 0 !== t2.animations) {
      const e3 = t2.animations;
      for (let t3 = 0; t3 < e3.length; t3++) {
        const n3 = e3[t3];
        s2.animations.push(r2[n3]);
      }
    }
    if ("LOD" === t2.type) {
      void 0 !== t2.autoUpdate && (s2.autoUpdate = t2.autoUpdate);
      const e3 = t2.levels;
      for (let t3 = 0; t3 < e3.length; t3++) {
        const n3 = e3[t3], i3 = s2.getObjectByProperty("uuid", n3.object);
        void 0 !== i3 && s2.addLevel(i3, n3.distance, n3.hysteresis);
      }
    }
    return s2;
  }
  bindSkeletons(t2, e2) {
    0 !== Object.keys(e2).length && t2.traverse(function(t3) {
      if (true === t3.isSkinnedMesh && void 0 !== t3.skeleton) {
        const n2 = e2[t3.skeleton];
        void 0 === n2 ? console.warn("THREE.ObjectLoader: No skeleton found with UUID:", t3.skeleton) : t3.bind(n2, t3.bindMatrix);
      }
    });
  }
  bindLightTargets(t2) {
    t2.traverse(function(e2) {
      if (e2.isDirectionalLight || e2.isSpotLight) {
        const n2 = e2.target, i2 = t2.getObjectByProperty("uuid", n2);
        e2.target = void 0 !== i2 ? i2 : new Lr();
      }
    });
  }
};
var Tp = { UVMapping: ot, CubeReflectionMapping: lt, CubeRefractionMapping: ct, EquirectangularReflectionMapping: ht, EquirectangularRefractionMapping: ut, CubeUVReflectionMapping: dt };
var wp = { RepeatWrapping: pt, ClampToEdgeWrapping: mt, MirroredRepeatWrapping: ft };
var Ep = { NearestFilter: gt, NearestMipmapNearestFilter: vt, NearestMipmapLinearFilter: xt, LinearFilter: Mt, LinearMipmapNearestFilter: St, LinearMipmapLinearFilter: Tt };
var Ap = class extends Wd {
  constructor(t2) {
    super(t2), this.isImageBitmapLoader = true, "undefined" == typeof createImageBitmap && console.warn("THREE.ImageBitmapLoader: createImageBitmap() not supported."), "undefined" == typeof fetch && console.warn("THREE.ImageBitmapLoader: fetch() not supported."), this.options = { premultiplyAlpha: "none" };
  }
  setOptions(t2) {
    return this.options = t2, this;
  }
  load(t2, e2, n2, i2) {
    void 0 === t2 && (t2 = ""), void 0 !== this.path && (t2 = this.path + t2), t2 = this.manager.resolveURL(t2);
    const r2 = this, s2 = Vd.get(t2);
    if (void 0 !== s2) return r2.manager.itemStart(t2), s2.then ? void s2.then((n3) => {
      e2 && e2(n3), r2.manager.itemEnd(t2);
    }).catch((t3) => {
      i2 && i2(t3);
    }) : (setTimeout(function() {
      e2 && e2(s2), r2.manager.itemEnd(t2);
    }, 0), s2);
    const a2 = {};
    a2.credentials = "anonymous" === this.crossOrigin ? "same-origin" : "include", a2.headers = this.requestHeader;
    const o2 = fetch(t2, a2).then(function(t3) {
      return t3.blob();
    }).then(function(t3) {
      return createImageBitmap(t3, Object.assign(r2.options, { colorSpaceConversion: "none" }));
    }).then(function(n3) {
      return Vd.add(t2, n3), e2 && e2(n3), r2.manager.itemEnd(t2), n3;
    }).catch(function(e3) {
      i2 && i2(e3), Vd.remove(t2), r2.manager.itemError(t2), r2.manager.itemEnd(t2);
    });
    Vd.add(t2, o2), r2.manager.itemStart(t2);
  }
};
var Rp;
var Cp = class {
  static getContext() {
    return void 0 === Rp && (Rp = new (window.AudioContext || window.webkitAudioContext)()), Rp;
  }
  static setContext(t2) {
    Rp = t2;
  }
};
var Ip = class extends Wd {
  constructor(t2) {
    super(t2);
  }
  load(t2, e2, n2, i2) {
    const r2 = this, s2 = new qd(this.manager);
    function a2(e3) {
      i2 ? i2(e3) : console.error(e3), r2.manager.itemError(t2);
    }
    s2.setResponseType("arraybuffer"), s2.setPath(this.path), s2.setRequestHeader(this.requestHeader), s2.setWithCredentials(this.withCredentials), s2.load(t2, function(t3) {
      try {
        const n3 = t3.slice(0);
        Cp.getContext().decodeAudioData(n3, function(t4) {
          e2(t4);
        }).catch(a2);
      } catch (t4) {
        a2(t4);
      }
    }, n2, i2);
  }
};
var Pp = new sr();
var Lp = new sr();
var Up = new sr();
var Dp = class {
  constructor() {
    this.type = "StereoCamera", this.aspect = 1, this.eyeSep = 0.064, this.cameraL = new Js(), this.cameraL.layers.enable(1), this.cameraL.matrixAutoUpdate = false, this.cameraR = new Js(), this.cameraR.layers.enable(2), this.cameraR.matrixAutoUpdate = false, this._cache = { focus: null, fov: null, aspect: null, near: null, far: null, zoom: null, eyeSep: null };
  }
  update(t2) {
    const e2 = this._cache;
    if (e2.focus !== t2.focus || e2.fov !== t2.fov || e2.aspect !== t2.aspect * this.aspect || e2.near !== t2.near || e2.far !== t2.far || e2.zoom !== t2.zoom || e2.eyeSep !== this.eyeSep) {
      e2.focus = t2.focus, e2.fov = t2.fov, e2.aspect = t2.aspect * this.aspect, e2.near = t2.near, e2.far = t2.far, e2.zoom = t2.zoom, e2.eyeSep = this.eyeSep, Up.copy(t2.projectionMatrix);
      const n2 = e2.eyeSep / 2, i2 = n2 * e2.near / e2.focus, r2 = e2.near * Math.tan(Vn * e2.fov * 0.5) / e2.zoom;
      let s2, a2;
      Lp.elements[12] = -n2, Pp.elements[12] = n2, s2 = -r2 * e2.aspect + i2, a2 = r2 * e2.aspect + i2, Up.elements[0] = 2 * e2.near / (a2 - s2), Up.elements[8] = (a2 + s2) / (a2 - s2), this.cameraL.projectionMatrix.copy(Up), s2 = -r2 * e2.aspect - i2, a2 = r2 * e2.aspect - i2, Up.elements[0] = 2 * e2.near / (a2 - s2), Up.elements[8] = (a2 + s2) / (a2 - s2), this.cameraR.projectionMatrix.copy(Up);
    }
    this.cameraL.matrixWorld.copy(t2.matrixWorld).multiply(Lp), this.cameraR.matrixWorld.copy(t2.matrixWorld).multiply(Pp);
  }
};
var Np = class {
  constructor(t2 = true) {
    this.autoStart = t2, this.startTime = 0, this.oldTime = 0, this.elapsedTime = 0, this.running = false;
  }
  start() {
    this.startTime = Op(), this.oldTime = this.startTime, this.elapsedTime = 0, this.running = true;
  }
  stop() {
    this.getElapsedTime(), this.running = false, this.autoStart = false;
  }
  getElapsedTime() {
    return this.getDelta(), this.elapsedTime;
  }
  getDelta() {
    let t2 = 0;
    if (this.autoStart && !this.running) return this.start(), 0;
    if (this.running) {
      const e2 = Op();
      t2 = (e2 - this.oldTime) / 1e3, this.oldTime = e2, this.elapsedTime += t2;
    }
    return t2;
  }
};
function Op() {
  return performance.now();
}
var Fp = new Ci();
var Bp = new Ri();
var zp = new Ci();
var kp = new Ci();
var Vp = class extends Lr {
  constructor() {
    super(), this.type = "AudioListener", this.context = Cp.getContext(), this.gain = this.context.createGain(), this.gain.connect(this.context.destination), this.filter = null, this.timeDelta = 0, this._clock = new Np();
  }
  getInput() {
    return this.gain;
  }
  removeFilter() {
    return null !== this.filter && (this.gain.disconnect(this.filter), this.filter.disconnect(this.context.destination), this.gain.connect(this.context.destination), this.filter = null), this;
  }
  getFilter() {
    return this.filter;
  }
  setFilter(t2) {
    return null !== this.filter ? (this.gain.disconnect(this.filter), this.filter.disconnect(this.context.destination)) : this.gain.disconnect(this.context.destination), this.filter = t2, this.gain.connect(this.filter), this.filter.connect(this.context.destination), this;
  }
  getMasterVolume() {
    return this.gain.gain.value;
  }
  setMasterVolume(t2) {
    return this.gain.gain.setTargetAtTime(t2, this.context.currentTime, 0.01), this;
  }
  updateMatrixWorld(t2) {
    super.updateMatrixWorld(t2);
    const e2 = this.context.listener, n2 = this.up;
    if (this.timeDelta = this._clock.getDelta(), this.matrixWorld.decompose(Fp, Bp, zp), kp.set(0, 0, -1).applyQuaternion(Bp), e2.positionX) {
      const t3 = this.context.currentTime + this.timeDelta;
      e2.positionX.linearRampToValueAtTime(Fp.x, t3), e2.positionY.linearRampToValueAtTime(Fp.y, t3), e2.positionZ.linearRampToValueAtTime(Fp.z, t3), e2.forwardX.linearRampToValueAtTime(kp.x, t3), e2.forwardY.linearRampToValueAtTime(kp.y, t3), e2.forwardZ.linearRampToValueAtTime(kp.z, t3), e2.upX.linearRampToValueAtTime(n2.x, t3), e2.upY.linearRampToValueAtTime(n2.y, t3), e2.upZ.linearRampToValueAtTime(n2.z, t3);
    } else e2.setPosition(Fp.x, Fp.y, Fp.z), e2.setOrientation(kp.x, kp.y, kp.z, n2.x, n2.y, n2.z);
  }
};
var Hp = class extends Lr {
  constructor(t2) {
    super(), this.type = "Audio", this.listener = t2, this.context = t2.context, this.gain = this.context.createGain(), this.gain.connect(t2.getInput()), this.autoplay = false, this.buffer = null, this.detune = 0, this.loop = false, this.loopStart = 0, this.loopEnd = 0, this.offset = 0, this.duration = void 0, this.playbackRate = 1, this.isPlaying = false, this.hasPlaybackControl = true, this.source = null, this.sourceType = "empty", this._startedAt = 0, this._progress = 0, this._connected = false, this.filters = [];
  }
  getOutput() {
    return this.gain;
  }
  setNodeSource(t2) {
    return this.hasPlaybackControl = false, this.sourceType = "audioNode", this.source = t2, this.connect(), this;
  }
  setMediaElementSource(t2) {
    return this.hasPlaybackControl = false, this.sourceType = "mediaNode", this.source = this.context.createMediaElementSource(t2), this.connect(), this;
  }
  setMediaStreamSource(t2) {
    return this.hasPlaybackControl = false, this.sourceType = "mediaStreamNode", this.source = this.context.createMediaStreamSource(t2), this.connect(), this;
  }
  setBuffer(t2) {
    return this.buffer = t2, this.sourceType = "buffer", this.autoplay && this.play(), this;
  }
  play(t2 = 0) {
    if (true === this.isPlaying) return void console.warn("THREE.Audio: Audio is already playing.");
    if (false === this.hasPlaybackControl) return void console.warn("THREE.Audio: this Audio has no playback control.");
    this._startedAt = this.context.currentTime + t2;
    const e2 = this.context.createBufferSource();
    return e2.buffer = this.buffer, e2.loop = this.loop, e2.loopStart = this.loopStart, e2.loopEnd = this.loopEnd, e2.onended = this.onEnded.bind(this), e2.start(this._startedAt, this._progress + this.offset, this.duration), this.isPlaying = true, this.source = e2, this.setDetune(this.detune), this.setPlaybackRate(this.playbackRate), this.connect();
  }
  pause() {
    if (false !== this.hasPlaybackControl) return true === this.isPlaying && (this._progress += Math.max(this.context.currentTime - this._startedAt, 0) * this.playbackRate, true === this.loop && (this._progress = this._progress % (this.duration || this.buffer.duration)), this.source.stop(), this.source.onended = null, this.isPlaying = false), this;
    console.warn("THREE.Audio: this Audio has no playback control.");
  }
  stop(t2 = 0) {
    if (false !== this.hasPlaybackControl) return this._progress = 0, null !== this.source && (this.source.stop(this.context.currentTime + t2), this.source.onended = null), this.isPlaying = false, this;
    console.warn("THREE.Audio: this Audio has no playback control.");
  }
  connect() {
    if (this.filters.length > 0) {
      this.source.connect(this.filters[0]);
      for (let t2 = 1, e2 = this.filters.length; t2 < e2; t2++) this.filters[t2 - 1].connect(this.filters[t2]);
      this.filters[this.filters.length - 1].connect(this.getOutput());
    } else this.source.connect(this.getOutput());
    return this._connected = true, this;
  }
  disconnect() {
    if (false !== this._connected) {
      if (this.filters.length > 0) {
        this.source.disconnect(this.filters[0]);
        for (let t2 = 1, e2 = this.filters.length; t2 < e2; t2++) this.filters[t2 - 1].disconnect(this.filters[t2]);
        this.filters[this.filters.length - 1].disconnect(this.getOutput());
      } else this.source.disconnect(this.getOutput());
      return this._connected = false, this;
    }
  }
  getFilters() {
    return this.filters;
  }
  setFilters(t2) {
    return t2 || (t2 = []), true === this._connected ? (this.disconnect(), this.filters = t2.slice(), this.connect()) : this.filters = t2.slice(), this;
  }
  setDetune(t2) {
    return this.detune = t2, true === this.isPlaying && void 0 !== this.source.detune && this.source.detune.setTargetAtTime(this.detune, this.context.currentTime, 0.01), this;
  }
  getDetune() {
    return this.detune;
  }
  getFilter() {
    return this.getFilters()[0];
  }
  setFilter(t2) {
    return this.setFilters(t2 ? [t2] : []);
  }
  setPlaybackRate(t2) {
    if (false !== this.hasPlaybackControl) return this.playbackRate = t2, true === this.isPlaying && this.source.playbackRate.setTargetAtTime(this.playbackRate, this.context.currentTime, 0.01), this;
    console.warn("THREE.Audio: this Audio has no playback control.");
  }
  getPlaybackRate() {
    return this.playbackRate;
  }
  onEnded() {
    this.isPlaying = false;
  }
  getLoop() {
    return false === this.hasPlaybackControl ? (console.warn("THREE.Audio: this Audio has no playback control."), false) : this.loop;
  }
  setLoop(t2) {
    if (false !== this.hasPlaybackControl) return this.loop = t2, true === this.isPlaying && (this.source.loop = this.loop), this;
    console.warn("THREE.Audio: this Audio has no playback control.");
  }
  setLoopStart(t2) {
    return this.loopStart = t2, this;
  }
  setLoopEnd(t2) {
    return this.loopEnd = t2, this;
  }
  getVolume() {
    return this.gain.gain.value;
  }
  setVolume(t2) {
    return this.gain.gain.setTargetAtTime(t2, this.context.currentTime, 0.01), this;
  }
};
var Gp = new Ci();
var Wp = new Ri();
var Xp = new Ci();
var jp = new Ci();
var qp = class extends Hp {
  constructor(t2) {
    super(t2), this.panner = this.context.createPanner(), this.panner.panningModel = "HRTF", this.panner.connect(this.gain);
  }
  connect() {
    super.connect(), this.panner.connect(this.gain);
  }
  disconnect() {
    super.disconnect(), this.panner.disconnect(this.gain);
  }
  getOutput() {
    return this.panner;
  }
  getRefDistance() {
    return this.panner.refDistance;
  }
  setRefDistance(t2) {
    return this.panner.refDistance = t2, this;
  }
  getRolloffFactor() {
    return this.panner.rolloffFactor;
  }
  setRolloffFactor(t2) {
    return this.panner.rolloffFactor = t2, this;
  }
  getDistanceModel() {
    return this.panner.distanceModel;
  }
  setDistanceModel(t2) {
    return this.panner.distanceModel = t2, this;
  }
  getMaxDistance() {
    return this.panner.maxDistance;
  }
  setMaxDistance(t2) {
    return this.panner.maxDistance = t2, this;
  }
  setDirectionalCone(t2, e2, n2) {
    return this.panner.coneInnerAngle = t2, this.panner.coneOuterAngle = e2, this.panner.coneOuterGain = n2, this;
  }
  updateMatrixWorld(t2) {
    if (super.updateMatrixWorld(t2), true === this.hasPlaybackControl && false === this.isPlaying) return;
    this.matrixWorld.decompose(Gp, Wp, Xp), jp.set(0, 0, 1).applyQuaternion(Wp);
    const e2 = this.panner;
    if (e2.positionX) {
      const t3 = this.context.currentTime + this.listener.timeDelta;
      e2.positionX.linearRampToValueAtTime(Gp.x, t3), e2.positionY.linearRampToValueAtTime(Gp.y, t3), e2.positionZ.linearRampToValueAtTime(Gp.z, t3), e2.orientationX.linearRampToValueAtTime(jp.x, t3), e2.orientationY.linearRampToValueAtTime(jp.y, t3), e2.orientationZ.linearRampToValueAtTime(jp.z, t3);
    } else e2.setPosition(Gp.x, Gp.y, Gp.z), e2.setOrientation(jp.x, jp.y, jp.z);
  }
};
var Yp = class {
  constructor(t2, e2 = 2048) {
    this.analyser = t2.context.createAnalyser(), this.analyser.fftSize = e2, this.data = new Uint8Array(this.analyser.frequencyBinCount), t2.getOutput().connect(this.analyser);
  }
  getFrequencyData() {
    return this.analyser.getByteFrequencyData(this.data), this.data;
  }
  getAverageFrequency() {
    let t2 = 0;
    const e2 = this.getFrequencyData();
    for (let n2 = 0; n2 < e2.length; n2++) t2 += e2[n2];
    return t2 / e2.length;
  }
};
var Zp = class {
  constructor(t2, e2, n2) {
    let i2, r2, s2;
    switch (this.binding = t2, this.valueSize = n2, e2) {
      case "quaternion":
        i2 = this._slerp, r2 = this._slerpAdditive, s2 = this._setAdditiveIdentityQuaternion, this.buffer = new Float64Array(6 * n2), this._workIndex = 5;
        break;
      case "string":
      case "bool":
        i2 = this._select, r2 = this._select, s2 = this._setAdditiveIdentityOther, this.buffer = new Array(5 * n2);
        break;
      default:
        i2 = this._lerp, r2 = this._lerpAdditive, s2 = this._setAdditiveIdentityNumeric, this.buffer = new Float64Array(5 * n2);
    }
    this._mixBufferRegion = i2, this._mixBufferRegionAdditive = r2, this._setIdentity = s2, this._origIndex = 3, this._addIndex = 4, this.cumulativeWeight = 0, this.cumulativeWeightAdditive = 0, this.useCount = 0, this.referenceCount = 0;
  }
  accumulate(t2, e2) {
    const n2 = this.buffer, i2 = this.valueSize, r2 = t2 * i2 + i2;
    let s2 = this.cumulativeWeight;
    if (0 === s2) {
      for (let t3 = 0; t3 !== i2; ++t3) n2[r2 + t3] = n2[t3];
      s2 = e2;
    } else {
      s2 += e2;
      const t3 = e2 / s2;
      this._mixBufferRegion(n2, r2, 0, t3, i2);
    }
    this.cumulativeWeight = s2;
  }
  accumulateAdditive(t2) {
    const e2 = this.buffer, n2 = this.valueSize, i2 = n2 * this._addIndex;
    0 === this.cumulativeWeightAdditive && this._setIdentity(), this._mixBufferRegionAdditive(e2, i2, 0, t2, n2), this.cumulativeWeightAdditive += t2;
  }
  apply(t2) {
    const e2 = this.valueSize, n2 = this.buffer, i2 = t2 * e2 + e2, r2 = this.cumulativeWeight, s2 = this.cumulativeWeightAdditive, a2 = this.binding;
    if (this.cumulativeWeight = 0, this.cumulativeWeightAdditive = 0, r2 < 1) {
      const t3 = e2 * this._origIndex;
      this._mixBufferRegion(n2, i2, t3, 1 - r2, e2);
    }
    s2 > 0 && this._mixBufferRegionAdditive(n2, i2, this._addIndex * e2, 1, e2);
    for (let t3 = e2, r3 = e2 + e2; t3 !== r3; ++t3) if (n2[t3] !== n2[t3 + e2]) {
      a2.setValue(n2, i2);
      break;
    }
  }
  saveOriginalState() {
    const t2 = this.binding, e2 = this.buffer, n2 = this.valueSize, i2 = n2 * this._origIndex;
    t2.getValue(e2, i2);
    for (let t3 = n2, r2 = i2; t3 !== r2; ++t3) e2[t3] = e2[i2 + t3 % n2];
    this._setIdentity(), this.cumulativeWeight = 0, this.cumulativeWeightAdditive = 0;
  }
  restoreOriginalState() {
    const t2 = 3 * this.valueSize;
    this.binding.setValue(this.buffer, t2);
  }
  _setAdditiveIdentityNumeric() {
    const t2 = this._addIndex * this.valueSize, e2 = t2 + this.valueSize;
    for (let n2 = t2; n2 < e2; n2++) this.buffer[n2] = 0;
  }
  _setAdditiveIdentityQuaternion() {
    this._setAdditiveIdentityNumeric(), this.buffer[this._addIndex * this.valueSize + 3] = 1;
  }
  _setAdditiveIdentityOther() {
    const t2 = this._origIndex * this.valueSize, e2 = this._addIndex * this.valueSize;
    for (let n2 = 0; n2 < this.valueSize; n2++) this.buffer[e2 + n2] = this.buffer[t2 + n2];
  }
  _select(t2, e2, n2, i2, r2) {
    if (i2 >= 0.5) for (let i3 = 0; i3 !== r2; ++i3) t2[e2 + i3] = t2[n2 + i3];
  }
  _slerp(t2, e2, n2, i2) {
    Ri.slerpFlat(t2, e2, t2, e2, t2, n2, i2);
  }
  _slerpAdditive(t2, e2, n2, i2, r2) {
    const s2 = this._workIndex * r2;
    Ri.multiplyQuaternionsFlat(t2, s2, t2, e2, t2, n2), Ri.slerpFlat(t2, e2, t2, e2, t2, s2, i2);
  }
  _lerp(t2, e2, n2, i2, r2) {
    const s2 = 1 - i2;
    for (let a2 = 0; a2 !== r2; ++a2) {
      const r3 = e2 + a2;
      t2[r3] = t2[r3] * s2 + t2[n2 + a2] * i2;
    }
  }
  _lerpAdditive(t2, e2, n2, i2, r2) {
    for (let s2 = 0; s2 !== r2; ++s2) {
      const r3 = e2 + s2;
      t2[r3] = t2[r3] + t2[n2 + s2] * i2;
    }
  }
};
var Jp = "\\[\\]\\.:\\/";
var Kp = new RegExp("[" + Jp + "]", "g");
var $p = "[^" + Jp + "]";
var Qp = "[^" + Jp.replace("\\.", "") + "]";
var tm = new RegExp("^" + /((?:WC+[\/:])*)/.source.replace("WC", $p) + /(WCOD+)?/.source.replace("WCOD", Qp) + /(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC", $p) + /\.(WC+)(?:\[(.+)\])?/.source.replace("WC", $p) + "$");
var em = ["material", "materials", "bones", "map"];
var nm = class _nm {
  constructor(t2, e2, n2) {
    this.path = e2, this.parsedPath = n2 || _nm.parseTrackName(e2), this.node = _nm.findNode(t2, this.parsedPath.nodeName), this.rootNode = t2, this.getValue = this._getValue_unbound, this.setValue = this._setValue_unbound;
  }
  static create(t2, e2, n2) {
    return t2 && t2.isAnimationObjectGroup ? new _nm.Composite(t2, e2, n2) : new _nm(t2, e2, n2);
  }
  static sanitizeNodeName(t2) {
    return t2.replace(/\s/g, "_").replace(Kp, "");
  }
  static parseTrackName(t2) {
    const e2 = tm.exec(t2);
    if (null === e2) throw new Error("PropertyBinding: Cannot parse trackName: " + t2);
    const n2 = { nodeName: e2[2], objectName: e2[3], objectIndex: e2[4], propertyName: e2[5], propertyIndex: e2[6] }, i2 = n2.nodeName && n2.nodeName.lastIndexOf(".");
    if (void 0 !== i2 && -1 !== i2) {
      const t3 = n2.nodeName.substring(i2 + 1);
      -1 !== em.indexOf(t3) && (n2.nodeName = n2.nodeName.substring(0, i2), n2.objectName = t3);
    }
    if (null === n2.propertyName || 0 === n2.propertyName.length) throw new Error("PropertyBinding: can not parse propertyName from trackName: " + t2);
    return n2;
  }
  static findNode(t2, e2) {
    if (void 0 === e2 || "" === e2 || "." === e2 || -1 === e2 || e2 === t2.name || e2 === t2.uuid) return t2;
    if (t2.skeleton) {
      const n2 = t2.skeleton.getBoneByName(e2);
      if (void 0 !== n2) return n2;
    }
    if (t2.children) {
      const n2 = function(t3) {
        for (let i3 = 0; i3 < t3.length; i3++) {
          const r2 = t3[i3];
          if (r2.name === e2 || r2.uuid === e2) return r2;
          const s2 = n2(r2.children);
          if (s2) return s2;
        }
        return null;
      }, i2 = n2(t2.children);
      if (i2) return i2;
    }
    return null;
  }
  _getValue_unavailable() {
  }
  _setValue_unavailable() {
  }
  _getValue_direct(t2, e2) {
    t2[e2] = this.targetObject[this.propertyName];
  }
  _getValue_array(t2, e2) {
    const n2 = this.resolvedProperty;
    for (let i2 = 0, r2 = n2.length; i2 !== r2; ++i2) t2[e2++] = n2[i2];
  }
  _getValue_arrayElement(t2, e2) {
    t2[e2] = this.resolvedProperty[this.propertyIndex];
  }
  _getValue_toArray(t2, e2) {
    this.resolvedProperty.toArray(t2, e2);
  }
  _setValue_direct(t2, e2) {
    this.targetObject[this.propertyName] = t2[e2];
  }
  _setValue_direct_setNeedsUpdate(t2, e2) {
    this.targetObject[this.propertyName] = t2[e2], this.targetObject.needsUpdate = true;
  }
  _setValue_direct_setMatrixWorldNeedsUpdate(t2, e2) {
    this.targetObject[this.propertyName] = t2[e2], this.targetObject.matrixWorldNeedsUpdate = true;
  }
  _setValue_array(t2, e2) {
    const n2 = this.resolvedProperty;
    for (let i2 = 0, r2 = n2.length; i2 !== r2; ++i2) n2[i2] = t2[e2++];
  }
  _setValue_array_setNeedsUpdate(t2, e2) {
    const n2 = this.resolvedProperty;
    for (let i2 = 0, r2 = n2.length; i2 !== r2; ++i2) n2[i2] = t2[e2++];
    this.targetObject.needsUpdate = true;
  }
  _setValue_array_setMatrixWorldNeedsUpdate(t2, e2) {
    const n2 = this.resolvedProperty;
    for (let i2 = 0, r2 = n2.length; i2 !== r2; ++i2) n2[i2] = t2[e2++];
    this.targetObject.matrixWorldNeedsUpdate = true;
  }
  _setValue_arrayElement(t2, e2) {
    this.resolvedProperty[this.propertyIndex] = t2[e2];
  }
  _setValue_arrayElement_setNeedsUpdate(t2, e2) {
    this.resolvedProperty[this.propertyIndex] = t2[e2], this.targetObject.needsUpdate = true;
  }
  _setValue_arrayElement_setMatrixWorldNeedsUpdate(t2, e2) {
    this.resolvedProperty[this.propertyIndex] = t2[e2], this.targetObject.matrixWorldNeedsUpdate = true;
  }
  _setValue_fromArray(t2, e2) {
    this.resolvedProperty.fromArray(t2, e2);
  }
  _setValue_fromArray_setNeedsUpdate(t2, e2) {
    this.resolvedProperty.fromArray(t2, e2), this.targetObject.needsUpdate = true;
  }
  _setValue_fromArray_setMatrixWorldNeedsUpdate(t2, e2) {
    this.resolvedProperty.fromArray(t2, e2), this.targetObject.matrixWorldNeedsUpdate = true;
  }
  _getValue_unbound(t2, e2) {
    this.bind(), this.getValue(t2, e2);
  }
  _setValue_unbound(t2, e2) {
    this.bind(), this.setValue(t2, e2);
  }
  bind() {
    let t2 = this.node;
    const e2 = this.parsedPath, n2 = e2.objectName, i2 = e2.propertyName;
    let r2 = e2.propertyIndex;
    if (t2 || (t2 = _nm.findNode(this.rootNode, e2.nodeName), this.node = t2), this.getValue = this._getValue_unavailable, this.setValue = this._setValue_unavailable, !t2) return void console.warn("THREE.PropertyBinding: No target node found for track: " + this.path + ".");
    if (n2) {
      let i3 = e2.objectIndex;
      switch (n2) {
        case "materials":
          if (!t2.material) return void console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.", this);
          if (!t2.material.materials) return void console.error("THREE.PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.", this);
          t2 = t2.material.materials;
          break;
        case "bones":
          if (!t2.skeleton) return void console.error("THREE.PropertyBinding: Can not bind to bones as node does not have a skeleton.", this);
          t2 = t2.skeleton.bones;
          for (let e3 = 0; e3 < t2.length; e3++) if (t2[e3].name === i3) {
            i3 = e3;
            break;
          }
          break;
        case "map":
          if ("map" in t2) {
            t2 = t2.map;
            break;
          }
          if (!t2.material) return void console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.", this);
          if (!t2.material.map) return void console.error("THREE.PropertyBinding: Can not bind to material.map as node.material does not have a map.", this);
          t2 = t2.material.map;
          break;
        default:
          if (void 0 === t2[n2]) return void console.error("THREE.PropertyBinding: Can not bind to objectName of node undefined.", this);
          t2 = t2[n2];
      }
      if (void 0 !== i3) {
        if (void 0 === t2[i3]) return void console.error("THREE.PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.", this, t2);
        t2 = t2[i3];
      }
    }
    const s2 = t2[i2];
    if (void 0 === s2) {
      const n3 = e2.nodeName;
      return void console.error("THREE.PropertyBinding: Trying to update property for track: " + n3 + "." + i2 + " but it wasn't found.", t2);
    }
    let a2 = this.Versioning.None;
    this.targetObject = t2, void 0 !== t2.needsUpdate ? a2 = this.Versioning.NeedsUpdate : void 0 !== t2.matrixWorldNeedsUpdate && (a2 = this.Versioning.MatrixWorldNeedsUpdate);
    let o2 = this.BindingType.Direct;
    if (void 0 !== r2) {
      if ("morphTargetInfluences" === i2) {
        if (!t2.geometry) return void console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.", this);
        if (!t2.geometry.morphAttributes) return void console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.", this);
        void 0 !== t2.morphTargetDictionary[r2] && (r2 = t2.morphTargetDictionary[r2]);
      }
      o2 = this.BindingType.ArrayElement, this.resolvedProperty = s2, this.propertyIndex = r2;
    } else void 0 !== s2.fromArray && void 0 !== s2.toArray ? (o2 = this.BindingType.HasFromToArray, this.resolvedProperty = s2) : Array.isArray(s2) ? (o2 = this.BindingType.EntireArray, this.resolvedProperty = s2) : this.propertyName = i2;
    this.getValue = this.GetterByBindingType[o2], this.setValue = this.SetterByBindingTypeAndVersioning[o2][a2];
  }
  unbind() {
    this.node = null, this.getValue = this._getValue_unbound, this.setValue = this._setValue_unbound;
  }
};
nm.Composite = class {
  constructor(t2, e2, n2) {
    const i2 = n2 || nm.parseTrackName(e2);
    this._targetGroup = t2, this._bindings = t2.subscribe_(e2, i2);
  }
  getValue(t2, e2) {
    this.bind();
    const n2 = this._targetGroup.nCachedObjects_, i2 = this._bindings[n2];
    void 0 !== i2 && i2.getValue(t2, e2);
  }
  setValue(t2, e2) {
    const n2 = this._bindings;
    for (let i2 = this._targetGroup.nCachedObjects_, r2 = n2.length; i2 !== r2; ++i2) n2[i2].setValue(t2, e2);
  }
  bind() {
    const t2 = this._bindings;
    for (let e2 = this._targetGroup.nCachedObjects_, n2 = t2.length; e2 !== n2; ++e2) t2[e2].bind();
  }
  unbind() {
    const t2 = this._bindings;
    for (let e2 = this._targetGroup.nCachedObjects_, n2 = t2.length; e2 !== n2; ++e2) t2[e2].unbind();
  }
}, nm.prototype.BindingType = { Direct: 0, EntireArray: 1, ArrayElement: 2, HasFromToArray: 3 }, nm.prototype.Versioning = { None: 0, NeedsUpdate: 1, MatrixWorldNeedsUpdate: 2 }, nm.prototype.GetterByBindingType = [nm.prototype._getValue_direct, nm.prototype._getValue_array, nm.prototype._getValue_arrayElement, nm.prototype._getValue_toArray], nm.prototype.SetterByBindingTypeAndVersioning = [[nm.prototype._setValue_direct, nm.prototype._setValue_direct_setNeedsUpdate, nm.prototype._setValue_direct_setMatrixWorldNeedsUpdate], [nm.prototype._setValue_array, nm.prototype._setValue_array_setNeedsUpdate, nm.prototype._setValue_array_setMatrixWorldNeedsUpdate], [nm.prototype._setValue_arrayElement, nm.prototype._setValue_arrayElement_setNeedsUpdate, nm.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate], [nm.prototype._setValue_fromArray, nm.prototype._setValue_fromArray_setNeedsUpdate, nm.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];
var im = class {
  constructor() {
    this.isAnimationObjectGroup = true, this.uuid = Gn(), this._objects = Array.prototype.slice.call(arguments), this.nCachedObjects_ = 0;
    const t2 = {};
    this._indicesByUUID = t2;
    for (let e3 = 0, n2 = arguments.length; e3 !== n2; ++e3) t2[arguments[e3].uuid] = e3;
    this._paths = [], this._parsedPaths = [], this._bindings = [], this._bindingsIndicesByPath = {};
    const e2 = this;
    this.stats = { objects: { get total() {
      return e2._objects.length;
    }, get inUse() {
      return this.total - e2.nCachedObjects_;
    } }, get bindingsPerObject() {
      return e2._bindings.length;
    } };
  }
  add() {
    const t2 = this._objects, e2 = this._indicesByUUID, n2 = this._paths, i2 = this._parsedPaths, r2 = this._bindings, s2 = r2.length;
    let a2, o2 = t2.length, l2 = this.nCachedObjects_;
    for (let c2 = 0, h2 = arguments.length; c2 !== h2; ++c2) {
      const h3 = arguments[c2], u2 = h3.uuid;
      let d2 = e2[u2];
      if (void 0 === d2) {
        d2 = o2++, e2[u2] = d2, t2.push(h3);
        for (let t3 = 0, e3 = s2; t3 !== e3; ++t3) r2[t3].push(new nm(h3, n2[t3], i2[t3]));
      } else if (d2 < l2) {
        a2 = t2[d2];
        const o3 = --l2, c3 = t2[o3];
        e2[c3.uuid] = d2, t2[d2] = c3, e2[u2] = o3, t2[o3] = h3;
        for (let t3 = 0, e3 = s2; t3 !== e3; ++t3) {
          const e4 = r2[t3], s3 = e4[o3];
          let a3 = e4[d2];
          e4[d2] = s3, void 0 === a3 && (a3 = new nm(h3, n2[t3], i2[t3])), e4[o3] = a3;
        }
      } else t2[d2] !== a2 && console.error("THREE.AnimationObjectGroup: Different objects with the same UUID detected. Clean the caches or recreate your infrastructure when reloading scenes.");
    }
    this.nCachedObjects_ = l2;
  }
  remove() {
    const t2 = this._objects, e2 = this._indicesByUUID, n2 = this._bindings, i2 = n2.length;
    let r2 = this.nCachedObjects_;
    for (let s2 = 0, a2 = arguments.length; s2 !== a2; ++s2) {
      const a3 = arguments[s2], o2 = a3.uuid, l2 = e2[o2];
      if (void 0 !== l2 && l2 >= r2) {
        const s3 = r2++, c2 = t2[s3];
        e2[c2.uuid] = l2, t2[l2] = c2, e2[o2] = s3, t2[s3] = a3;
        for (let t3 = 0, e3 = i2; t3 !== e3; ++t3) {
          const e4 = n2[t3], i3 = e4[s3], r3 = e4[l2];
          e4[l2] = i3, e4[s3] = r3;
        }
      }
    }
    this.nCachedObjects_ = r2;
  }
  uncache() {
    const t2 = this._objects, e2 = this._indicesByUUID, n2 = this._bindings, i2 = n2.length;
    let r2 = this.nCachedObjects_, s2 = t2.length;
    for (let a2 = 0, o2 = arguments.length; a2 !== o2; ++a2) {
      const o3 = arguments[a2].uuid, l2 = e2[o3];
      if (void 0 !== l2) if (delete e2[o3], l2 < r2) {
        const a3 = --r2, o4 = t2[a3], c2 = --s2, h2 = t2[c2];
        e2[o4.uuid] = l2, t2[l2] = o4, e2[h2.uuid] = a3, t2[a3] = h2, t2.pop();
        for (let t3 = 0, e3 = i2; t3 !== e3; ++t3) {
          const e4 = n2[t3], i3 = e4[a3], r3 = e4[c2];
          e4[l2] = i3, e4[a3] = r3, e4.pop();
        }
      } else {
        const r3 = --s2, a3 = t2[r3];
        r3 > 0 && (e2[a3.uuid] = l2), t2[l2] = a3, t2.pop();
        for (let t3 = 0, e3 = i2; t3 !== e3; ++t3) {
          const e4 = n2[t3];
          e4[l2] = e4[r3], e4.pop();
        }
      }
    }
    this.nCachedObjects_ = r2;
  }
  subscribe_(t2, e2) {
    const n2 = this._bindingsIndicesByPath;
    let i2 = n2[t2];
    const r2 = this._bindings;
    if (void 0 !== i2) return r2[i2];
    const s2 = this._paths, a2 = this._parsedPaths, o2 = this._objects, l2 = o2.length, c2 = this.nCachedObjects_, h2 = new Array(l2);
    i2 = r2.length, n2[t2] = i2, s2.push(t2), a2.push(e2), r2.push(h2);
    for (let n3 = c2, i3 = o2.length; n3 !== i3; ++n3) {
      const i4 = o2[n3];
      h2[n3] = new nm(i4, t2, e2);
    }
    return h2;
  }
  unsubscribe_(t2) {
    const e2 = this._bindingsIndicesByPath, n2 = e2[t2];
    if (void 0 !== n2) {
      const i2 = this._paths, r2 = this._parsedPaths, s2 = this._bindings, a2 = s2.length - 1, o2 = s2[a2];
      e2[t2[a2]] = n2, s2[n2] = o2, s2.pop(), r2[n2] = r2[a2], r2.pop(), i2[n2] = i2[a2], i2.pop();
    }
  }
};
var rm = class {
  constructor(t2, e2, n2 = null, i2 = e2.blendMode) {
    this._mixer = t2, this._clip = e2, this._localRoot = n2, this.blendMode = i2;
    const r2 = e2.tracks, s2 = r2.length, a2 = new Array(s2), o2 = { endingStart: Ne, endingEnd: Ne };
    for (let t3 = 0; t3 !== s2; ++t3) {
      const e3 = r2[t3].createInterpolant(null);
      a2[t3] = e3, e3.settings = o2;
    }
    this._interpolantSettings = o2, this._interpolants = a2, this._propertyBindings = new Array(s2), this._cacheIndex = null, this._byClipCacheIndex = null, this._timeScaleInterpolant = null, this._weightInterpolant = null, this.loop = 2201, this._loopCount = -1, this._startTime = null, this.time = 0, this.timeScale = 1, this._effectiveTimeScale = 1, this.weight = 1, this._effectiveWeight = 1, this.repetitions = 1 / 0, this.paused = false, this.enabled = true, this.clampWhenFinished = false, this.zeroSlopeAtStart = true, this.zeroSlopeAtEnd = true;
  }
  play() {
    return this._mixer._activateAction(this), this;
  }
  stop() {
    return this._mixer._deactivateAction(this), this.reset();
  }
  reset() {
    return this.paused = false, this.enabled = true, this.time = 0, this._loopCount = -1, this._startTime = null, this.stopFading().stopWarping();
  }
  isRunning() {
    return this.enabled && !this.paused && 0 !== this.timeScale && null === this._startTime && this._mixer._isActiveAction(this);
  }
  isScheduled() {
    return this._mixer._isActiveAction(this);
  }
  startAt(t2) {
    return this._startTime = t2, this;
  }
  setLoop(t2, e2) {
    return this.loop = t2, this.repetitions = e2, this;
  }
  setEffectiveWeight(t2) {
    return this.weight = t2, this._effectiveWeight = this.enabled ? t2 : 0, this.stopFading();
  }
  getEffectiveWeight() {
    return this._effectiveWeight;
  }
  fadeIn(t2) {
    return this._scheduleFading(t2, 0, 1);
  }
  fadeOut(t2) {
    return this._scheduleFading(t2, 1, 0);
  }
  crossFadeFrom(t2, e2, n2) {
    if (t2.fadeOut(e2), this.fadeIn(e2), n2) {
      const n3 = this._clip.duration, i2 = t2._clip.duration, r2 = i2 / n3, s2 = n3 / i2;
      t2.warp(1, r2, e2), this.warp(s2, 1, e2);
    }
    return this;
  }
  crossFadeTo(t2, e2, n2) {
    return t2.crossFadeFrom(this, e2, n2);
  }
  stopFading() {
    const t2 = this._weightInterpolant;
    return null !== t2 && (this._weightInterpolant = null, this._mixer._takeBackControlInterpolant(t2)), this;
  }
  setEffectiveTimeScale(t2) {
    return this.timeScale = t2, this._effectiveTimeScale = this.paused ? 0 : t2, this.stopWarping();
  }
  getEffectiveTimeScale() {
    return this._effectiveTimeScale;
  }
  setDuration(t2) {
    return this.timeScale = this._clip.duration / t2, this.stopWarping();
  }
  syncWith(t2) {
    return this.time = t2.time, this.timeScale = t2.timeScale, this.stopWarping();
  }
  halt(t2) {
    return this.warp(this._effectiveTimeScale, 0, t2);
  }
  warp(t2, e2, n2) {
    const i2 = this._mixer, r2 = i2.time, s2 = this.timeScale;
    let a2 = this._timeScaleInterpolant;
    null === a2 && (a2 = i2._lendControlInterpolant(), this._timeScaleInterpolant = a2);
    const o2 = a2.parameterPositions, l2 = a2.sampleValues;
    return o2[0] = r2, o2[1] = r2 + n2, l2[0] = t2 / s2, l2[1] = e2 / s2, this;
  }
  stopWarping() {
    const t2 = this._timeScaleInterpolant;
    return null !== t2 && (this._timeScaleInterpolant = null, this._mixer._takeBackControlInterpolant(t2)), this;
  }
  getMixer() {
    return this._mixer;
  }
  getClip() {
    return this._clip;
  }
  getRoot() {
    return this._localRoot || this._mixer._root;
  }
  _update(t2, e2, n2, i2) {
    if (!this.enabled) return void this._updateWeight(t2);
    const r2 = this._startTime;
    if (null !== r2) {
      const i3 = (t2 - r2) * n2;
      i3 < 0 || 0 === n2 ? e2 = 0 : (this._startTime = null, e2 = n2 * i3);
    }
    e2 *= this._updateTimeScale(t2);
    const s2 = this._updateTime(e2), a2 = this._updateWeight(t2);
    if (a2 > 0) {
      const t3 = this._interpolants, e3 = this._propertyBindings;
      if (this.blendMode === ze) for (let n3 = 0, i3 = t3.length; n3 !== i3; ++n3) t3[n3].evaluate(s2), e3[n3].accumulateAdditive(a2);
      else for (let n3 = 0, r3 = t3.length; n3 !== r3; ++n3) t3[n3].evaluate(s2), e3[n3].accumulate(i2, a2);
    }
  }
  _updateWeight(t2) {
    let e2 = 0;
    if (this.enabled) {
      e2 = this.weight;
      const n2 = this._weightInterpolant;
      if (null !== n2) {
        const i2 = n2.evaluate(t2)[0];
        e2 *= i2, t2 > n2.parameterPositions[1] && (this.stopFading(), 0 === i2 && (this.enabled = false));
      }
    }
    return this._effectiveWeight = e2, e2;
  }
  _updateTimeScale(t2) {
    let e2 = 0;
    if (!this.paused) {
      e2 = this.timeScale;
      const n2 = this._timeScaleInterpolant;
      if (null !== n2) {
        e2 *= n2.evaluate(t2)[0], t2 > n2.parameterPositions[1] && (this.stopWarping(), 0 === e2 ? this.paused = true : this.timeScale = e2);
      }
    }
    return this._effectiveTimeScale = e2, e2;
  }
  _updateTime(t2) {
    const e2 = this._clip.duration, n2 = this.loop;
    let i2 = this.time + t2, r2 = this._loopCount;
    const s2 = 2202 === n2;
    if (0 === t2) return -1 === r2 || !s2 || 1 & ~r2 ? i2 : e2 - i2;
    if (2200 === n2) {
      -1 === r2 && (this._loopCount = 0, this._setEndings(true, true, false));
      t: {
        if (i2 >= e2) i2 = e2;
        else {
          if (!(i2 < 0)) {
            this.time = i2;
            break t;
          }
          i2 = 0;
        }
        this.clampWhenFinished ? this.paused = true : this.enabled = false, this.time = i2, this._mixer.dispatchEvent({ type: "finished", action: this, direction: t2 < 0 ? -1 : 1 });
      }
    } else {
      if (-1 === r2 && (t2 >= 0 ? (r2 = 0, this._setEndings(true, 0 === this.repetitions, s2)) : this._setEndings(0 === this.repetitions, true, s2)), i2 >= e2 || i2 < 0) {
        const n3 = Math.floor(i2 / e2);
        i2 -= e2 * n3, r2 += Math.abs(n3);
        const a2 = this.repetitions - r2;
        if (a2 <= 0) this.clampWhenFinished ? this.paused = true : this.enabled = false, i2 = t2 > 0 ? e2 : 0, this.time = i2, this._mixer.dispatchEvent({ type: "finished", action: this, direction: t2 > 0 ? 1 : -1 });
        else {
          if (1 === a2) {
            const e3 = t2 < 0;
            this._setEndings(e3, !e3, s2);
          } else this._setEndings(false, false, s2);
          this._loopCount = r2, this.time = i2, this._mixer.dispatchEvent({ type: "loop", action: this, loopDelta: n3 });
        }
      } else this.time = i2;
      if (s2 && !(1 & ~r2)) return e2 - i2;
    }
    return i2;
  }
  _setEndings(t2, e2, n2) {
    const i2 = this._interpolantSettings;
    n2 ? (i2.endingStart = Oe, i2.endingEnd = Oe) : (i2.endingStart = t2 ? this.zeroSlopeAtStart ? Oe : Ne : Fe, i2.endingEnd = e2 ? this.zeroSlopeAtEnd ? Oe : Ne : Fe);
  }
  _scheduleFading(t2, e2, n2) {
    const i2 = this._mixer, r2 = i2.time;
    let s2 = this._weightInterpolant;
    null === s2 && (s2 = i2._lendControlInterpolant(), this._weightInterpolant = s2);
    const a2 = s2.parameterPositions, o2 = s2.sampleValues;
    return a2[0] = r2, o2[0] = e2, a2[1] = r2 + t2, o2[1] = n2, this;
  }
};
var sm = new Float32Array(1);
var am = class extends Bn {
  constructor(t2) {
    super(), this._root = t2, this._initMemoryManager(), this._accuIndex = 0, this.time = 0, this.timeScale = 1;
  }
  _bindAction(t2, e2) {
    const n2 = t2._localRoot || this._root, i2 = t2._clip.tracks, r2 = i2.length, s2 = t2._propertyBindings, a2 = t2._interpolants, o2 = n2.uuid, l2 = this._bindingsByRootAndName;
    let c2 = l2[o2];
    void 0 === c2 && (c2 = {}, l2[o2] = c2);
    for (let t3 = 0; t3 !== r2; ++t3) {
      const r3 = i2[t3], l3 = r3.name;
      let h2 = c2[l3];
      if (void 0 !== h2) ++h2.referenceCount, s2[t3] = h2;
      else {
        if (h2 = s2[t3], void 0 !== h2) {
          null === h2._cacheIndex && (++h2.referenceCount, this._addInactiveBinding(h2, o2, l3));
          continue;
        }
        const i3 = e2 && e2._propertyBindings[t3].binding.parsedPath;
        h2 = new Zp(nm.create(n2, l3, i3), r3.ValueTypeName, r3.getValueSize()), ++h2.referenceCount, this._addInactiveBinding(h2, o2, l3), s2[t3] = h2;
      }
      a2[t3].resultBuffer = h2.buffer;
    }
  }
  _activateAction(t2) {
    if (!this._isActiveAction(t2)) {
      if (null === t2._cacheIndex) {
        const e3 = (t2._localRoot || this._root).uuid, n2 = t2._clip.uuid, i2 = this._actionsByClip[n2];
        this._bindAction(t2, i2 && i2.knownActions[0]), this._addInactiveAction(t2, n2, e3);
      }
      const e2 = t2._propertyBindings;
      for (let t3 = 0, n2 = e2.length; t3 !== n2; ++t3) {
        const n3 = e2[t3];
        0 == n3.useCount++ && (this._lendBinding(n3), n3.saveOriginalState());
      }
      this._lendAction(t2);
    }
  }
  _deactivateAction(t2) {
    if (this._isActiveAction(t2)) {
      const e2 = t2._propertyBindings;
      for (let t3 = 0, n2 = e2.length; t3 !== n2; ++t3) {
        const n3 = e2[t3];
        0 == --n3.useCount && (n3.restoreOriginalState(), this._takeBackBinding(n3));
      }
      this._takeBackAction(t2);
    }
  }
  _initMemoryManager() {
    this._actions = [], this._nActiveActions = 0, this._actionsByClip = {}, this._bindings = [], this._nActiveBindings = 0, this._bindingsByRootAndName = {}, this._controlInterpolants = [], this._nActiveControlInterpolants = 0;
    const t2 = this;
    this.stats = { actions: { get total() {
      return t2._actions.length;
    }, get inUse() {
      return t2._nActiveActions;
    } }, bindings: { get total() {
      return t2._bindings.length;
    }, get inUse() {
      return t2._nActiveBindings;
    } }, controlInterpolants: { get total() {
      return t2._controlInterpolants.length;
    }, get inUse() {
      return t2._nActiveControlInterpolants;
    } } };
  }
  _isActiveAction(t2) {
    const e2 = t2._cacheIndex;
    return null !== e2 && e2 < this._nActiveActions;
  }
  _addInactiveAction(t2, e2, n2) {
    const i2 = this._actions, r2 = this._actionsByClip;
    let s2 = r2[e2];
    if (void 0 === s2) s2 = { knownActions: [t2], actionByRoot: {} }, t2._byClipCacheIndex = 0, r2[e2] = s2;
    else {
      const e3 = s2.knownActions;
      t2._byClipCacheIndex = e3.length, e3.push(t2);
    }
    t2._cacheIndex = i2.length, i2.push(t2), s2.actionByRoot[n2] = t2;
  }
  _removeInactiveAction(t2) {
    const e2 = this._actions, n2 = e2[e2.length - 1], i2 = t2._cacheIndex;
    n2._cacheIndex = i2, e2[i2] = n2, e2.pop(), t2._cacheIndex = null;
    const r2 = t2._clip.uuid, s2 = this._actionsByClip, a2 = s2[r2], o2 = a2.knownActions, l2 = o2[o2.length - 1], c2 = t2._byClipCacheIndex;
    l2._byClipCacheIndex = c2, o2[c2] = l2, o2.pop(), t2._byClipCacheIndex = null;
    delete a2.actionByRoot[(t2._localRoot || this._root).uuid], 0 === o2.length && delete s2[r2], this._removeInactiveBindingsForAction(t2);
  }
  _removeInactiveBindingsForAction(t2) {
    const e2 = t2._propertyBindings;
    for (let t3 = 0, n2 = e2.length; t3 !== n2; ++t3) {
      const n3 = e2[t3];
      0 == --n3.referenceCount && this._removeInactiveBinding(n3);
    }
  }
  _lendAction(t2) {
    const e2 = this._actions, n2 = t2._cacheIndex, i2 = this._nActiveActions++, r2 = e2[i2];
    t2._cacheIndex = i2, e2[i2] = t2, r2._cacheIndex = n2, e2[n2] = r2;
  }
  _takeBackAction(t2) {
    const e2 = this._actions, n2 = t2._cacheIndex, i2 = --this._nActiveActions, r2 = e2[i2];
    t2._cacheIndex = i2, e2[i2] = t2, r2._cacheIndex = n2, e2[n2] = r2;
  }
  _addInactiveBinding(t2, e2, n2) {
    const i2 = this._bindingsByRootAndName, r2 = this._bindings;
    let s2 = i2[e2];
    void 0 === s2 && (s2 = {}, i2[e2] = s2), s2[n2] = t2, t2._cacheIndex = r2.length, r2.push(t2);
  }
  _removeInactiveBinding(t2) {
    const e2 = this._bindings, n2 = t2.binding, i2 = n2.rootNode.uuid, r2 = n2.path, s2 = this._bindingsByRootAndName, a2 = s2[i2], o2 = e2[e2.length - 1], l2 = t2._cacheIndex;
    o2._cacheIndex = l2, e2[l2] = o2, e2.pop(), delete a2[r2], 0 === Object.keys(a2).length && delete s2[i2];
  }
  _lendBinding(t2) {
    const e2 = this._bindings, n2 = t2._cacheIndex, i2 = this._nActiveBindings++, r2 = e2[i2];
    t2._cacheIndex = i2, e2[i2] = t2, r2._cacheIndex = n2, e2[n2] = r2;
  }
  _takeBackBinding(t2) {
    const e2 = this._bindings, n2 = t2._cacheIndex, i2 = --this._nActiveBindings, r2 = e2[i2];
    t2._cacheIndex = i2, e2[i2] = t2, r2._cacheIndex = n2, e2[n2] = r2;
  }
  _lendControlInterpolant() {
    const t2 = this._controlInterpolants, e2 = this._nActiveControlInterpolants++;
    let n2 = t2[e2];
    return void 0 === n2 && (n2 = new Cd(new Float32Array(2), new Float32Array(2), 1, sm), n2.__cacheIndex = e2, t2[e2] = n2), n2;
  }
  _takeBackControlInterpolant(t2) {
    const e2 = this._controlInterpolants, n2 = t2.__cacheIndex, i2 = --this._nActiveControlInterpolants, r2 = e2[i2];
    t2.__cacheIndex = i2, e2[i2] = t2, r2.__cacheIndex = n2, e2[n2] = r2;
  }
  clipAction(t2, e2, n2) {
    const i2 = e2 || this._root, r2 = i2.uuid;
    let s2 = "string" == typeof t2 ? zd.findByName(i2, t2) : t2;
    const a2 = null !== s2 ? s2.uuid : t2, o2 = this._actionsByClip[a2];
    let l2 = null;
    if (void 0 === n2 && (n2 = null !== s2 ? s2.blendMode : Be), void 0 !== o2) {
      const t3 = o2.actionByRoot[r2];
      if (void 0 !== t3 && t3.blendMode === n2) return t3;
      l2 = o2.knownActions[0], null === s2 && (s2 = l2._clip);
    }
    if (null === s2) return null;
    const c2 = new rm(this, s2, e2, n2);
    return this._bindAction(c2, l2), this._addInactiveAction(c2, a2, r2), c2;
  }
  existingAction(t2, e2) {
    const n2 = e2 || this._root, i2 = n2.uuid, r2 = "string" == typeof t2 ? zd.findByName(n2, t2) : t2, s2 = r2 ? r2.uuid : t2, a2 = this._actionsByClip[s2];
    return void 0 !== a2 && a2.actionByRoot[i2] || null;
  }
  stopAllAction() {
    const t2 = this._actions;
    for (let e2 = this._nActiveActions - 1; e2 >= 0; --e2) t2[e2].stop();
    return this;
  }
  update(t2) {
    t2 *= this.timeScale;
    const e2 = this._actions, n2 = this._nActiveActions, i2 = this.time += t2, r2 = Math.sign(t2), s2 = this._accuIndex ^= 1;
    for (let a3 = 0; a3 !== n2; ++a3) {
      e2[a3]._update(i2, t2, r2, s2);
    }
    const a2 = this._bindings, o2 = this._nActiveBindings;
    for (let t3 = 0; t3 !== o2; ++t3) a2[t3].apply(s2);
    return this;
  }
  setTime(t2) {
    this.time = 0;
    for (let t3 = 0; t3 < this._actions.length; t3++) this._actions[t3].time = 0;
    return this.update(t2);
  }
  getRoot() {
    return this._root;
  }
  uncacheClip(t2) {
    const e2 = this._actions, n2 = t2.uuid, i2 = this._actionsByClip, r2 = i2[n2];
    if (void 0 !== r2) {
      const t3 = r2.knownActions;
      for (let n3 = 0, i3 = t3.length; n3 !== i3; ++n3) {
        const i4 = t3[n3];
        this._deactivateAction(i4);
        const r3 = i4._cacheIndex, s2 = e2[e2.length - 1];
        i4._cacheIndex = null, i4._byClipCacheIndex = null, s2._cacheIndex = r3, e2[r3] = s2, e2.pop(), this._removeInactiveBindingsForAction(i4);
      }
      delete i2[n2];
    }
  }
  uncacheRoot(t2) {
    const e2 = t2.uuid, n2 = this._actionsByClip;
    for (const t3 in n2) {
      const i3 = n2[t3].actionByRoot[e2];
      void 0 !== i3 && (this._deactivateAction(i3), this._removeInactiveAction(i3));
    }
    const i2 = this._bindingsByRootAndName[e2];
    if (void 0 !== i2) for (const t3 in i2) {
      const e3 = i2[t3];
      e3.restoreOriginalState(), this._removeInactiveBinding(e3);
    }
  }
  uncacheAction(t2, e2) {
    const n2 = this.existingAction(t2, e2);
    null !== n2 && (this._deactivateAction(n2), this._removeInactiveAction(n2));
  }
};
var om = class _om {
  constructor(t2) {
    this.value = t2;
  }
  clone() {
    return new _om(void 0 === this.value.clone ? this.value : this.value.clone());
  }
};
var lm = 0;
var cm = class extends Bn {
  constructor() {
    super(), this.isUniformsGroup = true, Object.defineProperty(this, "id", { value: lm++ }), this.name = "", this.usage = wn, this.uniforms = [];
  }
  add(t2) {
    return this.uniforms.push(t2), this;
  }
  remove(t2) {
    const e2 = this.uniforms.indexOf(t2);
    return -1 !== e2 && this.uniforms.splice(e2, 1), this;
  }
  setName(t2) {
    return this.name = t2, this;
  }
  setUsage(t2) {
    return this.usage = t2, this;
  }
  dispose() {
    return this.dispatchEvent({ type: "dispose" }), this;
  }
  copy(t2) {
    this.name = t2.name, this.usage = t2.usage;
    const e2 = t2.uniforms;
    this.uniforms.length = 0;
    for (let t3 = 0, n2 = e2.length; t3 < n2; t3++) {
      const n3 = Array.isArray(e2[t3]) ? e2[t3] : [e2[t3]];
      for (let t4 = 0; t4 < n3.length; t4++) this.uniforms.push(n3[t4].clone());
    }
    return this;
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var hm = class extends sc {
  constructor(t2, e2, n2 = 1) {
    super(t2, e2), this.isInstancedInterleavedBuffer = true, this.meshPerAttribute = n2;
  }
  copy(t2) {
    return super.copy(t2), this.meshPerAttribute = t2.meshPerAttribute, this;
  }
  clone(t2) {
    const e2 = super.clone(t2);
    return e2.meshPerAttribute = this.meshPerAttribute, e2;
  }
  toJSON(t2) {
    const e2 = super.toJSON(t2);
    return e2.isInstancedInterleavedBuffer = true, e2.meshPerAttribute = this.meshPerAttribute, e2;
  }
};
var um = class {
  constructor(t2, e2, n2, i2, r2) {
    this.isGLBufferAttribute = true, this.name = "", this.buffer = t2, this.type = e2, this.itemSize = n2, this.elementSize = i2, this.count = r2, this.version = 0;
  }
  set needsUpdate(t2) {
    true === t2 && this.version++;
  }
  setBuffer(t2) {
    return this.buffer = t2, this;
  }
  setType(t2, e2) {
    return this.type = t2, this.elementSize = e2, this;
  }
  setItemSize(t2) {
    return this.itemSize = t2, this;
  }
  setCount(t2) {
    return this.count = t2, this;
  }
};
var dm = new sr();
var pm = class {
  constructor(t2, e2, n2 = 0, i2 = 1 / 0) {
    this.ray = new rr(t2, e2), this.near = n2, this.far = i2, this.camera = null, this.layers = new gr(), this.params = { Mesh: {}, Line: { threshold: 1 }, LOD: {}, Points: { threshold: 1 }, Sprite: {} };
  }
  set(t2, e2) {
    this.ray.set(t2, e2);
  }
  setFromCamera(t2, e2) {
    e2.isPerspectiveCamera ? (this.ray.origin.setFromMatrixPosition(e2.matrixWorld), this.ray.direction.set(t2.x, t2.y, 0.5).unproject(e2).sub(this.ray.origin).normalize(), this.camera = e2) : e2.isOrthographicCamera ? (this.ray.origin.set(t2.x, t2.y, (e2.near + e2.far) / (e2.near - e2.far)).unproject(e2), this.ray.direction.set(0, 0, -1).transformDirection(e2.matrixWorld), this.camera = e2) : console.error("THREE.Raycaster: Unsupported camera type: " + e2.type);
  }
  setFromXRController(t2) {
    return dm.identity().extractRotation(t2.matrixWorld), this.ray.origin.setFromMatrixPosition(t2.matrixWorld), this.ray.direction.set(0, 0, -1).applyMatrix4(dm), this;
  }
  intersectObject(t2, e2 = true, n2 = []) {
    return fm(t2, this, n2, e2), n2.sort(mm), n2;
  }
  intersectObjects(t2, e2 = true, n2 = []) {
    for (let i2 = 0, r2 = t2.length; i2 < r2; i2++) fm(t2[i2], this, n2, e2);
    return n2.sort(mm), n2;
  }
};
function mm(t2, e2) {
  return t2.distance - e2.distance;
}
function fm(t2, e2, n2, i2) {
  let r2 = true;
  if (t2.layers.test(e2.layers)) {
    false === t2.raycast(e2, n2) && (r2 = false);
  }
  if (true === r2 && true === i2) {
    const i3 = t2.children;
    for (let t3 = 0, r3 = i3.length; t3 < r3; t3++) fm(i3[t3], e2, n2, true);
  }
}
var gm = class {
  constructor(t2 = 1, e2 = 0, n2 = 0) {
    return this.radius = t2, this.phi = e2, this.theta = n2, this;
  }
  set(t2, e2, n2) {
    return this.radius = t2, this.phi = e2, this.theta = n2, this;
  }
  copy(t2) {
    return this.radius = t2.radius, this.phi = t2.phi, this.theta = t2.theta, this;
  }
  makeSafe() {
    const t2 = 1e-6;
    return this.phi = Math.max(t2, Math.min(Math.PI - t2, this.phi)), this;
  }
  setFromVector3(t2) {
    return this.setFromCartesianCoords(t2.x, t2.y, t2.z);
  }
  setFromCartesianCoords(t2, e2, n2) {
    return this.radius = Math.sqrt(t2 * t2 + e2 * e2 + n2 * n2), 0 === this.radius ? (this.theta = 0, this.phi = 0) : (this.theta = Math.atan2(t2, n2), this.phi = Math.acos(Wn(e2 / this.radius, -1, 1))), this;
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var vm = class {
  constructor(t2 = 1, e2 = 0, n2 = 0) {
    return this.radius = t2, this.theta = e2, this.y = n2, this;
  }
  set(t2, e2, n2) {
    return this.radius = t2, this.theta = e2, this.y = n2, this;
  }
  copy(t2) {
    return this.radius = t2.radius, this.theta = t2.theta, this.y = t2.y, this;
  }
  setFromVector3(t2) {
    return this.setFromCartesianCoords(t2.x, t2.y, t2.z);
  }
  setFromCartesianCoords(t2, e2, n2) {
    return this.radius = Math.sqrt(t2 * t2 + n2 * n2), this.theta = Math.atan2(t2, n2), this.y = e2, this;
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var _m = class __m {
  constructor(t2, e2, n2, i2) {
    __m.prototype.isMatrix2 = true, this.elements = [1, 0, 0, 1], void 0 !== t2 && this.set(t2, e2, n2, i2);
  }
  identity() {
    return this.set(1, 0, 0, 1), this;
  }
  fromArray(t2, e2 = 0) {
    for (let n2 = 0; n2 < 4; n2++) this.elements[n2] = t2[n2 + e2];
    return this;
  }
  set(t2, e2, n2, i2) {
    const r2 = this.elements;
    return r2[0] = t2, r2[2] = e2, r2[1] = n2, r2[3] = i2, this;
  }
};
var xm = new Jn();
var ym = class {
  constructor(t2 = new Jn(1 / 0, 1 / 0), e2 = new Jn(-1 / 0, -1 / 0)) {
    this.isBox2 = true, this.min = t2, this.max = e2;
  }
  set(t2, e2) {
    return this.min.copy(t2), this.max.copy(e2), this;
  }
  setFromPoints(t2) {
    this.makeEmpty();
    for (let e2 = 0, n2 = t2.length; e2 < n2; e2++) this.expandByPoint(t2[e2]);
    return this;
  }
  setFromCenterAndSize(t2, e2) {
    const n2 = xm.copy(e2).multiplyScalar(0.5);
    return this.min.copy(t2).sub(n2), this.max.copy(t2).add(n2), this;
  }
  clone() {
    return new this.constructor().copy(this);
  }
  copy(t2) {
    return this.min.copy(t2.min), this.max.copy(t2.max), this;
  }
  makeEmpty() {
    return this.min.x = this.min.y = 1 / 0, this.max.x = this.max.y = -1 / 0, this;
  }
  isEmpty() {
    return this.max.x < this.min.x || this.max.y < this.min.y;
  }
  getCenter(t2) {
    return this.isEmpty() ? t2.set(0, 0) : t2.addVectors(this.min, this.max).multiplyScalar(0.5);
  }
  getSize(t2) {
    return this.isEmpty() ? t2.set(0, 0) : t2.subVectors(this.max, this.min);
  }
  expandByPoint(t2) {
    return this.min.min(t2), this.max.max(t2), this;
  }
  expandByVector(t2) {
    return this.min.sub(t2), this.max.add(t2), this;
  }
  expandByScalar(t2) {
    return this.min.addScalar(-t2), this.max.addScalar(t2), this;
  }
  containsPoint(t2) {
    return t2.x >= this.min.x && t2.x <= this.max.x && t2.y >= this.min.y && t2.y <= this.max.y;
  }
  containsBox(t2) {
    return this.min.x <= t2.min.x && t2.max.x <= this.max.x && this.min.y <= t2.min.y && t2.max.y <= this.max.y;
  }
  getParameter(t2, e2) {
    return e2.set((t2.x - this.min.x) / (this.max.x - this.min.x), (t2.y - this.min.y) / (this.max.y - this.min.y));
  }
  intersectsBox(t2) {
    return t2.max.x >= this.min.x && t2.min.x <= this.max.x && t2.max.y >= this.min.y && t2.min.y <= this.max.y;
  }
  clampPoint(t2, e2) {
    return e2.copy(t2).clamp(this.min, this.max);
  }
  distanceToPoint(t2) {
    return this.clampPoint(t2, xm).distanceTo(t2);
  }
  intersect(t2) {
    return this.min.max(t2.min), this.max.min(t2.max), this.isEmpty() && this.makeEmpty(), this;
  }
  union(t2) {
    return this.min.min(t2.min), this.max.max(t2.max), this;
  }
  translate(t2) {
    return this.min.add(t2), this.max.add(t2), this;
  }
  equals(t2) {
    return t2.min.equals(this.min) && t2.max.equals(this.max);
  }
};
var Mm = new Ci();
var Sm = new Ci();
var bm = class {
  constructor(t2 = new Ci(), e2 = new Ci()) {
    this.start = t2, this.end = e2;
  }
  set(t2, e2) {
    return this.start.copy(t2), this.end.copy(e2), this;
  }
  copy(t2) {
    return this.start.copy(t2.start), this.end.copy(t2.end), this;
  }
  getCenter(t2) {
    return t2.addVectors(this.start, this.end).multiplyScalar(0.5);
  }
  delta(t2) {
    return t2.subVectors(this.end, this.start);
  }
  distanceSq() {
    return this.start.distanceToSquared(this.end);
  }
  distance() {
    return this.start.distanceTo(this.end);
  }
  at(t2, e2) {
    return this.delta(e2).multiplyScalar(t2).add(this.start);
  }
  closestPointToPointParameter(t2, e2) {
    Mm.subVectors(t2, this.start), Sm.subVectors(this.end, this.start);
    const n2 = Sm.dot(Sm);
    let i2 = Sm.dot(Mm) / n2;
    return e2 && (i2 = Wn(i2, 0, 1)), i2;
  }
  closestPointToPoint(t2, e2, n2) {
    const i2 = this.closestPointToPointParameter(t2, e2);
    return this.delta(n2).multiplyScalar(i2).add(this.start);
  }
  applyMatrix4(t2) {
    return this.start.applyMatrix4(t2), this.end.applyMatrix4(t2), this;
  }
  equals(t2) {
    return t2.start.equals(this.start) && t2.end.equals(this.end);
  }
  clone() {
    return new this.constructor().copy(this);
  }
};
var Tm = new Ci();
var wm = class extends Lr {
  constructor(t2, e2) {
    super(), this.light = t2, this.matrixAutoUpdate = false, this.color = e2, this.type = "SpotLightHelper";
    const n2 = new Es(), i2 = [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, -1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, -1, 1];
    for (let t3 = 0, e3 = 1, n3 = 32; t3 < n3; t3++, e3++) {
      const r3 = t3 / n3 * Math.PI * 2, s2 = e3 / n3 * Math.PI * 2;
      i2.push(Math.cos(r3), Math.sin(r3), 1, Math.cos(s2), Math.sin(s2), 1);
    }
    n2.setAttribute("position", new _s(i2, 3));
    const r2 = new fh({ fog: false, toneMapped: false });
    this.cone = new Ah(n2, r2), this.add(this.cone), this.update();
  }
  dispose() {
    this.cone.geometry.dispose(), this.cone.material.dispose();
  }
  update() {
    this.light.updateWorldMatrix(true, false), this.light.target.updateWorldMatrix(true, false), this.parent ? (this.parent.updateWorldMatrix(true), this.matrix.copy(this.parent.matrixWorld).invert().multiply(this.light.matrixWorld)) : this.matrix.copy(this.light.matrixWorld), this.matrixWorld.copy(this.light.matrixWorld);
    const t2 = this.light.distance ? this.light.distance : 1e3, e2 = t2 * Math.tan(this.light.angle);
    this.cone.scale.set(e2, e2, t2), Tm.setFromMatrixPosition(this.light.target.matrixWorld), this.cone.lookAt(Tm), void 0 !== this.color ? this.cone.material.color.set(this.color) : this.cone.material.color.copy(this.light.color);
  }
};
var Em = new Ci();
var Am = new sr();
var Rm = new sr();
var Cm = class extends Ah {
  constructor(t2) {
    const e2 = Im(t2), n2 = new Es(), i2 = [], r2 = [], s2 = new Kr(0, 0, 1), a2 = new Kr(0, 1, 0);
    for (let t3 = 0; t3 < e2.length; t3++) {
      const n3 = e2[t3];
      n3.parent && n3.parent.isBone && (i2.push(0, 0, 0), i2.push(0, 0, 0), r2.push(s2.r, s2.g, s2.b), r2.push(a2.r, a2.g, a2.b));
    }
    n2.setAttribute("position", new _s(i2, 3)), n2.setAttribute("color", new _s(r2, 3));
    super(n2, new fh({ vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false, transparent: true })), this.isSkeletonHelper = true, this.type = "SkeletonHelper", this.root = t2, this.bones = e2, this.matrix = t2.matrixWorld, this.matrixAutoUpdate = false;
  }
  updateMatrixWorld(t2) {
    const e2 = this.bones, n2 = this.geometry, i2 = n2.getAttribute("position");
    Rm.copy(this.root.matrixWorld).invert();
    for (let t3 = 0, n3 = 0; t3 < e2.length; t3++) {
      const r2 = e2[t3];
      r2.parent && r2.parent.isBone && (Am.multiplyMatrices(Rm, r2.matrixWorld), Em.setFromMatrixPosition(Am), i2.setXYZ(n3, Em.x, Em.y, Em.z), Am.multiplyMatrices(Rm, r2.parent.matrixWorld), Em.setFromMatrixPosition(Am), i2.setXYZ(n3 + 1, Em.x, Em.y, Em.z), n3 += 2);
    }
    n2.getAttribute("position").needsUpdate = true, super.updateMatrixWorld(t2);
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
function Im(t2) {
  const e2 = [];
  true === t2.isBone && e2.push(t2);
  for (let n2 = 0; n2 < t2.children.length; n2++) e2.push.apply(e2, Im(t2.children[n2]));
  return e2;
}
var Pm = class extends Bs {
  constructor(t2, e2, n2) {
    super(new id(e2, 4, 2), new es({ wireframe: true, fog: false, toneMapped: false })), this.light = t2, this.color = n2, this.type = "PointLightHelper", this.matrix = this.light.matrixWorld, this.matrixAutoUpdate = false, this.update();
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
  update() {
    this.light.updateWorldMatrix(true, false), void 0 !== this.color ? this.material.color.set(this.color) : this.material.color.copy(this.light.color);
  }
};
var Lm = new Ci();
var Um = new Kr();
var Dm = new Kr();
var Nm = class extends Lr {
  constructor(t2, e2, n2) {
    super(), this.light = t2, this.matrix = t2.matrixWorld, this.matrixAutoUpdate = false, this.color = n2, this.type = "HemisphereLightHelper";
    const i2 = new td(e2);
    i2.rotateY(0.5 * Math.PI), this.material = new es({ wireframe: true, fog: false, toneMapped: false }), void 0 === this.color && (this.material.vertexColors = true);
    const r2 = i2.getAttribute("position"), s2 = new Float32Array(3 * r2.count);
    i2.setAttribute("color", new cs(s2, 3)), this.add(new Bs(i2, this.material)), this.update();
  }
  dispose() {
    this.children[0].geometry.dispose(), this.children[0].material.dispose();
  }
  update() {
    const t2 = this.children[0];
    if (void 0 !== this.color) this.material.color.set(this.color);
    else {
      const e2 = t2.geometry.getAttribute("color");
      Um.copy(this.light.color), Dm.copy(this.light.groundColor);
      for (let t3 = 0, n2 = e2.count; t3 < n2; t3++) {
        const i2 = t3 < n2 / 2 ? Um : Dm;
        e2.setXYZ(t3, i2.r, i2.g, i2.b);
      }
      e2.needsUpdate = true;
    }
    this.light.updateWorldMatrix(true, false), t2.lookAt(Lm.setFromMatrixPosition(this.light.matrixWorld).negate());
  }
};
var Om = class extends Ah {
  constructor(t2 = 10, e2 = 10, n2 = 4473924, i2 = 8947848) {
    n2 = new Kr(n2), i2 = new Kr(i2);
    const r2 = e2 / 2, s2 = t2 / e2, a2 = t2 / 2, o2 = [], l2 = [];
    for (let t3 = 0, c3 = 0, h2 = -a2; t3 <= e2; t3++, h2 += s2) {
      o2.push(-a2, 0, h2, a2, 0, h2), o2.push(h2, 0, -a2, h2, 0, a2);
      const e3 = t3 === r2 ? n2 : i2;
      e3.toArray(l2, c3), c3 += 3, e3.toArray(l2, c3), c3 += 3, e3.toArray(l2, c3), c3 += 3, e3.toArray(l2, c3), c3 += 3;
    }
    const c2 = new Es();
    c2.setAttribute("position", new _s(o2, 3)), c2.setAttribute("color", new _s(l2, 3));
    super(c2, new fh({ vertexColors: true, toneMapped: false })), this.type = "GridHelper";
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
var Fm = class extends Ah {
  constructor(t2 = 10, e2 = 16, n2 = 8, i2 = 64, r2 = 4473924, s2 = 8947848) {
    r2 = new Kr(r2), s2 = new Kr(s2);
    const a2 = [], o2 = [];
    if (e2 > 1) for (let n3 = 0; n3 < e2; n3++) {
      const i3 = n3 / e2 * (2 * Math.PI), l3 = Math.sin(i3) * t2, c2 = Math.cos(i3) * t2;
      a2.push(0, 0, 0), a2.push(l3, 0, c2);
      const h2 = 1 & n3 ? r2 : s2;
      o2.push(h2.r, h2.g, h2.b), o2.push(h2.r, h2.g, h2.b);
    }
    for (let e3 = 0; e3 < n2; e3++) {
      const l3 = 1 & e3 ? r2 : s2, c2 = t2 - t2 / n2 * e3;
      for (let t3 = 0; t3 < i2; t3++) {
        let e4 = t3 / i2 * (2 * Math.PI), n3 = Math.sin(e4) * c2, r3 = Math.cos(e4) * c2;
        a2.push(n3, 0, r3), o2.push(l3.r, l3.g, l3.b), e4 = (t3 + 1) / i2 * (2 * Math.PI), n3 = Math.sin(e4) * c2, r3 = Math.cos(e4) * c2, a2.push(n3, 0, r3), o2.push(l3.r, l3.g, l3.b);
      }
    }
    const l2 = new Es();
    l2.setAttribute("position", new _s(a2, 3)), l2.setAttribute("color", new _s(o2, 3));
    super(l2, new fh({ vertexColors: true, toneMapped: false })), this.type = "PolarGridHelper";
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
var Bm = new Ci();
var zm = new Ci();
var km = new Ci();
var Vm = class extends Lr {
  constructor(t2, e2, n2) {
    super(), this.light = t2, this.matrix = t2.matrixWorld, this.matrixAutoUpdate = false, this.color = n2, this.type = "DirectionalLightHelper", void 0 === e2 && (e2 = 1);
    let i2 = new Es();
    i2.setAttribute("position", new _s([-e2, e2, 0, e2, e2, 0, e2, -e2, 0, -e2, -e2, 0, -e2, e2, 0], 3));
    const r2 = new fh({ fog: false, toneMapped: false });
    this.lightPlane = new bh(i2, r2), this.add(this.lightPlane), i2 = new Es(), i2.setAttribute("position", new _s([0, 0, 0, 0, 0, 1], 3)), this.targetLine = new bh(i2, r2), this.add(this.targetLine), this.update();
  }
  dispose() {
    this.lightPlane.geometry.dispose(), this.lightPlane.material.dispose(), this.targetLine.geometry.dispose(), this.targetLine.material.dispose();
  }
  update() {
    this.light.updateWorldMatrix(true, false), this.light.target.updateWorldMatrix(true, false), Bm.setFromMatrixPosition(this.light.matrixWorld), zm.setFromMatrixPosition(this.light.target.matrixWorld), km.subVectors(zm, Bm), this.lightPlane.lookAt(zm), void 0 !== this.color ? (this.lightPlane.material.color.set(this.color), this.targetLine.material.color.set(this.color)) : (this.lightPlane.material.color.copy(this.light.color), this.targetLine.material.color.copy(this.light.color)), this.targetLine.lookAt(zm), this.targetLine.scale.z = km.length();
  }
};
var Hm = new Ci();
var Gm = new js();
var Wm = class extends Ah {
  constructor(t2) {
    const e2 = new Es(), n2 = new fh({ color: 16777215, vertexColors: true, toneMapped: false }), i2 = [], r2 = [], s2 = {};
    function a2(t3, e3) {
      o2(t3), o2(e3);
    }
    function o2(t3) {
      i2.push(0, 0, 0), r2.push(0, 0, 0), void 0 === s2[t3] && (s2[t3] = []), s2[t3].push(i2.length / 3 - 1);
    }
    a2("n1", "n2"), a2("n2", "n4"), a2("n4", "n3"), a2("n3", "n1"), a2("f1", "f2"), a2("f2", "f4"), a2("f4", "f3"), a2("f3", "f1"), a2("n1", "f1"), a2("n2", "f2"), a2("n3", "f3"), a2("n4", "f4"), a2("p", "n1"), a2("p", "n2"), a2("p", "n3"), a2("p", "n4"), a2("u1", "u2"), a2("u2", "u3"), a2("u3", "u1"), a2("c", "t"), a2("p", "c"), a2("cn1", "cn2"), a2("cn3", "cn4"), a2("cf1", "cf2"), a2("cf3", "cf4"), e2.setAttribute("position", new _s(i2, 3)), e2.setAttribute("color", new _s(r2, 3)), super(e2, n2), this.type = "CameraHelper", this.camera = t2, this.camera.updateProjectionMatrix && this.camera.updateProjectionMatrix(), this.matrix = t2.matrixWorld, this.matrixAutoUpdate = false, this.pointMap = s2, this.update();
    const l2 = new Kr(16755200), c2 = new Kr(16711680), h2 = new Kr(43775), u2 = new Kr(16777215), d2 = new Kr(3355443);
    this.setColors(l2, c2, h2, u2, d2);
  }
  setColors(t2, e2, n2, i2, r2) {
    const s2 = this.geometry.getAttribute("color");
    s2.setXYZ(0, t2.r, t2.g, t2.b), s2.setXYZ(1, t2.r, t2.g, t2.b), s2.setXYZ(2, t2.r, t2.g, t2.b), s2.setXYZ(3, t2.r, t2.g, t2.b), s2.setXYZ(4, t2.r, t2.g, t2.b), s2.setXYZ(5, t2.r, t2.g, t2.b), s2.setXYZ(6, t2.r, t2.g, t2.b), s2.setXYZ(7, t2.r, t2.g, t2.b), s2.setXYZ(8, t2.r, t2.g, t2.b), s2.setXYZ(9, t2.r, t2.g, t2.b), s2.setXYZ(10, t2.r, t2.g, t2.b), s2.setXYZ(11, t2.r, t2.g, t2.b), s2.setXYZ(12, t2.r, t2.g, t2.b), s2.setXYZ(13, t2.r, t2.g, t2.b), s2.setXYZ(14, t2.r, t2.g, t2.b), s2.setXYZ(15, t2.r, t2.g, t2.b), s2.setXYZ(16, t2.r, t2.g, t2.b), s2.setXYZ(17, t2.r, t2.g, t2.b), s2.setXYZ(18, t2.r, t2.g, t2.b), s2.setXYZ(19, t2.r, t2.g, t2.b), s2.setXYZ(20, t2.r, t2.g, t2.b), s2.setXYZ(21, t2.r, t2.g, t2.b), s2.setXYZ(22, t2.r, t2.g, t2.b), s2.setXYZ(23, t2.r, t2.g, t2.b), s2.setXYZ(24, e2.r, e2.g, e2.b), s2.setXYZ(25, e2.r, e2.g, e2.b), s2.setXYZ(26, e2.r, e2.g, e2.b), s2.setXYZ(27, e2.r, e2.g, e2.b), s2.setXYZ(28, e2.r, e2.g, e2.b), s2.setXYZ(29, e2.r, e2.g, e2.b), s2.setXYZ(30, e2.r, e2.g, e2.b), s2.setXYZ(31, e2.r, e2.g, e2.b), s2.setXYZ(32, n2.r, n2.g, n2.b), s2.setXYZ(33, n2.r, n2.g, n2.b), s2.setXYZ(34, n2.r, n2.g, n2.b), s2.setXYZ(35, n2.r, n2.g, n2.b), s2.setXYZ(36, n2.r, n2.g, n2.b), s2.setXYZ(37, n2.r, n2.g, n2.b), s2.setXYZ(38, i2.r, i2.g, i2.b), s2.setXYZ(39, i2.r, i2.g, i2.b), s2.setXYZ(40, r2.r, r2.g, r2.b), s2.setXYZ(41, r2.r, r2.g, r2.b), s2.setXYZ(42, r2.r, r2.g, r2.b), s2.setXYZ(43, r2.r, r2.g, r2.b), s2.setXYZ(44, r2.r, r2.g, r2.b), s2.setXYZ(45, r2.r, r2.g, r2.b), s2.setXYZ(46, r2.r, r2.g, r2.b), s2.setXYZ(47, r2.r, r2.g, r2.b), s2.setXYZ(48, r2.r, r2.g, r2.b), s2.setXYZ(49, r2.r, r2.g, r2.b), s2.needsUpdate = true;
  }
  update() {
    const t2 = this.geometry, e2 = this.pointMap;
    Gm.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse), Xm("c", e2, t2, Gm, 0, 0, -1), Xm("t", e2, t2, Gm, 0, 0, 1), Xm("n1", e2, t2, Gm, -1, -1, -1), Xm("n2", e2, t2, Gm, 1, -1, -1), Xm("n3", e2, t2, Gm, -1, 1, -1), Xm("n4", e2, t2, Gm, 1, 1, -1), Xm("f1", e2, t2, Gm, -1, -1, 1), Xm("f2", e2, t2, Gm, 1, -1, 1), Xm("f3", e2, t2, Gm, -1, 1, 1), Xm("f4", e2, t2, Gm, 1, 1, 1), Xm("u1", e2, t2, Gm, 0.7, 1.1, -1), Xm("u2", e2, t2, Gm, -0.7, 1.1, -1), Xm("u3", e2, t2, Gm, 0, 2, -1), Xm("cf1", e2, t2, Gm, -1, 0, 1), Xm("cf2", e2, t2, Gm, 1, 0, 1), Xm("cf3", e2, t2, Gm, 0, -1, 1), Xm("cf4", e2, t2, Gm, 0, 1, 1), Xm("cn1", e2, t2, Gm, -1, 0, -1), Xm("cn2", e2, t2, Gm, 1, 0, -1), Xm("cn3", e2, t2, Gm, 0, -1, -1), Xm("cn4", e2, t2, Gm, 0, 1, -1), t2.getAttribute("position").needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
function Xm(t2, e2, n2, i2, r2, s2, a2) {
  Hm.set(r2, s2, a2).unproject(i2);
  const o2 = e2[t2];
  if (void 0 !== o2) {
    const t3 = n2.getAttribute("position");
    for (let e3 = 0, n3 = o2.length; e3 < n3; e3++) t3.setXYZ(o2[e3], Hm.x, Hm.y, Hm.z);
  }
}
var jm = new Li();
var qm = class extends Ah {
  constructor(t2, e2 = 16776960) {
    const n2 = new Uint16Array([0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]), i2 = new Float32Array(24), r2 = new Es();
    r2.setIndex(new cs(n2, 1)), r2.setAttribute("position", new cs(i2, 3)), super(r2, new fh({ color: e2, toneMapped: false })), this.object = t2, this.type = "BoxHelper", this.matrixAutoUpdate = false, this.update();
  }
  update(t2) {
    if (void 0 !== t2 && console.warn("THREE.BoxHelper: .update() has no longer arguments."), void 0 !== this.object && jm.setFromObject(this.object), jm.isEmpty()) return;
    const e2 = jm.min, n2 = jm.max, i2 = this.geometry.attributes.position, r2 = i2.array;
    r2[0] = n2.x, r2[1] = n2.y, r2[2] = n2.z, r2[3] = e2.x, r2[4] = n2.y, r2[5] = n2.z, r2[6] = e2.x, r2[7] = e2.y, r2[8] = n2.z, r2[9] = n2.x, r2[10] = e2.y, r2[11] = n2.z, r2[12] = n2.x, r2[13] = n2.y, r2[14] = e2.z, r2[15] = e2.x, r2[16] = n2.y, r2[17] = e2.z, r2[18] = e2.x, r2[19] = e2.y, r2[20] = e2.z, r2[21] = n2.x, r2[22] = e2.y, r2[23] = e2.z, i2.needsUpdate = true, this.geometry.computeBoundingSphere();
  }
  setFromObject(t2) {
    return this.object = t2, this.update(), this;
  }
  copy(t2, e2) {
    return super.copy(t2, e2), this.object = t2.object, this;
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
var Ym = class extends Ah {
  constructor(t2, e2 = 16776960) {
    const n2 = new Uint16Array([0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]), i2 = new Es();
    i2.setIndex(new cs(n2, 1)), i2.setAttribute("position", new _s([1, 1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1, -1, -1, 1, -1, -1, -1, -1, 1, -1, -1], 3)), super(i2, new fh({ color: e2, toneMapped: false })), this.box = t2, this.type = "Box3Helper", this.geometry.computeBoundingSphere();
  }
  updateMatrixWorld(t2) {
    const e2 = this.box;
    e2.isEmpty() || (e2.getCenter(this.position), e2.getSize(this.scale), this.scale.multiplyScalar(0.5), super.updateMatrixWorld(t2));
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
var Zm = class extends bh {
  constructor(t2, e2 = 1, n2 = 16776960) {
    const i2 = n2, r2 = new Es();
    r2.setAttribute("position", new _s([1, -1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0, 1, 1, 0], 3)), r2.computeBoundingSphere(), super(r2, new fh({ color: i2, toneMapped: false })), this.type = "PlaneHelper", this.plane = t2, this.size = e2;
    const s2 = new Es();
    s2.setAttribute("position", new _s([1, 1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, -1, -1, 0, 1, -1, 0], 3)), s2.computeBoundingSphere(), this.add(new Bs(s2, new es({ color: i2, opacity: 0.2, transparent: true, depthWrite: false, toneMapped: false })));
  }
  updateMatrixWorld(t2) {
    this.position.set(0, 0, 0), this.scale.set(0.5 * this.size, 0.5 * this.size, 1), this.lookAt(this.plane.normal), this.translateZ(-this.plane.constant), super.updateMatrixWorld(t2);
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose(), this.children[0].geometry.dispose(), this.children[0].material.dispose();
  }
};
var Jm = new Ci();
var Km;
var $m;
var Qm = class extends Lr {
  constructor(t2 = new Ci(0, 0, 1), e2 = new Ci(0, 0, 0), n2 = 1, i2 = 16776960, r2 = 0.2 * n2, s2 = 0.2 * r2) {
    super(), this.type = "ArrowHelper", void 0 === Km && (Km = new Es(), Km.setAttribute("position", new _s([0, 0, 0, 0, 1, 0], 3)), $m = new pu(0, 0.5, 1, 5, 1), $m.translate(0, -0.5, 0)), this.position.copy(e2), this.line = new bh(Km, new fh({ color: i2, toneMapped: false })), this.line.matrixAutoUpdate = false, this.add(this.line), this.cone = new Bs($m, new es({ color: i2, toneMapped: false })), this.cone.matrixAutoUpdate = false, this.add(this.cone), this.setDirection(t2), this.setLength(n2, r2, s2);
  }
  setDirection(t2) {
    if (t2.y > 0.99999) this.quaternion.set(0, 0, 0, 1);
    else if (t2.y < -0.99999) this.quaternion.set(1, 0, 0, 0);
    else {
      Jm.set(t2.z, 0, -t2.x).normalize();
      const e2 = Math.acos(t2.y);
      this.quaternion.setFromAxisAngle(Jm, e2);
    }
  }
  setLength(t2, e2 = 0.2 * t2, n2 = 0.2 * e2) {
    this.line.scale.set(1, Math.max(1e-4, t2 - e2), 1), this.line.updateMatrix(), this.cone.scale.set(n2, e2, n2), this.cone.position.y = t2, this.cone.updateMatrix();
  }
  setColor(t2) {
    this.line.material.color.set(t2), this.cone.material.color.set(t2);
  }
  copy(t2) {
    return super.copy(t2, false), this.line.copy(t2.line), this.cone.copy(t2.cone), this;
  }
  dispose() {
    this.line.geometry.dispose(), this.line.material.dispose(), this.cone.geometry.dispose(), this.cone.material.dispose();
  }
};
var tf = class extends Ah {
  constructor(t2 = 1) {
    const e2 = [0, 0, 0, t2, 0, 0, 0, 0, 0, 0, t2, 0, 0, 0, 0, 0, 0, t2], n2 = new Es();
    n2.setAttribute("position", new _s(e2, 3)), n2.setAttribute("color", new _s([1, 0, 0, 1, 0.6, 0, 0, 1, 0, 0.6, 1, 0, 0, 0, 1, 0, 0.6, 1], 3));
    super(n2, new fh({ vertexColors: true, toneMapped: false })), this.type = "AxesHelper";
  }
  setColors(t2, e2, n2) {
    const i2 = new Kr(), r2 = this.geometry.attributes.color.array;
    return i2.set(t2), i2.toArray(r2, 0), i2.toArray(r2, 3), i2.set(e2), i2.toArray(r2, 6), i2.toArray(r2, 9), i2.set(n2), i2.toArray(r2, 12), i2.toArray(r2, 15), this.geometry.attributes.color.needsUpdate = true, this;
  }
  dispose() {
    this.geometry.dispose(), this.material.dispose();
  }
};
var ef = class {
  constructor() {
    this.type = "ShapePath", this.color = new Kr(), this.subPaths = [], this.currentPath = null;
  }
  moveTo(t2, e2) {
    return this.currentPath = new cu(), this.subPaths.push(this.currentPath), this.currentPath.moveTo(t2, e2), this;
  }
  lineTo(t2, e2) {
    return this.currentPath.lineTo(t2, e2), this;
  }
  quadraticCurveTo(t2, e2, n2, i2) {
    return this.currentPath.quadraticCurveTo(t2, e2, n2, i2), this;
  }
  bezierCurveTo(t2, e2, n2, i2, r2, s2) {
    return this.currentPath.bezierCurveTo(t2, e2, n2, i2, r2, s2), this;
  }
  splineThru(t2) {
    return this.currentPath.splineThru(t2), this;
  }
  toShapes(t2) {
    function e2(t3, e3) {
      const n3 = e3.length;
      let i3 = false;
      for (let r3 = n3 - 1, s3 = 0; s3 < n3; r3 = s3++) {
        let n4 = e3[r3], a3 = e3[s3], o3 = a3.x - n4.x, l3 = a3.y - n4.y;
        if (Math.abs(l3) > Number.EPSILON) {
          if (l3 < 0 && (n4 = e3[s3], o3 = -o3, a3 = e3[r3], l3 = -l3), t3.y < n4.y || t3.y > a3.y) continue;
          if (t3.y === n4.y) {
            if (t3.x === n4.x) return true;
          } else {
            const e4 = l3 * (t3.x - n4.x) - o3 * (t3.y - n4.y);
            if (0 === e4) return true;
            if (e4 < 0) continue;
            i3 = !i3;
          }
        } else {
          if (t3.y !== n4.y) continue;
          if (a3.x <= t3.x && t3.x <= n4.x || n4.x <= t3.x && t3.x <= a3.x) return true;
        }
      }
      return i3;
    }
    const n2 = Yu.isClockWise, i2 = this.subPaths;
    if (0 === i2.length) return [];
    let r2, s2, a2;
    const o2 = [];
    if (1 === i2.length) return s2 = i2[0], a2 = new Su(), a2.curves = s2.curves, o2.push(a2), o2;
    let l2 = !n2(i2[0].getPoints());
    l2 = t2 ? !l2 : l2;
    const c2 = [], h2 = [];
    let u2, d2, p2 = [], m2 = 0;
    h2[m2] = void 0, p2[m2] = [];
    for (let e3 = 0, a3 = i2.length; e3 < a3; e3++) s2 = i2[e3], u2 = s2.getPoints(), r2 = n2(u2), r2 = t2 ? !r2 : r2, r2 ? (!l2 && h2[m2] && m2++, h2[m2] = { s: new Su(), p: u2 }, h2[m2].s.curves = s2.curves, l2 && m2++, p2[m2] = []) : p2[m2].push({ h: s2, p: u2[0] });
    if (!h2[0]) return function(t3) {
      const e3 = [];
      for (let n3 = 0, i3 = t3.length; n3 < i3; n3++) {
        const i4 = t3[n3], r3 = new Su();
        r3.curves = i4.curves, e3.push(r3);
      }
      return e3;
    }(i2);
    if (h2.length > 1) {
      let t3 = false, n3 = 0;
      for (let t4 = 0, e3 = h2.length; t4 < e3; t4++) c2[t4] = [];
      for (let i3 = 0, r3 = h2.length; i3 < r3; i3++) {
        const r4 = p2[i3];
        for (let s3 = 0; s3 < r4.length; s3++) {
          const a3 = r4[s3];
          let o3 = true;
          for (let r5 = 0; r5 < h2.length; r5++) e2(a3.p, h2[r5].p) && (i3 !== r5 && n3++, o3 ? (o3 = false, c2[r5].push(a3)) : t3 = true);
          o3 && c2[i3].push(a3);
        }
      }
      n3 > 0 && false === t3 && (p2 = c2);
    }
    for (let t3 = 0, e3 = h2.length; t3 < e3; t3++) {
      a2 = h2[t3].s, o2.push(a2), d2 = p2[t3];
      for (let t4 = 0, e4 = d2.length; t4 < e4; t4++) a2.holes.push(d2[t4].h);
    }
    return o2;
  }
};
var nf = class extends Bn {
  constructor(t2, e2 = null) {
    super(), this.object = t2, this.domElement = e2, this.enabled = true, this.state = -1, this.keys = {}, this.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: null }, this.touches = { ONE: null, TWO: null };
  }
  connect() {
  }
  disconnect() {
  }
  dispose() {
  }
  update() {
  }
};
var rf = class extends bi {
  constructor(t2 = 1, e2 = 1, n2 = 1, i2 = {}) {
    console.warn('THREE.WebGLMultipleRenderTargets has been deprecated and will be removed in r172. Use THREE.WebGLRenderTarget and set the "count" parameter to enable MRT.'), super(t2, e2, { ...i2, count: n2 }), this.isWebGLMultipleRenderTargets = true;
  }
  get texture() {
    return this.textures;
  }
};
"undefined" != typeof __THREE_DEVTOOLS__ && __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register", { detail: { revision: t } })), "undefined" != typeof window && (window.__THREE__ ? console.warn("WARNING: Multiple instances of Three.js being imported.") : window.__THREE__ = t);

// tmp/tracear-build/dist/three.js
var TracearThree = class {
  constructor(tracker, opts = {}) {
    this.anchors = /* @__PURE__ */ new Map();
    this.tracker = tracker;
    this.near = opts.near ?? 0.01;
    this.far = opts.far ?? 100;
    this.camera = new Js();
    this.camera.matrixAutoUpdate = false;
    tracker.on("targetFound", ({ index }) => {
      const a2 = this.anchors.get(index);
      if (a2)
        a2.visible = true;
    });
    tracker.on("targetLost", ({ index }) => {
      const a2 = this.anchors.get(index);
      if (a2)
        a2.visible = false;
    });
  }
  /** Group that follows target `index`; add it to your scene once. */
  anchor(index) {
    let g2 = this.anchors.get(index);
    if (!g2) {
      g2 = new jl();
      g2.matrixAutoUpdate = false;
      g2.visible = false;
      this.anchors.set(index, g2);
    }
    return g2;
  }
  /** Call once per render frame (before renderer.render). */
  update(timeMs = performance.now()) {
    const intr = this.tracker.intrinsics();
    if (intr)
      this.setProjection(intr);
    for (const [index, g2] of this.anchors) {
      const m2 = this.tracker.poseAt(index, timeMs);
      if (!m2)
        continue;
      const e2 = g2.matrix.elements;
      for (let c2 = 0; c2 < 4; c2++) {
        e2[c2 * 4] = m2[c2 * 4];
        e2[c2 * 4 + 1] = -m2[c2 * 4 + 1];
        e2[c2 * 4 + 2] = -m2[c2 * 4 + 2];
        e2[c2 * 4 + 3] = m2[c2 * 4 + 3];
      }
      g2.matrixWorldNeedsUpdate = true;
    }
  }
  setProjection(intr) {
    const { fx, fy, cx, cy, width: w2, height: h2 } = intr;
    const n2 = this.near;
    const f2 = this.far;
    const p2 = this.camera.projectionMatrix.elements;
    p2.fill(0);
    p2[0] = 2 * fx / w2;
    p2[5] = 2 * fy / h2;
    p2[8] = 1 - 2 * cx / w2;
    p2[9] = 2 * cy / h2 - 1;
    p2[10] = -(f2 + n2) / (f2 - n2);
    p2[11] = -1;
    p2[14] = -2 * f2 * n2 / (f2 - n2);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
};
export {
  three_module_min_exports as THREE,
  Tracear,
  TracearThree
};
/**
 * @license
 * Copyright 2010-2024 Three.js Authors
 * SPDX-License-Identifier: MIT
 */
