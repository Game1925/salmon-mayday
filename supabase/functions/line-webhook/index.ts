import { createClient } from "npm:@supabase/supabase-js@2";
import { api, cfg, issueToken, makeRichMenu, ORDER_TEXT, orderText, orderUrl, pushOwner, setCfg } from "../_shared/line.ts";
import { asksStatus, orderCode, type OrderState, stateOf, statusMessage } from "../_shared/status.ts";

// รับเหตุการณ์จาก LINE ของ Salmon Mayday
// ก่อนเปิดขาย (line_live ไม่ใช่ "true") ตอบเฉพาะเจ้าของร้าน เหตุการณ์ของลูกค้าส่งต่อไปปลายทางเดิม (forward_url) เหมือนที่เคยเป็น
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ADMIN = "https://game1925.github.io/salmon-mayday/admin/?openExternalBrowser=1#customers";
const PAY = "การจ่ายเงิน 💸\n• สั่งผ่านหน้าสั่งพรีออเดอร์ จะมี QR พร้อมเพย์ตามยอดให้สแกน แล้วแนบสลิปในหน้านั้นได้เลย\n• ถ้าแนบไม่ได้ ส่งสลิปในแชตนี้ได้เลยครับ 🙏";
const WHERE = "การรับของ 📍\nแชร์โลเคชันหรือพิมพ์ที่อยู่มาในแชตได้เลย พร้อมบอกเวลาที่สะดวกรับ\nร้านจะทักกลับเพื่อนัดจุดรับและเวลาให้ครับ 🙏";

async function validSignature(secret: string, body: string, sig: string | null): Promise<boolean> {
  if (!secret || !sig) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  try { return await crypto.subtle.verify("HMAC", key, Uint8Array.from(atob(sig), (c) => c.charCodeAt(0)), new TextEncoder().encode(body)); } catch { return false; }
}

const button = (text: string, action: unknown, altText: string) => ({ type: "template", altText, template: { type: "buttons", text, actions: [action] } });

// การ์ดเมนู เลื่อนดูได้ เซ็ตละใบ (มีรูปถ้าใส่ image_url) ใบสุดท้ายเป็นท็อปปิ้ง ชื่อและราคาดึงจากหลังบ้าน แก้แล้วเปลี่ยนตามทันที
async function menuMessage() {
  const { data } = await db.from("products").select("name, kind, price, image_url").eq("active", true).order("sort_order");
  const sets = (data ?? []).filter((p) => p.kind === "set"), tops = (data ?? []).filter((p) => p.kind !== "set");
  const baht = (n: unknown) => `${Number(n).toLocaleString("th-TH")} บาท`;
  const footer = { type: "box", layout: "vertical", contents: [{ type: "button", style: "primary", color: "#B23E1B", action: { type: "message", label: ORDER_TEXT, text: ORDER_TEXT } }] };
  const cards: unknown[] = sets.map((p) => ({
    type: "bubble", size: "mega",
    ...(p.image_url ? { hero: { type: "image", url: p.image_url, size: "full", aspectRatio: "20:13", aspectMode: "cover" } } : {}),
    body: { type: "box", layout: "vertical", spacing: "sm", contents: [
      { type: "text", text: p.name, weight: "bold", size: "lg", color: "#0B2E50", wrap: true },
      { type: "text", text: "มีน้ำจิ้มซีฟู้ด สาหร่าย กระเทียม และพริก", size: "sm", color: "#7A7468", wrap: true },
      { type: "text", text: baht(p.price), weight: "bold", size: "xl", color: "#B23E1B", margin: "md" }] },
    footer,
  }));
  if (tops.length) cards.push({
    type: "bubble", size: "mega",
    header: { type: "box", layout: "vertical", backgroundColor: "#0B2E50", paddingAll: "18px", contents: [{ type: "text", text: "ท็อปปิ้งเพิ่ม", color: "#FFFFFF", weight: "bold", size: "lg" }] },
    body: { type: "box", layout: "vertical", spacing: "md", contents: tops.map((p) => ({ type: "box", layout: "horizontal", contents: [
      { type: "text", text: p.name, color: "#0B2E50", wrap: true, flex: 5 },
      { type: "text", text: baht(p.price), weight: "bold", color: "#B23E1B", align: "end", flex: 2 }] })) },
    footer,
  });
  if (!cards.length) return { type: "text", text: "ตอนนี้ยังไม่มีเมนูเปิดขายครับ 🙏" };
  return { type: "flex", altText: "เมนูและราคา Salmon Mayday", contents: { type: "carousel", contents: cards.slice(0, 12) } };
}
// จุดรับของ: ก่อนเปิดขายเจ้าของร้านเห็นเต็ม หลังเปิดขึ้นกับ pickup_show (confirmed = เห็นเต็มเมื่อร้านรับออเดอร์แล้ว, all = เห็นทุกคน)
async function whereMessages(uid: string, live: boolean): Promise<unknown[]> {
  const { data } = await db.from("app_private").select("key, value").like("key", "pickup_%");
  const p = Object.fromEntries((data ?? []).map((r) => [r.key.slice(7), r.value]));
  const ask = { type: "text", text: WHERE };
  if (!p.address || !p.latlng || (live && p.show === "test")) return [ask];
  let full = !live || p.show === "all";
  if (!full) {
    const { data: orders } = await db.rpc("line_orders", { p_uid: uid });
    full = ((orders ?? []) as OrderState[]).some((o) => ["paid", "cash", "ready"].includes(stateOf(o)));
  }
  const hours = p.hours ? `\nเวลารับของ ${p.hours}` : "";
  if (!full) return [{ type: "text", text: `จุดรับของ 📍\n${p.area}${hours}\nร้านรับออเดอร์แล้ว กดปุ่มนี้อีกครั้งเพื่อดูที่อยู่และแผนที่ครับ\n\nถ้าไม่สะดวกมารับ แชร์โลเคชันหรือพิมพ์ที่อยู่กับเวลาในแชตได้เลย ร้านจะทักกลับครับ 🙏` }];
  const [latitude, longitude] = p.latlng.split(",").map(Number);
  return [
    { type: "location", title: `จุดรับของ (${p.name})`.slice(0, 100), address: p.address.slice(0, 100), latitude, longitude },
    { type: "text", text: `จุดรับของ 📍\n${p.address}${hours}\n${p.url}\n\nถ้าไม่สะดวกมารับ แชร์โลเคชันหรือพิมพ์ที่อยู่กับเวลาในแชตได้เลย ร้านจะทักกลับครับ 🙏` },
  ];
}
async function welcome() {
  const [{ data: cut }, hours] = await Promise.all([db.from("settings").select("value").eq("key", "order_cutoff_hour").maybeSingle(), cfg(db, "pickup_hours")]);
  const when = hours ? `รับของได้ ${hours}\nสั่งล่วงหน้าก่อน ${cut?.value ?? 20}:00 ของวันก่อนรับ` : `สั่งก่อน ${cut?.value ?? 20}:00 รับได้วันถัดไป`;
  return { type: "text", text: `ขอบคุณที่แอดไลน์ Salmon Mayday 🍣\n\nกุ้งดองซีอิ๊วเกาหลีและแซลมอนดองซีอิ๊ว\n\n${when}` };
}

