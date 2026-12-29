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
      {/* Deep atmospheric gradient & static vivid ambient corner glows (skipped in Lite Mode) */}
      {!liteMode ? (
        isDark ? (
          <>
            <div
              className="absolute inset-0 w-full h-full"
              style={{
                background: `radial-gradient(ellipse at 20% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 45%), radial-gradient(ellipse at 85% 15%, rgba(56, 189, 248, 0.15) 0%, transparent 45%), radial-gradient(ellipse at 15% 100%, rgba(139, 92, 246, 0.2) 0%, transparent 48%), linear-gradient(145deg, #03060e 0%, ${hexToRgba(activeBgColor, 0.88)} 42%, #140d2b 100%)`,
              }}
            />
            <div
              className="absolute -top-36 -right-32 w-[560px] h-[560px] rounded-full blur-[110px]"
              style={{ backgroundColor: 'rgba(16, 185, 129, 0.26)' }}
            />
            <div
              className="absolute -bottom-40 -left-32 w-[620px] h-[620px] rounded-full blur-[125px]"
              style={{ backgroundColor: 'rgba(124, 58, 237, 0.28)' }}
            />
            <div
              className="absolute top-[28%] left-[12%] w-[440px] h-[360px] rounded-full blur-[120px]"
              style={{ backgroundColor: 'rgba(14, 165, 233, 0.18)' }}
            />
            <div
              className="absolute -bottom-24 right-[8%] w-[420px] h-[340px] rounded-full blur-[115px]"
              style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)' }}
            />
          </>
        ) : (
          <>
            <div
              className="absolute inset-0 w-full h-full"
              style={{
                background: `linear-gradient(145deg, #f8fafc 0%, ${hexToRgba(activeBgColor, 0.9)} 52%, #e0e7ff 100%)`,
              }}
            />
            <div
              className="absolute -top-36 -right-32 w-[500px] h-[500px] rounded-full blur-[100px]"
              style={{ backgroundColor: 'rgba(16, 185, 129, 0.16)' }}
            />
            <div
              className="absolute -bottom-40 -left-32 w-[540px] h-[540px] rounded-full blur-[115px]"
              style={{ backgroundColor: 'rgba(99, 102, 241, 0.18)' }}
            />
            <div
              className="absolute top-1/3 right-[20%] w-[420px] h-[320px] rounded-full blur-[110px]"
              style={{ backgroundColor: 'rgba(14, 165, 233, 0.12)' }}
            />
          </>
        )
      ) : null}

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
              opacity: isDark ? 0.52 : 0.36,
            }}
          />
          <div
            className="absolute inset-0 w-full h-full"
            style={{
              background: isDark
                ? `linear-gradient(to bottom, ${hexToRgba(activeBgColor, 0.56)}, ${hexToRgba(activeBgColor, 0.48)}, ${hexToRgba('#090714', 0.78)})`
                : `linear-gradient(to bottom, ${hexToRgba(activeBgColor, 0.62)}, ${hexToRgba(activeBgColor, 0.56)}, ${hexToRgba(activeBgColor, 0.78)})`,
            }}
          />
        </>
      ) : null}
    </div>
  );
};
