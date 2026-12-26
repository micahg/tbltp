import { useEffect, useRef } from "react";
import { Asset, isVideoLocation } from "@micahg/tbltp-common";
import { usePresignedUrlRefresher } from "./presignedUrl";

/**
 * Only ever hand the browser a web url: a `javascript:` or `data:` url, which
 * a compromised server could send, must not reach the video element.
 */
const WEB_URL = /^https?:\/\//i;

/**
 * Play a video background and feed its frames to the content worker.
 *
 * Workers cannot decode a media url, so a hidden, muted, looping `<video>`
 * plays on the main thread and every presented frame is handed to the worker
 * as a transferred ImageBitmap. Does nothing unless the source's location is a
 * video.
 *
 * The url is only read when playback starts: assets are re-signed on every
 * fetch, and following those changes would restart the video each time. An
 * expired url surfaces as an error, which mints a fresh one and resumes from
 * the same position.
 */
export function useVideoFrames(
  worker: Worker | undefined,
  source: Pick<Asset, "location" | "url"> | undefined,
) {
  // depend on the strings, not the object, which may be new on every render
  const { location, url } = source ?? {};
  const refresh = usePresignedUrlRefresher();
  const latestUrl = useRef(url);
  useEffect(() => {
    latestUrl.current = url;
  }, [url]);

  const playable = !!url && isVideoLocation(location);

  useEffect(() => {
    const start = latestUrl.current;
    if (!worker || !location || !playable || !start) return;
    if (!WEB_URL.test(start)) {
      console.error(`Refusing to play a video from a non-web url`);
      return;
    }
    const video = document.createElement("video");
    if (!video.requestVideoFrameCallback) {
      console.error(`This browser cannot play video backgrounds`);
      return;
    }

    let stopped = false;
    let refreshed = false;
    let resumeAt = 0;
    let handle = 0;

    // without CORS the frames are cross origin and cannot be transferred
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    // attached but invisible: detached videos may not present any frames
    video.setAttribute("aria-hidden", "true");
    Object.assign(video.style, {
      position: "fixed",
      width: "1px",
      height: "1px",
      opacity: "0",
      pointerEvents: "none",
    });

    // the next frame is only requested once this one has been sent, so
    // frames are dropped rather than queued when we cannot keep up
    const onFrame = async () => {
      try {
        const frame = await createImageBitmap(video);
        if (stopped) frame.close();
        else worker.postMessage({ cmd: "frame", location, frame }, [frame]);
      } catch (err) {
        console.error(`Unable to capture video frame: ${err}`);
      }
      if (!stopped) handle = video.requestVideoFrameCallback(onFrame);
    };

    const play = () =>
      video
        .play()
        ?.catch((err) => console.error(`Unable to play video: ${err}`));

    video.onloadedmetadata = () => {
      if (resumeAt > 0) video.currentTime = resumeAt;
      resumeAt = 0;
    };
    video.onplaying = () => {
      refreshed = false;
    };
    video.onerror = () => {
      // one refresh per failure: a file the browser cannot decode would
      // otherwise loop between error and refresh
      if (refreshed) {
        console.error(`Unable to play video ${location}`);
        return;
      }
      refreshed = true;
      resumeAt = video.currentTime;
      refresh(location)
        .then((fresh) => {
          if (stopped) return;
          if (!WEB_URL.test(fresh)) throw new Error("not a web url");
          video.src = fresh;
          play();
        })
        .catch((err) => console.error(`Unable to refresh video url: ${err}`));
    };

    video.src = start;
    document.body.appendChild(video);
    handle = video.requestVideoFrameCallback(onFrame);
    play();

    return () => {
      stopped = true;
      video.cancelVideoFrameCallback(handle);
      video.onerror = null;
      video.pause();
      // drop the source so the browser stops downloading
      video.removeAttribute("src");
      video.load();
      video.remove();
    };
  }, [worker, location, playable, refresh]);
}
