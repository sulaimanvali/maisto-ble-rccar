import { useState } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  Send,
  SlidersHorizontal,
  AlertTriangle,
  Check,
  Car,
  Zap,
  Sparkles,
} from 'lucide-react';
import { shortUuid, parseRawHexString } from '../lib/bleProtocol';
import type {
  BleConnectionState,
  BleProtocolProfile,
  CalibrationSettings,
  PacketLogEntry,
  ThrottleCurve,
  WriteMode,
} from '../types/rc';

interface BluetoothLabProps {
  bleState: BleConnectionState;
  filterByName: boolean;
  onToggleFilterByName: () => void;
  extraServiceUuids: string[];
  onAddServiceUuid: (uuid: string) => boolean;
  onRemoveServiceUuid: (uuid: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onSelectCharacteristic: (serviceUuid: string, characteristicUuid: string) => void;
  profiles: BleProtocolProfile[];
  activeProfile: BleProtocolProfile;
  onSelectProfile: (profileId: string) => void;
  onUpdateActiveProfile: (patch: Partial<BleProtocolProfile>) => void;
  calibration: CalibrationSettings;
  onUpdateCalibration: (patch: Partial<CalibrationSettings>) => void;
  onSendRawHex: (bytes: Uint8Array) => Promise<boolean>;
  onTestPulse: () => void;
  probingProtocolName: string | null;
  onStartProbe: () => void;
  onStopProbe: () => void;
  packetLogs: PacketLogEntry[];
}

export function BluetoothLab({
  bleState,
  filterByName,
  onToggleFilterByName,
  extraServiceUuids,
  onAddServiceUuid,
  onRemoveServiceUuid,
  onConnect,
  onDisconnect,
  onSelectCharacteristic,
  profiles,
  activeProfile,
  onSelectProfile,
  onUpdateActiveProfile,
  calibration,
  onUpdateCalibration,
  onSendRawHex,
  onTestPulse,
  probingProtocolName,
  onStartProbe,
  onStopProbe,
  packetLogs,
}: BluetoothLabProps) {
  const [uuidInput, setUuidInput] = useState('');
  const [uuidError, setUuidError] = useState<string | null>(null);
  const [rawHexInput, setRawHexInput] = useState('66 80 80 80 80 40 40 99 03 00 00 03 A5');
  const [rawSendNotice, setRawSendNotice] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const isConnected = bleState.status === 'connected';
  const isBusy = bleState.status === 'scanning' || bleState.status === 'connecting';

  const handleAddUuid = () => {
    if (!uuidInput.trim()) return;
    const ok = onAddServiceUuid(uuidInput);
    if (!ok) {
      setUuidError('Enter a 4-char hex UUID (e.g. FFF0) or full 128-bit UUID.');
    } else {
      setUuidError(null);
      setUuidInput('');
    }
  };

  const handleSendRaw = async () => {
    const parsed = parseRawHexString(rawHexInput);
    if (!parsed) {
      setRawSendNotice('Invalid hex bytes. Example: AA FF 80 01');
      return;
    }
    const sent = await onSendRawHex(parsed);
    setRawSendNotice(
      sent
        ? `Sent ${parsed.length} bytes over Bluetooth.`
        : 'Previewed packet in monitor (pair Bluetooth car to transmit over radio).'
    );
  };

  const curves: Array<{ id: ThrottleCurve; label: string }> = [
    { id: 'smooth', label: 'Smooth' },
    { id: 'linear', label: 'Linear' },
    { id: 'aggressive', label: 'Aggressive' },
  ];

  const writeModes: Array<{ id: WriteMode; label: string }> = [
    { id: 'auto', label: 'Auto' },
    { id: 'without-response', label: 'No Response' },
    { id: 'with-response', label: 'With Response' },
  ];

  return (
    <section className="space-y-6">
      {/* Hardware Pairing Showcase Split */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0D1422] lg:col-span-6">
          {heroImgFailed ? (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#0A1936] via-[#0D1422] to-[#111827] p-6 text-center">
              <Car className="h-12 w-12 text-[#0077FF]" />
              <div className="font-display text-lg font-bold text-white">
                Maisto Tech Bugatti Chiron 1:41
              </div>
              <div className="text-xs text-slate-400">
                Mini Metal Die-Cast Bluetooth Edition
              </div>
            </div>
          ) : (
            <img
              src="/src/assets/images/bugatti_chiron_diecast_hero_1796810184538.jpg"
              alt="Maisto Tech Mini Metal Die-Cast Bugatti Chiron 1:41 Bluetooth RC Car"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="h-full min-h-[260px] w-full object-cover"
            />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#080D17] via-[#080D17]/75 to-transparent p-5">
            <div className="text-xs text-slate-300">
              Maisto Tech 1:41 Die-Cast Series
              <span aria-hidden="true"> · </span>
              French Racing Blue &amp; Carbon
            </div>
            <h2 className="font-display mt-1 text-xl font-bold text-white">
              Bugatti Chiron Web Bluetooth Link
            </h2>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-[#0D1422] p-5 lg:col-span-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-400">Connection Status</div>
                <div className="font-display mt-0.5 flex items-center gap-2 text-lg font-bold text-white">
                  {isConnected ? (
                    <BluetoothConnected className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <Bluetooth className="h-5 w-5 text-[#0077FF]" />
                  )}
                  <span>
                    {isConnected
                      ? bleState.deviceName || 'Bugatti Chiron Connected'
                      : bleState.status === 'scanning'
                      ? 'Scanning for BLE Devices...'
                      : bleState.status === 'connecting'
                      ? 'Enumerating GATT Services...'
                      : 'Ready to Pair'}
                  </span>
                </div>
              </div>

              {isConnected ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onTestPulse}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 whitespace-nowrap shrink-0"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Test Pulse
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnect}
                    className="min-h-[40px] rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 whitespace-nowrap shrink-0"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!bleState.supported || isBusy}
                  onClick={onConnect}
                  className="min-h-[42px] rounded-xl bg-[#0066FF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1978FF] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isBusy ? 'Connecting...' : 'Scan & Pair Car'}
                </button>
              )}
            </div>

            {!bleState.supported ? (
              <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  Web Bluetooth is not enabled in this browser. Open this app in desktop Chrome, Microsoft Edge, or Chrome on Android over HTTPS to pair with the physical car. You can still drive and record stunts in Virtual Track Mode.
                </div>
              </div>
            ) : null}

            {bleState.errorMessage || bleState.txError ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                {bleState.txError || bleState.errorMessage}
              </div>
            ) : null}

