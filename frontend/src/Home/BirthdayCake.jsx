/** A small birthday-cake graphic (inline SVG, no image file): the Birthdays card's header art. */
export default function BirthdayCake({ size = 40 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      {/* candle flames */}
      <path d="M14 9c-1.6 2-1.6 3.6 0 4.6 1.6-1 1.6-2.6 0-4.6Z" fill="#fab005" />
      <path d="M24 6c-1.8 2.3-1.8 4 0 5.2 1.8-1.2 1.8-2.9 0-5.2Z" fill="#fd7e14" />
      <path d="M34 9c-1.6 2-1.6 3.6 0 4.6 1.6-1 1.6-2.6 0-4.6Z" fill="#fab005" />
      {/* candles */}
      <rect x="12.8" y="14" width="2.4" height="8" rx="1" fill="#74c0fc" />
      <rect x="22.8" y="11.6" width="2.4" height="10.4" rx="1" fill="#f783ac" />
      <rect x="32.8" y="14" width="2.4" height="8" rx="1" fill="#8ce99a" />
      {/* top tier with icing drips */}
      <path d="M9 24a3 3 0 0 1 3-3h24a3 3 0 0 1 3 3v6H9Z" fill="#f06595" />
      <path d="M9 24a3 3 0 0 1 3-3h24a3 3 0 0 1 3 3v1.5c-1.6 0-1.6 2.5-3.2 2.5s-1.6-2.5-3.2-2.5-1.6 3-3.2 3-1.6-3-3.2-3-1.6 2.5-3.2 2.5-1.6-2.5-3.2-2.5-1.6 3-3.2 3-1.6-3-3.2-3Z" fill="#fff0f6" />
      {/* bottom tier */}
      <rect x="6" y="30" width="36" height="10" rx="2.5" fill="#e64980" />
      <path d="M6 33.5h36" stroke="#fcc2d7" strokeWidth="1.6" />
      <circle cx="13" cy="36.5" r="1.1" fill="#ffd43b" />
      <circle cx="21" cy="36.5" r="1.1" fill="#74c0fc" />
      <circle cx="29" cy="36.5" r="1.1" fill="#ffd43b" />
      <circle cx="37" cy="36.5" r="1.1" fill="#74c0fc" />
      {/* plate */}
      <rect x="3" y="40" width="42" height="3" rx="1.5" fill="#adb5bd" />
    </svg>
  );
}
