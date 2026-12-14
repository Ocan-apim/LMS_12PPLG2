"use client";

import { useEffect } from "react";

/**
 * Fills in `data-label` on the cells of tables marked with
 * `data-responsive="cards"` (taken from the matching <th> text). The CSS in
 * globals.css uses those labels to render each row as a card on small screens.
 * Renders nothing and does not touch the desktop table layout.
 */
function labelTable(table: HTMLTableElement) {
  const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!headRow) return;

  const labels: string[] = [];
  for (const th of Array.from(headRow.cells)) {
    const text = (th.textContent || "").replace(/\s+/g, " ").trim();
    const span = Math.max(1, th.colSpan || 1);
    for (let i = 0; i < span; i++) labels.push(text);
  }

  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let col = 0;
      for (const cell of Array.from(row.cells)) {
        const label = labels[col] ?? "";
        if (cell.getAttribute("data-label") !== label) {
          cell.setAttribute("data-label", label);
        }
        col += Math.max(1, cell.colSpan || 1);
      }
    }
  }
}

function labelAll(root: ParentNode) {
  root
    .querySelectorAll<HTMLTableElement>('table[data-responsive="cards"]')
    .forEach(labelTable);
}

export function ResponsiveTableLabels() {
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => labelAll(document));
    };

    labelAll(document);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return null;
}
