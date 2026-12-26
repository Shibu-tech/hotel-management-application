export async function readPhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10000000) {
    throw new Error('Choose JPEG, PNG or WebP photos up to 10 MB each.');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Cannot read this photo. Choose a valid JPEG, PNG or WebP file.');
  });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not resize this photo.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.5]) {
      const photo = canvas.toDataURL('image/webp', quality);
      if (photo.length < 466660) return photo;
    }
    throw new Error('Choose a smaller photo.');
  } finally {
    bitmap.close();
  }
}
