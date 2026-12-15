import React from 'react';

/**
 * Animated 3D background scene for the liquid glass workspace.
 * Uses only theme colours (2-3 per page) and respects reduced-motion / Calm effect.
 */
export const Background3D: React.FC = () => {
  return (
    <div aria-hidden="true" className="bg-3d-scene">
      {/* Soft theme light orbs (liquid glass glow) */}
      <div className="ambient-orb-1 absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full blur-[125px]" />
      <div className="ambient-orb-2 absolute -bottom-28 -right-24 h-[460px] w-[460px] rounded-full blur-[135px]" />
      <div className="ambient-orb-1 absolute left-1/2 top-1/3 h-[280px] w-[280px] -translate-x-1/2 rounded-full opacity-40 blur-[140px]" />

      {/* Floating 3D rings */}
      <div className="bg-3d-ring left-[8%] top-[18%] h-[180px] w-[180px]" />
      <div className="bg-3d-ring bg-3d-ring-2 right-[10%] top-[26%] h-[240px] w-[240px]" />
      <div className="bg-3d-ring bottom-[12%] left-[22%] h-[130px] w-[130px]" />

      {/* Floating 3D glass cubes */}
      <div className="bg-3d-cube right-[16%] top-[10%]" />
      <div
        className="bg-3d-cube left-[12%] bottom-[22%] h-[34px] w-[34px]"
        style={{ animationDuration: '22s', animationDelay: '2s' }}
      />
      <div
        className="bg-3d-cube right-[28%] bottom-[16%] h-[26px] w-[26px]"
        style={{ animationDuration: '26s', animationDelay: '4s' }}
      />

      {/* Floating liquid glass orbs */}
      <div
        className="bg-3d-orb left-[42%] top-[8%] h-14 w-14"
        style={{ animationDelay: '1s' }}
      />
      <div
        className="bg-3d-orb right-[6%] bottom-[34%] h-20 w-20"
        style={{ animationDuration: '20s', animationDelay: '3s' }}
      />
      <div
        className="bg-3d-orb left-[6%] top-[52%] h-10 w-10"
        style={{ animationDuration: '14s', animationDelay: '0.5s' }}
      />
    </div>
  );
};