// ตอบสถานะออเดอร์ของ LINE นี้ ถ้ายังไม่รู้ว่าออเดอร์ไหนให้ปุ่มเปิดออเดอร์ล่าสุดในเครื่อง
async function payMessages(uid: string, live: boolean): Promise<unknown[]> {
  const { data, error } = await db.rpc("line_orders", { p_uid: uid });
  if (error) console.error("line_orders failed", error.message);
  const orders = (data ?? []) as OrderState[], url = await orderUrl(db, live);
  if (orders.length) return orders.map((o) => statusMessage(o, url));
  return [{ type: "text", text: PAY }, button("สั่งไว้แล้ว? เปิดออเดอร์ล่าสุดเพื่อดู QR แนบสลิป หรือเช็คสถานะ", { type: "uri", label: "เปิดออเดอร์ล่าสุด", uri: `${url}${url.includes("?") ? "&" : "?"}last=1` }, "เปิดออเดอร์ล่าสุด")];
}
// ลูกค้าถามระหว่างรอเช็คสลิป: เตือนร้านอีกครั้ง ออเดอร์ละไม่เกิน 1 ครั้งใน 10 นาที
async function remindOwner(uid: string) {
  const { data } = await db.rpc("line_orders", { p_uid: uid });
  for (const o of ((data ?? []) as OrderState[]).filter((o) => stateOf(o) === "slip")) {
    const { data: due } = await db.rpc("claim_slip_reminder", { p_id: o.id });
    if (due) await pushOwner(db, [{ type: "text", text: `${await orderText(db, o.id, "ลูกค้าถามเรื่องยอดเงิน")}\n\nแนบสลิปแล้ว รอเช็คยอด ถ้าเงินเข้าแล้วกด "เงินเข้าแล้ว" ในหน้าร้าน` }]);
  }
}

