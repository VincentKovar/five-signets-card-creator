interface HouseMarkProps {
  factionId: string;
  color: string;
  size?: number;
}

/**
 * Crisp geometric SVG signet emblem for each House or color identity.
 */
export function HouseMark({ factionId, color, size = 14 }: HouseMarkProps) {
  const id = factionId.toUpperCase();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {id === 'SOLIS' || id === 'WHITE' || id === 'AMBER' ? (
        <>
          <circle cx="8" cy="8" r="3.2" stroke={color} strokeWidth="1.5" />
          <path d="M8 1.5V3.5M8 12.5V14.5M1.5 8H3.5M12.5 8H14.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
        </>
      ) : id === 'LANTERN' || id === 'BLUE' || id === 'SAPPHIRE' ? (
        <polygon points="8,1.5 13,8 8,14.5 3,8" stroke={color} strokeWidth="1.5" />
      ) : id === 'VERDANT' || id === 'GREEN' || id === 'EMERALD' ? (
        <>
          <path d="M8 13.5V4.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
          <path d="M8 5C8 3 10.5 2 12.5 2.5C12.5 5 10.5 7 8 7" stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M8 8.5C8 6.5 5.5 5.5 3.5 6C3.5 8.5 5.5 10.5 8 10.5" stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
        </>
      ) : id === 'CAIRN' || id === 'BLACK' || id === 'AMETHYST' ? (
        <>
          <polygon points="8,2 13.5,12.5 2.5,12.5" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="8" cy="9.2" r="1.4" fill={color} />
        </>
      ) : id === 'ANVIL' || id === 'RED' || id === 'RUBY' ? (
        <path d="M3 4.5H13L11 8.5H5L3 4.5ZM5.5 8.5L4.5 13H11.5L10.5 8.5" stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
      ) : (
        <rect x="3" y="3" width="10" height="10" rx="2" stroke={color} strokeWidth="1.5" />
      )}
    </svg>
  );
}
