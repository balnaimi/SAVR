import { useId } from 'react'

interface BrandMarkProps {
  size?: number
  className?: string
}

export function BrandMark({ size = 38, className }: BrandMarkProps) {
  const gradientId = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="8"
          y1="4"
          x2="58"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#1D7058" />
          <stop offset="1" stopColor="#092F25" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${gradientId})`} />
      <rect x="1" y="1" width="62" height="62" rx="16" stroke="#C9E4D8" strokeOpacity=".18" />
      <ellipse cx="29" cy="21" rx="15.5" ry="5" fill="#F5EDDB" />
      <path
        d="M13.5 29.2c0 2.8 6.9 5 15.5 5s15.5-2.2 15.5-5"
        stroke="#F5EDDB"
        strokeWidth="4.2"
        strokeLinecap="round"
        opacity=".75"
      />
      <path
        d="M13.5 37.2c0 2.8 6.9 5 15.5 5s15.5-2.2 15.5-5"
        stroke="#F5EDDB"
        strokeWidth="4.2"
        strokeLinecap="round"
        opacity=".4"
      />
      <circle cx="46.5" cy="44.5" r="10.5" fill="#E6AD4D" />
      <path
        d="m41.6 44.7 3.2 3.2 6.2-6.5"
        stroke="#0A3529"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

interface LogoProps {
  size?: number
  showTagline?: boolean
  tagline?: string
}

export function Logo({ size = 38, showTagline = false, tagline }: LogoProps) {
  return (
    <span className="logo">
      <BrandMark size={size} />
      <span className="logo-text">
        <span className="logo-word" dir="ltr">
          SAVR
        </span>
        {showTagline && tagline ? <span className="logo-tagline">{tagline}</span> : null}
      </span>
    </span>
  )
}
