import React from 'react';
import {
  BACKGROUND_OPTIONS,
  SURFACE_THEMES,
  type BackgroundId,
  type ColorMode,
  type SurfaceThemeId,
} from '../types/gamenet';
import { hexToRgba } from '../utils/theme';

interface ArenaBackdropProps {
  surfaceTheme: SurfaceThemeId;
  backgroundId: BackgroundId;
  bgColor?: string;
  customBgImage?: string;
  colorMode: ColorMode;
  liteMode?: boolean;
}

function resolveBgColor(
  bgColor: string | undefined,
  surfaceTheme: SurfaceThemeId,
  colorMode: ColorMode,
): string {
  const clean = (bgColor || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(clean)) {
    return clean;
  }
  const surface = SURFACE_THEMES[surfaceTheme] ?? SURFACE_THEMES.slate;
  return colorMode !== 'light' ? surface.pageBg : surface.lightPageBg;
}

export const ArenaBackdrop: React.FC<ArenaBackdropProps> = ({
  surfaceTheme,
  backgroundId,
  bgColor,
  customBgImage,
  colorMode,
  liteMode = false,
}) => {
  const isDark = colorMode !== 'light';
  const activeBgColor = resolveBgColor(bgColor, surfaceTheme, colorMode);

  const presetPhoto =
    !liteMode && backgroundId !== 'solid-color' && backgroundId !== 'custom-image'
      ? BACKGROUND_OPTIONS.find((item) => item.id === backgroundId)
      : undefined;

  const activeImageUrl = liteMode
    ? undefined
    : backgroundId === 'custom-image' && customBgImage
      ? customBgImage
      : presetPhoto?.image;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 w-full h-dvh -z-10 overflow-hidden pointer-events-none select-none transition-colors duration-200"
      style={{ backgroundColor: activeBgColor }}
    >
      {/* Static photograph (skipped in Lite Mode for low-end phones/PCs) */}
      {activeImageUrl ? (
        <>
          <div
            className="absolute inset-0 w-full h-full"
            style={{
              backgroundImage: `url("${activeImageUrl}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center center',
              backgroundRepeat: 'no-repeat',
              opacity: isDark ? 0.58 : 0.4,
            }}
          />
          <div
            className="absolute inset-0 w-full h-full"
            style={{
              background: isDark
                ? `linear-gradient(to bottom, ${hexToRgba(activeBgColor, 0.5)}, ${hexToRgba(activeBgColor, 0.45)}, ${hexToRgba(activeBgColor, 0.72)})`
                : `linear-gradient(to bottom, ${hexToRgba(activeBgColor, 0.62)}, ${hexToRgba(activeBgColor, 0.56)}, ${hexToRgba(activeBgColor, 0.78)})`,
            }}
          />
        </>
      ) : null}
    </div>
  );
};
