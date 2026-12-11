import type { ReactNode } from "react";

type SectionProps = {
  id: string;
  number?: string;
  title: ReactNode;
  children: ReactNode;
};

/** A numbered editorial section: small index, serif headline, then content. */
export function Section({ id, number, title, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="border-t border-rule py-16 sm:py-24">
      <div className="grid gap-6 md:grid-cols-[10rem_1fr] md:gap-10">
        <p className="font-mono text-xs tracking-widest text-muted uppercase md:pt-4">{number ? `${number} /` : ""}</p>
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="font-serif text-4xl leading-tight sm:text-6xl">
            {title}
          </h2>
          <div className="mt-8 text-muted">{children}</div>
        </div>
      </div>
    </section>
  );
}
