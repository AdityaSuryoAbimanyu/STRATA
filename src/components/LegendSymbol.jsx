// Simbol legenda sesuai geometri data: poligon, garis, atau titik
export default function LegendSymbol({
  type = "polygon",
  color,
  dashed = false,
}) {
  const dash = dashed ? "3 2.5" : undefined;
  return (
    <svg
      className="lg-sym"
      width="18"
      height="14"
      viewBox="0 0 18 14"
      aria-hidden="true"
    >
      {type === "line" && (
        <path
          d="M1 11C5 11 5 3 9 3s4 8 8 8"
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={dash}
        />
      )}
      {type === "point" && (
        <circle
          cx="9"
          cy="7"
          r="4.5"
          fill={color}
          stroke="#0b1210"
          strokeWidth="1.5"
        />
      )}
      {type !== "line" && type !== "point" && (
        <rect
          x="1.5"
          y="2"
          width="15"
          height="10"
          rx="2"
          fill={color}
          fillOpacity=".32"
          stroke={color}
          strokeWidth="1.5"
          strokeDasharray={dash}
        />
      )}
    </svg>
  );
}
