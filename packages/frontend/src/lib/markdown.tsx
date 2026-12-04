import { Fragment, type ReactNode } from 'react';

/**
 * A small, safe Markdown renderer for data-agent answers: headings, paragraphs, bullet and numbered
 * lists, tables, **bold**, *italic*, `code` and http(s) links. It builds React elements only (no raw
 * HTML), so nothing in an answer can inject markup or script.
 */

const NUMERIC = /^[-+]?(?:Rs\.?\s*|₹\s*)?[\d,]+(?:\.\d+)?\s*%?$/;
const SIGNED = /^([-+])\d/;

function inline(text: string, key = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\)|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let n = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    const k = `${key}-${n++}`;
    if (token.startsWith('**')) out.push(<strong key={k} className="font-bold text-foreground">{token.slice(2, -2)}</strong>);
    else if (token.startsWith('`')) out.push(<code key={k} className="rounded-md bg-muted px-100 font-mono text-200">{token.slice(1, -1)}</code>);
    else if (token.startsWith('[')) {
      const label = token.slice(1, token.indexOf(']'));
      out.push(
        <a key={k} href={match[2]} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-foreground underline underline-offset-2">
          {label}
        </a>
      );
    } else out.push(<em key={k}>{token.slice(1, -1)}</em>);
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cellsOf = (row: string) =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
const isSeparator = (row: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(row);

function Table({ rows, id }: { rows: string[]; id: string }) {
  const [head, , ...body] = rows;
  const headers = cellsOf(head);
  return (
    <div className="-mx-100 overflow-x-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-left text-200">
        <thead className="bg-secondary text-secondary-foreground">
          <tr>
            {headers.map((h, i) => (
              <th key={`${id}-h${i}`} scope="col" className="whitespace-nowrap px-300 py-200 font-bold">
                {inline(h, `${id}-h${i}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, r) => (
            <tr key={`${id}-r${r}`} className="border-t border-border">
              {cellsOf(row).map((cell, c) => {
                const numeric = NUMERIC.test(cell);
                const sign = SIGNED.exec(cell)?.[1];
                return (
                  <td
                    key={`${id}-r${r}c${c}`}
                    className={
                      numeric
                        ? `whitespace-nowrap px-300 py-200 text-right font-numeric ${sign === '+' ? 'text-success' : sign === '-' ? 'text-destructive' : ''}`
                        : 'px-300 py-200'
                    }
                  >
                    {inline(cell, `${id}-r${r}c${c}`)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Renders Markdown text as React elements. */
export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let b = 0;
  while (i < lines.length) {
    const line = lines[i];
    const id = `b${b++}`;
    if (!line.trim()) {
      i += 1;
      continue;
    }
    // Table: a pipe row followed by a separator row.
    if (line.includes('|') && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const rows = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(lines[i++]);
      blocks.push(<Table key={id} rows={rows} id={id} />);
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push(
        <h4 key={id} className="font-heading text-400 font-bold text-foreground">
          {inline(heading[2], id)}
        </h4>
      );
      i += 1;
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={id} className={`flex flex-col gap-100 pl-500 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-brand-foreground`}>
          {items.map((item, n) => (
            <li key={`${id}-${n}`}>{inline(item, `${id}-${n}`)}</li>
          ))}
        </List>
      );
      continue;
    }
    // Paragraph: consecutive plain lines (a single newline is a line break).
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isSeparator(lines[i + 1]))
    ) {
      para.push(lines[i++]);
    }
    blocks.push(
      <p key={id}>
        {para.map((p, n) => (
          <Fragment key={`${id}-${n}`}>
            {n > 0 ? <br /> : null}
            {inline(p.trim(), `${id}-${n}`)}
          </Fragment>
        ))}
      </p>
    );
  }
  return <div className="flex flex-col gap-300 text-300 leading-relaxed text-card-foreground">{blocks}</div>;
}
