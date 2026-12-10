import type { StuntMacro } from '../types/rc';

export const BUILTIN_STUNTS: StuntMacro[] = [
  {
    id: 'donut-360',
    name: '360° Drift Donut',
    subtitle: 'Full lock right steer with progressive throttle whip and tail slide',
    durationSec: 3.2,
    steps: [
      { durationMs: 450, throttle: 0.75, steering: 0.0, headlights: true },
      { durationMs: 2100, throttle: 1.0, steering: 1.0, boost: true, headlights: true },
      { durationMs: 650, throttle: 0.25, steering: 0.0, brakeActive: true, headlights: true },
    ],
  },
  {
    id: 'figure-eight',
    name: 'Gymkhana Figure-8',
    subtitle: 'Sweeping left-to-right slalom arc with apex transition',
    durationSec: 4.8,
    steps: [
      { durationMs: 1400, throttle: 0.8, steering: -0.9, headlights: true },
      { durationMs: 500, throttle: 0.65, steering: 0.0, headlights: true },
      { durationMs: 1600, throttle: 0.85, steering: 0.9, headlights: true },
      { durationMs: 700, throttle: 0.7, steering: -0.6, headlights: true },
      { durationMs: 600, throttle: 0.0, steering: 0.0, brakeActive: true, headlights: true },
    ],
  },
  {
    id: 'launch-drag',
    name: 'Launch Control Sprint',
    subtitle: 'Two-step horn cue, full boost acceleration, and crisp brake stop',
    durationSec: 3.4,
    steps: [
      { durationMs: 250, throttle: 0.0, steering: 0.0, horn: true, headlights: true },
      { durationMs: 250, throttle: 0.0, steering: 0.0, horn: false, headlights: true },
      { durationMs: 250, throttle: 0.0, steering: 0.0, horn: true, headlights: true },
      { durationMs: 1850, throttle: 1.0, steering: 0.0, boost: true, headlights: true },
      { durationMs: 800, throttle: 0.0, steering: 0.0, brakeActive: true, headlights: true },
    ],
  },
  {
    id: 'paddock-show',
    name: 'Paddock Light & Horn',
    subtitle: 'Alternating quad-LED flash sequence with dual-tone GT horn salute',
    durationSec: 2.8,
    steps: [
      { durationMs: 350, throttle: 0.0, steering: -0.7, headlights: true, horn: true },
      { durationMs: 350, throttle: 0.0, steering: 0.7, headlights: false, horn: false },
      { durationMs: 350, throttle: 0.0, steering: -0.7, headlights: true, horn: true },
      { durationMs: 350, throttle: 0.0, steering: 0.7, headlights: false, horn: false },
      { durationMs: 450, throttle: 0.35, steering: 0.0, headlights: true, horn: false },
      { durationMs: 450, throttle: -0.35, steering: 0.0, headlights: true, brakeActive: false },
      { durationMs: 500, throttle: 0.0, steering: 0.0, headlights: true, brakeActive: true },
    ],
  },
];
