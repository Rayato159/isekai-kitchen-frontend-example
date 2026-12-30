import type { Language } from "../../shared/language";
import type { Notice } from "./authentication";

export const messages: Record<Language, Record<Notice | "signed_out", string>> = {
  th: {
    signed_out: "ออกจากระบบแล้ว",
    invalid: "ข้อมูลไม่ครบ ลองยืนยัน Passkey อีกครั้ง",
    invalid_credential: "ยืนยันบัญชีไม่ได้ ลองเลือก Passkey ที่ลงทะเบียนไว้กับร้านนี้",
    invalid_session: "เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบอีกครั้ง",
    forbidden: "โปรดเปิดหน้าเข้าสู่ระบบจากเว็บไซต์ของร้าน",
    expired: "หมดเวลายืนยันแล้ว กดเข้าสู่ระบบเพื่อเริ่มใหม่",
    rate_limited: "ลองหลายครั้งเกินไป รอ 1 นาทีแล้วลองอีกครั้ง",
    unavailable: "เชื่อมต่อระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
    unsupported: "ใช้เบราว์เซอร์รุ่นล่าสุดที่รองรับ Passkey บนเว็บไซต์ที่ปลอดภัย",
    interrupted: "ยังไม่ได้รับการยืนยัน คำขออาจถูกยกเลิกหรือหมดเวลา หากใช้ Chrome Guest ให้ลองโปรไฟล์ปกติบนเครื่องเดิม แล้วเลือก Passkey ที่ลงทะเบียนไว้ภายใน 2 นาที",
    device: "เว็บไม่ได้รับผลยืนยัน Passkey ที่ใช้ได้ หากใช้ Chrome Guest ให้ลองโปรไฟล์ปกติบนเครื่องเดิม เข้าสู่ระบบใหม่แล้วเลือก Passkey ที่ลงทะเบียนไว้ กรอก PIN ในหน้าต่างยืนยันของอุปกรณ์เท่านั้น",
    logout_failed: "ยังยืนยันการออกจากระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดออกจากระบบอีกครั้ง",
  },
  en: {
    signed_out: "Signed out successfully.",
    invalid: "Incomplete details. Try your passkey again.",
    invalid_credential: "We couldn’t verify the account. Choose a passkey registered with this restaurant.",
    invalid_session: "Your session has ended. Sign in again.",
    forbidden: "Open the sign-in page from the restaurant’s website.",
    expired: "The request expired. Start sign-in again.",
    rate_limited: "Too many attempts. Wait a minute and try again.",
    unavailable: "Can’t reach the service. Check your connection and try again.",
    unsupported: "Use an up-to-date browser with passkey support on a secure site.",
    interrupted: "The request may have been cancelled or timed out. If you’re using Chrome Guest, try a regular profile on the same device. Sign in again and choose your registered passkey within 2 minutes.",
    device: "Your device didn’t return a usable passkey response. If you’re using Chrome Guest, try a regular profile on the same device. Choose your registered passkey and enter a PIN only in your device’s security prompt.",
    logout_failed: "Sign-out hasn’t been confirmed. Check your connection and sign out again.",
  },
};
