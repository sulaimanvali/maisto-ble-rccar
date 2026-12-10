import { Play, Square, Circle, Trash2, Repeat } from 'lucide-react';
import type { StuntMacro } from '../types/rc';

interface StuntStudioProps {
  builtinStunts: StuntMacro[];
  customMacros: StuntMacro[];
  activeMacroId: string | null;
  loopMacro: boolean;
  onToggleLoop: () => void;
  onRunMacro: (macro: StuntMacro) => void;
  onStopMacro: () => void;
  isRecording: boolean;
  recordingDurationSec: number;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onDeleteCustomMacro: (id: string) => void;
  isBleConnected: boolean;
}

export function StuntStudio({
  builtinStunts,
  customMacros,
  activeMacroId,
  loopMacro,
  onToggleLoop,
  onRunMacro,
  onStopMacro,
  isRecording,
  recordingDurationSec,
  onStartRecording,
  onStopRecording,
  onDeleteCustomMacro,
  isBleConnected,
}: StuntStudioProps) {
  const allMacros = [...builtinStunts, ...customMacros];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/90 bg-[#0D1422] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            Stunt Choreography & Macro Recorder
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Execute timed driving sequences across both the live track simulator and{' '}
            {isBleConnected ? 'your paired Bugatti Chiron.' : 'Bluetooth once paired.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleLoop}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              loopMacro
                ? 'border-[#0077FF] bg-[#0066FF]/20 text-sky-200'
                : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            {loopMacro ? 'Loop Enabled' : 'Single Run'}
          </button>

          {isRecording ? (
            <button
              type="button"
              onClick={onStopRecording}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap shrink-0 tabular-nums"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Recording ({recordingDurationSec.toFixed(1)}s)
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartRecording}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
            >
              <Circle className="h-3.5 w-3.5 fill-current" />
              Record Custom Macro
            </button>
          )}
        </div>
      </div>

      {isRecording ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Recording live driving inputs from keyboard or cockpit sliders. Drive in the Cockpit tab or use WASD now, then press Stop Recording when finished.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {allMacros.map((macro) => {
          const isRunning = activeMacroId === macro.id;
          return (
            <div
              key={macro.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                isRunning
                  ? 'border-[#0077FF] bg-[#0F1B33]'
                  : 'border-slate-800/90 bg-[#0D1422]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400">
                      {macro.isCustom ? 'Custom Recording' : 'Preset Stunt'}
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{macro.durationSec.toFixed(1)}s</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{macro.steps.length} steps</span>
                    </div>
                    <h3 className="font-display mt-1 text-lg font-bold text-white">
                      {macro.name}
                    </h3>
                  </div>

                  {macro.isCustom ? (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomMacro(macro.id)}
                      aria-label={`Delete ${macro.name}`}
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
                <p className="mt-2 text-sm text-slate-400">{macro.subtitle}</p>
              </div>

              <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
                <div className="flex h-2 flex-1 items-center gap-1 overflow-hidden rounded-full bg-slate-900 p-0.5">
                  {macro.steps.slice(0, 14).map((step, idx) => (
                    <span
                      key={idx}
                      className={`h-full flex-1 rounded-full ${
                        step.boost
                          ? 'bg-amber-400'
                          : step.brakeActive
                          ? 'bg-rose-500'
                          : step.throttle > 0
                          ? 'bg-emerald-400'
                          : step.throttle < 0
                          ? 'bg-rose-400'
                          : 'bg-sky-400/70'
                      }`}
                    />
                  ))}
                </div>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={onStopMacro}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap shrink-0"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRunMacro(macro)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1978FF] whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Run Stunt
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
