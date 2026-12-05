import { act, renderHook, waitFor } from "@testing-library/react";
import { useRefreshableImageUrl } from "./presignedUrl";

const mockPresign = jest.fn();

jest.mock("../api/asset", () => ({
  usePresignAssetUrlsMutation: () => [mockPresign],
}));

const LOCATION = "public/u1/assets/a1.png";
const OLD = "https://example.test/old.png";
const FRESH = "https://example.test/fresh.png";

function presignResolves(urls: Record<string, string> = { [LOCATION]: FRESH }) {
  mockPresign.mockReturnValue({ unwrap: () => Promise.resolve({ urls }) });
}

describe("useRefreshableImageUrl", () => {
  beforeEach(() => {
    mockPresign.mockReset();
  });

  test("it starts with the initial src", () => {
    const { result } = renderHook(() =>
      useRefreshableImageUrl(LOCATION, "/x.webp"),
    );
    expect(result.current.src).toBe("/x.webp");
  });

  test("it swaps in a fresh url for the location on error", async () => {
    presignResolves();
    const { result } = renderHook(() => useRefreshableImageUrl(LOCATION));
    act(() => result.current.setSrc(OLD));

    let started = false;
    act(() => {
      started = result.current.onError();
    });

    expect(started).toBe(true);
    await waitFor(() => expect(result.current.src).toBe(FRESH));
    expect(mockPresign).toHaveBeenCalledWith([LOCATION]);
  });

  test("it only refreshes once per location", async () => {
    presignResolves();
    const { result } = renderHook(() => useRefreshableImageUrl(LOCATION));
    act(() => result.current.setSrc(OLD));
    act(() => {
      result.current.onError();
    });
    await waitFor(() => expect(result.current.src).toBe(FRESH));

    let again = true;
    act(() => {
      again = result.current.onError();
    });

    expect(again).toBe(false);
    expect(mockPresign).toHaveBeenCalledTimes(1);
  });

  test("it refreshes again for a different location", async () => {
    presignResolves({
      a: "https://example.test/a.png",
      b: "https://example.test/b.png",
    });
    const { result, rerender } = renderHook(
      ({ location }) => useRefreshableImageUrl(location),
      { initialProps: { location: "a" } },
    );
    act(() => result.current.setSrc(OLD));
    act(() => {
      result.current.onError();
    });
    await waitFor(() =>
      expect(result.current.src).toBe("https://example.test/a.png"),
    );

    rerender({ location: "b" });
    act(() => {
      result.current.onError();
    });

    await waitFor(() =>
      expect(result.current.src).toBe("https://example.test/b.png"),
    );
    expect(mockPresign).toHaveBeenCalledTimes(2);
  });

  test.each([
    ["no location", undefined, OLD],
    ["no src", LOCATION, undefined],
    ["a data url preview", LOCATION, "data:image/png;base64,AAAA"],
    ["a blob url preview", LOCATION, "blob:http://localhost/abc"],
  ])("it does not refresh with %s", (_name, location, src) => {
    presignResolves();
    const { result } = renderHook(() => useRefreshableImageUrl(location));
    act(() => result.current.setSrc(src));

    let started = true;
    act(() => {
      started = result.current.onError();
    });

    expect(started).toBe(false);
    expect(mockPresign).not.toHaveBeenCalled();
  });

  test("it keeps the url and logs when the refresh fails", async () => {
    mockPresign.mockReturnValue({
      unwrap: () => Promise.reject(new Error("nope")),
    });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useRefreshableImageUrl(LOCATION));
    act(() => result.current.setSrc(OLD));

    act(() => {
      result.current.onError();
    });

    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(result.current.src).toBe(OLD);
    spy.mockRestore();
  });
});
