import { aes128EcbEncryptBlock } from './aes128ecb';
import type {
  BleProtocolProfile,
  CalibrationSettings,
  ControlState,
  DiscoveredCharacteristic,
  GearMode,
  WriteMode,
} from '../types/rc';

// Minimal Web Bluetooth DOM type augmentations so TypeScript compiles without external @types packages
export interface WebBluetoothCharacteristic {
  uuid: string;
  value?: DataView;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    indicate?: boolean;
    read: boolean;
  };
  startNotifications?: () => Promise<WebBluetoothCharacteristic>;
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValue: (value: BufferSource) => Promise<void>;
}

export interface WebBluetoothService {
  uuid: string;
  getCharacteristics(): Promise<WebBluetoothCharacteristic[]>;
}

export interface WebBluetoothGattServer {
  connected: boolean;
  connect(): Promise<WebBluetoothGattServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<WebBluetoothService[]>;
}

export interface WebBluetoothDevice {
  id: string;
  name?: string;
  gatt?: WebBluetoothGattServer;
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}

interface WebBluetoothNavigator extends Navigator {
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ namePrefix?: string; services?: string[] }>;
      optionalServices?: string[];
    }): Promise<WebBluetoothDevice>;
  };
}

const STANDARD_SIG_NON_CONTROL_SERVICES = new Set([
  '00001800-0000-1000-8000-00805f9b34fb', // Generic Access
  '00001801-0000-1000-8000-00805f9b34fb', // Generic Attribute
  '0000180a-0000-1000-8000-00805f9b34fb', // Device Info
  '0000180f-0000-1000-8000-00805f9b34fb', // Battery
]);

// Common vendor BLE service UUIDs used by Maisto Tech / Ruixing / Telink / Beken / Jieli / BrandBase / HM-10 toy RC controllers
export const KNOWN_RC_SERVICE_UUIDS: string[] = [
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ffe5-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ae3a-0000-1000-8000-00805f9b34fb',
  '0000ffb0-0000-1000-8000-00805f9b34fb',
  '0000ffd0-0000-1000-8000-00805f9b34fb',
  '0000ffa0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ff10-0000-1000-8000-00805f9b34fb',
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000fe00-0000-1000-8000-00805f9b34fb',
  '0000fc00-0000-1000-8000-00805f9b34fb',
  '0000fee0-0000-1000-8000-00805f9b34fb',
  '0000fee9-0000-1000-8000-00805f9b34fb',
  '0000f000-0000-1000-8000-00805f9b34fb',
  '0000fff5-0000-1000-8000-00805f9b34fb',
  '00001800-0000-1000-8000-00805f9b34fb',
  '00001801-0000-1000-8000-00805f9b34fb',
  '0000180a-0000-1000-8000-00805f9b34fb',
  '0000180f-0000-1000-8000-00805f9b34fb',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART Service
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // Microchip / ISSC Transparent UART
  '00010203-0405-0607-0809-0a0b0c0d1910', // Telink Custom SPP/Control
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Generic BLE Vendor
  'd44bc439-abfd-45a2-b575-925416129600', // BrandBase / QCAR Control UUID
];

// AES-128-ECB key used by QCAR / BrandBase / 1:41 Die-Cast BLE cars
const QCAR_AES_KEY = new Uint8Array([
  0x34, 0x52, 0x2a, 0x5b, 0x7a, 0x6e, 0x49, 0x2c,
  0x08, 0x09, 0x0a, 0x9d, 0x8d, 0x2a, 0x23, 0xf8,
]);

