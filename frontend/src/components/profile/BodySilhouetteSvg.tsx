import React from 'react';
import type { Gender } from '../../types';

interface BodySilhouetteSvgProps {
  heightCm: number;
  weightKg: number;
  bustCm: number;
  waistCm: number;
  hipCm: number;
  shoulderCm: number;
  gender: Gender;
}

export const BodySilhouetteSvg: React.FC<BodySilhouetteSvgProps> = ({
  heightCm,
  weightKg,
  bustCm,
  waistCm,
  hipCm,
  shoulderCm,
  gender,
}) => {
  // Normalize parametric proportions to elegant architectural fashion-atelier sketch coordinates
  const bmi = weightKg / Math.max(1.2, (heightCm / 100) ** 2);
  const bmiScale = Math.max(0.84, Math.min(1.22, 1 + (bmi - 20) * 0.025));

  const shoulderW = Math.max(24, Math.min(44, (shoulderCm / 42) * 32 * (gender === 'male' ? 1.07 : 0.96)));
  const bustW = Math.max(20, Math.min(40, (bustCm / 90) * 27 * bmiScale));
  const waistW = Math.max(15, Math.min(36, (waistCm / 70) * 21 * bmiScale));
  const hipW = Math.max(22, Math.min(42, (hipCm / 94) * 29 * bmiScale));
  const hScale = Math.max(0.88, Math.min(1.08, heightCm / 172));

  const cx = 80;
  const topY = 18;
  const headR = 11.5;
  const neckY = topY + headR * 2 + 6;
  const shoulderY = neckY + 9;
  const bustY = shoulderY + 21 * hScale;
  const waistY = bustY + 22 * hScale;
  const hipY = waistY + 20 * hScale;
  const kneeY = hipY + 46 * hScale;
  const ankleY = Math.min(208, kneeY + 40 * hScale);

  const torsoPath = `
    M ${cx - 5} ${neckY}
    L ${cx - shoulderW} ${shoulderY}
    C ${cx - shoulderW - 2} ${shoulderY + 12}, ${cx - bustW} ${bustY - 6}, ${cx - bustW} ${bustY}
    C ${cx - bustW} ${bustY + 10}, ${cx - waistW} ${waistY - 8}, ${cx - waistW} ${waistY}
    C ${cx - waistW} ${waistY + 9}, ${cx - hipW} ${hipY - 8}, ${cx - hipW} ${hipY}
    C ${cx - hipW + 2} ${hipY + 16}, ${cx - hipW * 0.56} ${kneeY - 8}, ${cx - 11} ${kneeY}
    L ${cx - 9} ${ankleY}
    L ${cx - 2.5} ${ankleY}
    L ${cx - 2} ${hipY + 12}
    L ${cx + 2} ${hipY + 12}
    L ${cx + 2.5} ${ankleY}
    L ${cx + 9} ${ankleY}
    L ${cx + 11} ${kneeY}
    C ${cx + hipW * 0.56} ${kneeY - 8}, ${cx + hipW - 2} ${hipY + 16}, ${cx + hipW} ${hipY}
    C ${cx + hipW} ${hipY - 8}, ${cx + waistW} ${waistY + 9}, ${cx + waistW} ${waistY}
    C ${cx + waistW} ${waistY - 8}, ${cx + bustW} ${bustY + 10}, ${cx + bustW} ${bustY}
    C ${cx + bustW} ${bustY - 6}, ${cx + shoulderW + 2} ${shoulderY + 12}, ${cx + shoulderW} ${shoulderY}
    L ${cx + 5} ${neckY}
    Z
  `;

  return (
    <div className="relative flex items-center justify-center py-2 px-3 rounded-xl bg-alabaster/70 border border-stone-900/[0.06]">
      <svg viewBox="0 0 160 222" className="w-full max-w-[152px] h-[168px]" aria-label="实时身型比例示意图">
        {/* Vertical atelier centerline */}
        <line x1={cx} y1={10} x2={cx} y2={214} stroke="#141312" strokeOpacity="0.08" strokeDasharray="2 3" />

        {/* Measurement horizontal guidelines */}
        {[
          { y: bustY, w: bustW, label: `${Math.round(bustCm)}` },
          { y: waistY, w: waistW, label: `${Math.round(waistCm)}` },
          { y: hipY, w: hipW, label: `${Math.round(hipCm)}` },
        ].map((line, idx) => (
          <g key={idx}>
            <line
              x1={cx - line.w - 8}
              y1={line.y}
              x2={cx + line.w + 8}
              y2={line.y}
              stroke="#C2A882"
              strokeWidth="0.85"
              strokeOpacity="0.65"
            />
            <text
              x={152}
              y={line.y + 3}
              textAnchor="end"
              fontSize="7.5"
              fill="#7D766D"
              fontFamily="Inter, sans-serif"
            >
              {line.label}
            </text>
          </g>
        ))}

        {/* Head */}
        <circle
          cx={cx}
          cy={topY + headR}
          r={headR}
          fill="#EAE5DD"
          stroke="#141312"
          strokeWidth="1.05"
          strokeOpacity="0.72"
        />
        {/* Body silhouette */}
        <path
          d={torsoPath}
          fill="#EAE5DD"
          fillOpacity="0.78"
          stroke="#141312"
          strokeWidth="1.05"
          strokeOpacity="0.72"
          strokeLinejoin="round"
        />

        {/* Height ruler */}
        <line x1="16" y1={topY} x2="16" y2={ankleY} stroke="#141312" strokeOpacity="0.22" strokeWidth="0.75" />
        <line x1="12" y1={topY} x2="20" y2={topY} stroke="#141312" strokeOpacity="0.28" strokeWidth="0.75" />
        <line x1="12" y1={ankleY} x2="20" y2={ankleY} stroke="#141312" strokeOpacity="0.28" strokeWidth="0.75" />
        <text x="16" y={ankleY + 12} textAnchor="middle" fontSize="7.5" fill="#5C564F" fontFamily="Inter, sans-serif">
          {Math.round(heightCm)}cm
        </text>
      </svg>

      <div className="absolute top-2.5 right-3 text-right">
        <div className="text-[9px] uppercase tracking-[0.18em] text-stone-400">BMI</div>
        <div className="text-xs font-mono text-stone-800">{bmi.toFixed(1)}</div>
      </div>
    </div>
  );
};
