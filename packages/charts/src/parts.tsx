import type { ReactNode } from "react";
import type { TableData } from "./types.js";

/** A heading of the level the product sets, from 1 to 6. */
export function Heading({ level, className, children }: { level: number; className?: string; children: ReactNode }) {
  const Tag = `h${Math.min(6, Math.max(1, Math.trunc(level)))}` as "h1";
  return <Tag className={className}>{children}</Tag>;
}

/** The figures of a panel as a table: React text nodes only, so nothing in a cell makes an element. */
export function DataTable({ table, caption }: { table: TableData; caption: string }) {
  return (
    <table className="mc-table">
      <caption className="mc-sr">{caption}</caption>
      <thead>
        <tr>
          {table.headers.map((header, i) => (
            <th key={i} scope="col">
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((cells, r) => (
          <tr key={r}>
            {cells.map((cell, c) => (
              <td key={c}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
