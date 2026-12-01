export default function Logo({ size = 30, withText = true }) {
  return (
    <span className="flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
        <defs>
          <radialGradient id="lg-a" cx="30%" cy="25%" r="85%">
            <stop offset="0" stopColor="#ffc08f" />
            <stop offset=".45" stopColor="#ff6b1a" />
            <stop offset="1" stopColor="#c43c08" />
          </radialGradient>
        </defs>
        {/* speech bubble, tail bottom-left */}
        <path
          d="M20 3c9.4 0 17 6.6 17 15.2S29.4 33.4 20 33.4c-1.7 0-3.3-.2-4.9-.6L7 36.6l1.7-6.4C5.2 27.4 3 23 3 18.2 3 9.6 10.6 3 20 3Z"
          fill="url(#lg-a)"
        />
        <path d="M12.5 18.6l5 5 10-10.4" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {withText && (
        <span className="font-display text-[1.2rem] font-bold leading-none tracking-[-0.02em] text-ink">
          Sach<span className="font-medium text-accent">Check</span>
        </span>
      )}
    </span>
  );
}
