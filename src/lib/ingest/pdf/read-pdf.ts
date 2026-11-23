import "server-only";

import { extractTextItems, getDocumentProxy } from "unpdf";
import { itemsToLines, type Line } from "./lines";

export type ReadPdfResult =
  | { ok: true; lines: Line[]; pageCount: number }
  | {
      ok: false;
      reason: "password-needed" | "password-wrong" | "no-text" | "too-long" | "unreadable";
    };

export const MAX_PAGES = 60;
const TIMEOUT_MS = 20_000;

/**
 * Reads the text of a PDF held in memory. Nothing is written to disk and nothing is
 * sent anywhere: PDF.js runs here, on the server. PDF.js never runs scripts embedded
 * in a PDF; what it leaves to us is resource limits, so images are capped, long
 * documents are refused before extraction, and extraction is raced against a
 * timeout. A password, if given, is used for this one read and not kept.
 */
export async function readPdf(bytes: Uint8Array, password?: string): Promise<ReadPdfResult> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    pdf = await getDocumentProxy(bytes, {
      password: password || undefined,
      // A statement has no reason to contain large images; don't decode them
      maxImageSize: 1024 * 1024,
    });
    if (pdf.numPages > MAX_PAGES) return { ok: false, reason: "too-long" };
    const { items, totalPages } = await Promise.race([
      extractTextItems(pdf),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("PDF took too long to read")), TIMEOUT_MS);
      }),
    ]);
    const lines = itemsToLines(items);
    const characters = lines.reduce((n, l) => n + l.text.length, 0);
    // A scanned statement is images of pages: almost no text to read
    if (characters < 40) return { ok: false, reason: "no-text" };
    return { ok: true, lines, pageCount: totalPages };
  } catch (error) {
    const name = (error as { name?: string })?.name ?? "";
    const code = (error as { code?: number })?.code;
    if (name === "PasswordException") {
      // PDF.js: code 1 = a password is needed, 2 = the password was wrong
      return { ok: false, reason: code === 2 ? "password-wrong" : "password-needed" };
    }
    return { ok: false, reason: "unreadable" };
  } finally {
    clearTimeout(timer);
    await pdf?.loadingTask.destroy().catch(() => {});
  }
}
