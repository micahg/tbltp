import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import PresignedVideo from "./PresignedVideoComponent";

const mockPresign = jest.fn();

jest.mock("../../api/asset", () => ({
  usePresignAssetUrlsMutation: () => [mockPresign],
}));

const LOCATION = "public/u1/assets/a1.mp4";
const OLD = "https://example.test/old.mp4";
const FRESH = "https://example.test/fresh.mp4";

function presignResolves(urls: Record<string, string> = { [LOCATION]: FRESH }) {
  mockPresign.mockReturnValue({ unwrap: () => Promise.resolve({ urls }) });
}

const video = () => screen.getByLabelText("clip") as HTMLVideoElement;

describe("<PresignedVideo />", () => {
  beforeEach(() => {
    mockPresign.mockReset();
  });

  test("it renders nothing without a src", () => {
    const { container } = render(<PresignedVideo aria-label="clip" />);
    expect(container).toBeEmptyDOMElement();
  });

  test("it defaults to a silent looping preview and passes props through", () => {
    render(
      <PresignedVideo
        src={OLD}
        aria-label="clip"
        className="c"
        title="t"
        style={{ maxWidth: "10px" }}
      />,
    );
    expect(video()).toHaveAttribute("src", OLD);
    expect(video().muted).toBe(true);
    expect(video().loop).toBe(true);
    expect(video()).toHaveAttribute("playsinline");
    expect(video()).toHaveClass("c");
    expect(video()).toHaveAttribute("title", "t");
    expect(video()).toHaveStyle({ maxWidth: "10px" });
  });

  test("defaults can be overridden", () => {
    render(<PresignedVideo src={OLD} aria-label="clip" loop={false} />);
    expect(video().loop).toBe(false);
  });

  test("it passes onLoadedMetadata through", () => {
    const onLoadedMetadata = jest.fn();
    render(
      <PresignedVideo
        src={OLD}
        aria-label="clip"
        onLoadedMetadata={onLoadedMetadata}
      />,
    );
    fireEvent.loadedMetadata(video());
    expect(onLoadedMetadata).toHaveBeenCalledTimes(1);
  });

  test("it swaps in a fresh url without reporting an error", async () => {
    presignResolves();
    const onError = jest.fn();
    render(
      <PresignedVideo
        src={OLD}
        location={LOCATION}
        aria-label="clip"
        onError={onError}
      />,
    );

    fireEvent.error(video());

    await waitFor(() => expect(video()).toHaveAttribute("src", FRESH));
    expect(mockPresign).toHaveBeenCalledWith([LOCATION]);
    expect(onError).not.toHaveBeenCalled();
  });

  test("it only refreshes once per location, then reports the error", async () => {
    presignResolves();
    const onError = jest.fn();
    render(
      <PresignedVideo
        src={OLD}
        location={LOCATION}
        aria-label="clip"
        onError={onError}
      />,
    );
    fireEvent.error(video());
    await waitFor(() => expect(video()).toHaveAttribute("src", FRESH));

    fireEvent.error(video());

    expect(mockPresign).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("a new src supersedes a refreshed url", async () => {
    presignResolves();
    const { rerender } = render(
      <PresignedVideo src={OLD} location={LOCATION} aria-label="clip" />,
    );
    fireEvent.error(video());
    await waitFor(() => expect(video()).toHaveAttribute("src", FRESH));

    rerender(
      <PresignedVideo
        src="https://example.test/newer.mp4"
        location={LOCATION}
        aria-label="clip"
      />,
    );

    expect(video()).toHaveAttribute("src", "https://example.test/newer.mp4");
  });

  test.each([
    ["no location", undefined, OLD],
    ["a blob url preview", LOCATION, "blob:http://localhost/abc"],
  ])("it does not refresh with %s", (_name, location, src) => {
    presignResolves();
    const onError = jest.fn();
    render(
      <PresignedVideo
        src={src}
        location={location}
        aria-label="clip"
        onError={onError}
      />,
    );

    fireEvent.error(video());

    expect(mockPresign).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("it keeps the url, logs, and reports when the refresh fails", async () => {
    mockPresign.mockReturnValue({
      unwrap: () => Promise.reject(new Error("nope")),
    });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const onError = jest.fn();
    render(
      <PresignedVideo
        src={OLD}
        location={LOCATION}
        aria-label="clip"
        onError={onError}
      />,
    );

    fireEvent.error(video());

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalled();
    expect(video()).toHaveAttribute("src", OLD);
    spy.mockRestore();
  });

  test("it resumes at the failure position once the fresh url loads", async () => {
    presignResolves();
    render(<PresignedVideo src={OLD} location={LOCATION} aria-label="clip" />);
    video().currentTime = 42;

    fireEvent.error(video());
    await waitFor(() => expect(video()).toHaveAttribute("src", FRESH));
    video().currentTime = 0; // the reloaded element starts over
    fireEvent.loadedMetadata(video());

    expect(video().currentTime).toBe(42);

    // and only once: a later metadata event must not seek again
    video().currentTime = 5;
    fireEvent.loadedMetadata(video());
    expect(video().currentTime).toBe(5);
  });
});
