/** Ersatz für next/link in der Vorschau: ein schlichter Anker auf #name. */
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { scrollToFragment, toHash } from "./navigation";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean | null; children?: ReactNode };

export default function Link({ href, prefetch, children, onClick, ...rest }: Props) {
  void prefetch;
  return (
    <a href={toHash(href)} onClick={(e) => { onClick?.(e); scrollToFragment(href); }} {...rest}>
      {children}
    </a>
  );
}
