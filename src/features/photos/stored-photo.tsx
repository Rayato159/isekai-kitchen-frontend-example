import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { Language } from "../../shared/language";
import type { Variant } from "./contract";
import { acquirePhoto } from "./downloads";

export function StoredPhoto({ photoKey, variant, lang }: {
  photoKey: string; variant: Variant; lang: Language;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const [source, show] = useState<string | null>();
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    let task: ReturnType<typeof acquirePhoto> | undefined;
    let observer: IntersectionObserver | undefined;
    const load = () => {
      if (!active || task) return;
      observer?.disconnect();
      task = acquirePhoto(photoKey, variant);
      void task.result.then(file => {
        if (!active) return;
        if (!file) return show(null);
        url = URL.createObjectURL(file);
        show(url);
      });
    };
    if (variant === "thumb" && frame.current && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) load();
      }, { rootMargin: "240px" });
      observer.observe(frame.current);
    } else load();
    return () => {
      active = false;
      observer?.disconnect();
      task?.release();
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoKey, variant]);

  const th = lang === "th";
  const state = source === undefined ? "loading" : source === null ? "error" : "ready";
  return <span className="photo" ref={frame} data-photo-state={state}>
    {source === undefined && (th ? "กำลังโหลดรูป…" : "Loading…")}
    {source === null && (th ? "โหลดรูปไม่ได้" : "Photo unavailable")}
    {source && <Image src={source} alt="" unoptimized fill data-photo={variant} referrerPolicy="no-referrer"
      style={{ objectFit: variant === "full" ? "contain" : "cover" }} onError={() => show(null)} />}
  </span>;
}
