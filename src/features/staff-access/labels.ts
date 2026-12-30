import type { Section } from "./contract";
import type { Language } from "../../shared/language";

type Translation = Record<Language, string>;

export const groups: { title: Translation; sections: Section[] }[] = [
  { title: { th: "หน้าร้าน", en: "Restaurant" }, sections: ["tables", "catalog", "sales", "store"] },
  { title: { th: "งานครัว", en: "Kitchen" }, sections: ["kitchen", "history"] },
  { title: { th: "พนักงานและสิทธิ์", en: "Staff and access" }, sections: ["team", "accounts", "audit"] },
];

export const headings: Record<Section, Translation> = {
  tables: { th: "จัดการโต๊ะ", en: "Tables" },
  catalog: { th: "จัดการเมนู", en: "Menu" },
  sales: { th: "ยอดขาย", en: "Sales" },
  store: { th: "จัดการร้าน", en: "Store" },
  kitchen: { th: "คิวครัว", en: "Kitchen queue" },
  history: { th: "ประวัติออเดอร์", en: "Order history" },
  team: { th: "พนักงานใหม่", en: "Team onboarding" },
  accounts: { th: "จัดการบัญชี", en: "Staff accounts" },
  audit: { th: "ประวัติสิทธิ์", en: "Access history" },
};
