import { PermissionsAndroid, Platform } from "react-native";
import { BleManager, type Characteristic, type Device } from "react-native-ble-plx";
import { chunks, toBase64 } from "./logic/escpos";

/**
 * Printing to a 58 mm Bluetooth Low Energy (BLE) thermal printer.
 * Many cheap printers speak BLE as well as classic Bluetooth; this module covers BLE only.
 * If the printer bought for the counter is classic-only, a classic Bluetooth module replaces this file.
 */
let manager: BleManager | null = null;
const ble = () => (manager ??= new BleManager());

export type FoundPrinter = { id: string; name: string };

async function askPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  const wanted =
    Number(Platform.Version) >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

/** Look for nearby printers for a few seconds. Devices without a name are skipped. */
export async function scanPrinters(onFound: (p: FoundPrinter) => void, ms = 8000): Promise<void> {
  if (!(await askPermissions())) throw new Error("Bluetooth permission was not given");
  const seen = new Set<string>();
  await ble().startDeviceScan(null, null, (err, d) => {
    if (err || !d) return;
    const name = d.name ?? d.localName;
    if (!name || seen.has(d.id)) return;
    seen.add(d.id);
    onFound({ id: d.id, name });
  });
  await new Promise((r) => setTimeout(r, ms));
  await ble().stopDeviceScan();
}

let cached: { deviceId: string; device: Device; ch: Characteristic } | null = null;

async function writable(deviceId: string): Promise<{ device: Device; ch: Characteristic }> {
  if (cached?.deviceId === deviceId && (await ble().isDeviceConnected(deviceId))) return cached;
  const device = await ble().connectToDevice(deviceId, { timeout: 10_000 });
  await device.discoverAllServicesAndCharacteristics();
  try {
    await device.requestMTU(185);
  } catch {
    // Older printers keep the default size; chunks below stay small enough either way.
  }
  for (const s of await device.services()) {
    for (const ch of await s.characteristics()) {
      if (ch.isWritableWithoutResponse || ch.isWritableWithResponse) {
        cached = { deviceId, device, ch };
        return cached;
      }
    }
  }
  await device.cancelConnection();
  throw new Error("This Bluetooth device can't take print data");
}

/** Send ESC/POS bytes to the printer chosen in Settings. */
export async function printBytes(deviceId: string, bytes: Uint8Array): Promise<void> {
  if (!(await askPermissions())) throw new Error("Bluetooth permission was not given");
  const { ch } = await writable(deviceId);
  for (const part of chunks(bytes, ch.isWritableWithoutResponse ? 100 : 180)) {
    const b64 = toBase64(part);
    if (ch.isWritableWithoutResponse) {
      await ch.writeWithoutResponse(b64);
      await new Promise((r) => setTimeout(r, 20)); // give the printer's small buffer time to empty
    } else await ch.writeWithResponse(b64);
  }
}