export const DEFAULT_PROTOCOL_PROFILES: BleProtocolProfile[] = [
  {
    id: 'maisto-ae03-13byte',
    name: 'Maisto Bugatti 1:41 Native (13-Byte · AE03)',
    description:
      'Verified Maisto TECH protocol (Svc 0xAE30 / Char 0xAE03): 0x66 [Steer] 80 [Throttle] 80 [Flags] [XOR1] 99 [Aux] 00 00 [XOR2] A5.',
    packetFormat: 'maisto-ae03-13byte',
    headerByte: 0x66,
    neutralThrottle: 0x80,
    neutralSteering: 0x80,
    customTemplate: '66 {S} 80 {T} 80 00 {X} 99 00 00 00 00 A5',
  },
  {
    id: 'ruixing-5byte',
    name: 'Ruixing / Maisto Legacy (5-Byte)',
    description: 'Header 0x51 with directional flag, 0–100 scalar speed, steering offset, and XOR checksum.',
    packetFormat: 'ruixing-5byte',
    headerByte: 0x51,
    neutralThrottle: 0x00,
    neutralSteering: 0x00,
    customTemplate: '51 {T} {S} {A} {X}',
  },
  {
    id: 'sl-8byte',
    name: '1:41 Die-Cast 8-Byte (SL / FFF1)',
    description: '8-byte unencrypted state frame used by BK3432 / TLSR 1:41 Bluetooth die-cast cars.',
    packetFormat: 'sl-8byte',
    headerByte: 0x01,
    neutralThrottle: 0x00,
    neutralSteering: 0x00,
    customTemplate: '01 {T} {S} {A}',
  },
  {
    id: 'qcar-aes16',
    name: 'BrandBase / QCAR AES-16 (CTL)',
    description: '16-byte AES-128-ECB encrypted "CTL" command block used by QCAR / d44bc439 BLE cars.',
    packetFormat: 'qcar-aes16',
    headerByte: 0x00,
    neutralThrottle: 0x00,
    neutralSteering: 0x00,
    customTemplate: '00 43 54 4C',
  },
  {
    id: 'maisto-4byte',
    name: 'Maisto Proportional (4-Byte)',
    description: 'Header 0xAA, centered 0x80 throttle & steering bytes, plus auxiliary light/horn/boost bitmask.',
    packetFormat: 'maisto-4byte',
    headerByte: 0xaa,
    neutralThrottle: 0x80,
    neutralSteering: 0x80,
    customTemplate: 'AA {T} {S} {A}',
  },
  {
    id: 'bitmask-2byte',
    name: 'Classic Bitmask (2-Byte)',
    description: 'Compact 2-byte command: directional/light bitmask byte followed by PWM speed byte.',
    packetFormat: 'bitmask-2byte',
    headerByte: 0x00,
    neutralThrottle: 0x00,
    neutralSteering: 0x00,
    customTemplate: '{A} {T}',
  },
  {
    id: 'ascii-uart',
    name: 'Transparent UART (ASCII)',
    description: 'Human-readable serial commands for HM-10 / Nordic UART bridge modules.',
    packetFormat: 'ascii-uart',
    headerByte: 0x00,
    neutralThrottle: 0x00,
    neutralSteering: 0x00,
    customTemplate: 'T:{T},S:{S}',
  },
  {
    id: 'custom-template',
    name: 'Custom Hex Frame',
    description: 'Define exact hex byte structure with {T} throttle, {S} steering, {A} aux, and {X} XOR checksum.',
    packetFormat: 'custom-template',
    headerByte: 0xaa,
    neutralThrottle: 0x80,
    neutralSteering: 0x80,
    customTemplate: 'AA {T} {S} {A} {X}',
  },
];

export const GEAR_MULTIPLIERS: Record<GearMode, number> = {
  cruise: 0.42,
  sport: 0.74,
  track: 1.0,
};

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as WebBluetoothNavigator).bluetooth);
}

