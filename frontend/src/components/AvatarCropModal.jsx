import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LuCheck,
  LuCrop,
  LuRotateCcw,
  LuRotateCw,
  LuX,
  LuZoomIn,
  LuZoomOut,
} from "react-icons/lu";

const STAGE_SIZE = 288; // px square interactive area
const CROP_DIAMETER = 240; // px circular crop aperture
const OUTPUT_SIZE = 512; // px crisp exported avatar resolution

const AvatarCropModal = ({
  file,
  isDark = true,
  onCancel,
  onConfirm,
}) => {
  const [imageUrl, setImageUrl] = useState(null);
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef(null);
  const dragStartRef = useRef({ pointerX: 0, pointerY: 0, startX: 0, startY: 0 });

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const getEffectiveDims = useCallback(
    (rot = rotation) => {
      const swap = rot % 180 !== 0;
      return {
        effW: swap ? naturalSize.h : naturalSize.w,
        effH: swap ? naturalSize.w : naturalSize.h,
      };
    },
    [naturalSize, rotation],
  );

  const getBaseScale = useCallback(
    (rot = rotation) => {
      const { effW, effH } = getEffectiveDims(rot);
      if (!effW || !effH) return 1;
      return Math.max(CROP_DIAMETER / effW, CROP_DIAMETER / effH);
    },
    [getEffectiveDims, rotation],
  );

  const clampOffset = useCallback(
    (x, y, nextZoom = zoom, nextRot = rotation) => {
      const { effW, effH } = getEffectiveDims(nextRot);
      if (!effW || !effH) return { x: 0, y: 0 };
      const scale = getBaseScale(nextRot) * nextZoom;
      const maxX = Math.max(0, (effW * scale - CROP_DIAMETER) / 2);
      const maxY = Math.max(0, (effH * scale - CROP_DIAMETER) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [getEffectiveDims, getBaseScale, zoom, rotation],
  );

  const handleImageLoad = (e) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    setNaturalSize({ w: naturalWidth, h: naturalHeight });
    setOffset({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleZoomChange = (nextZoomVal) => {
    const clampedZoom = Math.max(1, Math.min(3, Number(nextZoomVal) || 1));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, rotation));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRot));
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    setOffset(
      clampOffset(
        dragStartRef.current.startX + dx,
        dragStartRef.current.startY + dy,
      ),
    );
  };

  const handlePointerUp = (e) => {
    if (!isDragging) return;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    handleZoomChange(Number((zoom + delta).toFixed(2)));
  };

  const handleExportCropped = () => {
    const imgEl = imgRef.current;
    if (!imgEl || !naturalSize.w || !naturalSize.h) return;

    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");

      const baseScale = getBaseScale(rotation);
      const displayScale = baseScale * zoom;
      const exportRatio = OUTPUT_SIZE / CROP_DIAMETER;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      ctx.save();
      ctx.translate(
        OUTPUT_SIZE / 2 + offset.x * exportRatio,
        OUTPUT_SIZE / 2 + offset.y * exportRatio,
      );
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(displayScale * exportRatio, displayScale * exportRatio);
      ctx.drawImage(
        imgEl,
        -naturalSize.w / 2,
        -naturalSize.h / 2,
        naturalSize.w,
        naturalSize.h,
      );
      ctx.restore();

      const outMime =
        file?.type === "image/png" ? "image/png" : "image/jpeg";
      const ext = outMime === "image/png" ? "png" : "jpg";
      const baseName = (file?.name || "avatar").replace(/\.[^/.]+$/, "");

      canvas.toBlob(
        (blob) => {
          setExporting(false);
          if (!blob) return;
          const croppedFile = new File([blob], `${baseName}-cropped.${ext}`, {
            type: outMime,
          });
          onConfirm?.(croppedFile, URL.createObjectURL(croppedFile));
        },
        outMime,
        0.92,
      );
    } catch (err) {
      console.error("Failed to crop avatar:", err);
      setExporting(false);
    }
  };

  if (!file || !imageUrl) return null;

  const displayScale = getBaseScale(rotation) * zoom;

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[380px] rounded-2xl border shadow-2xl overflow-hidden ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-2">
            <LuCrop className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-semibold tracking-tight">
              Crop profile photo
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className={`p-1.5 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title="Cancel"
          >
            <LuX className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Circular Crop Stage */}
        <div className="p-5 flex flex-col items-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: STAGE_SIZE, height: STAGE_SIZE }}
            className={`relative rounded-2xl overflow-hidden select-none touch-none ${
              isDragging ? "cursor-grabbing" : "cursor-grab"
            } bg-slate-950`}
          >
            {/* Movable / Zoomable Image */}
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Crop source"
              draggable={false}
              onLoad={handleImageLoad}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: naturalSize.w || "auto",
                height: naturalSize.h || "auto",
                maxWidth: "none",
                maxHeight: "none",
                transformOrigin: "center center",
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) rotate(${rotation}deg) scale(${displayScale})`,
              }}
            />

            {/* Circular Cutout Mask Overlay */}
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              aria-hidden="true"
            >
              <div
                style={{
                  width: CROP_DIAMETER,
                  height: CROP_DIAMETER,
                  boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.62)",
                }}
                className="rounded-full ring-2 ring-white/90 relative overflow-hidden"
              >
                {/* Rule-of-thirds alignment grid while dragging */}
                {isDragging && (
                  <div className="absolute inset-0 opacity-45">
                    <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/70" />
                    <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/70" />
                    <div className="absolute top-1/3 left-0 right-0 h-px bg-white/70" />
                    <div className="absolute top-2/3 left-0 right-0 h-px bg-white/70" />
                  </div>
                )}
              </div>
            </div>
          </div>

          <p
            className={`text-[11px] mt-2.5 ${
              isDark ? "text-slate-400" : "text-slate-500"
            }`}
          >
            Drag to reposition · Scroll or slide to zoom
          </p>

          {/* Zoom & Rotate Controls */}
          <div className="w-full mt-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleZoomChange(zoom - 0.15)}
                className={`p-1.5 rounded-lg transition ${
                  isDark
                    ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title="Zoom out"
              >
                <LuZoomOut className="w-4 h-4" />
              </button>

              <input
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={zoom}
                onChange={(e) => handleZoomChange(e.target.value)}
                className="flex-1 accent-indigo-500 cursor-pointer h-1.5"
                aria-label="Zoom level"
              />

              <button
                type="button"
                onClick={() => handleZoomChange(zoom + 0.15)}
                className={`p-1.5 rounded-lg transition ${
                  isDark
                    ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title="Zoom in"
              >
                <LuZoomIn className="w-4 h-4" />
              </button>

              <span
                className={`text-[11px] font-mono tabular-nums w-10 text-right ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {zoom.toFixed(1)}×
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleRotate}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                  isDark
                    ? "bg-slate-800/80 border-slate-700/80 hover:bg-slate-800 text-slate-200"
                    : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                }`}
              >
                <LuRotateCw className="w-3.5 h-3.5" />
                Rotate 90°
              </button>

              <button
                type="button"
                onClick={handleReset}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  isDark
                    ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                <LuRotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-end gap-2 ${
            isDark
              ? "border-slate-800 bg-slate-950/40"
              : "border-slate-200 bg-slate-50/70"
          }`}
        >
          <button
            type="button"
            onClick={onCancel}
            disabled={exporting}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition ${
              isDark
                ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                : "bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
            }`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExportCropped}
            disabled={exporting || !naturalSize.w}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
          >
            <LuCheck className="w-3.5 h-3.5" />
            {exporting ? "Cropping..." : "Apply Crop"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AvatarCropModal;
