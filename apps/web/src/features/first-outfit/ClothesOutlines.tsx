const OUTLINES = [
  {
    viewBox: '24 26 252 250',
    path: 'M118 34C128 46 172 46 182 34L226 54L268 118L238 138L210 112V268H90V112L62 138L32 118L74 54Z',
  },
  {
    viewBox: '10 6 180 340',
    path: 'M66 14H80C82 46 118 46 120 14H134C134 44 140 62 152 78L140 150L180 336H20L60 150L48 78C60 62 66 44 66 14ZM60 150H140',
  },
  {
    viewBox: '70 18 160 262',
    path: 'M98 26H202L214 110L222 272H170L150 122L130 272H78L86 110Z',
  },
  {
    viewBox: '0 0 200 110',
    path: 'M14 24C30 34 52 32 64 18L112 54C140 64 182 62 188 88V98H14C8 74 10 46 14 24ZM12 82H188',
  },
];

export const ClothesOutlines = () => (
  <div className="grid h-full grid-cols-4 items-center gap-4" aria-hidden="true">
    {OUTLINES.map(({ viewBox, path }) => (
      <svg
        key={viewBox}
        viewBox={viewBox}
        className="h-32 w-full fill-tile stroke-muted-foreground lg:h-44"
        strokeWidth="1.5"
        strokeDasharray="6 5"
        strokeLinejoin="round"
      >
        <path d={path} vectorEffect="non-scaling-stroke" />
      </svg>
    ))}
  </div>
);
