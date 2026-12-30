import { z } from "zod";

const positive = z.int32().positive();
export const photoKey = z.uuidv4().lowercase();
export const variant = z.enum(["thumb", "full"]);
export const uploadType = z.enum(["image/jpeg", "image/png", "image/webp"]);
export const maxUpload = 2 * 1024 * 1024;
export const target = z.strictObject({ id: positive, revision: positive });
export type Target = z.infer<typeof target>;
export const receipt = target.extend({ photoKey: photoKey.nullable() });

export const batchLimit = 64;
export type Variant = z.infer<typeof variant>;
const keys = z.array(photoKey).min(1).max(batchLimit).refine(list => new Set(list).size === list.length);
export const requests = {
  prepare: target.extend({ contentType: uploadType, size: z.int().positive().max(maxUpload) }),
  complete: z.strictObject({ uploadId: photoKey }),
  download: z.strictObject({ keys, variant }),
  remove: target,
};
export type Operation = keyof typeof requests;
export const operation = z.enum(Object.keys(requests) as Operation[]);
const signed = z.strictObject({ url: z.string().min(1).max(4096), expiresAt: z.iso.datetime() });
export const prepared = signed.extend({ uploadId: photoKey });
export const downloads = z.strictObject({ items: z.array(signed.extend({ key: photoKey })).max(batchLimit) });

export function changedPhoto(input: Target, uploaded: boolean, body: unknown) {
  const result = receipt.parse(body);
  if (result.id !== input.id || result.revision !== input.revision + 1 || !!result.photoKey !== uploaded) {
    throw new Error("Unexpected photo receipt");
  }
  return result;
}

// Reject a mislabeled file before creating a browser preview. Rust decodes and
// checks the full image independently before publishing either variant.
export function matchesType(bytes: Uint8Array, type: string) {
  const starts = (offset: number, ...values: number[]) => values.every((n, i) => bytes[offset + i] === n);
  switch (type) {
    case "image/jpeg": return starts(0, 255, 216, 255);
    case "image/png": return starts(0, 137, 80, 78, 71, 13, 10, 26, 10);
    case "image/webp": return starts(0, 82, 73, 70, 70) && starts(8, 87, 69, 66, 80);
    default: return false;
  }
}

export function fits(width: number, height: number) {
  return width > 0 && height > 0 && width <= 4096 && height <= 4096 && width * height <= 12_000_000;
}
