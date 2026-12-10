"use client";

import { useRef, useState, type ReactNode } from "react";
import styles from "./dashboard.module.css";

export function SummaryCarousel({ children, labels }: { children: ReactNode; labels: readonly string[] }) {
  const list = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  function update() {
    const element = list.current;
    if (!element) return;
    const cards = Array.from(element.children) as HTMLElement[];
    const current = element.scrollLeft + (cards[0]?.offsetLeft ?? 0);
    const last = Math.max(0, element.scrollWidth - element.clientWidth);
    const nearest = current <= (cards[0]?.offsetLeft ?? 0) ? 0
      : element.scrollLeft >= last - 1 ? cards.length - 1
      : cards.reduce((best, card, i) => (
        Math.abs(card.offsetLeft - current) < Math.abs(cards[best].offsetLeft - current) ? i : best
      ), 0);
    setActive(nearest);
  }

  function show(index: number) {
    const element = list.current;
    const card = element?.children[index] as HTMLElement | undefined;
    const first = element?.children[0] as HTMLElement | undefined;
    if (!element || !card || !first) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: card.offsetLeft - first.offsetLeft, behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <section className={styles.summary} aria-label="Account overview">
      <ul className={styles.metrics} ref={list} onScroll={update}>{children}</ul>
      <fieldset className={styles.carouselControls}>
        <legend className="sr-only">Choose a summary card</legend>
        {labels.map((label, index) => <button type="button" key={label} aria-label={label}
          aria-current={index === active ? "true" : undefined}
          onClick={() => show(index)}><span /></button>)}
      </fieldset>
    </section>
  );
}
