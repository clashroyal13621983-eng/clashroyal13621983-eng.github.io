import React from 'react';

/**
 * Fixed multi-layered ambient aurora backdrop rendered with GPU-lightweight
 * radial gradients so frosted glass panels visibly refract rich color and
 * depth across desktop, tablet, and mobile viewports without scroll jank.
 */
export const AmbientBackground: React.FC = () => (
  <div
    aria-hidden="true"
    className="ambient-backdrop fixed inset-0 -z-10 pointer-events-none overflow-hidden no-print"
  >
    {/* Large luminous aurora orbs for true optical glass refraction */}
    <div className="ambient-orb ambient-orb-1" />
    <div className="ambient-orb ambient-orb-2" />
    <div className="ambient-orb ambient-orb-3" />
    <div className="ambient-orb ambient-orb-4" />
    <div className="ambient-orb ambient-orb-5" />
    {/* Fine frosted optical grain overlay */}
    <div className="ambient-grain" />
  </div>
);
