import { createClient } from "npm:@supabase/supabase-js@2";
import { api, BASIC_ID, cfg, issueToken, lineToken, makeRichMenu, setCfg } from "../_shared/line.ts";

// หน้าร้านเรียกใช้: เชื่อม LINE รายชื่อลูกค้า ส่งข้อความ ต้องล็อกอินเป็นเจ้าของร้าน (หรือมี x-internal-key สำหรับงานดูแลระบบ)
const url = Deno.env.get("SUPABASE_URL")!;
const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const HOOK = `${url}/functions/v1/line-webhook`;
const cors = {
  "Access-Control-Allow-Origin": "https://game1925.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function allowed(req: Request): Promise<boolean> {
  const k = req.headers.get("x-internal-key");
  if (k) { const want = await cfg(db, "internal_key"); return !!want && k === want; }
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return false;
  const { data } = await db.auth.getUser(jwt);
  if (!data?.user) return false;
  return !!(await db.from("shop_admins").select("user_id").eq("user_id", data.user.id).maybeSingle()).data;
}

async function useWebhook(token: string) {
  const cur = await api(token, "channel/webhook/endpoint");
  const old = cur.ok ? (await cur.json()).endpoint : "";
  if (old === HOOK) return;
  if (old) await setCfg(db, "forward_url", old); // ปลายทางเดิม ใช้ส่งต่อเหตุการณ์ของลูกค้าจนกว่าจะเปิดขาย
  const r = await api(token, "channel/webhook/endpoint", "PUT", { endpoint: HOOK });
  if (!r.ok) throw new Error("ตั้ง Webhook ไม่ได้: " + await r.text());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!(await allowed(req))) return json({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  // deno-lint-ignore no-explicit-any
  let b: any = {};
  try { b = await req.json(); } catch { /* empty */ }
  try {
    if (b.action === "connect") {
      const id = String(b.channel_id ?? "").trim(), secret = String(b.channel_secret ?? "").trim();
      const token = await issueToken(id, secret);
      if (!token) return json({ error: "Channel ID หรือ Channel secret ไม่ถูกต้อง คัดลอกใหม่อีกครั้ง" }, 400);
      const info = await (await api(token, "info")).json();
      if (info.basicId !== BASIC_ID) return json({ error: `ค่านี้เป็นของ ${info.displayName ?? "LINE อื่น"} ไม่ใช่ Salmon Mayday (${BASIC_ID})` }, 400);
      await setCfg(db, "line_channel_id", id);
      await setCfg(db, "line_channel_secret", secret);
      await useWebhook(token);
      return json({ ok: true });
    }
    const token = await lineToken(db);
    if (b.action === "status") {
      if (!token) return json({ connected: false });
      const [info, hook, owners] = await Promise.all([
        api(token, "info").then((r) => r.json()), api(token, "channel/webhook/endpoint").then((r) => r.json()),
        db.from("line_users").select("user_id", { count: "exact", head: true }).eq("is_owner", true),
      ]);
      return json({ connected: true, name: info.displayName, basic_id: info.basicId, webhook: hook.endpoint === HOOK && hook.active === true, owners: owners.count ?? 0, live: (await cfg(db, "line_live")) === "true", owner_code: await cfg(db, "owner_code") });
    }
    if (!token) return json({ error: "ยังไม่ได้เชื่อม LINE ไปที่ ตั้งค่า → ร้าน → LINE ของร้าน" }, 409);
    if (b.action === "list") {
      const [users, quota, used] = await Promise.all([
        db.from("line_users").select("ref, display_name, is_owner, first_seen, replied_at, last_text, sent_text, sent_at").eq("followed", true).order("first_seen", { ascending: false }),
        api(token, "message/quota").then((r) => r.json()).catch(() => ({})),
        api(token, "message/quota/consumption").then((r) => r.json()).catch(() => ({})),
      ]);
      if (users.error) return json({ error: "โหลดรายชื่อไม่ได้" }, 500);
      return json({ customers: users.data, quota: { limit: quota.value ?? null, used: used.totalUsage ?? null } });
    }
    if (b.action === "send") {
      const text = String(b.text ?? "").trim();
      if (!text || text.length > 1000) return json({ error: "ข้อความว่างหรือยาวเกินไป" }, 400);
      const { data: u } = await db.from("line_users").select("user_id").eq("ref", String(b.ref ?? "")).eq("followed", true).maybeSingle();
      if (!u) return json({ error: "ไม่พบลูกค้าคนนี้ หรือเขาบล็อกร้านแล้ว" }, 404);
      const r = await api(token, "message/push", "POST", { to: u.user_id, messages: [{ type: "text", text }] });
      if (!r.ok) { console.error("push failed", r.status, await r.text()); return json({ error: r.status === 429 ? "ส่งไม่ได้ โควตาข้อความเดือนนี้หมด หรือส่งถี่เกินไป" : "LINE ไม่รับข้อความ ลองใหม่อีกครั้ง" }, 502); }
      await db.from("line_users").update({ sent_text: text, sent_at: new Date().toISOString() }).eq("user_id", u.user_id);
      return json({ ok: true });
    }
    // เปิดให้ลูกค้าทุกคน เรียกได้จากงานดูแลระบบเท่านั้น หลังเจ้าของร้านสั่งเปิด
    if (b.action === "go_live" && req.headers.get("x-internal-key")) {
      const menu = await makeRichMenu(db, token, { all: true });
      const { data: owners } = await db.from("line_users").select("user_id").eq("is_owner", true);
      for (const o of owners ?? []) await api(token, `user/${o.user_id}/richmenu`, "DELETE");
      await setCfg(db, "line_live", "true");
      return json({ ok: true, menu });
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(b.action, e);
    return json({ error: e instanceof Error ? e.message : "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง" }, 502);
  }
});
