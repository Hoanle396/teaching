import katex from "katex";

export function MathText({ children }: { children: string }) {
  return children.split(/(\$[^$]+\$)/g).map((part, i) =>
    part.length > 2 && part.startsWith("$") && part.endsWith("$")
      ? <span key={i} dangerouslySetInnerHTML={{ __html: katex.renderToString(part.slice(1, -1), { throwOnError: false, trust: false }) }} />
      : <span key={i}>{part}</span>);
}
