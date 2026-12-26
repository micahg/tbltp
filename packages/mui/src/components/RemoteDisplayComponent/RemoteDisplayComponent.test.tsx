import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import "@testing-library/jest-dom";
import RemoteDisplayComponent from "./RemoteDisplayComponent";
import { useVideoFrames } from "../../utils/videoFrames";

jest.mock("../../utils/videoFrames", () => ({ useVideoFrames: jest.fn() }));

jest.mock("../../api/environment", () => {
  const environmentConfig = {
    api: "http://localhost:3000",
    ws: "ws://localhost:3000",
  };
  const noAuthConfig = { noauth: true };
  const authConfig = { domain: "example.auth0.com", clientId: "client-id" };
  const refetch = jest.fn();
  return {
    useGetEnvironmentConfigQuery: () => ({
      data: environmentConfig,
      refetch,
    }),
    useGetNoAuthConfigQuery: () => ({
      data: noAuthConfig,
      refetch,
    }),
    useGetAuthConfigQuery: () => ({ data: authConfig }),
  };
});

jest.mock("../../api/devicecode", () => {
  const pollDeviceCode = jest.fn();
  const authState = { token: "NOAUTH" };
  return {
    useGetDeviceAuthStateQuery: () => ({ data: authState }),
    usePollDeviceCodeMutation: () => [pollDeviceCode],
  };
});

describe("<RemoteDisplayComponent />", () => {
  test("renders the display canvas", () => {
    render(
      <MemoryRouter>
        <RemoteDisplayComponent />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Unable to connect/)).toBeInTheDocument();
    expect(
      screen.getByText(/Sorry, your browser does not support canvas/),
    ).toBeInTheDocument();
  });

  test("plays the background named by the table state", () => {
    const sockets: {
      close: () => void;
      onmessage?: (event: { data: string }) => void;
    }[] = [];
    const original = global.WebSocket;
    global.WebSocket = jest.fn(() => {
      const socket = { close: jest.fn() };
      sockets.push(socket);
      return socket;
    }) as unknown as typeof WebSocket;

    render(
      <MemoryRouter>
        <RemoteDisplayComponent />
      </MemoryRouter>,
    );
    act(() =>
      sockets[0].onmessage?.({
        data: JSON.stringify({
          state: { background: "a/b.mp4", backgroundUrl: "http://s3/b.mp4" },
        }),
      }),
    );

    expect(useVideoFrames).toHaveBeenLastCalledWith(
      expect.anything(), // the worker
      { location: "a/b.mp4", url: "http://s3/b.mp4" },
    );
    global.WebSocket = original;
  });
});
