export interface OriginInfo {
  url: string;
  isHttps: boolean;
  isLocalhost: boolean;
  isInstallReadyProtocol: boolean;
}

/**
 * Resolves the live deployment URL exclusively from `window.location.origin` (never hardcoded).
 */
export function resolveCurrentAppOrigin(locationRef: Pick<Location, 'origin' | 'protocol' | 'hostname'> | null = typeof window !== 'undefined' ? window.location : null): OriginInfo {
  if (!locationRef || !locationRef.origin || locationRef.origin === 'null') {
    return {
      url: '',
      isHttps: false,
      isLocalhost: false,
      isInstallReadyProtocol: false,
    };
  }
  const url = locationRef.origin;
  const isHttps = locationRef.protocol === 'https:' || url.startsWith('https://');
  const host = (locationRef.hostname || '').toLowerCase();
  const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  return {
    url,
    isHttps,
    isLocalhost,
    isInstallReadyProtocol: isHttps || isLocalhost,
  };
}

export function canUseWebShare(nav: { share?: unknown } | null = typeof navigator !== 'undefined' ? navigator : null): boolean {
  return Boolean(nav && typeof nav.share === 'function');
}

export async function shareInstallLink(
  url: string,
  nav: { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> } | null = typeof navigator !== 'undefined' ? navigator : null
): Promise<'shared' | 'cancelled'> {
  if (!nav || typeof nav.share !== 'function') {
    throw new Error('مرورگر یا دستگاه فعلی از اشتراک‌گذاری مستقیم پشتیبانی نمی‌کند.');
  }
  if (!url) {
    throw new Error('نشانی برنامه در دسترس نیست.');
  }
  try {
    await nav.share({
      title: 'شیرینی‌یار — مدیریت کارگاه شیرینی‌پزی',
      text: 'لینک نصب و استفاده از سامانه مدیریت کارگاه شیرینی‌یار:',
      url,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    throw err;
  }
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (!text) {
    throw new Error('لینکی برای کپی وجود ندارد.');
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (ok) return;
  }
  throw new Error('امکان کپی خودکار لینک در این مرورگر فراهم نشد.');
}
