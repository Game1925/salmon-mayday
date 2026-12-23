// ข้อความตอบสถานะการจ่ายเงิน ใช้เมื่อลูกค้ากดแจ้งโอนหรือพิมพ์ถาม
export type OrderState = { id: number; token: string; pickup_date: string; pickup_time: string | null; status: string; pay: string; total: number; is_test: boolean };

const TEXT: Record<string, string> = {
  awaiting: "ยังไม่ได้แนบสลิป กดปุ่มด้านล่างเพื่อสแกน QR และแนบสลิปได้เลยครับ",
  slip: "ได้รับสลิปแล้วครับ ✅ รอร้านเช็คยอดเงินเข้าสักครู่",
  paid: "ร้านยืนยันเงินเข้าแล้วครับ ✅ จะเตรียมของตามวันรับ",
  cash_wait: "จ่ายเงินสดตอนรับ รอร้านกดรับออเดอร์ครับ",
  cash: "ร้านรับออเดอร์แล้วครับ ✅ จ่ายเงินสดตอนรับของ",
  expired: "ไม่ได้แนบสลิปใน 30 นาที ระบบจึงยกเลิก ถ้าโอนแล้วกดแนบสลิปได้ครับ",
  cancelled: "ออเดอร์นี้ถูกยกเลิก ถ้ามีคำถามพิมพ์ในแชตนี้ได้เลยครับ",
  ready: "ของพร้อมรับแล้วครับ 🍣",
  picked: "รับของเรียบร้อยแล้ว ขอบคุณครับ 🙏",
};

export const stateOf = (o: OrderState) => ["ready", "picked", "cancelled"].includes(o.status) && o.pay !== "expired" ? o.status : o.pay;

export function statusMessage(o: OrderState, site: string) {
  const [, m, d] = o.pickup_date.split("-").map(Number), state = stateOf(o);
  const head = `${o.is_test ? "[ทดสอบ] " : ""}ออเดอร์ #${o.id} ${Number(o.total).toLocaleString("th-TH")} บาท`;
  const label = state === "awaiting" ? "สแกน QR / แนบสลิป" : state === "expired" ? "แนบสลิป" : "ดูออเดอร์";
  return {
    type: "template", altText: `${head} ${TEXT[state]}`,
    // LINE จำกัดข้อความในปุ่มไว้ 160 ตัวอักษร
    template: { type: "buttons", text: `${head}\nรับ ${d}/${m}\n${TEXT[state]}`.slice(0, 160), actions: [{ type: "uri", label, uri: `${site}${site.includes("?") ? "&" : "?"}o=${o.token}` }] },
  };
}

// คำถามสั้น ๆ เรื่องเงินหรือสถานะเท่านั้น ข้อความอื่นปล่อยให้ร้านตอบเอง
export const asksStatus = (text: string) => text.length <= 60 &&
  /เงินเข้า|ยอดเข้า|(โอน|จ่าย|ชำระ).*(แล้ว|ยัง)|แจ้งโอน|แจ้งชำระ|(ได้|เห็น)(รับ)?(สลิป|เงิน|ยอด)|ส่งสลิป|เช็ค\s*(ยอด|สถานะ|ออเดอร์|สลิป)|สถานะ|ออเดอร์.*(ถึงไหน|หรือยัง|รึยัง|ยัง)/.test(text);

// รหัสในข้อความที่หน้าออเดอร์ส่งเข้าแชต
export const orderCode = (text: string) => text.match(/รหัสออเดอร์: ([0-9a-f]{8}-[0-9a-f]{4})(?![0-9a-f-])/)?.[1] ?? null;
