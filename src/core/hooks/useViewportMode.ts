import { useEffect, useState } from 'react';

export interface ViewportMode {
  width: number;
  height: number;
  /** True when a phone is rotated horizontally (landscape wide, low height <= 520px) */
  isMobileLandscape: boolean;
  /** True for narrow mobile portrait screens */
  isMobilePortrait: boolean;
  /** True for tablet portrait screens (width 640px..1099px with height > width) */
  isTabletPortrait: boolean;
  /**
   * True whenever the slot footer should use a 2-row stacked compact layout:
   * mobile portrait + tablet portrait (width < 1024px OR portrait with width < 1100px),
   * excluding mobile landscape which uses the dedicated side dock.
   */
  isCompactFooter: boolean;
}

export function computeViewportMode(width: number, height: number): ViewportMode {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const isMobileLandscape = w > h && h <= 520;
  const isMobilePortrait = w < 640 && h >= w;
  const isTabletPortrait = h > w && w >= 640 && w < 1100;
  const isCompactFooter = !isMobileLandscape && (w < 1024 || (h > w && w < 1100));
  return { width: w, height: h, isMobileLandscape, isMobilePortrait, isTabletPortrait, isCompactFooter };
}

function readViewportMode(): ViewportMode {
  if (typeof window === 'undefined') {
    return computeViewportMode(1280, 800);
  }
  const w = window.visualViewport?.width ?? window.innerWidth;
  const h = window.visualViewport?.height ?? window.innerHeight;
  return computeViewportMode(w, h);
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
        prev.isMobilePortrait === next.isMobilePortrait &&
        prev.isTabletPortrait === next.isTabletPortrait &&
        prev.isCompactFooter === next.isCompactFooter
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
