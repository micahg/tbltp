import { ImgHTMLAttributes } from "react";
import { usePresignedSource } from "../../utils/presignedUrl";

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
 * An `<img>` for assets served through presigned urls. Expired urls are
 * refreshed once per location (see `usePresignedSource`).
 */
const PresignedImage = ({
  src,
  location,
  onError,
  ...imgProps
}: PresignedImageProps) => {
  const { shown, handleError } = usePresignedSource(src, location, onError);
  if (!shown) return null;
  return <img {...imgProps} src={shown} onError={handleError} />;
};

export default PresignedImage;