// deno-lint-ignore no-explicit-any
async function handle(ev: any, token: string, live: boolean, ownerCode: string) {
  const uid: string = ev.source.userId;
  const { data: known } = await db.from("line_users").select("is_owner").eq("user_id", uid).maybeSingle();
  let owner = !!known?.is_owner;
  const text = ev.type === "message" && ev.message?.type === "text" ? String(ev.message.text).trim() : null;
  const reply = async (messages: unknown[]) => {
    if (!ev.replyToken) return;
    const r = await api(token, "message/reply", "POST", { replyToken: ev.replyToken, messages });
    if (!r.ok) console.error("reply failed", r.status, await r.text());
  };
  const now = new Date().toISOString();
  const row: Record<string, unknown> = { user_id: uid, last_seen: now, followed: ev.type !== "unfollow" };
  if (ev.type !== "unfollow") {
    const p = await api(token, `profile/${uid}`);
    if (p.ok) row.display_name = (await p.json()).displayName ?? null;
  }
  const claim = !!ownerCode && text === `เจ้าของร้าน ${ownerCode}`;
  if (ev.type === "message" && !claim) { row.replied_at = now; if (text) row.last_text = text.slice(0, 200); }
  if (claim) row.is_owner = owner = true;
  const { error } = await db.from("line_users").upsert(row, { onConflict: "user_id" });
  if (error) console.error("save user failed", error.message);

  if (claim) {
    await setCfg(db, "owner_code", crypto.randomUUID().slice(0, 8));
    let note = "Rich menu ใหม่ขึ้นให้คุณคนเดียวแล้ว ลองกดทุกปุ่มได้เลย";
    try { await makeRichMenu(db, token, { user: uid }); } catch (e) { console.error(e); note = "แต่ตั้ง Rich menu ไม่สำเร็จ แจ้ง Claude ให้ดูต่อได้เลย"; }
    return reply([{ type: "text", text: `ผูก LINE เจ้าของร้านแล้ว ✅\n${note}\n\nจากนี้ออเดอร์ใหม่จะแจ้งเตือนมาที่แชตนี้` }]);
  }
  if (live || owner) {
    const act = ev.type === "postback" ? ev.postback?.data : ev.type === "follow" ? "follow" : text === ORDER_TEXT ? "order" : text && (orderCode(text) || asksStatus(text)) ? "pay" : null;
    const code = text && orderCode(text);
    if (code) { const { error } = await db.rpc("line_claim_order", { p_uid: uid, p_code: code }); if (error) console.error("claim order failed", error.message); }
    if (act === "follow") await reply([await welcome(), await menuMessage()]);
    if (act === "menu") await reply([await menuMessage()]);
    if (act === "pay") { await reply(await payMessages(uid, live)); await remindOwner(uid); }
    if (act === "where") await reply(await whereMessages(uid, live));
    if (act === "order") {
      const uri = await orderUrl(db, live);
      await reply([button("กดปุ่มด้านล่างเพื่อเลือกเมนูและสั่งได้เลยครับ 🍣", { type: "uri", label: "เปิดหน้าสั่ง", uri }, live ? "สั่งได้ที่ " + uri : "เปิดหน้าสั่งพรีออเดอร์")]);
    }
  }
  if (ev.type === "follow" && !owner && !ev.deliveryContext?.isRedelivery) {
    const who = row.display_name ? `คุณ ${row.display_name}` : "ลูกค้า (ไม่ทราบชื่อ)";
    await pushOwner(db, [button(`🎉 มีลูกค้าใหม่แอดร้าน\n${who}`, { type: "uri", label: "👋 ทักลูกค้าคนนี้", uri: ADMIN }, `🎉 ${who} แอดร้านแล้ว`)]);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const body = await req.text(), sig = req.headers.get("x-line-signature");
  const { data } = await db.from("app_private").select("key, value").in("key", ["line_channel_id", "line_channel_secret", "line_live", "forward_url", "owner_code"]);
  const c = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  if (!(await validSignature(c.line_channel_secret, body, sig))) return new Response("bad signature", { status: 401 });
  const live = c.line_live === "true";
  // deno-lint-ignore no-explicit-any
  let events: any[] = [];
  try { events = JSON.parse(body).events ?? []; } catch { return new Response("ok"); }
  const work = async () => {
    if (!live && c.forward_url) {
      const ids = [...new Set(events.map((e) => e?.source?.userId).filter(Boolean))];
      const { data: owners } = await db.from("line_users").select("user_id").eq("is_owner", true).in("user_id", ids);
      const mine = new Set((owners ?? []).map((o) => o.user_id));
      if (events.some((e) => !mine.has(e?.source?.userId))) {
        try { await fetch(c.forward_url, { method: "POST", headers: { "Content-Type": "application/json", "x-line-signature": sig! }, body }); } catch (e) { console.error("forward failed", e); }
      }
    }
    const list = events.filter((e) => e?.source?.type === "user" && e.source.userId);
    if (!list.length) return;
    const token = await issueToken(c.line_channel_id, c.line_channel_secret);
    for (const ev of list) { try { await handle(ev, token, live, c.owner_code); } catch (e) { console.error("event error", ev.type, e); } }
  };
  // @ts-ignore EdgeRuntime มีเฉพาะบน Supabase
  EdgeRuntime.waitUntil(work());
  return new Response("ok");
});
