/**
 * Rebuilds lines and columns from the positioned text items PDF.js gives us.
 * PDFs have no notion of a "line" or a "table cell": only pieces of text at x/y
 * positions. Items at (nearly) the same height form a line; pieces close together
 * on a line form a cell; a wider gap starts a new cell.
 */
export type TextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
};

export type Cell = { text: string; x: number; right: number };
export type Line = { page: number; y: number; cells: Cell[]; text: string };

const SAME_LINE = 2.5; // points

export function itemsToLines(pages: TextItem[][]): Line[] {
  const lines: Line[] = [];
  pages.forEach((items, pageIndex) => {
    const rows: { y: number; items: TextItem[] }[] = [];
    for (const item of items) {
      if (!item.str.trim()) continue;
      const row = rows.find((r) => Math.abs(r.y - item.y) <= SAME_LINE);
      if (row) row.items.push(item);
      else rows.push({ y: item.y, items: [item] });
    }
    // PDF y grows upwards: the top of the page comes first
    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      const sorted = row.items.sort((a, b) => a.x - b.x);
      const cells: Cell[] = [];
      for (const item of sorted) {
        const last = cells.at(-1);
        const size = item.fontSize || item.height || 10;
        const gap = last ? item.x - last.right : Infinity;
        if (last && gap < size * 0.6) {
          last.text += (gap > size * 0.15 ? " " : "") + item.str;
          last.right = item.x + item.width;
        } else {
          cells.push({ text: item.str, x: item.x, right: item.x + item.width });
        }
      }
      for (const c of cells) c.text = c.text.replace(/\s+/g, " ").trim();
      const kept = cells.filter((c) => c.text);
      lines.push({
        page: pageIndex + 1,
        y: row.y,
        cells: kept,
        text: kept.map((c) => c.text).join(" "),
      });
    }
  });
  return lines;
}
