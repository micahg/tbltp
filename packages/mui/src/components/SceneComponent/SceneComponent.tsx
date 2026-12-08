import styles from "./SceneComponent.module.css";
import { Alert, Box, Button, TextField, Tooltip } from "@mui/material";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { GameMasterAction } from "../GameMasterActionComponent/GameMasterActionComponent";
import { LoadProgress } from "../../utils/content";
import ErrorAlertComponent from "../ErrorAlertComponent/ErrorAlertComponent.lazy";
import {
  isVideoLocation,
  isVideoType,
  Scene,
  VIDEO_CONTENT_TYPES,
} from "@micahg/tbltp-common";
import { saveSceneFlow } from "../../thunks/createSceneFlow";
import {
  useAssignSceneLayerAssetMutation,
  useCreateSceneMutation,
  useDeleteSceneMutation,
  useUpdateSceneViewportMutation,
} from "../../api/scene";
import {
  useDeleteAssetMutation,
  useGetAssetByIdQuery,
  useUpdateAssetDataMutation,
  useUpdateAssetMutation,
} from "../../api/asset";
import {
  clearEditingSceneId,
  selectEditorUiError,
  setError,
  setEditingSceneId,
} from "../../slices/editorUiSlice";
import PresignedImage from "../PresignedImageComponent/PresignedImageComponent";
import PresignedVideo from "../PresignedVideoComponent/PresignedVideoComponent";
import { skipToken } from "@reduxjs/toolkit/query";

// TODO move to a shared file
export const NAME_REGEX = /^[\w\s]{1,64}$/;

interface SceneComponentProps {
  populateToolbar?: (actions: GameMasterAction[]) => void;
  redrawToolbar?: () => void;
  scene?: Scene; // scene to manage should be undefined for new
  editScene?: () => void; // callback to trigger content editor
}

/**
 * State for one image or video layer. The media shown is either the stored
 * asset (via its presigned download url) or a locally picked file (via an
 * object url); the browser loads and decodes it, and `onLoad` (images) or
 * `onLoadedMetadata` (video) reports its dimensions for the aspect ratio
 * check.
 */
function useLayerImage(assetId?: string) {
  const { data: asset, isError: assetError } = useGetAssetByIdQuery(
    assetId ?? skipToken,
  );
  const [file, setFile] = useState<File | undefined>(); // upload data
  const [objectUrl, setObjectUrl] = useState<string>();
  const [size, setSize] = useState<number[]>([]); // img width, height
  const [settled, setSettled] = useState(false);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // a locally picked file supersedes the stored asset's kind too
  const isVideo = file
    ? isVideoType(file.type)
    : isVideoLocation(asset?.location);

  return {
    file,
    isVideo,
    size,
    updated,
    // a locally picked image supersedes the stored one
    src: file ? objectUrl : asset?.url,
    location: asset?.location,
    // true while a stored image is still being fetched
    pending: !!assetId && !file && !settled && !assetError,
    pick: (f: File) => {
      setFile(f);
      setUpdated(true);
    },
    clearUpdated: () => setUpdated(false),
    onLoad: (event: React.SyntheticEvent<HTMLImageElement>) => {
      const { naturalWidth, naturalHeight } = event.currentTarget;
      setSize([naturalWidth, naturalHeight]);
      setSettled(true);
    },
    onLoadedMetadata: (event: React.SyntheticEvent<HTMLVideoElement>) => {
      const { videoWidth, videoHeight } = event.currentTarget;
      setSize([videoWidth, videoHeight]);
      setSettled(true);
    },
    // only called for final failures (expired urls are refreshed first)
    onError: () => setSettled(true),
  };
}

type LayerImage = ReturnType<typeof useLayerImage>;

