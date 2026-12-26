import { act, renderHook } from "@testing-library/react";
import { useVideoFrames } from "./videoFrames";

const mockPresign = jest.fn();
jest.mock("../api/asset", () => ({
  usePresignAssetUrlsMutation: () => [mockPresign],
}));

const LOCATION = "public/u1/assets/a1.mp4";
const URL_ONE = "https://example.test/one.mp4";
const video = () => document.querySelector("video");

describe("useVideoFrames", () => {
  let onFrame: () => Promise<void>;
  const frame = { close: jest.fn() };
  const worker = { postMessage: jest.fn() } as unknown as Worker;
  const proto = HTMLVideoElement.prototype;

  beforeEach(() => {
    (worker.postMessage as jest.Mock).mockClear();
    proto.requestVideoFrameCallback = jest.fn((cb) => {
      onFrame = cb as unknown as () => Promise<void>;
      return 1;
    });
    proto.cancelVideoFrameCallback = jest.fn();
    jest.spyOn(proto, "play").mockResolvedValue();
    jest.spyOn(proto, "pause").mockImplementation(() => {});
    jest.spyOn(proto, "load").mockImplementation(() => {});
    window.createImageBitmap = jest.fn().mockResolvedValue(frame);
  });

  test("it does nothing for an image", () => {
    renderHook(() =>
      useVideoFrames(worker, { location: "a/b.png", url: URL_ONE }),
    );
    expect(video()).toBeNull();
  });

  test("it transfers frames and cleans up", async () => {
    const { unmount } = renderHook(() =>
      useVideoFrames(worker, { location: LOCATION, url: URL_ONE }),
    );
    expect(video()?.crossOrigin).toBe("anonymous");
    await act(() => onFrame());
    expect(worker.postMessage).toHaveBeenCalledWith(
      { cmd: "frame", location: LOCATION, frame },
      [frame],
    );
    unmount();
    expect(video()).toBeNull();
  });

  test("a re-signed url does not restart playback", () => {
    const { rerender, unmount } = renderHook(
      (url: string) => useVideoFrames(worker, { location: LOCATION, url }),
      { initialProps: URL_ONE },
    );
    const first = video();
    rerender("https://example.test/two.mp4");
    expect(video()).toBe(first);
    expect(first?.getAttribute("src")).toBe(URL_ONE);
    unmount();
  });

  test("it refuses a url that is not http(s)", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    renderHook(() =>
      useVideoFrames(worker, {
        location: LOCATION,
        url: "javascript:alert(document.domain)",
      }),
    );
    expect(video()).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
