import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import SceneComponent from "./SceneComponent";
import { Scene } from "@micahg/tbltp-common";
import { saveSceneFlow } from "../../thunks/createSceneFlow";

jest.mock("react-redux", () => ({
  useDispatch: () => jest.fn(),
  useSelector: () => undefined,
  useStore: () => ({}),
}));

jest.mock("../../api/scene", () => ({
  useCreateSceneMutation: () => [jest.fn()],
  useUpdateSceneViewportMutation: () => [jest.fn()],
  useDeleteSceneMutation: () => [jest.fn()],
  useAssignSceneLayerAssetMutation: () => [jest.fn()],
}));

const mockAssets: Record<string, unknown> = {};
const mockPresign = jest.fn();

jest.mock("../../api/asset", () => ({
  useUpdateAssetMutation: () => [jest.fn()],
  useGetAssetByIdQuery: (id: unknown) => ({
    data: typeof id === "string" ? mockAssets[id] : undefined,
  }),
  usePresignAssetUrlsMutation: () => [mockPresign],
  useUpdateAssetDataMutation: () => [jest.fn()],
  useDeleteAssetMutation: () => [jest.fn()],
}));

jest.mock("../../thunks/createSceneFlow", () => ({
  saveSceneFlow: jest.fn(),
}));

jest.mock("../ErrorAlertComponent/ErrorAlertComponent.lazy", () => {
  const MockErrorAlertComponent = () => null;
  MockErrorAlertComponent.displayName = "MockErrorAlertComponent";
  return MockErrorAlertComponent;
});

