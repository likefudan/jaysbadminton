import jsQR from "jsqr";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { scannedGroup } from "../src/shared/groupLink";

const HERE = "https://badminton.llmat.dev";

describe("a QR code scanned on 加群", () => {
  it("leads to the group's or the event's page here, and nowhere else", () => {
    expect(scannedGroup(`${HERE}/g/sv-weekend/`, HERE)).toBe("/g/sv-weekend/me");
    expect(scannedGroup(` ${HERE}/g/sv-weekend `, HERE)).toBe("/g/sv-weekend/me");
    expect(scannedGroup(`${HERE}/g/sv-weekend/join?x=1`, HERE)).toBe("/g/sv-weekend/me");
    expect(scannedGroup(`${HERE}/g/sv-weekend/e/26-1105B`, HERE)).toBe("/g/sv-weekend/e/26-1105B");
    // An event's share link is a page of the website's own.
    expect(scannedGroup(`${HERE}/e/k7mp4xq9ab2c`, HERE)).toBe("/e/K7MP4XQ9AB2C");
    expect(scannedGroup(`${HERE}/e/26-1105`, HERE)).toBeNull();
    for (const not of [
      "sv-weekend",
      `${HERE}/`,
      `${HERE}/groups/manage`,
      `${HERE}/g/SV/`,
      `${HERE}/g/a--b/`,
      "https://evil.example/g/sv-weekend/",
      `${HERE}.evil.example/g/sv-weekend/`,
      "javascript:alert(1)",
      "WIFI:S:gym;;",
    ])
      expect(scannedGroup(not, HERE), not).toBeNull();
  });

  it("is read by the reader that browsers without their own get", () => {
    const address = `${HERE}/g/sv-weekend/e/26-1105`;
    const { modules } = QRCode.create(address, { errorCorrectionLevel: "M" });
    const [cell, quiet] = [6, 4];
    const side = (modules.size + quiet * 2) * cell;
    const image = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const [col, row] = [Math.floor(x / cell) - quiet, Math.floor(y / cell) - quiet];
        const dark = col >= 0 && row >= 0 && col < modules.size && row < modules.size && modules.get(row, col);
        if (dark) image.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
      }
    expect(jsQR(image, side, side)?.data).toBe(address);
  });
});
