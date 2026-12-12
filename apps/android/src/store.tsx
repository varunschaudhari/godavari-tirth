import NetInfo from "@react-native-community/netinfo";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { saleTotal, type BootstrapResponse, type DeviceLocation, type DeviceUser, type ReceiveRequest } from "@gt/shared/contracts";
import { api, ApiError, NetworkError } from "./api";
import * as db from "./db";
import { applyResults, batchesToSend } from "./logic/queue";
import { daySummary, expectedStock } from "./logic/day";
import type { Lang } from "./logic/i18n";
import type { ChosenPrinter } from "./printer";

export const APP_VERSION = "0.1.0";
const SYNC_EVERY_MS = 30_000;

type Config = { baseUrl: string; deviceId: string | null; lang: Lang; printer: ChosenPrinter | null };
type Cached = Omit<BootstrapResponse, "serverTime" | "user">;
export type DaySession = { clientUuid: string; openedAt: string; openingCash: number };
export type Staff = { userId: string; user: DeviceUser };

const defaultConfig = (): Config => ({
  baseUrl: (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl ?? "",
  deviceId: null,
  lang: "mr",
  printer: null,
});

/** Printers saved by the first version of the app were BLE and 58 mm. */
function upgradeConfig(c: Config): Config {
  const p = c.printer as (Partial<ChosenPrinter> & { id: string; name: string }) | null;
  return p ? { ...c, printer: { ...p, transport: p.transport ?? "ble", paper: p.paper ?? 58 } } : c;
}

const tokenKey = (userId: string) => `tok_${userId.replace(/[^A-Za-z0-9._-]/g, "")}`;
type StoredToken = { token: string; expiresAt: string };

async function getToken(userId: string): Promise<string | null> {
  const raw = await SecureStore.getItemAsync(tokenKey(userId));
  if (!raw) return null;
  const t = JSON.parse(raw) as StoredToken;
  return new Date(t.expiresAt).getTime() > Date.now() ? t.token : null;
}

async function pinHash(salt: string, userId: string, pin: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${userId}:${pin}`);
}

export const normalisePhone = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.length === 10 ? d : d.length === 12 && d.startsWith("91") ? d.slice(2) : d;
};

type State = {
  config: Config;
  staff: Staff | null;
  cached: Cached | null;
  session: DaySession | null;
  serverStock: Record<string, number>;
  online: boolean;
  syncing: boolean;
  lastSync: string | null;
  queued: number;
  failed: { clientUuid: string; kind: string; error: string | null }[];
  needsSignIn: string | null;
  revision: number;
};

type Actions = {
  setConfig: (c: Partial<Config>) => void;
  login: (phone: string, pin: string) => Promise<{ offline: boolean }>;
  switchStaff: () => void;
  signOut: () => Promise<void>;
  openDay: (openingCash: number, counts: Record<string, number>) => void;
  sell: (o: { lines: { packId: string; qty: number; unitPrice: number }[]; paymentType: "cash" | "upi"; buyerPhone: string | null }) => db.StoredSale;
  closeDay: (o: { cashCounted: number; upiTotal: number; counts: Record<string, number> }) => void;
  logCollection: (o: { place: string; cans: number; litres: number; waterNote: string; bathDay: string | null }) => void;
  receive: (transferId: string, body: ReceiveRequest) => Promise<void>;
  syncNow: () => Promise<void>;
  retryFailed: () => void;
};

export type Store = State &
  Actions & {
    sales: db.StoredSale[];
    summary: ReturnType<typeof daySummary>;
    stock: Map<string, number>;
  };

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

function readQueueState() {
  const q = db.listQueue();
  return { queued: q.filter((e) => e.status === "queued").length, failed: q.filter((e) => e.status === "error").map((e) => ({ clientUuid: e.clientUuid, kind: e.kind, error: e.error })) };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(() => {
    const currentId = db.kvGet<string>("current");
    const staffRow = currentId ? db.getStaff(currentId) : null;
    return {
      config: upgradeConfig({ ...defaultConfig(), ...(db.kvGet<Partial<Config>>("config") ?? {}) }),
      staff: staffRow ? { userId: staffRow.userId, user: staffRow.user as DeviceUser } : null,
      cached: db.kvGet<Cached>("boot"),
      session: db.kvGet<DaySession>("session"),
      serverStock: db.kvGet<Record<string, number>>("stock") ?? {},
      online: false,
      syncing: false,
      lastSync: db.kvGet<string>("lastSync"),
      needsSignIn: null,
      revision: 0,
      ...readQueueState(),
    };
  });
  const ref = useRef(state);
  ref.current = state;
  const syncing = useRef(false);
  const failedPins = useRef<{ count: number; until: number }>({ count: 0, until: 0 });

  const patch = useCallback((p: Partial<State>) => setState((s) => ({ ...s, ...p })), []);
  const bump = useCallback(() => setState((s) => ({ ...s, ...readQueueState(), revision: s.revision + 1 })), []);

  const setConfig = useCallback(
    (c: Partial<Config>) => {
      const next = { ...ref.current.config, ...c };
      db.kvSet("config", next);
      patch({ config: next });
    },
    [patch],
  );

  /** Apply a fresh catalogue from the server and line the phone's day up with the counter's. */
  const applyBootstrap = useCallback(
    (b: BootstrapResponse) => {
      const { serverTime: _t, user: _u, ...cached } = b;
      db.kvSet("boot", cached);
      const stock = Object.fromEntries(b.packs.map((p) => [p.id, p.stock]));
      db.kvSet("stock", stock);
      let session = ref.current.session;
      if (b.openSession && session?.clientUuid !== b.openSession.clientUuid) {
        // Another phone opened the counter's day, or this phone was reinstalled: join the open day.
        const queuedOpen = db.listQueue().some((e) => e.kind === "open" && e.clientUuid === session?.clientUuid && e.status === "queued");
        if (!queuedOpen) session = b.openSession;
      } else if (!b.openSession && session) {
        // The server has no open day. Keep ours only while its opening is still waiting to be sent.
        const waiting = db.listQueue().some((e) => (e.kind === "open" || e.kind === "close") && (e.clientUuid === session!.clientUuid || e.clientUuid === `close:${session!.clientUuid}`));
        if (!waiting) session = null;
      }
      db.kvSet("session", session);
      patch({ cached, serverStock: stock, session });
    },
    [patch],
  );

  const syncNow = useCallback(async () => {
    if (syncing.current) return;
    const { config, staff } = ref.current;
    if (!config.baseUrl || !config.deviceId) return;
    syncing.current = true;
    patch({ syncing: true });
    let needsSignIn: string | null = null;
    try {
      for (const batch of batchesToSend(db.listQueue())) {
        const token = await getToken(batch.userId);
        if (!token) {
          // Keep the order: nothing after this person's events goes until they sign in again online.
          needsSignIn = (db.getStaff(batch.userId)?.user as DeviceUser | undefined)?.name ?? "staff";
          break;
        }
        try {
          const res = await api.sync(config.baseUrl, token, config.deviceId, {
            queuedCount: db.listQueue().filter((e) => e.status === "queued").length,
            appVersion: APP_VERSION,
            events: batch.events.map((e) => e.body),
          });
          const { done, failed } = applyResults(res.results);
          const kindOf = new Map(res.results.map((r) => [r.clientUuid, r.kind]));
          db.finishQueued(
            done.map((id) => ({ clientUuid: id, kind: kindOf.get(id) ?? "" })),
            failed.map((f) => ({ ...f, kind: kindOf.get(f.clientUuid) ?? "" })),
          );
          const stock = Object.fromEntries(res.stock.map((s) => [s.packId, s.qty]));
          db.kvSet("stock", stock);
          patch({ serverStock: stock });
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) {
            await SecureStore.deleteItemAsync(tokenKey(batch.userId));
            needsSignIn = (db.getStaff(batch.userId)?.user as DeviceUser | undefined)?.name ?? "staff";
            break;
          }
          if (e instanceof ApiError && e.status === 400) {
            db.finishQueued([], batch.events.map((ev) => ({ clientUuid: ev.kind === "close" ? (ev.body as { clientUuid: string }).clientUuid : ev.clientUuid, kind: ev.kind, message: e.message })));
            continue;
          }
          throw e;
        }
      }
      if (staff) {
        const token = await getToken(staff.userId);
        if (token) applyBootstrap(await api.bootstrap(config.baseUrl, token, config.deviceId));
      }
      const now = new Date().toISOString();
      db.kvSet("lastSync", now);
      db.pruneOldSales();
      patch({ lastSync: now, needsSignIn });
    } catch (e) {
      if (!(e instanceof NetworkError)) patch({ needsSignIn });
    } finally {
      syncing.current = false;
      patch({ syncing: false });
      bump();
    }
  }, [applyBootstrap, bump, patch]);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((s) => {
      const online = Boolean(s.isConnected && s.isInternetReachable !== false);
      const was = ref.current.online;
      patch({ online });
      if (online && !was) void syncNow();
    });
    const timer = setInterval(() => {
      if (ref.current.online) void syncNow();
    }, SYNC_EVERY_MS);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [patch, syncNow]);

  const login = useCallback(
    async (phoneRaw: string, pin: string) => {
      const phone = normalisePhone(phoneRaw);
      const { config } = ref.current;
      if (failedPins.current.until > Date.now()) throw new Error("Too many wrong PINs. Wait 5 minutes.");
      try {
        const res = await api.login(config.baseUrl, { phone, pin, deviceId: config.deviceId ?? undefined, model: Constants.deviceName ?? undefined, appVersion: APP_VERSION });
        if (!res.ok) {
          if (res.reason === "device_revoked") {
            db.wipeForRevokedDevice();
            setConfig({ deviceId: null });
          }
          throw new Error(res.message);
        }
        await SecureStore.setItemAsync(tokenKey(res.user.id), JSON.stringify({ token: res.token, expiresAt: res.expiresAt } satisfies StoredToken));
        const salt = Crypto.randomUUID();
        db.saveStaff({ userId: res.user.id, phone, salt, pinHash: await pinHash(salt, res.user.id, pin), user: res.user, expiresAt: res.expiresAt });
        const cachedLoc: DeviceLocation | undefined = ref.current.cached?.location;
        if (cachedLoc && cachedLoc.id !== res.location.id) {
          db.kvSet("boot", null);
          db.kvSet("session", null);
          db.kvSet("stock", null);
          patch({ cached: null, session: null, serverStock: {} });
        }
        setConfig({ deviceId: res.deviceId, lang: ref.current.staff ? ref.current.config.lang : (["mr", "hi", "en"].includes(res.user.language) ? (res.user.language as Lang) : ref.current.config.lang) });
        db.kvSet("current", res.user.id);
        failedPins.current = { count: 0, until: 0 };
        patch({ staff: { userId: res.user.id, user: res.user }, needsSignIn: null });
        try {
          applyBootstrap(await api.bootstrap(config.baseUrl, res.token, res.deviceId));
        } catch {
          // The catalogue comes with the next sync.
        }
        void syncNow();
        return { offline: false };
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
        const row = db.getStaffByPhone(phone);
        if (!row || !ref.current.cached) throw new Error("FIRST_SIGN_IN_NEEDS_NETWORK");
        if ((await pinHash(row.salt, row.userId, pin)) !== row.pinHash) {
          const count = failedPins.current.count + 1;
          failedPins.current = { count, until: count >= 5 ? Date.now() + 5 * 60_000 : 0 };
          throw new Error("Wrong PIN");
        }
        failedPins.current = { count: 0, until: 0 };
        db.kvSet("current", row.userId);
        patch({ staff: { userId: row.userId, user: row.user as DeviceUser } });
        return { offline: true };
      }
    },
    [applyBootstrap, patch, setConfig, syncNow],
  );

  const switchStaff = useCallback(() => {
    db.kvSet("current", null);
    patch({ staff: null });
  }, [patch]);

  const signOut = useCallback(async () => {
    const s = ref.current.staff;
    if (s) {
      // Their events still go: the token stays until the queue is empty, then the next sync drops it.
      const theirs = db.listQueue().some((e) => e.userId === s.userId);
      if (!theirs) {
        await SecureStore.deleteItemAsync(tokenKey(s.userId));
        db.removeStaff(s.userId);
      }
    }
    switchStaff();
  }, [switchStaff]);

  const requireStaff = () => {
    const s = ref.current.staff;
    if (!s) throw new Error("Not signed in");
    return s;
  };

  const openDay = useCallback(
    (openingCash: number, counts: Record<string, number>) => {
      const s = requireStaff();
      const session: DaySession = { clientUuid: Crypto.randomUUID(), openedAt: new Date().toISOString(), openingCash };
      db.enqueue(s.userId, { kind: "open", clientUuid: session.clientUuid, openedAt: session.openedAt, openingCash, openingStock: Object.entries(counts).map(([packId, counted]) => ({ packId, counted })) });
      db.kvSet("session", session);
      patch({ session });
      bump();
      void syncNow();
    },
    [bump, patch, syncNow],
  );

  const sell = useCallback(
    (o: { lines: { packId: string; qty: number; unitPrice: number }[]; paymentType: "cash" | "upi"; buyerPhone: string | null }) => {
      const s = requireStaff();
      const session = ref.current.session;
      const sale: db.StoredSale = { clientUuid: Crypto.randomUUID(), sessionUuid: session?.clientUuid ?? null, soldAt: new Date().toISOString(), paymentType: o.paymentType, total: saleTotal(o.lines), lines: o.lines, synced: false };
      db.saveSale({ ...sale, buyerPhone: o.buyerPhone, userId: s.userId });
      db.enqueue(s.userId, { kind: "sale", clientUuid: sale.clientUuid, sessionClientUuid: sale.sessionUuid, soldAt: sale.soldAt, lines: o.lines, paymentType: o.paymentType, total: sale.total, buyerPhone: o.buyerPhone });
      bump();
      void syncNow();
      return sale;
    },
    [bump, syncNow],
  );

  const closeDay = useCallback(
    (o: { cashCounted: number; upiTotal: number; counts: Record<string, number> }) => {
      const s = requireStaff();
      const session = ref.current.session;
      if (!session) throw new Error("No open day");
      db.enqueue(s.userId, { kind: "close", clientUuid: session.clientUuid, closedAt: new Date().toISOString(), cashCounted: o.cashCounted, upiTotal: o.upiTotal, closingStock: Object.entries(o.counts).map(([packId, counted]) => ({ packId, counted })) });
      db.kvSet("session", null);
      db.kvSet("lastClosed", session.clientUuid);
      patch({ session: null });
      bump();
      void syncNow();
    },
    [bump, patch, syncNow],
  );

  const logCollection = useCallback(
    (o: { place: string; cans: number; litres: number; waterNote: string; bathDay: string | null }) => {
      const s = requireStaff();
      db.enqueue(s.userId, { kind: "collection", clientUuid: Crypto.randomUUID(), collectedAt: new Date().toISOString(), place: o.place, cans: o.cans, litres: o.litres, waterNote: o.waterNote || undefined, bathDay: o.bathDay });
      bump();
      void syncNow();
    },
    [bump, syncNow],
  );

  const receive = useCallback(
    async (transferId: string, body: ReceiveRequest) => {
      const s = requireStaff();
      const { config } = ref.current;
      const token = await getToken(s.userId);
      if (!token || !config.deviceId) throw new Error("SIGN_IN_AGAIN");
      await api.receive(config.baseUrl, token, config.deviceId, transferId, body);
      applyBootstrap(await api.bootstrap(config.baseUrl, token, config.deviceId));
    },
    [applyBootstrap],
  );

  const retryFailed = useCallback(() => {
    db.retryFailed();
    bump();
    void syncNow();
  }, [bump, syncNow]);

  const value = useMemo<Store>(() => {
    const sales = state.session ? db.listSales(state.session.clientUuid) : [];
    const stock = expectedStock(new Map(Object.entries(state.serverStock)), db.unsyncedSales());
    return {
      ...state,
      sales,
      summary: daySummary(sales, state.session?.clientUuid ?? null),
      stock,
      setConfig,
      login,
      switchStaff,
      signOut,
      openDay,
      sell,
      closeDay,
      logCollection,
      receive,
      syncNow,
      retryFailed,
    };
  }, [state, setConfig, login, switchStaff, signOut, openDay, sell, closeDay, logCollection, receive, syncNow, retryFailed]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
