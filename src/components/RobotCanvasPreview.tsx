import React, { useEffect, useRef } from 'react';
import { useApp } from '../store/AppContext';
import { Episode, SamplePoint } from '../types/domain';

interface Props {
  episode: Episode;
  sample: SamplePoint | undefined;
  showCloth: boolean;
}

/**
 * Refined Apple Studio 2.5D kinematic arm + deformable cloth viewport
 * Light mode: crisp alabaster drafting surface; Dark mode: neutral Space Black.
 */
export const RobotCanvasPreview: React.FC<Props> = ({ episode, sample, showCloth }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { theme } = useApp();
  const isLight = theme === 'light';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Calm neutral Apple Studio backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (isLight) {
      bg.addColorStop(0, '#FAFAFC');
      bg.addColorStop(1, '#EFEFF4');
    } else {
      bg.addColorStop(0, '#1C1C1E');
      bg.addColorStop(1, '#121214');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle drafting lines
    ctx.strokeStyle = isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (!episode.hasModelAsset) {
      ctx.fillStyle = isLight ? '#6E6E73' : '#A1A1A6';
      ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('当前轨迹未附带三维模型资产，仍可完整查阅数值与曲线', w / 2, h / 2 - 8);
      ctx.font = '400 11px "SF Mono", "JetBrains Mono", monospace';
      ctx.fillStyle = '#86868B';
      ctx.fillText(episode.id, w / 2, h / 2 + 16);
      return;
    }

    const accentHex = isLight ? '#0071E3' : '#0A84FF';
    const tableY = h - 48;

    // Tabletop surface
    ctx.fillStyle = isLight ? '#DCDCE0' : '#2C2C2E';
    ctx.beginPath();
    ctx.roundRect(136, tableY, w - 168, 12, 4);
    ctx.fill();

    // Robot torso / pedestal
    const baseX = 110;
    const baseY = tableY - 12;
    const torsoGrad = ctx.createLinearGradient(baseX - 22, baseY - 122, baseX + 22, baseY);
    if (isLight) {
      torsoGrad.addColorStop(0, '#8E8E93');
      torsoGrad.addColorStop(1, '#636366');
    } else {
      torsoGrad.addColorStop(0, '#48484A');
      torsoGrad.addColorStop(1, '#2C2C2E');
    }
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.roundRect(baseX - 22, baseY - 122, 44, 134, 10);
    ctx.fill();

    const j1 = sample?.values.right_shoulder_pitch ?? null;
    const j2 = sample?.values.right_shoulder_roll ?? null;
    const j3 = sample?.values.right_elbow_pitch ?? null;
    const gripW = sample?.values.right_gripper_width ?? null;
    const clothMinZ = sample?.values.cloth_min_z ?? 0.02;
    const contactF = sample?.values.contact_force_n ?? 0;

    const shoulderX = baseX + 12;
    const shoulderY = baseY - 102;

    if (j1 === null || j2 === null || j3 === null) {
      ctx.fillStyle = '#FF9500';
      ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('当前帧存在缺失采样，未按零位渲染', w / 2 + 30, h / 2 - 6);
      ctx.font = '400 11px "SF Mono", "JetBrains Mono", monospace';
      ctx.fillStyle = isLight ? '#B25000' : '#FFD60A';
      ctx.fillText(`t = ${sample?.t.toFixed(3) ?? '-'} s`, w / 2 + 30, h / 2 + 16);
      return;
    }

    const L1 = 108;
    const L2 = 98;
    const a1 = -0.35 + j2 * 0.85;
    const a2 = a1 + (j3 - 0.85) * 1.1 + 0.55;

    const elbowX = shoulderX + Math.cos(a1) * L1;
    const elbowY = shoulderY + Math.sin(a1) * L1;
    const wristX = elbowX + Math.cos(a2) * L2;
    const wristY = elbowY + Math.sin(a2) * L2;

    // Deformable cloth mesh
    if (showCloth && episode.clothDataMode !== 'none') {
      const liftedPx = Math.max(0, (clothMinZ - 0.02) * 280);
      const anchorX = Math.max(200, Math.min(w - 110, wristX));
      const clothTopY = Math.min(tableY - 4, wristY + 26);
      const clothBottomY = Math.min(tableY - 2, tableY - liftedPx);
      const spread = 38 + (liftedPx > 12 ? -10 : 12);

      const clothGrad = ctx.createLinearGradient(anchorX, clothTopY, anchorX, clothBottomY);
      if (episode.clothDataMode === 'computed_this_run') {
        clothGrad.addColorStop(0, isLight ? 'rgba(0, 113, 227, 0.36)' : 'rgba(10, 132, 255, 0.44)');
        clothGrad.addColorStop(1, isLight ? 'rgba(88, 86, 214, 0.12)' : 'rgba(94, 92, 230, 0.14)');
      } else {
        clothGrad.addColorStop(0, isLight ? 'rgba(142, 142, 147, 0.32)' : 'rgba(142, 142, 147, 0.28)');
        clothGrad.addColorStop(1, 'rgba(142, 142, 147, 0.08)');
      }

      ctx.beginPath();
      ctx.moveTo(anchorX - spread, clothBottomY);
      ctx.quadraticCurveTo(anchorX - 18, (clothTopY + clothBottomY) / 2, anchorX - 6, clothTopY);
      ctx.lineTo(anchorX + 6, clothTopY);
      ctx.quadraticCurveTo(anchorX + 18, (clothTopY + clothBottomY) / 2, anchorX + spread, clothBottomY);
      ctx.closePath();
      ctx.fillStyle = clothGrad;
      ctx.fill();
      ctx.strokeStyle = episode.clothDataMode === 'computed_this_run' ? accentHex : '#8E8E93';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.strokeStyle =
        episode.clothDataMode === 'computed_this_run'
          ? isLight
            ? 'rgba(0, 113, 227, 0.38)'
            : 'rgba(100, 210, 255, 0.38)'
          : 'rgba(142, 142, 147, 0.3)';
      ctx.lineWidth = 0.85;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(anchorX + i * 2, clothTopY + 2);
        ctx.quadraticCurveTo(
          anchorX + i * 8,
          (clothTopY + clothBottomY) / 2,
          anchorX + i * (spread / 3.1),
          clothBottomY
        );
        ctx.stroke();
      }
    } else if (showCloth) {
      ctx.fillStyle = isLight ? 'rgba(142, 142, 147, 0.22)' : 'rgba(142, 142, 147, 0.2)';
      ctx.beginPath();
      ctx.roundRect(240, tableY - 12, 92, 10, 4);
      ctx.fill();
    }

    // Arm links in precision aluminum/titanium tones
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isLight ? '#1D1D1F' : '#E5E5EA';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(elbowX, elbowY);
    ctx.stroke();

    ctx.strokeStyle = isLight ? '#48484A' : '#AEAEB2';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(elbowX, elbowY);
    ctx.lineTo(wristX, wristY);
    ctx.stroke();

    // Clean precision joints
    [
      [shoulderX, shoulderY, 7.5],
      [elbowX, elbowY, 6.5],
      [wristX, wristY, 5.5],
    ].forEach(([jx, jy, r]) => {
      ctx.beginPath();
      ctx.arc(jx, jy, r, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? '#FFFFFF' : '#1C1C1E';
      ctx.fill();
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    });

    // Parallel gripper jaws
    const openPx = gripW !== null ? Math.max(4, Math.min(20, gripW * 240)) : 12;
    const jawLen = 24;
    ctx.strokeStyle = contactF > 1.0 ? accentHex : isLight ? '#1D1D1F' : '#E5E5EA';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(wristX - openPx / 2, wristY + 4);
    ctx.lineTo(wristX - openPx / 2, wristY + 4 + jawLen);
    ctx.moveTo(wristX + openPx / 2, wristY + 4);
    ctx.lineTo(wristX + openPx / 2, wristY + 4 + jawLen);
    ctx.stroke();

    if (contactF > 1.0 && showCloth && episode.clothDataMode !== 'none') {
      const glow = ctx.createRadialGradient(
        wristX,
        wristY + jawLen,
        2,
        wristX,
        wristY + jawLen,
        20 + Math.min(8, contactF)
      );
      glow.addColorStop(0, isLight ? 'rgba(0, 113, 227, 0.25)' : 'rgba(10, 132, 255, 0.35)');
      glow.addColorStop(1, 'rgba(0, 113, 227, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(wristX, wristY + jawLen, 20 + Math.min(8, contactF), 0, Math.PI * 2);
      ctx.fill();
    }

    // Minimal HUD labels
    ctx.fillStyle = isLight ? '#3A3A3C' : '#D1D1D6';
    ctx.font = '500 11px "SF Mono", "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`R1 Pro · ${sample?.t.toFixed(2) ?? '0.00'}s / ${episode.durationSec.toFixed(1)}s`, 14, 22);

    ctx.textAlign = 'right';
    const clothLabel =
      episode.clothDataMode === 'computed_this_run'
        ? '本轮求解布面'
        : episode.clothDataMode === 'cached_history'
        ? '历史缓存布面'
        : '无布面求解数据';
    ctx.fillStyle = episode.clothDataMode === 'computed_this_run' ? accentHex : '#86868B';
    ctx.fillText(
      contactF > 0 && episode.clothDataMode !== 'none'
        ? `${clothLabel} · ${contactF.toFixed(2)} N`
        : clothLabel,
      w - 14,
      22
    );
  }, [episode, sample, showCloth, isLight]);

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={264}
      className="w-full h-[230px] rounded-[14px] border border-black/[0.06] dark:border-white/[0.08] block"
    />
  );
};
