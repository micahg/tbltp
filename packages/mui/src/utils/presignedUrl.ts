import { SyntheticEvent, useCallback, useRef, useState } from "react";
import { usePresignAssetUrlsMutation } from "../api/asset";

/**
 * Returns a callback that mints a fresh presigned download url for an asset
 * location through the API.
 *
 * Presigned urls expire; when an image fetch fails with 403 the fix is to
 * ask for a new url for exactly the location that failed (never to retry
 * the rejected url, and never to append cache busting parameters -- both
 * break the signature).
 */
export function usePresignedUrlRefresher() {
  const [presignAssetUrls] = usePresignAssetUrlsMutation();

  return useCallback(
    async (location: string) => {
      const { urls } = await presignAssetUrls([location]).unwrap();
      const url = urls[location];
      if (!url) {
        throw new Error(`Unable to refresh download url for ${location}`);
      }
      return url;
    },
    [presignAssetUrls],
  );
}

/** Local previews carry their own bytes; there is nothing to re-sign. */
const isLocalUrl = (url: string) =>
  url.startsWith("data:") || url.startsWith("blob:");

/**
 * Shared presigned-url recovery for media elements (`<img>`, `<video>`).
 *
 * Presigned urls expire. When a server-issued `src` fails to load, a fresh
 * url is minted for `location` and returned as `shown` instead. That happens
 * at most once per location -- otherwise a permanently missing object would
 * loop between error and refresh. Local previews and media without a
 * `location` are never refreshed.
 *
 * `onError` is only called for a final failure, never while a refresh is
 * pending. `src` is controlled: a new `src` supersedes any refreshed url.
 */
export function usePresignedSource<E extends SyntheticEvent>(
  src: string | undefined,
  location: string | undefined,
  onError?: (event: E) => void,
) {
  const refreshDownloadUrl = usePresignedUrlRefresher();
  const [fresh, setFresh] = useState<{ for: string; url: string }>();
  const refreshedFor = useRef<string | undefined>(undefined);

  const handleError = (event: E) => {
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
  return { shown, handleError };
}