            {isConnected ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs">
                <div className="text-sky-100">
                  {probingProtocolName
                    ? `Probing: ${probingProtocolName} — click Lock if the car moves or lights up!`
                    : 'Paired and not moving? Auto-probe scans all known Maisto / 1:41 BLE protocols.'}
                </div>
                {probingProtocolName ? (
                  <button
                    type="button"
                    onClick={onStopProbe}
                    className="min-h-[34px] rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                  >
                    Lock Protocol &amp; Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartProbe}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0066FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1978FF] whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto-Probe Protocols
                  </button>
                )}
              </div>
            ) : null}

            <div className="space-y-3 border-t border-slate-800/80 pt-4">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-slate-300">
                <span>Only show Maisto RC cars in Bluetooth dialog</span>
                <input
                  type="checkbox"
                  checked={filterByName}
                  onChange={onToggleFilterByName}
                  className="h-4 w-4 accent-[#0066FF]"
                />
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-400">
                  Add Custom BLE Service UUID (if not listed after pairing)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={uuidInput}
                    onChange={(e) => setUuidInput(e.target.value)}
                    placeholder="e.g. FFF0, AE00, or 128-bit UUID"
                    className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#0077FF] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddUuid}
                    className="min-h-[38px] rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Add UUID
                  </button>
                </div>
                {uuidError ? (
                  <p className="mt-1 text-xs text-rose-400">{uuidError}</p>
                ) : null}
                {extraServiceUuids.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                    {extraServiceUuids.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => onRemoveServiceUuid(u)}
                        className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-1 font-mono text-[11px] text-sky-300 hover:border-rose-500/50 hover:text-rose-300"
                      >
                        {shortUuid(u)} ×
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-4 divide-x divide-slate-800/80 rounded-xl border border-slate-800/80 bg-[#0A101B] py-2.5 text-center">
            <div>
              <div className="text-[11px] text-slate-400">Packets TX</div>
              <div className="font-mono text-sm font-semibold text-white tabular-nums">
                {bleState.packetsSent}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Services</div>
              <div className="font-mono text-sm font-semibold text-white tabular-nums">
                {bleState.serviceCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Active Char</div>
              <div className="font-mono text-sm font-semibold text-sky-400 tabular-nums">
                {bleState.activeCharacteristicUuid
                  ? shortUuid(bleState.activeCharacteristicUuid)
                  : 'None'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">
                {bleState.lastRxHex ? 'Car RX Status' : 'Last TX Frame'}
              </div>
              <div className="font-mono truncate px-2 text-xs font-semibold text-emerald-400 tabular-nums">
                {bleState.lastRxHex || bleState.lastPacketHex || '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Discovered GATT Characteristics (when paired) */}
      {bleState.discoveredChars.length > 0 ? (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0D1422] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Discovered GATT Characteristics
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Select which writable characteristic receives commands (active write mode:{' '}
                <span className="font-mono text-sky-300">
                  {bleState.lastWriteMethod ?? calibration.writeMode}
                </span>
                ).
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {bleState.discoveredChars.map((ch) => {
              const writable = ch.writeWithoutResponse || ch.write;
              const isActive =
                bleState.activeServiceUuid === ch.serviceUuid &&
                bleState.activeCharacteristicUuid === ch.characteristicUuid;
              return (
                <button
                  key={`${ch.serviceUuid}-${ch.characteristicUuid}`}
                  type="button"
                  disabled={!writable}
                  onClick={() =>
                    onSelectCharacteristic(ch.serviceUuid, ch.characteristicUuid)
                  }
                  className={`flex items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                    isActive
                      ? 'border-[#0077FF] bg-[#0066FF]/15 text-white'
                      : writable
                      ? 'border-slate-800 bg-[#0A101B] text-slate-200 hover:border-slate-600'
                      : 'border-slate-800/60 bg-slate-900/40 text-slate-500 opacity-60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold">
                      Svc {shortUuid(ch.serviceUuid)} · Char {shortUuid(ch.characteristicUuid)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {[
                        ch.writeWithoutResponse ? 'WriteNoResp' : null,
                        ch.write ? 'Write' : null,
                        ch.notify ? 'Notify' : null,
                        ch.indicate ? 'Indicate' : null,
                        ch.read ? 'Read' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'No properties'}
                    </div>
                  </div>
                  {isActive ? <Check className="h-4 w-4 shrink-0 text-[#0077FF]" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Protocol Encoder & Chassis Trim Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Protocol Profile & Raw Hex Tester */}
        <div className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0D1422] p-5 lg:col-span-6">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              BLE Packet Protocol Profile
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Match your Maisto 1:41 firmware batch or switch protocols live while testing.
            </p>
          </div>

          <div className="space-y-2">
            {profiles.map((p) => {
              const selected = activeProfile.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProfile(p.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[#0077FF] bg-[#0066FF]/15'
                      : 'border-slate-800/80 bg-[#0A101B] hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{p.name}</span>
                    {selected ? (
                      <span className="text-xs font-medium text-sky-400">Active</span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{p.description}</p>
                </button>
              );
            })}
          </div>

          {activeProfile.packetFormat === 'custom-template' ? (
            <div className="rounded-xl border border-slate-800 bg-[#0A101B] p-3.5">
              <label className="block text-xs font-medium text-slate-300">
                Custom Byte Template ({'{T}'} Throttle · {'{S}'} Steer · {'{A}'} Aux · {'{X}'} XOR)
              </label>
              <input
                type="text"
                value={activeProfile.customTemplate}
                onChange={(e) =>
                  onUpdateActiveProfile({ customTemplate: e.target.value })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-[#0077FF] focus:outline-none"
              />
            </div>
          ) : null}

          <div className="border-t border-slate-800/80 pt-4">
            <label className="block text-xs font-medium text-slate-300">
              Send Raw Hex Test Frame
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={rawHexInput}
                onChange={(e) => setRawHexInput(e.target.value)}
                placeholder="66 80 80 80 80 40 40 99 03 00 00 03 A5"
                className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-[#0077FF] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSendRaw}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
                Send Hex
              </button>
            </div>
            {rawSendNotice ? (
              <p className="mt-1.5 text-xs text-sky-300">{rawSendNotice}</p>
            ) : null}
          </div>
        </div>

        {/* Chassis Trim & Live Packet Monitor */}
        <div className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-800/90 bg-[#0D1422] p-5 lg:col-span-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#0077FF]" />
              <h3 className="font-display text-base font-bold text-white">
                Chassis Trim &amp; Radio Tuning
              </h3>
            </div>

            <div>
              <div className="mb-1.5 text-xs text-slate-300">GATT Write Mode</div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1">
                {writeModes.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onUpdateCalibration({ writeMode: m.id })}
                    className={`min-h-[36px] rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      calibration.writeMode === m.id
                        ? 'bg-[#0066FF] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Steering Center Trim</span>
                <span className="font-mono tabular-nums text-sky-400">
                  {calibration.steeringTrim > 0
                    ? `+${calibration.steeringTrim}`
                    : calibration.steeringTrim}
                </span>
              </div>
              <input
                type="range"
                min={-25}
                max={25}
                value={calibration.steeringTrim}
                onChange={(e) =>
                  onUpdateCalibration({ steeringTrim: Number(e.target.value) })
                }
                className="rc-slider mt-2 w-full"
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs text-slate-300">Throttle Response Curve</div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1">
                {curves.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onUpdateCalibration({ throttleCurve: c.id })}
                    className={`min-h-[36px] rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                      calibration.throttleCurve === c.id
                        ? 'bg-[#0066FF] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-[#0A101B] px-3.5 py-2.5 text-xs text-slate-300">
                <span>Invert Steering</span>
                <input
                  type="checkbox"
                  checked={calibration.invertSteering}
                  onChange={(e) =>
                    onUpdateCalibration({ invertSteering: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0066FF]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-[#0A101B] px-3.5 py-2.5 text-xs text-slate-300">
                <span>Invert Throttle</span>
                <input
                  type="checkbox"
                  checked={calibration.invertThrottle}
                  onChange={(e) =>
                    onUpdateCalibration({ invertThrottle: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0066FF]"
                />
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Transmit Rate</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {calibration.txRateHz} Hz
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={40}
                step={5}
                value={calibration.txRateHz}
                onChange={(e) =>
                  onUpdateCalibration({ txRateHz: Number(e.target.value) })
                }
                className="rc-slider mt-2 w-full"
              />
            </div>
          </div>

          <div className="border-t border-slate-800/80 pt-4">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-200">Recent TX Frames</span>
              <span>Hex Byte Stream</span>
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#080C16] p-3 font-mono text-xs">
              {packetLogs.length === 0 ? (
                <div className="text-slate-500">
                  Drive in Cockpit or send a test frame to inspect packets.
                </div>
              ) : (
                packetLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 tabular-nums"
                  >
                    <span className="text-slate-500">{entry.timestamp}</span>
                    <span className="font-semibold text-sky-300">{entry.hex}</span>
                    <span className="truncate text-slate-400">{entry.summary}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
