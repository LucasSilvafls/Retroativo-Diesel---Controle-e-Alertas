'use client';

interface BrandLogoProps {
  className?: string;
  forceLight?: boolean;
}

export function BrandLogo({ className = 'h-[26px] w-auto', forceLight = false }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 198 36"
      fill="none"
      className={className}
      role="img"
      aria-label="Casagrande"
    >
      <path d="M8 6H34L26 18H2L8 6Z" fill="#247B43" />
      <path d="M2 20H16L24 32H11L2 20Z" fill="#82B536" />
      <path d="M18 32L35 6H48L31 32H18Z" fill="#A5C832" />
      <path d="M48 6L59 20H46L39 11L48 6Z" fill="#1D6B39" />
      <text
        x="66"
        y="25"
        className={
          forceLight
            ? 'fill-[#111614]'
            : 'fill-[#111614] dark:fill-[#f1f5f3] transition-colors duration-200'
        }
        fontFamily="var(--font-jakarta), system-ui, sans-serif"
        fontWeight="700"
        fontSize="18"
        letterSpacing="0.03em"
      >
        CASAGRANDE
      </text>
    </svg>
  );
}
