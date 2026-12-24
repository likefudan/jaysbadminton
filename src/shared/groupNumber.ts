/**
 * A group's number as it is written: "#004". Three digits with zeros in front (Ke Li 2026-12-24 left the
 * zeros to us), so the first thousand line up and read as a number of their own, not a count; from 1000 on
 * it is as long as it is.
 */
export const groupNo = (n: number): string => `#${String(n).padStart(3, "0")}`;
