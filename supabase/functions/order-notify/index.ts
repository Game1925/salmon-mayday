import { createClient } from "npm:@supabase/supabase-js@2";
import { orderText, pushOwner } from "../_shared/line.ts";

// แจ้งร้านทาง LINE เมื่อมีออเดอร์จ่ายสด หรือมีสลิปใหม่ ฐานข้อมูลเรียกเอง ใช้ pay_token เป็นสิทธิ์ และแจ้งครั้งเดียวต่อเรื่อง
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== "string" || !/^[0-9a-f-]{36}$/i.test(token)) return new Response("bad request", { status: 400 });
  const { data: o } = await db.from("preorders").select("id, pay_method, slip_path, slip_ref, notified_at, notified_slip").eq("pay_token", token).maybeSingle();
  if (!o) return new Response("skip");
  if (o.slip_path && o.slip_path !== o.notified_slip) {
    let claim = db.from("preorders").update({ notified_slip: o.slip_path, notified_at: new Date().toISOString() }).eq("id", o.id);
    claim = o.notified_slip ? claim.eq("notified_slip", o.notified_slip) : claim.is("notified_slip", null);
    if (!(await claim.select("id").maybeSingle()).data) return new Response("skip");
    const messages: unknown[] = [{ type: "text", text: `${await orderText(db, o.id, o.notified_slip ? "ส่งสลิปใหม่" : "ออเดอร์ใหม่ แนบสลิปแล้ว")}\nอ้างอิงสลิป ${o.slip_ref}\n\nเช็คยอดในแอปธนาคาร แล้วกด "เงินเข้าแล้ว" ในหน้าร้าน` }];
    const { data: s } = await db.storage.from("slips").createSignedUrl(o.slip_path, 60 * 60 * 24 * 14);
    if (s?.signedUrl) messages.push({ type: "image", originalContentUrl: s.signedUrl, previewImageUrl: s.signedUrl });
    return new Response(await pushOwner(db, messages) ? "sent" : "not sent");
  }
  if (o.pay_method !== "cash" || o.notified_at) return new Response("skip");
  const { data: c } = await db.from("preorders").update({ notified_at: new Date().toISOString() }).eq("id", o.id).is("notified_at", null).select("id").maybeSingle();
  if (!c) return new Response("skip");
  const sent = await pushOwner(db, [{ type: "text", text: `${await orderText(db, o.id, "ออเดอร์ใหม่ จ่ายเงินสดตอนรับ")}\n\nกดรับหรือยกเลิกในหน้าร้าน` }]);
  return new Response(sent ? "sent" : "not sent");
});
