# Cloud Run สำหรับเว็บและ Cloudflare DNS

อ่าน [คู่มือสำหรับผู้เรียน](../RELEASE.md) ก่อน ค่าในไฟล์ตัวอย่างเป็นข้อมูลสมมติ ให้เลือกโปรเจกต์ โดเมน และ region ของตัวเอง ใช้ค่าเดียวกันทั้งสองบริการ ต้องได้รับอนุมัติก่อนใช้ทรัพยากรที่มีค่าใช้จ่าย

- หลัง Backend/infra/foundation พร้อม ให้ผู้ดูแลเริ่ม [service](service/terraform.tfvars.example) ด้วย `terraform -chdir=infra/service init -lockfile=readonly -backend-config=bucket=PROJECT-tf-web -backend-config=prefix=prod` ใช้ไฟล์ตัวแปรนอก repo ตรวจ `plan -var-file=ABSOLUTE_PATH -out=PRIVATE_PLAN` ก่อน apply เฉพาะแผนที่อนุมัติ ใช้ digest ของ Google Cloud Run hello กับบัญชี standby ที่ไม่มีสิทธิ์ครั้งเดียว หลัง release ให้ CD จัดการ service นี้
- เมื่อสร้างเว็บกับ API แล้วให้ผู้ดูแลทำ Backend/infra/edge และใช้ค่า ipv4 ของ Load Balancer ไปตั้ง Cloudflare แบบ DNS only ทั้ง apex กับ api ตรวจ MX, TXT, DS และ records เดิมก่อนแก้ NS ที่ Dynadot
- ถ้าเลือก [dns](dns/terraform.tfvars.example) ให้ผู้ดูแล DNS ใช้ `terraform -chdir=infra/dns init -lockfile=readonly -backend-config=bucket=PROJECT-tf-admin -backend-config=prefix=prod/dns` ใช้ CLOUDFLARE_API_TOKEN ที่ผู้ดูแล inject เฉพาะ process ภายนอก GitHub โดยจำกัดเฉพาะ zone ตรวจ plan และ import record ที่มีอยู่ก่อน ห้ามใช้ placeholder IP จริง CD ปกติไม่แตะ DNS
- รอ TLS ของทั้งสองชื่อ ACTIVE และปล่อย API ก่อนเว็บ ตั้ง GitHub environment production ด้วย GCP_PROJECT_ID, GCP_REGION, APP_DOMAIN และ GCP_WIF_PROVIDER จาก output github_providers.web ไม่ต้องมี secret จากฐานหรือ JSON key ของ GCP
- Next.js อ่าน OWNER_ORIGIN, MENU_PHOTO_BUCKET, API_BASE_URL, CLOUD_RUN_AUDIENCE และ LOG_LEVEL ตอน runtime ห้ามเปิด NEXT_PUBLIC_ สำหรับชุดนี้ การยืนยัน service ใช้ X-Serverless-Authorization ใน BFF เท่านั้น ส่วน Authorization เดิมยังใช้ประกอบการตรวจสิทธิ์พนักงาน ลูกค้าและเครื่อง
- ตรวจ `terraform fmt -check -recursive infra`, `python -B infra/test_release.py`, init -backend=false -lockfile=readonly และ validate ทั้งสอง root แล้วรัน `terraform test` ที่ทุก root (service และ dns) ทดสอบ mock โดยไม่ต่อ state จริง ชุด `pnpm test` ตรวจกรณีขาด identity, ปลายทางผิด และการแยก header
- หลัง deploy ยืนยันว่า HTTPS / และ /api/menu ตอบ 200 พร้อม JSON เมนู ส่วน API ตรงแบบ anonymous ต้องตอบ 403 หากไม่ตรงให้ตรวจ revision, traffic และ error ของ upstream ห้ามคัดลอก credentials หรือ raw log มาประกอบ PR

## Release ผ่าน Cloud Run

ส่งงานด้วย PR จาก feat/... เข้า develop รอเจ้าของ merge แล้วเปิด PR จาก develop เข้า main โดยตรง เมื่อเปิด CD แล้ว การสร้าง tag `release/vX.Y.Z` บน commit ล่าสุดที่ได้จาก PR นี้เริ่ม CI/CD จริง ห้ามสร้าง tag, apply, เปิด auto-merge หรือ deploy เพื่อทดสอบ PR อ้างอิงเฉพาะ .env.example และ terraform.tfvars.example เก็บ .terraform.lock.hcl หลังตรวจ checksums และกันไฟล์ state, plan, credentials และ tfvars จริงออกจาก Git และ Docker

ตรวจค่า timeout 300 วินาทีและ concurrency 40 ในแผน service ทุกครั้ง เวลารอสตรีมฝั่ง BFF 135 วินาทีต้องมากกว่าอายุสตรีม API 120 วินาที ทวนทั้ง heartbeat การต่อใหม่ และปริมาณ polling ใน staging ก่อนเปิดจริง
