"use client";

import Image from "next/image";
import { useRef, useState } from "react";

/** An item's photos (issue #183, board N): swipe on phones, arrows and thumbnails on larger screens, "1 / 6". */
export function ItemGallery({ images, title }: { images: string[]; title: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (n: number) => {
    const el = track.current;
    if (!el) return;
    const i = Math.max(0, Math.min(images.length - 1, n));
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  if (!images.length)
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-panel bg-navy/[0.05] text-[14px] text-navy/55">
        The seller hasn&apos;t added photos yet.
      </div>
    );

  return (
    <div>
      <div className="relative -mx-5 overflow-hidden md:mx-0 md:rounded-panel">
        <div
          ref={track}
          onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={`Photos of ${title}`}
          role="region"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(at + 1);
            if (e.key === "ArrowLeft") go(at - 1);
          }}
        >
          {images.map((src, i) => (
            <div key={src} className="relative aspect-[4/3] w-full shrink-0 snap-center bg-navy/[0.05]">
              <Image src={src} alt={`${title}, photo ${i + 1} of ${images.length}`} fill priority={i === 0} sizes="(min-width:1024px) 60vw, 100vw" className="object-cover" />
            </div>
          ))}
        </div>
        {images.length > 1 && (
          <>
            <span className="absolute right-3 bottom-3 rounded-full bg-navy/80 px-2.5 py-1 text-[12px] font-semibold text-white" aria-hidden="true">
              {at + 1} / {images.length}
            </span>
            <button type="button" aria-label="Previous photo" disabled={at === 0} onClick={() => go(at - 1)} className="press absolute top-1/2 left-3 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 shadow-card disabled:opacity-0 md:flex">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" aria-label="Next photo" disabled={at === images.length - 1} onClick={() => go(at + 1)} className="press absolute top-1/2 right-3 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 shadow-card disabled:opacity-0 md:flex">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="mt-2 hidden gap-2 overflow-x-auto [scrollbar-width:none] md:flex [&::-webkit-scrollbar]:hidden">
          {images.map((src, i) => (
            <button key={src} type="button" aria-label={`Show photo ${i + 1}`} aria-current={i === at} onClick={() => go(i)} className={`press relative h-16 w-[86px] shrink-0 overflow-hidden rounded-field ${i === at ? "ring-2 ring-navy ring-offset-2" : "opacity-75 hover:opacity-100"}`}>
              <Image src={src} alt="" fill sizes="86px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
