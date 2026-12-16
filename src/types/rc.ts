export type GearMode = 'cruise' | 'sport' | 'track';

export type PacketFormat =
  | 'maisto-ae03-13byte'
  | 'maisto-4byte'
  | 'ruixing-5byte'
  | 'sl-8byte'
  | 'qcar-aes16'
  | 'bitmask-2byte'
  | 'ascii-uart'
  | 'custom-template';

export type WriteMode = 'auto' | 'without-response' | 'with-response';

export type ThrottleCurve = 'linear' | 'smooth' | 'aggressive';

export type TrackCourse = 'slalom' | 'gymkhana' | 'oval';

export type AppView = 'cockpit' | 'stunts' | 'bluetooth';

export interface ControlState {
  throttle: number; // -1.0 (full reverse) to +1.0 (full forward)
  steering: number; // -1.0 (full left) to +1.0 (full right)
  headlights: boolean;
  brakeActive: boolean;
  horn: boolean;
  boost: boolean;
  gearMode: GearMode;
}

export interface CalibrationSettings {
  steeringTrim: number; // -25 to +25
  invertSteering: boolean;
  invertThrottle: boolean;
  throttleCurve: ThrottleCurve;
  txRateHz: number; // 15 to 40
  keepAlive: boolean;
  writeMode: WriteMode;
}

export interface BleProtocolProfile {
  id: string;
  name: string;
  description: string;
  packetFormat: PacketFormat;
  headerByte: number; // e.g. 0x66 or 0xAA
  neutralThrottle: number; // e.g. 0x80 or 0x00
  neutralSteering: number; // e.g. 0x80 or 0x00
  customTemplate: string; // e.g. "66 {S} 80 {T} 80 00 {X} 99 00 00 00 00 A5"
}

export interface DiscoveredCharacteristic {
  serviceUuid: string;
  characteristicUuid: string;
  write: boolean;
  writeWithoutResponse: boolean;
  notify: boolean;
  indicate: boolean;
  read: boolean;
}

export interface PacketLogEntry {
  id: number;
  timestamp: string;
  hex: string;
  summary: string;
  mode: 'ble' | 'virtual';
}

export type BleStatus = 'disconnected' | 'scanning' | 'connecting' | 'connected' | 'error';

export interface BleConnectionState {
  supported: boolean;
  status: BleStatus;
  deviceName: string | null;
  deviceId: string | null;
  serviceCount: number;
  activeServiceUuid: string | null;
  activeCharacteristicUuid: string | null;
  discoveredChars: DiscoveredCharacteristic[];
  packetsSent: number;
  lastPacketHex: string;
  lastRxHex: string;
  rxPacketsReceived: number;
  lastWriteMethod: 'writeWithoutResponse' | 'writeWithResponse' | null;
  txError: string | null;
  errorMessage: string | null;
}

export interface MacroStep {
  durationMs: number;
  throttle: number;
  steering: number;
  headlights?: boolean;
  horn?: boolean;
  boost?: boolean;
  brakeActive?: boolean;
}

export interface StuntMacro {
  id: string;
  name: string;
  subtitle: string;
  durationSec: number;
  isCustom?: boolean;
  steps: MacroStep[];
}

export interface ArenaTelemetry {
  speedKmh: number;
  steeringDeg: number;
  motorLoadPct: number;
  lapTimeMs: number;
  bestLapMs: number | null;
  conesHit: number;
  totalCones: number;
  lapsCompleted: number;
}
