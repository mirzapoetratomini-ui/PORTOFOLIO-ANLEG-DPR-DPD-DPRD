import { useState } from 'react';
import { Landmark } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function SafeImage({ src, alt, className = '' }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#FDE7D9] via-[#FDF0E8] to-[#F8D8C4] text-[#52525B] p-6 text-center ${className}`}
      >
        <Landmark className="w-8 h-8 text-[#EC6523] mb-2" strokeWidth={1.6} />
        <span className="text-xs font-medium text-[#52525B] max-w-[200px] leading-snug">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
