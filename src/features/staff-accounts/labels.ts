import type { Language } from "../../shared/language";
import type { Notice } from "./client";
import type { Action, AuditEvent, Snapshot } from "./contract";

type Text = Record<Language, string>;

export const roles: Record<Snapshot["role"], Text> = {
  Owner: { th: "เจ้าของร้าน", en: "Owner" },
  Admin: { th: "แอดมิน", en: "Admin" },
  Chef: { th: "ทีมครัว", en: "Chef" },
};
export const statuses: Record<Snapshot["status"], Text> = {
  Active: { th: "ใช้งานอยู่", en: "Active" },
  Suspended: { th: "ระงับชั่วคราว", en: "Suspended" },
  Deactivated: { th: "ปิดถาวร", en: "Deactivated" },
};
export const actions: Record<Action, Text> = {
  suspend: { th: "ระงับชั่วคราว", en: "Suspend" },
  restore: { th: "เปิดบัญชีอีกครั้ง", en: "Restore" },
  deactivate: { th: "ปิดบัญชีถาวร", en: "Deactivate permanently" },
  promote: { th: "เปลี่ยนเป็นแอดมิน", en: "Promote to admin" },
  demote: { th: "เปลี่ยนเป็นทีมครัว", en: "Change to chef" },
  grantKitchen: { th: "เปิดสิทธิ์ครัว", en: "Grant kitchen access" },
  revokeKitchen: { th: "ปิดสิทธิ์ครัว", en: "Remove kitchen access" },
};
export const effects: Record<Action, Text> = {
  suspend: { th: "พนักงานจะเข้าสู่ระบบไม่ได้จนกว่าจะเปิดบัญชีอีกครั้ง", en: "This person can’t sign in until the account is restored." },
  restore: { th: "พนักงานจะเข้าสู่ระบบด้วย Passkey ได้อีกครั้ง", en: "This person can sign in with a passkey again." },
  deactivate: { th: "ปิดแล้วจะเปิดบัญชีนี้อีกไม่ได้ ประวัติเดิมยังตรวจสอบได้", en: "This account can’t be reopened. Its history will remain available." },
  promote: { th: "พนักงานจะได้สิทธิ์แอดมินและเสียสิทธิ์งานครัวอัตโนมัติ หากยังทำงานครัวต้องเปิดสิทธิ์ครัวอีกครั้ง",
    en: "This person will gain admin access and lose automatic kitchen access. Grant kitchen access separately if needed." },
  demote: { th: "พนักงานจะเสียสิทธิ์แอดมินและได้สิทธิ์งานครัวอัตโนมัติ", en: "This person will lose admin access and get kitchen access automatically." },
  grantKitchen: { th: "พนักงานจะจัดการคิวและดูประวัติครัวได้โดยคงบทบาทเดิม", en: "This person can manage kitchen orders and view their history without changing roles." },
  revokeKitchen: { th: "พนักงานจะเข้าเมนูคิวครัวและประวัติครัวไม่ได้ บทบาทเดิมยังคงอยู่", en: "This person will lose access to kitchen orders and history. Their role stays the same." },
};
export const events: Record<AuditEvent["action"], Text> = {
  "staff.nominated": { th: "เสนอชื่อทีมครัว", en: "Chef nominated" },
  "staff.invited": { th: "ออกคำเชิญ", en: "Invitation issued" },
  "staff.claimed": { th: "รับคำเชิญ", en: "Invitation accepted" },
  "staff.enrolled": { th: "ลงทะเบียน Passkey", en: "Passkey registered" },
  "staff.approved": { th: "อนุมัติบัญชี", en: "Account approved" },
  "staff.rejected": { th: "ปฏิเสธคำเชิญ", en: "Invitation declined" },
  "staff.revoked": { th: "ยกเลิกคำเชิญ", en: "Invitation revoked" },
  "staff.expired": { th: "คำเชิญหมดอายุ", en: "Invitation expired" },
  "staff.suspended": { th: "ระงับบัญชีชั่วคราว", en: "Account suspended" },
  "staff.restored": { th: "เปิดบัญชีอีกครั้ง", en: "Account restored" },
  "staff.deactivated": { th: "ปิดบัญชีถาวร", en: "Account deactivated" },
  "staff.promoted": { th: "เปลี่ยนเป็นแอดมิน", en: "Promoted to admin" },
  "staff.demoted": { th: "เปลี่ยนเป็นทีมครัว", en: "Changed to chef" },
  "staff.kitchen_granted": { th: "เปิดสิทธิ์ครัว", en: "Kitchen access granted" },
  "staff.kitchen_revoked": { th: "ปิดสิทธิ์ครัว", en: "Kitchen access removed" },
};
export const messages: Record<Notice, Text> = {
  saved: { th: "บันทึกแล้ว", en: "Changes saved." },
  changed: { th: "บัญชีที่เข้าสู่ระบบเปลี่ยนไปหรือเข้าสู่ระบบใหม่ โปรดรีเฟรชและตรวจรายการอีกครั้ง", en: "Your sign-in changed. Refresh and review the latest details." },
  invalid: { th: "ข้อมูลไม่ถูกต้อง โปรดรีเฟรชแล้วลองอีกครั้ง", en: "Invalid request. Refresh and try again." },
  invalid_session: { th: "เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบอีกครั้ง", en: "Your session has ended. Sign in again." },
  forbidden: { th: "ไม่มีสิทธิ์ทำรายการนี้ กลับไปตรวจเมนูพนักงาน", en: "You don’t have permission for this action. Return to the staff menu." },
  conflict: { th: "ข้อมูลเปลี่ยนไป โปรดตรวจรายการล่าสุดก่อนยืนยันอีกครั้ง", en: "Account changed. Review the latest details before confirming again." },
  expired: { th: "หมดเวลายืนยันแล้ว เลือกคำสั่งใหม่เพื่อลองอีกครั้ง", en: "Confirmation expired. Select the action again to retry." },
  invalid_credential: { th: "ยืนยัน Passkey ไม่สำเร็จ ลองเลือก Passkey ของบัญชีที่เข้าสู่ระบบ", en: "Couldn’t verify the passkey. Use the passkey for your signed-in account." },
  unavailable: { th: "เชื่อมต่อหรืออ่านผลไม่ได้ รีเฟรชเพื่อตรวจสถานะก่อนทำรายการซ้ำ", en: "Connection or response error. Refresh to check the result before trying again." },
  interrupted: { th: "ยังไม่ได้รับการยืนยัน ตรวจรายการแล้วลองอีกครั้ง", en: "Confirmation didn’t arrive. Review the action and try again." },
  device: { th: "อุปกรณ์ไม่ส่งผลยืนยันที่ใช้ได้ ลองเลือก Passkey ที่ลงทะเบียนไว้", en: "No usable response from your device. Try your registered passkey again." },
  unsupported: { th: "ใช้เบราว์เซอร์ที่รองรับ Passkey บนเว็บไซต์ที่ปลอดภัย", en: "Use a browser that supports passkeys on a secure site." },
};
