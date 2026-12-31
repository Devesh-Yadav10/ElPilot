// Local, one-shot document commands for people who sign while presenting.
// This module never opens a camera, saves data, transcribes signs or sends input.
export const ACTIONS = Object.freeze(['next', 'previous', 'zoomIn', 'zoomOut']);
export const DEFAULTS = Object.freeze({
  next: 'thumbUp', previous: 'thumbDown', zoomIn: 'victory', zoomOut: 'fist'
});
export const TIMING = Object.freeze({
  arm: 850, hold: 550, window: 4000, release: 250, gap: 230,
  capture: 1000, timeout: 12000, feedback: 1600
});

const clamp = n => Math.min(1, Math.max(0, n));
const joints = [2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20];
const digits = [5, 9, 13, 17];
const match = 0.185;
const separation = 0.30;

// Keep camera-space vertical orientation (thumb up and down must differ).
// Mirroring the horizontal axis makes either hand usable for the same command.
// Give the most different fingertip extra weight so one finger can distinguish poses.
function distance(a, b) {
  let best = Infinity;
  for (const dir of [1, -1]) {
    let sum = 0, max = 0;
    for (let i = 0; i < a.length; i += 3) {
      const squared = (a[i] - dir * b[i]) ** 2 + (a[i+1] - b[i+1]) ** 2 +
        (a[i+2] - b[i+2]) ** 2;
      sum += squared;
      max = Math.max(max, squared);
    }
    best = Math.min(best, 0.65 * Math.sqrt(sum / joints.length) + 0.35 * Math.sqrt(max));
  }
  return best;
}

function observe(hand, aspect) {
  const points = hand?.lm ?? hand;
  if (!Array.isArray(points) || points.length !== 21 ||
      !Number.isFinite(aspect) || aspect < 0.2 || aspect > 5) return null;
  if (hand?.score !== undefined && (!Number.isFinite(hand.score) ||
      hand.score < 0.55 || hand.score > 1)) return null;
  const p = [];
  for (const point of points) {
    if (!point || typeof point !== 'object') return null;
    const [x, y, z = 0] = Array.isArray(point) ? point : [point.x, point.y, point.z];
    if (![x, y, z].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1 ||
        Math.abs(z) > 1) return null;
    p.push([x * aspect, y, z * aspect]);
  }
  const d = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
  const size = Math.max(d(0, 9), d(5, 17) * 0.94);
  if (size < 0.035 || size > 0.62 || d(0, 9) < size * 0.35) return null;
  for (const base of [1, ...digits]) {
    if (d(0, base) > 1.8 * size) return null;
    for (let i = base; i < base + 3; i++) {
      // Reject collapsed or impossible bones. Foreshortened fingers can be short.
      const len = Math.hypot(d(i, i+1), 0.5 * (p[i][2] - p[i+1][2])) / size;
      if (len < 0.012 || len > 1.1) return null;
    }
  }
  const center = axis => [0, ...digits].reduce((s, i) => s + p[i][axis], 0) / 5;
  const x = center(0), y = center(1);
  const shape = joints.flatMap(i => [
    (p[i][0] - p[0][0]) / size, (p[i][1] - p[0][1]) / size,
    0.4 * (p[i][2] - p[0][2]) / size
  ]);
  if (shape.some(n => Math.abs(n) > 4)) return null;
  const reach = digits.map(i => d(0, i+3) / Math.max(d(0, i), 0.35 * size));
  const straight = reach.map((r, i) => r > 1.37 && d(digits[i], digits[i]+3) > 0.48 * size);
  const bent = reach.map((r, i) => r < 1.31 && d(digits[i], digits[i]+3) < 0.82 * size);
  let pose = null;
  if (straight.every(Boolean) && d(8, 20) > 0.68 * size && d(4, 9) > 0.65 * size &&
      d(4, 8) > 0.5 * size && p[0][1] - p[12][1] > size) {
    pose = 'palm';
  } else if (straight[0] && straight[1] && bent[2] && bent[3] &&
      d(8, 12) > 0.30 * size && p[0][1] - p[12][1] > size) {
    pose = 'victory';
  } else if (bent.every(Boolean)) {
    const dy = p[2][1] - p[4][1], dir = Math.sign(dy);
    const farthest = [6, 8, 10, 12, 14, 16, 18, 20].every(i =>
      dir * (p[i][1] - p[4][1]) > -0.04 * size);
    if (Math.abs(dy) > 0.48 * size && Math.abs(dy) > 0.72 * d(2, 4) &&
        d(2, 4) > 0.82 * (d(2, 3) + d(3, 4)) && dir * (y - p[4][1]) > 0.53 * size &&
        dir * (p[3][1] - p[4][1]) > 0.10 * size && d(4, 8) > 0.38 * size && farthest) {
      pose = dir > 0 ? 'thumbUp' : 'thumbDown';
    } else if (Math.hypot(p[4][0] - x, p[4][1] - y) < 0.69 * size &&
        d(4, 9) < 0.84 * size && d(8, 5) < 0.65 * size) {
      pose = 'fist';
    }
  }
  const side = ['Left', 'Right'].includes(hand?.handed) ? hand.handed : null;
  return {x, y, size, pose, shape, side};
}

