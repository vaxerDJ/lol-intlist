import React from "react";

export const BrandLogo: React.FC<{ className?: string }> = ({
  className = "w-6 h-6",
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <rect
      x="1"
      y="1"
      width="30"
      height="30"
      rx="7.5"
      fill="#111114"
      stroke="rgba(255,255,255,0.12)"
      strokeWidth="1.25"
    />
    <polygon points="13.8,8.5 22.8,8.5 18.9,14.8 9.9,14.8" fill="#FAFAFA" />
    <polygon points="13.1,17.2 22.1,17.2 18.2,23.5 9.2,23.5" fill="#A1A1AA" />
  </svg>
);
