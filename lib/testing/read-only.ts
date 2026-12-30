// The locks that keep us from ever changing anything in Jobber or the real
// QuickBooks: a request goes out only if all it does is read.

/** Throws unless `source` is GraphQL that only reads. */
export function assertReadOnly(source: string): void {
  const refuse = () => {
    throw new Error("Refused: only reading from Jobber is allowed.");
  };
  // Leave out quoted text and comments, so what's left is the request itself.
  const code = source.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|#[^\n\r]*/g, " ");
  if (code.includes('"')) refuse(); // an unfinished quote could hide something
  if (/\b(mutation|subscription)\b/i.test(code)) refuse();

  // Each top-level part must be a query or a fragment.
  let depth = 0;
  let heading = "";
  let queries = 0;
  for (const char of code) {
    if (char === "{" && depth++ === 0) {
      const kind = heading.trim();
      if (kind === "" || /^query\b/.test(kind)) queries++;
      else if (!/^fragment\b/.test(kind)) refuse();
      heading = "";
    } else if (char === "}") {
      if (--depth < 0) refuse();
    } else if (depth === 0) heading += char;
  }
  if (depth !== 0 || queries !== 1 || heading.trim() !== "") refuse();
}

/** Throws unless `source` is one QuickBooks SELECT. */
export function assertSelect(source: string): void {
  if (!/^SELECT [\w*(), ]+ FROM \w+( |$)/.test(source) || source.includes(";")) throw new Error("Refused: only reading from the real QuickBooks is allowed.");
}
