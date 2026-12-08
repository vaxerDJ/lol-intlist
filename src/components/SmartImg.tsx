import React, { useEffect, useState } from "react";

interface SmartImgProps {
  candidates: string[];
  alt?: string;
  className?: string;
  title?: string;
  loading?: "lazy" | "eager";
  hideOnFail?: boolean;
  draggable?: boolean;
}

export const SmartImg: React.FC<SmartImgProps> = ({
  candidates,
  alt = "",
  className = "",
  title,
  loading = "lazy",
  hideOnFail = false,
  draggable = false,
}) => {
  const sig = candidates.join("|");
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [sig]);

  if (idx >= candidates.length || !candidates[idx]) {
    if (hideOnFail) return null;
    return (
      <div
        aria-hidden="true"
        title={title}
        className={`${className} bg-[#18181C] border border-white/[0.07] shrink-0`}
      />
    );
  }

  return (
    <img
      src={candidates[idx]}
      alt={alt}
      title={title}
      loading={loading}
      draggable={draggable}
      onError={() => setIdx((prev) => prev + 1)}
      className={className}
    />
  );
};