export function normalizeUuidInput(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (/^[0-9a-f]{4}$/.test(cleaned)) {
    return `0000${cleaned}-0000-1000-8000-00805f9b34fb`;
  }
  if (/^0x[0-9a-f]{4}$/.test(cleaned)) {
    return `0000${cleaned.slice(2)}-0000-1000-8000-00805f9b34fb`;
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function shortUuid(uuid: string): string {
  const lower = uuid.toLowerCase();
  if (lower.startsWith('0000') && lower.endsWith('-0000-1000-8000-00805f9b34fb')) {
    return `0x${lower.slice(4, 8).toUpperCase()}`;
  }
  return lower.slice(0, 8).toUpperCase();
}

export function applyCurve(value: number, curve: CalibrationSettings['throttleCurve']): number {
  const clamped = Math.max(-1, Math.min(1, value));
  const sign = Math.sign(clamped);
  const mag = Math.abs(clamped);
  if (curve === 'smooth') {
    return sign * Math.pow(mag, 1.55);
  }
  if (curve === 'aggressive') {
    return sign * Math.pow(mag, 0.72);
  }
  return clamped;
}

export function computeEffectiveControls(
  control: ControlState,
  calibration: CalibrationSettings
): { throttle: number; steering: number } {
  const gearScale = control.boost ? 1.0 : GEAR_MULTIPLIERS[control.gearMode];
  let throttle = applyCurve(control.throttle, calibration.throttleCurve) * gearScale;
  if (control.brakeActive) {
    throttle = 0;
  }
  if (calibration.invertThrottle) {
    throttle = -throttle;
  }

  let steering = control.steering;
  if (calibration.invertSteering) {
    steering = -steering;
  }
  const trimNorm = calibration.steeringTrim / 100;
  steering = Math.max(-1, Math.min(1, steering + trimNorm));

  return {
    throttle: Math.max(-1, Math.min(1, throttle)),
    steering: Math.max(-1, Math.min(1, steering)),
  };
}

export function recommendProfileId(
  deviceName: string,
  discoveredChars: DiscoveredCharacteristic[]
): string | null {
  const upperName = deviceName.toUpperCase();
  const hasAe03 = discoveredChars.some(
    (c) => shortUuid(c.serviceUuid) === '0xAE30' && shortUuid(c.characteristicUuid) === '0xAE03'
  );
  if (
    hasAe03 ||
    upperName.includes('MAISTO') ||
    upperName.includes('BUGATTI') ||
    upperName.includes('CHIRON')
  ) {
    return 'maisto-ae03-13byte';
  }
  const hasD44b = discoveredChars.some((c) =>
    c.characteristicUuid.toLowerCase().startsWith('d44bc439')
  );
  if (hasD44b || upperName.includes('QCAR')) {
    return 'qcar-aes16';
  }
  if (upperName.startsWith('SL-') || upperName.includes('SHELL')) {
    return 'sl-8byte';
  }
  return null;
}

export function encodeControlPacket(
  control: ControlState,
  calibration: CalibrationSettings,
  profile: BleProtocolProfile
): Uint8Array {
  const { throttle, steering } = computeEffectiveControls(control, calibration);

  if (profile.packetFormat === 'maisto-ae03-13byte') {
    // Exact 13-byte frame captured from the official Maisto TECH app on Svc 0xAE30 / Char 0xAE03:
    // [0x66, STEER(00..80..FF), 0x80, THROTTLE(00..80..FF), 0x80, FLAGS(0x40=lights), XOR1, 0x99, AUX(0x03=lights), 0x00, 0x00, XOR2, 0xA5]
    const steerByte = Math.round(
      Math.max(0, Math.min(255, 0x80 + steering * (steering >= 0 ? 127 : 128)))
    );
    const throttleByte = Math.round(
      Math.max(0, Math.min(255, 0x80 + throttle * (throttle >= 0 ? 127 : 128)))
    );
    const flagByte = control.headlights ? 0x40 : 0x00;
    const xor1 = (steerByte ^ 0x80 ^ throttleByte ^ 0x80 ^ flagByte) & 0xff;
    const lightAux = control.headlights ? 0x03 : 0x00;
    const xor2 = (lightAux ^ 0x00 ^ 0x00) & 0xff;

    return new Uint8Array([
      0x66,
      steerByte,
      0x80,
      throttleByte,
      0x80,
      flagByte,
      xor1,
      0x99,
      lightAux,
      0x00,
      0x00,
      xor2,
      0xa5,
    ]);
  }

  const auxByte =
    (control.headlights ? 0x01 : 0x00) |
    (control.horn ? 0x02 : 0x00) |
    (control.boost ? 0x04 : 0x00) |
    (control.brakeActive ? 0x08 : 0x00);

  if (profile.packetFormat === 'qcar-aes16') {
    const fwd = throttle > 0.06 ? 1 : 0;
    const bwd = throttle < -0.06 ? 1 : 0;
    const left = steering < -0.12 ? 1 : 0;
    const right = steering > 0.12 ? 1 : 0;
    const light = control.headlights ? 1 : 0;
    const speedByte =
      fwd || bwd
        ? control.boost || control.gearMode === 'track'
          ? 0x64
          : control.gearMode === 'sport'
          ? 0x50
          : 0x35
        : 0x00;

    const plain = new Uint8Array([
      0x00,
      0x43, // 'C'
      0x54, // 'T'
      0x4c, // 'L'
      fwd,
      bwd,
      left,
      right,
      light,
      speedByte,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
    ]);
    return aes128EcbEncryptBlock(plain, QCAR_AES_KEY);
  }

  if (profile.packetFormat === 'sl-8byte') {
    const fwd = throttle > 0.06 ? 1 : 0;
    const bwd = throttle < -0.06 ? 1 : 0;
    const left = steering < -0.12 ? 1 : 0;
    const right = steering > 0.12 ? 1 : 0;
    const speedByte = Math.round(Math.abs(throttle) * 100);
    const light = control.headlights ? 1 : 0;
    const turbo = control.boost ? 1 : 0;
    return new Uint8Array([
      profile.headerByte & 0xff,
      fwd,
      bwd,
      left,
      right,
      speedByte,
      light,
      turbo,
    ]);
  }

  if (profile.packetFormat === 'maisto-4byte') {
    const tByte = Math.round(
      Math.max(0, Math.min(255, profile.neutralThrottle + throttle * 127))
    );
    const sByte = Math.round(
      Math.max(0, Math.min(255, profile.neutralSteering + steering * 127))
    );
    return new Uint8Array([profile.headerByte & 0xff, tByte, sByte, auxByte]);
  }

  if (profile.packetFormat === 'ruixing-5byte') {
    const dir = throttle > 0.04 ? 0x01 : throttle < -0.04 ? 0x02 : 0x00;
    const speed = Math.round(Math.abs(throttle) * 100);
    const steerMag = Math.round(Math.abs(steering) * 100);
    const steerByte = steering < -0.05 ? steerMag : steering > 0.05 ? 0x80 + steerMag : 0x00;
    const header = profile.headerByte & 0xff;
    const xor = header ^ dir ^ speed ^ steerByte ^ auxByte;
    return new Uint8Array([header, dir, speed, steerByte, (auxByte & 0x0f) | (xor & 0xf0)]);
  }

  if (profile.packetFormat === 'bitmask-2byte') {
    let flags = 0;
    if (throttle > 0.05) flags |= 0x01;
    if (throttle < -0.05) flags |= 0x02;
    if (steering < -0.08) flags |= 0x04;
    if (steering > 0.08) flags |= 0x08;
    if (control.headlights) flags |= 0x10;
    if (control.horn) flags |= 0x20;
    if (control.boost) flags |= 0x40;
    const speed = Math.round(Math.abs(throttle) * 255);
    return new Uint8Array([flags, speed]);
  }

  if (profile.packetFormat === 'ascii-uart') {
    const tVal = Math.round(throttle * 100);
    const sVal = Math.round(steering * 100);
    const line = `T:${tVal},S:${sVal},L:${control.headlights ? 1 : 0},H:${control.horn ? 1 : 0}\n`;
    return new TextEncoder().encode(line);
  }

  // custom-template
  const tByte = Math.round(Math.max(0, Math.min(255, profile.neutralThrottle + throttle * 127)));
  const sByte = Math.round(Math.max(0, Math.min(255, profile.neutralSteering + steering * 127)));
  const tokens = profile.customTemplate.trim().split(/\s+/).filter(Boolean);
  const bytes: number[] = [];
  for (const token of tokens) {
    const up = token.toUpperCase();
    if (up === '{T}') {
      bytes.push(tByte);
    } else if (up === '{S}') {
      bytes.push(sByte);
    } else if (up === '{A}') {
      bytes.push(auxByte);
    } else if (up === '{X}') {
      const xor = bytes.reduce((acc, b) => acc ^ b, 0);
      bytes.push(xor & 0xff);
    } else {
      const parsed = parseInt(up.replace(/^0X/, ''), 16);
      bytes.push(Number.isFinite(parsed) ? parsed & 0xff : 0x00);
    }
  }
  return new Uint8Array(bytes.length > 0 ? bytes : [0xaa, tByte, sByte, auxByte]);
}

export function formatHexBytes(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

export function parseRawHexString(hexInput: string): Uint8Array | null {
  const cleaned = hexInput
    .trim()
    .replace(/0x/gi, '')
    .replace(/[,;-]/g, ' ');
  if (!cleaned) return null;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const bytes: number[] = [];
  for (const token of tokens) {
    if (!/^[0-9a-fA-F]{1,2}$/.test(token)) return null;
    bytes.push(parseInt(token, 16));
  }
  return new Uint8Array(bytes);
}

export class MaistoBleClient {
  private device: WebBluetoothDevice | null = null;
  private server: WebBluetoothGattServer | null = null;
  private charMap = new Map<string, WebBluetoothCharacteristic>();
  private subscribedChars: WebBluetoothCharacteristic[] = [];
  private activeChar: WebBluetoothCharacteristic | null = null;
  private writeInFlight = false;
  private pendingPacket: { bytes: Uint8Array; writeMode: WriteMode } | null = null;
  private fallbackToWithResponse = false;
  private disconnectCallback: (() => void) | null = null;
  private rxCallback: ((hex: string, charUuid: string) => void) | null = null;

  public async connect(
    extraServiceUuids: string[] = [],
    filterMaistoPrefix = true,
    onDisconnect?: () => void,
    onRxTelemetry?: (hex: string, charUuid: string) => void
  ): Promise<{
    deviceName: string;
    deviceId: string;
    serviceCount: number;
    discoveredChars: DiscoveredCharacteristic[];
    activeServiceUuid: string | null;
    activeCharacteristicUuid: string | null;
  }> {
    const nav = navigator as WebBluetoothNavigator;
    if (!nav.bluetooth) {
      throw new Error(
        'Web Bluetooth is unavailable in this browser. Use Chrome, Edge, or Android Chrome over HTTPS.'
      );
    }

    const optionalServices = Array.from(
      new Set([
        ...KNOWN_RC_SERVICE_UUIDS,
        ...extraServiceUuids.map(normalizeUuidInput).filter((u): u is string => Boolean(u)),
      ])
    );

    const requestOptions = filterMaistoPrefix
      ? {
          filters: [
            { namePrefix: 'Maisto' },
            { namePrefix: 'MAISTO' },
            { namePrefix: 'maisto' },
            { namePrefix: 'M8265' },
            { namePrefix: 'MT-' },
          ],
          optionalServices,
        }
      : {
          acceptAllDevices: true,
          optionalServices,
        };

    const device = await nav.bluetooth.requestDevice(requestOptions);
    if (!device.gatt) {
      throw new Error('Selected Bluetooth device does not expose a GATT server.');
    }

    this.disconnect();
    this.device = device;
    this.disconnectCallback = onDisconnect ?? null;
    this.rxCallback = onRxTelemetry ?? null;

    device.addEventListener('gattserverdisconnected', this.handleGattDisconnected);

    const server = await device.gatt.connect();
    this.server = server;

    const services = await server.getPrimaryServices();
    const discoveredChars: DiscoveredCharacteristic[] = [];
    this.charMap.clear();
    this.fallbackToWithResponse = false;

    for (const service of services) {
      let chars: WebBluetoothCharacteristic[] = [];
      try {
        chars = await service.getCharacteristics();
      } catch {
        continue;
      }

      const isStandardSigService = STANDARD_SIG_NON_CONTROL_SERVICES.has(
        service.uuid.toLowerCase()
      );

      for (const ch of chars) {
        const key = `${service.uuid}::${ch.uuid}`;
        this.charMap.set(key, ch);
        const info: DiscoveredCharacteristic = {
          serviceUuid: service.uuid,
          characteristicUuid: ch.uuid,
          write: Boolean(ch.properties.write),
          writeWithoutResponse: Boolean(ch.properties.writeWithoutResponse),
          notify: Boolean(ch.properties.notify),
          indicate: Boolean(ch.properties.indicate),
          read: Boolean(ch.properties.read),
        };
        discoveredChars.push(info);

        // Maisto Bugatti 1:41 requires subscribing to 0xAE05 (Indicate) in 0xAE30 for car status frames
        if (
          !isStandardSigService &&
          (info.notify || info.indicate) &&
          typeof ch.startNotifications === 'function'
        ) {
          try {
            if (typeof ch.addEventListener === 'function') {
              ch.addEventListener('characteristicvaluechanged', this.handleCharacteristicValueChanged);
            }
            await ch.startNotifications();
            this.subscribedChars.push(ch);
          } catch {
            if (typeof ch.removeEventListener === 'function') {
              ch.removeEventListener(
                'characteristicvaluechanged',
                this.handleCharacteristicValueChanged
              );
            }
          }
        }
      }
    }

    // Rank writable characteristics strictly within non-SIG vendor services first
    const writableVendorChars = discoveredChars.filter(
      (c) =>
        (c.writeWithoutResponse || c.write) &&
        !STANDARD_SIG_NON_CONTROL_SERVICES.has(c.serviceUuid.toLowerCase())
    );

    const preferredCharOrder = (c: DiscoveredCharacteristic): number => {
      const charLower = c.characteristicUuid.toLowerCase();
      const svcShort = shortUuid(c.serviceUuid);
      const charShort = shortUuid(c.characteristicUuid);
      if (svcShort === '0xAE30' && charShort === '0xAE03') return 200;
      if (charLower.startsWith('d44bc439')) return 100;
      if (svcShort === '0xFFF0' && (charShort === '0xFFF1' || charShort === '0xFFF2')) return 95;
      if (svcShort === '0xFFE0' && charShort === '0xFFE1') return 90;
      if (svcShort === '0xAE00' && charShort === '0xAE01') return 88;
      if (svcShort === '0xAE3A' && charShort === '0xAE3B') return 86;
      if (['0xFFF0', '0xFFE0', '0xFFE5', '0xAE00', '0xAE30', '0xFFB0'].includes(svcShort)) {
        return c.writeWithoutResponse ? 80 : 75;
      }
      return c.writeWithoutResponse ? 50 : 40;
    };

    writableVendorChars.sort((a, b) => preferredCharOrder(b) - preferredCharOrder(a));
    const chosen = writableVendorChars[0] ?? null;

    this.activeChar = chosen
      ? this.charMap.get(`${chosen.serviceUuid}::${chosen.characteristicUuid}`) ?? null
      : null;

    return {
      deviceName: device.name || 'Maisto Bugatti Chiron 1:41',
      deviceId: device.id,
      serviceCount: services.length,
      discoveredChars,
      activeServiceUuid: chosen ? chosen.serviceUuid : null,
      activeCharacteristicUuid: chosen ? chosen.characteristicUuid : null,
    };
  }

  private handleCharacteristicValueChanged = (event: Event) => {
    const target = event.target as WebBluetoothCharacteristic | null;
    const view = target?.value;
    if (!view || !this.rxCallback) return;
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    this.rxCallback(formatHexBytes(bytes), target.uuid);
  };

  private handleGattDisconnected = () => {
    this.cleanupSubscriptions();
    this.activeChar = null;
    this.server = null;
    this.writeInFlight = false;
    this.pendingPacket = null;
    if (this.disconnectCallback) {
      this.disconnectCallback();
    }
  };

  private cleanupSubscriptions() {
    for (const ch of this.subscribedChars) {
      if (typeof ch.removeEventListener === 'function') {
        ch.removeEventListener('characteristicvaluechanged', this.handleCharacteristicValueChanged);
      }
    }
    this.subscribedChars = [];
  }

  public selectCharacteristic(serviceUuid: string, characteristicUuid: string): boolean {
    const ch = this.charMap.get(`${serviceUuid}::${characteristicUuid}`);
    if (!ch) return false;
    this.activeChar = ch;
    this.fallbackToWithResponse = false;
    return true;
  }

  public async sendPacket(
    bytes: Uint8Array,
    writeMode: WriteMode = 'auto'
  ): Promise<{
    sent: boolean;
    method: 'writeWithoutResponse' | 'writeWithResponse' | null;
    error: string | null;
  }> {
    if (!this.activeChar || !this.server?.connected) {
      return { sent: false, method: null, error: null };
    }

    // Coalesce latest frame if a GATT write is already in flight so button clicks are never lost
    if (this.writeInFlight) {
      this.pendingPacket = { bytes: new Uint8Array(bytes), writeMode };
      return { sent: false, method: null, error: null };
    }

    return this.executeWrite(bytes, writeMode);
  }

  private async executeWrite(
    bytes: Uint8Array,
    writeMode: WriteMode
  ): Promise<{
    sent: boolean;
    method: 'writeWithoutResponse' | 'writeWithResponse' | null;
    error: string | null;
  }> {
    if (!this.activeChar || !this.server?.connected) {
      return { sent: false, method: null, error: null };
    }

    this.writeInFlight = true;
    let usedMethod: 'writeWithoutResponse' | 'writeWithResponse' | null = null;
    let errorMsg: string | null = null;

    try {
      const bufferCopy = new Uint8Array(bytes).buffer;
      const ch = this.activeChar;

      const preferWithoutResp =
        writeMode === 'without-response' ||
        (writeMode === 'auto' &&
          !this.fallbackToWithResponse &&
          ch.properties.writeWithoutResponse);

      if (preferWithoutResp && typeof ch.writeValueWithoutResponse === 'function') {
        try {
          usedMethod = 'writeWithoutResponse';
          await ch.writeValueWithoutResponse(bufferCopy);
        } catch (err) {
          if (writeMode === 'auto' && ch.properties.write && typeof ch.writeValueWithResponse === 'function') {
            this.fallbackToWithResponse = true;
            usedMethod = 'writeWithResponse';
            await ch.writeValueWithResponse(bufferCopy);
          } else {
            throw err;
          }
        }
      } else if (
        (writeMode === 'with-response' || ch.properties.write) &&
        typeof ch.writeValueWithResponse === 'function'
      ) {
        usedMethod = 'writeWithResponse';
        await ch.writeValueWithResponse(bufferCopy);
      } else {
        usedMethod = 'writeWithResponse';
        await ch.writeValue(bufferCopy);
      }

      return { sent: true, method: usedMethod, error: null };
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'GATT write failed';
      return { sent: false, method: usedMethod, error: errorMsg };
    } finally {
      this.writeInFlight = false;
      const next = this.pendingPacket;
      this.pendingPacket = null;
      if (next && this.server?.connected && this.activeChar) {
        void this.executeWrite(next.bytes, next.writeMode);
      }
    }
  }

  public disconnect(): void {
    this.cleanupSubscriptions();
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.handleGattDisconnected);
    }
    if (this.server?.connected) {
      try {
        this.server.disconnect();
      } catch {
        // Ignore disconnect errors on stale GATT handles
      }
    }
    this.device = null;
    this.server = null;
    this.activeChar = null;
    this.charMap.clear();
    this.writeInFlight = false;
    this.pendingPacket = null;
    this.fallbackToWithResponse = false;
    this.rxCallback = null;
  }
}
