# จากตัวอย่างในเครื่องสู่ Cloud Run

**ค่าเริ่มต้นเปิดเฉพาะ CI** โปรแกรมใช้ได้ในเครื่องโดยไม่ตั้ง GitHub Environment ผู้ดูแลที่พร้อมดูแล production จึงค่อยเปิด CD ใน repo ของตนเอง หลังตั้งค่าครั้งแรก เป้าหมายคือ push tag หนึ่งครั้งต่อบริการแล้วให้ Actions สร้าง image ตรวจแผน อัปเดต Cloud Run และตรวจผลให้เสร็จ

## 1. เตรียมครั้งแรกสำหรับผู้ดูแล

1. เตรียม repo ของคุณสองตัวภายใต้เจ้าของเดียวกัน ตรวจว่ามี `main` และสร้าง `develop` จาก `main` ถ้ายังไม่มี ใช้ PR จาก `feat/...` ไป `develop` แล้วเปิด PR จาก `develop` เข้า `main` โดยตรง ตั้งกฎห้าม force push และจำกัดการสร้าง ย้าย หรือลบ tag `release/v*` ให้ผู้ปล่อยที่ได้รับมอบหมาย ตรวจสิทธิ์แก้ workflow, Dockerfile และ infra ด้วย
2. ใช้ [คู่มือโครงสร้าง](infra/README.md) คู่กับอีก repo เลือก project, region และโดเมนที่คุณดูแล ตรวจค่าใช้จ่าย Cloud SQL, Load Balancer, Cloud Run รวมเวลาเปิด SSE, ที่เก็บข้อมูลและ traffic ก่อนสร้างทรัพยากร โครงสร้างตัวอย่างไม่จัดการ Budget Alert ใช้ไฟล์ตัวแปรส่วนตัวนอก Git ห้ามส่ง state, plan, URL ฐาน, key หรือ token เข้า repo
3. ตรวจ GitHub owner ID กับ repository ID และชื่อเต็ม `owner/repo` ของทั้งสองฝั่งใน GitHub ของคุณ ตั้ง `github_owner_id`, `repository_ids` และ `repository_names` ใน Backend Foundation ให้ตรงกัน `api` คือ Backend และ `web` คือ Frontend ตัวอย่างคำสั่งอ่าน metadata เมื่อคุณลงชื่อเข้า GitHub CLI ไว้แล้ว ใช้ในแต่ละ repo ที่ clone มา

```powershell
gh repo view --json nameWithOwner
gh api "repos/{owner}/{repo}" --jq '{repo: .full_name, repo_id: .id, owner_id: .owner.id}'
```

4. ให้ผู้ดูแลตรวจและอนุมัติแผนแต่ละขั้น เริ่มด้วย private state bucket และ Foundation ตรวจ API ที่ต้องใช้รวมถึง IAM Service Account Credentials API เตรียม PostgreSQL และ Secret Manager แล้วสร้าง Cloud Run สองบริการแบบ standby จาก digest ที่ตรวจแล้ว ตามด้วย Edge และ DNS รอให้ TLS ใช้งานได้ ตรวจ WIF แยกสอง provider, สิทธิ์ push image, อ่านเขียน state เฉพาะบริการ, actAs, อัปเดต service และติดตาม operation ห้ามมอบสิทธิ์ผู้ดูแลทั้งโปรเจกต์ให้ CD
5. ตรวจ backup กับวิธีกู้คืนและทดสอบในระบบแยกก่อนอนุมัติ production เว็บ standby ที่แสดงหน้าตัวอย่าง Cloud Run ยังไม่ใช่ผลยืนยันว่าแอปเชื่อมฐานได้

## 2. ตั้ง Environment ด้วยตนเองทั้งสอง repo

เปิด GitHub ของแต่ละ repo → **Settings → Environments → New environment** ตั้งชื่อ `production` แล้วเลือก **Configure environment** ถ้ามีแล้วให้ตรวจค่าเดิม ใน **Deployment branches and tags** เลือก **Selected branches and tags** เพิ่มกฎชนิด **Tag** เป็น `release/v*` ตรวจว่าไม่มีกฎอื่นเปิดทาง deploy จาก branch คงเงื่อนไขการอนุมัติที่ทีมกำหนด

ไปที่ **Environment variables → Add environment variable** เพิ่มทีละชื่อจาก `vars` ใน job `deploy` ของไฟล์ตัวอย่างนี้และอีก repo ใช้ค่าจากระบบของคุณเอง

