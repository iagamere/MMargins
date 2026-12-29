/* Page pictures from Android's own PDF engine. Returns null wherever it is unavailable, so PDF.js draws instead. */
import { Capacitor, registerPlugin } from '@capacitor/core';

interface Plugin {
  write(o: { id: string; data: string; append: boolean }): Promise<void>;
  open(o: { id: string }): Promise<void>;
  render(o: { id: string; page: number; width: number; height: number }): Promise<{ path: string }>;
  close(o: { id: string }): Promise<void>;
}
const plugin = registerPlugin<Plugin>('NativePdf');

export interface NativeDoc {
  render(page: number, width: number, height: number): Promise<ImageBitmap>;
  close(): void;
}

const CHUNK = 768 * 1024;
const toBase64 = (b: Uint8Array) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(new Blob([b as BlobPart]));
  });

export async function openNativePdf(data: ArrayBuffer, cancelled: () => boolean): Promise<NativeDoc | null> {
  if (Capacitor.getPlatform() !== 'android') return null;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const close = () => void plugin.close({ id }).catch(() => {});
  try {
    const bytes = new Uint8Array(data);
    for (let at = 0; at < bytes.length; at += CHUNK) {
      if (cancelled()) throw new Error('cancelled');
      await plugin.write({ id, data: await toBase64(bytes.subarray(at, at + CHUNK)), append: at > 0 });
    }
    await plugin.open({ id });
  } catch {
    close();
    return null;
  }
  return {
    async render(page, width, height) {
      const { path } = await plugin.render({ id, page, width, height });
      const res = await fetch(Capacitor.convertFileSrc(path));
      if (!res.ok) throw new Error('no picture');
      return createImageBitmap(await res.blob());
    },
    close,
  };
}
