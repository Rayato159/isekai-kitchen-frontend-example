import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { Language } from "../../shared/language";
import { Photo } from "../menu/menu-view";
import shared from "../staff-invitations/invitations.module.css";
import { fits, matchesType, maxUpload, uploadType } from "./contract";
import styles from "./photo.module.css";

type Preview = { file: File; url: string };
type Issue = "invalid" | "retry";

export function usePhotoDraft() {
  const [value, update] = useState<Preview | null>();
  const [error, mark] = useState<Issue>();
  const [reading, wait] = useState(false);
  const active = useRef<{ url?: string } | undefined>(undefined);
  useEffect(() => () => {
    if (active.current?.url) URL.revokeObjectURL(active.current.url);
    active.current = undefined;
  }, []);

  function reset(remove = false) {
    if (active.current?.url) URL.revokeObjectURL(active.current.url);
    active.current = undefined;
    update(remove ? null : undefined);
    mark(undefined);
    wait(false);
  }
  function failed(issue: Issue) {
    if (issue === "invalid") reset();
    mark(issue);
  }
  async function choose(file: File) {
    reset();
    const next: { url?: string } = {};
    active.current = next;
    wait(true);
    if (!uploadType.safeParse(file.type).success || !file.size || file.size > maxUpload) return failed("invalid");
    try {
      const bytes = await file.slice(0, 12).arrayBuffer();
      if (active.current !== next) return;
      if (!matchesType(new Uint8Array(bytes), file.type)) return failed("invalid");
      const img = new window.Image();
      next.url = URL.createObjectURL(file);
      img.src = next.url;
      await img.decode();
      if (active.current !== next) return;
      if (!fits(img.naturalWidth, img.naturalHeight)) return failed("invalid");
      update({ file, url: next.url });
      wait(false);
    } catch {
      if (active.current === next) failed("invalid");
    }
  }
  const edit = value === undefined ? undefined : { file: value?.file ?? null, failed };
  return { value, edit, choose, error, reading, reset };
}

type Props = {
  lang: Language;
  disabled: boolean;
  conflict: boolean;
  photoKey?: string | null;
  draft: ReturnType<typeof usePhotoDraft>;
};

export function PhotoField({ lang, disabled, conflict, photoKey, draft }: Props) {
  const { value, choose, error, reading, reset } = draft;
  const th = lang === "th";
  const removing = value === null;
  const discard = value !== undefined || error === "invalid";
  return <section className={styles.section} aria-labelledby="photo-label">
    <h3 id="photo-label">{th ? "รูปอาหาร" : "Dish photo"}</h3>
    <div className={styles.layout}>
      <div className={styles.frame}>
        {value
          ? <Image src={value.url} alt={th ? "ตัวอย่างก่อนบันทึก" : "New photo preview"} unoptimized fill
            data-photo-preview="" style={{ objectFit: "contain" }} />
          : <Photo dish={{ photoKey: removing ? null : photoKey }} lang={lang} />}
      </div>
      <div className={styles.controls}>
        <label className={styles.picker}>
          {reading ? (th ? "กำลังอ่านรูป…" : "Reading…") : (th ? "เลือกรูป" : "Choose photo")}
          <input type="file" accept={uploadType.options.join(",")} name="photo" disabled={disabled}
            aria-describedby="photo-formats" aria-invalid={error === "invalid"} onChange={event => {
              const file = event.currentTarget.files?.[0];
              if (file) void choose(file);
              event.currentTarget.value = "";
            }} />
        </label>
        {discard ? <button data-action="undo-photo" type="button" disabled={disabled} onClick={() => reset()}>
          {th ? "ยกเลิกการเปลี่ยนรูป" : "Undo photo change"}
        </button> : photoKey && <button data-action="remove-photo" type="button" disabled={disabled || reading}
          onClick={() => reset(true)}>{th ? "ลบรูปถ่าย" : "Remove photo"}</button>}
      </div>
    </div>
    <p id="photo-formats" className={shared.hint}>
      {th ? "JPG, PNG หรือ WebP ไม่เกิน 2 MB ด้านละไม่เกิน 4096 พิกเซล และรวมไม่เกิน 12 ล้านพิกเซล"
        : "JPG, PNG or WebP up to 2 MB, 4096 px per side and 12 megapixels total."}
    </p>
    {removing && <p role="status">{th ? "เมื่อบันทึก เมนูนี้จะแสดงโดยไม่มีรูปถ่าย" :
      "Saving will remove the photo from this dish."}</p>}
    {!conflict && error && <p data-photo-error="" role="alert" className={shared.feedback}>
      {error === "invalid"
        ? (th ? "ใช้รูปนี้ไม่ได้ เลือกไฟล์ใหม่หรือยกเลิกการเปลี่ยนรูป" : "Choose a valid image or undo the photo change.")
        : (th ? "ยังยืนยันผลการบันทึกรูปไม่ได้ ตรวจรายการล่าสุดแล้วลองอีกครั้ง" :
          "Photo save unconfirmed. Review the latest dish before retrying.")}
    </p>}
  </section>;
}
