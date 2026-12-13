/** Crisp 1.5px stroke instrument icons — no emoji, no external icon bloat. */

interface IconProps {
  size?: number;
  className?: string;
}

export function HomeIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 9.5L10 3.5L17 9.5" />
      <path d="M5.5 8.5V16.5H14.5V8.5" />
    </svg>
  );
}

export function HostRadarIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="10" cy="10" r="7.5" />
      <circle cx="10" cy="10" r="4" opacity="0.6" />
      <circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none" />
      <path d="M10 10L15 5" />
    </svg>
  );
}

export function MonitorIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="2.5" y="3.5" width="15" height="10.5" rx="2" />
      <path d="M6.5 17H13.5" />
      <path d="M10 14V17" />
      <path d="M5 9.2H7.2L8.6 6.8L11.1 11.4L12.6 9.2H15" />
    </svg>
  );
}

export function PhoneSensorIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="5.5" y="2.5" width="9" height="15" rx="2" />
      <path d="M8.5 5H11.5" />
      <circle cx="10" cy="14.5" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Cube3DIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M10 2.5L16.5 6.25V13.75L10 17.5L3.5 13.75V6.25L10 2.5Z" />
      <path d="M10 10L16.5 6.25" />
      <path d="M10 10V17.5" />
      <path d="M10 10L3.5 6.25" />
    </svg>
  );
}

export function CommandIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M7.5 7.5V5.5A2 2 0 1 0 5.5 7.5H7.5ZM12.5 7.5H14.5A2 2 0 1 0 12.5 5.5V7.5ZM7.5 12.5H5.5A2 2 0 1 0 7.5 14.5V12.5ZM12.5 12.5V14.5A2 2 0 1 0 14.5 12.5H12.5ZM7.5 7.5H12.5V12.5H7.5V7.5Z" />
    </svg>
  );
}

export function WavePulseIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="5" cy="10" r="2" fill="currentColor" stroke="none" />
      <path d="M9.5 6.5A5 5 0 0 1 9.5 13.5" />
      <path d="M13 3.8A9 9 0 0 1 13 16.2" opacity="0.6" />
    </svg>
  );
}

export function QrIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="3" y="3" width="5" height="5" rx="1" />
      <rect x="12" y="3" width="5" height="5" rx="1" />
      <rect x="3" y="12" width="5" height="5" rx="1" />
      <path d="M12 12H14V14H12V12ZM16 12H17V17H12V16" />
    </svg>
  );
}

export function ArrowRightIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M4.5 10H15.5" />
      <path d="M11 5.5L15.5 10L11 14.5" />
    </svg>
  );
}

export function PlusIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M10 4.5V15.5M4.5 10H15.5" />
    </svg>
  );
}

export function CopyIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="7" y="7" width="9.5" height="9.5" rx="1.5" />
      <path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3H4.5A1.5 1.5 0 0 0 3 4.5V11.5A1.5 1.5 0 0 0 4.5 13H7" />
    </svg>
  );
}

export function CheckIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M4.5 10.5L8.2 14.2L15.8 6" />
    </svg>
  );
}

export function LiquidOrbsIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="7.5" cy="10" r="4.5" />
      <circle cx="12.5" cy="10" r="4.5" opacity="0.72" />
    </svg>
  );
}

export function DinoIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M8 4H14.5C15.6 4 16.5 4.9 16.5 6V8.5C16.5 9.6 15.6 10.5 14.5 10.5H12V16.5H9.5V13.5H7.5V16.5H5V11L3 10L4.5 8.5V6.5C4.5 5.1 6.1 4 8 4Z" />
      <circle cx="12.5" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function FactoryIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M2.5 17V9L7.5 12V9L12.5 12V4.5H16.5V17H2.5Z" />
      <path d="M6 17V14.5M10 17V14.5M14 17V14.5" />
    </svg>
  );
}

export function ShieldAlertIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M10 2.5L16.5 5.2V10C16.5 13.8 13.8 16.5 10 17.8C6.2 16.5 3.5 13.8 3.5 10V5.2L10 2.5Z" />
      <path d="M10 7V10.8" />
      <circle cx="10" cy="13.4" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function VolumeIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3.5 8H6.8L11 4.5V15.5L6.8 12H3.5V8Z" />
      <path d="M14 7.5A3.6 3.6 0 0 1 14 12.5" />
      <path d="M16.2 5.4A6.5 6.5 0 0 1 16.2 14.6" opacity="0.6" />
    </svg>
  );
}

export function VolumeMutedIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3.5 8H6.8L11 4.5V15.5L6.8 12H3.5V8Z" />
      <path d="M14 8L17.5 12M17.5 8L14 12" />
    </svg>
  );
}
