import type { Language } from "../../shared/language";
import type { Notice } from "./client";
import type { Device } from "./contract";

type Text = Record<Language, string>;
export const statuses: Record<Device["status"], Text> = {
  Pending: { th: "รอจับคู่", en: "Waiting to pair" },
  Active: { th: "จับคู่แล้ว", en: "Paired" },
  Expired: { th: "หมดอายุ", en: "Expired" },
  Revoked: { th: "ถอนสิทธิ์แล้ว", en: "Revoked" },
};
export const messages: Record<Notice, Text> = {
  invalid: { th: "ตรวจข้อมูลที่กรอกแล้วลองอีกครั้ง", en: "Check the details and try again." },
  invalid_session: { th: "สิทธิ์ใช้งานสิ้นสุดแล้ว โปรดยืนยันตัวตนใหม่", en: "Access has ended. Sign in again." },
  session_changed: { th: "บัญชีหรือจอครัวเปลี่ยนไป โปรดรีเฟรชแล้วตรวจรายการใหม่", en: "Your sign-in or display changed. Refresh and review the latest details." },
  forbidden: { th: "บัญชีนี้ไม่มีสิทธิ์ทำรายการ", en: "This account does not have permission." },
  conflict: { th: "ข้อมูลเปลี่ยนไป โปรดรีเฟรชและตรวจสอบอีกครั้ง", en: "The details have changed. Refresh and check again." },
  expired: { th: "หมดเวลาแล้ว กรุณาเริ่มใหม่", en: "Time is up. Start again." },
  invalid_credential: { th: "ตรวจสอบ Passkey ไม่สำเร็จ โปรดเลือกกุญแจที่ลงทะเบียนไว้", en: "Could not verify the passkey. Choose a registered key." },
  unavailable: { th: "เชื่อมต่อไม่ได้ โปรดรีเฟรชเพื่อตรวจผลก่อนทำรายการซ้ำ", en: "Unable to connect. Refresh to check the result before retrying." },
  device: { th: "อุปกรณ์ไม่ส่งผลยืนยัน กรุณาลองอีกครั้ง", en: "No response from the device. Please try again." },
  unsupported: { th: "กรุณาใช้เบราว์เซอร์ที่รองรับ Passkey บนเว็บไซต์ที่ปลอดภัย", en: "Use a browser that supports passkeys on a secure site." },
  interrupted: { th: "ยังไม่ได้ยืนยัน Passkey กรุณาลองอีกครั้ง", en: "Passkey confirmation was interrupted. Please try again." },
  camera: { th: "เปิดกล้องไม่ได้ กรุณากรอกรหัสจับคู่แทน", en: "Camera unavailable. Enter the pairing code instead." },
  revoked: { th: "ถอนสิทธิ์จอครัวแล้ว", en: "Display access revoked." },
};
