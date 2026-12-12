import { requireOptionalNativeModule } from "expo";

type BtClassicNative = {
  pairedDevices(): Promise<{ id: string; name: string }[]>;
  write(address: string, base64: string): Promise<void>;
  disconnect(): Promise<void>;
};

/** Null in Expo Go or on a build made before this module was added. */
export const BtClassic = requireOptionalNativeModule<BtClassicNative>("BtClassic");
