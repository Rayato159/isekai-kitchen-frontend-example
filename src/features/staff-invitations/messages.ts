import type { Language } from "../../shared/language";
import type { Notice } from "./client";
import type { Item, Role } from "./contract";

type Text = Record<Language, string>;

export const roles: Record<Role, Text> = {
  Chef: { th: "ทีมครัว", en: "Chef" },
  Admin: { th: "แอดมิน", en: "Admin" },
};

export const statuses: Record<Item["status"], Text> = {
  Nominated: { th: "เสนอชื่อแล้ว", en: "Nominated" },
  Invited: { th: "รอรับคำเชิญ", en: "Invited" },
  Enrolling: { th: "กำลังสร้าง Passkey", en: "Enrolling" },
  PendingApproval: { th: "รออนุมัติ", en: "Awaiting approval" },
  Active: { th: "อนุมัติแล้ว", en: "Approved" },
  Revoked: { th: "ยกเลิกคำเชิญแล้ว", en: "Invitation revoked" },
  Rejected: { th: "ไม่อนุมัติคำเชิญ", en: "Invitation declined" },
  Expired: { th: "คำเชิญหมดอายุแล้ว", en: "The invitation has expired" },
};

export const messages: Record<Notice, Text> = {
  invalid: { th: "ตรวจชื่อผู้ใช้และรหัสเชิญอีกครั้ง", en: "Check the username and invitation code." },
  username: { th: "ใช้ตัวอักษรอังกฤษ ตัวเลข จุด ขีดกลาง หรือขีดล่าง 3–64 ตัว", en: "Use 3–64 English letters, numbers, dots, hyphens or underscores." },
  invalid_session: { th: "เซสชันสิ้นสุดแล้ว", en: "Your session has ended." },
  forbidden: { th: "ไม่มีสิทธิ์ทำรายการนี้", en: "You don’t have permission for this action." },
  conflict: { th: "ข้อมูลเปลี่ยนไปหรือชื่อผู้ใช้นี้ไม่ว่าง", en: "The request changed or the username is taken." },
  expired: statuses.Expired,
  invalid_credential: { th: "ยืนยัน Passkey ไม่สำเร็จ", en: "Couldn’t verify the passkey." },
  unavailable: { th: "เชื่อมต่อไม่ได้ ลองรีเฟรชเพื่อตรวจผลอีกครั้ง", en: "Connection failed. Refresh to check the result." },
  unsupported: { th: "อุปกรณ์นี้ไม่รองรับ Passkey ลองใช้เบราว์เซอร์ล่าสุดบนเว็บไซต์ที่ปลอดภัย",
    en: "Passkeys are unavailable. Use an up-to-date browser on a secure site." },
  interrupted: { th: "ยังไม่ได้รับการยืนยัน ลองใช้ Passkey อีกครั้ง", en: "Confirmation didn’t arrive. Try your passkey again." },
  device: { th: "ใช้งาน Passkey ไม่สำเร็จ ลองตรวจอุปกรณ์อีกครั้ง", en: "Couldn’t use the passkey. Check your device." },
  camera: { th: "เปิดกล้องไม่ได้ ลองกรอกรหัสเชิญแทน", en: "Camera unavailable. Enter the invitation code instead." },
  copied: { th: "คัดลอกรหัสแล้ว ส่งให้ผู้รับโดยตรงเท่านั้น", en: "Code copied. Share it privately with the recipient." },
  clipboard: { th: "คัดลอกอัตโนมัติไม่ได้ เลือกแสดงรหัสแล้วคัดลอกเอง", en: "Show the code and copy it manually." },
  nominated: { th: "เสนอชื่อแล้ว", en: "Nomination submitted." },
  revoked: { th: "ยกเลิกแล้ว", en: "Cancelled." },
  rejected: { th: "ปฏิเสธคำเชิญแล้ว", en: "Invitation declined." },
  approved: statuses.Active,
  changed: { th: "บัญชีหรือรายการเปลี่ยนไป โปรดตรวจข้อมูลล่าสุด", en: "The account or request changed. Check the latest details." },
  scanned: { th: "อ่าน QR แล้ว ตรวจชื่อผู้ใช้ก่อนรับคำเชิญ", en: "QR scanned. Check your username before accepting." },
};
