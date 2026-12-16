import { useRef } from 'react';
import {
  Lightbulb,
  Volume2,
  VolumeX,
  Zap,
  OctagonAlert,
  Smartphone,
  Megaphone,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Flame,
  Power,
} from 'lucide-react';
import type { ControlState, GearMode } from '../types/rc';

interface CockpitControlsProps {
  control: ControlState;
  onSteeringChange: (steering: number) => void;
  onThrottleChange: (throttle: number) => void;
  onToggleHeadlights: () => void;
  onHornChange: (active: boolean) => void;
  onBoostChange: (active: boolean) => void;
  onBrakeChange: (active: boolean) => void;
  onGearChange: (gear: GearMode) => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  soundVolume: number;
  onVolumeChange: (vol: number) => void;
  revving: boolean;
  onRevChange: (active: boolean) => void;
  onIgnitionStart: () => void;
  engineRpm: number;
  engineGear: number;
  gyroEnabled: boolean;
  gyroSupported: boolean;
  onToggleGyro: () => void;
  steeringTrim: number;
}

export function CockpitControls({
  control,
  onSteeringChange,
  onThrottleChange,
  onToggleHeadlights,
  onHornChange,
  onBoostChange,
  onBrakeChange,
  onGearChange,
  soundMuted,
  onToggleSound,
  soundVolume,
  onVolumeChange,
  revving,
  onRevChange,
  onIgnitionStart,
  engineRpm,
  engineGear,
  gyroEnabled,
  gyroSupported,
  onToggleGyro,
  steeringTrim,
}: CockpitControlsProps) {
  const steerTrackRef = useRef<HTMLDivElement | null>(null);
  const throttleTrackRef = useRef<HTMLDivElement | null>(null);

  const updateSteerFromClientX = (clientX: number) => {
    const el = steerTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
    onSteeringChange(Math.max(-1, Math.min(1, norm)));
  };

  const updateThrottleFromClientY = (clientY: number) => {
    const el = throttleTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = 1 - ((clientY - rect.top) / rect.height) * 2;
    onThrottleChange(Math.max(-1, Math.min(1, norm)));
  };

  const steerPercent = ((control.steering + 1) / 2) * 100;
  const throttlePercent = ((1 - control.throttle) / 2) * 100;

  const gears: Array<{ id: GearMode; label: string; cap: string }> = [
    { id: 'cruise', label: 'Cruise', cap: '42%' },
    { id: 'sport', label: 'Sport', cap: '74%' },
    { id: 'track', label: 'Track', cap: '100%' },
  ];

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0D1422] p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* Left Zone: Proportional Steering Wheel Pad */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0A101B] p-4 lg:col-span-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-200">Proportional Steering</span>
            <span className="font-mono tabular-nums">
              {control.steering === 0
                ? 'CENTER'
                : control.steering < 0
                ? `L ${Math.round(Math.abs(control.steering) * 100)}%`
                : `R ${Math.round(control.steering * 100)}%`}
              {steeringTrim !== 0 ? ` · Trim ${steeringTrim > 0 ? `+${steeringTrim}` : steeringTrim}` : ''}
            </span>
          </div>

          <div className="my-4 space-y-3">
            {/* Horizontal touch-drag steering bar */}
            <div
              ref={steerTrackRef}
              role="slider"
              tabIndex={0}
              aria-label="Steering control"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(control.steering * 100)}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateSteerFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 0 && e.pointerType === 'mouse') return;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  updateSteerFromClientX(e.clientX);
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                onSteeringChange(0);
              }}
              onPointerCancel={() => onSteeringChange(0)}
              className="relative h-20 w-full touch-none select-none overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900/90 cursor-ew-resize"
            >
              {/* Center notch */}
              <div className="pointer-events-none absolute inset-y-2 left-1/2 w-0.5 -translate-x-1/2 bg-slate-700" />
              {/* Active fill from center */}
              <div
                className="pointer-events-none absolute inset-y-0 bg-[#0066FF]/25 transition-[left,width] duration-75"
                style={{
                  left: control.steering < 0 ? `${steerPercent}%` : '50%',
                  width: `${Math.abs(control.steering) * 50}%`,
                }}
              />
              {/* Thumb puck */}
              <div
                className="pointer-events-none absolute top-1/2 h-14 w-12 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-sky-300/60 bg-[#0066FF] shadow-lg shadow-[#0066FF]/30 flex items-center justify-center"
                style={{ left: `${steerPercent}%` }}
              >
                <div className="h-6 w-1 rounded-full bg-white/80" />
              </div>
            </div>

            {/* Quick Tap Left / Right Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onPointerDown={() => onSteeringChange(-1)}
                onPointerUp={() => onSteeringChange(0)}
                onPointerLeave={() => onSteeringChange(0)}
                onPointerCancel={() => onSteeringChange(0)}
                className="flex min-h-[48px] select-none touch-none items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 text-sm font-semibold text-slate-200 transition-transform active:scale-[0.98] active:bg-[#0066FF] active:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
                Steer Left
              </button>
              <button
                type="button"
                onPointerDown={() => onSteeringChange(1)}
                onPointerUp={() => onSteeringChange(0)}
                onPointerLeave={() => onSteeringChange(0)}
                onPointerCancel={() => onSteeringChange(0)}
                className="flex min-h-[48px] select-none touch-none items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 text-sm font-semibold text-slate-200 transition-transform active:scale-[0.98] active:bg-[#0066FF] active:text-white"
              >
                Steer Right
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Drag horizontally or hold A / D</span>
            {gyroSupported ? (
              <button
                type="button"
                onClick={onToggleGyro}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  gyroEnabled
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-slate-800/80 text-slate-300 hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                {gyroEnabled ? 'Tilt Active' : 'Tilt Steer'}
              </button>
            ) : null}
          </div>
        </div>

        {/* Center Zone: Gear Selector & Auxiliary Action Console */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800/80 bg-[#0A101B] p-4 lg:col-span-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-200">Speed Limiter</span>
              <span className="font-mono tabular-nums text-sky-400">
                {soundMuted
                  ? 'Engine Muted'
                  : `${engineRpm.toLocaleString()} RPM · ${
                      engineGear === 0 ? 'N' : engineGear < 0 ? 'R' : `G${engineGear}`
                    }`}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1">
              {gears.map((g) => {
                const active = control.gearMode === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onGearChange(g.id)}
                    className={`min-h-[44px] rounded-lg px-2 py-1.5 text-center transition-colors duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-[#0066FF] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <div className="text-xs font-semibold">{g.label}</div>
                    <div className={`font-mono text-[11px] tabular-nums ${active ? 'text-sky-100' : 'text-slate-500'}`}>
                      {g.cap}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onToggleHeadlights}
              className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                control.headlights
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5 shrink-0" />
              {control.headlights ? 'Lights' : 'Off'}
            </button>

            <button
              type="button"
              onPointerDown={() => onHornChange(true)}
              onPointerUp={() => onHornChange(false)}
              onPointerLeave={() => onHornChange(false)}
              onPointerCancel={() => onHornChange(false)}
              className={`flex min-h-[46px] select-none touch-none items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                control.horn
                  ? 'border-amber-400/70 bg-amber-500/25 text-amber-200'
                  : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              GT Horn
            </button>

            <button
              type="button"
              onPointerDown={() => onRevChange(true)}
              onPointerUp={() => onRevChange(false)}
              onPointerLeave={() => onRevChange(false)}
              onPointerCancel={() => onRevChange(false)}
              className={`flex min-h-[46px] select-none touch-none items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                revving
                  ? 'border-orange-400 bg-orange-500 text-slate-950'
                  : 'border-slate-700/80 bg-slate-900 text-orange-300 hover:bg-slate-800'
              }`}
            >
              <Flame className="h-3.5 w-3.5 shrink-0" />
              Rev W16
            </button>

            <button
              type="button"
              onPointerDown={() => onBoostChange(true)}
              onPointerUp={() => onBoostChange(false)}
              onPointerLeave={() => onBoostChange(false)}
              onPointerCancel={() => onBoostChange(false)}
              className={`flex min-h-[46px] select-none touch-none items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                control.boost
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-slate-700/80 bg-slate-900 text-amber-300 hover:bg-slate-800'
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" />
              Boost
            </button>

            <button
              type="button"
              onPointerDown={() => onBrakeChange(true)}
              onPointerUp={() => onBrakeChange(false)}
              onPointerLeave={() => onBrakeChange(false)}
              onPointerCancel={() => onBrakeChange(false)}
              className={`flex min-h-[46px] select-none touch-none items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                control.brakeActive
                  ? 'border-rose-400 bg-rose-600 text-white'
                  : 'border-slate-700/80 bg-slate-900 text-rose-300 hover:bg-slate-800'
              }`}
            >
              <OctagonAlert className="h-3.5 w-3.5 shrink-0" />
              E-Brake
            </button>

            <button
              type="button"
              onClick={onIgnitionStart}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 active:scale-[0.98] whitespace-nowrap"
            >
              <Power className="h-3.5 w-3.5 shrink-0" />
              Ignition
            </button>
          </div>

          <div className="space-y-2 border-t border-slate-800/80 pt-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onToggleSound}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  soundMuted
                    ? 'border-slate-700/80 bg-slate-900 text-slate-400 hover:bg-slate-800'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                }`}
              >
                {soundMuted ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5" />
                    Sound Off
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    Engine SFX
                  </>
                )}
              </button>

              <input
                type="range"
                aria-label="Engine sound volume"
                min={0}
                max={100}
                value={Math.round(soundVolume * 100)}
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                className="rc-slider flex-1"
              />

              <span className="w-9 text-right font-mono text-[11px] text-slate-400 tabular-nums">
                {soundMuted ? '0%' : `${Math.round(soundVolume * 100)}%`}
              </span>
            </div>

            <div className="text-[11px] text-slate-500">
              WASD / Arrows · R Rev · Space Brake · B Boost · H Horn · L Lights
            </div>
          </div>
        </div>

        {/* Right Zone: Proportional Throttle & Reverse Slider */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0A101B] p-4 lg:col-span-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-200">Throttle & Reverse</span>
            <span className="font-mono tabular-nums">
              {control.brakeActive
                ? 'BRAKE'
                : Math.abs(control.throttle) < 0.03
                ? 'NEUTRAL'
                : control.throttle > 0
                ? `FWD ${Math.round(control.throttle * 100)}%`
                : `REV ${Math.round(Math.abs(control.throttle) * 100)}%`}
            </span>
          </div>

          <div className="my-4 flex items-stretch gap-3">
            <div
              ref={throttleTrackRef}
              role="slider"
              tabIndex={0}
              aria-label="Throttle and reverse control"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(control.throttle * 100)}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateThrottleFromClientY(e.clientY);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 0 && e.pointerType === 'mouse') return;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  updateThrottleFromClientY(e.clientY);
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                onThrottleChange(0);
              }}
              onPointerCancel={() => onThrottleChange(0)}
              className="relative h-36 flex-1 touch-none select-none overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900/90 cursor-ns-resize"
            >
              {/* Neutral horizontal centerline */}
              <div className="pointer-events-none absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-slate-700" />
              {/* Forward emerald / Reverse rose fill */}
              <div
                className={`pointer-events-none absolute inset-x-0 transition-[top,height] duration-75 ${
                  control.throttle >= 0 ? 'bg-emerald-500/25' : 'bg-rose-500/25'
                }`}
                style={{
                  top: control.throttle >= 0 ? `${throttlePercent}%` : '50%',
                  height: `${Math.abs(control.throttle) * 50}%`,
                }}
              />
              {/* Thumb bar */}
              <div
                className={`pointer-events-none absolute left-1/2 h-10 w-4/5 -translate-x-1/2 -translate-y-1/2 rounded-lg border shadow-lg flex items-center justify-center ${
                  control.throttle > 0.05
                    ? 'border-emerald-300/60 bg-emerald-500 text-slate-950'
                    : control.throttle < -0.05
                    ? 'border-rose-300/60 bg-rose-500 text-white'
                    : 'border-slate-500/60 bg-slate-700 text-slate-100'
                }`}
                style={{ top: `${throttlePercent}%` }}
              >
                <div className="h-1 w-8 rounded-full bg-current opacity-75" />
              </div>
            </div>

            <div className="flex w-28 flex-col gap-2.5">
              <button
                type="button"
                onPointerDown={() => onThrottleChange(1)}
                onPointerUp={() => onThrottleChange(0)}
                onPointerLeave={() => onThrottleChange(0)}
                onPointerCancel={() => onThrottleChange(0)}
                className="flex flex-1 min-h-[48px] select-none touch-none flex-col items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs font-semibold text-emerald-300 transition-transform active:scale-[0.98] active:bg-emerald-500 active:text-slate-950"
              >
                <ChevronUp className="h-4 w-4" />
                Gas
              </button>
              <button
                type="button"
                onPointerDown={() => onThrottleChange(-1)}
                onPointerUp={() => onThrottleChange(0)}
                onPointerLeave={() => onThrottleChange(0)}
                onPointerCancel={() => onThrottleChange(0)}
                className="flex flex-1 min-h-[48px] select-none touch-none flex-col items-center justify-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 text-xs font-semibold text-rose-300 transition-transform active:scale-[0.98] active:bg-rose-500 active:text-white"
              >
                <ChevronDown className="h-4 w-4" />
                Reverse
              </button>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            Drag vertically or hold W / S for drive
          </div>
        </div>
      </div>
    </section>
  );
}
