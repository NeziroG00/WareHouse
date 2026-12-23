import { useMemo, useRef, useState } from "react";

/* أسماء خصائص CSS الشائعة في التصميم، وقيم قصيرة مفيدة */
const PROPS = [
  "color", "background", "background-color", "border", "border-bottom", "border-top", "border-radius",
  "font-size", "font-weight", "font-family", "line-height", "letter-spacing", "text-align", "text-transform",
  "padding", "padding-top", "padding-bottom", "margin", "margin-top", "margin-bottom", "width", "height",
  "display", "flex", "gap", "grid-template-columns", "justify-content", "align-items", "opacity",
  "white-space", "overflow", "box-shadow", "vertical-align", "break-inside",
];
const VALUES = [
  "inherit", "initial", "none", "auto", "bold", "normal", "center", "left", "right", "block", "inline-block",
  "flex", "grid", "solid", "dashed", "1px solid", "0", "100%", "nowrap", "wrap", "uppercase",
];

/* ألفاظ مفيدة مع المحدّدات المتاحة داخل الورقة */
export const DESIGN_HOOKS = [
  ".rs-sheet", ".rs-title", ".rs-org", ".rs-orgline", ".rs-meta", ".rs-metarow", ".rs-head", ".rs-logo",
  ".rs-rule", ".rs-table", ".rs-table th", ".rs-table td", ".rs-sec", ".rs-sum", ".rs-foot", ".rs-sign",
  ".rs-page", ".rs-thermal", ".rs-custom",
];

/* محرر CSS بإكمال الكلمات: تظهر اقتراحات أثناء الكتابة، وتُقبل بـTab أو Enter */
export function CssEditor({ value, onChange, maxLength }: { value: string; onChange: (v: string) => void; maxLength?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [sugg, setSugg] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);

  const pool = useMemo(() => {
    const seen = new Set<string>([...PROPS, ...VALUES, ...DESIGN_HOOKS]);
    for (const w of value.match(/[A-Za-z][\w-]{2,}/g) ?? []) seen.add(w);
    return [...seen];
  }, [value]);

  const update = (text: string, caret: number) => {
    const m = /[\w.-]+$/.exec(text.slice(0, caret));
    if (!m || m[0].length < 2) {
      setSugg([]);
      return;
    }
    const w = m[0].toLowerCase();
    const list = pool.filter((p) => p.toLowerCase().startsWith(w) && p.toLowerCase() !== w).slice(0, 6);
    setSugg(list);
    setIdx(0);
    setRange({ start: caret - m[0].length, end: caret });
  };

  const accept = (s: string) => {
    if (!range) return;
    onChange(value.slice(0, range.start) + s + value.slice(range.end));
    setSugg([]);
    const pos = range.start + s.length;
    requestAnimationFrame(() => {
      ref.current?.setSelectionRange(pos, pos);
      ref.current?.focus();
    });
  };

  return (
    <div className="relative">
      <textarea
        ref={ref}
        dir="ltr"
        maxLength={maxLength}
        value={value}
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value);
          update(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (sugg.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIdx((i) => (i + 1) % sugg.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIdx((i) => (i - 1 + sugg.length) % sugg.length);
          } else if (e.key === "Tab" || e.key === "Enter") {
            e.preventDefault();
            accept(sugg[idx]);
          } else if (e.key === "Escape") {
            setSugg([]);
          }
        }}
        onBlur={() => setTimeout(() => setSugg([]), 120)}
        className="min-h-32 w-full rounded-md border bg-background p-2 font-mono text-xs"
      />
      {sugg.length > 0 && (
        <div className="absolute start-2 top-2 z-20 w-64 overflow-hidden rounded-md border bg-card text-xs shadow-md" dir="ltr">
          {sugg.map((s, i) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                accept(s);
              }}
              className={`block w-full px-2 py-1 text-start font-mono ${i === idx ? "bg-accent text-foreground" : "text-muted-foreground"}`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