| ตัวแปร | Backend | Frontend |
|---|---|---|
| `GCP_PROJECT_ID` | Project ID ที่ใช้กับ Terraform | Project ID เดียวกัน |
| `GCP_REGION` | Region ของ Cloud Run และ Artifact Registry | Region เดียวกัน |
| `APP_DOMAIN` | โดเมนหลัก ไม่ใส่ scheme, path หรือ `api.` | โดเมนเดียวกัน |
| `GCP_WIF_PROVIDER` | ชื่อเต็มจาก Foundation output `github_providers.api` | ชื่อเต็มจาก `github_providers.web` |
| `DATABASE_URL_VERSION` | เลขเวอร์ชันที่เปิดใช้งานของ secret ฐานข้อมูล | ไม่ต้องเพิ่ม |

Backend มี 5 ตัวแปร Frontend มี 4 ตัวแปร ห้ามใส่รหัสผ่านหรือ connection string ในช่องเหล่านี้ ใช้ OIDC ผ่าน WIF แทนไฟล์กุญแจ ห้ามนำค่าจากภาพสาธิตมาใช้

## 3. เปิด CD ผ่าน PR เพียงครั้งเดียว

ในแต่ละ repo แยก branch จาก `develop` ตรวจ diff ของ [แม่แบบ release](infra/ci.release.yml.example) กับ [CI ที่ใช้อยู่](.github/workflows/ci.yml) ให้ครบ โดยเฉพาะงานที่มีสิทธิ์ `id-token: write` เมื่อตรวจแล้วให้ใช้เนื้อหาแม่แบบแทนไฟล์ `.github/workflows/ci.yml` ที่ path เดิม เก็บแม่แบบไว้สำหรับชุดทดสอบ ถ้ามี CI ที่ปรับเองให้ทวนและปรับทั้งสองไฟล์ให้ตรงกันก่อน

รัน `python -B infra/test_release.py` แล้วตรวจ Terraform และ CI ตาม [คู่มือ](infra/README.md) ให้ผ่าน ส่ง PR เข้า `develop` จากนั้น PR `develop` เข้า `main` โดยตรง รอเจ้าของตรวจและ merge ห้ามใช้ tag ทดสอบ PR การตั้ง Environment อย่างเดียวจะไม่เปิด CD

## 4. ปล่อยแต่ละรุ่นเมื่ออนุมัติแล้ว

เริ่ม Backend ก่อน รอ API พร้อมและตรวจ migration แล้วค่อยทำซ้ำใน Frontend เลือกเลขใหม่รูปแบบ `release/vX.Y.Z` เช่น `release/v1.0.0` ใช้ตัวเลขสามส่วน ไม่มีศูนย์นำหน้า ไม่มี suffix ห้ามใช้ tag ซ้ำ

ผู้ปล่อยตรวจ repo ปลายทางและ commit ที่ merge จาก PR ล่าสุดบน GitHub เทียบกับ `origin/main` ก่อน ใช้คำสั่งต่อไปนี้ใน PowerShell เมื่อพร้อม deploy จริงเท่านั้น

```powershell
git fetch origin main --tags
if ($LASTEXITCODE -ne 0) { throw 'Fetch failed' }
$sha = git rev-parse --verify refs/remotes/origin/main
if ($LASTEXITCODE -ne 0) { throw 'Missing main' }
$approved = Read-Host 'Approved main commit (full SHA)'
if ($approved -cne $sha) { throw 'Unexpected main commit' }
$tag = Read-Host 'New release tag'
if ($tag -cnotmatch '^release/v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Bad tag' }
git tag $tag $sha
if ($LASTEXITCODE -ne 0) { throw 'Could not create a new tag' }
git push origin "refs/tags/$tag"
if ($LASTEXITCODE -ne 0) { throw 'Tag push failed' }
```

**การ push บรรทัดท้ายเริ่ม production จริงเมื่อเปิด CD แล้ว** ระบบตรวจว่า tag ตรงกับ HEAD ล่าสุดของ `main` และ PR ที่ merge มาจาก `develop` ใน repo เดียวกัน หากตั้ง required reviewers ไว้ต้องรอผู้อนุมัติด้วย

## 5. ตรวจผล

ดูงาน CI, promotion และ deploy ของ tag นั้น ตรวจว่า digest ใน Artifact Registry ตรงกับ revision ที่พร้อมและรับ traffic ทั้งหมด ทวน API ตรงแบบไม่ยืนยันตัวตนต้องตอบ 403 ส่วนเว็บ `/` และ `/api/menu` ต้องตอบ 200 และเมนูเป็น JSON ตรวจว่าหน้าเว็บเป็นแอปจริงและทดสอบเมนูผ่านเว็บ หากไม่ผ่านให้หยุดปล่อยอีกบริการ ตรวจ migration และความเข้ากันได้กับ revision เดิมก่อนตัดสินใจย้อนกลับ เก็บข้อมูลลับออกจาก logs และรายงาน
