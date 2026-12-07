import { SyntheticEvent, useRef, VideoHTMLAttributes } from "react";
import { usePresignedSource } from "../../utils/presignedUrl";

export interface PresignedVideoProps extends Omit<
  VideoHTMLAttributes<HTMLVideoElement>,
  "src"
> {
  /** Stored (presigned) url, or a local `blob:` preview. */
  src?: string;
  /** Storage location of the asset, used to mint a fresh url. */
  location?: string;
}

/**
 * A `<video>` for assets served through presigned urls, the sibling of
 * `PresignedImage`. Expired urls are refreshed once per location (see
 * `usePresignedSource`).
 *
 * Unlike an image, a video usually fails part way through playback (the url
 * expires while the browser is still issuing range requests), so the playback
 * position is remembered when the error hits and restored once the fresh url
 * has loaded.
 *
 * Defaults suit a silent, looping preview: `muted`, `loop`, `autoPlay` and
 * `playsInline` (autoplay is blocked for audible video without a user
 * gesture). Override any of them through props.
 */
const PresignedVideo = ({
  src,
  location,
  onError,
  onLoadedMetadata,
  ...videoProps
}: PresignedVideoProps) => {
  const resumeAt = useRef(0);
  const { shown, handleError } = usePresignedSource<
    SyntheticEvent<HTMLVideoElement>
  >(src, location, onError);
  if (!shown) return null;
  return (
    <video
      muted
      loop
      autoPlay
      playsInline
      {...videoProps}
      src={shown}
      onError={(event) => {
        resumeAt.current = event.currentTarget.currentTime;
        handleError(event);
      }}
      onLoadedMetadata={(event) => {
        if (resumeAt.current > 0) {
          event.currentTarget.currentTime = resumeAt.current;
          resumeAt.current = 0;
        }
        onLoadedMetadata?.(event);
      }}
    />
  );
};

export default PresignedVideo;