const LayerPanel = ({
  layer,
  alt,
  progress,
  onSelect,
}: {
  layer: LayerImage;
  alt: string;
  progress?: number; // undefined unless this layer is being uploaded
  onSelect: () => void;
}) => (
  <Box
    onClick={onSelect}
    sx={{
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      boxShadow: 4,
      borderRadius: 2,
      padding: 1,
      minHeight: "25vh",
      width: "25vw",
    }}
  >
    <Box className={styles.media}>
      {layer.src &&
        (layer.isVideo ? (
          <PresignedVideo
            src={layer.src}
            location={layer.location}
            aria-label={alt}
            className={styles.image}
            style={{ opacity: layer.pending ? 0.5 : 1 }}
            onLoadedMetadata={layer.onLoadedMetadata}
            onError={layer.onError}
          />
        ) : (
          <PresignedImage
            src={layer.src}
            location={layer.location}
            alt={alt}
            className={styles.image}
            style={{ opacity: layer.pending ? 0.5 : 1 }}
            onLoad={layer.onLoad}
            onError={layer.onError}
          />
        ))}
      {layer.src && progress !== undefined && progress < 100 && (
        <div
          data-testid="upload-wipe"
          role="progressbar"
          aria-label={`${alt} upload`}
          aria-valuenow={Math.round(progress)}
          className={styles.wipe}
          style={{ left: `${progress}%` }}
        />
      )}
    </Box>
  </Box>
);