const continuous = (a, b, radius, ratio) => !a || (
  !(a.side && b.side && a.side !== b.side) &&
  Math.hypot(a.x - b.x, a.y - b.y) < radius * Math.min(a.size, b.size) &&
  Math.max(a.size, b.size) < ratio * Math.min(a.size, b.size)
);
const report = (state, fields = {}) => ({
  state, action: null, target: null, pose: null, error: null, progress: 0, ...fields
});

export class SignController {
  #templates = {};
  #capture;
  #last;
  #owner;
  #deadline;
  #hold;
  #lock;
  #notice;

  constructor({custom = {}} = {}) {
    for (const target of ACTIONS) {
      const v = custom?.[target];
      if (!Array.isArray(v) || v.length !== joints.length * 3 ||
          ![...v].every(n => Number.isFinite(n) && Math.abs(n) <= 4) ||
          !v.some(n => Math.abs(n) > 0.4) ||
          Object.values(this.#templates).some(w => distance(v, w) < separation)) continue;
      this.#templates[target] = v.slice();
    }
    this.reset();
  }

  get custom() {
    return Object.fromEntries(Object.entries(this.#templates).map(([k, v]) => [k, v.slice()]));
  }

  reset() {
    this.#last = null;
    this.#owner = this.#deadline = this.#hold = null;
    this.#lock = this.#notice = this.#capture = null;
    return report('idle');
  }

  clear(target) {
    if (target === undefined) this.#templates = {};
    else if (ACTIONS.includes(target)) delete this.#templates[target];
    else throw new RangeError('Unknown document action');
    return this.reset();
  }

  record(target, now = null) {
    if (!ACTIONS.includes(target)) throw new RangeError('Unknown document action');
    this.reset();
    this.#capture = {target, started: Number.isFinite(now) ? now : null};
    return report('recording', {target});
  }

  #finish(t, error, vector) {
    const {target} = this.#capture;
    if (!error) this.#templates[target] = vector;
    this.reset();
    this.#lock = {since: null};
    this.#notice = {
      until: t + TIMING.feedback,
      value: report(error ? 'error' : 'saved', {target, error, progress: error ? 0 : 1})
    };
    return {...this.#notice.value};
  }

  #steady(hand, label, t) {
    let h = this.#hold;
    if (!h || h.label !== label || !continuous(h.start, hand, 0.34, 1.36) ||
        distance(hand.shape, h.start.shape) > 0.23) {
      h = this.#hold = {start: hand, label, since: t, n: 0, mean: hand.shape.slice()};
    }
    h.n++;
    hand.shape.forEach((v, i) => { h.mean[i] += (v - h.mean[i]) / h.n; });
    return h;
  }

  #learn(hand, t) {
    const capture = this.#capture;
    capture.started ??= t;
    if (t - capture.started >= TIMING.timeout) return this.#finish(t, 'timeout');
    const {target} = capture;
    if (!hand) {
      this.#hold = null;
      return report('recording', {target});
    }
    const hold = this.#steady(hand, target, t);
    const progress = clamp((t - hold.since) / TIMING.capture);
    if (progress < 1 || hold.n < 8) return report('recording', {target, progress, pose: hand.pose});
    if (hand.pose === 'palm' || hold.start.pose === 'palm') return this.#finish(t, 'invalid');
    // Never steal a stock command, even when another template temporarily overrides it.
    if (ACTIONS.some(k => k !== target && (DEFAULTS[k] === hand.pose ||
        DEFAULTS[k] === hold.start.pose ||
        (this.#templates[k] && distance(hold.mean, this.#templates[k]) < separation)))) {
      return this.#finish(t, 'conflict');
    }
    return this.#finish(t, null, hold.mean.map(v => Math.round(v * 1000) / 1000));
  }

  #classify(hand) {
    const builtin = ACTIONS.find(k => DEFAULTS[k] === hand.pose);
    const candidates = ACTIONS.filter(k => this.#templates[k] &&
      distance(this.#templates[k], hand.shape) < match);
    if (candidates.length) {
      if (candidates.length > 1 || (builtin && builtin !== candidates[0])) return null;
      return {target: candidates[0], pose: 'custom'};
    }
    return builtin && !this.#templates[builtin] ? {target: builtin, pose: hand.pose} : null;
  }

  update(hands, now = performance.now(), aspect = 16 / 9) {
    const t = now;
    if (!Number.isFinite(t)) {
      if (!this.#lock) return this.reset();
      this.#lock.since = null;
      return report('release');
    }
    const previous = this.#last;
    this.#last = t;
    if (previous !== null && (t <= previous || t - previous > TIMING.gap)) {
      this.#owner = this.#deadline = this.#hold = null;
      if (this.#lock) this.#lock.since = null;
      if (t <= previous) {
        if (this.#capture) return this.#finish(t, 'invalid');
        return report(this.#lock ? 'release' : 'idle');
      }
    }
    if (this.#notice && t < this.#notice.until) return {...this.#notice.value};
    this.#notice = null;

    // Lost tracking cannot stand in for an intentional release. Only explicit
    // empty frames count, never a second person, invalid data or a dropped stream.
    if (this.#lock) {
      if (Array.isArray(hands) && !hands.length) {
        this.#lock.since ??= t;
        if (t - this.#lock.since >= TIMING.release) return this.reset();
      } else this.#lock.since = null;
      return report('release');
    }
    const hand = Array.isArray(hands) && hands.length === 1 ? observe(hands[0], aspect) : null;
    if (this.#capture) return this.#learn(hand, t);
    if (!hand || !continuous(this.#owner, hand, 1.30, 1.80)) return this.reset();
    this.#owner = hand;
    if (this.#deadline === null) {
      if (hand.pose !== 'palm') {
        this.#hold = null;
        return report('idle', {pose: hand.pose});
      }
      const hold = this.#steady(hand, 'palm', t);
      const progress = clamp((t - hold.since) / TIMING.arm);
      if (progress < 1 || hold.n < 6) return report('arming', {progress, pose: 'palm'});
      this.#deadline = t + TIMING.window;
      this.#hold = null;
      return report('armed', {progress: 1, pose: 'palm'});
    }
    if (t >= this.#deadline) {
      this.reset();
      this.#lock = {since: null};
      return report('release', {error: 'timeout'});
    }
    const recognized = hand.pose !== 'palm' && this.#classify(hand);
    if (!recognized) {
      this.#hold = null;
      return report('armed', {pose: hand.pose, progress: clamp((this.#deadline - t) / TIMING.window)});
    }
    const {target, pose} = recognized;
    const hold = this.#steady(hand, target, t);
    const progress = clamp((t - hold.since) / TIMING.hold);
    if (progress < 1 || hold.n < 4) return report('holding', {target, pose, progress});
    this.reset();
    this.#lock = {since: null};
    return report('release', {action: target, target, pose, progress: 1});
  }
}
