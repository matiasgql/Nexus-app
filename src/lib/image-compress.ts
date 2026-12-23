export interface CompressedImage {
  mimeType: 'image/webp' | 'image/jpeg';
  dataBase64: string;
  width: number;
  height: number;
}

export async function compressImageFile(
  file: File,
  maxDim = 900,
  quality = 0.75
): Promise<CompressedImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Formato de imagen inválido'));
    el.src = dataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let outUrl = canvas.toDataURL('image/webp', quality);
  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  if (!outUrl.startsWith('data:image/webp')) {
    outUrl = canvas.toDataURL('image/jpeg', quality);
    mimeType = 'image/jpeg';
  }

  const commaIdx = outUrl.indexOf(',');
  const dataBase64 = commaIdx >= 0 ? outUrl.slice(commaIdx + 1) : outUrl;
  return {
    mimeType,
    dataBase64,
    width: canvas.width,
    height: canvas.height,
  };
}

export async function uploadCompressedPhoto(
  file: File
): Promise<{ id: string; url: string }> {
  const compressed = await compressImageFile(file, 900, 0.75);
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(compressed),
  });
  if (!res.ok) {
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(d.error || 'Error al subir la foto');
  }
  return (await res.json()) as { id: string; url: string };
}
