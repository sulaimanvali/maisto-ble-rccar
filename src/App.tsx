import { useCallback, useEffect, useRef, useState } from 'react';
import { BluetoothConnected, Sparkles, AlertTriangle, Zap } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { TrackArena } from './components/TrackArena';
import { CockpitControls } from './components/CockpitControls';
import { StuntStudio } from './components/StuntStudio';
import { BluetoothLab } from './components/BluetoothLab';
import {
  DEFAULT_PROTOCOL_PROFILES,
  MaistoBleClient,
  encodeControlPacket,
  formatHexBytes,
  isWebBluetoothSupported,
  normalizeUuidInput,
  recommendProfileId,
  shortUuid,
} from './lib/bleProtocol';
import { BUILTIN_STUNTS } from './lib/stunts';
import { rcAudio } from './lib/audioFx';
import type {
  AppView,
  BleConnectionState,
  BleProtocolProfile,
  CalibrationSettings,
  ControlState,
  GearMode,
  MacroStep,
  PacketLogEntry,
  StuntMacro,
  TrackCourse,
} from './types/rc';

const STORAGE_KEYS = {
  calibration: 'chiron_rc_calibration_v3',
  customMacros: 'chiron_rc_custom_macros_v1',
  profiles: 'chiron_rc_profiles_v3',
  activeProfileId: 'chiron_rc_active_profile_v3',
  extraUuids: 'chiron_rc_extra_uuids_v1',
};

const DEFAULT_CALIBRATION: CalibrationSettings = {
  steeringTrim: 0,
  invertSteering: false,
  invertThrottle: false,
  throttleCurve: 'linear',
  txRateHz: 40,
  keepAlive: true,
  writeMode: 'auto',
};

