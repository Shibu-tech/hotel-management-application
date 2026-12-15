import { apiFetch, parseApiJson } from '@/lib/authApi';

export interface GridFsImageUploadResult {
  id: string;
  url: string;
  filename: string;
  contentType: string;
  size: number;
}

export async function uploadImageToGridFs(
  file: File,
  folder = 'general',
): Promise<GridFsImageUploadResult> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);

  const res = await apiFetch('/images/upload', {
    method: 'POST',
    body: formData,
  });

  return parseApiJson<GridFsImageUploadResult>(res);
}

export async function uploadImageWithDataUrlFallback(
  file: File,
  folder = 'general',
): Promise<string> {
  try {
    const uploaded = await uploadImageToGridFs(file, folder);
    if (uploaded?.url) {
      return uploaded.url;
    }
  } catch {
    // Fall back to local Data URL only if offline/preview
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}
