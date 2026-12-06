import React, { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import splashLogoUrl from '../assets/logo-splash.png';

export const SPLASH_INTRO_STORAGE_KEY = 'leaffuse_splash_intro_enabled';

export function loadSplashIntroEnabled(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(SPLASH_INTRO_STORAGE_KEY);
      if (saved === 'false' || saved === '0') return false;
      if (saved === 'true' || saved === '1') return true;
    }
  } catch {}
  return true;
}

export function saveSplashIntroEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SPLASH_INTRO_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {}
}

// Exact sequence requested:
// 1) flipping: pages turn really fast from 1st page to last page
// 2) slamming -> slammed: blank hardcover slams shut
// 3) lightning: lightning bolt strikes the bare cover FIRST
// 4) logo-slam: the bolt's fuse pulls/throws the LeafFuse logo straight down onto the cover
// 5) fadeout: smoothly launches into the app
type SplashPhase = 'flipping' | 'slamming' | 'slammed' | 'lightning' | 'logo-slam' | 'fadeout';

interface SplashIntroOverlayProps {
  logoSrc?: string;
  onComplete: () => void;
}

const RAPID_PAGES = Array.from({ length: 10 }, (_, idx) => ({
  id: idx,
  delayMs: idx * 55,
  pageNumber: idx === 0 ? 1 : idx === 9 ? 248 : Math.round(1 + (idx / 9) * 247),
  zIndex: 40 - idx,
}));

const ELECTRIC_SPARKS = [
  { x: '-84px', y: '-56px', delay: '0.02s', size: 6, color: '#38bdf8' },
  { x: '88px', y: '-50px', delay: '0.04s', size: 5, color: '#a3e635' },
  { x: '-102px', y: '18px', delay: '0.06s', size: 5, color: '#fde047' },
  { x: '104px', y: '24px', delay: '0.08s', size: 6, color: '#38bdf8' },
  { x: '-66px', y: '78px', delay: '0.07s', size: 4, color: '#4ade80' },
  { x: '72px', y: '80px', delay: '0.05s', size: 5, color: '#fde047' },
  { x: '-32px', y: '-90px', delay: '0.03s', size: 5, color: '#ffffff' },
  { x: '38px', y: '-86px', delay: '0.01s', size: 4, color: '#38bdf8' },
  { x: '-114px', y: '-14px', delay: '0.09s', size: 4, color: '#ffffff' },
  { x: '116px', y: '-10px', delay: '0.08s', size: 4, color: '#a3e635' },
];

