import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import AssetPanelComponent from "./AssetPanelComponent";
import { Asset, AssetUsage } from "@micahg/tbltp-common";
import { useSelector } from "react-redux";
import {
  useDeleteAssetMutation,
  useLazyGetAssetUsageQuery,
  usePresignAssetUrlsMutation,
  useUpdateAssetDataMutation,
  useUpdateAssetMutation,
} from "../../api/asset";

jest.mock("../../api/asset", () => ({
  useUpdateAssetMutation: jest.fn(),
  useUpdateAssetDataMutation: jest.fn(),
  useDeleteAssetMutation: jest.fn(),
  useLazyGetAssetUsageQuery: jest.fn(),
  usePresignAssetUrlsMutation: jest.fn(),
}));

jest.mock("@auth0/auth0-react", () => ({
  useAuth0: () => ({
    getAccessTokenSilently: () => Promise.resolve("test-token"),
  }),
}));

jest.mock("react-redux", () => ({
  useSelector: jest.fn(() => undefined),
  useDispatch: jest.fn(() => jest.fn()),
  useStore: jest.fn(),
}));

jest.mock("../DeleteWarningComponent/DeleteWarningComponent.lazy", () => {
  const MockDeleteWarningComponent = () => (
    <div data-testid="DeleteWarningComponent" />
  );
  MockDeleteWarningComponent.displayName = "MockDeleteWarningComponent";
  return MockDeleteWarningComponent;
});

jest.mock("./AssetPanelComponent.module.css", () => ({}));

const mockedUseSelector = useSelector as unknown as jest.Mock;
const mockedUseLazyGetAssetUsageQuery = useLazyGetAssetUsageQuery as jest.Mock;
const mockedUseUpdateAssetMutation = useUpdateAssetMutation as jest.Mock;
const mockedUseUpdateAssetDataMutation =
  useUpdateAssetDataMutation as jest.Mock;
const mockedUseDeleteAssetMutation = useDeleteAssetMutation as jest.Mock;
const mockedUsePresignAssetUrlsMutation =
  usePresignAssetUrlsMutation as jest.Mock;

const unusedUsage: AssetUsage = { tokens: [], scenes: [] };

function mockUsageResult(overrides?: Partial<AssetUsage>) {
  return {
    data: { ...unusedUsage, ...overrides },
    isFetching: false,
    isError: false,
  };
}

