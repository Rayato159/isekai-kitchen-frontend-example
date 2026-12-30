import Image from "next/image";
import { useEffect, useRef, type ReactNode } from "react";
import { StoredPhoto } from "../photos/stored-photo";
import type { Dish, Language } from "./menu";
import { Icon } from "../../shared/icon";
import { formatPrice } from "./menu";

export function HeroArtwork() {
  return (
    <>
      <svg className="burst" viewBox="0 0 480 265" preserveAspectRatio="none" aria-hidden="true">
        <path d="M114 271 13 233 91 174 62 83 137 90 176 12 260 43 325 -9 399 54 482 45 451 142 518 218 413 262Z"
          fill="#fff5d6" stroke="#39281f" strokeWidth="3.2" strokeLinejoin="round" />
      </svg>
      <Image className="chef" src="/menu/chef.webp" alt="" width={1610} height={977} preload unoptimized />
      <span className="spark"><Icon name="sparkle" /></span>
      <svg className="swoosh" viewBox="0 0 74 44" aria-hidden="true">
        <path d="M3 9q20 36 50 20Q64 22 51 19C40 16 45 43 70 31m-6-7 7 7-4 10" fill="none"
          stroke="#4b3027" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
}

export function Photo({ dish, lang, full = false }: {
  dish: Pick<Dish, "photoKey">; lang: Language; full?: boolean;
}) {
  const variant = full ? "full" : "thumb";
  return dish.photoKey
    ? <StoredPhoto key={dish.photoKey + variant} photoKey={dish.photoKey} variant={variant} lang={lang} />
    : <span className="photo" data-photo-state="empty">{lang === "th" ? "ยังไม่มีรูป" : "No photo"}</span>;
}

type DishProps = { dish: Dish; lang: Language };
export function DishCard({ dish, lang, onOpen }: DishProps & { onOpen: () => void }) {
  const th = lang === "th";
  return (
    <button className={dish.available ? "dish" : "dish sold"} disabled={!dish.available}
      aria-haspopup={dish.available ? "dialog" : undefined} onClick={dish.available ? onOpen : undefined}>
      <Photo dish={dish} lang={lang} />
      {!dish.available && <span className="sold-label">{th ? "หมดแล้ว" : "Sold out"}</span>}
      <span className="caption">
        <span>{th ? dish.nameTh : dish.nameEn}</span>
        <span className="price">{formatPrice(dish.priceSatang)}</span>
        {dish.available && <span className="arrow"><Icon name="arrow" /></span>}
      </span>
    </button>
  );
}

export function DishDetails({ dish, lang, onClose, children }: DishProps & { onClose: () => void; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const th = lang === "th";
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="dish-name" aria-describedby="dish-description"
      onClose={(event) => { if (!event.currentTarget.open) onClose(); }}
      onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <div className="details">
        <Photo dish={dish} lang={lang} full />
        <button className="close" aria-label={th ? "ปิด" : "Close"} onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
        <div className="details-copy">
          <h2 id="dish-name">{th ? dish.nameTh : dish.nameEn}</h2>
          <p lang={th ? "en" : "th"}>{th ? dish.nameEn : dish.nameTh}</p>
          <p id="dish-description">{th ? dish.descriptionTh : dish.descriptionEn}</p>
          <div className="detail-end">
            <strong className="price">{formatPrice(dish.priceSatang)}</strong>
            <span className={dish.available ? "status" : "status sold"}>
              {dish.available ? (th ? "พร้อมขาย" : "Available") : (th ? "หมดแล้ว" : "Sold out")}
            </span>
          </div>
          {children}
        </div>
      </div>
    </dialog>
  );
}