export const SplashIntroOverlay: React.FC<SplashIntroOverlayProps> = ({
  logoSrc = splashLogoUrl,
  onComplete,
}) => {
  const [phase, setPhase] = useState<SplashPhase>('flipping');
  const [visiblePageCounter, setVisiblePageCounter] = useState(1);
  const completedRef = useRef(false);

  const finishNow = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    // Eagerly preload and decode the logo before the lightning & logo-slam phases fire
    try {
      const preload = new Image();
      preload.src = logoSrc;
      if (typeof preload.decode === 'function') {
        preload.decode().catch(() => {});
      }
    } catch {}

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setVisiblePageCounter(248);
      setPhase('logo-slam');
      const tReducedFade = window.setTimeout(() => setPhase('fadeout'), 650);
      const tReducedDone = window.setTimeout(() => finishNow(), 920);
      return () => {
        window.clearTimeout(tReducedFade);
        window.clearTimeout(tReducedDone);
      };
    }

    const startWallClock = Date.now();
    const startTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const flipDurationMs = 840;
    let rafId = 0;
    const tickCounter = (now: number) => {
      const progress = Math.min(1, (now - startTs) / flipDurationMs);
      const eased = 1 - Math.pow(1 - progress, 1.45);
      setVisiblePageCounter(Math.max(1, Math.round(1 + eased * 247)));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tickCounter);
      }
    };
    rafId = window.requestAnimationFrame(tickCounter);

    // Compact, high-energy ~2.82s brand intro:
    // 0.00s-0.86s: fast 1st->last page flip
    // 0.86s-1.16s: blank hardcover slams shut
    // 1.18s: lightning bolt strikes bare front cover
    // 1.44s: logo slams down onto cover + secondary bolt strikes logo & holds cleanly
    // 2.46s-2.82s: smooth dissolve into app
    const tSlam = window.setTimeout(() => setPhase('slamming'), 860);
    const tSlammed = window.setTimeout(() => setPhase('slammed'), 1160);
    const tLightning = window.setTimeout(() => setPhase('lightning'), 1180);
    const tLogoSlam = window.setTimeout(() => setPhase('logo-slam'), 1440);
    const tFade = window.setTimeout(() => setPhase('fadeout'), 2460);
    const tDone = window.setTimeout(() => finishNow(), 2820);

    // Wall-clock watchdog for iOS Low Power Mode / frame throttling in release builds
    const wallClockInterval = window.setInterval(() => {
      const elapsed = Date.now() - startWallClock;
      if (elapsed >= 2850) {
        finishNow();
      } else if (elapsed >= 2460) {
        setPhase((prev) => (prev === 'fadeout' ? prev : 'fadeout'));
      } else if (elapsed >= 1440) {
        setPhase((prev) => (prev === 'logo-slam' || prev === 'fadeout' ? prev : 'logo-slam'));
      }
    }, 180);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        finishNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(tSlam);
      window.clearTimeout(tSlammed);
      window.clearTimeout(tLightning);
      window.clearTimeout(tLogoSlam);
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
      window.clearInterval(wallClockInterval);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [logoSrc]);

  const isClosed =
    phase === 'slammed' ||
    phase === 'lightning' ||
    phase === 'logo-slam' ||
    phase === 'fadeout';
  const isClosingOrClosed = phase === 'slamming' || isClosed;
  const isLightningHit = phase === 'lightning' || phase === 'logo-slam' || phase === 'fadeout';
  const isLogoDropped = phase === 'logo-slam' || phase === 'fadeout';

  return (
    <div
      role="dialog"
      aria-label="LeafFuse PDF Pro Startup Intro"
      onClick={finishNow}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden select-none cursor-pointer transition-all duration-500 ${
        phase === 'fadeout' ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #0f2547 0%, #071226 52%, #030712 100%)',
      }}
    >
      {/* Ambient Electric Storm Backlight */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          background: isLightningHit
            ? 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.36) 0%, rgba(132,204,22,0.18) 36%, rgba(3,7,18,0) 72%)'
            : 'radial-gradient(circle at 50% 50%, rgba(37,99,235,0.22) 0%, rgba(3,7,18,0) 65%)',
        }}
      />

      {/* Full-Screen Sky Flash Right as Lightning Strikes the Cover */}
      {(phase === 'lightning' || phase === 'logo-slam') && (
        <div
          key={phase}
          className="lf-splash-sky-flash pointer-events-none absolute inset-0 z-40"
          style={{
            background:
              phase === 'lightning'
                ? 'radial-gradient(circle at 50% 34%, rgba(224,242,254,0.92) 0%, rgba(56,189,248,0.48) 38%, rgba(15,23,42,0) 75%)'
                : 'radial-gradient(circle at 50% 48%, rgba(163,230,53,0.42) 0%, rgba(56,189,248,0.25) 36%, rgba(15,23,42,0) 70%)',
          }}
        />
      )}

      {/* Discreet Skip Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          finishNow();
        }}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-50 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border border-white/15 text-xs font-semibold backdrop-blur-md transition-all cursor-pointer"
      >
        Skip Intro
      </button>

      {/* Main 3D Stage (shakes on book slam, lightning strike, AND logo fuse slam!) */}
      <div
        key={
          phase === 'slammed'
            ? 'shake-slam'
            : phase === 'lightning'
            ? 'shake-bolt'
            : phase === 'logo-slam'
            ? 'shake-logo'
            : 'stage-steady'
        }
        className={`relative flex flex-col items-center justify-center w-full max-w-xl px-4 ${
          phase === 'slammed' || phase === 'lightning' || phase === 'logo-slam'
            ? 'lf-splash-slam-shake'
            : ''
        }`}
      >
        {/* Impact Shockwave Ring (Book Slam + Lightning Strike + Logo Fuse Drop) */}
        {(phase === 'slammed' || phase === 'lightning' || phase === 'logo-slam') && (
          <div
            key={`ring-${phase}`}
            className="lf-splash-impact-ring pointer-events-none absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full border-2"
            style={{
              borderColor:
                phase === 'logo-slam'
                  ? 'rgba(163, 230, 53, 0.8)'
                  : 'rgba(56, 189, 248, 0.7)',
              boxShadow:
                phase === 'logo-slam'
                  ? '0 0 48px rgba(163, 230, 53, 0.55)'
                  : '0 0 40px rgba(56, 189, 248, 0.5)',
            }}
          />
        )}

        {/* 3D Book Perspective Container */}
        <div
          className="relative flex items-center justify-center"
          style={{ perspective: '1500px', height: '320px', width: '100%' }}
        >
          {/* Open-to-Closed Book Assembly */}
          <div
            className="relative transition-transform duration-500 ease-out"
            style={{
              width: '320px',
              height: '246px',
              transformStyle: 'preserve-3d',
              transform: isClosingOrClosed
                ? 'translateX(-80px) rotateX(4deg) scale(1.06)'
                : 'translateX(0px) rotateX(14deg) scale(0.96)',
            }}
          >
            {/* Soft Drop Shadow Beneath the Book */}
            <div
              className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 rounded-full blur-2xl transition-all duration-500"
              style={{
                width: isClosingOrClosed ? '210px' : '310px',
                height: '38px',
                background: isLightningHit
                  ? 'rgba(56, 189, 248, 0.55)'
                  : 'rgba(0, 0, 0, 0.72)',
                transform: isClosingOrClosed ? 'translateX(80px)' : 'translateX(0)',
              }}
            />

            {/* LEFT OPEN SIDE (Accumulating Turned Pages — Fades behind once cover slams shut) */}
            <div
              className={`absolute top-0 left-0 w-1/2 h-full rounded-l-xl border border-slate-700/80 transition-opacity duration-300 ${
                isClosed ? 'opacity-0' : 'opacity-100'
              }`}
              style={{
                background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                boxShadow: 'inset -8px 0 18px rgba(0,0,0,0.55)',
              }}
            >
              <div
                className="absolute inset-y-2 left-2.5 right-0 rounded-l-md overflow-hidden"
                style={{
                  background: 'linear-gradient(to right, #e2d9c8 0%, #f8f4ec 22%, #efe8da 100%)',
                  boxShadow: 'inset -10px 0 14px rgba(15,23,42,0.16)',
                }}
              >
                <div className="p-3.5 space-y-2 opacity-45">
                  <div className="h-2 w-16 rounded bg-slate-500/60" />
                  <div className="h-1.5 w-full rounded bg-slate-400/50" />
                  <div className="h-1.5 w-11/12 rounded bg-slate-400/50" />
                  <div className="h-1.5 w-5/6 rounded bg-slate-400/50" />
                  <div className="h-1.5 w-full rounded bg-slate-400/50" />
                  <div className="h-1.5 w-4/5 rounded bg-slate-400/50" />
                  <div className="h-1.5 w-11/12 rounded bg-slate-400/50" />
                  <div className="h-1.5 w-3/4 rounded bg-slate-400/50" />
                </div>
              </div>
            </div>

            {/* RIGHT OPEN SIDE (Base Stack + Back Hardcover Board) */}
            <div
              className="absolute top-0 right-0 w-1/2 h-full rounded-r-xl border border-blue-400/30"
              style={{
                background: 'linear-gradient(145deg, #0b1b3a 0%, #091326 100%)',
                boxShadow: isClosed
                  ? '10px 14px 30px rgba(0,0,0,0.72), 4px 0 0 #e2e8f0, 7px 0 0 #cbd5e1'
                  : 'inset 8px 0 16px rgba(0,0,0,0.45)',
              }}
            >
              <div
                className="absolute inset-y-2 left-0 right-2.5 rounded-r-md overflow-hidden"
                style={{
                  background: 'linear-gradient(to left, #dfd6c4 0%, #fbf8f1 24%, #f2ece0 100%)',
                  boxShadow: 'inset 10px 0 14px rgba(15,23,42,0.14)',
                }}
              >
                <div className="p-3.5 space-y-2 opacity-55">
                  <div className="flex justify-between items-center">
                    <div className="h-2 w-14 rounded bg-blue-600/50" />
                    <span className="text-[8px] font-mono font-bold text-slate-500">p. 248</span>
                  </div>
                  <div className="h-1.5 w-full rounded bg-slate-400/55" />
                  <div className="h-1.5 w-5/6 rounded bg-slate-400/55" />
                  <div className="h-1.5 w-11/12 rounded bg-slate-400/55" />
                  <div className="h-1.5 w-2/3 rounded bg-slate-400/55" />
                  <div className="pt-3 flex items-center justify-center">
                    <span className="text-[9px] font-bold tracking-widest uppercase text-slate-400">
                      — End —
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* RAPID TURNING PAGES (1st Page -> Last Page) */}
            {!isClosed &&
              RAPID_PAGES.map((pg) => (
                <div
                  key={pg.id}
                  className="lf-splash-page-flip absolute top-2 right-2.5 h-[calc(100%-16px)] w-[calc(50%-10px)] rounded-r-md border border-amber-900/15"
                  style={{
                    zIndex: pg.zIndex,
                    animationDelay: `${pg.delayMs}ms`,
                    background:
                      'linear-gradient(to left, #ede5d5 0%, #fffdf8 20%, #f7f1e3 85%, #dcd3c1 100%)',
                    boxShadow: '-3px 0 10px rgba(15, 23, 42, 0.22)',
                  }}
                >
                  <div className="p-3 space-y-1.5 opacity-60">
                    <div className="flex items-center justify-between">
                      <div className="h-1.5 w-12 rounded bg-blue-500/45" />
                      <span className="text-[8px] font-mono font-bold text-slate-500">
                        {pg.pageNumber}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-slate-400/45" />
                    <div className="h-1.5 w-11/12 rounded bg-slate-400/45" />
                    <div className="h-1.5 w-5/6 rounded bg-slate-400/45" />
                    <div className="h-1.5 w-full rounded bg-slate-400/45" />
                    <div className="h-1.5 w-4/5 rounded bg-slate-400/45" />
                    <div className="h-1.5 w-10/12 rounded bg-slate-400/45" />
                    <div className="h-1.5 w-3/4 rounded bg-slate-400/45" />
                  </div>
                </div>
              ))}

            {/* FRONT HARDCOVER (Slams shut BLANK first -> Lightning Bolt hits cover -> Fuse pulls Logo straight down onto it!) */}
            {isClosingOrClosed && (
              <div
                className={`absolute top-0 right-0 w-[190px] sm:w-[205px] h-full rounded-r-2xl rounded-l-[5px] border-2 overflow-visible flex flex-col items-center justify-center p-3 ${
                  phase === 'slamming' ? 'lf-splash-cover-slam' : ''
                }`}
                style={{
                  zIndex: 60,
                  left: '50%',
                  background:
                    'linear-gradient(155deg, #0d2247 0%, #0a1630 55%, #060d1f 100%)',
                  borderColor: isLightningHit ? '#38bdf8' : 'rgba(96, 165, 250, 0.45)',
                  boxShadow: isLightningHit
                    ? '0 0 42px rgba(56, 189, 248, 0.78), inset 8px 0 18px rgba(56, 189, 248, 0.28), 5px 0 0 #e2e8f0, 8px 0 0 #cbd5e1'
                    : '0 18px 36px rgba(0, 0, 0, 0.75), inset 10px 0 16px rgba(255, 255, 255, 0.08), 5px 0 0 #e2e8f0, 8px 0 0 #cbd5e1',
                }}
              >
                {/* Book Spine Crease Highlight on Left Edge */}
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-3.5 rounded-l-[4px]"
                  style={{
                    background:
                      'linear-gradient(to right, rgba(255,255,255,0.22), rgba(15,23,42,0.6) 45%, rgba(255,255,255,0.08) 75%, transparent)',
                  }}
                />
                {/* Embossed Foil Border on Bare Cover */}
                <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-sky-300/25" />

                {/* Electric Fusion Crater Glow Right When the Bolt Hits the Cover */}
                {(phase === 'lightning' || phase === 'logo-slam') && (
                  <div
                    className="lf-splash-fuse-glow pointer-events-none absolute z-10 w-28 h-28 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(56,189,248,0.8) 38%, rgba(163,230,53,0.45) 68%, transparent 100%)',
                    }}
                  />
                )}

                {/* LOGO THROWN / DRAWN STRAIGHT DOWN ONTO THE COVER BY THE LIGHTNING FUSE */}
                {isLogoDropped && (
                  <div
                    className="relative z-30 flex items-center justify-center"
                    style={{ transform: 'translateZ(12px)' }}
                  >
                    <img
                      src={logoSrc}
                      alt="LeafFuse PDF Pro"
                      loading="eager"
                      decoding="sync"
                      className="lf-splash-logo-fuse-slam w-36 h-36 sm:w-40 sm:h-40 object-contain rounded-2xl"
                    />

                    {/* Electric Sparks Bursting Outward as the Logo Slams Into the Cover */}
                    {phase === 'logo-slam' && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        {ELECTRIC_SPARKS.map((sp, idx) => (
                          <span
                            key={idx}
                            className="lf-splash-spark absolute rounded-full"
                            style={
                              {
                                width: `${sp.size}px`,
                                height: `${sp.size}px`,
                                backgroundColor: sp.color,
                                boxShadow: `0 0 10px ${sp.color}, 0 0 18px #ffffff`,
                                animationDelay: sp.delay,
                                '--spark-x': sp.x,
                                '--spark-y': sp.y,
                              } as React.CSSProperties
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Center Spine Seam During Page Flipping */}
            {!isClosed && (
              <div
                className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-2 h-full z-50"
                style={{
                  background:
                    'linear-gradient(to right, rgba(0,0,0,0.4), rgba(255,255,255,0.18), rgba(0,0,0,0.45))',
                }}
              />
            )}
          </div>

          {/* HIGH-VOLTAGE LIGHTNING BOLT STRIKES THE COVER FIRST & THEN STRIKES THE LOGO AS IT SLAMS DOWN */}
          {(phase === 'lightning' || phase === 'logo-slam') && (
            <svg
              key={`bolt-${phase}`}
              viewBox="0 0 360 380"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[340px] sm:w-[400px] h-[360px] z-[70] overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <filter id="lfBoltGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="5" result="blur1" />
                  <feGaussianBlur stdDeviation="12" result="blur2" />
                  <feMerge>
                    <feMergeNode in="blur2" />
                    <feMergeNode in="blur1" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Outer Cyan Electric Glow Bolt */}
              <path
                d="M 205 -20 L 170 62 L 210 74 L 154 152 L 194 166 L 178 232"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="13"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#lfBoltGlow)"
                className="lf-splash-bolt-main"
              />
              {/* Bright White-Gold Core Bolt Hitting Center of Cover */}
              <path
                d="M 205 -20 L 170 62 L 210 74 L 154 152 L 194 166 L 178 232"
                fill="none"
                stroke="#ffffff"
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="lf-splash-bolt-main"
              />
              {/* Left Electric Fork */}
              <path
                d="M 170 62 L 122 106 L 136 122 L 104 164"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#lfBoltGlow)"
                className="lf-splash-bolt-main"
                style={{ animationDelay: '0.04s' }}
              />
              {/* Right Electric Fork (LeafFuse Lime-Green Arc) */}
              <path
                d="M 210 74 L 252 126 L 234 142 L 266 184"
                fill="none"
                stroke="#a3e635"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#lfBoltGlow)"
                className="lf-splash-bolt-main"
                style={{ animationDelay: '0.06s' }}
              />
              {/* Contact Impact Starburst on the Cover */}
              <circle
                cx="178"
                cy="232"
                r="28"
                fill="rgba(224,242,254,0.92)"
                filter="url(#lfBoltGlow)"
                className="lf-splash-sky-flash"
              />
            </svg>
          )}
        </div>

        {/* Status / Brand Tagline Beneath the Book */}
        <div className="mt-5 text-center space-y-1.5 min-h-[58px]">
          {phase === 'flipping' ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/15 text-sky-200 text-xs font-mono font-bold tracking-wide">
              <span>Page {visiblePageCounter} / 248</span>
            </div>
          ) : isLogoDropped ? (
            <div className="transition-all duration-300">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center justify-center gap-2">
                <span>LeafFuse</span>
                <span className="bg-gradient-to-r from-sky-400 to-lime-400 bg-clip-text text-transparent">
                  PDF Pro
                </span>
                <Zap className="w-5 h-5 text-amber-300 fill-amber-300 animate-pulse" />
              </h1>
              <p className="text-xs font-semibold tracking-wider uppercase text-sky-200/80 mt-0.5">
                Offline Studio • Reader • Scanner • Converter
              </p>
            </div>
          ) : (
            <div className="h-[58px]" />
          )}
        </div>
      </div>
    </div>
  );
};
