import { isVideoLocation, isVideoType } from "@micahg/tbltp-common";

describe("media", () => {
  test.each([
    ["public/u1/assets/a1.mp4", true],
    ["public/u1/assets/a1.MP4", true],
    ["public/u1/assets/a1.webm", true],
    ["public/u1/assets/a1.png", false],
    ["public/u1/assets/a1.jpg", false],
    ["public/u1/assets/a1", false],
    ["", false],
    [undefined, false],
  ])("isVideoLocation(%p) is %p", (location, expected) => {
    expect(isVideoLocation(location)).toBe(expected);
  });

  test.each([
    ["video/mp4", true],
    ["video/webm", true],
    ["image/png", false],
    ["", false],
    [undefined, false],
  ])("isVideoType(%p) is %p", (type, expected) => {
    expect(isVideoType(type)).toBe(expected);
  });
});
