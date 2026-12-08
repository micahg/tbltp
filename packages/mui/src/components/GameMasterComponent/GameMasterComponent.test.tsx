import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import GameMasterComponent from "./GameMasterComponent";

jest.mock("react-redux", () => ({
  useDispatch: () => jest.fn(),
  useSelector: () => undefined,
  useStore: () => ({}),
}));

let mockScenes: { _id: string }[] = [];
jest.mock("../../api/scene", () => ({
  useGetScenesQuery: () => ({ data: mockScenes }),
}));

jest.mock("../../api/tableState", () => ({
  useGetTableStateQuery: () => ({ data: undefined }),
}));

jest.mock("../../api/scenetoken", () => ({
  sceneTokenApi: {
    usePrefetch: () => jest.fn(),
  },
}));

jest.mock("../ContentEditor/ContentEditor.lazy", () => {
  const MockContentEditor = () => <div data-testid="ContentEditor" />;
  MockContentEditor.displayName = "MockContentEditor";
  return MockContentEditor;
});

const mockSceneMount = jest.fn();
jest.mock("../SceneComponent/SceneComponent.lazy", () => {
  const { useEffect } = jest.requireActual("react");
  const MockScene = () => {
    useEffect(() => mockSceneMount(), []);
    return null;
  };
  return MockScene;
});
jest.mock("../AssetsComponent/AssetsComponent.lazy", () => () => null);
jest.mock("../TokensComponent/TokensComponent.lazy", () => () => null);
jest.mock("../NavigationDrawerComponent/NavigationDrawerComponent.lazy", () => {
  const MockNavigationDrawer = (props: { handleCreateScene: () => void }) => (
    <button onClick={props.handleCreateScene}>new scene</button>
  );
  MockNavigationDrawer.displayName = "MockNavigationDrawer";
  return MockNavigationDrawer;
});

describe("<GameMasterComponent />", () => {
  test("renders the application shell and current editor", () => {
    render(<GameMasterComponent />);

    expect(screen.getByText("Network Table Top")).toBeInTheDocument();
    expect(screen.getByLabelText("open drawer")).toBeInTheDocument();
    expect(screen.getByTestId("ContentEditor")).toBeInTheDocument();
    expect(screen.getByText(/Max:/)).toBeInTheDocument();
  });

  // remounting mid-save would throw away the upload progress state
  test("keeps the scene component mounted when a scene is added", () => {
    const { rerender } = render(<GameMasterComponent />);
    fireEvent.click(screen.getByText("new scene"));

    mockScenes = [{ _id: "1" }];
    rerender(<GameMasterComponent />);

    expect(mockSceneMount).toHaveBeenCalledTimes(1);
  });
});
