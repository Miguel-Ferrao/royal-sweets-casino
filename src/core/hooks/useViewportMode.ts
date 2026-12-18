import { useEffect, useState } from 'react';

export interface ViewportMode {
  width: number;
  height: number;
  /** True when a phone is rotated horizontally (landscape wide, low height <= 520px) */
  isMobileLandscape: boolean;
  /** True for narrow mobile portrait screens */
  isMobilePortrait: boolean;
}

function readViewportMode(): ViewportMode {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 800,
      isMobileLandscape: false,
      isMobilePortrait: false,
    };
  }
  const w = Math.round(window.visualViewport?.width ?? window.innerWidth);
  const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
  const isMobileLandscape = w > h && h <= 520;
  const isMobilePortrait = w < 640 && h >= w;
  return { width: w, height: h, isMobileLandscape, isMobilePortrait };
}

/**
 * Reactive viewport orientation hook shared by all slots and the Lobby.
 * Updates instantaneously on device rotation without requiring a page reload.
 */
export function useViewportMode(): ViewportMode {
  const [mode, setMode] = useState<ViewportMode>(readViewportMode);

  useEffect(() => {
    const update = () => {
      const next = readViewportMode();
      setMode((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        prev.isMobileLandscape === next.isMobileLandscape &&
        prev.isMobilePortrait === next.isMobilePortrait
          ? prev
          : next
      );
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return mode;
}
