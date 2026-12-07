import React from "react";

interface RoleIconProps {
  role: string;
  className?: string;
}

/**
 * Autentyczne geometryczne piktogramy ról Summoner's Rift (Top, Jungle, Mid, Bot, Support, Fill)
 * rysowane w czystym wektorze SVG.
 */
export const RoleIcon: React.FC<RoleIconProps> = ({
  role,
  className = "w-3.5 h-3.5",
}) => {
  const norm = (role || "FILL").toUpperCase();

  if (norm === "TOP") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path d="M2.5 12.5V2.5H12.5L10.2 4.8H4.8V10.2L2.5 12.5Z" fill="currentColor" />
        <path d="M13.5 3.5V13.5H3.5L5.8 11.2H11.2V5.8L13.5 3.5Z" fill="currentColor" fillOpacity="0.22" />
        <rect x="6.6" y="6.6" width="2.8" height="2.8" fill="currentColor" fillOpacity="0.28" />
      </svg>
    );
  }

  if (norm === "BOTTOM" || norm === "ADC") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path d="M2.5 12.5V2.5H12.5L10.2 4.8H4.8V10.2L2.5 12.5Z" fill="currentColor" fillOpacity="0.22" />
        <path d="M13.5 3.5V13.5H3.5L5.8 11.2H11.2V5.8L13.5 3.5Z" fill="currentColor" />
        <rect x="6.6" y="6.6" width="2.8" height="2.8" fill="currentColor" fillOpacity="0.28" />
      </svg>
    );
  }

  if (norm === "MIDDLE" || norm === "MID") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path d="M2.5 9.5V2.5H9.5L7.5 4.5H4.5V7.5L2.5 9.5Z" fill="currentColor" fillOpacity="0.24" />
        <path d="M13.5 6.5V13.5H6.5L8.5 11.5H11.5V8.5L13.5 6.5Z" fill="currentColor" fillOpacity="0.24" />
        <path d="M12.2 2.5H13.5V3.8L3.8 13.5H2.5V12.2L12.2 2.5Z" fill="currentColor" />
      </svg>
    );
  }

  if (norm === "JUNGLE" || norm === "JNG") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path
          d="M8 2C6.4 4.5 5.8 7 6.8 10.6C5.1 9.4 4.1 7.6 3.5 5.2C2.6 8.3 3.7 11.5 6.6 13.5L8 14L9.4 13.5C12.3 11.5 13.4 8.3 12.5 5.2C11.9 7.6 10.9 9.4 9.2 10.6C10.2 7 9.6 4.5 8 2Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (norm === "UTILITY" || norm === "SUP" || norm === "SUPPORT") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
        <path d="M8 2.5L10.2 5.2L8 13.5L5.8 5.2L8 2.5Z" fill="currentColor" />
        <path d="M2 5L5.2 5.6L4.2 8.4L2 5ZM14 5L10.8 5.6L11.8 8.4L14 5Z" fill="currentColor" fillOpacity="0.65" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <polygon points="8,2 14,8 8,14 2,8" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </svg>
  );
};
