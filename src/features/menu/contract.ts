import { z } from "zod";
import { categories, type Menu } from "./menu.ts";
import { photoKey } from "../photos/contract.ts";

const dish = z.object({
  id: z.int().positive(),
  nameTh: z.string().trim().min(1),
  nameEn: z.string().trim().min(1),
  descriptionTh: z.string(),
  descriptionEn: z.string(),
  category: z.enum(categories),
  available: z.boolean(),
  priceSatang: z.int32().nonnegative(),
  photoKey: photoKey.nullish(),
});

export const menuSchema: z.ZodType<Menu> = z.object({
  items: z.array(dish).refine((items) => new Set(items.map(item => item.id)).size === items.length),
  asOf: z.iso.datetime(),
});