const SceneComponent = ({ populateToolbar, scene }: SceneComponentProps) => {
  const dispatch = useDispatch();

  const player = useLayerImage(scene?.playerId);
  const detail = useLayerImage(scene?.detailId);
  const [resolutionMismatch, setResolutionMismatch] = useState<boolean>(false);
  const [name, setName] = useState<string>();
  const [creating, setCreating] = useState<boolean>(false);
  const [nameError, setNameError] = useState<string>();
  // upload progress
  const [playerProgress, setPlayerProgress] = useState<number>();
  const [detailProgress, setDetailProgress] = useState<number>();
  const error = useSelector(selectEditorUiError);
  const [createScene] = useCreateSceneMutation();
  const [updateAsset] = useUpdateAssetMutation();
  const [updateAssetData] = useUpdateAssetDataMutation();
  const [assignSceneLayerAsset] = useAssignSceneLayerAssetMutation();
  const [updateSceneViewport] = useUpdateSceneViewportMutation();
  const [deleteScene] = useDeleteSceneMutation();
  const [deleteAsset] = useDeleteAssetMutation();
  const hasUpdates = player.updated || detail.updated;
  // image selection stays locked until every stored image the scene has has
  // been downloaded, so picks are always compared against known dimensions
  const imagesPending = player.pending || detail.pending;

  const disabledCreate =
    creating || // currently already creating or updating
    (!name && !scene) || // neither name nor scene (existing scene would have name)
    (!scene && !player.file) || // new scene requires a player layer
    !!nameError || // don't create with name error
    (!!scene && !hasUpdates) || // only require image changes when editing
    error !== undefined ||
    (!!scene && resolutionMismatch); // only block edit flow on resolution mismatch
  // we should probably send if resolution is different but aspect ratio same

  const handleNameChange = (
    event: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    setName(event.target.value);
    const match = NAME_REGEX.test(event.target.value);
    if (event.target.value && match && nameError) {
      setNameError(undefined);
    } else if (!match && !nameError) {
      setNameError("Invalid scene name");
    }
  };

  const playerProgressHandler = (event: LoadProgress) =>
    setPlayerProgress(event.progress ? event.progress * 100 : 0);

  const detailProgressHandler = (event: LoadProgress) =>
    setDetailProgress(event.progress ? event.progress * 100 : 0);

  const selectFile = (layer: LayerImage) => {
    if (imagesPending) return; // locked while stored images are downloading
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ["image/*", ...VIDEO_CONTENT_TYPES].join(",");
    input.multiple = false;
    input.onchange = () => {
      if (input.files?.[0]) layer.pick(input.files[0]);
    };
    input.click();
  };

  const updateScene = async () => {
    setCreating(true);
    const rect = {
      x: 0,
      y: 0,
      width: player.size[0],
      height: player.size[1],
    };
    const vpData = { backgroundSize: rect, viewport: rect };
    if (!scene && (!name || !player.file)) {
      setCreating(false);
      return; // TODO ERROR
    }

    const playerFile = !scene || player.updated ? player.file : undefined;
    const detailFile = !scene || detail.updated ? detail.file : undefined;
    // wash out every layer being uploaded, including one still waiting its turn
    setPlayerProgress(playerFile ? 0 : undefined);
    setDetailProgress(detailFile ? 0 : undefined);

    saveSceneFlow(
      {
        scene,
        description: name,
        player: playerFile,
        detail: detailFile,
        // set on create and whenever the player image changes, since the
        // viewport is derived from the player image dimensions
        viewport: scene ? (player.updated ? vpData : undefined) : vpData,
        playerProgress: playerProgressHandler,
        detailProgress: detailProgressHandler,
      },
      {
        createScene: (payload) => createScene(payload).unwrap(),
        updateAsset: (payload) => updateAsset(payload).unwrap(),
        updateAssetData: (payload) => updateAssetData(payload).unwrap(),
        assignSceneLayerAsset: (payload) =>
          assignSceneLayerAsset(payload).unwrap(),
        updateSceneViewport: (payload) => updateSceneViewport(payload).unwrap(),
        deleteScene: (sceneId) => deleteScene(sceneId).unwrap(),
        deleteAsset: (asset) => deleteAsset(asset).unwrap(),
        onScene: (nextScene) => dispatch(setEditingSceneId(nextScene._id)),
        onSuccess: () =>
          dispatch(setError({ msg: "Update successful", success: true })),
        onFailure: (message) =>
          dispatch(setError({ msg: message, success: false })),
        onClearCurrentScene: () => dispatch(clearEditingSceneId()),
      },
    )
      .then(() => {
        player.clearUpdated();
        detail.clearUpdated();
        setCreating(false);
      })
      .catch(() => {
        // banner/error state is handled by createSceneFlow callbacks
        setCreating(false);
      })
      .finally(() => {
        setPlayerProgress(undefined);
        setDetailProgress(undefined);
      });
  };

  useEffect(() => {
    if (!populateToolbar) return;
    const actions: GameMasterAction[] = [];
    populateToolbar(actions);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!error || !dispatch) return;

    // error feedback means creation (success or failure) is done
    setCreating(false);

    // on success, clear the banner eventually
    if (error.success) {
      const id = setTimeout(() => dispatch(setError(undefined)), 5000);
      return () => clearTimeout(id);
    }
  }, [dispatch, error]);

  /**
   * The player and detail images must share an aspect ratio. Recompute the
   * mismatch whenever either set of dimensions changes (newly selected file
   * or loaded scene image), but only flag it when the user has picked an
   * image this session - never block edits on pre-existing stored images.
   */
  useEffect(() => {
    if (!player.updated && !detail.updated) {
      setResolutionMismatch(false);
      return;
    }
    const playerRatio = Math.round((100 * player.size[0]) / player.size[1]);
    const detailRatio = Math.round((100 * detail.size[0]) / detail.size[1]);
    setResolutionMismatch(
      !Number.isNaN(playerRatio) &&
        !Number.isNaN(detailRatio) &&
        playerRatio !== detailRatio,
    );
  }, [player.size, detail.size, player.updated, detail.updated]);

  return (
    <Box
      sx={{
        height: "100%",
        width: "100%",
        gap: "1em",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {resolutionMismatch && (
        <Alert severity="error">
          Image resolution does not match (they must match).
        </Alert>
      )}
      <ErrorAlertComponent />
      <TextField
        disabled={!!scene}
        id="standard-basic"
        label="Scene Name"
        variant="standard"
        defaultValue={scene?.description}
        helperText={nameError}
        error={!!nameError}
        onChange={(
          event: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>,
        ) => handleNameChange(event)}
      ></TextField>
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          justifyContent: "center",
          gap: "1em",
        }}
      >
        <LayerPanel
          layer={player}
          alt="Player background"
          progress={playerProgress}
          onSelect={() => selectFile(player)}
        />
        <LayerPanel
          layer={detail}
          alt="Detailed background"
          progress={detailProgress}
          onSelect={() => selectFile(detail)}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          justifyContent: "center",
          gap: "1em",
        }}
      >
        <Tooltip title="The background players see">
          <span>
            <Button
              variant="outlined"
              disabled={imagesPending}
              onClick={() => selectFile(player)}
            >
              Player Background
            </Button>
          </span>
        </Tooltip>
        <Tooltip title="A background only you, the use, sees (should be the same size as the table background)">
          <span>
            <Button
              variant="outlined"
              disabled={imagesPending}
              onClick={() => selectFile(detail)}
            >
              Detailed Background
            </Button>
          </span>
        </Tooltip>
      </Box>
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          justifyContent: "center",
          gap: "1em",
        }}
      >
        <Tooltip title="Create the scene">
          <span>
            <Button
              variant="contained"
              disabled={disabledCreate}
              onClick={() => updateScene()}
            >
              {scene ? "Update" : "Create"}
            </Button>
          </span>
        </Tooltip>
      </Box>
    </Box>
  );
};

export default SceneComponent;
