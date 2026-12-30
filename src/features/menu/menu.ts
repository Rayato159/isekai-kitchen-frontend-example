export type { Language } from "../../shared/language";
export { formatPrice } from "../../shared/money.ts";
export const categories = ["mains", "snacks", "drinks", "desserts"] as const;
export type Category = (typeof categories)[number];
export type Filter = "all" | Category;

export interface Dish {
  id: number;
  nameTh: string;
  nameEn: string;
  descriptionTh: string;
  descriptionEn: string;
  category: Category;
  available: boolean;
  priceSatang: number;
  photoKey?: string | null;
}

export interface Menu {
  items: Dish[];
  asOf: string;
}

export const labels = {
  th: { all: "ทั้งหมด", mains: "จานหลัก", snacks: "ทานเล่น", drinks: "เครื่องดื่ม", desserts: "ของหวาน" },
  en: { all: "All", mains: "Mains", snacks: "Snacks", drinks: "Drinks", desserts: "Desserts" },
};

export function filterMenu<T extends Dish>(items: T[], filter: Filter, query: string) {
  const term = query.trim().toLowerCase();
  return items.filter(({ category, nameTh, nameEn }) =>
    (filter === "all" || category === filter) &&
    (nameTh.toLowerCase().includes(term) || nameEn.toLowerCase().includes(term))
  );
}
