export class AssetCache {
  constructor(store) {
    this.store = store;
    this.images = new Map();
    this.masks = new Map();
    this.closed = false;
  }

  async get(assetId) {
    if (this.closed || !assetId) return null;
    if (this.masks.has(assetId)) return this.masks.get(assetId);
    if (!this.images.has(assetId)) {
      const loading = this.#load(assetId).then(image => {
        if (this.closed) {
          image?.close?.();
          return null;
        }
        if (!image) this.images.delete(assetId);
        return image;
      }, error => {
        this.images.delete(assetId);
        throw error;
      });
      this.images.set(assetId, loading);
    }
    return this.images.get(assetId);
  }

  close() {
    this.closed = true;
    for (const image of this.images.values()) {
      image.then(value => value?.close?.(), () => {});
    }
    this.images.clear();
  }

  // Freeze a version synchronously so undo can reference it even during encoding.
  stageMask(id, canvas) {
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext("2d").drawImage(canvas, 0, 0);
    this.masks.set(id, copy);
  }

  async save(project) {
    // The autosave queue serializes writers. Map iteration includes new strokes
    // added while encoding. Leave unsuccessful versions available for retry.
    for (const [id, canvas] of this.masks) {
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not encode mask")), "image/png");
      });
      await this.store.putAsset({ id, projectId: project.id, blob, kind: "mask" });
      this.masks.delete(id);
    }
    await this.store.saveProject(project);
  }

  async #load(assetId) {
    const blob = await this.store.getAsset(assetId);
    if (!blob) return null;
    return imageFromBlob(blob);
  }
}

export function imageFromBlob(blob) {
  if (globalThis.createImageBitmap) return createImageBitmap(blob, { imageOrientation: "from-image" });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not open image"));
    };
    image.src = url;
  });
}
