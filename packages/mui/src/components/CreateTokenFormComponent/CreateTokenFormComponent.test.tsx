import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import CreateTokenFormComponent from "./CreateTokenFormComponent";

jest.mock("react-redux", () => ({
  useDispatch: () => jest.fn(),
  useSelector: () => undefined,
  useStore: () => ({}),
}));

const mockAssets: unknown[] = [];
const mockPresign = jest.fn();

jest.mock("../../api/asset", () => ({
  useGetAssetsQuery: () => ({ data: mockAssets }),
  usePresignAssetUrlsMutation: () => [mockPresign],
  useUpdateAssetMutation: () => [jest.fn()],
  useUpdateAssetDataMutation: () => [jest.fn()],
  useDeleteAssetMutation: () => [jest.fn()],
}));

jest.mock("../../api/token", () => ({
  useUpdateTokenMutation: () => [jest.fn()],
  useDeleteTokenMutation: () => [jest.fn()],
}));

jest.mock("../DeleteWarningComponent/DeleteWarningComponent.lazy", () => {
  const MockDeleteWarningComponent = () => null;
  MockDeleteWarningComponent.displayName = "MockDeleteWarningComponent";
  return MockDeleteWarningComponent;
});

describe("<CreateTokenFormComponent />", () => {
  beforeEach(() => {
    mockAssets.length = 0;
    mockPresign.mockReset();
  });

  test("it should render an empty token form", () => {
    render(<CreateTokenFormComponent />);

    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByAltText("Asset Preview")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "delete" })).toBeEnabled();
  });

  describe("presigned url refresh", () => {
    const asset = {
      _id: "a1",
      name: "goblin",
      location: "public/u1/assets/a1.png",
      url: "https://example.test/old.png",
    };
    const token = { _id: "t1", name: "gob", asset: "a1", hitPoints: 0 };

    beforeEach(() => {
      mockAssets.push(asset);
      mockPresign.mockReturnValue({
        unwrap: () =>
          Promise.resolve({
            urls: { [asset.location]: "https://example.test/fresh.png" },
          }),
      });
    });

    test("it should show the selected asset url", async () => {
      render(<CreateTokenFormComponent token={token} />);

      await waitFor(() =>
        expect(screen.getByAltText("Asset Preview")).toHaveAttribute(
          "src",
          asset.url,
        ),
      );
    });

    test("it should swap in a fresh url once when the image fails", async () => {
      render(<CreateTokenFormComponent token={token} />);
      const img = screen.getByAltText("Asset Preview");
      await waitFor(() => expect(img).toHaveAttribute("src", asset.url));

      fireEvent.error(img);
      await waitFor(() =>
        expect(img).toHaveAttribute("src", "https://example.test/fresh.png"),
      );
      fireEvent.error(img);
      fireEvent.error(img);

      expect(mockPresign).toHaveBeenCalledTimes(1);
      expect(mockPresign).toHaveBeenCalledWith([asset.location]);
    });

    test("it should not refresh the placeholder", () => {
      render(<CreateTokenFormComponent />);

      fireEvent.error(screen.getByAltText("Asset Preview"));

      expect(mockPresign).not.toHaveBeenCalled();
    });
  });
});
