import { ImgHTMLAttributes, SyntheticEvent, useRef, useState } from "react";
import { usePresignedUrlRefresher } from "../../utils/presignedUrl";

/** Local previews carry their own bytes; there is nothing to re-sign. */
const isLocalUrl = (url: string) =>
  url.startsWith("data:") || url.startsWith("blob:");

export interface PresignedImageProps extends Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src"
> {
  /** Stored (presigned) url, or a local `data:`/`blob:` preview. */
  src?: string;
  /** Storage location of the asset, used to mint a fresh url. */
  location?: string;
}

/**
 * An `<img>` for assets served through presigned urls.
 *
 * Presigned urls expire. When a server-issued `src` fails to load, a fresh
 * url is minted for `location` and shown instead. That happens at most once
 * per location -- otherwise a permanently missing object would loop between
 * error and refresh. Local previews and images without a `location` are never
 * refreshed.
 *
 * `onError` is only called for a final failure, never while a refresh is
 * pending. `src` is controlled: a new `src` supersedes any refreshed url.
 */
const PresignedImage = ({
  src,
  location,
  onError,
  ...imgProps
}: PresignedImageProps) => {
  const refreshDownloadUrl = usePresignedUrlRefresher();
  const [fresh, setFresh] = useState<{ for: string; url: string }>();
  const refreshedFor = useRef<string | undefined>(undefined);

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    if (
      !src ||
      !location ||
      isLocalUrl(src) ||
      refreshedFor.current === location
    ) {
      onError?.(event);
      return;
    }
    refreshedFor.current = location;
    refreshDownloadUrl(location)
      .then((url) => setFresh({ for: src, url }))
      .catch((err) => {
        console.error(`Unable to refresh asset url: ${JSON.stringify(err)}`);
        onError?.(event);
      });
  };

  const shown = fresh && fresh.for === src ? fresh.url : src;
  if (!shown) return null;
  return <img {...imgProps} src={shown} onError={handleError} />;
};

export default PresignedImage;
