import { createRef, useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Stack from "@mui/material/Stack";

import styles from "./RemoteDisplayComponent.module.css";
import { useNavigate } from "react-router";
import { Box } from "@mui/material";
import { setupOffscreenCanvas } from "../../utils/offscreencanvas";
import { debounce } from "lodash";
import { HydratedTokenInstance, Rect, TableState } from "@micahg/tbltp-common";
import {
  useGetEnvironmentConfigQuery,
  useGetNoAuthConfigQuery,
  useGetAuthConfigQuery,
} from "../../api/environment";
import {
  useGetDeviceAuthStateQuery,
  usePollDeviceCodeMutation,
} from "../../api/devicecode";
import { useVideoFrames } from "../../utils/videoFrames";
import {
  clearAccessTokenGetter,
  registerAccessTokenGetter,
} from "../../utils/authBridge";

interface WSStateMessage {
  method?: string;
  info?: string;
  state?: TableState;
  tsLocal?: number;
}

interface InternalState {
  transferred: boolean;
}

const RemoteDisplayComponent = () => {
  const navigate = useNavigate();
  const canvasRef = createRef<HTMLCanvasElement>();
  const [internalState] = useState<InternalState>({
    transferred: false,
  });
  const { data: environmentConfig, refetch: refetchEnvironmentConfig } =
    useGetEnvironmentConfigQuery();
  const wsUrl: string | undefined = environmentConfig?.ws;
  const { data: noAuthConfig, refetch: refetchNoAuthConfig } =
    useGetNoAuthConfigQuery(undefined, {
      skip: !environmentConfig?.api,
    });
  const noauth: boolean = noAuthConfig?.noauth ?? false;
  const { data: authConfig } = useGetAuthConfigQuery();
  const { data: authState } = useGetDeviceAuthStateQuery();
  const token = authState?.token;
  const [pollDeviceCode] = usePollDeviceCodeMutation();
  const [connected, setConnected] = useState<boolean | undefined>();
  const [tableData, setTableData] = useState<WSStateMessage>();
  const [authTimer, setAuthTimer] = useState<number>();
  const [wsTimer, setWSTimer] = useState<number>();
  const [serverInfo, setServerInfo] = useState<string>();
  const [worker, setWorker] = useState<Worker>();

  // a video background is played here; the worker only draws its frames
  useVideoFrames(worker, {
    location: tableData?.state?.background,
    url: tableData?.state?.backgroundUrl,
  });

  // API calls (refreshing an expired video url) need the device's token; with
  // auth off there is none to send
  useEffect(() => {
    if (!token || noauth) return;
    const getter = async () => token;
    registerAccessTokenGetter(getter);
    return () => clearAccessTokenGetter(getter);
  }, [token, noauth]);

  /**
   * Process a websocket message with table data
   * @param data table data
   * @returns nothing
   */
  const processWSMessage = (data: string) => {
    try {
      const js: WSStateMessage = JSON.parse(data);
      js.tsLocal = Date.now();
      if (js.method === "error") {
        if (js.info === "NO_SCENE")
          setServerInfo(
            "No scene information. Please ask your GM to set a background and send and update",
          );
        else if (js.info === "INVALID_TOKEN")
          setServerInfo("Invalid token refresh and login");
        else if (js.info === "INVALID_USER")
          setServerInfo("Invalid user - please ask your GM to sign in");
        else if (js.info === "INVALID_SCENE_TOKEN_LENGTH")
          setServerInfo(
            "Invalid scene tokens - Asset or token likely deleted after being placed in current scene 💀",
          );
        else if (js.info)
          setServerInfo(`Please contact support - Unkown error: ${js.info}`);
      } else {
        setServerInfo(undefined);
        setTableData(js);
      }
    } catch (e) {
      console.error(
        `Unable to parse WS message - ${JSON.stringify(e)}: ${JSON.stringify(
          data,
        )}`,
      );
      return;
    }
  };

  /**
   * Render table data
   *
   * The server signs download urls for every serialized asset; the worker
   * keys its caches by (location, revision), so a re-signed url for an
   * unchanged asset is ignored rather than refetched.
   *
   * TODO decouple setup (canvases, etc) from table state updates!  worker shouldn't be a dep of the setup routine
   */
  const processTableData = useCallback(
    (js: WSStateMessage) => {
      if (!worker) {
        console.error(`Received state before worker ready`);
        return;
      }
      // ignore null state -- happens when server has no useful state loaded yet
      if (!js.state) return;

      if (!js.state.viewport) {
        console.error("Unable to render without viewport");
        return;
      }

      if (!js.state.backgroundSize) {
        console.error("Unable to render without background size");
        return;
      }

      if (!js.state.background || !js.state.backgroundUrl) {
        console.error(`Unable to determine background URL`);
        return;
      }

      const viewport: Rect = js.state.viewport;
      const angle = js.state.angle || 0;

      let tokens: HydratedTokenInstance[] = [];
      if ("tokens" in js.state && js.state.tokens) {
        tokens = js.state.tokens;
      }
      const things: (HydratedTokenInstance | Rect)[] =
        tokens.length > 0 ? [...tokens] : [];

      // update the images/viewport
      worker.postMessage({
        cmd: "update",
        values: {
          ...js.state,
          viewport,
          angle,
          things,
        },
      });
    },
    [worker],
  );

  /**
   * Get the wakelock -- don't worry about forcing release.
   * Its automatic when tabbed out or switched.
   */
  const doFocus = () => {
    navigator.wakeLock
      .request("screen")
      .then((sentinal) => {
        sentinal.addEventListener("release", () =>
          console.log("wakelock released"),
        );
        console.log(`Got wake lock!`);
      })
      .catch((err) =>
        console.error(`Unable to get wakelock: ${JSON.stringify(err)}`),
      );
  };

  /**
   * Things learned the ... difficult way ... we do not need to really cleanup
   * the wakelock - when the tab is switched out or closed it gets released.
   * This is so on chrome anyway. For this reason, we don't have a blur event
   * since the WakeLockSentinel would be null having already been released.
   */
  useEffect(() => {
    if ("wakeLock" in navigator) {
      // on silk the focus event never fires so doFocus anyway - so you have
      // two wakelocks -- what could go wrong!?
      doFocus();
      window.addEventListener("focus", doFocus);
      return () => window.removeEventListener("focus", doFocus);
    }
  }, []);

  /**
   * First settle our authentication situation. Either confirm we are running
   * without authentication or go get authenticated. When this settles, we'll
   * trigger connection with the server.
   */
  useEffect(() => {
    // if we are in an undetermined authorized state it means we couldn't
    // connect to the API to get ANY auth config so start an interval to
    // retry
    if (authConfig === undefined || noAuthConfig === undefined) {
      const timer = window.setInterval(() => {
        void refetchEnvironmentConfig();
        void refetchNoAuthConfig();
      }, 5000);
      setAuthTimer(timer);
      return () => window.clearInterval(timer); // this is how you avoid the two-timer fuckery with strict mode
    }

    // if we've passed rendering once and have a timer we can stop it now that
    // we have authentication configuration
    if (authTimer) window.clearInterval(authTimer);

    // if authorization is ON and we are not authorized, redirect
    if (!noauth && !token) {
      navigate(`/device`);
      return;
    }

    // if auth is off this should (in the middleware/auth code) force the token to NOAUTH
    if (noauth && token !== "NOAUTH") {
      pollDeviceCode({ noauth: true });
    }

    // having authorized for the first time, start the connection loop
    setConnected(false);
  }, [
    authConfig,
    noAuthConfig,
    noauth,
    navigate,
    authTimer,
    token,
    pollDeviceCode,
    refetchEnvironmentConfig,
    refetchNoAuthConfig,
  ]);

  /**
   * When authentication is sorted, figure out connectivity
   */
  useEffect(() => {
    if (connected === undefined) return;
    if (connected) return;
    if (!token) return;
    if (!wsUrl) return;

    const scheduleConnection = () => {
      console.log(`Connection closed`);
      setConnected(undefined);
      const timer = window.setTimeout(() => setConnected(false), 1000);
      setWSTimer(timer);
    };

    const fullUrl = noauth ? `${wsUrl}` : `${wsUrl}?bearer=${token}`;
    const ws = new WebSocket(fullUrl);
    console.log("Attempting websocket connection");
    ws.onmessage = (event: MessageEvent) => processWSMessage(event.data);
    ws.onclose = () => scheduleConnection();
    ws.onerror = () => ws.close();
    ws.onopen = () => {
      if (wsTimer) {
        window.clearTimeout(wsTimer);
        setWSTimer(undefined);
      }
      if (!connected) setConnected(true);
      console.log("Websocket connection established");
    };

    return () => {
      if (wsTimer) window.clearTimeout(wsTimer);
    };
  }, [connected, noauth, token, wsUrl, wsTimer]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || internalState.transferred) return;
    const wrkr = setupOffscreenCanvas(canvas);
    setWorker(wrkr);
    internalState.transferred = true;
    const handleResizeEvent = debounce(async (e: ResizeObserverEntry[]) => {
      const [w, h] = [e[0].contentRect.width, e[0].contentRect.height];
      if (w === 0 && h === 0) return; // when the component is hidden or destroyed
      if (wrkr) wrkr.postMessage({ cmd: "resize", width: w, height: h });
      else console.warn(`Resize event before web worker created`);
    }, 250);
    const observer = new ResizeObserver((e) => handleResizeEvent(e));
    observer.observe(canvas);
  }, [canvasRef, internalState]);

  /**
   * With all necessary components and some table data, trigger drawing
   */
  useEffect(() => {
    if (!worker || !tableData || !token) return;
    console.log(tableData);
    processTableData(tableData);
  }, [tableData, token, processTableData, worker]);

  return (
    <div className={styles.map}>
      <Stack>
        <Box sx={{ zIndex: 3, padding: "1em" }}>
          {authConfig === undefined && (
            <Alert severity="error">
              Unable to get authentication configuration... reattempting...
            </Alert>
          )}
          {authConfig !== undefined &&
            serverInfo === undefined &&
            !connected && (
              <Alert severity="error">
                Unable to connect... reattempting...
              </Alert>
            )}
          {authConfig !== undefined && serverInfo !== undefined && (
            <Alert severity="error">{serverInfo}</Alert>
          )}
        </Box>
      </Stack>
      <canvas className={styles.ContentCanvas} ref={canvasRef}>
        Sorry, your browser does not support canvas.
      </canvas>
    </div>
  );
};

export default RemoteDisplayComponent;