const INITIAL_CONTROL: ControlState = {
  throttle: 0,
  steering: 0,
  headlights: true,
  brakeActive: false,
  horn: false,
  boost: false,
  gearMode: 'sport',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('cockpit');
  const [course, setCourse] = useState<TrackCourse>('slalom');
  const [control, setControl] = useState<ControlState>(INITIAL_CONTROL);
  const controlRef = useRef<ControlState>(INITIAL_CONTROL);

  const [calibration, setCalibration] = useState<CalibrationSettings>(() => ({
    ...DEFAULT_CALIBRATION,
    ...loadJson(STORAGE_KEYS.calibration, DEFAULT_CALIBRATION),
  }));
  const [profiles, setProfiles] = useState<BleProtocolProfile[]>(() =>
    loadJson(STORAGE_KEYS.profiles, DEFAULT_PROTOCOL_PROFILES)
  );
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    loadJson(STORAGE_KEYS.activeProfileId, DEFAULT_PROTOCOL_PROFILES[0].id)
  );
  const [extraServiceUuids, setExtraServiceUuids] = useState<string[]>(() =>
    loadJson(STORAGE_KEYS.extraUuids, [])
  );
  const [customMacros, setCustomMacros] = useState<StuntMacro[]>(() =>
    loadJson(STORAGE_KEYS.customMacros, [])
  );

  const [filterByName, setFilterByName] = useState(true);
  const [soundMuted, setSoundMuted] = useState(false);
  const [soundVolume, setSoundVolume] = useState(0.78);
  const [revving, setRevving] = useState(false);
  const [engineRpm, setEngineRpm] = useState(920);
  const [engineGear, setEngineGear] = useState(0);
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const gyroSupported =
    typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;

  const [bleState, setBleState] = useState<BleConnectionState>(() => ({
    supported: isWebBluetoothSupported(),
    status: 'disconnected',
    deviceName: null,
    deviceId: null,
    serviceCount: 0,
    activeServiceUuid: null,
    activeCharacteristicUuid: null,
    discoveredChars: [],
    packetsSent: 0,
    lastPacketHex: '',
    lastRxHex: '',
    rxPacketsReceived: 0,
    lastWriteMethod: null,
    txError: null,
    errorMessage: null,
  }));

  const [packetLogs, setPacketLogs] = useState<PacketLogEntry[]>([]);
  const logSeqRef = useRef(1);
  const bleClientRef = useRef<MaistoBleClient | null>(null);
  if (!bleClientRef.current) {
    bleClientRef.current = new MaistoBleClient();
  }

  // Active Stunt Playback State
  const [activeMacroId, setActiveMacroId] = useState<string | null>(null);
  const [loopMacro, setLoopMacro] = useState(false);
  const macroTimerRef = useRef<number | null>(null);

  // Macro Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDurationSec, setRecordingDurationSec] = useState(0);
  const recordedStepsRef = useRef<MacroStep[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordLastSampleRef = useRef<number>(0);

  // Protocol Auto-Probe State
  const [probingProtocolName, setProbingProtocolName] = useState<string | null>(null);
  const probeTimerRef = useRef<number | null>(null);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  const calibrationRef = useRef(calibration);
  calibrationRef.current = calibration;
  const activeProfileRef = useRef(activeProfile);
  activeProfileRef.current = activeProfile;
  const bleStatusRef = useRef(bleState.status);
  bleStatusRef.current = bleState.status;
  const activeCharRef = useRef(bleState.activeCharacteristicUuid);
  activeCharRef.current = bleState.activeCharacteristicUuid;

  const appendPacketLog = useCallback(
    (bytes: Uint8Array, summary: string, mode: 'ble' | 'virtual') => {
      const hex = formatHexBytes(bytes);
      const now = new Date();
      const timestamp = now.toTimeString().slice(0, 8);
      const entry: PacketLogEntry = {
        id: logSeqRef.current++,
        timestamp,
        hex,
        summary,
        mode,
      };
      setPacketLogs((prev) => [entry, ...prev].slice(0, 30));
    },
    []
  );

  const lastLoggedHexRef = useRef<string>('');

  const flushCurrentControlPacket = useCallback(
    (curr: ControlState) => {
      const cal = calibrationRef.current;
      const prof = activeProfileRef.current;
      const bytes = encodeControlPacket(curr, cal, prof);
      const hex = formatHexBytes(bytes);

      if (bleStatusRef.current === 'connected' && activeCharRef.current) {
        void bleClientRef.current
          ?.sendPacket(bytes, cal.writeMode)
          .then((res) => {
            if (res.sent) {
              setBleState((prev) => ({
                ...prev,
                packetsSent: prev.packetsSent + 1,
                lastPacketHex: hex,
                lastWriteMethod: res.method,
                txError: null,
              }));
            } else if (res.error) {
              setBleState((prev) => ({
                ...prev,
                txError: res.error,
              }));
            }
          });
      }

      if (hex !== lastLoggedHexRef.current) {
        lastLoggedHexRef.current = hex;
        const summary = `T:${Math.round(curr.throttle * 100)}% S:${Math.round(
          curr.steering * 100
        )}%${curr.headlights ? ' L' : ''}${curr.boost ? ' BOOST' : ''}`;
        appendPacketLog(
          bytes,
          summary,
          bleStatusRef.current === 'connected' ? 'ble' : 'virtual'
        );
      }
    },
    [appendPacketLog]
  );

  const updateControl = useCallback(
    (updater: (prev: ControlState) => ControlState) => {
      setControl((prev) => {
        const next = updater(prev);
        controlRef.current = next;
        // Flush immediately so short clicks on Gas/Steer never miss a 40ms interval tick
        flushCurrentControlPacket(next);
        return next;
      });
    },
    [flushCurrentControlPacket]
  );

  // Persist user preferences to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.calibration, JSON.stringify(calibration));
    } catch {
      // ignore storage quota errors
    }
  }, [calibration]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
      localStorage.setItem(STORAGE_KEYS.activeProfileId, JSON.stringify(activeProfileId));
    } catch {
      // ignore
    }
  }, [profiles, activeProfileId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.extraUuids, JSON.stringify(extraServiceUuids));
    } catch {
      // ignore
    }
  }, [extraServiceUuids]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.customMacros, JSON.stringify(customMacros));
    } catch {
      // ignore
    }
  }, [customMacros]);

  // Auto-unlock browser AudioContext on first user interaction so engine SFX roar immediately
  useEffect(() => {
    const unlock = () => {
      if (!rcAudio.isMuted()) {
        rcAudio.unlockAndStart(true);
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Sync W16 sports car engine audio FX with live driving controls
  useEffect(() => {
    rcAudio.updateControls({
      throttle: control.throttle,
      steering: control.steering,
      boost: control.boost,
      brakeActive: control.brakeActive,
      gearMode: control.gearMode,
    });
    rcAudio.setHorn(control.horn);
  }, [
    control.throttle,
    control.steering,
    control.boost,
    control.brakeActive,
    control.gearMode,
    control.horn,
  ]);

  // Poll simulated engine RPM & gear readout at ~12Hz for the Cockpit display
  useEffect(() => {
    const id = window.setInterval(() => {
      const snap = rcAudio.getTelemetry();
      setEngineRpm(snap.rpm);
      setEngineGear(snap.gear);
    }, 85);
    return () => window.clearInterval(id);
  }, []);

  const stopProbe = useCallback(() => {
    if (probeTimerRef.current !== null) {
      window.clearTimeout(probeTimerRef.current);
      probeTimerRef.current = null;
    }
    setProbingProtocolName(null);
    updateControl((prev) => ({
      ...prev,
      throttle: 0,
      steering: 0,
      boost: false,
      brakeActive: false,
    }));
  }, [updateControl]);

  // Connect & Disconnect Web Bluetooth
  const handleDisconnectBle = useCallback(() => {
    stopProbe();
    bleClientRef.current?.disconnect();
    setBleState((prev) => ({
      ...prev,
      status: 'disconnected',
      deviceName: null,
      deviceId: null,
      serviceCount: 0,
      activeServiceUuid: null,
      activeCharacteristicUuid: null,
      discoveredChars: [],
      lastRxHex: '',
      rxPacketsReceived: 0,
      lastWriteMethod: null,
      txError: null,
      errorMessage: null,
    }));
  }, [stopProbe]);

  const handleConnectBle = useCallback(async () => {
    if (!bleClientRef.current) return;
    setBleState((prev) => ({
      ...prev,
      status: 'scanning',
      txError: null,
      errorMessage: null,
    }));

    try {
      const result = await bleClientRef.current.connect(
        extraServiceUuids,
        filterByName,
        () => {
          setBleState((prev) => ({
            ...prev,
            status: 'disconnected',
            deviceName: null,
            deviceId: null,
            serviceCount: 0,
            activeServiceUuid: null,
            activeCharacteristicUuid: null,
            discoveredChars: [],
            lastRxHex: '',
            rxPacketsReceived: 0,
            lastWriteMethod: null,
          }));
        },
        (rxHex) => {
          setBleState((prev) => ({
            ...prev,
            lastRxHex: rxHex,
            rxPacketsReceived: prev.rxPacketsReceived + 1,
          }));
        }
      );

      rcAudio.playPairedChime();
      const recommended = recommendProfileId(result.deviceName, result.discoveredChars);
      if (recommended) {
        setActiveProfileId(recommended);
        const recProfile = profiles.find((p) => p.id === recommended);
        if (recProfile) {
          activeProfileRef.current = recProfile;
        }
      }

      bleStatusRef.current = 'connected';
      activeCharRef.current = result.activeCharacteristicUuid;

      setBleState((prev) => ({
        ...prev,
        status: 'connected',
        deviceName: result.deviceName,
        deviceId: result.deviceId,
        serviceCount: result.serviceCount,
        activeServiceUuid: result.activeServiceUuid,
        activeCharacteristicUuid: result.activeCharacteristicUuid,
        discoveredChars: result.discoveredChars,
        txError: null,
        errorMessage: result.activeCharacteristicUuid
          ? null
          : `Connected (${result.serviceCount} GATT services visible), but no writable vendor control characteristic was found. Open Bluetooth Lab to add your car's custom Service UUID before pairing.`,
      }));

      if (result.activeCharacteristicUuid) {
        flushCurrentControlPacket(controlRef.current);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Bluetooth pairing was cancelled or failed.';
      setBleState((prev) => ({
        ...prev,
        status: msg.toLowerCase().includes('cancel') ? 'disconnected' : 'error',
        errorMessage: msg.toLowerCase().includes('cancel') ? null : msg,
      }));
    }
  }, [extraServiceUuids, filterByName, flushCurrentControlPacket, profiles]);

  const handlePrimaryBleAction = useCallback(() => {
    if (bleState.status === 'connected') {
      handleDisconnectBle();
    } else if (!bleState.supported) {
      setActiveView('bluetooth');
    } else {
      void handleConnectBle();
    }
  }, [bleState.status, bleState.supported, handleConnectBle, handleDisconnectBle]);

  // Continuous Keep-Alive Heartbeat TX Loop (required by BLE RC chips so motor watchdog doesn't time out)
  useEffect(() => {
    const intervalMs = Math.max(25, Math.round(1000 / calibration.txRateHz));

    const timer = window.setInterval(() => {
      flushCurrentControlPacket(controlRef.current);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [calibration.txRateHz, flushCurrentControlPacket]);

  // Test Pulse & Protocol Auto-Probe
  const handleTestPulse = useCallback(() => {
    updateControl((prev) => ({
      ...prev,
      throttle: 0.85,
      steering: 0,
      headlights: !prev.headlights,
      brakeActive: false,
    }));
    window.setTimeout(() => {
      updateControl((prev) => ({
        ...prev,
        throttle: 0,
        steering: 0,
      }));
    }, 650);
  }, [updateControl]);

  const handleStartProbe = useCallback(() => {
    stopProbe();
    const probeProfiles = profiles.filter((p) => p.packetFormat !== 'custom-template');
    if (probeProfiles.length === 0) return;

    let idx = 0;

    const stepProbe = () => {
      if (idx >= probeProfiles.length) {
        stopProbe();
        return;
      }
      const target = probeProfiles[idx];
      idx += 1;
      setActiveProfileId(target.id);
      activeProfileRef.current = target;
      setProbingProtocolName(target.name);

      updateControl((prev) => ({
        ...prev,
        throttle: 0.85,
        steering: idx % 2 === 0 ? 0.35 : -0.35,
        headlights: true,
        boost: true,
        brakeActive: false,
      }));

      probeTimerRef.current = window.setTimeout(() => {
        updateControl((prev) => ({
          ...prev,
          throttle: 0,
          steering: 0,
          boost: false,
        }));
        probeTimerRef.current = window.setTimeout(stepProbe, 260);
      }, 950);
    };

    stepProbe();
  }, [profiles, stopProbe, updateControl]);

  // Keyboard Controls (WASD / Arrow Keys + Space + L + H + B + 1/2/3)
  const pressedKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const recomputeFromKeys = () => {
      const keys = pressedKeysRef.current;
      let throttle = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 1;

      let steering = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) steering -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) steering += 1;

      const brakeActive = keys.has('Space');
      const horn = keys.has('KeyH');
      const boost = keys.has('KeyB') || keys.has('ShiftLeft') || keys.has('ShiftRight');

      updateControl((prev) => ({
        ...prev,
        throttle,
        steering,
        brakeActive,
        horn,
        boost,
      }));
    };

    const isTextInput = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(e.target)) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      if (e.code === 'KeyL') {
        rcAudio.playClick(760);
        updateControl((prev) => ({ ...prev, headlights: !prev.headlights }));
        return;
      }
      if (e.code === 'Digit1') {
        rcAudio.playClick(520);
        updateControl((prev) => ({ ...prev, gearMode: 'cruise' }));
        return;
      }
      if (e.code === 'Digit2') {
        rcAudio.playClick(640);
        updateControl((prev) => ({ ...prev, gearMode: 'sport' }));
        return;
      }
      if (e.code === 'Digit3') {
        rcAudio.playClick(780);
        updateControl((prev) => ({ ...prev, gearMode: 'track' }));
        return;
      }

      if (e.code === 'KeyR') {
        setRevving(true);
        rcAudio.setRevving(true);
        return;
      }

      if (
        [
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'Space',
          'KeyH',
          'KeyB',
          'ShiftLeft',
          'ShiftRight',
        ].includes(e.code)
      ) {
        pressedKeysRef.current.add(e.code);
        recomputeFromKeys();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyR') {
        setRevving(false);
        rcAudio.setRevving(false);
        return;
      }
      if (pressedKeysRef.current.has(e.code)) {
        pressedKeysRef.current.delete(e.code);
        recomputeFromKeys();
      }
    };

    const onBlur = () => {
      setRevving(false);
      rcAudio.setRevving(false);
      if (pressedKeysRef.current.size > 0) {
        pressedKeysRef.current.clear();
        recomputeFromKeys();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [updateControl]);

  // Mobile Gyroscope Tilt Steering
  useEffect(() => {
    if (!gyroEnabled) return;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      const rawTilt = e.gamma ?? 0;
      const clamped = Math.max(-35, Math.min(35, rawTilt));
      const norm = Math.abs(clamped) < 3 ? 0 : clamped / 35;
      updateControl((prev) => ({ ...prev, steering: norm }));
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      updateControl((prev) => ({ ...prev, steering: 0 }));
    };
  }, [gyroEnabled, updateControl]);

  const handleToggleGyro = async () => {
    if (gyroEnabled) {
      setGyroEnabled(false);
      return;
    }
    const devOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        if (res === 'granted') {
          setGyroEnabled(true);
        }
      } catch {
        setGyroEnabled(false);
      }
    } else {
      setGyroEnabled(true);
    }
  };

  // Stunt Macro Playback Engine
  const stopMacro = useCallback(() => {
    if (macroTimerRef.current !== null) {
      window.clearTimeout(macroTimerRef.current);
      macroTimerRef.current = null;
    }
    setActiveMacroId(null);
    updateControl((prev) => ({
      ...prev,
      throttle: 0,
      steering: 0,
      horn: false,
      boost: false,
      brakeActive: false,
    }));
  }, [updateControl]);

  const runMacro = useCallback(
    (macro: StuntMacro) => {
      stopMacro();
      setActiveMacroId(macro.id);
      setActiveView('cockpit');

      let stepIdx = 0;

      const executeNext = () => {
        if (stepIdx >= macro.steps.length) {
          if (loopMacro) {
            stepIdx = 0;
          } else {
            stopMacro();
            return;
          }
        }

        const step = macro.steps[stepIdx];
        stepIdx += 1;

        updateControl((prev) => ({
          ...prev,
          throttle: step.throttle,
          steering: step.steering,
          headlights: step.headlights ?? prev.headlights,
          horn: Boolean(step.horn),
          boost: Boolean(step.boost),
          brakeActive: Boolean(step.brakeActive),
        }));

        macroTimerRef.current = window.setTimeout(executeNext, step.durationMs);
      };

      executeNext();
    },
    [loopMacro, stopMacro, updateControl]
  );

  // Macro Recorder Loop
  const stopRecording = useCallback(() => {
    setIsRecording(false);
    const steps = recordedStepsRef.current;
    if (steps.length > 0) {
      const totalMs = steps.reduce((acc, s) => acc + s.durationMs, 0);
      const newMacro: StuntMacro = {
        id: `custom-${Date.now()}`,
        name: `Custom Run #${customMacros.length + 1}`,
        subtitle: 'Recorded live from cockpit inputs',
        durationSec: Math.max(0.5, totalMs / 1000),
        isCustom: true,
        steps,
      };
      setCustomMacros((prev) => [newMacro, ...prev]);
    }
    recordedStepsRef.current = [];
    setRecordingDurationSec(0);
  }, [customMacros.length]);

  useEffect(() => {
    if (!isRecording) return;

    recordStartRef.current = performance.now();
    recordLastSampleRef.current = performance.now();
    recordedStepsRef.current = [];

    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.round(now - recordLastSampleRef.current);
      recordLastSampleRef.current = now;

      const curr = controlRef.current;
      recordedStepsRef.current.push({
        durationMs: Math.max(40, dt),
        throttle: curr.throttle,
        steering: curr.steering,
        headlights: curr.headlights,
        horn: curr.horn,
        boost: curr.boost,
        brakeActive: curr.brakeActive,
      });

      const elapsedSec = (now - recordStartRef.current) / 1000;
      setRecordingDurationSec(elapsedSec);
      if (elapsedSec >= 15) {
        stopRecording();
      }
    }, 80);

    return () => window.clearInterval(interval);
  }, [isRecording, stopRecording]);

  const activeStuntName =
    [...BUILTIN_STUNTS, ...customMacros].find((m) => m.id === activeMacroId)?.name ?? null;

  return (
    <div className="min-h-screen bg-[#080D17] text-slate-100 flex flex-col">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        bleStatus={bleState.status}
        onPrimaryBleAction={handlePrimaryBleAction}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        {activeView === 'cockpit' ? (
          <div className="space-y-4">
            {/* Live Paired Hardware Diagnostic & Protocol Switcher Bar */}
            {bleState.status === 'connected' || bleState.errorMessage ? (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                  bleState.txError || !bleState.activeCharacteristicUuid
                    ? 'border-amber-500/45 bg-amber-500/10 text-amber-100'
                    : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  {bleState.txError || !bleState.activeCharacteristicUuid ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <BluetoothConnected className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  <span className="font-semibold">
                    {bleState.deviceName || 'BLE Device'}
                  </span>
                  <span aria-hidden="true">·</span>
                  {bleState.activeCharacteristicUuid ? (
                    <span className="font-mono text-[11px] tabular-nums">
                      Char {shortUuid(bleState.activeCharacteristicUuid)} · TX {bleState.packetsSent}
                      {bleState.lastRxHex ? ` · RX ${bleState.lastRxHex}` : ''}
                    </span>
                  ) : (
                    <span>
                      {bleState.errorMessage || 'No writable characteristic found.'}
                    </span>
                  )}
                  {bleState.txError ? (
                    <span className="font-medium text-rose-300">
                      TX Error: {bleState.txError}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Active BLE protocol profile"
                    value={activeProfile.id}
                    onChange={(e) => setActiveProfileId(e.target.value)}
                    className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-white focus:border-[#0077FF] focus:outline-none"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleTestPulse}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Zap className="h-3.5 w-3.5 text-emerald-400" />
                    Pulse
                  </button>

                  {probingProtocolName ? (
                    <button
                      type="button"
                      onClick={stopProbe}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                    >
                      Lock ({probingProtocolName})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartProbe}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0066FF] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1978FF] whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Auto-Probe
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveView('bluetooth')}
                    className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  >
                    Inspect GATT
                  </button>
                </div>
              </div>
            ) : null}

            <TrackArena
              controlRef={controlRef}
              calibration={calibration}
              course={course}
              onChangeCourse={setCourse}
              isBleConnected={bleState.status === 'connected'}
              activeStuntName={activeStuntName}
            />

            <CockpitControls
              control={control}
              onSteeringChange={(steering) =>
                updateControl((prev) => ({ ...prev, steering }))
              }
              onThrottleChange={(throttle) =>
                updateControl((prev) => ({ ...prev, throttle }))
              }
              onToggleHeadlights={() => {
                rcAudio.playClick(760);
                updateControl((prev) => ({ ...prev, headlights: !prev.headlights }));
              }}
              onHornChange={(horn) =>
                updateControl((prev) => ({ ...prev, horn }))
              }
              onBoostChange={(boost) =>
                updateControl((prev) => ({ ...prev, boost }))
              }
              onBrakeChange={(brakeActive) =>
                updateControl((prev) => ({ ...prev, brakeActive }))
              }
              onGearChange={(gearMode: GearMode) => {
                rcAudio.playClick(640);
                updateControl((prev) => ({ ...prev, gearMode }));
              }}
              soundMuted={soundMuted}
              onToggleSound={() => {
                const next = !soundMuted;
                setSoundMuted(next);
                rcAudio.setMuted(next);
              }}
              soundVolume={soundVolume}
              onVolumeChange={(vol) => {
                setSoundVolume(vol);
                rcAudio.setVolume(vol);
                if (vol > 0 && soundMuted) {
                  setSoundMuted(false);
                  rcAudio.setMuted(false);
                }
              }}
              revving={revving}
              onRevChange={(active) => {
                if (active && soundMuted) {
                  setSoundMuted(false);
                  rcAudio.setMuted(false);
                }
                setRevving(active);
                rcAudio.setRevving(active);
              }}
              onIgnitionStart={() => {
                if (soundMuted) {
                  setSoundMuted(false);
                  rcAudio.setMuted(false);
                } else {
                  rcAudio.playEngineStart();
                }
              }}
              engineRpm={engineRpm}
              engineGear={engineGear}
              gyroEnabled={gyroEnabled}
              gyroSupported={gyroSupported}
              onToggleGyro={handleToggleGyro}
              steeringTrim={calibration.steeringTrim}
            />
          </div>
        ) : null}

        {activeView === 'stunts' ? (
          <StuntStudio
            builtinStunts={BUILTIN_STUNTS}
            customMacros={customMacros}
            activeMacroId={activeMacroId}
            loopMacro={loopMacro}
            onToggleLoop={() => setLoopMacro((v) => !v)}
            onRunMacro={runMacro}
            onStopMacro={stopMacro}
            isRecording={isRecording}
            recordingDurationSec={recordingDurationSec}
            onStartRecording={() => setIsRecording(true)}
            onStopRecording={stopRecording}
            onDeleteCustomMacro={(id) =>
              setCustomMacros((prev) => prev.filter((m) => m.id !== id))
            }
            isBleConnected={bleState.status === 'connected'}
          />
        ) : null}

        {activeView === 'bluetooth' ? (
          <BluetoothLab
            bleState={bleState}
            filterByName={filterByName}
            onToggleFilterByName={() => setFilterByName((v) => !v)}
            extraServiceUuids={extraServiceUuids}
            onAddServiceUuid={(raw) => {
              const norm = normalizeUuidInput(raw);
              if (!norm) return false;
              setExtraServiceUuids((prev) =>
                prev.includes(norm) ? prev : [...prev, norm]
              );
              return true;
            }}
            onRemoveServiceUuid={(uuid) =>
              setExtraServiceUuids((prev) => prev.filter((u) => u !== uuid))
            }
            onConnect={handleConnectBle}
            onDisconnect={handleDisconnectBle}
            onSelectCharacteristic={(serviceUuid, characteristicUuid) => {
              const ok = bleClientRef.current?.selectCharacteristic(
                serviceUuid,
                characteristicUuid
              );
              if (ok) {
                setBleState((prev) => ({
                  ...prev,
                  activeServiceUuid: serviceUuid,
                  activeCharacteristicUuid: characteristicUuid,
                  txError: null,
                }));
              }
            }}
            profiles={profiles}
            activeProfile={activeProfile}
            onSelectProfile={setActiveProfileId}
            onUpdateActiveProfile={(patch) =>
              setProfiles((prev) =>
                prev.map((p) =>
                  p.id === activeProfile.id ? { ...p, ...patch } : p
                )
              )
            }
            calibration={calibration}
            onUpdateCalibration={(patch) =>
              setCalibration((prev) => ({ ...prev, ...patch }))
            }
            onSendRawHex={async (bytes) => {
              const hex = formatHexBytes(bytes);
              appendPacketLog(
                bytes,
                'Manual Raw Hex Frame',
                bleState.status === 'connected' ? 'ble' : 'virtual'
              );
              if (
                bleState.status === 'connected' &&
                bleState.activeCharacteristicUuid &&
                bleClientRef.current
              ) {
                const res = await bleClientRef.current.sendPacket(
                  bytes,
                  calibration.writeMode
                );
                if (res.sent) {
                  setBleState((prev) => ({
                    ...prev,
                    packetsSent: prev.packetsSent + 1,
                    lastPacketHex: hex,
                    lastWriteMethod: res.method,
                    txError: null,
                  }));
                } else if (res.error) {
                  setBleState((prev) => ({ ...prev, txError: res.error }));
                }
                return res.sent;
              }
              return false;
            }}
            onTestPulse={handleTestPulse}
            probingProtocolName={probingProtocolName}
            onStartProbe={handleStartProbe}
            onStopProbe={stopProbe}
            packetLogs={packetLogs}
          />
        ) : null}
      </main>
    </div>
  );
}
