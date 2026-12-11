"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./wallet-view.module.css";

export function WalletCarousel({ children }: { children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [position, setPosition] = useState({ previous: false, next: false });

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const update = () => setPosition({ previous: element.scrollLeft > 1, next: element.scrollLeft + element.clientWidth < element.scrollWidth - 1 });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, []);

  function scroll(direction: -1 | 1) {
    const element = list.current;
    if (!element) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({ left: element.clientWidth * direction, behavior: reducedMotion ? "instant" : "smooth" });
  }

  return (
    <div className="min-w-0">
      <div className={styles.carouselControls}>{(position.previous || position.next) && <>
        <button type="button" aria-label="Previous Wallets" disabled={!position.previous} onClick={() => scroll(-1)}>←</button>
        <button type="button" aria-label="Next Wallets" disabled={!position.next} onClick={() => scroll(1)}>→</button>
      </>}</div>
      <ul ref={list} className={styles.walletCarousel} aria-label="Wallets">{children}</ul>
    </div>
  );
}
