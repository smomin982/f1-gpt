export function SectorPaths({ path, sectors, width = 8 }: {
  path: string
  sectors: { start: number, end: number, color: string }[]
  width?: number
}) {
  return <g fill="none" strokeWidth={width} strokeLinejoin="round">
    {sectors.map(({ start, end, color }) => (
      <path key={start} d={path} pathLength="100" stroke={color}
        strokeDasharray={`${end - start} 100`} strokeDashoffset={-start}/>
    ))}
  </g>
}
