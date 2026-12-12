import { PermissionsAndroid, Platform } from "react-native";
import { BleManager, type Characteristic, type Device } from "react-native-ble-plx";
import { BtClassic } from "../modules/bt-classic";
import { chunks, toBase64, type Paper } from "./logic/escpos";

/**
 * Printing to a 58 mm or 80 mm Bluetooth thermal printer, over either kind of Bluetooth:
 * - classic Bluetooth (serial port), the usual kind for 80 mm counter printers: pair the printer once in
 *   Android's Bluetooth settings, then pick it from "Paired printers";
 * - Bluetooth Low Energy (BLE), common on small 58 mm printers: found by searching nearby.
 */
let manager: BleManager | null = null;
const ble = () => (manager ??= new BleManager());

export type Transport = "classic" | "ble";
export type FoundPrinter = { id: string; name: string; transport: Transport };
export type ChosenPrinter = FoundPrinter & { paper: Paper };

async function askPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  const wanted =
    Number(Platform.Version) >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

/** Printers already paired in Android's Bluetooth settings (classic Bluetooth). */
export async function pairedPrinters(): Promise<FoundPrinter[]> {
  if (!BtClassic) throw new Error("This build of the app can't use classic Bluetooth. Install the latest build.");
  if (!(await askPermissions())) throw new Error("Bluetooth permission was not given");
  const list = await BtClassic.pairedDevices();
  return list.map((d) => ({ id: d.id, name: d.name, transport: "classic" as const }));
}

/** Look for nearby BLE printers for a few seconds. Devices without a name are skipped. */
export async function scanPrinters(onFound: (p: FoundPrinter) => void, ms = 8000): Promise<void> {
  if (!(await askPermissions())) throw new Error("Bluetooth permission was not given");
  const seen = new Set<string>();
  await ble().startDeviceScan(null, null, (err, d) => {
    if (err || !d) return;
    const name = d.name ?? d.localName;
    if (!name || seen.has(d.id)) return;
    seen.add(d.id);
    onFound({ id: d.id, name, transport: "ble" });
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
export async function printBytes(printer: { id: string; transport?: Transport }, bytes: Uint8Array): Promise<void> {
  if (!(await askPermissions())) throw new Error("Bluetooth permission was not given");
  if (printer.transport === "classic") {
    if (!BtClassic) throw new Error("This build of the app can't use classic Bluetooth. Install the latest build.");
    // The serial link takes big writes; small pieces still keep slow printers from dropping bytes.
    for (const part of chunks(bytes, 1024)) await BtClassic.write(printer.id, toBase64(part));
    return;
  }
  const { ch } = await writable(printer.id);
  for (const part of chunks(bytes, ch.isWritableWithoutResponse ? 100 : 180)) {
    const b64 = toBase64(part);
    if (ch.isWritableWithoutResponse) {
      await ch.writeWithoutResponse(b64);
      await new Promise((r) => setTimeout(r, 20)); // give the printer's small buffer time to empty
    } else await ch.writeWithResponse(b64);
  }
}
