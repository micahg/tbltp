import { dispatch } from "./messages";
import { loadSceneLayers, presentFrame } from "./scene";
import { createWorkerState, TableUpdate } from "./state";

const mockLoadImage = jest.fn();
jest.mock("../content", () => ({
  loadImage: (...args: unknown[]) => mockLoadImage(...args),
}));

const VIDEO = "public/u1/assets/a1.mp4";
const IMAGE = "public/u1/assets/a2.png";

const bitmap = () =>
  ({ width: 4, height: 2, close: jest.fn() }) as unknown as ImageBitmap;

const update = (background: string) =>
  ({ background, backgroundRev: 1 }) as TableUpdate;

const message = (data: unknown) => ({ data }) as MessageEvent;

describe("video background", () => {
  beforeEach(() => {
    mockLoadImage.mockReset();
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  test("it waits for the first frame instead of downloading", async () => {
    const state = createWorkerState();
    const loading = loadSceneLayers(state.layers, update(VIDEO), jest.fn());
    const frame = bitmap();
    presentFrame(state, VIDEO, frame);

    await expect(loading).resolves.toMatchObject({ background: frame });
    expect(mockLoadImage).not.toHaveBeenCalled();
  });

  test("it returns the newest frame, never a closed one", async () => {
    const state = createWorkerState();
    const loading = loadSceneLayers(state.layers, update(VIDEO), jest.fn());
    const [first, second] = [bitmap(), bitmap()];
    presentFrame(state, VIDEO, first);
    presentFrame(state, VIDEO, second);

    await expect(loading).resolves.toMatchObject({ background: second });
    expect(first.close).toHaveBeenCalled();
    expect(second.close).not.toHaveBeenCalled();
  });

  test("it closes late frames from a previous background", async () => {
    const state = createWorkerState();
    const video = loadSceneLayers(state.layers, update(VIDEO), jest.fn());
    const image = bitmap();
    mockLoadImage.mockResolvedValue(image);
    const next = loadSceneLayers(state.layers, update(IMAGE), jest.fn());
    const late = bitmap();
    presentFrame(state, VIDEO, late);

    expect(late.close).toHaveBeenCalled();
    await expect(video).resolves.toMatchObject({ background: undefined });
    await expect(next).resolves.toMatchObject({ background: image });
  });

  test("a finished selection stays until something else happens", async () => {
    const state = createWorkerState();
    Object.assign(state.tools.pointer, {
      startX: 1,
      startY: 2,
      endX: 3,
      endY: 4,
    });
    await dispatch(state, message({ cmd: "end_select" }), jest.fn());
    await dispatch(
      state,
      message({ cmd: "frame", location: VIDEO, frame: bitmap() }),
      jest.fn(),
    );
    expect(state.tools.selection).toEqual({ x1: 1, y1: 2, x2: 3, y2: 4 });

    await dispatch(state, message({ cmd: "wait" }), jest.fn());
    expect(state.tools.selection).toBeUndefined();
  });
});
