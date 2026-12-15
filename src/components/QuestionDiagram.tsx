import React from 'react';
import { QuestionDiagramSpec } from '../types/study';

interface QuestionDiagramProps {
  spec?: QuestionDiagramSpec;
  className?: string;
}

export const QuestionDiagram: React.FC<QuestionDiagramProps> = ({
  spec,
  className = '',
}) => {
  if (!spec) return null;

  if (spec.kind === 'stats_table') {
    return (
      <div
        className={`my-3 overflow-x-auto rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/70 p-3 dark:border-[#DCD3C4]/18 dark:bg-[#0D0C0B]/80 ${className}`}
      >
        <table className="w-full min-w-[300px] border-collapse text-center font-mono text-xs tabular-nums">
          <thead>
            <tr className="border-b border-[#1E1C19]/15 dark:border-[#DCD3C4]/18">
              {spec.headers.map((h, i) => (
                <th
                  key={i}
                  className="px-2.5 py-1.5 font-semibold text-[#181715] dark:text-[#F5F1EA]"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="border-b border-[#1E1C19]/8 last:border-none dark:border-[#DCD3C4]/10"
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className={`px-2.5 py-1.5 ${
                      cIdx === 0
                        ? 'font-semibold text-[#4B453B] dark:text-[#DCD3C4]'
                        : 'text-[#181715] dark:text-[#EDE8DF]'
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <figure
      className={`my-3 flex flex-col items-center rounded-xl border border-[#1E1C19]/14 bg-[#FAF8F4]/72 px-3 py-3 text-[#181715] dark:border-[#DCD3C4]/16 dark:bg-[#0E0D0C]/80 dark:text-[#F4F0E8] ${className}`}
    >
      {spec.kind === 'triangle_bpt' && (
        <>
          <svg
            viewBox="0 0 320 210"
            className="h-44 w-full max-w-[300px]"
            role="img"
            aria-label="Triangle similarity and Basic Proportionality Theorem diagram"
          >
            {/* Outer Triangle */}
            <polygon
              points="160,24 44,182 276,182"
              fill="currentColor"
              fillOpacity="0.04"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Parallel Line DE */}
            <line
              x1="104"
              y1="100"
              x2="216"
              y2="100"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="0"
            />
            {/* Vertex labels */}
            <text x="160" y="16" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">
              {spec.labels.top || 'A'}
            </text>
            <text x="32" y="190" textAnchor="end" fontSize="13" fontWeight="700" fill="currentColor">
              {spec.labels.left || 'B'}
            </text>
            <text x="288" y="190" textAnchor="start" fontSize="13" fontWeight="700" fill="currentColor">
              {spec.labels.right || 'C'}
            </text>
            <text x="90" y="98" textAnchor="end" fontSize="12" fontWeight="700" fill="currentColor">
              {spec.labels.d || 'D'}
            </text>
            <text x="230" y="98" textAnchor="start" fontSize="12" fontWeight="700" fill="currentColor">
              {spec.labels.e || 'E'}
            </text>
            {/* Segment lengths */}
            {spec.labels.ad && (
              <text x="118" y="58" textAnchor="end" fontSize="11" fill="currentColor" opacity="0.88">
                {spec.labels.ad}
              </text>
            )}
            {spec.labels.db && (
              <text x="64" y="144" textAnchor="end" fontSize="11" fill="currentColor" opacity="0.88">
                {spec.labels.db}
              </text>
            )}
            {spec.labels.ae && (
              <text x="202" y="58" textAnchor="start" fontSize="11" fill="currentColor" opacity="0.88">
                {spec.labels.ae}
              </text>
            )}
            {spec.labels.ec && (
              <text x="256" y="144" textAnchor="start" fontSize="11" fill="currentColor" opacity="0.88">
                {spec.labels.ec}
              </text>
            )}
            {spec.labels.de && (
              <text x="160" y="94" textAnchor="middle" fontSize="11" fill="currentColor" opacity="0.88">
                {spec.labels.de}
              </text>
            )}
            {spec.labels.bc && (
              <text x="160" y="198" textAnchor="middle" fontSize="11" fill="currentColor" opacity="0.88">
                {spec.labels.bc}
              </text>
            )}
          </svg>
          {spec.note && (
            <figcaption className="mt-1 font-mono text-[11px] opacity-75">
              {spec.note}
            </figcaption>
          )}
        </>
      )}

      {spec.kind === 'right_triangle_trig' && (
        <>
          <svg
            viewBox="0 0 340 205"
            className="h-44 w-full max-w-[320px]"
            role="img"
            aria-label="Right triangle trigonometry and elevation diagram"
          >
            {/* Ground */}
            <line x1="24" y1="168" x2="310" y2="168" stroke="currentColor" strokeWidth="1.8" />
            {/* Vertical Tower */}
            <line x1="274" y1="30" x2="274" y2="168" stroke="currentColor" strokeWidth="2.6" />
            {/* Right Angle Marker */}
            <polyline
              points="262,168 262,156 274,156"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            {/* Hypotenuse 1 (farther) */}
            <line x1="48" y1="168" x2="274" y2="30" stroke="currentColor" strokeWidth="1.8" />
            {/* Optional second angle line */}
            {spec.labels.angle2 && (
              <line
                x1="168"
                y1="168"
                x2="274"
                y2="30"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeDasharray="4 3"
              />
            )}
            {/* Angle arcs */}
            <path d="M 80 168 A 32 32 0 0 0 75 151" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <text x="86" y="159" fontSize="11" fontWeight="600" fill="currentColor">
              {spec.labels.angle1 || 'θ'}
            </text>
            {spec.labels.angle2 && (
              <>
                <path d="M 192 168 A 24 24 0 0 0 185 150" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <text x="196" y="159" fontSize="11" fontWeight="600" fill="currentColor">
                  {spec.labels.angle2}
                </text>
              </>
            )}
            {spec.labels.height && (
              <text x="282" y="102" fontSize="12" fontWeight="600" fill="currentColor">
                {spec.labels.height}
              </text>
            )}
            {spec.labels.base && (
              <text x="160" y="186" textAnchor="middle" fontSize="11" fill="currentColor">
                {spec.labels.base}
              </text>
            )}
            {spec.labels.stepDist && (
              <text x="108" y="186" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">
                {spec.labels.stepDist}
              </text>
            )}
            {spec.labels.hyp && (
              <text x="148" y="88" textAnchor="end" fontSize="11" fill="currentColor">
                {spec.labels.hyp}
              </text>
            )}
          </svg>
          {spec.labels.caption && (
            <figcaption className="mt-1 font-mono text-[11px] opacity-75">
              {spec.labels.caption}
            </figcaption>
          )}
        </>
      )}

      {spec.kind === 'circle_tangents' && (
        <svg
          viewBox="0 0 320 210"
          className="h-44 w-full max-w-[300px]"
          role="img"
          aria-label="Circle and tangents geometry diagram"
        >
          {spec.variant === 'concentric_chord' ? (
            <>
              <circle cx="160" cy="105" r="76" fill="currentColor" fillOpacity="0.03" stroke="currentColor" strokeWidth="2" />
              <circle cx="160" cy="105" r="44" fill="currentColor" fillOpacity="0.05" stroke="currentColor" strokeWidth="1.8" />
              <line x1="98" y1="149" x2="222" y2="149" stroke="currentColor" strokeWidth="2.2" />
              <line x1="160" y1="105" x2="160" y2="149" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 3" />
              <line x1="160" y1="105" x2="222" y2="149" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="160" cy="105" r="3" fill="currentColor" />
              <text x="160" y="95" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">O</text>
              <text x="152" y="130" textAnchor="end" fontSize="11" fill="currentColor">{spec.labels.rSmall || 'r'}</text>
              <text x="196" y="122" textAnchor="start" fontSize="11" fill="currentColor">{spec.labels.rLarge || 'R'}</text>
              <text x="160" y="166" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">
                {spec.labels.chord || 'Chord AB'}
              </text>
            </>
          ) : spec.variant === 'quad_circumscribed' ? (
            <>
              <circle cx="160" cy="105" r="56" fill="currentColor" fillOpacity="0.04" stroke="currentColor" strokeWidth="1.8" />
              <polygon
                points="78,48 250,48 274,162 56,162"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <circle cx="160" cy="105" r="2.8" fill="currentColor" />
              <text x="70" y="42" textAnchor="end" fontSize="12" fontWeight="700" fill="currentColor">A</text>
              <text x="256" y="42" textAnchor="start" fontSize="12" fontWeight="700" fill="currentColor">B</text>
              <text x="282" y="170" textAnchor="start" fontSize="12" fontWeight="700" fill="currentColor">C</text>
              <text x="48" y="170" textAnchor="end" fontSize="12" fontWeight="700" fill="currentColor">D</text>
              {spec.labels.ab && <text x="164" y="40" textAnchor="middle" fontSize="11" fill="currentColor">{spec.labels.ab}</text>}
              {spec.labels.bc && <text x="272" y="106" textAnchor="start" fontSize="11" fill="currentColor">{spec.labels.bc}</text>}
              {spec.labels.cd && <text x="164" y="178" textAnchor="middle" fontSize="11" fill="currentColor">{spec.labels.cd}</text>}
              {spec.labels.da && <text x="54" y="106" textAnchor="end" fontSize="11" fill="currentColor">{spec.labels.da}</text>}
            </>
          ) : spec.variant === 'diameter_tangents' ? (
            <>
              <circle cx="160" cy="105" r="62" fill="currentColor" fillOpacity="0.04" stroke="currentColor" strokeWidth="2" />
              <line x1="160" y1="43" x2="160" y2="167" stroke="currentColor" strokeWidth="2" />
              <line x1="68" y1="43" x2="252" y2="43" stroke="currentColor" strokeWidth="2" />
              <line x1="68" y1="167" x2="252" y2="167" stroke="currentColor" strokeWidth="2" />
              <circle cx="160" cy="105" r="3" fill="currentColor" />
              <text x="170" y="109" fontSize="12" fontWeight="700" fill="currentColor">O</text>
              <text x="160" y="34" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">{spec.labels.p1 || 'A'}</text>
              <text x="160" y="184" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">{spec.labels.p2 || 'B'}</text>
              <text x="58" y="47" textAnchor="end" fontSize="11" fill="currentColor">{spec.labels.t1 || 'X–Y'}</text>
              <text x="58" y="171" textAnchor="end" fontSize="11" fill="currentColor">{spec.labels.t2 || 'P–Q'}</text>
            </>
          ) : (
            <>
              <circle cx="114" cy="105" r="62" fill="currentColor" fillOpacity="0.04" stroke="currentColor" strokeWidth="2" />
              <circle cx="114" cy="105" r="3" fill="currentColor" />
              <line x1="274" y1="105" x2="146" y2="51" stroke="currentColor" strokeWidth="2.2" />
              <line x1="274" y1="105" x2="146" y2="159" stroke="currentColor" strokeWidth="2.2" />
              <line x1="114" y1="105" x2="146" y2="51" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
              <line x1="114" y1="105" x2="146" y2="159" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
              <line x1="114" y1="105" x2="274" y2="105" stroke="currentColor" strokeWidth="1.3" strokeDasharray="4 4" />
              <text x="102" y="109" textAnchor="end" fontSize="12" fontWeight="700" fill="currentColor">O</text>
              <text x="148" y="42" fontSize="12" fontWeight="700" fill="currentColor">P</text>
              <text x="148" y="176" fontSize="12" fontWeight="700" fill="currentColor">Q</text>
              <text x="282" y="109" fontSize="12" fontWeight="700" fill="currentColor">{spec.labels.ext || 'T'}</text>
              {spec.labels.angle && (
                <text x="242" y="100" textAnchor="end" fontSize="11" fontWeight="600" fill="currentColor">
                  {spec.labels.angle}
                </text>
              )}
              {spec.labels.radius && (
                <text x="126" y="75" textAnchor="end" fontSize="11" fill="currentColor">
                  {spec.labels.radius}
                </text>
              )}
              {spec.labels.tangent && (
                <text x="218" y="68" textAnchor="start" fontSize="11" fill="currentColor">
                  {spec.labels.tangent}
                </text>
              )}
            </>
          )}
        </svg>
      )}

      {spec.kind === 'sector_shaded' && (
        <>
          <svg
            viewBox="0 0 300 200"
            className="h-44 w-full max-w-[290px]"
            role="img"
            aria-label="Sector and segment area diagram"
          >
            {spec.variant === 'triangle_sector_overlap' ? (
              <>
                <circle cx="150" cy="70" r="46" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" />
                <polygon
                  points="150,70 86,176 214,176"
                  fill="currentColor"
                  fillOpacity="0.12"
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
                <text x="150" y="18" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">O</text>
                <text x="76" y="184" textAnchor="end" fontSize="12" fontWeight="700" fill="currentColor">A</text>
                <text x="224" y="184" textAnchor="start" fontSize="12" fontWeight="700" fill="currentColor">B</text>
                <text x="150" y="192" textAnchor="middle" fontSize="11" fill="currentColor">
                  r = {spec.radius}{spec.side ? ` · side = ${spec.side}` : ''}
                </text>
              </>
            ) : (
              <>
                <circle cx="150" cy="115" r="72" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" opacity="0.45" />
                <path
                  d="M 150 115 L 106 58 A 72 72 0 0 1 194 58 Z"
                  fill="currentColor"
                  fillOpacity={spec.variant === 'sector' ? '0.16' : '0.04'}
                  stroke="currentColor"
                  strokeWidth="2.2"
                />
                {spec.variant === 'segment' && (
                  <path
                    d="M 106 58 A 72 72 0 0 1 194 58 Z"
                    fill="currentColor"
                    fillOpacity="0.22"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                )}
                <circle cx="150" cy="115" r="3" fill="currentColor" />
                <text x="150" y="132" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">O ({spec.angleDeg})</text>
                <text x="115" y="96" textAnchor="end" fontSize="11" fontWeight="600" fill="currentColor">r = {spec.radius}</text>
              </>
            )}
          </svg>
          {spec.caption && (
            <figcaption className="mt-1 font-mono text-[11px] opacity-75">
              {spec.caption}
            </figcaption>
          )}
        </>
      )}

      {spec.kind === 'composite_solid' && (
        <svg
          viewBox="0 0 320 215"
          className="h-44 w-full max-w-[300px]"
          role="img"
          aria-label="Composite 3D solid mensuration diagram"
        >
          {spec.variant === 'cylinder_cone' && (
            <>
              <polygon points="104,88 160,26 216,88" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="2" />
              <rect x="104" y="88" width="112" height="92" fill="currentColor" fillOpacity="0.06" stroke="currentColor" strokeWidth="2" />
              <ellipse cx="160" cy="88" rx="56" ry="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
              <ellipse cx="160" cy="180" rx="56" ry="12" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="2" />
              <line x1="160" y1="26" x2="160" y2="88" stroke="currentColor" strokeWidth="1.3" strokeDasharray="3 3" />
              {spec.dims.l && <text x="198" y="54" fontSize="11" fill="currentColor">l = {spec.dims.l}</text>}
              {spec.dims.hCyl && <text x="226" y="138" fontSize="11" fill="currentColor">h = {spec.dims.hCyl}</text>}
              {spec.dims.r && <text x="160" y="205" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">r = {spec.dims.r}</text>}
            </>
          )}
          {spec.variant === 'hemisphere_cone' && (
            <>
              <polygon points="104,116 160,26 216,116" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="2" />
              <path d="M 104 116 A 56 56 0 0 0 216 116" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2.2" />
              <ellipse cx="160" cy="116" rx="56" ry="11" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" />
              <line x1="160" y1="26" x2="160" y2="116" stroke="currentColor" strokeWidth="1.3" strokeDasharray="3 3" />
              {spec.dims.hTotal && <text x="226" y="102" fontSize="11" fill="currentColor">H = {spec.dims.hTotal}</text>}
              {spec.dims.r && <text x="160" y="192" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">r = {spec.dims.r}</text>}
            </>
          )}
          {spec.variant === 'cylinder_hemispheres' && (
            <>
              <rect x="82" y="64" width="156" height="82" fill="currentColor" fillOpacity="0.06" stroke="currentColor" strokeWidth="2" />
              <path d="M 82 64 A 41 41 0 0 0 82 146" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2" />
              <path d="M 238 64 A 41 41 0 0 1 238 146" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2" />
              <text x="160" y="175" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">
                L = {spec.dims.length || '-'} · d = {spec.dims.diameter || '-'}
              </text>
            </>
          )}
          {spec.variant === 'cube_hemisphere' && (
            <>
              <rect x="104" y="84" width="112" height="96" fill="currentColor" fillOpacity="0.06" stroke="currentColor" strokeWidth="2" />
              <path d="M 114 84 A 46 46 0 0 1 206 84" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2" />
              <text x="160" y="200" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">
                side = {spec.dims.side || '-'}
              </text>
            </>
          )}
        </svg>
      )}

      {spec.kind === 'coordinate_grid' && (
        <>
          <svg
            viewBox="0 0 300 200"
            className="h-44 w-full max-w-[290px]"
            role="img"
            aria-label="Coordinate plane plot"
          >
            {/* Axes */}
            <line x1="20" y1="105" x2="280" y2="105" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
            <line x1="150" y1="15" x2="150" y2="190" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
            <text x="274" y="99" fontSize="10" fill="currentColor" opacity="0.7">X</text>
            <text x="156" y="22" fontSize="10" fill="currentColor" opacity="0.7">Y</text>
            {spec.connect && spec.points.length >= 2 && (
              <polyline
                points={spec.points
                  .map((pt) => `${150 + pt.x * 12},${105 - pt.y * 12}`)
                  .join(' ')}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
            )}
            {spec.points.map((pt, idx) => {
              const cx = Math.max(26, Math.min(274, 150 + pt.x * 12));
              const cy = Math.max(24, Math.min(182, 105 - pt.y * 12));
              return (
                <g key={idx}>
                  <circle cx={cx} cy={cy} r="4" fill="currentColor" />
                  <text
                    x={cx + 6}
                    y={cy - 6}
                    fontSize="11"
                    fontWeight="600"
                    fill="currentColor"
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
          {spec.segmentLabel && (
            <figcaption className="mt-1 font-mono text-[11px] opacity-75">
              {spec.segmentLabel}
            </figcaption>
          )}
        </>
      )}

      {spec.kind === 'parabola_zeros' && (
        <>
          <svg
            viewBox="0 0 300 190"
            className="h-40 w-full max-w-[280px]"
            role="img"
            aria-label="Polynomial graph zeroes diagram"
          >
            <line x1="20" y1="115" x2="280" y2="115" stroke="currentColor" strokeWidth="1.4" opacity="0.6" />
            <line x1="150" y1="14" x2="150" y2="178" stroke="currentColor" strokeWidth="1.4" opacity="0.6" />
            {spec.aSign === 1 ? (
              <path
                d="M 65 26 Q 150 185 235 26"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              />
            ) : (
              <path
                d="M 65 170 Q 150 18 235 170"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              />
            )}
            {spec.roots.map((r, idx) => {
              const rx = 150 + r * 22;
              return (
                <g key={idx}>
                  <circle cx={rx} cy="115" r="4" fill="currentColor" />
                  <text x={rx} y="132" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">
                    {r}
                  </text>
                </g>
              );
            })}
          </svg>
          {spec.caption && (
            <figcaption className="mt-1 font-mono text-[11px] opacity-75">
              {spec.caption}
            </figcaption>
          )}
        </>
      )}

      {spec.kind === 'linear_lines' && (
        <svg
          viewBox="0 0 300 185"
          className="h-40 w-full max-w-[280px]"
          role="img"
          aria-label="Pair of linear equations graph"
        >
          <line x1="20" y1="138" x2="280" y2="138" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
          <line x1="110" y1="16" x2="110" y2="172" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
          {spec.relation === 'intersecting' && (
            <>
              <line x1="50" y1="155" x2="250" y2="35" stroke="currentColor" strokeWidth="2.2" />
              <line x1="55" y1="36" x2="245" y2="152" stroke="currentColor" strokeWidth="2.2" />
              <circle cx="151" cy="95" r="4.5" fill="currentColor" />
            </>
          )}
          {spec.relation === 'parallel' && (
            <>
              <line x1="48" y1="138" x2="248" y2="32" stroke="currentColor" strokeWidth="2.2" />
              <line x1="68" y1="164" x2="268" y2="58" stroke="currentColor" strokeWidth="2.2" />
            </>
          )}
          {spec.relation === 'coincident' && (
            <>
              <line x1="50" y1="152" x2="252" y2="36" stroke="currentColor" strokeWidth="3.5" opacity="0.35" />
              <line x1="50" y1="152" x2="252" y2="36" stroke="currentColor" strokeWidth="1.6" strokeDasharray="5 4" />
            </>
          )}
          <text x="150" y="18" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">
            {spec.eq1} · {spec.eq2}
          </text>
        </svg>
      )}
    </figure>
  );
};
