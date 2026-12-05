import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import PresignedImage from "./PresignedImageComponent";

const mockPresign = jest.fn();

jest.mock("../../api/asset", () => ({
  usePresignAssetUrlsMutation: () => [mockPresign],
}));

const LOCATION = "public/u1/assets/a1.png";
const OLD = "https://example.test/old.png";
const FRESH = "https://example.test/fresh.png";

function presignResolves(urls: Record<string, string> = { [LOCATION]: FRESH }) {
  mockPresign.mockReturnValue({ unwrap: () => Promise.resolve({ urls }) });
}

describe("<PresignedImage />", () => {
  beforeEach(() => {
    mockPresign.mockReset();
  });

  test("it renders nothing without a src", () => {
    const { container } = render(<PresignedImage alt="pic" />);
    expect(container).toBeEmptyDOMElement();
  });

  test("it passes img props through", () => {
    render(
      <PresignedImage
        src={OLD}
        alt="pic"
        className="c"
        title="t"
        style={{ maxWidth: "10px" }}
      />,
    );
    const img = screen.getByAltText("pic");
    expect(img).toHaveAttribute("src", OLD);
    expect(img).toHaveClass("c");
    expect(img).toHaveAttribute("title", "t");
    expect(img).toHaveStyle({ maxWidth: "10px" });
  });

  test("it passes onLoad through", () => {
    const onLoad = jest.fn();
    render(<PresignedImage src={OLD} alt="pic" onLoad={onLoad} />);
    fireEvent.load(screen.getByAltText("pic"));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  test("it swaps in a fresh url without reporting an error", async () => {
    presignResolves();
    const onError = jest.fn();
    render(
      <PresignedImage
        src={OLD}
        location={LOCATION}
        alt="pic"
        onError={onError}
      />,
    );

    fireEvent.error(screen.getByAltText("pic"));

    await waitFor(() =>
      expect(screen.getByAltText("pic")).toHaveAttribute("src", FRESH),
    );
    expect(mockPresign).toHaveBeenCalledWith([LOCATION]);
    expect(onError).not.toHaveBeenCalled();
  });

  test("it only refreshes once per location, then reports the error", async () => {
    presignResolves();
    const onError = jest.fn();
    render(
      <PresignedImage
        src={OLD}
        location={LOCATION}
        alt="pic"
        onError={onError}
      />,
    );
    const img = screen.getByAltText("pic");
    fireEvent.error(img);
    await waitFor(() => expect(img).toHaveAttribute("src", FRESH));

    fireEvent.error(img);

    expect(mockPresign).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("it refreshes again for a different location", async () => {
    presignResolves({
      a: "https://example.test/a.png",
      b: "https://example.test/b.png",
    });
    const { rerender } = render(
      <PresignedImage src={OLD} location="a" alt="pic" />,
    );
    fireEvent.error(screen.getByAltText("pic"));
    await waitFor(() =>
      expect(screen.getByAltText("pic")).toHaveAttribute(
        "src",
        "https://example.test/a.png",
      ),
    );

    rerender(
      <PresignedImage
        src="https://example.test/o2.png"
        location="b"
        alt="pic"
      />,
    );
    fireEvent.error(screen.getByAltText("pic"));

    await waitFor(() =>
      expect(screen.getByAltText("pic")).toHaveAttribute(
        "src",
        "https://example.test/b.png",
      ),
    );
    expect(mockPresign).toHaveBeenCalledTimes(2);
  });

  test("a new src supersedes a refreshed url", async () => {
    presignResolves();
    const { rerender } = render(
      <PresignedImage src={OLD} location={LOCATION} alt="pic" />,
    );
    fireEvent.error(screen.getByAltText("pic"));
    await waitFor(() =>
      expect(screen.getByAltText("pic")).toHaveAttribute("src", FRESH),
    );

    rerender(
      <PresignedImage
        src="https://example.test/newer.png"
        location={LOCATION}
        alt="pic"
      />,
    );

    expect(screen.getByAltText("pic")).toHaveAttribute(
      "src",
      "https://example.test/newer.png",
    );
  });

  test.each([
    ["no location", undefined, OLD],
    ["a data url preview", LOCATION, "data:image/png;base64,AAAA"],
    ["a blob url preview", LOCATION, "blob:http://localhost/abc"],
  ])("it does not refresh with %s", (_name, location, src) => {
    presignResolves();
    const onError = jest.fn();
    render(
      <PresignedImage
        src={src}
        location={location}
        alt="pic"
        onError={onError}
      />,
    );

    fireEvent.error(screen.getByAltText("pic"));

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
      <PresignedImage
        src={OLD}
        location={LOCATION}
        alt="pic"
        onError={onError}
      />,
    );

    fireEvent.error(screen.getByAltText("pic"));

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalled();
    expect(screen.getByAltText("pic")).toHaveAttribute("src", OLD);
    spy.mockRestore();
  });
});
