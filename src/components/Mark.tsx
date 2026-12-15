/** The IleGuard symbol: a map pin whose head is a surveyed plot. Colours follow the theme. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M32 3C19.3 3 10 12.6 10 25c0 15.7 17.3 31.3 20.6 34.2a2.2 2.2 0 0 0 2.8 0C36.7 56.3 54 40.7 54 25 54 12.6 44.7 3 32 3Z" style={{ fill: "var(--acc)" }} />
      <rect x="21.5" y="14.5" width="21" height="21" rx="2" transform="rotate(-8 32 25)" fill="#fff" />
      <rect x="27" y="20" width="10" height="10" rx="1" transform="rotate(-8 32 25)" style={{ fill: "var(--acc)" }} />
    </svg>
  );
}