describe("<AssetPanelComponent />", () => {
  const asset: Asset = { _id: "asset1", name: "test asset" };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseSelector.mockReturnValue(undefined);
    mockedUseUpdateAssetMutation.mockReturnValue([jest.fn()]);
    mockedUseUpdateAssetDataMutation.mockReturnValue([jest.fn()]);
    mockedUseDeleteAssetMutation.mockReturnValue([jest.fn()]);
    mockedUsePresignAssetUrlsMutation.mockReturnValue([jest.fn()]);
    mockedUseLazyGetAssetUsageQuery.mockReturnValue([
      jest.fn(),
      mockUsageResult(),
    ]);
  });

  test("it should mount", () => {
    render(<AssetPanelComponent asset={asset} readonly={false} />);

    const assetPanelComponent = screen.getByTestId("AssetPanelComponent");

    expect(assetPanelComponent).toBeInTheDocument();
  });

  test("it should disable the info button when the asset has no id", () => {
    render(
      <AssetPanelComponent asset={{ name: "unsaved" }} readonly={false} />,
    );

    expect(screen.getByRole("button", { name: "info" })).toBeDisabled();
  });

  test("it should fetch and show the usage section when info is clicked", () => {
    const trigger = jest.fn();
    mockedUseLazyGetAssetUsageQuery.mockReturnValue([
      trigger,
      mockUsageResult({
        tokens: [{ _id: "token1", name: "Goblin" }],
        scenes: [{ _id: "scene1", user: "user1", description: "Dungeon" }],
      }),
    ]);

    render(<AssetPanelComponent asset={asset} readonly={false} />);

    expect(screen.queryByTestId("AssetUsageSection")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "info" }));

    expect(trigger).toHaveBeenCalledWith("asset1");
    expect(screen.getByTestId("AssetUsageSection")).toBeInTheDocument();
    expect(screen.getByText(/Goblin/)).toBeInTheDocument();
    expect(screen.getByText(/Dungeon/)).toBeInTheDocument();
  });

  test("it should show an empty state when the asset is unused", () => {
    mockedUseLazyGetAssetUsageQuery.mockReturnValue([
      jest.fn(),
      mockUsageResult(),
    ]);

    render(<AssetPanelComponent asset={asset} readonly={false} />);

    fireEvent.click(screen.getByRole("button", { name: "info" }));

    expect(screen.getByText(/Not used by any tokens/)).toBeInTheDocument();
    expect(screen.getByText(/Not used in any scenes/)).toBeInTheDocument();
  });

  test("it should hide the usage section when info is clicked again", () => {
    render(<AssetPanelComponent asset={asset} readonly={false} />);

    fireEvent.click(screen.getByRole("button", { name: "info" }));
    expect(screen.getByTestId("AssetUsageSection")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "info" }));
    expect(screen.queryByTestId("AssetUsageSection")).not.toBeInTheDocument();
  });

  test("it should disable the delete button when the asset is used", () => {
    render(<AssetPanelComponent asset={asset} readonly={false} used={true} />);

    expect(screen.getByRole("button", { name: "delete" })).toBeDisabled();
  });

  test("it should enable the delete button when the asset is unused", () => {
    render(<AssetPanelComponent asset={asset} readonly={false} used={false} />);

    expect(screen.getByRole("button", { name: "delete" })).toBeEnabled();
  });

  test("it should enable the delete button when usage is not provided", () => {
    render(<AssetPanelComponent asset={asset} readonly={false} />);

    expect(screen.getByRole("button", { name: "delete" })).toBeEnabled();
  });

  test("it should disable the delete button when the asset has no id", () => {
    render(
      <AssetPanelComponent asset={{ name: "unsaved" }} readonly={false} />,
    );

    expect(screen.getByRole("button", { name: "delete" })).toBeDisabled();
  });

  test("it should open the image picker when the asset has no data", () => {
    const inputClick = jest
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});

    render(<AssetPanelComponent asset={asset} readonly={false} />);

    fireEvent.click(screen.getByTestId("ImageSearchIcon"));
    expect(inputClick).toHaveBeenCalledTimes(1);

    inputClick.mockRestore();
  });

  test("it should lock the image once the asset has data", async () => {
    const inputClick = jest
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => {});
    mockedUseSelector.mockReturnValue({ data: { api: "http://localhost" } });

    render(
      <AssetPanelComponent
        asset={{
          ...asset,
          location: "public/u1/assets/a1.png",
          url: "https://example.test/a1.png",
        }}
        readonly={false}
      />,
    );

    const img = await screen.findByAltText("test asset");
    expect(img).toHaveAttribute(
      "title",
      "Images cannot be changed once uploaded",
    );

    fireEvent.click(img);
    expect(inputClick).not.toHaveBeenCalled();

    inputClick.mockRestore();
  });

  describe("presigned url refresh", () => {
    const stored: Asset = {
      ...asset,
      location: "public/u1/assets/a1.png",
      url: "https://example.test/old.png",
    };

    function mockPresign() {
      const presign = jest.fn(() => ({
        unwrap: () =>
          Promise.resolve({
            urls: { [stored.location!]: "https://example.test/fresh.png" },
          }),
      }));
      mockedUsePresignAssetUrlsMutation.mockReturnValue([presign]);
      return presign;
    }

    test("it should swap in a fresh url when the image fails", async () => {
      const presign = mockPresign();
      render(<AssetPanelComponent asset={stored} readonly={false} />);

      fireEvent.error(await screen.findByAltText("test asset"));

      await waitFor(() =>
        expect(screen.getByAltText("test asset")).toHaveAttribute(
          "src",
          "https://example.test/fresh.png",
        ),
      );
      expect(presign).toHaveBeenCalledWith([stored.location]);
    });

    test("it should only refresh once per location", async () => {
      const presign = mockPresign();
      render(<AssetPanelComponent asset={stored} readonly={false} />);

      const img = await screen.findByAltText("test asset");
      fireEvent.error(img);
      await waitFor(() =>
        expect(img).toHaveAttribute("src", "https://example.test/fresh.png"),
      );
      fireEvent.error(img);
      fireEvent.error(img);

      expect(presign).toHaveBeenCalledTimes(1);
    });

    test("it should keep the url when the refresh fails", async () => {
      const presign = jest.fn(() => ({
        unwrap: () => Promise.reject(new Error("nope")),
      }));
      mockedUsePresignAssetUrlsMutation.mockReturnValue([presign]);
      const spy = jest.spyOn(console, "error").mockImplementation(() => {});
      render(<AssetPanelComponent asset={stored} readonly={false} />);

      const img = await screen.findByAltText("test asset");
      fireEvent.error(img);

      await waitFor(() => expect(spy).toHaveBeenCalled());
      expect(img).toHaveAttribute("src", "https://example.test/old.png");
      spy.mockRestore();
    });

    test("it should not refresh an asset without a location", async () => {
      const presign = mockPresign();
      render(
        <AssetPanelComponent
          asset={{ ...asset, url: "https://example.test/x.png" }}
          readonly={false}
        />,
      );

      fireEvent.error(await screen.findByAltText("test asset"));

      expect(presign).not.toHaveBeenCalled();
    });

    test("it should follow a new server url for the same asset", async () => {
      mockPresign();
      const { rerender } = render(
        <AssetPanelComponent asset={stored} readonly={false} />,
      );
      await screen.findByAltText("test asset");

      rerender(
        <AssetPanelComponent
          asset={{ ...stored, url: "https://example.test/newer.png" }}
          readonly={false}
        />,
      );

      expect(screen.getByAltText("test asset")).toHaveAttribute(
        "src",
        "https://example.test/newer.png",
      );
    });
  });
});
