import { useEffect, useRef } from "react";
import { secret } from "../../shared/auth-contract";
import type { Language } from "../../shared/language";
import { Dialog } from "./common";
import styles from "./invitations.module.css";

export function Scanner({ lang, close, onResult, instruction }: {
  lang: Language; close: () => void; onResult: (token?: string) => void; instruction?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      element.srcObject = null;
    };
    const cancel = () => { if (document.hidden) { stop(); close(); } };

    async function scan(preview: HTMLVideoElement) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      if (stopped) return stop();
      preview.srcObject = stream;
      await preview.play();
      const { default: decode } = await import("jsqr");
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Preview unavailable");
      // Limit camera processing to five frames per second. No images leave the device.
      while (!stopped) {
        if (preview.readyState >= 2 && preview.videoWidth > 0) {
          const scale = Math.min(1, 720 / Math.max(preview.videoWidth, preview.videoHeight));
          canvas.width = Math.round(preview.videoWidth * scale);
          canvas.height = Math.round(preview.videoHeight * scale);
          context.drawImage(preview, 0, 0, canvas.width, canvas.height);
          const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
          const token = secret.safeParse(decode(data, width, height)?.data);
          if (token.success) {
            stop();
            onResult(token.data);
            return;
          }
        }
        await new Promise<void>(resolve => { timer = setTimeout(resolve, 200); });
      }
    }

    document.addEventListener("visibilitychange", cancel);
    void scan(element).catch(() => {
      if (!stopped) { stop(); onResult(); }
    });
    return () => { stop(); document.removeEventListener("visibilitychange", cancel); };
  }, [close, onResult]);

  return (
    <Dialog lang={lang} title={lang === "th" ? "สแกน QR" : "Scan QR"} close={close}>
      <video className={styles.preview} ref={video} muted playsInline />
      <p>{instruction ?? (lang === "th" ? "ให้ QR คำเชิญอยู่กลางภาพ กล้องจะปิดทันทีที่อ่านรหัสได้"
        : "Center the invitation QR in the frame. The camera stops as soon as the code is read.")}</p>
    </Dialog>
  );
}
