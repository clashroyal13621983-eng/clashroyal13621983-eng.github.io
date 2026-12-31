import React from 'react';

export type AiAvatarMood = 'idle' | 'thinking' | 'happy' | 'error';

interface AiRobotAvatarProps {
  mood?: AiAvatarMood;
  size?: 'sm' | 'md' | 'lg';
  accentColor?: string;
  className?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', number> = {
  sm: 36,
  md: 48,
  lg: 76,
};

export const AiRobotAvatar: React.FC<AiRobotAvatarProps> = ({
  mood = 'idle',
  size = 'sm',
  accentColor = '#10b981',
  className = '',
}) => {
  const px = SIZE_MAP[size];
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradBodyId = `ai-body-${uid}`;
  const gradVisorId = `ai-visor-${uid}`;
  const gradGlowId = `ai-glow-${uid}`;

  const primary =
    mood === 'error'
      ? '#f59e0b'
      : mood === 'thinking'
        ? '#38bdf8'
        : mood === 'happy'
          ? '#10b981'
          : accentColor || '#10b981';

  const secondary =
    mood === 'error'
      ? '#f43f5e'
      : mood === 'thinking'
        ? '#10b981'
        : '#34d399';

  const eyeColor =
    mood === 'error'
      ? '#fbbf24'
      : mood === 'thinking'
        ? '#67e8f9'
        : '#6ee7b7';

  const rootAnim =
    mood === 'happy'
      ? 'ai-bot-happy-bounce'
      : mood === 'error'
        ? 'ai-bot-confused-shake'
        : mood === 'thinking'
          ? 'ai-bot-thinking-hover'
          : 'ai-bot-float';

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${rootAnim} ${className}`}
      style={{
        width: px,
        height: px,
        ['--ai-primary' as string]: primary,
        ['--ai-secondary' as string]: secondary,
      }}
      aria-hidden="true"
    >
      {/* Ambient soft neon halo */}
      <span
        className={`pointer-events-none absolute inset-[-3px] rounded-full blur-[7px] transition-colors duration-300 ${
          mood === 'thinking' ? 'ai-bot-aura-pulse' : 'opacity-55'
        }`}
        style={{
          background: `radial-gradient(circle, ${primary}88 0%, ${secondary}33 55%, transparent 78%)`,
        }}
      />

      {/* Rotating neon ring when thinking */}
      {mood === 'thinking' ? (
        <span
          className="pointer-events-none absolute inset-[-4px] rounded-full ai-bot-spin-ring"
          style={{
            border: '2px dashed rgba(56, 189, 248, 0.85)',
            borderTopColor: secondary,
            borderLeftColor: 'transparent',
            boxShadow: '0 0 12px rgba(56, 189, 248, 0.45)',
          }}
        />
      ) : null}

      {/* Happy green burst ring */}
      {mood === 'happy' ? (
        <span
          className="pointer-events-none absolute inset-[-3px] rounded-full ai-bot-happy-ring"
          style={{
            border: '2px solid rgba(52, 211, 153, 0.85)',
            boxShadow: '0 0 16px rgba(16, 185, 129, 0.65)',
          }}
        />
      ) : null}

      {/* Error warning ring */}
      {mood === 'error' ? (
        <span
          className="pointer-events-none absolute inset-[-3px] rounded-full"
          style={{
            border: '1.5px solid rgba(244, 63, 94, 0.72)',
            boxShadow: '0 0 14px rgba(244, 63, 94, 0.42)',
          }}
        />
      ) : null}

      <svg
        viewBox="0 0 80 80"
        width={px}
        height={px}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-[1] overflow-visible"
      >
        <defs>
          <linearGradient id={gradBodyId} x1="16" y1="14" x2="64" y2="68" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
            <stop offset="45%" stopColor="rgba(15,23,42,0.72)" />
            <stop offset="100%" stopColor={primary} stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id={gradVisorId} x1="20" y1="28" x2="60" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#07111e" />
            <stop offset="100%" stopColor="#0c1c2e" />
          </linearGradient>
          <radialGradient id={gradGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="45%" stopColor={eyeColor} />
            <stop offset="100%" stopColor={primary} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Antenna stem & glowing orb */}
        <line
          x1="40"
          y1="20"
          x2="40"
          y2="11"
          stroke={primary}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <circle
          cx="40"
          cy="8.5"
          r="5.5"
          fill={`url(#${gradGlowId})`}
          className="ai-bot-antenna-pulse"
        />
        <circle
          cx="40"
          cy="8.5"
          r="2.9"
          fill={mood === 'error' ? '#fda4af' : '#d1fae5'}
          stroke={primary}
          strokeWidth="1.2"
        />

        {/* Side ear pods */}
        <rect
          x="9"
          y="34"
          width="6.5"
          height="16"
          rx="3.2"
          fill="rgba(15,23,42,0.78)"
          stroke={primary}
          strokeWidth="1.6"
        />
        <rect
          x="64.5"
          y="34"
          width="6.5"
          height="16"
          rx="3.2"
          fill="rgba(15,23,42,0.78)"
          stroke={primary}
          strokeWidth="1.6"
        />

        {/* Subtle floating shadow beneath the robot */}
        <ellipse
          cx="40"
          cy="74"
          rx="14"
          ry="2.6"
          fill={primary}
          opacity="0.34"
          className="ai-bot-antenna-pulse"
        />

        {/* Cute floating side arms */}
        <path
          d="M23.5 58.5C19.5 59.8 18 62.5 19.2 65C20.1 66.8 22.8 66.6 24.4 64.5"
          fill={`url(#${gradBodyId})`}
          stroke={primary}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M56.5 58.5C60.5 59.8 62 62.5 60.8 65C59.9 66.8 57.2 66.6 55.6 64.5"
          fill={`url(#${gradBodyId})`}
          stroke={primary}
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Small floating glass body / shoulder base */}
        <path
          d="M26 59.5C26 55.8 30.5 54 40 54C49.5 54 54 55.8 54 59.5V65C54 68.5 48 70.5 40 70.5C32 70.5 26 68.5 26 65V59.5Z"
          fill={`url(#${gradBodyId})`}
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.5"
        />
        {/* Chest core glow */}
        <circle cx="40" cy="62.2" r="2.9" fill={eyeColor} className="ai-bot-antenna-pulse" />
        <circle cx="40" cy="62.2" r="1.2" fill="#ffffff" />

        {/* Main glass head shell */}
        <rect
          x="15"
          y="20"
          width="50"
          height="38"
          rx="16"
          fill={`url(#${gradBodyId})`}
          stroke={primary}
          strokeWidth="2"
        />
        {/* Top glass specular highlight */}
        <path
          d="M24 26C28 22.8 34 22.4 40 22.4C46 22.4 52 22.8 56 26"
          stroke="rgba(255,255,255,0.58)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Inner dark visor screen */}
        <rect
          x="21.5"
          y="28"
          width="37"
          height="22"
          rx="9.5"
          fill={`url(#${gradVisorId})`}
          stroke={primary}
          strokeOpacity="0.6"
          strokeWidth="1.3"
        />

        {/* Expressive Eyes & Mouth by mood */}
        {mood === 'idle' ? (
          <g className="ai-bot-blink">
            <rect x="28.5" y="34.5" width="7.2" height="8.5" rx="3.6" fill={eyeColor} />
            <rect x="44.3" y="34.5" width="7.2" height="8.5" rx="3.6" fill={eyeColor} />
            <circle cx="30.8" cy="36.8" r="1.4" fill="#ffffff" />
            <circle cx="46.6" cy="36.8" r="1.4" fill="#ffffff" />
            <path
              d="M36 45.2C37.6 46.8 42.4 46.8 44 45.2"
              stroke={eyeColor}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {mood === 'thinking' ? (
          <g>
            <g className="ai-bot-scan-eyes">
              <circle cx="32" cy="38" r="3.9" fill={eyeColor} />
              <circle cx="48" cy="38" r="3.9" fill={eyeColor} />
              <circle cx="33.1" cy="36.9" r="1.3" fill="#ffffff" />
              <circle cx="49.1" cy="36.9" r="1.3" fill="#ffffff" />
            </g>
            <line
              x1="35.5"
              y1="45.6"
              x2="44.5"
              y2="45.6"
              stroke={eyeColor}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="2 2.4"
            />
          </g>
        ) : null}

        {mood === 'happy' ? (
          <g>
            {/* Joyful arc / wink eyes */}
            <path
              d="M27.8 39.2C29.4 35 34.8 35 36.4 39.2"
              stroke={eyeColor}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M43.6 39.2C45.2 35 50.6 35 52.2 39.2"
              stroke={eyeColor}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {/* Cheeks */}
            <circle cx="26.8" cy="43.2" r="2" fill="#34d399" opacity="0.55" />
            <circle cx="53.2" cy="43.2" r="2" fill="#34d399" opacity="0.55" />
            {/* Big smile */}
            <path
              d="M34.5 43.8C36.8 47.4 43.2 47.4 45.5 43.8"
              stroke="#a7f3d0"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {mood === 'error' ? (
          <g>
            {/* Worried eyebrows */}
            <path
              d="M27.5 34.5L35 32.5"
              stroke="#fca5a5"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M52.5 34.5L45 32.5"
              stroke="#fca5a5"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Confused eyes */}
            <circle cx="32" cy="39" r="3.2" stroke={eyeColor} strokeWidth="2.1" />
            <circle cx="32" cy="39" r="1.2" fill="#fb7185" />
            <path
              d="M45.5 36.6L50.5 41.4M50.5 36.6L45.5 41.4"
              stroke={eyeColor}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Wavy uneasy mouth */}
            <path
              d="M34.5 46C36.3 44.3 38.2 44.3 40 45.8C41.8 47.3 43.7 47.3 45.5 45.4"
              stroke="#fda4af"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {/* Orbiting magnifying glass when thinking */}
        {mood === 'thinking' ? (
          <g className="ai-bot-lens-orbit">
            <circle
              cx="63"
              cy="21"
              r="5.6"
              fill="rgba(14,165,233,0.28)"
              stroke="#67e8f9"
              strokeWidth="2"
            />
            <line
              x1="67"
              y1="25"
              x2="71.5"
              y2="29.5"
              stroke="#67e8f9"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        ) : null}

        {/* Floating question mark when confused/error */}
        {mood === 'error' ? (
          <text
            x="62"
            y="22"
            fill="#fbbf24"
            fontSize="16"
            fontWeight="900"
            className="ai-bot-antenna-pulse"
          >
            ?
          </text>
        ) : null}

        {/* Sparkle stars when happy */}
        {mood === 'happy' ? (
          <g className="ai-bot-antenna-pulse">
            <path
              d="M65 16L66.4 19.6L70 21L66.4 22.4L65 26L63.6 22.4L60 21L63.6 19.6L65 16Z"
              fill="#6ee7b7"
            />
            <path
              d="M15 20L16 22.5L18.5 23.5L16 24.5L15 27L14 24.5L11.5 23.5L14 22.5L15 20Z"
              fill="#34d399"
            />
          </g>
        ) : null}
      </svg>
    </span>
  );
};
