import "preact";

declare module "preact" {
  namespace JSX {
    interface IntrinsicElements {
      "k-title": HTMLAttributes<HTMLElement>;
      "k-decode": HTMLAttributes<HTMLElement>;
      "k-glitch": HTMLAttributes<HTMLElement>;
      "k-typed": HTMLAttributes<HTMLElement> & { lines: string };
    }
  }
}
