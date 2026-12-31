// Runnable SignController example with generated hand landmarks.
//
// In a checkout: node web/signs/example.mjs
// With the package installed: node node_modules/@ulises647/handestro-gestures/example.mjs
// The example feeds synthetic frames with monotonic timestamps. It never
// requests a camera, sends operating-system input or uses test runners.
import {pathToFileURL} from 'node:url';
import {SignController} from './index.mjs';

export const FRAME_MS = 50;
export const ASPECT = 16 / 9;
export const EXPECTED_ACTIONS = ['next', 'next', 'next'];

// Synthetic wrist, knuckles and fingertips in palm-size units.
export function hand(pose, {left = false, scale = 0.11, cx = 0.5, cy = 0.55} = {}) {
  const points = [
    [0, 0], [-0.35, -0.2], [-0.60, -0.45], [-0.8, -0.65], [-0.95, -0.85],
    [-0.32, -0.95], [-0.38, -1.35], [-0.40, -1.6], [-0.44, -1.86],
    [0, -1], [0, -1.45], [0, -1.71], [0, -1.98],
    [0.27, -0.94], [0.29, -1.30], [0.32, -1.55], [0.34, -1.82],
    [0.5, -0.81], [0.58, -1.12], [0.63, -1.32], [0.67, -1.47]
  ];
  function fold(i) {
    const [x, y] = points[i];
    points[i + 1] = [x, y - 0.25];
    points[i + 2] = [x * 0.88, y + 0.11];
    points[i + 3] = [x * 0.82, y + 0.34];
  }
  if (pose !== 'palm') {
    fold(13);
    if (pose !== 'horns') fold(17);
    if (pose !== 'victory') fold(9);
    if (!['point', 'horns', 'victory'].includes(pose)) {
      fold(5);
      points[3] = [-0.45, -0.60];
      points[4] = [-0.11, -0.71];
    }
  }
  if (pose === 'thumbUp' || pose === 'thumbDown') {
    points[2] = [-0.65, -0.70];
    points[3] = [-0.74, -1.24];
    points[4] = [-0.81, -1.85];
  } else if (pose === 'side') {
    points[3] = [-0.91, -0.40];
    points[4] = [-1.24, -0.42];
  }
  return points.map(([x, y]) => ({
    x: cx + (left ? -x : x) * scale / ASPECT,
    y: cy + (pose === 'thumbDown' ? -1 : 1) * (y + 0.74) * scale,
    z: 0
  }));
}

const stateName = state => state === 'idle' ? 'waiting' : state;

export function runExample() {
  const controller = new SignController();
  const lines = [];
  const actions = [];
  const transitions = [];
  let now = 0;
  let counter = 0;
  let previousState = 'idle';

  function onFrame(hands) {
    const feedback = controller.update(hands, now, ASPECT);
    now += FRAME_MS;
    if (feedback.state !== previousState) {
      transitions.push(`${stateName(previousState)} -> ${stateName(feedback.state)}`);
      lines.push(`state: ${stateName(previousState)} -> ${stateName(feedback.state)}`);
      previousState = feedback.state;
    }
    if (feedback.action) {
      // Only an emitted action changes the counter.
      counter += 1;
      actions.push(feedback.action);
      lines.push(`action: ${feedback.action} -> counter=${counter}`);
    }
    return feedback;
  }

  function hold(hands, ms) {
    let feedback;
    for (let i = 0; i < Math.ceil(ms / FRAME_MS) + 1; i++) {
      feedback = onFrame(typeof hands === 'string' ? [hand(hands)] : hands);
    }
    return feedback;
  }

  // Step 1: hold the open palm until armed, then hold thumbs-up.
  hold('palm', 900);
  hold('thumbUp', 600);
  // Keep the thumb up: the one-shot command must not fire again.
  hold('thumbUp', 1500);
  lines.push(`thumb stayed up: counter=${counter}`);
  hold([], 300);

  // Step 2: a second hand during the hold cancels the pending command.
  hold('palm', 900);
  hold('thumbUp', 350);
  onFrame([hand('thumbUp'), hand('thumbUp')]);
  lines.push(`second hand during hold: counter=${counter}`);
  hold('thumbUp', 600);
  controller.reset();
  lines.push('reset');
  // The same successful sequence works again after a reset.
  hold('palm', 900);
  hold('thumbUp', 600);
  hold('thumbUp', 300);
  hold([], 300);

  // Step 3: one more successful sequence reaches the last counter step.
  hold('palm', 900);
  hold('thumbUp', 600);

  lines.push(`actions: ${actions.join(', ')}`);
  lines.push(`counter: ${counter}`);
  return {actions, counter, transitions, lines};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(runExample().lines.join('\n'));
}
