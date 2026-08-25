export interface ImageCacheHandle {
  getCachedImage: (src: string) => HTMLImageElement | undefined;
  loadHtmlImage: (src: string) => Promise<HTMLImageElement>;
}

export function createImageCache(): ImageCacheHandle {
  const imagePromiseCache = new Map<string, Promise<HTMLImageElement>>();
  const imageElementCache = new Map<string, HTMLImageElement>();

  function getCachedImage(src: string): HTMLImageElement | undefined {
    return imageElementCache.get(src);
  }

  function loadHtmlImage(src: string): Promise<HTMLImageElement> {
    const cached = imageElementCache.get(src);
    if (cached) return Promise.resolve(cached);

    const existingPromise = imagePromiseCache.get(src);
    if (existingPromise) return existingPromise;

    const promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new globalThis.Image();
      img.decoding = "async";
      img.crossOrigin = "anonymous";
      img.onload = () => {
        imageElementCache.set(src, img);
        resolve(img);
      };
      img.onerror = () => {
        imagePromiseCache.delete(src);
        reject(new Error(`Failed to load image: ${src}`));
      };
      img.src = src;
    });

    imagePromiseCache.set(src, promise);
    return promise;
  }

  return { getCachedImage, loadHtmlImage };
}
