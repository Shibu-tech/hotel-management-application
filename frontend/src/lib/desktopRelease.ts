/**
 * Public, non-secret configuration for the HelloReception Windows Desktop installer download.
 *
 * IMPORTANT:
 * - Do NOT invent a release URL, version, file size, or checksum here.
 * - Do NOT place GitHub tokens or any secrets in this file or in NEXT_PUBLIC_* variables.
 * - After Phase 6 builds and publishes the real GitHub Release, set these variables on Vercel
 *   (or update your deployment environment) and redeploy `frontend/`:
 *     - NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL
 *     - NEXT_PUBLIC_DESKTOP_INSTALLER_SIZE_MB
 *     - NEXT_PUBLIC_DESKTOP_VERSION
 *     - NEXT_PUBLIC_DESKTOP_SHA256
 */

export const DESKTOP_GITHUB_REPO = 'Shibu-tech/hotel-management-application';

/** Stable GitHub Releases URL for the latest published Windows NSIS installer. */
export const DESKTOP_LATEST_RELEASE_URL = `https://github.com/${DESKTOP_GITHUB_REPO}/releases/latest/download/HelloReception-Setup.exe`;

export interface DesktopReleaseInfo {
  appName: string;
  platform: string;
  format: string;
  downloadUrl: string | null;
  version: string | null;
  sizeMb: string | null;
  sha256: string | null;
  isPublished: boolean;
}

function readPublicEnv(value?: string): string | null {
  const trimmed = (value || '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getDesktopReleaseInfo(): DesktopReleaseInfo {
  const rawUrl = readPublicEnv(process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL);
  const downloadUrl = rawUrl && /^https:\/\//i.test(rawUrl) ? rawUrl : null;
  const version = readPublicEnv(process.env.NEXT_PUBLIC_DESKTOP_VERSION);
  const rawSize = readPublicEnv(process.env.NEXT_PUBLIC_DESKTOP_INSTALLER_SIZE_MB);
  const sizeMb = rawSize && /^\d+(\.\d+)?$/.test(rawSize) ? rawSize : null;
  const sha256 = readPublicEnv(process.env.NEXT_PUBLIC_DESKTOP_SHA256);

  return {
    appName: 'HelloReception',
    platform: 'Windows 10 & Windows 11 (64-bit)',
    format: '.exe',
    downloadUrl,
    version,
    sizeMb,
    sha256,
    isPublished: Boolean(downloadUrl),
  };
}
