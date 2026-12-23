import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

// ส่วนกลางของ LINE Salmon Mayday (@099inhen) ค่าเชื่อมต่ออยู่ใน app_private
// deno-lint-ignore no-explicit-any
type DB = SupabaseClient<any, any, any>;
export const BASIC_ID = "@099inhen";
export const SITE = "https://game1925.github.io/salmon-mayday/";
export const ORDER_TEXT = "สั่งพรีออเดอร์";

export async function cfg(db: DB, key: string): Promise<string> {
  return (await db.from("app_private").select("value").eq("key", key).maybeSingle()).data?.value ?? "";
}
export async function setCfg(db: DB, key: string, value: string) {
  const { error } = await db.from("app_private").upsert({ key, value });
  if (error) throw new Error("บันทึกไม่สำเร็จ");
}
// token อายุ 15 นาที ออกใหม่ทุกครั้ง ไม่ต้องเก็บ token ถาวร
export async function issueToken(id: string, secret: string): Promise<string> {
  if (!id || !secret) return "";
  const r = await fetch("https://api.line.me/oauth2/v3/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  });
  if (!r.ok) { console.error("issue token failed", r.status); return ""; }
  return (await r.json()).access_token ?? "";
}
export const lineToken = async (db: DB) => issueToken(await cfg(db, "line_channel_id"), await cfg(db, "line_channel_secret"));
export const api = (token: string, path: string, method = "GET", body?: unknown) =>
  fetch("https://api.line.me/v2/bot/" + path, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

export async function pushOwner(db: DB, messages: unknown[]): Promise<boolean> {
  const { data: owners } = await db.from("line_users").select("user_id").eq("is_owner", true).eq("followed", true);
  if (!owners?.length) return false;
  const token = await lineToken(db);
  if (!token) return false;
  let ok = false;
  for (const o of owners) {
    const r = await api(token, "message/push", "POST", { to: o.user_id, messages });
    if (r.ok) ok = true; else console.error("LINE push failed", r.status, await r.text());
  }
  return ok;
}

export async function orderText(db: DB, id: number, head: string): Promise<string> {
  const { data: o } = await db.from("preorders").select("id, customer, contact, pickup_date, pickup_time, is_test, preorder_items(qty, unit_price, products(name))").eq("id", id).single();
  // deno-lint-ignore no-explicit-any
  const items: any[] = o?.preorder_items ?? [];
  const total = items.reduce((t, i) => t + i.qty * Number(i.unit_price), 0);
  const [, m, d] = String(o?.pickup_date).split("-").map(Number);
  return `${o?.is_test ? "[ทดสอบ] " : ""}🍣 ${head} #${id} ${total.toLocaleString("th-TH")} บาท\n${o?.customer} (${o?.contact ?? "-"})\nรับ ${d}/${m}${o?.pickup_time ? " " + o.pickup_time : ""}\n${items.map((i) => `${i.products?.name} ×${i.qty}`).join("\n")}`;
}

// ก่อนเปิดขาย เจ้าของร้านได้ลิงก์ทดสอบ ลูกค้าได้ลิงก์ปกติ
export async function orderUrl(db: DB, live: boolean): Promise<string> {
  return live ? SITE : `${SITE}?k=${await cfg(db, "test_key")}`;
}

// สร้าง rich menu แล้วผูกกับเจ้าของร้านคนเดียว หรือกับลูกค้าทุกคนเมื่อ all = true
export async function makeRichMenu(db: DB, token: string, target: { user?: string; all?: boolean }): Promise<string> {
  const uri = await orderUrl(db, !!target.all);
  const area = (x: number, y: number, width: number, height: number, action: unknown) => ({ bounds: { x, y, width, height }, action });
  const made = await api(token, "richmenu", "POST", {
    size: { width: 2500, height: 1686 }, selected: true, name: target.all ? "Salmon Mayday" : "Salmon Mayday (test)", chatBarText: "เมนู",
    areas: [
      area(0, 0, 2500, 840, { type: "uri", label: ORDER_TEXT, uri }),
      area(0, 840, 836, 846, { type: "postback", label: "ดูเมนู", data: "menu" }),
      area(836, 840, 828, 846, { type: "postback", label: "แจ้งโอน", data: "pay" }),
      area(1664, 840, 836, 846, { type: "postback", label: "ที่อยู่ / เวลา", data: "where" }),
    ],
  });
  if (!made.ok) throw new Error("สร้าง Rich menu ไม่ได้: " + await made.text());
  const { richMenuId } = await made.json();
  const img = await fetch(SITE + "line/richmenu.jpg");
  if (!img.ok) throw new Error("โหลดรูป Rich menu ไม่ได้");
  const up = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" }, body: await img.arrayBuffer() });
  if (!up.ok) throw new Error("ส่งรูป Rich menu ไม่ได้: " + await up.text());
  const link = await api(token, `user/${target.all ? "all" : target.user}/richmenu/${richMenuId}`, "POST");
  if (!link.ok) throw new Error("ผูก Rich menu ไม่ได้: " + await link.text());
  return richMenuId;
}
