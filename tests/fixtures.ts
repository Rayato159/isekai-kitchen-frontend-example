import type { Menu } from "../src/features/menu/menu.ts";

export const fixture: Menu = {
  asOf: "2026-02-28T18:25:00Z",
  items: [
    {
      id: 1, nameTh: "ผัดไทยกุ้งสด", nameEn: "Shrimp Pad Thai",
      descriptionTh: "เส้นผัดซอสมะขาม", descriptionEn: "Tamarind rice noodles",
      category: "mains", priceSatang: 12000, available: true,
    },
    {
      id: 6, nameTh: "ชาไทยเย็น", nameEn: "Thai Iced Tea",
      descriptionTh: "ชาไทยใส่นม", descriptionEn: "Thai tea with milk",
      category: "drinks", priceSatang: 4500, available: false,
    },
  ],
};
