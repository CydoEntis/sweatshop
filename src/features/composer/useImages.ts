import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { imagePreview, pasteClipboardPicture, savePaste } from "../../shared/api";
import { useLatest } from "../../shared/useLatest";
import { reportError } from "../../shared/problems";

const MAX_IMAGES = 6;
const PICTURE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"];
/** Pictures go with the order itself; any other dropped file is copied into the project. */
const PICTURE = /\.(png|jpe?g|gif|webp)$/i;

export type Image = { path: string; url?: string };

const asPaths = (picked: string | string[] | null) => (Array.isArray(picked) ? picked : picked ? [picked] : []).filter((p): p is string => typeof p === "string");

/** The pictures going with the next order: attached, pasted or dropped, each with its preview once it loads. */
export function useImages(onToast: (text: string) => void) {
  const [images, setImages] = useState<Image[]>([]);
  const toast = useLatest(onToast);
  const imagesNow = useRef(images);
  imagesNow.current = images;

  const loadPreview = (path: string) =>
    imagePreview(path).then(
      (url) => setImages((list) => list.map((i) => (i.path === path ? { ...i, url } : i))),
      (e: unknown) => {
        setImages((list) => list.filter((i) => i.path !== path));
        reportError("Couldn't attach that picture", e);
      },
    );

  const attach = (paths: string[]) => {
    const now = imagesNow.current;
    const added = paths.filter((p) => !now.some((i) => i.path === p)).slice(0, MAX_IMAGES - now.length);
    if (added.length < paths.length) toast.current(`An order takes at most ${MAX_IMAGES} pictures.`);
    if (!added.length) return;
    imagesNow.current = [...now, ...added.map((path) => ({ path }))];
    setImages(imagesNow.current);
    for (const path of added) void loadPreview(path);
  };

  const pick = async () => {
    try {
      const picked = await openDialog({ multiple: true, title: "Pictures for the foreman", filters: [{ name: "Pictures", extensions: PICTURE_EXTENSIONS }] });
      attach(asPaths(picked));
    } catch (e) {
      reportError("Couldn't open the picture picker", e);
    }
  };

  /** A screenshot pasted with Ctrl+V goes with the order like an attached picture. */
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.items].filter((i) => i.kind === "file" && i.type.startsWith("image/")).map((i) => i.getAsFile());
    if (!files.length) {
      // No text and no picture either: Linux's webview may be holding the picture back.
      if (!e.clipboardData.getData("text/plain"))
        pasteClipboardPicture().then(
          (path) => path && attach([path]),
          (err: unknown) => reportError("Couldn't paste that picture", err),
        );
      return;
    }
    e.preventDefault();
    for (const file of files) {
      if (!file) continue;
      file
        .arrayBuffer()
        .then((buf) => savePaste(new Uint8Array(buf)))
        .then(
          (path) => attach([path]),
          (err: unknown) => reportError("Couldn't paste that picture", err),
        );
    }
  };

  const remove = (path: string) => setImages(images.filter((i) => i.path !== path));
  const clear = () => setImages([]);

  return { images, attach, pick, onPaste, remove, clear };
}

/**
 * Files dragged in from the desktop: pictures ride with the order, the rest go to `onFiles`.
 * Says whether something is being dragged over the window.
 */
export function useFileDrop(onPictures: (paths: string[]) => void, onFiles: (paths: string[]) => void) {
  const [dragging, setDragging] = useState(false);
  const pictures = useLatest(onPictures);
  const files = useLatest(onFiles);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let live = true;
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          const drag = event.payload;
          if (drag.type === "enter" || drag.type === "over") return setDragging(true);
          setDragging(false);
          if (drag.type === "leave") return;
          const shots = drag.paths.filter((p) => PICTURE.test(p));
          const others = drag.paths.filter((p) => !PICTURE.test(p));
          if (shots.length) pictures.current(shots);
          if (others.length) files.current(others);
        })
        .then(
          (unlisten) => (live ? (stop = unlisten) : unlisten()),
          () => undefined,
        );
    } catch {
      // Outside the desktop app (tests, the browser) there is nothing to drop from.
    }
    return () => {
      live = false;
      stop?.();
    };
  }, [pictures, files]);
  return dragging;
}
