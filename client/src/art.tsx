import type { ReactNode } from 'react';
import type { SkinId, TrophyId } from '../../shared/config.ts';

export const YARN = ['#c81e3e', '#17694f', '#2563a8', '#e0692e', '#7b2f6e', '#d99a1c', '#1f8d94', '#e0607c'];

const R = '#c81e3e', D = '#1c2747', W = '#fff', Y = '#f2b632', B = '#2563a8', L = '#bfe1f5', O = '#e0692e';
const art: Record<TrophyId, ReactNode> = {
  mitten: <><path d="M20 44V22a11 11 0 0 1 22 0v8c2-4 10-4 10 2 0 7-6 12-10 14z" fill={R} /><path d="M20 30l5.500-5 5.500 5 5.500-5 5.500 5" stroke={W} strokeWidth="3" fill="none" /><rect x="17" y="44" width="28" height="11" rx="4" fill={W} stroke={D} strokeWidth="2" /></>,
  hat: <><circle cx="32" cy="14" r="8" fill={W} stroke={D} strokeWidth="2" /><path d="M12 44c0-15 8-24 20-24s20 9 20 24z" fill={B} /><path d="M15 34l6-5 6 5 5-5 5 5 6-5 6 5" stroke={W} strokeWidth="3" fill="none" /><rect x="9" y="42" width="46" height="12" rx="6" fill={R} /></>,
  skate: <><path d="M16 10h15v18c0 4 4 6 10 7 8 1 11 4 11 11H16z" fill={W} stroke={D} strokeWidth="2.500" /><path d="M31 15h-7M31 21h-7M31 27h-7" stroke={R} strokeWidth="3" /><path d="M20 46v7M45 46v7" stroke={D} strokeWidth="3" /><path d="M11 53h42c3 0 5-2 5-4" stroke={B} strokeWidth="4" fill="none" strokeLinecap="round" /></>,
  lantern: <><path d="M24 14a8 8 0 0 1 16 0" stroke={D} strokeWidth="3" fill="none" /><path d="M16 22l8-8h16l8 8z" fill={D} /><rect x="19" y="22" width="26" height="28" fill="#ffe59a" /><path d="M32 28c6 7 6 9 6 12a6 6 0 0 1-12 0c0-3 0-5 6-12z" fill={O} /><path d="M19 22v28M45 22v28" stroke={D} strokeWidth="3" /><rect x="15" y="49" width="34" height="7" rx="2" fill={D} /></>,
  snowman: <><circle cx="32" cy="44" r="15" fill={W} stroke={D} strokeWidth="2" /><circle cx="32" cy="22" r="11" fill={W} stroke={D} strokeWidth="2" /><path d="M22 30c6 4 14 4 20 0l2 5c-7 4-17 4-24 0z" fill={R} /><path d="M38 33l5 12-6 1-3-11z" fill={R} /><circle cx="28" cy="20" r="1.800" fill={D} /><circle cx="36" cy="20" r="1.800" fill={D} /><path d="M32 23l11 2-11 2z" fill={O} /><path d="M24 12h16M27 12V5h10v7" stroke={D} strokeWidth="3" fill={D} /></>,
  sled: <><path d="M10 28h36M16 36h32" stroke={R} strokeWidth="7" strokeLinecap="round" /><path d="M18 30v18M42 30v18" stroke={O} strokeWidth="4" /><path d="M8 49h42c7 0 9-7 5-11" stroke={D} strokeWidth="4" fill="none" strokeLinecap="round" /><path d="M46 28c6-3 10-9 10-16" stroke={Y} strokeWidth="2.500" fill="none" /></>,
  globe: <><circle cx="32" cy="27" r="20" fill={L} stroke={D} strokeWidth="2.500" /><path d="M14 35c8-5 28-5 36 0a20 20 0 0 1-36 0z" fill={W} /><path d="M32 12l9 13h-5l7 11H21l7-11h-5z" fill="#17694f" /><circle cx="19" cy="22" r="1.800" fill={W} /><circle cx="45" cy="20" r="1.800" fill={W} /><circle cx="25" cy="13" r="1.800" fill={W} /><path d="M17 45h30l5 12H12z" fill={R} /></>,
  comet: <><path d="M6 12c14 4 24 12 30 22M18 5c10 5 18 14 22 24M4 26c12 0 22 5 29 13" stroke={L} strokeWidth="5" strokeLinecap="round" fill="none" /><path d="M43 26l4.500 9.500 10.500 1.300-7.700 7.200 2 10.300-9.300-5-9.300 5 2-10.300-7.700-7.200 10.500-1.300z" fill={Y} stroke={D} strokeWidth="2.500" strokeLinejoin="round" /></>,
};
export const TrophyArt = ({ id, className }: { id: TrophyId; className?: string }) =>
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">{art[id]}</svg>;

// Узоры скинов поверх пряжи
export const Patterns = () => (
  <defs>
    <pattern id="stitch" width="9" height="8" patternUnits="userSpaceOnUse"><path d="M0 1l4.500 5L9 1" stroke="#000" strokeOpacity=".16" strokeWidth="2.200" fill="none" /></pattern>
    <pattern id="p-stripes" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="6" height="14" fill="#fff" fillOpacity=".8" /></pattern>
    <pattern id="p-nordic" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M10 2h4v4h-4zM6 6h4v4H6zM14 6h4v4h-4zM2 10h4v4H2zM18 10h4v4h-4zM10 10h4v4h-4zM6 14h4v4H6zM14 14h4v4h-4zM10 18h4v4h-4z" fill="#fff" fillOpacity=".85" /></pattern>
    <pattern id="p-snowfall" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M6 1v10M1.500 3.500l9 5M10.500 3.500l-9 5" stroke="#fff" strokeWidth="1.800" /><circle cx="17" cy="16" r="2.500" fill="#fff" /></pattern>
  </defs>
);
export const Swatch = ({ skin, color, className }: { skin: SkinId; color: string; className?: string }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <Patterns /><rect width="64" height="64" fill={color} />
    {skin !== 'none' && <rect width="64" height="64" fill={`url(#p-${skin})`} />}
    <rect width="64" height="64" fill="url(#stitch)" />
  </svg>
);
export const Flake = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`inline-block shrink-0 ${className}`} role="img" aria-label="снежков">
    <path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9 3.500l3 3 3-3M9 20.500l3-3 3 3M3 11l4-1-1-4M21 13l-4 1 1 4M21 11l-4-1 1-4M3 13l4 1-1 4" stroke="currentColor" strokeWidth="2.200" fill="none" strokeLinecap="round" />
  </svg>
);