describe("<SceneComponent />", () => {
  test("renders the scene creation form", () => {
    render(<SceneComponent />);

    expect(screen.getByLabelText("Scene Name")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Player Background" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Detailed Background" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();
  });

  describe("stored images", () => {
    const scene = {
      _id: "s1",
      description: "a scene",
      playerId: "p1",
      detailId: "d1",
    } as unknown as Scene;

    beforeEach(() => {
      for (const k of Object.keys(mockAssets)) delete mockAssets[k];
      mockPresign.mockReset();
      mockAssets.p1 = {
        _id: "p1",
        location: "loc/p1",
        url: "https://example.test/p1-old.png",
      };
      mockAssets.d1 = {
        _id: "d1",
        location: "loc/d1",
        url: "https://example.test/d1.png",
      };
    });

    let inputClick: jest.SpyInstance;
    beforeEach(() => {
      inputClick = jest
        .spyOn(HTMLInputElement.prototype, "click")
        .mockImplementation(() => {});
    });
    afterEach(() => inputClick.mockRestore());

    test("it should show the stored images from their asset urls", () => {
      render(<SceneComponent scene={scene} />);

      expect(screen.getByAltText("Player background")).toHaveAttribute(
        "src",
        "https://example.test/p1-old.png",
      );
      expect(screen.getByAltText("Detailed background")).toHaveAttribute(
        "src",
        "https://example.test/d1.png",
      );
    });

    test("it should show a stored video layer and unlock on its metadata", () => {
      mockAssets.p1 = {
        _id: "p1",
        location: "public/u1/assets/p1.mp4",
        url: "https://example.test/p1.mp4",
      };
      render(<SceneComponent scene={scene} />);

      const video = screen.getByLabelText("Player background");
      expect(video.tagName).toBe("VIDEO");
      expect(video).toHaveAttribute("src", "https://example.test/p1.mp4");

      const button = screen.getByRole("button", { name: "Player Background" });
      fireEvent.load(screen.getByAltText("Detailed background"));
      expect(button).toBeDisabled();
      fireEvent.loadedMetadata(video);
      expect(button).toBeEnabled();
    });

    test("it should lock image selection until stored images load", () => {
      render(<SceneComponent scene={scene} />);
      const button = screen.getByRole("button", { name: "Player Background" });
      expect(button).toBeDisabled();

      fireEvent.load(screen.getByAltText("Player background"));
      expect(button).toBeDisabled();
      fireEvent.load(screen.getByAltText("Detailed background"));
      expect(button).toBeEnabled();

      fireEvent.click(button);
      expect(inputClick).toHaveBeenCalledTimes(1);
    });

    test("it should refresh an expired url and stay locked until it loads", async () => {
      mockPresign.mockReturnValue({
        unwrap: () =>
          Promise.resolve({
            urls: { "loc/p1": "https://example.test/p1.png" },
          }),
      });
      render(<SceneComponent scene={scene} />);
      fireEvent.load(screen.getByAltText("Detailed background"));

      fireEvent.error(screen.getByAltText("Player background"));

      await waitFor(() =>
        expect(screen.getByAltText("Player background")).toHaveAttribute(
          "src",
          "https://example.test/p1.png",
        ),
      );
      expect(mockPresign).toHaveBeenCalledWith(["loc/p1"]);
      const button = screen.getByRole("button", { name: "Player Background" });
      expect(button).toBeDisabled();
      fireEvent.load(screen.getByAltText("Player background"));
      expect(button).toBeEnabled();
    });

    test("it should unlock selection when an image fails for good", async () => {
      mockPresign.mockReturnValue({
        unwrap: () => Promise.reject(new Error("nope")),
      });
      const spy = jest.spyOn(console, "error").mockImplementation(() => {});
      render(<SceneComponent scene={scene} />);
      fireEvent.load(screen.getByAltText("Detailed background"));
      const player = screen.getByAltText("Player background");

      fireEvent.error(player); // starts the refresh, which fails
      await waitFor(() => expect(spy).toHaveBeenCalled());
      fireEvent.error(player); // second failure is final

      expect(
        screen.getByRole("button", { name: "Player Background" }),
      ).toBeEnabled();
      spy.mockRestore();
    });
  });

  describe("picking images", () => {
    let inputs: HTMLInputElement[];
    let createObjectURL: jest.Mock;

    beforeEach(() => {
      inputs = [];
      jest
        .spyOn(HTMLInputElement.prototype, "click")
        .mockImplementation(function (this: HTMLInputElement) {
          inputs.push(this);
        });
      createObjectURL = jest.fn((f: File) => `blob:${f.name}`);
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = jest.fn();
    });
    afterEach(() => jest.restoreAllMocks());

    const pick = (button: string, file: File) => {
      fireEvent.click(screen.getByRole("button", { name: button }));
      const input = inputs[inputs.length - 1];
      Object.defineProperty(input, "files", { value: [file] });
      input.onchange?.(new Event("change"));
    };

    const loadAs = (alt: string, w: number, h: number) => {
      const img = screen.getByAltText(alt);
      Object.defineProperty(img, "naturalWidth", { value: w });
      Object.defineProperty(img, "naturalHeight", { value: h });
      fireEvent.load(img);
    };

    test("it should preview a picked file and flag mismatched ratios", async () => {
      render(<SceneComponent />);

      pick("Player Background", new File(["x"], "player.png"));
      expect(await screen.findByAltText("Player background")).toHaveAttribute(
        "src",
        "blob:player.png",
      );
      loadAs("Player background", 100, 100);
      expect(screen.queryByText(/does not match/)).not.toBeInTheDocument();

      pick("Detailed Background", new File(["x"], "detail.png"));
      await screen.findByAltText("Detailed background");
      loadAs("Detailed background", 200, 100);

      expect(screen.getByText(/does not match/)).toBeInTheDocument();
    });

    test("it should not flag matching ratios", async () => {
      render(<SceneComponent />);

      pick("Player Background", new File(["x"], "player.png"));
      await screen.findByAltText("Player background");
      loadAs("Player background", 100, 50);
      pick("Detailed Background", new File(["x"], "detail.png"));
      await screen.findByAltText("Detailed background");
      loadAs("Detailed background", 200, 100);

      expect(screen.queryByText(/does not match/)).not.toBeInTheDocument();
    });

    test("it should wipe a layer along with its upload", async () => {
      let finish = () => {};
      jest.mocked(saveSceneFlow).mockReturnValue(
        new Promise((resolve) => {
          finish = () => resolve({} as Scene);
        }),
      );
      render(<SceneComponent />);
      fireEvent.change(screen.getByLabelText("Scene Name"), {
        target: { value: "a scene" },
      });
      pick("Player Background", new File(["x"], "player.png"));
      await screen.findByAltText("Player background");
      expect(screen.queryByTestId("upload-wipe")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Create" }));
      expect(screen.getByTestId("upload-wipe")).toHaveStyle({ left: "0%" });

      const [args] = jest.mocked(saveSceneFlow).mock.calls[0];
      act(() => args.playerProgress?.({ progress: 0.4, img: "" }));
      expect(screen.getByTestId("upload-wipe")).toHaveStyle({ left: "40%" });

      await act(async () => finish());
      expect(screen.queryByTestId("upload-wipe")).not.toBeInTheDocument();
    });
  });
});
