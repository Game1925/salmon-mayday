# ระบบพรีออเดอร์ Salmon Mayday

แยกจากร้านข้าวปั้นทั้งหมด ฐานข้อมูลคือ Supabase project `salmon-mayday`

- `index.html` หน้าสั่งของลูกค้า ถ้ายังไม่เปิดรับออเดอร์ ต้องเปิดผ่านลิงก์ทดสอบ (`?k=...`) จากหน้าตั้งค่า
- `admin/` หน้าร้าน เช็คสลิป รับออเดอร์ แก้ราคา ตั้งพร้อมเพย์ และเปิดหรือปิดรับออเดอร์ บัญชีเจ้าของร้านสมัครได้บัญชีเดียวผ่านลิงก์ตั้งบัญชี
- `vendor/` qrcode 1.5.4 และ supabase-js 2 รวมไฟล์ด้วย esbuild

แจ้งเตือนทาง LINE จะทำงานเมื่อตั้ง secret `LINE_CHANNEL_ACCESS_TOKEN` และ `LINE_OWNER_USER_ID` ใน Supabase Edge Functions
