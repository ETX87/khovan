import { useEffect, useState } from "react";
import { request } from "../api/client";

/**
 * BẬT / TẮT THÔNG BÁO ĐẨY TRÊN MÁY NÀY (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md A7) — theo mẫu vi-pham-app hooks/usePushNotifications.ts.
 * Web Push chuẩn qua service worker (public/sw.js). Mỗi máy / trình duyệt bật riêng.
 * - iPhone: chỉ nhận khi đã "Thêm vào Màn hình chính" (iOS 16.4+) — mở trong tab Safari thường thì `hoTro` = false.
 * - Mỗi lần mở app tự KIỂM KHOÁ: đăng ký trên máy gắn khoá công khai khác khoá máy chủ (hệ thống đổi khoá) → tự huỷ + đăng ký lại
 *   (đã có quyền thì không hỏi lại); máy chủ chưa cấu hình khoá → coi như chưa bật.
 */
const HO_TRO = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const KENH = "push-trang-thai";
export const laIphone = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
export const daCaiApp = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function b64ToBytes(s: string): Uint8Array {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
function cungKhoa(sub: PushSubscription, key: Uint8Array): boolean | null {
  const k = sub.options?.applicationServerKey;
  if (!k) return null;
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((b, i) => b === key[i]);
}
async function layKhoa(): Promise<Uint8Array | null> {
  const { publicKey } = await request<{ publicKey: string }>("/api/push/vapid-public-key");
  return publicKey ? b64ToBytes(publicKey) : null;
}
const luu = (sub: PushSubscription) => { const j = sub.toJSON(); return request("/api/push/subscribe", { method: "POST", body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys }) }); };
async function huy(sub: PushSubscription) {
  await request("/api/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
  await sub.unsubscribe().catch(() => false);
}

type TrangThai = { bat: boolean; coKhoa: boolean };
let kiem: Promise<TrangThai> | null = null;
function phat(tt: TrangThai) { kiem = Promise.resolve(tt); window.dispatchEvent(new CustomEvent<TrangThai>(KENH, { detail: tt })); }

async function kiemTra(): Promise<TrangThai> {
  const reg = await navigator.serviceWorker.ready;
  let key: Uint8Array | null;
  try { key = await layKhoa(); } catch { return { bat: !!(await reg.pushManager.getSubscription()), coKhoa: true }; }
  const sub = await reg.pushManager.getSubscription();
  if (!key) return { bat: false, coKhoa: false };
  if (!sub || Notification.permission !== "granted") return { bat: false, coKhoa: true };
  if (cungKhoa(sub, key) !== false) { await luu(sub).catch(() => undefined); return { bat: true, coKhoa: true }; } // làm mới (đổi tài khoản trên cùng máy)
  await huy(sub);
  try { await luu(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })); return { bat: true, coKhoa: true }; }
  catch { return { bat: false, coKhoa: true }; }
}

export function usePushNotifications() {
  const [bat, setBat] = useState(false);
  const [coKhoa, setCoKhoa] = useState(true);
  const [daKiem, setDaKiem] = useState(!HO_TRO);
  const [dang, setDang] = useState(false);

  useEffect(() => {
    if (!HO_TRO) return;
    let song = true;
    const nghe = (e: Event) => { const t = (e as CustomEvent<TrangThai>).detail; setBat(t.bat); setCoKhoa(t.coKhoa); };
    window.addEventListener(KENH, nghe);
    (kiem ??= kiemTra()).then((t) => { if (song) { setBat(t.bat); setCoKhoa(t.coKhoa); } })
      .catch(() => undefined).finally(() => song && setDaKiem(true));
    return () => { song = false; window.removeEventListener(KENH, nghe); };
  }, []);

  async function batThongBao() {
    if (!HO_TRO || dang) return;
    setDang(true);
    try {
      const quyen = await Notification.requestPermission();
      if (quyen !== "granted") throw new Error("Bạn chưa cho phép thông báo trên trình duyệt / máy này (mở cài đặt trang web để cho phép).");
      const key = await layKhoa();
      if (!key) throw new Error("Hệ thống chưa cấu hình khoá thông báo — báo Quản trị viên.");
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (sub && cungKhoa(sub, key) === false) { await huy(sub); sub = null; }
      await luu(sub ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })));
      phat({ bat: true, coKhoa: true });
    } finally { setDang(false); }
  }

  async function tatThongBao() {
    if (!HO_TRO || dang) return;
    setDang(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) await huy(sub);
      phat({ bat: false, coKhoa: true });
    } finally { setDang(false); }
  }

  const guiThu = () => request<{ ok: boolean; so_thiet_bi: number }>("/api/push/thu", { method: "POST" });

  return { hoTro: HO_TRO, daKiem, bat, coKhoa, dang, biChan: HO_TRO && Notification.permission === "denied", batThongBao, tatThongBao, guiThu };
}
