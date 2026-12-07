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
function quatSlerp(a, b, t) {
  let [bx, by, bz, bw] = b;
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  if (dot > 0.9995) {
    const x = a[0] + (bx - a[0]) * t;
    const y = a[1] + (by - a[1]) * t;
    const z = a[2] + (bz - a[2]) * t;
    const w = a[3] + (bw - a[3]) * t;
    const n = Math.hypot(x, y, z, w) || 1;
    return [x / n, y / n, z / n, w / n];
  }
  const theta = Math.acos(dot);
  const s = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / s;
  const wb = Math.sin(t * theta) / s;
  return [a[0] * wa + bx * wb, a[1] * wa + by * wb, a[2] * wa + bz * wb, a[3] * wa + bw * wb];
}
function quatAngle(a, b) {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return 2 * Math.acos(Math.min(1, dot));
}
function mat4FromPose(q, t, out) {
  const m = out ?? new Float32Array(16);
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  m[0] = 1 - (yy + zz);
  m[1] = xy + wz;
  m[2] = xz - wy;
  m[3] = 0;
  m[4] = xy - wz;
  m[5] = 1 - (xx + zz);
  m[6] = yz + wx;
  m[7] = 0;
  m[8] = xz + wy;
  m[9] = yz - wx;
  m[10] = 1 - (xx + yy);
  m[11] = 0;
  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  m[15] = 1;
  return m;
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
    for (const t of config.targets) {
      if (typeof t === "string") {
        const res = await fetch(t);
        if (!res.ok)
          throw new Error(`tracear: failed to fetch target ${t} (${res.status})`);
        markers.push(await res.arrayBuffer());
      } else if (t instanceof Uint8Array) {
        markers.push(t.slice().buffer);
      } else {
        markers.push(t.slice(0));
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
      worker.onerror = (e) => reject(new Error(`tracear: worker failed to load: ${e.message}`));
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
    const vh = this.video.videoHeight;
    const scale = Math.min(1, this.config.maxProcessSize / Math.max(vw, vh));
    this.processW = Math.max(2, Math.round(vw * scale));
    this.processH = Math.max(2, Math.round(vh * scale));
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
    this.stream?.getTracks().forEach((t) => t.stop());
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
    const lp = this.lastPoses[index];
    if (!lp)
      return null;
    const { pose } = lp;
    const smoothstep = (x, lo, hi) => {
      const t = Math.min(Math.max((x - lo) / (hi - lo), 0), 1);
      return t * t * (3 - 2 * t);
    };
    const alphaSpeed = Math.max(smoothstep(lp.emaSpeed, 0.1, 0.5), smoothstep(lp.emaAngSpeed, 0.15, 0.8));
    const dp = [
      pose.rawPosition[0] - pose.position[0],
      pose.rawPosition[1] - pose.position[1],
      pose.rawPosition[2] - pose.position[2]
    ];
    const relPosErr = Math.hypot(dp[0], dp[1], dp[2]) / Math.max(Math.abs(pose.position[2]), 0.2);
    const rotErr = quatAngle(pose.quaternion, pose.rawQuaternion);
    const alpha = Math.max(alphaSpeed, smoothstep(relPosErr, 4e-3, 0.02));
    const alphaRot = Math.max(alphaSpeed * 0.5, smoothstep(rotErr, 0.025, 0.09));
    const basePos = [
      pose.position[0] + (pose.rawPosition[0] - pose.position[0]) * alpha,
      pose.position[1] + (pose.rawPosition[1] - pose.position[1]) * alpha,
      pose.position[2] + (pose.rawPosition[2] - pose.position[2]) * alpha
    ];
    const baseQ = quatSlerp(pose.quaternion, pose.rawQuaternion, alphaRot);
    const latency = Math.min(Math.max((timestamp - lp.timestamp) / 1e3, 0), 0.1);
    const v = pose.velocity.map((x) => Math.abs(x) < 0.01 ? 0 : x);
    const step = Math.hypot(v[0], v[1], v[2]) * latency;
    const posScale = step > 0.2 ? 0.2 / step : 1;
    const p = [
      basePos[0] + v[0] * latency * posScale,
      basePos[1] + v[1] * latency * posScale,
      basePos[2] + v[2] * latency * posScale
    ];
    const prevQ = this.renderQuats[index];
    const q = prevQ ? quatSlerp(prevQ, baseQ, 0.5) : baseQ;
    this.renderQuats[index] = q;
    return mat4FromPose(q, p);
  }
  /** Latest camera intrinsics estimate (null before the first result). */
  intrinsics() {
    if (!this.focalRatio || !this.lastProcessW)
      return null;
    const f = this.focalRatio * Math.max(this.lastProcessW, this.lastProcessH);
    return {
      fx: f,
      fy: f,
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
    const w = Math.max(2, Math.round(bmp.width * scale));
    const h = Math.max(2, Math.round(bmp.height * scale));
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx)
      throw new Error("tracear: could not create 2d context");
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const img = ctx.getImageData(0, 0, w, h);
    const requestId = this.nextRequestId++;
    const result = await new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      this.worker.postMessage({ type: "frame", buf: img.data.buffer, width: w, height: h, timestamp: performance.now(), requestId }, [img.data.buffer]);
    });
    const out = [];
    for (let i = 0; i < this.targets.length; i++) {
      out.push(this.parseUpdate(result, i));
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
    const d = msg.data;
    const base = index * RESULT_STRIDE;
    const status = d[base];
    if (status === 0)
      return null;
    const state = this.targets[index];
    let pose;
    if (d[base + 13] === 1) {
      pose = {
        quaternion: [d[base + 14], d[base + 15], d[base + 16], d[base + 17]],
        position: [d[base + 18], d[base + 19], d[base + 20]],
        velocity: [d[base + 21], d[base + 22], d[base + 23]],
        angularVelocity: [d[base + 24], d[base + 25], d[base + 26]],
        posLagS: d[base + 27],
        rotLagS: d[base + 28],
        rawQuaternion: [d[base + 29], d[base + 30], d[base + 31], d[base + 32]],
        rawPosition: [d[base + 33], d[base + 34], d[base + 35]]
      };
    }
    return {
      index,
      homography: d.slice(base + 1, base + 10),
      markerWidth: state.width,
      markerHeight: state.height,
      tracking: status === 2,
      inliers: d[base + 10],
      matches: d[base + 11],
      quality: d[base + 12],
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
    for (let i = 0; i < this.targets.length; i++) {
      const state = this.targets[i];
      const update = this.parseUpdate(msg, i);
      if (update) {
        this.focalRatio = msg.data[i * RESULT_STRIDE + 36];
        if (update.pose) {
          const prev = this.lastPoses[i];
          let instSpeed = 0;
          let instAngSpeed = 0;
          if (prev) {
            const dt = Math.max((msg.timestamp - prev.timestamp) / 1e3, 1e-3);
            const dp = update.pose.rawPosition.map((v, k) => v - prev.pose.rawPosition[k]);
            instSpeed = Math.hypot(dp[0], dp[1], dp[2]) / dt;
            instAngSpeed = quatAngle(update.pose.rawQuaternion, prev.pose.rawQuaternion) / dt;
          }
          const emaSpeed = prev ? prev.emaSpeed + 0.35 * (instSpeed - prev.emaSpeed) : instSpeed;
          const emaAngSpeed = prev ? prev.emaAngSpeed + 0.35 * (instAngSpeed - prev.emaAngSpeed) : instAngSpeed;
          this.lastPoses[i] = { pose: update.pose, timestamp: msg.timestamp, emaSpeed, emaAngSpeed };
        }
        state.misses = 0;
        if (!state.found) {
          state.found = true;
          this.emitter.emit("targetFound", { index: i });
        }
        this.emitter.emit("update", update);
      } else if (state.found) {
        state.misses++;
        if (state.misses >= this.config.lostAfterMisses) {
          state.found = false;
          state.misses = 0;
          this.lastPoses[i] = null;
          this.renderQuats[i] = null;
          this.emitter.emit("targetLost", { index: i });
        }
      }
    }
  }
};

// tmp/tracear-build/dist/three.js
import * as THREE from "three";
var TracearThree = class {
  constructor(tracker, opts = {}) {
    this.anchors = /* @__PURE__ */ new Map();
    this.tracker = tracker;
    this.near = opts.near ?? 0.01;
    this.far = opts.far ?? 100;
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = false;
    tracker.on("targetFound", ({ index }) => {
      const a = this.anchors.get(index);
      if (a)
        a.visible = true;
    });
    tracker.on("targetLost", ({ index }) => {
      const a = this.anchors.get(index);
      if (a)
        a.visible = false;
    });
  }
  /** Group that follows target `index`; add it to your scene once. */
  anchor(index) {
    let g = this.anchors.get(index);
    if (!g) {
      g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.visible = false;
      this.anchors.set(index, g);
    }
    return g;
  }
  /** Call once per render frame (before renderer.render). */
  update(timeMs = performance.now()) {
    const intr = this.tracker.intrinsics();
    if (intr)
      this.setProjection(intr);
    for (const [index, g] of this.anchors) {
      const m = this.tracker.poseAt(index, timeMs);
      if (!m)
        continue;
      const e = g.matrix.elements;
      for (let c = 0; c < 4; c++) {
        e[c * 4] = m[c * 4];
        e[c * 4 + 1] = -m[c * 4 + 1];
        e[c * 4 + 2] = -m[c * 4 + 2];
        e[c * 4 + 3] = m[c * 4 + 3];
      }
      g.matrixWorldNeedsUpdate = true;
    }
  }
  setProjection(intr) {
    const { fx, fy, cx, cy, width: w, height: h } = intr;
    const n = this.near;
    const f = this.far;
    const p = this.camera.projectionMatrix.elements;
    p.fill(0);
    p[0] = 2 * fx / w;
    p[5] = 2 * fy / h;
    p[8] = 1 - 2 * cx / w;
    p[9] = 2 * cy / h - 1;
    p[10] = -(f + n) / (f - n);
    p[11] = -1;
    p[14] = -2 * f * n / (f - n);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
};
export {
  Tracear,
  TracearThree
};
