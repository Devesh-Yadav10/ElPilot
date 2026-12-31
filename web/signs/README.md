# Deliberate gestures for documents

Use these shortcuts with either hand to control the current document. They use
a small vocabulary of static poses. Each sign language has its own vocabulary
and grammar. No text, speech, alphabet, interpretation or translation is
inferred from the gestures.

## Try one command

1. Enable the camera and **Deliberate gestures**. Keep just one hand fully in view.
2. Hold your open palm upright, fingers spread, for about **0.85 seconds**.
   Wait for the visual indication that the control is armed.
3. Within **4 seconds**, hold a shortcut pose steady for about **0.55 seconds**.
4. Move your hand out of view for at least **0.25 seconds** before rearming.

| Guide | Action | Default pose |
| --- | --- | --- |
| ![Open palm](palm.svg) | Arm | Fingers spread, pointing up |
| ![Thumb up](thumbUp.svg) | Next | Thumb up, four folded fingers |
| ![Thumb down](thumbDown.svg) | Previous | Thumb down, four folded fingers |
| ![Victory](victory.svg) | Zoom in | Index and middle fingers in an upright V |
| ![Closed fist](fist.svg) | Zoom out | Closed fist, thumb folded in |

With **Deliberate gestures** enabled, the host should suspend its usual camera shortcuts.
Two detected hands, a low-confidence result, a gap in tracking or a change of
tracked side cancels a pending command. A sustained pose triggers at most one
command. These precautions reduce unintended input. Natural signing can still
resemble an activation sequence, and a tracker can miss a second hand. Keep
the camera off during stretches when you want to rule out gesture input.

## Personal poses

Select an action to record, then hold a comfortable, distinct **single-hand
pose** still for one second. Keep the whole hand in view. The open palm is
reserved for arming. A pose matching a different standard shortcut or an
existing personal pose is refused. Choose a shape that you rarely use during
ordinary signing. Recording stops after twelve seconds of incoming frames.
If a capture fails, the earlier assignment remains.

A personal pose replaces the standard pose for its action. Restore the default
by clearing that assignment. Test each pose without an audience before use.
The same pose works with either hand and at different scales. Keep the
vertical orientation close to the recorded one. Moving signs, two-hand signs,
body position and facial expressions have no command meaning here.

## Integration

```js
import {SignController} from './signs/index.mjs';

const controller = new SignController();
function onFrame(result) {
  const feedback = controller.update(result.hands, result.ts, result.w / result.h);
  updateVisibleHint(feedback.state, feedback.progress, feedback.target, feedback.error);
  if (feedback.action) applyToCurrentReader(feedback.action);
}
```

- Supply **all** detected hands on every fresh frame, including an empty array
  when no hands are seen. Use the frame timestamp in monotonic milliseconds
  and its width divided by height. The default aspect ratio is 16/9.
- The input accepts MediaPipe landmark arrays with 21 points as objects or
  tuples, or the Handestro worker's `{lm, score, handed}` records. A side change
  can be detected only when the worker supplies the handedness label.
- Route only `action` to the four allowed actions of the active reader.
  `target` and `pose` are visual hints. The output's `progress` spans 0 to 1.
  It measures a hold or the time remaining in the armed window. The terminal
  capture states are `saved` and `error`. Errors are `timeout`, `invalid` or
  `conflict`. Use localized text as well as a visible progress indicator.
- Call `record('next')`, `record('previous')`, `record('zoomIn')` or
  `record('zoomOut')` to start a capture. Call `clear(action)` to restore a
  standard shortcut or `clear()` to restore all four. Call `reset()` when a
  file changes, the camera stops, the tab is hidden, or the user cancels.
  Discard late frames from an earlier stream.
- The module itself keeps templates in memory. A template is a vector of
  averaged wrist-relative joint coordinates, scaled to hand size. Treat
  these vectors as personal data. The host can read a copy with
  `controller.custom` and restore it with `new SignController({custom})`.
  Keep any storage local, disclose retention and provide deletion controls.
  No camera frames or raw video are required for persistence.

## Runnable example

[`example.mjs`](example.mjs) feeds generated hand landmarks and monotonic
timestamps into `SignController.update()`. It needs Node.js only: no camera,
model files or desktop software. In a project that has this package installed
with npm:

```sh
node node_modules/@ulises647/handestro-gestures/example.mjs
```

In a checkout of the Handestro repository, from the repository root:

```sh
node web/signs/example.mjs
```

The example runs a three-step counter. It holds the open palm and thumbs-up to
reach counter 1, keeps the thumb up to show that the command fires only once,
cancels a hold with a second hand, resets, and repeats the successful sequence
to reach counters 2 and 3. The counter changes only when `update()` emits an
action. It never sends operating-system input or requests a camera. Expected
output:

```text
state: waiting -> arming
state: arming -> armed
state: armed -> holding
state: holding -> release
action: next -> counter=1
thumb stayed up: counter=1
state: release -> waiting
state: waiting -> arming
state: arming -> armed
state: armed -> holding
state: holding -> waiting
second hand during hold: counter=1
reset
state: waiting -> arming
state: arming -> armed
state: armed -> holding
state: holding -> release
action: next -> counter=2
state: release -> waiting
state: waiting -> arming
state: arming -> armed
state: armed -> holding
state: holding -> release
action: next -> counter=3
actions: next, next, next
counter: 3
```

Synthetic input can show that the state machine follows the documented timing,
one-shot and cancel rules for these exact shapes. It cannot show live-camera
accuracy, robustness during natural signing or accessibility outcomes. Use the
field checks below for those questions.

## Verification

From the repository root, run `node --test web/signs/signs.test.mjs`. The
tests use synthetic landmarks and deterministic time. They check the state
machine, handedness, frame rate, pose conflicts, repeated commands and
tracking loss. They do not establish live-camera accuracy or accessibility
outcomes. Before deployment, test with consenting signers, different camera
distances and lighting, and a segment of natural signing. Record unintended
commands per minute, successful intentional commands and time to activate.
Use aggregate counts in public reports and keep personal templates private.
