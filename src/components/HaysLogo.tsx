import React from 'react';

interface HaysLogoProps {
  className?: string;
  width?: number;
  height?: number;
}

export const HaysLogo: React.FC<HaysLogoProps> = ({
  className = '',
  width = 40,
  height = 26,
}) => (
  <svg
    width={width}
    height={height}
    viewBox="0 0 65 42"
    role="img"
    aria-label="Hays+Sons"
    className={`shrink-0 ${className}`}
  >
    <rect width="14" height="42" fill="#dc2626" />
    <rect x="36" width="14" height="42" fill="currentColor" />
    <rect x="14" y="14" width="51" height="14" fill="currentColor" />
  </svg>
);
